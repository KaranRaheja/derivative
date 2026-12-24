import { Check, Plus, Upload, Volume2 } from "lucide-react";
import { useState } from "react";
import type { Beat, PronunciationEntry } from "../types/studio";

interface VoiceAudioViewProps {
  beats: Beat[];
  dict: PronunciationEntry[];
  onSelectTake: (beatId: string, takeId: string) => void;
  onAddDictEntry: (symbol: string, spoken: string) => void;
  onApplyAudioSwap: () => void;
}

export function VoiceAudioView({
  beats,
  dict,
  onSelectTake,
  onAddDictEntry,
  onApplyAudioSwap,
}: VoiceAudioViewProps) {
  const [sym, setSym] = useState("");
  const [spoken, setSpoken] = useState("");
  const [swapApplied, setSwapApplied] = useState(false);

  const addEntry = () => {
    if (!sym.trim() || !spoken.trim()) return;
    onAddDictEntry(sym.trim(), spoken.trim());
    setSym("");
    setSpoken("");
  };

  return (
    <div className="flex-1 grid grid-cols-1 lg:grid-cols-2 gap-6 px-6 py-4 overflow-y-auto studio-scroll content-start">
      {/* Per-Beat Takes & Loudness Normalization */}
      <div className="p-6 rounded-[20px] bg-[#181818]/94 border border-[#2b2b2b] flex flex-col gap-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="studio-serif text-[21px] font-bold">Per-Beat Voice Takes</h2>
            <p className="text-[12px] text-[#9d9d9d]">
              Mixed TTS + recorded takes auto-normalized to <span className="studio-mono text-emerald-300">-16.0 LUFS</span>
            </p>
          </div>
          <Volume2 className="w-5 h-5 text-emerald-400" />
        </div>

        <table className="w-full border-collapse text-[13px]">
          <thead>
            <tr className="border-b border-[#2b2b2b] text-[#9d9d9d] text-[11px] uppercase tracking-wider text-left">
              <th className="py-2 pr-2">Beat</th>
              <th className="py-2 pr-2">Active Take</th>
              <th className="py-2 pr-2">Pause</th>
              <th className="py-2">LUFS</th>
            </tr>
          </thead>
          <tbody>
            {beats.map((b) => {
              const effPause = Math.max(0, b.pauseAfter.durationSec + b.pauseAfter.trimOffsetSec);
              const activeTake = b.takes.find((t) => t.id === b.activeTakeId) ?? b.takes[0];
              return (
                <tr key={b.id} className="border-b border-[#2a2d2e]">
                  <td className="py-3 pr-2 font-semibold whitespace-nowrap">
                    {b.num} {b.title}
                  </td>
                  <td className="py-3 pr-2">
                    <select
                      value={b.activeTakeId}
                      onChange={(e) => onSelectTake(b.id, e.target.value)}
                      className="rounded-lg bg-[#141414] border border-[#363636] px-2 py-1 studio-mono text-[11.5px] text-white outline-none"
                    >
                      {b.takes.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.source === "voice" ? "🎙" : "🔊"} {t.label} ({t.durationSec.toFixed(1)}s)
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="py-3 pr-2 studio-mono text-[11.5px] text-[#cccccc]">
                    {effPause.toFixed(1)}s
                    <span className="ml-1 text-[9.5px] text-[#858585]">
                      ({b.pauseAfter.kind === "natural" ? "trim" : "synth"})
                    </span>
                  </td>
                  <td className="py-3 studio-mono text-[11.5px] text-emerald-300">
                    {activeTake.lufs.toFixed(1)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Right Column: Pronunciation Dict + Smart Audio Swap */}
      <div className="flex flex-col gap-5">
        <div className="p-6 rounded-[20px] bg-[#181818]/94 border border-[#2b2b2b] flex flex-col gap-3">
          <div>
            <h2 className="studio-serif text-[21px] font-bold">
              Spoken-Form Math Dictionary
            </h2>
            <p className="text-[12px] text-[#9d9d9d]">
              Keeps equations crisp visually while Kokoro TTS &amp; WhisperX speak/align naturally
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {dict.map((d) => (
              <span
                key={d.symbol}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#252526] border border-[#383838] text-[12px]"
              >
                <strong className="text-amber-300">{d.symbol}</strong>
                <span className="text-[#858585]">→</span>
                <span className="studio-mono text-[11px] text-[#cccccc]">"{d.spoken}"</span>
              </span>
            ))}
          </div>
          <div className="flex gap-2 pt-1">
            <input
              value={sym}
              onChange={(e) => setSym(e.target.value)}
              placeholder="Symbol (e.g. θ)"
              className="w-[130px] rounded-lg bg-[#141414] border border-[#383838] px-2.5 py-1.5 text-[12px] text-white outline-none"
            />
            <input
              value={spoken}
              onChange={(e) => setSpoken(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") addEntry();
              }}
              placeholder='Spoken form (e.g. "theta")'
              className="flex-1 rounded-lg bg-[#141414] border border-[#383838] px-2.5 py-1.5 text-[12px] text-white outline-none"
            />
            <button
              onClick={addEntry}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-blue-400/18 border border-blue-400/45 text-blue-200 text-[12px] font-bold cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Add
            </button>
          </div>
        </div>

        <div className="p-6 rounded-[20px] bg-[#181818]/94 border border-[#2b2b2b] flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="studio-serif text-[21px] font-bold">Smart Audio Swap</h2>
              <p className="text-[12px] text-[#9d9d9d]">
                Drop a final full voiceover — WhisperX re-aligns every word &amp; pause ID automatically
              </p>
            </div>
            <Upload className="w-5 h-5 text-blue-400" />
          </div>

          <div className="rounded-xl bg-[#141414] border border-[#2b2b2b] overflow-hidden">
            <table className="w-full text-[12px] studio-mono">
              <thead className="bg-[#181818] text-[#9d9d9d] text-left">
                <tr>
                  <th className="px-3 py-2">Beat</th>
                  <th className="px-3 py-2">Old</th>
                  <th className="px-3 py-2">New Aligned</th>
                  <th className="px-3 py-2">Δ</th>
                </tr>
              </thead>
              <tbody>
                <tr className="border-t border-[#2a2d2e]">
                  <td className="px-3 py-2 font-sans font-semibold text-white">01 Intro</td>
                  <td className="px-3 py-2 text-[#9d9d9d]">0.0–3.8s</td>
                  <td className="px-3 py-2 text-emerald-300">0.0–4.1s</td>
                  <td className="px-3 py-2 text-amber-300">+0.3s</td>
                </tr>
                <tr className="border-t border-[#2a2d2e]">
                  <td className="px-3 py-2 font-sans font-semibold text-white">02 Problem</td>
                  <td className="px-3 py-2 text-[#9d9d9d]">3.8–8.2s</td>
                  <td className="px-3 py-2 text-emerald-300">4.1–8.9s</td>
                  <td className="px-3 py-2 text-amber-300">+0.4s</td>
                </tr>
              </tbody>
            </table>
          </div>

          <button
            onClick={() => {
              onApplyAudioSwap();
              setSwapApplied(true);
            }}
            className="self-end inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#e5e5e5] hover:bg-white text-[#141414] text-[12.5px] font-bold cursor-pointer"
          >
            {swapApplied ? (
              <>
                <Check className="w-3.5 h-3.5" />
                Applied to timeline.json (beats marked stale)
              </>
            ) : (
              "Apply to timeline.json →"
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
