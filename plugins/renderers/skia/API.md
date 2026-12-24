# Skia Animator API Reference

Concise reference for generating `animator` Python scenes executed by `plugins/renderers/skia/adapter.py`.

## Imports

```python
import math
import numpy as np
import skia

from animator import (
    AnnularSector, Arc, Circle, Dot, Group, Line,
    MathLabel, RichMathLabel, RightAngle, RoundedBox, Scene, TextLabel,
    Create, FadeIn, FadeOpacity, FadeOut, GrowFromPoint, Indicate,
    ScaleToZero, Uncreate, Unwrite, Write,
    TimelineContext, lerp, smooth, there_and_back,
)
from animator.easing import skia_color
from animator.primitives import interior_sector_angles, normalize
```

## Scene Class Contract

Define a `Scene` subclass named `ChapterScene`. Accept `style: dict | None = None` alongside `*args, **kwargs`:

```python
def hex_to_rgb(value: str, fallback: tuple[int, int, int] = (0, 0, 0)) -> tuple[int, int, int]:
    h = value.lstrip("#")
    if len(h) != 6:
        return fallback
    return (int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16))


class ChapterScene(Scene):
    def __init__(self, *args, style: dict | None = None, **kwargs):
        super().__init__(*args, **kwargs)
        self.style = style or {}

    def draw_background(self, canvas: skia.Canvas) -> None:
        if self.transparent:
            canvas.clear(skia.Color(0, 0, 0, 0))
            return
        bg = hex_to_rgb(self.style.get("background", "#F5F3EC"), (245, 243, 236))
        canvas.clear(skia.Color(bg[0], bg[1], bg[2], 255))

    def construct(self) -> None:
        ...
```

## World Coordinates

Origin `(0, 0)` is the frame center; `+x` is right, `+y` is up. The short side spans `8.0` world units.

- **16:9 (landscape)**: `x in [-7.11, 7.11]`, `y in [-4.0, 4.0]` (diagram left `x ~ -3.15`, notes right `x ~ 3.65`).
- **9:16 (portrait)**: `x in [-4.0, 4.0]`, `y in [-7.11, 7.11]` (diagram top `y ~ 2.5`, notes bottom `y ~ -3.2`).

## Scene Methods

- `self.add(*mobjects)` — register and show immediately (`visible = True`).
- `self.remove(*mobjects)` — hide and unregister.
- `self.play(*animations, run_time=1.0)` — run animations in parallel; animated mobjects are auto-registered.
- `self.wait(duration=1.0)` — hold current frame.
- `self.wait_until(target_time)` — wait until elapsed scene time reaches `target_time`.
- `self.wait_until_beat(beat_id, at="end", offset=0.0)` — `at` is `"start"`, `"end"`, or `"pause_end"`. Requires `self.timeline`.
- `self.vp` — `Viewport` helper (`self.vp.is_portrait`, `self.vp.world_width`, `self.vp.world_height`).

## Timeline Synchronization

`self.timeline` is a `TimelineContext | None`. Always guard for `None` so scenes remain runnable standalone:

```python
if self.timeline is not None:
    b1 = self.timeline.beat("b1")
    span = self.timeline.word_span("w_001", "w_004")
    self.wait_until(span.start)
    self.play(Create(circle), run_time=max(0.25, span.duration))
    self.wait_until_beat("b1", at="pause_end")
else:
    self.play(Create(circle), run_time=1.0)
    self.wait(0.5)
```

`BeatTiming` fields: `id`, `start`, `end`, `duration`, `pause_start`, `pause_end`, `pause_duration`, `text`.
`SpanTiming` fields: `start`, `end`, `duration`, `start_text`, `end_text`.

## Primitives

All colors are integer `(r, g, b)` tuples in `0..255`.

- `Circle(radius, center=(0.0, 0.0), color=GREY, stroke_width=4.0, z_index=0)` — method: `.point_at_angle(angle_rad)`.
- `Line(start, end, color=GREY, stroke_width=4.0, z_index=2)` — methods: `.get_start()`, `.get_end()`, `.get_center()`, `.get_angle()`.
- `Arc(radius, start_angle, angle, center=(0.0, 0.0), color=GREY, stroke_width=4.0, z_index=2)` — angles in radians, CCW positive.
- `Dot(point, radius=0.05, color=GREY, z_index=3)`.
- `AnnularSector(arc_center, outer_radius=0.75, start_angle=0.0, angle=0.0, fill_color=RED, fill_opacity=0.75, z_index=1)`.
  Use `start, sweep = interior_sector_angles(center, p1, p2)` for the interior angle `<= pi`.
- `RightAngle(vertex, dir1, dir2, length=0.4, color=GREY, stroke_width=4.0, z_index=2)`.
- `MathLabel(tex, position=(0.0, 0.0), color=GREY, font_scale=1.0, z_index=4)` — methods: `.move_to(pt)`, `.shift(delta)`, `.next_to(pt, direction, self.vp, buff=0.25)`.
- `RichMathLabel(tex, position=(0.0, 0.0), default_color=GREY, glyph_colors=None, visible_range=None, font_scale=1.0, z_index=4)` — `glyph_colors` maps glyph index `int -> (r, g, b)`; `visible_range=(lo, hi)` slices glyphs for aligned reveal.
- `TextLabel(text, position=(0.0, 0.0), color=GREY, pt_at_1080p=30.0, bold=False, align="center", opacity=1.0, z_index=4)` — `align` is `"center"` or `"left"`.
- `RoundedBox(center, width, height, corner_radius=0.14, fill_color=(255, 255, 255), fill_opacity=0.90, stroke_color=(206, 212, 219), stroke_width=1.6, accent_color=None, accent_width=0.10, opacity=1.0, z_index=2)`.
- `Group(*members)` — logical grouping for `FadeIn`, `FadeOut`, and `Indicate` around a shared center.

## Animations

- `Create(target, rate_func=smooth)` / `Uncreate(target, rate_func=smooth)`
- `Write(target, rate_func=smooth)` / `Unwrite(target, rate_func=smooth)` — for `MathLabel` or `RichMathLabel`
- `FadeIn(target, target_opacity=None, rate_func=smooth)` / `FadeOut(target, rate_func=smooth)` — `target` may be a `Mobject` or `Group`
- `FadeOpacity(target, target_opacity, rate_func=smooth)`
- `GrowFromPoint(target, pivot, rate_func=smooth)` / `ScaleToZero(target, pivot, rate_func=smooth)`
- `Indicate(target, scale_factor=1.2, highlight_color=YELLOW)` — `target` may be a `Mobject` or `Group`

Helper: `skia_color(rgb, opacity=1.0)` converts `(r, g, b)` + alpha into a Skia color int. `normalize(v)` returns a unit 2D numpy vector.

## Scene Style & Visual Effects

Pass `style` into `Scene` (or call `self.set_style(style)`). The base `Scene.draw_background()` uses `style["bg"]` / `style["background"]` and optionally draws a minor/major graph grid when `style["showGrid"]` is truthy (`gridMinor`, `gridMajor`).

`Scene` automatically applies vector sketch strokes and full-frame post-effects configured under `style["effects"]` (both camelCase and snake_case accepted for `chromaticAberration`):

- `sketchiness` (`0.0..1.0`): hand-drawn `DiscretePathEffect` on stroked primitives (`Circle`, `Line`, `Arc`, `RightAngle`, `RoundedBox`), plus a subtle deterministic second ink pass above `0.35`.
- `chromaticAberration` / `chromatic_aberration` (`0.0..10.0` px at 1080p): edge-clamped horizontal R/B channel shift.
- `glow` (`0.0..1.0`): blurred screen-blended bloom pass.
- `grain` (`0.0..1.0`): deterministic seeded luminance film grain (alpha preserved on transparent renders).
- `vignette` (`0.0..1.0`): smooth radial corner darkening (skipped when `transparent=True`).
- `scanlines` (`0.0..1.0`): subtle darkening on every 3rd scanline.

## Hard Rules

1. **NEVER** call `render()` inside `construct()` or at module import time.
2. **NEVER** use unsupported matplotlib mathtext macros (`\text{}`, `\textbf{}`, `\begin{align}`, `\mathbb{}`). Use `TextLabel` for prose and simple mathtext (`r"2x + 3x = 90"`, `r"\angle BAC"`, `r"90^\circ"`) for `MathLabel` / `RichMathLabel`.
3. **ALWAYS** pass `(r, g, b)` integer tuples (`0..255`) for colors — never hex strings or CSS names directly to primitives.
4. Do not invent kwargs not listed above.
