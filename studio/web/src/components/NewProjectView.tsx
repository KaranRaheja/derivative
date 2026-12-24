import {
  ArrowDown,
  ArrowUp,
  Check,
  CheckCircle2,
  Clock,
  FileCode2,
  FileJson,
  FileText,
  FolderOpen,
  ImagePlus,
  Layers,
  Lightbulb,
  Mic,
  PlusSquare,
  Search,
  Sparkles,
  Upload,
  Volume2,
  X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import type { AggregateProjectRequest } from "../api/studioClient";
import type {
  AspectRatio,
  NewProjectAudioMode,
  PipelineJob,
  Project,
  ProjectKind,
  ProjectSourceMode,
  ReferenceAsset,
  ScriptHandlingMode,
  StyleKit,
} from "../types/studio";
import { parseScriptToBeats, SAMPLE_SCRIPTS } from "../utils/scriptParser";

export interface NewProjectPayload {
  sourceMode: ProjectSourceMode;
  title: string;
  topic?: string;
  lesson?: string;
  kind?: ProjectKind;
  prompt: string;
  scriptText: string;
  scriptFilename?: string;
  scriptHandling: ScriptHandlingMode;
  audioMode: NewProjectAudioMode;
  voiceFileName?: string;
  aspect: AspectRatio;
  rendererId: "skia" | "manim";
  styleKitId: string;
  generateInitialScene: boolean;
  assets: ReferenceAsset[];
}

interface NewProjectViewProps {
  onCreateProject: (payload: NewProjectPayload) => void;
  onLoadSampleProject: () => void;
  onImportProjectFile: (file: File) => Promise<{ ok: boolean; message: string }>;
  styleKits?: StyleKit[];
  backendConnected?: boolean;
  pipelineJob?: PipelineJob | null;
  onCancelPipeline?: () => void;
  existingTopics?: string[];
  existingLessonsByTopic?: Record<string, string[]>;
  initialOrg?: { topic?: string; lesson?: string; kind?: ProjectKind } | null;
  existingProjects?: Project[];
  initialMode?: ProjectSourceMode | null;
  initialAggregate?: {
    projectIds: string[];
    title?: string;
    topic?: string;
    lesson?: string;
  } | null;
  onAggregateProjects?: (req: AggregateProjectRequest) => void;
  aggregating?: boolean;
}

const DEFAULT_STYLE_KIT_OPTIONS: Array<{ id: string; name: string }> = [
  { id: "warm-graph-paper", name: "Warm Graph Paper" },
  { id: "classic-dark-math", name: "Classic Dark Math" },
  { id: "chalkboard", name: "Studio Chalkboard" },
  { id: "transparent-overlay", name: "Transparent Overlay" },
];

const SAMPLE_PROMPTS = [
  {
    label: "Circle Theorem Q16",
    title: "GCSE Circle Theorem Q16",
    prompt:
      "Explain how to find x in this circle theorem question: triangle ABC is inscribed in a circle with diameter AB through center O, ∠BAC = 2x, and ∠ABC = 3x.",
  },
  {
    label: "Quadratic Formula Intuition",
    title: "Quadratic Formula Intuition",
    prompt:
      "Visually derive the quadratic formula by completing the square on a geometric rectangle, highlighting the discriminant term.",
  },
  {
    label: "Sine Wave Unit Circle",
    title: "Sine Wave Unit Circle",
    prompt:
      "Animate a point rotating around the unit circle while tracing sin(θ) horizontally, pausing at π/2, π, and 3π/2.",
  },
];

const SAMPLE_Q16_SVG_DATA_URL =
  "data:image/svg+xml;utf8," +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 160"><rect width="240" height="160" fill="#f5f3ec"/><circle cx="90" cy="82" r="52" fill="none" stroke="#3a3e45" stroke-width="3"/><polygon points="40,68 139,96 86,133" fill="none" stroke="#3a3e45" stroke-width="2.5"/><text x="64" y="88" font-size="11" fill="#e04f44" font-family="Georgia">2x</text><text x="114" y="96" font-size="11" fill="#389858" font-family="Georgia">3x</text><text x="155" y="75" font-size="11" fill="#3a3e45" font-family="sans-serif" font-weight="700">GCSE Q16</text><text x="155" y="92" font-size="10" fill="#64748b" font-family="sans-serif">Find x</text></svg>`,
  );

function formatDuration(totalSec: number): string {
  const safe = Math.max(0, totalSec);
  const mins = Math.floor(safe / 60);
  const secs = safe - mins * 60;
  if (mins === 0) return `${secs.toFixed(1)}s`;
  return `${mins}m ${secs.toFixed(0).padStart(2, "0")}s`;
}

function estimateProjectDurationSec(proj: Project): number {
  let total = 0;
  for (const b of proj.beats) {
    const activeTake =
      b.takes?.find((t) => t.id === b.activeTakeId) ?? b.takes?.[0];
    const speech =
      activeTake?.durationSec && activeTake.durationSec > 0
        ? activeTake.durationSec
        : Math.max(2, b.text.trim().split(/\s+/).filter(Boolean).length / 2.5);
    total += speech + Math.max(0, b.pauseAfter?.durationSec ?? 0);
  }
  return total;
}

export function NewProjectView({
  onCreateProject,
  onLoadSampleProject,
  onImportProjectFile,
  styleKits,
  backendConnected = false,
  pipelineJob = null,
  onCancelPipeline,
  existingTopics = [],
  existingLessonsByTopic = {},
  initialOrg = null,
  existingProjects = [],
  initialMode = null,
  initialAggregate = null,
  onAggregateProjects,
  aggregating = false,
}: NewProjectViewProps) {
  const [sourceMode, setSourceMode] = useState<ProjectSourceMode>(
    initialAggregate ? "aggregate" : initialMode ?? "script",
  );
  const [title, setTitle] = useState<string>(
    initialAggregate?.title ?? SAMPLE_SCRIPTS.q16.title,
  );
  const [titleEdited, setTitleEdited] = useState(Boolean(initialAggregate?.title));
  const [topic, setTopic] = useState<string>(
    initialAggregate?.topic ?? initialOrg?.topic ?? "",
  );
  const [lesson, setLesson] = useState<string>(
    initialAggregate?.lesson ?? initialOrg?.lesson ?? "",
  );
  const [kind, setKind] = useState<ProjectKind>(
    initialAggregate ? "lesson" : initialOrg?.kind ?? "explainer",
  );

  const [selectedSourceIds, setSelectedSourceIds] = useState<string[]>(
    initialAggregate?.projectIds ?? [],
  );
  const [aggregateTopicFilter, setAggregateTopicFilter] =
    useState<string>("__all__");
  const [aggregateSearch, setAggregateSearch] = useState<string>("");
  const [includeIntro, setIncludeIntro] = useState<boolean>(false);
  const [includeOutro, setIncludeOutro] = useState<boolean>(false);
  const [copySceneCode, setCopySceneCode] = useState<boolean>(true);

  useEffect(() => {
    setTopic(initialOrg?.topic ?? "");
    setLesson(initialOrg?.lesson ?? "");
    setKind(initialOrg?.kind ?? "explainer");
  }, [initialOrg]);

  const lessonSuggestions = useMemo(
    () => existingLessonsByTopic[topic.trim()] ?? [],
    [existingLessonsByTopic, topic],
  );

  const [scriptText, setScriptText] = useState<string>(SAMPLE_SCRIPTS.q16.text);
  const [scriptFilename, setScriptFilename] = useState<string | undefined>(
    SAMPLE_SCRIPTS.q16.filename,
  );
  const [scriptHandling, setScriptHandling] =
    useState<ScriptHandlingMode>("verbatim");
  const [visualHints, setVisualHints] = useState<string>("");

  const [prompt, setPrompt] = useState<string>(SAMPLE_PROMPTS[0].prompt);
  const [audioMode, setAudioMode] = useState<NewProjectAudioMode>("tts");
  const [voiceFileName, setVoiceFileName] = useState<string | undefined>(
    undefined,
  );

  const [aspect, setAspect] = useState<AspectRatio>("16:9");
  const [rendererId, setRendererId] = useState<"skia" | "manim">("skia");
  const [styleKitId, setStyleKitId] = useState<string>(
    styleKits && styleKits.length > 0 ? styleKits[0].id : "warm-graph-paper",
  );
  const [generateInitialScene, setGenerateInitialScene] = useState(true);
  const [assets, setAssets] = useState<ReferenceAsset[]>([]);

  useEffect(() => {
    if (initialAggregate) {
      setSourceMode("aggregate");
      setSelectedSourceIds(initialAggregate.projectIds);
      if (initialAggregate.title) {
        setTitle(initialAggregate.title);
        setTitleEdited(true);
      }
      if (initialAggregate.topic !== undefined) {
        setTopic(initialAggregate.topic);
      }
      if (initialAggregate.lesson !== undefined) {
        setLesson(initialAggregate.lesson);
      }
      setKind("lesson");
      setAspect("16:9");
      setGenerateInitialScene(false);
    } else if (initialMode) {
      setSourceMode(initialMode);
      setGenerateInitialScene(initialMode !== "blank" && initialMode !== "aggregate");
    }
  }, [initialAggregate, initialMode]);

  const aggregateTopics = useMemo(() => {
    const set = new Set<string>();
    for (const p of existingProjects) {
      const t = (p.topic ?? "").trim();
      if (t) set.add(t);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [existingProjects]);

  const filteredAggregateProjects = useMemo(() => {
    const q = aggregateSearch.trim().toLowerCase();
    return existingProjects.filter((p) => {
      if (
        aggregateTopicFilter !== "__all__" &&
        (p.topic ?? "").trim() !== aggregateTopicFilter
      ) {
        return false;
      }
      if (!q) return true;
      return (
        p.title.toLowerCase().includes(q) ||
        (p.topic ?? "").toLowerCase().includes(q) ||
        (p.lesson ?? "").toLowerCase().includes(q) ||
        p.slug.toLowerCase().includes(q)
      );
    });
  }, [existingProjects, aggregateTopicFilter, aggregateSearch]);

  const projectById = useMemo(() => {
    const map = new Map<string, Project>();
    for (const p of existingProjects) {
      map.set(p.id, p);
    }
    return map;
  }, [existingProjects]);

  const selectedSourceProjects = useMemo(
    () =>
      selectedSourceIds
        .map((id) => projectById.get(id))
        .filter((p): p is Project => Boolean(p)),
    [selectedSourceIds, projectById],
  );

  const aggregateTotals = useMemo(() => {
    let chapters = 0;
    let beats = 0;
    let estSec = 0;
    for (const p of selectedSourceProjects) {
      chapters += Math.max(1, p.chapters.length);
      beats += p.beats.length;
      estSec += estimateProjectDurationSec(p);
    }
    if (includeIntro) {
      chapters += 1;
      beats += 1;
      estSec += 5;
    }
    if (includeOutro) {
      chapters += 1;
      beats += 1;
      estSec += 5;
    }
    return { chapters, beats, estSec };
  }, [selectedSourceProjects, includeIntro, includeOutro]);

  const [scriptDragOver, setScriptDragOver] = useState(false);
  const [assetDragOver, setAssetDragOver] = useState(false);
  const [importStatus, setImportStatus] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);
  const [importing, setImporting] = useState(false);

  const scriptFileRef = useRef<HTMLInputElement>(null);
  const voiceFileRef = useRef<HTMLInputElement>(null);
  const assetFileRef = useRef<HTMLInputElement>(null);
  const importFileRef = useRef<HTMLInputElement>(null);

  const parsedBeats = useMemo(
    () => parseScriptToBeats(scriptText),
    [scriptText],
  );
  const totalWords = useMemo(
    () => parsedBeats.reduce((sum, beat) => sum + beat.words.length, 0),
    [parsedBeats],
  );
  const totalEstDurationSec = useMemo(
    () => parsedBeats.reduce((sum, beat) => sum + beat.estDurationSec, 0),
    [parsedBeats],
  );

  const kitOptions = useMemo(() => {
    if (styleKits && styleKits.length > 0) {
      return styleKits.map((k) => ({ id: k.id, name: k.name }));
    }
    return DEFAULT_STYLE_KIT_OPTIONS;
  }, [styleKits]);

  const handleModeChange = (next: ProjectSourceMode) => {
    setSourceMode(next);
    setGenerateInitialScene(next !== "blank" && next !== "aggregate");
    if (!titleEdited) {
      if (next === "script") {
        setTitle(SAMPLE_SCRIPTS.q16.title);
      } else if (next === "idea") {
        setTitle(SAMPLE_PROMPTS[0].title);
      } else if (next === "aggregate") {
        setTitle("Combined Lesson Video");
      } else {
        setTitle("Untitled Project");
      }
    }
  };

  const toggleSourceProject = (projectId: string) => {
    setSelectedSourceIds((prev) =>
      prev.includes(projectId)
        ? prev.filter((id) => id !== projectId)
        : [...prev, projectId],
    );
  };

  const selectAllShownProjects = () => {
    setSelectedSourceIds((prev) => {
      const next = [...prev];
      for (const p of filteredAggregateProjects) {
        if (!next.includes(p.id)) next.push(p.id);
      }
      return next;
    });
  };

  const moveSourceProject = (index: number, direction: -1 | 1) => {
    setSelectedSourceIds((prev) => {
      const target = index + direction;
      if (target < 0 || target >= prev.length) return prev;
      const next = [...prev];
      const [item] = next.splice(index, 1);
      next.splice(target, 0, item);
      return next;
    });
  };

  const removeSourceProject = (projectId: string) => {
    setSelectedSourceIds((prev) => prev.filter((id) => id !== projectId));
  };

  const handleScriptFile = (file: File | null | undefined) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const content = typeof reader.result === "string" ? reader.result : "";
      setScriptText(content);
      setScriptFilename(file.name);
      if (!titleEdited) {
        const base = file.name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ");
        if (base.trim()) setTitle(base.trim());
      }
    };
    reader.readAsText(file);
  };

  const loadSampleScript = (key: keyof typeof SAMPLE_SCRIPTS) => {
    const sample = SAMPLE_SCRIPTS[key];
    setScriptText(sample.text);
    setScriptFilename(sample.filename);
    if (!titleEdited) {
      setTitle(sample.title);
    }
  };

  const handleAssetFiles = (files: FileList | null) => {
    if (!files) return;
    Array.from(files).forEach((file) => {
      const reader = new FileReader();
      reader.onload = () => {
        setAssets((prev) => [
          ...prev,
          {
            id: `asset_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            name: file.name,
            previewDataUrl:
              typeof reader.result === "string" ? reader.result : undefined,
            kind: file.type.includes("svg") ? "svg" : "image",
          },
        ]);
      };
      reader.readAsDataURL(file);
    });
  };

  const addSampleAsset = () => {
    if (assets.some((a) => a.id === "sample_q16")) return;
    setAssets((prev) => [
      ...prev,
      {
        id: "sample_q16",
        name: "gcse_q16_screenshot.svg",
        previewDataUrl: SAMPLE_Q16_SVG_DATA_URL,
        kind: "svg",
      },
    ]);
  };

  const handleVoiceFile = (file: File | null | undefined) => {
    if (!file) return;
    setVoiceFileName(file.name);
    setAudioMode("upload");
  };

  const handleImportJson = async (file: File | null | undefined) => {
    if (!file) return;
    setImporting(true);
    setImportStatus(null);
    try {
      const res = await onImportProjectFile(file);
      setImportStatus(res);
    } catch {
      setImportStatus({ ok: false, message: "Could not import project file." });
    } finally {
      setImporting(false);
    }
  };

  const canSubmit = useMemo(() => {
    if (pipelineJob) return false;
    if (sourceMode === "aggregate") {
      return selectedSourceIds.length > 0 && !aggregating;
    }
    if (sourceMode === "script") return scriptText.trim().length > 0;
    if (sourceMode === "idea") return prompt.trim().length > 0;
    return true;
  }, [aggregating, pipelineJob, prompt, scriptText, selectedSourceIds.length, sourceMode]);

  const handleCreate = () => {
    if (!canSubmit) return;
    const resolvedTitle =
      title.trim() ||
      (sourceMode === "script" && scriptFilename
        ? scriptFilename.replace(/\.[^.]+$/, "")
        : sourceMode === "idea"
          ? prompt.trim().slice(0, 32)
          : sourceMode === "aggregate"
            ? "Combined Lesson Video"
            : "Untitled Project") ||
      "Untitled Project";

    const trimmedTopic = topic.trim();
    const trimmedLesson = lesson.trim();

    if (sourceMode === "aggregate") {
      onAggregateProjects?.({
        title: resolvedTitle,
        ...(trimmedTopic ? { topic: trimmedTopic } : {}),
        ...(trimmedLesson ? { lesson: trimmedLesson } : {}),
        kind,
        aspect,
        styleKitId,
        rendererId,
        sources: selectedSourceIds.map((id) => ({ projectId: id })),
        includeIntro,
        includeOutro,
        copySceneCode,
      });
      return;
    }

    onCreateProject({
      sourceMode,
      title: resolvedTitle,
      ...(trimmedTopic ? { topic: trimmedTopic } : {}),
      ...(trimmedLesson ? { lesson: trimmedLesson } : {}),
      kind,
      prompt: sourceMode === "script" ? visualHints.trim() : prompt.trim(),
      scriptText: sourceMode === "script" ? scriptText : "",
      scriptFilename: sourceMode === "script" ? scriptFilename : undefined,
      scriptHandling,
      audioMode,
      voiceFileName: audioMode === "upload" ? voiceFileName : undefined,
      aspect,
      rendererId,
      styleKitId,
      generateInitialScene,
      assets,
    });
  };

  const selectedCount = selectedSourceIds.length;
  const ctaLabel =
    sourceMode === "script"
      ? "Create Project from Script →"
      : sourceMode === "idea"
        ? "Create Project from Idea →"
        : sourceMode === "aggregate"
          ? aggregating
            ? "Combining Lessons…"
            : `Combine ${selectedCount} Lesson${selectedCount === 1 ? "" : "s"} into Long Video →`
          : "Create Blank Project →";

  const renderAudioModeCards = () => (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between">
        <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#9d9d9d]">
          Audio Track Source
        </span>
        {audioMode === "upload" && voiceFileName && (
          <span className="studio-mono text-[11px] text-[#3fb950] truncate max-w-[180px]">
            {voiceFileName}
          </span>
        )}
      </div>
      <div className="grid grid-cols-1 gap-1.5">
        <button
          type="button"
          onClick={() => setAudioMode("tts")}
          className={`w-full text-left px-3 py-2 rounded-md border transition cursor-pointer flex items-center gap-2.5 ${
            audioMode === "tts"
              ? "bg-[#1f1f1f] border-[#3794ff] text-[#e5e5e5]"
              : "bg-[#181818] border-[#2b2b2b] hover:bg-[#2a2d2e] text-[#cccccc]"
          }`}
        >
          <Volume2
            className={`w-3.5 h-3.5 shrink-0 ${
              audioMode === "tts" ? "text-[#3794ff]" : "text-[#9d9d9d]"
            }`}
          />
          <div className="min-w-0 flex-1">
            <div className="text-[12px] font-medium leading-tight">
              Generate Scratch TTS (Kokoro)
            </div>
            <div className="text-[11px] text-[#6e6e6e]">
              Fast local voiceover for beat timing &amp; previews
            </div>
          </div>
        </button>

        <button
          type="button"
          onClick={() => {
            setAudioMode("upload");
            voiceFileRef.current?.click();
          }}
          className={`w-full text-left px-3 py-2 rounded-md border transition cursor-pointer flex items-center gap-2.5 ${
            audioMode === "upload"
              ? "bg-[#1f1f1f] border-[#3794ff] text-[#e5e5e5]"
              : "bg-[#181818] border-[#2b2b2b] hover:bg-[#2a2d2e] text-[#cccccc]"
          }`}
        >
          <Mic
            className={`w-3.5 h-3.5 shrink-0 ${
              audioMode === "upload" ? "text-[#3794ff]" : "text-[#9d9d9d]"
            }`}
          />
          <div className="min-w-0 flex-1">
            <div className="text-[12px] font-medium leading-tight">
              Upload Voice Recording (.wav / .mp3)
            </div>
            <div className="text-[11px] text-[#6e6e6e] truncate">
              {voiceFileName
                ? `Selected: ${voiceFileName}`
                : "Click to select your recorded narration track"}
            </div>
          </div>
          <Upload className="w-3.5 h-3.5 text-[#6e6e6e] shrink-0" />
        </button>

        <button
          type="button"
          onClick={() => setAudioMode("estimate")}
          className={`w-full text-left px-3 py-2 rounded-md border transition cursor-pointer flex items-center gap-2.5 ${
            audioMode === "estimate"
              ? "bg-[#1f1f1f] border-[#3794ff] text-[#e5e5e5]"
              : "bg-[#181818] border-[#2b2b2b] hover:bg-[#2a2d2e] text-[#cccccc]"
          }`}
        >
          <Clock
            className={`w-3.5 h-3.5 shrink-0 ${
              audioMode === "estimate" ? "text-[#3794ff]" : "text-[#9d9d9d]"
            }`}
          />
          <div className="min-w-0 flex-1">
            <div className="text-[12px] font-medium leading-tight">
              Timing Estimate Only
            </div>
            <div className="text-[11px] text-[#6e6e6e]">
              Estimate durations from word count; add audio later
            </div>
          </div>
        </button>
      </div>
      <input
        ref={voiceFileRef}
        type="file"
        accept=".wav,.mp3,.m4a,.ogg,audio/*"
        className="hidden"
        onChange={(e) => {
          handleVoiceFile(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
    </div>
  );

  const renderAssetsDropzone = (compact: boolean) => (
    <div className="flex flex-col gap-2">
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setAssetDragOver(true);
        }}
        onDragLeave={() => setAssetDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setAssetDragOver(false);
          handleAssetFiles(e.dataTransfer.files);
        }}
        className={`rounded-md border border-dashed transition flex items-center justify-between gap-2 flex-wrap ${
          compact ? "px-2.5 py-2" : "px-3 py-2.5"
        } ${
          assetDragOver
            ? "border-[#3794ff] bg-[#1f1f1f]"
            : "border-[#383838] bg-[#181818]"
        }`}
      >
        <div className="flex items-center gap-2 text-[11.5px] text-[#9d9d9d] min-w-0">
          <ImagePlus className="w-3.5 h-3.5 text-[#3794ff] shrink-0" />
          <span className="truncate">
            Drop diagrams into{" "}
            <span className="studio-mono text-[#cccccc]">assets/</span>
          </span>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={addSampleAsset}
            className="px-2 py-1 rounded bg-[#252526] hover:bg-[#2a2d2e] border border-[#383838] text-[11px] text-[#d29922] cursor-pointer"
          >
            Sample Q16 SVG
          </button>
          <button
            type="button"
            onClick={() => assetFileRef.current?.click()}
            className="px-2 py-1 rounded bg-[#0078d4]/20 hover:bg-[#0078d4]/30 border border-[#3794ff]/50 text-[11px] text-[#e5e5e5] cursor-pointer"
          >
            Upload
          </button>
          <input
            ref={assetFileRef}
            type="file"
            accept="image/*,.svg"
            multiple
            className="hidden"
            onChange={(e) => {
              handleAssetFiles(e.target.files);
              e.target.value = "";
            }}
          />
        </div>
      </div>

      {assets.length > 0 && (
        <div className="flex items-center gap-2 flex-wrap">
          {assets.map((asset) => (
            <div
              key={asset.id}
              className="inline-flex items-center gap-2 pr-2 pl-1 py-1 rounded bg-[#252526] border border-[#383838]"
            >
              {asset.previewDataUrl && (
                <img
                  src={asset.previewDataUrl}
                  alt={asset.name}
                  className="w-8 h-6 object-cover rounded border border-[#383838]"
                />
              )}
              <span className="studio-mono text-[11px] text-[#cccccc] max-w-[150px] truncate">
                {asset.name}
              </span>
              <button
                type="button"
                onClick={() =>
                  setAssets((prev) => prev.filter((item) => item.id !== asset.id))
                }
                className="text-[#9d9d9d] hover:text-[#e5e5e5] cursor-pointer"
                aria-label={`Remove ${asset.name}`}
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );

  return (
    <div className="flex-1 min-h-0 overflow-y-auto studio-scroll bg-[#141414] text-[#e5e5e5]">
      <div className="max-w-[1160px] mx-auto px-5 py-5 flex flex-col gap-4">
        {/* Header */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-3 pb-3 border-b border-[#2b2b2b]">
          <div className="flex flex-col gap-1 min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="text-[20px] font-semibold tracking-tight text-[#e5e5e5]">
                New Project
              </h1>
              <span
                className={`studio-mono text-[10px] px-1.5 py-0.5 rounded border ${
                  backendConnected
                    ? "text-[#3fb950] border-[#3fb950]/40 bg-[#3fb950]/10"
                    : "text-[#d29922] border-[#d29922]/40 bg-[#d29922]/10"
                }`}
              >
                {backendConnected ? "BACKEND READY" : "LOCAL MODE"}
              </span>
            </div>
            <p className="text-[12.5px] text-[#9d9d9d]">
              Every entry path feeds the same Storyboard, Right Inspector, file tree, and Skia / Manim renderer pipeline.
            </p>
          </div>

          <label className="flex flex-col gap-1 md:w-[300px] shrink-0">
            <span className="text-[10.5px] font-semibold uppercase tracking-[0.06em] text-[#9d9d9d]">
              Project Title
            </span>
            <input
              type="text"
              value={title}
              onChange={(e) => {
                setTitle(e.target.value);
                setTitleEdited(true);
              }}
              placeholder="e.g. GCSE Circle Theorem Q16"
              className="w-full px-3 py-1.5 rounded-md bg-[#181818] border border-[#383838] focus:border-[#3794ff] text-[13px] text-[#e5e5e5] placeholder-[#6e6e6e] outline-none"
            />
          </label>
        </div>

        {/* Organization Bar */}
        <div className="rounded-lg bg-[#1f1f1f] border border-[#2b2b2b] px-3.5 py-2.5 grid grid-cols-1 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] gap-3 items-end">
          <label className="flex flex-col gap-1 min-w-0">
            <span className="text-[10.5px] font-semibold uppercase tracking-[0.06em] text-[#9d9d9d]">
              Topic
            </span>
            <input
              type="text"
              list="new-project-topics"
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              placeholder="e.g. GCSE Circle Theorems (optional)"
              className="w-full h-[30px] px-2.5 rounded-md bg-[#181818] border border-[#383838] focus:border-[#3794ff] text-[12px] text-[#e5e5e5] placeholder-[#6e6e6e] outline-none"
            />
            <datalist id="new-project-topics">
              {existingTopics.map((t) => (
                <option key={t} value={t} />
              ))}
            </datalist>
          </label>

          <label className="flex flex-col gap-1 min-w-0">
            <span className="text-[10.5px] font-semibold uppercase tracking-[0.06em] text-[#9d9d9d]">
              Lesson
            </span>
            <input
              type="text"
              list="new-project-lessons"
              value={lesson}
              onChange={(e) => setLesson(e.target.value)}
              placeholder="e.g. Angle in a Semicircle (optional)"
              className="w-full h-[30px] px-2.5 rounded-md bg-[#181818] border border-[#383838] focus:border-[#3794ff] text-[12px] text-[#e5e5e5] placeholder-[#6e6e6e] outline-none"
            />
            <datalist id="new-project-lessons">
              {lessonSuggestions.map((l) => (
                <option key={l} value={l} />
              ))}
            </datalist>
          </label>

          <div className="flex flex-col gap-1 shrink-0">
            <span className="text-[10.5px] font-semibold uppercase tracking-[0.06em] text-[#9d9d9d]">
              Type
            </span>
            <div className="inline-flex items-center p-0.5 rounded-md bg-[#141414] border border-[#2b2b2b] h-[30px]">
              {(
                [
                  { id: "explainer", label: "Explainer" },
                  { id: "lesson", label: "Lesson" },
                  { id: "question", label: "Question" },
                ] as const
              ).map((opt) => {
                const active = kind === opt.id;
                const activeCls =
                  opt.id === "question"
                    ? "bg-[#d29922]/18 border-[#d29922]/45 text-[#d29922]"
                    : opt.id === "lesson"
                      ? "bg-[#3794ff]/18 border-[#3794ff]/45 text-[#3794ff]"
                      : "bg-[#2a2d2e] border-[#383838] text-[#e5e5e5]";
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setKind(opt.id)}
                    aria-pressed={active}
                    className={`px-2.5 h-[24px] rounded text-[11.5px] font-medium border transition cursor-pointer whitespace-nowrap ${
                      active
                        ? activeCls
                        : "border-transparent text-[#9d9d9d] hover:text-[#cccccc]"
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* 4 Source Mode Cards */}
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-2.5">
          <button
            type="button"
            onClick={() => handleModeChange("script")}
            className={`text-left p-3 rounded-lg border transition cursor-pointer flex flex-col gap-1 ${
              sourceMode === "script"
                ? "bg-[#252526] border-[#3794ff] shadow-[inset_0_1px_0_rgba(55,148,255,0.25)]"
                : "bg-[#1f1f1f] border-[#2b2b2b] hover:bg-[#2a2d2e]"
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <FileText
                  className={`w-4 h-4 ${
                    sourceMode === "script"
                      ? "text-[#3794ff]"
                      : "text-[#9d9d9d]"
                  }`}
                />
                <span className="text-[13px] font-semibold text-[#e5e5e5]">
                  From Script
                </span>
              </div>
              <span className="studio-mono text-[10px] px-1.5 py-0.5 rounded bg-[#3fb950]/15 border border-[#3fb950]/40 text-[#3fb950]">
                Recommended
              </span>
            </div>
            <p className="text-[11.5px] text-[#9d9d9d] leading-snug">
              Import or paste Markdown, plain text, or SRT/VTT captions with live beat parsing.
            </p>
          </button>

          <button
            type="button"
            onClick={() => handleModeChange("idea")}
            className={`text-left p-3 rounded-lg border transition cursor-pointer flex flex-col gap-1 ${
              sourceMode === "idea"
                ? "bg-[#252526] border-[#3794ff] shadow-[inset_0_1px_0_rgba(55,148,255,0.25)]"
                : "bg-[#1f1f1f] border-[#2b2b2b] hover:bg-[#2a2d2e]"
            }`}
          >
            <div className="flex items-center gap-2">
              <Lightbulb
                className={`w-4 h-4 ${
                  sourceMode === "idea" ? "text-[#3794ff]" : "text-[#9d9d9d]"
                }`}
              />
              <span className="text-[13px] font-semibold text-[#e5e5e5]">
                From Idea / Prompt
              </span>
            </div>
            <p className="text-[11.5px] text-[#9d9d9d] leading-snug">
              Describe a topic or drop a problem screenshot to draft beats, narration, and cues.
            </p>
          </button>

          <button
            type="button"
            onClick={() => handleModeChange("aggregate")}
            className={`text-left p-3 rounded-lg border transition cursor-pointer flex flex-col gap-1 ${
              sourceMode === "aggregate"
                ? "bg-[#252526] border-[#3794ff] shadow-[inset_0_1px_0_rgba(55,148,255,0.25)]"
                : "bg-[#1f1f1f] border-[#2b2b2b] hover:bg-[#2a2d2e]"
            }`}
          >
            <div className="flex items-center gap-2">
              <Layers
                className={`w-4 h-4 ${
                  sourceMode === "aggregate"
                    ? "text-[#3794ff]"
                    : "text-[#9d9d9d]"
                }`}
              />
              <span className="text-[13px] font-semibold text-[#e5e5e5]">
                Combine Lessons
              </span>
            </div>
            <p className="text-[11.5px] text-[#9d9d9d] leading-snug">
              Merge Shorts, Lessons, or Questions into one multi-chapter video
            </p>
          </button>

          <button
            type="button"
            onClick={() => handleModeChange("blank")}
            className={`text-left p-3 rounded-lg border transition cursor-pointer flex flex-col gap-1 ${
              sourceMode === "blank"
                ? "bg-[#252526] border-[#3794ff] shadow-[inset_0_1px_0_rgba(55,148,255,0.25)]"
                : "bg-[#1f1f1f] border-[#2b2b2b] hover:bg-[#2a2d2e]"
            }`}
          >
            <div className="flex items-center gap-2">
              <PlusSquare
                className={`w-4 h-4 ${
                  sourceMode === "blank" ? "text-[#3794ff]" : "text-[#9d9d9d]"
                }`}
              />
              <span className="text-[13px] font-semibold text-[#e5e5e5]">
                Blank / Template
              </span>
            </div>
            <p className="text-[11.5px] text-[#9d9d9d] leading-snug">
              Start with a 1-beat canvas, load the GCSE Q16 sample, or import a .project.json.
            </p>
          </button>
        </div>

        {/* Mode Content Panel */}
        <div className="rounded-lg bg-[#1f1f1f] border border-[#2b2b2b] p-4">
          {sourceMode === "script" && (
            <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1.25fr)_minmax(320px,0.9fr)] gap-4">
              {/* Left Column: Script Input */}
              <div className="flex flex-col gap-3 min-w-0">
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setScriptDragOver(true);
                  }}
                  onDragLeave={() => setScriptDragOver(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setScriptDragOver(false);
                    handleScriptFile(e.dataTransfer.files?.[0]);
                  }}
                  className={`px-3 py-2.5 rounded-md border border-dashed transition flex items-center justify-between gap-2 flex-wrap ${
                    scriptDragOver
                      ? "border-[#3794ff] bg-[#252526]"
                      : "border-[#383838] bg-[#181818]"
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <Upload className="w-3.5 h-3.5 text-[#3794ff] shrink-0" />
                    <span className="text-[12px] text-[#cccccc] truncate">
                      {scriptFilename ? (
                        <>
                          Loaded{" "}
                          <span className="studio-mono text-[#e5e5e5]">
                            {scriptFilename}
                          </span>
                        </>
                      ) : (
                        "Drop .md, .txt, or .srt script here"
                      )}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {(["q16", "bayes", "srt"] as const).map((key) => {
                      const sample = SAMPLE_SCRIPTS[key];
                      const active = scriptFilename === sample.filename;
                      return (
                        <button
                          key={key}
                          type="button"
                          onClick={() => loadSampleScript(key)}
                          className={`px-2 py-1 rounded text-[11px] studio-mono border cursor-pointer transition ${
                            active
                              ? "bg-[#2a2d2e] border-[#3794ff] text-[#e5e5e5]"
                              : "bg-[#252526] border-[#383838] hover:bg-[#2a2d2e] text-[#cccccc]"
                          }`}
                        >
                          {sample.filename}
                        </button>
                      );
                    })}
                    <button
                      type="button"
                      onClick={() => scriptFileRef.current?.click()}
                      className="px-2 py-1 rounded bg-[#0078d4]/20 hover:bg-[#0078d4]/30 border border-[#3794ff]/50 text-[11px] text-[#e5e5e5] cursor-pointer"
                    >
                      Browse…
                    </button>
                    <input
                      ref={scriptFileRef}
                      type="file"
                      accept=".md,.txt,.srt"
                      className="hidden"
                      onChange={(e) => {
                        handleScriptFile(e.target.files?.[0]);
                        e.target.value = "";
                      }}
                    />
                  </div>
                </div>

                <textarea
                  value={scriptText}
                  onChange={(e) => setScriptText(e.target.value)}
                  className="w-full h-[270px] rounded-md bg-[#141414] border border-[#383838] focus:border-[#3794ff] p-3 studio-mono text-[12.5px] leading-relaxed text-[#e5e5e5] placeholder-[#6e6e6e] outline-none resize-y studio-scroll"
                  placeholder="Paste Markdown headings (## 01 Intro), plain paragraphs, or SRT/VTT captions…"
                />

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                  <div className="inline-flex items-center p-0.5 rounded-md bg-[#141414] border border-[#2b2b2b] self-start">
                    <button
                      type="button"
                      onClick={() => setScriptHandling("verbatim")}
                      className={`px-2.5 py-1 rounded text-[11.5px] font-medium cursor-pointer transition ${
                        scriptHandling === "verbatim"
                          ? "bg-[#2a2d2e] text-[#e5e5e5] border border-[#383838]"
                          : "text-[#9d9d9d] hover:text-[#cccccc] border border-transparent"
                      }`}
                    >
                      Keep verbatim
                    </button>
                    <button
                      type="button"
                      onClick={() => setScriptHandling("polish")}
                      className={`px-2.5 py-1 rounded text-[11.5px] font-medium cursor-pointer transition ${
                        scriptHandling === "polish"
                          ? "bg-[#2a2d2e] text-[#e5e5e5] border border-[#383838]"
                          : "text-[#9d9d9d] hover:text-[#cccccc] border border-transparent"
                      }`}
                    >
                      Light polish
                    </button>
                  </div>

                  <span className="text-[11px] text-[#6e6e6e]">
                    Supports inline{" "}
                    <span className="studio-mono text-[#9d9d9d]">
                      [pause 0.8s]
                    </span>{" "}
                    markers &amp; Markdown headings.
                  </span>
                </div>

                <label className="flex flex-col gap-1">
                  <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#9d9d9d]">
                    Visual Direction Hints{" "}
                    <span className="font-normal normal-case text-[#6e6e6e]">
                      (optional)
                    </span>
                  </span>
                  <input
                    type="text"
                    value={visualHints}
                    onChange={(e) => setVisualHints(e.target.value)}
                    placeholder="e.g. Keep the circle centered, color 2x coral and 3x emerald, dim background on beat 3…"
                    className="w-full px-3 py-1.5 rounded-md bg-[#141414] border border-[#383838] focus:border-[#3794ff] text-[12.5px] text-[#e5e5e5] placeholder-[#6e6e6e] outline-none"
                  />
                </label>
              </div>

              {/* Right Column: Live Parsed Preview + Audio + Assets */}
              <div className="flex flex-col gap-3 min-w-0">
                <div className="rounded-md bg-[#181818] border border-[#2b2b2b] flex flex-col min-h-[205px] max-h-[270px]">
                  <div className="px-3 py-2 border-b border-[#2b2b2b] flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#cccccc]">
                      Live Parsed Beats
                    </span>
                    <div className="flex items-center gap-2 studio-mono text-[10.5px] text-[#9d9d9d]">
                      <span>{parsedBeats.length} beats</span>
                      <span>·</span>
                      <span>{totalWords}w</span>
                      <span>·</span>
                      <span className="text-[#3794ff]">
                        ~{formatDuration(totalEstDurationSec)}
                      </span>
                    </div>
                  </div>
                  <div className="flex-1 overflow-y-auto studio-scroll p-2 flex flex-col gap-1.5">
                    {parsedBeats.length === 0 ? (
                      <div className="py-8 text-center text-[12px] text-[#6e6e6e]">
                        Paste or load a script to preview parsed beats.
                      </div>
                    ) : (
                      parsedBeats.map((beat) => (
                        <div
                          key={`${beat.num}-${beat.title}`}
                          className="p-2 rounded bg-[#252526] border border-[#2b2b2b] flex flex-col gap-1"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span className="studio-mono text-[10px] px-1.5 py-0.5 rounded bg-[#141414] border border-[#383838] text-[#3794ff] shrink-0">
                                {beat.num}
                              </span>
                              <span className="text-[12px] font-medium text-[#e5e5e5] truncate">
                                {beat.title}
                              </span>
                            </div>
                            <span className="studio-mono text-[10px] text-[#9d9d9d] shrink-0">
                              {beat.words.length}w ·{" "}
                              {beat.estDurationSec.toFixed(1)}s
                            </span>
                          </div>
                          <p className="text-[11px] text-[#9d9d9d] line-clamp-2 leading-snug">
                            {beat.cleanText}
                          </p>
                          <div className="flex items-center gap-1 flex-wrap">
                            {beat.pauses.length > 0 ? (
                              beat.pauses.map((p, idx) => (
                                <span
                                  key={`${beat.num}-p-${idx}`}
                                  className="studio-mono text-[10px] px-1.5 py-0.2 rounded bg-[#d29922]/15 border border-[#d29922]/40 text-[#d29922]"
                                >
                                  pause {p}
                                </span>
                              ))
                            ) : (
                              <span className="studio-mono text-[10px] px-1.5 py-0.2 rounded bg-[#141414] border border-[#2b2b2b] text-[#6e6e6e]">
                                pause {beat.pauseAfterSec.toFixed(1)}s
                              </span>
                            )}
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>

                {renderAudioModeCards()}
                {renderAssetsDropzone(true)}
              </div>
            </div>
          )}

          {sourceMode === "idea" && (
            <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1.3fr)_minmax(300px,0.85fr)] gap-4">
              <div className="flex flex-col gap-3">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="text-[11px] text-[#6e6e6e] mr-1">
                    Samples:
                  </span>
                  {SAMPLE_PROMPTS.map((sp) => (
                    <button
                      key={sp.label}
                      type="button"
                      onClick={() => {
                        setPrompt(sp.prompt);
                        if (!titleEdited) setTitle(sp.title);
                      }}
                      className="px-2.5 py-1 rounded bg-[#252526] hover:bg-[#2a2d2e] border border-[#383838] text-[11.5px] text-[#cccccc] cursor-pointer"
                    >
                      {sp.label}
                    </button>
                  ))}
                </div>

                <textarea
                  value={prompt}
                  onChange={(e) => setPrompt(e.target.value)}
                  className="w-full h-[180px] rounded-md bg-[#141414] border border-[#383838] focus:border-[#3794ff] p-3 text-[13.5px] leading-relaxed text-[#e5e5e5] placeholder-[#6e6e6e] outline-none resize-y studio-scroll"
                  placeholder="Describe the concept, theorem, or exam problem you want to animate…"
                />

                {renderAssetsDropzone(false)}
              </div>

              <div className="flex flex-col gap-3">
                {renderAudioModeCards()}
                <div className="p-3 rounded-md bg-[#181818] border border-[#2b2b2b] text-[11.5px] text-[#9d9d9d] leading-relaxed">
                  <div className="text-[#cccccc] font-medium mb-1">
                    What gets generated
                  </div>
                  Beats, narration script, math pronunciation overrides,
                  word-anchored cue chain, and an editable draft timeline inside
                  the Storyboard workspace.
                </div>
              </div>
            </div>
          )}

          {sourceMode === "aggregate" && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {/* Left column: Pick Lessons / Shorts to Include */}
              <div className="flex flex-col gap-2.5 min-w-0">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#cccccc]">
                    Pick Lessons / Shorts to Include
                  </span>
                  {filteredAggregateProjects.length > 0 && (
                    <button
                      type="button"
                      onClick={selectAllShownProjects}
                      className="px-2 py-0.5 rounded bg-[#252526] hover:bg-[#2a2d2e] border border-[#383838] text-[11px] text-[#3794ff] font-medium cursor-pointer"
                    >
                      Select all shown
                    </button>
                  )}
                </div>

                {/* Topic filter pills */}
                {aggregateTopics.length > 0 && (
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <button
                      type="button"
                      onClick={() => setAggregateTopicFilter("__all__")}
                      className={`px-2 py-0.5 rounded-full text-[11px] font-medium border transition cursor-pointer ${
                        aggregateTopicFilter === "__all__"
                          ? "bg-[#3794ff]/15 border-[#3794ff]/60 text-[#e5e5e5]"
                          : "bg-[#181818] border-[#2b2b2b] text-[#9d9d9d] hover:text-[#e5e5e5]"
                      }`}
                    >
                      All
                    </button>
                    {aggregateTopics.map((t) => {
                      const active = aggregateTopicFilter === t;
                      return (
                        <button
                          key={t}
                          type="button"
                          onClick={() => setAggregateTopicFilter(t)}
                          className={`px-2 py-0.5 rounded-full text-[11px] font-medium border transition cursor-pointer ${
                            active
                              ? "bg-[#3794ff]/15 border-[#3794ff]/60 text-[#e5e5e5]"
                              : "bg-[#181818] border-[#2b2b2b] text-[#9d9d9d] hover:text-[#e5e5e5]"
                          }`}
                        >
                          {t}
                        </button>
                      );
                    })}
                  </div>
                )}

                {/* Search input */}
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-[#6e6e6e] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={aggregateSearch}
                    onChange={(e) => setAggregateSearch(e.target.value)}
                    placeholder="Filter projects by title, topic, or lesson…"
                    className="w-full h-[30px] pl-8 pr-2.5 rounded-md bg-[#141414] border border-[#383838] focus:border-[#3794ff] text-[12px] text-[#e5e5e5] placeholder-[#6e6e6e] outline-none"
                  />
                </div>

                {/* Scrollable picker list */}
                <div className="rounded-md bg-[#181818] border border-[#2b2b2b] p-2 flex flex-col gap-1.5 max-h-[340px] min-h-[200px] overflow-y-auto studio-scroll">
                  {existingProjects.length === 0 ? (
                    <div className="flex-1 py-10 px-4 text-center flex flex-col items-center justify-center gap-1.5">
                      <Layers className="w-6 h-6 text-[#6e6e6e]" />
                      <div className="text-[12.5px] font-medium text-[#cccccc]">
                        No existing projects yet
                      </div>
                      <p className="text-[11.5px] text-[#6e6e6e] max-w-[260px]">
                        Create a Short, Question, or Lesson first, then combine them here into a multi-chapter video.
                      </p>
                    </div>
                  ) : filteredAggregateProjects.length === 0 ? (
                    <div className="py-10 text-center text-[12px] text-[#6e6e6e]">
                      No projects match the current filter.
                    </div>
                  ) : (
                    filteredAggregateProjects.map((proj) => {
                      const selected = selectedSourceIds.includes(proj.id);
                      const subtitleParts = [
                        (proj.topic ?? "").trim(),
                        (proj.lesson ?? "").trim(),
                      ].filter(Boolean);
                      return (
                        <button
                          key={proj.id}
                          type="button"
                          onClick={() => toggleSourceProject(proj.id)}
                          className={`w-full text-left p-2 rounded-md border transition cursor-pointer flex items-start gap-2.5 ${
                            selected
                              ? "bg-[#252526] border-[#3794ff] text-[#e5e5e5]"
                              : "bg-[#141414] border-[#2b2b2b] hover:bg-[#2a2d2e] text-[#cccccc]"
                          }`}
                        >
                          <span
                            className={`mt-0.5 w-4 h-4 rounded flex items-center justify-center shrink-0 border transition ${
                              selected
                                ? "bg-[#3794ff] border-[#3794ff] text-white"
                                : "bg-[#181818] border-[#383838]"
                            }`}
                          >
                            {selected && <Check className="w-3 h-3" strokeWidth={2.5} />}
                          </span>

                          <div className="flex-1 min-w-0 flex flex-col gap-0.5">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span className="text-[12.5px] font-medium text-[#e5e5e5] truncate flex-1 min-w-0">
                                {proj.title}
                              </span>
                              {proj.kind === "question" && (
                                <span
                                  title="Question"
                                  className="shrink-0 studio-mono text-[9px] font-bold px-1 py-[1px] rounded bg-[#d29922]/15 border border-[#d29922]/40 text-[#d29922] leading-none"
                                >
                                  Q
                                </span>
                              )}
                              {proj.kind === "lesson" && (
                                <span
                                  title="Lesson"
                                  className="shrink-0 studio-mono text-[9px] font-bold px-1 py-[1px] rounded bg-[#3794ff]/15 border border-[#3794ff]/40 text-[#3794ff] leading-none"
                                >
                                  L
                                </span>
                              )}
                              <span className="shrink-0 studio-mono text-[9.5px] px-1.5 py-[1px] rounded bg-[#1f1f1f] border border-[#383838] text-[#9d9d9d] leading-none">
                                {proj.aspect}
                              </span>
                            </div>

                            <div className="flex items-center justify-between gap-2 text-[11px] text-[#9d9d9d]">
                              <span className="truncate text-[#6e6e6e]">
                                {subtitleParts.length > 0
                                  ? subtitleParts.join(" / ")
                                  : proj.slug}
                              </span>
                              <span className="studio-mono text-[10px] text-[#9d9d9d] shrink-0">
                                {proj.chapters.length} ch · {proj.beats.length}{" "}
                                {proj.beats.length === 1 ? "beat" : "beats"}
                              </span>
                            </div>
                          </div>
                        </button>
                      );
                    })
                  )}
                </div>
              </div>

              {/* Right column: Compilation Order (Chapters in New Video) */}
              <div className="flex flex-col gap-2.5 min-w-0">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#cccccc]">
                    Compilation Order (Chapters in New Video)
                  </span>
                  <span className="studio-mono text-[10.5px] px-2 py-0.5 rounded bg-[#181818] border border-[#2b2b2b] text-[#9d9d9d]">
                    {aggregateTotals.chapters} chapters · {aggregateTotals.beats}{" "}
                    beats · ~{Math.round(aggregateTotals.estSec)}s est.
                  </span>
                </div>

                <div className="rounded-md bg-[#181818] border border-[#2b2b2b] p-2 flex flex-col gap-1.5 max-h-[275px] min-h-[200px] overflow-y-auto studio-scroll">
                  {selectedSourceProjects.length === 0 ? (
                    <div className="flex-1 py-10 px-4 text-center text-[12px] text-[#6e6e6e]">
                      Select one or more projects on the left to build your chapter sequence.
                    </div>
                  ) : (
                    selectedSourceProjects.map((src, idx) => {
                      const needsAdapt = src.aspect !== aspect;
                      return (
                        <div
                          key={src.id}
                          className="p-2 rounded-md bg-[#252526] border border-[#2b2b2b] flex items-center gap-2"
                        >
                          <span className="studio-mono text-[10px] px-1.5 py-0.5 rounded bg-[#141414] border border-[#383838] text-[#3794ff] shrink-0">
                            {String(idx + 1).padStart(2, "0")}
                          </span>

                          <div className="flex-1 min-w-0 flex flex-col gap-0.5">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span className="text-[12px] font-medium text-[#e5e5e5] truncate">
                                {src.title}
                              </span>
                              {needsAdapt && (
                                <span
                                  className="shrink-0 studio-mono text-[9.5px] font-semibold px-1.5 py-[1px] rounded bg-[#d29922]/15 border border-[#d29922]/45 text-[#d29922] leading-none"
                                  title={`Will adapt ${src.aspect} canvas to ${aspect}`}
                                >
                                  {src.aspect} → {aspect}
                                </span>
                              )}
                            </div>
                            <div className="studio-mono text-[10px] text-[#9d9d9d]">
                              {src.chapters.length} ch · {src.beats.length}{" "}
                              {src.beats.length === 1 ? "beat" : "beats"} ·{" "}
                              {src.aspect} · ~
                              {Math.round(estimateProjectDurationSec(src))}s
                            </div>
                          </div>

                          <div className="flex items-center gap-0.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => moveSourceProject(idx, -1)}
                              disabled={idx === 0}
                              title="Move up"
                              aria-label={`Move ${src.title} up`}
                              className="w-6 h-6 rounded flex items-center justify-center text-[#9d9d9d] hover:text-[#e5e5e5] hover:bg-[#383838] disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
                            >
                              <ArrowUp className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => moveSourceProject(idx, 1)}
                              disabled={idx === selectedSourceProjects.length - 1}
                              title="Move down"
                              aria-label={`Move ${src.title} down`}
                              className="w-6 h-6 rounded flex items-center justify-center text-[#9d9d9d] hover:text-[#e5e5e5] hover:bg-[#383838] disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
                            >
                              <ArrowDown className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => removeSourceProject(src.id)}
                              title="Remove from compilation"
                              aria-label={`Remove ${src.title}`}
                              className="w-6 h-6 rounded flex items-center justify-center text-[#9d9d9d] hover:text-[#f85149] hover:bg-[#383838] cursor-pointer"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>

                {/* Compilation options */}
                <div className="rounded-md bg-[#181818] border border-[#2b2b2b] p-3 flex flex-col gap-2">
                  <label className="inline-flex items-center gap-2 text-[12px] text-[#cccccc] cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={includeIntro}
                      onChange={(e) => setIncludeIntro(e.target.checked)}
                      className="accent-[#3794ff] w-3.5 h-3.5 rounded cursor-pointer"
                    />
                    <span>Include Intro Chapter</span>
                  </label>
                  <label className="inline-flex items-center gap-2 text-[12px] text-[#cccccc] cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={includeOutro}
                      onChange={(e) => setIncludeOutro(e.target.checked)}
                      className="accent-[#3794ff] w-3.5 h-3.5 rounded cursor-pointer"
                    />
                    <span>Include Outro Chapter</span>
                  </label>
                  <label className="inline-flex items-center gap-2 text-[12px] text-[#cccccc] cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={copySceneCode}
                      onChange={(e) => setCopySceneCode(e.target.checked)}
                      className="accent-[#3794ff] w-3.5 h-3.5 rounded cursor-pointer"
                    />
                    <span>Carry over existing scene.py code</span>
                  </label>
                </div>
              </div>
            </div>
          )}

          {sourceMode === "blank" && (
            <div className="flex flex-col gap-3">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div className="p-4 rounded-lg bg-[#252526] border border-[#3794ff] flex flex-col gap-2">
                  <div className="flex items-center gap-2 text-[#e5e5e5]">
                    <FileCode2 className="w-4 h-4 text-[#3794ff]" />
                    <span className="text-[13px] font-semibold">
                      Blank 1-Beat Project
                    </span>
                  </div>
                  <p className="text-[12px] text-[#9d9d9d] leading-relaxed flex-1">
                    Creates an empty project with one editable beat, clean{" "}
                    <span className="studio-mono text-[#cccccc]">assets/</span>{" "}
                    folder, and your selected renderer and style kit.
                  </p>
                  <div className="flex items-center gap-1.5 text-[11px] text-[#3fb950]">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Selected — click Create below</span>
                  </div>
                </div>

                <div className="p-4 rounded-lg bg-[#181818] border border-[#2b2b2b] hover:border-[#383838] flex flex-col gap-2">
                  <div className="flex items-center gap-2 text-[#e5e5e5]">
                    <FolderOpen className="w-4 h-4 text-[#d29922]" />
                    <span className="text-[13px] font-semibold">
                      Load Sample: GCSE Question 16
                    </span>
                  </div>
                  <p className="text-[12px] text-[#9d9d9d] leading-relaxed flex-1">
                    Opens the full pre-built Circle Theorem walkthrough with
                    word-anchored cues, markup threads, and timing data.
                  </p>
                  <button
                    type="button"
                    onClick={onLoadSampleProject}
                    className="self-start px-3 py-1.5 rounded-md bg-[#252526] hover:bg-[#2a2d2e] border border-[#383838] text-[12px] font-medium text-[#e5e5e5] cursor-pointer"
                  >
                    Open GCSE Q16 →
                  </button>
                </div>

                <div className="p-4 rounded-lg bg-[#181818] border border-[#2b2b2b] hover:border-[#383838] flex flex-col gap-2">
                  <div className="flex items-center gap-2 text-[#e5e5e5]">
                    <FileJson className="w-4 h-4 text-[#3794ff]" />
                    <span className="text-[13px] font-semibold">
                      Import .project.json
                    </span>
                  </div>
                  <p className="text-[12px] text-[#9d9d9d] leading-relaxed flex-1">
                    Restore an exported Derivative Studio project snapshot
                    directly into your workspace.
                  </p>
                  <div className="flex items-center gap-2 flex-wrap">
                    <button
                      type="button"
                      disabled={importing}
                      onClick={() => importFileRef.current?.click()}
                      className="px-3 py-1.5 rounded-md bg-[#0078d4]/20 hover:bg-[#0078d4]/30 border border-[#3794ff]/50 text-[12px] font-medium text-[#e5e5e5] cursor-pointer disabled:opacity-50"
                    >
                      {importing ? "Importing…" : "Choose .project.json"}
                    </button>
                    <input
                      ref={importFileRef}
                      type="file"
                      accept=".json,.project.json,application/json"
                      className="hidden"
                      onChange={(e) => {
                        void handleImportJson(e.target.files?.[0]);
                        e.target.value = "";
                      }}
                    />
                  </div>
                  {importStatus && (
                    <span
                      className={`text-[11px] ${
                        importStatus.ok ? "text-[#3fb950]" : "text-[#f87171]"
                      }`}
                    >
                      {importStatus.message}
                    </span>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Shared Footer Controls */}
        <div className="rounded-lg bg-[#1f1f1f] border border-[#2b2b2b] p-4 flex flex-col gap-3">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <label className="flex flex-col gap-1">
              <span className="text-[10.5px] font-semibold uppercase tracking-[0.06em] text-[#9d9d9d]">
                Format
              </span>
              <select
                value={aspect}
                onChange={(e) => setAspect(e.target.value as AspectRatio)}
                className="bg-[#141414] border border-[#383838] focus:border-[#3794ff] rounded-md px-2.5 py-1.5 studio-mono text-[12px] text-[#e5e5e5] outline-none"
              >
                <option value="16:9">16:9 Landscape (YouTube)</option>
                <option value="9:16">9:16 Vertical (Shorts / Reels)</option>
              </select>
            </label>

            <label className="flex flex-col gap-1">
              <span className="text-[10.5px] font-semibold uppercase tracking-[0.06em] text-[#9d9d9d]">
                Renderer
              </span>
              <select
                value={rendererId}
                onChange={(e) =>
                  setRendererId(e.target.value as "skia" | "manim")
                }
                className="bg-[#141414] border border-[#383838] focus:border-[#3794ff] rounded-md px-2.5 py-1.5 studio-mono text-[12px] text-[#e5e5e5] outline-none"
              >
                <option value="skia">Skia Animator</option>
                <option value="manim">Manim CE</option>
              </select>
            </label>

            <label className="flex flex-col gap-1">
              <span className="text-[10.5px] font-semibold uppercase tracking-[0.06em] text-[#9d9d9d]">
                Style Kit
              </span>
              <select
                value={styleKitId}
                onChange={(e) => setStyleKitId(e.target.value)}
                className="bg-[#141414] border border-[#383838] focus:border-[#3794ff] rounded-md px-2.5 py-1.5 studio-mono text-[12px] text-[#e5e5e5] outline-none"
              >
                {kitOptions.map((kit) => (
                  <option key={kit.id} value={kit.id}>
                    {kit.name}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {pipelineJob && (
            <div className="p-3 rounded-md bg-[#181818] border border-[#3794ff]/50 flex flex-col gap-2">
              <div className="flex items-center justify-between gap-3">
                <div className="studio-mono text-[11.5px] text-[#e5e5e5] flex items-center gap-2 min-w-0">
                  <Sparkles className="w-3.5 h-3.5 text-[#3794ff] animate-pulse shrink-0" />
                  <span className="truncate">
                    Step {pipelineJob.stepIndex}/{pipelineJob.totalSteps} ·{" "}
                    {pipelineJob.stepLabel} ({pipelineJob.percent}%) · Try{" "}
                    {pipelineJob.attempt}/{pipelineJob.maxAttempts}
                  </span>
                </div>
                {onCancelPipeline && (
                  <button
                    type="button"
                    onClick={onCancelPipeline}
                    className="px-2.5 py-1 rounded bg-[#252526] hover:bg-[#2a2d2e] border border-[#383838] studio-mono text-[11px] text-[#e5e5e5] cursor-pointer shrink-0"
                  >
                    Cancel
                  </button>
                )}
              </div>
              <div className="w-full h-1.5 rounded-full bg-[#141414] overflow-hidden">
                <div
                  className="h-full bg-[#3794ff] transition-all duration-300"
                  style={{ width: `${pipelineJob.percent}%` }}
                />
              </div>
            </div>
          )}

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-[#2b2b2b]">
            {sourceMode !== "aggregate" ? (
              <label className="inline-flex items-center gap-2 text-[12px] text-[#cccccc] cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={generateInitialScene}
                  onChange={(e) => setGenerateInitialScene(e.target.checked)}
                  className="accent-[#0078d4] w-3.5 h-3.5 rounded cursor-pointer"
                />
                <span>
                  Generate initial{" "}
                  {rendererId === "skia" ? "Skia" : "Manim"} scene &amp; preview
                </span>
              </label>
            ) : (
              <span className="text-[11.5px] text-[#9d9d9d]">
                {copySceneCode
                  ? "Existing scene.py files will be copied into each combined chapter."
                  : "Combined chapters will start without copied scene.py code."}
              </span>
            )}

            <button
              type="button"
              onClick={handleCreate}
              disabled={!canSubmit}
              className="px-5 py-2 rounded-md bg-[#0078d4] hover:bg-[#007acc] text-white text-[13px] font-semibold transition cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed self-end sm:self-auto"
            >
              {ctaLabel}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
