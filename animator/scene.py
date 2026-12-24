from __future__ import annotations

import subprocess
import sys
import time
from collections.abc import Callable
from pathlib import Path

import imageio_ffmpeg
import skia

from .animations import Animation
from .effects import StyleEffects, apply_post_effects
from .primitives import Mobject, Viewport
from .timeline import TimelineContext


def _parse_style_rgb(
    value: object,
    fallback: tuple[int, int, int] = (0, 0, 0),
) -> tuple[int, int, int]:
    if isinstance(value, str):
        h = value.strip().lstrip("#")
        if len(h) == 3:
            h = "".join(ch * 2 for ch in h)
        if len(h) == 6:
            try:
                return (int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16))
            except ValueError:
                return fallback
    if isinstance(value, (tuple, list)) and len(value) >= 3:
        try:
            return (
                max(0, min(255, int(value[0]))),
                max(0, min(255, int(value[1]))),
                max(0, min(255, int(value[2]))),
            )
        except (TypeError, ValueError):
            return fallback
    return fallback


class Scene:
    def __init__(
        self,
        output_path: str | Path,
        width: int = 1920,
        height: int = 1080,
        fps: int = 60,
        transparent: bool = False,
        audio_path: str | Path | None = None,
        preview_range: tuple[float, float] | None = None,
        keyframe_times: list[float] | None = None,
        keyframes_dir: str | Path | None = None,
        keyframes_only: bool = False,
        ffmpeg_path: str | Path | None = None,
        timeline: TimelineContext | None = None,
        progress_callback: Callable[[int, float], None] | None = None,
        style: dict | None = None,
    ) -> None:
        self.output_path = Path(output_path)
        self.width = int(width)
        self.height = int(height)
        self.fps = int(fps)
        self.transparent = bool(transparent)
        self.audio_path = Path(audio_path) if audio_path is not None else None
        self.preview_range: tuple[float, float] | None = (
            (float(preview_range[0]), float(preview_range[1]))
            if preview_range is not None
            else None
        )
        self.keyframes_dir: Path | None = Path(keyframes_dir) if keyframes_dir is not None else None
        self.keyframes_only: bool = bool(keyframes_only)
        self.ffmpeg_path: Path | None = Path(ffmpeg_path) if ffmpeg_path is not None else None
        self.timeline: TimelineContext | None = timeline
        self.progress_callback: Callable[[int, float], None] | None = progress_callback
        self._pending_keyframes: list[float] = sorted(
            {round(float(t), 6) for t in (keyframe_times or []) if float(t) >= 0.0}
        )
        self.saved_keyframes: list[tuple[float, Path]] = []
        self.vp = Viewport(width=self.width, height=self.height)
        self.style: dict = dict(style or {})
        self.style_effects: StyleEffects = StyleEffects()
        self.set_style(self.style)
        self._mobjects: list[Mobject] = []
        self._elapsed: float = 0.0
        self._scene_frame_idx: int = 0
        self._frames_written: int = 0
        self._start_time: float = 0.0
        self._last_progress_time: float = 0.0
        self._progress_printed: bool = False
        self._frame_buf: bytearray | None = None
        self._frame_view: memoryview | None = None
        self._surface: skia.Surface | None = None
        self._unpremul_info: skia.ImageInfo | None = None
        self._unpremul_buf: bytearray | None = None
        self._unpremul_view: memoryview | None = None
        self._proc: subprocess.Popen[bytes] | None = None

    def set_style(self, style: dict | None) -> None:
        self.style = dict(style or {})
        self.style_effects = StyleEffects.from_style(self.style)
        self.vp.style_effects = self.style_effects

    def add(self, *mobjects: Mobject) -> None:
        for m in mobjects:
            m.visible = True
            if m not in self._mobjects:
                self._mobjects.append(m)

    def remove(self, *mobjects: Mobject) -> None:
        for m in mobjects:
            m.visible = False
            if m in self._mobjects:
                self._mobjects.remove(m)

    def _ensure_registered(self, mob: Mobject) -> None:
        if mob not in self._mobjects:
            self._mobjects.append(mob)

    def construct(self) -> None:
        raise NotImplementedError

    def _init_surface(self) -> None:
        # Explicit RGBA_8888 avoids Linux Skia's default BGRA_8888 byte order.
        info = skia.ImageInfo.Make(
            self.width,
            self.height,
            skia.ColorType.kRGBA_8888_ColorType,
            skia.AlphaType.kPremul_AlphaType,
        )
        # Zero-copy direct raster buffer avoids per-frame toarray().tobytes() copies.
        self._frame_buf = bytearray(self.width * self.height * 4)
        self._frame_view = memoryview(self._frame_buf)
        self._surface = skia.Surface.MakeRasterDirect(info, self._frame_buf, self.width * 4)
        if self._surface is None:
            raise RuntimeError("Failed to create Skia direct raster surface")
        if self.transparent:
            self._unpremul_info = skia.ImageInfo.Make(
                self.width,
                self.height,
                skia.ColorType.kRGBA_8888_ColorType,
                skia.AlphaType.kUnpremul_AlphaType,
            )
            self._unpremul_buf = bytearray(self.width * self.height * 4)
            self._unpremul_view = memoryview(self._unpremul_buf)

    def _start_encoder(self) -> None:
        self.output_path.parent.mkdir(parents=True, exist_ok=True)
        ffmpeg = str(self.ffmpeg_path) if self.ffmpeg_path else imageio_ffmpeg.get_ffmpeg_exe()
        cmd = [
            ffmpeg,
            "-y",
            "-loglevel",
            "error",
            "-f",
            "rawvideo",
            "-vcodec",
            "rawvideo",
            "-pix_fmt",
            "rgba",
            "-s",
            f"{self.width}x{self.height}",
            "-r",
            str(self.fps),
            "-i",
            "-",
        ]
        use_audio = self.audio_path is not None and not self.transparent
        if use_audio:
            if self.preview_range is not None:
                t0, t1 = self.preview_range
                cmd += ["-ss", f"{t0:.4f}", "-t", f"{max(0.05, t1 - t0):.4f}"]
            cmd += ["-i", str(self.audio_path)]

        if self.transparent:
            cmd += ["-an", "-c:v", "png", "-pix_fmt", "rgba", str(self.output_path)]
        else:
            cmd += ["-map", "0:v:0"]
            if use_audio:
                cmd += ["-map", "1:a:0", "-c:a", "aac", "-b:a", "192k"]
            else:
                cmd += ["-an"]
            cmd += [
                "-c:v",
                "libx264",
                "-pix_fmt",
                "yuv420p",
                "-crf",
                "16",
                "-preset",
                "medium",
                "-g",
                str(max(1, min(15, max(1, self.fps // 2)))),
                "-movflags",
                "+faststart",
                str(self.output_path),
            ]
        self._proc = subprocess.Popen(cmd, stdin=subprocess.PIPE)

    def _report_progress(self, force: bool = False) -> None:
        now = time.perf_counter()
        is_tty = sys.stderr.isatty()
        interval = 0.15 if is_tty else 10.0
        if not force and (now - self._last_progress_time) < interval:
            return
        self._last_progress_time = now
        elapsed = max(now - self._start_time, 1e-6)
        scene_t = self._scene_frame_idx / self.fps
        speed = self._frames_written / elapsed
        msg = (
            f"Rendering {self.width}x{self.height}@{self.fps}fps | "
            f"frame {self._frames_written} | t={scene_t:.1f}s | "
            f"{speed:.0f} fps | elapsed {elapsed:.1f}s"
        )
        if is_tty:
            end = "\n" if force else ""
            sys.stderr.write(f"\r{msg}{end}")
        else:
            sys.stderr.write(f"{msg}\n")
        sys.stderr.flush()
        self._progress_printed = True

    def draw_background(self, canvas: skia.Canvas) -> None:
        if self.transparent:
            canvas.clear(skia.Color(0, 0, 0, 0))
            return
        bg_raw = self.style.get("bg", self.style.get("background"))
        bg = _parse_style_rgb(bg_raw, (0, 0, 0))
        canvas.clear(skia.Color(bg[0], bg[1], bg[2], 255))

        if self.style.get("showGrid"):
            minor_rgb = _parse_style_rgb(self.style.get("gridMinor"), (220, 224, 230))
            major_rgb = _parse_style_rgb(self.style.get("gridMajor"), (190, 198, 208))
            scale = min(self.width, self.height) / 1080.0
            minor_step = max(8.0, 30.0 * scale)
            major_every = 4

            minor_paint = skia.Paint(
                AntiAlias=False,
                Style=skia.Paint.kStroke_Style,
                StrokeWidth=max(1.0, 1.0 * scale),
                Color=skia.Color(minor_rgb[0], minor_rgb[1], minor_rgb[2], 184),
            )
            major_paint = skia.Paint(
                AntiAlias=False,
                Style=skia.Paint.kStroke_Style,
                StrokeWidth=max(1.0, 1.5 * scale),
                Color=skia.Color(major_rgb[0], major_rgb[1], major_rgb[2], 217),
            )

            cx = self.width * 0.5
            cy = self.height * 0.5
            max_i = int(max(cx, self.width - cx) / minor_step) + 1
            for i in range(-max_i, max_i + 1):
                x = cx + i * minor_step
                if 0.0 <= x <= self.width:
                    canvas.drawLine(x, 0.0, x, float(self.height), major_paint if i % major_every == 0 else minor_paint)
            max_j = int(max(cy, self.height - cy) / minor_step) + 1
            for j in range(-max_j, max_j + 1):
                y = cy + j * minor_step
                if 0.0 <= y <= self.height:
                    canvas.drawLine(0.0, y, float(self.width), y, major_paint if j % major_every == 0 else minor_paint)

    def _draw_current_frame(self) -> memoryview:
        assert self._surface is not None
        assert self._frame_view is not None
        canvas = self._surface.getCanvas()
        self.draw_background(canvas)

        for m in sorted(self._mobjects, key=lambda obj: obj.z_index):
            if m.visible:
                m.draw(canvas, self.vp)

        if self._frame_buf is not None and self.style_effects.has_post_effects():
            apply_post_effects(
                self._surface,
                self._frame_buf,
                self.width,
                self.height,
                self.style_effects,
                transparent=self.transparent,
                frame_idx=self._scene_frame_idx,
            )

        if self.transparent:
            assert (
                self._unpremul_info is not None
                and self._unpremul_buf is not None
                and self._unpremul_view is not None
            )
            self._surface.readPixels(self._unpremul_info, self._unpremul_buf, self.width * 4, 0, 0)
            return self._unpremul_view
        return self._frame_view

    def _keyframes_output_dir(self) -> Path:
        return self.keyframes_dir if self.keyframes_dir is not None else self.output_path.parent / "keyframes"

    def _in_preview_range(self, t_sec: float) -> bool:
        if self.preview_range is None:
            return True
        return (self.preview_range[0] - 1e-6) <= t_sec <= (self.preview_range[1] + 1e-6)

    def _save_keyframe(self, t_sec: float, reuse_surface: bool = False) -> Path:
        assert self._surface is not None
        if not reuse_surface:
            self._draw_current_frame()
        kf_dir = self._keyframes_output_dir()
        kf_dir.mkdir(parents=True, exist_ok=True)
        out_path = kf_dir / f"kf_{t_sec:07.3f}.png"
        img = self._surface.makeImageSnapshot()
        try:
            data = img.encodeToData(skia.EncodedImageFormat.kPNG)
        except TypeError:
            data = img.encodeToData(skia.EncodedImageFormat.kPNG, 100)
        if data is None:
            data = img.encodeToData(skia.EncodedImageFormat.kPNG, 100)
        if data is None:
            raise RuntimeError(f"Failed to encode PNG keyframe at t={t_sec:.3f}s")
        out_path.write_bytes(bytes(data))
        self.saved_keyframes.append((t_sec, out_path))
        return out_path

    def _write_frame(self, buf_view: memoryview) -> None:
        assert self._proc is not None and self._proc.stdin is not None
        self._proc.stdin.write(buf_view)
        self._frames_written += 1
        self._report_progress()
        if self.progress_callback is not None:
            self.progress_callback(self._frames_written, self._scene_frame_idx / self.fps)

    def _render_frame(self) -> None:
        self._write_frame(self._draw_current_frame())

    def _frame_count_for(self, duration: float) -> int:
        self._elapsed += duration
        target_total = round(self._elapsed * self.fps)
        return max(1, target_total - self._scene_frame_idx)

    def play(self, *animations: Animation, run_time: float = 1.0) -> None:
        if not animations:
            self.wait(run_time)
            return

        # Register any animated mobjects so callers don't have to pre-add hidden items.
        for anim in animations:
            for attr in ("target", "src", "dst"):
                obj = getattr(anim, attr, None)
                if isinstance(obj, Mobject):
                    self._ensure_registered(obj)
                elif hasattr(obj, "members"):
                    for member in obj.members:
                        self._ensure_registered(member)

        for anim in animations:
            anim.begin(self.vp)

        t_seg_start = self._elapsed
        n_frames = self._frame_count_for(run_time)
        t_seg_end = self._elapsed
        seg_start_frame = self._scene_frame_idx

        due_kfs = [t for t in self._pending_keyframes if (t_seg_start - 1e-6) <= t < (t_seg_end - 1e-6)]
        overlaps_video = (not self.keyframes_only) and (
            self.preview_range is None
            or (t_seg_end >= self.preview_range[0] - 1e-6 and t_seg_start <= self.preview_range[1] + 1e-6)
        )

        if not overlaps_video and not due_kfs:
            for anim in animations:
                anim.update(anim.rate_func(1.0), self.vp)
                anim.finish(self.vp)
            self._scene_frame_idx += n_frames
            return

        if not overlaps_video and due_kfs:
            for kf_t in due_kfs:
                frac = max(0.0, min(1.0, (kf_t - t_seg_start) / max(run_time, 1e-9)))
                for anim in animations:
                    anim.update(anim.rate_func(frac), self.vp)
                self._save_keyframe(kf_t)
                self._pending_keyframes.remove(kf_t)
            for anim in animations:
                anim.update(anim.rate_func(1.0), self.vp)
                anim.finish(self.vp)
            self._scene_frame_idx += n_frames
            return

        denom = max(1, n_frames - 1)
        half_frame = 0.5 / self.fps
        remaining_due = list(due_kfs)
        for i in range(n_frames):
            frame_t = (seg_start_frame + i) / self.fps
            t_norm = i / denom if n_frames > 1 else 1.0
            in_range = self._in_preview_range(frame_t)
            is_last = i == n_frames - 1
            kfs_now = [kf_t for kf_t in remaining_due if is_last or kf_t <= frame_t + half_frame]
            self._scene_frame_idx = seg_start_frame + i + 1
            if in_range or kfs_now:
                for anim in animations:
                    anim.update(anim.rate_func(t_norm), self.vp)
                frame_view = self._draw_current_frame()
                if in_range:
                    self._write_frame(frame_view)
                for kf_t in kfs_now:
                    self._save_keyframe(kf_t, reuse_surface=True)
                    remaining_due.remove(kf_t)
                    self._pending_keyframes.remove(kf_t)

        for anim in animations:
            anim.update(anim.rate_func(1.0), self.vp)
            anim.finish(self.vp)
        self._scene_frame_idx = seg_start_frame + n_frames

    def wait(self, duration: float = 1.0) -> None:
        t_seg_start = self._elapsed
        n_frames = self._frame_count_for(duration)
        t_seg_end = self._elapsed
        seg_start_frame = self._scene_frame_idx

        due_kfs = [t for t in self._pending_keyframes if (t_seg_start - 1e-6) <= t < (t_seg_end - 1e-6)]
        overlaps_video = (not self.keyframes_only) and (
            self.preview_range is None
            or (t_seg_end >= self.preview_range[0] - 1e-6 and t_seg_start <= self.preview_range[1] + 1e-6)
        )

        if not overlaps_video and not due_kfs:
            self._scene_frame_idx += n_frames
            return

        if not overlaps_video and due_kfs:
            self._draw_current_frame()
            for kf_t in due_kfs:
                self._save_keyframe(kf_t, reuse_surface=True)
                self._pending_keyframes.remove(kf_t)
            self._scene_frame_idx += n_frames
            return

        half_frame = 0.5 / self.fps
        remaining_due = list(due_kfs)
        frame_view: memoryview | None = None
        for i in range(n_frames):
            frame_t = (seg_start_frame + i) / self.fps
            in_range = self._in_preview_range(frame_t)
            is_last = i == n_frames - 1
            kfs_now = [kf_t for kf_t in remaining_due if is_last or kf_t <= frame_t + half_frame]
            self._scene_frame_idx = seg_start_frame + i + 1
            if (in_range or kfs_now) and frame_view is None:
                frame_view = self._draw_current_frame()
            if in_range:
                assert frame_view is not None
                self._write_frame(frame_view)
            for kf_t in kfs_now:
                self._save_keyframe(kf_t, reuse_surface=True)
                remaining_due.remove(kf_t)
                self._pending_keyframes.remove(kf_t)

    def wait_until(self, target_time: float) -> None:
        remaining = target_time - self._elapsed
        if remaining > 1e-4:
            self.wait(remaining)

    def wait_until_beat(self, beat_id: str, at: str = "end", offset: float = 0.0) -> None:
        if self.timeline is None:
            raise RuntimeError("wait_until_beat() requires a TimelineContext passed as timeline=...")
        b = self.timeline.beat(beat_id)
        if at == "start":
            target = b.start
        elif at == "end":
            target = b.end
        elif at == "pause_end":
            target = b.pause_end
        else:
            raise ValueError(f"Unknown beat anchor {at!r}; expected 'start', 'end', or 'pause_end'")
        self.wait_until(target + offset)

    def _cleanup_aborted_encoder(self) -> None:
        proc = self._proc
        if proc is not None:
            if proc.stdin is not None:
                try:
                    proc.stdin.close()
                except (BrokenPipeError, OSError):
                    pass
            if proc.poll() is None:
                proc.terminate()
                try:
                    proc.wait(timeout=3)
                except subprocess.TimeoutExpired:
                    proc.kill()
                    proc.wait()
        self.output_path.unlink(missing_ok=True)
        if self._progress_printed and sys.stderr.isatty():
            sys.stderr.write("\n")
            sys.stderr.flush()

    def render(self) -> Path:
        aborted = False
        self._start_time = time.perf_counter()
        self._last_progress_time = self._start_time
        self._progress_printed = False
        try:
            self._init_surface()
            if not self.keyframes_only:
                self._start_encoder()
            self.construct()
            if self._pending_keyframes:
                remaining = list(self._pending_keyframes)
                self._draw_current_frame()
                for kf_t in remaining:
                    self._save_keyframe(kf_t, reuse_surface=True)
                    self._pending_keyframes.remove(kf_t)
        except BaseException:
            aborted = True
            if not self.keyframes_only:
                self._cleanup_aborted_encoder()
            raise
        else:
            if self.keyframes_only:
                return self._keyframes_output_dir()
            assert self._proc is not None
            if self._proc.stdin is not None:
                self._proc.stdin.close()
            rc = self._proc.wait()
            if rc != 0:
                if self._progress_printed and sys.stderr.isatty():
                    sys.stderr.write("\n")
                    sys.stderr.flush()
                raise RuntimeError(f"ffmpeg exited with status {rc}")
            self._report_progress(force=True)
        finally:
            # Release direct Skia surface before dropping its backing bytearray.
            self._surface = None
            self._frame_view = None
            self._frame_buf = None
            self._unpremul_view = None
            self._unpremul_buf = None
            self._proc = None
        assert not aborted
        return self.output_path
