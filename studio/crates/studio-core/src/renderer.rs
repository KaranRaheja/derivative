use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::fs;
use std::path::{Path, PathBuf};
use std::process::Stdio;
use thiserror::Error;
use tokio::io::{AsyncBufReadExt, AsyncReadExt, BufReader};
use tokio::process::Command;
use tokio::sync::watch;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub struct RenderJobSpec {
    pub job_id: String,
    pub source_file: String,
    pub timeline_file: Option<String>,
    pub style_file: Option<String>,
    pub width: u32,
    pub height: u32,
    pub fps: u32,
    pub transparent: bool,
    pub preview_range: Option<[f64; 2]>,
    pub keyframe_times: Vec<f64>,
    pub keyframes_only: bool,
    pub video_out: Option<String>,
    pub keyframes_dir: Option<String>,
    pub ffmpeg_path: Option<String>,
}

#[derive(Debug, Error)]
pub enum RenderError {
    #[error("IO error: {0}")]
    Io(String),
    #[error("JSON error: {0}")]
    Json(String),
    #[error("Render cancelled")]
    Cancelled,
    #[error("Scene error: {message}")]
    SceneError { message: String, traceback: String },
    #[error("Renderer process failed: {0}")]
    ProcessFailed(String),
}

#[derive(Debug, Clone)]
pub struct RenderResult {
    pub video_out: Option<PathBuf>,
    pub keyframes: Vec<(f64, PathBuf)>,
    pub duration_sec: f64,
    pub elapsed_sec: f64,
}

pub async fn run_skia_render<F>(
    repo_root: &Path,
    spec: &RenderJobSpec,
    mut on_progress: F,
    mut cancel_rx: watch::Receiver<bool>,
) -> Result<RenderResult, RenderError>
where
    F: FnMut(u64, f64) + Send,
{
    if *cancel_rx.borrow() {
        return Err(RenderError::Cancelled);
    }

    let job_dir = if let Some(ref vo) = spec.video_out {
        PathBuf::from(vo)
            .parent()
            .map(ToOwned::to_owned)
            .ok_or_else(|| RenderError::Io(format!("Invalid video_out path: {vo}")))?
    } else if let Some(ref kd) = spec.keyframes_dir {
        PathBuf::from(kd)
    } else {
        return Err(RenderError::Io(
            "RenderJobSpec requires either video_out or keyframes_dir".to_string(),
        ));
    };

    fs::create_dir_all(&job_dir).map_err(|e| RenderError::Io(e.to_string()))?;
    if let Some(ref kd) = spec.keyframes_dir {
        fs::create_dir_all(kd).map_err(|e| RenderError::Io(e.to_string()))?;
    }

    let job_json_path = job_dir.join("render_job.json");
    let spec_bytes =
        serde_json::to_vec_pretty(spec).map_err(|e| RenderError::Json(e.to_string()))?;
    fs::write(&job_json_path, spec_bytes).map_err(|e| RenderError::Io(e.to_string()))?;

    let mut cmd = Command::new("uv");
    cmd.arg("run")
        .arg("--project")
        .arg(repo_root)
        .arg("python")
        .arg("plugins/renderers/skia/adapter.py")
        .arg("--job")
        .arg(&job_json_path)
        .current_dir(repo_root)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .kill_on_drop(true);

    let mut child = cmd
        .spawn()
        .map_err(|e| RenderError::ProcessFailed(format!("Failed to spawn uv renderer: {e}")))?;

    let stdout = child
        .stdout
        .take()
        .ok_or_else(|| RenderError::ProcessFailed("Failed to capture stdout".to_string()))?;
    let mut stderr = child
        .stderr
        .take()
        .ok_or_else(|| RenderError::ProcessFailed("Failed to capture stderr".to_string()))?;

    let stderr_task = tokio::spawn(async move {
        let mut buf = Vec::new();
        let _ = stderr.read_to_end(&mut buf).await;
        String::from_utf8_lossy(&buf).to_string()
    });

    let mut lines = BufReader::new(stdout).lines();
    let mut keyframes: Vec<(f64, PathBuf)> = Vec::new();
    let mut video_out: Option<PathBuf> = spec.video_out.as_ref().map(PathBuf::from);
    let mut duration_sec = 0.0_f64;
    let mut elapsed_sec = 0.0_f64;
    let mut scene_error: Option<RenderError> = None;
    let mut cancelled = false;

    loop {
        let next_line = tokio::select! {
            res = lines.next_line() => res,
            changed = cancel_rx.changed() => {
                if changed.is_ok() && *cancel_rx.borrow() {
                    let _ = child.kill().await;
                    cancelled = true;
                    break;
                }
                continue;
            }
        };

        let line = match next_line {
            Ok(Some(l)) => l,
            Ok(None) => break,
            Err(e) => {
                let _ = child.kill().await;
                let _ = stderr_task.await;
                return Err(RenderError::Io(e.to_string()));
            }
        };

        let trimmed = line.trim();
        if trimmed.is_empty() || !trimmed.starts_with('{') {
            continue;
        }
        let Ok(event) = serde_json::from_str::<Value>(trimmed) else {
            continue;
        };
        let kind = event
            .get("event")
            .or_else(|| event.get("type"))
            .and_then(Value::as_str)
            .unwrap_or("");

        match kind {
            "progress" => {
                let frame = event.get("frame").and_then(Value::as_u64).unwrap_or(0);
                let scene_time = event
                    .get("scene_time")
                    .or_else(|| event.get("time"))
                    .and_then(Value::as_f64)
                    .unwrap_or(0.0);
                on_progress(frame, scene_time);
            }
            "keyframe" => {
                let time = event
                    .get("time")
                    .or_else(|| event.get("scene_time"))
                    .and_then(Value::as_f64)
                    .unwrap_or(0.0);
                if let Some(path_str) = event.get("path").and_then(Value::as_str) {
                    keyframes.push((time, PathBuf::from(path_str)));
                }
            }
            "done" => {
                if let Some(vo) = event.get("video_out").and_then(Value::as_str) {
                    if !vo.is_empty() {
                        video_out = Some(PathBuf::from(vo));
                    }
                }
                duration_sec = event
                    .get("duration_sec")
                    .or_else(|| event.get("duration"))
                    .and_then(Value::as_f64)
                    .unwrap_or(duration_sec);
                elapsed_sec = event
                    .get("elapsed_sec")
                    .or_else(|| event.get("elapsed"))
                    .and_then(Value::as_f64)
                    .unwrap_or(elapsed_sec);
            }
            "error" => {
                let message = event
                    .get("message")
                    .or_else(|| event.get("error"))
                    .and_then(Value::as_str)
                    .unwrap_or("Unknown scene error")
                    .to_string();
                let traceback = event
                    .get("traceback")
                    .and_then(Value::as_str)
                    .unwrap_or("")
                    .to_string();
                scene_error = Some(RenderError::SceneError { message, traceback });
            }
            _ => {}
        }
    }

    let status = child
        .wait()
        .await
        .map_err(|e| RenderError::ProcessFailed(format!("wait failed: {e}")))?;
    let stderr_text = stderr_task.await.unwrap_or_default();

    if cancelled {
        return Err(RenderError::Cancelled);
    }
    if let Some(err) = scene_error {
        return Err(err);
    }
    if !status.success() {
        let detail = if !stderr_text.trim().is_empty() {
            stderr_text.trim().to_string()
        } else {
            format!("exit code {:?}", status.code())
        };
        return Err(RenderError::ProcessFailed(detail));
    }

    Ok(RenderResult {
        video_out: if spec.keyframes_only { None } else { video_out },
        keyframes,
        duration_sec,
        elapsed_sec,
    })
}
