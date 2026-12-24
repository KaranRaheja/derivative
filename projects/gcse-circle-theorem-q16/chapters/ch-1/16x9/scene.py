from __future__ import annotations

import math

import numpy as np
import skia

from animator import (
    AnnularSector,
    Arc,
    Circle,
    Create,
    Dot,
    FadeIn,
    FadeOpacity,
    FadeOut,
    Group,
    GrowFromPoint,
    Indicate,
    Line,
    MathLabel,
    RichMathLabel,
    RightAngle,
    RoundedBox,
    Scene,
    TextLabel,
    Write,
    smooth,
)
from animator.easing import skia_color
from animator.primitives import interior_sector_angles, normalize


def hex_to_rgb(
    value: str, fallback: tuple[int, int, int] = (0, 0, 0)
) -> tuple[int, int, int]:
    h = value.lstrip("#")
    if len(h) != 6:
        return fallback
    return (int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16))


def _sector_between(
    center: np.ndarray,
    p1: np.ndarray,
    p2: np.ndarray,
    fill_color: tuple[int, int, int],
    radius: float = 0.68,
    fill_opacity: float = 0.30,
    z_index: int = 1,
) -> AnnularSector:
    start, sweep = interior_sector_angles(center, p1, p2)
    return AnnularSector(
        arc_center=center,
        outer_radius=radius,
        start_angle=start,
        angle=sweep,
        fill_color=fill_color,
        fill_opacity=fill_opacity,
        z_index=z_index,
    )


def _angle_label(
    tex: str,
    sector: AnnularSector,
    color: tuple[int, int, int],
    offset_dist: float = 0.38,
    font_scale: float = 0.85,
) -> MathLabel:
    mid_angle = sector.start_angle + 0.5 * sector.angle
    radial = np.array([math.cos(mid_angle), math.sin(mid_angle)])
    pos = sector.arc_center + (sector.outer_radius + offset_dist) * radial
    return MathLabel(tex, position=pos, color=color, font_scale=font_scale, z_index=4)


class ChapterScene(Scene):
    """GCSE Circle Theorem Q16: angle in a semicircle (2x + 3x + 90 = 180)."""

    def __init__(self, *args, style: dict | None = None, **kwargs):
        super().__init__(*args, **kwargs)
        self.style = style or {}

    def _color(self, key: str, fallback: str) -> tuple[int, int, int]:
        raw = self.style.get(key, fallback)
        if isinstance(raw, str):
            return hex_to_rgb(raw, hex_to_rgb(fallback))
        return fallback if not isinstance(raw, tuple) else raw  # type: ignore[return-value]

    def draw_background(self, canvas: skia.Canvas) -> None:
        if self.transparent:
            canvas.clear(skia.Color(0, 0, 0, 0))
            return

        bg = hex_to_rgb(
            self.style.get("bg", self.style.get("background", "#10141E")),
            (16, 20, 30),
        )
        canvas.clear(skia.Color(bg[0], bg[1], bg[2], 255))

        if self.style.get("showGrid", True):
            grid_minor = hex_to_rgb(self.style.get("gridMinor", "#1D2434"), (29, 36, 52))
            grid_major = hex_to_rgb(self.style.get("gridMajor", "#293349"), (41, 51, 73))
            minor_step = 30.0 * (self.height / 1080.0)
            major_every = 4

            minor_paint = skia.Paint(
                AntiAlias=False,
                Style=skia.Paint.kStroke_Style,
                StrokeWidth=max(1.0, 1.0 * (self.height / 1080.0)),
                Color=skia_color(grid_minor, 0.75),
            )
            major_paint = skia.Paint(
                AntiAlias=False,
                Style=skia.Paint.kStroke_Style,
                StrokeWidth=max(1.0, 1.5 * (self.height / 1080.0)),
                Color=skia_color(grid_major, 0.85),
            )

            cx = self.width * 0.5
            cy = self.height * 0.5
            max_nx = int(math.ceil(cx / minor_step)) + 1
            max_ny = int(math.ceil(cy / minor_step)) + 1

            for i in range(-max_nx, max_nx + 1):
                x = cx + i * minor_step
                paint = major_paint if (i % major_every == 0) else minor_paint
                canvas.drawLine(x, 0, x, self.height, paint)

            for j in range(-max_ny, max_ny + 1):
                y = cy + j * minor_step
                paint = major_paint if (j % major_every == 0) else minor_paint
                canvas.drawLine(0, y, self.width, y, paint)

    def _run_span(
        self,
        start_word: str,
        end_word: str,
        *animations,
        fallback_time: float = 0.8,
        min_duration: float = 0.25,
    ) -> None:
        if self.timeline is not None:
            span = self.timeline.word_span(start_word, end_word)
            self.wait_until(span.start)
            self.play(*animations, run_time=max(min_duration, span.duration))
        else:
            self.play(*animations, run_time=fallback_time)

    def _end_beat(self, beat_id: str, fallback_wait: float = 0.6) -> None:
        if self.timeline is not None:
            self.wait_until_beat(beat_id, at="pause_end")
        else:
            self.wait(fallback_wait)

    def construct(self) -> None:
        # Palette from classic-dark-math style kit
        ink = self._color("ink", "#E6ECF5")
        coral = self._color("accent", "#F06D68")
        emerald = self._color("secondary", "#4ADE80")
        blue = self._color("tertiary", "#60A5FA")
        gold = self._color("highlight", "#FBBF24")
        purple = (192, 132, 252)
        muted = (148, 163, 184)
        card_fill = (24, 31, 46)
        card_stroke = (51, 65, 85)
        answer_fill = (20, 44, 34)
        stroke_w = float(self.style.get("strokeWidth", 3.8))

        # Layout coordinates (16:9 default, portrait fallback)
        if self.vp.is_portrait:
            center = np.array([0.0, 2.3])
            radius = 2.15
            notes_x = 0.0
            card_y_top = -0.75
            card_w = 6.6
        else:
            center = np.array([-3.15, -0.15])
            radius = 2.45
            notes_x = 3.55
            card_y_top = 2.35
            card_w = 5.4

        # Exact-to-scale geometry:
        # AB is a horizontal diameter; C sits at 72° so ∠BAC = 36° (2x) and ∠ABC = 54° (3x).
        circle = Circle(radius=radius, center=center, color=blue, stroke_width=stroke_w, z_index=0)
        pt_a = circle.point_at_angle(math.radians(180.0))
        pt_b = circle.point_at_angle(math.radians(0.0))
        pt_c = circle.point_at_angle(math.radians(72.0))

        # Lines & vertices
        diam_ab = Line(pt_a, pt_b, color=ink, stroke_width=stroke_w, z_index=2)
        chord_ac = Line(pt_a, pt_c, color=ink, stroke_width=stroke_w, z_index=2)
        chord_bc = Line(pt_b, pt_c, color=ink, stroke_width=stroke_w, z_index=2)

        dot_o = Dot(center, radius=0.065, color=gold, z_index=4)
        dot_a = Dot(pt_a, radius=0.06, color=ink, z_index=4)
        dot_b = Dot(pt_b, radius=0.06, color=ink, z_index=4)
        dot_c = Dot(pt_c, radius=0.06, color=ink, z_index=4)

        lbl_o = MathLabel(r"O", position=center + np.array([0.0, -0.34]), color=gold, font_scale=0.82, z_index=4)
        lbl_a = MathLabel(r"A", position=pt_a + np.array([-0.34, 0.0]), color=ink, font_scale=0.90, z_index=4)
        lbl_b = MathLabel(r"B", position=pt_b + np.array([0.34, 0.0]), color=ink, font_scale=0.90, z_index=4)
        lbl_c = MathLabel(r"C", position=pt_c + np.array([0.16, 0.34]), color=ink, font_scale=0.90, z_index=4)

        triangle_group = Group(
            circle, diam_ab, chord_ac, chord_bc, dot_o, dot_a, dot_b, dot_c, lbl_o, lbl_a, lbl_b, lbl_c
        )

        # Interior angle sectors & labels
        sector_a = _sector_between(pt_a, pt_b, pt_c, fill_color=coral, radius=0.72, fill_opacity=0.32, z_index=1)
        arc_a_start, arc_a_sweep = interior_sector_angles(pt_a, pt_b, pt_c)
        arc_a = Arc(radius=0.72, start_angle=arc_a_start, angle=arc_a_sweep, center=pt_a, color=coral, stroke_width=2.8, z_index=2)
        lbl_2x = _angle_label(r"2x", sector_a, coral, offset_dist=0.38, font_scale=0.88)
        angle_bac_group = Group(sector_a, arc_a, lbl_2x)

        sector_b = _sector_between(pt_b, pt_a, pt_c, fill_color=emerald, radius=0.66, fill_opacity=0.32, z_index=1)
        arc_b_start, arc_b_sweep = interior_sector_angles(pt_b, pt_a, pt_c)
        arc_b = Arc(radius=0.66, start_angle=arc_b_start, angle=arc_b_sweep, center=pt_b, color=emerald, stroke_width=2.8, z_index=2)
        lbl_3x = _angle_label(r"3x", sector_b, emerald, offset_dist=0.36, font_scale=0.88)
        angle_abc_group = Group(sector_b, arc_b, lbl_3x)

        # Right angle at C
        dir_ca = normalize(pt_a - pt_c)
        dir_cb = normalize(pt_b - pt_c)
        right_angle_c = RightAngle(pt_c, dir_ca, dir_cb, length=0.36, color=purple, stroke_width=3.2, z_index=2)
        sector_c = _sector_between(pt_c, pt_a, pt_b, fill_color=purple, radius=0.52, fill_opacity=0.22, z_index=1)
        lbl_90 = MathLabel(r"90^\circ", position=pt_c + np.array([0.0, -0.78]), color=purple, font_scale=0.78, z_index=4)
        angle_acb_group = Group(sector_c, right_angle_c, lbl_90)

        # Title header on the notes side
        title_label = TextLabel(
            "GCSE Circle Theorem Q16",
            position=(notes_x, card_y_top + 0.95),
            color=ink,
            pt_at_1080p=30.0,
            bold=True,
            align="center",
            z_index=4,
        )
        subtitle_label = TextLabel(
            "Find the value of x",
            position=(notes_x, card_y_top + 0.50),
            color=muted,
            pt_at_1080p=20.0,
            bold=False,
            align="center",
            z_index=4,
        )

        # ── Beat 1: Read the problem ──────────────────────────────────────────
        # c_1: Draw circle with center O and inscribed triangle ABC
        self.add(title_label, subtitle_label)
        self._run_span(
            "w_4",
            "w_12",
            Create(circle),
            Create(diam_ab),
            Create(chord_ac),
            Create(chord_bc),
            FadeIn(dot_o),
            FadeIn(dot_a),
            FadeIn(dot_b),
            FadeIn(dot_c),
            Write(lbl_o),
            Write(lbl_a),
            Write(lbl_b),
            Write(lbl_c),
            fallback_time=1.8,
        )

        # c_2: Highlight straight diameter AB passing through center O
        self._run_span(
            "w_14",
            "w_22",
            Indicate(diam_ab, scale_factor=1.08, highlight_color=gold),
            Indicate(dot_o, scale_factor=1.5, highlight_color=gold),
            fallback_time=1.1,
        )

        # c_3: Mark interior angle BAC with an arc labeled 2x
        self._run_span(
            "w_27",
            "w_29",
            FadeIn(sector_a),
            Create(arc_a),
            Write(lbl_2x),
            fallback_time=0.9,
        )

        # c_4: Mark interior angle ABC with an arc labeled 3x
        self._run_span(
            "w_31",
            "w_33",
            FadeIn(sector_b),
            Create(arc_b),
            Write(lbl_3x),
            fallback_time=0.9,
        )
        self._end_beat("b_1", fallback_wait=0.8)

        # ── Beat 2: Spot the semicircle theorem ───────────────────────────────
        card_1 = RoundedBox(
            center=(notes_x, card_y_top - 0.35),
            width=card_w,
            height=1.10,
            corner_radius=0.14,
            fill_color=card_fill,
            fill_opacity=0.92,
            stroke_color=card_stroke,
            stroke_width=1.6,
            accent_color=purple,
            accent_width=0.10,
            z_index=1,
        )
        card_1_title = TextLabel(
            "Angle in a semicircle",
            position=(notes_x - card_w * 0.5 + 0.35, card_y_top - 0.10),
            color=purple,
            pt_at_1080p=20.0,
            bold=True,
            align="left",
            z_index=4,
        )
        card_1_eq = MathLabel(
            r"\angle ACB = 90^\circ",
            position=(notes_x, card_y_top - 0.55),
            color=ink,
            font_scale=0.95,
            z_index=4,
        )

        # c_5: Pulse diameter AB to anchor the semicircle theorem
        self._run_span(
            "w_35",
            "w_38",
            Indicate(diam_ab, scale_factor=1.08, highlight_color=gold),
            fallback_time=0.9,
        )

        # c_6: Trace chords AC and BC meeting at point C on the circumference
        self._run_span(
            "w_40",
            "w_49",
            Indicate(chord_ac, scale_factor=1.06, highlight_color=purple),
            Indicate(chord_bc, scale_factor=1.06, highlight_color=purple),
            Indicate(dot_c, scale_factor=1.6, highlight_color=purple),
            fallback_time=1.2,
        )

        # c_7: Draw the 90° right-angle square symbol at vertex C
        self._run_span(
            "w_52",
            "w_54",
            Create(right_angle_c),
            FadeIn(sector_c),
            Write(lbl_90),
            FadeIn(card_1),
            FadeIn(card_1_title),
            Write(card_1_eq),
            fallback_time=1.2,
        )
        self._end_beat("b_2", fallback_wait=0.9)

        # ── Beat 3: Build the equation ────────────────────────────────────────
        card_2 = RoundedBox(
            center=(notes_x, card_y_top - 1.75),
            width=card_w,
            height=1.25,
            corner_radius=0.14,
            fill_color=card_fill,
            fill_opacity=0.92,
            stroke_color=card_stroke,
            stroke_width=1.6,
            accent_color=blue,
            accent_width=0.10,
            z_index=1,
        )
        card_2_title = TextLabel(
            "Angles in a triangle sum to 180 deg",
            position=(notes_x - card_w * 0.5 + 0.35, card_y_top - 1.42),
            color=blue,
            pt_at_1080p=19.0,
            bold=True,
            align="left",
            z_index=4,
        )
        eq_initial = RichMathLabel(
            r"2x + 3x + 90^\circ = 180^\circ",
            position=(notes_x, card_y_top - 1.95),
            default_color=ink,
            glyph_colors={
                0: coral,
                1: coral,
                3: emerald,
                4: emerald,
                6: purple,
                7: purple,
                8: purple,
            },
            font_scale=0.98,
            z_index=4,
        )

        # c_8: Highlight all three interior angles of triangle ABC and show sum = 180°
        self._run_span(
            "w_56",
            "w_64",
            Indicate(angle_bac_group, scale_factor=1.12, highlight_color=coral),
            Indicate(angle_abc_group, scale_factor=1.12, highlight_color=emerald),
            Indicate(angle_acb_group, scale_factor=1.12, highlight_color=purple),
            FadeIn(card_2),
            FadeIn(card_2_title),
            fallback_time=1.3,
        )

        # c_9: Assemble equation 2x + 3x + 90° = 180° from the labeled angles
        self._run_span(
            "w_66",
            "w_72",
            Write(eq_initial),
            fallback_time=1.1,
        )
        self._end_beat("b_3", fallback_wait=0.7)

        # ── Beat 4: Solve for x ───────────────────────────────────────────────
        card_3 = RoundedBox(
            center=(notes_x, card_y_top - 3.35),
            width=card_w,
            height=1.50,
            corner_radius=0.14,
            fill_color=card_fill,
            fill_opacity=0.92,
            stroke_color=card_stroke,
            stroke_width=1.6,
            accent_color=gold,
            accent_width=0.10,
            z_index=1,
        )
        eq_5x = MathLabel(
            r"5x = 90^\circ",
            position=(notes_x, card_y_top - 2.98),
            color=coral,
            font_scale=1.02,
            z_index=4,
        )
        eq_div5 = MathLabel(
            r"x = \frac{90^\circ}{5}",
            position=(notes_x, card_y_top - 3.68),
            color=blue,
            font_scale=0.98,
            z_index=4,
        )

        answer_box = RoundedBox(
            center=(notes_x, card_y_top - 4.78),
            width=3.2,
            height=0.95,
            corner_radius=0.16,
            fill_color=answer_fill,
            fill_opacity=0.96,
            stroke_color=emerald,
            stroke_width=2.6,
            z_index=2,
        )
        eq_answer = MathLabel(
            r"x = 18^\circ",
            position=(notes_x, card_y_top - 4.78),
            color=emerald,
            font_scale=1.22,
            z_index=4,
        )
        answer_group = Group(answer_box, eq_answer)

        # c_10: Combine 2x + 3x into 5x and subtract 90° from 180° to get 5x = 90°
        self._run_span(
            "w_73",
            "w_80",
            FadeIn(card_3),
            Write(eq_5x),
            Indicate(eq_initial, scale_factor=1.04, highlight_color=gold),
            fallback_time=1.1,
        )

        # c_11: Show division by 5 under both sides of 5x = 90°
        self._run_span(
            "w_82",
            "w_86",
            Write(eq_div5),
            fallback_time=1.0,
        )

        # c_12: Reveal final solution x = 18° inside a highlight box
        self._run_span(
            "w_88",
            "w_90",
            FadeIn(answer_box),
            Write(eq_answer),
            Indicate(triangle_group, scale_factor=1.02, highlight_color=emerald),
            fallback_time=1.0,
        )
        self.play(Indicate(answer_group, scale_factor=1.08, highlight_color=emerald), run_time=0.6)
        self._end_beat("b_4", fallback_wait=0.9)