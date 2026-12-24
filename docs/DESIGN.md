# Derivative Studio — Technical Architecture & Milestone Plan

> A personal, local-first human+LLM animation harness built inside `derivative`, pairing a pure-Rust backend (`studio-core` + `studio-server`) with isolated `uv` Python workers for GPU speech processing, Skia `animator/`, and Manim—ready to wrap in a Tauri v2 desktop shell later.

---

## 1. Overview & Design Principles

- **Strictly personal local studio inside `derivative`**: Lives alongside the existing Skia engine (`animator/`) and reference scenes (`scenes/question_16.py`, `scenes/alternate_angle.py`, `Indices/`) in one repository. The older circle and angle theorem Manim scripts are archived locally in `projects/archived-manim/`, which git ignores.
- **Storyboard-first human + LLM co-authoring**: A hybrid studio combining interactive beat cards, an audio-synced waveform timeline and video preview, beat-scoped LLM chat, spatial frame annotations, and full read/edit code access.
- **Start LLM-driven, graduate into deterministic tools**: Ship essential mechanical controls (drag beat boundaries, split/merge beats, audio scrubbing) alongside an extensible Tool & Skill Registry (`registry/`) so repeated LLM edits can later be promoted into 1-click deterministic tools and reusable storyboard templates.
- **Pure-Rust backend, on-demand lifecycle**: Run as a `localhost` web app you launch when making videos and shut down cleanly when idle (no background daemons). Structured from day 1 as a Cargo workspace (`studio-core` library + `studio-server` Axum/Tokio binary) so wrapping into a Tauri v2 desktop app later reuses `studio-core` with zero rewrite.
- **Strict per-runtime environment isolation**: Every Python component or plugin uses its own isolated `uv` virtual environment; non-Python tools (`studio/web/node_modules`, future JS/Rust renderer plugins) keep dependencies scoped strictly to their own directories. Zero global installs.
- **Zero idle VRAM**: GPU speech workers run as short-lived subprocesses invoked per job and exit immediately after returning results, freeing the RTX 2070's 8 GB VRAM completely.

---

## 2. System Architecture & Repository Layout

```mermaid
flowchart TD
    UI["studio/web (React + TypeScript)"] <-->|"HTTP + WebSocket"| SRV["studio-server (Axum / Tokio)"]
    DESKTOP["Future: studio-desktop (Tauri v2)"] -.->|"Reuses library directly"| CORE
    SRV --> CORE["studio-core (Rust Library)"]

    subgraph CORE_MODS["studio-core Responsibilities"]
        STATE["Project / Timeline / Storyboard State"]
        LLM["Multi-Provider LLM Harness (BYO Keys)"]
        VERIFY["Auto-Verify Loop (Render + Vision QA)"]
        SNAP["Per-Turn Snapshots & Unified Diffs"]
        EXPORT["Customizable Export Orchestrator"]
        PLUG["Subprocess Plugin Runner"]
    end

    CORE --- CORE_MODS

    PLUG -->|"on-demand CLI (JSON)"| SPEECH["plugins/speech (uv Python 3.12, RTX 2070)"]
    PLUG -->|"on-demand CLI (NDJSON)"| SKIA["plugins/renderers/skia (repo .venv, Python 3.14)"]
    PLUG -->|"on-demand CLI (NDJSON)"| MANIM["plugins/renderers/manim (uv Python 3.12)"]
    PLUG -->|"same CLI contract"| FUTURE["plugins/renderers/* (JS / Canvas / Three.js / Rust)"]
    CORE -->|"audio mux / concat / encode"| FFMPEG["Local ffmpeg (imageio-ffmpeg or studio/bin/ffmpeg)"]
    LLM -->|"External CLI (claude / agy)"| CLIS["Official Signed-In CLIs (Zero Token Scraping)"]
    LLM -->|"HTTPS / SSE"| APIS["BYO APIs: Anthropic / Gemini / OpenAI / OpenRouter / Ollama"]
```

### Repository Directory Tree

```text
derivative/
├── animator/                          # Existing Skia animation engine (enhanced in M0)
├── scenes/                            # Existing Skia reference scenes (question_16.py, alternate_angle.py)
├── Indices/                           # Existing legacy Manim scripts
├── pyproject.toml                     # Main Python 3.14 uv workspace for animator/
├── uv.lock
├── docs/
│   └── DESIGN.md                      # This document
├── studio/
│   ├── Cargo.toml                     # Rust Cargo workspace root
│   ├── crates/
│   │   ├── studio-core/               # State, schemas, LLM clients, auto-verify, snapshots, export, plugins
│   │   ├── studio-server/             # Axum HTTP/WS server serving API + built studio/web assets
│   │   └── studio-desktop/            # (M6) Tauri v2 desktop wrapper reusing studio-core
│   └── web/                           # React + TypeScript + Vite frontend (scoped node_modules/)
├── plugins/
│   ├── speech/                        # Isolated Python 3.12 uv venv: WhisperX (STT/align) + Kokoro/Piper (TTS)
│   └── renderers/
│       ├── skia/                      # renderer.toml + CLI adapter invoking animator/ in main .venv
│       ├── manim/                     # renderer.toml + CLI adapter + isolated Python 3.12 uv venv (+ optional TinyTeX)
│       └── <name>/                    # Future JS/Remotion/Canvas/Three.js/Rust renderer plugins
├── styles/                            # Reusable versioned Style Kits (style.json + preview assets)
│   ├── warm-graph-paper/              # Derived from scenes/question_16.py
│   ├── classic-dark-math/             # Derived from scenes/alternate_angle.py
│   └── transparent-overlay/           # Alpha RGBA overlay kit (for Resolve / Premiere)
├── registry/
│   ├── templates/                     # Reusable Storyboard Templates / Skills
│   └── tools/                         # (M6) Promoted deterministic 1-click tools (UI + LLM callable)
└── projects/                          # Local only (git-ignored)
    ├── archived-manim/                # Legacy CircleTheorems/ and AngleTheorems/ Manim scripts
    └── <slug>/                        # One folder per video project
        ├── project.json
        ├── timeline.json
        ├── storyboard.json
        ├── threads.json               # Multi-thread dismissible review comments & saved markups
        ├── assets/                    # Uploaded problem screenshots, reference images, SVGs
        ├── audio/
        │   └── takes/                 # Per-beat multi-take recordings & scratch TTS audio
        ├── chapters/
        │   └── <chapter_id>/
        │       └── variants/
        │           └── <variant_id>/  # e.g., 16x9-main, 9x16-shorts
        │               ├── variant.json
        │               ├── scene.py   # Or plugin-specific source extension
        │               ├── snapshots/
        │               │   └── <turn_id>/
        │               └── previews/
        ├── cache/
        └── renders/
```

### Planned `.gitignore` Additions (Applied in M0)

```gitignore
# Rust studio backend
studio/target/

# Studio frontend
studio/web/node_modules/
studio/web/dist/

# Isolated plugin virtualenvs & caches
plugins/*/.venv/
plugins/*/*/.venv/

# Generated project artifacts
projects/*/renders/
projects/*/cache/
projects/*/previews/
```

---

## 3. On-Disk Project & Data Schemas

All project state is stored as human-readable JSON on disk so it stays inspectable, diffable, and backup-friendly without requiring a native C database library.

### `projects/<slug>/project.json`

```json
{
  "id": "proj_q16_demo",
  "title": "Angle in a Semicircle (Question 16)",
  "idea_prompt": "Explain how to find x in this circle theorem question...",
  "reference_assets": [
    { "id": "asset_q16_img", "name": "gcse_q16.png", "kind": "image", "path": "assets/gcse_q16.png" }
  ],
  "created_at": "2026-12-23T00:30:00Z",
  "primary_aspect": { "label": "16:9", "width": 1920, "height": 1080, "fps": 60 },
  "default_style_id": "warm-graph-paper",
  "model_routing": {
    "storyboard": { "provider": "anthropic", "model": "claude-sonnet-4-5" },
    "codegen": { "provider": "anthropic", "model": "claude-sonnet-4-5" },
    "vision_qa": { "provider": "gemini", "model": "gemini-2.5-flash" },
    "style_designer": { "provider": "anthropic", "model": "claude-sonnet-4-5" }
  },
  "spend_cap_usd": 2.00,
  "retry_cap": 3,
  "audio_tracks": [
    {
      "id": "audio_v1",
      "kind": "voiceover",
      "path": "audio/question_16.wav",
      "duration_sec": 30.484,
      "active": true
    }
  ]
}
```

### `projects/<slug>/timeline.json`

Single source of truth for timing. Every word carries a **stable word ID** (`w_001`) plus separate `display_text` and `spoken_text` so math symbols (`∠BAC`, `90°`, `2x`) render visually while TTS and WhisperX align natural pronunciation. Dragging beat boundaries, adjusting non-destructive pauses, or applying a Smart Audio Swap updates this file directly—existing chapter animation code picks up the new timestamps on re-render without LLM edits.

```json
{
  "audio_file": "audio/question_16.wav",
  "duration_sec": 30.484,
  "pronunciation_dict": [
    { "symbol": "∠BAC", "spoken": "angle B A C" },
    { "symbol": "90°", "spoken": "90 degrees" }
  ],
  "words": [
    {
      "id": "w_010",
      "beat_id": "b2",
      "display_text": "∠BAC",
      "spoken_text": "angle B A C",
      "start": 4.02,
      "end": 4.65,
      "confidence": 0.98
    }
  ],
  "chapters": [
    { "id": "ch1", "title": "Problem Setup & Proof", "renderer_id": "skia", "start": 0.0, "end": 30.484, "beat_ids": ["b1", "b2"] }
  ],
  "beats": [
    {
      "id": "b1",
      "chapter_id": "ch1",
      "start": 0.0,
      "end": 3.55,
      "text": "Here we have a triangle inscribed in a circle.",
      "voice_source": "tts",
      "active_take_id": "take_tts_b1",
      "takes": [
        { "id": "take_tts_b1", "label": "Kokoro TTS", "source": "tts", "path": "audio/takes/b1_tts.wav", "duration_sec": 3.0, "lufs": -16.0 }
      ],
      "pause_after": { "kind": "synthetic", "duration_sec": 0.8, "trim_offset_sec": 0.0 },
      "render_stale": false,
      "locked": false
    }
  ]
}
```

### `projects/<slug>/storyboard.json`

Each beat holds an ordered **cue chain** anchored to stable word IDs or inter-beat pauses rather than fragile raw seconds, plus a `start_from` field (`continue` / `blank` / `branch`) controlling visual canvas state inheritance when beats are inserted or split. If editing the script removes a bound word, the cue transitions to `binding_status: "needs_rebind"` with its fallback text preserved.

```json
{
  "chapters": [
    {
      "chapter_id": "ch1",
      "narrative_goal": "Establish triangle ABC inscribed in a semicircle, derive angle ACB = 90 deg, solve 2x + 3x + 90 = 180.",
      "beats": [
        {
          "beat_id": "b2",
          "start_from": { "mode": "continue", "from_beat_id": "b1" },
          "handoff_mode": "Keep canvas",
          "objects_keep": ["circle O", "triangle ABC", "2x", "3x"],
          "wireframe_path": "cache/wireframes/b2.svg",
          "approved": true,
          "template_id": "circle-theorem-intro",
          "cues": [
            {
              "id": "c2_1",
              "anchor": {
                "kind": "word_span",
                "start_word_id": "w_010",
                "end_word_id": "w_012",
                "fallback_start_text": "∠BAC",
                "fallback_end_text": "2x"
              },
              "binding_status": "bound",
              "action": "GrowFromPoint(BAC_sector, A) + Write(2x)",
              "desc": "Grow coral 2x sector.",
              "highlight_key": "2x"
            }
          ]
        }
      ]
    }
  ]
}
```

### `projects/<slug>/threads.json`

Dismissible multi-thread review comments anchored to a specific beat/cue and timestamp, storing normalized movable canvas markup (`strokes` + `callouts`). Threads are **strictly decoupled** from `snapshots/<turn_id>/` Action History so dismissing a comment thread clears visual clutter while keeping every applied edit permanently revertible.

```json
{
  "threads": [
    {
      "id": "th1",
      "num": 1,
      "beat_id": "b2",
      "cue_id": "c2_1",
      "frame_time_sec": 4.02,
      "status": "open",
      "markup": {
        "strokes": [
          { "tool": "circle", "color": "#f06d68", "x1": 0.35, "y1": 0.56, "x2": 0.43, "y2": 0.68 },
          { "tool": "arrow", "color": "#fbbf24", "x1": 0.43, "y1": 0.61, "x2": 0.51, "y2": 0.58 }
        ],
        "callouts": [{ "x": 0.51, "y": 0.52, "text": "Slide 3x here", "color": "#fbbf24" }]
      },
      "messages": [
        { "role": "user", "text": "Slide 3x slightly right away from chord BC along the arrow." },
        { "role": "llm", "text": "Applied ABC_3x offset_dist 0.44 → 0.62 (Skia 0.41s · QA PASS)." }
      ]
    }
  ]
}
```

### Chapter Variant Layout: `projects/<slug>/chapters/<chapter_id>/variants/<variant_id>/`

- `variant.json`:
  ```json
  {
    "variant_id": "16x9-main",
    "chapter_id": "ch1",
    "renderer_id": "skia",
    "width": 1920,
    "height": 1080,
    "fps": 60,
    "layout_mode": "side_by_side",
    "style_id": "warm-graph-paper",
    "source_file": "scene.py"
  }
  ```
- Animation source file (e.g., `scene.py`, matching the renderer's `file_extension`).
- `snapshots/<turn_id>/`:
  - `before.<ext>` (pre-edit source snapshot for 1-click revert)
  - `diff.patch` (unified diff)
  - `meta.json` (prompt/critique summary, `origin_thread_id`, `reverted`, provider/model, input/output tokens, estimated cost USD, retry index, timestamp)
  - `keyframes/` (PNG snapshots produced during verification)
  - `qa_verdict.json` (structured pass/fail and visual issues returned by `vision_qa`)
- `previews/`: latest draft video, beat-range preview clips, and cached beat keyframes.

### `styles/<style_id>/style.json`

```json
{
  "id": "warm-graph-paper",
  "name": "Warm Graph Paper",
  "version": 1,
  "palette": {
    "background": "#F5F3EC",
    "grid_minor": "#DCE5E8",
    "grid_major": "#CAD6DB",
    "ink": "#3A3E45",
    "muted_ink": "#666E7A",
    "accent_primary": "#E04F44",
    "accent_secondary": "#389858",
    "accent_tertiary": "#2D76CE",
    "highlight": "#E8A000",
    "card_fill": "#FFFEFA",
    "card_border": "#D4DAE0"
  },
  "background": {
    "kind": "paper_grid",
    "minor_step_px_at_1080p": 30,
    "major_every": 4,
    "vignette_opacity": 0.11
  },
  "typography": {
    "math_font": "computer_modern",
    "ui_font": "DejaVu Sans",
    "base_math_pt_at_1080p": 65.0
  },
  "strokes": {
    "diagram_width": 3.8,
    "circle_width": 4.2,
    "accent_arc_width": 5.2
  },
  "cards": {
    "corner_radius": 0.12,
    "fill_opacity": 0.92,
    "border_width": 1.6,
    "accent_bar_width": 0.09
  },
  "layout_zones": {
    "16:9": { "mode": "side_by_side", "diagram_center": [-3.15, -0.15], "notes_center": [3.65, 0.0], "notes_width": 5.75 },
    "9:16": { "mode": "stacked", "diagram_center": [0.0, 2.5], "notes_center": [0.0, -3.2], "notes_width": 6.8 }
  },
  "reference_scenes": ["scenes/question_16.py"]
}
```

---

## 4. External Timing Manifest & `animator/` Engine Enhancements

### `TimelineContext` Contract

Every generated chapter scene receives a `TimelineContext` loaded from `timeline.json` (plus active `style.json`), decoupling animation logic from raw floating-point timestamps:

```python
# Conceptual usage inside a chapter scene (Skia animator/ or Manim adapter)
b1 = ctx.beat("b1")          # .start, .end, .duration, .text
with ctx.word_span("w_010", "w_012"):   # "∠BAC" → "2x"
    self.play(GrowFromPoint(bac_sector, A), Write(lbl_2x))
with ctx.pause_after("b1"):
    self.play(FadeIn(title_tag))
self.wait_until_beat("b1", offset=0.0, at="end")   # or self.wait_until(b1.end)
```

When a user drags a beat edge on the timeline or runs Smart Audio Swap, `timeline.json` changes and re-rendering automatically re-times waits and beat-relative transitions without modifying scene code.

### Planned `animator/` Enhancements (Milestone 0)

1. **Fast beat-range preview (`preview_range=(t_start, t_end)`) in `animator/scene.py`**
   - Animations completing before `t_start` fast-forward in memory (`anim.begin(vp); anim.update(anim.rate_func(1.0), vp); anim.finish(vp)`) without rasterizing frames or piping bytes to `ffmpeg`.
   - Animations straddling `t_start` or `t_end` advance precisely to the exact frame timestamps inside the range.
   - Preserves 100% of persistent geometric/opacity state while turning a 3-second beat tweak in a 60-second chapter into a sub-second render.
2. **Direct keyframe snapshot mode (`keyframe_times` / `--keyframes-out`) in `animator/scene.py`**
   - Fast-forwards to each requested timestamp (e.g., beat midpoints and endpoints), draws once onto the Skia surface, and encodes PNG files directly without spawning `ffmpeg`.
   - Powers instant Visual QA inspection, storyboard thumbnails, and spatial-critique frame grabs.
3. **Aspect-ratio-aware `Viewport` in `animator/primitives.py`**
   - Currently `FRAME_HEIGHT = 8.0` and `stroke_px = 5.4 * (self.height / 1080.0)`. On a `1080x1920` (9:16) vertical canvas, that shrinks world width to `4.5` units while inflating stroke widths by `1920 / 1080 = 1.78x`.
   - Update `Viewport` to compute world bounds from `min(width, height)` (`14.22 x 8.0` in 16:9, `8.0 x 14.22` in 9:16) and scale `stroke_px` and base font sizes proportionally to `min(width, height) / 1080.0`, while exposing layout-zone helpers read from the active Style Kit. Existing 16:9 scenes (`1920x1080`, `1280x720`, `854x480`) remain pixel-identical.

---

## 5. Pluggable CLI Renderer Protocol (Language-Agnostic)

Any visualization engine in any language can render chapters by supplying a plugin folder under `plugins/renderers/<id>/` containing a `renderer.toml` manifest and a CLI entry point.

### `plugins/renderers/<id>/renderer.toml`

```toml
id = "skia"
name = "Skia Animator"
language = "python"
command = ["uv", "run", "--project", ".", "python", "plugins/renderers/skia/adapter.py"]
file_extension = ".py"

[capabilities]
range_preview = true
keyframes = true
transparent_alpha = true
custom_dimensions = true

[llm_context]
prompt_docs = ["plugins/renderers/skia/API.md"]
reference_examples = ["scenes/question_16.py", "scenes/alternate_angle.py"]
```

### Standard CLI Invocation Contract

`studio-core` writes a `render_job.json` file and invokes `<command> --job <path/to/render_job.json>`:

```json
{
  "job_id": "job_019",
  "source_file": "projects/q16/chapters/ch1/variants/16x9-main/scene.py",
  "timeline_file": "projects/q16/timeline.json",
  "style_file": "styles/warm-graph-paper/style.json",
  "width": 1280,
  "height": 720,
  "fps": 30,
  "transparent": false,
  "preview_range": [3.55, 7.73],
  "keyframe_times": [1.80, 5.60, 7.70],
  "video_out": "projects/q16/chapters/ch1/variants/16x9-main/previews/draft.mp4",
  "keyframes_dir": "projects/q16/chapters/ch1/variants/16x9-main/previews/keyframes",
  "ffmpeg_path": "/path/to/ffmpeg"
}
```

The plugin streams NDJSON events to `stdout`:

```json
{"event":"progress","frame":45,"total":125,"scene_time":5.05,"fps":180.2}
{"event":"keyframe","time":5.60,"path":".../kf_5.600.png"}
{"event":"done","video_out":".../draft.mp4","duration_sec":4.18,"elapsed_sec":0.84}
{"event":"error","message":"NameError: name 'foo' is not defined","traceback":"..."}
```

### Shipped v1 Adapters & Future Extensions

| Plugin | Runtime Environment | Key Capabilities | Notes |
| --- | --- | --- | --- |
| `skia` (`animator/`) | Main repo `.venv` (Python 3.14, `uv`) | Fast `preview_range`, direct PNG keyframes, RGBA `.mov`, custom dimensions | Fastest iteration loop; Computer Modern mathtext via matplotlib (no LaTeX required) |
| `manim` | Isolated `plugins/renderers/manim/.venv` (Python 3.12, `uv`) | Full Manim CE library (3D, axes, graphs, morphs), keyframes, optional transparent `.mov` | Supports `Text`/SVG math immediately; optional plugin-scoped portable TinyTeX enables full `MathTex` for existing `projects/archived-manim/CircleTheorems/` scripts without global installs |
| Future (`remotion`, `canvas`, `threejs`, `rust`) | Plugin-scoped `node_modules/` or Cargo target | Must emit `done`/`error` NDJSON matching contract | Declares its own `prompt_docs` and `reference_examples` so the LLM writes idiomatic code automatically |

---

## 6. Speech, Forced Alignment, Scratch TTS & Smart Audio Swap

### Input Modes

1. **Voice-only**: Word-level STT (`transcribe`) generates text + word timestamps + initial beat splits.
2. **Voice + written script**: Forced alignment (`align`) matches exact script words and math notation to the audio waveform so speech-recognition typos never corrupt labels or equations.
3. **Script-only**: Local lightweight TTS (`tts`) synthesizes a temporary scratch voiceover so you can storyboard, time, and animate before recording final audio.

### On-Demand Isolated GPU Speech Worker (`plugins/speech/`)

- Isolated Python 3.12 `uv` virtual environment using prebuilt CUDA wheels for PyTorch and CTranslate2 targeting the RTX 2070 (8 GB VRAM)—requiring no host `nvcc` or `cmake` build toolchain.
- Subprocess lifecycle managed by `studio-core`:
  - Invoked with `uv run --project plugins/speech python plugins/speech/worker.py --job <speech_job.json>`.
  - Loads **WhisperX** (transcription / wav2vec2 forced alignment) or **Kokoro / Piper** (scratch TTS), writes output JSON/WAV, streams NDJSON progress, and **exits immediately** so VRAM drops back to `0 MiB`.
- **Cloud API fallback (pure-Rust via `reqwest`)**: Configurable in settings to route STT/alignment/TTS to Gemini multimodal audio or OpenAI Whisper/TTS whenever offline GPU wheels aren't preferred or unavailable.

### Spoken-Form Math Normalizer & Multi-Take Recording

- **Spoken-form math normalizer**: Converts display notation (`∠BAC`, `△ABC`, `90°`, `2x`, `x²`) into natural spoken strings (`"angle B A C"`, `"triangle A B C"`, `"90 degrees"`, `"2 x"`, `"x squared"`) via a per-project pronunciation dictionary with inline word overrides—keeping visual labels crisp while Kokoro TTS and WhisperX align cleanly.
- **Per-beat multi-take recording & loudness normalization**: Recording a beat runs a `3-2-1` countdown with a live mic level meter and stores takes (`Take 1`, `Take 2`, alongside `Kokoro TTS`) under `audio/takes/`. Switching takes is non-destructive, and mixed `TTS` + `My Voice` beats normalize automatically to `-16 LUFS` during playback/export.
- **Non-destructive pause control**: TTS beats expose editable `synthetic` pauses; recorded voice beats support non-destructive silence trimming/padding (`trim_offset_sec`) without forcing a re-record.

### Smart Audio Swap

1. User uploads a re-recorded or final voiceover track for an existing project.
2. `studio-core` runs `align` against the existing script/beats.
3. Computes a structured diff of old vs. new `[start, end]` timestamps per beat and word.
4. UI displays a visual timing-diff overlay alongside playback.
5. Applying the swap atomically updates `timeline.json` and marks affected chapters stale—re-rendering uses the existing animation code with zero LLM calls unless the user chooses to re-pace a specific beat.

---

## 7. Rust Multi-Provider LLM Harness & Auto-Verify Loop

### Pure-Rust Provider Clients & Dual Harness Modes

Implemented inside `studio-core` behind a unified `LlmProvider` trait supporting text, vision image attachments, structured tool calls, and token/cost/quota accounting across two complementary provider modes:

1. **External CLI Account Harness (Default — Plan Quota, $0.00 API)**
   - Invokes the user's official installed CLIs as short-lived subprocesses under the OS user (same pattern as Orca & LearnHarness):
     - **Claude Code (`claude`)**: `claude -p --output-format stream-json`; official auth lifecycle via `claude auth login`, `claude auth status`, and `claude auth logout`.
     - **Google Antigravity (`agy`)**: `agy -p --output-format stream-json` / `agy acp`; official auth lifecycle via `agy login`, `agy login --no-browser`, `agy login --status`, and `agy logout`.
   - Zero token scraping or credential copying — OAuth credentials and refresh tokens remain strictly inside each official CLI.
2. **Direct BYO API Keys & Local Ollama (`reqwest` + `tokio` SSE)**
   - **Providers**: `anthropic`, `gemini`, `openai`, `openrouter`, `ollama` (local).
   - **BYO API keys**: Read from environment variables (`ANTHROPIC_API_KEY`, `GEMINI_API_KEY`, `OPENAI_API_KEY`, `OPENROUTER_API_KEY`) or an optional local studio config file (gitignored).

- **Per-role model routing**: Separate configurable provider+model pairs for `storyboard`, `codegen`, `vision_qa`, and `style_designer`, with grouped account/API selection and quick status badges.
- **Spend & safety visibility**: Every direct API call records prompt/completion tokens and estimated USD cost into snapshot metadata and updates the persistent top-bar spend + retry-cap display over WebSocket (while CLI-account-routed runs report `CLI Quota · $0.00 API`).

### Auto-Verify Loop

```mermaid
flowchart LR
    REQ["User Request / Spatial Critique"] --> SNAP["1. Auto-Snapshot Source"]
    SNAP --> GEN["2. Codegen LLM Edit (with tools)"]
    GEN --> REN["3. Renderer Plugin (draft + keyframes)"]
    REN -->|"syntax / runtime error"| ERR{"Retries Left?"}
    ERR -->|"yes (send traceback)"| GEN
    ERR -->|"no"| FAIL["Surface Error + 1-Click Revert"]
    REN -->|"success"| QA["4. Vision QA LLM (keyframes + beat notes)"]
    QA -->|"issues found"| QERR{"Retries Left?"}
    QERR -->|"yes (send visual findings)"| GEN
    QERR -->|"no"| DONE["Present Draft + Warnings + Diff"]
    QA -->|"pass"| DONE
```

1. **Snapshot**: Copies current chapter variant source into `snapshots/<turn_id>/before.<ext>` before any LLM edit.
2. **Codegen edit**: Supplies storyboard beats/cues, `timeline.json`, active `style.json`, renderer `API.md` + reference scenes, and—when invoked from a canvas markup thread—both the **composited annotated frame PNG** at the exact scrubbed timestamp AND the **normalized markup geometry JSON** (`strokes` + `callouts`).
3. **Draft render + keyframes**: Executes renderer plugin at fast draft quality (`720p30` or `preview_range` when iterating on a single beat), streaming live step progress to the UI with a **Cancel** button, and saves **Before/After keyframes** for instant split-slider comparison.
4. **Runtime error loop**: Tracebacks feed straight back to `codegen` up to `retry_cap`.
5. **Vision QA check**: Sends beat keyframes + beat choreography notes to `vision_qa` checking specifically for label/edge overlaps, clipping, off-screen elements, wrong math values/signs, contrast issues, or style drift.
6. **Return**: Streams live progress via WebSocket and surfaces the resulting video preview, Before/After compare frames, unified diff, token/cost summary, QA verdict, and permanent 1-click revert (independent of comment thread dismissal).

---

## 8. Studio UI & User Workflows (`studio/web`)

Built with React + TypeScript + Vite + Tailwind CSS inside `studio/web/` using the **Concept C+B Spacious Canvas Studio** layout (matte-charcoal dot-grid canvas, calm chrome, generous desktop breathing room). Designed to work identically inside a browser tab or a future Tauri webview (communicating exclusively over HTTP/WebSocket).

### Persistent Top Bar
- Brand + clickable **Project Switcher / Projects Home** modal (`Switch`, `Duplicate`, `Delete`, `+ New Project`)
- Centered mode pills: **`New Idea`**, **`Storyboard`**, **`Style Studio`**, **`Voice & Audio`**
- **`16:9` / `9:16`** aspect variant toggle
- Live **CLI Quota / BYO API Spend** indicator (shows `CLI Quota · $0.00 API` when all roles route through signed-in CLI accounts, or `$spend / $cap` turning amber above 80% of cap for direct API usage)
- **Settings & Plugin Health** modal trigger (**Accounts (CLI)** sign-in tab for `claude` and `agy`, per-role model routing, BYO API keys / Ollama URL, spend & retry caps, local RTX 2070 vs cloud speech toggle, live health checks for `Skia`, `Manim`, `WhisperX`, `ffmpeg`)
- **Export** trigger button

### Main Workspace Views

1. **New Idea (Idea → Draft TTS & Animation)**
   - Prompt textarea with sample chips and **drag-and-drop problem screenshot / reference asset upload** (`projects/<slug>/assets/`).
   - Format, Style Kit, voice source, and renderer selectors; generates a timed draft script, scratch TTS, and initial Storyboard.
2. **Storyboard Studio (Centerpiece — 3-Band Layout)**
   - **Top Band — Multi-Chapter Horizontal Filmstrip**: Chapter tabs (`Skia` / `Manim`) + **`Re-render stale`** action; scrollable beat cards with live thumbnail, **`Stale`** dot when invalidated, canvas inheritance badges (`Blank` / `From B#`), clickable **`💬 N`** open thread count badge, **`TTS` / `🎙`** badge, and clickable `→` hand-off connector pills (`Keep canvas`, `Dim bg 15%`, `Morph focus`, `Clean cut`) with inline **`+`** beat insertion buttons.
   - **Middle Band — 3 Columns + Floating Drawer Pills**:
     - *Left — Beat Cue Chain*: Ordered cues anchored to colored **word spans** or **`[pause]`** chips, auto-derived durations, **`⚠ Needs re-bind`** badges when script edits delete a bound word, **`Re-bind` / Edit / Delete**, and an inline **Cue Composer / Editor** (`+ Cue` / `Edit`) supporting word/pause picking in the script, LLM prompt + **`✨ Suggest`**, categorized animation presets (`Appear`, `Emphasize`, `Move / Exit`), canvas target objects, and custom action expressions.
     - *Center — Preview Stage, Movable Markup & Attached Composer*: Synchronized playback (`Play/Pause`, `Loop`, `1.0×/1.5×`, `Render/Wire`), **Before ↔ After** split compare slider, live **Pipeline Progress + Cancel** overlay, **`⤢ Expand`** lightbox, **Movable/Resizable/Editable Markup** (`↖ Move` default, `Draw`, `Arrow`, `Circle`, `T Callout`, drag/re-aim/resize handles, double-click callout edit, recolor, single-item delete, snapshot Undo), **`👁 Threads`** ghost markup overlay toggle, and attached **`+ New Thread →`** composer that hands off draft markups cleanly to a new thread.
     - *Right — Full Script & Pauses*: Clickable words with **spoken-form math pills & inline override popover**, interactive **`Edit`** mode reconciling stable word IDs, **`✂ Split`** button on multi-word beats (opening the Insert/Split modal to split at any word with `Continue` / `Blank` / `Branch` canvas inheritance), clickable **pause chips** (synthetic or non-destructive trim/pad), and inline **multi-take recorder** (`3-2-1` countdown, mic level meter, Take 1/2 switcher).
     - *Far-Right Slide-Over Drawers*: **`Threads`** (multi-thread dismissible comments with `All Beats | This Beat` and `Open | Dismissed` filters, clickable anchors reloading saved markup, inline Reply), **`History`** (permanent action/snapshot log decoupled from threads with `1-Click Revert / Re-apply`), **`Code`**, **`QA ✓`**, **`Style`**, **`Models`**.
   - **Bottom Band — Pure Waveform Timeline**: Scrubbable audio waveform, beat regions, colored cue span bars, playhead, and keyboard shortcut legend (`Space`, `←`/`→`, `V/P/A/O/T`, `Del`, `⌘Z`).
3. **Style Designer Studio**
   - Style Kit cards (`Warm Graph Paper`, `Classic Dark`, `Chalkboard`, `Transparent Overlay`), live `16:9`/`9:16` preview canvas, accent/stroke/grid controls, and LLM Style Co-Designer with inspiration image upload.
4. **Voice & Audio**
   - Per-beat voice takes & `-16 LUFS` loudness normalization table, **spoken-form math pronunciation dictionary**, and **Smart Audio Swap** timing-diff preview + 1-click apply.

### Customizable Export Drawer
- Choose per export: target variant / aspect ratio (`16:9`, `9:16`, or custom width/height), resolution & FPS preset, muxed MP4 with audio, **transparent RGBA `.mov` overlay** (matching `alternate_angle.py -t` for DaVinci Resolve / Premiere), individual per-chapter video files, and/or **SRT / VTT captions** generated from aligned word timestamps.

### Resolve / Figma-Style Project Persistence
- Auto-saved projects with debounced persistence, per-project **Checkpoints** (manual snapshots you can restore without losing current history), single-project **`.project.json` export/import** (bundling any custom Style Kit), and quiet global persistence for Settings and Style Kits.

### Persistent Bottom LLM Plan Usage Bar
- Orca-style `28px` persistent footer bar visible across all views displaying `5h` and `Wk` remaining/used quota meters, color-coded thresholds, and reset timers backed by `agy usage --json` (Antigravity Gemini & 3P buckets) and `claude auth status` (Claude Code). Clicking any quota pill opens a popover showing full breakdown, direct BYO API spend, `Refresh`, and `Manage Accounts →`; right side provides a `Left | Used` toggle and active routing summary.

---

## 9. MVP-First Replan (M0 – M5)

Each milestone delivers a runnable, verifiable vertical slice. The runnable React/TS `studio/web/` UX prototype (with typed API boundaries and realistic mock data) locks down the studio layout first; backend implementation now prioritizes the **Generation Pipeline MVP (M0 + M1)** so we can validate real end-to-end authoring UX before installing heavy GPU speech tooling or secondary renderers.

### Phase 1 — Generation Pipeline MVP (Validate core UX & harness before full production workflow)

| Milestone | Scope & Deliverables | Exit Verification Criteria |
| --- | --- | --- |
| **M0 — Rust Backend Core, On-Disk Projects, Live Plan Usage API & `animator/` Upgrades** | Initialize Cargo workspace (`studio-core`, `studio-server`), JSON schema types (Rust + TS), on-disk `projects/<slug>/` load/save/checkpoint endpoints, local `ffmpeg` resolver, `.gitignore` updates, and live Plan Usage API endpoint polling `agy usage --json` and `claude auth status` for the bottom bar. Enhance `animator/`: `preview_range`, direct PNG `keyframe_times`, aspect-ratio-aware `Viewport`, and `TimelineContext`. | `cargo check` and `npm run build` succeed; creating/reloading/checkpointing a project persists cleanly on disk; bottom Plan Usage bar shows live CLI quota data; re-rendering `question_16.py` matches existing 16:9 output; a 3s `preview_range` renders cleanly with persistent state; direct keyframe PNG export works without `ffmpeg`; a synthetic 9:16 render keeps stroke/font scale correct. |
| **M1 — Generation MVP: Real LLM (`claude`/`agy` CLI + BYO) → Real Skia Render → Real Markup Critique Loop** | Wire pure-Rust LLM harness (`claude` and `agy` CLI subprocesses plus BYO APIs via `reqwest` SSE) with per-role routing and token/cost/quota accounting. Ship `plugins/renderers/skia/` (`renderer.toml` + NDJSON CLI adapter). Run the full auto-verify loop (snapshot → codegen → Skia draft render + keyframes → Vision QA → bounded retries) with live WebSocket progress/Cancel and **spatial markup critique** (composited annotated PNG + normalized geometry JSON). Uses **fast synthetic word timings** so no GPU speech install blocks validating the UX. | Generate a real chapter end to end from prompt → Storyboard → Skia draft MP4 + keyframes using real `claude`/`agy` CLI or BYO API; circle an overlapping label on a paused frame and verify the critique loop patches `scene.py`, re-renders the beat range, passes Vision QA, and exposes 1-click snapshot revert independent of thread dismissal. |

> **★ UX Validation Checkpoint (after M1)**
> Produce **1–2 real math animations end-to-end** with M0 + M1 to stress-test the Storyboard, Cue Composer, Markup Critique, Before/After compare, and auto-verify loop—fixing workflow friction and harness rough edges before committing to Phase 2.

### Phase 2 — Full Production Workflow

| Milestone | Scope & Deliverables | Exit Verification Criteria |
| --- | --- | --- |
| **M2 — GPU Speech Worker (RTX 2070), Multi-Take Recording & Smart Audio Swap** | Build `plugins/speech/` isolated Python 3.12 `uv` worker (WhisperX STT + forced alignment + Kokoro/Piper scratch TTS) + Rust cloud API fallback. Add waveform extraction, spoken-form math pronunciation dictionary, per-beat multi-take recording (`-16 LUFS` normalization), non-destructive pause trims, drag/split/merge beat timing, and Smart Audio Swap timing diff. | Upload a voiceover, voice+script, and script-only project end to end; `nvidia-smi` returns to idle VRAM after worker exits; switching takes and applying Smart Audio Swap updates `timeline.json` atomically with visual diff and zero unnecessary LLM calls. |
| **M3 — Manim Plugin, Multi-Aspect `9:16` Forking & Storyboard Templates** | Ship `plugins/renderers/manim/` (isolated Python 3.12 `uv` venv, `Text`/SVG math + optional portable TinyTeX for legacy `projects/archived-manim/CircleTheorems/` scripts) using the same `renderer.toml` NDJSON contract. Add `16:9` ↔ `9:16` variant forking sharing audio and `timeline.json`, plus `registry/templates/` save/apply. | Render a chapter with both Skia and Manim plugins; fork a chapter to `9:16` vertical and confirm stacked layout renders cleanly without altering the `16:9` variant; save and reapply a Storyboard Template to a new project. |
| **M4 — Live Style Studio (Disk Kits + Vision Extraction) & Full Export Pipeline** | Back Style Studio with versioned on-disk `styles/<style_id>/style.json` kits, live `16:9`/`9:16` preview rendering, and LLM vision extraction from uploaded inspiration images. Complete the Export Drawer supporting custom dimensions, resolution/FPS presets, muxed MP4, transparent RGBA `.mov` overlay, per-chapter video files, and synced SRT/VTT captions. | Create and version a new Style Kit from an inspiration image and apply it to a chapter render; export muxed MP4, transparent `.mov`, per-chapter outputs, and aligned SRT/VTT captions cleanly. |
| **M5 — Deterministic Tool Registry & Tauri v2 Desktop Shell** | Populate `registry/tools/` by graduating repeated mechanical edits discovered during real video production into 1-click deterministic UI/LLM tools. Add `studio/crates/studio-desktop/` (Tauri v2) wrapping `studio-core` and `studio/web/`. | Invoke a promoted deterministic tool with zero LLM tokens; launch and cleanly shut down the native desktop window reusing `studio-core` unchanged. |

---

## 10. Environment Facts & Engineering Pitfalls

Verified on the local host during architecture discovery:

- **Rust toolchain & linker**: `rustc 1.100.1` and `cargo 1.100.1` are installed; `/home/karan/.local/bin/cc` wraps `zig cc`. Host does **not** have `cmake`, `pkg-config`, or `nvcc`.
  - *Implication*: Keep `studio-core` and `studio-server` pure-Rust (avoid crates needing native C/CUDA builds such as `whisper-rs`, OpenSSL system linking, or non-vendored C SQLite—prefer `rustls`, JSON files on disk, and subprocess workers).
- **Python versions & `uv` isolation**: Main repo `.venv` uses Python 3.14 (`skia-python 144.1`, `matplotlib 3.11.2`, `numpy 2.5.5`, `imageio-ffmpeg 0.8.2`). `uv 0.12.19` is available.
  - *Implication*: WhisperX (`plugins/speech/`) and Manim (`plugins/renderers/manim/`) must each run inside their own isolated Python 3.12 `uv` virtual environments with prebuilt wheels.
- **`ffmpeg` availability**: Not installed globally on `PATH`, while `imageio-ffmpeg` is installed in the main `.venv`.
  - *Implication*: `studio-core` resolves `ffmpeg` dynamically (checking `studio/bin/ffmpeg`, then `imageio_ffmpeg.get_ffmpeg_exe()` via the main `uv` venv, then `PATH`) and passes `ffmpeg_path` in `render_job.json`.
- **GPU / VRAM constraint**: `NVIDIA GeForce RTX 2070 with Max-Q Design` (8,192 MiB VRAM). No system CUDA toolkit (`nvcc`).
  - *Implication*: Install prebuilt CUDA PyTorch/CTranslate2 wheels inside `plugins/speech/.venv`, run inference in bounded batch sizes, and always terminate the worker process after each job so VRAM returns to `0 MiB`.
- **LaTeX availability**: `latex` / `pdflatex` / `dvisvgm` are not installed on the host.
  - *Implication*: Skia `animator/` uses matplotlib's bundled Computer Modern mathtext with zero LaTeX needed. For Manim, default to `Text`/SVG math initially and optionally install a portable TinyTeX strictly inside `plugins/renderers/manim/` when full `MathTex` compilation of legacy `projects/archived-manim/CircleTheorems/` scripts is desired.
- **`animator/primitives.py` aspect-ratio assumption**: `FRAME_HEIGHT = 8.0` and `stroke_px = 5.4 * (self.height / 1080.0)` assume landscape `16:9` framing.
  - *Implication*: Fix this in **M0** before generating any `9:16` vertical chapters.
- **API keys detected in environment**: `ANTHROPIC_API_KEY` and `GEMINI_API_KEY` are already configured; `studio-core` reads them automatically without committing secrets.
