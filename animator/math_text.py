from __future__ import annotations

import matplotlib
import skia
from matplotlib.font_manager import FontProperties
from matplotlib.mathtext import MathTextParser

# Use bundled Computer Modern fonts without requiring a LaTeX installation.
matplotlib.rcParams["mathtext.fontset"] = "cm"

_PARSER = MathTextParser("path")
_TYPEFACE_CACHE: dict[str, skia.Typeface] = {}
_PATH_CACHE: dict[tuple[str, float], tuple[skia.Path, float, float]] = {}
_GLYPH_PATHS_CACHE: dict[tuple[str, float], tuple[list[skia.Path], float, float]] = {}

# Calibrated against Manim CE 1080p renders (CreateCircle.mp4).
BASE_FONT_PT_AT_1080P = 65.0


def _get_typeface(font_path: str) -> skia.Typeface:
    tf = _TYPEFACE_CACHE.get(font_path)
    if tf is None:
        tf = skia.Typeface.MakeFromFile(font_path)
        if tf is None:
            raise RuntimeError(f"Failed to load font file: {font_path}")
        _TYPEFACE_CACHE[font_path] = tf
    return tf


def build_math_path(tex: str, font_size_pt: float) -> tuple[skia.Path, float, float]:
    """Return a centered Skia vector path and (width_px, height_px) for a math expression."""
    key = (tex, round(font_size_pt, 3))
    cached = _PATH_CACHE.get(key)
    if cached is not None:
        return cached

    res = _PARSER.parse(f"${tex}$", dpi=72, prop=FontProperties(size=font_size_pt))
    combined = skia.Path()

    for ft, size, _char_code, glyph_idx, x, y in res.glyphs:
        tf = _get_typeface(ft.fname)
        font = skia.Font(tf, float(size))
        gp = font.getPath(int(glyph_idx))
        if gp is None:
            continue
        # MathTextParser uses +y up; Skia canvas uses +y down.
        m = skia.Matrix.Translate(float(x), float(-y))
        combined.addPath(gp, m)

    # Also support horizontal bars / fraction rules if present in future scenes.
    for rx, ry, rw, rh in res.rects:
        rect = skia.Rect.MakeXYWH(float(rx), float(-(ry + rh)), float(rw), float(rh))
        combined.addRect(rect)

    bounds = combined.getBounds()
    cx = (bounds.left() + bounds.right()) * 0.5
    cy = (bounds.top() + bounds.bottom()) * 0.5
    centered = skia.Path()
    centered.addPath(combined, skia.Matrix.Translate(-cx, -cy))

    result = (centered, float(bounds.width()), float(bounds.height()))
    _PATH_CACHE[key] = result
    return result


def build_math_glyph_paths(tex: str, font_size_pt: float) -> tuple[list[skia.Path], float, float]:
    """Return individually positioned glyph paths centered on the full expression bounds."""
    key = (tex, round(font_size_pt, 3))
    cached = _GLYPH_PATHS_CACHE.get(key)
    if cached is not None:
        return cached

    res = _PARSER.parse(f"${tex}$", dpi=72, prop=FontProperties(size=font_size_pt))
    raw_paths: list[skia.Path] = []
    combined = skia.Path()

    for ft, size, _char_code, glyph_idx, x, y in res.glyphs:
        tf = _get_typeface(ft.fname)
        font = skia.Font(tf, float(size))
        gp = font.getPath(int(glyph_idx))
        glyph_path = skia.Path()
        if gp is not None:
            # MathTextParser uses +y up; Skia canvas uses +y down.
            m = skia.Matrix.Translate(float(x), float(-y))
            glyph_path.addPath(gp, m)
            combined.addPath(glyph_path)
        raw_paths.append(glyph_path)

    for rx, ry, rw, rh in res.rects:
        rect = skia.Rect.MakeXYWH(float(rx), float(-(ry + rh)), float(rw), float(rh))
        rect_path = skia.Path()
        rect_path.addRect(rect)
        raw_paths.append(rect_path)
        combined.addRect(rect)

    bounds = combined.getBounds()
    cx = (bounds.left() + bounds.right()) * 0.5
    cy = (bounds.top() + bounds.bottom()) * 0.5
    shift = skia.Matrix.Translate(-cx, -cy)

    centered_paths: list[skia.Path] = []
    for p in raw_paths:
        cp = skia.Path()
        cp.addPath(p, shift)
        centered_paths.append(cp)

    result = (centered_paths, float(bounds.width()), float(bounds.height()))
    _GLYPH_PATHS_CACHE[key] = result
    return result
