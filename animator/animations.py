from __future__ import annotations

from typing import Callable

import numpy as np

from .easing import YELLOW, lerp, lerp_color, lerp_vec, smooth, there_and_back
from .primitives import Dot, Group, MathLabel, Mobject, RichMathLabel, RightAngle, Viewport


class Animation:
    def __init__(self, rate_func: Callable[[float], float] = smooth) -> None:
        self.rate_func = rate_func

    def begin(self, vp: Viewport) -> None:
        pass

    def update(self, alpha: float, vp: Viewport) -> None:
        raise NotImplementedError

    def finish(self, vp: Viewport) -> None:
        pass


class Create(Animation):
    def __init__(self, target: Mobject, rate_func: Callable[[float], float] = smooth) -> None:
        super().__init__(rate_func=rate_func)
        self.target = target

    def begin(self, vp: Viewport) -> None:
        self.target.visible = True
        if isinstance(self.target, Dot):
            self.target.scale = 0.0
            self.target.scale_pivot = self.target.point.copy()
        else:
            self.target.draw_start = 0.0
            self.target.draw_end = 0.0

    def update(self, alpha: float, vp: Viewport) -> None:
        if isinstance(self.target, Dot):
            self.target.scale = alpha
        else:
            self.target.draw_start = 0.0
            self.target.draw_end = alpha

    def finish(self, vp: Viewport) -> None:
        self.target.scale = 1.0
        self.target.scale_pivot = None
        self.target.draw_start = 0.0
        self.target.draw_end = 1.0


class Uncreate(Animation):
    def __init__(self, target: Mobject, rate_func: Callable[[float], float] = smooth) -> None:
        super().__init__(rate_func=rate_func)
        self.target = target

    def begin(self, vp: Viewport) -> None:
        if isinstance(self.target, Dot):
            self.target.scale_pivot = self.target.point.copy()

    def update(self, alpha: float, vp: Viewport) -> None:
        if isinstance(self.target, Dot):
            self.target.scale = 1.0 - alpha
        else:
            self.target.draw_start = 0.0
            self.target.draw_end = 1.0 - alpha

    def finish(self, vp: Viewport) -> None:
        self.target.visible = False
        self.target.scale = 1.0
        self.target.scale_pivot = None
        self.target.draw_start = 0.0
        self.target.draw_end = 1.0


class GrowFromPoint(Animation):
    def __init__(
        self,
        target: Mobject,
        pivot: tuple[float, float] | np.ndarray,
        rate_func: Callable[[float], float] = smooth,
    ) -> None:
        super().__init__(rate_func=rate_func)
        self.target = target
        self.pivot = np.array([float(pivot[0]), float(pivot[1])], dtype=float)

    def begin(self, vp: Viewport) -> None:
        self.target.visible = True
        self.target.scale = 0.0
        self.target.scale_pivot = self.pivot.copy()

    def update(self, alpha: float, vp: Viewport) -> None:
        self.target.scale = alpha

    def finish(self, vp: Viewport) -> None:
        self.target.scale = 1.0
        self.target.scale_pivot = None


class ScaleToZero(Animation):
    def __init__(
        self,
        target: Mobject,
        pivot: tuple[float, float] | np.ndarray,
        rate_func: Callable[[float], float] = smooth,
    ) -> None:
        super().__init__(rate_func=rate_func)
        self.target = target
        self.pivot = np.array([float(pivot[0]), float(pivot[1])], dtype=float)

    def begin(self, vp: Viewport) -> None:
        self.target.scale_pivot = self.pivot.copy()

    def update(self, alpha: float, vp: Viewport) -> None:
        self.target.scale = 1.0 - alpha

    def finish(self, vp: Viewport) -> None:
        self.target.visible = False
        self.target.scale = 1.0
        self.target.scale_pivot = None


class Write(Animation):
    def __init__(self, target: MathLabel | RichMathLabel, rate_func: Callable[[float], float] = smooth) -> None:
        super().__init__(rate_func=rate_func)
        self.target = target

    def begin(self, vp: Viewport) -> None:
        self.target.visible = True
        self.target.draw_start = 0.0
        self.target.draw_end = 0.0
        self.target.write_stroke_alpha = 1.0
        self.target.write_fill_alpha = 0.0

    def update(self, alpha: float, vp: Viewport) -> None:
        if alpha <= 0.5:
            p = alpha * 2.0
            self.target.draw_end = p
            self.target.write_stroke_alpha = 1.0
            self.target.write_fill_alpha = 0.0
        else:
            p = (alpha - 0.5) * 2.0
            self.target.draw_end = 1.0
            self.target.write_stroke_alpha = 1.0 - p
            self.target.write_fill_alpha = p

    def finish(self, vp: Viewport) -> None:
        self.target.draw_start = 0.0
        self.target.draw_end = 1.0
        self.target.write_stroke_alpha = 0.0
        self.target.write_fill_alpha = 1.0


class Unwrite(Animation):
    def __init__(self, target: MathLabel | RichMathLabel, rate_func: Callable[[float], float] = smooth) -> None:
        super().__init__(rate_func=rate_func)
        self.target = target

    def begin(self, vp: Viewport) -> None:
        self.target.draw_start = 0.0
        self.target.draw_end = 1.0
        self.target.write_stroke_alpha = 0.0
        self.target.write_fill_alpha = 1.0

    def update(self, alpha: float, vp: Viewport) -> None:
        inv = 1.0 - alpha
        if inv >= 0.5:
            p = (inv - 0.5) * 2.0
            self.target.draw_end = 1.0
            self.target.write_stroke_alpha = 1.0 - p
            self.target.write_fill_alpha = p
        else:
            p = inv * 2.0
            self.target.draw_end = p
            self.target.write_stroke_alpha = 1.0
            self.target.write_fill_alpha = 0.0

    def finish(self, vp: Viewport) -> None:
        self.target.visible = False
        self.target.draw_start = 0.0
        self.target.draw_end = 1.0
        self.target.write_stroke_alpha = 0.0
        self.target.write_fill_alpha = 1.0


class Indicate(Animation):
    def __init__(
        self,
        target: Mobject | Group,
        scale_factor: float = 1.2,
        highlight_color: tuple[int, int, int] = YELLOW,
    ) -> None:
        super().__init__(rate_func=there_and_back)
        self.target = target
        self.scale_factor = scale_factor
        self.highlight_color = highlight_color
        self._members: list[Mobject] = []
        self._orig_colors: list[tuple[int, int, int]] = []
        self._orig_opacities: list[float] = []
        self._pivot: np.ndarray | None = None

    def begin(self, vp: Viewport) -> None:
        if isinstance(self.target, Group):
            self._members = list(self.target.members)
            self._pivot = self.target.world_center(vp)
        else:
            self._members = [self.target]
            self._pivot = self.target.world_center(vp)
        self._orig_colors = [m.color for m in self._members]
        self._orig_opacities = [m.opacity for m in self._members]
        for m in self._members:
            m.visible = True
            m.scale_pivot = self._pivot.copy()

    def update(self, alpha: float, vp: Viewport) -> None:
        s = lerp(1.0, self.scale_factor, alpha)
        for m, c0, o0 in zip(self._members, self._orig_colors, self._orig_opacities):
            m.scale = s
            if isinstance(m, RichMathLabel):
                m.highlight_color = self.highlight_color
                m.highlight_amount = alpha
            else:
                m.color = lerp_color(c0, self.highlight_color, alpha)
            m.opacity = lerp(o0, 1.0, alpha)

    def finish(self, vp: Viewport) -> None:
        for m, c0, o0 in zip(self._members, self._orig_colors, self._orig_opacities):
            m.scale = 1.0
            m.scale_pivot = None
            if isinstance(m, RichMathLabel):
                m.highlight_color = None
                m.highlight_amount = 0.0
            else:
                m.color = c0
            m.opacity = o0


class FadeIn(Animation):
    def __init__(
        self,
        target: Mobject | Group,
        target_opacity: float | None = None,
        rate_func: Callable[[float], float] = smooth,
    ) -> None:
        super().__init__(rate_func=rate_func)
        self.target = target
        self.target_opacity = target_opacity
        self._members: list[Mobject] = []
        self._target_opacities: list[float] = []

    def begin(self, vp: Viewport) -> None:
        self._members = list(self.target.members) if isinstance(self.target, Group) else [self.target]
        self._target_opacities = [
            float(self.target_opacity) if self.target_opacity is not None else m.opacity
            for m in self._members
        ]
        for m in self._members:
            m.visible = True
            m.opacity = 0.0

    def update(self, alpha: float, vp: Viewport) -> None:
        for m, op1 in zip(self._members, self._target_opacities):
            m.opacity = lerp(0.0, op1, alpha)

    def finish(self, vp: Viewport) -> None:
        for m, op1 in zip(self._members, self._target_opacities):
            m.opacity = op1


class FadeOut(Animation):
    def __init__(
        self,
        target: Mobject | Group,
        rate_func: Callable[[float], float] = smooth,
    ) -> None:
        super().__init__(rate_func=rate_func)
        self.target = target
        self._members: list[Mobject] = []
        self._orig_opacities: list[float] = []

    def begin(self, vp: Viewport) -> None:
        self._members = list(self.target.members) if isinstance(self.target, Group) else [self.target]
        self._orig_opacities = [m.opacity for m in self._members]

    def update(self, alpha: float, vp: Viewport) -> None:
        for m, op0 in zip(self._members, self._orig_opacities):
            m.opacity = lerp(op0, 0.0, alpha)

    def finish(self, vp: Viewport) -> None:
        for m, op0 in zip(self._members, self._orig_opacities):
            m.visible = False
            m.opacity = op0


class FadeOpacity(Animation):
    def __init__(
        self,
        target: Mobject,
        target_opacity: float,
        rate_func: Callable[[float], float] = smooth,
    ) -> None:
        super().__init__(rate_func=rate_func)
        self.target = target
        self.target_opacity = float(target_opacity)
        self._start_opacity: float = 1.0

    def begin(self, vp: Viewport) -> None:
        self._start_opacity = self.target.opacity

    def update(self, alpha: float, vp: Viewport) -> None:
        self.target.opacity = lerp(self._start_opacity, self.target_opacity, alpha)

    def finish(self, vp: Viewport) -> None:
        self.target.opacity = self.target_opacity


class MorphRightAngle(Animation):
    def __init__(
        self,
        src: RightAngle,
        dst: RightAngle,
        rate_func: Callable[[float], float] = smooth,
    ) -> None:
        super().__init__(rate_func=rate_func)
        self.src = src
        self.dst = dst
        self._start_pts: list[np.ndarray] = []
        self._start_opacity: float = 1.0
        self._start_color: tuple[int, int, int] = src.color

    def begin(self, vp: Viewport) -> None:
        self._start_pts = [p.copy() for p in self.src.points]
        self._start_opacity = self.src.opacity
        self._start_color = self.src.color
        self.src.visible = True
        self.dst.visible = False

    def update(self, alpha: float, vp: Viewport) -> None:
        self.src.points = [
            lerp_vec(p0, p1, alpha) for p0, p1 in zip(self._start_pts, self.dst._base_points)
        ]
        self.src.opacity = lerp(self._start_opacity, self.dst.opacity, alpha)
        self.src.color = lerp_color(self._start_color, self.dst.color, alpha)

    def finish(self, vp: Viewport) -> None:
        self.src.visible = False
        self.src.reset_points()
        self.src.opacity = self._start_opacity
        self.src.color = self._start_color
        self.dst.reset_points()
        self.dst.visible = True


class MorphLabel(Animation):
    """Smoothly morph or move one MathLabel into another."""

    def __init__(
        self,
        src: MathLabel,
        dst: MathLabel,
        rate_func: Callable[[float], float] = smooth,
    ) -> None:
        super().__init__(rate_func=rate_func)
        self.src = src
        self.dst = dst
        self._start_pos: np.ndarray = src.position.copy()
        self._start_color: tuple[int, int, int] = src.color
        self._start_opacity: float = src.opacity
        self._same_tex: bool = src.tex == dst.tex

    def begin(self, vp: Viewport) -> None:
        self._start_pos = self.src.position.copy()
        self._start_color = self.src.color
        self._start_opacity = self.src.opacity
        self.src.visible = True
        self.src.write_fill_alpha = 1.0
        self.src.write_stroke_alpha = 0.0
        if self._same_tex:
            self.dst.visible = False
        else:
            self.dst.visible = True
            self.dst.write_fill_alpha = 0.0
            self.dst.write_stroke_alpha = 0.0
            self.dst.scale = 0.65

    def update(self, alpha: float, vp: Viewport) -> None:
        if self._same_tex:
            self.src.position = lerp_vec(self._start_pos, self.dst.position, alpha)
            self.src.color = lerp_color(self._start_color, self.dst.color, alpha)
            self.src.opacity = lerp(self._start_opacity, self.dst.opacity, alpha)
        else:
            pos = lerp_vec(self._start_pos, self.dst.position, alpha)
            self.src.position = pos
            self.src.scale = lerp(1.0, 0.5, alpha)
            self.src.write_fill_alpha = 1.0 - alpha

            self.dst.scale = lerp(0.65, 1.0, alpha)
            self.dst.write_fill_alpha = alpha

    def finish(self, vp: Viewport) -> None:
        self.src.visible = False
        self.src.position = self._start_pos.copy()
        self.src.color = self._start_color
        self.src.opacity = self._start_opacity
        self.src.scale = 1.0
        self.src.write_fill_alpha = 1.0
        self.src.write_stroke_alpha = 0.0

        self.dst.visible = True
        self.dst.scale = 1.0
        self.dst.write_fill_alpha = 1.0
        self.dst.write_stroke_alpha = 0.0
