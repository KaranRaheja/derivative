use std::path::{Path, PathBuf};
use std::process::Command;

#[derive(Debug, Clone)]
pub struct StudioPaths {
    pub repo_root: PathBuf,
}

impl StudioPaths {
    pub fn new(repo_root: PathBuf) -> Self {
        Self { repo_root }
    }

    pub fn detect() -> Self {
        if let Ok(env_root) = std::env::var("DERIVATIVE_ROOT") {
            let trimmed = env_root.trim();
            if !trimmed.is_empty() {
                return Self {
                    repo_root: PathBuf::from(trimmed),
                };
            }
        }

        if let Ok(cwd) = std::env::current_dir() {
            for ancestor in cwd.ancestors() {
                if ancestor.join("pyproject.toml").is_file() && ancestor.join("animator").is_dir() {
                    return Self {
                        repo_root: ancestor.to_path_buf(),
                    };
                }
            }
            return Self { repo_root: cwd };
        }

        Self {
            repo_root: PathBuf::from("."),
        }
    }

    pub fn projects_dir(&self) -> PathBuf {
        self.repo_root.join("projects")
    }

    pub fn styles_dir(&self) -> PathBuf {
        self.repo_root.join("styles")
    }

    pub fn web_dist_dir(&self) -> PathBuf {
        self.repo_root.join("studio").join("web").join("dist")
    }

    pub fn settings_file(&self) -> PathBuf {
        self.repo_root.join("studio").join("studio_settings.json")
    }
}

pub fn slugify(input: &str) -> String {
    let mut out = String::with_capacity(input.len());
    let mut prev_dash = false;

    for ch in input.trim().chars() {
        let lower = ch.to_ascii_lowercase();
        if lower.is_ascii_alphanumeric() {
            out.push(lower);
            prev_dash = false;
        } else if !prev_dash && !out.is_empty() {
            out.push('-');
            prev_dash = true;
        }
    }

    while out.ends_with('-') {
        out.pop();
    }

    if out.is_empty() {
        "item".to_string()
    } else {
        out
    }
}

pub fn find_binary(name: &str) -> Option<PathBuf> {
    let output = Command::new("which").arg(name).output().ok()?;
    if !output.status.success() {
        return None;
    }
    let stdout = String::from_utf8(output.stdout).ok()?;
    let trimmed = stdout.lines().next()?.trim();
    if trimmed.is_empty() {
        return None;
    }
    Some(PathBuf::from(trimmed))
}

pub fn resolve_ffmpeg(repo_root: &Path) -> Option<PathBuf> {
    let bundled = repo_root.join("studio").join("bin").join("ffmpeg");
    if bundled.is_file() {
        return Some(bundled);
    }

    if let Ok(output) = Command::new("uv")
        .arg("run")
        .arg("--project")
        .arg(repo_root)
        .arg("python")
        .arg("-c")
        .arg("import imageio_ffmpeg; print(imageio_ffmpeg.get_ffmpeg_exe())")
        .output()
    {
        if output.status.success() {
            if let Ok(stdout) = String::from_utf8(output.stdout) {
                if let Some(line) = stdout.lines().map(str::trim).rfind(|l| !l.is_empty()) {
                    let candidate = PathBuf::from(line);
                    if candidate.is_file() {
                        return Some(candidate);
                    }
                }
            }
        }
    }

    find_binary("ffmpeg")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn slugify_basic_cases() {
        assert_eq!(slugify("Hello World!"), "hello-world");
        assert_eq!(slugify("  foo___bar--baz  "), "foo-bar-baz");
        assert_eq!(slugify("Q16: Derivative & Slope"), "q16-derivative-slope");
        assert_eq!(slugify("!!!"), "item");
        assert_eq!(slugify(""), "item");
    }
}
