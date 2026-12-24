import {
  Check,
  CopyPlus,
  ImagePlus,
  RotateCcw,
  Send,
  Sparkles,
  X,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { DragEvent, FormEvent } from "react";
import { designStyleLlmApi } from "../api/studioClient";
import type { AspectRatio, StyleEffects, StyleKit, VisualEffects } from "../types/studio";
import {
  DEFAULT_STYLE_EFFECTS,
  STYLE_STARTER_PROMPTS,
  interpretStylePrompt,
  normalizeStyleEffects,
  summarizeStyleEffects,
  type StyleChatMessage,
} from "../utils/styleDesigner";
import { MathStageSvg } from "./MathStageSvg";

interface StyleStudioViewProps {
  styleKits: StyleKit[];
  activeKitId: string;
  aspect: AspectRatio;
  visualEffects: VisualEffects;
  styleModelName: string;
  backendConnected?: boolean;
  onSelectKit: (id: string) => void;
  onUpdateKit: (kit: StyleKit) => void;
  onCreateKit: (kit: StyleKit) => void;
}

const ACCENT_SWATCHES = ["#E04F44", "#F59E0B", "#3B82F6", "#10B981", "#A855F7"];

const FX_PRESETS: Array<{ label: string; effects: StyleEffects }> = [
  {
    label: "Rough Sketch",
    effects: {
      sketchiness: 0.65,
      chromaticAberration: 0,
      glow: 0,
      grain: 0.22,
      vignette: 0.18,
      scanlines: 0,
    },
  },
  {
    label: "Chromatic RGB",
    effects: {
      sketchiness: 0,
      chromaticAberration: 4.5,
      glow: 0.35,
      grain: 0.08,
      vignette: 0.2,
      scanlines: 0,
    },
  },
  {
    label: "Neon Glow",
    effects: {
      sketchiness: 0,
      chromaticAberration: 0,
      glow: 0.72,
      grain: 0.05,
      vignette: 0.3,
      scanlines: 0,
    },
  },
  {
    label: "Retro CRT",
    effects: {
      sketchiness: 0,
      chromaticAberration: 2.0,
      glow: 0.4,
      grain: 0.25,
      vignette: 0.48,
      scanlines: 0.55,
    },
  },
  {
    label: "Reset FX",
    effects: { ...DEFAULT_STYLE_EFFECTS },
  },
];

const INITIAL_CHALKBOARD_PROPOSAL: StyleKit = {
  id: "chalkboard",
  name: "Studio Chalkboard Amber",
  bg: "#192622",
  gridMinor: "#22342E",
  gridMajor: "#2D443D",
  ink: "#F1F3EB",
  accent: "#F59E0B",
  secondary: "#86EFAC",
  tertiary: "#7DD3FC",
  highlight: "#F59E0B",
  strokeWidth: 4.6,
  showGrid: false,
  transparent: false,
  effects: {
    ...DEFAULT_STYLE_EFFECTS,
    grain: 0.16,
    vignette: 0.22,
  },
};

function nowStamp(): string {
  return new Date().toTimeString().slice(0, 5);
}

export function StyleStudioView({
  styleKits,
  activeKitId,
  aspect,
  visualEffects,
  styleModelName,
  backendConnected = false,
  onSelectKit,
  onUpdateKit,
  onCreateKit,
}: StyleStudioViewProps) {
  const activeKit = styleKits.find((k) => k.id === activeKitId) ?? styleKits[0];
  const activeEffects = normalizeStyleEffects(activeKit.effects);

  const [messages, setMessages] = useState<StyleChatMessage[]>(() => [
    {
      id: "msg_welcome",
      role: "assistant",
      text: "Describe a visual mood, drop a reference screenshot, or tweak strokes and grids live. To start, here's a high-contrast Studio Chalkboard look with warm amber accents.",
      proposedKit: INITIAL_CHALKBOARD_PROPOSAL,
      suggestedName: "Studio Chalkboard Amber",
      applied: false,
      timestamp: nowStamp(),
    },
  ]);
  const [inputText, setInputText] = useState("");
  const [pendingImage, setPendingImage] = useState<{
    previewUrl: string;
    name: string;
  } | null>(null);
  const [isDesigning, setIsDesigning] = useState(false);
  const [isDragging, setIsDragging] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const designTimerRef = useRef<number | null>(null);
  const mountedRef = useRef(true);
  const activeKitRef = useRef<StyleKit>(activeKit);
  activeKitRef.current = activeKit;
  const messagesRef = useRef<StyleChatMessage[]>(messages);
  messagesRef.current = messages;

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isDesigning]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (designTimerRef.current !== null) {
        window.clearTimeout(designTimerRef.current);
      }
    };
  }, []);

  const updateEffects = (patch: Partial<StyleEffects>) => {
    onUpdateKit({
      ...activeKit,
      effects: normalizeStyleEffects({ ...activeEffects, ...patch }),
    });
  };

  const readImageFile = (file: File) => {
    if (!file.type.startsWith("image/")) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setPendingImage({
          previewUrl: reader.result,
          name: file.name,
        });
      }
    };
    reader.readAsDataURL(file);
  };

  const handleDragOver = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    if (!isDragging) setIsDragging(true);
  };

  const handleDragLeave = (e: DragEvent<HTMLDivElement>) => {
    if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
    setIsDragging(false);
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) readImageFile(file);
  };

  const sendPrompt = (
    rawText: string,
    attachment: { previewUrl: string; name: string } | null = null,
  ) => {
    const trimmed = rawText.trim();
    if ((!trimmed && !attachment) || isDesigning) return;

    const displayPrompt =
      trimmed ||
      `Extract a cohesive style palette and stroke hierarchy from ${attachment?.name ?? "this screenshot"}.`;

    const userMsg: StyleChatMessage = {
      id: `msg_u_${Date.now()}`,
      role: "user",
      text: displayPrompt,
      imagePreviewUrl: attachment?.previewUrl,
      imageName: attachment?.name,
      timestamp: nowStamp(),
    };

    setMessages((prev) => [...prev, userMsg]);
    setInputText("");
    setPendingImage(null);
    setIsDesigning(true);

    if (designTimerRef.current !== null) {
      window.clearTimeout(designTimerRef.current);
      designTimerRef.current = null;
    }

    const baseKit: StyleKit = {
      ...activeKitRef.current,
      effects: normalizeStyleEffects(activeKitRef.current.effects),
    };

    const runOfflineFallback = (note?: string) => {
      const { reply, proposedKit, suggestedName } = interpretStylePrompt(
        trimmed,
        baseKit,
        Boolean(attachment),
      );
      const appliedKit: StyleKit = {
        ...proposedKit,
        id: baseKit.id,
        name: baseKit.name,
        effects: normalizeStyleEffects(proposedKit.effects),
      };
      onUpdateKit(appliedKit);

      const assistantMsg: StyleChatMessage = {
        id: `msg_a_${Date.now()}`,
        role: "assistant",
        text: note ? `${note}\n${reply}` : reply,
        proposedKit: appliedKit,
        previousKitSnapshot: baseKit,
        applied: true,
        suggestedName,
        modelUsed: "offline",
        timestamp: nowStamp(),
      };

      setMessages((prev) => [...prev, assistantMsg]);
      setIsDesigning(false);
    };

    if (backendConnected) {
      const recentHistory = messagesRef.current
        .slice(-8)
        .map((m) => ({ role: m.role, content: m.text }));

      void designStyleLlmApi({
        prompt: displayPrompt,
        currentKit: baseKit,
        history: recentHistory,
        referenceImageDataUrl: attachment?.previewUrl ?? null,
        model: styleModelName || undefined,
      })
        .then((resp) => {
          if (!mountedRef.current) return;
          const appliedKit: StyleKit = {
            ...baseKit,
            ...resp.proposedKit,
            id: baseKit.id,
            name: baseKit.name,
            effects: normalizeStyleEffects(resp.proposedKit.effects),
          };
          onUpdateKit(appliedKit);

          const assistantMsg: StyleChatMessage = {
            id: `msg_a_${Date.now()}`,
            role: "assistant",
            text: resp.reply,
            proposedKit: appliedKit,
            previousKitSnapshot: baseKit,
            applied: true,
            suggestedName: resp.suggestedName,
            modelUsed: resp.modelUsed,
            timestamp: nowStamp(),
          };
          setMessages((prev) => [...prev, assistantMsg]);
          setIsDesigning(false);
        })
        .catch((err: unknown) => {
          if (!mountedRef.current) return;
          const detail = err instanceof Error ? err.message : "request failed";
          runOfflineFallback(
            `LLM style call unavailable (${detail}) — fell back to offline style parser.`,
          );
        });
      return;
    }

    designTimerRef.current = window.setTimeout(() => {
      designTimerRef.current = null;
      if (!mountedRef.current) return;
      runOfflineFallback();
    }, 360);
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    sendPrompt(inputText, pendingImage);
  };

  const handleApplyMessage = (msgId: string) => {
    const target = messages.find((m) => m.id === msgId);
    if (!target?.proposedKit) return;

    const snapshot = target.previousKitSnapshot ?? { ...activeKit };
    onUpdateKit({
      ...target.proposedKit,
      id: activeKit.id,
      name: activeKit.name,
    });

    setMessages((prev) =>
      prev.map((m) =>
        m.id === msgId
          ? { ...m, previousKitSnapshot: snapshot, applied: true }
          : m,
      ),
    );
  };

  const handleRevertMessage = (msgId: string) => {
    const target = messages.find((m) => m.id === msgId);
    if (!target?.previousKitSnapshot) return;

    onUpdateKit(target.previousKitSnapshot);
    setMessages((prev) =>
      prev.map((m) => (m.id === msgId ? { ...m, applied: false } : m)),
    );
  };

  const handleSaveAsNewKit = (kit: StyleKit, suggestedName?: string) => {
    onCreateKit({
      ...kit,
      id: `kit_${Date.now()}`,
      name: suggestedName || "Custom Style",
    });
  };

  return (
    <div className="flex-1 min-h-0 overflow-hidden grid grid-cols-1 lg:grid-cols-[290px_1fr_390px] gap-5 px-6 py-4">
      {/* Left Panel: Style Kits & Live Controls */}
      <div className="max-h-full min-h-0 overflow-y-auto studio-scroll self-center lg:self-start p-5 rounded-[20px] bg-[#181818]/94 border border-[#2b2b2b] flex flex-col gap-4">
        <div>
          <h2 className="studio-serif text-[20px] font-bold">Style Kits</h2>
          <p className="text-[12px] text-[#9d9d9d]">
            Versioned JSON tokens under <span className="studio-mono">styles/</span>
          </p>
        </div>

        <div className="flex flex-col gap-2">
          {styleKits.map((k) => (
            <button
              key={k.id}
              onClick={() => onSelectKit(k.id)}
              className={`p-3 rounded-xl border text-left flex items-center justify-between gap-2 transition cursor-pointer ${
                k.id === activeKit.id
                  ? "border-blue-400 bg-blue-400/12 text-white"
                  : "border-[#2b2b2b] bg-[#252526] text-[#cccccc] hover:border-[#484848]"
              }`}
            >
              <span className="text-[13px] font-semibold truncate">{k.name}</span>
              <span
                className={`w-6 h-4 shrink-0 rounded border border-white/25 ${
                  k.transparent ? "studio-checker" : ""
                }`}
                style={{ backgroundColor: k.transparent ? undefined : k.bg }}
              />
            </button>
          ))}
        </div>

        <div className="pt-3 border-t border-[#2b2b2b] flex flex-col gap-3">
          <div className="flex flex-col gap-1.5">
            <span className="text-[11.5px] font-semibold text-[#9d9d9d]">
              Primary Accent
            </span>
            <div className="flex items-center gap-2">
              {ACCENT_SWATCHES.map((sw) => (
                <button
                  key={sw}
                  onClick={() => onUpdateKit({ ...activeKit, accent: sw })}
                  style={{ backgroundColor: sw }}
                  className={`w-6 h-6 rounded-full border-2 cursor-pointer transition ${
                    activeKit.accent.toLowerCase() === sw.toLowerCase()
                      ? "border-white scale-110"
                      : "border-transparent"
                  }`}
                />
              ))}
            </div>
          </div>

          <label className="flex flex-col gap-1">
            <div className="flex justify-between text-[11.5px]">
              <span className="text-[#9d9d9d]">Stroke Weight</span>
              <span className="studio-mono text-white">
                {activeKit.strokeWidth.toFixed(1)} px
              </span>
            </div>
            <input
              type="range"
              min={2.4}
              max={6.0}
              step={0.2}
              value={activeKit.strokeWidth}
              onChange={(e) =>
                onUpdateKit({
                  ...activeKit,
                  strokeWidth: parseFloat(e.target.value),
                })
              }
              className="accent-blue-400"
            />
          </label>

          <label className="flex items-center justify-between text-[12.5px] cursor-pointer">
            <span className="text-[#cccccc]">Show Graph Grid</span>
            <input
              type="checkbox"
              checked={activeKit.showGrid}
              onChange={(e) =>
                onUpdateKit({ ...activeKit, showGrid: e.target.checked })
              }
            />
          </label>

          {/* Effects & Render FX */}
          <div className="pt-3 border-t border-[#2b2b2b] flex flex-col gap-2.5">
            <div className="flex items-center justify-between">
              <span className="text-[11.5px] font-semibold text-[#e5e5e5]">
                Effects &amp; Render FX
              </span>
              {summarizeStyleEffects(activeEffects).length > 0 && (
                <span className="studio-mono text-[10px] text-[#3794ff]">
                  {summarizeStyleEffects(activeEffects).length} active
                </span>
              )}
            </div>

            <div className="flex flex-wrap gap-1.5">
              {FX_PRESETS.map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() =>
                    onUpdateKit({
                      ...activeKit,
                      effects: { ...preset.effects },
                    })
                  }
                  className="px-2 py-1 rounded-md text-[10.5px] font-medium bg-[#252526] hover:bg-[#2b2b2b] border border-[#383838] hover:border-[#3794ff]/60 text-[#e5e5e5] transition cursor-pointer"
                >
                  {preset.label}
                </button>
              ))}
            </div>

            <div className="flex flex-col gap-2">
              <label className="flex flex-col gap-0.5">
                <div className="flex justify-between text-[11px]">
                  <span className="text-[#9d9d9d]">Sketchiness</span>
                  <span className="studio-mono text-[#e5e5e5]">
                    {Math.round(activeEffects.sketchiness * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={activeEffects.sketchiness}
                  onChange={(e) =>
                    updateEffects({ sketchiness: parseFloat(e.target.value) })
                  }
                  className="accent-[#3794ff]"
                />
              </label>

              <label className="flex flex-col gap-0.5">
                <div className="flex justify-between text-[11px]">
                  <span className="text-[#9d9d9d]">Chromatic Aberration</span>
                  <span className="studio-mono text-[#e5e5e5]">
                    {activeEffects.chromaticAberration.toFixed(1)} px
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={10}
                  step={0.5}
                  value={activeEffects.chromaticAberration}
                  onChange={(e) =>
                    updateEffects({
                      chromaticAberration: parseFloat(e.target.value),
                    })
                  }
                  className="accent-[#3794ff]"
                />
              </label>

              <label className="flex flex-col gap-0.5">
                <div className="flex justify-between text-[11px]">
                  <span className="text-[#9d9d9d]">Glow / Bloom</span>
                  <span className="studio-mono text-[#e5e5e5]">
                    {Math.round(activeEffects.glow * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={activeEffects.glow}
                  onChange={(e) =>
                    updateEffects({ glow: parseFloat(e.target.value) })
                  }
                  className="accent-[#3794ff]"
                />
              </label>

              <label className="flex flex-col gap-0.5">
                <div className="flex justify-between text-[11px]">
                  <span className="text-[#9d9d9d]">Film Grain</span>
                  <span className="studio-mono text-[#e5e5e5]">
                    {Math.round(activeEffects.grain * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={activeEffects.grain}
                  onChange={(e) =>
                    updateEffects({ grain: parseFloat(e.target.value) })
                  }
                  className="accent-[#3794ff]"
                />
              </label>

              <label className="flex flex-col gap-0.5">
                <div className="flex justify-between text-[11px]">
                  <span className="text-[#9d9d9d]">Vignette</span>
                  <span className="studio-mono text-[#e5e5e5]">
                    {Math.round(activeEffects.vignette * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={activeEffects.vignette}
                  onChange={(e) =>
                    updateEffects({ vignette: parseFloat(e.target.value) })
                  }
                  className="accent-[#3794ff]"
                />
              </label>

              <label className="flex flex-col gap-0.5">
                <div className="flex justify-between text-[11px]">
                  <span className="text-[#9d9d9d]">Scanlines</span>
                  <span className="studio-mono text-[#e5e5e5]">
                    {Math.round(activeEffects.scanlines * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={activeEffects.scanlines}
                  onChange={(e) =>
                    updateEffects({ scanlines: parseFloat(e.target.value) })
                  }
                  className="accent-[#3794ff]"
                />
              </label>
            </div>

            <label className="flex flex-col gap-1 pt-1">
              <span className="text-[11px] text-[#9d9d9d]">
                Custom Style Notes
              </span>
              <input
                type="text"
                value={activeKit.customPrompt ?? ""}
                onChange={(e) =>
                  onUpdateKit({ ...activeKit, customPrompt: e.target.value })
                }
                placeholder="e.g. wobbly ink, crisp labels…"
                className="w-full h-8 px-2.5 rounded-lg bg-[#141414] border border-[#383838] focus:border-[#3794ff] focus:outline-none text-[11.5px] text-[#e5e5e5] placeholder:text-[#6f6f6f]"
              />
            </label>
          </div>

          <button
            type="button"
            onClick={() =>
              onCreateKit({
                ...activeKit,
                id: `kit_${Date.now()}`,
                name: `${activeKit.name} Copy`,
              })
            }
            className="mt-1 w-full py-2 px-3 rounded-xl border border-[#454545] bg-[#252526] hover:border-blue-400/70 hover:bg-[#2a2d2e] text-[#cccccc] text-[12px] font-semibold flex items-center justify-center gap-1.5 transition cursor-pointer"
          >
            <CopyPlus className="w-3.5 h-3.5 text-blue-400" />
            Save Copy as Kit
          </button>
        </div>
      </div>

      {/* Center Panel: Live Preview Canvas */}
      <div className="min-h-0 flex flex-col items-center justify-center gap-3">
        <div
          className={`rounded-[16px] overflow-hidden border border-white/15 shadow-[0_28px_72px_rgba(0,0,0,0.62)] ${
            aspect === "9:16"
              ? "w-[280px] h-[498px]"
              : "w-full max-w-[740px] aspect-video"
          } ${activeKit.transparent ? "studio-checker" : ""}`}
        >
          <MathStageSvg
            id="style_preview"
            sceneKind="q16_b4"
            aspect={aspect}
            mode="rendered"
            styleKit={activeKit}
            visualEffects={visualEffects}
          />
        </div>
        <span className="studio-mono text-[11px] text-[#9d9d9d] text-center">
          Live {aspect} layout preview · Switching kits marks rendered beats stale
        </span>
      </div>

      {/* Right Panel: Style Co-Designer Chat */}
      <div
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        className={`h-full min-h-0 overflow-hidden bg-[#181818]/94 border rounded-[20px] p-4 flex flex-col gap-3 transition ${
          isDragging
            ? "border-amber-400/80 ring-2 ring-amber-400/30 bg-[#222222]"
            : "border-[#2b2b2b]"
        }`}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#2b2b2b] shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <Sparkles className="w-4 h-4 text-amber-400 shrink-0" />
            <h2 className="studio-serif text-[19px] font-bold truncate">
              Style Co-Designer
            </h2>
          </div>
          <span className="studio-mono text-[10px] px-2 py-0.5 rounded-full bg-[#141414] border border-[#363636] text-[#9d9d9d] shrink-0 truncate max-w-[140px]">
            {styleModelName}
          </span>
        </div>

        {/* Scrollable Message History */}
        <div className="flex-1 min-h-0 overflow-y-auto studio-scroll pr-1 flex flex-col gap-2.5">
          {messages.map((m) =>
            m.role === "user" ? (
              <div
                key={m.id}
                className="self-end max-w-[88%] rounded-2xl rounded-br-sm bg-amber-400/12 border border-amber-400/30 px-3 py-2 flex flex-col gap-1.5"
              >
                {m.imagePreviewUrl && (
                  <div className="flex items-center gap-2 p-1.5 rounded-lg bg-[#141414]/80 border border-amber-400/20">
                    <img
                      src={m.imagePreviewUrl}
                      alt={m.imageName ?? "Reference"}
                      className="w-10 h-10 rounded object-cover border border-white/15 shrink-0"
                    />
                    <span className="studio-mono text-[10px] text-amber-100/90 truncate">
                      {m.imageName ?? "reference.png"}
                    </span>
                  </div>
                )}
                <p className="text-[12.5px] text-amber-50 leading-snug">
                  {m.text}
                </p>
                <span className="studio-mono text-[9.5px] text-amber-200/55 self-end">
                  {m.timestamp}
                </span>
              </div>
            ) : (
              <div
                key={m.id}
                className="self-start w-full max-w-[96%] rounded-2xl rounded-bl-sm bg-[#252526] border border-[#333333] px-3 py-2.5 flex flex-col gap-2"
              >
                <p className="text-[12.2px] text-[#cccccc] leading-relaxed whitespace-pre-line">
                  {m.text}
                </p>

                {m.proposedKit && (
                  <>
                    {/* Token Preview Row */}
                    <div className="flex flex-wrap items-center gap-1.5 px-2 py-1.5 rounded-lg bg-[#181818] border border-[#2b2b2b]">
                      <div className="flex items-center gap-1">
                        {[
                          { label: "bg", color: m.proposedKit.bg, transparent: m.proposedKit.transparent },
                          { label: "ink", color: m.proposedKit.ink, transparent: false },
                          { label: "accent", color: m.proposedKit.accent, transparent: false },
                          { label: "secondary", color: m.proposedKit.secondary, transparent: false },
                        ].map((dot) => (
                          <span
                            key={dot.label}
                            title={`${dot.label}: ${dot.transparent ? "transparent" : dot.color}`}
                            className={`w-3.5 h-3.5 rounded-full border border-white/25 ${
                              dot.transparent ? "studio-checker" : ""
                            }`}
                            style={{
                              backgroundColor: dot.transparent
                                ? undefined
                                : dot.color,
                            }}
                          />
                        ))}
                      </div>
                      <span className="studio-mono text-[10px] text-[#cccccc] ml-1">
                        {m.proposedKit.strokeWidth.toFixed(1)}px
                      </span>
                      <span
                        className={`studio-mono text-[9.5px] px-1.5 py-0.5 rounded ${
                          m.proposedKit.showGrid
                            ? "bg-blue-400/15 text-blue-200 border border-blue-400/30"
                            : "bg-[#2a2d2e] text-[#9d9d9d] border border-[#3c3c3c]"
                        }`}
                      >
                        {m.proposedKit.showGrid ? "Grid ON" : "Grid OFF"}
                      </span>
                      {summarizeStyleEffects(m.proposedKit.effects).map((pill) => (
                        <span
                          key={pill}
                          className="studio-mono text-[9.5px] px-1.5 py-0.5 rounded bg-[#3794ff]/12 text-[#9cdcfe] border border-[#3794ff]/30"
                        >
                          {pill}
                        </span>
                      ))}
                    </div>

                    {/* Action Buttons */}
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleApplyMessage(m.id)}
                        className={`px-2.5 py-1 rounded-full text-[11px] font-semibold flex items-center gap-1 transition cursor-pointer ${
                          m.applied
                            ? "bg-emerald-400/15 text-emerald-200 border border-emerald-400/35"
                            : "bg-amber-400 hover:bg-amber-300 text-[#141414] font-bold"
                        }`}
                      >
                        {m.applied ? (
                          <>
                            <Check className="w-3 h-3" />
                            Applied
                          </>
                        ) : (
                          "Apply"
                        )}
                      </button>

                      {m.applied && m.previousKitSnapshot && (
                        <button
                          type="button"
                          onClick={() => handleRevertMessage(m.id)}
                          className="px-2.5 py-1 rounded-full text-[11px] font-semibold text-[#cccccc] bg-[#2b2b2b] hover:bg-[#383838] border border-[#454545] flex items-center gap-1 transition cursor-pointer"
                        >
                          <RotateCcw className="w-3 h-3" />
                          Revert
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() =>
                          handleSaveAsNewKit(m.proposedKit!, m.suggestedName)
                        }
                        className="px-2.5 py-1 rounded-full text-[11px] font-semibold text-blue-200 bg-blue-400/10 hover:bg-blue-400/20 border border-blue-400/30 transition cursor-pointer"
                      >
                        Save as New Kit
                      </button>
                    </div>
                  </>
                )}

                <div className="flex items-center justify-between gap-2">
                  <span className="studio-mono text-[9.5px] text-[#858585]">
                    {m.timestamp}
                  </span>
                  {m.modelUsed && (
                    <span className="studio-mono text-[9.5px] px-1.5 py-0.5 rounded bg-[#1f1f1f] border border-[#383838] text-[#9d9d9d] truncate max-w-[180px]">
                      {m.modelUsed}
                    </span>
                  )}
                </div>
              </div>
            ),
          )}

          {isDesigning && (
            <div className="self-start rounded-2xl rounded-bl-sm bg-[#252526] border border-amber-400/25 px-3 py-2 flex items-center gap-2 text-[11.5px] text-amber-200/90">
              <Sparkles className="w-3.5 h-3.5 text-amber-400 animate-pulse" />
              <span className="studio-mono">
                {backendConnected ? "Calling style LLM…" : "Designing style tokens…"}
              </span>
            </div>
          )}

          <div ref={messagesEndRef} />
        </div>

        {/* Starter Prompt Chips */}
        <div className="flex flex-wrap gap-1.5 pt-1 border-t border-[#2a2d2e] shrink-0">
          {STYLE_STARTER_PROMPTS.map((chip) => (
            <button
              key={chip.label}
              type="button"
              disabled={isDesigning}
              onClick={() => sendPrompt(chip.prompt, null)}
              className="px-2.5 py-1 rounded-full text-[10.5px] font-medium bg-[#252526] hover:bg-[#2b2b2b] border border-[#363636] hover:border-amber-400/45 text-[#cccccc] transition cursor-pointer disabled:opacity-50"
            >
              {chip.label}
            </button>
          ))}
        </div>

        {/* Pending Image Attachment Chip */}
        {pendingImage && (
          <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl bg-[#141414] border border-amber-400/35 shrink-0">
            <div className="flex items-center gap-2 min-w-0">
              <img
                src={pendingImage.previewUrl}
                alt={pendingImage.name}
                className="w-8 h-8 rounded object-cover border border-white/15 shrink-0"
              />
              <span className="studio-mono text-[10.5px] text-amber-100 truncate">
                {pendingImage.name}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setPendingImage(null)}
              aria-label="Remove attachment"
              className="p-1 rounded-full text-[#9d9d9d] hover:text-white hover:bg-white/10 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Composer */}
        <form onSubmit={handleSubmit} className="flex items-center gap-2 shrink-0">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) readImageFile(file);
              e.target.value = "";
            }}
          />
          <button
            type="button"
            title="Attach reference screenshot"
            onClick={() => fileInputRef.current?.click()}
            className="w-9 h-9 shrink-0 rounded-full bg-[#252526] hover:bg-[#2b2b2b] border border-[#363636] flex items-center justify-center text-[#9d9d9d] hover:text-amber-300 transition cursor-pointer"
          >
            <ImagePlus className="w-4 h-4" />
          </button>
          <input
            type="text"
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
            placeholder="Describe a look or tweak (e.g. 'thicker gold strokes, no grid')…"
            className="flex-1 min-w-0 h-9 px-3.5 rounded-full bg-[#141414] border border-[#363636] focus:border-amber-400/70 focus:outline-none text-[12px] text-[#e5e5e5] placeholder:text-[#858585]"
          />
          <button
            type="submit"
            disabled={isDesigning || (!inputText.trim() && !pendingImage)}
            title="Send"
            className="w-9 h-9 shrink-0 rounded-full bg-amber-400 hover:bg-amber-300 disabled:bg-[#333333] disabled:text-[#858585] text-[#141414] flex items-center justify-center transition cursor-pointer disabled:cursor-not-allowed"
          >
            <Send className="w-4 h-4" />
          </button>
        </form>
      </div>
    </div>
  );
}
