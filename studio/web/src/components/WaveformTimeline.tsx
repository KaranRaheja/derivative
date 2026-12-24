import { useMemo, useRef, useState } from "react";
import {
  CUE_COLOR_CLASSES,
  type Beat,
  type Cue,
  type WordToken,
} from "../types/studio";
import { getBeatTimingBounds, getCueTimes } from "../utils/mathNormalizer";

interface WaveformTimelineProps {
  beats: Beat[];
  allBeats: Beat[];
  cues: Cue[];
  words: WordToken[];
  duration: number;
  playhead: number;
  activeBeatId: string;
  activeCueId: string;
  onSeek: (timeSec: number) => void;
  onScrubStart?: () => void;
  onSelectCue: (cue: Cue) => void;
}

export function WaveformTimeline({
  beats,
  allBeats,
  cues,
  words,
  duration,
  playhead,
  activeBeatId,
  activeCueId,
  onSeek,
  onScrubStart,
  onSelectCue,
}: WaveformTimelineProps) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const draggingRef = useRef(false);
  const [isScrubbing, setIsScrubbing] = useState(false);

  const safeDuration = Math.max(0.01, duration);

  const waveBars = useMemo(
    () =>
      Array.from({ length: 190 }, (_, i) =>
        Math.max(5, Math.abs(Math.sin(i * 0.22) * 32 + Math.cos(i * 0.74) * 14)),
      ),
    [],
  );

  const seekFromClientX = (clientX: number) => {
    const el = wrapRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const frac = Math.max(0, Math.min(1, (clientX - r.left) / Math.max(1, r.width)));
    onSeek(+(frac * safeDuration).toFixed(2));
  };

  const activeBeat = allBeats.find((b) => b.id === activeBeatId);
  const playheadPct = Math.max(0, Math.min(100, (playhead / safeDuration) * 100));

  return (
    <div className="h-[106px] shrink-0 px-4 py-2.5 rounded-[16px] bg-[#181818]/94 border border-[#2b2b2b] shadow-[0_16px_40px_rgba(0,0,0,0.36)] flex flex-col justify-between gap-1.5">
      <div
        ref={wrapRef}
        onPointerDown={(e) => {
          draggingRef.current = true;
          setIsScrubbing(true);
          e.currentTarget.setPointerCapture(e.pointerId);
          onScrubStart?.();
          seekFromClientX(e.clientX);
        }}
        onPointerMove={(e) => {
          if (draggingRef.current) seekFromClientX(e.clientX);
        }}
        onPointerUp={() => {
          draggingRef.current = false;
          setIsScrubbing(false);
        }}
        onPointerCancel={() => {
          draggingRef.current = false;
          setIsScrubbing(false);
        }}
        onLostPointerCapture={() => {
          draggingRef.current = false;
          setIsScrubbing(false);
        }}
        className={`relative h-[58px] rounded-[9px] bg-[#141414] border border-[#2b2b2b] overflow-hidden touch-none select-none ${
          isScrubbing ? "cursor-ew-resize" : "cursor-pointer"
        }`}
      >
        <svg
          viewBox="0 0 1800 60"
          preserveAspectRatio="none"
          className="absolute inset-0 w-full h-full opacity-30 pointer-events-none"
        >
          {waveBars.map((h, i) => (
            <rect
              key={i}
              x={i * 9.5}
              y={(60 - h) / 2}
              width="4"
              height={h.toFixed(1)}
              rx="2"
              fill="#7a7a7a"
            />
          ))}
        </svg>

        {beats.map((b) => {
          const bd = getBeatTimingBounds(b, words);
          const left = (bd.start / safeDuration) * 100;
          const width = Math.max(2, ((bd.end - bd.start) / safeDuration) * 100);
          return (
            <div
              key={b.id}
              style={{ left: `${left}%`, width: `${width}%` }}
              className={`absolute top-1 bottom-1 rounded-md px-2 py-0.5 studio-mono text-[10.5px] font-bold border pointer-events-none truncate ${
                b.id === activeBeatId
                  ? "border-blue-400/50 bg-blue-400/10 text-blue-100"
                  : b.renderStale
                    ? "border-amber-400/35 bg-amber-400/6 text-amber-200/80"
                    : "border-white/8 bg-white/[0.03] text-slate-300/75"
              }`}
            >
              {b.num} {b.title}
            </div>
          );
        })}

        {cues.map((c) => {
          const tm = getCueTimes(c, allBeats, words);
          const left = (tm.start / safeDuration) * 100;
          const width = Math.max(2.2, ((tm.end - tm.start) / safeDuration) * 100);
          return (
            <button
              key={c.id}
              onPointerDown={(e) => {
                e.stopPropagation();
                onSelectCue(c);
              }}
              style={{ left: `${left}%`, width: `${width}%` }}
              className={`absolute bottom-1.5 h-[18px] rounded-[5px] px-1.5 studio-mono text-[9.5px] font-bold flex items-center whitespace-nowrap overflow-hidden z-10 border border-black/35 cursor-pointer ${
                CUE_COLOR_CLASSES[c.color].span
              } ${c.id === activeCueId ? "ring-2 ring-white z-20" : ""}`}
            >
              {c.anchor.kind === "pause_after" ? "⏸" : tm.startLabel}
            </button>
          );
        })}

        <div
          style={{ left: `${playheadPct}%` }}
          className="absolute top-0 bottom-0 w-[3px] bg-white pointer-events-none z-30 shadow-[0_0_8px_rgba(255,255,255,0.7)]"
        />
        {isScrubbing && (
          <div
            style={{ left: `clamp(28px, ${playheadPct}%, calc(100% - 28px))` }}
            className="absolute top-1 -translate-x-1/2 px-1.5 py-0.5 rounded bg-white text-[#141414] studio-mono text-[10px] font-bold whitespace-nowrap pointer-events-none z-40 shadow-md"
          >
            {playhead.toFixed(2)}s
          </div>
        )}
      </div>

      <div className="flex items-center justify-between gap-2 studio-mono text-[11px] text-[#9d9d9d]">
        <span>
          {playhead.toFixed(2).padStart(5, "0")}s / {duration.toFixed(2)}s · Beat{" "}
          {activeBeat?.num ?? "01"} ({activeBeat?.voiceSource === "voice" ? "My Voice" : "TTS Draft"})
        </span>
        <span className="truncate hidden sm:inline">
          <span className="inline-block w-2 h-2 rounded-full bg-emerald-400 mr-1.5" />
          Space Play · ←/→ Step · V Move · P Draw · A Arrow · O Circle · T Callout · Del · ⌘Z
        </span>
      </div>
    </div>
  );
}
