import type {
  AnimationPreset,
  CanvasTargetOption,
  CueColor,
  MarkupBundle,
  Project,
  PronunciationEntry,
  StudioSettings,
  StyleKit,
  WordToken,
} from "../types/studio";
import { normalizeMathSpeech } from "../utils/mathNormalizer";

export const ANIMATION_PRESETS: AnimationPreset[] = [
  // appear
  {
    id: "create",
    label: "Create",
    category: "appear",
    template: "Create({target})",
    defaultColor: "gold",
    descTemplate: "Draw {target} onto the canvas.",
  },
  {
    id: "fade_in",
    label: "FadeIn",
    category: "appear",
    template: "FadeIn({target})",
    defaultColor: "blue",
    descTemplate: "Smoothly fade {target} into view.",
  },
  {
    id: "write",
    label: "Write",
    category: "appear",
    template: "Write({target})",
    defaultColor: "purple",
    descTemplate: "Write out {target} stroke by stroke.",
  },
  {
    id: "grow_from_point",
    label: "GrowFromPoint",
    category: "appear",
    template: "GrowFromPoint({target}, origin)",
    defaultColor: "coral",
    descTemplate: "Grow {target} outward from vertex.",
  },
  // emphasize
  {
    id: "indicate",
    label: "Indicate",
    category: "emphasize",
    template: "Indicate({target})",
    defaultColor: "gold",
    descTemplate: "Pulse and briefly highlight {target}.",
  },
  {
    id: "circumscribe",
    label: "Circumscribe",
    category: "emphasize",
    template: "Circumscribe({target})",
    defaultColor: "gold",
    descTemplate: "Trace a gold highlight ring around {target}.",
  },
  {
    id: "highlight_color",
    label: "Highlight",
    category: "emphasize",
    template: "SetColor({target}, GOLD)",
    defaultColor: "coral",
    descTemplate: "Recolor {target} to accent highlight.",
  },
  {
    id: "dim_others",
    label: "Dim Others",
    category: "emphasize",
    template: "FadeToOpacity(bg_group, 0.25) + Focus({target})",
    defaultColor: "blue",
    descTemplate: "Dim background elements to spotlight {target}.",
  },
  // transform
  {
    id: "transform",
    label: "Transform",
    category: "transform",
    template: "Transform({target}, next_state)",
    defaultColor: "emerald",
    descTemplate: "Morph {target} smoothly into the next state.",
  },
  {
    id: "shift",
    label: "Shift",
    category: "transform",
    template: "Shift({target}, RIGHT * 0.6)",
    defaultColor: "blue",
    descTemplate: "Reposition {target} cleanly for breathing room.",
  },
  // exit
  {
    id: "fade_out",
    label: "FadeOut",
    category: "exit",
    template: "FadeOut({target})",
    defaultColor: "coral",
    descTemplate: "Fade {target} out to clear the stage.",
  },
];

export const CANVAS_TARGETS: CanvasTargetOption[] = [
  { id: "circle", label: "circle O", codeSymbol: "circle", highlightKey: "circle" },
  { id: "tri", label: "△ABC", codeSymbol: "tri_ABC", highlightKey: "tri" },
  { id: "2x", label: "∠BAC (2x)", codeSymbol: "BAC_2x", highlightKey: "2x" },
  { id: "3x", label: "∠ABC (3x)", codeSymbol: "ABC_3x", highlightKey: "3x" },
  { id: "ab", label: "Diameter AB", codeSymbol: "AB_line", highlightKey: "ab" },
  { id: "semi", label: "Semicircle fill", codeSymbol: "semicircle_fill", highlightKey: "semi" },
  { id: "90", label: "∠ACB (90°)", codeSymbol: "ACB_90", highlightKey: "90" },
  { id: "card", label: "Question card", codeSymbol: "question_box", highlightKey: "card" },
  { id: "eq", label: "Equation", codeSymbol: "equation_line", highlightKey: "eq" },
  { id: "ans", label: "Answer box", codeSymbol: "answer_box", highlightKey: "ans" },
];

export function suggestCueAnimation(input: {
  prompt?: string;
  anchorText?: string;
  isPause?: boolean;
}): {
  presetId: string;
  targetSymbol: string;
  action: string;
  desc: string;
  color: CueColor;
  highlightKey: string;
} {
  const hay = `${input.prompt ?? ""} ${input.anchorText ?? ""}`.toLowerCase();

  let target = CANVAS_TARGETS[0]; // fallback circle
  if (hay.includes("2x") || hay.includes("bac")) {
    target = CANVAS_TARGETS.find((t) => t.id === "2x")!;
  } else if (hay.includes("3x") || hay.includes("abc")) {
    target = CANVAS_TARGETS.find((t) => t.id === "3x")!;
  } else if (hay.includes("90") || hay.includes("right") || hay.includes("acb")) {
    target = CANVAS_TARGETS.find((t) => t.id === "90")!;
  } else if (hay.includes("diameter") || /\bab\b/.test(hay)) {
    target = CANVAS_TARGETS.find((t) => t.id === "ab")!;
  } else if (hay.includes("semi")) {
    target = CANVAS_TARGETS.find((t) => t.id === "semi")!;
  } else if (hay.includes("180") || hay.includes("equation") || /\beq\b/.test(hay) || hay.includes("5x")) {
    target = CANVAS_TARGETS.find((t) => t.id === "eq")!;
  } else if (hay.includes("answer") || hay.includes("18") || hay.includes("solve")) {
    target = CANVAS_TARGETS.find((t) => t.id === "ans")!;
  } else if (hay.includes("card") || hay.includes("question") || hay.includes("find")) {
    target = CANVAS_TARGETS.find((t) => t.id === "card")!;
  } else if (hay.includes("triangle") || hay.includes("△")) {
    target = CANVAS_TARGETS.find((t) => t.id === "tri")!;
  } else if (hay.includes("circle")) {
    target = CANVAS_TARGETS.find((t) => t.id === "circle")!;
  }

  let presetId = "indicate";
  if (hay.includes("fade out") || hay.includes("hide") || hay.includes("remove") || hay.includes("clear")) {
    presetId = "fade_out";
  } else if (hay.includes("move") || hay.includes("shift") || hay.includes("slide") || hay.includes("nudge")) {
    presetId = "shift";
  } else if (hay.includes("morph") || hay.includes("transform") || hay.includes("simplify") || hay.includes("turn into")) {
    presetId = "transform";
  } else if (hay.includes("dim") || hay.includes("spotlight") || hay.includes("focus")) {
    presetId = "dim_others";
  } else if (hay.includes("ring") || hay.includes("outline") || hay.includes("circumscribe")) {
    presetId = "circumscribe";
  } else if (hay.includes("color") || hay.includes("recolor") || hay.includes("highlight")) {
    presetId = "highlight_color";
  } else if (hay.includes("grow") || hay.includes("sector")) {
    presetId = "grow_from_point";
  } else if (hay.includes("write") || hay.includes("equation") || hay.includes("type")) {
    presetId = "write";
  } else if (hay.includes("draw") || hay.includes("create") || hay.includes("appear")) {
    presetId = "create";
  } else if (hay.includes("pulse") || hay.includes("flash") || hay.includes("indicate")) {
    presetId = "indicate";
  } else if (input.isPause) {
    presetId = "fade_in";
  }

  const preset = ANIMATION_PRESETS.find((p) => p.id === presetId) ?? ANIMATION_PRESETS[4];
  const action = preset.template.replaceAll("{target}", target.codeSymbol);
  const desc = preset.descTemplate.replaceAll("{target}", target.codeSymbol);

  return {
    presetId: preset.id,
    targetSymbol: target.codeSymbol,
    action,
    desc,
    color: input.isPause ? "pause" : preset.defaultColor,
    highlightKey: target.highlightKey,
  };
}

export const STYLE_KITS: StyleKit[] = [
  {
    id: "warm-graph-paper",
    name: "Warm Graph Paper",
    bg: "#F5F3EC",
    gridMinor: "#DCE5E8",
    gridMajor: "#CAD6DB",
    ink: "#3A3E45",
    accent: "#E04F44",
    secondary: "#389858",
    tertiary: "#2D76CE",
    highlight: "#E8A000",
    strokeWidth: 3.8,
    showGrid: true,
    transparent: false,
  },
  {
    id: "classic-dark-math",
    name: "Classic Dark Math",
    bg: "#10141E",
    gridMinor: "#1D2434",
    gridMajor: "#293349",
    ink: "#E6ECF5",
    accent: "#F06D68",
    secondary: "#4ADE80",
    tertiary: "#60A5FA",
    highlight: "#FBBF24",
    strokeWidth: 3.8,
    showGrid: true,
    transparent: false,
  },
  {
    id: "chalkboard",
    name: "Studio Chalkboard",
    bg: "#192622",
    gridMinor: "#22342E",
    gridMajor: "#2D443D",
    ink: "#F1F3EB",
    accent: "#F87171",
    secondary: "#86EFAC",
    tertiary: "#7DD3FC",
    highlight: "#F59E0B",
    strokeWidth: 4.4,
    showGrid: false,
    transparent: false,
  },
  {
    id: "transparent-overlay",
    name: "Transparent Overlay",
    bg: "transparent",
    gridMinor: "rgba(148,163,184,0.16)",
    gridMajor: "rgba(148,163,184,0.28)",
    ink: "#F8FAFC",
    accent: "#F87171",
    secondary: "#4ADE80",
    tertiary: "#60A5FA",
    highlight: "#FBBF24",
    strokeWidth: 4.2,
    showGrid: false,
    transparent: true,
  },
  {
    id: "sketchbook-pencil",
    name: "Sketchbook Pencil",
    bg: "#f6f1e6",
    gridMinor: "#e5decb",
    gridMajor: "#d7ceb5",
    ink: "#26282e",
    accent: "#d9534f",
    secondary: "#2f855a",
    tertiary: "#2b6cb0",
    highlight: "#d69e2e",
    strokeWidth: 3.6,
    showGrid: true,
    transparent: false,
    effects: {
      sketchiness: 0.72,
      chromaticAberration: 0,
      glow: 0,
      grain: 0.22,
      vignette: 0.14,
      scanlines: 0,
    },
  },
  {
    id: "chromatic-neon",
    name: "Chromatic Neon",
    bg: "#0c0e14",
    gridMinor: "#181d2b",
    gridMajor: "#232a3e",
    ink: "#f1f5f9",
    accent: "#22d3ee",
    secondary: "#e879f9",
    tertiary: "#60a5fa",
    highlight: "#fbbf24",
    strokeWidth: 4.0,
    showGrid: false,
    transparent: false,
    effects: {
      sketchiness: 0,
      chromaticAberration: 4.0,
      glow: 0.65,
      grain: 0.12,
      vignette: 0.30,
      scanlines: 0.22,
    },
  },
];

export const UNCONFIGURED_SETTINGS: StudioSettings = {
  setupCompleted: false,
  cliAccounts: [],
  providers: [
    { id: "anthropic", name: "Anthropic", configuredViaEnv: false, apiKeyMask: "" },
    { id: "gemini", name: "Google Gemini", configuredViaEnv: false, apiKeyMask: "" },
    { id: "openai", name: "OpenAI", configuredViaEnv: false, apiKeyMask: "" },
    { id: "openrouter", name: "OpenRouter", configuredViaEnv: false, apiKeyMask: "" },
    {
      id: "ollama",
      name: "Ollama (Local)",
      configuredViaEnv: false,
      apiKeyMask: "",
      baseUrl: "http://127.0.0.1:11434",
    },
  ],
  modelRouting: {
    storyboard: "",
    codegen: "",
    visionQa: "",
    styleDesigner: "",
  },
  spendCapUsd: 2.0,
  retryCap: 3,
  speechEngine: "local_gpu",
  pluginHealth: [],
  planUsage: [],
};

export const INITIAL_SETTINGS: StudioSettings = {
  cliAccounts: [
    {
      id: "claude_cli",
      name: "Claude Code",
      binary: "claude",
      detectedPath: "/home/karan/.local/bin/claude",
      version: "2.1.355",
      enabled: true,
      signedIn: true,
      accountLabel: "Claude Account (CLI)",
      loginCommand: "claude auth login",
      statusCommand: "claude auth status",
      logoutCommand: "claude auth logout",
      quotaSummary: "Plan quota via Claude CLI · $0.00 API",
      models: ["claude-cli/claude-sonnet-4-5", "claude-cli/claude-opus-4-1"],
    },
    {
      id: "antigravity_cli",
      name: "Google Antigravity",
      binary: "agy",
      detectedPath: "/home/karan/.local/bin/agy",
      version: "1.6.3",
      enabled: true,
      signedIn: true,
      accountLabel: "Google Account (Antigravity)",
      loginCommand: "agy login",
      noBrowserLoginCommand: "agy login --no-browser",
      statusCommand: "agy login --status",
      logoutCommand: "agy logout",
      quotaSummary: "Plan quota via agy CLI · agy usage",
      models: [
        "agy/Gemini 4 Neon (High)",
        "agy/Gemini Helium (High)",
        "agy/Gemini 4 Carbon (High)",
        "agy/Gemini 4 Hydrogen (Medium)",
        "agy/Claude Sonnet 5.5 (High)",
        "agy/Claude Opus 5.5 (High)",
      ],
    },
  ],
  providers: [
    { id: "anthropic", name: "Anthropic", configuredViaEnv: true, apiKeyMask: "sk-ant-••••••9f2" },
    { id: "gemini", name: "Google Gemini", configuredViaEnv: true, apiKeyMask: "AIza••••••k4m" },
    { id: "openai", name: "OpenAI", configuredViaEnv: false, apiKeyMask: "" },
    { id: "openrouter", name: "OpenRouter", configuredViaEnv: false, apiKeyMask: "" },
    {
      id: "ollama",
      name: "Ollama (Local)",
      configuredViaEnv: false,
      apiKeyMask: "",
      baseUrl: "http://127.0.0.1:11434",
    },
  ],
  modelRouting: {
    storyboard: "agy/Gemini 4 Neon (High)",
    codegen: "agy/Gemini Helium (High)",
    visionQa: "agy/Gemini 4 Hydrogen (Medium)",
    styleDesigner: "agy/Gemini 4 Hydrogen (Medium)",
  },
  spendCapUsd: 2.0,
  retryCap: 3,
  speechEngine: "local_gpu",
  pluginHealth: [
    {
      id: "skia",
      name: "Skia Animator",
      runtime: "repo .venv · Python 3.14",
      status: "healthy",
      detail: "preview_range + RGBA ready",
    },
    {
      id: "manim",
      name: "Manim CE Plugin",
      runtime: "plugins/renderers/manim · Python 3.12",
      status: "healthy",
      detail: "Text/SVG math ready (no LaTeX)",
    },
    {
      id: "whisperx",
      name: "WhisperX + Kokoro",
      runtime: "plugins/speech · RTX 2070 (8 GB)",
      status: "healthy",
      detail: "0 MiB idle VRAM (exits after job)",
    },
    {
      id: "ffmpeg",
      name: "ffmpeg Encoder",
      runtime: "imageio-ffmpeg bundled",
      status: "healthy",
      detail: "H.264 / ProRes 4444 alpha ready",
    },
  ],
  planUsage: [
    {
      id: "agy_gemini",
      providerId: "antigravity_cli",
      title: "Gemini",
      modelsHint: "Gemini 4 Neon, Carbon, Helium, Hydrogen, Orchestrator",
      mode: "quota",
      buckets: [
        { id: "gemini-5h", label: "5h", window: "5h", remainingPct: 55, resetLabel: "3h 8m" },
        { id: "gemini-weekly", label: "Wk", window: "weekly", remainingPct: 24, resetLabel: "4d 3h" },
      ],
    },
    {
      id: "agy_3p",
      providerId: "antigravity_cli",
      title: "AGY 3P",
      modelsHint: "Claude / GPT models via Antigravity",
      mode: "quota",
      buckets: [
        { id: "3p-5h", label: "5h", window: "5h", remainingPct: 100, resetLabel: "5h 0m" },
        { id: "3p-weekly", label: "Wk", window: "weekly", remainingPct: 100, resetLabel: "7d 0h" },
      ],
    },
    {
      id: "claude_cli",
      providerId: "claude_cli",
      title: "Claude",
      modelsHint: "Claude Sonnet 4.5, Opus 4.1 via CLI",
      mode: "quota",
      authNote: "CLI account (falls back to ANTHROPIC_API_KEY note when API auth is active)",
      buckets: [
        { id: "claude-5h", label: "5h", window: "5h", remainingPct: 78, resetLabel: "2h 40m" },
        { id: "claude-weekly", label: "Wk", window: "weekly", remainingPct: 62, resetLabel: "5d 12h" },
      ],
    },
  ],
};

function buildWordsForBeats(
  entries: Array<{ beatId: string; text: string; start: number; end: number }>,
  dict: PronunciationEntry[],
  startSeq = 1,
): { words: WordToken[]; nextSeq: number } {
  const words: WordToken[] = [];
  let seq = startSeq;
  for (const entry of entries) {
    const tokens = entry.text.trim().split(/\s+/).filter(Boolean);
    const step = (entry.end - entry.start) / Math.max(1, tokens.length);
    tokens.forEach((raw, idx) => {
      words.push({
        id: `w_${String(seq++).padStart(3, "0")}`,
        beatId: entry.beatId,
        displayText: raw,
        spokenText: normalizeMathSpeech(raw, dict),
        start: +(entry.start + idx * step).toFixed(2),
        end: +(entry.start + (idx + 1) * step).toFixed(2),
        confidence: raw.includes("∠") || raw.includes("°") ? 0.94 : 0.98,
      });
    });
  }
  return { words, nextSeq: seq };
}

export const INITIAL_TH1_MARKUP: MarkupBundle = {
  strokes: [
    { tool: "circle", color: "#f06d68", x1: 0.35, y1: 0.56, x2: 0.43, y2: 0.68 },
    { tool: "arrow", color: "#fbbf24", x1: 0.43, y1: 0.61, x2: 0.51, y2: 0.58 },
  ],
  callouts: [{ x: 0.51, y: 0.52, text: "Slide 3x here", color: "#fbbf24" }],
};

const q16Dict: PronunciationEntry[] = [
  { symbol: "∠BAC", spoken: "angle B A C" },
  { symbol: "∠ABC", spoken: "angle A B C" },
  { symbol: "∠ACB", spoken: "angle A C B" },
  { symbol: "△ABC", spoken: "triangle A B C" },
  { symbol: "90°", spoken: "90 degrees" },
  { symbol: "180°", spoken: "180 degrees" },
  { symbol: "2x", spoken: "2 x" },
  { symbol: "3x", spoken: "3 x" },
  { symbol: "5x", spoken: "5 x" },
];

const q16Built = buildWordsForBeats(
  [
    { beatId: "b1", text: "Here we have △ABC inscribed in a circle.", start: 0.0, end: 3.0 },
    { beatId: "b2", text: "If ∠BAC is 2x and ∠ABC is 3x, what is the value of x?", start: 3.8, end: 7.6 },
    { beatId: "b3", text: "Since AB passes through O, it's a diameter, so ∠ACB is 90°.", start: 8.2, end: 14.0 },
    { beatId: "b4", text: "Angles in a triangle add to 180°, so 2x + 3x + 90 = 180, so 5x = 90, giving x = 18.", start: 14.6, end: 23.4 },
    { beatId: "b5", text: "Watch out: only assume 90° when the chord actually passes through center O.", start: 24.0, end: 28.4 },
    { beatId: "b6", text: "Always verify the diameter first, then sum the angles to 180°.", start: 29.0, end: 32.8 },
  ],
  q16Dict,
  1,
);

// Helper to lookup word id by beatId and index
const bwId = (words: WordToken[], beatId: string, idx: number, fallback: string) => {
  const list = words.filter((w) => w.beatId === beatId);
  return list[Math.min(idx, Math.max(0, list.length - 1))]?.id ?? fallback;
};
const bwText = (words: WordToken[], id: string) =>
  words.find((w) => w.id === id)?.displayText ?? "";

const q16c = {
  c1_1s: bwId(q16Built.words, "b1", 0, "w_001"),
  c1_1e: bwId(q16Built.words, "b1", 3, "w_004"),
  c1_2s: bwId(q16Built.words, "b1", 4, "w_005"),
  c1_2e: bwId(q16Built.words, "b1", 7, "w_008"),
  c2_1s: bwId(q16Built.words, "b2", 1, "w_010"),
  c2_1e: bwId(q16Built.words, "b2", 3, "w_012"),
  c2_2s: bwId(q16Built.words, "b2", 5, "w_014"),
  c2_2e: bwId(q16Built.words, "b2", 7, "w_016"),
  c2_3s: bwId(q16Built.words, "b2", 11, "w_020"),
  c2_3e: bwId(q16Built.words, "b2", 13, "w_022"),
  c3_1s: bwId(q16Built.words, "b3", 1, "w_024"),
  c3_1e: bwId(q16Built.words, "b3", 4, "w_027"),
  c3_2s: bwId(q16Built.words, "b3", 6, "w_029"),
  c3_2e: bwId(q16Built.words, "b3", 7, "w_030"),
  c3_3s: bwId(q16Built.words, "b3", 9, "w_032"),
  c3_3e: bwId(q16Built.words, "b3", 11, "w_034"),
  c4_1s: bwId(q16Built.words, "b4", 7, "w_042"),
  c4_1e: bwId(q16Built.words, "b4", 13, "w_048"),
  c4_2s: bwId(q16Built.words, "b4", 15, "w_050"),
  c4_2e: bwId(q16Built.words, "b4", 17, "w_052"),
  c4_3s: bwId(q16Built.words, "b4", 19, "w_054"),
  c4_3e: bwId(q16Built.words, "b4", 21, "w_056"),
  c5_1s: bwId(q16Built.words, "b5", 0, "w_057"),
  c5_1e: bwId(q16Built.words, "b5", 4, "w_061"),
  c6_1s: bwId(q16Built.words, "b6", 0, "w_069"),
  c6_1e: bwId(q16Built.words, "b6", 4, "w_073"),
};

const altDict: PronunciationEntry[] = [
  { symbol: "∠TPQ", spoken: "angle T P Q" },
  { symbol: "2x", spoken: "2 x" },
];

const altBuilt = buildWordsForBeats(
  [
    { beatId: "a1", text: "A tangent touches the circle at point P, creating ∠TPQ.", start: 0.0, end: 4.1 },
    { beatId: "a2", text: "By the alternate segment theorem, that angle equals the opposite interior angle.", start: 4.7, end: 9.8 },
  ],
  altDict,
  1,
);

export const INITIAL_PROJECTS: Project[] = [
  {
    id: "proj_q16",
    slug: "question-16-semicircle",
    title: "Question 16",
    subtitle: "Angle in a Semicircle",
    topic: "GCSE Circle Theorems",
    lesson: "Angle in a Semicircle",
    kind: "question",
    ideaPrompt:
      "Explain how to find x in this circle theorem question: triangle ABC is inscribed in a circle with diameter AB through center O, ∠BAC = 2x, and ∠ABC = 3x.",
    referenceAssets: [
      { id: "asset_q16", name: "gcse_q16_diagram.svg", kind: "svg" },
    ],
    aspect: "16:9",
    styleKitId: "warm-graph-paper",
    chapters: [
      { id: "ch1", num: "01", title: "Problem Setup & Proof", rendererId: "skia" },
      { id: "ch2", num: "02", title: "Exam Recap & Shortcut", rendererId: "manim" },
    ],
    beats: [
      {
        id: "b1",
        chapterId: "ch1",
        num: "01",
        title: "Intro",
        text: "Here we have △ABC inscribed in a circle.",
        voiceSource: "tts",
        activeTakeId: "take_b1_tts",
        takes: [{ id: "take_b1_tts", label: "Kokoro TTS", source: "tts", durationSec: 3.0, lufs: -16.0, createdAt: "12:14" }],
        pauseAfter: { kind: "synthetic", durationSec: 0.8, trimOffsetSec: 0.0 },
        keep: "New canvas",
        handoffMode: "Keep canvas",
        renderStale: false,
        approved: true,
        startFrom: { mode: "blank" },
        sceneKind: "q16_b1",
      },
      {
        id: "b2",
        chapterId: "ch1",
        num: "02",
        title: "Problem",
        text: "If ∠BAC is 2x and ∠ABC is 3x, what is the value of x?",
        voiceSource: "tts",
        activeTakeId: "take_b2_tts",
        takes: [{ id: "take_b2_tts", label: "Kokoro TTS", source: "tts", durationSec: 3.8, lufs: -16.0, createdAt: "12:14" }],
        pauseAfter: { kind: "synthetic", durationSec: 0.6, trimOffsetSec: 0.0 },
        keep: "circle O, △ABC, 2x, 3x",
        handoffMode: "Dim bg 15%",
        renderStale: false,
        approved: true,
        startFrom: { mode: "continue", fromBeatId: "b1" },
        sceneKind: "q16_b2",
      },
      {
        id: "b3",
        chapterId: "ch1",
        num: "03",
        title: "Semicircle",
        text: "Since AB passes through O, it's a diameter, so ∠ACB is 90°.",
        voiceSource: "voice",
        activeTakeId: "take_b3_v1",
        takes: [
          { id: "take_b3_tts", label: "Kokoro TTS", source: "tts", durationSec: 5.5, lufs: -16.0, createdAt: "12:14" },
          { id: "take_b3_v1", label: "Take 1", source: "voice", durationSec: 5.8, lufs: -16.1, createdAt: "12:28" },
        ],
        pauseAfter: { kind: "natural", durationSec: 0.6, trimOffsetSec: 0.0 },
        keep: "circle O, △ABC, 2x, 3x, 90°",
        handoffMode: "Morph focus",
        renderStale: false,
        approved: true,
        startFrom: { mode: "continue", fromBeatId: "b2" },
        sceneKind: "q16_b3",
      },
      {
        id: "b4",
        chapterId: "ch1",
        num: "04",
        title: "Solve",
        text: "Angles in a triangle add to 180°, so 2x + 3x + 90 = 180, so 5x = 90, giving x = 18.",
        voiceSource: "tts",
        activeTakeId: "take_b4_tts",
        takes: [{ id: "take_b4_tts", label: "Kokoro TTS", source: "tts", durationSec: 8.8, lufs: -16.0, createdAt: "12:14" }],
        pauseAfter: { kind: "synthetic", durationSec: 0.6, trimOffsetSec: 0.0 },
        keep: "Full proof frame",
        handoffMode: "Clean cut",
        renderStale: false,
        approved: true,
        startFrom: { mode: "continue", fromBeatId: "b3" },
        sceneKind: "q16_b4",
      },
      {
        id: "b5",
        chapterId: "ch2",
        num: "05",
        title: "Common Trap",
        text: "Watch out: only assume 90° when the chord actually passes through center O.",
        voiceSource: "tts",
        activeTakeId: "take_b5_tts",
        takes: [{ id: "take_b5_tts", label: "Kokoro TTS", source: "tts", durationSec: 4.4, lufs: -16.0, createdAt: "12:31" }],
        pauseAfter: { kind: "synthetic", durationSec: 0.6, trimOffsetSec: 0.0 },
        keep: "Non-diameter warning",
        handoffMode: "Morph focus",
        renderStale: true,
        approved: false,
        startFrom: { mode: "blank" },
        sceneKind: "q16_b5",
      },
      {
        id: "b6",
        chapterId: "ch2",
        num: "06",
        title: "Quick Check",
        text: "Always verify the diameter first, then sum the angles to 180°.",
        voiceSource: "tts",
        activeTakeId: "take_b6_tts",
        takes: [{ id: "take_b6_tts", label: "Kokoro TTS", source: "tts", durationSec: 3.8, lufs: -16.0, createdAt: "12:31" }],
        pauseAfter: { kind: "synthetic", durationSec: 0.4, trimOffsetSec: 0.0 },
        keep: "Checklist card",
        handoffMode: "Clean cut",
        renderStale: false,
        approved: true,
        startFrom: { mode: "continue", fromBeatId: "b5" },
        sceneKind: "q16_b6",
      },
    ],
    words: q16Built.words,
    cues: [
      {
        id: "c1_1",
        beatId: "b1",
        anchor: { kind: "word_span", startWordId: q16c.c1_1s, endWordId: q16c.c1_1e, fallbackStartText: bwText(q16Built.words, q16c.c1_1s), fallbackEndText: bwText(q16Built.words, q16c.c1_1e) },
        bindingStatus: "bound",
        color: "gold",
        action: "Create(circle, △ABC)",
        desc: "Draw base geometry on opening line.",
        highlightKey: "circle",
      },
      {
        id: "c1_2",
        beatId: "b1",
        anchor: { kind: "word_span", startWordId: q16c.c1_2s, endWordId: q16c.c1_2e, fallbackStartText: bwText(q16Built.words, q16c.c1_2s), fallbackEndText: bwText(q16Built.words, q16c.c1_2e) },
        bindingStatus: "bound",
        color: "blue",
        action: "Indicate(△ABC → circle)",
        desc: "Trace triangle then circumference.",
        highlightKey: "tri",
      },
      {
        id: "c1_p",
        beatId: "b1",
        anchor: { kind: "pause_after", beatId: "b1" },
        bindingStatus: "bound",
        color: "pause",
        action: "FadeIn(title_tag)",
        desc: "Pause cue between beats.",
        highlightKey: "circle",
      },
      {
        id: "c2_1",
        beatId: "b2",
        anchor: { kind: "word_span", startWordId: q16c.c2_1s, endWordId: q16c.c2_1e, fallbackStartText: bwText(q16Built.words, q16c.c2_1s), fallbackEndText: bwText(q16Built.words, q16c.c2_1e) },
        bindingStatus: "bound",
        color: "coral",
        action: "GrowFromPoint(BAC_sector, A) + Write(2x)",
        desc: "Grow coral 2x sector.",
        highlightKey: "2x",
      },
      {
        id: "c2_2",
        beatId: "b2",
        anchor: { kind: "word_span", startWordId: q16c.c2_2s, endWordId: q16c.c2_2e, fallbackStartText: bwText(q16Built.words, q16c.c2_2s), fallbackEndText: bwText(q16Built.words, q16c.c2_2e) },
        bindingStatus: "bound",
        color: "emerald",
        action: "GrowFromPoint(ABC_sector, B) + Write(3x)",
        desc: "Grow emerald 3x sector.",
        highlightKey: "3x",
      },
      {
        id: "c2_3",
        beatId: "b2",
        anchor: { kind: "word_span", startWordId: q16c.c2_3s, endWordId: q16c.c2_3e, fallbackStartText: bwText(q16Built.words, q16c.c2_3s), fallbackEndText: bwText(q16Built.words, q16c.c2_3e) },
        bindingStatus: "bound",
        color: "gold",
        action: "FadeIn(question_box)",
        desc: "Reveal prompt card.",
        highlightKey: "card",
      },
      {
        id: "c3_1",
        beatId: "b3",
        anchor: { kind: "word_span", startWordId: q16c.c3_1s, endWordId: q16c.c3_1e, fallbackStartText: bwText(q16Built.words, q16c.c3_1s), fallbackEndText: bwText(q16Built.words, q16c.c3_1e) },
        bindingStatus: "bound",
        color: "gold",
        action: "Indicate(AB_line, O_dot)",
        desc: "Pulse diameter AB through center O.",
        highlightKey: "ab",
      },
      {
        id: "c3_2",
        beatId: "b3",
        anchor: { kind: "word_span", startWordId: q16c.c3_2s, endWordId: q16c.c3_2e, fallbackStartText: bwText(q16Built.words, q16c.c3_2s), fallbackEndText: bwText(q16Built.words, q16c.c3_2e) },
        bindingStatus: "bound",
        color: "blue",
        action: "FadeIn(semicircle_fill)",
        desc: "Tint lower semicircle.",
        highlightKey: "semi",
      },
      {
        id: "c3_3",
        beatId: "b3",
        anchor: { kind: "word_span", startWordId: q16c.c3_3s, endWordId: q16c.c3_3e, fallbackStartText: bwText(q16Built.words, q16c.c3_3s), fallbackEndText: bwText(q16Built.words, q16c.c3_3e) },
        bindingStatus: "bound",
        color: "blue",
        action: "Create(ACB_right_angle)",
        desc: "Snap 90° square at C.",
        highlightKey: "90",
      },
      {
        id: "c4_1",
        beatId: "b4",
        anchor: { kind: "word_span", startWordId: q16c.c4_1s, endWordId: q16c.c4_1e, fallbackStartText: bwText(q16Built.words, q16c.c4_1s), fallbackEndText: bwText(q16Built.words, q16c.c4_1e) },
        bindingStatus: "bound",
        color: "purple",
        action: "Write(2x + 3x + 90 = 180)",
        desc: "Color-matched equation.",
        highlightKey: "eq",
      },
      {
        id: "c4_2",
        beatId: "b4",
        anchor: { kind: "word_span", startWordId: q16c.c4_2s, endWordId: q16c.c4_2e, fallbackStartText: bwText(q16Built.words, q16c.c4_2s), fallbackEndText: bwText(q16Built.words, q16c.c4_2e) },
        bindingStatus: "bound",
        color: "blue",
        action: "Transform(eq1 → 5x = 90)",
        desc: "Simplify like terms.",
        highlightKey: "eq",
      },
      {
        id: "c4_3",
        beatId: "b4",
        anchor: { kind: "word_span", startWordId: q16c.c4_3s, endWordId: q16c.c4_3e, fallbackStartText: bwText(q16Built.words, q16c.c4_3s), fallbackEndText: bwText(q16Built.words, q16c.c4_3e) },
        bindingStatus: "bound",
        color: "emerald",
        action: "FadeIn(answer_box) + Write(x=18)",
        desc: "Reveal final answer.",
        highlightKey: "ans",
      },
      {
        id: "c5_1",
        beatId: "b5",
        anchor: { kind: "word_span", startWordId: q16c.c5_1s, endWordId: q16c.c5_1e, fallbackStartText: bwText(q16Built.words, q16c.c5_1s), fallbackEndText: bwText(q16Built.words, q16c.c5_1e) },
        bindingStatus: "bound",
        color: "coral",
        action: "Indicate(off_center_chord)",
        desc: "Contrast non-diameter chord in red (Manim).",
        highlightKey: "chord",
      },
      {
        id: "c6_1",
        beatId: "b6",
        anchor: { kind: "word_span", startWordId: q16c.c6_1s, endWordId: q16c.c6_1e, fallbackStartText: bwText(q16Built.words, q16c.c6_1s), fallbackEndText: bwText(q16Built.words, q16c.c6_1e) },
        bindingStatus: "bound",
        color: "emerald",
        action: "FadeIn(recap_checklist)",
        desc: "Check off diameter → 90° → sum 180°.",
        highlightKey: "ans",
      },
    ],
    threads: [
      {
        id: "th1",
        num: 1,
        beatId: "b2",
        cueId: "c2_1",
        frameTimeSec: 4.1,
        anchorLabel: '"∠BAC" → "2x"',
        attachSummary: "2 strokes + 1 callout",
        dismissed: false,
        markup: {
          strokes: [
            { tool: "circle", color: "#f06d68", x1: 0.35, y1: 0.56, x2: 0.43, y2: 0.68 },
            { tool: "arrow", color: "#fbbf24", x1: 0.43, y1: 0.61, x2: 0.51, y2: 0.58 },
          ],
          callouts: [{ x: 0.51, y: 0.52, text: "Slide 3x here", color: "#fbbf24" }],
        },
        messages: [
          { role: "user", text: "Slide 3x slightly right away from chord BC along the arrow.", timestamp: "12:21" },
          { role: "llm", text: "Applied ABC_3x offset_dist 0.44 → 0.62 (Skia 0.41s · QA PASS).", timestamp: "12:21" },
        ],
      },
      {
        id: "th2",
        num: 2,
        beatId: "b2",
        cueId: "c2_3",
        frameTimeSec: 6.9,
        anchorLabel: '"value" → "x?"',
        attachSummary: "1 circle + 1 callout",
        dismissed: false,
        markup: {
          strokes: [{ tool: "circle", color: "#fbbf24", x1: 0.51, y1: 0.18, x2: 0.94, y2: 0.31 }],
          callouts: [{ x: 0.58, y: 0.14, text: "Gold accent bar", color: "#fbbf24" }],
        },
        messages: [
          { role: "user", text: "Give the question card a subtle gold accent bar on the left.", timestamp: "12:24" },
          { role: "llm", text: "Applied question_box.accent = GOLD (Skia 0.38s · QA PASS).", timestamp: "12:24" },
        ],
      },
      {
        id: "th3",
        num: 3,
        beatId: "b1",
        cueId: "c1_2",
        frameTimeSec: 1.8,
        anchorLabel: '"inscribed" → "circle."',
        attachSummary: "1 circle + 1 callout",
        dismissed: true,
        markup: {
          strokes: [{ tool: "circle", color: "#60a5fa", x1: 0.08, y1: 0.18, x2: 0.47, y2: 0.86 }],
          callouts: [{ x: 0.36, y: 0.15, text: "Pulse gold", color: "#60a5fa" }],
        },
        messages: [
          { role: "user", text: "Pulse circumference in warm gold right after triangle highlight.", timestamp: "12:18" },
          { role: "llm", text: "Added Indicate(circle, GOLD) chained after triangle pulse.", timestamp: "12:18" },
        ],
      },
    ],
    actions: [
      {
        id: "act3",
        threadId: "th2",
        threadNum: 2,
        beatId: "b2",
        title: "Gold accent bar on question card",
        diff: "question_box.accent: INK → GOLD",
        reverted: false,
        timestamp: "12:24",
        effectKey: "goldAccent",
      },
      {
        id: "act2",
        threadId: "th1",
        threadNum: 1,
        beatId: "b2",
        title: "Nudge 3x label clear of chord BC",
        diff: "ABC_3x.offset_dist: 0.44 → 0.62",
        reverted: false,
        timestamp: "12:21",
        effectKey: "nudge3x",
      },
      {
        id: "act1",
        threadId: "th3",
        threadNum: 3,
        beatId: "b1",
        title: "Gold circumference pulse cue",
        diff: "+ self.play(Indicate(circle, GOLD))",
        reverted: false,
        timestamp: "12:18",
        effectKey: "pulseCircle",
      },
    ],
    visualEffects: {
      nudge3x: true,
      goldAccent: true,
      pulseCircle: true,
    },
    pronunciationDict: q16Dict,
    spendUsd: 0.14,
    updatedAt: "2 mins ago",
    nextThreadNum: 4,
    nextWordSeq: q16Built.nextSeq,
  },
  {
    id: "proj_alt",
    slug: "alternate-segment-theorem",
    title: "Alternate Segment",
    subtitle: "Tangent & Chord Proof",
    topic: "GCSE Circle Theorems",
    lesson: "Alternate Segment Theorem",
    kind: "lesson",
    ideaPrompt:
      "Visually prove the alternate segment theorem: the angle between a tangent and a chord equals the angle in the alternate segment.",
    referenceAssets: [],
    aspect: "16:9",
    styleKitId: "classic-dark-math",
    chapters: [{ id: "ch_alt_1", num: "01", title: "Visual Proof", rendererId: "skia" }],
    beats: [
      {
        id: "a1",
        chapterId: "ch_alt_1",
        num: "01",
        title: "Tangent Setup",
        text: "A tangent touches the circle at point P, creating ∠TPQ.",
        voiceSource: "tts",
        activeTakeId: "take_a1_tts",
        takes: [{ id: "take_a1_tts", label: "Kokoro TTS", source: "tts", durationSec: 4.1, lufs: -16.0, createdAt: "Yesterday" }],
        pauseAfter: { kind: "synthetic", durationSec: 0.6, trimOffsetSec: 0.0 },
        keep: "circle O, tangent T, chord PQ",
        handoffMode: "Keep canvas",
        renderStale: false,
        approved: true,
        startFrom: { mode: "blank" },
        sceneKind: "alt_b1",
      },
      {
        id: "a2",
        chapterId: "ch_alt_1",
        num: "02",
        title: "Equal Angles",
        text: "By the alternate segment theorem, that angle equals the opposite interior angle.",
        voiceSource: "tts",
        activeTakeId: "take_a2_tts",
        takes: [{ id: "take_a2_tts", label: "Kokoro TTS", source: "tts", durationSec: 5.1, lufs: -16.0, createdAt: "Yesterday" }],
        pauseAfter: { kind: "synthetic", durationSec: 0.5, trimOffsetSec: 0.0 },
        keep: "Matching angle arcs",
        handoffMode: "Clean cut",
        renderStale: false,
        approved: true,
        startFrom: { mode: "continue", fromBeatId: "a1" },
        sceneKind: "alt_b2",
      },
    ],
    words: altBuilt.words,
    cues: [
      {
        id: "ac1",
        beatId: "a1",
        anchor: {
          kind: "word_span",
          startWordId: bwId(altBuilt.words, "a1", 0, "w_001"),
          endWordId: bwId(altBuilt.words, "a1", 3, "w_004"),
          fallbackStartText: "A",
          fallbackEndText: "the",
        },
        bindingStatus: "bound",
        color: "gold",
        action: "Create(circle, tangent_line)",
        desc: "Draw tangent at point P.",
        highlightKey: "tangent",
      },
      {
        id: "ac2",
        beatId: "a2",
        anchor: {
          kind: "word_span",
          startWordId: bwId(altBuilt.words, "a2", 2, "w_012"),
          endWordId: bwId(altBuilt.words, "a2", 6, "w_016"),
          fallbackStartText: "alternate",
          fallbackEndText: "angle",
        },
        bindingStatus: "bound",
        color: "emerald",
        action: "TransformFromCopy(arc_TPQ → arc_PRQ)",
        desc: "Morph matching angle arc into alternate segment.",
        highlightKey: "eq",
      },
    ],
    threads: [],
    actions: [],
    visualEffects: { nudge3x: true, goldAccent: true, pulseCircle: false },
    pronunciationDict: altDict,
    spendUsd: 0.09,
    updatedAt: "Yesterday",
    nextThreadNum: 1,
    nextWordSeq: altBuilt.nextSeq,
  },
];
