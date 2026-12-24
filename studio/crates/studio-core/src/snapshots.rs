use crate::config::slugify;
use crate::store::{write_json_atomic, StoreError};
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct SnapshotMeta {
    pub turn_id: String,
    pub thread_id: String,
    pub thread_num: u32,
    pub beat_id: String,
    pub title: String,
    pub diff_summary: String,
    pub qa_pass: bool,
    pub qa_summary: String,
    pub qa_issues: Vec<String>,
    pub before_keyframe_rel: Option<String>,
    pub after_keyframe_rel: Option<String>,
    pub reverted: bool,
    pub timestamp: String,
}

fn snapshot_dir(variant_dir: &Path, turn_id: &str) -> PathBuf {
    variant_dir.join("snapshots").join(slugify(turn_id))
}

pub fn compute_unified_diff(before: &str, after: &str) -> String {
    if before == after {
        return "No changes".to_string();
    }

    let old_lines: Vec<&str> = before.lines().collect();
    let new_lines: Vec<&str> = after.lines().collect();

    let mut prefix = 0usize;
    while prefix < old_lines.len()
        && prefix < new_lines.len()
        && old_lines[prefix] == new_lines[prefix]
    {
        prefix += 1;
    }

    let mut old_end = old_lines.len();
    let mut new_end = new_lines.len();
    while old_end > prefix
        && new_end > prefix
        && old_lines[old_end - 1] == new_lines[new_end - 1]
    {
        old_end -= 1;
        new_end -= 1;
    }

    let old_mid = &old_lines[prefix..old_end];
    let new_mid = &new_lines[prefix..new_end];

    let mut changes: Vec<String> = Vec::new();
    let m = old_mid.len();
    let n = new_mid.len();

    if m * n <= 250_000 {
        let cols = n + 1;
        let mut dp = vec![0u32; (m + 1) * cols];
        for i in (0..m).rev() {
            for j in (0..n).rev() {
                dp[i * cols + j] = if old_mid[i] == new_mid[j] {
                    dp[(i + 1) * cols + (j + 1)] + 1
                } else {
                    dp[(i + 1) * cols + j].max(dp[i * cols + (j + 1)])
                };
            }
        }
        let mut i = 0usize;
        let mut j = 0usize;
        while i < m && j < n {
            if old_mid[i] == new_mid[j] {
                i += 1;
                j += 1;
            } else if dp[(i + 1) * cols + j] >= dp[i * cols + (j + 1)] {
                changes.push(format!("- {}", old_mid[i]));
                i += 1;
            } else {
                changes.push(format!("+ {}", new_mid[j]));
                j += 1;
            }
        }
        while i < m {
            changes.push(format!("- {}", old_mid[i]));
            i += 1;
        }
        while j < n {
            changes.push(format!("+ {}", new_mid[j]));
            j += 1;
        }
    } else {
        for line in old_mid {
            changes.push(format!("- {line}"));
        }
        for line in new_mid {
            changes.push(format!("+ {line}"));
        }
    }

    const MAX_LINES: usize = 40;
    if changes.is_empty() {
        "No changes".to_string()
    } else if changes.len() > MAX_LINES {
        let remaining = changes.len() - MAX_LINES;
        let mut out = changes[..MAX_LINES].join("\n");
        out.push_str(&format!("\n... ({remaining} more lines)"));
        out
    } else {
        changes.join("\n")
    }
}

fn b64_val(b: u8) -> Option<u8> {
    match b {
        b'A'..=b'Z' => Some(b - b'A'),
        b'a'..=b'z' => Some(b - b'a' + 26),
        b'0'..=b'9' => Some(b - b'0' + 52),
        b'+' => Some(62),
        b'/' => Some(63),
        _ => None,
    }
}

pub fn decode_data_url_png(data_url: &str) -> Option<Vec<u8>> {
    let encoded = if let Some(pos) = data_url.find(";base64,") {
        &data_url[pos + ";base64,".len()..]
    } else {
        data_url
    };

    let filtered: Vec<u8> = encoded
        .bytes()
        .filter(|b| !b.is_ascii_whitespace())
        .collect();

    if filtered.is_empty() {
        return None;
    }

    let mut out = Vec::with_capacity((filtered.len() * 3) / 4);
    let mut chunks = filtered.chunks_exact(4);
    for chunk in &mut chunks {
        let a = b64_val(chunk[0])?;
        let b = b64_val(chunk[1])?;
        out.push((a << 2) | (b >> 4));
        if chunk[2] != b'=' {
            let c = b64_val(chunk[2])?;
            out.push((b << 4) | (c >> 2));
            if chunk[3] != b'=' {
                let d = b64_val(chunk[3])?;
                out.push((c << 6) | d);
            }
        } else if chunk[3] != b'=' {
            return None;
        }
    }

    let rem = chunks.remainder();
    match rem.len() {
        0 => {}
        2 => {
            let a = b64_val(rem[0])?;
            let b = b64_val(rem[1])?;
            out.push((a << 2) | (b >> 4));
        }
        3 => {
            let a = b64_val(rem[0])?;
            let b = b64_val(rem[1])?;
            let c = b64_val(rem[2])?;
            out.push((a << 2) | (b >> 4));
            out.push((b << 4) | (c >> 2));
        }
        _ => return None,
    }

    Some(out)
}

pub fn save_turn_snapshot(
    variant_dir: &Path,
    meta: &SnapshotMeta,
    before_src: &str,
    after_src: &str,
    full_diff: &str,
) -> Result<(), StoreError> {
    let dir = snapshot_dir(variant_dir, &meta.turn_id);
    fs::create_dir_all(&dir)?;
    fs::write(dir.join("before.py"), before_src)?;
    fs::write(dir.join("after.py"), after_src)?;
    fs::write(dir.join("diff.txt"), full_diff)?;
    write_json_atomic(&dir.join("meta.json"), meta)?;
    Ok(())
}

pub fn load_snapshot_meta(variant_dir: &Path, turn_id: &str) -> Result<SnapshotMeta, StoreError> {
    let meta_path = snapshot_dir(variant_dir, turn_id).join("meta.json");
    if !meta_path.is_file() {
        return Err(StoreError::NotFound(format!(
            "Snapshot '{turn_id}' not found"
        )));
    }
    let text = fs::read_to_string(&meta_path)?;
    let meta: SnapshotMeta = serde_json::from_str(&text)?;
    Ok(meta)
}

pub fn list_latest_snapshot(variant_dir: &Path) -> Option<SnapshotMeta> {
    let snaps_dir = variant_dir.join("snapshots");
    if !snaps_dir.is_dir() {
        return None;
    }
    let mut latest: Option<SnapshotMeta> = None;
    for entry in fs::read_dir(&snaps_dir).ok()? {
        let entry = entry.ok()?;
        let meta_path = entry.path().join("meta.json");
        if !meta_path.is_file() {
            continue;
        }
        let Ok(text) = fs::read_to_string(&meta_path) else {
            continue;
        };
        let Ok(meta) = serde_json::from_str::<SnapshotMeta>(&text) else {
            continue;
        };
        let replace = match &latest {
            None => true,
            Some(prev) => meta.timestamp >= prev.timestamp,
        };
        if replace {
            latest = Some(meta);
        }
    }
    latest
}

pub fn revert_or_reapply_snapshot(
    variant_dir: &Path,
    turn_id: &str,
    revert: bool,
) -> Result<(String, SnapshotMeta), StoreError> {
    let dir = snapshot_dir(variant_dir, turn_id);
    let mut meta = load_snapshot_meta(variant_dir, turn_id)?;
    let src_file = if revert {
        dir.join("before.py")
    } else {
        dir.join("after.py")
    };
    if !src_file.is_file() {
        return Err(StoreError::NotFound(format!(
            "Snapshot source file missing for '{turn_id}'"
        )));
    }
    let source = fs::read_to_string(&src_file)?;
    fs::create_dir_all(variant_dir)?;
    fs::write(variant_dir.join("scene.py"), &source)?;

    meta.reverted = revert;
    write_json_atomic(&dir.join("meta.json"), &meta)?;

    Ok((source, meta))
}

#[cfg(test)]
mod tests {
    use super::*;
    use uuid::Uuid;

    struct TempDirGuard(PathBuf);

    impl TempDirGuard {
        fn new() -> Self {
            let dir = std::env::temp_dir().join(format!("snap_test_{}", Uuid::new_v4()));
            fs::create_dir_all(&dir).expect("create temp dir");
            Self(dir)
        }
    }

    impl Drop for TempDirGuard {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }

    #[test]
    fn decodes_data_url_png_and_handles_invalid() {
        // "hello" in base64 is "aGVsbG8="
        let url = "data:image/png;base64,aGVs\n bG8=";
        assert_eq!(decode_data_url_png(url), Some(b"hello".to_vec()));

        let raw_b64 = "aGVsbG8=";
        assert_eq!(decode_data_url_png(raw_b64), Some(b"hello".to_vec()));

        // "f" -> "Zg==", "fo" -> "Zm8=", "foo" -> "Zm9v"
        assert_eq!(decode_data_url_png("data:image/png;base64,Zg=="), Some(b"f".to_vec()));
        assert_eq!(decode_data_url_png("data:image/png;base64,Zm8="), Some(b"fo".to_vec()));
        assert_eq!(decode_data_url_png("data:image/png;base64,Zm9v"), Some(b"foo".to_vec()));

        assert_eq!(decode_data_url_png(""), None);
        assert_eq!(decode_data_url_png("data:image/png;base64,!!!"), None);
    }

    #[test]
    fn computes_compact_unified_diff() {
        assert_eq!(compute_unified_diff("a\nb\n", "a\nb\n"), "No changes");

        let before = "line1\nline2\nline3\n";
        let after = "line1\nline2_mod\nline3\nline4\n";
        let diff = compute_unified_diff(before, after);
        assert!(diff.contains("- line2"));
        assert!(diff.contains("+ line2_mod"));
        assert!(diff.contains("+ line4"));
        assert!(!diff.contains("line1"));

        let big_before: String = (0..50).map(|i| format!("old_{i}\n")).collect();
        let big_after: String = (0..50).map(|i| format!("new_{i}\n")).collect();
        let big_diff = compute_unified_diff(&big_before, &big_after);
        assert!(big_diff.contains("... (60 more lines)"));
    }

    #[test]
    fn save_revert_and_reapply_snapshot_roundtrip() {
        let tmp = TempDirGuard::new();
        let meta = SnapshotMeta {
            turn_id: "turn_01".to_string(),
            thread_id: "t_1".to_string(),
            thread_num: 1,
            beat_id: "b_1".to_string(),
            title: "Brighten accent".to_string(),
            diff_summary: "- x = 1\n+ x = 2".to_string(),
            qa_pass: true,
            qa_summary: "Looks crisp".to_string(),
            qa_issues: vec![],
            before_keyframe_rel: Some("snapshots/turn-01/before_kf.png".to_string()),
            after_keyframe_rel: Some("snapshots/turn-01/after_kf.png".to_string()),
            reverted: false,
            timestamp: "2026-12-23T14:55:00Z".to_string(),
        };

        save_turn_snapshot(&tmp.0, &meta, "x = 1\n", "x = 2\n", &meta.diff_summary)
            .expect("save snapshot");
        let loaded = load_snapshot_meta(&tmp.0, "turn_01").expect("load meta");
        assert_eq!(loaded, meta);

        let (rev_src, rev_meta) =
            revert_or_reapply_snapshot(&tmp.0, "turn_01", true).expect("revert");
        assert_eq!(rev_src, "x = 1\n");
        assert!(rev_meta.reverted);
        assert_eq!(
            fs::read_to_string(tmp.0.join("scene.py")).expect("read scene"),
            "x = 1\n"
        );

        let (re_src, re_meta) =
            revert_or_reapply_snapshot(&tmp.0, "turn_01", false).expect("reapply");
        assert_eq!(re_src, "x = 2\n");
        assert!(!re_meta.reverted);
        assert_eq!(
            fs::read_to_string(tmp.0.join("scene.py")).expect("read scene"),
            "x = 2\n"
        );

        let latest = list_latest_snapshot(&tmp.0).expect("latest snapshot");
        assert_eq!(latest.turn_id, "turn_01");
    }
}
