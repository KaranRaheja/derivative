from __future__ import annotations

import math

import numpy as np
import skia

# Manim CE palette
GREY: tuple[int, int, int] = (75, 78, 83)       # #4B4E53
RED: tuple[int, int, int] = (252, 98, 85)       # #FC6255
GREEN: tuple[int, int, int] = (131, 193, 103)   # #83C167
YELLOW: tuple[int, int, int] = (255, 255, 0)    # #FFFF00
BLACK: tuple[int, int, int] = (0, 0, 0)


def clamp01(t: float) -> float:
    if t <= 0.0:
        return 0.0
    if t >= 1.0:
        return 1.0
    return t


def linear(t: float) -> float:
    return clamp01(t)


def _sigmoid(x: float) -> float:
    return 1.0 / (1.0 + math.exp(-x))


def smooth(t: float, inflection: float = 10.0) -> float:
    """Normalized sigmoid matching Manim CE's default smooth rate function."""
    t = clamp01(t)
    error = _sigmoid(-inflection / 2.0)
    return clamp01((_sigmoid(inflection * (t - 0.5)) - error) / (1.0 - 2.0 * error))


def there_and_back(t: float, inflection: float = 10.0) -> float:
    t = clamp01(t)
    new_t = 2.0 * t if t < 0.5 else 2.0 * (1.0 - t)
    return smooth(new_t, inflection=inflection)


def lerp(a: float, b: float, t: float) -> float:
    return a + (b - a) * t


def lerp_vec(a: np.ndarray, b: np.ndarray, t: float) -> np.ndarray:
    return a + (b - a) * t


def lerp_color(
    c1: tuple[int, int, int],
    c2: tuple[int, int, int],
    t: float,
) -> tuple[int, int, int]:
    t = clamp01(t)
    return (
        int(round(c1[0] + (c2[0] - c1[0]) * t)),
        int(round(c1[1] + (c2[1] - c1[1]) * t)),
        int(round(c1[2] + (c2[2] - c1[2]) * t)),
    )


def skia_color(rgb: tuple[int, int, int], opacity: float = 1.0) -> int:
    a = int(round(clamp01(opacity) * 255))
    return skia.Color(int(rgb[0]), int(rgb[1]), int(rgb[2]), a)


def extract_subpath(path: skia.Path, start_frac: float, end_frac: float) -> skia.Path:
    """Extract [start_frac, end_frac] by global arc length across all contours."""
    start_frac = clamp01(start_frac)
    end_frac = clamp01(end_frac)
    if end_frac <= start_frac:
        return skia.Path()
    if start_frac <= 0.0 and end_frac >= 1.0:
        return path

    measure = skia.PathMeasure(path, False)
    lengths: list[float] = []
    while True:
        length = measure.getLength()
        if length > 0.0:
            lengths.append(length)
        if not measure.nextContour():
            break

    total = sum(lengths)
    if total <= 0.0:
        return skia.Path()

    target_start = start_frac * total
    target_end = end_frac * total

    dst = skia.Path()
    measure = skia.PathMeasure(path, False)
    cursor = 0.0
    while True:
        length = measure.getLength()
        if length > 0.0:
            seg_start = max(cursor, target_start)
            seg_end = min(cursor + length, target_end)
            if seg_end > seg_start:
                measure.getSegment(seg_start - cursor, seg_end - cursor, dst, True)
            cursor += length
        if cursor >= target_end or not measure.nextContour():
            break
    return dst
