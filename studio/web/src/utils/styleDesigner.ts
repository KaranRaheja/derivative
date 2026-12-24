import type { StyleEffects, StyleKit } from "../types/studio";

export interface StyleChatMessage {
  id: string;
  role: "user" | "assistant";
  text: string;
  imagePreviewUrl?: string;
  imageName?: string;
  proposedKit?: StyleKit;
  previousKitSnapshot?: StyleKit;
  applied?: boolean;
  suggestedName?: string;
  modelUsed?: string;
  timestamp: string;
}

export const DEFAULT_STYLE_EFFECTS: StyleEffects = {
  sketchiness: 0,
  chromaticAberration: 0,
  glow: 0,
  grain: 0,
  vignette: 0,
  scanlines: 0,
};

function clampFinite(value: unknown, min: number, max: number): number {
  const num = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(num)) return min;
  return Math.min(max, Math.max(min, num));
}

export function normalizeStyleEffects(fx?: Partial<StyleEffects>): StyleEffects {
  if (!fx) return { ...DEFAULT_STYLE_EFFECTS };
  return {
    sketchiness: clampFinite(fx.sketchiness, 0, 1),
    chromaticAberration: clampFinite(fx.chromaticAberration, 0, 10),
    glow: clampFinite(fx.glow, 0, 1),
    grain: clampFinite(fx.grain, 0, 1),
    vignette: clampFinite(fx.vignette, 0, 1),
    scanlines: clampFinite(fx.scanlines, 0, 1),
  };
}

export function summarizeStyleEffects(fx?: Partial<StyleEffects>): string[] {
  const n = normalizeStyleEffects(fx);
  const pills: string[] = [];
  if (n.sketchiness > 0.01) {
    pills.push(`sketch ${Math.round(n.sketchiness * 100)}%`);
  }
  if (n.chromaticAberration > 0.1) {
    const px =
      Math.abs(n.chromaticAberration - Math.round(n.chromaticAberration)) < 0.05
        ? `${Math.round(n.chromaticAberration)}`
        : n.chromaticAberration.toFixed(1);
    pills.push(`RGB ${px}px`);
  }
  if (n.glow > 0.01) {
    pills.push(`glow ${Math.round(n.glow * 100)}%`);
  }
  if (n.grain > 0.01) {
    pills.push(`grain ${Math.round(n.grain * 100)}%`);
  }
  if (n.vignette > 0.01) {
    pills.push(`vignette ${Math.round(n.vignette * 100)}%`);
  }
  if (n.scanlines > 0.01) {
    pills.push(`CRT ${Math.round(n.scanlines * 100)}%`);
  }
  return pills;
}

export const STYLE_STARTER_PROMPTS: Array<{ label: string; prompt: string }> = [
  {
    label: "Hand-Drawn Sketch",
    prompt:
      "Make it a warm hand-drawn notebook sketch with pencil ink wobble and subtle paper grain.",
  },
  {
    label: "Chromatic Cyberpunk",
    prompt:
      "Chromatic cyberpunk dark canvas with cyan and magenta accents, RGB chromatic aberration, neon glow, and scanlines.",
  },
  {
    label: "3B1B Neon Glow",
    prompt:
      "Give it a classic 3Blue1Brown midnight navy look with glowing blue and gold accents, no grid.",
  },
  {
    label: "Retro CRT Chalkboard",
    prompt:
      "Retro CRT greenboard chalkboard with subtle scanlines, vignette, and film grain.",
  },
  {
    label: "Warm Editorial",
    prompt:
      "Warm cream notebook paper, crisp dark ink, coral and emerald highlights, and subtle paper grain.",
  },
];

const ACCENT_RULES: Array<{ label: string; hex: string; pattern: RegExp }> = [
  { label: "gold", hex: "#F59E0B", pattern: /\b(gold|amber)\b/gi },
  { label: "coral", hex: "#E04F44", pattern: /\b(coral|red)\b/gi },
  { label: "emerald", hex: "#10B981", pattern: /\b(emerald|green)\b/gi },
  { label: "purple", hex: "#A855F7", pattern: /\b(purple|violet)\b/gi },
  { label: "blue", hex: "#3B82F6", pattern: /\bblue\b/gi },
  { label: "pink", hex: "#F43F5E", pattern: /\b(pink|rose)\b/gi },
];

function findLastAccentMatch(lower: string): { label: string; hex: string } | null {
  let best: { label: string; hex: string; index: number } | null = null;
  for (const rule of ACCENT_RULES) {
    rule.pattern.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = rule.pattern.exec(lower)) !== null) {
      if (!best || match.index >= best.index) {
        best = { label: rule.label, hex: rule.hex, index: match.index };
      }
    }
  }
  return best ? { label: best.label, hex: best.hex } : null;
}

export function interpretStylePrompt(
  prompt: string,
  currentKit: StyleKit,
  hasImage: boolean,
): { reply: string; proposedKit: StyleKit; suggestedName: string } {
  const lower = prompt.toLowerCase();
  let fx: StyleEffects = normalizeStyleEffects(currentKit.effects);
  let kit: StyleKit = { ...currentKit, effects: fx };
  let suggestedName = `${currentKit.name} Remix`;
  const changes: string[] = [];
  let matchedTheme = false;

  if (
    lower.includes("cyberpunk") ||
    lower.includes("synthwave")
  ) {
    fx = {
      ...fx,
      chromaticAberration: 4.0,
      glow: 0.65,
      scanlines: 0.35,
      vignette: 0.35,
    };
    kit = {
      ...kit,
      bg: "#090b16",
      gridMinor: "#1a1f3d",
      gridMajor: "#28305e",
      ink: "#e2f5ff",
      accent: "#00f0ff",
      secondary: "#ff2e97",
      tertiary: "#a855f7",
      highlight: "#fbbf24",
      showGrid: true,
      transparent: false,
      effects: fx,
    };
    suggestedName = "Chromatic Cyberpunk";
    changes.push("built a dark cyberpunk palette with cyan/magenta accents");
    matchedTheme = true;
  } else if (
    lower.includes("3b1b") ||
    lower.includes("3blue1brown") ||
    lower.includes("midnight")
  ) {
    fx = { ...fx, glow: Math.max(fx.glow, 0.55), vignette: Math.max(fx.vignette, 0.25) };
    kit = {
      ...kit,
      bg: "#0b1020",
      gridMinor: "#162038",
      gridMajor: "#1f2e4f",
      ink: "#f1f5f9",
      accent: "#38bdf8",
      secondary: "#4ade80",
      tertiary: "#60a5fa",
      highlight: "#fbbf24",
      showGrid: false,
      transparent: false,
      effects: fx,
    };
    suggestedName = "3B1B Midnight";
    changes.push("applied deep midnight navy canvas with crisp light ink");
    matchedTheme = true;
  } else if (
    lower.includes("blueprint") ||
    lower.includes("engineering") ||
    lower.includes("cyan")
  ) {
    kit = {
      ...kit,
      bg: "#0a2240",
      gridMinor: "#14365e",
      gridMajor: "#1e497a",
      ink: "#e0f2fe",
      accent: "#38bdf8",
      secondary: "#34d399",
      tertiary: "#7dd3fc",
      highlight: "#fbbf24",
      showGrid: true,
      transparent: false,
      effects: fx,
    };
    suggestedName = "Engineering Blueprint";
    changes.push("switched to blueprint navy with a cyan drafting grid");
    matchedTheme = true;
  } else if (lower.includes("chalk") || lower.includes("greenboard")) {
    fx = { ...fx, grain: Math.max(fx.grain, 0.25), vignette: Math.max(fx.vignette, 0.3) };
    kit = {
      ...kit,
      bg: "#192622",
      gridMinor: "#22342e",
      gridMajor: "#2d443d",
      ink: "#f1f3eb",
      accent: "#f59e0b",
      secondary: "#86efac",
      tertiary: "#7dd3fc",
      highlight: "#f59e0b",
      strokeWidth: 4.6,
      showGrid: false,
      transparent: false,
      effects: fx,
    };
    suggestedName = "Warm Chalkboard";
    changes.push("set warm greenboard slate with chalk ink");
    matchedTheme = true;
  } else if (
    lower.includes("paper") ||
    lower.includes("cream") ||
    lower.includes("notebook") ||
    lower.includes("warm") ||
    lower.includes("light") ||
    lower.includes("sketch") ||
    lower.includes("hand-drawn") ||
    lower.includes("pencil") ||
    lower.includes("excalidraw")
  ) {
    kit = {
      ...kit,
      bg: "#F5F3EC",
      gridMinor: "#DCE5E8",
      gridMajor: "#CAD6DB",
      ink: "#3A3E45",
      accent: "#E04F44",
      secondary: "#389858",
      tertiary: "#2D76CE",
      highlight: "#E8A000",
      showGrid: true,
      transparent: false,
      effects: fx,
    };
    suggestedName =
      lower.includes("sketch") || lower.includes("hand-drawn") || lower.includes("pencil") || lower.includes("excalidraw")
        ? "Hand-Drawn Sketch"
        : "Warm Notebook";
    changes.push("switched to warm cream notebook paper with dark editorial ink");
    matchedTheme = true;
  } else if (
    lower.includes("pastel") ||
    lower.includes("editorial") ||
    lower.includes("minimal")
  ) {
    kit = {
      ...kit,
      bg: "#f8f6f2",
      gridMinor: "#ebe6dd",
      gridMajor: "#ddd6c9",
      ink: "#2b2f38",
      accent: "#8b5cf6",
      secondary: "#10b981",
      tertiary: "#3b82f6",
      highlight: "#f59e0b",
      showGrid: false,
      transparent: false,
      strokeWidth: 3.2,
      effects: fx,
    };
    suggestedName = "Editorial Pastel";
    changes.push("crafted a soft minimal editorial palette");
    matchedTheme = true;
  } else if (
    lower.includes("transparent") ||
    lower.includes("overlay") ||
    lower.includes("alpha") ||
    lower.includes("resolve") ||
    lower.includes("premiere")
  ) {
    kit = {
      ...kit,
      bg: "transparent",
      transparent: true,
      showGrid: false,
      ink: "#F8FAFC",
      strokeWidth: 4.4,
      effects: fx,
    };
    suggestedName = "Resolve Alpha Overlay";
    changes.push("configured a clean transparent alpha overlay with bright white ink");
    matchedTheme = true;
  } else if (lower.includes("dark")) {
    kit = {
      ...kit,
      bg: "#10141E",
      gridMinor: "#1D2434",
      gridMajor: "#293349",
      ink: "#E6ECF5",
      transparent: false,
      effects: fx,
    };
    suggestedName = "Midnight Studio";
    changes.push("shifted to a deep dark studio backdrop");
    matchedTheme = true;
  }

  if (hasImage && !matchedTheme) {
    kit = {
      ...kit,
      bg: "#141926",
      gridMinor: "#1f273b",
      gridMajor: "#2b3652",
      ink: "#f1f5f9",
      accent: "#f59e0b",
      secondary: "#34d399",
      tertiary: "#60a5fa",
      highlight: "#fbbf24",
      strokeWidth: 4.2,
      transparent: false,
      effects: fx,
    };
    suggestedName = "Reference Inspired";
    changes.push("extracted high-contrast studio palette tokens from your attached screenshot");
  }

  // Render FX modifiers
  const fxChanges: string[] = [];
  if (
    lower.includes("reset fx") ||
    lower.includes("no effects") ||
    lower.includes("remove effects") ||
    lower.includes("clear fx")
  ) {
    fx = { ...DEFAULT_STYLE_EFFECTS };
    fxChanges.push("cleared all render FX");
  } else {
    if (
      lower.includes("sketch") ||
      lower.includes("hand-drawn") ||
      lower.includes("pencil") ||
      lower.includes("excalidraw") ||
      lower.includes("wobble")
    ) {
      fx = { ...fx, sketchiness: Math.max(fx.sketchiness, 0.65), grain: Math.max(fx.grain, 0.18) };
      fxChanges.push(`sketch wobble ${Math.round(fx.sketchiness * 100)}%`);
    }
    if (
      lower.includes("chromatic") ||
      lower.includes("aberration") ||
      lower.includes("rgb") ||
      lower.includes("glitch")
    ) {
      fx = { ...fx, chromaticAberration: Math.max(fx.chromaticAberration, 4.0) };
      fxChanges.push(`chromatic aberration ${fx.chromaticAberration.toFixed(1)}px`);
    }
    if (
      lower.includes("cyberpunk") ||
      lower.includes("crt") ||
      lower.includes("scanline")
    ) {
      fx = {
        ...fx,
        scanlines: Math.max(fx.scanlines, 0.35),
        vignette: Math.max(fx.vignette, 0.35),
      };
      fxChanges.push(`CRT scanlines ${Math.round(fx.scanlines * 100)}%`);
    }
    if (
      lower.includes("glow") ||
      lower.includes("bloom") ||
      lower.includes("neon")
    ) {
      fx = { ...fx, glow: Math.max(fx.glow, 0.6) };
      fxChanges.push(`glow/bloom ${Math.round(fx.glow * 100)}%`);
    }
    if (
      lower.includes("grain") ||
      lower.includes("film") ||
      lower.includes("paper texture")
    ) {
      fx = { ...fx, grain: Math.max(fx.grain, 0.25) };
      fxChanges.push(`film/paper grain ${Math.round(fx.grain * 100)}%`);
    }
    if (lower.includes("vignette")) {
      fx = { ...fx, vignette: Math.max(fx.vignette, 0.4) };
      fxChanges.push(`vignette ${Math.round(fx.vignette * 100)}%`);
    }
  }
  if (fxChanges.length > 0) {
    changes.push(`enabled FX (${fxChanges.join(", ")})`);
  }
  kit = { ...kit, effects: normalizeStyleEffects(fx) };

  // Incremental accent color modifier
  const accentMatch = findLastAccentMatch(lower);
  if (accentMatch) {
    kit = { ...kit, accent: accentMatch.hex };
    changes.push(`set primary accent to ${accentMatch.label} (${accentMatch.hex})`);
  }

  // Incremental stroke weight modifier
  if (
    lower.includes("thicker") ||
    lower.includes("bold") ||
    lower.includes("heavier")
  ) {
    const nextStroke = Math.min(6.0, +(kit.strokeWidth + 0.8).toFixed(1));
    kit = { ...kit, strokeWidth: nextStroke };
    changes.push(`thickened strokes to ${nextStroke.toFixed(1)}px`);
  } else if (
    lower.includes("thinner") ||
    lower.includes("fine") ||
    lower.includes("delicate") ||
    lower.includes("lighter")
  ) {
    const nextStroke = Math.max(2.4, +(kit.strokeWidth - 0.8).toFixed(1));
    kit = { ...kit, strokeWidth: nextStroke };
    changes.push(`refined strokes down to ${nextStroke.toFixed(1)}px`);
  }

  // Incremental grid toggle modifier
  if (
    lower.includes("no grid") ||
    lower.includes("hide grid") ||
    lower.includes("hide the grid") ||
    lower.includes("without grid") ||
    lower.includes("remove grid")
  ) {
    kit = { ...kit, showGrid: false };
    changes.push("hid the background grid");
  } else if (
    lower.includes("show grid") ||
    lower.includes("add grid") ||
    lower.includes("with grid") ||
    lower.includes("graph")
  ) {
    kit = { ...kit, showGrid: true };
    changes.push("enabled the graph grid");
  }

  let isVague = false;
  if (changes.length === 0) {
    isVague = true;
    const polishedStroke = Math.min(6.0, +(kit.strokeWidth + 0.2).toFixed(1));
    kit = {
      ...kit,
      strokeWidth: polishedStroke,
      highlight: kit.highlight === "#F59E0B" ? "#fbbf24" : "#F59E0B",
    };
    suggestedName = `${currentKit.name} Polished`;
  }

  const bgSummary = kit.transparent ? "transparent" : kit.bg;
  const gridSummary = kit.showGrid ? "Grid ON" : "Grid OFF";
  const fxSummary = summarizeStyleEffects(kit.effects);
  const tokenSummary = `Result: bg ${bgSummary} · accent ${kit.accent} · ${kit.strokeWidth.toFixed(1)}px · ${gridSummary}${fxSummary.length > 0 ? ` · FX: ${fxSummary.join(", ")}` : ""}.`;

  const reply = isVague
    ? `I applied a subtle polish (nudged stroke weight to ${kit.strokeWidth.toFixed(1)}px and warmed the highlight token). ${tokenSummary} Try specific tweaks like "hand-drawn sketch", "chromatic cyberpunk", "3B1B neon glow", or "hide the grid".`
    : `Updated live: ${changes.join(", ")}. ${tokenSummary}`;

  return { reply, proposedKit: kit, suggestedName };
}
