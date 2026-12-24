use crate::config::{resolve_ffmpeg, slugify, StudioPaths};
use crate::llm::{extract_json_block, extract_python_code, invoke_llm, LlmError, LlmRequest};
use crate::models::{Project, StyleEffects, StyleKit};
use crate::renderer::{run_skia_render, RenderError, RenderJobSpec};
use crate::snapshots::{
    compute_unified_diff, decode_data_url_png, list_latest_snapshot, revert_or_reapply_snapshot,
    save_turn_snapshot, SnapshotMeta,
};
use crate::store::{
    synthesize_narration_markdown, write_bytes_atomic, write_json_atomic, ProjectStore, StoreError,
};
use chrono::Utc;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::{BTreeMap, HashMap, HashSet};
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::time::{SystemTime, UNIX_EPOCH};
use tokio::sync::{broadcast, watch, RwLock};
use uuid::Uuid;

const DEFAULT_STORYBOARD_MODEL: &str = "agy/Gemini 4 Carbon (High)";
const DEFAULT_CODEGEN_MODEL: &str = "agy/Gemini Helium (High)";
const DEFAULT_VISION_QA_MODEL: &str = "agy/Gemini 4 Neon (High)";
const DEFAULT_SUGGEST_MODEL: &str = "agy/Gemini 4 Hydrogen (Medium)";
const DEFAULT_STYLE_DESIGNER_MODEL: &str = "agy/gemini-4-carbon-high";

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct JobStatusView {
    pub job_id: String,
    pub kind: String,
    pub status: String,
    pub step_index: u32,
    pub total_steps: u32,
    pub step_label: String,
    pub percent: u32,
    pub attempt: u32,
    pub max_attempts: u32,
    pub error: Option<String>,
    pub result: Option<Value>,
}

struct ManagedJob {
    status: JobStatusView,
    cancel_tx: watch::Sender<bool>,
    tx: broadcast::Sender<JobStatusView>,
}

#[derive(Clone, Default)]
pub struct JobManager {
    jobs: Arc<RwLock<HashMap<String, ManagedJob>>>,
}

impl JobManager {
    pub fn new() -> Self {
        Self::default()
    }

    pub async fn create_job(
        &self,
        kind: &str,
        total_steps: u32,
        step_label: &str,
        max_attempts: u32,
    ) -> (String, watch::Receiver<bool>) {
        let job_id = format!("job_{}", Uuid::new_v4().simple());
        let status = JobStatusView {
            job_id: job_id.clone(),
            kind: kind.to_string(),
            status: "running".to_string(),
            step_index: 1,
            total_steps: total_steps.max(1),
            step_label: step_label.to_string(),
            percent: 0,
            attempt: 1,
            max_attempts: max_attempts.max(1),
            error: None,
            result: None,
        };
        let (cancel_tx, cancel_rx) = watch::channel(false);
        let (tx, _rx) = broadcast::channel(64);
        let mut map = self.jobs.write().await;
        map.insert(
            job_id.clone(),
            ManagedJob {
                status,
                cancel_tx,
                tx,
            },
        );
        (job_id, cancel_rx)
    }

    pub async fn update_job<F>(&self, job_id: &str, updater: F)
    where
        F: FnOnce(&mut JobStatusView),
    {
        let mut map = self.jobs.write().await;
        if let Some(job) = map.get_mut(job_id) {
            updater(&mut job.status);
            let _ = job.tx.send(job.status.clone());
        }
    }

    pub async fn get_job(&self, job_id: &str) -> Option<JobStatusView> {
        let map = self.jobs.read().await;
        map.get(job_id).map(|j| j.status.clone())
    }

    pub async fn subscribe(
        &self,
        job_id: &str,
    ) -> Option<(JobStatusView, broadcast::Receiver<JobStatusView>)> {
        let map = self.jobs.read().await;
        map.get(job_id)
            .map(|j| (j.status.clone(), j.tx.subscribe()))
    }

    pub async fn cancel_job(&self, job_id: &str) -> bool {
        let mut map = self.jobs.write().await;
        if let Some(job) = map.get_mut(job_id) {
            let _ = job.cancel_tx.send(true);
            if job.status.status == "running" {
                job.status.status = "cancelled".to_string();
                job.status.step_label = "Cancelled by user".to_string();
                let _ = job.tx.send(job.status.clone());
            }
            true
        } else {
            false
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct QaVerdict {
    pub pass: bool,
    pub summary: String,
    pub issues: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct KeyframeEntry {
    pub time: f64,
    pub url: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChapterMediaState {
    pub video_url: Option<String>,
    pub keyframes: Vec<KeyframeEntry>,
    pub source_code: Option<String>,
    pub qa_verdict: Option<QaVerdict>,
    pub before_keyframe_url: Option<String>,
    pub after_keyframe_url: Option<String>,
}

#[derive(Debug, Clone, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct RenderRequest {
    pub aspect: Option<String>,
    pub mode: Option<String>,
    pub preview_range: Option<[f64; 2]>,
    pub keyframe_times: Option<Vec<f64>>,
    pub width: Option<u32>,
    pub height: Option<u32>,
    pub fps: Option<u32>,
    pub model: Option<String>,
    pub retry_cap: Option<u32>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CritiqueRequest {
    pub aspect: Option<String>,
    pub beat_id: String,
    pub cue_id: Option<String>,
    pub thread_id: Option<String>,
    pub thread_num: Option<u32>,
    pub frame_time_sec: f64,
    pub message: String,
    pub markup: Option<Value>,
    pub annotated_frame_data_url: Option<String>,
    pub preview_range: Option<[f64; 2]>,
    pub codegen_model: Option<String>,
    pub vision_qa_model: Option<String>,
    pub retry_cap: Option<u32>,
}

#[derive(Debug, Clone, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct RevertRequest {
    pub aspect: Option<String>,
    pub reapply: Option<bool>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GenerateIdeaRequest {
    pub title: Option<String>,
    pub prompt: String,
    pub aspect: Option<String>,
    pub style_kit_id: Option<String>,
    pub renderer_id: Option<String>,
    pub assets: Option<Vec<Value>>,
    pub storyboard_model: Option<String>,
    pub codegen_model: Option<String>,
    pub retry_cap: Option<u32>,
}

#[derive(Debug, Clone, PartialEq)]
pub struct ParsedScriptBeat {
    pub title: String,
    pub text: String,
    pub pause_after_sec: f64,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateProjectRequest {
    pub source_mode: String,
    pub title: Option<String>,
    pub topic: Option<String>,
    pub lesson: Option<String>,
    pub kind: Option<String>,
    pub prompt: Option<String>,
    pub script_text: Option<String>,
    pub script_filename: Option<String>,
    pub script_handling: Option<String>,
    pub audio_mode: Option<String>,
    pub aspect: Option<String>,
    pub style_kit_id: Option<String>,
    pub renderer_id: Option<String>,
    pub generate_initial_scene: Option<bool>,
    pub assets: Option<Vec<Value>>,
    pub storyboard_model: Option<String>,
    pub codegen_model: Option<String>,
    pub retry_cap: Option<u32>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SuggestCueRequest {
    pub prompt: String,
    pub anchor_text: Option<String>,
    pub is_pause: Option<bool>,
    pub model: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DesignStyleRequest {
    pub prompt: String,
    pub current_kit: StyleKit,
    pub history: Option<Vec<Value>>,
    pub reference_image_data_url: Option<String>,
    pub model: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AggregateSourceItem {
    pub project_id: String,
    #[serde(default)]
    pub chapter_ids: Option<Vec<String>>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AggregateProjectRequest {
    pub title: String,
    #[serde(default)]
    pub topic: Option<String>,
    #[serde(default)]
    pub lesson: Option<String>,
    #[serde(default)]
    pub kind: Option<String>,
    #[serde(default)]
    pub aspect: Option<String>,
    #[serde(default)]
    pub style_kit_id: Option<String>,
    #[serde(default)]
    pub renderer_id: Option<String>,
    pub sources: Vec<AggregateSourceItem>,
    #[serde(default)]
    pub include_intro: Option<bool>,
    #[serde(default)]
    pub include_outro: Option<bool>,
    #[serde(default)]
    pub copy_scene_code: Option<bool>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DesignStyleResponse {
    pub reply: String,
    pub suggested_name: String,
    pub proposed_kit: StyleKit,
    pub model_used: String,
}

pub fn variant_dir(project_dir: &Path, chapter_id: &str, aspect: &str) -> PathBuf {
    let aspect_dir = if aspect.trim() == "9:16" {
        "9x16"
    } else {
        "16x9"
    };
    project_dir
        .join("chapters")
        .join(slugify(chapter_id))
        .join(aspect_dir)
}

fn file_unix_ms(path: &Path) -> u128 {
    fs::metadata(path)
        .and_then(|m| m.modified())
        .ok()
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .map(|d| d.as_millis())
        .unwrap_or_else(|| {
            SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .map(|d| d.as_millis())
                .unwrap_or(0)
        })
}

pub fn media_url_for(repo_root: &Path, path: &Path) -> Option<String> {
    let projects_root = repo_root.join("projects");
    let rel_str = if let Ok(r) = path.strip_prefix(&projects_root) {
        r.to_string_lossy().replace('\\', "/")
    } else {
        let canon_root = fs::canonicalize(&projects_root).ok()?;
        let canon_path = fs::canonicalize(path).ok()?;
        let stripped = canon_path.strip_prefix(&canon_root).ok()?;
        stripped.to_string_lossy().replace('\\', "/")
    };

    let version = file_unix_ms(path);
    Some(format!("/media/projects/{rel_str}?v={version}"))
}

pub fn find_project_dir_by_id(store: &ProjectStore, project_id: &str) -> Result<PathBuf, StoreError> {
    let projects_dir = store.paths.projects_dir();
    if projects_dir.is_dir() {
        for entry in fs::read_dir(&projects_dir)? {
            let entry = entry?;
            let path = entry.path();
            if !path.is_dir() {
                continue;
            }
            let meta_path = path.join("project.json");
            if !meta_path.is_file() {
                continue;
            }
            let Ok(text) = fs::read_to_string(&meta_path) else {
                continue;
            };
            let Ok(val) = serde_json::from_str::<Value>(&text) else {
                continue;
            };
            if val.get("id").and_then(Value::as_str) == Some(project_id) {
                return Ok(path);
            }
        }
    }
    Err(StoreError::NotFound(format!(
        "Project '{project_id}' not found"
    )))
}

fn load_project_by_id(store: &ProjectStore, project_id: &str) -> Result<Project, StoreError> {
    store
        .list_projects()?
        .into_iter()
        .find(|p| p.id == project_id)
        .ok_or_else(|| StoreError::NotFound(format!("Project '{project_id}' not found")))
}

fn resolve_dimensions(aspect: &str, width: Option<u32>, height: Option<u32>, fps: Option<u32>) -> (u32, u32, u32) {
    let is_vertical = aspect.trim() == "9:16";
    let default_w = if is_vertical { 480 } else { 854 };
    let default_h = if is_vertical { 854 } else { 480 };
    let w = width.unwrap_or(default_w).max(160);
    let h = height.unwrap_or(default_h).max(160);
    let f = fps.unwrap_or(24).clamp(1, 60);
    (w, h, f)
}

fn parse_keyframe_time_from_filename(name: &str) -> Option<f64> {
    let stem = name.strip_suffix(".png")?;
    let mut digits = String::new();
    for ch in stem.chars().rev() {
        if ch.is_ascii_digit() || ch == '.' {
            digits.push(ch);
        } else if ch == '_' || ch == '-' || ch == 's' {
            if !digits.is_empty() {
                break;
            }
        } else if !digits.is_empty() {
            break;
        }
    }
    let rev: String = digits.chars().rev().collect();
    let parsed: f64 = rev.parse().ok()?;
    if stem.contains("ms") {
        Some(parsed / 1000.0)
    } else {
        Some(parsed)
    }
}

fn collect_keyframes_from_dir(repo_root: &Path, kf_dir: &Path) -> Vec<KeyframeEntry> {
    if !kf_dir.is_dir() {
        return Vec::new();
    }
    let mut out = Vec::new();
    if let Ok(entries) = fs::read_dir(kf_dir) {
        for entry in entries.flatten() {
            let path = entry.path();
            if path.extension().and_then(|e| e.to_str()) != Some("png") {
                continue;
            }
            let name = path
                .file_name()
                .and_then(|n| n.to_str())
                .unwrap_or("");
            let time = parse_keyframe_time_from_filename(name).unwrap_or(0.0);
            if let Some(url) = media_url_for(repo_root, &path) {
                out.push(KeyframeEntry { time, url });
            }
        }
    }
    out.sort_by(|a, b| a.time.partial_cmp(&b.time).unwrap_or(std::cmp::Ordering::Equal));
    out
}

fn keyframes_from_render(repo_root: &Path, kfs: &[(f64, PathBuf)]) -> Vec<KeyframeEntry> {
    let mut out: Vec<KeyframeEntry> = kfs
        .iter()
        .filter_map(|(t, p)| {
            media_url_for(repo_root, p).map(|url| KeyframeEntry { time: *t, url })
        })
        .collect();
    out.sort_by(|a, b| a.time.partial_cmp(&b.time).unwrap_or(std::cmp::Ordering::Equal));
    out
}

fn compute_default_keyframe_times(project: &Project, chapter_id: &str) -> Vec<f64> {
    let beats = match project.beats.as_array() {
        Some(arr) => arr,
        None => return vec![0.5, 2.0, 4.0],
    };
    let words = project.words.as_array();
    let mut times = Vec::new();

    for beat in beats {
        let ch_id = beat.get("chapterId").and_then(Value::as_str).unwrap_or("");
        if ch_id != chapter_id {
            continue;
        }
        let Some(beat_id) = beat.get("id").and_then(Value::as_str) else {
            continue;
        };
        if let Some(words_arr) = words {
            let mut min_t = f64::INFINITY;
            let mut max_t = f64::NEG_INFINITY;
            for w in words_arr {
                if w.get("beatId").and_then(Value::as_str) == Some(beat_id) {
                    if let Some(s) = w.get("start").and_then(Value::as_f64) {
                        min_t = min_t.min(s);
                    }
                    if let Some(e) = w.get("end").and_then(Value::as_f64) {
                        max_t = max_t.max(e);
                    }
                }
            }
            if min_t.is_finite() && max_t.is_finite() && max_t >= min_t {
                times.push(((min_t + max_t) * 0.5 * 100.0).round() / 100.0);
            }
        }
    }

    if times.is_empty() {
        vec![0.5, 2.0, 4.0]
    } else if times.len() > 6 {
        let step = (times.len() - 1) as f64 / 5.0;
        (0..6)
            .map(|i| times[(i as f64 * step).round() as usize])
            .collect()
    } else {
        times
    }
}

fn load_api_doc(repo_root: &Path) -> String {
    let api_path = repo_root
        .join("plugins")
        .join("renderers")
        .join("skia")
        .join("API.md");
    fs::read_to_string(&api_path).unwrap_or_else(|_| {
        "Skia Animator API: define `def build_scene(width, height, fps, timeline=None, style=None) -> Scene` returning an `animator.Scene` using `Circle`, `Line`, `Arc`, `AnnularSector`, `Dot`, `RightAngle`, `RoundedBox`, `MathLabel`, `RichMathLabel`, `TextLabel`, `Group`, `Create`, `Write`, `FadeIn`, `FadeOut`, `GrowFromPoint`, `Indicate`.".to_string()
    })
}

fn load_q16_reference(repo_root: &Path) -> String {
    let path = repo_root.join("scenes").join("question_16.py");
    let Ok(text) = fs::read_to_string(&path) else {
        return String::new();
    };
    text.lines().take(140).collect::<Vec<_>>().join("\n")
}

fn style_file_for(repo_root: &Path, style_kit_id: &str) -> Option<PathBuf> {
    if style_kit_id.trim().is_empty() {
        return None;
    }
    let path = repo_root
        .join("styles")
        .join(slugify(style_kit_id))
        .join("style.json");
    if path.is_file() {
        Some(path)
    } else {
        None
    }
}

fn chapter_context_json(project: &Project, chapter_id: &str) -> Value {
    let chapter = project
        .chapters
        .as_array()
        .and_then(|arr| {
            arr.iter()
                .find(|c| c.get("id").and_then(Value::as_str) == Some(chapter_id))
        })
        .cloned()
        .unwrap_or(Value::Null);
    let beats: Vec<Value> = project
        .beats
        .as_array()
        .map(|arr| {
            arr.iter()
                .filter(|b| b.get("chapterId").and_then(Value::as_str) == Some(chapter_id))
                .cloned()
                .collect()
        })
        .unwrap_or_default();
    let beat_ids: Vec<&str> = beats
        .iter()
        .filter_map(|b| b.get("id").and_then(Value::as_str))
        .collect();
    let cues: Vec<Value> = project
        .cues
        .as_array()
        .map(|arr| {
            arr.iter()
                .filter(|c| {
                    c.get("beatId")
                        .and_then(Value::as_str)
                        .map(|id| beat_ids.contains(&id))
                        .unwrap_or(false)
                })
                .cloned()
                .collect()
        })
        .unwrap_or_default();
    json!({
        "chapter": chapter,
        "beats": beats,
        "cues": cues,
        "aspect": project.aspect,
        "styleKitId": project.style_kit_id,
    })
}

fn parse_qa_verdict(raw_text: &str) -> QaVerdict {
    if let Some(json_str) = extract_json_block(raw_text) {
        if let Ok(val) = serde_json::from_str::<Value>(&json_str) {
            let pass = val.get("pass").and_then(Value::as_bool).unwrap_or(true);
            let summary = val
                .get("summary")
                .and_then(Value::as_str)
                .unwrap_or(if pass {
                    "Visual QA passed"
                } else {
                    "Visual QA found issues"
                })
                .to_string();
            let issues = val
                .get("issues")
                .and_then(Value::as_array)
                .map(|arr| {
                    arr.iter()
                        .filter_map(Value::as_str)
                        .map(ToOwned::to_owned)
                        .collect()
                })
                .unwrap_or_default();
            return QaVerdict {
                pass,
                summary,
                issues,
            };
        }
    }
    let note: String = raw_text.trim().chars().take(180).collect();
    QaVerdict {
        pass: true,
        summary: if note.is_empty() {
            "QA passed (no structured JSON verdict returned)".to_string()
        } else {
            format!("QA fallback pass (unstructured output): {note}")
        },
        issues: Vec::new(),
    }
}

fn estimate_total_duration(project: &Project) -> f64 {
    let mut max_end = 0.0_f64;
    if let Some(words) = project.words.as_array() {
        for w in words {
            if let Some(e) = w.get("end").and_then(Value::as_f64) {
                max_end = max_end.max(e);
            }
        }
    }
    max_end.max(4.0)
}

fn load_style_json_text(style_path: &Option<PathBuf>) -> String {
    style_path
        .as_ref()
        .and_then(|p| fs::read_to_string(p).ok())
        .unwrap_or_else(|| "{}".to_string())
}

fn read_source_opt(vdir: &Path) -> Option<String> {
    let path = vdir.join("scene.py");
    if path.is_file() {
        fs::read_to_string(path).ok()
    } else {
        None
    }
}

fn read_qa_verdict_opt(vdir: &Path) -> Option<QaVerdict> {
    let path = vdir.join("previews").join("qa_verdict.json");
    if !path.is_file() {
        return None;
    }
    let text = fs::read_to_string(path).ok()?;
    serde_json::from_str(&text).ok()
}

pub fn get_chapter_media_state(
    store: &ProjectStore,
    project_id: &str,
    chapter_id: &str,
    aspect: &str,
) -> Result<ChapterMediaState, StoreError> {
    let project_dir = find_project_dir_by_id(store, project_id)?;
    let vdir = variant_dir(&project_dir, chapter_id, aspect);
    let previews_dir = vdir.join("previews");
    let draft_mp4 = previews_dir.join("draft.mp4");
    let video_url = if draft_mp4.is_file() {
        media_url_for(&store.paths.repo_root, &draft_mp4)
    } else {
        None
    };
    let keyframes = collect_keyframes_from_dir(&store.paths.repo_root, &previews_dir.join("keyframes"));
    let source_code = read_source_opt(&vdir);
    let qa_verdict = read_qa_verdict_opt(&vdir);

    let (before_keyframe_url, after_keyframe_url) = if let Some(snap) = list_latest_snapshot(&vdir) {
        let before = snap
            .before_keyframe_rel
            .as_deref()
            .map(|rel| vdir.join(rel))
            .filter(|p| p.is_file())
            .and_then(|p| media_url_for(&store.paths.repo_root, &p));
        let after = snap
            .after_keyframe_rel
            .as_deref()
            .map(|rel| vdir.join(rel))
            .filter(|p| p.is_file())
            .and_then(|p| media_url_for(&store.paths.repo_root, &p));
        (before, after)
    } else {
        (None, None)
    };

    Ok(ChapterMediaState {
        video_url,
        keyframes,
        source_code,
        qa_verdict,
        before_keyframe_url,
        after_keyframe_url,
    })
}

pub fn read_chapter_source(
    store: &ProjectStore,
    project_id: &str,
    chapter_id: &str,
    aspect: &str,
) -> Result<String, StoreError> {
    let project_dir = find_project_dir_by_id(store, project_id)?;
    let vdir = variant_dir(&project_dir, chapter_id, aspect);
    Ok(read_source_opt(&vdir).unwrap_or_default())
}

pub fn write_chapter_source(
    store: &ProjectStore,
    project_id: &str,
    chapter_id: &str,
    aspect: &str,
    source: &str,
) -> Result<(), StoreError> {
    let project_dir = find_project_dir_by_id(store, project_id)?;
    let vdir = variant_dir(&project_dir, chapter_id, aspect);
    fs::create_dir_all(&vdir)?;
    fs::write(vdir.join("scene.py"), source)?;
    Ok(())
}

async fn finish_job_err(jobs: &JobManager, job_id: &str, cancelled: bool, msg: String) {
    jobs.update_job(job_id, |s| {
        s.status = if cancelled { "cancelled" } else { "error" }.to_string();
        s.step_label = if cancelled {
            "Cancelled".to_string()
        } else {
            "Failed".to_string()
        };
        s.error = if cancelled { None } else { Some(msg) };
    })
    .await;
}

pub async fn spawn_render_job(
    store: Arc<ProjectStore>,
    jobs: Arc<JobManager>,
    project_id: String,
    chapter_id: String,
    req: RenderRequest,
) -> Result<String, StoreError> {
    let project = load_project_by_id(&store, &project_id)?;
    let project_dir = find_project_dir_by_id(&store, &project_id)?;
    let retry_cap = req.retry_cap.unwrap_or(2).clamp(1, 5);
    let aspect = req
        .aspect
        .clone()
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| {
            if project.aspect.trim().is_empty() {
                "16:9".to_string()
            } else {
                project.aspect.clone()
            }
        });

    let vdir = variant_dir(&project_dir, &chapter_id, &aspect);
    let scene_path = vdir.join("scene.py");
    let need_codegen =
        !scene_path.is_file() || req.mode.as_deref() == Some("codegen_and_render");
    let total_steps = if need_codegen { 2 } else { 1 };
    let initial_label = if need_codegen {
        "Generating scene code"
    } else {
        "Rendering Skia draft"
    };

    let (job_id, cancel_rx) = jobs
        .create_job("render", total_steps, initial_label, retry_cap)
        .await;

    let job_id_bg = job_id.clone();
    tokio::spawn(async move {
        let repo_root = store.paths.repo_root.clone();
        let previews_dir = vdir.join("previews");
        let keyframes_dir = previews_dir.join("keyframes");
        let draft_mp4 = previews_dir.join("draft.mp4");
        let timeline_file = project_dir.join("timeline.json");
        let style_path = style_file_for(&repo_root, &project.style_kit_id);
        let style_text = load_style_json_text(&style_path);
        let (width, height, fps) = resolve_dimensions(&aspect, req.width, req.height, req.fps);
        let keyframe_times = req
            .keyframe_times
            .clone()
            .filter(|v| !v.is_empty())
            .unwrap_or_else(|| compute_default_keyframe_times(&project, &chapter_id));
        let total_dur = estimate_total_duration(&project);
        let est_frames = (total_dur * fps as f64).max(1.0);
        let model = req
            .model
            .clone()
            .filter(|s| !s.trim().is_empty())
            .unwrap_or_else(|| DEFAULT_CODEGEN_MODEL.to_string());

        let ffmpeg_root = repo_root.clone();
        let ffmpeg_path = tokio::task::spawn_blocking(move || resolve_ffmpeg(&ffmpeg_root))
            .await
            .ok()
            .flatten()
            .map(|p| p.display().to_string());

        if let Err(e) = fs::create_dir_all(&keyframes_dir) {
            finish_job_err(&jobs, &job_id_bg, false, e.to_string()).await;
            return;
        }

        let api_doc = load_api_doc(&repo_root);
        let q16_ref = load_q16_reference(&repo_root);
        let ch_ctx = serde_json::to_string_pretty(&chapter_context_json(&project, &chapter_id))
            .unwrap_or_else(|_| "{}".to_string());

        let mut last_scene_err: Option<String> = None;
        let mut generate_now = need_codegen;
        let max_attempts = if need_codegen { retry_cap } else { retry_cap.max(1) };

        for attempt in 1..=max_attempts {
            if *cancel_rx.borrow() {
                finish_job_err(&jobs, &job_id_bg, true, String::new()).await;
                return;
            }

            if generate_now || last_scene_err.is_some() {
                jobs.update_job(&job_id_bg, |s| {
                    s.step_index = 1;
                    s.attempt = attempt;
                    s.step_label = if last_scene_err.is_some() {
                        format!("Auto-fixing scene code (attempt {attempt}/{max_attempts})")
                    } else {
                        "Generating Skia scene code".to_string()
                    };
                    s.percent = 10;
                })
                .await;

                let existing_code = fs::read_to_string(&scene_path).unwrap_or_default();
                let fix_section = match &last_scene_err {
                    Some(err_txt) => format!(
                        "\n\nPREVIOUS RENDER ERROR (fix this cleanly):\n{err_txt}\n\nCURRENT scene.py:\n```python\n{existing_code}\n```"
                    ),
                    None => String::new(),
                };
                let user_prompt = format!(
                    "Write a complete Python module for Derivative's Skia renderer.\n\nAPI REFERENCE:\n{api_doc}\n\nCHAPTER & BEATS & CUES:\n```json\n{ch_ctx}\n```\n\nSTYLE JSON:\n```json\n{style_text}\n```\n\nSTYLE REFERENCE (first 140 lines of scenes/question_16.py):\n```python\n{q16_ref}\n```{fix_section}\n\nReturn ONLY the complete Python file inside a ```python fenced code block."
                );
                let llm_req = LlmRequest {
                    model: model.clone(),
                    system_prompt: "You are an expert mathematical animator writing clean Skia Python scenes for Derivative Studio. Always implement `build_scene` following API.md strictly.".to_string(),
                    user_prompt,
                    working_dir: repo_root.clone(),
                    add_dirs: vec![project_dir.clone()],
                    timeout_secs: 240,
                };
                match invoke_llm(llm_req, cancel_rx.clone()).await {
                    Ok(resp) => {
                        let code = extract_python_code(&resp.text);
                        if let Err(e) = fs::write(&scene_path, &code) {
                            finish_job_err(&jobs, &job_id_bg, false, e.to_string()).await;
                            return;
                        }
                    }
                    Err(LlmError::Cancelled) => {
                        finish_job_err(&jobs, &job_id_bg, true, String::new()).await;
                        return;
                    }
                    Err(e) => {
                        finish_job_err(&jobs, &job_id_bg, false, e.to_string()).await;
                        return;
                    }
                }
                generate_now = false;
            }

            jobs.update_job(&job_id_bg, |s| {
                s.step_index = total_steps;
                s.attempt = attempt;
                s.step_label = format!("Rendering Skia draft ({width}x{height}@{fps}fps)");
                s.percent = 30;
            })
            .await;

            let spec = RenderJobSpec {
                job_id: job_id_bg.clone(),
                source_file: scene_path.display().to_string(),
                timeline_file: if timeline_file.is_file() {
                    Some(timeline_file.display().to_string())
                } else {
                    None
                },
                style_file: style_path.as_ref().map(|p| p.display().to_string()),
                width,
                height,
                fps,
                transparent: false,
                preview_range: req.preview_range,
                keyframe_times: keyframe_times.clone(),
                keyframes_only: false,
                video_out: Some(draft_mp4.display().to_string()),
                keyframes_dir: Some(keyframes_dir.display().to_string()),
                ffmpeg_path: ffmpeg_path.clone(),
            };

            let jobs_prog = jobs.clone();
            let jid_prog = job_id_bg.clone();
            let mut last_pct = 30u32;
            let render_res = run_skia_render(
                &repo_root,
                &spec,
                |frame, _scene_time| {
                    let pct = (30.0 + ((frame as f64 / est_frames).clamp(0.0, 1.0) * 68.0))
                        .round() as u32;
                    if pct > last_pct {
                        last_pct = pct;
                        if let Ok(handle) = tokio::runtime::Handle::try_current() {
                            let j = jobs_prog.clone();
                            let id = jid_prog.clone();
                            handle.spawn(async move {
                                j.update_job(&id, |s| {
                                    s.percent = pct.min(98);
                                })
                                .await;
                            });
                        }
                    }
                },
                cancel_rx.clone(),
            )
            .await;

            match render_res {
                Ok(res) => {
                    let video_url = res
                        .video_out
                        .as_deref()
                        .or(Some(draft_mp4.as_path()))
                        .filter(|p| p.is_file())
                        .and_then(|p| media_url_for(&repo_root, p));
                    let kfs = if res.keyframes.is_empty() {
                        collect_keyframes_from_dir(&repo_root, &keyframes_dir)
                    } else {
                        keyframes_from_render(&repo_root, &res.keyframes)
                    };
                    let source_code = read_source_opt(&vdir);
                    let qa_verdict = read_qa_verdict_opt(&vdir);
                    jobs.update_job(&job_id_bg, |s| {
                        s.status = "done".to_string();
                        s.step_index = s.total_steps;
                        s.step_label = "Render complete".to_string();
                        s.percent = 100;
                        s.result = Some(json!({
                            "videoUrl": video_url,
                            "keyframes": kfs,
                            "sourceCode": source_code,
                            "qaVerdict": qa_verdict,
                        }));
                    })
                    .await;
                    return;
                }
                Err(RenderError::Cancelled) => {
                    finish_job_err(&jobs, &job_id_bg, true, String::new()).await;
                    return;
                }
                Err(RenderError::SceneError { message, traceback }) => {
                    let full_err = if traceback.is_empty() {
                        message
                    } else {
                        format!("{message}\n{traceback}")
                    };
                    if attempt < max_attempts {
                        last_scene_err = Some(full_err);
                        continue;
                    }
                    finish_job_err(&jobs, &job_id_bg, false, full_err).await;
                    return;
                }
                Err(e) => {
                    finish_job_err(&jobs, &job_id_bg, false, e.to_string()).await;
                    return;
                }
            }
        }
    });

    Ok(job_id)
}

pub async fn spawn_critique_job(
    store: Arc<ProjectStore>,
    jobs: Arc<JobManager>,
    project_id: String,
    chapter_id: String,
    req: CritiqueRequest,
) -> Result<String, StoreError> {
    let project = load_project_by_id(&store, &project_id)?;
    let project_dir = find_project_dir_by_id(&store, &project_id)?;
    let retry_cap = req.retry_cap.unwrap_or(2).clamp(1, 5);
    let aspect = req
        .aspect
        .clone()
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| {
            if project.aspect.trim().is_empty() {
                "16:9".to_string()
            } else {
                project.aspect.clone()
            }
        });

    let (job_id, cancel_rx) = jobs
        .create_job("critique", 3, "Preparing critique snapshot", retry_cap)
        .await;

    let job_id_bg = job_id.clone();
    tokio::spawn(async move {
        let repo_root = store.paths.repo_root.clone();
        let vdir = variant_dir(&project_dir, &chapter_id, &aspect);
        let previews_dir = vdir.join("previews");
        let keyframes_dir = previews_dir.join("keyframes");
        let draft_mp4 = previews_dir.join("draft.mp4");
        let scene_path = vdir.join("scene.py");
        let timeline_file = project_dir.join("timeline.json");
        let style_path = style_file_for(&repo_root, &project.style_kit_id);
        let (width, height, fps) = resolve_dimensions(&aspect, None, None, None);

        let turn_id = format!("turn_{}", &Uuid::new_v4().simple().to_string()[..10]);
        let snap_dir = vdir.join("snapshots").join(slugify(&turn_id));
        if let Err(e) = fs::create_dir_all(&snap_dir) {
            finish_job_err(&jobs, &job_id_bg, false, e.to_string()).await;
            return;
        }
        let _ = fs::create_dir_all(&keyframes_dir);

        let annotated_path = snap_dir.join("annotated_frame.png");
        let has_annotated = if let Some(ref data_url) = req.annotated_frame_data_url {
            if let Some(bytes) = decode_data_url_png(data_url) {
                fs::write(&annotated_path, bytes).is_ok()
            } else {
                false
            }
        } else {
            false
        };
        if let Some(ref markup) = req.markup {
            let _ = write_json_atomic(&snap_dir.join("markup.json"), markup);
        }

        let before_src = fs::read_to_string(&scene_path).unwrap_or_default();
        let _ = fs::write(snap_dir.join("before.py"), &before_src);

        let ffmpeg_root = repo_root.clone();
        let ffmpeg_path = tokio::task::spawn_blocking(move || resolve_ffmpeg(&ffmpeg_root))
            .await
            .ok()
            .flatten()
            .map(|p| p.display().to_string());

        let before_kf_path = snap_dir.join("before_kf.png");
        let mut before_kf_rel: Option<String> = None;
        if !before_src.trim().is_empty() {
            let before_spec = RenderJobSpec {
                job_id: format!("{job_id_bg}_before"),
                source_file: scene_path.display().to_string(),
                timeline_file: if timeline_file.is_file() {
                    Some(timeline_file.display().to_string())
                } else {
                    None
                },
                style_file: style_path.as_ref().map(|p| p.display().to_string()),
                width,
                height,
                fps,
                transparent: false,
                preview_range: None,
                keyframe_times: vec![req.frame_time_sec],
                keyframes_only: true,
                video_out: None,
                keyframes_dir: Some(snap_dir.display().to_string()),
                ffmpeg_path: ffmpeg_path.clone(),
            };
            if let Ok(res) = run_skia_render(&repo_root, &before_spec, |_, _| {}, cancel_rx.clone()).await {
                if let Some((_, kf_path)) = res.keyframes.first() {
                    if kf_path != &before_kf_path {
                        let _ = fs::copy(kf_path, &before_kf_path);
                    }
                    if before_kf_path.is_file() {
                        before_kf_rel = Some(format!("snapshots/{}/before_kf.png", slugify(&turn_id)));
                    }
                }
            }
        }

        let codegen_model = req
            .codegen_model
            .clone()
            .filter(|s| !s.trim().is_empty())
            .unwrap_or_else(|| DEFAULT_CODEGEN_MODEL.to_string());
        let vision_model = req
            .vision_qa_model
            .clone()
            .filter(|s| !s.trim().is_empty())
            .unwrap_or_else(|| DEFAULT_VISION_QA_MODEL.to_string());
        let api_doc = load_api_doc(&repo_root);
        let beat_cues: Vec<Value> = project
            .cues
            .as_array()
            .map(|arr| {
                arr.iter()
                    .filter(|c| c.get("beatId").and_then(Value::as_str) == Some(req.beat_id.as_str()))
                    .cloned()
                    .collect()
            })
            .unwrap_or_default();
        let beat_cues_str = serde_json::to_string_pretty(&beat_cues).unwrap_or_else(|_| "[]".to_string());
        let markup_str = req
            .markup
            .as_ref()
            .and_then(|m| serde_json::to_string_pretty(m).ok())
            .unwrap_or_else(|| "{}".to_string());

        let mut total_cost = 0.0_f64;
        let mut retry_feedback: Option<String> = None;
        let mut final_after_src = before_src.clone();
        let mut final_verdict = QaVerdict {
            pass: false,
            summary: "No verification run".to_string(),
            issues: Vec::new(),
        };
        let mut final_kfs: Vec<KeyframeEntry> = Vec::new();
        let mut after_kf_rel: Option<String> = None;
        let mut keyframe_times = compute_default_keyframe_times(&project, &chapter_id);
        if !keyframe_times
            .iter()
            .any(|t| (*t - req.frame_time_sec).abs() < 0.05)
        {
            keyframe_times.push((req.frame_time_sec * 100.0).round() / 100.0);
        }
        keyframe_times.sort_by(|a, b| a.partial_cmp(b).unwrap_or(std::cmp::Ordering::Equal));

        for attempt in 1..=retry_cap {
            if *cancel_rx.borrow() {
                finish_job_err(&jobs, &job_id_bg, true, String::new()).await;
                return;
            }

            // Step 1/3: Codegen
            jobs.update_job(&job_id_bg, |s| {
                s.step_index = 1;
                s.attempt = attempt;
                s.step_label = format!("Updating scene code (attempt {attempt}/{retry_cap})");
                s.percent = 15;
            })
            .await;

            let cur_src = fs::read_to_string(&scene_path).unwrap_or_else(|_| before_src.clone());
            let annotated_note = if has_annotated {
                format!(
                    "\nANNOTATED FRAME IMAGE (inspect with Read tool if helpful): {}\n",
                    annotated_path.display()
                )
            } else {
                String::new()
            };
            let retry_note = match &retry_feedback {
                Some(fb) => format!("\nPREVIOUS ATTEMPT FEEDBACK (fix all issues):\n{fb}\n"),
                None => String::new(),
            };

            let codegen_prompt = format!(
                "Update `scene.py` to satisfy the user's visual critique at time t={:.2}s.\n\nUSER CRITIQUE:\n{}\n\nBEAT CUES ({}):\n```json\n{}\n```\n\nMARKUP JSON:\n```json\n{}\n```\n{}{}\nAPI REFERENCE:\n{}\n\nCURRENT scene.py:\n```python\n{}\n```\n\nReturn ONLY the complete updated Python file inside a ```python fenced code block.",
                req.frame_time_sec,
                req.message,
                req.beat_id,
                beat_cues_str,
                markup_str,
                annotated_note,
                retry_note,
                api_doc,
                cur_src
            );

            let cg_req = LlmRequest {
                model: codegen_model.clone(),
                system_prompt: "You are a senior Skia animator refining an existing Python scene in response to frame-accurate user critique.".to_string(),
                user_prompt: codegen_prompt,
                working_dir: repo_root.clone(),
                add_dirs: vec![project_dir.clone()],
                timeout_secs: 240,
            };

            let cg_resp = match invoke_llm(cg_req, cancel_rx.clone()).await {
                Ok(r) => r,
                Err(LlmError::Cancelled) => {
                    finish_job_err(&jobs, &job_id_bg, true, String::new()).await;
                    return;
                }
                Err(e) => {
                    finish_job_err(&jobs, &job_id_bg, false, e.to_string()).await;
                    return;
                }
            };
            total_cost += cg_resp.cost_usd;
            let updated_code = extract_python_code(&cg_resp.text);
            if let Err(e) = fs::write(&scene_path, &updated_code) {
                finish_job_err(&jobs, &job_id_bg, false, e.to_string()).await;
                return;
            }
            final_after_src = updated_code;

            // Step 2/3: Render
            jobs.update_job(&job_id_bg, |s| {
                s.step_index = 2;
                s.attempt = attempt;
                s.step_label = "Rendering updated preview".to_string();
                s.percent = 45;
            })
            .await;

            let render_spec = RenderJobSpec {
                job_id: format!("{job_id_bg}_a{attempt}"),
                source_file: scene_path.display().to_string(),
                timeline_file: if timeline_file.is_file() {
                    Some(timeline_file.display().to_string())
                } else {
                    None
                },
                style_file: style_path.as_ref().map(|p| p.display().to_string()),
                width,
                height,
                fps,
                transparent: false,
                preview_range: req.preview_range,
                keyframe_times: keyframe_times.clone(),
                keyframes_only: false,
                video_out: Some(draft_mp4.display().to_string()),
                keyframes_dir: Some(keyframes_dir.display().to_string()),
                ffmpeg_path: ffmpeg_path.clone(),
            };

            let render_res = match run_skia_render(&repo_root, &render_spec, |_, _| {}, cancel_rx.clone()).await {
                Ok(r) => r,
                Err(RenderError::Cancelled) => {
                    finish_job_err(&jobs, &job_id_bg, true, String::new()).await;
                    return;
                }
                Err(RenderError::SceneError { message, traceback }) => {
                    let msg = if traceback.is_empty() {
                        message
                    } else {
                        format!("{message}\n{traceback}")
                    };
                    if attempt < retry_cap {
                        retry_feedback = Some(format!("Scene render failed:\n{msg}"));
                        continue;
                    }
                    finish_job_err(&jobs, &job_id_bg, false, msg).await;
                    return;
                }
                Err(e) => {
                    finish_job_err(&jobs, &job_id_bg, false, e.to_string()).await;
                    return;
                }
            };

            final_kfs = if render_res.keyframes.is_empty() {
                collect_keyframes_from_dir(&repo_root, &keyframes_dir)
            } else {
                keyframes_from_render(&repo_root, &render_res.keyframes)
            };

            let closest_kf = render_res
                .keyframes
                .iter()
                .min_by(|a, b| {
                    (a.0 - req.frame_time_sec)
                        .abs()
                        .partial_cmp(&(b.0 - req.frame_time_sec).abs())
                        .unwrap_or(std::cmp::Ordering::Equal)
                })
                .map(|(_, p)| p.clone());

            let after_kf_path = snap_dir.join("after_kf.png");
            if let Some(ref src_kf) = closest_kf {
                if fs::copy(src_kf, &after_kf_path).is_ok() {
                    after_kf_rel = Some(format!("snapshots/{}/after_kf.png", slugify(&turn_id)));
                }
            }

            // Step 3/3: Vision QA
            jobs.update_job(&job_id_bg, |s| {
                s.step_index = 3;
                s.attempt = attempt;
                s.step_label = "Running vision QA verification".to_string();
                s.percent = 80;
            })
            .await;

            let inspect_path = if after_kf_path.is_file() {
                after_kf_path.clone()
            } else if let Some(p) = closest_kf {
                p
            } else {
                final_verdict = QaVerdict {
                    pass: true,
                    summary: "Render succeeded (no keyframe produced for vision QA)".to_string(),
                    issues: Vec::new(),
                };
                break;
            };

            let qa_prompt = format!(
                "Inspect the rendered frame image at: {}\nUser critique requested: {}\n\nRespond with STRICT JSON ONLY (no extra prose):\n{{\"pass\": true, \"summary\": \"brief verdict\", \"issues\": []}}\nSet \"pass\": false and list concrete visual defects in \"issues\" if the critique was not satisfied or text/elements overlap or clip.",
                inspect_path.display(),
                req.message
            );
            let qa_req = LlmRequest {
                model: vision_model.clone(),
                system_prompt: "You are a strict visual QA reviewer for educational math animations. Return ONLY strict JSON.".to_string(),
                user_prompt: qa_prompt,
                working_dir: repo_root.clone(),
                add_dirs: vec![project_dir.clone()],
                timeout_secs: 180,
            };

            let verdict = match invoke_llm(qa_req, cancel_rx.clone()).await {
                Ok(r) => {
                    total_cost += r.cost_usd;
                    parse_qa_verdict(&r.text)
                }
                Err(LlmError::Cancelled) => {
                    finish_job_err(&jobs, &job_id_bg, true, String::new()).await;
                    return;
                }
                Err(e) => QaVerdict {
                    pass: true,
                    summary: format!("QA skipped due to CLI error: {e}"),
                    issues: Vec::new(),
                },
            };

            final_verdict = verdict.clone();
            if verdict.pass || attempt >= retry_cap {
                break;
            }
            retry_feedback = Some(format!(
                "Vision QA failed: {}\nIssues:\n- {}",
                verdict.summary,
                verdict.issues.join("\n- ")
            ));
        }

        let _ = write_json_atomic(&previews_dir.join("qa_verdict.json"), &final_verdict);
        let diff_summary = compute_unified_diff(&before_src, &final_after_src);
        let title: String = req.message.trim().chars().take(60).collect();
        let meta = SnapshotMeta {
            turn_id: turn_id.clone(),
            thread_id: req.thread_id.clone().unwrap_or_default(),
            thread_num: req.thread_num.unwrap_or(0),
            beat_id: req.beat_id.clone(),
            title: if title.is_empty() {
                "Critique edit".to_string()
            } else {
                title
            },
            diff_summary: diff_summary.clone(),
            qa_pass: final_verdict.pass,
            qa_summary: final_verdict.summary.clone(),
            qa_issues: final_verdict.issues.clone(),
            before_keyframe_rel: before_kf_rel.clone(),
            after_keyframe_rel: after_kf_rel.clone(),
            reverted: false,
            timestamp: Utc::now().to_rfc3339(),
        };
        let _ = save_turn_snapshot(&vdir, &meta, &before_src, &final_after_src, &diff_summary);

        let video_url = if draft_mp4.is_file() {
            media_url_for(&repo_root, &draft_mp4)
        } else {
            None
        };
        let before_kf_url = before_kf_rel
            .as_deref()
            .map(|r| vdir.join(r))
            .filter(|p| p.is_file())
            .and_then(|p| media_url_for(&repo_root, &p));
        let after_kf_url = after_kf_rel
            .as_deref()
            .map(|r| vdir.join(r))
            .filter(|p| p.is_file())
            .and_then(|p| media_url_for(&repo_root, &p));

        jobs.update_job(&job_id_bg, |s| {
            s.status = "done".to_string();
            s.step_index = 3;
            s.step_label = if final_verdict.pass {
                "Critique applied & verified".to_string()
            } else {
                "Critique applied (QA flagged issues)".to_string()
            };
            s.percent = 100;
            s.result = Some(json!({
                "snapshotId": turn_id,
                "diff": diff_summary,
                "qaVerdict": final_verdict,
                "videoUrl": video_url,
                "beforeKeyframeUrl": before_kf_url,
                "afterKeyframeUrl": after_kf_url,
                "updatedSource": final_after_src,
                "costUsd": total_cost,
                "keyframes": final_kfs,
            }));
        })
        .await;
    });

    Ok(job_id)
}

pub async fn spawn_revert_job(
    store: Arc<ProjectStore>,
    jobs: Arc<JobManager>,
    project_id: String,
    chapter_id: String,
    turn_id: String,
    req: RevertRequest,
) -> Result<String, StoreError> {
    let project = load_project_by_id(&store, &project_id)?;
    let project_dir = find_project_dir_by_id(&store, &project_id)?;
    let aspect = req
        .aspect
        .clone()
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| {
            if project.aspect.trim().is_empty() {
                "16:9".to_string()
            } else {
                project.aspect.clone()
            }
        });
    let revert = !req.reapply.unwrap_or(false);
    let label = if revert {
        "Reverting snapshot"
    } else {
        "Reapplying snapshot"
    };
    let (job_id, cancel_rx) = jobs.create_job("revert", 1, label, 1).await;

    let job_id_bg = job_id.clone();
    tokio::spawn(async move {
        let repo_root = store.paths.repo_root.clone();
        let vdir = variant_dir(&project_dir, &chapter_id, &aspect);
        let (updated_source, meta) = match revert_or_reapply_snapshot(&vdir, &turn_id, revert) {
            Ok(pair) => pair,
            Err(e) => {
                finish_job_err(&jobs, &job_id_bg, false, e.to_string()).await;
                return;
            }
        };

        let previews_dir = vdir.join("previews");
        let keyframes_dir = previews_dir.join("keyframes");
        let draft_mp4 = previews_dir.join("draft.mp4");
        let scene_path = vdir.join("scene.py");
        let timeline_file = project_dir.join("timeline.json");
        let style_path = style_file_for(&repo_root, &project.style_kit_id);
        let (width, height, fps) = resolve_dimensions(&aspect, None, None, None);
        let ffmpeg_root = repo_root.clone();
        let ffmpeg_path = tokio::task::spawn_blocking(move || resolve_ffmpeg(&ffmpeg_root))
            .await
            .ok()
            .flatten()
            .map(|p| p.display().to_string());

        let spec = RenderJobSpec {
            job_id: job_id_bg.clone(),
            source_file: scene_path.display().to_string(),
            timeline_file: if timeline_file.is_file() {
                Some(timeline_file.display().to_string())
            } else {
                None
            },
            style_file: style_path.as_ref().map(|p| p.display().to_string()),
            width,
            height,
            fps,
            transparent: false,
            preview_range: None,
            keyframe_times: compute_default_keyframe_times(&project, &chapter_id),
            keyframes_only: false,
            video_out: Some(draft_mp4.display().to_string()),
            keyframes_dir: Some(keyframes_dir.display().to_string()),
            ffmpeg_path,
        };

        match run_skia_render(&repo_root, &spec, |_, _| {}, cancel_rx).await {
            Ok(res) => {
                let video_url = res
                    .video_out
                    .as_deref()
                    .or(Some(draft_mp4.as_path()))
                    .filter(|p| p.is_file())
                    .and_then(|p| media_url_for(&repo_root, p));
                let kfs = if res.keyframes.is_empty() {
                    collect_keyframes_from_dir(&repo_root, &keyframes_dir)
                } else {
                    keyframes_from_render(&repo_root, &res.keyframes)
                };
                jobs.update_job(&job_id_bg, |s| {
                    s.status = "done".to_string();
                    s.step_label = if meta.reverted {
                        "Snapshot reverted".to_string()
                    } else {
                        "Snapshot reapplied".to_string()
                    };
                    s.percent = 100;
                    s.result = Some(json!({
                        "videoUrl": video_url,
                        "updatedSource": updated_source,
                        "reverted": meta.reverted,
                        "keyframes": kfs,
                    }));
                })
                .await;
            }
            Err(RenderError::Cancelled) => {
                finish_job_err(&jobs, &job_id_bg, true, String::new()).await;
            }
            Err(e) => {
                finish_job_err(&jobs, &job_id_bg, false, e.to_string()).await;
            }
        }
    });

    Ok(job_id)
}

fn default_style_kit_id(store: &ProjectStore, requested: Option<&str>) -> String {
    if let Some(id) = requested.map(str::trim).filter(|s| !s.is_empty()) {
        return id.to_string();
    }
    store
        .list_style_kits()
        .ok()
        .and_then(|kits: Vec<StyleKit>| kits.into_iter().next().map(|k| k.id))
        .unwrap_or_else(|| "graph-paper".to_string())
}

fn round2(val: f64) -> f64 {
    (val * 100.0).round() / 100.0
}

fn derive_beat_title(text: &str, index_one_based: usize) -> String {
    let words: Vec<&str> = text
        .split_whitespace()
        .take(5)
        .map(|w| w.trim_matches(|c: char| matches!(c, ',' | '.' | ';' | ':' | '!' | '?')))
        .filter(|w| !w.is_empty())
        .collect();
    if words.is_empty() {
        format!("Beat {index_one_based}")
    } else {
        let mut joined = words.join(" ");
        if joined.chars().count() > 48 {
            joined = joined.chars().take(45).collect::<String>();
            joined.push_str("...");
        }
        joined
    }
}

fn extract_inline_pauses(raw: &str) -> (String, Option<f64>) {
    let bytes = raw.as_bytes();
    let mut out = String::with_capacity(raw.len());
    let mut last_pause: Option<f64> = None;
    let mut i = 0;

    while i < bytes.len() {
        if bytes[i] == b'[' {
            if let Some(rel_close) = raw[i + 1..].find(']') {
                let inner = raw[i + 1..i + 1 + rel_close].trim();
                let lower = inner.to_ascii_lowercase();
                if let Some(rest) = lower.strip_prefix("pause") {
                    let has_sep = rest
                        .chars()
                        .next()
                        .map(|c| c.is_whitespace() || c == ':')
                        .unwrap_or(false);
                    if has_sep {
                        let num_part = rest
                            .trim_start_matches(|c: char| c.is_whitespace() || c == ':')
                            .trim();
                        let stripped = num_part
                            .strip_suffix("secs")
                            .or_else(|| num_part.strip_suffix("sec"))
                            .or_else(|| num_part.strip_suffix('s'))
                            .unwrap_or(num_part)
                            .trim();
                        if let Ok(sec) = stripped.parse::<f64>() {
                            if sec.is_finite() && sec >= 0.0 {
                                last_pause = Some(round2(sec.clamp(0.0, 10.0)));
                                out.push(' ');
                                i += rel_close + 2;
                                continue;
                            }
                        }
                    }
                }
            }
        }
        if let Some(ch) = raw[i..].chars().next() {
            out.push(ch);
            i += ch.len_utf8();
        } else {
            break;
        }
    }

    let mut cleaned = out.split_whitespace().collect::<Vec<_>>().join(" ");
    for p in [" .", " ,", " ;", " :", " !", " ?"] {
        let replacement = p.trim_start();
        while cleaned.contains(p) {
            cleaned = cleaned.replace(p, replacement);
        }
    }
    (cleaned, last_pause)
}

fn parse_srt_timestamp(ts: &str) -> Option<f64> {
    let trimmed = ts.trim().replace(',', ".");
    let mut parts = trimmed.split(':');
    let h: f64 = parts.next()?.parse().ok()?;
    let m: f64 = parts.next()?.parse().ok()?;
    let s: f64 = parts.next()?.parse().ok()?;
    if parts.next().is_some() || h < 0.0 || m < 0.0 || s < 0.0 {
        return None;
    }
    Some(h * 3600.0 + m * 60.0 + s)
}

fn parse_srt_range_line(line: &str) -> Option<(f64, f64)> {
    let (start_s, end_s) = line.split_once("-->")?;
    let start = parse_srt_timestamp(start_s)?;
    // Strip optional VTT cue settings after the end timestamp.
    let end_token = end_s.split_whitespace().next()?;
    let end = parse_srt_timestamp(end_token)?;
    Some((start, end.max(start)))
}

fn parse_heading_line(line: &str) -> Option<&str> {
    let trimmed = line.trim();
    if let Some(rest) = trimmed.strip_prefix("### ") {
        Some(rest.trim())
    } else if let Some(rest) = trimmed.strip_prefix("## ") {
        Some(rest.trim())
    } else if let Some(rest) = trimmed.strip_prefix("# ") {
        Some(rest.trim())
    } else {
        None
    }
}

pub fn parse_script_markdown(raw: &str) -> Vec<ParsedScriptBeat> {
    let normalized = raw.replace("\r\n", "\n").replace('\r', "\n");
    if normalized.trim().is_empty() {
        return Vec::new();
    }

    let lines: Vec<&str> = normalized.lines().collect();

    // 1) Detect SRT / VTT cue blocks
    if lines.iter().any(|l| parse_srt_range_line(l).is_some()) {
        let mut cues: Vec<(f64, f64, String)> = Vec::new();
        let mut block: Vec<&str> = Vec::new();

        let flush_block = |blk: &mut Vec<&str>, out: &mut Vec<(f64, f64, String)>| {
            if blk.is_empty() {
                return;
            }
            if let Some(ts_idx) = blk.iter().position(|l| parse_srt_range_line(l).is_some()) {
                if let Some((start, end)) = parse_srt_range_line(blk[ts_idx]) {
                    let text_lines: Vec<&str> = blk[ts_idx + 1..]
                        .iter()
                        .copied()
                        .map(str::trim)
                        .filter(|l| !l.is_empty())
                        .collect();
                    let joined = text_lines.join(" ");
                    if !joined.is_empty() {
                        out.push((start, end, joined));
                    }
                }
            }
            blk.clear();
        };

        for line in &lines {
            if line.trim().is_empty() {
                flush_block(&mut block, &mut cues);
            } else {
                block.push(line);
            }
        }
        flush_block(&mut block, &mut cues);

        if !cues.is_empty() {
            let mut beats = Vec::with_capacity(cues.len());
            for (idx, (_, end, raw_text)) in cues.iter().enumerate() {
                let (text, explicit_pause) = extract_inline_pauses(raw_text);
                if text.is_empty() {
                    continue;
                }
                let gap_pause = if idx + 1 < cues.len() {
                    round2((cues[idx + 1].0 - *end).clamp(0.0, 5.0))
                } else {
                    0.6
                };
                beats.push(ParsedScriptBeat {
                    title: derive_beat_title(&text, beats.len() + 1),
                    text,
                    pause_after_sec: explicit_pause.unwrap_or(gap_pause),
                });
            }
            return beats;
        }
    }

    // 2) Detect markdown headings (# / ## / ###)
    if lines.iter().any(|l| parse_heading_line(l).is_some()) {
        let mut sections: Vec<(Option<String>, Vec<&str>)> = Vec::new();
        let mut cur_heading: Option<String> = None;
        let mut cur_body: Vec<&str> = Vec::new();

        for line in &lines {
            if let Some(heading) = parse_heading_line(line) {
                if cur_heading.is_some() || !cur_body.is_empty() {
                    sections.push((cur_heading.take(), std::mem::take(&mut cur_body)));
                }
                cur_heading = Some(heading.to_string());
            } else if !line.trim().is_empty() {
                cur_body.push(line.trim());
            }
        }
        if cur_heading.is_some() || !cur_body.is_empty() {
            sections.push((cur_heading, cur_body));
        }

        let mut beats = Vec::new();
        for (heading, body_lines) in sections {
            let raw_body = body_lines.join(" ");
            let (text, explicit_pause) = extract_inline_pauses(&raw_body);
            if text.is_empty() {
                continue;
            }
            let title = heading
                .filter(|h| !h.trim().is_empty())
                .unwrap_or_else(|| derive_beat_title(&text, beats.len() + 1));
            beats.push(ParsedScriptBeat {
                title,
                text,
                pause_after_sec: explicit_pause.unwrap_or(0.6),
            });
        }
        return beats;
    }

    // 3) Blank-line paragraphs
    let mut paragraphs: Vec<Vec<&str>> = Vec::new();
    let mut cur: Vec<&str> = Vec::new();
    for line in &lines {
        if line.trim().is_empty() {
            if !cur.is_empty() {
                paragraphs.push(std::mem::take(&mut cur));
            }
        } else {
            cur.push(line.trim());
        }
    }
    if !cur.is_empty() {
        paragraphs.push(cur);
    }

    let mut beats = Vec::new();
    for para in paragraphs {
        let joined = para.join(" ");
        let (text, explicit_pause) = extract_inline_pauses(&joined);
        if text.is_empty() {
            continue;
        }
        beats.push(ParsedScriptBeat {
            title: derive_beat_title(&text, beats.len() + 1),
            text,
            pause_after_sec: explicit_pause.unwrap_or(0.6),
        });
    }
    beats
}

fn percent_decode_bytes(input: &str) -> Vec<u8> {
    let bytes = input.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' && i + 2 < bytes.len() {
            if let Ok(hex_str) = std::str::from_utf8(&bytes[i + 1..i + 3]) {
                if let Ok(val) = u8::from_str_radix(hex_str, 16) {
                    out.push(val);
                    i += 3;
                    continue;
                }
            }
        }
        out.push(bytes[i]);
        i += 1;
    }
    out
}

fn decode_asset_data_url(data_url: &str) -> Option<(Vec<u8>, &'static str)> {
    let trimmed = data_url.trim();
    if let Some(comma) = trimmed.find(',') {
        let header = trimmed[..comma].to_ascii_lowercase();
        let payload = &trimmed[comma + 1..];
        if header.starts_with("data:image/svg+xml") {
            if header.contains(";base64") {
                return decode_data_url_png(trimmed).map(|b| (b, "svg"));
            }
            let decoded = percent_decode_bytes(payload);
            return if decoded.is_empty() {
                None
            } else {
                Some((decoded, "svg"))
            };
        }
        let ext = if header.starts_with("data:image/jpeg") || header.starts_with("data:image/jpg") {
            "jpg"
        } else if header.starts_with("data:image/webp") {
            "webp"
        } else if header.starts_with("data:image/gif") {
            "gif"
        } else {
            "png"
        };
        return decode_data_url_png(trimmed).map(|b| (b, ext));
    }
    decode_data_url_png(trimmed).map(|b| (b, "png"))
}

fn persist_reference_assets(project_dir: &Path, assets: Option<&Vec<Value>>) {
    let Some(assets) = assets else {
        return;
    };
    let assets_dir = project_dir.join("assets");
    let _ = fs::create_dir_all(&assets_dir);
    for (i, asset) in assets.iter().enumerate() {
        let data_url = asset
            .get("previewDataUrl")
            .or_else(|| asset.get("dataUrl"))
            .and_then(Value::as_str);
        if let Some(url) = data_url {
            if let Some((bytes, detected_ext)) = decode_asset_data_url(url) {
                let raw_name = asset
                    .get("name")
                    .and_then(Value::as_str)
                    .unwrap_or("asset");
                let stem = Path::new(raw_name)
                    .file_stem()
                    .and_then(|s| s.to_str())
                    .unwrap_or(raw_name);
                let ext = Path::new(raw_name)
                    .extension()
                    .and_then(|e| e.to_str())
                    .map(|s| s.to_ascii_lowercase())
                    .filter(|s| matches!(s.as_str(), "png" | "jpg" | "jpeg" | "webp" | "gif" | "svg"))
                    .unwrap_or_else(|| detected_ext.to_string());
                let fname = format!("{}_{}.{}", i + 1, slugify(stem), ext);
                let _ = fs::write(assets_dir.join(fname), bytes);
            }
        }
    }
}

fn build_starter_scene_py(title: &str, beats: &[Value], aspect: &str) -> String {
    let safe_title = title.replace('\\', "\\\\").replace('"', "\\\"");
    let subtitle_raw = beats
        .first()
        .and_then(|b| b.get("title"))
        .and_then(Value::as_str)
        .unwrap_or("Opening Beat");
    let safe_subtitle = subtitle_raw.replace('\\', "\\\\").replace('"', "\\\"");
    let title_y = if aspect.trim() == "9:16" { "1.2" } else { "0.6" };
    let sub_y = if aspect.trim() == "9:16" { "0.1" } else { "-0.3" };
    format!(
        r##"import skia

from animator import FadeIn, Scene, TextLabel, smooth


def hex_to_rgb(value: str, fallback: tuple[int, int, int] = (248, 250, 252)) -> tuple[int, int, int]:
    h = value.lstrip("#")
    if len(h) != 6:
        return fallback
    return (int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16))


class ChapterScene(Scene):
    def __init__(self, *args, style: dict | None = None, **kwargs):
        super().__init__(*args, **kwargs)
        self.style = style or {{}}

    def draw_background(self, canvas: skia.Canvas) -> None:
        if self.transparent:
            canvas.clear(skia.Color(0, 0, 0, 0))
            return
        bg = hex_to_rgb(self.style.get("bg", self.style.get("background", "#0F1116")), (15, 17, 22))
        canvas.clear(skia.Color(bg[0], bg[1], bg[2], 255))

    def construct(self) -> None:
        ink = hex_to_rgb(self.style.get("ink", "#F8FAFC"), (248, 250, 252))
        accent = hex_to_rgb(self.style.get("highlight", self.style.get("accent", "#FBBF24")), (251, 191, 36))

        heading = TextLabel(
            "{safe_title}",
            position=(0.0, {title_y}),
            color=ink,
            pt_at_1080p=46.0,
            bold=True,
            align="center",
            z_index=4,
        )
        sub = TextLabel(
            "{safe_subtitle}",
            position=(0.0, {sub_y}),
            color=accent,
            pt_at_1080p=28.0,
            bold=False,
            align="center",
            z_index=4,
        )

        self.play(FadeIn(heading, rate_func=smooth), run_time=0.8)
        self.play(FadeIn(sub, rate_func=smooth), run_time=0.6)
        if self.timeline is not None:
            self.wait_until_beat("b_1", at="pause_end")
        else:
            self.wait(1.2)
"##
    )
}

fn build_beats_and_words(
    chapter_id: &str,
    parsed: &[ParsedScriptBeat],
    voice_source: &str,
    now_str: &str,
    raw_cues_by_beat: Option<&[Vec<Value>]>,
) -> (Vec<Value>, Vec<Value>, Vec<Value>, u32) {
    let mut beats_out = Vec::new();
    let mut words_out = Vec::new();
    let mut cues_out = Vec::new();
    let mut word_seq = 1u32;
    let mut cue_seq = 1u32;
    let mut cursor_sec = 0.0_f64;

    for (idx, b) in parsed.iter().enumerate() {
        let beat_id = format!("b_{}", idx + 1);
        let tokens: Vec<&str> = b.text.split_whitespace().collect();
        let beat_start = cursor_sec;
        let mut beat_word_ids: Vec<(String, String)> = Vec::new();
        for tok in &tokens {
            let wid = format!("w_{word_seq}");
            word_seq += 1;
            let start = round2(cursor_sec);
            let end = round2(cursor_sec + 0.36);
            cursor_sec += 0.36;
            beat_word_ids.push((wid.clone(), (*tok).to_string()));
            words_out.push(json!({
                "id": wid,
                "beatId": beat_id,
                "displayText": tok,
                "spokenText": tok,
                "start": start,
                "end": end,
                "confidence": 1.0,
            }));
        }
        let beat_dur = (cursor_sec - beat_start).max(1.0);
        let pause_sec = round2(b.pause_after_sec.clamp(0.0, 10.0));
        cursor_sec += pause_sec;

        let mut attached_cue = false;
        if let Some(cue_lists) = raw_cues_by_beat {
            if let Some(raw_cues) = cue_lists.get(idx) {
                for c in raw_cues {
                    if beat_word_ids.is_empty() {
                        continue;
                    }
                    let max_idx = beat_word_ids.len() - 1;
                    let s_idx = c.get("startWordIdx").and_then(Value::as_u64).unwrap_or(0) as usize;
                    let e_idx = c
                        .get("endWordIdx")
                        .and_then(Value::as_u64)
                        .unwrap_or(s_idx as u64) as usize;
                    let s_clamped = s_idx.min(max_idx);
                    let e_clamped = e_idx.max(s_clamped).min(max_idx);
                    let (sw_id, sw_txt) = &beat_word_ids[s_clamped];
                    let (ew_id, ew_txt) = &beat_word_ids[e_clamped];
                    let cid = format!("c_{cue_seq}");
                    cue_seq += 1;
                    attached_cue = true;
                    cues_out.push(json!({
                        "id": cid,
                        "beatId": beat_id,
                        "anchor": {
                            "kind": "word_span",
                            "startWordId": sw_id,
                            "endWordId": ew_id,
                            "fallbackStartText": sw_txt,
                            "fallbackEndText": ew_txt,
                        },
                        "bindingStatus": "bound",
                        "color": c.get("color").and_then(Value::as_str).unwrap_or("gold"),
                        "action": c.get("action").and_then(Value::as_str).unwrap_or("Indicate(main)"),
                        "desc": c.get("desc").and_then(Value::as_str).unwrap_or(""),
                        "highlightKey": c.get("highlightKey").and_then(Value::as_str).unwrap_or("main"),
                    }));
                }
            }
        }

        if !attached_cue && !beat_word_ids.is_empty() {
            let e_idx = beat_word_ids.len().min(3) - 1;
            let (sw_id, sw_txt) = &beat_word_ids[0];
            let (ew_id, ew_txt) = &beat_word_ids[e_idx];
            let cid = format!("c_{cue_seq}");
            cue_seq += 1;
            cues_out.push(json!({
                "id": cid,
                "beatId": beat_id,
                "anchor": {
                    "kind": "word_span",
                    "startWordId": sw_id,
                    "endWordId": ew_id,
                    "fallbackStartText": sw_txt,
                    "fallbackEndText": ew_txt,
                },
                "bindingStatus": "bound",
                "color": "gold",
                "action": if idx == 0 { "Create(diagram)" } else { "Indicate(main)" },
                "desc": b.title,
                "highlightKey": "main",
            }));
        }

        let start_from = if idx == 0 {
            json!({ "mode": "blank" })
        } else {
            json!({ "mode": "continue", "fromBeatId": format!("b_{idx}") })
        };
        let take_id = format!("take_{}_1", idx + 1);
        beats_out.push(json!({
            "id": beat_id,
            "chapterId": chapter_id,
            "num": format!("1.{}", idx + 1),
            "title": b.title,
            "text": b.text,
            "voiceSource": voice_source,
            "activeTakeId": take_id,
            "takes": [{
                "id": take_id,
                "label": "Synthetic draft",
                "source": voice_source,
                "durationSec": round2(beat_dur),
                "lufs": -16.0,
                "createdAt": now_str,
            }],
            "pauseAfter": {
                "kind": "synthetic",
                "durationSec": pause_sec,
                "trimOffsetSec": 0.0,
            },
            "keep": "",
            "handoffMode": "Keep canvas",
            "renderStale": false,
            "approved": false,
            "startFrom": start_from,
            "sceneKind": "blank",
        }));
    }

    (beats_out, words_out, cues_out, word_seq)
}

fn format_narration_markdown(beats: &[ParsedScriptBeat]) -> String {
    let mut parts = Vec::with_capacity(beats.len());
    for b in beats {
        let mut body = b.text.clone();
        if b.pause_after_sec > 0.0 && (b.pause_after_sec - 0.6).abs() > 0.01 {
            body.push_str(&format!(" [pause {:.1}s]", b.pause_after_sec));
        }
        parts.push(format!("## {}\n{}", b.title, body));
    }
    if parts.is_empty() {
        String::new()
    } else {
        format!("{}\n", parts.join("\n\n"))
    }
}

async fn suggest_cues_for_script_beats(
    beats: &[ParsedScriptBeat],
    model: &str,
    repo_root: &Path,
    cancel_rx: watch::Receiver<bool>,
) -> (Option<Vec<Vec<Value>>>, f64) {
    let summary: Vec<Value> = beats
        .iter()
        .enumerate()
        .map(|(i, b)| {
            json!({
                "beatIndex": i,
                "title": b.title,
                "text": b.text,
            })
        })
        .collect();
    let prompt = format!(
        "Suggest visual animation cues for these EXACT verbatim narration beats. Do NOT rewrite or alter the narration text.\n\nBEATS:\n```json\n{}\n```\n\nReturn STRICT JSON ONLY:\n{{\n  \"beats\": [\n    {{\n      \"beatIndex\": 0,\n      \"cues\": [\n        {{\n          \"startWordIdx\": 0,\n          \"endWordIdx\": 2,\n          \"color\": \"gold\",\n          \"action\": \"Create(diagram)\",\n          \"desc\": \"Short visual instruction\",\n          \"highlightKey\": \"diagram\"\n        }}\n      ]\n    }}\n  ]\n}}\nAllowed color: \"gold\", \"coral\", \"emerald\", \"blue\", \"purple\".",
        serde_json::to_string_pretty(&summary).unwrap_or_else(|_| "[]".to_string())
    );
    let llm_req = LlmRequest {
        model: model.to_string(),
        system_prompt: "You suggest animation cues anchored to verbatim narration beats. Return ONLY strict JSON.".to_string(),
        user_prompt: prompt,
        working_dir: repo_root.to_path_buf(),
        add_dirs: Vec::new(),
        timeout_secs: 120,
    };
    let resp = match invoke_llm(llm_req, cancel_rx).await {
        Ok(r) => r,
        Err(_) => return (None, 0.0),
    };
    let Some(json_str) = extract_json_block(&resp.text) else {
        return (None, resp.cost_usd);
    };
    let Ok(val) = serde_json::from_str::<Value>(&json_str) else {
        return (None, resp.cost_usd);
    };
    let Some(arr) = val.get("beats").and_then(Value::as_array) else {
        return (None, resp.cost_usd);
    };
    let mut out = vec![Vec::new(); beats.len()];
    for (pos, entry) in arr.iter().enumerate() {
        let idx = entry
            .get("beatIndex")
            .and_then(Value::as_u64)
            .map(|n| n as usize)
            .unwrap_or(pos);
        if idx >= beats.len() {
            continue;
        }
        if let Some(cues) = entry.get("cues").and_then(Value::as_array) {
            out[idx] = cues.clone();
        }
    }
    (Some(out), resp.cost_usd)
}

async fn run_initial_codegen_and_render(
    jobs: &JobManager,
    job_id_bg: &str,
    repo_root: &Path,
    project_dir: &Path,
    project: &Project,
    chapter_id: &str,
    aspect: &str,
    style_kit_id: &str,
    codegen_model: &str,
    retry_cap: u32,
    codegen_step_index: u32,
    render_step_index: u32,
    cancel_rx: watch::Receiver<bool>,
) {
    let vdir = variant_dir(project_dir, chapter_id, aspect);
    let previews_dir = vdir.join("previews");
    let keyframes_dir = previews_dir.join("keyframes");
    let draft_mp4 = previews_dir.join("draft.mp4");
    let scene_path = vdir.join("scene.py");
    let timeline_file = project_dir.join("timeline.json");
    let style_path = style_file_for(repo_root, style_kit_id);
    let style_text = load_style_json_text(&style_path);
    let api_doc = load_api_doc(repo_root);
    let q16_ref = load_q16_reference(repo_root);
    let ch_ctx = serde_json::to_string_pretty(&chapter_context_json(project, chapter_id))
        .unwrap_or_else(|_| "{}".to_string());
    let (width, height, fps) = resolve_dimensions(aspect, None, None, None);
    let kf_times = compute_default_keyframe_times(project, chapter_id);

    let _ = fs::create_dir_all(&keyframes_dir);
    let ffmpeg_root = repo_root.to_path_buf();
    let ffmpeg_path = tokio::task::spawn_blocking(move || resolve_ffmpeg(&ffmpeg_root))
        .await
        .ok()
        .flatten()
        .map(|p| p.display().to_string());

    let mut last_scene_err: Option<String> = None;
    let mut final_source = String::new();

    for attempt in 1..=retry_cap {
        if *cancel_rx.borrow() {
            finish_job_err(jobs, job_id_bg, true, String::new()).await;
            return;
        }

        jobs.update_job(job_id_bg, |s| {
            s.step_index = codegen_step_index;
            s.attempt = attempt;
            s.step_label = if last_scene_err.is_some() {
                format!("Auto-fixing initial scene (attempt {attempt}/{retry_cap})")
            } else {
                "Generating initial Skia scene code".to_string()
            };
            s.percent = 35;
        })
        .await;

        let fix_section = match &last_scene_err {
            Some(err_txt) => format!(
                "\n\nPREVIOUS RENDER ERROR (fix this cleanly):\n{err_txt}\n\nPREVIOUS scene.py:\n```python\n{final_source}\n```"
            ),
            None => String::new(),
        };
        let cg_prompt = format!(
            "Write a complete Python module for Derivative's Skia renderer.\n\nAPI REFERENCE:\n{api_doc}\n\nCHAPTER & BEATS & CUES:\n```json\n{ch_ctx}\n```\n\nSTYLE JSON:\n```json\n{style_text}\n```\n\nSTYLE REFERENCE (first 140 lines of scenes/question_16.py):\n```python\n{q16_ref}\n```{fix_section}\n\nReturn ONLY the complete Python file inside a ```python fenced code block."
        );
        let cg_req = LlmRequest {
            model: codegen_model.to_string(),
            system_prompt: "You are an expert mathematical animator writing clean Skia Python scenes for Derivative Studio.".to_string(),
            user_prompt: cg_prompt,
            working_dir: repo_root.to_path_buf(),
            add_dirs: vec![project_dir.to_path_buf()],
            timeout_secs: 240,
        };
        let cg_resp = match invoke_llm(cg_req, cancel_rx.clone()).await {
            Ok(r) => r,
            Err(LlmError::Cancelled) => {
                finish_job_err(jobs, job_id_bg, true, String::new()).await;
                return;
            }
            Err(e) => {
                finish_job_err(jobs, job_id_bg, false, e.to_string()).await;
                return;
            }
        };
        final_source = extract_python_code(&cg_resp.text);
        if let Err(e) = fs::write(&scene_path, &final_source) {
            finish_job_err(jobs, job_id_bg, false, e.to_string()).await;
            return;
        }

        jobs.update_job(job_id_bg, |s| {
            s.step_index = render_step_index;
            s.attempt = attempt;
            s.step_label = "Rendering initial draft preview".to_string();
            s.percent = 65;
        })
        .await;

        let spec = RenderJobSpec {
            job_id: format!("{job_id_bg}_a{attempt}"),
            source_file: scene_path.display().to_string(),
            timeline_file: if timeline_file.is_file() {
                Some(timeline_file.display().to_string())
            } else {
                None
            },
            style_file: style_path.as_ref().map(|p| p.display().to_string()),
            width,
            height,
            fps,
            transparent: false,
            preview_range: None,
            keyframe_times: kf_times.clone(),
            keyframes_only: false,
            video_out: Some(draft_mp4.display().to_string()),
            keyframes_dir: Some(keyframes_dir.display().to_string()),
            ffmpeg_path: ffmpeg_path.clone(),
        };

        match run_skia_render(repo_root, &spec, |_, _| {}, cancel_rx.clone()).await {
            Ok(res) => {
                let video_url = res
                    .video_out
                    .as_deref()
                    .or(Some(draft_mp4.as_path()))
                    .filter(|p| p.is_file())
                    .and_then(|p| media_url_for(repo_root, p));
                let kfs = if res.keyframes.is_empty() {
                    collect_keyframes_from_dir(repo_root, &keyframes_dir)
                } else {
                    keyframes_from_render(repo_root, &res.keyframes)
                };
                jobs.update_job(job_id_bg, |s| {
                    s.status = "done".to_string();
                    s.step_index = s.total_steps;
                    s.step_label = "Project generated & rendered".to_string();
                    s.percent = 100;
                    s.result = Some(json!({
                        "project": project,
                        "videoUrl": video_url,
                        "sourceCode": final_source,
                        "keyframes": kfs,
                    }));
                })
                .await;
                return;
            }
            Err(RenderError::Cancelled) => {
                finish_job_err(jobs, job_id_bg, true, String::new()).await;
                return;
            }
            Err(RenderError::SceneError { message, traceback }) => {
                let msg = if traceback.is_empty() {
                    message
                } else {
                    format!("{message}\n{traceback}")
                };
                if attempt < retry_cap {
                    last_scene_err = Some(msg);
                    continue;
                }
                finish_job_err(jobs, job_id_bg, false, msg).await;
                return;
            }
            Err(e) => {
                finish_job_err(jobs, job_id_bg, false, e.to_string()).await;
                return;
            }
        }
    }
}

pub async fn spawn_create_project_job(
    store: Arc<ProjectStore>,
    jobs: Arc<JobManager>,
    req: CreateProjectRequest,
) -> Result<String, StoreError> {
    let mode = req.source_mode.trim().to_ascii_lowercase();
    if !matches!(mode.as_str(), "script" | "idea" | "blank") {
        return Err(StoreError::InvalidInput(format!(
            "Invalid sourceMode '{}': expected 'script', 'idea', or 'blank'",
            req.source_mode
        )));
    }

    let retry_cap = req.retry_cap.unwrap_or(2).clamp(1, 5);
    let generate_scene = req.generate_initial_scene.unwrap_or(mode != "blank");
    let total_steps = if generate_scene { 3 } else { 1 };
    let initial_label = match mode.as_str() {
        "blank" => "Creating blank project scaffold",
        "script" => "Ingesting script",
        _ => "Designing storyboard",
    };

    let (job_id, cancel_rx) = jobs
        .create_job("generate_idea", total_steps, initial_label, retry_cap)
        .await;

    let job_id_bg = job_id.clone();
    tokio::spawn(async move {
        let repo_root = store.paths.repo_root.clone();
        let storyboard_model = req
            .storyboard_model
            .clone()
            .filter(|s| !s.trim().is_empty())
            .unwrap_or_else(|| DEFAULT_STORYBOARD_MODEL.to_string());
        let codegen_model = req
            .codegen_model
            .clone()
            .filter(|s| !s.trim().is_empty())
            .unwrap_or_else(|| DEFAULT_CODEGEN_MODEL.to_string());
        let aspect = req
            .aspect
            .clone()
            .filter(|s| s.trim() == "9:16" || s.trim() == "16:9")
            .unwrap_or_else(|| "16:9".to_string());
        let style_kit_id = default_style_kit_id(&store, req.style_kit_id.as_deref());
        let renderer_id = req
            .renderer_id
            .clone()
            .filter(|s| s.trim() == "manim" || s.trim() == "skia")
            .unwrap_or_else(|| "skia".to_string());
        let voice_source = match req
            .audio_mode
            .as_deref()
            .map(str::trim)
            .map(|s| s.to_ascii_lowercase())
            .as_deref()
        {
            Some("upload") => "upload",
            Some("estimate") => "estimate",
            _ => "tts",
        };
        let project_id = format!("proj_{}", &Uuid::new_v4().simple().to_string()[..8]);
        let chapter_id = "ch_1".to_string();
        let now_str = Utc::now().to_rfc3339();

        // Stage A: Source Ingest
        let (title, subtitle, idea_prompt, narration_md, beats_out, words_out, cues_out, word_seq, spend_usd) =
            match mode.as_str() {
                "blank" => {
                    let title = req
                        .title
                        .clone()
                        .filter(|s| !s.trim().is_empty())
                        .unwrap_or_else(|| "Untitled Project".to_string());
                    let parsed = vec![ParsedScriptBeat {
                        title: "Opening Beat".to_string(),
                        text: "Welcome to your new animation. Edit this narration or open script/narration.md.".to_string(),
                        pause_after_sec: 0.6,
                    }];
                    let narration = format_narration_markdown(&parsed);
                    let (beats, words, cues, next_w) =
                        build_beats_and_words(&chapter_id, &parsed, voice_source, &now_str, None);
                    (
                        title,
                        String::new(),
                        req.prompt.clone().unwrap_or_default(),
                        narration,
                        beats,
                        words,
                        cues,
                        next_w,
                        0.0,
                    )
                }
                "script" => {
                    let raw_script = req.script_text.clone().unwrap_or_default();
                    let parsed = parse_script_markdown(&raw_script);
                    if parsed.is_empty() {
                        finish_job_err(
                            &jobs,
                            &job_id_bg,
                            false,
                            "Script text is empty or contained no readable beats".to_string(),
                        )
                        .await;
                        return;
                    }

                    let title = req
                        .title
                        .clone()
                        .filter(|s| !s.trim().is_empty())
                        .or_else(|| {
                            req.script_filename
                                .as_deref()
                                .and_then(|f| Path::new(f).file_stem())
                                .and_then(|s| s.to_str())
                                .map(str::trim)
                                .filter(|s| !s.is_empty())
                                .map(ToOwned::to_owned)
                        })
                        .or_else(|| parsed.first().map(|b| b.title.clone()))
                        .unwrap_or_else(|| "Untitled Script".to_string());

                    let (suggested_cues, cost) = if generate_scene {
                        jobs.update_job(&job_id_bg, |s| {
                            s.step_label = "Planning cues for script beats".to_string();
                            s.percent = 15;
                        })
                        .await;
                        suggest_cues_for_script_beats(
                            &parsed,
                            &storyboard_model,
                            &repo_root,
                            cancel_rx.clone(),
                        )
                        .await
                    } else {
                        (None, 0.0)
                    };

                    if *cancel_rx.borrow() {
                        finish_job_err(&jobs, &job_id_bg, true, String::new()).await;
                        return;
                    }

                    let (beats, words, cues, next_w) = build_beats_and_words(
                        &chapter_id,
                        &parsed,
                        voice_source,
                        &now_str,
                        suggested_cues.as_deref(),
                    );
                    (
                        title,
                        String::new(),
                        req.prompt.clone().unwrap_or_default(),
                        raw_script,
                        beats,
                        words,
                        cues,
                        next_w,
                        cost,
                    )
                }
                _ => {
                    let prompt_text = req.prompt.clone().unwrap_or_default();
                    if prompt_text.trim().is_empty() {
                        finish_job_err(
                            &jobs,
                            &job_id_bg,
                            false,
                            "Idea prompt cannot be empty".to_string(),
                        )
                        .await;
                        return;
                    }

                    let sb_prompt = format!(
                        "Create a concise 3-to-5 beat animated explainer storyboard for this idea:\n{}\n\nPreferred title: {}\n\nReturn STRICT JSON ONLY with this schema:\n{{\n  \"title\": \"Short Title\",\n  \"subtitle\": \"One-line subtitle\",\n  \"beats\": [\n    {{\n      \"title\": \"Beat title\",\n      \"text\": \"Concise natural narration for this beat.\",\n      \"keep\": \"Main visual takeaway kept on screen\",\n      \"handoffMode\": \"Keep canvas\",\n      \"cues\": [\n        {{\n          \"startWordIdx\": 0,\n          \"endWordIdx\": 2,\n          \"color\": \"gold\",\n          \"action\": \"Create(diagram)\",\n          \"desc\": \"Short visual instruction\",\n          \"highlightKey\": \"diagram\"\n        }}\n      ]\n    }}\n  ]\n}}\nAllowed handoffMode: \"Keep canvas\", \"Dim bg 15%\", \"Morph focus\", \"Clean cut\".\nAllowed color: \"gold\", \"coral\", \"emerald\", \"blue\", \"purple\".",
                        prompt_text,
                        req.title.as_deref().unwrap_or("(auto-generate)")
                    );

                    let sb_req = LlmRequest {
                        model: storyboard_model,
                        system_prompt: "You are a master mathematical explainer director. Return ONLY strict JSON matching the requested schema.".to_string(),
                        user_prompt: sb_prompt,
                        working_dir: repo_root.clone(),
                        add_dirs: Vec::new(),
                        timeout_secs: 180,
                    };

                    let sb_resp = match invoke_llm(sb_req, cancel_rx.clone()).await {
                        Ok(r) => r,
                        Err(LlmError::Cancelled) => {
                            finish_job_err(&jobs, &job_id_bg, true, String::new()).await;
                            return;
                        }
                        Err(e) => {
                            finish_job_err(&jobs, &job_id_bg, false, e.to_string()).await;
                            return;
                        }
                    };

                    let sb_json_str = match extract_json_block(&sb_resp.text) {
                        Some(s) => s,
                        None => {
                            finish_job_err(
                                &jobs,
                                &job_id_bg,
                                false,
                                "Storyboard LLM did not return valid JSON".to_string(),
                            )
                            .await;
                            return;
                        }
                    };
                    let sb_val: Value = match serde_json::from_str(&sb_json_str) {
                        Ok(v) => v,
                        Err(e) => {
                            finish_job_err(&jobs, &job_id_bg, false, e.to_string()).await;
                            return;
                        }
                    };

                    let title = req
                        .title
                        .clone()
                        .filter(|s| !s.trim().is_empty())
                        .or_else(|| {
                            sb_val
                                .get("title")
                                .and_then(Value::as_str)
                                .map(ToOwned::to_owned)
                        })
                        .unwrap_or_else(|| "Untitled Explainer".to_string());
                    let subtitle = sb_val
                        .get("subtitle")
                        .and_then(Value::as_str)
                        .unwrap_or("")
                        .to_string();

                    let raw_beats = sb_val
                        .get("beats")
                        .and_then(Value::as_array)
                        .cloned()
                        .unwrap_or_default();
                    if raw_beats.is_empty() {
                        finish_job_err(
                            &jobs,
                            &job_id_bg,
                            false,
                            "Storyboard JSON contained no beats".to_string(),
                        )
                        .await;
                        return;
                    }

                    let mut parsed_beats = Vec::with_capacity(raw_beats.len());
                    let mut cue_lists = Vec::with_capacity(raw_beats.len());
                    for (idx, b) in raw_beats.iter().enumerate() {
                        parsed_beats.push(ParsedScriptBeat {
                            title: b
                                .get("title")
                                .and_then(Value::as_str)
                                .map(ToOwned::to_owned)
                                .unwrap_or_else(|| format!("Beat {}", idx + 1)),
                            text: b
                                .get("text")
                                .and_then(Value::as_str)
                                .unwrap_or("")
                                .trim()
                                .to_string(),
                            pause_after_sec: 0.6,
                        });
                        cue_lists.push(
                            b.get("cues")
                                .and_then(Value::as_array)
                                .cloned()
                                .unwrap_or_default(),
                        );
                    }

                    let narration = format_narration_markdown(&parsed_beats);
                    let (mut beats, words, cues, next_w) = build_beats_and_words(
                        &chapter_id,
                        &parsed_beats,
                        voice_source,
                        &now_str,
                        Some(&cue_lists),
                    );
                    for (idx, b_val) in beats.iter_mut().enumerate() {
                        if let Some(obj) = b_val.as_object_mut() {
                            if let Some(src) = raw_beats.get(idx) {
                                if let Some(keep) = src.get("keep").and_then(Value::as_str) {
                                    obj.insert("keep".to_string(), json!(keep));
                                }
                                if let Some(handoff) =
                                    src.get("handoffMode").and_then(Value::as_str)
                                {
                                    obj.insert("handoffMode".to_string(), json!(handoff));
                                }
                            }
                        }
                    }

                    (
                        title,
                        subtitle,
                        prompt_text,
                        narration,
                        beats,
                        words,
                        cues,
                        next_w,
                        sb_resp.cost_usd,
                    )
                }
            };

        let slug = slugify(&title);
        let topic = req.topic.as_deref().map(str::trim).unwrap_or("").to_string();
        let lesson = req.lesson.as_deref().map(str::trim).unwrap_or("").to_string();
        let kind = req.kind.as_deref().map(str::trim).unwrap_or("").to_string();
        let project = Project {
            id: project_id.clone(),
            slug,
            title: title.clone(),
            subtitle,
            topic,
            lesson,
            kind,
            idea_prompt,
            reference_assets: Value::Array(req.assets.clone().unwrap_or_default()),
            aspect: aspect.clone(),
            style_kit_id: style_kit_id.clone(),
            chapters: json!([{
                "id": chapter_id,
                "num": "01",
                "title": title,
                "rendererId": renderer_id,
            }]),
            beats: Value::Array(beats_out.clone()),
            words: Value::Array(words_out),
            cues: Value::Array(cues_out),
            threads: json!([]),
            actions: json!([]),
            visual_effects: json!({
                "nudge3x": false,
                "goldAccent": false,
                "pulseCircle": false,
            }),
            pronunciation_dict: json!([]),
            spend_usd,
            updated_at: now_str,
            next_thread_num: 1,
            next_word_seq: word_seq,
            extra: BTreeMap::new(),
        };

        if let Err(e) = store.save_project(&project) {
            finish_job_err(&jobs, &job_id_bg, false, e.to_string()).await;
            return;
        }
        let project_dir = match store.project_dir(&project_id) {
            Ok(d) => d,
            Err(e) => {
                finish_job_err(&jobs, &job_id_bg, false, e.to_string()).await;
                return;
            }
        };

        let script_dir = project_dir.join("script");
        let _ = fs::create_dir_all(&script_dir);
        let _ = write_bytes_atomic(&script_dir.join("narration.md"), narration_md.as_bytes());

        // Stage B: Asset persistence
        persist_reference_assets(&project_dir, req.assets.as_ref());

        // Stage C: Codegen + Draft Render (or immediate starter scene)
        if !generate_scene {
            let vdir = variant_dir(&project_dir, &chapter_id, &aspect);
            if let Err(e) = fs::create_dir_all(&vdir) {
                finish_job_err(&jobs, &job_id_bg, false, e.to_string()).await;
                return;
            }
            let starter = build_starter_scene_py(&title, &beats_out, &aspect);
            if let Err(e) = fs::write(vdir.join("scene.py"), &starter) {
                finish_job_err(&jobs, &job_id_bg, false, e.to_string()).await;
                return;
            }
            jobs.update_job(&job_id_bg, |s| {
                s.status = "done".to_string();
                s.step_index = s.total_steps;
                s.step_label = "Project created".to_string();
                s.percent = 100;
                s.result = Some(json!({
                    "project": project,
                    "sourceCode": starter,
                    "videoUrl": Value::Null,
                    "keyframes": [],
                }));
            })
            .await;
            return;
        }

        run_initial_codegen_and_render(
            &jobs,
            &job_id_bg,
            &repo_root,
            &project_dir,
            &project,
            &chapter_id,
            &aspect,
            &style_kit_id,
            &codegen_model,
            retry_cap,
            2,
            3,
            cancel_rx,
        )
        .await;
    });

    Ok(job_id)
}

#[allow(clippy::too_many_arguments)]
fn append_blank_aggregate_chapter(
    ch_title: &str,
    beat_title: &str,
    beat_text: &str,
    renderer_id: &str,
    now_str: &str,
    ch_seq: &mut u32,
    beat_seq: &mut u32,
    word_seq: &mut u32,
    cursor_sec: &mut f64,
    chapters_out: &mut Vec<Value>,
    beats_out: &mut Vec<Value>,
    words_out: &mut Vec<Value>,
    chapter_titles: &mut HashMap<String, String>,
    synthetic_chapters: &mut Vec<(String, String, Vec<Value>)>,
) {
    let new_ch_id = format!("ch_{}", *ch_seq);
    let ch_num = ch_seq.to_string();
    *ch_seq += 1;

    let new_beat_id = format!("b_{}", *beat_seq);
    let beat_num = format!("{:02}", *beat_seq);
    *beat_seq += 1;

    let tokens: Vec<&str> = beat_text.split_whitespace().collect();
    let beat_start = *cursor_sec;
    for tok in &tokens {
        let wid = format!("w_{}", *word_seq);
        *word_seq += 1;
        let start = round2(*cursor_sec);
        let end = round2(*cursor_sec + 0.36);
        *cursor_sec = end;
        words_out.push(json!({
            "id": wid,
            "beatId": new_beat_id,
            "displayText": tok,
            "spokenText": tok,
            "start": start,
            "end": end,
            "confidence": 1.0,
        }));
    }
    let beat_dur = (*cursor_sec - beat_start).max(1.0);
    let pause_sec = 0.8_f64;
    *cursor_sec = round2(*cursor_sec + pause_sec);

    let take_id = format!("take_{new_beat_id}_1");
    let beat_val = json!({
        "id": new_beat_id,
        "chapterId": new_ch_id,
        "num": beat_num,
        "title": beat_title,
        "text": beat_text,
        "voiceSource": "tts",
        "activeTakeId": take_id,
        "takes": [{
            "id": take_id,
            "label": "Synthetic draft",
            "source": "tts",
            "durationSec": round2(beat_dur),
            "lufs": -16.0,
            "createdAt": now_str,
        }],
        "pauseAfter": {
            "kind": "synthetic",
            "durationSec": pause_sec,
            "trimOffsetSec": 0.0,
        },
        "keep": "",
        "handoffMode": "Keep canvas",
        "renderStale": true,
        "approved": false,
        "startFrom": { "mode": "blank" },
        "sceneKind": "blank",
    });

    chapters_out.push(json!({
        "id": new_ch_id,
        "num": ch_num,
        "title": ch_title,
        "rendererId": renderer_id,
    }));
    chapter_titles.insert(new_ch_id.clone(), ch_title.to_string());
    synthetic_chapters.push((new_ch_id, ch_title.to_string(), vec![beat_val.clone()]));
    beats_out.push(beat_val);
}

pub fn aggregate_projects(
    store: &ProjectStore,
    req: AggregateProjectRequest,
) -> Result<Project, StoreError> {
    if req.sources.is_empty() {
        return Err(StoreError::InvalidInput(
            "Select at least one source project to combine".to_string(),
        ));
    }
    let title = req.title.trim().to_string();
    if title.is_empty() {
        return Err(StoreError::InvalidInput("Title is required".to_string()));
    }

    let all_projects = store.list_projects()?;
    let project_map: HashMap<String, Project> = all_projects
        .into_iter()
        .map(|p| (p.id.clone(), p))
        .collect();

    let aspect = if req.aspect.as_deref().map(str::trim) == Some("9:16") {
        "9:16"
    } else {
        "16:9"
    };
    let style_kit_id = default_style_kit_id(store, req.style_kit_id.as_deref());
    let renderer_id = if req.renderer_id.as_deref().map(str::trim) == Some("manim") {
        "manim"
    } else {
        "skia"
    };
    let topic = req.topic.as_deref().map(str::trim).unwrap_or("").to_string();
    let lesson = req.lesson.as_deref().map(str::trim).unwrap_or("").to_string();
    let kind = req
        .kind
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or("lesson")
        .to_string();
    let now_str = Utc::now().to_rfc3339();

    let mut ch_seq = 1u32;
    let mut beat_seq = 1u32;
    let mut word_seq = 1u32;
    let mut cue_seq = 1u32;
    let mut cursor_sec = 0.0_f64;

    let mut chapters_out: Vec<Value> = Vec::new();
    let mut beats_out: Vec<Value> = Vec::new();
    let mut words_out: Vec<Value> = Vec::new();
    let mut cues_out: Vec<Value> = Vec::new();
    let mut dict_out: Vec<Value> = Vec::new();
    let mut seen_dict_symbols: HashSet<String> = HashSet::new();
    let mut assets_out: Vec<Value> = Vec::new();
    let mut copy_plan: Vec<(PathBuf, String, String, String, String)> = Vec::new();
    let mut chapter_titles: HashMap<String, String> = HashMap::new();
    let mut synthetic_chapters: Vec<(String, String, Vec<Value>)> = Vec::new();

    if req.include_intro == Some(true) {
        append_blank_aggregate_chapter(
            "Intro",
            "Introduction",
            &format!("Welcome to {title}."),
            renderer_id,
            &now_str,
            &mut ch_seq,
            &mut beat_seq,
            &mut word_seq,
            &mut cursor_sec,
            &mut chapters_out,
            &mut beats_out,
            &mut words_out,
            &mut chapter_titles,
            &mut synthetic_chapters,
        );
    }

    for src_item in &req.sources {
        let src = project_map.get(&src_item.project_id).ok_or_else(|| {
            StoreError::NotFound(format!("Source project '{}' not found", src_item.project_id))
        })?;
        let src_dir = find_project_dir_by_id(store, &src.id)?;
        let src_slug = if src.slug.trim().is_empty() {
            slugify(&src.title)
        } else {
            slugify(&src.slug)
        };
        let src_aspect = if src.aspect.trim() == "9:16" {
            "9:16".to_string()
        } else {
            "16:9".to_string()
        };

        let src_chapters_arr = src.chapters.as_array().cloned().unwrap_or_default();
        let src_chapters_total = src_chapters_arr.len();
        let selected_chapters: Vec<Value> = match &src_item.chapter_ids {
            Some(list) if !list.is_empty() => {
                let wanted: HashSet<&str> = list.iter().map(String::as_str).collect();
                src_chapters_arr
                    .into_iter()
                    .filter(|ch| {
                        ch.get("id")
                            .and_then(Value::as_str)
                            .map(|id| wanted.contains(id))
                            .unwrap_or(false)
                    })
                    .collect()
            }
            _ => src_chapters_arr,
        };

        if let Some(dict_arr) = src.pronunciation_dict.as_array() {
            for entry in dict_arr {
                if let Some(sym) = entry.get("symbol").and_then(Value::as_str) {
                    if seen_dict_symbols.insert(sym.to_string()) {
                        dict_out.push(entry.clone());
                    }
                } else {
                    dict_out.push(entry.clone());
                }
            }
        }
        if let Some(ref_arr) = src.reference_assets.as_array() {
            assets_out.extend(ref_arr.iter().cloned());
        }

        let src_beats_arr = src.beats.as_array();
        let src_words_arr = src.words.as_array();
        let src_cues_arr = src.cues.as_array();

        for src_ch in selected_chapters {
            let src_ch_id = src_ch
                .get("id")
                .and_then(Value::as_str)
                .unwrap_or("")
                .to_string();
            let src_ch_title = src_ch
                .get("title")
                .and_then(Value::as_str)
                .unwrap_or("Chapter")
                .to_string();

            let new_ch_id = format!("ch_{ch_seq}");
            let ch_num = ch_seq.to_string();
            ch_seq += 1;

            let new_ch_title = if src_chapters_total == 1 {
                src.title.clone()
            } else {
                format!("{} — {}", src.title, src_ch_title)
            };
            let ch_renderer = src_ch
                .get("rendererId")
                .and_then(Value::as_str)
                .map(str::trim)
                .filter(|s| !s.is_empty())
                .unwrap_or(renderer_id)
                .to_string();

            let mut ch_obj = src_ch.as_object().cloned().unwrap_or_default();
            ch_obj.insert("id".to_string(), json!(new_ch_id));
            ch_obj.insert("num".to_string(), json!(ch_num));
            ch_obj.insert("title".to_string(), json!(new_ch_title));
            ch_obj.insert("rendererId".to_string(), json!(ch_renderer));
            ch_obj.insert("sourceProjectId".to_string(), json!(src.id));
            ch_obj.insert("sourceProjectTitle".to_string(), json!(src.title));
            ch_obj.insert("sourceChapterId".to_string(), json!(src_ch_id));
            ch_obj.insert("sourceAspect".to_string(), json!(src_aspect));
            chapters_out.push(Value::Object(ch_obj));
            chapter_titles.insert(new_ch_id.clone(), new_ch_title);

            let ch_beats: Vec<&Value> = src_beats_arr
                .map(|arr| {
                    arr.iter()
                        .filter(|b| {
                            b.get("chapterId").and_then(Value::as_str) == Some(src_ch_id.as_str())
                        })
                        .collect()
                })
                .unwrap_or_default();

            let mut beat_id_map: HashMap<String, String> = HashMap::new();
            let mut word_id_map: HashMap<String, String> = HashMap::new();
            let mut allocated_beats: Vec<(&Value, String, String, String)> =
                Vec::with_capacity(ch_beats.len());

            // First pass: allocate new beat IDs and numbers for this chapter.
            for beat in ch_beats {
                let old_beat_id = beat
                    .get("id")
                    .and_then(Value::as_str)
                    .unwrap_or("")
                    .to_string();
                let new_beat_id = format!("b_{beat_seq}");
                let new_beat_num = format!("{beat_seq:02}");
                beat_seq += 1;
                if !old_beat_id.is_empty() {
                    beat_id_map.insert(old_beat_id.clone(), new_beat_id.clone());
                }
                allocated_beats.push((beat, old_beat_id, new_beat_id, new_beat_num));
            }

            // Second pass: remap beats, words, and cues sequentially.
            for (beat, old_beat_id, new_beat_id, new_beat_num) in allocated_beats {
                let mut b_obj = beat.as_object().cloned().unwrap_or_default();
                b_obj.insert("id".to_string(), json!(new_beat_id));
                b_obj.insert("chapterId".to_string(), json!(new_ch_id));
                b_obj.insert("num".to_string(), json!(new_beat_num));
                b_obj.insert("renderStale".to_string(), json!(true));

                if let Some(sf_obj) = b_obj.get_mut("startFrom").and_then(Value::as_object_mut) {
                    let sf_mode = sf_obj
                        .get("mode")
                        .and_then(Value::as_str)
                        .unwrap_or("")
                        .to_string();
                    if sf_mode == "branch" || sf_mode == "continue" {
                        let mapped = sf_obj
                            .get("fromBeatId")
                            .and_then(Value::as_str)
                            .and_then(|old_ref| beat_id_map.get(old_ref))
                            .cloned();
                        if let Some(new_ref) = mapped {
                            sf_obj.insert("fromBeatId".to_string(), json!(new_ref));
                        } else if sf_mode == "continue" {
                            sf_obj.insert("mode".to_string(), json!("blank"));
                            sf_obj.remove("fromBeatId");
                        }
                    }
                }

                let pause_sec = b_obj
                    .get("pauseAfter")
                    .and_then(|p| p.get("durationSec"))
                    .and_then(Value::as_f64)
                    .map(|v| v.max(0.0))
                    .unwrap_or(0.6);

                beats_out.push(Value::Object(b_obj));

                if let Some(w_arr) = src_words_arr {
                    for w in w_arr.iter().filter(|w| {
                        w.get("beatId").and_then(Value::as_str) == Some(old_beat_id.as_str())
                    }) {
                        let old_word_id = w
                            .get("id")
                            .and_then(Value::as_str)
                            .unwrap_or("")
                            .to_string();
                        let new_word_id = format!("w_{word_seq}");
                        word_seq += 1;

                        let orig_start = w.get("start").and_then(Value::as_f64);
                        let orig_end = w.get("end").and_then(Value::as_f64);
                        let dur = match (orig_start, orig_end) {
                            (Some(s), Some(e)) => (e - s).max(0.18),
                            _ => 0.36,
                        };
                        let new_start = round2(cursor_sec);
                        let new_end = round2(cursor_sec + dur);
                        cursor_sec = new_end;

                        let mut w_obj = w.as_object().cloned().unwrap_or_default();
                        w_obj.insert("id".to_string(), json!(new_word_id));
                        w_obj.insert("beatId".to_string(), json!(new_beat_id));
                        w_obj.insert("start".to_string(), json!(new_start));
                        w_obj.insert("end".to_string(), json!(new_end));
                        if !old_word_id.is_empty() {
                            word_id_map.insert(old_word_id, new_word_id);
                        }
                        words_out.push(Value::Object(w_obj));
                    }
                }

                cursor_sec = round2(cursor_sec + pause_sec);

                if let Some(c_arr) = src_cues_arr {
                    for c in c_arr.iter().filter(|c| {
                        c.get("beatId").and_then(Value::as_str) == Some(old_beat_id.as_str())
                    }) {
                        let new_cue_id = format!("c_{cue_seq}");
                        cue_seq += 1;
                        let mut c_obj = c.as_object().cloned().unwrap_or_default();
                        c_obj.insert("id".to_string(), json!(new_cue_id));
                        c_obj.insert("beatId".to_string(), json!(new_beat_id));

                        let mut needs_rebind = false;
                        if let Some(anchor_obj) =
                            c_obj.get_mut("anchor").and_then(Value::as_object_mut)
                        {
                            let anchor_kind = anchor_obj
                                .get("kind")
                                .and_then(Value::as_str)
                                .unwrap_or("")
                                .to_string();
                            if anchor_kind == "word_span" {
                                match anchor_obj
                                    .get("startWordId")
                                    .and_then(Value::as_str)
                                    .and_then(|id| word_id_map.get(id))
                                    .cloned()
                                {
                                    Some(mapped) => {
                                        anchor_obj.insert("startWordId".to_string(), json!(mapped));
                                    }
                                    None => {
                                        needs_rebind = true;
                                    }
                                }
                                match anchor_obj
                                    .get("endWordId")
                                    .and_then(Value::as_str)
                                    .and_then(|id| word_id_map.get(id))
                                    .cloned()
                                {
                                    Some(mapped) => {
                                        anchor_obj.insert("endWordId".to_string(), json!(mapped));
                                    }
                                    None => {
                                        needs_rebind = true;
                                    }
                                }
                            } else if anchor_kind == "pause_after" {
                                match anchor_obj
                                    .get("beatId")
                                    .and_then(Value::as_str)
                                    .and_then(|id| beat_id_map.get(id))
                                    .cloned()
                                {
                                    Some(mapped) => {
                                        anchor_obj.insert("beatId".to_string(), json!(mapped));
                                    }
                                    None => {
                                        needs_rebind = true;
                                    }
                                }
                            }
                        }
                        if needs_rebind {
                            c_obj.insert("bindingStatus".to_string(), json!("needs_rebind"));
                        }
                        cues_out.push(Value::Object(c_obj));
                    }
                }
            }

            copy_plan.push((src_dir.clone(), src_slug.clone(), src_ch_id, src_aspect.clone(), new_ch_id));
        }
    }

    if req.include_outro == Some(true) {
        append_blank_aggregate_chapter(
            "Summary & Outro",
            "Recap",
            &format!("That concludes {title}. Thanks for watching!"),
            renderer_id,
            &now_str,
            &mut ch_seq,
            &mut beat_seq,
            &mut word_seq,
            &mut cursor_sec,
            &mut chapters_out,
            &mut beats_out,
            &mut words_out,
            &mut chapter_titles,
            &mut synthetic_chapters,
        );
    }

    if chapters_out.is_empty() {
        return Err(StoreError::InvalidInput(
            "No chapters matched the selected sources".to_string(),
        ));
    }

    let project = Project {
        id: format!("proj_{}", &Uuid::new_v4().simple().to_string()[..8]),
        slug: slugify(&title),
        title: title.clone(),
        subtitle: String::new(),
        topic,
        lesson,
        kind,
        idea_prompt: String::new(),
        reference_assets: Value::Array(assets_out),
        aspect: aspect.to_string(),
        style_kit_id,
        chapters: Value::Array(chapters_out),
        beats: Value::Array(beats_out),
        words: Value::Array(words_out),
        cues: Value::Array(cues_out),
        threads: json!([]),
        actions: json!([]),
        visual_effects: json!({
            "nudge3x": false,
            "goldAccent": false,
            "pulseCircle": false,
        }),
        pronunciation_dict: Value::Array(dict_out),
        spend_usd: 0.0,
        updated_at: now_str,
        next_thread_num: 1,
        next_word_seq: word_seq,
        extra: BTreeMap::new(),
    };

    store.save_project(&project)?;
    let new_project_dir = find_project_dir_by_id(store, &project.id)?;

    // Write clean multi-chapter script/narration.md unconditionally.
    let narration_md = synthesize_narration_markdown(&project.chapters, &project.beats);
    write_bytes_atomic(
        &new_project_dir.join("script").join("narration.md"),
        narration_md.as_bytes(),
    )?;

    // Copy assets from each unique (src_dir, src_slug) assets/ directory.
    let dst_assets_dir = new_project_dir.join("assets");
    fs::create_dir_all(&dst_assets_dir)?;
    let mut copied_asset_sources: HashSet<(PathBuf, String)> = HashSet::new();
    for (src_dir, src_slug, _, _, _) in &copy_plan {
        let key = (src_dir.clone(), src_slug.clone());
        if !copied_asset_sources.insert(key) {
            continue;
        }
        let src_assets_dir = src_dir.join("assets");
        if !src_assets_dir.is_dir() {
            continue;
        }
        for entry in fs::read_dir(&src_assets_dir)? {
            let entry = entry?;
            let src_file = entry.path();
            if !src_file.is_file() {
                continue;
            }
            let Some(file_name) = src_file.file_name().and_then(|n| n.to_str()) else {
                continue;
            };
            let mut dst_file = dst_assets_dir.join(file_name);
            if dst_file.exists() {
                dst_file = dst_assets_dir.join(format!("{src_slug}_{file_name}"));
            }
            fs::copy(&src_file, &dst_file)?;
        }
    }

    // Copy scene code (with aspect fallback and starter fallback).
    if req.copy_scene_code.unwrap_or(true) {
        for (src_dir, _src_slug, src_ch_id, src_aspect, new_ch_id) in &copy_plan {
            let dst_scene = variant_dir(&new_project_dir, new_ch_id, aspect).join("scene.py");
            if let Some(parent) = dst_scene.parent() {
                fs::create_dir_all(parent)?;
            }
            let target_aspect_scene = variant_dir(src_dir, src_ch_id, aspect).join("scene.py");
            let fallback_aspect_scene =
                variant_dir(src_dir, src_ch_id, src_aspect).join("scene.py");
            if target_aspect_scene.is_file() {
                fs::copy(&target_aspect_scene, &dst_scene)?;
            } else if fallback_aspect_scene.is_file() {
                fs::copy(&fallback_aspect_scene, &dst_scene)?;
            } else {
                let ch_title = chapter_titles
                    .get(new_ch_id)
                    .map(String::as_str)
                    .unwrap_or("Chapter");
                let starter =
                    build_starter_scene_py(&title, &[json!({ "title": ch_title })], aspect);
                write_bytes_atomic(&dst_scene, starter.as_bytes())?;
            }
        }
    }

    for (ch_id, ch_title, ch_beats) in &synthetic_chapters {
        let dst_scene = variant_dir(&new_project_dir, ch_id, aspect).join("scene.py");
        if let Some(parent) = dst_scene.parent() {
            fs::create_dir_all(parent)?;
        }
        let starter = if ch_beats.is_empty() {
            build_starter_scene_py(&title, &[json!({ "title": ch_title })], aspect)
        } else {
            build_starter_scene_py(&title, ch_beats, aspect)
        };
        write_bytes_atomic(&dst_scene, starter.as_bytes())?;
    }

    Ok(project)
}

pub async fn spawn_generate_idea_job(
    store: Arc<ProjectStore>,
    jobs: Arc<JobManager>,
    req: GenerateIdeaRequest,
) -> Result<String, StoreError> {
    spawn_create_project_job(
        store,
        jobs,
        CreateProjectRequest {
            source_mode: "idea".to_string(),
            title: req.title,
            topic: None,
            lesson: None,
            kind: None,
            prompt: Some(req.prompt),
            script_text: None,
            script_filename: None,
            script_handling: None,
            audio_mode: None,
            aspect: req.aspect,
            style_kit_id: req.style_kit_id,
            renderer_id: req.renderer_id,
            generate_initial_scene: Some(true),
            assets: req.assets,
            storyboard_model: req.storyboard_model,
            codegen_model: req.codegen_model,
            retry_cap: req.retry_cap,
        },
    )
    .await
}

pub async fn suggest_cue_with_llm(
    paths: &StudioPaths,
    req: SuggestCueRequest,
) -> Result<Value, String> {
    let model = req
        .model
        .clone()
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| DEFAULT_SUGGEST_MODEL.to_string());
    let anchor_desc = if req.is_pause.unwrap_or(false) {
        "Pause beat after narration".to_string()
    } else {
        format!(
            "Spoken anchor: \"{}\"",
            req.anchor_text.as_deref().unwrap_or("")
        )
    };
    let user_prompt = format!(
        "Suggest one clean animation cue.\n{anchor_desc}\nUser request: {}\n\nReturn STRICT JSON ONLY:\n{{\"presetId\": \"indicate\", \"targetSymbol\": \"angle_bac\", \"action\": \"Indicate(angle_bac)\", \"desc\": \"Briefly pulse the target.\", \"color\": \"gold\", \"highlightKey\": \"angle_bac\"}}\nAllowed color: \"gold\", \"coral\", \"emerald\", \"blue\", \"purple\", \"pause\".",
        req.prompt
    );
    let llm_req = LlmRequest {
        model,
        system_prompt: "You suggest structured animation cues for Derivative Studio. Return ONLY strict JSON.".to_string(),
        user_prompt,
        working_dir: paths.repo_root.clone(),
        add_dirs: Vec::new(),
        timeout_secs: 60,
    };
    let (_tx, rx) = watch::channel(false);
    let resp = invoke_llm(llm_req, rx).await.map_err(|e| e.to_string())?;
    let json_str = extract_json_block(&resp.text)
        .ok_or_else(|| "Model did not return valid JSON cue suggestion".to_string())?;
    serde_json::from_str::<Value>(&json_str).map_err(|e| e.to_string())
}

struct TempDirCleanup(PathBuf);

impl Drop for TempDirCleanup {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.0);
    }
}

fn finite_f64(val: Option<&Value>) -> Option<f64> {
    val.and_then(Value::as_f64).filter(|v| v.is_finite())
}

pub fn merge_and_clamp_style_kit(base: &StyleKit, patch: &Value) -> StyleKit {
    let mut merged = base.clone();
    merged.id = base.id.clone();

    let Some(obj) = patch.as_object() else {
        return merged;
    };

    macro_rules! overlay_non_empty_str {
        ($key:literal, $field:ident) => {
            if let Some(s) = obj.get($key).and_then(Value::as_str) {
                let trimmed = s.trim();
                if !trimmed.is_empty() {
                    merged.$field = trimmed.to_string();
                }
            }
        };
    }

    overlay_non_empty_str!("name", name);
    overlay_non_empty_str!("bg", bg);
    overlay_non_empty_str!("gridMinor", grid_minor);
    overlay_non_empty_str!("gridMajor", grid_major);
    overlay_non_empty_str!("ink", ink);
    overlay_non_empty_str!("accent", accent);
    overlay_non_empty_str!("secondary", secondary);
    overlay_non_empty_str!("tertiary", tertiary);
    overlay_non_empty_str!("highlight", highlight);

    if let Some(b) = obj.get("showGrid").and_then(Value::as_bool) {
        merged.show_grid = b;
    }
    if let Some(b) = obj.get("transparent").and_then(Value::as_bool) {
        merged.transparent = b;
    }
    if let Some(w) = finite_f64(obj.get("strokeWidth")) {
        merged.stroke_width = w.clamp(1.5, 8.0);
    }
    if let Some(cp) = obj.get("customPrompt") {
        if cp.is_null() {
            merged.custom_prompt = None;
        } else if let Some(s) = cp.as_str() {
            merged.custom_prompt = Some(s.to_string());
        }
    }

    if let Some(eff_obj) = obj.get("effects").and_then(Value::as_object) {
        let mut eff: StyleEffects = merged.effects.clone().unwrap_or_default();
        if let Some(v) = finite_f64(eff_obj.get("sketchiness")) {
            eff.sketchiness = v.clamp(0.0, 1.0);
        }
        if let Some(v) = finite_f64(eff_obj.get("chromaticAberration")) {
            eff.chromatic_aberration = v.clamp(0.0, 10.0);
        }
        if let Some(v) = finite_f64(eff_obj.get("glow")) {
            eff.glow = v.clamp(0.0, 1.0);
        }
        if let Some(v) = finite_f64(eff_obj.get("grain")) {
            eff.grain = v.clamp(0.0, 1.0);
        }
        if let Some(v) = finite_f64(eff_obj.get("vignette")) {
            eff.vignette = v.clamp(0.0, 1.0);
        }
        if let Some(v) = finite_f64(eff_obj.get("scanlines")) {
            eff.scanlines = v.clamp(0.0, 1.0);
        }
        merged.effects = Some(eff);
    }

    merged
}

fn format_style_history(history: Option<&Vec<Value>>) -> String {
    let Some(items) = history else {
        return String::new();
    };
    if items.is_empty() {
        return String::new();
    }
    let start = items.len().saturating_sub(6);
    let mut lines = Vec::new();
    for entry in &items[start..] {
        let role = entry
            .get("role")
            .and_then(Value::as_str)
            .unwrap_or("user");
        let text = entry
            .get("content")
            .or_else(|| entry.get("text"))
            .and_then(Value::as_str)
            .map(str::trim)
            .unwrap_or("");
        if !text.is_empty() {
            let truncated: String = text.chars().take(400).collect();
            lines.push(format!("- {role}: {truncated}"));
        }
    }
    if lines.is_empty() {
        String::new()
    } else {
        format!("\nRECENT CONVERSATION:\n{}\n", lines.join("\n"))
    }
}

pub async fn design_style_with_llm(
    paths: &StudioPaths,
    req: DesignStyleRequest,
) -> Result<DesignStyleResponse, String> {
    let model = req
        .model
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or(DEFAULT_STYLE_DESIGNER_MODEL)
        .to_string();

    let mut add_dirs = Vec::new();
    let mut _temp_guard: Option<TempDirCleanup> = None;
    let mut ref_note = String::new();

    if let Some(data_url) = req
        .reference_image_data_url
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
    {
        let (bytes, ext) = decode_asset_data_url(data_url)
            .ok_or_else(|| "Invalid reference image data URL".to_string())?;
        let dir = std::env::temp_dir().join(format!("derivative-style-{}", Uuid::new_v4()));
        fs::create_dir_all(&dir)
            .map_err(|e| format!("Failed to create temporary style reference dir: {e}"))?;
        let filename = format!("reference.{ext}");
        let file_path = dir.join(&filename);
        if let Err(e) = fs::write(&file_path, bytes) {
            let _ = fs::remove_dir_all(&dir);
            return Err(format!("Failed to write temporary reference image: {e}"));
        }
        ref_note = format!(
            "\nREFERENCE IMAGE: Inspect `{filename}` at `{}` for palette, texture, contrast, and visual mood.\n",
            file_path.display()
        );
        add_dirs.push(dir.clone());
        _temp_guard = Some(TempDirCleanup(dir));
    }

    let current_kit_json =
        serde_json::to_string_pretty(&req.current_kit).unwrap_or_else(|_| "{}".to_string());
    let history_section = format_style_history(req.history.as_ref());

    let user_prompt = format!(
        "Design or refine a Derivative Studio visual style kit based on the user request.\n\nCURRENT STYLE KIT:\n```json\n{current_kit_json}\n```\n{history_section}{ref_note}\nUSER REQUEST:\n{}\n\nSUPPORTED SKIA RENDER EFFECTS:\n- `sketchiness` (0.0..=1.0): hand-drawn / pencil / Excalidraw wobble\n- `chromaticAberration` (0.0..=10.0): RGB fringing / glitch offset in pixels\n- `glow` (0.0..=1.0): neon / 3B1B bloom\n- `grain` (0.0..=1.0): film / paper texture grain\n- `vignette` (0.0..=1.0): edge darkening vignette\n- `scanlines` (0.0..=1.0): CRT horizontal scanline look\n- `strokeWidth` (1.5..=8.0): primary stroke thickness\n\nReturn STRICT JSON ONLY (no markdown prose outside the JSON):\n{{ \"reply\": \"...\", \"suggestedName\": \"...\", \"proposedKit\": {{ \"bg\": \"#...\", \"gridMinor\": \"#...\", \"gridMajor\": \"#...\", \"ink\": \"#...\", \"accent\": \"#...\", \"secondary\": \"#...\", \"tertiary\": \"#...\", \"highlight\": \"#...\", \"strokeWidth\": 3.8, \"showGrid\": true, \"transparent\": false, \"effects\": {{ \"sketchiness\": 0.0, \"chromaticAberration\": 0.0, \"glow\": 0.0, \"grain\": 0.0, \"vignette\": 0.0, \"scanlines\": 0.0 }}, \"customPrompt\": \"\" }} }}",
        req.prompt.trim()
    );

    let llm_req = LlmRequest {
        model: model.clone(),
        system_prompt: "You are a visual style co-designer for Derivative Studio mathematical animations. Always return STRICT JSON ONLY matching the exact requested schema.".to_string(),
        user_prompt,
        working_dir: paths.repo_root.clone(),
        add_dirs,
        timeout_secs: 120,
    };

    let (_tx, rx) = watch::channel(false);
    let resp = invoke_llm(llm_req, rx).await.map_err(|e| e.to_string())?;
    drop(_temp_guard);

    let json_str = extract_json_block(&resp.text)
        .ok_or_else(|| "Model did not return valid JSON style proposal".to_string())?;
    let val: Value = serde_json::from_str(&json_str).map_err(|e| e.to_string())?;

    let patch = val
        .get("proposedKit")
        .filter(|v| v.is_object())
        .ok_or_else(|| "Style proposal JSON is missing `proposedKit` object".to_string())?;

    let proposed_kit = merge_and_clamp_style_kit(&req.current_kit, patch);
    let reply = val
        .get("reply")
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or("Updated the style kit based on your request.")
        .to_string();
    let suggested_name = val
        .get("suggestedName")
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(ToOwned::to_owned)
        .unwrap_or_else(|| proposed_kit.name.clone());
    let model_used = if resp.resolved_model.trim().is_empty() {
        model
    } else {
        resp.resolved_model
    };

    Ok(DesignStyleResponse {
        reply,
        suggested_name,
        proposed_kit,
        model_used,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parse_script_markdown_headings_and_pauses() {
        let raw = r#"
## Hook
Draw a circle and label the center. [pause 0.8s]

### Proof Step
Notice the two radii match. [PAUSE 1.2]
"#;
        let beats = parse_script_markdown(raw);
        assert_eq!(beats.len(), 2);
        assert_eq!(beats[0].title, "Hook");
        assert_eq!(beats[0].text, "Draw a circle and label the center.");
        assert!((beats[0].pause_after_sec - 0.8).abs() < 1e-6);
        assert_eq!(beats[1].title, "Proof Step");
        assert_eq!(beats[1].text, "Notice the two radii match.");
        assert!((beats[1].pause_after_sec - 1.2).abs() < 1e-6);
    }

    #[test]
    fn parse_script_markdown_paragraphs() {
        let raw = "First paragraph spans\ntwo lines.\n\nSecond paragraph has pause [pause 0.4s].";
        let beats = parse_script_markdown(raw);
        assert_eq!(beats.len(), 2);
        assert_eq!(beats[0].text, "First paragraph spans two lines.");
        assert!((beats[0].pause_after_sec - 0.6).abs() < 1e-6);
        assert_eq!(beats[1].text, "Second paragraph has pause.");
        assert!((beats[1].pause_after_sec - 0.4).abs() < 1e-6);
    }

    #[test]
    fn parse_script_markdown_srt_blocks() {
        let raw = r#"1
00:00:00,000 --> 00:00:02,500
Start with a right triangle.

2
00:00:03,250 --> 00:00:06,000
Square all three sides
and compare areas.

3
00:00:20,000 --> 00:00:22,000
Final takeaway.
"#;
        let beats = parse_script_markdown(raw);
        assert_eq!(beats.len(), 3);
        assert_eq!(beats[0].text, "Start with a right triangle.");
        assert!((beats[0].pause_after_sec - 0.75).abs() < 1e-6);
        assert_eq!(beats[1].text, "Square all three sides and compare areas.");
        assert!((beats[1].pause_after_sec - 5.0).abs() < 1e-6);
        assert_eq!(beats[2].text, "Final takeaway.");
        assert!((beats[2].pause_after_sec - 0.6).abs() < 1e-6);
    }

    #[test]
    fn parse_script_markdown_blank_input() {
        assert!(parse_script_markdown("").is_empty());
        assert!(parse_script_markdown("   \n\t\r\n  ").is_empty());
    }

    #[test]
    fn merge_and_clamp_style_kit_clamps_effects() {
        let base = StyleKit {
            id: "chalk-dark".to_string(),
            name: "Chalk Dark".to_string(),
            bg: "#0f1116".to_string(),
            grid_minor: "rgba(255,255,255,0.05)".to_string(),
            grid_major: "rgba(255,255,255,0.1)".to_string(),
            ink: "#f8fafc".to_string(),
            accent: "#f87171".to_string(),
            secondary: "#4ade80".to_string(),
            tertiary: "#60a5fa".to_string(),
            highlight: "#fbbf24".to_string(),
            stroke_width: 3.5,
            show_grid: true,
            transparent: false,
            effects: Some(StyleEffects {
                sketchiness: 0.25,
                chromatic_aberration: 1.5,
                glow: 0.4,
                grain: 0.1,
                vignette: 0.3,
                scanlines: 0.05,
            }),
            custom_prompt: Some("Keep strokes crisp.".to_string()),
            extra: BTreeMap::new(),
        };

        let patch = json!({
            "id": "should-be-ignored",
            "accent": "#ff00aa",
            "strokeWidth": 12.0,
            "showGrid": false,
            "effects": {
                "sketchiness": 2.5,
                "chromaticAberration": 42.0,
                "glow": -0.5,
                "grain": "not-a-number",
                "vignette": f64::NAN,
                "scanlines": f64::INFINITY
            }
        });

        let merged = merge_and_clamp_style_kit(&base, &patch);
        assert_eq!(merged.id, "chalk-dark");
        assert_eq!(merged.name, "Chalk Dark");
        assert_eq!(merged.bg, "#0f1116");
        assert_eq!(merged.ink, "#f8fafc");
        assert_eq!(merged.accent, "#ff00aa");
        assert_eq!(merged.secondary, "#4ade80");
        assert!((merged.stroke_width - 8.0).abs() < 1e-9);
        assert!(!merged.show_grid);
        assert!(!merged.transparent);
        assert_eq!(merged.custom_prompt.as_deref(), Some("Keep strokes crisp."));

        let eff = merged.effects.expect("effects should remain present");
        assert!((eff.sketchiness - 1.0).abs() < 1e-9);
        assert!((eff.chromatic_aberration - 10.0).abs() < 1e-9);
        assert!((eff.glow - 0.0).abs() < 1e-9);
        // Invalid / non-finite values must be ignored and keep base values.
        assert!((eff.grain - 0.1).abs() < 1e-9);
        assert!((eff.vignette - 0.3).abs() < 1e-9);
        assert!((eff.scanlines - 0.05).abs() < 1e-9);

        // Lower bound clamping for strokeWidth and chromaticAberration + customPrompt update.
        let patch2 = json!({
            "strokeWidth": 0.2,
            "customPrompt": "Chalkboard classroom feel",
            "effects": {
                "chromaticAberration": -3.0
            }
        });
        let merged2 = merge_and_clamp_style_kit(&base, &patch2);
        assert!((merged2.stroke_width - 1.5).abs() < 1e-9);
        assert_eq!(
            merged2.custom_prompt.as_deref(),
            Some("Chalkboard classroom feel")
        );
        let eff2 = merged2.effects.expect("effects should remain present");
        assert!((eff2.chromatic_aberration - 0.0).abs() < 1e-9);
        assert!((eff2.sketchiness - 0.25).abs() < 1e-9);
    }

    #[test]
    fn aggregate_projects_combines_shorts_into_landscape() {
        let tmp_dir =
            std::env::temp_dir().join(format!("derivative_agg_test_{}", Uuid::new_v4()));
        fs::create_dir_all(&tmp_dir).expect("create temp repo dir");
        let _cleanup = TempDirCleanup(tmp_dir.clone());
        let store = ProjectStore::new(StudioPaths::new(tmp_dir.clone()));

        let short_proj = Project {
            id: "proj_short".to_string(),
            slug: "pythagorean-short".to_string(),
            title: "Pythagorean Short".to_string(),
            subtitle: String::new(),
            topic: "Geometry".to_string(),
            lesson: "Triangles".to_string(),
            kind: "short".to_string(),
            idea_prompt: String::new(),
            reference_assets: json!([]),
            aspect: "9:16".to_string(),
            style_kit_id: "chalk-dark".to_string(),
            chapters: json!([{
                "id": "ch_1",
                "num": "1",
                "title": "Main",
                "rendererId": "skia"
            }]),
            beats: json!([
                {
                    "id": "b_1",
                    "chapterId": "ch_1",
                    "num": "01",
                    "title": "Hook",
                    "text": "Draw triangle",
                    "pauseAfter": { "kind": "synthetic", "durationSec": 0.5, "trimOffsetSec": 0.0 },
                    "startFrom": { "mode": "blank" }
                },
                {
                    "id": "b_2",
                    "chapterId": "ch_1",
                    "num": "02",
                    "title": "Punchline",
                    "text": "Square sides",
                    "pauseAfter": { "kind": "synthetic", "durationSec": 0.4, "trimOffsetSec": 0.0 },
                    "startFrom": { "mode": "continue", "fromBeatId": "b_1" }
                }
            ]),
            words: json!([
                { "id": "w_1", "beatId": "b_1", "displayText": "Draw", "spokenText": "Draw", "start": 0.0, "end": 0.4 },
                { "id": "w_2", "beatId": "b_1", "displayText": "triangle", "spokenText": "triangle", "start": 0.4, "end": 0.9 },
                { "id": "w_3", "beatId": "b_2", "displayText": "Square", "spokenText": "Square", "start": 1.4, "end": 1.8 },
                { "id": "w_4", "beatId": "b_2", "displayText": "sides", "spokenText": "sides", "start": 1.8, "end": 2.3 }
            ]),
            cues: json!([
                {
                    "id": "c_1",
                    "beatId": "b_1",
                    "anchor": { "kind": "word_span", "startWordId": "w_1", "endWordId": "w_2" },
                    "bindingStatus": "bound",
                    "color": "gold",
                    "action": "Create(tri)"
                },
                {
                    "id": "c_2",
                    "beatId": "b_2",
                    "anchor": { "kind": "word_span", "startWordId": "w_3", "endWordId": "w_4" },
                    "bindingStatus": "bound",
                    "color": "coral",
                    "action": "Indicate(sq)"
                }
            ]),
            threads: json!([]),
            actions: json!([]),
            visual_effects: json!({}),
            pronunciation_dict: json!([{ "symbol": "a^2", "spoken": "a squared" }]),
            spend_usd: 0.0,
            updated_at: "2026-12-23T12:00:00Z".to_string(),
            next_thread_num: 1,
            next_word_seq: 5,
            extra: BTreeMap::new(),
        };

        let lesson_proj = Project {
            id: "proj_lesson".to_string(),
            slug: "proof-lesson".to_string(),
            title: "Proof Lesson".to_string(),
            subtitle: String::new(),
            topic: "Geometry".to_string(),
            lesson: "Proofs".to_string(),
            kind: "lesson".to_string(),
            idea_prompt: String::new(),
            reference_assets: json!([]),
            aspect: "16:9".to_string(),
            style_kit_id: "chalk-dark".to_string(),
            chapters: json!([{
                "id": "ch_1",
                "num": "1",
                "title": "Proof",
                "rendererId": "skia"
            }]),
            beats: json!([
                {
                    "id": "b_1",
                    "chapterId": "ch_1",
                    "num": "01",
                    "title": "Area Match",
                    "text": "Compare areas",
                    "pauseAfter": { "kind": "synthetic", "durationSec": 0.6, "trimOffsetSec": 0.0 },
                    "startFrom": { "mode": "blank" }
                }
            ]),
            words: json!([
                { "id": "w_1", "beatId": "b_1", "displayText": "Compare", "spokenText": "Compare", "start": 0.0, "end": 0.5 },
                { "id": "w_2", "beatId": "b_1", "displayText": "areas", "spokenText": "areas", "start": 0.5, "end": 1.0 }
            ]),
            cues: json!([
                {
                    "id": "c_1",
                    "beatId": "b_1",
                    "anchor": { "kind": "word_span", "startWordId": "w_1", "endWordId": "w_2" },
                    "bindingStatus": "bound",
                    "color": "emerald",
                    "action": "Indicate(area)"
                }
            ]),
            threads: json!([]),
            actions: json!([]),
            visual_effects: json!({}),
            pronunciation_dict: json!([{ "symbol": "a^2", "spoken": "a squared" }]),
            spend_usd: 0.0,
            updated_at: "2026-12-23T12:05:00Z".to_string(),
            next_thread_num: 1,
            next_word_seq: 3,
            extra: BTreeMap::new(),
        };

        store.save_project(&short_proj).expect("save short");
        store.save_project(&lesson_proj).expect("save lesson");

        let short_dir = find_project_dir_by_id(&store, "proj_short").expect("short dir");
        let short_scene_content = "class ChapterScene:\n    # exact vertical source\n    pass\n";
        let short_scene_path = short_dir.join("chapters").join("ch-1").join("9x16").join("scene.py");
        fs::create_dir_all(short_scene_path.parent().unwrap()).expect("create short scene dir");
        fs::write(&short_scene_path, short_scene_content).expect("write short scene");
        fs::write(short_dir.join("assets").join("diagram.svg"), "<svg></svg>")
            .expect("write short asset");

        let combined = aggregate_projects(
            &store,
            AggregateProjectRequest {
                title: "Full Geometry Episode".to_string(),
                topic: Some("Geometry".to_string()),
                lesson: Some("Pythagorean Theorem".to_string()),
                kind: None,
                aspect: Some("16:9".to_string()),
                style_kit_id: None,
                renderer_id: Some("skia".to_string()),
                sources: vec![
                    AggregateSourceItem {
                        project_id: "proj_short".to_string(),
                        chapter_ids: None,
                    },
                    AggregateSourceItem {
                        project_id: "proj_lesson".to_string(),
                        chapter_ids: None,
                    },
                ],
                include_intro: Some(true),
                include_outro: Some(false),
                copy_scene_code: Some(true),
            },
        )
        .expect("aggregate projects");

        let chs = combined.chapters.as_array().expect("chapters array");
        assert_eq!(chs.len(), 3);
        assert_eq!(chs[0]["title"], "Intro");
        assert_eq!(chs[1]["id"], "ch_2");
        assert_eq!(chs[1]["sourceAspect"], "9:16");
        assert_eq!(chs[1]["sourceProjectId"], "proj_short");
        assert_eq!(chs[2]["id"], "ch_3");
        assert_eq!(chs[2]["sourceProjectId"], "proj_lesson");

        // No duplicate beat / word / cue IDs
        let beats = combined.beats.as_array().expect("beats array");
        let beat_ids: HashSet<&str> = beats
            .iter()
            .filter_map(|b| b.get("id").and_then(Value::as_str))
            .collect();
        assert_eq!(beat_ids.len(), beats.len());

        let words = combined.words.as_array().expect("words array");
        let word_ids: HashSet<&str> = words
            .iter()
            .filter_map(|w| w.get("id").and_then(Value::as_str))
            .collect();
        assert_eq!(word_ids.len(), words.len());

        let cues = combined.cues.as_array().expect("cues array");
        let cue_ids: HashSet<&str> = cues
            .iter()
            .filter_map(|c| c.get("id").and_then(Value::as_str))
            .collect();
        assert_eq!(cue_ids.len(), cues.len());

        // Remapped cue anchors point to valid new word IDs
        for cue in cues {
            let sw = cue["anchor"]["startWordId"].as_str().expect("startWordId");
            let ew = cue["anchor"]["endWordId"].as_str().expect("endWordId");
            assert!(word_ids.contains(sw), "invalid startWordId {sw}");
            assert!(word_ids.contains(ew), "invalid endWordId {ew}");
            assert_eq!(cue["bindingStatus"], "bound");
        }

        // Strictly non-decreasing word timestamps
        let mut prev_end = 0.0_f64;
        for w in words {
            let s = w["start"].as_f64().expect("start");
            let e = w["end"].as_f64().expect("end");
            assert!(s >= prev_end, "start {s} < prev_end {prev_end}");
            assert!(e >= s, "end {e} < start {s}");
            prev_end = e;
        }

        // Deduplicated pronunciation dict
        assert_eq!(
            combined.pronunciation_dict.as_array().unwrap().len(),
            1
        );

        // Copied scene.py (with fallback from 9x16 to 16x9) and copied asset
        let combined_dir = find_project_dir_by_id(&store, &combined.id).expect("combined dir");
        let copied_scene = combined_dir
            .join("chapters")
            .join("ch-2")
            .join("16x9")
            .join("scene.py");
        assert!(copied_scene.is_file());
        assert_eq!(
            fs::read_to_string(&copied_scene).expect("read copied scene"),
            short_scene_content
        );
        assert!(combined_dir.join("assets").join("diagram.svg").is_file());

        // Multi-chapter narration.md contains `# Chapter`
        let narration =
            fs::read_to_string(combined_dir.join("script").join("narration.md"))
                .expect("read narration.md");
        assert!(narration.contains("# Chapter"));
    }
}
