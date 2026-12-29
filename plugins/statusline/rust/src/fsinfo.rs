use serde_json::Value;
use std::fs::{self, DirEntry};
use std::path::{Path, PathBuf};
use std::time::SystemTime;

fn count_files(dir: &Path, depth: u32, matches: &dyn Fn(&str) -> bool) -> usize {
    let Ok(entries) = fs::read_dir(dir) else { return 0 };
    let mut count = 0;
    for entry in entries.flatten().filter(|e| !is_hidden(e)) {
        let is_dir = entry.file_type().is_ok_and(|t| t.is_dir());
        if is_dir && depth > 0 {
            count += count_files(&entry.path(), depth - 1, matches);
        } else if !is_dir && matches(&entry.file_name().to_string_lossy()) {
            count += 1;
        }
    }
    count
}

#[cfg(windows)]
fn is_hidden(entry: &DirEntry) -> bool {
    use std::os::windows::fs::MetadataExt;
    // Windows 的 DirEntry::metadata 直接取自目錄列舉結果，不需額外的系統呼叫。
    entry.metadata().is_ok_and(|m| m.file_attributes() & 0x2 != 0)
}

#[cfg(not(windows))]
fn is_hidden(entry: &DirEntry) -> bool {
    entry.file_name().as_encoded_bytes().starts_with(b".")
}

pub fn count_claude_md(project_dir: &str) -> usize {
    count_files(Path::new(project_dir), 5, &|name| {
        if cfg!(windows) { name.eq_ignore_ascii_case("CLAUDE.md") } else { name == "CLAUDE.md" }
    })
}

pub fn count_hooks() -> usize {
    let dir = match std::env::var_os("CLAUDE_CONFIG_DIR").filter(|d| !d.is_empty()) {
        Some(dir) => PathBuf::from(dir),
        None => std::env::home_dir().unwrap_or_default().join(".claude"),
    };
    let settings = fs::read(dir.join("settings.json")).ok();
    let settings = settings.and_then(|raw| {
        serde_json::from_slice::<Value>(raw.strip_prefix(b"\xef\xbb\xbf").unwrap_or(&raw)).ok()
    });
    match settings {
        Some(settings) => declared_hooks(&settings),
        None => count_files(&dir.join("hooks"), 3, &|name| {
            let ext = Path::new(name).extension().and_then(|e| e.to_str());
            matches!(ext, Some("ps1" | "js" | "ts" | "py" | "sh"))
        }),
    }
}

fn declared_hooks(settings: &Value) -> usize {
    let events = settings["hooks"].as_object();
    let matchers = events.into_iter().flat_map(|e| e.values()).filter_map(Value::as_array).flatten();
    matchers.filter_map(|m| m["hooks"].as_array()).map(Vec::len).sum()
}

/// 計數檔由外部 hook 寫入。
pub fn count_subagents(session_id: &str) -> u64 {
    let valid = |b: u8| b.is_ascii_alphanumeric() || b == b'_' || b == b'-';
    if session_id.is_empty() || !session_id.bytes().all(valid) {
        return 0;
    }
    let tmp = if cfg!(windows) { std::env::temp_dir() } else { PathBuf::from("/tmp") };
    fs::read_to_string(tmp.join(format!("claude-subagents-{session_id}")))
        .ok()
        .and_then(|s| s.trim().parse().ok())
        .unwrap_or(0)
}

/// Claude Code 每則訊息都會更新 transcript 的 mtime，因此優先使用建立時間。
pub fn session_minutes(transcript: &str) -> u64 {
    fs::metadata(transcript)
        .and_then(|m| m.created().or_else(|_| m.modified()))
        .ok()
        .and_then(|t| SystemTime::now().duration_since(t).ok())
        .map_or(0, |d| d.as_secs() / 60)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn counts_declared_hooks() {
        let settings = json!({"hooks": {
            "Stop": [{"hooks": [{}, {}]}],
            "PreToolUse": [{"matcher": "Bash", "hooks": [{}]}, {"matcher": "x"}],
        }});
        assert_eq!(declared_hooks(&settings), 3);
        assert_eq!(declared_hooks(&json!({})), 0);
    }
}
