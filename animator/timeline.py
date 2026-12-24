from __future__ import annotations

import json
from dataclasses import dataclass
from pathlib import Path
from typing import Any


@dataclass
class BeatTiming:
    id: str
    start: float
    end: float
    duration: float
    pause_start: float
    pause_end: float
    pause_duration: float
    text: str


@dataclass
class SpanTiming:
    start: float
    end: float
    duration: float
    start_text: str
    end_text: str

    def __enter__(self) -> SpanTiming:
        return self

    def __exit__(self, exc_type: Any, exc: Any, tb: Any) -> None:
        return None


@dataclass(frozen=True)
class _WordTiming:
    id: str
    beat_id: str
    text: str
    start: float
    end: float


def _pick_key(mapping: dict[str, Any], *keys: str, default: Any = None) -> Any:
    for key in keys:
        if key in mapping and mapping[key] is not None:
            return mapping[key]
    return default


def _parse_pause_duration(beat_data: dict[str, Any]) -> float:
    pause_raw = _pick_key(beat_data, "pauseAfter", "pause_after")
    if isinstance(pause_raw, dict):
        dur = float(_pick_key(pause_raw, "durationSec", "duration_sec", "duration", default=0.0))
        trim = float(_pick_key(pause_raw, "trimOffsetSec", "trim_offset_sec", default=0.0))
        return max(0.0, dur + trim)
    if isinstance(pause_raw, (int, float)):
        return max(0.0, float(pause_raw))
    explicit = _pick_key(beat_data, "pauseDuration", "pause_duration")
    if explicit is not None:
        return max(0.0, float(explicit))
    return 0.0


class TimelineContext:
    def __init__(
        self,
        beats: dict[str, BeatTiming],
        words: dict[str, _WordTiming],
    ) -> None:
        self._beats: dict[str, BeatTiming] = beats
        self._words: dict[str, _WordTiming] = words

    @classmethod
    def from_file(cls, path: str | Path) -> TimelineContext:
        data = json.loads(Path(path).read_text(encoding="utf-8"))
        return cls.from_dict(data)

    @classmethod
    def from_dict(cls, data: dict[str, Any]) -> TimelineContext:
        words_by_id: dict[str, _WordTiming] = {}
        words_by_beat: dict[str, list[_WordTiming]] = {}
        beat_order_from_words: list[str] = []

        for raw_word in data.get("words") or []:
            wid = str(raw_word["id"])
            beat_id = str(_pick_key(raw_word, "beatId", "beat_id", default=""))
            text = str(_pick_key(raw_word, "displayText", "display_text", "word", "text", default=""))
            start = float(raw_word["start"])
            end = float(raw_word["end"])
            entry = _WordTiming(id=wid, beat_id=beat_id, text=text, start=start, end=end)
            words_by_id[wid] = entry
            if beat_id:
                if beat_id not in words_by_beat:
                    words_by_beat[beat_id] = []
                    beat_order_from_words.append(beat_id)
                words_by_beat[beat_id].append(entry)

        beats: dict[str, BeatTiming] = {}
        cursor = 0.0

        for raw_beat in data.get("beats") or []:
            bid = str(_pick_key(raw_beat, "id", "beatId", "beat_id"))
            text = str(_pick_key(raw_beat, "text", default=""))
            pause_dur = _parse_pause_duration(raw_beat)
            beat_words = words_by_beat.get(bid, [])

            raw_start = _pick_key(raw_beat, "start")
            raw_end = _pick_key(raw_beat, "end")
            if beat_words:
                start = min(w.start for w in beat_words)
                end = max(w.end for w in beat_words)
                if not text:
                    text = " ".join(w.text for w in beat_words)
            elif raw_start is not None and raw_end is not None:
                start = float(raw_start)
                end = float(raw_end)
            else:
                dur = float(_pick_key(raw_beat, "durationSec", "duration_sec", "duration", default=0.0))
                start = cursor
                end = start + max(0.0, dur)

            raw_pause_start = _pick_key(raw_beat, "pauseStart", "pause_start")
            raw_pause_end = _pick_key(raw_beat, "pauseEnd", "pause_end")
            pause_start = float(raw_pause_start) if raw_pause_start is not None else end
            pause_end = float(raw_pause_end) if raw_pause_end is not None else pause_start + pause_dur
            pause_duration = max(0.0, pause_end - pause_start)

            beats[bid] = BeatTiming(
                id=bid,
                start=start,
                end=end,
                duration=max(0.0, end - start),
                pause_start=pause_start,
                pause_end=pause_end,
                pause_duration=pause_duration,
                text=text,
            )
            cursor = pause_end

        if not beats and beat_order_from_words:
            for bid in beat_order_from_words:
                beat_words = words_by_beat[bid]
                start = min(w.start for w in beat_words)
                end = max(w.end for w in beat_words)
                beats[bid] = BeatTiming(
                    id=bid,
                    start=start,
                    end=end,
                    duration=max(0.0, end - start),
                    pause_start=end,
                    pause_end=end,
                    pause_duration=0.0,
                    text=" ".join(w.text for w in beat_words),
                )

        return cls(beats=beats, words=words_by_id)

    def beat(self, beat_id: str) -> BeatTiming:
        if beat_id not in self._beats:
            raise KeyError(f"Unknown beat_id {beat_id!r}. Available: {list(self._beats)}")
        return self._beats[beat_id]

    def beat_range(self, beat_id: str) -> tuple[float, float]:
        b = self.beat(beat_id)
        return (b.start, b.pause_end)

    def word_span(self, start_word_id: str, end_word_id: str) -> SpanTiming:
        if start_word_id not in self._words:
            raise KeyError(f"Unknown start_word_id {start_word_id!r}")
        if end_word_id not in self._words:
            raise KeyError(f"Unknown end_word_id {end_word_id!r}")
        w_start = self._words[start_word_id]
        w_end = self._words[end_word_id]
        first, last = (w_start, w_end) if w_start.start <= w_end.start else (w_end, w_start)
        start = min(first.start, last.start)
        end = max(first.end, last.end)
        return SpanTiming(
            start=start,
            end=end,
            duration=max(0.0, end - start),
            start_text=first.text,
            end_text=last.text,
        )

    def pause_after(self, beat_id: str) -> SpanTiming:
        b = self.beat(beat_id)
        return SpanTiming(
            start=b.pause_start,
            end=b.pause_end,
            duration=b.pause_duration,
            start_text="",
            end_text="",
        )
