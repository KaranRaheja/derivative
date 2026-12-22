from __future__ import annotations

import argparse
import math
import sys
import time
from pathlib import Path

import numpy as np
import skia

from animator import (
    AnnularSector,
    Arc,
    Circle,
    Create,
    Dot,
    FadeIn,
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
)
from animator.easing import skia_color
from animator.primitives import interior_sector_angles, normalize

# High-contrast graph-paper palette
PAPER_BG = (245, 243, 236)       # #F5F3EC warm notebook cream
GRID_MINOR = (220, 229, 232)     # #DCE5E8
GRID_MAJOR = (202, 214, 219)     # #CAD6DB
INK = (58, 62, 69)               # #3A3E45
MUTED_INK = (102, 110, 122)      # #666E7A
CORAL_RED = (224, 79, 68)        # #E04F44  ∠BAC & 2x
EMERALD_GREEN = (56, 152, 88)    # #389858  ∠ABC & 3x
COBALT_BLUE = (45, 118, 206)     # #2D76CE  ∠ACB = 90° & semicircle
GOLD = (232, 160, 0)             # #E8A000  Indicate highlights
CARD_FILL = (255, 254, 250)      # subtle warm white card
CARD_BORDER = (212, 218, 224)
ANSWER_FILL = (237, 246, 239)
ANSWER_BORDER = (56, 152, 88)

LEFT = np.array([-1.0, 0.0])
RIGHT = np.array([1.0, 0.0])
DOWN = np.array([0.0, -1.0])

DEFAULT_AUDIO_PATH = Path(
    "/mnt/c/Users/Karan/Desktop/Passion Projects/Manim/CircleTheorems/Voice Recordings/Question 16-enhanced-v2(1).wav"
)
AUDIO_DURATION = 30.484

QUALITY_PRESETS: dict[str, tuple[int, int, int]] = {
    "low": (854, 480, 15),
    "medium": (1280, 720, 30),
    "high": (1920, 1080, 60),
}


def _sector_between(
    center: np.ndarray,
    p1: np.ndarray,
    p2: np.ndarray,
    fill_color: tuple[int, int, int],
    radius: float = 0.72,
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
    offset_dist: float = 0.42,
    font_scale: float = 0.85,
) -> MathLabel:
    mid_angle = sector.start_angle + 0.5 * sector.angle
    radial = np.array([math.cos(mid_angle), math.sin(mid_angle)])
    pos = sector.arc_center + (sector.outer_radius + offset_dist) * radial
    return MathLabel(tex, position=pos, color=color, font_scale=font_scale, z_index=4)


class Question16Scene(Scene):
    """Audio-synced explanation of Question 16 (angle in a semicircle, 30.484 s)."""

    def __init__(self, *args, **kwargs) -> None:
        super().__init__(*args, **kwargs)
        self._bg_image: skia.Image | None = None

    def _build_paper_background(self) -> skia.Image:
        surf = skia.Surface.MakeRasterN32Premul(self.width, self.height)
        canvas = surf.getCanvas()
        canvas.clear(skia_color(PAPER_BG, 1.0))

        # Minor & major graph-paper grid scaled consistently with viewport height.
        minor_step = 30.0 * (self.height / 1080.0)
        major_every = 4

        minor_paint = skia.Paint(
            AntiAlias=False,
            Style=skia.Paint.kStroke_Style,
            StrokeWidth=max(1.0, 1.0 * (self.height / 1080.0)),
            Color=skia_color(GRID_MINOR, 0.72),
        )
        major_paint = skia.Paint(
            AntiAlias=False,
            Style=skia.Paint.kStroke_Style,
            StrokeWidth=max(1.0, 1.5 * (self.height / 1080.0)),
            Color=skia_color(GRID_MAJOR, 0.85),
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

        # Gentle radial vignette around the paper edges.
        shader = skia.GradientShader.MakeRadial(
            center=(cx, cy),
            radius=max(self.width, self.height) * 0.68,
            colors=[
                skia.Color(0, 0, 0, 0),
                skia.Color(0, 0, 0, 0),
                skia.Color(62, 58, 48, 28),
            ],
            positions=[0.0, 0.60, 1.0],
        )
        vig_paint = skia.Paint(AntiAlias=True, Shader=shader)
        canvas.drawRect(skia.Rect.MakeWH(self.width, self.height), vig_paint)
        return surf.makeImageSnapshot()

    def draw_background(self, canvas: skia.Canvas) -> None:
        if self.transparent:
            super().draw_background(canvas)
            return
        if self._bg_image is None:
            self._bg_image = self._build_paper_background()
        canvas.drawImage(self._bg_image, 0, 0)

    def render(self) -> Path:
        try:
            return super().render()
        finally:
            self._bg_image = None

    def construct(self) -> None:
        # True-to-scale geometry for x = 18°: ∠BAC = 36°, ∠ABC = 54°, ∠ACB = 90°
        O = np.array([-3.15, -0.15])
        radius = 2.60
        circle = Circle(radius=radius, center=O, color=INK, stroke_width=4.2, z_index=2)

        ang_a = math.radians(160)
        ang_b = math.radians(-20)
        ang_c = math.radians(-92)
        A = circle.point_at_angle(ang_a)
        B = circle.point_at_angle(ang_b)
        C = circle.point_at_angle(ang_c)

        AB_line = Line(A, B, color=INK, stroke_width=3.8, z_index=3)
        AC_line = Line(A, C, color=INK, stroke_width=3.8, z_index=3)
        BC_line = Line(B, C, color=INK, stroke_width=3.8, z_index=3)
        O_dot = Dot(O, radius=0.065, color=INK, z_index=4)

        # Normal perpendicular to AB pointing up-right keeps O label clear of diameter AB.
        ab_normal = np.array([math.cos(math.radians(70)), math.sin(math.radians(70))])
        A_label = MathLabel("A", color=INK, font_scale=0.82, z_index=5).next_to(A, LEFT, self.vp, buff=0.18)
        B_label = MathLabel("B", color=INK, font_scale=0.82, z_index=5).next_to(B, RIGHT, self.vp, buff=0.18)
        C_label = MathLabel("C", color=INK, font_scale=0.82, z_index=5).next_to(C, DOWN, self.vp, buff=0.20)
        O_label = MathLabel("O", color=INK, font_scale=0.72, z_index=5).move_to(O + 0.38 * ab_normal)

        # Angle sectors & labels
        BAC_sector = _sector_between(A, C, B, CORAL_RED, radius=0.78, fill_opacity=0.34, z_index=1)
        BAC_2x = _angle_label("2x", BAC_sector, CORAL_RED, offset_dist=0.46, font_scale=0.80)

        ABC_sector = _sector_between(B, A, C, EMERALD_GREEN, radius=0.72, fill_opacity=0.34, z_index=1)
        ABC_3x = _angle_label("3x", ABC_sector, EMERALD_GREEN, offset_dist=0.44, font_scale=0.80)

        ACB_right_angle = RightAngle(C, A - C, B - C, length=0.38, color=COBALT_BLUE, stroke_width=3.6, z_index=3)
        c_bisector = normalize(normalize(A - C) + normalize(B - C))
        ACB_90 = MathLabel(
            r"90^\circ",
            position=C + 0.86 * c_bisector,
            color=COBALT_BLUE,
            font_scale=0.72,
            z_index=4,
        )

        # Translucent lower semicircle highlight (from A=160° CCW 180° through C to B=-20°)
        semicircle_fill = AnnularSector(
            arc_center=O,
            outer_radius=radius,
            start_angle=ang_a,
            angle=math.pi,
            fill_color=COBALT_BLUE,
            fill_opacity=0.14,
            z_index=0,
        )
        bottom_arc = Arc(radius, ang_a, math.pi, center=O, color=COBALT_BLUE, stroke_width=5.2, z_index=2)

        # Right-hand explanation column
        col_x = 3.65
        card_w = 5.75
        text_left = col_x - card_w * 0.5 + 0.30

        header_tag = TextLabel(
            "CIRCLE THEOREM",
            position=(col_x, 3.12),
            color=COBALT_BLUE,
            pt_at_1080p=24.0,
            bold=True,
            z_index=4,
        )
        header_rule = Line((col_x - 1.25, 2.86), (col_x + 1.25, 2.86), color=CARD_BORDER, stroke_width=2.0, z_index=3)

        question_box = RoundedBox(
            center=(col_x, 2.38),
            width=card_w,
            height=0.68,
            corner_radius=0.12,
            fill_color=CARD_FILL,
            fill_opacity=0.92,
            stroke_color=CARD_BORDER,
            stroke_width=1.6,
            accent_color=INK,
            accent_width=0.09,
        )
        question_text = TextLabel(
            "Find the value of x",
            position=(text_left, 2.38),
            color=INK,
            pt_at_1080p=30.0,
            bold=True,
            align="left",
            z_index=4,
        )

        step1_box = RoundedBox(
            center=(col_x, 1.48),
            width=card_w,
            height=0.70,
            corner_radius=0.12,
            fill_color=CARD_FILL,
            fill_opacity=0.92,
            stroke_color=CARD_BORDER,
            stroke_width=1.6,
            accent_color=GOLD,
            accent_width=0.09,
        )
        step1_text = TextLabel(
            "AB passes through O  →  diameter",
            position=(text_left, 1.48),
            color=INK,
            pt_at_1080p=27.0,
            align="left",
            z_index=4,
        )

        step2_box = RoundedBox(
            center=(col_x, 0.58),
            width=card_w,
            height=0.70,
            corner_radius=0.12,
            fill_color=CARD_FILL,
            fill_opacity=0.92,
            stroke_color=CARD_BORDER,
            stroke_width=1.6,
            accent_color=COBALT_BLUE,
            accent_width=0.09,
        )
        step2_text = TextLabel(
            "Angle in a semicircle  →  ∠ACB = 90°",
            position=(text_left, 0.58),
            color=INK,
            pt_at_1080p=26.5,
            align="left",
            z_index=4,
        )

        step3_text = TextLabel(
            "Angles in a triangle add up to 180°",
            position=(col_x, -0.18),
            color=MUTED_INK,
            pt_at_1080p=26.0,
            z_index=4,
        )

        # Color-coded TeX-aligned equation: "2x + 3x + 90 = 180" (12 glyphs)
        eq1_tex = "2x + 3x + 90 = 180"
        eq1_colors = {
            0: CORAL_RED,
            1: CORAL_RED,
            3: EMERALD_GREEN,
            4: EMERALD_GREEN,
            6: COBALT_BLUE,
            7: COBALT_BLUE,
        }
        eq1_y = -0.92
        eq1_part1 = RichMathLabel(eq1_tex, (col_x, eq1_y), INK, eq1_colors, visible_range=(0, 2), font_scale=0.98)
        eq1_part2 = RichMathLabel(eq1_tex, (col_x, eq1_y), INK, eq1_colors, visible_range=(2, 5), font_scale=0.98)
        eq1_part3 = RichMathLabel(eq1_tex, (col_x, eq1_y), INK, eq1_colors, visible_range=(5, 8), font_scale=0.98)
        eq1_part4 = RichMathLabel(eq1_tex, (col_x, eq1_y), INK, eq1_colors, visible_range=(8, 12), font_scale=0.98)

        eq2 = MathLabel("5x = 90", position=(col_x, -1.72), color=INK, font_scale=1.00, z_index=4)

        answer_box = RoundedBox(
            center=(col_x, -2.68),
            width=3.20,
            height=0.92,
            corner_radius=0.16,
            fill_color=ANSWER_FILL,
            fill_opacity=0.95,
            stroke_color=ANSWER_BORDER,
            stroke_width=2.6,
            z_index=2,
        )
        eq3 = MathLabel("x = 18", position=(col_x, -2.68), color=EMERALD_GREEN, font_scale=1.18, z_index=4)

        # 0.00s – 1.30s: Lead-in draw diagram & header
        self.play(
            Create(circle),
            Create(AB_line),
            Create(AC_line),
            Create(BC_line),
            Create(O_dot),
            Write(A_label),
            Write(B_label),
            Write(C_label),
            Write(O_label),
            FadeIn(Group(header_tag, header_rule)),
            run_time=1.05,
        )
        self.wait_until(1.30)

        # 1.30s – 3.28s: "Here we have a triangle inscribed in a circle."
        self.play(
            Indicate(Group(AB_line, AC_line, BC_line), scale_factor=1.06, highlight_color=GOLD),
            run_time=0.95,
        )
        self.play(
            Indicate(circle, scale_factor=1.04, highlight_color=GOLD),
            run_time=0.95,
        )
        self.wait_until(3.55)

        # 3.55s – 7.73s: "If BAC is 2x and ABC is 3x, what is the value of x?"
        self.play(GrowFromPoint(BAC_sector, A), Write(BAC_2x), run_time=0.95)
        self.wait_until(4.75)

        self.play(GrowFromPoint(ABC_sector, B), Write(ABC_3x), run_time=0.95)
        self.wait_until(6.05)

        self.play(
            Indicate(BAC_2x, scale_factor=1.22, highlight_color=GOLD),
            Indicate(ABC_3x, scale_factor=1.22, highlight_color=GOLD),
            FadeIn(Group(question_box, question_text)),
            run_time=1.10,
        )
        self.wait_until(8.22)

        # 8.22s – 11.25s: "Since the line AB passes through the centre of the circle at point O,"
        self.play(Indicate(AB_line, scale_factor=1.05, highlight_color=GOLD), run_time=1.15)
        self.wait_until(9.65)
        self.play(Indicate(Group(O_dot, O_label), scale_factor=1.35, highlight_color=GOLD), run_time=1.20)
        self.wait_until(11.58)

        # 11.58s – 13.30s: "we know it must be equal to the diameter."
        self.play(
            Indicate(AB_line, scale_factor=1.05, highlight_color=GOLD),
            FadeIn(Group(step1_box, step1_text)),
            run_time=1.10,
        )
        self.wait_until(13.80)

        # 13.58s – 18.38s: "Therefore, angle ACB must be 90 degrees since it's the angle in the semicircle."
        self.play(Create(ACB_right_angle), Write(ACB_90), run_time=1.00)
        self.wait_until(15.20)
        self.play(
            Indicate(ACB_right_angle, scale_factor=1.22, highlight_color=GOLD),
            FadeIn(Group(step2_box, step2_text)),
            run_time=0.95,
        )
        self.wait_until(16.40)
        self.play(
            FadeIn(semicircle_fill),
            Indicate(Group(bottom_arc, AB_line), scale_factor=1.03, highlight_color=COBALT_BLUE),
            run_time=1.40,
        )
        self.remove(bottom_arc)
        self.wait_until(18.30)
        self.play(FadeOut(semicircle_fill), run_time=0.45)
        self.wait_until(18.88)

        # 18.88s – 21.33s: "Angles in a triangle add up to 180 degrees,"
        self.play(
            Indicate(Group(AB_line, AC_line, BC_line), scale_factor=1.05, highlight_color=GOLD),
            FadeIn(step3_text),
            run_time=1.15,
        )
        self.wait_until(21.55)

        # 21.58s – 25.20s: "so 2x + 3x + 90 = 180,"
        self.play(
            Indicate(Group(BAC_sector, BAC_2x), scale_factor=1.14, highlight_color=GOLD),
            Write(eq1_part1),
            run_time=0.75,
        )
        self.wait_until(22.35)
        self.play(
            Indicate(Group(ABC_sector, ABC_3x), scale_factor=1.14, highlight_color=GOLD),
            Write(eq1_part2),
            run_time=0.75,
        )
        self.wait_until(23.15)
        self.play(
            Indicate(Group(ACB_right_angle, ACB_90), scale_factor=1.18, highlight_color=GOLD),
            Write(eq1_part3),
            run_time=0.80,
        )
        self.wait_until(24.05)
        self.play(Write(eq1_part4), run_time=0.75)
        self.wait_until(25.45)

        # 25.45s – 27.03s: "and so 5x equals to 90,"
        self.play(Write(eq2), run_time=1.05)
        self.wait_until(27.23)

        # 27.23s – 28.48s: "making x equal to 18."
        self.play(FadeIn(answer_box), Write(eq3), run_time=1.05)
        self.wait_until(AUDIO_DURATION)


def main() -> None:
    parser = argparse.ArgumentParser(description="Render the audio-synced Question 16 animation with Skia.")
    parser.add_argument(
        "-q",
        "--quality",
        choices=tuple(QUALITY_PRESETS.keys()),
        default="high",
        help="Render preset: low (480p15), medium (720p30), high (1080p60).",
    )
    parser.add_argument(
        "-t",
        "--transparent",
        action="store_true",
        help="Render a transparent RGBA .mov (no background paper or audio).",
    )
    parser.add_argument(
        "--audio",
        type=Path,
        default=None,
        help="Path to voiceover audio file (defaults to Question 16-enhanced-v2(1).wav).",
    )
    parser.add_argument(
        "--no-audio",
        action="store_true",
        help="Render without muxing an audio track.",
    )
    parser.add_argument(
        "-o",
        "--output",
        type=Path,
        default=None,
        help="Custom output file path.",
    )
    args = parser.parse_args()

    width, height, fps = QUALITY_PRESETS[args.quality]
    if args.output is not None:
        out_path = args.output
    else:
        ext = "mov" if args.transparent else "mp4"
        out_path = Path("media") / "videos" / "question_16" / f"{height}p{fps}" / f"Question16.{ext}"

    audio_path: Path | None
    if args.transparent or args.no_audio:
        audio_path = None
    elif args.audio is not None:
        if not args.audio.is_file():
            print(f"Error: audio file not found: {args.audio}", file=sys.stderr)
            sys.exit(2)
        audio_path = args.audio
    elif DEFAULT_AUDIO_PATH.is_file():
        audio_path = DEFAULT_AUDIO_PATH
    else:
        print(f"Warning: default audio not found ({DEFAULT_AUDIO_PATH}); rendering silent video.", file=sys.stderr)
        audio_path = None

    t0 = time.perf_counter()
    scene = Question16Scene(
        output_path=out_path,
        width=width,
        height=height,
        fps=fps,
        transparent=args.transparent,
        audio_path=audio_path,
    )
    try:
        rendered = scene.render()
    except KeyboardInterrupt:
        print("\nRender cancelled.", file=sys.stderr)
        sys.exit(130)
    elapsed = time.perf_counter() - t0
    print(f"Rendered {rendered} ({width}x{height}@{fps}fps, {scene._frames_written} frames) in {elapsed:.2f}s")


if __name__ == "__main__":
    main()
