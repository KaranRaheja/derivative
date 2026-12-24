import { FilePlus2, Mic, Scissors, Square, Upload, Volume2, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  CUE_COLOR_CLASSES,
  type Beat,
  type Cue,
  type PickingCueState,
  type PronunciationEntry,
  type WordToken,
} from "../types/studio";
import { effectiveSpoken, hasMathNotation } from "../utils/mathNormalizer";
import { parseScriptToBeats, SAMPLE_SCRIPTS } from "../utils/scriptParser";

interface ScriptPanelProps {
  beats: Beat[];
  words: WordToken[];
  cues: Cue[];
  dict: PronunciationEntry[];
  activeBeatId: string;
  playhead: number;
  isPlaying: boolean;
  pickingCue: PickingCueState | null;
  onCancelPicking: () => void;
  onWordClick: (word: WordToken) => void;
  onPauseClick: (beatId: string) => void;
  onSaveBeatText: (beatId: string, newText: string) => void;
  onUpdatePause: (beatId: string, nextDuration: number) => void;
  onSaveSpokenOverride: (wordId: string, symbol: string, spoken: string) => void;
  onSelectTake: (beatId: string, takeId: string) => void;
  onSaveRecordedTake: (beatId: string, durationSec: number) => void;
  onOpenSplitBeat: (beatId: string) => void;
  chapterTitle?: string;
  onApplyChapterScript?: (
    rawScript: string,
    mode: "replace" | "append",
    filename?: string,
  ) => void;
}

export function ScriptPanel({
  beats,
  words,
  cues,
  dict,
  activeBeatId,
  playhead,
  isPlaying,
  pickingCue,
  onCancelPicking,
  onWordClick,
  onPauseClick,
  onSaveBeatText,
  onUpdatePause,
  onSaveSpokenOverride,
  onSelectTake,
  onSaveRecordedTake,
  onOpenSplitBeat,
  chapterTitle,
  onApplyChapterScript,
}: ScriptPanelProps) {
  const [editMode, setEditMode] = useState(false);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [speechEditMode, setSpeechEditMode] = useState(false);
  const [activeSpokenWordId, setActiveSpokenWordId] = useState<string | null>(null);
  const [spokenInput, setSpokenInput] = useState("");
  const [openPauseBeatId, setOpenPauseBeatId] = useState<string | null>(null);

  // Import / Paste Chapter Script state
  const isBlankChapter =
    beats.length <= 1 && (beats[0]?.sceneKind === "blank" || !beats[0]?.text.trim());
  const [showImportBox, setShowImportBox] = useState(false);
  const [importDraft, setImportDraft] = useState("");
  const [importFilename, setImportFilename] = useState<string | undefined>(undefined);
  const [importMode, setImportMode] = useState<"replace" | "append">(
    isBlankChapter ? "replace" : "append",
  );
  const [importDragging, setImportDragging] = useState(false);
  const importFileInputRef = useRef<HTMLInputElement | null>(null);

  const parsedImportBeats = useMemo(
    () => (showImportBox ? parseScriptToBeats(importDraft) : []),
    [showImportBox, importDraft],
  );
  const parsedImportEstSec = useMemo(
    () =>
      Number(
        parsedImportBeats
          .reduce((sum, b) => sum + b.estDurationSec, 0)
          .toFixed(1),
      ),
    [parsedImportBeats],
  );

  const openImportBox = () => {
    setImportMode(isBlankChapter ? "replace" : "append");
    setShowImportBox(true);
  };

  const handleImportFile = (file: File | null | undefined) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const content = typeof reader.result === "string" ? reader.result : "";
      setImportDraft(content);
      setImportFilename(file.name);
    };
    reader.readAsText(file);
  };

  const handleApplyImport = () => {
    if (!onApplyChapterScript || parsedImportBeats.length === 0) return;
    onApplyChapterScript(importDraft, importMode, importFilename);
    setImportDraft("");
    setImportFilename(undefined);
    setShowImportBox(false);
  };

  // Per-beat multi-take recorder state
  const [recBeatId, setRecBeatId] = useState<string | null>(null);
  const [recPhase, setRecPhase] = useState<"idle" | "countdown" | "recording">("idle");
  const [countdown, setCountdown] = useState(3);
  const [recElapsed, setRecElapsed] = useState(0);
  const [meterBars, setMeterBars] = useState<number[]>(Array(14).fill(18));

  useEffect(() => {
    if (recPhase !== "countdown") return;
    const t = setTimeout(() => {
      if (countdown <= 1) {
        setRecPhase("recording");
        setRecElapsed(0);
      } else {
        setCountdown((c) => c - 1);
      }
    }, 650);
    return () => clearTimeout(t);
  }, [recPhase, countdown]);

  useEffect(() => {
    if (recPhase !== "recording") return;
    const iv = setInterval(() => {
      setRecElapsed((s) => +(s + 0.1).toFixed(1));
      setMeterBars(Array.from({ length: 14 }, () => Math.round(14 + Math.random() * 82)));
    }, 100);
    return () => clearInterval(iv);
  }, [recPhase]);

  const startCountdown = () => {
    setCountdown(3);
    setRecPhase("countdown");
  };

  const stopAndSaveTake = (beatId: string) => {
    const dur = Math.max(1.2, recElapsed || 2.8);
    onSaveRecordedTake(beatId, dur);
    setRecPhase("idle");
    setRecElapsed(0);
  };

  const toggleEdit = () => {
    if (!editMode) {
      const map: Record<string, string> = {};
      beats.forEach((b) => {
        map[b.id] = b.text;
      });
      setDrafts(map);
    }
    setEditMode((v) => !v);
  };

  const activeWord = words.find((w) => playhead >= w.start && playhead <= w.end);

  return (
    <section className="rounded-[18px] bg-[#181818]/94 border border-[#2b2b2b] shadow-[0_20px_48px_rgba(0,0,0,0.34)] p-4 flex flex-col gap-2.5 overflow-hidden min-h-0">
      <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-[#2b2b2b] shrink-0">
        <div className="min-w-0">
          <h2 className="studio-serif text-[16px] font-bold">Full Script &amp; Pauses</h2>
          <p className="text-[11px] text-[#9d9d9d]">
            Click math terms for speech form · record multiple takes
          </p>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          {onApplyChapterScript && (
            <button
              type="button"
              onClick={() => {
                if (showImportBox) {
                  setShowImportBox(false);
                } else {
                  openImportBox();
                }
              }}
              title="Import or paste script for this chapter"
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer ${
                showImportBox
                  ? "border-[#3794ff]/70 bg-[#3794ff]/15 text-[#e5e5e5]"
                  : "border-[#383838] bg-[#252526] text-[#9d9d9d] hover:text-[#e5e5e5] hover:bg-[#2b2b2b]"
              }`}
            >
              <FilePlus2 className="w-3 h-3" />
              Import Script
            </button>
          )}
          <button
            onClick={() => setSpeechEditMode((v) => !v)}
            title="Toggle spoken-form math pronunciation inspection"
            className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer ${
              speechEditMode
                ? "border-amber-400/60 bg-amber-400/15 text-amber-200"
                : "border-[#333333] bg-[#252526] text-[#9d9d9d] hover:text-white"
            }`}
          >
            <Volume2 className="w-3 h-3" />
            Speech
          </button>
          <button
            onClick={toggleEdit}
            className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer ${
              editMode
                ? "border-blue-400 bg-blue-400/18 text-blue-200"
                : "border-[#333333] bg-[#252526] text-[#e5e5e5] hover:bg-[#2b2b2b]"
            }`}
          >
            {editMode ? "Done" : "Edit"}
          </button>
        </div>
      </div>

      {showImportBox && onApplyChapterScript && (
        <div className="p-3 rounded-xl bg-[#1f1f1f] border border-[#383838] flex flex-col gap-2.5 shrink-0">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[12px] font-semibold text-[#e5e5e5] truncate">
              Script for {chapterTitle ?? "this chapter"}
            </span>
            <button
              type="button"
              onClick={() => setShowImportBox(false)}
              aria-label="Close import script"
              className="text-[#9d9d9d] hover:text-[#e5e5e5] cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          <div
            onDragOver={(e) => {
              e.preventDefault();
              setImportDragging(true);
            }}
            onDragLeave={() => setImportDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setImportDragging(false);
              const file = e.dataTransfer.files?.[0];
              handleImportFile(file);
            }}
            className={`px-2.5 py-2 rounded-lg border border-dashed flex items-center justify-between gap-2 transition ${
              importDragging
                ? "border-[#3794ff] bg-[#3794ff]/10"
                : "border-[#383838] bg-[#181818]"
            }`}
          >
            <div className="flex items-center gap-2 min-w-0">
              <Upload className="w-3.5 h-3.5 text-[#9d9d9d] shrink-0" />
              <span className="text-[11px] text-[#9d9d9d] truncate">
                {importFilename ? importFilename : "Drop .md, .txt, or .srt here"}
              </span>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <input
                ref={importFileInputRef}
                type="file"
                accept=".md,.txt,.srt"
                className="hidden"
                onChange={(e) => {
                  handleImportFile(e.target.files?.[0]);
                  e.target.value = "";
                }}
              />
              <button
                type="button"
                onClick={() => importFileInputRef.current?.click()}
                className="px-2 py-0.5 rounded border border-[#383838] bg-[#252526] text-[10.5px] font-medium text-[#e5e5e5] hover:bg-[#2b2b2b] cursor-pointer"
              >
                Browse
              </button>
              <button
                type="button"
                onClick={() => {
                  setImportDraft(SAMPLE_SCRIPTS.q16.text);
                  setImportFilename(SAMPLE_SCRIPTS.q16.filename);
                }}
                className="px-2 py-0.5 rounded border border-[#383838] bg-[#252526] text-[10.5px] font-medium text-[#9d9d9d] hover:text-[#e5e5e5] hover:bg-[#2b2b2b] cursor-pointer"
              >
                Load Q16
              </button>
            </div>
          </div>

          <textarea
            value={importDraft}
            onChange={(e) => setImportDraft(e.target.value)}
            placeholder={"## 01 Opening\nPaste markdown headings, paragraphs, SRT blocks, or [pause 0.8s] tags…"}
            className="w-full h-[132px] rounded-lg border border-[#383838] bg-[#141414] px-2.5 py-2 studio-mono text-[11.5px] leading-[1.55] text-[#e5e5e5] placeholder:text-[#6e6e6e] outline-none focus:border-[#3794ff] resize-y"
          />

          <div className="flex items-center justify-between gap-2 text-[10.5px] studio-mono text-[#9d9d9d]">
            <span>
              {parsedImportBeats.length} {parsedImportBeats.length === 1 ? "beat" : "beats"} · ~
              {parsedImportEstSec.toFixed(1)}s est.
            </span>
            <div className="inline-flex rounded-md border border-[#383838] bg-[#141414] p-0.5">
              <button
                type="button"
                onClick={() => setImportMode("replace")}
                className={`px-2 py-0.5 rounded text-[10px] font-semibold cursor-pointer transition ${
                  importMode === "replace"
                    ? "bg-[#3794ff]/20 text-[#e5e5e5]"
                    : "text-[#9d9d9d] hover:text-[#e5e5e5]"
                }`}
              >
                Replace chapter
              </button>
              <button
                type="button"
                onClick={() => setImportMode("append")}
                className={`px-2 py-0.5 rounded text-[10px] font-semibold cursor-pointer transition ${
                  importMode === "append"
                    ? "bg-[#3794ff]/20 text-[#e5e5e5]"
                    : "text-[#9d9d9d] hover:text-[#e5e5e5]"
                }`}
              >
                Append beats
              </button>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowImportBox(false)}
              className="px-2.5 py-1 rounded-md border border-[#383838] bg-[#252526] text-[11px] font-medium text-[#9d9d9d] hover:text-[#e5e5e5] hover:bg-[#2b2b2b] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={parsedImportBeats.length === 0}
              onClick={handleApplyImport}
              className="px-3 py-1 rounded-md bg-[#3794ff] text-[#141414] text-[11px] font-bold hover:brightness-110 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
            >
              Apply to Chapter
            </button>
          </div>
        </div>
      )}

      {pickingCue && (
        <div className="px-3 py-2 rounded-xl bg-blue-400/12 border border-blue-400/50 text-[11.5px] text-blue-100 flex items-center justify-between gap-2 shrink-0">
          <span>
            {pickingCue.target === "composer"
              ? pickingCue.startWordId
                ? "Cue Composer · Step 2: Click a Finish-by word in the script"
                : "Cue Composer · Step 1: Click a Start word (or a Pause chip)"
              : pickingCue.startWordId
                ? "Re-bind · Step 2: Click a Finish-by word in the script"
                : "Re-bind · Step 1: Click a Start word (or a Pause chip)"}
          </span>
          <button
            onClick={onCancelPicking}
            className="text-blue-200 hover:text-white studio-mono text-[10.5px] font-bold cursor-pointer"
          >
            Cancel
          </button>
        </div>
      )}

      <div className="flex-1 overflow-y-auto studio-scroll flex flex-col gap-2.5 pr-1 min-h-0">
        {isBlankChapter && onApplyChapterScript && !showImportBox && (
          <div className="p-3.5 rounded-xl bg-[#1f1f1f] border border-[#383838] flex flex-col items-start gap-2.5">
            <div className="flex flex-col gap-0.5">
              <span className="text-[12.5px] font-semibold text-[#e5e5e5]">
                This chapter has no script yet
              </span>
              <span className="text-[11px] text-[#9d9d9d]">
                Paste markdown beats, upload a .md / .txt / .srt file, or load a sample.
              </span>
            </div>
            <button
              type="button"
              onClick={openImportBox}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#3794ff] text-[#141414] text-[11.5px] font-bold hover:brightness-110 cursor-pointer"
            >
              <FilePlus2 className="w-3.5 h-3.5" />
              Import / Paste Chapter Script
            </button>
          </div>
        )}
        {beats.map((b) => {
          const bw = words.filter((w) => w.beatId === b.id);
          const isActiveBeat = b.id === activeBeatId;
          const isRecOpen = recBeatId === b.id;
          const isPauseOpen = openPauseBeatId === b.id;
          const effPause = Math.max(0, b.pauseAfter.durationSec + b.pauseAfter.trimOffsetSec);

          return (
            <div
              key={b.id}
              className={`p-2.5 rounded-xl border transition flex flex-col gap-2 ${
                isActiveBeat
                  ? "border-blue-400/35 bg-blue-400/6"
                  : "border-transparent bg-white/[0.02]"
              }`}
            >
              <div className="flex items-center justify-between gap-2 studio-mono text-[10.5px] text-[#9d9d9d]">
                <span className="truncate">
                  BEAT {b.num} · {b.title.toUpperCase()}
                  {b.renderStale && (
                    <span className="ml-1.5 text-amber-300">● stale</span>
                  )}
                </span>
                <div className="flex items-center gap-1.5 shrink-0">
                  {bw.length >= 2 && (
                    <button
                      onClick={() => onOpenSplitBeat(b.id)}
                      title="Split this beat into two beats at a chosen word"
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-[#383838] bg-[#252526] text-[#9d9d9d] hover:text-amber-200 hover:border-amber-400/50 text-[10px] font-bold cursor-pointer"
                    >
                      <Scissors className="w-2.5 h-2.5" />
                      Split
                    </button>
                  )}
                  <button
                    onClick={() => {
                      if (isRecOpen) {
                        setRecBeatId(null);
                        setRecPhase("idle");
                      } else {
                        setRecBeatId(b.id);
                        setRecPhase("idle");
                      }
                    }}
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10px] font-bold cursor-pointer ${
                      b.voiceSource === "voice"
                        ? "border-emerald-400/45 bg-emerald-400/14 text-emerald-200"
                        : "border-[#f06d68]/50 bg-[#f06d68]/15 text-red-200"
                    }`}
                  >
                    <Mic className="w-2.5 h-2.5" />
                    {isRecOpen
                      ? "Close"
                      : b.voiceSource === "voice"
                        ? `Takes (${b.takes.length})`
                        : "Record"}
                  </button>
                </div>
              </div>

              {editMode ? (
                <div className="flex flex-col gap-1.5">
                  <textarea
                    value={drafts[b.id] ?? b.text}
                    onChange={(e) =>
                      setDrafts((prev) => ({ ...prev, [b.id]: e.target.value }))
                    }
                    className="w-full h-[68px] rounded-lg border border-[#454545] bg-[#141414] text-[#e5e5e5] px-2.5 py-2 text-[13.5px] outline-none focus:border-blue-400 resize-none"
                  />
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10.5px] text-[#858585]">
                      Keeps intact word IDs; deleted words flag "Needs re-bind".
                    </span>
                    <button
                      onClick={() => onSaveBeatText(b.id, drafts[b.id] ?? b.text)}
                      className="px-2.5 py-1 rounded-md border border-emerald-400/50 bg-emerald-400/15 text-emerald-200 text-[11px] font-bold cursor-pointer"
                    >
                      Save
                    </button>
                  </div>
                </div>
              ) : (
                <div className="text-[15px] leading-[1.82] flex flex-wrap gap-x-1 gap-y-0.5 items-center">
                  {bw.map((w) => {
                    const hitCue = cues.find(
                      (c) =>
                        c.anchor.kind === "word_span" &&
                        c.bindingStatus === "bound" &&
                        words.findIndex((x) => x.id === w.id) >=
                          words.findIndex((x) => x.id === (c.anchor as { startWordId: string }).startWordId) &&
                        words.findIndex((x) => x.id === w.id) <=
                          words.findIndex((x) => x.id === (c.anchor as { endWordId: string }).endWordId),
                    );
                    const isSpeak = isPlaying && activeWord?.id === w.id;
                    const isMath = hasMathNotation(w, dict);
                    const spoken = effectiveSpoken(w, dict);
                    const isPickStart = pickingCue?.startWordId === w.id;

                    return (
                      <span key={w.id} className="relative inline-flex items-center">
                        <span
                          onClick={() => {
                            if (speechEditMode && !pickingCue) {
                              setActiveSpokenWordId(w.id);
                              setSpokenInput(spoken);
                            } else {
                              onWordClick(w);
                            }
                          }}
                          title={
                            isMath
                              ? `Spoken as: "${spoken}" (click Speech button to edit)`
                              : `Word ID: ${w.id}`
                          }
                          className={`px-1 py-0.2 rounded-[6px] cursor-pointer transition ${
                            isSpeak
                              ? "bg-white text-[#141414] font-extrabold ring-2 ring-amber-400"
                              : isPickStart
                                ? "bg-blue-400 text-[#141414] font-bold"
                                : hitCue
                                  ? CUE_COLOR_CLASSES[hitCue.color].token
                                  : "text-[#cccccc] hover:bg-white/10"
                          } ${
                            isMath && (speechEditMode || !hitCue)
                              ? "underline decoration-dotted decoration-amber-300/80 underline-offset-4"
                              : ""
                          }`}
                        >
                          {w.displayText}
                          {speechEditMode && isMath && (
                            <span className="ml-1 text-[9.5px] studio-mono text-amber-200 bg-amber-400/18 px-1 rounded">
                              {spoken}
                            </span>
                          )}
                        </span>

                        {activeSpokenWordId === w.id && (
                          <div
                            onClick={(e) => e.stopPropagation()}
                            className="absolute left-0 top-full mt-1 z-30 p-2.5 rounded-xl bg-[#141414] border border-amber-400/60 shadow-2xl w-[220px] flex flex-col gap-1.5"
                          >
                            <div className="flex items-center justify-between text-[10.5px] studio-mono text-[#9d9d9d]">
                              <span>Display: {w.displayText}</span>
                              <button
                                onClick={() => setActiveSpokenWordId(null)}
                                className="text-[#9d9d9d] hover:text-white cursor-pointer"
                              >
                                <X className="w-3 h-3" />
                              </button>
                            </div>
                            <input
                              value={spokenInput}
                              onChange={(e) => setSpokenInput(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === "Enter") {
                                  onSaveSpokenOverride(w.id, w.displayText, spokenInput);
                                  setActiveSpokenWordId(null);
                                }
                              }}
                              className="w-full rounded-md bg-[#1e1e1e] border border-[#383838] px-2 py-1 text-[12px] text-white outline-none focus:border-amber-400"
                              autoFocus
                            />
                            <button
                              onClick={() => {
                                onSaveSpokenOverride(w.id, w.displayText, spokenInput);
                                setActiveSpokenWordId(null);
                              }}
                              className="self-end px-2 py-0.5 rounded bg-amber-400 text-[#141414] text-[10.5px] font-bold cursor-pointer"
                            >
                              Apply spoken form
                            </button>
                          </div>
                        )}
                      </span>
                    );
                  })}

                  <button
                    onClick={() => {
                      if (pickingCue) {
                        onPauseClick(b.id);
                      } else {
                        setOpenPauseBeatId(isPauseOpen ? null : b.id);
                      }
                    }}
                    title="Click to adjust pause length (or bind pause cue while picking)"
                    className="inline-flex items-center px-2 py-0.5 rounded-full bg-slate-400/15 border border-dashed border-slate-400/50 text-slate-200 hover:bg-slate-400/25 studio-mono text-[10.5px] cursor-pointer"
                  >
                    ⏸ pause {effPause.toFixed(1)}s
                  </button>
                </div>
              )}

              {/* Inline pause trimmer/padder */}
              {isPauseOpen && !editMode && (
                <div className="p-2.5 rounded-lg bg-[#141414] border border-[#363636] flex items-center gap-3 text-[11px]">
                  <span className="studio-mono text-[#9d9d9d] whitespace-nowrap">
                    {b.pauseAfter.kind === "natural"
                      ? "Non-destructive trim/pad:"
                      : "Synthetic pause:"}
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={2.5}
                    step={0.1}
                    value={effPause}
                    onChange={(e) => onUpdatePause(b.id, parseFloat(e.target.value))}
                    className="flex-1 accent-amber-400"
                  />
                  <span className="studio-mono text-white font-bold w-[38px] text-right">
                    {effPause.toFixed(1)}s
                  </span>
                  <button
                    onClick={() => setOpenPauseBeatId(null)}
                    className="text-[#9d9d9d] hover:text-white cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              {/* Inline Multi-Take Recorder */}
              {isRecOpen && (
                <div className="p-3 rounded-xl bg-[#141414] border border-[#f06d68]/45 flex flex-col gap-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11.5px] font-bold text-[#e5e5e5] flex items-center gap-1.5">
                      <span
                        className={`w-2 h-2 rounded-full bg-[#f06d68] ${
                          recPhase === "recording" ? "mic-pulse" : ""
                        }`}
                      />
                      {recPhase === "countdown" && `Starting in ${countdown}…`}
                      {recPhase === "recording" && `Recording · ${recElapsed.toFixed(1)}s`}
                      {recPhase === "idle" && "Multi-Take Recorder (-16 LUFS auto-match)"}
                    </span>
                    {recPhase === "idle" && (
                      <button
                        onClick={startCountdown}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#f06d68] text-[#141414] text-[11px] font-bold cursor-pointer"
                      >
                        <Mic className="w-3 h-3" />
                        Start Take
                      </button>
                    )}
                    {recPhase === "recording" && (
                      <button
                        onClick={() => stopAndSaveTake(b.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-400 text-[#141414] text-[11px] font-bold cursor-pointer"
                      >
                        <Square className="w-3 h-3" />
                        Stop &amp; Save Take
                      </button>
                    )}
                  </div>

                  {recPhase === "recording" && (
                    <div className="h-6 flex items-end gap-1 px-1">
                      {meterBars.map((pct, i) => (
                        <div
                          key={i}
                          className="flex-1 rounded-sm bg-emerald-400/80 transition-all duration-75"
                          style={{ height: `${pct}%` }}
                        />
                      ))}
                    </div>
                  )}

                  <div className="flex items-center gap-1.5 flex-wrap">
                    {b.takes.map((t) => {
                      const active = t.id === b.activeTakeId;
                      return (
                        <button
                          key={t.id}
                          onClick={() => onSelectTake(b.id, t.id)}
                          className={`studio-mono text-[10px] px-2 py-1 rounded-full border transition cursor-pointer ${
                            active
                              ? t.source === "voice"
                                ? "bg-emerald-400/20 border-emerald-400/60 text-emerald-200 font-bold"
                                : "bg-blue-400/20 border-blue-400/60 text-blue-200 font-bold"
                              : "bg-[#1e1e1e] border-[#333333] text-[#9d9d9d] hover:text-white"
                          }`}
                        >
                          {t.source === "voice" ? "🎙" : "🔊"} {t.label} · {t.durationSec.toFixed(1)}s
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
