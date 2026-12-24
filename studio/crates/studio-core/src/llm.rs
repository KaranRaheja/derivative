use serde_json::Value;
use std::path::PathBuf;
use std::process::Stdio;
use std::time::Duration;
use thiserror::Error;
use tokio::io::AsyncReadExt;
use tokio::process::Command;
use tokio::sync::watch;

#[derive(Debug, Error)]
pub enum LlmError {
    #[error("Failed to spawn LLM CLI: {0}")]
    Spawn(String),
    #[error("LLM CLI timed out after {0}s")]
    Timeout(u64),
    #[error("LLM invocation cancelled")]
    Cancelled,
    #[error("LLM CLI failed: {0}")]
    CliFailed(String),
    #[error("Failed to parse LLM response: {0}")]
    Parse(String),
}

#[derive(Debug, Clone)]
pub struct LlmRequest {
    pub model: String,
    pub system_prompt: String,
    pub user_prompt: String,
    pub working_dir: PathBuf,
    pub add_dirs: Vec<PathBuf>,
    pub timeout_secs: u64,
}

#[derive(Debug, Clone, PartialEq)]
pub struct LlmResponse {
    pub text: String,
    pub input_tokens: u64,
    pub output_tokens: u64,
    pub cost_usd: f64,
    pub duration_secs: f64,
    pub resolved_model: String,
}

pub fn resolve_agy_model(ui_model: &str) -> String {
    match ui_model.trim() {
        "agy/Gemini 4 Neon (High)" => "gemini-4-neon-high".to_string(),
        "agy/Gemini 4 Carbon (High)" => "gemini-4-carbon-high".to_string(),
        "agy/Gemini Helium (High)" => "gemini-helium-high".to_string(),
        "agy/Gemini 4 Hydrogen (Medium)" => "gemini-4-hydrogen-medium".to_string(),
        "agy/Gemini 4 Hydrogen (High)" => "gemini-4-hydrogen-high".to_string(),
        "agy/Orchestrator (Neon)" => "gemini-pro-orchestrator-neon".to_string(),
        "agy/Claude Sonnet 5.5 (High)" => "claude-sonnet-5-5-high".to_string(),
        "agy/Claude Opus 5.5 (High)" => "claude-opus-5-5-high".to_string(),
        other => {
            let stripped = other
                .strip_prefix("agy/")
                .unwrap_or(other)
                .trim();
            if stripped.is_empty() {
                "gemini-helium-high".to_string()
            } else if stripped.contains(' ') {
                let mut slug = String::with_capacity(stripped.len());
                let mut prev_dash = false;
                for ch in stripped.chars() {
                    let lc = ch.to_ascii_lowercase();
                    if lc.is_ascii_alphanumeric() {
                        slug.push(lc);
                        prev_dash = false;
                    } else if !prev_dash && !slug.is_empty() {
                        slug.push('-');
                        prev_dash = true;
                    }
                }
                while slug.ends_with('-') {
                    slug.pop();
                }
                if slug.is_empty() {
                    "gemini-helium-high".to_string()
                } else {
                    slug
                }
            } else {
                stripped.to_string()
            }
        }
    }
}

pub fn resolve_claude_model(ui_model: &str) -> String {
    let lower = ui_model.trim().to_ascii_lowercase();
    if lower.contains("opus") {
        "opus".to_string()
    } else if lower.contains("haiku") {
        "haiku".to_string()
    } else if lower.contains("sonnet") {
        "sonnet".to_string()
    } else {
        let stripped = ui_model
            .trim()
            .strip_prefix("claude-cli/")
            .unwrap_or(ui_model.trim())
            .trim();
        if stripped.is_empty() {
            "sonnet".to_string()
        } else {
            stripped.to_string()
        }
    }
}

struct FencedBlock {
    lang: String,
    body: String,
}

fn parse_fenced_blocks(raw: &str) -> Vec<FencedBlock> {
    let mut blocks = Vec::new();
    let mut in_fence = false;
    let mut lang = String::new();
    let mut body_lines: Vec<&str> = Vec::new();

    for line in raw.lines() {
        let trimmed = line.trim_start();
        if !in_fence {
            if let Some(rest) = trimmed.strip_prefix("```") {
                in_fence = true;
                lang = rest
                    .split_whitespace()
                    .next()
                    .unwrap_or("")
                    .to_ascii_lowercase();
                body_lines.clear();
            }
        } else if trimmed.starts_with("```") {
            blocks.push(FencedBlock {
                lang: std::mem::take(&mut lang),
                body: body_lines.join("\n"),
            });
            body_lines.clear();
            in_fence = false;
        } else {
            body_lines.push(line);
        }
    }

    blocks
}

fn find_first_balanced_json_object(raw: &str) -> Option<String> {
    let bytes = raw.as_bytes();
    let mut search_from = 0usize;

    while search_from < bytes.len() {
        let rel_start = raw[search_from..].find('{')?;
        let start = search_from + rel_start;
        let mut depth = 0usize;
        let mut in_string = false;
        let mut escaped = false;
        let mut end = None;

        for (offset, ch) in raw[start..].char_indices() {
            if in_string {
                if escaped {
                    escaped = false;
                } else if ch == '\\' {
                    escaped = true;
                } else if ch == '"' {
                    in_string = false;
                }
            } else {
                match ch {
                    '"' => in_string = true,
                    '{' => depth += 1,
                    '}' => {
                        if depth > 0 {
                            depth -= 1;
                            if depth == 0 {
                                end = Some(start + offset + ch.len_utf8());
                                break;
                            }
                        }
                    }
                    _ => {}
                }
            }
        }

        if let Some(end_idx) = end {
            let candidate = raw[start..end_idx].trim();
            if serde_json::from_str::<Value>(candidate).is_ok() {
                return Some(candidate.to_string());
            }
            search_from = start + 1;
        } else {
            break;
        }
    }

    None
}

pub fn extract_json_block(raw: &str) -> Option<String> {
    let blocks = parse_fenced_blocks(raw);

    // Prefer explicit ```json fenced blocks first.
    for b in blocks.iter().filter(|b| b.lang == "json") {
        let trimmed = b.body.trim();
        if !trimmed.is_empty() && serde_json::from_str::<Value>(trimmed).is_ok() {
            return Some(trimmed.to_string());
        }
    }
    for b in &blocks {
        let trimmed = b.body.trim();
        if trimmed.starts_with('{') && serde_json::from_str::<Value>(trimmed).is_ok() {
            return Some(trimmed.to_string());
        }
    }

    find_first_balanced_json_object(raw)
}

pub fn extract_python_code(raw: &str) -> String {
    let blocks = parse_fenced_blocks(raw);

    let best_py = blocks
        .iter()
        .filter(|b| b.lang == "python" || b.lang == "py")
        .max_by_key(|b| b.body.len());

    if let Some(block) = best_py {
        return block.body.trim().to_string();
    }

    let best_any = blocks.iter().max_by_key(|b| b.body.len());
    if let Some(block) = best_any {
        return block.body.trim().to_string();
    }

    raw.trim().to_string()
}

fn parse_json_payload(stdout: &str) -> Result<Value, LlmError> {
    let trimmed = stdout.trim();
    if trimmed.is_empty() {
        return Err(LlmError::Parse("Empty stdout from LLM CLI".to_string()));
    }
    if let Ok(val) = serde_json::from_str::<Value>(trimmed) {
        if val.is_object() {
            return Ok(val);
        }
    }
    for line in trimmed.lines().rev() {
        let l = line.trim();
        if l.starts_with('{') {
            if let Ok(val) = serde_json::from_str::<Value>(l) {
                if val.is_object() {
                    return Ok(val);
                }
            }
        }
    }
    let preview: String = trimmed.chars().take(300).collect();
    Err(LlmError::Parse(format!(
        "No valid JSON object found in stdout: {preview}"
    )))
}

pub fn parse_agy_response(stdout: &str, resolved_model: &str) -> Result<LlmResponse, LlmError> {
    let val = parse_json_payload(stdout)?;

    if let Some(status) = val.get("status").and_then(Value::as_str) {
        if status != "SUCCESS" {
            let msg = val
                .get("error")
                .or_else(|| val.get("message"))
                .or_else(|| val.get("response"))
                .and_then(Value::as_str)
                .unwrap_or(status);
            return Err(LlmError::CliFailed(format!("agy status {status}: {msg}")));
        }
    }

    let text = val
        .get("response")
        .and_then(Value::as_str)
        .ok_or_else(|| LlmError::Parse("Missing 'response' field in agy JSON".to_string()))?
        .to_string();

    let duration_secs = val
        .get("duration_seconds")
        .and_then(Value::as_f64)
        .unwrap_or(0.0);
    let input_tokens = val
        .pointer("/usage/input_tokens")
        .and_then(Value::as_u64)
        .unwrap_or(0);
    let output_tokens = val
        .pointer("/usage/output_tokens")
        .and_then(Value::as_u64)
        .unwrap_or(0);

    Ok(LlmResponse {
        text,
        input_tokens,
        output_tokens,
        cost_usd: 0.0,
        duration_secs,
        resolved_model: resolved_model.to_string(),
    })
}

pub fn parse_claude_response(stdout: &str, resolved_model: &str) -> Result<LlmResponse, LlmError> {
    let val = parse_json_payload(stdout)?;

    let is_error = val
        .get("is_error")
        .and_then(Value::as_bool)
        .unwrap_or(false);
    if is_error {
        let msg = val
            .get("result")
            .or_else(|| val.get("error"))
            .and_then(Value::as_str)
            .unwrap_or("Claude CLI reported is_error=true");
        return Err(LlmError::CliFailed(msg.to_string()));
    }

    let text = val
        .get("result")
        .and_then(Value::as_str)
        .ok_or_else(|| LlmError::Parse("Missing 'result' field in claude JSON".to_string()))?
        .to_string();

    let cost_usd = val
        .get("total_cost_usd")
        .and_then(Value::as_f64)
        .unwrap_or(0.0);
    let duration_secs = val
        .get("duration_seconds")
        .and_then(Value::as_f64)
        .or_else(|| {
            val.get("duration_ms")
                .and_then(Value::as_f64)
                .map(|ms| ms / 1000.0)
        })
        .unwrap_or(0.0);
    let input_tokens = val
        .pointer("/usage/input_tokens")
        .and_then(Value::as_u64)
        .unwrap_or(0);
    let output_tokens = val
        .pointer("/usage/output_tokens")
        .and_then(Value::as_u64)
        .unwrap_or(0);

    Ok(LlmResponse {
        text,
        input_tokens,
        output_tokens,
        cost_usd,
        duration_secs,
        resolved_model: resolved_model.to_string(),
    })
}

pub async fn invoke_llm(
    req: LlmRequest,
    mut cancel_rx: watch::Receiver<bool>,
) -> Result<LlmResponse, LlmError> {
    if *cancel_rx.borrow() {
        return Err(LlmError::Cancelled);
    }

    let combined = if req.system_prompt.trim().is_empty() {
        req.user_prompt.clone()
    } else {
        format!("{}\n\n---\n\n{}", req.system_prompt, req.user_prompt)
    };

    let use_claude = req.model.trim().starts_with("claude-cli/");
    let (mut cmd, resolved_model) = if use_claude {
        let slug = resolve_claude_model(&req.model);
        let mut c = Command::new("claude");
        c.env_remove("ANTHROPIC_API_KEY")
            .arg("-p")
            .arg(&combined)
            .arg("--model")
            .arg(&slug)
            .arg("--output-format")
            .arg("json")
            .arg("--max-turns")
            .arg("2")
            .arg("--allowed-tools")
            .arg("Read");
        (c, slug)
    } else {
        let slug = resolve_agy_model(&req.model);
        let mut c = Command::new("agy");
        c.arg("-p")
            .arg(&combined)
            .arg("--model")
            .arg(&slug)
            .arg("--output-format")
            .arg("json")
            .arg("--disable-slash-commands");
        for dir in &req.add_dirs {
            c.arg("--add-dir").arg(dir);
        }
        (c, slug)
    };

    cmd.current_dir(&req.working_dir)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .kill_on_drop(true);

    let mut child = cmd
        .spawn()
        .map_err(|e| LlmError::Spawn(format!("{} ({e})", if use_claude { "claude" } else { "agy" })))?;

    let mut stdout_pipe = child
        .stdout
        .take()
        .ok_or_else(|| LlmError::Spawn("Failed to capture stdout".to_string()))?;
    let mut stderr_pipe = child
        .stderr
        .take()
        .ok_or_else(|| LlmError::Spawn("Failed to capture stderr".to_string()))?;

    let stdout_task = tokio::spawn(async move {
        let mut buf = Vec::new();
        let _ = stdout_pipe.read_to_end(&mut buf).await;
        buf
    });
    let stderr_task = tokio::spawn(async move {
        let mut buf = Vec::new();
        let _ = stderr_pipe.read_to_end(&mut buf).await;
        buf
    });

    let sleep = tokio::time::sleep(Duration::from_secs(req.timeout_secs.max(1)));
    tokio::pin!(sleep);

    let exit_status = loop {
        tokio::select! {
            res = child.wait() => {
                break res.map_err(|e| LlmError::CliFailed(format!("wait failed: {e}")))?;
            }
            _ = &mut sleep => {
                let _ = child.kill().await;
                let _ = stdout_task.await;
                let _ = stderr_task.await;
                return Err(LlmError::Timeout(req.timeout_secs));
            }
            changed = cancel_rx.changed() => {
                if changed.is_ok() && *cancel_rx.borrow() {
                    let _ = child.kill().await;
                    let _ = stdout_task.await;
                    let _ = stderr_task.await;
                    return Err(LlmError::Cancelled);
                }
            }
        }
    };

    let stdout_bytes = stdout_task.await.unwrap_or_default();
    let stderr_bytes = stderr_task.await.unwrap_or_default();
    let stdout_str = String::from_utf8_lossy(&stdout_bytes).to_string();
    let stderr_str = String::from_utf8_lossy(&stderr_bytes).to_string();

    if !exit_status.success() {
        let parsed = if use_claude {
            parse_claude_response(&stdout_str, &resolved_model)
        } else {
            parse_agy_response(&stdout_str, &resolved_model)
        };
        if let Err(LlmError::CliFailed(msg)) = parsed {
            return Err(LlmError::CliFailed(msg));
        }
        let detail = if !stderr_str.trim().is_empty() {
            stderr_str.trim().to_string()
        } else if !stdout_str.trim().is_empty() {
            stdout_str.trim().chars().take(400).collect()
        } else {
            format!("exit code {:?}", exit_status.code())
        };
        return Err(LlmError::CliFailed(detail));
    }

    if use_claude {
        parse_claude_response(&stdout_str, &resolved_model)
    } else {
        parse_agy_response(&stdout_str, &resolved_model)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn resolves_agy_models_and_fallback() {
        assert_eq!(resolve_agy_model("agy/Gemini 4 Neon (High)"), "gemini-4-neon-high");
        assert_eq!(resolve_agy_model("agy/Gemini 4 Carbon (High)"), "gemini-4-carbon-high");
        assert_eq!(resolve_agy_model("agy/Gemini Helium (High)"), "gemini-helium-high");
        assert_eq!(
            resolve_agy_model("agy/Gemini 4 Hydrogen (Medium)"),
            "gemini-4-hydrogen-medium"
        );
        assert_eq!(
            resolve_agy_model("agy/Gemini 4 Hydrogen (High)"),
            "gemini-4-hydrogen-high"
        );
        assert_eq!(
            resolve_agy_model("agy/Orchestrator (Neon)"),
            "gemini-pro-orchestrator-neon"
        );
        assert_eq!(
            resolve_agy_model("agy/Claude Sonnet 5.5 (High)"),
            "claude-sonnet-5-5-high"
        );
        assert_eq!(
            resolve_agy_model("agy/Claude Opus 5.5 (High)"),
            "claude-opus-5-5-high"
        );
        assert_eq!(resolve_agy_model("agy/Custom Model (Beta)"), "custom-model-beta");
        assert_eq!(resolve_agy_model("agy/my-custom-slug"), "my-custom-slug");
        assert_eq!(
            resolve_agy_model("agy/gemini-4-hydrogen-medium"),
            "gemini-4-hydrogen-medium"
        );
        assert_eq!(
            resolve_agy_model("agy/gemini-pro-orchestrator-neon"),
            "gemini-pro-orchestrator-neon"
        );
        assert_eq!(
            resolve_agy_model("agy/claude-sonnet-5-5-high"),
            "claude-sonnet-5-5-high"
        );
        assert_eq!(resolve_agy_model("agy/"), "gemini-helium-high");
    }

    #[test]
    fn resolves_claude_models() {
        assert_eq!(resolve_claude_model("claude-cli/claude-opus-4-1"), "opus");
        assert_eq!(resolve_claude_model("claude-cli/claude-sonnet-4-5"), "sonnet");
        assert_eq!(resolve_claude_model("claude-cli/claude-haiku-3-5"), "haiku");
        assert_eq!(resolve_claude_model("claude-cli/custom"), "custom");
    }

    #[test]
    fn extracts_json_block_fenced_and_balanced() {
        let fenced = "Here is the result:\n```json\n{\"pass\": true, \"summary\": \"ok\", \"issues\": []}\n```\nDone.";
        let extracted = extract_json_block(fenced).expect("fenced json");
        let parsed: Value = serde_json::from_str(&extracted).expect("valid json");
        assert_eq!(parsed["pass"], true);

        let raw = "Note: {not json} and actual {\"a\": \"text with } brace\", \"b\": {\"c\": 3}} trailing";
        let extracted2 = extract_json_block(raw).expect("balanced json");
        let parsed2: Value = serde_json::from_str(&extracted2).expect("valid json2");
        assert_eq!(parsed2["b"]["c"], 3);
    }

    #[test]
    fn extracts_longest_python_code_block() {
        let reply = "Snippet:\n```python\nx = 1\n```\nFull:\n```python\nclass Demo:\n    def build(self):\n        return 42\n```\n";
        let code = extract_python_code(reply);
        assert!(code.contains("class Demo:"));
        assert!(code.contains("return 42"));
        assert!(!code.contains("x = 1"));

        let plain = "  print('hello')  ";
        assert_eq!(extract_python_code(plain), "print('hello')");
    }

    #[test]
    fn parses_agy_response_with_stray_line() {
        let stdout = "diag warning line\n{\"status\":\"SUCCESS\",\"response\":\"Hello world\",\"duration_seconds\":1.75,\"usage\":{\"input_tokens\":120,\"output_tokens\":45}}\n";
        let res = parse_agy_response(stdout, "gemini-helium-high").expect("parse agy");
        assert_eq!(res.text, "Hello world");
        assert_eq!(res.input_tokens, 120);
        assert_eq!(res.output_tokens, 45);
        assert!((res.duration_secs - 1.75).abs() < 1e-6);
        assert_eq!(res.resolved_model, "gemini-helium-high");
    }

    #[test]
    fn parses_claude_response_ok_and_error() {
        let ok = r#"{"is_error":false,"result":"{\"pass\":true}","total_cost_usd":0.012,"duration_ms":2500,"usage":{"input_tokens":300,"output_tokens":50}}"#;
        let res = parse_claude_response(ok, "sonnet").expect("parse claude ok");
        assert_eq!(res.text, "{\"pass\":true}");
        assert!((res.cost_usd - 0.012).abs() < 1e-6);
        assert!((res.duration_secs - 2.5).abs() < 1e-6);
        assert_eq!(res.input_tokens, 300);
        assert_eq!(res.output_tokens, 50);

        let err = r#"{"is_error":true,"result":"rate limited","total_cost_usd":0.0}"#;
        match parse_claude_response(err, "sonnet") {
            Err(LlmError::CliFailed(msg)) => assert!(msg.contains("rate limited")),
            other => panic!("expected CliFailed, got {other:?}"),
        }
    }
}
