# derivative

Maths concept animations, plus **Derivative Studio**, a local web app for creating them with an LLM.

The repository contains:

- **`animator/`**: a Python animation engine built on Skia. It uses matplotlib's Computer Modern mathtext, so LaTeX is not required, and ffmpeg for video encoding.
- **`scenes/`**: finished animations built with the engine.
- **`studio/`**: Derivative Studio, with a Rust backend and a React UI.
- **`CircleTheorems/`, `AngleTheorems/`, `Indices/`**: the original Manim scripts.

## Requirements

- [uv](https://docs.astral.sh/uv/) and Python 3.11+
- For the studio: Rust (stable), Node.js with npm, and at least one signed-in LLM CLI (`claude` or `agy`)

ffmpeg comes with the `imageio-ffmpeg` dependency, so a separate install is not needed.

## Render the example scenes

```bash
uv sync
uv run render-alternate-angle -q low
uv run render-question-16 -q low --no-audio
```

Videos are written to `media/videos/`.

| Option | Effect |
| --- | --- |
| `-q low\|medium\|high` | 480p15, 720p30 or 1080p60 (default: `high`) |
| `-t` | Transparent RGBA `.mov`, for overlaying in a video editor |
| `-o PATH` | Custom output path |
| `--audio PATH` | Voiceover file (`render-question-16` only) |
| `--no-audio` | Render without audio (`render-question-16` only) |

## Run Derivative Studio

Build the UI, then start the server from inside the repository:

```bash
npm --prefix studio/web ci
npm --prefix studio/web run build
cargo run --manifest-path studio/Cargo.toml -p studio-server
```

Open <http://127.0.0.1:4242>.

For frontend development, keep the server running and start Vite in a second terminal. It proxies API requests to port 4242:

```bash
npm --prefix studio/web run dev
```

| Variable | Purpose |
| --- | --- |
| `STUDIO_PORT` | Server port (default: `4242`; the Vite proxy expects this value) |
| `DERIVATIVE_ROOT` | Repository path, if starting the server from elsewhere |

Projects are saved as plain files in `projects/<slug>/`, and local settings in `studio/studio_settings.json`, which is ignored by git.

A sample project, [`gcse-circle-theorem-q16`](projects/gcse-circle-theorem-q16), is included: a 16:9 lesson on the angle in a semicircle, with its script, storyboard, timeline and generated `scene.py`. Previews and renders are not committed, so render it in the studio to see the video.

### Status

The studio is an MVP.

**Working:** LLM storyboard and scene generation, Skia draft renders with keyframes, critique of marked-up frames, snapshots and revert, project checkpoints, and style kits.

**Not implemented yet:** speech transcription and text-to-speech, the Manim renderer plugin, and final video export. Some of these already appear in the UI as placeholders.

See [docs/DESIGN.md](docs/DESIGN.md) for the architecture and roadmap.

## Write a scene

Subclass `Scene` and implement `construct()`. The [Skia Animator API reference](plugins/renderers/skia/API.md) covers the primitives, animations and coordinate system. [`scenes/question_16.py`](scenes/question_16.py) is a complete example.

## Manim scripts

These scripts need [Manim](https://docs.manim.community/), which is not a dependency of this project. Scripts that use `MathTex` or `Tex` also need LaTeX. With Manim installed:

```bash
manim -pql CircleTheorems/angleAtCenter.py CreateCircle
```

## Project layout

```text
animator/                Skia animation engine
scenes/                  Skia scenes
plugins/renderers/skia/  Adapter the studio uses to render scenes
styles/                  Style kits (colours and visual settings)
projects/                Studio projects, including a sample
studio/crates/           Rust backend: studio-core and studio-server
studio/web/              React + TypeScript frontend
docs/                    Design document
CircleTheorems/, AngleTheorems/, Indices/   Manim scripts
```

## Checks

```bash
cargo test --manifest-path studio/Cargo.toml
npm --prefix studio/web run typecheck
```
