import type {
  MarkupBundle,
  MarkupCallout,
  MarkupDrag,
  MarkupHover,
  MarkupSelection,
  MarkupStroke,
  MarkupTool,
  NormPoint,
} from "../types/studio";

export function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

export function cloneMarkupBundle(bundle: MarkupBundle): MarkupBundle {
  return {
    strokes: bundle.strokes.map((s) =>
      s.tool === "draw"
        ? { ...s, pts: s.pts.map((pt) => ({ ...pt })) }
        : { ...s },
    ),
    callouts: bundle.callouts.map((c) => ({ ...c })),
  };
}

export function cloneMarkupItem(
  item: MarkupStroke | MarkupCallout,
): MarkupStroke | MarkupCallout {
  if ("text" in item) return { ...item };
  return item.tool === "draw"
    ? { ...item, pts: item.pts.map((pt) => ({ ...pt })) }
    : { ...item };
}

export function attachSummaryOf(bundle: MarkupBundle): string {
  const parts: string[] = [];
  if (bundle.strokes.length) {
    parts.push(`${bundle.strokes.length} stroke${bundle.strokes.length > 1 ? "s" : ""}`);
  }
  if (bundle.callouts.length) {
    parts.push(`${bundle.callouts.length} callout${bundle.callouts.length > 1 ? "s" : ""}`);
  }
  return parts.join(" + ");
}

export function distToSeg(
  px: number,
  py: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len2 = dx * dx + dy * dy;
  const t = len2 ? clamp(((px - x1) * dx + (py - y1) * dy) / len2, 0, 1) : 0;
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

export function strokeBBoxNorm(s: MarkupStroke): {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
} {
  if (s.tool === "draw") {
    let minX = 1;
    let minY = 1;
    let maxX = 0;
    let maxY = 0;
    for (const pt of s.pts) {
      if (pt.x < minX) minX = pt.x;
      if (pt.y < minY) minY = pt.y;
      if (pt.x > maxX) maxX = pt.x;
      if (pt.y > maxY) maxY = pt.y;
    }
    if (!s.pts.length) return { minX: 0, minY: 0, maxX: 0, maxY: 0 };
    return { minX, minY, maxX, maxY };
  }
  return {
    minX: Math.min(s.x1, s.x2),
    minY: Math.min(s.y1, s.y2),
    maxX: Math.max(s.x1, s.x2),
    maxY: Math.max(s.y1, s.y2),
  };
}

export function hitTest(
  cv: HTMLCanvasElement,
  calloutLayerEl: HTMLElement | null,
  clientX: number,
  clientY: number,
  p: NormPoint,
  strokes: MarkupStroke[],
  selected: MarkupSelection | null,
): MarkupHover | null {
  const W = cv.width;
  const H = cv.height;
  const px = p.x * W;
  const py = p.y * H;
  const scale = Math.max(1, W / 620);
  const hr = 15 * scale;
  const segTol = 13 * scale;

  // 1. Selected stroke handles first
  if (selected && selected.kind === "stroke" && strokes[selected.idx]) {
    const s = strokes[selected.idx];
    const idx = selected.idx;
    if (s.tool === "arrow") {
      if (Math.hypot(px - s.x2 * W, py - s.y2 * H) <= hr) {
        return { kind: "stroke", idx, handle: "end" };
      }
      if (Math.hypot(px - s.x1 * W, py - s.y1 * H) <= hr) {
        return { kind: "stroke", idx, handle: "start" };
      }
    } else if (s.tool === "circle") {
      const bb = strokeBBoxNorm(s);
      const corners: Array<[string, number, number]> = [
        ["nw", bb.minX * W - 4, bb.minY * H - 4],
        ["ne", bb.maxX * W + 4, bb.minY * H - 4],
        ["sw", bb.minX * W - 4, bb.maxY * H + 4],
        ["se", bb.maxX * W + 4, bb.maxY * H + 4],
      ];
      for (const [h, hx, hy] of corners) {
        if (Math.hypot(px - hx, py - hy) <= hr) {
          return { kind: "stroke", idx, handle: h };
        }
      }
    }
  }

  // 2. Callout tags via DOM bounding rects (accurate under any CSS scaling)
  if (calloutLayerEl) {
    const tags = calloutLayerEl.querySelectorAll<HTMLElement>("[data-cidx]");
    for (let i = tags.length - 1; i >= 0; i--) {
      const r = tags[i].getBoundingClientRect();
      if (
        clientX >= r.left - 4 &&
        clientX <= r.right + 4 &&
        clientY >= r.top - 4 &&
        clientY <= r.bottom + 4
      ) {
        return {
          kind: "callout",
          idx: parseInt(tags[i].dataset.cidx || "0", 10),
          handle: "body",
        };
      }
    }
  }

  // 3. Strokes topmost-first
  for (let i = strokes.length - 1; i >= 0; i--) {
    const s = strokes[i];
    if (s.tool === "arrow") {
      if (distToSeg(px, py, s.x1 * W, s.y1 * H, s.x2 * W, s.y2 * H) <= segTol) {
        return { kind: "stroke", idx: i, handle: "body" };
      }
    } else if (s.tool === "circle") {
      const cx = ((s.x1 + s.x2) / 2) * W;
      const cy = ((s.y1 + s.y2) / 2) * H;
      const rx = Math.max(10 * scale, (Math.abs(s.x2 - s.x1) * W) / 2);
      const ry = Math.max(10 * scale, (Math.abs(s.y2 - s.y1) * H) / 2);
      if (Math.hypot((px - cx) / rx, (py - cy) / ry) <= 1.18) {
        return { kind: "stroke", idx: i, handle: "body" };
      }
    } else if (s.tool === "draw" && s.pts.length) {
      if (s.pts.length === 1) {
        if (Math.hypot(px - s.pts[0].x * W, py - s.pts[0].y * H) <= segTol) {
          return { kind: "stroke", idx: i, handle: "body" };
        }
      } else {
        for (let j = 1; j < s.pts.length; j++) {
          if (
            distToSeg(
              px,
              py,
              s.pts[j - 1].x * W,
              s.pts[j - 1].y * H,
              s.pts[j].x * W,
              s.pts[j].y * H,
            ) <= segTol
          ) {
            return { kind: "stroke", idx: i, handle: "body" };
          }
        }
      }
    }
  }

  return null;
}

export function cursorForHit(hit: MarkupHover | null): string {
  if (!hit) return "default";
  if (hit.handle === "start" || hit.handle === "end") return "grab";
  if (hit.handle === "nw" || hit.handle === "se") return "nwse-resize";
  if (hit.handle === "ne" || hit.handle === "sw") return "nesw-resize";
  return "move";
}

export function applyDragToTarget(
  drag: MarkupDrag,
  p: NormPoint,
  bundle: MarkupBundle,
): MarkupBundle {
  const dx = p.x - drag.startPos.x;
  const dy = p.y - drag.startPos.y;
  const next = cloneMarkupBundle(bundle);

  if (drag.kind === "callout" && "text" in drag.orig) {
    if (!next.callouts[drag.idx]) return bundle;
    next.callouts[drag.idx] = {
      ...next.callouts[drag.idx],
      x: clamp(drag.orig.x + dx, 0.02, 0.96),
      y: clamp(drag.orig.y + dy, 0.04, 0.96),
    };
    return next;
  }

  if (drag.kind === "stroke" && !("text" in drag.orig)) {
    const o = drag.orig;
    if (!next.strokes[drag.idx]) return bundle;
    if (drag.handle === "body") {
      const bb = strokeBBoxNorm(o);
      const cdx = clamp(dx, 0.01 - bb.minX, 0.99 - bb.maxX);
      const cdy = clamp(dy, 0.01 - bb.minY, 0.99 - bb.maxY);
      if (o.tool === "draw") {
        next.strokes[drag.idx] = {
          ...o,
          pts: o.pts.map((pt) => ({ x: pt.x + cdx, y: pt.y + cdy })),
        };
      } else {
        next.strokes[drag.idx] = {
          ...o,
          x1: o.x1 + cdx,
          x2: o.x2 + cdx,
          y1: o.y1 + cdy,
          y2: o.y2 + cdy,
        };
      }
    } else if (o.tool === "arrow") {
      if (drag.handle === "start") {
        next.strokes[drag.idx] = {
          ...o,
          x1: clamp(o.x1 + dx, 0.01, 0.99),
          y1: clamp(o.y1 + dy, 0.01, 0.99),
        };
      } else if (drag.handle === "end") {
        next.strokes[drag.idx] = {
          ...o,
          x2: clamp(o.x2 + dx, 0.01, 0.99),
          y2: clamp(o.y2 + dy, 0.01, 0.99),
        };
      }
    } else if (o.tool === "circle") {
      const bb = strokeBBoxNorm(o);
      let { minX, minY, maxX, maxY } = bb;
      const minS = 0.025;
      if (drag.handle === "nw" || drag.handle === "sw") {
        minX = clamp(bb.minX + dx, 0.01, maxX - minS);
      }
      if (drag.handle === "ne" || drag.handle === "se") {
        maxX = clamp(bb.maxX + dx, minX + minS, 0.99);
      }
      if (drag.handle === "nw" || drag.handle === "ne") {
        minY = clamp(bb.minY + dy, 0.01, maxY - minS);
      }
      if (drag.handle === "sw" || drag.handle === "se") {
        maxY = clamp(bb.maxY + dy, minY + minS, 0.99);
      }
      next.strokes[drag.idx] = { ...o, x1: minX, y1: minY, x2: maxX, y2: maxY };
    }
  }

  return next;
}

function drawHandle(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
): void {
  ctx.save();
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = "#ffffff";
  ctx.fill();
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = "#0f1116";
  ctx.stroke();
  ctx.restore();
}

function traceStrokePath(
  ctx: CanvasRenderingContext2D,
  s: MarkupStroke,
  W: number,
  H: number,
): void {
  if (s.tool === "draw" && s.pts.length > 1) {
    ctx.beginPath();
    ctx.moveTo(s.pts[0].x * W, s.pts[0].y * H);
    for (let i = 1; i < s.pts.length; i++) {
      ctx.lineTo(s.pts[i].x * W, s.pts[i].y * H);
    }
    ctx.stroke();
  } else if (s.tool === "arrow") {
    const x1 = s.x1 * W;
    const y1 = s.y1 * H;
    const x2 = s.x2 * W;
    const y2 = s.y2 * H;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
    const a = Math.atan2(y2 - y1, x2 - x1);
    const hl = Math.max(12, W * 0.022);
    ctx.beginPath();
    ctx.moveTo(x2, y2);
    ctx.lineTo(x2 - hl * Math.cos(a - 0.45), y2 - hl * Math.sin(a - 0.45));
    ctx.lineTo(x2 - hl * Math.cos(a + 0.45), y2 - hl * Math.sin(a + 0.45));
    ctx.closePath();
    ctx.fill();
  } else if (s.tool === "circle") {
    ctx.beginPath();
    ctx.ellipse(
      ((s.x1 + s.x2) / 2) * W,
      ((s.y1 + s.y2) / 2) * H,
      Math.max(8, (Math.abs(s.x2 - s.x1) * W) / 2),
      Math.max(8, (Math.abs(s.y2 - s.y1) * H) / 2),
      0,
      0,
      Math.PI * 2,
    );
    ctx.stroke();
  }
}

export function drawMarkupCanvas(
  cv: HTMLCanvasElement,
  opts: {
    strokes: MarkupStroke[];
    tempStroke: MarkupStroke | null;
    selected: MarkupSelection | null;
    hover: MarkupHover | null;
    mkTool: MarkupTool;
    ghostBundles?: MarkupBundle[];
  },
): void {
  const ctx = cv.getContext("2d");
  if (!ctx) return;
  const W = cv.width;
  const H = cv.height;
  const lw = Math.max(3, W * 0.0055);
  ctx.clearRect(0, 0, W, H);

  // Translucent ghost markups from open comment threads
  if (opts.ghostBundles?.length) {
    ctx.save();
    ctx.globalAlpha = 0.32;
    ctx.setLineDash([7, 5]);
    for (const gb of opts.ghostBundles) {
      for (const gs of gb.strokes) {
        ctx.strokeStyle = gs.color;
        ctx.fillStyle = gs.color;
        ctx.lineWidth = Math.max(2.5, lw * 0.85);
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        traceStrokePath(ctx, gs, W, H);
      }
    }
    ctx.restore();
  }

  const all = opts.tempStroke ? [...opts.strokes, opts.tempStroke] : opts.strokes;
  all.forEach((s, i) => {
    const isHovered =
      opts.mkTool === "select" &&
      opts.hover?.kind === "stroke" &&
      opts.hover.idx === i;
    const isSel =
      opts.selected?.kind === "stroke" && opts.selected.idx === i;
    if (isHovered && !isSel) {
      ctx.save();
      ctx.strokeStyle = "rgba(255,255,255,0.42)";
      ctx.fillStyle = "rgba(255,255,255,0.42)";
      ctx.lineWidth = lw + 6;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      traceStrokePath(ctx, s, W, H);
      ctx.restore();
    }
    ctx.save();
    ctx.strokeStyle = s.color;
    ctx.fillStyle = s.color;
    ctx.lineWidth = lw;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    traceStrokePath(ctx, s, W, H);
    ctx.restore();
  });

  if (opts.selected?.kind === "stroke" && opts.strokes[opts.selected.idx]) {
    const s = opts.strokes[opts.selected.idx];
    const hr = Math.max(6, Math.min(10, W * 0.0085));
    if (s.tool === "arrow") {
      ctx.save();
      ctx.setLineDash([5, 4]);
      ctx.lineWidth = 1.6;
      ctx.strokeStyle = "rgba(15,17,22,0.7)";
      ctx.beginPath();
      ctx.moveTo(s.x1 * W, s.y1 * H);
      ctx.lineTo(s.x2 * W, s.y2 * H);
      ctx.stroke();
      ctx.strokeStyle = "#fbbf24";
      ctx.lineDashOffset = 4;
      ctx.beginPath();
      ctx.moveTo(s.x1 * W, s.y1 * H);
      ctx.lineTo(s.x2 * W, s.y2 * H);
      ctx.stroke();
      ctx.restore();
      drawHandle(ctx, s.x1 * W, s.y1 * H, hr);
      drawHandle(ctx, s.x2 * W, s.y2 * H, hr);
    } else if (s.tool === "circle") {
      const bb = strokeBBoxNorm(s);
      const bx = bb.minX * W - 4;
      const by = bb.minY * H - 4;
      const bw = (bb.maxX - bb.minX) * W + 8;
      const bh = (bb.maxY - bb.minY) * H + 8;
      ctx.save();
      ctx.setLineDash([5, 4]);
      ctx.lineWidth = 2;
      ctx.strokeStyle = "rgba(15,17,22,0.75)";
      ctx.strokeRect(bx, by, bw, bh);
      ctx.lineWidth = 1.6;
      ctx.strokeStyle = "#fbbf24";
      ctx.strokeRect(bx, by, bw, bh);
      ctx.restore();
      drawHandle(ctx, bx, by, hr);
      drawHandle(ctx, bx + bw, by, hr);
      drawHandle(ctx, bx, by + bh, hr);
      drawHandle(ctx, bx + bw, by + bh, hr);
    } else if (s.tool === "draw" && s.pts.length) {
      const bb = strokeBBoxNorm(s);
      const bx = bb.minX * W - 8;
      const by = bb.minY * H - 8;
      const bw = (bb.maxX - bb.minX) * W + 16;
      const bh = (bb.maxY - bb.minY) * H + 16;
      ctx.save();
      ctx.setLineDash([5, 4]);
      ctx.lineWidth = 2;
      ctx.strokeStyle = "rgba(15,17,22,0.75)";
      ctx.strokeRect(bx, by, bw, bh);
      ctx.lineWidth = 1.6;
      ctx.strokeStyle = "#fbbf24";
      ctx.strokeRect(bx, by, bw, bh);
      ctx.restore();
      const dr = Math.max(3.5, hr * 0.62);
      for (const [hx, hy] of [
        [bx, by],
        [bx + bw, by],
        [bx, by + bh],
        [bx + bw, by + bh],
      ]) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(hx, hy, dr, 0, Math.PI * 2);
        ctx.fillStyle = "#fbbf24";
        ctx.fill();
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = "#0f1116";
        ctx.stroke();
        ctx.restore();
      }
    }
  }
}
