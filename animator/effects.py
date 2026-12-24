from __future__ import annotations

import math
from dataclasses import dataclass
from typing import Any

import numpy as np
import skia

_VIGNETTE_CACHE: dict[tuple[int, int], np.ndarray] = {}


def _clamp_float(value: Any, lo: float, hi: float, default: float = 0.0) -> float:
    if isinstance(value, bool):
        return default
    try:
        num = float(value)
    except (TypeError, ValueError):
        return default
    if not math.isfinite(num):
        return default
    return max(lo, min(hi, num))


@dataclass
class StyleEffects:
    sketchiness: float = 0.0
    chromatic_aberration: float = 0.0
    glow: float = 0.0
    grain: float = 0.0
    vignette: float = 0.0
    scanlines: float = 0.0

    def __post_init__(self) -> None:
        self.sketchiness = _clamp_float(self.sketchiness, 0.0, 1.0)
        self.chromatic_aberration = _clamp_float(self.chromatic_aberration, 0.0, 10.0)
        self.glow = _clamp_float(self.glow, 0.0, 1.0)
        self.grain = _clamp_float(self.grain, 0.0, 1.0)
        self.vignette = _clamp_float(self.vignette, 0.0, 1.0)
        self.scanlines = _clamp_float(self.scanlines, 0.0, 1.0)

    @classmethod
    def from_style(cls, style: dict[str, Any] | None) -> StyleEffects:
        if not isinstance(style, dict):
            return cls()
        raw = style.get("effects")
        if not isinstance(raw, dict):
            return cls()

        def _pick(*keys: str) -> Any:
            for k in keys:
                if k in raw:
                    return raw[k]
            return 0.0

        return cls(
            sketchiness=_clamp_float(_pick("sketchiness"), 0.0, 1.0),
            chromatic_aberration=_clamp_float(
                _pick("chromaticAberration", "chromatic_aberration"), 0.0, 10.0
            ),
            glow=_clamp_float(_pick("glow"), 0.0, 1.0),
            grain=_clamp_float(_pick("grain"), 0.0, 1.0),
            vignette=_clamp_float(_pick("vignette"), 0.0, 1.0),
            scanlines=_clamp_float(_pick("scanlines"), 0.0, 1.0),
        )

    def has_post_effects(self) -> bool:
        return (
            self.glow > 0.01
            or self.chromatic_aberration > 0.1
            or self.grain > 0.01
            or self.vignette > 0.01
            or self.scanlines > 0.01
        )


def make_sketch_path_effect(
    sketchiness: float,
    scale_1080p: float,
    seed: int = 1,
) -> skia.PathEffect | None:
    if sketchiness <= 0.01:
        return None
    s = max(0.0, min(1.0, float(sketchiness)))
    scale = max(1e-3, float(scale_1080p))
    seg_len = max(4.0, (14.0 - 8.0 * s) * scale)
    deviation = (0.8 + 3.2 * s) * scale
    return skia.DiscretePathEffect.Make(seg_len, deviation, int(seed) & 0xFFFFFFFF)


def _get_vignette_mask(width: int, height: int) -> np.ndarray:
    key = (width, height)
    mask = _VIGNETTE_CACHE.get(key)
    if mask is None:
        y = np.linspace(-1.0, 1.0, height, dtype=np.float32)[:, None]
        x = np.linspace(-1.0, 1.0, width, dtype=np.float32)[None, :]
        r2 = x * x + y * y
        falloff = np.clip((r2 - 0.15) / 1.85, 0.0, 1.0) ** 1.35
        mask = falloff[:, :, None].astype(np.float32)
        _VIGNETTE_CACHE[key] = mask
    return mask


def apply_post_effects(
    surface: skia.Surface,
    frame_buf: bytearray,
    width: int,
    height: int,
    effects: StyleEffects,
    transparent: bool = False,
    frame_idx: int = 0,
) -> None:
    scale_1080p = min(width, height) / 1080.0

    # 1. Glow / Bloom via Skia blur + screen blend.
    if effects.glow > 0.01:
        sigma = (4.0 + 14.0 * effects.glow) * scale_1080p
        img = surface.makeImageSnapshot()
        blur_filter = skia.ImageFilters.Blur(sigma, sigma)
        paint = skia.Paint(
            ImageFilter=blur_filter,
            BlendMode=skia.BlendMode.kScreen,
            Alphaf=min(0.85, effects.glow * 0.75),
        )
        canvas = surface.getCanvas()
        try:
            canvas.drawImage(img, 0, 0, skia.SamplingOptions(skia.FilterMode.kLinear), paint)
        except TypeError:
            canvas.drawImage(img, 0, 0, paint)

    if hasattr(surface, "flushAndSubmit"):
        surface.flushAndSubmit()

    arr = np.frombuffer(frame_buf, dtype=np.uint8).reshape((height, width, 4))

    # 2. Chromatic Aberration (edge-clamped, never wrapping around).
    if effects.chromatic_aberration > 0.1:
        shift = max(1, round(effects.chromatic_aberration * scale_1080p))
        if 0 < shift < width:
            r_src = arr[:, :, 0].copy()
            arr[:, :-shift, 0] = r_src[:, shift:]
            arr[:, -shift:, 0] = r_src[:, -1:]

            b_src = arr[:, :, 2].copy()
            arr[:, shift:, 2] = b_src[:, :-shift]
            arr[:, :shift, 2] = b_src[:, :1]

    # 3. Scanlines (darken RGB of every 3rd row).
    if effects.scanlines > 0.01:
        factor = np.float32(1.0 - 0.35 * effects.scanlines)
        rows = arr[::3, :, :3]
        rows[:] = np.clip(rows.astype(np.float32) * factor, 0.0, 255.0).astype(np.uint8)

    # 4. Vignette (skip on transparent overlays to avoid dark boxes).
    if effects.vignette > 0.01 and not transparent:
        mask = _get_vignette_mask(width, height)
        vig = np.float32(1.0) - np.float32(effects.vignette * 0.65) * mask
        arr[:, :, :3] = np.clip(
            arr[:, :, :3].astype(np.float32) * vig, 0.0, 255.0
        ).astype(np.uint8)

    # 5. Deterministic Film Grain (luminance noise, alpha untouched).
    if effects.grain > 0.01:
        rng = np.random.default_rng(1337 + (int(frame_idx) % 24))
        amplitude = float(effects.grain * 28.0)
        noise = rng.uniform(-amplitude, amplitude, size=(height, width, 1)).astype(np.float32)
        if transparent:
            alpha_f = arr[:, :, 3:4].astype(np.float32) / np.float32(255.0)
            rgb = arr[:, :, :3].astype(np.float32) + noise * alpha_f
            # Keep premultiplied RGBA valid (RGB <= A).
            arr[:, :, :3] = np.clip(rgb, 0.0, arr[:, :, 3:4].astype(np.float32)).astype(np.uint8)
        else:
            rgb = arr[:, :, :3].astype(np.float32) + noise
            arr[:, :, :3] = np.clip(rgb, 0.0, 255.0).astype(np.uint8)
