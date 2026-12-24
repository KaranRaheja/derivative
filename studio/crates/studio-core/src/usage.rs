use crate::config::{find_binary, resolve_ffmpeg, slugify, StudioPaths};
use crate::models::{
    AccountLoginStatus, CliAccountProvider, DiscoveredModel, DiscoveredModelsResponse,
    LiveUsageResponse, ModelRouting, PlanUsageBucket, PlanUsageGroup, PluginHealthItem,
};
use chrono::{DateTime, Utc};
use serde_json::Value;
use std::collections::{HashMap, HashSet};
use std::process::Stdio;
use std::sync::Arc;
use std::time::Duration;
use tokio::io::{AsyncBufReadExt, BufReader};
use tokio::process::Command;
use tokio::sync::{oneshot, Mutex};
use tokio::time::timeout;
use uuid::Uuid;

const LOGIN_TIMEOUT_SECS: u64 = 180;
const MAX_OUTPUT_TAIL_LINES: usize = 20;

pub async fn run_cmd_timeout(bin: &str, args: &[&str], timeout_secs: u64) -> Option<String> {
    let mut cmd = Command::new(bin);
    cmd.args(args);
    let output = timeout(Duration::from_secs(timeout_secs), cmd.output())
        .await
        .ok()?
        .ok()?;
    if !output.status.success() {
        return None;
    }
    let stdout = String::from_utf8(output.stdout).ok()?;
    let trimmed = stdout.trim().to_string();
    if trimmed.is_empty() {
        None
    } else {
        Some(trimmed)
    }
}

async fn run_cmd_stdout_env_removed(
    bin: &str,
    args: &[&str],
    remove_envs: &[&str],
    timeout_secs: u64,
) -> Option<(bool, String)> {
    let mut cmd = Command::new(bin);
    cmd.args(args);
    for env_key in remove_envs {
        cmd.env_remove(env_key);
    }
    let output = timeout(Duration::from_secs(timeout_secs), cmd.output())
        .await
        .ok()?
        .ok()?;
    let stdout = String::from_utf8_lossy(&output.stdout).trim().to_string();
    let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();
    let text = if !stdout.is_empty() { stdout } else { stderr };
    Some((output.status.success(), text))
}

/// Remove ANSI escape sequences (CSI and OSC) and other non-tab control chars.
fn strip_ansi_escapes(input: &str) -> String {
    let mut out = String::with_capacity(input.len());
    let mut chars = input.chars().peekable();
    while let Some(ch) = chars.next() {
        if ch == '\x1b' {
            match chars.peek().copied() {
                Some('[') => {
                    chars.next();
                    // CSI sequence ends with a byte in 0x40..=0x7E
                    for c in chars.by_ref() {
                        if ('@'..='~').contains(&c) {
                            break;
                        }
                    }
                }
                Some(']') => {
                    chars.next();
                    // OSC sequence ends with BEL (\x07) or ST (\x1b\\)
                    let mut prev_esc = false;
                    for c in chars.by_ref() {
                        if c == '\x07' || (prev_esc && c == '\\') {
                            break;
                        }
                        prev_esc = c == '\x1b';
                    }
                }
                Some(_) => {
                    // Single-character escape sequence
                    chars.next();
                }
                None => break,
            }
        } else if ch == '\t' || !ch.is_control() {
            out.push(ch);
        }
    }
    out
}

/// Extract the first `https://...` URL from text, ignoring ANSI escapes,
/// surrounding quotes/brackets, and trailing unmatched punctuation.
pub fn extract_first_url(text: &str) -> Option<String> {
    let cleaned = strip_ansi_escapes(text);
    let start = cleaned.find("https://")?;
    let mut raw_url = String::new();
    for ch in cleaned[start..].chars() {
        if ch.is_whitespace()
            || ch.is_control()
            || matches!(ch, '"' | '\'' | '<' | '>' | '`')
        {
            break;
        }
        raw_url.push(ch);
    }

    let mut url = raw_url.as_str();
    loop {
        let trimmed = url.trim_end_matches(|c| matches!(c, '.' | ',' | ';' | ':' | '!' | '?'));
        let next = if let Some(stripped) = trimmed.strip_suffix(')') {
            let opens = stripped.chars().filter(|&c| c == '(').count();
            let closes = stripped.chars().filter(|&c| c == ')').count();
            if closes >= opens {
                stripped
            } else {
                trimmed
            }
        } else if let Some(stripped) = trimmed.strip_suffix(']') {
            let opens = stripped.chars().filter(|&c| c == '[').count();
            let closes = stripped.chars().filter(|&c| c == ']').count();
            if closes >= opens {
                stripped
            } else {
                trimmed
            }
        } else if let Some(stripped) = trimmed.strip_suffix('}') {
            let opens = stripped.chars().filter(|&c| c == '{').count();
            let closes = stripped.chars().filter(|&c| c == '}').count();
            if closes >= opens {
                stripped
            } else {
                trimmed
            }
        } else {
            trimmed
        };

        if next.len() == url.len() {
            break;
        }
        url = next;
    }

    let after_scheme = url.strip_prefix("https://")?;
    if after_scheme.is_empty() || !after_scheme.contains('.') && !after_scheme.starts_with("localhost")
    {
        // Reject bare "https://" or degenerate punctuation-only fragments
        return None;
    }
    Some(url.to_string())
}

fn infer_agy_family_tier_roles(slug: &str, label: &str) -> (Option<String>, Option<String>, Vec<String>) {
    let lower_slug = slug.to_ascii_lowercase();
    let lower_label = label.to_ascii_lowercase();

    let family = if lower_slug.contains("orchestrator") || lower_label.contains("orchestrator") {
        Some("Orchestrator".to_string())
    } else if lower_slug.contains("claude") || lower_label.contains("claude") {
        Some("Claude".to_string())
    } else if lower_slug.contains("gemini") || lower_label.contains("gemini") {
        Some("Gemini".to_string())
    } else if lower_slug.contains("gpt") || lower_label.contains("gpt") {
        Some("GPT".to_string())
    } else {
        label
            .split_whitespace()
            .next()
            .filter(|w| !w.is_empty())
            .map(ToOwned::to_owned)
    };

    let tier = if lower_slug.ends_with("-xhigh") || lower_label.contains("(xhigh)") {
        Some("xhigh".to_string())
    } else if lower_slug.ends_with("-high") || lower_label.contains("(high)") {
        Some("high".to_string())
    } else if lower_slug.ends_with("-medium") || lower_label.contains("(medium)") {
        Some("medium".to_string())
    } else if lower_slug.ends_with("-low") || lower_label.contains("(low)") {
        Some("low".to_string())
    } else {
        Some("default".to_string())
    };

    let tier_str = tier.as_deref().unwrap_or("default");
    let mut roles = Vec::new();
    if lower_slug.contains("hydrogen") && matches!(tier_str, "medium" | "high") {
        roles.push("codegen".to_string());
    } else if lower_slug.contains("neon") && matches!(tier_str, "high" | "xhigh") {
        roles.push("storyboarding".to_string());
        roles.push("visionQa".to_string());
    } else if lower_slug.contains("carbon") && tier_str == "high" {
        roles.push("style".to_string());
        roles.push("visionQa".to_string());
    } else if lower_slug.contains("helium") && tier_str == "high" {
        roles.push("visionQa".to_string());
        roles.push("storyboarding".to_string());
    } else if lower_slug.contains("orchestrator") {
        roles.push("storyboarding".to_string());
    } else if lower_slug.contains("claude-sonnet") && matches!(tier_str, "high" | "medium") {
        roles.push("codegen".to_string());
        roles.push("style".to_string());
    } else if lower_slug.contains("claude-opus") && tier_str == "high" {
        roles.push("storyboarding".to_string());
        roles.push("visionQa".to_string());
    }

    (family, tier, roles)
}

pub fn parse_agy_models_output(raw: &str, agy_signed_in: bool) -> Vec<DiscoveredModel> {
    let mut models = Vec::new();
    let mut seen = HashSet::new();
    let normalized = raw.replace('\r', "\n");

    for raw_line in normalized.lines() {
        let line = strip_ansi_escapes(raw_line);
        let Some((left, right)) = line.split_once('\t') else {
            continue;
        };
        let slug = left.trim();
        let label = right.trim();
        if slug.is_empty() || slug.chars().any(char::is_whitespace) {
            continue;
        }
        if !seen.insert(slug.to_string()) {
            continue;
        }
        let display_label = if label.is_empty() { slug } else { label };
        let (family, tier, recommended_for) = infer_agy_family_tier_roles(slug, display_label);

        models.push(DiscoveredModel {
            id: format!("agy/{slug}"),
            slug: slug.to_string(),
            label: display_label.to_string(),
            provider: "antigravity_cli".to_string(),
            provider_label: "Google Antigravity".to_string(),
            source: "cli".to_string(),
            family,
            tier,
            available: agy_signed_in,
            availability_reason: if agy_signed_in {
                None
            } else {
                Some("Sign in with Antigravity CLI ('agy login')".to_string())
            },
            recommended_for,
        });
    }

    models
}

pub fn parse_ollama_list_output(raw: &str) -> Vec<DiscoveredModel> {
    let mut models = Vec::new();
    let mut seen = HashSet::new();

    for raw_line in raw.replace('\r', "\n").lines() {
        let line = strip_ansi_escapes(raw_line);
        let trimmed = line.trim();
        if trimmed.is_empty() {
            continue;
        }
        let Some(tag) = trimmed.split_whitespace().next() else {
            continue;
        };
        if tag.eq_ignore_ascii_case("NAME") {
            continue;
        }
        if !seen.insert(tag.to_string()) {
            continue;
        }
        let family = tag
            .split(':')
            .next()
            .filter(|s| !s.is_empty())
            .map(ToOwned::to_owned);
        let lower = tag.to_ascii_lowercase();
        let mut recommended_for = Vec::new();
        if lower.contains("coder") || lower.contains("code") {
            recommended_for.push("codegen".to_string());
        }
        if lower.contains("llava") || lower.contains("vision") || lower.contains("-vl") {
            recommended_for.push("visionQa".to_string());
        }

        models.push(DiscoveredModel {
            id: format!("ollama/{tag}"),
            slug: tag.to_string(),
            label: tag.to_string(),
            provider: "ollama".to_string(),
            provider_label: "Ollama (Local)".to_string(),
            source: "local".to_string(),
            family,
            tier: Some("local".to_string()),
            available: true,
            availability_reason: None,
            recommended_for,
        });
    }

    models
}

pub fn compute_recommended_routing(models: &[DiscoveredModel]) -> ModelRouting {
    let pick = |preferred: &[&str], role_tag: &str, fallback: &str| -> String {
        for cand in preferred {
            if models.iter().any(|m| m.available && m.id == *cand) {
                return (*cand).to_string();
            }
        }
        if let Some(m) = models
            .iter()
            .find(|m| m.available && m.recommended_for.iter().any(|r| r == role_tag))
        {
            return m.id.clone();
        }
        if let Some(m) = models.iter().find(|m| m.available) {
            return m.id.clone();
        }
        fallback.to_string()
    };

    ModelRouting {
        storyboard: pick(
            &[
                "agy/gemini-4-neon-high",
                "agy/gemini-helium-high",
                "agy/claude-opus-5-5-high",
                "claude-cli/sonnet",
                "agy/gemini-pro-orchestrator-neon",
                "anthropic/claude-sonnet-4-5",
                "gemini/gemini-2.5-flash",
                "openai/gpt-4.1",
            ],
            "storyboarding",
            "agy/gemini-4-neon-high",
        ),
        codegen: pick(
            &[
                "agy/gemini-4-hydrogen-medium",
                "agy/claude-sonnet-5-5-high",
                "claude-cli/sonnet",
                "agy/gemini-4-hydrogen-high",
                "agy/gemini-4-neon-high",
                "anthropic/claude-sonnet-4-5",
                "gemini/gemini-2.5-flash",
                "openai/gpt-4.1",
            ],
            "codegen",
            "agy/gemini-4-hydrogen-medium",
        ),
        vision_qa: pick(
            &[
                "agy/gemini-4-neon-high",
                "agy/gemini-helium-high",
                "agy/gemini-4-carbon-high",
                "agy/claude-sonnet-5-5-high",
                "claude-cli/sonnet",
                "gemini/gemini-2.5-flash",
                "anthropic/claude-sonnet-4-5",
                "openai/gpt-4.1",
            ],
            "visionQa",
            "agy/gemini-helium-high",
        ),
        style_designer: pick(
            &[
                "agy/gemini-4-carbon-high",
                "agy/claude-sonnet-5-5-high",
                "agy/gemini-4-neon-high",
                "claude-cli/sonnet",
                "anthropic/claude-sonnet-4-5",
                "gemini/gemini-2.5-flash",
                "openai/gpt-4.1",
            ],
            "style",
            "agy/gemini-4-carbon-high",
        ),
    }
}

fn parse_agy_login_status(raw: &str, exit_success: bool) -> (bool, Option<String>) {
    if !exit_success {
        return (false, None);
    }
    let cleaned = strip_ansi_escapes(raw);
    let line = cleaned.lines().next().unwrap_or("").trim();
    if let Some(rest) = line.strip_prefix("Signed in as ") {
        let label = rest.trim_end_matches('.').trim();
        if !label.is_empty() {
            return (true, Some(label.to_string()));
        }
    }
    (true, None)
}

fn env_key_present(var_name: &str) -> bool {
    std::env::var(var_name)
        .ok()
        .map(|v| !v.trim().is_empty())
        .unwrap_or(false)
}

fn claude_cli_models(installed: bool, signed_in: bool) -> Vec<DiscoveredModel> {
    let reason = if !installed {
        Some("Install Claude CLI to enable".to_string())
    } else if !signed_in {
        Some("Sign in with Claude CLI ('env -u ANTHROPIC_API_KEY claude auth login --claudeai')".to_string())
    } else {
        None
    };

    let entries = [
        ("sonnet", "Claude Sonnet (CLI)", "default", vec!["storyboarding", "codegen", "visionQa", "style"]),
        ("opus", "Claude Opus (CLI)", "high", vec!["storyboarding", "visionQa"]),
        ("haiku", "Claude Haiku (CLI)", "low", vec!["codegen"]),
    ];

    entries
        .into_iter()
        .map(|(slug, label, tier, roles)| DiscoveredModel {
            id: format!("claude-cli/{slug}"),
            slug: slug.to_string(),
            label: label.to_string(),
            provider: "claude_cli".to_string(),
            provider_label: "Claude Code CLI".to_string(),
            source: "cli".to_string(),
            family: Some("Claude".to_string()),
            tier: Some(tier.to_string()),
            available: installed && signed_in,
            availability_reason: reason.clone(),
            recommended_for: roles.into_iter().map(ToOwned::to_owned).collect(),
        })
        .collect()
}

fn env_api_models() -> Vec<DiscoveredModel> {
    let has_anthropic = env_key_present("ANTHROPIC_API_KEY");
    let has_gemini = env_key_present("GEMINI_API_KEY") || env_key_present("GOOGLE_API_KEY");
    let has_openai = env_key_present("OPENAI_API_KEY");

    vec![
        DiscoveredModel {
            id: "anthropic/claude-sonnet-4-5".to_string(),
            slug: "claude-sonnet-4-5".to_string(),
            label: "Claude Sonnet 4.5 (API)".to_string(),
            provider: "anthropic".to_string(),
            provider_label: "Anthropic API".to_string(),
            source: "api_key".to_string(),
            family: Some("Claude".to_string()),
            tier: Some("default".to_string()),
            available: has_anthropic,
            availability_reason: if has_anthropic {
                None
            } else {
                Some("ANTHROPIC_API_KEY not set".to_string())
            },
            recommended_for: vec![
                "storyboarding".to_string(),
                "codegen".to_string(),
                "visionQa".to_string(),
                "style".to_string(),
            ],
        },
        DiscoveredModel {
            id: "gemini/gemini-2.5-flash".to_string(),
            slug: "gemini-2.5-flash".to_string(),
            label: "Gemini 2.5 Flash (API)".to_string(),
            provider: "gemini".to_string(),
            provider_label: "Gemini API".to_string(),
            source: "api_key".to_string(),
            family: Some("Gemini".to_string()),
            tier: Some("default".to_string()),
            available: has_gemini,
            availability_reason: if has_gemini {
                None
            } else {
                Some("GEMINI_API_KEY not set".to_string())
            },
            recommended_for: vec!["visionQa".to_string(), "codegen".to_string()],
        },
        DiscoveredModel {
            id: "openai/gpt-4.1".to_string(),
            slug: "gpt-4.1".to_string(),
            label: "GPT-4.1 (API)".to_string(),
            provider: "openai".to_string(),
            provider_label: "OpenAI API".to_string(),
            source: "api_key".to_string(),
            family: Some("GPT".to_string()),
            tier: Some("default".to_string()),
            available: has_openai,
            availability_reason: if has_openai {
                None
            } else {
                Some("OPENAI_API_KEY not set".to_string())
            },
            recommended_for: vec!["storyboarding".to_string(), "codegen".to_string()],
        },
    ]
}

fn format_reset_label(reset_time: Option<&str>, now: DateTime<Utc>) -> String {
    let Some(raw) = reset_time.map(str::trim).filter(|s| !s.is_empty()) else {
        return "—".to_string();
    };
    let Ok(parsed) = DateTime::parse_from_rfc3339(raw) else {
        return "—".to_string();
    };
    let diff = parsed.with_timezone(&Utc) - now;
    if diff.num_seconds() <= 0 {
        return "Soon".to_string();
    }
    let total_mins = (diff.num_seconds() + 59) / 60;
    let days = total_mins / (60 * 24);
    let hours = (total_mins % (60 * 24)) / 60;
    let mins = total_mins % 60;

    if days > 0 {
        format!("{days}d {hours}h")
    } else if hours > 0 {
        format!("{hours}h {mins}m")
    } else {
        format!("{mins}m")
    }
}

pub fn parse_agy_usage_json(raw: &str, now: DateTime<Utc>) -> Vec<PlanUsageGroup> {
    let Ok(root) = serde_json::from_str::<Value>(raw) else {
        return Vec::new();
    };
    let Some(groups) = root
        .pointer("/command/data/groups")
        .and_then(Value::as_array)
    else {
        return Vec::new();
    };

    let mut out = Vec::new();
    for group in groups {
        let name = group
            .get("name")
            .and_then(Value::as_str)
            .unwrap_or("Models");
        let (id, title, models_hint) = match name {
            "Gemini Models" => (
                "agy_gemini".to_string(),
                "Gemini".to_string(),
                "Gemini 4 Neon, Carbon, Helium, Hydrogen, Orchestrator".to_string(),
            ),
            "Claude and GPT models" => (
                "agy_3p".to_string(),
                "AGY 3P".to_string(),
                "Claude / GPT models via Antigravity".to_string(),
            ),
            other => (
                format!("agy_{}", slugify(other)),
                other.to_string(),
                group
                    .get("description")
                    .and_then(Value::as_str)
                    .unwrap_or("")
                    .to_string(),
            ),
        };

        let mut buckets = Vec::new();
        if let Some(raw_buckets) = group.get("buckets").and_then(Value::as_array) {
            for b in raw_buckets {
                let window = b.get("window").and_then(Value::as_str).unwrap_or("5h");
                let label = match window {
                    "5h" => "5h",
                    "weekly" => "Wk",
                    other => other,
                };
                let remaining_fraction = b
                    .get("remaining_fraction")
                    .and_then(Value::as_f64)
                    .unwrap_or(0.0);
                let remaining_pct = (remaining_fraction * 100.0).round().clamp(0.0, 100.0) as u32;
                let reset_label = format_reset_label(b.get("reset_time").and_then(Value::as_str), now);
                let bucket_id = b
                    .get("id")
                    .and_then(Value::as_str)
                    .map(ToOwned::to_owned)
                    .unwrap_or_else(|| format!("{id}_{window}"));

                buckets.push(PlanUsageBucket {
                    id: bucket_id,
                    label: label.to_string(),
                    window: window.to_string(),
                    remaining_pct,
                    reset_label,
                });
            }
        }

        // Order 5h bucket before weekly bucket when both are present.
        buckets.sort_by_key(|b| match b.window.as_str() {
            "5h" => 0,
            "weekly" => 1,
            _ => 2,
        });

        out.push(PlanUsageGroup {
            id,
            provider_id: "antigravity_cli".to_string(),
            title,
            models_hint,
            mode: "quota".to_string(),
            buckets: Some(buckets),
            auth_note: None,
        });
    }

    out
}

pub fn parse_claude_auth_status(raw: &str) -> (bool, Option<String>, PlanUsageGroup) {
    let parsed = serde_json::from_str::<Value>(raw).ok();
    let logged_in = parsed
        .as_ref()
        .and_then(|v| v.get("loggedIn"))
        .and_then(Value::as_bool)
        .unwrap_or(false);
    let auth_method = parsed
        .as_ref()
        .and_then(|v| v.get("authMethod"))
        .and_then(Value::as_str)
        .map(ToOwned::to_owned);
    let _api_key_source = parsed
        .as_ref()
        .and_then(|v| v.get("apiKeySource"))
        .and_then(Value::as_str);

    let (mode, auth_note) = if auth_method.as_deref() == Some("api_key") {
        (
            "api_key".to_string(),
            Some("Using ANTHROPIC_API_KEY (run 'claude auth login' to use Claude subscription quota)".to_string()),
        )
    } else if logged_in {
        (
            "quota".to_string(),
            Some("Signed in via Claude subscription (CLI quota)".to_string()),
        )
    } else {
        (
            "quota".to_string(),
            Some("Not signed in — run 'claude auth login'".to_string()),
        )
    };

    let group = PlanUsageGroup {
        id: "claude_cli".to_string(),
        provider_id: "claude_cli".to_string(),
        title: "Claude Code".to_string(),
        models_hint: "Claude Sonnet / Opus via Claude CLI".to_string(),
        mode,
        buckets: None,
        auth_note,
    };

    (logged_in, auth_method, group)
}

async fn probe_agy(now: DateTime<Utc>) -> (CliAccountProvider, Vec<PlanUsageGroup>, Vec<String>) {
    let mut warnings = Vec::new();
    let path_opt = tokio::task::spawn_blocking(|| find_binary("agy"))
        .await
        .ok()
        .flatten();
    let detected_path = path_opt
        .as_ref()
        .map(|p| p.display().to_string())
        .unwrap_or_default();

    let (version, signed_in, account_label, groups, quota_summary, models) =
        if let Some(ref bin) = path_opt {
            let bin_str = bin.to_string_lossy().to_string();
            let (ver_out, status_out, usage_out, models_out) = tokio::join!(
                run_cmd_timeout(&bin_str, &["--version"], 5),
                run_cmd_stdout_env_removed(&bin_str, &["login", "--status"], &[], 8),
                run_cmd_timeout(&bin_str, &["usage", "--json"], 10),
                run_cmd_timeout(&bin_str, &["models"], 15),
            );
            let ver = ver_out
                .map(|s| s.lines().next().unwrap_or(&s).trim().to_string())
                .unwrap_or_else(|| "unknown".to_string());

            let (status_signed_in, status_label) = match status_out {
                Some((ok, raw)) => parse_agy_login_status(&raw, ok),
                None => (false, None),
            };

            let (usage_signed_in, groups, summary) = match usage_out {
                Some(raw) => {
                    let parsed = parse_agy_usage_json(&raw, now);
                    if parsed.is_empty() {
                        warnings.push("Failed to parse output from 'agy usage --json'".to_string());
                        (false, Vec::new(), "Usage unavailable".to_string())
                    } else {
                        (
                            true,
                            parsed,
                            "Plan quota via agy CLI · agy usage".to_string(),
                        )
                    }
                }
                None => {
                    if status_signed_in {
                        warnings.push("Could not read live quota from 'agy usage --json'".to_string());
                        (true, Vec::new(), "Signed in (usage unavailable)".to_string())
                    } else {
                        (false, Vec::new(), "Sign in with 'agy login'".to_string())
                    }
                }
            };

            let is_signed_in = status_signed_in || usage_signed_in;
            let acct_label = status_label
                .unwrap_or_else(|| "Google Account (Antigravity)".to_string());

            let discovered = models_out
                .as_deref()
                .map(|raw| parse_agy_models_output(raw, is_signed_in))
                .unwrap_or_default();
            let model_ids: Vec<String> = discovered.into_iter().map(|m| m.id).collect();

            (ver, is_signed_in, acct_label, groups, summary, model_ids)
        } else {
            warnings.push("Binary 'agy' not found on PATH".to_string());
            (
                "not installed".to_string(),
                false,
                "Google Account (Antigravity)".to_string(),
                Vec::new(),
                "Install Antigravity CLI to enable".to_string(),
                Vec::new(),
            )
        };

    let provider = CliAccountProvider {
        id: "antigravity_cli".to_string(),
        name: "Google Antigravity".to_string(),
        binary: "agy".to_string(),
        detected_path,
        version,
        enabled: path_opt.is_some(),
        signed_in,
        account_label,
        login_command: "agy login".to_string(),
        no_browser_login_command: Some("agy login --no-browser".to_string()),
        status_command: "agy login --status".to_string(),
        logout_command: "agy logout".to_string(),
        quota_summary,
        models,
    };

    (provider, groups, warnings)
}

async fn probe_claude() -> (
    CliAccountProvider,
    Option<String>,
    PlanUsageGroup,
    Vec<String>,
) {
    let mut warnings = Vec::new();
    let path_opt = tokio::task::spawn_blocking(|| find_binary("claude"))
        .await
        .ok()
        .flatten();
    let detected_path = path_opt
        .as_ref()
        .map(|p| p.display().to_string())
        .unwrap_or_default();

    let (version, signed_in, auth_method, group, quota_summary) = if let Some(ref bin) = path_opt {
        let bin_str = bin.to_string_lossy().to_string();
        let (ver_out, status_out) = tokio::join!(
            run_cmd_timeout(&bin_str, &["--version"], 5),
            run_cmd_stdout_env_removed(
                &bin_str,
                &["auth", "status"],
                &["ANTHROPIC_API_KEY"],
                8,
            ),
        );
        let ver = ver_out
            .map(|s| s.lines().next().unwrap_or(&s).trim().to_string())
            .unwrap_or_else(|| "unknown".to_string());

        match status_out {
            Some((_, raw)) if !raw.is_empty() => {
                let (logged_in, method, grp) = parse_claude_auth_status(&raw);
                let summary = if method.as_deref() == Some("api_key") {
                    "Using ANTHROPIC_API_KEY".to_string()
                } else if logged_in {
                    "Plan quota via Claude CLI · $0.00 API".to_string()
                } else {
                    "Not signed in".to_string()
                };
                (ver, logged_in, method, grp, summary)
            }
            _ => {
                warnings.push("Could not read auth status from 'claude auth status'".to_string());
                let grp = PlanUsageGroup {
                    id: "claude_cli".to_string(),
                    provider_id: "claude_cli".to_string(),
                    title: "Claude Code".to_string(),
                    models_hint: "Claude Sonnet / Opus via Claude CLI".to_string(),
                    mode: "quota".to_string(),
                    buckets: None,
                    auth_note: Some("Auth status unavailable (timed out or errored)".to_string()),
                };
                (ver, false, None, grp, "Auth status unavailable".to_string())
            }
        }
    } else {
        warnings.push("Binary 'claude' not found on PATH".to_string());
        let grp = PlanUsageGroup {
            id: "claude_cli".to_string(),
            provider_id: "claude_cli".to_string(),
            title: "Claude Code".to_string(),
            models_hint: "Claude Sonnet / Opus via Claude CLI".to_string(),
            mode: "quota".to_string(),
            buckets: None,
            auth_note: Some("Binary 'claude' not found on PATH".to_string()),
        };
        (
            "not installed".to_string(),
            false,
            None,
            grp,
            "Install Claude CLI to enable".to_string(),
        )
    };

    let installed = path_opt.is_some();
    let models = claude_cli_models(installed, signed_in)
        .into_iter()
        .map(|m| m.id)
        .collect();

    let provider = CliAccountProvider {
        id: "claude_cli".to_string(),
        name: "Claude Code".to_string(),
        binary: "claude".to_string(),
        detected_path,
        version,
        enabled: installed,
        signed_in,
        account_label: "Claude Account (CLI)".to_string(),
        login_command: "env -u ANTHROPIC_API_KEY claude auth login --claudeai".to_string(),
        no_browser_login_command: None,
        status_command: "env -u ANTHROPIC_API_KEY claude auth status".to_string(),
        logout_command: "env -u ANTHROPIC_API_KEY claude auth logout".to_string(),
        quota_summary,
        models,
    };

    (provider, auth_method, group, warnings)
}

pub async fn discover_models() -> DiscoveredModelsResponse {
    let now = Utc::now();
    let (agy_bin, claude_bin, ollama_bin) = tokio::join!(
        tokio::task::spawn_blocking(|| find_binary("agy")),
        tokio::task::spawn_blocking(|| find_binary("claude")),
        tokio::task::spawn_blocking(|| find_binary("ollama")),
    );
    let agy_bin = agy_bin.ok().flatten();
    let claude_bin = claude_bin.ok().flatten();
    let ollama_bin = ollama_bin.ok().flatten();

    let agy_future = async {
        let mut sources = Vec::new();
        let mut warnings = Vec::new();
        let mut models = Vec::new();
        if let Some(ref bin) = agy_bin {
            sources.push("agy models".to_string());
            let bin_str = bin.to_string_lossy().to_string();
            let (status_out, models_out) = tokio::join!(
                run_cmd_stdout_env_removed(&bin_str, &["login", "--status"], &[], 8),
                run_cmd_timeout(&bin_str, &["models"], 15),
            );
            let signed_in = match status_out {
                Some((ok, raw)) => parse_agy_login_status(&raw, ok).0,
                None => false,
            };
            match models_out {
                Some(raw) => {
                    models = parse_agy_models_output(&raw, signed_in);
                    if models.is_empty() {
                        warnings.push("No models parsed from 'agy models'".to_string());
                    }
                }
                None => {
                    warnings.push("Failed or timed out running 'agy models'".to_string());
                }
            }
        }
        (models, sources, warnings)
    };

    let claude_future = async {
        let mut sources = Vec::new();
        let mut warnings = Vec::new();
        let installed = claude_bin.is_some();
        let signed_in = if let Some(ref bin) = claude_bin {
            sources.push("claude auth status".to_string());
            let bin_str = bin.to_string_lossy().to_string();
            match run_cmd_stdout_env_removed(
                &bin_str,
                &["auth", "status"],
                &["ANTHROPIC_API_KEY"],
                8,
            )
            .await
            {
                Some((_, raw)) if !raw.is_empty() => parse_claude_auth_status(&raw).0,
                _ => {
                    warnings.push("Could not read auth status from 'claude auth status'".to_string());
                    false
                }
            }
        } else {
            false
        };
        let models = claude_cli_models(installed, signed_in);
        (models, sources, warnings)
    };

    let ollama_future = async {
        let mut sources = Vec::new();
        let mut warnings = Vec::new();
        let mut models = Vec::new();
        if let Some(ref bin) = ollama_bin {
            sources.push("ollama list".to_string());
            let bin_str = bin.to_string_lossy().to_string();
            match run_cmd_stdout_env_removed(&bin_str, &["list"], &[], 5).await {
                Some((true, raw)) => {
                    models = parse_ollama_list_output(&raw);
                }
                Some((false, _)) | None => {
                    warnings.push("Ollama binary found but 'ollama list' failed or is unreachable".to_string());
                }
            }
        }
        (models, sources, warnings)
    };

    let (
        (agy_models, agy_sources, agy_warnings),
        (claude_models, claude_sources, claude_warnings),
        (ollama_models, ollama_sources, ollama_warnings),
    ) = tokio::join!(agy_future, claude_future, ollama_future);

    let mut models = Vec::new();
    models.extend(agy_models);
    models.extend(claude_models);
    models.extend(ollama_models);
    models.extend(env_api_models());

    let mut sources_checked = Vec::new();
    sources_checked.extend(agy_sources);
    sources_checked.extend(claude_sources);
    sources_checked.extend(ollama_sources);
    sources_checked.push("env".to_string());

    let mut warnings = Vec::new();
    warnings.extend(agy_warnings);
    warnings.extend(claude_warnings);
    warnings.extend(ollama_warnings);

    let recommended_routing = compute_recommended_routing(&models);

    DiscoveredModelsResponse {
        models,
        recommended_routing,
        sources_checked,
        fetched_at: now.to_rfc3339(),
        warnings,
    }
}

pub fn normalize_account_id(raw: &str) -> Result<&'static str, String> {
    match raw.trim().to_ascii_lowercase().as_str() {
        "antigravity_cli" | "agy" => Ok("antigravity_cli"),
        "claude_cli" | "claude" => Ok("claude_cli"),
        other => Err(format!(
            "Unsupported CLI account '{other}'. Expected 'antigravity_cli', 'agy', 'claude_cli', or 'claude'."
        )),
    }
}

fn push_output_tail(tail: &mut Vec<String>, line: String) {
    let cleaned = strip_ansi_escapes(&line).trim().to_string();
    if cleaned.is_empty() {
        return;
    }
    tail.push(cleaned);
    if tail.len() > MAX_OUTPUT_TAIL_LINES {
        let excess = tail.len() - MAX_OUTPUT_TAIL_LINES;
        tail.drain(0..excess);
    }
}

#[derive(Clone, Default)]
pub struct LoginManager {
    sessions: Arc<Mutex<HashMap<String, AccountLoginStatus>>>,
    active_cancels: Arc<Mutex<HashMap<String, oneshot::Sender<()>>>>,
}

impl LoginManager {
    pub fn new() -> Self {
        Self::default()
    }

    pub async fn start_login(
        &self,
        raw_account_id: &str,
        no_browser: bool,
    ) -> Result<AccountLoginStatus, String> {
        let account_id = normalize_account_id(raw_account_id)?;
        let binary = if account_id == "antigravity_cli" {
            "agy"
        } else {
            "claude"
        };
        let bin_path = tokio::task::spawn_blocking(move || find_binary(binary))
            .await
            .ok()
            .flatten()
            .ok_or_else(|| format!("Binary '{binary}' not found on PATH"))?;

        // Cancel any previous in-flight login attempt for the same account.
        if let Some(prev_tx) = self.active_cancels.lock().await.remove(account_id) {
            let _ = prev_tx.send(());
        }

        let mut cmd = Command::new(&bin_path);
        let command_hint = if account_id == "antigravity_cli" {
            cmd.arg("login");
            if no_browser {
                cmd.arg("--no-browser");
                "agy login --no-browser".to_string()
            } else {
                "agy login".to_string()
            }
        } else {
            cmd.env_remove("ANTHROPIC_API_KEY")
                .arg("auth")
                .arg("login")
                .arg("--claudeai");
            "env -u ANTHROPIC_API_KEY claude auth login --claudeai".to_string()
        };

        cmd.stdin(Stdio::null())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .kill_on_drop(true);

        let mut child = cmd
            .spawn()
            .map_err(|e| format!("Failed to launch '{command_hint}': {e}"))?;

        let stdout = child.stdout.take();
        let stderr = child.stderr.take();

        let login_id = Uuid::new_v4().to_string();
        let now = Utc::now().to_rfc3339();
        let initial = AccountLoginStatus {
            login_id: login_id.clone(),
            account_id: account_id.to_string(),
            status: "starting".to_string(),
            auth_url: None,
            message: format!("Starting sign-in via '{command_hint}'..."),
            command_hint: command_hint.clone(),
            signed_in: None,
            output_tail: Vec::new(),
            started_at: now.clone(),
            updated_at: now,
        };

        self.sessions
            .lock()
            .await
            .insert(login_id.clone(), initial.clone());

        let (cancel_tx, mut cancel_rx) = oneshot::channel::<()>();
        self.active_cancels
            .lock()
            .await
            .insert(account_id.to_string(), cancel_tx);

        let sessions_for_out = self.sessions.clone();
        let login_id_for_out = login_id.clone();
        let stdout_task = stdout.map(|pipe| {
            tokio::spawn(async move {
                let mut lines = BufReader::new(pipe).lines();
                while let Ok(Some(line)) = lines.next_line().await {
                    let url = extract_first_url(&line);
                    let mut map = sessions_for_out.lock().await;
                    if let Some(st) = map.get_mut(&login_id_for_out) {
                        push_output_tail(&mut st.output_tail, line);
                        if st.auth_url.is_none() {
                            if let Some(found) = url {
                                st.auth_url = Some(found);
                                if st.status == "starting" {
                                    st.status = "awaiting_browser".to_string();
                                    st.message =
                                        "Open the sign-in URL in your browser to finish authenticating."
                                            .to_string();
                                }
                            }
                        }
                        st.updated_at = Utc::now().to_rfc3339();
                    }
                }
            })
        });

        let sessions_for_err = self.sessions.clone();
        let login_id_for_err = login_id.clone();
        let stderr_task = stderr.map(|pipe| {
            tokio::spawn(async move {
                let mut lines = BufReader::new(pipe).lines();
                while let Ok(Some(line)) = lines.next_line().await {
                    let url = extract_first_url(&line);
                    let mut map = sessions_for_err.lock().await;
                    if let Some(st) = map.get_mut(&login_id_for_err) {
                        push_output_tail(&mut st.output_tail, line);
                        if st.auth_url.is_none() {
                            if let Some(found) = url {
                                st.auth_url = Some(found);
                                if st.status == "starting" {
                                    st.status = "awaiting_browser".to_string();
                                    st.message =
                                        "Open the sign-in URL in your browser to finish authenticating."
                                            .to_string();
                                }
                            }
                        }
                        st.updated_at = Utc::now().to_rfc3339();
                    }
                }
            })
        });

        let sessions = self.sessions.clone();
        let active_cancels = self.active_cancels.clone();
        let login_id_task = login_id.clone();
        let account_id_owned = account_id.to_string();
        let bin_str = bin_path.to_string_lossy().to_string();

        tokio::spawn(async move {
            let sleep = tokio::time::sleep(Duration::from_secs(LOGIN_TIMEOUT_SECS));
            tokio::pin!(sleep);

            let outcome = tokio::select! {
                res = child.wait() => {
                    Ok(res)
                }
                _ = &mut sleep => {
                    let _ = child.kill().await;
                    Err("timeout")
                }
                _ = &mut cancel_rx => {
                    let _ = child.kill().await;
                    Err("cancelled")
                }
            };

            if let Some(t) = stdout_task {
                let _ = timeout(Duration::from_secs(2), t).await;
            }
            if let Some(t) = stderr_task {
                let _ = timeout(Duration::from_secs(2), t).await;
            }

            {
                let mut cancels = active_cancels.lock().await;
                cancels.remove(&account_id_owned);
            }

            match outcome {
                Err("timeout") => {
                    let mut map = sessions.lock().await;
                    if let Some(st) = map.get_mut(&login_id_task) {
                        st.status = "failed".to_string();
                        st.signed_in = Some(false);
                        st.message = format!(
                            "Sign-in timed out after {LOGIN_TIMEOUT_SECS}s. Run '{command_hint}' in a terminal."
                        );
                        st.updated_at = Utc::now().to_rfc3339();
                    }
                }
                Err(_) => {
                    let mut map = sessions.lock().await;
                    if let Some(st) = map.get_mut(&login_id_task) {
                        st.status = "cancelled".to_string();
                        st.message = "Sign-in attempt cancelled.".to_string();
                        st.updated_at = Utc::now().to_rfc3339();
                    }
                }
                Ok(wait_res) => {
                    let exited_ok = wait_res.map(|s| s.success()).unwrap_or(false);
                    let verified_signed_in = if account_id_owned == "antigravity_cli" {
                        match run_cmd_stdout_env_removed(&bin_str, &["login", "--status"], &[], 8)
                            .await
                        {
                            Some((ok, raw)) => parse_agy_login_status(&raw, ok).0,
                            None => false,
                        }
                    } else {
                        match run_cmd_stdout_env_removed(
                            &bin_str,
                            &["auth", "status"],
                            &["ANTHROPIC_API_KEY"],
                            8,
                        )
                        .await
                        {
                            Some((_, raw)) if !raw.is_empty() => parse_claude_auth_status(&raw).0,
                            _ => false,
                        }
                    };

                    let mut map = sessions.lock().await;
                    if let Some(st) = map.get_mut(&login_id_task) {
                        st.signed_in = Some(verified_signed_in);
                        if verified_signed_in {
                            st.status = "succeeded".to_string();
                            st.message = "Signed in successfully.".to_string();
                        } else {
                            st.status = "failed".to_string();
                            st.message = if exited_ok {
                                format!(
                                    "Sign-in command exited without an active session. Try '{command_hint}' in a terminal."
                                )
                            } else {
                                format!(
                                    "Sign-in did not complete. Try running '{command_hint}' in a terminal."
                                )
                            };
                        }
                        st.updated_at = Utc::now().to_rfc3339();
                    }
                }
            }
        });

        Ok(initial)
    }

    pub async fn get_login_status(&self, login_id: &str) -> Option<AccountLoginStatus> {
        self.sessions.lock().await.get(login_id).cloned()
    }

    pub async fn logout_account(&self, raw_account_id: &str) -> Result<LiveUsageResponse, String> {
        let account_id = normalize_account_id(raw_account_id)?;
        let binary = if account_id == "antigravity_cli" {
            "agy"
        } else {
            "claude"
        };
        let bin_path = tokio::task::spawn_blocking(move || find_binary(binary))
            .await
            .ok()
            .flatten()
            .ok_or_else(|| format!("Binary '{binary}' not found on PATH"))?;
        let bin_str = bin_path.to_string_lossy().to_string();

        // Cancel any active login attempt for this account before logging out.
        if let Some(prev_tx) = self.active_cancels.lock().await.remove(account_id) {
            let _ = prev_tx.send(());
        }

        let res = if account_id == "antigravity_cli" {
            run_cmd_stdout_env_removed(&bin_str, &["logout"], &[], 15).await
        } else {
            run_cmd_stdout_env_removed(
                &bin_str,
                &["auth", "logout"],
                &["ANTHROPIC_API_KEY"],
                15,
            )
            .await
        };

        match res {
            Some((true, _)) => Ok(inspect_live_usage().await),
            Some((false, msg)) => Err(if msg.is_empty() {
                format!("Logout failed for '{account_id}'")
            } else {
                format!("Logout failed for '{account_id}': {msg}")
            }),
            None => Err(format!("Logout timed out for '{account_id}'")),
        }
    }
}

pub async fn inspect_live_usage() -> LiveUsageResponse {
    let now = Utc::now();
    let (
        (agy_provider, agy_groups, mut agy_warnings),
        (claude_provider, claude_auth_method, claude_group, claude_warnings),
    ) = tokio::join!(probe_agy(now), probe_claude());

    let mut plan_usage = agy_groups;
    plan_usage.push(claude_group);
    agy_warnings.extend(claude_warnings);

    LiveUsageResponse {
        fetched_at: now.to_rfc3339(),
        cli_accounts: vec![claude_provider, agy_provider],
        plan_usage,
        claude_auth_method,
        warnings: agy_warnings,
    }
}

pub async fn inspect_plugin_health(paths: &StudioPaths) -> (Option<String>, Vec<PluginHealthItem>) {
    let repo_root = paths.repo_root.clone();
    let repo_root_str = repo_root.to_string_lossy().to_string();

    let skia_args = [
        "run",
        "--project",
        repo_root_str.as_str(),
        "python",
        "-c",
        "import skia; print('ok')",
    ];
    let (skia_ok, ffmpeg_path) = tokio::join!(
        run_cmd_timeout("uv", &skia_args, 10),
        tokio::task::spawn_blocking(move || resolve_ffmpeg(&repo_root)),
    );
    let ffmpeg_path = ffmpeg_path.ok().flatten();
    let ffmpeg_str = ffmpeg_path.as_ref().map(|p| p.display().to_string());

    let skia_item = if skia_ok.is_some() {
        PluginHealthItem {
            id: "skia".to_string(),
            name: "Skia Python Engine".to_string(),
            runtime: "uv · animator".to_string(),
            status: "healthy".to_string(),
            detail: "skia-python import succeeded".to_string(),
        }
    } else {
        PluginHealthItem {
            id: "skia".to_string(),
            name: "Skia Python Engine".to_string(),
            runtime: "uv · animator".to_string(),
            status: "warning".to_string(),
            detail: "Could not import skia via uv".to_string(),
        }
    };

    let manim_venv = paths.repo_root.join("plugins").join("renderers").join("manim").join(".venv");
    let manim_item = if manim_venv.exists() {
        PluginHealthItem {
            id: "manim".to_string(),
            name: "Manim CE Plugin".to_string(),
            runtime: "plugins/renderers/manim".to_string(),
            status: "healthy".to_string(),
            detail: "Virtualenv detected".to_string(),
        }
    } else {
        PluginHealthItem {
            id: "manim".to_string(),
            name: "Manim CE Plugin".to_string(),
            runtime: "plugins/renderers/manim".to_string(),
            status: "warning".to_string(),
            detail: "Not installed yet (M3)".to_string(),
        }
    };

    let whisperx_venv = paths.repo_root.join("plugins").join("speech").join(".venv");
    let whisperx_item = if whisperx_venv.exists() {
        PluginHealthItem {
            id: "whisperx".to_string(),
            name: "WhisperX + Kokoro".to_string(),
            runtime: "plugins/speech".to_string(),
            status: "healthy".to_string(),
            detail: "Virtualenv detected".to_string(),
        }
    } else {
        PluginHealthItem {
            id: "whisperx".to_string(),
            name: "WhisperX + Kokoro".to_string(),
            runtime: "plugins/speech".to_string(),
            status: "warning".to_string(),
            detail: "Not installed yet (M2)".to_string(),
        }
    };

    let ffmpeg_item = match &ffmpeg_str {
        Some(p) => PluginHealthItem {
            id: "ffmpeg".to_string(),
            name: "ffmpeg Encoder".to_string(),
            runtime: p.clone(),
            status: "healthy".to_string(),
            detail: "Ready for video/audio encoding".to_string(),
        },
        None => PluginHealthItem {
            id: "ffmpeg".to_string(),
            name: "ffmpeg Encoder".to_string(),
            runtime: "not found".to_string(),
            status: "offline".to_string(),
            detail: "Neither studio/bin/ffmpeg, imageio-ffmpeg, nor PATH ffmpeg found".to_string(),
        },
    };

    (ffmpeg_str, vec![skia_item, manim_item, whisperx_item, ffmpeg_item])
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_real_agy_usage_json() {
        let sample = r#"{
            "conversation_id": "",
            "status": "SUCCESS",
            "command": {
                "name": "usage",
                "data": {
                    "groups": [
                        {
                            "name": "Gemini Models",
                            "description": "Models within this group: Gemini Neon",
                            "buckets": [
                                {
                                    "id": "gemini-weekly",
                                    "name": "Weekly Limit Remaining",
                                    "window": "weekly",
                                    "remaining_fraction": 0.2306031733751297,
                                    "reset_time": "2026-12-27T18:08:51Z"
                                },
                                {
                                    "id": "gemini-5h",
                                    "name": "Five Hour Limit Remaining",
                                    "window": "5h",
                                    "remaining_fraction": 0.5067974925041199,
                                    "reset_time": "2026-12-23T17:48:14Z"
                                }
                            ]
                        },
                        {
                            "name": "Claude and GPT models",
                            "description": "Models within this group: Claude Opus 5.5",
                            "buckets": [
                                {
                                    "id": "3p-weekly",
                                    "name": "Weekly Limit Remaining",
                                    "window": "weekly",
                                    "remaining_fraction": 1
                                },
                                {
                                    "id": "3p-5h",
                                    "name": "Five Hour Limit Remaining",
                                    "window": "5h",
                                    "remaining_fraction": 1
                                }
                            ]
                        }
                    ]
                }
            }
        }"#;

        let now = DateTime::parse_from_rfc3339("2026-12-23T14:40:00Z")
            .unwrap()
            .with_timezone(&Utc);
        let groups = parse_agy_usage_json(sample, now);
        assert_eq!(groups.len(), 2);

        let gemini = &groups[0];
        assert_eq!(gemini.id, "agy_gemini");
        assert_eq!(gemini.title, "Gemini");
        assert_eq!(gemini.provider_id, "antigravity_cli");
        assert_eq!(gemini.mode, "quota");
        let gb = gemini.buckets.as_ref().unwrap();
        assert_eq!(gb.len(), 2);
        // 5h sorted before weekly
        assert_eq!(gb[0].label, "5h");
        assert_eq!(gb[0].window, "5h");
        assert_eq!(gb[0].remaining_pct, 51);
        assert_eq!(gb[0].reset_label, "3h 9m");

        assert_eq!(gb[1].label, "Wk");
        assert_eq!(gb[1].window, "weekly");
        assert_eq!(gb[1].remaining_pct, 23);
        assert_eq!(gb[1].reset_label, "4d 3h");

        let third_party = &groups[1];
        assert_eq!(third_party.id, "agy_3p");
        assert_eq!(third_party.title, "AGY 3P");
        let tb = third_party.buckets.as_ref().unwrap();
        assert_eq!(tb[0].remaining_pct, 100);
        assert_eq!(tb[0].reset_label, "—");
    }

    #[test]
    fn parses_claude_auth_status_variants() {
        let api_key_json = r#"{"loggedIn": true, "authMethod": "api_key", "apiKeySource": "ANTHROPIC_API_KEY"}"#;
        let (logged_in, method, grp) = parse_claude_auth_status(api_key_json);
        assert!(logged_in);
        assert_eq!(method.as_deref(), Some("api_key"));
        assert_eq!(grp.mode, "api_key");
        assert!(grp.buckets.is_none());
        assert!(grp.auth_note.as_deref().unwrap().contains("ANTHROPIC_API_KEY"));

        let sub_json = r#"{"loggedIn": true, "authMethod": "claude.ai", "apiKeySource": null}"#;
        let (logged_in, method, grp) = parse_claude_auth_status(sub_json);
        assert!(logged_in);
        assert_eq!(method.as_deref(), Some("claude.ai"));
        assert_eq!(grp.mode, "quota");
        assert!(grp.auth_note.as_deref().unwrap().contains("subscription"));

        let signed_out_json = r#"{"loggedIn": false, "authMethod": "none"}"#;
        let (logged_in, method, grp) = parse_claude_auth_status(signed_out_json);
        assert!(!logged_in);
        assert_eq!(method.as_deref(), Some("none"));
        assert_eq!(grp.mode, "quota");
        assert!(grp.auth_note.as_deref().unwrap().contains("Not signed in"));
    }

    #[test]
    fn reset_label_handles_past_and_minutes() {
        let now = DateTime::parse_from_rfc3339("2026-12-23T14:40:00Z")
            .unwrap()
            .with_timezone(&Utc);
        assert_eq!(format_reset_label(Some("2026-12-23T14:00:00Z"), now), "Soon");
        assert_eq!(format_reset_label(Some("2026-12-23T15:22:00Z"), now), "42m");
        assert_eq!(format_reset_label(None, now), "—");
    }

    #[test]
    fn parses_agy_models_output_with_spinner_and_tabs() {
        let raw = "\r\x1b[2K⠙ Fetching available models...\rFetching available models...\n\n\
                   gemini-4-neon-high\tGemini Neon (High)\n\
                   gemini-4-hydrogen-medium\tGemini Hydrogen (Medium)\n\
                   gemini-pro-orchestrator-neon\tOrchestrator (Neon)\n\
                   claude-sonnet-5-5-high\tClaude Sonnet 5.5 (High)\n\
                   gemini-4-neon-high\tGemini Neon (High)\n\
                   stray line without tab\n";

        let signed_in_models = parse_agy_models_output(raw, true);
        assert_eq!(signed_in_models.len(), 4);

        assert_eq!(signed_in_models[0].id, "agy/gemini-4-neon-high");
        assert_eq!(signed_in_models[0].slug, "gemini-4-neon-high");
        assert_eq!(signed_in_models[0].label, "Gemini Neon (High)");
        assert_eq!(signed_in_models[0].family.as_deref(), Some("Gemini"));
        assert_eq!(signed_in_models[0].tier.as_deref(), Some("high"));
        assert!(signed_in_models[0].available);
        assert!(signed_in_models[0].availability_reason.is_none());
        assert!(signed_in_models[0]
            .recommended_for
            .contains(&"storyboarding".to_string()));

        assert_eq!(signed_in_models[1].id, "agy/gemini-4-hydrogen-medium");
        assert_eq!(signed_in_models[1].tier.as_deref(), Some("medium"));
        assert_eq!(signed_in_models[1].recommended_for, vec!["codegen"]);

        assert_eq!(signed_in_models[2].family.as_deref(), Some("Orchestrator"));
        assert_eq!(signed_in_models[2].tier.as_deref(), Some("default"));

        assert_eq!(signed_in_models[3].family.as_deref(), Some("Claude"));

        let signed_out_models = parse_agy_models_output(raw, false);
        assert_eq!(signed_out_models.len(), 4);
        assert!(!signed_out_models[0].available);
        assert!(signed_out_models[0]
            .availability_reason
            .as_deref()
            .unwrap()
            .contains("agy login"));
    }

    #[test]
    fn parses_ollama_list_output_variants() {
        let sample = "NAME                     ID              SIZE      MODIFIED\n\
                      qwen2.5-coder:7b         abc123def456    4.7 GB    2 days ago\n\
                      llava:13b                def789ghi012    8.0 GB    1 week ago\n\
                      llama3.2:latest          111222333444    2.0 GB    3 weeks ago\n\
                      qwen2.5-coder:7b         abc123def456    4.7 GB    2 days ago\n";
        let models = parse_ollama_list_output(sample);
        assert_eq!(models.len(), 3);
        assert_eq!(models[0].id, "ollama/qwen2.5-coder:7b");
        assert_eq!(models[0].provider, "ollama");
        assert_eq!(models[0].source, "local");
        assert_eq!(models[0].family.as_deref(), Some("qwen2.5-coder"));
        assert!(models[0].available);
        assert_eq!(models[0].recommended_for, vec!["codegen"]);
        assert_eq!(models[1].recommended_for, vec!["visionQa"]);
        assert!(models[2].recommended_for.is_empty());

        assert!(parse_ollama_list_output("").is_empty());
        assert!(parse_ollama_list_output("NAME   ID   SIZE   MODIFIED\n").is_empty());
    }

    #[test]
    fn extracts_first_url_safely() {
        assert_eq!(
            extract_first_url("Open https://accounts.google.com/o/oauth2/auth?a=1&b=2 now"),
            Some("https://accounts.google.com/o/oauth2/auth?a=1&b=2".to_string())
        );
        assert_eq!(
            extract_first_url("Visit \"https://claude.ai/oauth/authorize?code=xyz\"."),
            Some("https://claude.ai/oauth/authorize?code=xyz".to_string())
        );
        assert_eq!(
            extract_first_url("Link: <https://example.com/login?x=(1)>, done."),
            Some("https://example.com/login?x=(1)".to_string())
        );
        assert_eq!(
            extract_first_url("(see https://example.com/auth)."),
            Some("https://example.com/auth".to_string())
        );
        assert_eq!(
            extract_first_url("\x1b[34mhttps://example.com/cb?ok=true\x1b[0m\n"),
            Some("https://example.com/cb?ok=true".to_string())
        );
        assert_eq!(extract_first_url("No URL here at all"), None);
        assert_eq!(extract_first_url("Malformed https://"), None);
    }

    #[test]
    fn recommended_routing_prefers_available_models() {
        let mut models = parse_agy_models_output(
            "gemini-4-neon-high\tGemini Neon (High)\ngemini-4-hydrogen-medium\tGemini Hydrogen (Medium)\n",
            false,
        );
        models.extend(claude_cli_models(true, true));
        models.push(DiscoveredModel {
            id: "ollama/qwen2.5-coder:7b".to_string(),
            slug: "qwen2.5-coder:7b".to_string(),
            label: "qwen2.5-coder:7b".to_string(),
            provider: "ollama".to_string(),
            provider_label: "Ollama (Local)".to_string(),
            source: "local".to_string(),
            family: Some("qwen2.5-coder".to_string()),
            tier: Some("local".to_string()),
            available: true,
            availability_reason: None,
            recommended_for: vec!["codegen".to_string()],
        });

        let routing = compute_recommended_routing(&models);
        assert_eq!(routing.storyboard, "claude-cli/sonnet");
        assert_eq!(routing.codegen, "claude-cli/sonnet");
        assert_eq!(routing.vision_qa, "claude-cli/sonnet");
        assert_eq!(routing.style_designer, "claude-cli/sonnet");
    }

    #[test]
    fn parses_agy_login_status_line() {
        let (signed_in, label) =
            parse_agy_login_status("Signed in as alice@example.com (Google OAuth).", true);
        assert!(signed_in);
        assert_eq!(label.as_deref(), Some("alice@example.com (Google OAuth)"));

        let (signed_in_false, label_false) = parse_agy_login_status("Not signed in.", false);
        assert!(!signed_in_false);
        assert!(label_false.is_none());
    }
}
