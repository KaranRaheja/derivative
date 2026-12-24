use crate::config::{slugify, StudioPaths};
use crate::models::{
    Project, ProjectCheckpoint, ProjectFileContentResponse, ProjectFileNode, ProjectFilesResponse,
    StyleKit,
};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::BTreeMap;
use std::fs;
use std::io::Read;
use std::path::{Component, Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};
use thiserror::Error;
use uuid::Uuid;

const MAX_TEXT_PREVIEW_BYTES: u64 = 1_048_576;

#[derive(Debug, Error)]
pub enum StoreError {
    #[error("IO error: {0}")]
    Io(#[from] std::io::Error),
    #[error("JSON error: {0}")]
    Json(#[from] serde_json::Error),
    #[error("Not found: {0}")]
    NotFound(String),
    #[error("Invalid input: {0}")]
    InvalidInput(String),
}

fn empty_array() -> Value {
    Value::Array(Vec::new())
}

fn default_next_seq() -> u32 {
    1
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct ProjectMetaFile {
    id: String,
    #[serde(default)]
    slug: String,
    title: String,
    #[serde(default)]
    subtitle: String,
    #[serde(default)]
    topic: String,
    #[serde(default)]
    lesson: String,
    #[serde(default)]
    kind: String,
    #[serde(default)]
    idea_prompt: String,
    #[serde(default = "empty_array")]
    reference_assets: Value,
    #[serde(default)]
    aspect: String,
    #[serde(default)]
    style_kit_id: String,
    #[serde(default)]
    visual_effects: Value,
    #[serde(default)]
    spend_usd: f64,
    #[serde(default)]
    updated_at: String,
    #[serde(flatten)]
    extra: BTreeMap<String, Value>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct TimelineFile {
    #[serde(default = "empty_array")]
    chapters: Value,
    #[serde(default = "empty_array")]
    beats: Value,
    #[serde(default = "empty_array")]
    words: Value,
    #[serde(default = "empty_array")]
    pronunciation_dict: Value,
    #[serde(default = "default_next_seq")]
    next_word_seq: u32,
}

impl Default for TimelineFile {
    fn default() -> Self {
        Self {
            chapters: empty_array(),
            beats: empty_array(),
            words: empty_array(),
            pronunciation_dict: empty_array(),
            next_word_seq: 1,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct StoryboardFile {
    #[serde(default = "empty_array")]
    cues: Value,
}

impl Default for StoryboardFile {
    fn default() -> Self {
        Self {
            cues: empty_array(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct ThreadsFile {
    #[serde(default = "empty_array")]
    threads: Value,
    #[serde(default = "empty_array")]
    actions: Value,
    #[serde(default = "default_next_seq")]
    next_thread_num: u32,
}

impl Default for ThreadsFile {
    fn default() -> Self {
        Self {
            threads: empty_array(),
            actions: empty_array(),
            next_thread_num: 1,
        }
    }
}

pub fn write_bytes_atomic(path: &Path, bytes: &[u8]) -> Result<(), StoreError> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)?;
    }
    let file_name = path
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("file.tmp");
    let tmp_path = path.with_file_name(format!("{file_name}.tmp.{}", Uuid::new_v4()));
    fs::write(&tmp_path, bytes)?;
    if let Err(err) = fs::rename(&tmp_path, path) {
        let _ = fs::remove_file(&tmp_path);
        return Err(StoreError::Io(err));
    }
    Ok(())
}

pub fn write_json_atomic<T: Serialize>(path: &Path, val: &T) -> Result<(), StoreError> {
    let bytes = serde_json::to_vec_pretty(val)?;
    write_bytes_atomic(path, &bytes)
}

pub fn synthesize_narration_markdown(chapters: &Value, beats: &Value) -> String {
    let Some(beat_arr) = beats.as_array() else {
        return String::new();
    };
    let format_beat = |idx: usize, beat: &Value| -> Option<String> {
        let fallback_title = format!("Beat {}", idx + 1);
        let title = beat
            .get("title")
            .and_then(Value::as_str)
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .unwrap_or(&fallback_title);
        let text = beat
            .get("text")
            .and_then(Value::as_str)
            .map(str::trim)
            .unwrap_or("");
        let pause_sec = beat
            .get("pauseAfter")
            .and_then(|p| p.get("durationSec"))
            .and_then(Value::as_f64)
            .unwrap_or(0.0);
        if title.is_empty() && text.is_empty() {
            return None;
        }
        let mut body = text.to_string();
        if pause_sec > 0.0 && (pause_sec - 0.6).abs() > 0.01 {
            if body.is_empty() {
                body = format!("[pause {pause_sec:.1}s]");
            } else {
                body.push_str(&format!(" [pause {pause_sec:.1}s]"));
            }
        }
        if body.is_empty() {
            Some(format!("## {title}"))
        } else {
            Some(format!("## {title}\n{body}"))
        }
    };

    if let Some(ch_arr) = chapters.as_array() {
        if ch_arr.len() > 1 {
            let mut ch_blocks = Vec::new();
            let mut assigned_indices = std::collections::HashSet::new();
            for (ch_idx, ch) in ch_arr.iter().enumerate() {
                let ch_id = ch.get("id").and_then(Value::as_str).unwrap_or("");
                let fallback_num = (ch_idx + 1).to_string();
                let ch_num = ch
                    .get("num")
                    .and_then(Value::as_str)
                    .map(str::trim)
                    .filter(|s| !s.is_empty())
                    .unwrap_or(&fallback_num);
                let fallback_title = format!("Chapter {}", ch_idx + 1);
                let ch_title = ch
                    .get("title")
                    .and_then(Value::as_str)
                    .map(str::trim)
                    .filter(|s| !s.is_empty())
                    .unwrap_or(&fallback_title);

                let mut beat_sections = Vec::new();
                for (b_idx, beat) in beat_arr.iter().enumerate() {
                    if beat.get("chapterId").and_then(Value::as_str) == Some(ch_id) {
                        assigned_indices.insert(b_idx);
                        if let Some(sec) = format_beat(b_idx, beat) {
                            beat_sections.push(sec);
                        }
                    }
                }
                if beat_sections.is_empty() {
                    ch_blocks.push(format!("# Chapter {ch_num} · {ch_title}"));
                } else {
                    ch_blocks.push(format!(
                        "# Chapter {ch_num} · {ch_title}\n\n{}",
                        beat_sections.join("\n\n")
                    ));
                }
            }
            for (b_idx, beat) in beat_arr.iter().enumerate() {
                if !assigned_indices.contains(&b_idx) {
                    if let Some(sec) = format_beat(b_idx, beat) {
                        ch_blocks.push(sec);
                    }
                }
            }
            return if ch_blocks.is_empty() {
                String::new()
            } else {
                format!("{}\n", ch_blocks.join("\n\n"))
            };
        }
    }

    let mut sections = Vec::new();
    for (idx, beat) in beat_arr.iter().enumerate() {
        if let Some(sec) = format_beat(idx, beat) {
            sections.push(sec);
        }
    }
    if sections.is_empty() {
        String::new()
    } else {
        format!("{}\n", sections.join("\n\n"))
    }
}

fn is_skipped_tree_entry(name: &str) -> bool {
    name.starts_with('.') || matches!(name, "__pycache__" | "cache" | "snapshots")
}

fn path_to_posix(rel: &Path) -> String {
    rel.components()
        .filter_map(|c| match c {
            Component::Normal(os) => Some(os.to_string_lossy().into_owned()),
            _ => None,
        })
        .collect::<Vec<_>>()
        .join("/")
}

fn percent_encode_media_segment(seg: &str) -> String {
    let mut out = String::with_capacity(seg.len());
    for b in seg.bytes() {
        if b.is_ascii_alphanumeric() || matches!(b, b'-' | b'_' | b'.' | b'~') {
            out.push(b as char);
        } else {
            out.push('%');
            out.push_str(&format!("{b:02X}"));
        }
    }
    out
}

fn file_mtime_ms(path: &Path) -> u128 {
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

fn project_media_url(canon_project_dir: &Path, target: &Path) -> String {
    let folder = canon_project_dir
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("project");
    let rel = target.strip_prefix(canon_project_dir).unwrap_or(target);
    let mut encoded_parts = Vec::new();
    encoded_parts.push(percent_encode_media_segment(folder));
    for comp in rel.components() {
        if let Component::Normal(os) = comp {
            encoded_parts.push(percent_encode_media_segment(&os.to_string_lossy()));
        }
    }
    let version = file_mtime_ms(target);
    format!("/media/projects/{}?v={version}", encoded_parts.join("/"))
}

fn mime_for_ext(ext: &str) -> &'static str {
    match ext {
        "py" => "text/x-python",
        "md" => "text/markdown",
        "txt" => "text/plain",
        "json" => "application/json",
        "toml" => "application/toml",
        "srt" => "application/x-subrip",
        "vtt" => "text/vtt",
        "svg" => "image/svg+xml",
        "yaml" | "yml" => "application/yaml",
        "css" => "text/css",
        "js" => "application/javascript",
        "ts" => "application/typescript",
        "png" => "image/png",
        "jpg" | "jpeg" => "image/jpeg",
        "webp" => "image/webp",
        "gif" => "image/gif",
        "mp4" => "video/mp4",
        "mov" => "video/quicktime",
        "webm" => "video/webm",
        "wav" => "audio/wav",
        "mp3" => "audio/mpeg",
        "m4a" => "audio/mp4",
        "flac" => "audio/flac",
        "ogg" => "audio/ogg",
        _ => "application/octet-stream",
    }
}

pub fn resolve_safe_project_file(project_dir: &Path, rel_path: &str) -> Result<PathBuf, StoreError> {
    if rel_path.trim().is_empty() {
        return Err(StoreError::InvalidInput("Path cannot be empty".to_string()));
    }
    if rel_path.contains('\\') || rel_path.contains('\0') {
        return Err(StoreError::InvalidInput(
            "Path contains invalid characters".to_string(),
        ));
    }
    if rel_path.starts_with('/') {
        return Err(StoreError::InvalidInput(
            "Absolute paths are not allowed".to_string(),
        ));
    }

    let mut clean_rel = PathBuf::new();
    for comp in Path::new(rel_path).components() {
        match comp {
            Component::Normal(part) => clean_rel.push(part),
            Component::CurDir => {}
            Component::ParentDir | Component::RootDir | Component::Prefix(_) => {
                return Err(StoreError::InvalidInput(format!(
                    "Path traversal rejected: '{rel_path}'"
                )));
            }
        }
    }
    if clean_rel.as_os_str().is_empty() {
        return Err(StoreError::InvalidInput("Path cannot be empty".to_string()));
    }

    let canon_root = fs::canonicalize(project_dir)?;
    let candidate = canon_root.join(&clean_rel);

    if let Ok(meta) = fs::symlink_metadata(&candidate) {
        let canon_cand = fs::canonicalize(&candidate).map_err(|err| {
            if meta.file_type().is_symlink() {
                StoreError::InvalidInput(format!("Invalid symlink path: '{rel_path}'"))
            } else {
                StoreError::Io(err)
            }
        })?;
        if !canon_cand.starts_with(&canon_root) {
            return Err(StoreError::InvalidInput(format!(
                "Path escapes project directory: '{rel_path}'"
            )));
        }
        return Ok(canon_cand);
    }

    let mut ancestor = candidate.parent();
    while let Some(dir) = ancestor {
        if dir.exists() {
            let canon_anc = fs::canonicalize(dir)?;
            if !canon_anc.starts_with(&canon_root) {
                return Err(StoreError::InvalidInput(format!(
                    "Path escapes project directory: '{rel_path}'"
                )));
            }
            return Ok(candidate);
        }
        ancestor = dir.parent();
    }

    Err(StoreError::InvalidInput(format!(
        "Unable to resolve path safely: '{rel_path}'"
    )))
}

fn build_file_tree(root: &Path, current: &Path) -> Result<Vec<ProjectFileNode>, StoreError> {
    let mut nodes = Vec::new();
    for entry in fs::read_dir(current)? {
        let entry = entry?;
        let name = entry.file_name().to_string_lossy().into_owned();
        if is_skipped_tree_entry(&name) {
            continue;
        }
        let path = entry.path();
        let meta = match fs::symlink_metadata(&path) {
            Ok(m) => m,
            Err(_) => continue,
        };
        if meta.file_type().is_symlink() {
            let Ok(canon) = fs::canonicalize(&path) else {
                continue;
            };
            if !canon.starts_with(root) {
                continue;
            }
        }
        let rel = match path.strip_prefix(root) {
            Ok(r) => path_to_posix(r),
            Err(_) => continue,
        };
        let file_meta = match fs::metadata(&path) {
            Ok(m) => m,
            Err(_) => continue,
        };
        if file_meta.is_dir() {
            let children = build_file_tree(root, &path)?;
            nodes.push(ProjectFileNode {
                name,
                path: rel,
                kind: "dir".to_string(),
                size: None,
                ext: None,
                children: Some(children),
            });
        } else if file_meta.is_file() {
            let ext = path
                .extension()
                .and_then(|e| e.to_str())
                .map(|s| s.to_ascii_lowercase());
            nodes.push(ProjectFileNode {
                name,
                path: rel,
                kind: "file".to_string(),
                size: Some(file_meta.len()),
                ext,
                children: None,
            });
        }
    }

    nodes.sort_by(|a, b| {
        let a_is_dir = a.kind == "dir";
        let b_is_dir = b.kind == "dir";
        b_is_dir
            .cmp(&a_is_dir)
            .then_with(|| a.name.to_ascii_lowercase().cmp(&b.name.to_ascii_lowercase()))
            .then_with(|| a.name.cmp(&b.name))
    });
    Ok(nodes)
}

fn read_json_optional<T: for<'de> Deserialize<'de>>(path: &Path) -> Result<Option<T>, StoreError> {
    if !path.is_file() {
        return Ok(None);
    }
    let text = fs::read_to_string(path)?;
    let parsed = serde_json::from_str(&text)?;
    Ok(Some(parsed))
}

#[derive(Debug, Clone)]
pub struct ProjectStore {
    pub paths: StudioPaths,
}

impl ProjectStore {
    pub fn new(paths: StudioPaths) -> Self {
        Self { paths }
    }

    fn read_project_id_from_dir(dir: &Path) -> Option<String> {
        let meta_path = dir.join("project.json");
        if !meta_path.is_file() {
            return None;
        }
        let text = fs::read_to_string(meta_path).ok()?;
        let val: Value = serde_json::from_str(&text).ok()?;
        val.get("id")?.as_str().map(ToOwned::to_owned)
    }

    fn find_project_dir(&self, project_id: &str) -> Result<Option<PathBuf>, StoreError> {
        let projects_dir = self.paths.projects_dir();
        if !projects_dir.is_dir() {
            return Ok(None);
        }
        for entry in fs::read_dir(&projects_dir)? {
            let entry = entry?;
            let path = entry.path();
            if !path.is_dir() {
                continue;
            }
            if Self::read_project_id_from_dir(&path).as_deref() == Some(project_id) {
                return Ok(Some(path));
            }
        }
        Ok(None)
    }

    pub fn project_dir(&self, project_id: &str) -> Result<PathBuf, StoreError> {
        self.find_project_dir(project_id)?
            .ok_or_else(|| StoreError::NotFound(format!("Project '{project_id}' not found")))
    }

    fn resolve_dir_for_save(&self, project: &Project) -> Result<PathBuf, StoreError> {
        if let Some(existing) = self.find_project_dir(&project.id)? {
            return Ok(existing);
        }
        let slug_source = if project.slug.trim().is_empty() {
            &project.title
        } else {
            &project.slug
        };
        let base_slug = slugify(slug_source);
        let candidate = self.paths.projects_dir().join(&base_slug);
        if candidate.is_dir() {
            if let Some(existing_id) = Self::read_project_id_from_dir(&candidate) {
                if existing_id != project.id {
                    return Ok(self
                        .paths
                        .projects_dir()
                        .join(format!("{base_slug}-{}", slugify(&project.id))));
                }
            }
        }
        Ok(candidate)
    }

    pub fn save_project(&self, project: &Project) -> Result<Project, StoreError> {
        let dir = self.resolve_dir_for_save(project)?;
        fs::create_dir_all(dir.join("assets"))?;
        fs::create_dir_all(dir.join("audio").join("takes"))?;
        fs::create_dir_all(dir.join("chapters"))?;
        fs::create_dir_all(dir.join("checkpoints"))?;
        let script_dir = dir.join("script");
        fs::create_dir_all(&script_dir)?;
        let narration_path = script_dir.join("narration.md");
        if !narration_path.exists() {
            let narration_md = synthesize_narration_markdown(&project.chapters, &project.beats);
            write_bytes_atomic(&narration_path, narration_md.as_bytes())?;
        }

        let meta = ProjectMetaFile {
            id: project.id.clone(),
            slug: project.slug.clone(),
            title: project.title.clone(),
            subtitle: project.subtitle.clone(),
            topic: project.topic.clone(),
            lesson: project.lesson.clone(),
            kind: project.kind.clone(),
            idea_prompt: project.idea_prompt.clone(),
            reference_assets: project.reference_assets.clone(),
            aspect: project.aspect.clone(),
            style_kit_id: project.style_kit_id.clone(),
            visual_effects: project.visual_effects.clone(),
            spend_usd: project.spend_usd,
            updated_at: project.updated_at.clone(),
            extra: project.extra.clone(),
        };
        let timeline = TimelineFile {
            chapters: project.chapters.clone(),
            beats: project.beats.clone(),
            words: project.words.clone(),
            pronunciation_dict: project.pronunciation_dict.clone(),
            next_word_seq: project.next_word_seq,
        };
        let storyboard = StoryboardFile {
            cues: project.cues.clone(),
        };
        let threads = ThreadsFile {
            threads: project.threads.clone(),
            actions: project.actions.clone(),
            next_thread_num: project.next_thread_num,
        };

        write_json_atomic(&dir.join("project.json"), &meta)?;
        write_json_atomic(&dir.join("timeline.json"), &timeline)?;
        write_json_atomic(&dir.join("storyboard.json"), &storyboard)?;
        write_json_atomic(&dir.join("threads.json"), &threads)?;

        Ok(project.clone())
    }

    pub fn list_projects(&self) -> Result<Vec<Project>, StoreError> {
        let projects_dir = self.paths.projects_dir();
        if !projects_dir.is_dir() {
            return Ok(Vec::new());
        }

        let mut projects = Vec::new();
        for entry in fs::read_dir(&projects_dir)? {
            let entry = entry?;
            let dir = entry.path();
            if !dir.is_dir() {
                continue;
            }
            let meta_path = dir.join("project.json");
            if !meta_path.is_file() {
                continue;
            }
            let meta: ProjectMetaFile = match read_json_optional(&meta_path)? {
                Some(m) => m,
                None => continue,
            };
            let timeline: TimelineFile =
                read_json_optional(&dir.join("timeline.json"))?.unwrap_or_default();
            let storyboard: StoryboardFile =
                read_json_optional(&dir.join("storyboard.json"))?.unwrap_or_default();
            let threads: ThreadsFile =
                read_json_optional(&dir.join("threads.json"))?.unwrap_or_default();

            projects.push(Project {
                id: meta.id,
                slug: meta.slug,
                title: meta.title,
                subtitle: meta.subtitle,
                topic: meta.topic,
                lesson: meta.lesson,
                kind: meta.kind,
                idea_prompt: meta.idea_prompt,
                reference_assets: meta.reference_assets,
                aspect: meta.aspect,
                style_kit_id: meta.style_kit_id,
                chapters: timeline.chapters,
                beats: timeline.beats,
                words: timeline.words,
                cues: storyboard.cues,
                threads: threads.threads,
                actions: threads.actions,
                visual_effects: meta.visual_effects,
                pronunciation_dict: timeline.pronunciation_dict,
                spend_usd: meta.spend_usd,
                updated_at: meta.updated_at,
                next_thread_num: threads.next_thread_num,
                next_word_seq: timeline.next_word_seq,
                extra: meta.extra,
            });
        }

        projects.sort_by(|a, b| b.updated_at.cmp(&a.updated_at));
        Ok(projects)
    }

    pub fn delete_project(&self, project_id: &str) -> Result<bool, StoreError> {
        let Some(dir) = self.find_project_dir(project_id)? else {
            return Ok(false);
        };
        fs::remove_dir_all(dir)?;
        Ok(true)
    }

    pub fn delete_chapter_dir(
        &self,
        project_id: &str,
        chapter_id: &str,
    ) -> Result<bool, StoreError> {
        let project_dir = self.project_dir(project_id)?;
        let ch_slug = slugify(chapter_id);
        if chapter_id.trim().is_empty()
            || !chapter_id.chars().any(|c| c.is_ascii_alphanumeric())
            || ch_slug.is_empty()
        {
            return Err(StoreError::InvalidInput(format!(
                "Invalid chapter id '{chapter_id}'"
            )));
        }
        let target = resolve_safe_project_file(&project_dir, &format!("chapters/{ch_slug}"))?;
        if target.is_dir() {
            fs::remove_dir_all(&target)?;
            Ok(true)
        } else {
            Ok(false)
        }
    }

    pub fn list_checkpoints(&self, project_id: &str) -> Result<Vec<ProjectCheckpoint>, StoreError> {
        let Some(dir) = self.find_project_dir(project_id)? else {
            return Ok(Vec::new());
        };
        let cp_dir = dir.join("checkpoints");
        if !cp_dir.is_dir() {
            return Ok(Vec::new());
        }

        let mut list = Vec::new();
        for entry in fs::read_dir(&cp_dir)? {
            let entry = entry?;
            let path = entry.path();
            if path.extension().and_then(|e| e.to_str()) != Some("json") {
                continue;
            }
            if let Some(cp) = read_json_optional::<ProjectCheckpoint>(&path)? {
                list.push(cp);
            }
        }
        list.sort_by(|a, b| b.saved_at.cmp(&a.saved_at));
        Ok(list)
    }

    pub fn save_checkpoint(
        &self,
        project_id: &str,
        mut cp: ProjectCheckpoint,
    ) -> Result<ProjectCheckpoint, StoreError> {
        let Some(dir) = self.find_project_dir(project_id)? else {
            return Err(StoreError::NotFound(format!("Project '{project_id}' not found")));
        };
        cp.project_id = project_id.to_string();
        let safe_id = slugify(&cp.id);
        let cp_path = dir.join("checkpoints").join(format!("{safe_id}.json"));
        write_json_atomic(&cp_path, &cp)?;
        Ok(cp)
    }

    pub fn delete_checkpoint(&self, project_id: &str, cp_id: &str) -> Result<bool, StoreError> {
        let Some(dir) = self.find_project_dir(project_id)? else {
            return Ok(false);
        };
        let cp_dir = dir.join("checkpoints");
        if !cp_dir.is_dir() {
            return Ok(false);
        }

        let safe_path = cp_dir.join(format!("{}.json", slugify(cp_id)));
        if safe_path.is_file() {
            fs::remove_file(safe_path)?;
            return Ok(true);
        }

        for entry in fs::read_dir(&cp_dir)? {
            let entry = entry?;
            let path = entry.path();
            if path.extension().and_then(|e| e.to_str()) != Some("json") {
                continue;
            }
            if let Some(cp) = read_json_optional::<ProjectCheckpoint>(&path)? {
                if cp.id == cp_id {
                    fs::remove_file(path)?;
                    return Ok(true);
                }
            }
        }
        Ok(false)
    }

    pub fn list_style_kits(&self) -> Result<Vec<StyleKit>, StoreError> {
        let styles_dir = self.paths.styles_dir();
        if !styles_dir.is_dir() {
            return Ok(Vec::new());
        }

        let mut kits = Vec::new();
        for entry in fs::read_dir(&styles_dir)? {
            let entry = entry?;
            let dir = entry.path();
            if !dir.is_dir() {
                continue;
            }
            let style_path = dir.join("style.json");
            if let Some(kit) = read_json_optional::<StyleKit>(&style_path)? {
                kits.push(kit);
            }
        }
        kits.sort_by(|a, b| a.name.cmp(&b.name));
        Ok(kits)
    }

    pub fn save_style_kit(&self, kit: &StyleKit) -> Result<StyleKit, StoreError> {
        let safe_id = slugify(&kit.id);
        let style_path = self.paths.styles_dir().join(safe_id).join("style.json");
        write_json_atomic(&style_path, kit)?;
        Ok(kit.clone())
    }

    pub fn load_settings(&self) -> Result<Option<Value>, StoreError> {
        read_json_optional(&self.paths.settings_file())
    }

    pub fn save_settings(&self, val: &Value) -> Result<(), StoreError> {
        write_json_atomic(&self.paths.settings_file(), val)
    }

    pub fn list_project_files(&self, project_id: &str) -> Result<ProjectFilesResponse, StoreError> {
        let dir = self.project_dir(project_id)?;
        let canon_dir = fs::canonicalize(&dir)?;
        let folder = canon_dir
            .file_name()
            .and_then(|n| n.to_str())
            .unwrap_or(project_id);
        let root_name = format!("projects/{folder}");
        let tree = build_file_tree(&canon_dir, &canon_dir)?;
        Ok(ProjectFilesResponse {
            project_id: project_id.to_string(),
            root_name,
            tree,
        })
    }

    pub fn read_project_file(
        &self,
        project_id: &str,
        rel_path: &str,
    ) -> Result<ProjectFileContentResponse, StoreError> {
        let dir = self.project_dir(project_id)?;
        let canon_dir = fs::canonicalize(&dir)?;
        let target = resolve_safe_project_file(&canon_dir, rel_path)?;
        if !target.is_file() {
            return Err(StoreError::NotFound(format!(
                "File '{rel_path}' not found in project '{project_id}'"
            )));
        }

        let clean_rel = target
            .strip_prefix(&canon_dir)
            .map(path_to_posix)
            .unwrap_or_else(|_| rel_path.to_string());
        let size = fs::metadata(&target)?.len();
        let ext = target
            .extension()
            .and_then(|e| e.to_str())
            .unwrap_or("")
            .to_ascii_lowercase();
        let mime = mime_for_ext(&ext).to_string();

        match ext.as_str() {
            "py" | "md" | "txt" | "json" | "toml" | "srt" | "vtt" | "svg" | "yaml" | "yml"
            | "css" | "js" | "ts" => {
                let mut buf = Vec::new();
                fs::File::open(&target)?
                    .take(MAX_TEXT_PREVIEW_BYTES)
                    .read_to_end(&mut buf)?;
                let content = String::from_utf8_lossy(&buf).into_owned();
                let editable = matches!(
                    ext.as_str(),
                    "py" | "md" | "txt" | "srt" | "vtt" | "json" | "toml"
                ) && size <= MAX_TEXT_PREVIEW_BYTES;
                let media_url = if ext == "svg" {
                    Some(project_media_url(&canon_dir, &target))
                } else {
                    None
                };
                Ok(ProjectFileContentResponse {
                    path: clean_rel,
                    kind: "text".to_string(),
                    mime,
                    size,
                    editable,
                    content: Some(content),
                    media_url,
                })
            }
            "png" | "jpg" | "jpeg" | "webp" | "gif" => Ok(ProjectFileContentResponse {
                path: clean_rel,
                kind: "image".to_string(),
                mime,
                size,
                editable: false,
                content: None,
                media_url: Some(project_media_url(&canon_dir, &target)),
            }),
            "mp4" | "mov" | "webm" | "wav" | "mp3" | "m4a" | "flac" | "ogg" => {
                Ok(ProjectFileContentResponse {
                    path: clean_rel,
                    kind: "media".to_string(),
                    mime,
                    size,
                    editable: false,
                    content: None,
                    media_url: Some(project_media_url(&canon_dir, &target)),
                })
            }
            _ => Ok(ProjectFileContentResponse {
                path: clean_rel,
                kind: "binary".to_string(),
                mime,
                size,
                editable: false,
                content: None,
                media_url: None,
            }),
        }
    }

    pub fn write_project_file(
        &self,
        project_id: &str,
        rel_path: &str,
        content: &str,
    ) -> Result<ProjectFileContentResponse, StoreError> {
        let dir = self.project_dir(project_id)?;
        let canon_dir = fs::canonicalize(&dir)?;
        let target = resolve_safe_project_file(&canon_dir, rel_path)?;
        let parent = target.parent().ok_or_else(|| {
            StoreError::InvalidInput(format!("Invalid file path '{rel_path}'"))
        })?;
        fs::create_dir_all(parent)?;
        let canon_parent = fs::canonicalize(parent)?;
        if !canon_parent.starts_with(&canon_dir) {
            return Err(StoreError::InvalidInput(format!(
                "Path escapes project directory: '{rel_path}'"
            )));
        }
        write_bytes_atomic(&canon_parent.join(target.file_name().unwrap_or_default()), content.as_bytes())?;
        self.read_project_file(project_id, rel_path)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    struct TempDirGuard(PathBuf);

    impl TempDirGuard {
        fn new() -> Self {
            let dir = std::env::temp_dir().join(format!("studio_test_{}", Uuid::new_v4()));
            fs::create_dir_all(&dir).expect("create temp dir");
            Self(dir)
        }
    }

    impl Drop for TempDirGuard {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }

    fn sample_project() -> Project {
        let mut extra = BTreeMap::new();
        extra.insert("customField".to_string(), json!({"nested": 42}));
        Project {
            id: "proj_1".to_string(),
            slug: "Quadratic Demo".to_string(),
            title: "Quadratic Demo".to_string(),
            subtitle: "An intuitive walkthrough".to_string(),
            topic: "Algebra".to_string(),
            lesson: "Quadratics".to_string(),
            kind: "explainer".to_string(),
            idea_prompt: "Explain factoring visually".to_string(),
            reference_assets: json!([{"id": "ref_1", "name": "sketch.png", "kind": "image"}]),
            aspect: "16:9".to_string(),
            style_kit_id: "chalk-dark".to_string(),
            chapters: json!([{"id": "ch_1", "num": "01", "title": "Intro", "rendererId": "skia"}]),
            beats: json!([{"id": "b_1", "chapterId": "ch_1", "num": "1.1", "title": "Hook"}]),
            words: json!([{"id": "w_1", "beatId": "b_1", "displayText": "Hello"}]),
            cues: json!([{"id": "c_1", "beatId": "b_1", "color": "gold"}]),
            threads: json!([{"id": "t_1", "num": 1, "beatId": "b_1"}]),
            actions: json!([{"id": "a_1", "beatId": "b_1", "title": "Nudge"}]),
            visual_effects: json!({"nudge3x": true, "goldAccent": false, "pulseCircle": true}),
            pronunciation_dict: json!([{"symbol": "f'(x)", "spoken": "f prime of x"}]),
            spend_usd: 1.25,
            updated_at: "2026-12-23T14:00:00Z".to_string(),
            next_thread_num: 2,
            next_word_seq: 10,
            extra,
        }
    }

    #[test]
    fn split_files_roundtrip_and_extra_fields() {
        let tmp = TempDirGuard::new();
        let store = ProjectStore::new(StudioPaths::new(tmp.0.clone()));
        let mut proj = sample_project();

        store.save_project(&proj).expect("save project");

        let proj_dir = tmp.0.join("projects").join("quadratic-demo");
        assert!(proj_dir.join("project.json").is_file());
        assert!(proj_dir.join("timeline.json").is_file());
        assert!(proj_dir.join("storyboard.json").is_file());
        assert!(proj_dir.join("threads.json").is_file());
        assert!(proj_dir.join("assets").is_dir());
        assert!(proj_dir.join("audio").join("takes").is_dir());
        assert!(proj_dir.join("chapters").is_dir());
        assert!(proj_dir.join("checkpoints").is_dir());
        assert!(proj_dir.join("script").is_dir());
        assert!(proj_dir.join("script").join("narration.md").is_file());

        let loaded = store.list_projects().expect("list projects");
        assert_eq!(loaded.len(), 1);
        assert_eq!(loaded[0], proj);

        // Renaming slug should reuse the existing directory instead of duplicating.
        proj.slug = "renamed-slug".to_string();
        store.save_project(&proj).expect("resave renamed project");
        let loaded_after = store.list_projects().expect("list after rename");
        assert_eq!(loaded_after.len(), 1);
        assert_eq!(loaded_after[0].slug, "renamed-slug");
        assert!(!tmp.0.join("projects").join("renamed-slug").exists());
        assert!(proj_dir.is_dir());

        assert!(store.delete_project("proj_1").expect("delete project"));
        assert!(!store.delete_project("proj_1").expect("delete missing"));
        assert!(store.list_projects().expect("list empty").is_empty());
    }

    #[test]
    fn checkpoint_save_list_delete() {
        let tmp = TempDirGuard::new();
        let store = ProjectStore::new(StudioPaths::new(tmp.0.clone()));
        let proj = sample_project();
        store.save_project(&proj).expect("save project");

        let cp1 = ProjectCheckpoint {
            id: "cp_100".to_string(),
            project_id: proj.id.clone(),
            name: "Initial draft".to_string(),
            saved_at: "2026-12-23T14:01:00Z".to_string(),
            beat_count: 1,
            chapter_count: 1,
            snapshot: proj.clone(),
        };
        let cp2 = ProjectCheckpoint {
            id: "cp_200".to_string(),
            project_id: proj.id.clone(),
            name: "Refined hook".to_string(),
            saved_at: "2026-12-23T14:05:00Z".to_string(),
            beat_count: 1,
            chapter_count: 1,
            snapshot: proj,
        };

        store.save_checkpoint("proj_1", cp1).expect("save cp1");
        store.save_checkpoint("proj_1", cp2).expect("save cp2");

        let list = store.list_checkpoints("proj_1").expect("list cps");
        assert_eq!(list.len(), 2);
        assert_eq!(list[0].id, "cp_200");
        assert_eq!(list[1].id, "cp_100");

        assert!(store.delete_checkpoint("proj_1", "cp_200").expect("del cp2"));
        assert!(!store.delete_checkpoint("proj_1", "cp_200").expect("del missing"));
        let list_after = store.list_checkpoints("proj_1").expect("list after del");
        assert_eq!(list_after.len(), 1);
        assert_eq!(list_after[0].id, "cp_100");
    }

    #[test]
    fn style_kits_and_settings_roundtrip() {
        let tmp = TempDirGuard::new();
        let store = ProjectStore::new(StudioPaths::new(tmp.0.clone()));

        let kit = StyleKit {
            id: "Custom Chalk".to_string(),
            name: "Custom Chalk".to_string(),
            bg: "#0f1116".to_string(),
            grid_minor: "rgba(255,255,255,0.05)".to_string(),
            grid_major: "rgba(255,255,255,0.1)".to_string(),
            ink: "#f8fafc".to_string(),
            accent: "#f87171".to_string(),
            secondary: "#4ade80".to_string(),
            tertiary: "#60a5fa".to_string(),
            highlight: "#fbbf24".to_string(),
            stroke_width: 4.0,
            show_grid: true,
            transparent: false,
            effects: None,
            custom_prompt: None,
            extra: BTreeMap::new(),
        };
        store.save_style_kit(&kit).expect("save kit");
        let kits = store.list_style_kits().expect("list kits");
        assert_eq!(kits, vec![kit]);

        assert!(store.load_settings().expect("load empty settings").is_none());
        let settings = json!({"spendCapUsd": 25, "retryCap": 3});
        store.save_settings(&settings).expect("save settings");
        assert_eq!(
            store.load_settings().expect("load saved settings"),
            Some(settings)
        );
    }

    #[test]
    fn resolve_safe_project_file_rejects_traversal() {
        let tmp = TempDirGuard::new();
        let proj_dir = tmp.0.join("projects").join("demo");
        fs::create_dir_all(&proj_dir).expect("create project dir");
        fs::write(tmp.0.join("studio_settings.json"), "{}").expect("write outside file");

        let bad_paths = [
            "",
            "   ",
            "../studio_settings.json",
            "a/../../secret",
            "/etc/passwd",
            "a\\b",
            "foo\0bar",
            ".",
        ];
        for p in bad_paths {
            let res = resolve_safe_project_file(&proj_dir, p);
            assert!(
                matches!(res, Err(StoreError::InvalidInput(_))),
                "expected InvalidInput for '{p}', got {res:?}"
            );
        }

        let ok = resolve_safe_project_file(&proj_dir, "script/narration.md")
            .expect("valid relative path");
        assert!(ok.ends_with("script/narration.md"));
    }

    #[test]
    fn project_files_list_read_write_roundtrip() {
        let tmp = TempDirGuard::new();
        let store = ProjectStore::new(StudioPaths::new(tmp.0.clone()));
        let proj = sample_project();
        store.save_project(&proj).expect("save project");

        let proj_dir = tmp.0.join("projects").join("quadratic-demo");
        fs::create_dir_all(proj_dir.join(".hidden")).expect("hidden dir");
        fs::write(proj_dir.join(".hidden").join("skip.txt"), "skip").expect("hidden file");
        fs::write(proj_dir.join(".env"), "SECRET=1").expect("dotfile");
        fs::create_dir_all(proj_dir.join("__pycache__")).expect("pycache");
        fs::create_dir_all(proj_dir.join("cache")).expect("cache");
        fs::create_dir_all(proj_dir.join("snapshots")).expect("snapshots");
        fs::write(proj_dir.join("assets").join("diagram.svg"), "<svg></svg>").expect("svg");
        fs::write(proj_dir.join("assets").join("frame.png"), b"\x89PNG").expect("png");
        fs::write(proj_dir.join("assets").join("clip.mp4"), b"mp4").expect("mp4");
        fs::write(proj_dir.join("assets").join("raw.bin"), b"\x00\x01").expect("bin");

        let written = store
            .write_project_file("proj_1", "chapters/ch_1/16x9/scene.py", "print('ok')\n")
            .expect("write scene.py");
        assert_eq!(written.path, "chapters/ch_1/16x9/scene.py");
        assert_eq!(written.kind, "text");
        assert!(written.editable);
        assert_eq!(written.content.as_deref(), Some("print('ok')\n"));

        let listed = store.list_project_files("proj_1").expect("list files");
        assert_eq!(listed.project_id, "proj_1");
        assert_eq!(listed.root_name, "projects/quadratic-demo");
        let top_names: Vec<&str> = listed.tree.iter().map(|n| n.name.as_str()).collect();
        assert!(!top_names.contains(&".hidden"));
        assert!(!top_names.contains(&".env"));
        assert!(!top_names.contains(&"__pycache__"));
        assert!(!top_names.contains(&"cache"));
        assert!(!top_names.contains(&"snapshots"));
        // Directories must precede files.
        let first_file_idx = listed
            .tree
            .iter()
            .position(|n| n.kind == "file")
            .expect("has files");
        assert!(listed.tree[..first_file_idx].iter().all(|n| n.kind == "dir"));
        assert!(listed.tree[first_file_idx..].iter().all(|n| n.kind == "file"));

        let svg = store
            .read_project_file("proj_1", "assets/diagram.svg")
            .expect("read svg");
        assert_eq!(svg.kind, "text");
        assert!(!svg.editable);
        assert!(svg
            .media_url
            .as_deref()
            .unwrap_or("")
            .starts_with("/media/projects/quadratic-demo/assets/diagram.svg?v="));

        let png = store
            .read_project_file("proj_1", "assets/frame.png")
            .expect("read png");
        assert_eq!(png.kind, "image");
        assert!(!png.editable);
        assert!(png.media_url.is_some());

        let mp4 = store
            .read_project_file("proj_1", "assets/clip.mp4")
            .expect("read mp4");
        assert_eq!(mp4.kind, "media");
        assert!(!mp4.editable);
        assert!(mp4.media_url.is_some());

        let bin = store
            .read_project_file("proj_1", "assets/raw.bin")
            .expect("read bin");
        assert_eq!(bin.kind, "binary");
        assert!(!bin.editable);
        assert!(bin.media_url.is_none());

        let err = store.read_project_file("proj_1", "../studio_settings.json");
        assert!(matches!(err, Err(StoreError::InvalidInput(_))));
    }
}
