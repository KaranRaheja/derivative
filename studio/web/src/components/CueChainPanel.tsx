import {
  AlertTriangle,
  Crosshair,
  Link2,
  Pencil,
  Plus,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { useEffect, useState } from "react";
import {
  ANIMATION_PRESETS,
  CANVAS_TARGETS,
  suggestCueAnimation,
} from "../data/mockProjects";
import {
  CUE_COLOR_CLASSES,
  type AnimationCategory,
  type Beat,
  type Cue,
  type CueAnchor,
  type CueColor,
  type CueDraft,
  type PickingCueState,
  type WordToken,
} from "../types/studio";
import { getCueTimes } from "../utils/mathNormalizer";

export interface CueChainPanelProps {
  beat: Beat;
  nextBeat?: Beat;
  cues: Cue[];
  allBeats: Beat[];
  words: WordToken[];
  activeCueId: string;
  pickingCue: PickingCueState | null;
  cueDraft: CueDraft | null;
  onSelectCue: (cueId: string) => void;
  onStartRebind: (cueId: string) => void;
  onOpenNewCue: () => void;
  onOpenEditCue: (cue: Cue) => void;
  onChangeCueDraft: (draft: CueDraft | null) => void;
  onStartPickForComposer: () => void;
  onSaveCueDraft: (draft: CueDraft) => void;
  onDeleteCue: (cueId: string) => void;
}

type PresetTab = "appear" | "emphasize" | "transform_exit";

const PRESET_TABS: { id: PresetTab; label: string }[] = [
  { id: "appear", label: "Appear" },
  { id: "emphasize", label: "Emphasize" },
  { id: "transform_exit", label: "Move / Exit" },
];

const SWATCH_COLORS: { id: CueColor; bg: string; ring: string; title: string }[] = [
  { id: "gold", bg: "bg-amber-400", ring: "ring-amber-200", title: "Gold" },
  { id: "coral", bg: "bg-[#f06d68]", ring: "ring-red-200", title: "Coral" },
  { id: "emerald", bg: "bg-emerald-400", ring: "ring-emerald-200", title: "Emerald" },
  { id: "blue", bg: "bg-blue-400", ring: "ring-blue-200", title: "Blue" },
  { id: "purple", bg: "bg-purple-400", ring: "ring-purple-200", title: "Purple" },
];

function tabForCategory(cat?: AnimationCategory): PresetTab {
  if (cat === "emphasize") return "emphasize";
  if (cat === "transform" || cat === "exit") return "transform_exit";
  return "appear";
}

function applyTemplate(template: string, targetSymbol: string): string {
  return template.replace(/\{target\}/g, targetSymbol.trim() || "target");
}

function describeDraftAnchor(
  anchor: CueAnchor | null,
  allBeats: Beat[],
  words: WordToken[],
): {
  bound: boolean;
  isPause: boolean;
  startLabel: string;
  endLabel: string;
  anchorText: string;
} {
  if (!anchor) {
    return {
      bound: false,
      isPause: false,
      startLabel: "",
      endLabel: "",
      anchorText: "",
    };
  }

  if (anchor.kind === "pause_after") {
    const anchorBeat = allBeats.find((b) => b.id === anchor.beatId);
    const effPause = anchorBeat
      ? Math.max(0.1, anchorBeat.pauseAfter.durationSec + anchorBeat.pauseAfter.trimOffsetSec)
      : 0.5;
    const label = `[pause ${effPause.toFixed(1)}s]`;
    return {
      bound: true,
      isPause: true,
      startLabel: label,
      endLabel: "",
      anchorText: label,
    };
  }

  const sw = words.find((w) => w.id === anchor.startWordId);
  const ew = words.find((w) => w.id === anchor.endWordId);
  const startLabel = sw?.displayText ?? anchor.fallbackStartText;
  const endLabel = ew?.displayText ?? anchor.fallbackEndText;

  let anchorText = startLabel === endLabel ? startLabel : `${startLabel} ${endLabel}`;
  if (sw && ew && sw.beatId === ew.beatId) {
    const beatWords = words.filter((w) => w.beatId === sw.beatId);
    const i1 = beatWords.findIndex((w) => w.id === sw.id);
    const i2 = beatWords.findIndex((w) => w.id === ew.id);
    if (i1 !== -1 && i2 !== -1) {
      const lo = Math.min(i1, i2);
      const hi = Math.max(i1, i2);
      anchorText = beatWords
        .slice(lo, hi + 1)
        .map((w) => w.displayText)
        .join(" ");
    }
  }

  return {
    bound: true,
    isPause: false,
    startLabel,
    endLabel,
    anchorText,
  };
}

export function CueChainPanel({
  beat,
  nextBeat,
  cues,
  allBeats,
  words,
  activeCueId,
  pickingCue,
  cueDraft,
  onSelectCue,
  onStartRebind,
  onOpenNewCue,
  onOpenEditCue,
  onChangeCueDraft,
  onStartPickForComposer,
  onSaveCueDraft,
  onDeleteCue,
}: CueChainPanelProps) {
  const [presetTab, setPresetTab] = useState<PresetTab>("appear");

  useEffect(() => {
    if (!cueDraft) return;
    const preset = ANIMATION_PRESETS.find((p) => p.id === cueDraft.presetId);
    if (preset) {
      setPresetTab(tabForCategory(preset.category));
    }
  }, [cueDraft?.editingCueId, cueDraft?.presetId]);

  const filteredPresets = ANIMATION_PRESETS.filter((p) => {
    if (presetTab === "appear") return p.category === "appear";
    if (presetTab === "emphasize") return p.category === "emphasize";
    return p.category === "transform" || p.category === "exit";
  });

  const draftAnchorInfo = cueDraft
    ? describeDraftAnchor(cueDraft.anchor, allBeats, words)
    : null;

  const isPickingForComposer = pickingCue?.target === "composer";

  const handleSuggest = () => {
    if (!cueDraft || !draftAnchorInfo) return;
    const suggestion = suggestCueAnimation({
      prompt: cueDraft.promptText,
      anchorText: draftAnchorInfo.anchorText,
      isPause: draftAnchorInfo.isPause,
    });
    const matchedPreset = ANIMATION_PRESETS.find((p) => p.id === suggestion.presetId);
    if (matchedPreset) {
      setPresetTab(tabForCategory(matchedPreset.category));
    }
    onChangeCueDraft({
      ...cueDraft,
      presetId: suggestion.presetId,
      targetSymbol: suggestion.targetSymbol,
      action: suggestion.action,
      desc: suggestion.desc,
      color: suggestion.color,
      highlightKey: suggestion.highlightKey,
    });
  };

  const handleApplyPreset = (presetId: string) => {
    if (!cueDraft) return;
    const preset = ANIMATION_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    const target = cueDraft.targetSymbol.trim() || "target";
    onChangeCueDraft({
      ...cueDraft,
      presetId: preset.id,
      action: applyTemplate(preset.template, target),
      desc: applyTemplate(preset.descTemplate, target),
      color: preset.defaultColor,
    });
  };

  const handleSelectTarget = (codeSymbol: string, highlightKey: string) => {
    if (!cueDraft) return;
    const preset = ANIMATION_PRESETS.find((p) => p.id === cueDraft.presetId);
    onChangeCueDraft({
      ...cueDraft,
      targetSymbol: codeSymbol,
      highlightKey,
      action: preset ? applyTemplate(preset.template, codeSymbol) : cueDraft.action,
      desc: preset ? applyTemplate(preset.descTemplate, codeSymbol) : cueDraft.desc,
    });
  };

  const canSaveDraft =
    Boolean(cueDraft) &&
    Boolean(cueDraft?.action.trim()) &&
    Boolean(cueDraft?.anchor);

  return (
    <section className="rounded-[18px] bg-[#181818]/94 border border-[#2b2b2b] shadow-[0_20px_48px_rgba(0,0,0,0.34)] p-4 flex flex-col gap-2.5 overflow-hidden min-h-0">
      <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-[#2b2b2b] shrink-0">
        <div className="min-w-0">
          <h2 className="studio-serif text-[16px] font-bold truncate">
            Beat {beat.num} ({beat.title}) · Cue Chain
          </h2>
          <p className="text-[11px] text-[#9d9d9d]">
            Stable word-ID or pause anchors → next cue
          </p>
        </div>
        <button
          onClick={onOpenNewCue}
          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#252526] hover:bg-[#2b2b2b] border border-[#383838] text-[11px] font-semibold text-blue-200 cursor-pointer shrink-0"
        >
          <Plus className="w-3 h-3" />
          Cue
        </button>
      </div>

      <div className="flex-1 overflow-y-auto studio-scroll flex flex-col gap-1.5 pr-1 min-h-0">
        {cueDraft && draftAnchorInfo && (
          <div className="mb-1.5 rounded-xl bg-[#181818] border-[1.5px] border-blue-400/55 shadow-[0_12px_30px_rgba(0,0,0,0.45)] p-3 flex flex-col gap-2.5 shrink-0">
            {/* Composer Header */}
            <div className="flex items-center justify-between gap-2 border-b border-[#2b2b2b] pb-2">
              <div className="flex items-center gap-2 min-w-0">
                <span className="studio-serif text-[14.5px] font-bold text-white truncate">
                  {cueDraft.editingCueId ? "Edit Cue" : "New Animation Cue"}
                </span>
                <span className="studio-mono text-[9.5px] px-1.5 py-0.5 rounded-full bg-blue-400/14 border border-blue-400/40 text-blue-200 shrink-0">
                  Beat {beat.num}
                </span>
              </div>
              <button
                type="button"
                onClick={() => onChangeCueDraft(null)}
                className="p-1 rounded-md bg-[#252526] border border-[#2b2b2b] text-[#9d9d9d] hover:text-white cursor-pointer shrink-0"
                title="Close composer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* When (Anchor) row */}
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
                <span className="studio-mono text-[9.5px] uppercase tracking-wider text-[#858585]">
                  When
                </span>
                {!draftAnchorInfo.bound ? (
                  <span className="px-2 py-0.5 rounded-md bg-[#252526] border border-dashed border-[#454545] text-[10.5px] text-[#9d9d9d]">
                    Not bound yet
                  </span>
                ) : draftAnchorInfo.isPause ? (
                  <span className="px-2 py-0.5 rounded-md text-[10.5px] font-bold bg-slate-300 text-[#141414]">
                    ⏸ {draftAnchorInfo.startLabel}
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 flex-wrap">
                    <span
                      className={`px-1.5 py-0.5 rounded-md text-[10.5px] font-bold ${
                        CUE_COLOR_CLASSES[cueDraft.color].chip
                      }`}
                    >
                      "{draftAnchorInfo.startLabel}"
                    </span>
                    <span className="text-[#9d9d9d] text-[10.5px]">→</span>
                    <span
                      className={`px-1.5 py-0.5 rounded-md text-[10.5px] font-bold ${
                        CUE_COLOR_CLASSES[cueDraft.color].chip
                      }`}
                    >
                      "{draftAnchorInfo.endLabel}"
                    </span>
                  </span>
                )}
              </div>

              <button
                type="button"
                onClick={onStartPickForComposer}
                className={`inline-flex items-center gap-1 px-2 py-1 rounded-md border studio-mono text-[10px] font-bold transition cursor-pointer shrink-0 ${
                  isPickingForComposer
                    ? "bg-blue-400/25 border-blue-400 text-blue-100 shadow-[0_0_0_1px_rgba(96,165,250,0.4)]"
                    : "bg-[#252526] border-[#383838] text-blue-200 hover:border-blue-400/60"
                }`}
              >
                <Crosshair className="w-3 h-3" />
                {isPickingForComposer ? "Picking…" : "Pick in Script"}
              </button>
            </div>

            {/* Describe animation (LLM) */}
            <div className="flex flex-col gap-1">
              <span className="studio-mono text-[9.5px] uppercase tracking-wider text-[#858585]">
                Describe animation (LLM)
              </span>
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={cueDraft.promptText}
                  onChange={(e) =>
                    onChangeCueDraft({ ...cueDraft, promptText: e.target.value })
                  }
                  placeholder="e.g. pulse the right-angle square in gold"
                  className="flex-1 min-w-0 rounded-lg bg-[#141414] border border-[#2b2b2b] focus:border-blue-400/70 px-2.5 py-1.5 text-[11.5px] text-white outline-none"
                />
                <button
                  type="button"
                  onClick={handleSuggest}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-400/15 hover:bg-amber-400/25 border border-amber-400/50 text-amber-200 studio-mono text-[10.5px] font-bold whitespace-nowrap transition cursor-pointer shrink-0"
                >
                  <Sparkles className="w-3 h-3" />
                  Suggest
                </button>
              </div>
            </div>

            {/* Preset Category tabs + chips */}
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center gap-1 border-b border-[#2a2d2e] pb-1">
                {PRESET_TABS.map((t) => {
                  const active = presetTab === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setPresetTab(t.id)}
                      className={`px-2 py-0.5 rounded-md text-[10.5px] font-semibold transition cursor-pointer ${
                        active
                          ? "bg-[#252526] text-white border border-[#454545]"
                          : "text-[#9d9d9d] hover:text-white border border-transparent"
                      }`}
                    >
                      {t.label}
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-wrap gap-1.5">
                {filteredPresets.map((preset) => {
                  const active = cueDraft.presetId === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => handleApplyPreset(preset.id)}
                      className={`px-2 py-1 rounded-md border text-[10.5px] font-semibold transition cursor-pointer ${
                        active
                          ? "bg-blue-400/18 border-blue-400/70 text-blue-100"
                          : "bg-[#252526] border-[#2b2b2b] text-[#cccccc] hover:border-[#454545]"
                      }`}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Target Object quick chips + custom input */}
            <div className="flex flex-col gap-1.5">
              <span className="studio-mono text-[9.5px] uppercase tracking-wider text-[#858585]">
                Target Object
              </span>
              <div className="flex flex-wrap gap-1">
                {CANVAS_TARGETS.map((target) => {
                  const active = cueDraft.targetSymbol === target.codeSymbol;
                  return (
                    <button
                      key={target.id}
                      type="button"
                      onClick={() =>
                        handleSelectTarget(target.codeSymbol, target.highlightKey)
                      }
                      className={`px-1.5 py-0.5 rounded-md border studio-mono text-[10px] transition cursor-pointer ${
                        active
                          ? "bg-emerald-400/16 border-emerald-400/60 text-emerald-200 font-bold"
                          : "bg-[#1f1f1f] border-[#2b2b2b] text-[#9d9d9d] hover:text-white hover:border-[#454545]"
                      }`}
                      title={target.codeSymbol}
                    >
                      {target.label}
                    </button>
                  );
                })}
              </div>
              <input
                type="text"
                value={cueDraft.targetSymbol}
                onChange={(e) =>
                  onChangeCueDraft({ ...cueDraft, targetSymbol: e.target.value })
                }
                placeholder="Custom target symbol (e.g. angle_arc)"
                className="rounded-lg bg-[#141414] border border-[#2b2b2b] focus:border-blue-400/70 px-2.5 py-1 studio-mono text-[11px] text-[#cccccc] outline-none"
              />
            </div>

            {/* Action expression + Description */}
            <div className="flex flex-col gap-1.5">
              <label className="flex flex-col gap-1">
                <span className="studio-mono text-[9.5px] uppercase tracking-wider text-[#858585]">
                  Action expression
                </span>
                <input
                  type="text"
                  value={cueDraft.action}
                  onChange={(e) =>
                    onChangeCueDraft({ ...cueDraft, action: e.target.value })
                  }
                  placeholder="Indicate(target)"
                  className="rounded-lg bg-[#141414] border border-[#2b2b2b] focus:border-blue-400/70 px-2.5 py-1.5 studio-mono text-[11px] font-bold text-[#e5e5e5] outline-none"
                />
              </label>

              <label className="flex flex-col gap-1">
                <span className="studio-mono text-[9.5px] uppercase tracking-wider text-[#858585]">
                  Description
                </span>
                <input
                  type="text"
                  value={cueDraft.desc}
                  onChange={(e) =>
                    onChangeCueDraft({ ...cueDraft, desc: e.target.value })
                  }
                  placeholder="Brief note describing this animation"
                  className="rounded-lg bg-[#141414] border border-[#2b2b2b] focus:border-blue-400/70 px-2.5 py-1 text-[11.5px] text-[#cccccc] outline-none"
                />
              </label>
            </div>

            {/* Cue color swatches + actions */}
            <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-[#2a2d2e]">
              <div className="flex items-center gap-1.5">
                <span className="studio-mono text-[9.5px] uppercase tracking-wider text-[#858585] mr-0.5">
                  Color
                </span>
                {SWATCH_COLORS.map((sw) => {
                  const active = cueDraft.color === sw.id;
                  return (
                    <button
                      key={sw.id}
                      type="button"
                      title={sw.title}
                      onClick={() => onChangeCueDraft({ ...cueDraft, color: sw.id })}
                      className={`w-4 h-4 rounded-full ${sw.bg} transition cursor-pointer ${
                        active
                          ? `ring-2 ring-offset-2 ring-offset-[#181818] ${sw.ring} scale-110`
                          : "opacity-75 hover:opacity-100"
                      }`}
                    />
                  );
                })}
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => onChangeCueDraft(null)}
                  className="px-2.5 py-1 rounded-lg bg-[#252526] hover:bg-[#2b2b2b] border border-[#2b2b2b] text-[11px] font-semibold text-[#cccccc] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={!canSaveDraft}
                  onClick={() => onSaveCueDraft(cueDraft)}
                  className="px-2.5 py-1 rounded-lg bg-[#e5e5e5] hover:bg-white text-[#141414] text-[11px] font-bold transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  {cueDraft.editingCueId ? "Save Changes" : "Add Cue"}
                </button>
              </div>
            </div>
          </div>
        )}

        {cues.length === 0 ? (
          <div className="p-6 text-center text-[#9d9d9d] text-[12.5px]">
            No cues in this beat yet. Click <strong>+ Cue</strong> to bind an animation to a word span or pause.
          </div>
        ) : (
          cues.map((c, idx) => {
            const tm = getCueTimes(c, allBeats, words);
            const active = c.id === activeCueId;
            const isPicking =
              pickingCue?.target === "existing_cue" && pickingCue.cueId === c.id;
            const isEditing = cueDraft?.editingCueId === c.id;
            const cStyle = CUE_COLOR_CLASSES[c.color];
            const needsRebind = c.bindingStatus === "needs_rebind";

            return (
              <div key={c.id} className="flex flex-col gap-1">
                {idx > 0 && (
                  <div className="pl-3 studio-mono text-[10px] text-[#858585]">
                    ↓ leads into next animation
                  </div>
                )}
                <div
                  onClick={() => onSelectCue(c.id)}
                  className={`p-2.5 rounded-xl border-[1.5px] flex flex-col gap-1.5 cursor-pointer transition ${
                    isPicking || isEditing
                      ? "border-blue-400 bg-blue-400/10"
                      : needsRebind
                        ? "border-amber-400/70 bg-amber-400/8"
                        : active
                          ? "border-amber-400 bg-amber-400/9 shadow-[inset_3px_0_0_#fbbf24]"
                          : "border-[#2b2b2b] bg-[#252526] hover:border-[#454545]"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-1 flex-wrap">
                      {c.anchor.kind === "pause_after" ? (
                        <span className="px-2 py-0.5 rounded-md text-[11px] font-bold bg-slate-300 text-[#141414]">
                          ⏸ {tm.startLabel}
                        </span>
                      ) : (
                        <>
                          <span className={`px-1.5 py-0.5 rounded-md text-[11px] font-bold ${cStyle.chip}`}>
                            "{tm.startLabel}"
                          </span>
                          <span className="text-[#9d9d9d] text-[11px]">→</span>
                          <span className={`px-1.5 py-0.5 rounded-md text-[11px] font-bold ${cStyle.chip}`}>
                            "{tm.endLabel}"
                          </span>
                        </>
                      )}
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onStartRebind(c.id);
                        }}
                        title="Re-bind start and end words in the script"
                        className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md border studio-mono text-[10px] font-semibold cursor-pointer ${
                          needsRebind
                            ? "border-amber-400/60 bg-amber-400/18 text-amber-200"
                            : "border-[#383838] bg-[#181818] text-[#9d9d9d] hover:text-white"
                        }`}
                      >
                        <Link2 className="w-2.5 h-2.5" />
                        Re-bind
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onOpenEditCue(c);
                        }}
                        title="Edit cue animation"
                        className="p-1 rounded-md border border-[#383838] bg-[#181818] text-[#9d9d9d] hover:text-blue-200 hover:border-blue-400/50 cursor-pointer"
                      >
                        <Pencil className="w-2.5 h-2.5" />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onDeleteCue(c.id);
                        }}
                        title="Delete cue"
                        className="p-1 rounded-md border border-[#383838] bg-[#181818] text-[#9d9d9d] hover:text-red-300 hover:border-red-400/50 cursor-pointer"
                      >
                        <Trash2 className="w-2.5 h-2.5" />
                      </button>
                    </div>
                  </div>

                  {needsRebind && (
                    <div className="inline-flex items-center gap-1.5 text-[10.5px] font-semibold text-amber-200">
                      <AlertTriangle className="w-3 h-3 shrink-0" />
                      <span>Word removed in script edit — re-bind anchor</span>
                    </div>
                  )}

                  <div className="studio-mono text-[11px] font-bold text-[#e5e5e5] break-words">
                    {c.action}
                  </div>
                  <div className="text-[11.5px] text-[#9d9d9d]">{c.desc}</div>
                  <div className="flex items-center justify-between studio-mono text-[10px] text-[#858585]">
                    <span>
                      {c.anchor.kind === "pause_after"
                        ? "Pause Anchor"
                        : `IDs ${c.anchor.startWordId}→${c.anchor.endWordId}`}
                    </span>
                    <span>auto {tm.duration.toFixed(2)}s</span>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      <div className="px-2.5 py-2 rounded-[10px] border border-emerald-400/30 bg-emerald-400/8 studio-mono text-[10px] text-emerald-200 flex items-center justify-between gap-2 shrink-0">
        <span className="truncate">
          {nextBeat
            ? `↳ Hands off → Beat ${nextBeat.num} · ${beat.handoffMode}`
            : "↳ Final Beat in Chapter"}
        </span>
        <span className="truncate text-emerald-300/90">Keep: {beat.keep}</span>
      </div>
    </section>
  );
}
