import type { Beat, Cue, Project, PronunciationEntry, WordToken } from "../types/studio";

const BUILTIN_MATH_MAP: Record<string, string> = {
  "∠BAC": "angle B A C",
  "∠ABC": "angle A B C",
  "∠ACB": "angle A C B",
  "∠TPQ": "angle T P Q",
  "△ABC": "triangle A B C",
  "90°": "90 degrees",
  "180°": "180 degrees",
  "360°": "360 degrees",
  "2x": "2 x",
  "3x": "3 x",
  "5x": "5 x",
  "x²": "x squared",
  "r²": "r squared",
  "π": "pi",
  "+": "plus",
  "=": "equals",
};

function stripEdgePunct(raw: string): { core: string; trail: string } {
  const m = raw.match(/^([^.,!?;:]+)([.,!?;:]*)$/);
  if (!m) return { core: raw, trail: "" };
  return { core: m[1], trail: m[2] };
}

export function normalizeMathSpeech(
  token: string,
  dict: PronunciationEntry[],
): string {
  const { core } = stripEdgePunct(token);
  const custom = dict.find((d) => d.symbol === token || d.symbol === core);
  if (custom) return custom.spoken;
  if (BUILTIN_MATH_MAP[core]) return BUILTIN_MATH_MAP[core];
  if (/^\d+°$/.test(core)) return `${core.slice(0, -1)} degrees`;
  if (/^∠[A-Z]{2,3}$/.test(core)) return `angle ${core.slice(1).split("").join(" ")}`;
  if (/^△[A-Z]{3}$/.test(core)) return `triangle ${core.slice(1).split("").join(" ")}`;
  if (/^\d+x$/.test(core)) return `${core.slice(0, -1)} x`;
  if (/^[a-zA-Z]²$/.test(core)) return `${core[0]} squared`;
  if (/^[a-zA-Z]³$/.test(core)) return `${core[0]} cubed`;
  return core;
}

export function hasMathNotation(
  token: WordToken,
  dict: PronunciationEntry[],
): boolean {
  if (token.spokenOverride) return true;
  const { core } = stripEdgePunct(token.displayText);
  return normalizeMathSpeech(token.displayText, dict) !== core;
}

export function effectiveSpoken(
  token: WordToken,
  dict: PronunciationEntry[],
): string {
  return token.spokenOverride ?? normalizeMathSpeech(token.displayText, dict);
}

export function getBeatTimingBounds(
  beat: Beat,
  words: WordToken[],
): { start: number; end: number; speechEnd: number; pauseStart: number; pauseEnd: number } {
  const bw = words.filter((w) => w.beatId === beat.id);
  const speechStart = bw.length ? bw[0].start : 0;
  const speechEnd = bw.length ? bw[bw.length - 1].end : speechStart + 1;
  const effectivePause = Math.max(0, beat.pauseAfter.durationSec + beat.pauseAfter.trimOffsetSec);
  return {
    start: speechStart,
    end: +(speechEnd + effectivePause).toFixed(2),
    speechEnd,
    pauseStart: speechEnd,
    pauseEnd: +(speechEnd + effectivePause).toFixed(2),
  };
}

export function getProjectDuration(project: Project): number {
  if (!project.beats.length) return 10;
  let maxEnd = 0;
  for (const beat of project.beats) {
    const b = getBeatTimingBounds(beat, project.words);
    if (b.end > maxEnd) maxEnd = b.end;
  }
  return Math.max(1, +maxEnd.toFixed(2));
}

export function getCueTimes(
  cue: Cue,
  beats: Beat[],
  words: WordToken[],
): { start: number; end: number; duration: number; startLabel: string; endLabel: string } {
  if (cue.anchor.kind === "pause_after") {
    const anchorBeatId = cue.anchor.beatId;
    const beat = beats.find((b) => b.id === anchorBeatId);
    if (!beat) {
      return { start: 0, end: 0.5, duration: 0.5, startLabel: "[pause]", endLabel: "" };
    }
    const bounds = getBeatTimingBounds(beat, words);
    const effPause = Math.max(0.1, beat.pauseAfter.durationSec + beat.pauseAfter.trimOffsetSec);
    return {
      start: bounds.pauseStart,
      end: +(bounds.pauseStart + effPause).toFixed(2),
      duration: +effPause.toFixed(2),
      startLabel: `[pause ${effPause.toFixed(1)}s]`,
      endLabel: "",
    };
  }

  const { startWordId, endWordId, fallbackStartText, fallbackEndText } = cue.anchor;
  const sw = words.find((w) => w.id === startWordId);
  const ew = words.find((w) => w.id === endWordId);
  if (!sw || !ew) {
    const beat = beats.find((b) => b.id === cue.beatId);
    const fallbackStart = beat ? getBeatTimingBounds(beat, words).start : 0;
    return {
      start: fallbackStart,
      end: +(fallbackStart + 1.0).toFixed(2),
      duration: 1.0,
      startLabel: fallbackStartText,
      endLabel: fallbackEndText,
    };
  }

  const s = Math.min(sw.start, ew.start);
  const e = Math.max(sw.end, ew.end);
  return {
    start: s,
    end: e,
    duration: +(e - s).toFixed(2),
    startLabel: sw.displayText,
    endLabel: ew.displayText,
  };
}

/**
 * Re-tokenizes an edited beat while keeping WordToken IDs stable for matching tokens.
 * Marks any cue whose bound startWordId or endWordId was removed as "needs_rebind",
 * and marks the beat renderStale = true.
 */
export function reconcileEditedBeat(
  project: Project,
  beatId: string,
  newText: string,
): Project {
  const cleaned = newText.trim();
  if (!cleaned) return project;

  const oldBeatWords = project.words.filter((w) => w.beatId === beatId);
  const newRawTokens = cleaned.split(/\s+/).filter(Boolean);

  // Preserve original timing envelope of this beat
  const tStart = oldBeatWords.length ? oldBeatWords[0].start : 0;
  const tEnd = oldBeatWords.length
    ? oldBeatWords[oldBeatWords.length - 1].end
    : tStart + Math.max(2, newRawTokens.length * 0.36);
  const step = Math.max(0.18, (tEnd - tStart) / Math.max(1, newRawTokens.length));

  // Greedy ordered match to preserve stable word IDs across edits
  const usedIds = new Set<string>();
  let seq = project.nextWordSeq;
  let searchFrom = 0;

  const nextBeatWords: WordToken[] = newRawTokens.map((raw, idx) => {
    let matched: WordToken | undefined;
    for (let j = searchFrom; j < oldBeatWords.length; j++) {
      if (
        !usedIds.has(oldBeatWords[j].id) &&
        oldBeatWords[j].displayText.toLowerCase() === raw.toLowerCase()
      ) {
        matched = oldBeatWords[j];
        searchFrom = j + 1;
        break;
      }
    }
    if (!matched) {
      for (let j = 0; j < oldBeatWords.length; j++) {
        if (
          !usedIds.has(oldBeatWords[j].id) &&
          oldBeatWords[j].displayText.toLowerCase() === raw.toLowerCase()
        ) {
          matched = oldBeatWords[j];
          break;
        }
      }
    }

    const start = +(tStart + idx * step).toFixed(2);
    const end = +(tStart + (idx + 1) * step).toFixed(2);

    if (matched) {
      usedIds.add(matched.id);
      return {
        ...matched,
        displayText: raw,
        spokenText: normalizeMathSpeech(raw, project.pronunciationDict),
        start,
        end,
      };
    }

    const newId = `w_${String(seq++).padStart(3, "0")}`;
    return {
      id: newId,
      beatId,
      displayText: raw,
      spokenText: normalizeMathSpeech(raw, project.pronunciationDict),
      start,
      end,
      confidence: 0.99,
    };
  });

  // Replace beat's words inline in original ordering
  const firstIdx = project.words.findIndex((w) => w.beatId === beatId);
  const withoutBeat = project.words.filter((w) => w.beatId !== beatId);
  const nextWords =
    firstIdx === -1
      ? [...withoutBeat, ...nextBeatWords]
      : [
          ...withoutBeat.slice(0, Math.min(firstIdx, withoutBeat.length)),
          ...nextBeatWords,
          ...withoutBeat.slice(Math.min(firstIdx, withoutBeat.length)),
        ];

  const validWordIds = new Set(nextWords.map((w) => w.id));

  const nextCues: Cue[] = project.cues.map((cue) => {
    if (cue.beatId !== beatId || cue.anchor.kind !== "word_span") return cue;
    const intact =
      validWordIds.has(cue.anchor.startWordId) &&
      validWordIds.has(cue.anchor.endWordId);
    return {
      ...cue,
      bindingStatus: intact ? "bound" : "needs_rebind",
    };
  });

  const nextBeats: Beat[] = project.beats.map((b) =>
    b.id === beatId ? { ...b, text: cleaned, renderStale: true } : b,
  );

  return {
    ...project,
    beats: nextBeats,
    words: nextWords,
    cues: nextCues,
    nextWordSeq: seq,
    updatedAt: "Just now",
  };
}
