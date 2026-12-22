from __future__ import annotations

import subprocess
import sys
import time
from pathlib import Path

import imageio_ffmpeg
import skia

from .animations import Animation
from .primitives import Mobject, Viewport


class Scene:
    def __init__(
        self,
        output_path: str | Path,
        width: int = 1920,
        height: int = 1080,
        fps: int = 60,
        transparent: bool = False,
        audio_path: str | Path | None = None,
    ) -> None:
        self.output_path = Path(output_path)
        self.width = int(width)
        self.height = int(height)
        self.fps = int(fps)
        self.transparent = bool(transparent)
        self.audio_path = Path(audio_path) if audio_path is not None else None
        self.vp = Viewport(width=self.width, height=self.height)
        self._mobjects: list[Mobject] = []
        self._elapsed: float = 0.0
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

    def _start_encoder(self) -> None:
        self.output_path.parent.mkdir(parents=True, exist_ok=True)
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

        ffmpeg = imageio_ffmpeg.get_ffmpeg_exe()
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
        scene_t = self._frames_written / self.fps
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
        else:
            canvas.clear(skia.Color(0, 0, 0, 255))

    def _draw_current_frame(self) -> memoryview:
        assert self._surface is not None
        assert self._frame_view is not None
        canvas = self._surface.getCanvas()
        self.draw_background(canvas)

        for m in sorted(self._mobjects, key=lambda obj: obj.z_index):
            if m.visible:
                m.draw(canvas, self.vp)

        if self.transparent:
            assert (
                self._unpremul_info is not None
                and self._unpremul_buf is not None
                and self._unpremul_view is not None
            )
            self._surface.readPixels(self._unpremul_info, self._unpremul_buf, self.width * 4, 0, 0)
            return self._unpremul_view
        return self._frame_view

    def _write_frame(self, buf_view: memoryview) -> None:
        assert self._proc is not None and self._proc.stdin is not None
        self._proc.stdin.write(buf_view)
        self._frames_written += 1
        self._report_progress()

    def _render_frame(self) -> None:
        self._write_frame(self._draw_current_frame())

    def _frame_count_for(self, duration: float) -> int:
        self._elapsed += duration
        target_total = round(self._elapsed * self.fps)
        return max(1, target_total - self._frames_written)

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

        n_frames = self._frame_count_for(run_time)
        denom = max(1, n_frames - 1)
        for i in range(n_frames):
            t = i / denom if n_frames > 1 else 1.0
            for anim in animations:
                anim.update(anim.rate_func(t), self.vp)
            self._render_frame()

        for anim in animations:
            anim.finish(self.vp)

    def wait(self, duration: float = 1.0) -> None:
        n_frames = self._frame_count_for(duration)
        frame_view = self._draw_current_frame()
        for _ in range(n_frames):
            self._write_frame(frame_view)

    def wait_until(self, target_time: float) -> None:
        remaining = target_time - self._elapsed
        if remaining > 1e-4:
            self.wait(remaining)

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
            self._start_encoder()
            self.construct()
        except BaseException:
            aborted = True
            self._cleanup_aborted_encoder()
            raise
        else:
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
