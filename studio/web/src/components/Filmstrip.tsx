import { useEffect, useRef, useState } from "react";
import { Pencil, Plus, RefreshCw, Trash2 } from "lucide-react";
import type {
  AspectRatio,
  Beat,
  Chapter,
  CommentThread,
  StyleKit,
  VisualEffects,
  WordToken,
} from "../types/studio";
import { getBeatTimingBounds } from "../utils/mathNormalizer";
import { MathStageSvg } from "./MathStageSvg";

interface FilmstripProps {
  chapters: Chapter[];
  activeChapterId: string;
  onSelectChapter: (id: string) => void;
  onAddChapter: () => void;
  onDeleteChapter?: (chapterId: string) => void;
  onRenameChapter?: (chapterId: string, title: string) => void;
  projectAspect?: AspectRatio;
  beats: Beat[];
  allBeats: Beat[];
  words: WordToken[];
  activeBeatId: string;
  threads: CommentThread[];
  styleKit: StyleKit;
  visualEffects: VisualEffects;
  onSelectBeat: (beatId: string) => void;
  onOpenBeatThreads: (beatId: string) => void;
  onCycleHandoff: (beatId: string) => void;
  onOpenAddBeat: (insertAfterBeatId: string | null | "end") => void;
  onRerenderStale: () => void;
  pipelineRunning: boolean;
}

export function Filmstrip({
  chapters,
  activeChapterId,
  onSelectChapter,
  onAddChapter,
  onDeleteChapter,
  onRenameChapter,
  projectAspect,
  beats,
  allBeats,
  words,
  activeBeatId,
  threads,
  styleKit,
  visualEffects,
  onSelectBeat,
  onOpenBeatThreads,
  onCycleHandoff,
  onOpenAddBeat,
  onRerenderStale,
  pipelineRunning,
}: FilmstripProps) {
  const staleCount = allBeats.filter((b) => b.renderStale).length;
  const [editingChapterId, setEditingChapterId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState("");
  const [confirmDeleteChapterId, setConfirmDeleteChapterId] = useState<string | null>(null);
  const renameInputRef = useRef<HTMLInputElement | null>(null);
  const skipBlurCommitRef = useRef(false);

  useEffect(() => {
    if (editingChapterId && renameInputRef.current) {
      renameInputRef.current.focus();
      renameInputRef.current.select();
    }
  }, [editingChapterId]);

  useEffect(() => {
    if (
      confirmDeleteChapterId &&
      !chapters.some((c) => c.id === confirmDeleteChapterId)
    ) {
      setConfirmDeleteChapterId(null);
    }
  }, [chapters, confirmDeleteChapterId]);

  const startRename = (ch: Chapter) => {
    if (!onRenameChapter) return;
    skipBlurCommitRef.current = false;
    setConfirmDeleteChapterId(null);
    setEditingChapterId(ch.id);
    setRenameDraft(ch.title);
  };

  const commitRename = (ch: Chapter) => {
    const trimmed = renameDraft.trim();
    setEditingChapterId(null);
    if (trimmed && trimmed !== ch.title) {
      onRenameChapter?.(ch.id, trimmed);
    }
  };

  const cancelRename = () => {
    skipBlurCommitRef.current = true;
    setEditingChapterId(null);
  };

  const handleDeleteClick = (ch: Chapter) => {
    if (!onDeleteChapter || chapters.length <= 1) return;
    const chBeats = allBeats.filter((b) => b.chapterId === ch.id);
    const chBeatIds = new Set(chBeats.map((b) => b.id));
    const openThreadCount = threads.filter(
      (t) => !t.dismissed && chBeatIds.has(t.beatId),
    ).length;
    const isTrivial =
      chBeats.length <= 1 &&
      chBeats.every((b) => b.sceneKind === "blank" || !b.text.trim()) &&
      openThreadCount === 0;

    if (isTrivial) {
      setConfirmDeleteChapterId(null);
      onDeleteChapter(ch.id);
    } else {
      setConfirmDeleteChapterId(ch.id);
    }
  };

  const confirmDeleteChapter = confirmDeleteChapterId
    ? chapters.find((c) => c.id === confirmDeleteChapterId) ?? null
    : null;

  return (
    <div className="flex flex-col gap-2 shrink-0">
      {/* Chapter bar + Re-render stale action */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 overflow-x-auto studio-scroll pb-0.5 min-w-0">
          {chapters.map((ch) => {
            const active = ch.id === activeChapterId;
            const isEditing = editingChapterId === ch.id;
            const chStale = allBeats.some(
              (b) => b.chapterId === ch.id && b.renderStale,
            );
            const hasAspectMismatch = Boolean(
              ch.sourceAspect && projectAspect && ch.sourceAspect !== projectAspect,
            );
            return (
              <div
                key={ch.id}
                role="tab"
                tabIndex={0}
                aria-selected={active}
                onClick={() => {
                  if (!isEditing) onSelectChapter(ch.id);
                }}
                onKeyDown={(e) => {
                  if (isEditing) return;
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    onSelectChapter(ch.id);
                  }
                }}
                title={
                  ch.sourceProjectTitle
                    ? `from ${ch.sourceProjectTitle}`
                    : undefined
                }
                className={`group inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11.5px] font-semibold border whitespace-nowrap transition cursor-pointer shrink-0 ${
                  active
                    ? "bg-[#2a2d2e] border-[#3794ff]/70 text-[#e5e5e5]"
                    : "bg-[#181818]/85 border-[#2b2b2b] text-[#9d9d9d] hover:text-[#e5e5e5]"
                }`}
              >
                <span className="studio-mono text-[10px] text-[#6e6e6e]">
                  CH {ch.num}
                </span>

                {isEditing ? (
                  <input
                    ref={renameInputRef}
                    type="text"
                    value={renameDraft}
                    onClick={(e) => e.stopPropagation()}
                    onChange={(e) => setRenameDraft(e.target.value)}
                    onKeyDown={(e) => {
                      e.stopPropagation();
                      if (e.key === "Enter") {
                        e.preventDefault();
                        skipBlurCommitRef.current = true;
                        commitRename(ch);
                      } else if (e.key === "Escape") {
                        e.preventDefault();
                        cancelRename();
                      }
                    }}
                    onBlur={() => {
                      if (skipBlurCommitRef.current) {
                        skipBlurCommitRef.current = false;
                        return;
                      }
                      commitRename(ch);
                    }}
                    className="w-[140px] px-1.5 py-0 rounded bg-[#141414] border border-[#3794ff] text-[11.5px] font-semibold text-[#e5e5e5] outline-none"
                  />
                ) : (
                  <span
                    onDoubleClick={(e) => {
                      e.stopPropagation();
                      startRename(ch);
                    }}
                    title={
                      onRenameChapter
                        ? ch.sourceProjectTitle
                          ? `from ${ch.sourceProjectTitle} · Double-click to rename`
                          : "Double-click to rename"
                        : ch.sourceProjectTitle
                          ? `from ${ch.sourceProjectTitle}`
                          : undefined
                    }
                  >
                    {ch.title}
                  </span>
                )}

                {active && !isEditing && onRenameChapter && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      startRename(ch);
                    }}
                    title="Rename chapter"
                    aria-label={`Rename chapter ${ch.num}`}
                    className="p-0.5 rounded text-[#6e6e6e] hover:text-[#e5e5e5] hover:bg-[#383838] transition cursor-pointer"
                  >
                    <Pencil className="w-2.5 h-2.5" />
                  </button>
                )}

                {ch.sourceProjectTitle && (
                  <span
                    className="studio-mono text-[9.5px] px-1.5 py-0.2 rounded-full border border-[#383838] bg-[#1f1f1f] text-[#9d9d9d] max-w-[140px] truncate"
                    title={`from ${ch.sourceProjectTitle}`}
                  >
                    from {ch.sourceProjectTitle}
                  </span>
                )}

                {hasAspectMismatch && (
                  <span
                    className="studio-mono text-[9.5px] px-1.5 py-0.2 rounded-full border border-[#d29922]/50 bg-[#d29922]/15 text-[#d29922]"
                    title={`Source aspect ${ch.sourceAspect} adapted to ${projectAspect}`}
                  >
                    {ch.sourceAspect}→{projectAspect}
                  </span>
                )}

                <span
                  className={`studio-mono text-[9.5px] px-1.5 py-0.2 rounded-full border ${
                    ch.rendererId === "manim"
                      ? "border-purple-400/40 bg-purple-400/12 text-purple-200"
                      : "border-[#3794ff]/35 bg-[#3794ff]/10 text-blue-200"
                  }`}
                >
                  {ch.rendererId === "manim" ? "Manim" : "Skia"}
                </span>
                {chStale && (
                  <span
                    className="w-2 h-2 rounded-full bg-[#d29922]"
                    title="Chapter has stale beats"
                  />
                )}

                {chapters.length > 1 && onDeleteChapter && !isEditing && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleDeleteClick(ch);
                    }}
                    title={`Delete CH ${ch.num}`}
                    aria-label={`Delete chapter ${ch.num}`}
                    className="ml-0.5 p-0.5 rounded text-[#6e6e6e] hover:text-[#f85149] hover:bg-[#383838] transition cursor-pointer"
                  >
                    <Trash2 className="w-2.5 h-2.5" />
                  </button>
                )}
              </div>
            );
          })}
          <button
            onClick={onAddChapter}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full border border-dashed border-[#3c3c3c] text-[11px] font-semibold text-[#9d9d9d] hover:text-white hover:border-[#5a5a5a] cursor-pointer whitespace-nowrap shrink-0"
          >
            <Plus className="w-3 h-3" />
            Chapter
          </button>

          {confirmDeleteChapter && onDeleteChapter && (
            <div className="inline-flex items-center gap-1.5 pl-2.5 pr-1.5 py-0.5 rounded-full bg-[#1f1f1f] border border-[#f85149]/50 text-[11px] whitespace-nowrap shrink-0">
              <span className="text-[#e5e5e5] font-medium">
                Delete CH {confirmDeleteChapter.num}?
              </span>
              <button
                type="button"
                onClick={() => {
                  const id = confirmDeleteChapter.id;
                  setConfirmDeleteChapterId(null);
                  onDeleteChapter(id);
                }}
                className="px-2 py-0.5 rounded-full bg-[#f85149]/20 hover:bg-[#f85149]/35 border border-[#f85149]/60 text-[#f85149] font-semibold cursor-pointer"
              >
                Delete
              </button>
              <button
                type="button"
                onClick={() => setConfirmDeleteChapterId(null)}
                className="px-2 py-0.5 rounded-full bg-[#252526] hover:bg-[#2a2d2e] border border-[#383838] text-[#cccccc] cursor-pointer"
              >
                Cancel
              </button>
            </div>
          )}
        </div>

        {staleCount > 0 && (
          <button
            onClick={onRerenderStale}
            disabled={pipelineRunning}
            className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-400/15 border border-amber-400/50 text-amber-200 hover:bg-amber-400/25 studio-mono text-[11px] font-bold whitespace-nowrap transition cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3 h-3 ${pipelineRunning ? "animate-spin" : ""}`} />
            Re-render stale ({staleCount})
          </button>
        )}
      </div>

      {/* Horizontally scrollable beat cards */}
      <div className="flex items-stretch gap-2.5 overflow-x-auto studio-scroll pb-1">
        {beats.map((b, i) => {
          const bw = words.filter((w) => w.beatId === b.id);
          const bounds = getBeatTimingBounds(b, words);
          const firstWord = bw[0]?.displayText ?? "…";
          const lastWord = bw[bw.length - 1]?.displayText ?? "…";
          const openCnt = threads.filter(
            (t) => !t.dismissed && t.beatId === b.id,
          ).length;
          const isActive = b.id === activeBeatId;
          let branchRefBeat: Beat | undefined;
          if (b.startFrom.mode === "branch") {
            const refId = b.startFrom.fromBeatId;
            branchRefBeat = allBeats.find((ab) => ab.id === refId);
          }

          return (
            <div key={b.id} className="flex items-stretch gap-2.5 shrink-0 flex-1 min-w-[260px]">
              <article
                onClick={() => onSelectBeat(b.id)}
                className={`flex-1 min-w-[220px] p-2.5 rounded-[14px] bg-[#181818]/94 border-[1.5px] flex flex-col gap-1.5 cursor-pointer shadow-[0_12px_28px_rgba(0,0,0,0.3)] transition ${
                  isActive
                    ? "border-blue-400 shadow-[0_0_0_2px_rgba(96,165,250,0.2),0_14px_32px_rgba(0,0,0,0.42)]"
                    : "border-[#2b2b2b] hover:border-[#454545]"
                }`}
              >
                <div className="flex items-center justify-between gap-1.5">
                  <span className="studio-serif text-[14.5px] font-bold truncate flex items-center gap-1.5">
                    <span className="truncate">
                      {b.num} {b.title}
                    </span>
                    {b.startFrom.mode === "blank" && (
                      <span
                        className="studio-mono text-[9.5px] px-1.5 py-0.5 rounded-full bg-blue-400/12 border border-blue-400/40 text-blue-200 font-bold shrink-0"
                        title="Starts from a blank canvas"
                      >
                        Blank
                      </span>
                    )}
                    {b.startFrom.mode === "branch" && (
                      <span
                        className="studio-mono text-[9.5px] px-1.5 py-0.5 rounded-full bg-amber-400/14 border border-amber-400/45 text-amber-200 font-bold shrink-0"
                        title={`Branches from Beat ${branchRefBeat?.num ?? "?"}`}
                      >
                        From B{branchRefBeat?.num ?? "?"}
                      </span>
                    )}
                    {b.renderStale && (
                      <span
                        className="studio-mono text-[9.5px] px-1.5 py-0.5 rounded-full bg-amber-400/18 border border-amber-400/50 text-amber-200 font-bold shrink-0"
                        title="Script, voice, or style changed since last render"
                      >
                        Stale
                      </span>
                    )}
                  </span>

                  <span className="inline-flex items-center gap-1 shrink-0">
                    {openCnt > 0 && (
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          onOpenBeatThreads(b.id);
                        }}
                        title="Filter Threads to this beat"
                        className="studio-mono text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-amber-400/18 border border-amber-400/50 text-amber-200 hover:bg-amber-400/30 cursor-pointer"
                      >
                        💬 {openCnt}
                      </button>
                    )}
                    <span
                      className={`studio-mono text-[10px] font-bold px-1.5 py-0.5 rounded-full border ${
                        b.voiceSource === "voice"
                          ? "border-emerald-400/45 bg-emerald-400/12 text-emerald-300"
                          : "border-[#454545] bg-[#1f1f1f] text-blue-300"
                      }`}
                    >
                      {b.voiceSource === "voice" ? "🎙" : "TTS"}
                    </span>
                  </span>
                </div>

                <div
                  className={`h-[104px] rounded-[9px] overflow-hidden border border-white/10 shrink-0 ${
                    styleKit.transparent ? "studio-checker" : ""
                  }`}
                >
                  <MathStageSvg
                    id={`fs_${b.id}`}
                    sceneKind={b.sceneKind}
                    aspect="16:9"
                    mode="rendered"
                    styleKit={styleKit}
                    visualEffects={visualEffects}
                  />
                </div>

                <div className="flex items-center justify-between gap-2 text-[11.5px] text-[#9d9d9d]">
                  <span className="truncate">
                    <strong className="text-[#cccccc]">"{firstWord}"</strong> →{" "}
                    <strong className="text-[#cccccc]">"{lastWord}"</strong>
                  </span>
                  <span className="studio-mono text-[10px] shrink-0 text-[#858585]">
                    {(bounds.end - bounds.start).toFixed(1)}s
                  </span>
                </div>
              </article>

              {i < beats.length - 1 && (
                <div className="w-[82px] shrink-0 flex flex-col items-center justify-center gap-1">
                  <div className="w-full flex items-center justify-center gap-1">
                    <span className="text-blue-400 text-[13px] font-bold leading-none">
                      →
                    </span>
                    <button
                      type="button"
                      onClick={() => onOpenAddBeat(b.id)}
                      title="Insert a beat here"
                      className="w-4 h-4 rounded-full bg-[#252526] hover:bg-blue-400/25 border border-[#3c3c3c] hover:border-blue-400/70 text-[#9d9d9d] hover:text-blue-200 flex items-center justify-center transition cursor-pointer"
                    >
                      <Plus className="w-2.5 h-2.5" />
                    </button>
                  </div>
                  <button
                    onClick={() => onCycleHandoff(b.id)}
                    title="Click to cycle hand-off transition"
                    className="w-full px-1.5 py-1 rounded-lg border border-[#3c3c3c] bg-[#1b1b1b] hover:bg-[#2a2d2e] text-[#cccccc] studio-mono text-[9.5px] font-bold cursor-pointer text-center leading-tight"
                  >
                    {b.handoffMode}
                  </button>
                  <div className="w-full h-[2px] bg-gradient-to-r from-[#3c3c3c] via-blue-400 to-[#3c3c3c]" />
                </div>
              )}
            </div>
          );
        })}

        <button
          onClick={() => onOpenAddBeat("end")}
          className="w-[54px] shrink-0 rounded-[14px] border border-dashed border-[#3c3c3c] bg-[#181818]/50 hover:bg-[#252526] text-[#9d9d9d] hover:text-white text-[11px] font-bold flex flex-col items-center justify-center gap-0.5 cursor-pointer"
          title="Append a new beat to this chapter"
        >
          <Plus className="w-4 h-4" />
          <span>Beat</span>
        </button>
      </div>
    </div>
  );
}
