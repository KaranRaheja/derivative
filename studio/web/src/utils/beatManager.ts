import { normalizeMathSpeech } from "./mathNormalizer";
import type { Beat, BeatStartFrom, Cue, Project, WordToken } from "../types/studio";

export interface InsertBeatInput {
  chapterId: string;
  insertAfterBeatId: string | null; // null = insert at start of chapter
  title: string;
  text: string;
  startFrom: BeatStartFrom;
}

export interface SplitBeatInput {
  beatId: string;
  splitBeforeWordId: string;
  newTitle: string;
  startFrom: BeatStartFrom;
}

const DEFAULT_WORD_DURATION = 0.36;

export function recomputeProjectTimings(project: Project): Project {
  const wordsByBeat = new Map<string, WordToken[]>();
  const knownBeatIds = new Set(project.beats.map((b) => b.id));
  const orphanWords: WordToken[] = [];

  for (const w of project.words) {
    if (!knownBeatIds.has(w.beatId)) {
      orphanWords.push(w);
      continue;
    }
    const bucket = wordsByBeat.get(w.beatId);
    if (bucket) {
      bucket.push(w);
    } else {
      wordsByBeat.set(w.beatId, [w]);
    }
  }

  let cursor = 0;
  const nextWords: WordToken[] = [];
  const nextBeats: Beat[] = project.beats.map((beat, idx) => {
    const bw = wordsByBeat.get(beat.id) ?? [];
    for (const w of bw) {
      const rawDur = w.end - w.start;
      const dur = rawDur > 0 ? rawDur : DEFAULT_WORD_DURATION;
      const start = +cursor.toFixed(2);
      const end = +(cursor + dur).toFixed(2);
      nextWords.push({ ...w, start, end });
      cursor = end;
    }

    const effPause = Math.max(0, beat.pauseAfter.durationSec + beat.pauseAfter.trimOffsetSec);
    cursor = +(cursor + effPause).toFixed(2);

    return {
      ...beat,
      num: String(idx + 1).padStart(2, "0"),
    };
  });

  if (orphanWords.length > 0) {
    nextWords.push(...orphanWords);
  }

  return {
    ...project,
    beats: nextBeats,
    words: nextWords,
  };
}

function resolveStartFrom(
  beats: Beat[],
  startFrom: BeatStartFrom,
  fallbackPrevBeat: Beat | undefined,
): { sceneKind: Beat["sceneKind"]; keep: string; startFrom: BeatStartFrom } {
  if (startFrom.mode === "blank") {
    return {
      sceneKind: "blank",
      keep: "Blank canvas",
      startFrom: { mode: "blank" },
    };
  }

  if (startFrom.mode === "branch") {
    const ref = beats.find((b) => b.id === startFrom.fromBeatId);
    return {
      sceneKind: ref?.sceneKind ?? "blank",
      keep: ref?.keep ?? "Blank canvas",
      startFrom: { mode: "branch", fromBeatId: startFrom.fromBeatId },
    };
  }

  if (fallbackPrevBeat) {
    return {
      sceneKind: fallbackPrevBeat.sceneKind,
      keep: fallbackPrevBeat.keep,
      startFrom: { mode: "continue", fromBeatId: fallbackPrevBeat.id },
    };
  }

  return {
    sceneKind: "blank",
    keep: "Blank canvas",
    startFrom: { mode: "continue" },
  };
}

export function insertNewBeat(
  project: Project,
  input: InsertBeatInput,
): { project: Project; newBeatId: string } {
  let insertIdx: number;
  if (input.insertAfterBeatId === null) {
    const firstInChapter = project.beats.findIndex((b) => b.chapterId === input.chapterId);
    insertIdx = firstInChapter === -1 ? project.beats.length : firstInChapter;
  } else {
    const afterIdx = project.beats.findIndex((b) => b.id === input.insertAfterBeatId);
    insertIdx = afterIdx === -1 ? project.beats.length : afterIdx + 1;
  }

  const prevBeat =
    insertIdx > 0 && project.beats[insertIdx - 1].chapterId === input.chapterId
      ? project.beats[insertIdx - 1]
      : undefined;

  const resolved = resolveStartFrom(project.beats, input.startFrom, prevBeat);

  const rawText = input.text.trim() || "New beat narration starts here.";
  const tokens = rawText.split(/\s+/).filter(Boolean);

  let seq = project.nextWordSeq;
  const newBeatId = `b_${Date.now()}_${seq}`;
  const takeId = `take_${newBeatId}_tts`;

  const newWords: WordToken[] = tokens.map((raw, idx) => ({
    id: `w_${String(seq++).padStart(3, "0")}`,
    beatId: newBeatId,
    displayText: raw,
    spokenText: normalizeMathSpeech(raw, project.pronunciationDict),
    start: +(idx * DEFAULT_WORD_DURATION).toFixed(2),
    end: +((idx + 1) * DEFAULT_WORD_DURATION).toFixed(2),
    confidence: 0.99,
  }));

  const newBeat: Beat = {
    id: newBeatId,
    chapterId: input.chapterId,
    num: String(insertIdx + 1).padStart(2, "0"),
    title: input.title.trim() || "New Beat",
    text: rawText,
    voiceSource: "tts",
    activeTakeId: takeId,
    takes: [
      {
        id: takeId,
        label: "Kokoro TTS",
        source: "tts",
        durationSec: Math.max(1.2, +(tokens.length * DEFAULT_WORD_DURATION).toFixed(1)),
        lufs: -16.0,
        createdAt: "Now",
      },
    ],
    pauseAfter: { kind: "synthetic", durationSec: 0.6, trimOffsetSec: 0 },
    keep: resolved.keep,
    handoffMode: "Keep canvas",
    renderStale: true,
    approved: false,
    startFrom: resolved.startFrom,
    sceneKind: resolved.sceneKind,
  };

  const nextBeats = [
    ...project.beats.slice(0, insertIdx),
    newBeat,
    ...project.beats.slice(insertIdx),
  ];

  const recomputed = recomputeProjectTimings({
    ...project,
    beats: nextBeats,
    words: [...project.words, ...newWords],
    nextWordSeq: seq,
    updatedAt: "Just now",
  });

  return { project: recomputed, newBeatId };
}

export function splitBeatAtWord(
  project: Project,
  input: SplitBeatInput,
): { project: Project; newBeatId: string } {
  const beatIdx = project.beats.findIndex((b) => b.id === input.beatId);
  if (beatIdx === -1) {
    return { project, newBeatId: input.beatId };
  }

  const beatWords = project.words.filter((w) => w.beatId === input.beatId);
  if (beatWords.length < 2) {
    return { project, newBeatId: input.beatId };
  }

  const splitIdx = beatWords.findIndex((w) => w.id === input.splitBeforeWordId);
  if (splitIdx <= 0 || splitIdx >= beatWords.length) {
    return { project, newBeatId: input.beatId };
  }

  const orig = project.beats[beatIdx];
  const firstHalf = beatWords.slice(0, splitIdx);
  const secondHalf = beatWords.slice(splitIdx);
  const firstIds = new Set(firstHalf.map((w) => w.id));
  const secondIds = new Set(secondHalf.map((w) => w.id));

  const newBeatId = `b_${Date.now()}_${project.nextWordSeq}`;
  const takeId = `take_${newBeatId}_tts`;
  const resolved = resolveStartFrom(project.beats, input.startFrom, orig);

  const firstDuration = firstHalf.reduce((sum, w) => {
    const d = w.end - w.start;
    return sum + (d > 0 ? d : DEFAULT_WORD_DURATION);
  }, 0);

  const updatedOrig: Beat = {
    ...orig,
    text: firstHalf.map((w) => w.displayText).join(" "),
    renderStale: true,
    takes: orig.takes.map((t) =>
      t.id === orig.activeTakeId
        ? { ...t, durationSec: Math.max(0.4, +firstDuration.toFixed(1)) }
        : t,
    ),
  };

  const newBeat: Beat = {
    id: newBeatId,
    chapterId: orig.chapterId,
    num: String(beatIdx + 2).padStart(2, "0"),
    title: input.newTitle.trim() || `${orig.title} (Part 2)`,
    text: secondHalf.map((w) => w.displayText).join(" "),
    voiceSource: "tts",
    activeTakeId: takeId,
    takes: [
      {
        id: takeId,
        label: "Kokoro TTS",
        source: "tts",
        durationSec: Math.max(0.4, +(secondHalf.length * DEFAULT_WORD_DURATION).toFixed(1)),
        lufs: -16.0,
        createdAt: "Now",
      },
    ],
    pauseAfter: { kind: "synthetic", durationSec: 0.6, trimOffsetSec: 0 },
    keep: resolved.keep,
    handoffMode: "Keep canvas",
    renderStale: true,
    approved: false,
    startFrom: resolved.startFrom,
    sceneKind: resolved.sceneKind,
  };

  const nextBeats = [
    ...project.beats.slice(0, beatIdx),
    updatedOrig,
    newBeat,
    ...project.beats.slice(beatIdx + 1),
  ];

  const nextWords = project.words.map((w) =>
    secondIds.has(w.id) ? { ...w, beatId: newBeatId } : w,
  );

  const nextCues: Cue[] = project.cues.map((cue) => {
    if (cue.beatId !== orig.id) return cue;
    if (cue.anchor.kind === "word_span") {
      const startInFirst = firstIds.has(cue.anchor.startWordId);
      const endInFirst = firstIds.has(cue.anchor.endWordId);
      const startInSecond = secondIds.has(cue.anchor.startWordId);
      const endInSecond = secondIds.has(cue.anchor.endWordId);

      if (startInSecond && endInSecond) {
        return { ...cue, beatId: newBeatId };
      }
      if ((startInFirst && endInSecond) || (startInSecond && endInFirst)) {
        return { ...cue, bindingStatus: "needs_rebind" };
      }
    }
    return cue;
  });

  const recomputed = recomputeProjectTimings({
    ...project,
    beats: nextBeats,
    words: nextWords,
    cues: nextCues,
    updatedAt: "Just now",
  });

  return { project: recomputed, newBeatId };
}
