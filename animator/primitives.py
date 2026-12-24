from __future__ import annotations

import math
import os
from dataclasses import dataclass

import matplotlib
import numpy as np
import skia

from .easing import GREY, RED, extract_subpath, lerp_color, skia_color
from .effects import StyleEffects, make_sketch_path_effect
from .math_text import BASE_FONT_PT_AT_1080P, build_math_glyph_paths, build_math_path

_UI_TYPEFACE_CACHE: dict[bool, skia.Typeface] = {}


def _get_ui_typeface(bold: bool) -> skia.Typeface:
    tf = _UI_TYPEFACE_CACHE.get(bold)
    if tf is None:
        fname = "DejaVuSans-Bold.ttf" if bold else "DejaVuSans.ttf"
        path = os.path.join(matplotlib.get_data_path(), "fonts", "ttf", fname)
        tf = skia.Typeface.MakeFromFile(path)
        if tf is None:
            raise RuntimeError(f"Failed to load UI font file: {path}")
        _UI_TYPEFACE_CACHE[bold] = tf
    return tf

FRAME_HEIGHT = 8.0
DEFAULT_STROKE_WIDTH = 4.0  # Manim CE units; maps to ~5.4 px at 1080p.


def _vec2(pt: tuple[float, float] | np.ndarray) -> np.ndarray:
    return np.array([float(pt[0]), float(pt[1])], dtype=float)


def normalize(v: np.ndarray) -> np.ndarray:
    n = float(np.linalg.norm(v))
    if n < 1e-12:
        return np.zeros(2, dtype=float)
    return v / n


def rotate_vec(v: np.ndarray, angle: float) -> np.ndarray:
    c, s = math.cos(angle), math.sin(angle)
    return np.array([v[0] * c - v[1] * s, v[0] * s + v[1] * c], dtype=float)


def ccw_sweep(start_angle: float, end_angle: float) -> float:
    return (end_angle - start_angle) % (2.0 * math.pi)


def interior_sector_angles(center: np.ndarray, p1: np.ndarray, p2: np.ndarray) -> tuple[float, float]:
    """Return (start_angle, sweep_angle) for the smaller angle (<= pi) between rays center->p1 and center->p2."""
    a1 = math.atan2(p1[1] - center[1], p1[0] - center[0])
    a2 = math.atan2(p2[1] - center[1], p2[0] - center[0])
    sweep = (a2 - a1) % (2.0 * math.pi)
    if sweep <= math.pi:
        return a1, sweep
    return a2, 2.0 * math.pi - sweep


@dataclass
class Viewport:
    width: int
    height: int
    style_effects: StyleEffects | None = None

    @property
    def short_side(self) -> int:
        return min(self.width, self.height)

    @property
    def scale_1080p(self) -> float:
        return self.short_side / 1080.0

    @property
    def px_per_unit(self) -> float:
        return self.short_side / FRAME_HEIGHT

    @property
    def stroke_px(self) -> float:
        return 5.4 * self.scale_1080p

    @property
    def world_width(self) -> float:
        return self.width / self.px_per_unit

    @property
    def world_height(self) -> float:
        return self.height / self.px_per_unit

    @property
    def is_portrait(self) -> bool:
        return self.height > self.width

    def to_screen(self, pt: np.ndarray) -> tuple[float, float]:
        s = self.px_per_unit
        return (self.width * 0.5 + float(pt[0]) * s, self.height * 0.5 - float(pt[1]) * s)

    def stroke_width_px(self, manim_stroke_width: float) -> float:
        return manim_stroke_width * (self.stroke_px / DEFAULT_STROKE_WIDTH)


def _geom_seed(tag: int, *values: float) -> int:
    acc = (tag * 2654435761) & 0x7FFFFFFF
    for v in values:
        q = int(round(float(v) * 1000.0)) & 0xFFFFFFFF
        acc = ((acc * 1664525) + q + 1013904223) & 0x7FFFFFFF
    return acc if acc != 0 else 1


def _apply_sketch_paint(paint: skia.Paint, vp: Viewport, seed: int) -> None:
    fx = vp.style_effects
    if fx is None or fx.sketchiness <= 0.01:
        return
    pe = make_sketch_path_effect(fx.sketchiness, vp.scale_1080p, seed=seed)
    if pe is not None:
        paint.setPathEffect(pe)


def _draw_sketched_path(
    canvas: skia.Canvas,
    path: skia.Path,
    paint: skia.Paint,
    color: tuple[int, int, int],
    opacity: float,
    vp: Viewport,
    seed: int,
) -> None:
    _apply_sketch_paint(paint, vp, seed)
    canvas.drawPath(path, paint)
    fx = vp.style_effects
    if fx is not None and fx.sketchiness > 0.35:
        sk = fx.sketchiness
        pe2 = make_sketch_path_effect(sk, vp.scale_1080p, seed=seed + 17)
        if pe2 is not None:
            angle = ((seed % 360) * math.pi) / 180.0
            mag = 0.6 * sk * vp.scale_1080p
            dx = math.cos(angle) * mag
            dy = math.sin(angle) * mag
            paint2 = skia.Paint(
                AntiAlias=True,
                Style=skia.Paint.kStroke_Style,
                StrokeWidth=paint.getStrokeWidth(),
                StrokeCap=paint.getStrokeCap(),
                StrokeJoin=paint.getStrokeJoin(),
                Color=skia_color(color, opacity * 0.28 * sk),
            )
            paint2.setPathEffect(pe2)
            canvas.save()
            canvas.translate(dx, dy)
            canvas.drawPath(path, paint2)
            canvas.restore()


class Mobject:
    def __init__(
        self,
        color: tuple[int, int, int] = GREY,
        opacity: float = 1.0,
        z_index: int = 0,
    ) -> None:
        self.color: tuple[int, int, int] = color
        self.opacity: float = opacity
        self.visible: bool = False
        self.scale: float = 1.0
        self.scale_pivot: np.ndarray | None = None
        self.z_index: int = z_index
        self.draw_start: float = 0.0
        self.draw_end: float = 1.0

    def world_bounds(self, vp: Viewport) -> tuple[float, float, float, float]:
        return (0.0, 0.0, 0.0, 0.0)

    def world_center(self, vp: Viewport) -> np.ndarray:
        x0, y0, x1, y1 = self.world_bounds(vp)
        return np.array([(x0 + x1) * 0.5, (y0 + y1) * 0.5], dtype=float)

    def _begin_transform(self, canvas: skia.Canvas, vp: Viewport) -> None:
        canvas.save()
        if self.scale != 1.0:
            pivot = self.scale_pivot if self.scale_pivot is not None else self.world_center(vp)
            px, py = vp.to_screen(pivot)
            canvas.translate(px, py)
            canvas.scale(self.scale, self.scale)
            canvas.translate(-px, -py)

    def draw(self, canvas: skia.Canvas, vp: Viewport) -> None:
        raise NotImplementedError


class Group:
    """Logical container for applying animations (e.g. Indicate) around a shared center."""

    def __init__(self, *members: Mobject) -> None:
        self.members: list[Mobject] = list(members)

    def world_bounds(self, vp: Viewport) -> tuple[float, float, float, float]:
        xs0, ys0, xs1, ys1 = [], [], [], []
        for m in self.members:
            x0, y0, x1, y1 = m.world_bounds(vp)
            xs0.append(x0)
            ys0.append(y0)
            xs1.append(x1)
            ys1.append(y1)
        return (min(xs0), min(ys0), max(xs1), max(ys1))

    def world_center(self, vp: Viewport) -> np.ndarray:
        x0, y0, x1, y1 = self.world_bounds(vp)
        return np.array([(x0 + x1) * 0.5, (y0 + y1) * 0.5], dtype=float)


class Circle(Mobject):
    def __init__(
        self,
        radius: float,
        center: tuple[float, float] | np.ndarray = (0.0, 0.0),
        color: tuple[int, int, int] = GREY,
        stroke_width: float = DEFAULT_STROKE_WIDTH,
        z_index: int = 0,
    ) -> None:
        super().__init__(color=color, opacity=1.0, z_index=z_index)
        self.radius = float(radius)
        self.center = _vec2(center)
        self.stroke_width = float(stroke_width)

    def point_at_angle(self, angle: float) -> np.ndarray:
        return self.center + self.radius * np.array([math.cos(angle), math.sin(angle)], dtype=float)

    def world_bounds(self, vp: Viewport) -> tuple[float, float, float, float]:
        return (
            float(self.center[0]) - self.radius,
            float(self.center[1]) - self.radius,
            float(self.center[0]) + self.radius,
            float(self.center[1]) + self.radius,
        )

    def draw(self, canvas: skia.Canvas, vp: Viewport) -> None:
        if not self.visible or self.opacity <= 0.001 or self.scale <= 1e-4 or self.draw_end <= self.draw_start:
            return
        cx, cy = vp.to_screen(self.center)
        r = self.radius * vp.px_per_unit
        path = skia.Path()
        path.addCircle(cx, cy, r)
        path = extract_subpath(path, self.draw_start, self.draw_end)

        paint = skia.Paint(
            AntiAlias=True,
            Style=skia.Paint.kStroke_Style,
            StrokeWidth=vp.stroke_width_px(self.stroke_width),
            StrokeCap=skia.Paint.kRound_Cap,
            Color=skia_color(self.color, self.opacity),
        )
        seed = _geom_seed(1, self.center[0], self.center[1], self.radius)
        self._begin_transform(canvas, vp)
        _draw_sketched_path(canvas, path, paint, self.color, self.opacity, vp, seed)
        canvas.restore()


class Line(Mobject):
    def __init__(
        self,
        start: tuple[float, float] | np.ndarray,
        end: tuple[float, float] | np.ndarray,
        color: tuple[int, int, int] = GREY,
        stroke_width: float = DEFAULT_STROKE_WIDTH,
        z_index: int = 2,
    ) -> None:
        super().__init__(color=color, opacity=1.0, z_index=z_index)
        self.start = _vec2(start)
        self.end = _vec2(end)
        self.stroke_width = float(stroke_width)

    def get_start(self) -> np.ndarray:
        return self.start.copy()

    def get_end(self) -> np.ndarray:
        return self.end.copy()

    def get_center(self) -> np.ndarray:
        return 0.5 * (self.start + self.end)

    def get_angle(self) -> float:
        d = self.end - self.start
        return math.atan2(float(d[1]), float(d[0]))

    def world_bounds(self, vp: Viewport) -> tuple[float, float, float, float]:
        return (
            float(min(self.start[0], self.end[0])),
            float(min(self.start[1], self.end[1])),
            float(max(self.start[0], self.end[0])),
            float(max(self.start[1], self.end[1])),
        )

    def draw(self, canvas: skia.Canvas, vp: Viewport) -> None:
        if not self.visible or self.opacity <= 0.001 or self.scale <= 1e-4 or self.draw_end <= self.draw_start:
            return
        x0, y0 = vp.to_screen(self.start)
        x1, y1 = vp.to_screen(self.end)
        path = skia.Path()
        path.moveTo(x0, y0)
        path.lineTo(x1, y1)
        path = extract_subpath(path, self.draw_start, self.draw_end)

        paint = skia.Paint(
            AntiAlias=True,
            Style=skia.Paint.kStroke_Style,
            StrokeWidth=vp.stroke_width_px(self.stroke_width),
            StrokeCap=skia.Paint.kRound_Cap,
            Color=skia_color(self.color, self.opacity),
        )
        seed = _geom_seed(2, self.start[0], self.start[1], self.end[0], self.end[1])
        self._begin_transform(canvas, vp)
        _draw_sketched_path(canvas, path, paint, self.color, self.opacity, vp, seed)
        canvas.restore()


class Arc(Mobject):
    def __init__(
        self,
        radius: float,
        start_angle: float,
        angle: float,
        center: tuple[float, float] | np.ndarray = (0.0, 0.0),
        color: tuple[int, int, int] = GREY,
        stroke_width: float = DEFAULT_STROKE_WIDTH,
        z_index: int = 2,
    ) -> None:
        super().__init__(color=color, opacity=1.0, z_index=z_index)
        self.radius = float(radius)
        self.start_angle = float(start_angle)
        self.angle = float(angle)
        self.center = _vec2(center)
        self.stroke_width = float(stroke_width)

    def world_bounds(self, vp: Viewport) -> tuple[float, float, float, float]:
        steps = 48
        pts = [
            self.center + self.radius * np.array([math.cos(a), math.sin(a)])
            for a in np.linspace(self.start_angle, self.start_angle + self.angle, steps)
        ]
        xs = [float(p[0]) for p in pts]
        ys = [float(p[1]) for p in pts]
        return (min(xs), min(ys), max(xs), max(ys))

    def draw(self, canvas: skia.Canvas, vp: Viewport) -> None:
        if not self.visible or self.opacity <= 0.001 or self.scale <= 1e-4 or self.draw_end <= self.draw_start:
            return
        cx, cy = vp.to_screen(self.center)
        r = self.radius * vp.px_per_unit
        rect = skia.Rect.MakeLTRB(cx - r, cy - r, cx + r, cy + r)
        path = skia.Path()
        # Skia +y points down, so negate both start and sweep angles.
        path.addArc(rect, -math.degrees(self.start_angle), -math.degrees(self.angle))
        path = extract_subpath(path, self.draw_start, self.draw_end)

        paint = skia.Paint(
            AntiAlias=True,
            Style=skia.Paint.kStroke_Style,
            StrokeWidth=vp.stroke_width_px(self.stroke_width),
            StrokeCap=skia.Paint.kRound_Cap,
            Color=skia_color(self.color, self.opacity),
        )
        seed = _geom_seed(3, self.center[0], self.center[1], self.radius, self.start_angle, self.angle)
        self._begin_transform(canvas, vp)
        _draw_sketched_path(canvas, path, paint, self.color, self.opacity, vp, seed)
        canvas.restore()


class Dot(Mobject):
    def __init__(
        self,
        point: tuple[float, float] | np.ndarray,
        radius: float = 0.05,
        color: tuple[int, int, int] = GREY,
        z_index: int = 3,
    ) -> None:
        super().__init__(color=color, opacity=1.0, z_index=z_index)
        self.point = _vec2(point)
        self.radius = float(radius)

    def world_bounds(self, vp: Viewport) -> tuple[float, float, float, float]:
        return (
            float(self.point[0]) - self.radius,
            float(self.point[1]) - self.radius,
            float(self.point[0]) + self.radius,
            float(self.point[1]) + self.radius,
        )

    def draw(self, canvas: skia.Canvas, vp: Viewport) -> None:
        if not self.visible or self.opacity <= 0.001 or self.scale <= 1e-4:
            return
        cx, cy = vp.to_screen(self.point)
        r = self.radius * vp.px_per_unit
        paint = skia.Paint(
            AntiAlias=True,
            Style=skia.Paint.kFill_Style,
            Color=skia_color(self.color, self.opacity),
        )
        self._begin_transform(canvas, vp)
        canvas.drawCircle(cx, cy, r, paint)
        canvas.restore()


class AnnularSector(Mobject):
    def __init__(
        self,
        arc_center: tuple[float, float] | np.ndarray,
        outer_radius: float = 0.75,
        start_angle: float = 0.0,
        angle: float = 0.0,
        fill_color: tuple[int, int, int] = RED,
        fill_opacity: float = 0.75,
        z_index: int = 1,
    ) -> None:
        super().__init__(color=fill_color, opacity=fill_opacity, z_index=z_index)
        self.arc_center = _vec2(arc_center)
        self.outer_radius = float(outer_radius)
        self.start_angle = float(start_angle)
        self.angle = float(angle)

    def outer_arc_point(self, proportion: float) -> np.ndarray:
        a = self.start_angle + proportion * self.angle
        return self.arc_center + self.outer_radius * np.array([math.cos(a), math.sin(a)], dtype=float)

    def world_bounds(self, vp: Viewport) -> tuple[float, float, float, float]:
        steps = 24
        pts = [self.arc_center] + [
            self.arc_center + self.outer_radius * np.array([math.cos(a), math.sin(a)])
            for a in np.linspace(self.start_angle, self.start_angle + self.angle, steps)
        ]
        xs = [float(p[0]) for p in pts]
        ys = [float(p[1]) for p in pts]
        return (min(xs), min(ys), max(xs), max(ys))

    def draw(self, canvas: skia.Canvas, vp: Viewport) -> None:
        if not self.visible or self.opacity <= 0.001 or self.scale <= 1e-4 or abs(self.angle) < 1e-6:
            return
        cx, cy = vp.to_screen(self.arc_center)
        r = self.outer_radius * vp.px_per_unit
        rect = skia.Rect.MakeLTRB(cx - r, cy - r, cx + r, cy + r)
        path = skia.Path()
        path.moveTo(cx, cy)
        path.arcTo(rect, -math.degrees(self.start_angle), -math.degrees(self.angle), False)
        path.close()

        paint = skia.Paint(
            AntiAlias=True,
            Style=skia.Paint.kFill_Style,
            Color=skia_color(self.color, self.opacity),
        )
        self._begin_transform(canvas, vp)
        canvas.drawPath(path, paint)
        canvas.restore()


class RightAngle(Mobject):
    def __init__(
        self,
        vertex: tuple[float, float] | np.ndarray,
        dir1: tuple[float, float] | np.ndarray,
        dir2: tuple[float, float] | np.ndarray,
        length: float = 0.4,
        color: tuple[int, int, int] = GREY,
        stroke_width: float = DEFAULT_STROKE_WIDTH,
        z_index: int = 2,
    ) -> None:
        super().__init__(color=color, opacity=1.0, z_index=z_index)
        v = _vec2(vertex)
        u1 = normalize(_vec2(dir1))
        u2 = normalize(_vec2(dir2))
        self.vertex = v
        self.stroke_width = float(stroke_width)
        self.points: list[np.ndarray] = [
            v + length * u1,
            v + length * (u1 + u2),
            v + length * u2,
        ]
        self._base_points: list[np.ndarray] = [p.copy() for p in self.points]

    def reset_points(self) -> None:
        self.points = [p.copy() for p in self._base_points]

    def world_bounds(self, vp: Viewport) -> tuple[float, float, float, float]:
        pts = [self.vertex] + self.points
        xs = [float(p[0]) for p in pts]
        ys = [float(p[1]) for p in pts]
        return (min(xs), min(ys), max(xs), max(ys))

    def draw(self, canvas: skia.Canvas, vp: Viewport) -> None:
        if not self.visible or self.opacity <= 0.001 or self.scale <= 1e-4 or self.draw_end <= self.draw_start:
            return
        p0 = vp.to_screen(self.points[0])
        p1 = vp.to_screen(self.points[1])
        p2 = vp.to_screen(self.points[2])
        path = skia.Path()
        path.moveTo(*p0)
        path.lineTo(*p1)
        path.lineTo(*p2)
        path = extract_subpath(path, self.draw_start, self.draw_end)

        paint = skia.Paint(
            AntiAlias=True,
            Style=skia.Paint.kStroke_Style,
            StrokeWidth=vp.stroke_width_px(self.stroke_width),
            StrokeCap=skia.Paint.kRound_Cap,
            StrokeJoin=skia.Paint.kMiter_Join,
            Color=skia_color(self.color, self.opacity),
        )
        seed = _geom_seed(
            4,
            self.vertex[0],
            self.vertex[1],
            self._base_points[0][0],
            self._base_points[2][1],
        )
        self._begin_transform(canvas, vp)
        _draw_sketched_path(canvas, path, paint, self.color, self.opacity, vp, seed)
        canvas.restore()


class MathLabel(Mobject):
    def __init__(
        self,
        tex: str,
        position: tuple[float, float] | np.ndarray = (0.0, 0.0),
        color: tuple[int, int, int] = GREY,
        font_scale: float = 1.0,
        z_index: int = 4,
    ) -> None:
        super().__init__(color=color, opacity=1.0, z_index=z_index)
        self.tex = tex
        self.position = _vec2(position)
        self.font_scale = float(font_scale)
        # Used by Write / Unwrite animations (multiplied by self.opacity).
        self.write_stroke_alpha: float = 0.0
        self.write_fill_alpha: float = 1.0

    def _get_path_and_size(self, vp: Viewport) -> tuple[skia.Path, float, float]:
        pt_size = BASE_FONT_PT_AT_1080P * self.font_scale * vp.scale_1080p
        return build_math_path(self.tex, pt_size)

    def world_size(self, vp: Viewport) -> tuple[float, float]:
        _, w_px, h_px = self._get_path_and_size(vp)
        s = vp.px_per_unit
        return (w_px / s, h_px / s)

    def move_to(self, pt: tuple[float, float] | np.ndarray) -> MathLabel:
        self.position = _vec2(pt)
        return self

    def shift(self, delta: tuple[float, float] | np.ndarray) -> MathLabel:
        self.position = self.position + _vec2(delta)
        return self

    def next_to(
        self,
        pt: tuple[float, float] | np.ndarray,
        direction: tuple[float, float] | np.ndarray,
        vp: Viewport,
        buff: float = 0.25,
    ) -> MathLabel:
        target = _vec2(pt)
        d = _vec2(direction)
        w, h = self.world_size(vp)
        dx = float(np.sign(d[0])) * (w * 0.5 + buff) if abs(d[0]) > 1e-6 else 0.0
        dy = float(np.sign(d[1])) * (h * 0.5 + buff) if abs(d[1]) > 1e-6 else 0.0
        self.position = target + np.array([dx, dy], dtype=float)
        return self

    def world_bounds(self, vp: Viewport) -> tuple[float, float, float, float]:
        w, h = self.world_size(vp)
        cx, cy = float(self.position[0]), float(self.position[1])
        return (cx - w * 0.5, cy - h * 0.5, cx + w * 0.5, cy + h * 0.5)

    def draw(self, canvas: skia.Canvas, vp: Viewport) -> None:
        if not self.visible or self.opacity <= 0.001 or self.scale <= 1e-4:
            return
        path, _, _ = self._get_path_and_size(vp)
        cx, cy = vp.to_screen(self.position)

        self._begin_transform(canvas, vp)
        canvas.translate(cx, cy)

        fill_a = self.opacity * self.write_fill_alpha
        stroke_a = self.opacity * self.write_stroke_alpha

        if stroke_a > 0.001 and self.draw_end > self.draw_start:
            sub = extract_subpath(path, self.draw_start, self.draw_end)
            spaint = skia.Paint(
                AntiAlias=True,
                Style=skia.Paint.kStroke_Style,
                StrokeWidth=2.0 * vp.scale_1080p,
                StrokeCap=skia.Paint.kRound_Cap,
                StrokeJoin=skia.Paint.kRound_Join,
                Color=skia_color(self.color, stroke_a),
            )
            canvas.drawPath(sub, spaint)

        if fill_a > 0.001:
            fpaint = skia.Paint(
                AntiAlias=True,
                Style=skia.Paint.kFill_Style,
                Color=skia_color(self.color, fill_a),
            )
            canvas.drawPath(path, fpaint)

        canvas.restore()


class RichMathLabel(Mobject):
    """Computer Modern expression supporting per-glyph colors and aligned slice reveals."""

    def __init__(
        self,
        tex: str,
        position: tuple[float, float] | np.ndarray = (0.0, 0.0),
        default_color: tuple[int, int, int] = GREY,
        glyph_colors: dict[int, tuple[int, int, int]] | None = None,
        visible_range: tuple[int, int] | None = None,
        font_scale: float = 1.0,
        z_index: int = 4,
    ) -> None:
        super().__init__(color=default_color, opacity=1.0, z_index=z_index)
        self.tex = tex
        self.position = _vec2(position)
        self.default_color = default_color
        self.glyph_colors: dict[int, tuple[int, int, int]] = dict(glyph_colors or {})
        self.visible_range = visible_range
        self.font_scale = float(font_scale)
        self.write_stroke_alpha: float = 0.0
        self.write_fill_alpha: float = 1.0
        self.highlight_color: tuple[int, int, int] | None = None
        self.highlight_amount: float = 0.0

    def _get_glyphs_and_size(self, vp: Viewport) -> tuple[list[skia.Path], float, float]:
        pt_size = BASE_FONT_PT_AT_1080P * self.font_scale * vp.scale_1080p
        return build_math_glyph_paths(self.tex, pt_size)

    def move_to(self, pt: tuple[float, float] | np.ndarray) -> RichMathLabel:
        self.position = _vec2(pt)
        return self

    def _sliced_bounds_world(self, vp: Viewport) -> tuple[float, float, float, float]:
        glyphs, full_w, full_h = self._get_glyphs_and_size(vp)
        s = vp.px_per_unit
        if self.visible_range is None:
            w, h = full_w / s, full_h / s
            cx, cy = float(self.position[0]), float(self.position[1])
            return (cx - w * 0.5, cy - h * 0.5, cx + w * 0.5, cy + h * 0.5)
        lo, hi = self.visible_range
        union = skia.Path()
        for gp in glyphs[lo:hi]:
            union.addPath(gp)
        b = union.getBounds()
        cx, cy = float(self.position[0]), float(self.position[1])
        return (
            cx + float(b.left()) / s,
            cy - float(b.bottom()) / s,
            cx + float(b.right()) / s,
            cy - float(b.top()) / s,
        )

    def world_bounds(self, vp: Viewport) -> tuple[float, float, float, float]:
        return self._sliced_bounds_world(vp)

    def draw(self, canvas: skia.Canvas, vp: Viewport) -> None:
        if not self.visible or self.opacity <= 0.001 or self.scale <= 1e-4:
            return
        glyphs, _, _ = self._get_glyphs_and_size(vp)
        lo, hi = (0, len(glyphs)) if self.visible_range is None else self.visible_range
        slice_paths = glyphs[lo:hi]
        if not slice_paths:
            return

        cx, cy = vp.to_screen(self.position)
        self._begin_transform(canvas, vp)
        canvas.translate(cx, cy)

        fill_a = self.opacity * self.write_fill_alpha
        stroke_a = self.opacity * self.write_stroke_alpha

        for offset, gp in enumerate(slice_paths):
            idx = lo + offset
            base_c = self.glyph_colors.get(idx, self.default_color)
            if self.highlight_color is not None and self.highlight_amount > 0.0:
                c = lerp_color(base_c, self.highlight_color, self.highlight_amount)
            else:
                c = base_c

            if stroke_a > 0.001 and self.draw_end > self.draw_start:
                sub = extract_subpath(gp, self.draw_start, self.draw_end)
                spaint = skia.Paint(
                    AntiAlias=True,
                    Style=skia.Paint.kStroke_Style,
                    StrokeWidth=2.0 * vp.scale_1080p,
                    StrokeCap=skia.Paint.kRound_Cap,
                    StrokeJoin=skia.Paint.kRound_Join,
                    Color=skia_color(c, stroke_a),
                )
                canvas.drawPath(sub, spaint)

            if fill_a > 0.001:
                fpaint = skia.Paint(
                    AntiAlias=True,
                    Style=skia.Paint.kFill_Style,
                    Color=skia_color(c, fill_a),
                )
                canvas.drawPath(gp, fpaint)

        canvas.restore()


class TextLabel(Mobject):
    """Crisp sans-serif UI text rendered via Matplotlib's bundled DejaVu Sans fonts."""

    def __init__(
        self,
        text: str,
        position: tuple[float, float] | np.ndarray = (0.0, 0.0),
        color: tuple[int, int, int] = GREY,
        pt_at_1080p: float = 30.0,
        bold: bool = False,
        align: str = "center",
        opacity: float = 1.0,
        z_index: int = 4,
    ) -> None:
        super().__init__(color=color, opacity=opacity, z_index=z_index)
        self.text = text
        self.position = _vec2(position)
        self.pt_at_1080p = float(pt_at_1080p)
        self.bold = bool(bold)
        self.align = align

    def _make_font(self, vp: Viewport) -> skia.Font:
        tf = _get_ui_typeface(self.bold)
        return skia.Font(tf, self.pt_at_1080p * vp.scale_1080p)

    def world_bounds(self, vp: Viewport) -> tuple[float, float, float, float]:
        font = self._make_font(vp)
        w = float(font.measureText(self.text)) / vp.px_per_unit
        metrics = font.getMetrics()
        h = float(metrics.fDescent - metrics.fAscent) / vp.px_per_unit
        cx, cy = float(self.position[0]), float(self.position[1])
        if self.align == "left":
            return (cx, cy - h * 0.5, cx + w, cy + h * 0.5)
        return (cx - w * 0.5, cy - h * 0.5, cx + w * 0.5, cy + h * 0.5)

    def draw(self, canvas: skia.Canvas, vp: Viewport) -> None:
        if not self.visible or self.opacity <= 0.001 or self.scale <= 1e-4 or not self.text:
            return
        font = self._make_font(vp)
        text_w = float(font.measureText(self.text))
        metrics = font.getMetrics()
        px, py = vp.to_screen(self.position)
        draw_x = px if self.align == "left" else px - text_w * 0.5
        baseline_y = py - (float(metrics.fAscent) + float(metrics.fDescent)) * 0.5

        paint = skia.Paint(
            AntiAlias=True,
            Style=skia.Paint.kFill_Style,
            Color=skia_color(self.color, self.opacity),
        )
        self._begin_transform(canvas, vp)
        canvas.drawString(self.text, draw_x, baseline_y, font, paint)
        canvas.restore()


class RoundedBox(Mobject):
    """World-space rounded card with optional border and left accent stripe."""

    def __init__(
        self,
        center: tuple[float, float] | np.ndarray,
        width: float,
        height: float,
        corner_radius: float = 0.14,
        fill_color: tuple[int, int, int] = (255, 255, 255),
        fill_opacity: float = 0.90,
        stroke_color: tuple[int, int, int] | None = (206, 212, 219),
        stroke_width: float = 1.6,
        accent_color: tuple[int, int, int] | None = None,
        accent_width: float = 0.10,
        opacity: float = 1.0,
        z_index: int = 2,
    ) -> None:
        super().__init__(color=fill_color, opacity=opacity, z_index=z_index)
        self.center = _vec2(center)
        self.width = float(width)
        self.height = float(height)
        self.corner_radius = float(corner_radius)
        self.fill_opacity = float(fill_opacity)
        self.stroke_color = stroke_color
        self.stroke_width = float(stroke_width)
        self.accent_color = accent_color
        self.accent_width = float(accent_width)

    def world_bounds(self, vp: Viewport) -> tuple[float, float, float, float]:
        cx, cy = float(self.center[0]), float(self.center[1])
        hw, hh = self.width * 0.5, self.height * 0.5
        return (cx - hw, cy - hh, cx + hw, cy + hh)

    def draw(self, canvas: skia.Canvas, vp: Viewport) -> None:
        if not self.visible or self.opacity <= 0.001 or self.scale <= 1e-4:
            return
        s = vp.px_per_unit
        cx, cy = vp.to_screen(self.center)
        hw = self.width * 0.5 * s
        hh = self.height * 0.5 * s
        r = self.corner_radius * s
        rect = skia.Rect.MakeLTRB(cx - hw, cy - hh, cx + hw, cy + hh)
        rrect = skia.RRect.MakeRectXY(rect, r, r)

        self._begin_transform(canvas, vp)

        fill_paint = skia.Paint(
            AntiAlias=True,
            Style=skia.Paint.kFill_Style,
            Color=skia_color(self.color, self.fill_opacity * self.opacity),
        )
        canvas.drawRRect(rrect, fill_paint)

        if self.accent_color is not None and self.accent_width > 0.0:
            canvas.save()
            canvas.clipRRect(rrect, doAntiAlias=True)
            stripe = skia.Rect.MakeLTRB(cx - hw, cy - hh, cx - hw + self.accent_width * s, cy + hh)
            apaint = skia.Paint(
                AntiAlias=True,
                Style=skia.Paint.kFill_Style,
                Color=skia_color(self.accent_color, self.opacity),
            )
            canvas.drawRect(stripe, apaint)
            canvas.restore()

        if self.stroke_color is not None and self.stroke_width > 0.0:
            spaint = skia.Paint(
                AntiAlias=True,
                Style=skia.Paint.kStroke_Style,
                StrokeWidth=vp.stroke_width_px(self.stroke_width),
                Color=skia_color(self.stroke_color, self.opacity),
            )
            if vp.style_effects is not None and vp.style_effects.sketchiness > 0.01:
                rpath = skia.Path()
                rpath.addRRect(rrect)
                seed = _geom_seed(5, self.center[0], self.center[1], self.width, self.height)
                _draw_sketched_path(canvas, rpath, spaint, self.stroke_color, self.opacity, vp, seed)
            else:
                canvas.drawRRect(rrect, spaint)

        canvas.restore()
