from __future__ import annotations

import argparse
import importlib.util
import inspect
import json
import sys
import time
import traceback
from pathlib import Path
from typing import Any

# Ensure repo root (3 levels above plugins/renderers/skia/adapter.py) is on sys.path.
REPO_ROOT = Path(__file__).resolve().parents[3]
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))


def emit(obj: dict[str, Any]) -> None:
    sys.stdout.write(json.dumps(obj) + "\n")
    sys.stdout.flush()


def _load_scene_module(source_file: Path, mod_name: str):
    spec = importlib.util.spec_from_file_location(mod_name, source_file)
    if spec is None or spec.loader is None:
        raise ImportError(f"Could not create module spec for {source_file}")
    mod = importlib.util.module_from_spec(spec)
    sys.modules[mod_name] = mod
    spec.loader.exec_module(mod)
    return mod


def _find_scene_class(mod: Any, scene_base: type) -> type:
    for preferred in ("ChapterScene", "GeneratedScene"):
        candidate = getattr(mod, preferred, None)
        if inspect.isclass(candidate) and issubclass(candidate, scene_base) and candidate is not scene_base:
            return candidate

    matches = [
        obj
        for _, obj in inspect.getmembers(mod, inspect.isclass)
        if issubclass(obj, scene_base) and obj is not scene_base and obj.__module__ == mod.__name__
    ]
    if not matches:
        raise TypeError(f"No Scene subclass found in {getattr(mod, '__file__', mod.__name__)}")
    return matches[-1]


def _accepts_style_kwarg(cls: type) -> bool:
    sig = inspect.signature(cls.__init__)
    for name, param in sig.parameters.items():
        if name == "style" and param.kind in (
            inspect.Parameter.POSITIONAL_OR_KEYWORD,
            inspect.Parameter.KEYWORD_ONLY,
        ):
            return True
        if param.kind == inspect.Parameter.VAR_KEYWORD:
            return True
    return False


def main() -> int:
    parser = argparse.ArgumentParser(description="Render a Skia Animator scene from a JSON job file.")
    parser.add_argument("--job", required=True, help="Path to render_job.json")
    args = parser.parse_args()

    t_start = time.perf_counter()
    try:
        from animator import Scene, TimelineContext

        job_path = Path(args.job)
        job = json.loads(job_path.read_text(encoding="utf-8"))

        source_file = Path(job["source_file"])
        timeline_file = job.get("timeline_file")
        style_file = job.get("style_file")
        width = int(job.get("width", 1280))
        height = int(job.get("height", 720))
        fps = int(job.get("fps", 30))
        transparent = bool(job.get("transparent", False))
        preview_range_raw = job.get("preview_range")
        preview_range = (
            (float(preview_range_raw[0]), float(preview_range_raw[1]))
            if preview_range_raw
            else None
        )
        keyframe_times_raw = job.get("keyframe_times")
        keyframe_times = (
            [float(t) for t in keyframe_times_raw]
            if keyframe_times_raw is not None
            else None
        )
        keyframes_only = bool(job.get("keyframes_only", False))
        video_out_raw = job.get("video_out")
        keyframes_dir_raw = job.get("keyframes_dir")
        keyframes_dir = Path(keyframes_dir_raw) if keyframes_dir_raw else None
        ffmpeg_path = job.get("ffmpeg_path")

        if keyframes_only and not video_out_raw:
            output_path = (keyframes_dir or Path(".")) / "_unused.mp4"
            video_out = None
        else:
            if not video_out_raw:
                raise ValueError("video_out is required when keyframes_only is false")
            output_path = Path(video_out_raw)
            video_out = output_path

        timeline = None
        if timeline_file and Path(timeline_file).is_file():
            timeline = TimelineContext.from_file(timeline_file)

        style: dict[str, Any] = {}
        if style_file and Path(style_file).is_file():
            style = json.loads(Path(style_file).read_text(encoding="utf-8"))

        mod_name = f"_skia_job_{abs(hash((str(source_file.resolve()), job.get('job_id', ''))))}"
        mod = _load_scene_module(source_file, mod_name)
        scene_cls = _find_scene_class(mod, Scene)

        last_emit = 0.0

        def progress_callback(frames: int, scene_t: float) -> None:
            nonlocal last_emit
            now = time.perf_counter()
            if now - last_emit >= 0.25 or frames == 1:
                last_emit = now
                emit({"event": "progress", "frame": frames, "scene_time": round(scene_t, 3)})

        scene_kwargs: dict[str, Any] = {
            "output_path": output_path,
            "width": width,
            "height": height,
            "fps": fps,
            "transparent": transparent,
            "preview_range": preview_range,
            "keyframe_times": keyframe_times,
            "keyframes_dir": keyframes_dir,
            "keyframes_only": keyframes_only,
            "ffmpeg_path": ffmpeg_path,
            "timeline": timeline,
            "progress_callback": progress_callback,
        }
        accepted_style = _accepts_style_kwarg(scene_cls)
        if accepted_style:
            scene_kwargs["style"] = style

        try:
            scene = scene_cls(**scene_kwargs)
        except TypeError as exc:
            if "style" in scene_kwargs and "unexpected keyword argument 'style'" in str(exc):
                scene_kwargs.pop("style")
                accepted_style = False
                scene = scene_cls(**scene_kwargs)
            else:
                raise
        if not accepted_style and hasattr(scene, "set_style"):
            scene.set_style(style)
        scene.render()

        for t_sec, kf_path in scene.saved_keyframes:
            emit({"event": "keyframe", "time": round(t_sec, 3), "path": str(kf_path)})

        elapsed = time.perf_counter() - t_start
        emit(
            {
                "event": "done",
                "video_out": None if keyframes_only else str(video_out),
                "duration_sec": round(scene._elapsed, 3),
                "elapsed_sec": round(elapsed, 3),
            }
        )
        return 0
    except KeyboardInterrupt:
        return 130
    except BaseException as exc:
        emit(
            {
                "event": "error",
                "message": f"{type(exc).__name__}: {exc}",
                "traceback": traceback.format_exc(),
            }
        )
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
