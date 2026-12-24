import type {
  AspectRatio,
  Beat,
  Chapter,
  Cue,
  NewProjectAudioMode,
  Project,
  ProjectKind,
  ProjectSourceMode,
  PronunciationEntry,
  ReferenceAsset,
  ScriptHandlingMode,
  WordToken,
} from "../types/studio";
import { normalizeMathSpeech } from "./mathNormalizer";

export interface ParsedScriptBeat {
  num: string;
  title: string;
  cleanText: string;
  words: string[];
  pauses: string[];
  pauseAfterSec: number;
  estDurationSec: number;
}

export interface SampleScript {
  title: string;
  filename: string;
  text: string;
}

export const SAMPLE_SCRIPTS: Record<"q16" | "bayes" | "srt", SampleScript> = {
  q16: {
    title: "GCSE Circle Theorem Q16",
    filename: "Q16.md",
    text: `## 01 Read the problem
Look closely at triangle ABC inscribed inside a circle with center O. The line AB is a straight diameter through the center, and we are given ∠BAC = 2x and ∠ABC = 3x. [pause 0.8s]

## 02 Spot the semicircle theorem
Because AB is a diameter, the angle subtended at the circumference must be a right angle. That means ∠ACB = 90°. [pause 1.0s]

## 03 Build the equation
The interior angles of any triangle add up to 180°. So 2x + 3x + 90° = 180°. [pause 0.7s]

## 04 Solve for x
Combine like terms to get 5x = 90°, then divide both sides by 5. So x = 18°. [pause 0.9s]`,
  },
  bayes: {
    title: "Bayes' Theorem Intuition",
    filename: "Bayes.md",
    text: `## 01 Start with the prior
Suppose a rare condition affects 1 in 100 people. Before running any test, our baseline probability is just 1%. [pause 0.7s]

## 02 Test accuracy
The test catches 99% of true cases, yet still produces a 5% false positive rate on healthy people. [pause 0.8s]

## 03 Count out of 1,000
Picture 1,000 people on a grid. 10 have the condition and about 10 test positive. Of the 990 healthy people, roughly 50 test positive by mistake. [pause 1.0s]

## 04 Update the belief
So out of 60 positive results, only 10 are true positives — roughly 17%, far lower than intuition expects. [pause 0.9s]`,
  },
  srt: {
    title: "Unit Circle Sine Trace",
    filename: "SRT.srt",
    text: `1
00:00:00,000 --> 00:00:03,800
Watch a point travel steadily around the unit circle from angle zero.

2
00:00:04,600 --> 00:00:08,500
As the angle θ grows, its vertical height traces out the smooth sine wave.

3
00:00:09,700 --> 00:00:13,400
At π/2 radians the wave peaks at plus one, then crosses zero again at π.

4
00:00:14,200 --> 00:00:18,000
One full turn of 2π completes a single cycle, ready to repeat forever.`,
  },
};

const PAUSE_TAG_RE = /\[pause(?:\s+(\d+(?:\.\d+)?)\s*s?)?\]/gi;
const TIMING_LINE_RE =
  /^(\d{1,2}):(\d{2}):(\d{2})[,.](\d{3})\s*-->\s*(\d{1,2}):(\d{2}):(\d{2})[,.](\d{3})(?:\s+.*)?$/;

function toSeconds(hh: string, mm: string, ss: string, ms: string): number {
  return Number(hh) * 3600 + Number(mm) * 60 + Number(ss) + Number(ms) / 1000;
}

function deriveBeatTitle(cleanText: string, index: number): string {
  const words = cleanText
    .replace(/[.,;:!?()[\]{}]/g, "")
    .split(/\s+/)
    .filter(Boolean);
  if (!words.length) return `Beat ${index + 1}`;
  const slice = words.slice(0, 4).join(" ");
  return slice.length > 32 ? `${slice.slice(0, 31).trimEnd()}…` : slice;
}

function finalizeBeat(
  rawText: string,
  index: number,
  explicitTitle?: string,
  defaultPauseSec = 0.6,
): ParsedScriptBeat | null {
  const pauses: string[] = [];
  let inlinePauseTotal = 0;

  const stripped = rawText
    .replace(PAUSE_TAG_RE, (_match, rawSec?: string) => {
      const val = rawSec ? Math.max(0, Math.min(5, Number(rawSec))) : 0.6;
      const rounded = Number(val.toFixed(2));
      pauses.push(`${rounded}s`);
      inlinePauseTotal += rounded;
      return " ";
    })
    .replace(/\r?\n+/g, " ")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/\s+([.,;:!?])/g, "$1")
    .trim();

  if (!stripped) return null;

  const words = stripped.split(/\s+/).filter(Boolean);
  const pauseAfterSec =
    pauses.length > 0
      ? Number(Math.min(5, inlinePauseTotal).toFixed(2))
      : Number(Math.max(0, Math.min(5, defaultPauseSec)).toFixed(2));
  const estDurationSec = Number(
    Math.max(1.8, words.length / 2.6 + pauseAfterSec).toFixed(2),
  );

  const cleanedTitle = explicitTitle
    ? explicitTitle.replace(/^\d{1,2}\s*[.:–—-]?\s*/, "").trim() || explicitTitle.trim()
    : deriveBeatTitle(stripped, index);

  return {
    num: String(index + 1).padStart(2, "0"),
    title: cleanedTitle,
    cleanText: stripped,
    words,
    pauses,
    pauseAfterSec,
    estDurationSec,
  };
}

function parseSrtOrVtt(normalized: string): ParsedScriptBeat[] | null {
  const lines = normalized.split("\n");
  const hasTiming = lines.some((line) => TIMING_LINE_RE.test(line.trim()));
  if (!hasTiming) return null;

  interface RawCue {
    startSec: number;
    endSec: number;
    text: string;
  }

  const cues: RawCue[] = [];
  let i = 0;
  while (i < lines.length) {
    const trimmed = lines[i].trim();
    if (!trimmed || trimmed === "WEBVTT" || trimmed.startsWith("NOTE")) {
      i += 1;
      continue;
    }

    let match = TIMING_LINE_RE.exec(trimmed);
    if (!match && /^\d+$/.test(trimmed) && i + 1 < lines.length) {
      match = TIMING_LINE_RE.exec(lines[i + 1].trim());
      if (match) {
        i += 1;
      }
    }

    if (!match) {
      i += 1;
      continue;
    }

    const startSec = toSeconds(match[1], match[2], match[3], match[4]);
    const endSec = toSeconds(match[5], match[6], match[7], match[8]);
    i += 1;

    const textLines: string[] = [];
    while (i < lines.length && lines[i].trim() !== "") {
      if (TIMING_LINE_RE.test(lines[i].trim())) break;
      textLines.push(lines[i].trim());
      i += 1;
    }

    const text = textLines.join(" ").trim();
    if (text) {
      cues.push({ startSec, endSec, text });
    }
  }

  if (!cues.length) return null;

  const beats: ParsedScriptBeat[] = [];
  cues.forEach((cue, idx) => {
    const nextCue = cues[idx + 1];
    const gap = nextCue
      ? Math.max(0, Math.min(5, nextCue.startSec - cue.endSec))
      : 0.6;
    const beat = finalizeBeat(cue.text, beats.length, undefined, gap);
    if (beat) beats.push(beat);
  });

  return beats;
}

function parseMarkdownHeadings(normalized: string): ParsedScriptBeat[] | null {
  const lines = normalized.split("\n");
  const headingRe = /^#{1,3}\s+(.+?)\s*$/;
  if (!lines.some((line) => headingRe.test(line))) return null;

  interface Section {
    title?: string;
    bodyLines: string[];
  }

  const sections: Section[] = [];
  let current: Section = { bodyLines: [] };

  for (const line of lines) {
    const match = headingRe.exec(line);
    if (match) {
      if (current.title || current.bodyLines.some((l) => l.trim())) {
        sections.push(current);
      }
      current = { title: match[1].trim(), bodyLines: [] };
    } else {
      current.bodyLines.push(line);
    }
  }
  if (current.title || current.bodyLines.some((l) => l.trim())) {
    sections.push(current);
  }

  const beats: ParsedScriptBeat[] = [];
  for (const sec of sections) {
    const body = sec.bodyLines.join("\n").trim();
    if (!body) continue;
    const beat = finalizeBeat(body, beats.length, sec.title, 0.6);
    if (beat) beats.push(beat);
  }

  return beats.length ? beats : null;
}

export function parseScriptToBeats(raw: string): ParsedScriptBeat[] {
  const normalized = raw.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n").trim();
  if (!normalized) return [];

  const srtBeats = parseSrtOrVtt(normalized);
  if (srtBeats && srtBeats.length > 0) return srtBeats;

  const headingBeats = parseMarkdownHeadings(normalized);
  if (headingBeats && headingBeats.length > 0) return headingBeats;

  const blocks = normalized
    .split(/\n\s*\n+/)
    .map((b) => b.trim())
    .filter(Boolean);

  const beats: ParsedScriptBeat[] = [];
  for (const block of blocks) {
    const beat = finalizeBeat(block, beats.length, undefined, 0.6);
    if (beat) beats.push(beat);
  }
  return beats;
}

function slugifyTitle(title: string): string {
  const slug = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
  return slug || "untitled-project";
}

const DEFAULT_PRONUNCIATION_DICT: PronunciationEntry[] = [
  { symbol: "∠BAC", spoken: "angle B A C" },
  { symbol: "∠ABC", spoken: "angle A B C" },
  { symbol: "∠ACB", spoken: "angle A C B" },
  { symbol: "π", spoken: "pi" },
  { symbol: "x²", spoken: "x squared" },
];

function buildFallbackBeats(input: {
  sourceMode: ProjectSourceMode;
  title: string;
  prompt: string;
  scriptText: string;
}): ParsedScriptBeat[] {
  if (input.sourceMode === "blank") {
    return [
      {
        num: "01",
        title: "Opening Beat",
        cleanText: "Replace this line with your opening narration or paste a full script.",
        words: ["Replace", "this", "line", "with", "your", "opening", "narration", "or", "paste", "a", "full", "script."],
        pauses: [],
        pauseAfterSec: 0.6,
        estDurationSec: 5.22,
      },
    ];
  }

  if (input.sourceMode === "script") {
    const parsed = parseScriptToBeats(input.scriptText);
    if (parsed.length > 0) return parsed;
  }

  const promptClean = input.prompt.trim() || input.title.trim() || "this concept";
  const synthesized = [
    `## 01 Frame the question\nLet's break down ${promptClean}. [pause 0.7s]`,
    `## 02 Build the visual intuition\nFirst, lay out the key shapes, labels, and relationships so the core pattern stands out clearly. [pause 0.8s]`,
    `## 03 Conclude the result\nNow combine those steps into one clean takeaway and pause so the viewer can absorb it. [pause 0.9s]`,
  ].join("\n\n");
  return parseScriptToBeats(synthesized);
}

export function buildProjectFromCreateInput(input: {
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
  aspect: AspectRatio;
  rendererId: "skia" | "manim";
  styleKitId: string;
  assets: ReferenceAsset[];
}): Project {
  const now = Date.now();
  const projectId = `proj_${now}`;
  const cleanTitle =
    input.title.trim() ||
    (input.scriptFilename
      ? input.scriptFilename.replace(/\.[^.]+$/, "")
      : input.prompt.trim().slice(0, 36)) ||
    "Untitled Project";
  const cleanTopic = input.topic?.trim();
  const cleanLesson = input.lesson?.trim();
  const cleanKind: ProjectKind = input.kind ?? "explainer";

  const chapterId = "ch1";
  const chapters: Chapter[] = [
    {
      id: chapterId,
      num: "01",
      title: cleanTitle,
      rendererId: input.rendererId,
    },
  ];

  const parsedBeats = buildFallbackBeats(input);
  const voiceSource: "tts" | "voice" = input.audioMode === "upload" ? "voice" : "tts";
  const takeLabel =
    input.audioMode === "upload"
      ? "Uploaded Voice"
      : input.audioMode === "estimate"
        ? "Timing Estimate"
        : "Kokoro TTS (Draft)";

  const beats: Beat[] = [];
  const words: WordToken[] = [];
  const cues: Cue[] = [];

  let cursorSec = 0;
  let wordSeq = 1;

  parsedBeats.forEach((pb, idx) => {
    const beatId = `b${idx + 1}`;
    const speechDuration = Math.max(1.2, pb.words.length / 2.6);
    const wordStep = speechDuration / Math.max(1, pb.words.length);
    const beatWordIds: string[] = [];

    pb.words.forEach((rawWord, wIdx) => {
      const start = Number((cursorSec + wIdx * wordStep).toFixed(2));
      const end = Number((cursorSec + (wIdx + 1) * wordStep).toFixed(2));
      const id = `w_${String(wordSeq++).padStart(3, "0")}`;
      beatWordIds.push(id);
      words.push({
        id,
        beatId,
        displayText: rawWord,
        spokenText: normalizeMathSpeech(rawWord, DEFAULT_PRONUNCIATION_DICT),
        start,
        end,
        confidence: input.audioMode === "estimate" ? 1 : 0.96,
      });
    });

    const totalBeatDuration = Number((speechDuration + pb.pauseAfterSec).toFixed(2));
    const takeId = `take_${beatId}_1`;

    beats.push({
      id: beatId,
      chapterId,
      num: pb.num,
      title: pb.title,
      text: pb.cleanText,
      voiceSource,
      activeTakeId: takeId,
      takes: [
        {
          id: takeId,
          label: takeLabel,
          source: voiceSource,
          durationSec: totalBeatDuration,
          lufs: input.audioMode === "estimate" ? -18.0 : -16.0,
          createdAt: "Just now",
        },
      ],
      pauseAfter: {
        kind: "synthetic",
        durationSec: pb.pauseAfterSec,
        trimOffsetSec: 0,
      },
      keep: idx === 0 ? "Clear stage" : "Previous frame",
      handoffMode: idx === 0 ? "Clean cut" : "Keep canvas",
      renderStale: true,
      approved: false,
      startFrom: idx === 0 ? { mode: "blank" } : { mode: "continue", fromBeatId: `b${idx}` },
      sceneKind: "blank",
    });

    if (input.sourceMode !== "blank" && beatWordIds.length >= 2) {
      const firstWord = pb.words[0];
      const lastWord = pb.words[Math.min(2, pb.words.length - 1)];
      cues.push({
        id: `cue_${idx + 1}`,
        beatId,
        anchor: {
          kind: "word_span",
          startWordId: beatWordIds[0],
          endWordId: beatWordIds[Math.min(2, beatWordIds.length - 1)],
          fallbackStartText: firstWord,
          fallbackEndText: lastWord,
        },
        bindingStatus: "bound",
        color: idx === 0 ? "gold" : idx % 2 === 1 ? "blue" : "emerald",
        action: idx === 0 ? "FadeIn(title_card)" : "Indicate(focus_group)",
        desc:
          idx === 0
            ? `Introduce "${pb.title}" as narration begins.`
            : `Highlight key elements for "${pb.title}".`,
        highlightKey: idx === 0 ? "card" : "eq",
      });
    }

    cursorSec = Number((cursorSec + totalBeatDuration).toFixed(2));
  });

  const subtitle =
    input.sourceMode === "script"
      ? input.scriptFilename
        ? `From ${input.scriptFilename} · ${input.scriptHandling === "verbatim" ? "verbatim" : "polished"}`
        : `Script import · ${input.scriptHandling === "verbatim" ? "verbatim" : "polished"}`
      : input.sourceMode === "idea"
        ? "Drafted from prompt"
        : "Blank project template";

  return {
    id: projectId,
    slug: slugifyTitle(cleanTitle),
    title: cleanTitle,
    ...(cleanTopic ? { topic: cleanTopic } : {}),
    ...(cleanLesson ? { lesson: cleanLesson } : {}),
    kind: cleanKind,
    subtitle,
    ideaPrompt:
      input.sourceMode === "idea"
        ? input.prompt.trim()
        : input.prompt.trim() || input.scriptText.slice(0, 240).trim(),
    referenceAssets: input.assets,
    aspect: input.aspect,
    styleKitId: input.styleKitId,
    chapters,
    beats,
    words,
    cues,
    threads: [],
    actions: [],
    visualEffects: {
      nudge3x: false,
      goldAccent: false,
      pulseCircle: false,
    },
    pronunciationDict: DEFAULT_PRONUNCIATION_DICT,
    spendUsd: 0,
    updatedAt: "Just now",
    nextThreadNum: 1,
    nextWordSeq: wordSeq,
  };
}

function roundSec(val: number): number {
  return Number(val.toFixed(2));
}

function formatPauseSeconds(sec: number): string {
  const rounded = roundSec(sec);
  return Number.isInteger(rounded * 10) ? rounded.toFixed(1) : String(rounded);
}

function findChapterInsertIndex(
  chapters: Chapter[],
  beats: Beat[],
  chapterId: string,
): number {
  const targetOrder = chapters.findIndex((c) => c.id === chapterId);
  if (targetOrder === -1) return beats.length;

  for (let i = targetOrder - 1; i >= 0; i -= 1) {
    const prevChapterId = chapters[i].id;
    for (let b = beats.length - 1; b >= 0; b -= 1) {
      if (beats[b].chapterId === prevChapterId) {
        return b + 1;
      }
    }
  }

  for (let i = targetOrder + 1; i < chapters.length; i += 1) {
    const nextChapterId = chapters[i].id;
    const idx = beats.findIndex((b) => b.chapterId === nextChapterId);
    if (idx !== -1) return idx;
  }

  return beats.length;
}

export function applyScriptToChapter(
  project: Project,
  chapterId: string,
  rawScript: string,
  mode: "replace" | "append",
): { project: Project; firstNewBeatId: string; addedCount: number } {
  const parsedBeats = parseScriptToBeats(rawScript);
  if (parsedBeats.length === 0) {
    return { project, firstNewBeatId: "", addedCount: 0 };
  }

  if (!project.chapters.some((c) => c.id === chapterId)) {
    return { project, firstNewBeatId: "", addedCount: 0 };
  }

  const ts = Date.now();
  const chapterBeatIndices: number[] = [];
  const removedBeatIds = new Set<string>();

  project.beats.forEach((b, idx) => {
    if (b.chapterId === chapterId) {
      chapterBeatIndices.push(idx);
      if (mode === "replace") {
        removedBeatIds.add(b.id);
      }
    }
  });

  const retainedBeats =
    mode === "replace"
      ? project.beats.filter((b) => !removedBeatIds.has(b.id))
      : [...project.beats];
  const retainedWords =
    mode === "replace"
      ? project.words.filter((w) => !removedBeatIds.has(w.beatId))
      : [...project.words];
  const retainedCues =
    mode === "replace"
      ? project.cues.filter(
          (c) =>
            !removedBeatIds.has(c.beatId) &&
            !(c.anchor.kind === "pause_after" && removedBeatIds.has(c.anchor.beatId)),
        )
      : [...project.cues];
  const retainedThreads =
    mode === "replace"
      ? project.threads.filter((t) => !removedBeatIds.has(t.beatId))
      : [...project.threads];

  let insertAt: number;
  if (chapterBeatIndices.length > 0) {
    insertAt =
      mode === "replace"
        ? chapterBeatIndices[0]
        : chapterBeatIndices[chapterBeatIndices.length - 1] + 1;
  } else {
    insertAt = findChapterInsertIndex(project.chapters, retainedBeats, chapterId);
  }

  const usedBeatIds = new Set(retainedBeats.map((b) => b.id));
  const usedWordIds = new Set(retainedWords.map((w) => w.id));
  const usedCueIds = new Set(retainedCues.map((c) => c.id));

  let wordSeq = Math.max(1, project.nextWordSeq || 1);
  const newBeats: Beat[] = [];
  const newWords: WordToken[] = [];
  const newCues: Cue[] = [];

  const lastExistingChapterBeatId =
    mode === "append" && chapterBeatIndices.length > 0
      ? project.beats[chapterBeatIndices[chapterBeatIndices.length - 1]].id
      : undefined;

  let prevNewBeatId: string | undefined = lastExistingChapterBeatId;

  parsedBeats.forEach((pb, idx) => {
    let beatId = `b_${ts}_${idx}`;
    let bump = 0;
    while (usedBeatIds.has(beatId)) {
      bump += 1;
      beatId = `b_${ts}_${idx}_${bump}`;
    }
    usedBeatIds.add(beatId);

    const speechDuration = Math.max(1.2, pb.words.length / 2.6);
    const wordDur = Math.max(0.18, speechDuration / Math.max(1, pb.words.length));
    const beatWordIds: string[] = [];

    pb.words.forEach((rawWord) => {
      let wordId = `w_${wordSeq++}`;
      while (usedWordIds.has(wordId)) {
        wordId = `w_${wordSeq++}`;
      }
      usedWordIds.add(wordId);
      beatWordIds.push(wordId);
      newWords.push({
        id: wordId,
        beatId,
        displayText: rawWord,
        spokenText: normalizeMathSpeech(rawWord, project.pronunciationDict),
        start: 0,
        end: roundSec(wordDur),
        confidence: 0.96,
      });
    });

    const totalBeatDuration = roundSec(wordDur * pb.words.length + pb.pauseAfterSec);
    const takeId = `take_${beatId}_1`;
    const isFirstInChapter = !prevNewBeatId;

    newBeats.push({
      id: beatId,
      chapterId,
      num: pb.num,
      title: pb.title,
      text: pb.cleanText,
      voiceSource: "tts",
      activeTakeId: takeId,
      takes: [
        {
          id: takeId,
          label: "Kokoro TTS (Draft)",
          source: "tts",
          durationSec: totalBeatDuration,
          lufs: -16.0,
          createdAt: "Just now",
        },
      ],
      pauseAfter: {
        kind: "synthetic",
        durationSec: pb.pauseAfterSec,
        trimOffsetSec: 0,
      },
      keep: isFirstInChapter ? "Clear stage" : "Previous frame",
      handoffMode: isFirstInChapter ? "Clean cut" : "Keep canvas",
      renderStale: true,
      approved: false,
      startFrom: isFirstInChapter
        ? { mode: "blank" }
        : { mode: "continue", fromBeatId: prevNewBeatId },
      sceneKind: "blank",
    });

    if (beatWordIds.length >= 1) {
      let cueId = `cue_${ts}_${idx}`;
      let cueBump = 0;
      while (usedCueIds.has(cueId)) {
        cueBump += 1;
        cueId = `cue_${ts}_${idx}_${cueBump}`;
      }
      usedCueIds.add(cueId);

      const endIdx = Math.min(2, beatWordIds.length - 1);
      newCues.push({
        id: cueId,
        beatId,
        anchor: {
          kind: "word_span",
          startWordId: beatWordIds[0],
          endWordId: beatWordIds[endIdx],
          fallbackStartText: pb.words[0],
          fallbackEndText: pb.words[endIdx],
        },
        bindingStatus: "bound",
        color: idx === 0 ? "gold" : idx % 2 === 1 ? "blue" : "emerald",
        action: idx === 0 ? "FadeIn(title_card)" : "Indicate(focus_group)",
        desc:
          idx === 0
            ? `Introduce "${pb.title}" as narration begins.`
            : `Highlight key elements for "${pb.title}".`,
        highlightKey: idx === 0 ? "card" : "eq",
      });
    }

    prevNewBeatId = beatId;
  });

  const combinedBeats = [
    ...retainedBeats.slice(0, insertAt),
    ...newBeats,
    ...retainedBeats.slice(insertAt),
  ];

  // Re-number beats cleanly ("01", "02", ...) per chapter
  const chapterCounters = new Map<string, number>();
  const renumberedBeats = combinedBeats.map((beat) => {
    const nextNum = (chapterCounters.get(beat.chapterId) ?? 0) + 1;
    chapterCounters.set(beat.chapterId, nextNum);
    return {
      ...beat,
      num: String(nextNum).padStart(2, "0"),
    };
  });

  // Group words by beatId preserving word order
  const wordsByBeat = new Map<string, WordToken[]>();
  for (const w of retainedWords) {
    const list = wordsByBeat.get(w.beatId);
    if (list) list.push(w);
    else wordsByBeat.set(w.beatId, [w]);
  }
  for (const w of newWords) {
    const list = wordsByBeat.get(w.beatId);
    if (list) list.push(w);
    else wordsByBeat.set(w.beatId, [w]);
  }

  // Recompute continuous non-overlapping timestamps across the project
  const retimedWords: WordToken[] = [];
  let cursorSec = 0;

  for (const beat of renumberedBeats) {
    const bw = wordsByBeat.get(beat.id) ?? [];
    for (const w of bw) {
      const rawDur = Number.isFinite(w.end - w.start) ? w.end - w.start : 0.35;
      const dur = Math.max(0.18, rawDur);
      const start = roundSec(cursorSec);
      const end = roundSec(cursorSec + dur);
      cursorSec = end;
      retimedWords.push({
        ...w,
        start,
        end,
      });
    }
    const pauseSec = Math.max(
      0,
      beat.pauseAfter.durationSec + (beat.pauseAfter.trimOffsetSec ?? 0),
    );
    cursorSec = roundSec(cursorSec + pauseSec);
  }

  const nextProject: Project = {
    ...project,
    beats: renumberedBeats,
    words: retimedWords,
    cues: [...retainedCues, ...newCues],
    threads: retainedThreads,
    updatedAt: "Just now",
    nextWordSeq: wordSeq,
  };

  return {
    project: nextProject,
    firstNewBeatId: newBeats[0]?.id ?? "",
    addedCount: newBeats.length,
  };
}

export function serializeProjectNarrationMarkdown(project: Project): string {
  const showChapterHeaders = project.chapters.length > 1;
  const chunks: string[] = [];

  for (const ch of project.chapters) {
    const chBeats = project.beats.filter((b) => b.chapterId === ch.id);
    const beatBlocks = chBeats.map((beat) => {
      const pauseSec = roundSec(Math.max(0, beat.pauseAfter.durationSec));
      const pauseTag =
        pauseSec > 0 && Math.abs(pauseSec - 0.6) > 0.001
          ? ` [pause ${formatPauseSeconds(pauseSec)}s]`
          : "";
      return `## ${beat.title}\n${beat.text.trim()}${pauseTag}`;
    });

    if (showChapterHeaders) {
      const header = `# Chapter ${ch.num} · ${ch.title}`;
      chunks.push(
        beatBlocks.length > 0 ? `${header}\n\n${beatBlocks.join("\n\n")}` : header,
      );
    } else if (beatBlocks.length > 0) {
      chunks.push(beatBlocks.join("\n\n"));
    }
  }

  return chunks.join("\n\n").trim();
}

export function buildAggregatedProjectOffline(
  allProjects: Project[],
  req: {
    title: string;
    topic?: string;
    lesson?: string;
    kind?: ProjectKind;
    aspect: AspectRatio;
    styleKitId: string;
    rendererId: "skia" | "manim";
    sources: Array<{ projectId: string; chapterIds?: string[] }>;
    includeIntro?: boolean;
    includeOutro?: boolean;
  },
): Project {
  const now = Date.now();
  const cleanTitle = req.title.trim() || "Compiled Lesson";
  const cleanTopic = req.topic?.trim();
  const cleanLesson = req.lesson?.trim();

  const chapters: Chapter[] = [];
  const beats: Beat[] = [];
  const words: WordToken[] = [];
  const cues: Cue[] = [];

  const seenDictSymbols = new Set<string>();
  const pronunciationDict: PronunciationEntry[] = [];
  const seenAssetKeys = new Set<string>();
  const referenceAssets: ReferenceAsset[] = [];

  let chSeq = 1;
  let beatSeq = 1;
  let wordSeq = 1;
  let cueSeq = 1;
  let cursorSec = 0;

  const pushBlankChapter = (title: string, beatTitle: string, text: string) => {
    const chId = `ch_${chSeq++}`;
    const chNum = String(chapters.length + 1).padStart(2, "0");
    chapters.push({
      id: chId,
      num: chNum,
      title,
      rendererId: req.rendererId,
    });

    const beatId = `b_${beatSeq++}`;
    const rawWords = text.split(/\s+/).filter(Boolean);
    const wordDur = 0.35;
    for (const rawWord of rawWords) {
      const start = roundSec(cursorSec);
      const end = roundSec(cursorSec + wordDur);
      cursorSec = end;
      words.push({
        id: `w_${wordSeq++}`,
        beatId,
        displayText: rawWord,
        spokenText: normalizeMathSpeech(rawWord, DEFAULT_PRONUNCIATION_DICT),
        start,
        end,
        confidence: 1,
      });
    }
    const pauseSec = 0.6;
    cursorSec = roundSec(cursorSec + pauseSec);

    const takeId = `take_${beatId}_1`;
    beats.push({
      id: beatId,
      chapterId: chId,
      num: "01",
      title: beatTitle,
      text,
      voiceSource: "tts",
      activeTakeId: takeId,
      takes: [
        {
          id: takeId,
          label: "Kokoro TTS (Draft)",
          source: "tts",
          durationSec: roundSec(rawWords.length * wordDur + pauseSec),
          lufs: -16.0,
          createdAt: "Just now",
        },
      ],
      pauseAfter: {
        kind: "synthetic",
        durationSec: pauseSec,
        trimOffsetSec: 0,
      },
      keep: "Clear stage",
      handoffMode: "Clean cut",
      renderStale: true,
      approved: false,
      startFrom: { mode: "blank" },
      sceneKind: "blank",
    });
  };

  if (req.includeIntro) {
    pushBlankChapter(
      "Introduction",
      "Opening Intro",
      `Welcome to ${cleanTitle}. Let's walk through each chapter step by step.`,
    );
  }

  const usedSourceIds = new Set<string>();

  for (const source of req.sources) {
    const srcProj = allProjects.find((p) => p.id === source.projectId);
    if (!srcProj) continue;
    usedSourceIds.add(srcProj.id);

    for (const entry of srcProj.pronunciationDict ?? []) {
      const key = entry.symbol.trim();
      if (key && !seenDictSymbols.has(key)) {
        seenDictSymbols.add(key);
        pronunciationDict.push({ ...entry });
      }
    }

    for (const asset of srcProj.referenceAssets ?? []) {
      const key = `${asset.id}::${asset.name}`;
      if (!seenAssetKeys.has(key)) {
        seenAssetKeys.add(key);
        referenceAssets.push({ ...asset });
      }
    }

    const selectedChapters: Chapter[] =
      source.chapterIds && source.chapterIds.length > 0
        ? source.chapterIds
            .map((id) => srcProj.chapters.find((c) => c.id === id))
            .filter((c): c is Chapter => Boolean(c))
        : srcProj.chapters;

    const beatIdMap = new Map<string, string>();
    const wordIdMap = new Map<string, string>();
    const pendingBeats: Array<{ beat: Beat; origStartFrom: Beat["startFrom"] }> = [];
    const includedSrcBeatIds = new Set<string>();

    for (const srcCh of selectedChapters) {
      const newChId = `ch_${chSeq++}`;
      const chNum = String(chapters.length + 1).padStart(2, "0");

      chapters.push({
        id: newChId,
        num: chNum,
        title: srcCh.title,
        rendererId: srcCh.rendererId ?? req.rendererId,
        sourceProjectId: srcProj.id,
        sourceProjectTitle: srcProj.title,
        sourceChapterId: srcCh.id,
        sourceAspect: srcProj.aspect,
      });

      const srcBeats = srcProj.beats.filter((b) => b.chapterId === srcCh.id);
      srcBeats.forEach((srcBeat, chBeatIdx) => {
        const newBeatId = `b_${beatSeq++}`;
        beatIdMap.set(srcBeat.id, newBeatId);
        includedSrcBeatIds.add(srcBeat.id);

        const srcWords = srcProj.words.filter((w) => w.beatId === srcBeat.id);
        for (const srcWord of srcWords) {
          const newWordId = `w_${wordSeq++}`;
          wordIdMap.set(srcWord.id, newWordId);
          const rawDur = Number.isFinite(srcWord.end - srcWord.start)
            ? srcWord.end - srcWord.start
            : 0.35;
          const dur = Math.max(0.18, rawDur);
          const start = roundSec(cursorSec);
          const end = roundSec(cursorSec + dur);
          cursorSec = end;
          words.push({
            ...srcWord,
            id: newWordId,
            beatId: newBeatId,
            start,
            end,
          });
        }

        const pauseSec = Math.max(
          0,
          srcBeat.pauseAfter.durationSec + (srcBeat.pauseAfter.trimOffsetSec ?? 0),
        );
        cursorSec = roundSec(cursorSec + pauseSec);

        const clonedBeat: Beat = {
          ...srcBeat,
          id: newBeatId,
          chapterId: newChId,
          num: String(chBeatIdx + 1).padStart(2, "0"),
          takes: srcBeat.takes.map((t) => ({ ...t })),
          pauseAfter: { ...srcBeat.pauseAfter },
          renderStale: true,
          approved: false,
          startFrom: { mode: "blank" },
        };
        pendingBeats.push({ beat: clonedBeat, origStartFrom: srcBeat.startFrom });
      });
    }

    for (const { beat, origStartFrom } of pendingBeats) {
      if (origStartFrom.mode === "blank") {
        beat.startFrom = { mode: "blank" };
      } else if (origStartFrom.mode === "continue") {
        const mapped = origStartFrom.fromBeatId
          ? beatIdMap.get(origStartFrom.fromBeatId)
          : undefined;
        beat.startFrom = mapped
          ? { mode: "continue", fromBeatId: mapped }
          : { mode: "continue" };
      } else if (origStartFrom.mode === "branch") {
        const mapped = beatIdMap.get(origStartFrom.fromBeatId);
        beat.startFrom = mapped
          ? { mode: "branch", fromBeatId: mapped }
          : { mode: "blank" };
      }
      beats.push(beat);
    }

    for (const srcCue of srcProj.cues) {
      if (!includedSrcBeatIds.has(srcCue.beatId)) continue;
      const newBeatId = beatIdMap.get(srcCue.beatId);
      if (!newBeatId) continue;
      const newCueId = `c_${cueSeq++}`;

      if (srcCue.anchor.kind === "pause_after") {
        const mappedAnchorBeatId = beatIdMap.get(srcCue.anchor.beatId);
        cues.push({
          ...srcCue,
          id: newCueId,
          beatId: newBeatId,
          anchor: {
            kind: "pause_after",
            beatId: mappedAnchorBeatId ?? newBeatId,
          },
          bindingStatus: mappedAnchorBeatId ? srcCue.bindingStatus : "needs_rebind",
        });
      } else {
        const mappedStart = wordIdMap.get(srcCue.anchor.startWordId);
        const mappedEnd = wordIdMap.get(srcCue.anchor.endWordId);
        const fullyMapped = Boolean(mappedStart && mappedEnd);
        cues.push({
          ...srcCue,
          id: newCueId,
          beatId: newBeatId,
          anchor: {
            ...srcCue.anchor,
            startWordId: mappedStart ?? srcCue.anchor.startWordId,
            endWordId: mappedEnd ?? srcCue.anchor.endWordId,
          },
          bindingStatus: fullyMapped ? srcCue.bindingStatus : "needs_rebind",
        });
      }
    }
  }

  if (req.includeOutro) {
    pushBlankChapter(
      "Outro & Summary",
      "Closing Summary",
      `That wraps up ${cleanTitle}. Thanks for watching.`,
    );
  }

  if (pronunciationDict.length === 0) {
    DEFAULT_PRONUNCIATION_DICT.forEach((entry) => {
      pronunciationDict.push({ ...entry });
    });
  }

  const srcCount = usedSourceIds.size;
  const subtitle = `Compiled from ${srcCount} project${srcCount === 1 ? "" : "s"} · ${chapters.length} chapter${chapters.length === 1 ? "" : "s"}`;

  return {
    id: `proj_${now}`,
    slug: slugifyTitle(cleanTitle),
    title: cleanTitle,
    ...(cleanTopic ? { topic: cleanTopic } : {}),
    ...(cleanLesson ? { lesson: cleanLesson } : {}),
    kind: req.kind ?? "lesson",
    subtitle,
    ideaPrompt: "",
    referenceAssets,
    aspect: req.aspect,
    styleKitId: req.styleKitId,
    chapters,
    beats,
    words,
    cues,
    threads: [],
    actions: [],
    visualEffects: {
      nudge3x: false,
      goldAccent: false,
      pulseCircle: false,
    },
    pronunciationDict,
    spendUsd: 0,
    updatedAt: "Just now",
    nextThreadNum: 1,
    nextWordSeq: wordSeq,
  };
}
