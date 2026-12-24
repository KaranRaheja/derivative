import {
  Eye,
  Hand,
  Maximize2,
  Pause,
  Play,
  Repeat,
  RotateCcw,
  SkipBack,
  SkipForward,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import type React from "react";
import { useEffect, useRef, useState } from "react";
import {
  MARKUP_COLORS,
  type AspectRatio,
  type Beat,
  type CommentThread,
  type Cue,
  type MarkupBundle,
  type MarkupDrag,
  type MarkupHover,
  type MarkupSelection,
  type MarkupStroke,
  type MarkupTool,
  type NormPoint,
  type PipelineJob,
  type RenderMode,
  type StyleKit,
  type VisualEffects,
  type WordToken,
} from "../types/studio";
import {
  applyDragToTarget,
  attachSummaryOf,
  clamp,
  cloneMarkupBundle,
  cloneMarkupItem,
  cursorForHit,
  drawMarkupCanvas,
  hitTest,
} from "../utils/markupGeometry";
import { getCueTimes } from "../utils/mathNormalizer";
import { MathStageSvg } from "./MathStageSvg";

interface MarkupStageProps {
  beat: Beat;
  allBeats: Beat[];
  words: WordToken[];
  activeCue?: Cue;
  aspect: AspectRatio;
  mode: RenderMode;
  styleKit: StyleKit;
  visualEffects: VisualEffects;
  openBeatThreads: CommentThread[];
  draftMarkup: MarkupBundle;
  onChangeDraftMarkup: (next: MarkupBundle, pushHistory?: boolean) => void;
  canUndo: boolean;
  onUndo: () => void;
  selected: MarkupSelection | null;
  onSelect: (sel: MarkupSelection | null) => void;
  mkTool: MarkupTool;
  onChangeTool: (tool: MarkupTool) => void;
  mkColor: string;
  onChangeColor: (color: string) => void;
  onDeleteSelected: () => void;
  onClearAll: () => void;
  onCreateThread: (message: string, annotatedFrameDataUrl?: string | null) => void;
  playhead?: number;
  renderedVideoUrl?: string | null;
  backendConnected?: boolean;
  onRenderDraft?: (rangeOnly: boolean) => void;
  isPlaying: boolean;
  loopBeat: boolean;
  speed: number;
  onTogglePlay: () => void;
  onPrevBeat: () => void;
  onNextBeat: () => void;
  onToggleLoop: () => void;
  onToggleSpeed: () => void;
  onChangeMode: (mode: RenderMode) => void;
  pipelineJob: PipelineJob | null;
  onCancelPipeline: () => void;
  lightbox: boolean;
  onChangeLightbox: (open: boolean) => void;
}

const ZOOM_MIN = 0.5;
const ZOOM_MAX = 4.0;
const ZOOM_STEP = 0.25;
const ZOOM_PRESETS = [0.5, 0.75, 1, 1.5, 2, 3, 4];

function computeFitSize(
  vpW: number,
  vpH: number,
  isVert: boolean,
): { w: number; h: number } {
  const ratio = isVert ? 9 / 16 : 16 / 9;
  const availW = Math.max(80, vpW - 16);
  const availH = Math.max(80, vpH - 16);
  if (availW / availH > ratio) {
    const h = Math.floor(availH);
    const w = Math.floor(h * ratio);
    return { w: Math.max(1, w), h: Math.max(1, h) };
  }
  const w = Math.floor(availW);
  const h = Math.floor(w / ratio);
  return { w: Math.max(1, w), h: Math.max(1, h) };
}

function clampPan(
  nextPan: { x: number; y: number },
  nextZoom: number,
  fitW: number,
  fitH: number,
  vpW: number,
  vpH: number,
): { x: number; y: number } {
  if (nextZoom <= 1) return { x: 0, y: 0 };
  const maxX = Math.max(0, (fitW * nextZoom - vpW) / 2 + 48);
  const maxY = Math.max(0, (fitH * nextZoom - vpH) / 2 + 48);
  return {
    x: clamp(nextPan.x, -maxX, maxX),
    y: clamp(nextPan.y, -maxY, maxY),
  };
}

export function MarkupStage({
  beat,
  allBeats,
  words,
  activeCue,
  aspect,
  mode,
  styleKit,
  visualEffects,
  openBeatThreads,
  draftMarkup,
  onChangeDraftMarkup,
  canUndo,
  onUndo,
  selected,
  onSelect,
  mkTool,
  onChangeTool,
  mkColor,
  onChangeColor,
  onDeleteSelected,
  onClearAll,
  onCreateThread,
  playhead = 0,
  renderedVideoUrl = null,
  backendConnected = false,
  onRenderDraft,
  isPlaying,
  loopBeat,
  speed,
  onTogglePlay,
  onPrevBeat,
  onNextBeat,
  onToggleLoop,
  onToggleSpeed,
  onChangeMode,
  pipelineJob,
  onCancelPipeline,
  lightbox,
  onChangeLightbox,
}: MarkupStageProps) {
  const mainViewportRef = useRef<HTMLDivElement>(null);
  const lbViewportRef = useRef<HTMLDivElement>(null);
  const mainCvRef = useRef<HTMLCanvasElement>(null);
  const lbCvRef = useRef<HTMLCanvasElement>(null);
  const mainVideoRef = useRef<HTMLVideoElement>(null);
  const lbVideoRef = useRef<HTMLVideoElement>(null);
  const mainPendingSeekRef = useRef<number | null>(null);
  const lbPendingSeekRef = useRef<number | null>(null);
  const mainCalloutsRef = useRef<HTMLDivElement>(null);
  const lbCalloutsRef = useRef<HTMLDivElement>(null);

  const [mainVpSize, setMainVpSize] = useState<{ w: number; h: number }>({ w: 0, h: 0 });
  const [lbVpSize, setLbVpSize] = useState<{ w: number; h: number }>({ w: 0, h: 0 });
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [panMode, setPanMode] = useState(false);
  const [isPanning, setIsPanning] = useState(false);

  const [hover, setHover] = useState<MarkupHover | null>(null);
  const [tempStroke, setTempStroke] = useState<MarkupStroke | null>(null);
  const [msg, setMsg] = useState("");
  const [showGhostThreads, setShowGhostThreads] = useState(false);

  const [popOpen, setPopOpen] = useState<{
    target: "main" | "lb";
    pos: NormPoint;
    editIdx: number | null;
    text: string;
  } | null>(null);

  const dragRef = useRef<MarkupDrag | null>(null);
  const drawingRef = useRef(false);
  const lastCalloutClickRef = useRef<{ idx: number; ts: number }>({ idx: -1, ts: 0 });
  const panDragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    origPanX: number;
    origPanY: number;
  } | null>(null);

  const isVert = aspect === "9:16";
  const cvW = isVert ? 720 : 1280;
  const cvH = isVert ? 1280 : 720;

  const mainFit =
    mainVpSize.w > 16 && mainVpSize.h > 16
      ? computeFitSize(mainVpSize.w, mainVpSize.h, isVert)
      : { w: isVert ? 202 : 620, h: isVert ? 358 : 348 };
  const lbFit =
    lbVpSize.w > 16 && lbVpSize.h > 16
      ? computeFitSize(lbVpSize.w, lbVpSize.h, isVert)
      : { w: isVert ? 380 : 1080, h: isVert ? 676 : 608 };

  const zoomRef = useRef(zoom);
  zoomRef.current = zoom;
  const panRef = useRef(pan);
  panRef.current = pan;
  const panModeRef = useRef(panMode);
  panModeRef.current = panMode;
  const activeDimsRef = useRef({
    fitW: mainFit.w,
    fitH: mainFit.h,
    vpW: mainVpSize.w || mainFit.w + 16,
    vpH: mainVpSize.h || mainFit.h + 16,
  });
  activeDimsRef.current = lightbox
    ? {
        fitW: lbFit.w,
        fitH: lbFit.h,
        vpW: lbVpSize.w || lbFit.w + 16,
        vpH: lbVpSize.h || lbFit.h + 16,
      }
    : {
        fitW: mainFit.w,
        fitH: mainFit.h,
        vpW: mainVpSize.w || mainFit.w + 16,
        vpH: mainVpSize.h || mainFit.h + 16,
      };

  const ghostBundles = showGhostThreads
    ? openBeatThreads.map((t) => t.markup)
    : undefined;

  const showRealVideo = Boolean(renderedVideoUrl && mode === "rendered");
  const isTransformed = zoom !== 1 || pan.x !== 0 || pan.y !== 0;

  const resetView = () => {
    zoomRef.current = 1;
    panRef.current = { x: 0, y: 0 };
    setZoom(1);
    setPan({ x: 0, y: 0 });
  };

  const applyZoomAtCenter = (nextZoomRaw: number) => {
    const curZoom = zoomRef.current;
    const nextZoom = clamp(Math.round(nextZoomRaw * 100) / 100, ZOOM_MIN, ZOOM_MAX);
    const { fitW, fitH, vpW, vpH } = activeDimsRef.current;
    const ratio = curZoom > 0 ? nextZoom / curZoom : 1;
    const nextPan = clampPan(
      { x: panRef.current.x * ratio, y: panRef.current.y * ratio },
      nextZoom,
      fitW,
      fitH,
      vpW,
      vpH,
    );
    zoomRef.current = nextZoom;
    panRef.current = nextPan;
    setZoom(nextZoom);
    setPan(nextPan);
  };

  // Observe responsive viewport containers for auto-fit sizing
  useEffect(() => {
    const observers: ResizeObserver[] = [];

    const observe = (
      el: HTMLDivElement | null,
      setter: React.Dispatch<React.SetStateAction<{ w: number; h: number }>>,
    ) => {
      if (!el) return;
      const update = (w: number, h: number) => {
        setter((prev) =>
          Math.abs(prev.w - w) < 0.5 && Math.abs(prev.h - h) < 0.5
            ? prev
            : { w, h },
        );
      };
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        update(rect.width, rect.height);
      }
      const ro = new ResizeObserver((entries) => {
        for (const entry of entries) {
          update(entry.contentRect.width, entry.contentRect.height);
        }
      });
      ro.observe(el);
      observers.push(ro);
    };

    observe(mainViewportRef.current, setMainVpSize);
    if (lightbox) {
      observe(lbViewportRef.current, setLbVpSize);
    }

    return () => {
      for (const ro of observers) ro.disconnect();
    };
  }, [lightbox]);

  // Reset zoom/pan/panMode on aspect ratio change
  useEffect(() => {
    zoomRef.current = 1;
    panRef.current = { x: 0, y: 0 };
    panModeRef.current = false;
    setZoom(1);
    setPan({ x: 0, y: 0 });
    setPanMode(false);
  }, [aspect]);

  // Exit pan mode whenever the active markup tool changes
  useEffect(() => {
    panModeRef.current = false;
    setPanMode(false);
  }, [mkTool]);

  // Keep canvas cursor clean when pan/zoom mode toggles
  useEffect(() => {
    if (panMode || isPanning) {
      if (mainCvRef.current) mainCvRef.current.style.cursor = "";
      if (lbCvRef.current) lbCvRef.current.style.cursor = "";
    }
  }, [panMode, isPanning, mkTool]);

  // Clamp pan when viewport size or lightbox changes
  useEffect(() => {
    const { fitW, fitH, vpW, vpH } = activeDimsRef.current;
    setPan((prev) => {
      const clamped = clampPan(prev, zoomRef.current, fitW, fitH, vpW, vpH);
      if (clamped.x === prev.x && clamped.y === prev.y) return prev;
      panRef.current = clamped;
      return clamped;
    });
  }, [mainVpSize, lbVpSize, lightbox, isVert]);

  // Native non-passive wheel/pinch zoom centered at cursor
  useEffect(() => {
    const vp = lightbox ? lbViewportRef.current : mainViewportRef.current;
    if (!vp) return;

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const curZoom = zoomRef.current;
      const curPan = panRef.current;
      const rect = vp.getBoundingClientRect();
      const cx = e.clientX - (rect.left + rect.width / 2);
      const cy = e.clientY - (rect.top + rect.height / 2);

      const factor = Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.002));
      const nextZoom = clamp(curZoom * factor, ZOOM_MIN, ZOOM_MAX);
      if (Math.abs(nextZoom - curZoom) < 0.0005) return;

      const { fitW, fitH, vpW, vpH } = activeDimsRef.current;
      const ratio = nextZoom / curZoom;
      const nextPan = clampPan(
        {
          x: cx - (cx - curPan.x) * ratio,
          y: cy - (cy - curPan.y) * ratio,
        },
        nextZoom,
        fitW,
        fitH,
        vpW,
        vpH,
      );
      zoomRef.current = nextZoom;
      panRef.current = nextPan;
      setZoom(nextZoom);
      setPan(nextPan);
    };

    vp.addEventListener("wheel", onWheel, { passive: false });
    return () => vp.removeEventListener("wheel", onWheel);
  }, [lightbox]);

  // Zoom & Pan keyboard shortcuts (never intercept Space)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return;

      if (e.key === "+" || e.key === "=") {
        e.preventDefault();
        applyZoomAtCenter(zoomRef.current + ZOOM_STEP);
      } else if (e.key === "-") {
        e.preventDefault();
        applyZoomAtCenter(zoomRef.current - ZOOM_STEP);
      } else if (e.key === "0") {
        e.preventDefault();
        resetView();
      } else if (e.key === "h" || e.key === "H") {
        e.preventDefault();
        setPanMode((v) => !v);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const flushVideoSeek = (
    video: HTMLVideoElement | null,
    pendingRef: React.MutableRefObject<number | null>,
  ) => {
    if (!video || video.readyState < 1 || video.seeking) return;
    const target = pendingRef.current;
    if (target === null) return;
    pendingRef.current = null;
    const clamped =
      Number.isFinite(video.duration) && video.duration > 0
        ? clamp(target, 0, video.duration)
        : Math.max(0, target);
    if (Math.abs(video.currentTime - clamped) > 0.015) {
      try {
        video.currentTime = clamped;
      } catch {
        // Ignore seek before buffer is ready
      }
    }
  };

  useEffect(() => {
    if (!showRealVideo) return;

    const syncVideo = (
      video: HTMLVideoElement | null,
      pendingRef: React.MutableRefObject<number | null>,
      activeSurface: boolean,
    ) => {
      if (!video) return;
      video.playbackRate = speed;
      const shouldPlay = isPlaying && activeSurface;
      if (shouldPlay) {
        pendingRef.current = null;
        if (video.readyState >= 1 && !video.seeking) {
          const targetTime =
            Number.isFinite(video.duration) && video.duration > 0
              ? clamp(playhead, 0, video.duration)
              : Math.max(0, playhead);
          if (Math.abs(video.currentTime - targetTime) > 0.25) {
            try {
              video.currentTime = targetTime;
            } catch {
              // Ignore seek before buffer is ready
            }
          }
        }
        video.play().catch(() => {});
      } else {
        video.pause();
        pendingRef.current = playhead;
        flushVideoSeek(video, pendingRef);
      }
    };

    syncVideo(mainVideoRef.current, mainPendingSeekRef, !lightbox);
    syncVideo(lbVideoRef.current, lbPendingSeekRef, lightbox);
  }, [showRealVideo, renderedVideoUrl, playhead, isPlaying, speed, lightbox]);

  useEffect(() => {
    if (mainCvRef.current) {
      drawMarkupCanvas(mainCvRef.current, {
        strokes: draftMarkup.strokes,
        tempStroke,
        selected,
        hover,
        mkTool,
        ghostBundles,
      });
    }
    if (lbCvRef.current) {
      drawMarkupCanvas(lbCvRef.current, {
        strokes: draftMarkup.strokes,
        tempStroke,
        selected,
        hover,
        mkTool,
        ghostBundles,
      });
    }
  }, [draftMarkup, tempStroke, selected, hover, mkTool, ghostBundles, lightbox, aspect]);

  const cueTm = activeCue ? getCueTimes(activeCue, allBeats, words) : null;
  const anchorText =
    activeCue && cueTm
      ? activeCue.anchor.kind === "pause_after"
        ? cueTm.startLabel
        : `"${cueTm.startLabel}" → "${cueTm.endLabel}"`
      : `Beat ${beat.num}`;
  const attSum = attachSummaryOf(draftMarkup);

  const hasSel =
    !!selected &&
    (selected.kind === "stroke"
      ? !!draftMarkup.strokes[selected.idx]
      : !!draftMarkup.callouts[selected.idx]);

  let hintText = "Drag any stroke, arrow, circle, or callout · Double-click callout to edit";
  if (mkTool !== "select") {
    hintText = "Draw on frame · switch to ↖ Move (V) anytime to reposition";
  } else if (hasSel && selected) {
    if (selected.kind === "callout") {
      hintText = "Selected Callout · drag to move, double-click to edit, click color, or Del";
    } else {
      const s = draftMarkup.strokes[selected.idx];
      hintText =
        s?.tool === "arrow"
          ? "Selected Arrow · drag shaft to move, tips to re-aim, click color, or Del"
          : s?.tool === "circle"
            ? "Selected Circle · drag to move, corners to resize, click color, or Del"
            : "Selected Stroke · drag to move, click color, or Del";
    }
  }

  const pointerPos = (cv: HTMLCanvasElement, e: React.PointerEvent): NormPoint => {
    const r = cv.getBoundingClientRect();
    return {
      x: clamp((e.clientX - r.left) / r.width, 0, 1),
      y: clamp((e.clientY - r.top) / r.height, 0, 1),
    };
  };

  const startPan = (
    target: "main" | "lb",
    e: React.PointerEvent,
  ) => {
    const vp = target === "lb" ? lbViewportRef.current : mainViewportRef.current;
    if (!vp) return;
    e.preventDefault();
    e.stopPropagation();
    try {
      vp.setPointerCapture(e.pointerId);
    } catch {
      // Ignore if pointer capture is unavailable
    }
    panDragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      origPanX: panRef.current.x,
      origPanY: panRef.current.y,
    };
    setIsPanning(true);
  };

  const makeViewportHandlers = (target: "main" | "lb") => ({
    onMouseDown: (e: React.MouseEvent<HTMLDivElement>) => {
      if (e.button === 1) e.preventDefault();
    },
    onPointerDown: (e: React.PointerEvent<HTMLDivElement>) => {
      const isPanTrigger =
        e.button === 1 ||
        (e.altKey && e.button === 0) ||
        (panModeRef.current && e.button === 0) ||
        (e.button === 0 &&
          mkTool === "select" &&
          zoomRef.current > 1 &&
          e.target === e.currentTarget);
      if (isPanTrigger) {
        startPan(target, e);
      }
    },
    onPointerMove: (e: React.PointerEvent<HTMLDivElement>) => {
      const pd = panDragRef.current;
      if (!pd || pd.pointerId !== e.pointerId) return;
      const { fitW, fitH, vpW, vpH } = activeDimsRef.current;
      const nextPan = clampPan(
        {
          x: pd.origPanX + (e.clientX - pd.startX),
          y: pd.origPanY + (e.clientY - pd.startY),
        },
        zoomRef.current,
        fitW,
        fitH,
        vpW,
        vpH,
      );
      panRef.current = nextPan;
      setPan(nextPan);
    },
    onPointerUp: (e: React.PointerEvent<HTMLDivElement>) => {
      const pd = panDragRef.current;
      if (!pd || pd.pointerId !== e.pointerId) return;
      const vp = target === "lb" ? lbViewportRef.current : mainViewportRef.current;
      try {
        vp?.releasePointerCapture(e.pointerId);
      } catch {
        // Ignore if not captured
      }
      panDragRef.current = null;
      setIsPanning(false);
    },
    onPointerCancel: (e: React.PointerEvent<HTMLDivElement>) => {
      const pd = panDragRef.current;
      if (!pd || pd.pointerId !== e.pointerId) return;
      panDragRef.current = null;
      setIsPanning(false);
    },
  });

  const makeCanvasHandlers = (target: "main" | "lb") => {
    const getCv = () => (target === "lb" ? lbCvRef.current : mainCvRef.current);
    const getLayer = () => (target === "lb" ? lbCalloutsRef.current : mainCalloutsRef.current);

    return {
      onPointerDown: (e: React.PointerEvent<HTMLCanvasElement>) => {
        const cv = getCv();
        if (!cv) return;
        const isPanTrigger =
          e.button === 1 ||
          (e.altKey && e.button === 0) ||
          (panModeRef.current && e.button === 0);
        if (isPanTrigger) {
          startPan(target, e);
          return;
        }
        if (e.button !== 0) return;

        if (isPlaying) onTogglePlay();
        const p = pointerPos(cv, e);

        if (mkTool === "select") {
          setPopOpen(null);
          const hit = hitTest(cv, getLayer(), e.clientX, e.clientY, p, draftMarkup.strokes, selected);
          if (!hit) {
            onSelect(null);
            lastCalloutClickRef.current = { idx: -1, ts: 0 };
            if (zoomRef.current > 1) {
              startPan(target, e);
            }
            return;
          }
          onSelect({ kind: hit.kind, idx: hit.idx });

          if (hit.kind === "callout") {
            const now = Date.now();
            if (
              lastCalloutClickRef.current.idx === hit.idx &&
              now - lastCalloutClickRef.current.ts < 350
            ) {
              lastCalloutClickRef.current = { idx: -1, ts: 0 };
              const co = draftMarkup.callouts[hit.idx];
              setPopOpen({
                target,
                pos: { x: co.x, y: co.y },
                editIdx: hit.idx,
                text: co.text,
              });
              return;
            }
            lastCalloutClickRef.current = { idx: hit.idx, ts: now };
          } else {
            lastCalloutClickRef.current = { idx: -1, ts: 0 };
          }

          cv.setPointerCapture(e.pointerId);
          const origItem =
            hit.kind === "stroke"
              ? draftMarkup.strokes[hit.idx]
              : draftMarkup.callouts[hit.idx];
          dragRef.current = {
            kind: hit.kind,
            idx: hit.idx,
            handle: hit.handle,
            orig: cloneMarkupItem(origItem),
            startPos: p,
            moved: false,
            snapshotPushed: false,
          };
          cv.style.cursor = "grabbing";
          return;
        }

        if (mkTool === "callout") {
          setPopOpen({ target, pos: p, editIdx: null, text: "" });
          return;
        }

        setPopOpen(null);
        onSelect(null);
        cv.setPointerCapture(e.pointerId);
        drawingRef.current = true;
        setTempStroke(
          mkTool === "draw"
            ? { tool: "draw", color: mkColor, pts: [p] }
            : { tool: mkTool, color: mkColor, x1: p.x, y1: p.y, x2: p.x, y2: p.y },
        );
      },

      onPointerMove: (e: React.PointerEvent<HTMLCanvasElement>) => {
        if (panDragRef.current) return;
        const cv = getCv();
        if (!cv) return;
        if (panModeRef.current) {
          cv.style.cursor = "grab";
          return;
        }
        const p = pointerPos(cv, e);

        if (dragRef.current) {
          const drag = dragRef.current;
          const dx = p.x - drag.startPos.x;
          const dy = p.y - drag.startPos.y;
          let pushNow = false;
          if (!drag.snapshotPushed && Math.hypot(dx, dy) > 0.002) {
            drag.snapshotPushed = true;
            drag.moved = true;
            pushNow = true;
          }
          if (!drag.moved) return;
          const updated = applyDragToTarget(drag, p, draftMarkup);
          onChangeDraftMarkup(updated, pushNow);
          cv.style.cursor = "grabbing";
          return;
        }

        if (!drawingRef.current && mkTool === "select") {
          const hit = hitTest(cv, getLayer(), e.clientX, e.clientY, p, draftMarkup.strokes, selected);
          cv.style.cursor = hit ? cursorForHit(hit) : zoomRef.current > 1 ? "grab" : "default";
          setHover((prev) => {
            if (!prev && !hit) return prev;
            if (prev && hit && prev.kind === hit.kind && prev.idx === hit.idx && prev.handle === hit.handle) {
              return prev;
            }
            return hit;
          });
          return;
        }

        if (drawingRef.current && tempStroke) {
          if (tempStroke.tool === "draw") {
            setTempStroke({ ...tempStroke, pts: [...tempStroke.pts, p] });
          } else {
            setTempStroke({ ...tempStroke, x2: p.x, y2: p.y });
          }
        }
      },

      onPointerUp: (e: React.PointerEvent<HTMLCanvasElement>) => {
        const cv = getCv();
        if (dragRef.current) {
          dragRef.current = null;
          if (cv) {
            const p = pointerPos(cv, e);
            const hit = hitTest(cv, getLayer(), e.clientX, e.clientY, p, draftMarkup.strokes, selected);
            cv.style.cursor = hit ? cursorForHit(hit) : zoomRef.current > 1 ? "grab" : "default";
            setHover(hit);
          }
          return;
        }
        if (drawingRef.current) {
          drawingRef.current = false;
          if (tempStroke) {
            const next = cloneMarkupBundle(draftMarkup);
            next.strokes.push(tempStroke);
            onChangeDraftMarkup(next, true);
            setTempStroke(null);
          }
        }
      },

      onPointerLeave: () => {
        if (!dragRef.current && !drawingRef.current) setHover(null);
      },
    };
  };

  const commitCallout = () => {
    if (!popOpen) return;
    const trimmed = popOpen.text.trim();
    const next = cloneMarkupBundle(draftMarkup);
    if (popOpen.editIdx !== null) {
      if (next.callouts[popOpen.editIdx]) {
        if (trimmed && trimmed !== next.callouts[popOpen.editIdx].text) {
          next.callouts[popOpen.editIdx].text = trimmed;
          onChangeDraftMarkup(next, true);
        } else if (!trimmed) {
          next.callouts.splice(popOpen.editIdx, 1);
          onChangeDraftMarkup(next, true);
          onSelect(null);
        }
      }
    } else if (trimmed) {
      next.callouts.push({
        x: popOpen.pos.x,
        y: popOpen.pos.y,
        text: trimmed,
        color: mkColor,
      });
      onChangeDraftMarkup(next, true);
    }
    setPopOpen(null);
  };

  const captureAnnotatedFrame = (target: "main" | "lb"): string | null => {
    try {
      const W = cvW;
      const H = cvH;
      const offscreen = document.createElement("canvas");
      offscreen.width = W;
      offscreen.height = H;
      const ctx = offscreen.getContext("2d");
      if (!ctx) return null;

      const videoEl = target === "lb" ? lbVideoRef.current : mainVideoRef.current;
      if (showRealVideo && videoEl && videoEl.readyState >= 2 && videoEl.videoWidth > 0 && videoEl.videoHeight > 0) {
        ctx.fillStyle = "#000000";
        ctx.fillRect(0, 0, W, H);
        const scale = Math.min(W / videoEl.videoWidth, H / videoEl.videoHeight);
        const drawW = videoEl.videoWidth * scale;
        const drawH = videoEl.videoHeight * scale;
        const dx = (W - drawW) / 2;
        const dy = (H - drawH) / 2;
        ctx.drawImage(videoEl, dx, dy, drawW, drawH);
      } else {
        ctx.fillStyle = styleKit.transparent || styleKit.bg === "transparent" ? "#141414" : styleKit.bg;
        ctx.fillRect(0, 0, W, H);
      }

      const markupCv = target === "lb" ? lbCvRef.current : mainCvRef.current;
      if (markupCv) {
        ctx.drawImage(markupCv, 0, 0, W, H);
      }

      const fontSize = 18;
      const padX = 12;
      const padY = 7;
      const radius = 8;
      ctx.font = `700 ${fontSize}px ui-sans-serif, system-ui, -apple-system, sans-serif`;
      ctx.textBaseline = "middle";
      ctx.textAlign = "left";

      for (const co of draftMarkup.callouts) {
        const label = co.text.trim();
        if (!label) continue;
        const metrics = ctx.measureText(label);
        const pillW = metrics.width + padX * 2;
        const pillH = fontSize + padY * 2;
        const cx = clamp(co.x * W - pillW / 2, 4, Math.max(4, W - pillW - 4));
        const cy = clamp(co.y * H - pillH / 2, 4, Math.max(4, H - pillH - 4));

        ctx.save();
        ctx.shadowColor = "rgba(0,0,0,0.45)";
        ctx.shadowBlur = 8;
        ctx.shadowOffsetY = 2;
        ctx.fillStyle = co.color;
        ctx.beginPath();
        ctx.moveTo(cx + radius, cy);
        ctx.lineTo(cx + pillW - radius, cy);
        ctx.quadraticCurveTo(cx + pillW, cy, cx + pillW, cy + radius);
        ctx.lineTo(cx + pillW, cy + pillH - radius);
        ctx.quadraticCurveTo(cx + pillW, cy + pillH, cx + pillW - radius, cy + pillH);
        ctx.lineTo(cx + radius, cy + pillH);
        ctx.quadraticCurveTo(cx, cy + pillH, cx, cy + pillH - radius);
        ctx.lineTo(cx, cy + radius);
        ctx.quadraticCurveTo(cx, cy, cx + radius, cy);
        ctx.closePath();
        ctx.fill();
        ctx.restore();

        ctx.fillStyle = "#141414";
        ctx.fillText(label, cx + padX, cy + pillH / 2 + 0.5);
      }

      return offscreen.toDataURL("image/png");
    } catch {
      return null;
    }
  };

  const submitThread = (target: "main" | "lb") => {
    const trimmed = msg.trim();
    if (!trimmed && !attSum) return;
    const pngDataUrl = captureAnnotatedFrame(target);
    onCreateThread(trimmed || "Apply this markup guide to the frame.", pngDataUrl);
    setMsg("");
    onChangeLightbox(false);
  };

  const renderCalloutLayer = (
    layerRef: React.RefObject<HTMLDivElement | null>,
    target: "main" | "lb",
  ) => (
    <>
      <div ref={layerRef} className="absolute inset-0 pointer-events-none z-10">
        {showGhostThreads &&
          openBeatThreads.flatMap((t) =>
            t.markup.callouts.map((c, idx) => (
              <div
                key={`${t.id}_${idx}`}
                className="callout-tag ghost"
                style={{ left: `${c.x * 100}%`, top: `${c.y * 100}%`, background: c.color }}
              >
                #{t.num}: {c.text}
              </div>
            )),
          )}
        {draftMarkup.callouts.map((c, i) => {
          const isSel = selected?.kind === "callout" && selected.idx === i;
          const isHov = mkTool === "select" && hover?.kind === "callout" && hover.idx === i;
          return (
            <div
              key={i}
              data-cidx={i}
              className={`callout-tag ${isSel ? "selected" : isHov ? "hovered" : ""}`}
              style={{ left: `${c.x * 100}%`, top: `${c.y * 100}%`, background: c.color }}
            >
              {c.text}
            </div>
          );
        })}
      </div>

      {popOpen && popOpen.target === target && (
        <div
          onPointerDown={(e) => e.stopPropagation()}
          className="absolute flex items-center gap-1 p-1 rounded-lg bg-[#141414] border-2 border-amber-400 shadow-2xl z-30"
          style={{
            left: `${clamp(popOpen.pos.x, 0.05, target === "lb" ? 0.78 : 0.62) * 100}%`,
            top: `${clamp(popOpen.pos.y, 0.12, 0.88) * 100}%`,
            transform: `translate(-8px, -50%) scale(${1 / zoom})`,
            transformOrigin: "left center",
          }}
        >
          <input
            value={popOpen.text}
            onChange={(e) => setPopOpen({ ...popOpen, text: e.target.value })}
            onKeyDown={(e) => {
              if (e.key === "Enter") commitCallout();
              if (e.key === "Escape") setPopOpen(null);
            }}
            placeholder="Label callout…"
            autoFocus
            className="w-[140px] bg-transparent border-none text-white text-[12px] font-semibold outline-none px-1.5"
          />
          <button
            onClick={commitCallout}
            className="px-2 py-0.5 rounded bg-emerald-400/20 border border-emerald-400/50 text-emerald-200 text-[11px] font-bold cursor-pointer"
          >
            {popOpen.editIdx !== null ? "Save" : "Add"}
          </button>
        </div>
      )}
    </>
  );

  const renderToolbar = (widthClass: string, target: "main" | "lb") => (
    <div
      className={`${widthClass} p-3 rounded-2xl bg-[#181818]/94 border-[1.5px] shadow-[0_16px_36px_rgba(0,0,0,0.42)] flex flex-col gap-2 ${
        attSum ? "border-amber-400/55" : "border-[#2b2b2b]"
      }`}
    >
      <div className="flex items-center justify-between gap-1.5 flex-wrap">
        <div className="flex items-center gap-1">
          {(
            [
              ["select", "↖ Move", "V"],
              ["draw", "✏️ Draw", "P"],
              ["arrow", "➜ Arrow", "A"],
              ["circle", "◯ Circle", "O"],
              ["callout", "T Callout", "T"],
            ] as Array<[MarkupTool, string, string]>
          ).map(([tool, label, key]) => (
            <button
              key={tool}
              onClick={() => {
                setPanMode(false);
                onChangeTool(tool);
              }}
              title={`${label} (${key})`}
              className={`px-2 py-1 rounded-[7px] border text-[11px] font-semibold whitespace-nowrap cursor-pointer transition ${
                mkTool === tool && !panMode
                  ? "border-blue-400 bg-blue-400/18 text-blue-100"
                  : "border-[#2b2b2b] bg-[#252526] text-[#e5e5e5] hover:bg-[#2b2b2b]"
              }`}
            >
              {label}
            </button>
          ))}
          <span className="w-px h-4 bg-[#2b2b2b] mx-1" />
          {MARKUP_COLORS.map((col) => {
            const activeCol =
              selected &&
              (selected.kind === "stroke"
                ? draftMarkup.strokes[selected.idx]?.color
                : draftMarkup.callouts[selected.idx]?.color);
            const isAct = (activeCol ?? mkColor) === col;
            return (
              <button
                key={col}
                onClick={() => onChangeColor(col)}
                style={{ backgroundColor: col }}
                className={`w-[15px] h-[15px] rounded-full border-2 cursor-pointer transition ${
                  isAct ? "border-white scale-115" : "border-transparent"
                }`}
                title={`Color ${col}`}
              />
            );
          })}
        </div>

        <div className="flex items-center gap-1">
          <button
            onClick={onDeleteSelected}
            disabled={!hasSel}
            className={`px-2 py-1 rounded-[7px] border text-[11px] font-semibold cursor-pointer ${
              hasSel
                ? "border-[#f06d68]/55 bg-[#f06d68]/18 text-red-200"
                : "border-[#2b2b2b] bg-[#252526] text-[#9d9d9d] opacity-40 pointer-events-none"
            }`}
          >
            Delete
          </button>
          <button
            onClick={onUndo}
            disabled={!canUndo}
            className="px-2 py-1 rounded-[7px] border border-[#2b2b2b] bg-[#252526] hover:bg-[#2b2b2b] text-[11px] font-semibold cursor-pointer disabled:opacity-40 disabled:pointer-events-none"
          >
            Undo
          </button>
          <button
            onClick={onClearAll}
            className="px-2 py-1 rounded-[7px] border border-[#2b2b2b] bg-[#252526] hover:bg-[#2b2b2b] text-[11px] font-semibold cursor-pointer"
          >
            Clear
          </button>
        </div>
      </div>

      <div className="flex items-center gap-2 pl-3 pr-1.5 py-1.5 rounded-xl bg-[#141414] border border-[#383838] focus-within:border-amber-400">
        <input
          value={msg}
          onChange={(e) => setMsg(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") submitThread(target);
          }}
          placeholder="Comment on this markup guide to start a new thread…"
          className="flex-1 min-w-0 bg-transparent border-none text-[13px] text-[#e5e5e5] placeholder:text-[#858585] outline-none"
        />
        <button
          onClick={() => submitThread(target)}
          className="px-3.5 py-1.5 rounded-[10px] bg-amber-400 hover:bg-amber-300 text-[#141414] text-[12px] font-extrabold whitespace-nowrap cursor-pointer"
        >
          + New Thread →
        </button>
      </div>

      <div className="flex items-center justify-between gap-2 flex-wrap">
        <span
          className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border studio-mono text-[10.5px] font-bold ${
            attSum
              ? "bg-amber-400/14 border-amber-400/40 text-amber-200"
              : "bg-slate-400/10 border-[#2b2b2b] text-[#9d9d9d]"
          }`}
        >
          {attSum ? `Guide: ${attSum} @ ${anchorText}` : `No markup yet @ ${anchorText}`}
        </span>
        <span className="text-[10.5px] text-[#9d9d9d] truncate">{hintText}</span>
      </div>
    </div>
  );

  const zoomPct = Math.round(zoom * 100);
  const presetPcts = ZOOM_PRESETS.map((z) => Math.round(z * 100));
  const zoomOptions = Array.from(new Set([...presetPcts, zoomPct])).sort((a, b) => a - b);

  const renderZoomControls = () => (
    <div className="inline-flex items-center gap-1">
      <button
        onClick={() => applyZoomAtCenter(zoomRef.current - ZOOM_STEP)}
        disabled={zoom <= ZOOM_MIN + 0.001}
        title="Zoom out (-)"
        className="px-1.5 py-1 rounded-md bg-[#252526] border border-[#2b2b2b] hover:bg-[#2b2b2b] text-[#e5e5e5] cursor-pointer disabled:opacity-40 disabled:pointer-events-none"
      >
        <ZoomOut className="w-3.5 h-3.5" />
      </button>
      <select
        aria-label="Zoom level"
        value={String(zoomPct)}
        onChange={(e) => {
          const val = parseFloat(e.target.value);
          if (Number.isFinite(val)) applyZoomAtCenter(val / 100);
        }}
        title="Zoom preset"
        className="h-[26px] px-1.5 rounded-md border border-[#2b2b2b] bg-[#252526] hover:bg-[#2b2b2b] text-[#e5e5e5] studio-mono text-[11px] font-semibold cursor-pointer outline-none focus:border-blue-400"
      >
        {zoomOptions.map((pct) => (
          <option key={pct} value={String(pct)}>
            {pct}%
          </option>
        ))}
      </select>
      <button
        onClick={() => applyZoomAtCenter(zoomRef.current + ZOOM_STEP)}
        disabled={zoom >= ZOOM_MAX - 0.001}
        title="Zoom in (+)"
        className="px-1.5 py-1 rounded-md bg-[#252526] border border-[#2b2b2b] hover:bg-[#2b2b2b] text-[#e5e5e5] cursor-pointer disabled:opacity-40 disabled:pointer-events-none"
      >
        <ZoomIn className="w-3.5 h-3.5" />
      </button>
      <button
        onClick={() => setPanMode((v) => !v)}
        title="Pan tool (H) · or hold Alt / middle-click drag"
        className={`inline-flex items-center gap-1 px-2 py-1 rounded-md border text-[11px] font-semibold cursor-pointer ${
          panMode
            ? "border-blue-400 bg-blue-400/18 text-blue-200"
            : "border-[#2b2b2b] bg-[#252526] text-[#9d9d9d] hover:text-white"
        }`}
      >
        <Hand className="w-3 h-3" />
        Pan
      </button>
      <button
        onClick={resetView}
        title="Fit to viewport (0)"
        className={`inline-flex items-center gap-1 px-2 py-1 rounded-md border text-[11px] font-semibold cursor-pointer ${
          isTransformed
            ? "border-blue-400/70 bg-blue-400/16 text-blue-200 hover:bg-blue-400/24"
            : "border-[#2b2b2b] bg-[#252526] text-[#9d9d9d] hover:text-white"
        }`}
      >
        <RotateCcw className="w-3 h-3" />
        Fit
      </button>
    </div>
  );

  const renderViewportOverlays = () => (
    <>
      {/* Live Pipeline Progress + Cancel Overlay (unscaled) */}
      {pipelineJob && (
        <div
          onPointerDown={(e) => e.stopPropagation()}
          className="absolute top-2.5 left-1/2 -translate-x-1/2 z-30 min-w-[300px] max-w-[92%] px-3 py-2 rounded-xl bg-[#141414]/95 border border-blue-400/50 shadow-2xl flex flex-col gap-1.5"
        >
          <div className="flex items-center justify-between gap-3 studio-mono text-[10.5px]">
            <span className="text-blue-200 font-bold truncate">
              Step {pipelineJob.stepIndex}/{pipelineJob.totalSteps} · {pipelineJob.stepLabel} ({pipelineJob.percent}%) · Try {pipelineJob.attempt}/{pipelineJob.maxAttempts}
            </span>
            <button
              onClick={onCancelPipeline}
              className="px-2 py-0.5 rounded bg-red-500/20 border border-red-400/50 text-red-200 font-bold hover:bg-red-500/35 cursor-pointer"
            >
              Cancel
            </button>
          </div>
          <div className="w-full h-1.5 rounded-full bg-[#262626] overflow-hidden">
            <div
              className="h-full bg-blue-400 transition-all duration-200"
              style={{ width: `${pipelineJob.percent}%` }}
            />
          </div>
        </div>
      )}

      {/* Floating Zoom HUD Pill */}
      {isTransformed && (
        <div
          onPointerDown={(e) => e.stopPropagation()}
          className="absolute bottom-2.5 right-2.5 z-30 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#181818]/92 border border-[#2b2b2b] shadow-lg backdrop-blur-sm"
        >
          <span className="studio-mono text-[10.5px] font-bold text-[#e5e5e5] tabular-nums">
            {zoomPct}%
          </span>
          <button
            onClick={resetView}
            title="Fit to viewport (0)"
            className="px-1.5 py-0.5 rounded bg-[#252526] border border-[#2b2b2b] hover:border-blue-400/60 hover:text-blue-200 text-[10px] font-semibold text-[#e5e5e5] cursor-pointer"
          >
            Fit (0)
          </button>
        </div>
      )}
    </>
  );

  const renderFrameContent = (
    idPrefix: string,
    cvRef: React.RefObject<HTMLCanvasElement | null>,
    calloutsRef: React.RefObject<HTMLDivElement | null>,
    target: "main" | "lb",
    fitW: number,
    fitH: number,
  ) => {
    const videoRef = target === "lb" ? lbVideoRef : mainVideoRef;
    const pendingSeekRef = target === "lb" ? lbPendingSeekRef : mainPendingSeekRef;
    return (
      <div
        style={{
          width: fitW,
          height: fitH,
          transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
          transformOrigin: "center center",
        }}
        className={`relative rounded-[14px] overflow-hidden shadow-[0_24px_60px_rgba(0,0,0,0.58)] border border-white/15 shrink-0 ${
          styleKit.transparent ? "studio-checker" : ""
        }`}
      >
        {showRealVideo ? (
          <video
            ref={videoRef}
            src={renderedVideoUrl ?? undefined}
            preload="auto"
            playsInline
            muted
            onLoadedMetadata={(e) => {
              const v = e.currentTarget;
              v.playbackRate = speed;
              pendingSeekRef.current = playhead;
              flushVideoSeek(v, pendingSeekRef);
            }}
            onLoadedData={() => flushVideoSeek(videoRef.current, pendingSeekRef)}
            onSeeked={() => flushVideoSeek(videoRef.current, pendingSeekRef)}
            className="w-full h-full object-contain block bg-black"
          />
        ) : (
          <MathStageSvg
            id={`${idPrefix}_after`}
            sceneKind={beat.sceneKind}
            aspect={aspect}
            mode={mode}
            styleKit={styleKit}
            highlightKey={activeCue?.highlightKey}
            visualEffects={visualEffects}
          />
        )}

        {/* Interactive Markup Canvas */}
        <canvas
          ref={cvRef}
          width={cvW}
          height={cvH}
          {...makeCanvasHandlers(target)}
          style={{
            cursor: isPanning
              ? "grabbing"
              : panMode
                ? "grab"
                : mkTool === "select"
                  ? zoom > 1
                    ? "grab"
                    : "default"
                  : mkTool === "callout"
                    ? "text"
                    : "crosshair",
          }}
          className="absolute inset-0 w-full h-full touch-none z-[5]"
        />

        {renderCalloutLayer(calloutsRef, target)}
      </div>
    );
  };

  return (
    <>
      <section className="flex flex-col items-center gap-2 min-w-0 min-h-0 h-full overflow-hidden">
        <div
          ref={mainViewportRef}
          {...makeViewportHandlers("main")}
          style={{
            cursor: isPanning ? "grabbing" : panMode ? "grab" : undefined,
          }}
          className="flex-1 min-h-0 w-full relative overflow-hidden rounded-[14px] bg-[#111111] border border-[#2b2b2b] flex items-center justify-center"
        >
          {renderFrameContent("stg", mainCvRef, mainCalloutsRef, "main", mainFit.w, mainFit.h)}
          {renderViewportOverlays()}
        </div>

        {/* Transport Bar */}
        <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#181818]/94 border border-[#2b2b2b] flex-wrap justify-center shrink-0">
          <button onClick={onPrevBeat} className="px-2 py-1 rounded-md bg-[#252526] border border-[#2b2b2b] hover:bg-[#2b2b2b] text-[11px] cursor-pointer" title="Previous beat">
            <SkipBack className="w-3.5 h-3.5" />
          </button>
          <button onClick={onTogglePlay} className="inline-flex items-center gap-1.5 px-3.5 py-1 rounded-lg bg-[#e5e5e5] hover:bg-white text-[#141414] text-[11.5px] font-bold cursor-pointer">
            {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            {isPlaying ? "Pause" : "Play"}
          </button>
          <button onClick={onNextBeat} className="px-2 py-1 rounded-md bg-[#252526] border border-[#2b2b2b] hover:bg-[#2b2b2b] text-[11px] cursor-pointer" title="Next beat">
            <SkipForward className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={onToggleLoop}
            className={`inline-flex items-center gap-1 px-2 py-1 rounded-md border text-[11px] font-semibold cursor-pointer ${
              loopBeat
                ? "border-blue-400 bg-blue-400/18 text-blue-200"
                : "border-[#2b2b2b] bg-[#252526] text-[#e5e5e5]"
            }`}
          >
            <Repeat className="w-3 h-3" />
            Loop
          </button>
          <button
            onClick={onToggleSpeed}
            className="px-2 py-1 rounded-md border border-[#2b2b2b] bg-[#252526] studio-mono text-[11px] font-semibold cursor-pointer"
          >
            {speed.toFixed(1)}×
          </button>
          <span className="w-px h-4 bg-[#2b2b2b] mx-0.5" />
          {(["rendered", "wireframe"] as RenderMode[]).map((m) => (
            <button
              key={m}
              onClick={() => onChangeMode(m)}
              className={`px-2 py-1 rounded-md border text-[11px] font-semibold cursor-pointer ${
                mode === m
                  ? "border-blue-400 bg-blue-400/18 text-blue-200"
                  : "border-[#2b2b2b] bg-[#252526] text-[#9d9d9d]"
              }`}
            >
              {m === "rendered" ? "Render" : "Wire"}
            </button>
          ))}
          <button
            onClick={() => setShowGhostThreads((v) => !v)}
            title="Overlay open threads' saved markups as translucent ghosts"
            className={`inline-flex items-center gap-1 px-2 py-1 rounded-md border text-[11px] font-semibold cursor-pointer ${
              showGhostThreads
                ? "border-amber-400 bg-amber-400/18 text-amber-200"
                : "border-[#2b2b2b] bg-[#252526] text-[#9d9d9d] hover:text-white"
            }`}
          >
            <Eye className="w-3 h-3" />
            Threads
          </button>
          <button
            onClick={() => onChangeLightbox(true)}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-[#2b2b2b] bg-[#252526] text-[#e5e5e5] hover:bg-[#2b2b2b] text-[11px] font-semibold cursor-pointer"
          >
            <Maximize2 className="w-3 h-3" />
            Expand
          </button>
          <span className="w-px h-4 bg-[#2b2b2b] mx-0.5" />
          {renderZoomControls()}
          {backendConnected && onRenderDraft && (
            <>
              <span className="w-px h-4 bg-[#2b2b2b] mx-0.5" />
              <button
                onClick={() => onRenderDraft(false)}
                disabled={!!pipelineJob}
                title="Render full chapter Skia draft"
                className="px-2.5 py-1 rounded-md border border-blue-400/45 bg-blue-400/15 hover:bg-blue-400/25 text-blue-100 text-[11px] font-semibold cursor-pointer disabled:opacity-45 disabled:pointer-events-none"
              >
                Render Draft
              </button>
              <button
                onClick={() => onRenderDraft(true)}
                disabled={!!pipelineJob}
                title="Render active beat preview range"
                className="px-2.5 py-1 rounded-md border border-emerald-400/45 bg-emerald-400/14 hover:bg-emerald-400/24 text-emerald-100 text-[11px] font-semibold cursor-pointer disabled:opacity-45 disabled:pointer-events-none"
              >
                Beat Preview
              </button>
            </>
          )}
        </div>

        {renderToolbar("w-full max-w-[760px] shrink-0", "main")}
      </section>

      {/* Expand Lightbox */}
      {lightbox && (
        <div className="fixed inset-0 z-50 bg-[#101010]/92 backdrop-blur-sm flex flex-col items-center justify-center gap-3 p-6">
          <div className="w-full max-w-[1280px] shrink-0 flex items-center justify-between gap-3 flex-wrap">
            <span className="px-3.5 py-1.5 rounded-full bg-[#181818] border border-amber-400/45 text-amber-200 studio-mono text-[12px] font-bold">
              Expanded Frame · Beat {beat.num} ({beat.title}) · Movable Markup Guide
            </span>
            <div className="flex items-center gap-2 flex-wrap">
              <div className="flex items-center gap-1 px-2 py-1 rounded-full bg-[#181818] border border-[#2b2b2b]">
                {renderZoomControls()}
              </div>
              <button
                onClick={() => {
                  setPopOpen(null);
                  onChangeLightbox(false);
                }}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-[#e5e5e5] text-[#141414] text-[13px] font-bold cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
                Close (Esc)
              </button>
            </div>
          </div>
          <div
            ref={lbViewportRef}
            {...makeViewportHandlers("lb")}
            style={{
              cursor: isPanning ? "grabbing" : panMode ? "grab" : undefined,
            }}
            className="flex-1 min-h-0 w-full max-w-[1280px] relative overflow-hidden rounded-[14px] bg-[#111111] border border-[#2b2b2b] flex items-center justify-center"
          >
            {renderFrameContent("lb", lbCvRef, lbCalloutsRef, "lb", lbFit.w, lbFit.h)}
            {renderViewportOverlays()}
          </div>
          {renderToolbar("w-full max-w-[1080px] shrink-0", "lb")}
        </div>
      )}
    </>
  );
}
