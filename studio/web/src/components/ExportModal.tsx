import { Check, Download, X } from "lucide-react";
import { useState } from "react";
import type { AspectRatio } from "../types/studio";

interface ExportModalProps {
  open: boolean;
  aspect: AspectRatio;
  onClose: () => void;
}

export function ExportModal({ open, aspect, onClose }: ExportModalProps) {
  const [muxedMp4, setMuxedMp4] = useState(true);
  const [rgbaMov, setRgbaMov] = useState(true);
  const [perChapter, setPerChapter] = useState(false);
  const [captions, setCaptions] = useState(true);
  const [fps, setFps] = useState("60");
  const [width, setWidth] = useState(aspect === "16:9" ? "1920" : "1080");
  const [height, setHeight] = useState(aspect === "16:9" ? "1080" : "1920");
  const [status, setStatus] = useState<"idle" | "running" | "done">("idle");

  if (!open) return null;

  const runExport = () => {
    setStatus("running");
    setTimeout(() => {
      setStatus("done");
      setTimeout(() => setStatus("idle"), 1600);
    }, 900);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[2px] flex items-start justify-end p-6 pt-20"
      onClick={onClose}
    >
      <div
        className="w-full max-w-[460px] rounded-2xl bg-[#181818]/98 border border-[#383838] shadow-[0_30px_70px_rgba(0,0,0,0.75)] p-5 flex flex-col gap-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[#2b2b2b] pb-3">
          <div className="flex items-center gap-2">
            <Download className="w-4 h-4 text-blue-400" />
            <h3 className="studio-serif text-[18px] font-bold">Export Pipeline</h3>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg bg-[#252526] border border-[#333333] text-[#9d9d9d] hover:text-white cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="grid grid-cols-3 gap-2">
          <label className="flex flex-col gap-1 text-[11px] text-[#9d9d9d]">
            Width (px)
            <input
              value={width}
              onChange={(e) => setWidth(e.target.value)}
              className="rounded-lg bg-[#141414] border border-[#383838] px-2.5 py-1.5 studio-mono text-[12px] text-white outline-none"
            />
          </label>
          <label className="flex flex-col gap-1 text-[11px] text-[#9d9d9d]">
            Height (px)
            <input
              value={height}
              onChange={(e) => setHeight(e.target.value)}
              className="rounded-lg bg-[#141414] border border-[#383838] px-2.5 py-1.5 studio-mono text-[12px] text-white outline-none"
            />
          </label>
          <label className="flex flex-col gap-1 text-[11px] text-[#9d9d9d]">
            FPS
            <select
              value={fps}
              onChange={(e) => setFps(e.target.value)}
              className="rounded-lg bg-[#141414] border border-[#383838] px-2 py-1.5 studio-mono text-[12px] text-white outline-none"
            >
              <option value="30">30 fps</option>
              <option value="60">60 fps</option>
            </select>
          </label>
        </div>

        <div className="flex flex-col gap-2.5 text-[13.5px]">
          <label className="flex items-center gap-2.5 p-2.5 rounded-xl bg-[#1f1f1f] border border-[#2b2b2b] cursor-pointer">
            <input type="checkbox" checked={muxedMp4} onChange={(e) => setMuxedMp4(e.target.checked)} />
            <span>Muxed MP4 (with -16 LUFS voiceover)</span>
          </label>
          <label className="flex items-center gap-2.5 p-2.5 rounded-xl bg-[#1f1f1f] border border-[#2b2b2b] cursor-pointer">
            <input type="checkbox" checked={rgbaMov} onChange={(e) => setRgbaMov(e.target.checked)} />
            <span>Transparent RGBA .mov overlay (Resolve / Premiere)</span>
          </label>
          <label className="flex items-center gap-2.5 p-2.5 rounded-xl bg-[#1f1f1f] border border-[#2b2b2b] cursor-pointer">
            <input type="checkbox" checked={perChapter} onChange={(e) => setPerChapter(e.target.checked)} />
            <span>Separate per-chapter files</span>
          </label>
          <label className="flex items-center gap-2.5 p-2.5 rounded-xl bg-[#1f1f1f] border border-[#2b2b2b] cursor-pointer">
            <input type="checkbox" checked={captions} onChange={(e) => setCaptions(e.target.checked)} />
            <span>SRT / VTT captions from aligned word IDs</span>
          </label>
        </div>

        <button
          onClick={runExport}
          disabled={status === "running"}
          className="w-full py-2.5 rounded-full bg-[#e5e5e5] hover:bg-white text-[#141414] text-[13.5px] font-bold flex items-center justify-center gap-2 transition cursor-pointer disabled:opacity-70"
        >
          {status === "idle" && "Queue Export →"}
          {status === "running" && "Encoding previews via mock pipeline…"}
          {status === "done" && (
            <>
              <Check className="w-4 h-4" />
              Queued ✓ (demo)
            </>
          )}
        </button>
      </div>
    </div>
  );
}
