import {
  GitBranch,
  Layers,
  Plus,
  Scissors,
  Sparkles,
  Square,
  X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import type { Beat, BeatStartFrom, WordToken } from "../types/studio";
import type { InsertBeatInput, SplitBeatInput } from "../utils/beatManager";

export interface AddBeatModalProps {
  open: boolean;
  initialMode: "insert" | "split";
  initialInsertAfterBeatId: string | null | "end";
  initialSplitBeatId: string;
  chapterBeats: Beat[];
  allBeats: Beat[];
  words: WordToken[];
  activeChapterId: string;
  onClose: () => void;
  onInsertBeat: (input: InsertBeatInput) => void;
  onSplitBeat: (input: SplitBeatInput) => void;
}

type StartMode = "continue" | "blank" | "branch";

const START_MARKER = "__START__";

function draftNarrationLine(prevBeat?: Beat, nextBeat?: Beat): string {
  const ctx = `${prevBeat?.title ?? ""} ${prevBeat?.text ?? ""} ${nextBeat?.title ?? ""}`.toLowerCase();
  if (ctx.includes("tangent") || ctx.includes("circle") || ctx.includes("radius")) {
    return "Notice how the radius meets the tangent cleanly at 90°, locking this right angle into place.";
  }
  if (ctx.includes("triangle") || ctx.includes("angle") || ctx.includes("180")) {
    return "Because the three interior angles sum to 180°, we can solve directly for the unknown measure x.";
  }
  if (ctx.includes("slope") || ctx.includes("line") || ctx.includes("graph") || ctx.includes("function")) {
    return "As x increases by 1 unit along the horizontal axis, the curve rises proportionally along the tangent.";
  }
  if (ctx.includes("area") || ctx.includes("integral") || ctx.includes("sum")) {
    return "Adding these shaded strips together narrows the gap until the sum converges to the exact area.";
  }
  if (prevBeat && nextBeat) {
    return `Bridging from ${prevBeat.title.toLowerCase()} to ${nextBeat.title.toLowerCase()}, notice the invariant value stays unchanged.`;
  }
  if (prevBeat) {
    return `Building on ${prevBeat.title.toLowerCase()}, substitute the known angle back into the equation to verify.`;
  }
  return "Start with the given diagram and highlight the key relationship we want to prove.";
}

function formatNextBeatNum(currentNum: string): string {
  const parsed = Number.parseInt(currentNum, 10);
  if (Number.isNaN(parsed)) return `${currentNum}+`;
  return String(parsed + 1).padStart(Math.max(2, currentNum.length), "0");
}

export function AddBeatModal({
  open,
  initialMode,
  initialInsertAfterBeatId,
  initialSplitBeatId,
  chapterBeats,
  allBeats,
  words,
  activeChapterId,
  onClose,
  onInsertBeat,
  onSplitBeat,
}: AddBeatModalProps) {
  const wasOpenRef = useRef(false);

  const [mode, setMode] = useState<"insert" | "split">(initialMode);

  // Insert mode state
  const [insertPos, setInsertPos] = useState<string>(START_MARKER);
  const [insertTitle, setInsertTitle] = useState("New Beat");
  const [insertText, setInsertText] = useState("");
  const [insertStartMode, setInsertStartMode] = useState<StartMode>("continue");
  const [insertBranchBeatId, setInsertBranchBeatId] = useState("");

  // Split mode state
  const [splitBeatId, setSplitBeatId] = useState("");
  const [splitBeforeWordId, setSplitBeforeWordId] = useState("");
  const [splitNewTitle, setSplitNewTitle] = useState("");
  const [splitStartMode, setSplitStartMode] = useState<StartMode>("continue");
  const [splitBranchBeatId, setSplitBranchBeatId] = useState("");

  useEffect(() => {
    const justOpened = open && !wasOpenRef.current;
    wasOpenRef.current = open;
    if (!justOpened) return;

    setMode(initialMode);

    const lastChapterBeatId = chapterBeats[chapterBeats.length - 1]?.id ?? null;
    const resolvedPos =
      initialInsertAfterBeatId === "end"
        ? (lastChapterBeatId ?? START_MARKER)
        : initialInsertAfterBeatId === null
          ? START_MARKER
          : initialInsertAfterBeatId;

    setInsertPos(resolvedPos);
    setInsertTitle("New Beat");
    setInsertText("");
    setInsertStartMode(resolvedPos === START_MARKER ? "blank" : "continue");
    setInsertBranchBeatId(
      resolvedPos !== START_MARKER ? resolvedPos : (allBeats[0]?.id ?? ""),
    );

    const candidateSplit =
      chapterBeats.find((b) => b.id === initialSplitBeatId) ??
      chapterBeats[0] ??
      allBeats[0];
    const resolvedSplitId = candidateSplit?.id ?? "";
    setSplitBeatId(resolvedSplitId);

    const bw = words.filter((w) => w.beatId === resolvedSplitId);
    const defaultSplitIdx = bw.length >= 2 ? Math.max(1, Math.floor(bw.length / 2)) : -1;
    setSplitBeforeWordId(defaultSplitIdx >= 1 ? bw[defaultSplitIdx].id : "");
    setSplitNewTitle(
      candidateSplit ? `${candidateSplit.title} (Part 2)` : "New Beat (Part 2)",
    );
    setSplitStartMode("continue");
    setSplitBranchBeatId(resolvedSplitId || allBeats[0]?.id || "");
  }, [
    open,
    initialMode,
    initialInsertAfterBeatId,
    initialSplitBeatId,
    chapterBeats,
    allBeats,
    words,
  ]);

  const insertAfterIdx = useMemo(
    () =>
      insertPos === START_MARKER
        ? -1
        : chapterBeats.findIndex((b) => b.id === insertPos),
    [insertPos, chapterBeats],
  );
  const prevInsertBeat =
    insertAfterIdx >= 0 ? chapterBeats[insertAfterIdx] : undefined;
  const nextInsertBeat =
    insertAfterIdx + 1 >= 0 && insertAfterIdx + 1 < chapterBeats.length
      ? chapterBeats[insertAfterIdx + 1]
      : undefined;

  const selectableSplitBeats = chapterBeats.length > 0 ? chapterBeats : allBeats;
  const selectedSplitBeat = useMemo(
    () =>
      selectableSplitBeats.find((b) => b.id === splitBeatId) ??
      allBeats.find((b) => b.id === splitBeatId),
    [selectableSplitBeats, allBeats, splitBeatId],
  );

  const splitBeatWords = useMemo(
    () => (selectedSplitBeat ? words.filter((w) => w.beatId === selectedSplitBeat.id) : []),
    [selectedSplitBeat, words],
  );

  const splitIdx = useMemo(
    () => splitBeatWords.findIndex((w) => w.id === splitBeforeWordId),
    [splitBeatWords, splitBeforeWordId],
  );

  const canSplit =
    Boolean(selectedSplitBeat) && splitBeatWords.length >= 2 && splitIdx >= 1;

  if (!open) return null;

  const handleChangeSplitBeat = (nextId: string) => {
    setSplitBeatId(nextId);
    const beat = allBeats.find((b) => b.id === nextId);
    const bw = words.filter((w) => w.beatId === nextId);
    const midIdx = bw.length >= 2 ? Math.max(1, Math.floor(bw.length / 2)) : -1;
    setSplitBeforeWordId(midIdx >= 1 ? bw[midIdx].id : "");
    setSplitNewTitle(beat ? `${beat.title} (Part 2)` : "New Beat (Part 2)");
    if (!splitBranchBeatId) setSplitBranchBeatId(nextId);
  };

  const handleInsertSubmit = () => {
    const trimmedText = insertText.trim();
    if (!trimmedText) return;
    const insertAfterBeatId = insertPos === START_MARKER ? null : insertPos;
    let startFrom: BeatStartFrom;
    if (insertStartMode === "blank") {
      startFrom = { mode: "blank" };
    } else if (insertStartMode === "branch") {
      startFrom = {
        mode: "branch",
        fromBeatId: insertBranchBeatId || allBeats[0]?.id || "",
      };
    } else {
      startFrom = insertAfterBeatId
        ? { mode: "continue", fromBeatId: insertAfterBeatId }
        : { mode: "blank" };
    }

    onInsertBeat({
      chapterId: activeChapterId,
      insertAfterBeatId,
      title: insertTitle.trim() || "New Beat",
      text: trimmedText,
      startFrom,
    });
    onClose();
  };

  const handleSplitSubmit = () => {
    if (!selectedSplitBeat || !canSplit) return;
    let startFrom: BeatStartFrom;
    if (splitStartMode === "blank") {
      startFrom = { mode: "blank" };
    } else if (splitStartMode === "branch") {
      startFrom = {
        mode: "branch",
        fromBeatId: splitBranchBeatId || selectedSplitBeat.id,
      };
    } else {
      startFrom = { mode: "continue", fromBeatId: selectedSplitBeat.id };
    }

    onSplitBeat({
      beatId: selectedSplitBeat.id,
      splitBeforeWordId,
      newTitle: splitNewTitle.trim() || `${selectedSplitBeat.title} (Part 2)`,
      startFrom,
    });
    onClose();
  };

  const firstHalfText =
    splitIdx >= 1
      ? splitBeatWords
          .slice(0, splitIdx)
          .map((w) => w.displayText)
          .join(" ")
      : "";
  const secondHalfText =
    splitIdx >= 1
      ? splitBeatWords
          .slice(splitIdx)
          .map((w) => w.displayText)
          .join(" ")
      : "";
  const splitStartWordLabel =
    splitIdx >= 1 ? splitBeatWords[splitIdx]?.displayText ?? "" : "";

  return (
    <div
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-5"
      onClick={onClose}
    >
      <div
        className="w-full max-w-[680px] max-h-[90vh] rounded-2xl bg-[#181818] border border-[#363636] shadow-[0_32px_90px_rgba(0,0,0,0.75)] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header with mode toggle pills */}
        <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-[#2b2b2b] shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <h2 className="studio-serif text-[19px] font-bold whitespace-nowrap">
              Add / Split Beat
            </h2>
            <div className="inline-flex items-center p-0.5 rounded-full bg-[#141414] border border-[#2b2b2b]">
              <button
                type="button"
                onClick={() => setMode("insert")}
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11.5px] font-semibold transition cursor-pointer ${
                  mode === "insert"
                    ? "bg-[#252526] text-white border border-blue-400/50 shadow-sm"
                    : "text-[#9d9d9d] hover:text-white border border-transparent"
                }`}
              >
                <Plus className="w-3 h-3" />
                Insert New Beat
              </button>
              <button
                type="button"
                onClick={() => setMode("split")}
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11.5px] font-semibold transition cursor-pointer ${
                  mode === "split"
                    ? "bg-[#252526] text-amber-200 border border-amber-400/50 shadow-sm"
                    : "text-[#9d9d9d] hover:text-white border border-transparent"
                }`}
              >
                <Scissors className="w-3 h-3" />
                Split Existing Beat
              </button>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg bg-[#252526] border border-[#2b2b2b] text-[#9d9d9d] hover:text-white cursor-pointer shrink-0"
            title="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto studio-scroll flex flex-col gap-4">
          {mode === "insert" ? (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="flex flex-col gap-1.5">
                  <span className="studio-mono text-[10.5px] uppercase tracking-wider text-[#9d9d9d]">
                    Position
                  </span>
                  <select
                    value={insertPos}
                    onChange={(e) => setInsertPos(e.target.value)}
                    className="rounded-xl bg-[#141414] border border-[#2b2b2b] focus:border-blue-400/70 px-3 py-2 text-[13px] text-white outline-none cursor-pointer"
                  >
                    <option value={START_MARKER}>At start of chapter</option>
                    {chapterBeats.map((b, i) => {
                      const isLast = i === chapterBeats.length - 1;
                      return (
                        <option key={b.id} value={b.id}>
                          {isLast
                            ? `At end · After Beat ${b.num} · ${b.title}`
                            : `After Beat ${b.num} · ${b.title}`}
                        </option>
                      );
                    })}
                  </select>
                </label>

                <label className="flex flex-col gap-1.5">
                  <span className="studio-mono text-[10.5px] uppercase tracking-wider text-[#9d9d9d]">
                    Title
                  </span>
                  <input
                    type="text"
                    value={insertTitle}
                    onChange={(e) => setInsertTitle(e.target.value)}
                    placeholder="e.g. Right Angle Proof"
                    className="rounded-xl bg-[#141414] border border-[#2b2b2b] focus:border-blue-400/70 px-3 py-2 text-[13px] text-white outline-none"
                  />
                </label>
              </div>

              <div className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="studio-mono text-[10.5px] uppercase tracking-wider text-[#9d9d9d]">
                    Narration Line
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setInsertText(draftNarrationLine(prevInsertBeat, nextInsertBeat))
                    }
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-blue-400/12 hover:bg-blue-400/22 border border-blue-400/40 text-blue-200 text-[11px] font-semibold cursor-pointer transition"
                  >
                    <Sparkles className="w-3 h-3" />
                    Draft line with LLM
                  </button>
                </div>
                <textarea
                  rows={3}
                  value={insertText}
                  onChange={(e) => setInsertText(e.target.value)}
                  placeholder="Write what the narrator says during this beat…"
                  className="rounded-xl bg-[#141414] border border-[#2b2b2b] focus:border-blue-400/70 px-3 py-2.5 text-[13.5px] leading-relaxed text-white outline-none resize-none"
                />
              </div>

              {/* Starts from (Visual Canvas) — 3 visual radio cards */}
              <div className="flex flex-col gap-2">
                <span className="studio-mono text-[10.5px] uppercase tracking-wider text-[#9d9d9d]">
                  Starts from (Visual Canvas)
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setInsertStartMode("continue")}
                    className={`p-3 rounded-xl border text-left flex flex-col gap-1.5 transition cursor-pointer ${
                      insertStartMode === "continue"
                        ? "bg-emerald-400/10 border-emerald-400/60 shadow-[0_0_0_1px_rgba(52,211,153,0.2)]"
                        : "bg-[#252526] border-[#2b2b2b] hover:border-[#454545]"
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <span
                        className={`w-6 h-6 rounded-lg flex items-center justify-center border ${
                          insertStartMode === "continue"
                            ? "bg-emerald-400/20 border-emerald-400/50 text-emerald-200"
                            : "bg-[#181818] border-[#333333] text-[#9d9d9d]"
                        }`}
                      >
                        <Layers className="w-3.5 h-3.5" />
                      </span>
                      <span className="text-[12px] font-semibold text-white leading-tight">
                        Continue from previous beat
                      </span>
                    </div>
                    <span className="text-[11px] text-[#9d9d9d] leading-snug">
                      {prevInsertBeat
                        ? `Keeps: ${prevInsertBeat.keep}`
                        : "Blank canvas (first beat)"}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setInsertStartMode("blank")}
                    className={`p-3 rounded-xl border text-left flex flex-col gap-1.5 transition cursor-pointer ${
                      insertStartMode === "blank"
                        ? "bg-blue-400/10 border-blue-400/60 shadow-[0_0_0_1px_rgba(96,165,250,0.2)]"
                        : "bg-[#252526] border-[#2b2b2b] hover:border-[#454545]"
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <span
                        className={`w-6 h-6 rounded-lg flex items-center justify-center border ${
                          insertStartMode === "blank"
                            ? "bg-blue-400/20 border-blue-400/50 text-blue-200"
                            : "bg-[#181818] border-[#333333] text-[#9d9d9d]"
                        }`}
                      >
                        <Square className="w-3.5 h-3.5" />
                      </span>
                      <span className="text-[12px] font-semibold text-white leading-tight">
                        Blank canvas
                      </span>
                    </div>
                    <span className="text-[11px] text-[#9d9d9d] leading-snug">
                      Starts clean with no carried-over objects.
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setInsertStartMode("branch")}
                    className={`p-3 rounded-xl border text-left flex flex-col gap-1.5 transition cursor-pointer ${
                      insertStartMode === "branch"
                        ? "bg-amber-400/10 border-amber-400/60 shadow-[0_0_0_1px_rgba(251,191,36,0.2)]"
                        : "bg-[#252526] border-[#2b2b2b] hover:border-[#454545]"
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <span
                        className={`w-6 h-6 rounded-lg flex items-center justify-center border ${
                          insertStartMode === "branch"
                            ? "bg-amber-400/20 border-amber-400/50 text-amber-200"
                            : "bg-[#181818] border-[#333333] text-[#9d9d9d]"
                        }`}
                      >
                        <GitBranch className="w-3.5 h-3.5" />
                      </span>
                      <span className="text-[12px] font-semibold text-white leading-tight">
                        Branch from another beat…
                      </span>
                    </div>
                    <span className="text-[11px] text-[#9d9d9d] leading-snug">
                      Rewind visual state to an earlier beat.
                    </span>
                  </button>
                </div>

                {insertStartMode === "branch" && (
                  <div className="pt-1">
                    <select
                      value={insertBranchBeatId}
                      onChange={(e) => setInsertBranchBeatId(e.target.value)}
                      className="w-full rounded-xl bg-[#141414] border border-amber-400/45 px-3 py-2 text-[12.5px] text-amber-100 outline-none cursor-pointer"
                    >
                      {allBeats.map((b) => (
                        <option key={b.id} value={b.id}>
                          Beat {b.num} · {b.title}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>
            </>
          ) : (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="flex flex-col gap-1.5">
                  <span className="studio-mono text-[10.5px] uppercase tracking-wider text-[#9d9d9d]">
                    Beat to split
                  </span>
                  <select
                    value={splitBeatId}
                    onChange={(e) => handleChangeSplitBeat(e.target.value)}
                    className="rounded-xl bg-[#141414] border border-[#2b2b2b] focus:border-amber-400/70 px-3 py-2 text-[13px] text-white outline-none cursor-pointer"
                  >
                    {selectableSplitBeats.map((b) => (
                      <option key={b.id} value={b.id}>
                        Beat {b.num} · {b.title}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="flex flex-col gap-1.5">
                  <span className="studio-mono text-[10.5px] uppercase tracking-wider text-[#9d9d9d]">
                    New Beat Title
                  </span>
                  <input
                    type="text"
                    value={splitNewTitle}
                    onChange={(e) => setSplitNewTitle(e.target.value)}
                    placeholder="Part 2"
                    className="rounded-xl bg-[#141414] border border-[#2b2b2b] focus:border-amber-400/70 px-3 py-2 text-[13px] text-white outline-none"
                  />
                </label>
              </div>

              {/* Clickable word chips */}
              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="studio-mono text-[10.5px] uppercase tracking-wider text-[#9d9d9d]">
                    Click where the new beat starts
                  </span>
                  {selectedSplitBeat && (
                    <span className="studio-mono text-[10px] text-[#858585]">
                      First word stays in Beat {selectedSplitBeat.num}
                    </span>
                  )}
                </div>

                {splitBeatWords.length < 2 ? (
                  <div className="p-4 rounded-xl border border-amber-400/40 bg-amber-400/8 text-amber-200 text-[12.5px]">
                    This beat has fewer than 2 words and cannot be split. Select another beat or edit its narration first.
                  </div>
                ) : (
                  <div className="p-3 rounded-xl bg-[#141414] border border-[#2b2b2b] flex flex-wrap items-center gap-y-2 gap-x-1.5">
                    {splitBeatWords.map((w, idx) => {
                      const isFirst = idx === 0;
                      const isSplitPoint = w.id === splitBeforeWordId && idx >= 1;
                      const inSecondHalf = splitIdx >= 1 && idx >= splitIdx;

                      return (
                        <span key={w.id} className="inline-flex items-center gap-1.5">
                          {isSplitPoint && (
                            <span
                              className="inline-flex items-center justify-center px-1.5 py-0.5 rounded-md bg-amber-400/20 border border-amber-400 text-amber-300 font-bold text-[12px] leading-none"
                              title="Split here"
                            >
                              ✂
                            </span>
                          )}
                          {isFirst ? (
                            <span
                              title={`Kept in Beat ${selectedSplitBeat?.num ?? ""}`}
                              className="px-2 py-1 rounded-lg bg-[#1f1f1f] border border-[#2b2b2b] text-[#858585] text-[12.5px] cursor-not-allowed select-none"
                            >
                              {w.displayText}
                              <span className="ml-1.5 studio-mono text-[9px] uppercase text-[#7a7a7a]">
                                Kept in Beat {selectedSplitBeat?.num ?? ""}
                              </span>
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setSplitBeforeWordId(w.id)}
                              className={`px-2 py-1 rounded-lg border text-[12.5px] transition cursor-pointer ${
                                inSecondHalf
                                  ? "bg-amber-400/14 border-amber-400/45 text-amber-100 hover:bg-amber-400/22"
                                  : "bg-[#252526] border-[#363636] text-[#cccccc] hover:border-blue-400/60 hover:text-white"
                              }`}
                            >
                              {w.displayText}
                            </button>
                          )}
                        </span>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Live 2-card preview */}
              {selectedSplitBeat && canSplit && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div className="p-3 rounded-xl bg-[#252526] border border-[#2b2b2b] flex flex-col gap-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="studio-mono text-[10.5px] font-bold text-blue-200">
                        Beat {selectedSplitBeat.num} (kept)
                      </span>
                      <span className="studio-mono text-[10px] text-[#858585]">
                        {splitIdx} words
                      </span>
                    </div>
                    <p className="text-[12.5px] text-[#cccccc] leading-relaxed">
                      {firstHalfText}
                    </p>
                  </div>

                  <div className="p-3 rounded-xl bg-amber-400/8 border border-amber-400/45 flex flex-col gap-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="studio-mono text-[10.5px] font-bold text-amber-200 truncate">
                        New Beat {formatNextBeatNum(selectedSplitBeat.num)} (starts at "{splitStartWordLabel}")
                      </span>
                      <span className="studio-mono text-[10px] text-amber-200/80 shrink-0">
                        {splitBeatWords.length - splitIdx} words
                      </span>
                    </div>
                    <p className="text-[12.5px] text-amber-50 leading-relaxed">
                      {secondHalfText}
                    </p>
                  </div>
                </div>
              )}

              {/* Compact 3-option Starts from selector */}
              <div className="flex flex-col gap-1.5">
                <span className="studio-mono text-[10.5px] uppercase tracking-wider text-[#9d9d9d]">
                  Starts from (Visual Canvas)
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  {(
                    [
                      { id: "continue", label: "Continue from first half" },
                      { id: "blank", label: "Blank canvas" },
                      { id: "branch", label: "Branch from…" },
                    ] as { id: StartMode; label: string }[]
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setSplitStartMode(opt.id)}
                      className={`px-3 py-1.5 rounded-lg border text-[12px] font-semibold transition cursor-pointer ${
                        splitStartMode === opt.id
                          ? "bg-amber-400/15 border-amber-400/60 text-amber-100"
                          : "bg-[#252526] border-[#2b2b2b] text-[#9d9d9d] hover:text-white"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}

                  {splitStartMode === "branch" && (
                    <select
                      value={splitBranchBeatId}
                      onChange={(e) => setSplitBranchBeatId(e.target.value)}
                      className="flex-1 min-w-[180px] rounded-lg bg-[#141414] border border-amber-400/45 px-2.5 py-1.5 text-[12px] text-amber-100 outline-none cursor-pointer"
                    >
                      {allBeats.map((b) => (
                        <option key={b.id} value={b.id}>
                          Beat {b.num} · {b.title}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              </div>
            </>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2 px-5 py-3.5 border-t border-[#2b2b2b] bg-[#181818] shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-full bg-[#252526] hover:bg-[#2b2b2b] border border-[#2b2b2b] text-[12.5px] font-semibold text-[#cccccc] cursor-pointer"
          >
            Cancel
          </button>
          {mode === "insert" ? (
            <button
              type="button"
              onClick={handleInsertSubmit}
              disabled={!insertText.trim()}
              className="px-4 py-2 rounded-full bg-[#e5e5e5] hover:bg-white text-[#141414] text-[12.5px] font-bold transition cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
            >
              Insert Beat →
            </button>
          ) : (
            <button
              type="button"
              onClick={handleSplitSubmit}
              disabled={!canSplit}
              className="px-4 py-2 rounded-full bg-amber-400 hover:bg-amber-300 text-[#141414] text-[12.5px] font-bold transition cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
            >
              Split Beat →
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
