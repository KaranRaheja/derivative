use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::BTreeMap;

fn empty_array() -> Value {
    Value::Array(Vec::new())
}

fn default_visual_effects() -> Value {
    json!({
        "nudge3x": false,
        "goldAccent": false,
        "pulseCircle": false,
    })
}

fn default_next_seq() -> u32 {
    1
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct PlanUsageBucket {
    pub id: String,
    pub label: String,
    pub window: String,
    pub remaining_pct: u32,
    pub reset_label: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct PlanUsageGroup {
    pub id: String,
    pub provider_id: String,
    pub title: String,
    pub models_hint: String,
    pub mode: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub buckets: Option<Vec<PlanUsageBucket>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub auth_note: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CliAccountProvider {
    pub id: String,
    pub name: String,
    pub binary: String,
    pub detected_path: String,
    pub version: String,
    pub enabled: bool,
    pub signed_in: bool,
    pub account_label: String,
    pub login_command: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub no_browser_login_command: Option<String>,
    pub status_command: String,
    pub logout_command: String,
    pub quota_summary: String,
    pub models: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PluginHealthItem {
    pub id: String,
    pub name: String,
    pub runtime: String,
    pub status: String,
    pub detail: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Project {
    pub id: String,
    #[serde(default)]
    pub slug: String,
    pub title: String,
    #[serde(default)]
    pub subtitle: String,
    #[serde(default)]
    pub topic: String,
    #[serde(default)]
    pub lesson: String,
    #[serde(default)]
    pub kind: String,
    #[serde(default)]
    pub idea_prompt: String,
    #[serde(default = "empty_array")]
    pub reference_assets: Value,
    #[serde(default)]
    pub aspect: String,
    #[serde(default)]
    pub style_kit_id: String,
    #[serde(default = "empty_array")]
    pub chapters: Value,
    #[serde(default = "empty_array")]
    pub beats: Value,
    #[serde(default = "empty_array")]
    pub words: Value,
    #[serde(default = "empty_array")]
    pub cues: Value,
    #[serde(default = "empty_array")]
    pub threads: Value,
    #[serde(default = "empty_array")]
    pub actions: Value,
    #[serde(default = "default_visual_effects")]
    pub visual_effects: Value,
    #[serde(default = "empty_array")]
    pub pronunciation_dict: Value,
    #[serde(default)]
    pub spend_usd: f64,
    #[serde(default)]
    pub updated_at: String,
    #[serde(default = "default_next_seq")]
    pub next_thread_num: u32,
    #[serde(default = "default_next_seq")]
    pub next_word_seq: u32,
    #[serde(flatten)]
    pub extra: BTreeMap<String, Value>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ProjectCheckpoint {
    pub id: String,
    pub project_id: String,
    pub name: String,
    pub saved_at: String,
    pub beat_count: usize,
    pub chapter_count: usize,
    pub snapshot: Project,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Default)]
#[serde(rename_all = "camelCase")]
pub struct StyleEffects {
    #[serde(default)]
    pub sketchiness: f64,
    #[serde(default)]
    pub chromatic_aberration: f64,
    #[serde(default)]
    pub glow: f64,
    #[serde(default)]
    pub grain: f64,
    #[serde(default)]
    pub vignette: f64,
    #[serde(default)]
    pub scanlines: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct StyleKit {
    pub id: String,
    pub name: String,
    #[serde(default)]
    pub bg: String,
    #[serde(default)]
    pub grid_minor: String,
    #[serde(default)]
    pub grid_major: String,
    #[serde(default)]
    pub ink: String,
    #[serde(default)]
    pub accent: String,
    #[serde(default)]
    pub secondary: String,
    #[serde(default)]
    pub tertiary: String,
    #[serde(default)]
    pub highlight: String,
    #[serde(default)]
    pub stroke_width: f64,
    #[serde(default)]
    pub show_grid: bool,
    #[serde(default)]
    pub transparent: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub effects: Option<StyleEffects>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub custom_prompt: Option<String>,
    #[serde(flatten)]
    pub extra: BTreeMap<String, Value>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HealthResponse {
    pub status: String,
    pub version: String,
    pub repo_root: String,
    pub ffmpeg_path: Option<String>,
    pub plugin_health: Vec<PluginHealthItem>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LiveUsageResponse {
    pub fetched_at: String,
    pub cli_accounts: Vec<CliAccountProvider>,
    pub plan_usage: Vec<PlanUsageGroup>,
    pub claude_auth_method: Option<String>,
    pub warnings: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ModelRouting {
    pub storyboard: String,
    pub codegen: String,
    pub vision_qa: String,
    pub style_designer: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct DiscoveredModel {
    pub id: String,
    pub slug: String,
    pub label: String,
    pub provider: String,
    pub provider_label: String,
    pub source: String,
    pub family: Option<String>,
    pub tier: Option<String>,
    pub available: bool,
    pub availability_reason: Option<String>,
    pub recommended_for: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct DiscoveredModelsResponse {
    pub models: Vec<DiscoveredModel>,
    pub recommended_routing: ModelRouting,
    pub sources_checked: Vec<String>,
    pub fetched_at: String,
    pub warnings: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct AccountLoginStatus {
    pub login_id: String,
    pub account_id: String,
    pub status: String,
    pub auth_url: Option<String>,
    pub message: String,
    pub command_hint: String,
    pub signed_in: Option<bool>,
    pub output_tail: Vec<String>,
    pub started_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ProjectFileNode {
    pub name: String,
    pub path: String,
    pub kind: String,
    pub size: Option<u64>,
    pub ext: Option<String>,
    pub children: Option<Vec<ProjectFileNode>>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ProjectFilesResponse {
    pub project_id: String,
    pub root_name: String,
    pub tree: Vec<ProjectFileNode>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ProjectFileContentResponse {
    pub path: String,
    pub kind: String,
    pub mime: String,
    pub size: u64,
    pub editable: bool,
    pub content: Option<String>,
    pub media_url: Option<String>,
}
