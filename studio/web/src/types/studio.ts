export type AspectRatio = "16:9" | "9:16";
export type RenderMode = "rendered" | "wireframe";
export type ViewTab = "new-project" | "storyboard" | "style" | "audio";
export type DrawerKind = "threads" | "history" | "code" | "qa" | "style" | "models" | null;
export type LeftSidebarPanel = "projects" | "checkpoints" | "models";
export type RightSidebarPanel = "script" | "files" | "threads" | "history" | "qa";
export type ProjectSourceMode = "script" | "idea" | "aggregate" | "blank";
export type ProjectKind = "explainer" | "lesson" | "question";
export type ScriptHandlingMode = "verbatim" | "polish";
export type NewProjectAudioMode = "tts" | "upload" | "estimate";

export interface ProjectFileNode {
  name: string;
  path: string;
  kind: "dir" | "file";
  size: number | null;
  ext: string | null;
  children: ProjectFileNode[] | null;
}

export interface ProjectFilesResponse {
  projectId: string;
  rootName: string;
  tree: ProjectFileNode[];
}

export interface ProjectFileContentResponse {
  path: string;
  kind: "text" | "image" | "media" | "binary";
  mime: string;
  size: number;
  editable: boolean;
  content: string | null;
  mediaUrl: string | null;
}
export type HandoffMode = "Keep canvas" | "Dim bg 15%" | "Morph focus" | "Clean cut";
export type MarkupTool = "select" | "draw" | "arrow" | "circle" | "callout";
export type CueColor = "gold" | "coral" | "emerald" | "blue" | "purple" | "pause";

export type BeatStartFrom =
  | { mode: "continue"; fromBeatId?: string }
  | { mode: "blank" }
  | { mode: "branch"; fromBeatId: string };

export type AnimationCategory = "appear" | "emphasize" | "transform" | "exit";

export interface AnimationPreset {
  id: string;
  label: string;
  category: AnimationCategory;
  template: string;        // uses {target}, e.g. "Indicate({target})"
  defaultColor: CueColor;
  descTemplate: string;    // uses {target}, e.g. "Pulse and highlight {target}."
}

export interface CanvasTargetOption {
  id: string;
  label: string;
  codeSymbol: string;
  highlightKey: string;
}

export interface CueDraft {
  editingCueId: string | null; // null = creating new cue, string = editing existing cue
  beatId: string;
  anchor: CueAnchor | null;
  color: CueColor;
  promptText: string;
  presetId: string;
  targetSymbol: string;
  action: string;
  desc: string;
  highlightKey: string;
}

export interface NormPoint {
  x: number;
  y: number;
}

export type MarkupStroke =
  | {
      tool: "draw";
      color: string;
      pts: NormPoint[];
    }
  | {
      tool: "arrow" | "circle";
      color: string;
      x1: number;
      y1: number;
      x2: number;
      y2: number;
    };

export interface MarkupCallout {
  x: number;
  y: number;
  text: string;
  color: string;
}

export interface MarkupBundle {
  strokes: MarkupStroke[];
  callouts: MarkupCallout[];
}

export interface MarkupSelection {
  kind: "stroke" | "callout";
  idx: number;
}

export interface MarkupHover {
  kind: "stroke" | "callout";
  idx: number;
  handle: string;
}

export interface MarkupDrag {
  kind: "stroke" | "callout";
  idx: number;
  handle: string;
  orig: MarkupStroke | MarkupCallout;
  startPos: NormPoint;
  moved: boolean;
  snapshotPushed: boolean;
}

export interface WordToken {
  id: string;
  beatId: string;
  displayText: string;
  spokenText: string;
  spokenOverride?: string;
  start: number;
  end: number;
  confidence: number;
}

export interface VoiceTake {
  id: string;
  label: string;
  source: "tts" | "voice";
  durationSec: number;
  lufs: number;
  createdAt: string;
}

export interface PauseAfter {
  kind: "synthetic" | "natural";
  durationSec: number;
  trimOffsetSec: number;
}

export interface Beat {
  id: string;
  chapterId: string;
  num: string;
  title: string;
  text: string;
  voiceSource: "tts" | "voice";
  activeTakeId: string;
  takes: VoiceTake[];
  pauseAfter: PauseAfter;
  keep: string;
  handoffMode: HandoffMode;
  renderStale: boolean;
  approved: boolean;
  startFrom: BeatStartFrom;
  sceneKind: "q16_b1" | "q16_b2" | "q16_b3" | "q16_b4" | "q16_b5" | "q16_b6" | "alt_b1" | "alt_b2" | "blank";
}

export interface Chapter {
  id: string;
  num: string;
  title: string;
  rendererId: "skia" | "manim";
  sourceProjectId?: string;
  sourceProjectTitle?: string;
  sourceChapterId?: string;
  sourceAspect?: AspectRatio;
}

export type CueAnchor =
  | {
      kind: "word_span";
      startWordId: string;
      endWordId: string;
      fallbackStartText: string;
      fallbackEndText: string;
    }
  | {
      kind: "pause_after";
      beatId: string;
    };

export interface Cue {
  id: string;
  beatId: string;
  anchor: CueAnchor;
  bindingStatus: "bound" | "needs_rebind";
  color: CueColor;
  action: string;
  desc: string;
  highlightKey: string;
}

export interface ThreadMessage {
  role: "user" | "llm";
  text: string;
  timestamp: string;
}

export interface CommentThread {
  id: string;
  num: number;
  beatId: string;
  cueId: string;
  frameTimeSec: number;
  anchorLabel: string;
  attachSummary: string;
  dismissed: boolean;
  markup: MarkupBundle;
  messages: ThreadMessage[];
}

export type VisualEffectKey = "nudge3x" | "goldAccent" | "pulseCircle";

export interface HistoryAction {
  id: string;
  threadId?: string;
  threadNum?: number;
  beatId: string;
  title: string;
  diff: string;
  reverted: boolean;
  timestamp: string;
  effectKey?: VisualEffectKey;
  snapshotId?: string;
  chapterId?: string;
}

export interface QaVerdict {
  pass: boolean;
  summary: string;
  issues: string[];
}

export interface ChapterMediaState {
  videoUrl: string | null;
  keyframes: Array<{ time: number; url: string }>;
  sourceCode: string | null;
  qaVerdict: QaVerdict | null;
  beforeKeyframeUrl: string | null;
  afterKeyframeUrl: string | null;
}

export interface StyleEffects {
  sketchiness: number;         // 0..1
  chromaticAberration: number; // 0..10 px at 1080p
  glow: number;                // 0..1
  grain: number;               // 0..1
  vignette: number;            // 0..1
  scanlines: number;           // 0..1
}

export interface StyleKit {
  id: string;
  name: string;
  bg: string;
  gridMinor: string;
  gridMajor: string;
  ink: string;
  accent: string;
  secondary: string;
  tertiary: string;
  highlight: string;
  strokeWidth: number;
  showGrid: boolean;
  transparent: boolean;
  effects?: StyleEffects;
  customPrompt?: string;
}

export interface ReferenceAsset {
  id: string;
  name: string;
  previewDataUrl?: string;
  kind: "image" | "svg";
}

export interface PronunciationEntry {
  symbol: string;
  spoken: string;
}

export interface VisualEffects {
  nudge3x: boolean;
  goldAccent: boolean;
  pulseCircle: boolean;
}

export interface Project {
  id: string;
  slug: string;
  title: string;
  subtitle: string;
  ideaPrompt: string;
  topic?: string;
  lesson?: string;
  kind?: ProjectKind;
  referenceAssets: ReferenceAsset[];
  aspect: AspectRatio;
  styleKitId: string;
  chapters: Chapter[];
  beats: Beat[];
  words: WordToken[];
  cues: Cue[];
  threads: CommentThread[];
  actions: HistoryAction[];
  visualEffects: VisualEffects;
  pronunciationDict: PronunciationEntry[];
  spendUsd: number;
  updatedAt: string;
  nextThreadNum: number;
  nextWordSeq: number;
}

export interface ProviderConfig {
  id: "anthropic" | "gemini" | "openai" | "openrouter" | "ollama";
  name: string;
  configuredViaEnv: boolean;
  apiKeyMask: string;
  baseUrl?: string;
}

export interface CliAccountProvider {
  id: "claude_cli" | "antigravity_cli";
  name: string;
  binary: string;
  detectedPath: string;
  version: string;
  enabled: boolean;
  signedIn: boolean;
  accountLabel: string;
  loginCommand: string;
  noBrowserLoginCommand?: string;
  statusCommand: string;
  logoutCommand: string;
  quotaSummary: string;
  models: string[];
}

export function isCliAccountModel(model: string): boolean {
  return model.startsWith("agy/") || model.startsWith("claude-cli/");
}

export interface PluginHealthItem {
  id: "skia" | "manim" | "whisperx" | "ffmpeg";
  name: string;
  runtime: string;
  status: "healthy" | "warning" | "offline";
  detail: string;
}

export interface ModelRouting {
  storyboard: string;
  codegen: string;
  visionQa: string;
  styleDesigner: string;
}

export interface PlanUsageBucket {
  id: string;
  label: string;        // e.g. "5h" or "Wk"
  window: "5h" | "weekly";
  remainingPct: number; // 0..100
  resetLabel: string;   // e.g. "3h 8m" or "4d 3h"
}

export interface PlanUsageGroup {
  id: string;
  providerId: "antigravity_cli" | "claude_cli";
  title: string;        // e.g. "Antigravity · Gemini", "Antigravity · 3P", "Claude Code"
  modelsHint: string;
  mode: "quota" | "api_key";
  buckets?: PlanUsageBucket[];
  authNote?: string;
}

export interface DiscoveredModel {
  id: string;
  slug: string;
  label: string;
  provider: string; // "antigravity_cli" | "claude_cli" | "ollama" | "anthropic" | "gemini" | "openai"
  providerLabel: string;
  source: string; // "cli" | "local" | "api_key"
  family: string | null;
  tier: string | null;
  available: boolean;
  availabilityReason: string | null;
  recommendedFor: string[]; // "storyboarding" | "codegen" | "visionQa" | "style"
}

export interface DiscoveredModelsResponse {
  models: DiscoveredModel[];
  recommendedRouting: ModelRouting;
  sourcesChecked: string[];
  fetchedAt: string;
  warnings: string[];
}

export interface AccountLoginStatus {
  loginId: string;
  accountId: string; // "antigravity_cli" | "claude_cli"
  status: "starting" | "awaiting_browser" | "succeeded" | "failed" | "cancelled";
  authUrl: string | null;
  message: string;
  commandHint: string;
  signedIn: boolean | null;
  outputTail: string[];
  startedAt: string;
  updatedAt: string;
}

export interface StudioSettings {
  setupCompleted?: boolean;
  cliAccounts: CliAccountProvider[];
  providers: ProviderConfig[];
  modelRouting: ModelRouting;
  spendCapUsd: number;
  retryCap: number;
  speechEngine: "local_gpu" | "cloud_fallback";
  pluginHealth: PluginHealthItem[];
  planUsage: PlanUsageGroup[];
}

export interface PipelineJob {
  id: string;
  label: string;
  stepIndex: number;
  totalSteps: number;
  stepLabel: string;
  percent: number;
  attempt: number;
  maxAttempts: number;
}

export interface PickingCueState {
  target: "existing_cue" | "composer";
  cueId: string; // existing cue id when target==="existing_cue", or "composer"
  startWordId: string | null;
}

export const HANDOFF_MODES: HandoffMode[] = [
  "Keep canvas",
  "Dim bg 15%",
  "Morph focus",
  "Clean cut",
];

export const MARKUP_COLORS = ["#f06d68", "#fbbf24", "#60a5fa", "#4ade80"] as const;

export const CUE_COLOR_CLASSES: Record<
  CueColor,
  { chip: string; token: string; span: string; label: string }
> = {
  gold: {
    chip: "bg-amber-400 text-[#0f1116]",
    token: "bg-amber-400/18 text-amber-100 border-b-2 border-amber-400",
    span: "bg-amber-400 text-[#0f1116]",
    label: "Gold",
  },
  coral: {
    chip: "bg-[#f06d68] text-[#0f1116]",
    token: "bg-[#f06d68]/20 text-red-100 border-b-2 border-[#f06d68]",
    span: "bg-[#f06d68] text-[#0f1116]",
    label: "Coral",
  },
  emerald: {
    chip: "bg-emerald-400 text-[#0f1116]",
    token: "bg-emerald-400/18 text-emerald-100 border-b-2 border-emerald-400",
    span: "bg-emerald-400 text-[#0f1116]",
    label: "Emerald",
  },
  blue: {
    chip: "bg-blue-400 text-[#0f1116]",
    token: "bg-blue-400/20 text-blue-100 border-b-2 border-blue-400",
    span: "bg-blue-400 text-[#0f1116]",
    label: "Blue",
  },
  purple: {
    chip: "bg-purple-400 text-[#0f1116]",
    token: "bg-purple-400/20 text-purple-100 border-b-2 border-purple-400",
    span: "bg-purple-400 text-[#0f1116]",
    label: "Purple",
  },
  pause: {
    chip: "bg-slate-300 text-[#0f1116]",
    token: "bg-slate-300/20 text-slate-200 border-b-2 border-slate-300",
    span: "bg-slate-300 text-[#0f1116]",
    label: "Pause",
  },
};
