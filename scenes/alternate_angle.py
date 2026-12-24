from __future__ import annotations

import argparse
import math
import sys
import time
from pathlib import Path

import numpy as np

from animator import (
    GREEN,
    GREY,
    RED,
    AnnularSector,
    Arc,
    Circle,
    Create,
    Dot,
    FadeOpacity,
    Group,
    GrowFromPoint,
    Indicate,
    Line,
    MathLabel,
    MorphLabel,
    MorphRightAngle,
    RightAngle,
    ScaleToZero,
    Scene,
    Uncreate,
    Unwrite,
    Write,
)
from animator.primitives import interior_sector_angles, normalize, rotate_vec

UP = np.array([0.0, 1.0])
DOWN = np.array([0.0, -1.0])
LEFT = np.array([-1.0, 0.0])
RIGHT = np.array([1.0, 0.0])
UL = np.array([-1.0, 1.0])
DR = np.array([1.0, -1.0])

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
    radius: float = 0.75,
    fill_opacity: float = 0.75,
) -> AnnularSector:
    start, sweep = interior_sector_angles(center, p1, p2)
    return AnnularSector(
        arc_center=center,
        outer_radius=radius,
        start_angle=start,
        angle=sweep,
        fill_color=fill_color,
        fill_opacity=fill_opacity,
    )


def _angle_label(
    tex: str,
    sector: AnnularSector,
    color: tuple[int, int, int],
    proportion: float = 0.5,
    offset_dist: float = 0.35,
    extra_shift: tuple[float, float] = (0.0, 0.0),
) -> MathLabel:
    mid_angle = sector.start_angle + proportion * sector.angle
    radial = np.array([math.cos(mid_angle), math.sin(mid_angle)])
    pos = sector.arc_center + (sector.outer_radius + offset_dist) * radial + np.array(extra_shift)
    return MathLabel(tex, position=pos, color=color)


class AlternateAngleScene(Scene):
    """Beat-by-beat recreation of the archived Manim script alternateAngle.py (76.00 s)."""

    def construct(self) -> None:
        circle_radius = 3.0
        isolate_opacity = 0.15

        circle = Circle(radius=circle_radius, color=GREY)
        A = circle.point_at_angle(math.radians(110))
        B = circle.point_at_angle(math.radians(10))
        C = circle.point_at_angle(math.radians(250))
        O = circle.center.copy()
        F = circle.point_at_angle(math.radians(70))

        # Tangent DCE at C, perpendicular to OC, total length 5.
        perp_c = normalize(rotate_vec(C - O, math.pi / 2.0))
        line_length = 5.0
        D = C - perp_c * (line_length * 0.5)
        E = C + perp_c * (line_length * 0.5)

        DCE_line = Line(D, E, color=GREY)
        AC_line = Line(A, C, color=GREY)
        AB_line = Line(A, B, color=GREY)
        BC_line = Line(B, C, color=GREY)

        A_label = MathLabel("A", color=GREY).next_to(A, UL, self.vp, buff=0.18)
        B_label = MathLabel("B", color=GREY).next_to(B, RIGHT, self.vp, buff=0.22)
        C_label = MathLabel("C", color=GREY).next_to(C, DOWN, self.vp, buff=0.22)
        O_label = MathLabel("O", color=GREY).next_to(O, LEFT, self.vp, buff=0.22)
        F_label = MathLabel("F", color=GREY).next_to(F, UP, self.vp, buff=0.20)
        D_label = MathLabel("D", color=GREY).next_to(D, LEFT, self.vp, buff=0.22)
        E_label = MathLabel("E", color=GREY).next_to(E, RIGHT, self.vp, buff=0.22)

        # Start state (0 s)
        self.add(circle, AC_line, AB_line, BC_line, DCE_line, A_label, B_label, C_label, D_label, E_label)

        # Initial 4 tangent/alternate angle sectors
        BCE_angleLabel = _sector_between(C, B, E, RED)
        BAC_angleLabel = _sector_between(A, C, B, RED)
        ACD_angleLabel = _sector_between(C, A, D, GREEN)
        ABC_angleLabel = _sector_between(B, A, C, GREEN)

        self.play(
            GrowFromPoint(BCE_angleLabel, C),
            GrowFromPoint(BAC_angleLabel, A),
            GrowFromPoint(ACD_angleLabel, C),
            GrowFromPoint(ABC_angleLabel, B),
        )
        self.wait(1)

        # Highlight BCE and BAC
        self.play(Indicate(BCE_angleLabel))
        self.wait(1)
        self.play(Indicate(BAC_angleLabel))
        self.wait(1)

        # Highlight ACD and ABC
        self.play(Indicate(ACD_angleLabel))
        self.wait(1)
        self.play(Indicate(ABC_angleLabel))
        self.wait(1)

        # Undraw ACD and ABC
        self.play(
            ScaleToZero(ABC_angleLabel, B),
            ScaleToZero(ACD_angleLabel, C),
        )
        self.wait(1)

        # Label BAC = x
        BAC_x = _angle_label("x", BAC_angleLabel, RED, offset_dist=0.32)
        self.play(Write(BAC_x))
        self.wait(1)

        # Label BCE = ?
        BCE_1 = _angle_label("?", BCE_angleLabel, RED, offset_dist=0.38)
        self.play(Write(BCE_1))
        self.wait(1)

        # Draw diameter CF, point O, and label F
        CF_line = Line(C, F, color=GREY)
        FB_line = Line(F, B, color=GREY)
        O_dot = Dot(O, radius=0.055, color=GREY)

        self.play(Create(CF_line), Write(F_label), Write(O_label), Create(O_dot))
        self.wait(1)
        self.play(Create(FB_line))
        self.wait(1)

        # Triangle in semicircle highlight
        FC_arc = Arc(circle_radius, math.radians(70), -math.pi, center=O, color=GREY)
        self.play(Indicate(Group(CF_line, BC_line, FB_line)))
        self.wait(1)
        self.play(Indicate(Group(FC_arc, CF_line)))
        self.remove(FC_arc)
        self.wait(1)

        # Right angle FBC = 90°
        FBC_angleLabel = RightAngle(B, F - B, C - B, length=0.4, color=GREY)
        self.play(Create(FBC_angleLabel))
        self.wait(1)

        # Isolate ACBF (no wait in original)
        self.play(
            FadeOpacity(circle, isolate_opacity),
            FadeOpacity(DCE_line, isolate_opacity),
            FadeOpacity(BC_line, isolate_opacity),
            FadeOpacity(FBC_angleLabel, isolate_opacity),
            FadeOpacity(D_label, isolate_opacity),
            FadeOpacity(E_label, isolate_opacity),
            FadeOpacity(BCE_angleLabel, isolate_opacity),
            FadeOpacity(BCE_1, isolate_opacity),
        )

        # CFB = x (same segment as BAC)
        CFB_angleLabel = _sector_between(F, C, B, RED)
        CFB_x = _angle_label("x", CFB_angleLabel, RED, offset_dist=0.32)
        self.play(GrowFromPoint(CFB_angleLabel, F), Write(CFB_x))
        self.wait(1)

        # Isolate triangle FBC (no wait in original)
        self.play(
            FadeOpacity(AB_line, isolate_opacity),
            FadeOpacity(AC_line, isolate_opacity),
            FadeOpacity(BC_line, 1.0),
            FadeOpacity(FBC_angleLabel, 1.0),
            FadeOpacity(A_label, isolate_opacity),
            FadeOpacity(BAC_angleLabel, isolate_opacity),
            FadeOpacity(BAC_x, isolate_opacity),
        )

        # FCB = 90 - x
        FCB_angleLabel = _sector_between(C, B, F, GREEN)
        FCB_x = _angle_label("90-x", FCB_angleLabel, GREEN, offset_dist=0.58, extra_shift=(0.0, 0.08))
        self.play(GrowFromPoint(FCB_angleLabel, C), Write(FCB_x))
        self.wait(1)

        # Isolate FCE
        self.play(
            FadeOpacity(FB_line, isolate_opacity),
            FadeOpacity(FBC_angleLabel, isolate_opacity),
            FadeOpacity(DCE_line, 1.0),
            FadeOpacity(E_label, 1.0),
            FadeOpacity(CFB_angleLabel, isolate_opacity),
            FadeOpacity(CFB_x, isolate_opacity),
            FadeOpacity(BCE_angleLabel, 0.75),
            FadeOpacity(BCE_1, 1.0),
            FadeOpacity(D_label, 1.0),
        )
        self.wait(1)

        # FCB and BCE sum to FCE
        self.play(Indicate(FCB_angleLabel))
        self.wait(1)
        self.play(Indicate(BCE_angleLabel))
        self.wait(1)
        self.play(Indicate(Group(FCB_angleLabel, BCE_angleLabel)))
        self.wait(1)

        # DCE is tangent
        self.play(Indicate(DCE_line))
        self.wait(1)

        # FCE = 90°
        FCE_angleLabel = RightAngle(C, F - C, E - C, length=0.4, color=GREY)
        self.play(GrowFromPoint(FCE_angleLabel, C))
        self.wait(1)

        # BCE = x
        BCE_2 = _angle_label("x", BCE_angleLabel, RED, offset_dist=0.38)
        self.play(MorphLabel(BCE_1, BCE_2))
        self.wait(1)

        # Mirror proof for ACD and ABC
        FA_line = Line(F, A, color=GREY)
        ACD_mirror = _sector_between(C, A, D, RED)
        ABC_mirror = _sector_between(B, A, C, RED)
        AFC_angleLabel = _sector_between(F, A, C, RED)
        FCA_angleLabel = _sector_between(C, F, A, GREEN)

        FAC_angleLabel = RightAngle(A, F - A, C - A, length=0.4, color=GREY)
        FCD_angleLabel = RightAngle(C, F - C, D - C, length=0.4, color=GREY)

        ABC_x = _angle_label("x", ABC_mirror, RED, offset_dist=0.34)
        FCA_x = _angle_label("90-x", FCA_angleLabel, GREEN, offset_dist=0.72, extra_shift=(-0.22, 0.05))
        ACD_x = _angle_label("x", ACD_mirror, RED, offset_dist=0.36)
        AFC_x = _angle_label("x", AFC_angleLabel, RED, offset_dist=0.32)

        self.remove(BCE_1)
        self.play(
            Uncreate(FB_line),
            ScaleToZero(CFB_angleLabel, F),
            ScaleToZero(BCE_angleLabel, C),
            ScaleToZero(FCB_angleLabel, C),
            ScaleToZero(BAC_angleLabel, A),
            Create(FA_line),
            GrowFromPoint(ABC_mirror, B),
            GrowFromPoint(ACD_mirror, C),
            GrowFromPoint(AFC_angleLabel, F),
            GrowFromPoint(FCA_angleLabel, C),
            MorphRightAngle(FBC_angleLabel, FAC_angleLabel),
            MorphRightAngle(FCE_angleLabel, FCD_angleLabel),
            FadeOpacity(AB_line, 1.0),
            FadeOpacity(AC_line, 1.0),
            FadeOpacity(A_label, 1.0),
            MorphLabel(BAC_x, ABC_x),
            MorphLabel(FCB_x, FCA_x),
            MorphLabel(BCE_2, ACD_x),
            MorphLabel(CFB_x, AFC_x),
            FadeOpacity(circle, 1.0),
        )
        self.wait(1)

        # Reset for Proof 2 (angle at the centre)
        BAC_p2 = _sector_between(A, C, B, RED)
        BAC_x_p2 = _angle_label("x", BAC_p2, RED, offset_dist=0.32)
        BCE_p2 = _sector_between(C, B, E, RED)
        BCE_q2 = _angle_label("?", BCE_p2, RED, offset_dist=0.38)
        FCE_p2 = RightAngle(C, F - C, E - C, length=0.4, color=GREY)

        self.play(
            Uncreate(FAC_angleLabel),
            Uncreate(FCD_angleLabel),
            Uncreate(CF_line),
            Uncreate(FA_line),
            ScaleToZero(AFC_angleLabel, F),
            ScaleToZero(ABC_mirror, B),
            ScaleToZero(FCA_angleLabel, C),
            ScaleToZero(ACD_mirror, C),
            Unwrite(F_label),
            Unwrite(ABC_x),
            Unwrite(FCA_x),
            Unwrite(ACD_x),
            GrowFromPoint(BAC_p2, A),
            MorphLabel(AFC_x, BAC_x_p2),
            GrowFromPoint(BCE_p2, C),
            Write(BCE_q2),
        )
        self.wait(1)

        # Draw BO, CO, and right angle at C (radius OC perp tangent DCE)
        BO_line = Line(B, O, color=GREY)
        CO_line = Line(C, O, color=GREY)
        self.play(Create(BO_line), Create(CO_line), Create(FCE_p2))
        self.wait(1)

        # BOC = 2x
        BOC_angleLabel = _sector_between(O, C, B, RED)
        BOC_2x = _angle_label("2x", BOC_angleLabel, RED, offset_dist=0.38)
        self.play(GrowFromPoint(BOC_angleLabel, O), Write(BOC_2x))
        self.wait(1)

        # Angle at the centre rule
        self.play(Indicate(BOC_angleLabel))
        self.wait(1)
        self.play(Indicate(BAC_p2))
        self.wait(1)

        # Isosceles base angles OCB = OBC = y
        OCB_angleLabel = _sector_between(C, B, O, GREEN)
        OCB_y = _angle_label("y", OCB_angleLabel, GREEN, offset_dist=0.34)
        OBC_angleLabel = _sector_between(B, O, C, GREEN)
        OBC_y = _angle_label("y", OBC_angleLabel, GREEN, offset_dist=0.34)
        self.play(
            GrowFromPoint(OCB_angleLabel, C),
            GrowFromPoint(OBC_angleLabel, B),
            Write(OBC_y),
            Write(OCB_y),
        )
        self.wait(1)

        # Midpoint G of BC, perpendicular bisector OG, split 2x -> x and x
        G = BC_line.get_center()
        GO_line = Line(O, G, color=GREY)
        G_label = MathLabel("G", color=GREY).next_to(G, DR, self.vp, buff=0.22)

        COG_angleLabel = _sector_between(O, C, G, RED)
        BOG_angleLabel = _sector_between(O, G, B, RED)
        COG_x = _angle_label("x", COG_angleLabel, RED, offset_dist=0.30)
        BOG_x = _angle_label("x", BOG_angleLabel, RED, offset_dist=0.30)

        self.play(
            Create(GO_line),
            Write(G_label),
            MorphLabel(BOC_2x, COG_x),
            Write(BOG_x),
        )
        self.wait(1)

        # Two right angles at G
        OGB_angleLabel = RightAngle(G, O - G, B - G, length=0.4, color=GREY)
        OGC_angleLabel = RightAngle(G, O - G, C - G, length=0.4, color=GREY)
        self.play(Create(OGC_angleLabel), Create(OGB_angleLabel))
        self.wait(1)

        # Split BC seamlessly into CG and BG; split BOC into COG and BOG
        CG_line = Line(C, G, color=GREY)
        BG_line = Line(B, G, color=GREY)
        self.add(CG_line, BG_line)
        self.remove(BC_line)
        self.add(COG_angleLabel, BOG_angleLabel)
        self.remove(BOC_angleLabel)

        # Isolate right triangle OGC (keeping COG_x bright, matching CreateCircle.mp4).
        self.play(
            FadeOpacity(AC_line, isolate_opacity),
            FadeOpacity(AB_line, isolate_opacity),
            FadeOpacity(BG_line, isolate_opacity),
            FadeOpacity(DCE_line, isolate_opacity),
            FadeOpacity(OGB_angleLabel, isolate_opacity),
            FadeOpacity(A_label, isolate_opacity),
            FadeOpacity(OBC_angleLabel, isolate_opacity),
            FadeOpacity(OBC_y, isolate_opacity),
            FadeOpacity(B_label, isolate_opacity),
            FadeOpacity(BCE_p2, isolate_opacity),
            FadeOpacity(BCE_q2, isolate_opacity),
            FadeOpacity(D_label, isolate_opacity),
            FadeOpacity(E_label, isolate_opacity),
            FadeOpacity(BAC_p2, isolate_opacity),
            FadeOpacity(BAC_x_p2, isolate_opacity),
            FadeOpacity(BO_line, isolate_opacity),
            FadeOpacity(circle, isolate_opacity),
            FadeOpacity(BOG_angleLabel, isolate_opacity),
            FadeOpacity(BOG_x, isolate_opacity),
            FadeOpacity(FCE_p2, isolate_opacity),
        )
        self.wait(1)

        # Isolate OCE (right angle between radius OC and tangent DCE)
        self.play(
            FadeOpacity(GO_line, isolate_opacity),
            FadeOpacity(DCE_line, 1.0),
            FadeOpacity(OGC_angleLabel, isolate_opacity),
            FadeOpacity(COG_angleLabel, isolate_opacity),
            FadeOpacity(COG_x, isolate_opacity),
            FadeOpacity(D_label, 1.0),
            FadeOpacity(E_label, 1.0),
            FadeOpacity(BCE_q2, 1.0),
            FadeOpacity(BCE_p2, 1.0),
            FadeOpacity(FCE_p2, 1.0),
        )
        self.wait(1)

        # Highlight OCB and BCE
        self.play(Indicate(OCB_angleLabel))
        self.wait(1)
        self.play(Indicate(BCE_p2))
        self.wait(1)

        # BCE = x
        BCE_x2 = _angle_label("x", BCE_p2, RED, offset_dist=0.38)
        self.play(MorphLabel(BCE_q2, BCE_x2))
        self.wait(1)

        # Reset whole diagram
        self.play(
            Uncreate(BO_line),
            Uncreate(CO_line),
            Uncreate(O_dot),
            Uncreate(GO_line),
            Uncreate(OGC_angleLabel),
            Uncreate(OGB_angleLabel),
            Uncreate(FCE_p2),
            Unwrite(BAC_x_p2),
            Unwrite(BOG_x),
            Unwrite(COG_x),
            Unwrite(OBC_y),
            Unwrite(OCB_y),
            Unwrite(BCE_x2),
            Unwrite(O_label),
            Unwrite(G_label),
            FadeOpacity(circle, 1.0),
            FadeOpacity(A_label, 1.0),
            FadeOpacity(B_label, 1.0),
            ScaleToZero(BAC_p2, A),
            ScaleToZero(COG_angleLabel, O),
            ScaleToZero(BOG_angleLabel, O),
            ScaleToZero(OCB_angleLabel, C),
            ScaleToZero(BCE_p2, C),
            ScaleToZero(OBC_angleLabel, B),
            FadeOpacity(AB_line, 1.0),
            FadeOpacity(AC_line, 1.0),
            FadeOpacity(BG_line, 1.0),
        )
        self.wait(1)


def main() -> None:
    parser = argparse.ArgumentParser(description="Render the Alternate Angle Theorem animation with Skia.")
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
        help="Render a transparent RGBA .mov instead of a black-background .mp4.",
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
        out_path = Path("media") / "videos" / "alternate_angle" / f"{height}p{fps}" / f"AlternateAngle.{ext}"

    t0 = time.perf_counter()
    scene = AlternateAngleScene(
        output_path=out_path,
        width=width,
        height=height,
        fps=fps,
        transparent=args.transparent,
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
