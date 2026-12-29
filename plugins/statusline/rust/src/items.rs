use crate::format::*;
use crate::fsinfo;
use crate::git::Git;
use serde_json::Value;
use std::path::Path;
use std::time::{SystemTime, UNIX_EPOCH};

pub struct Item {
    pub text: String,
    /// 可見欄寬，不含 ANSI 色碼；emoji 以 2 欄計。
    pub width: usize,
    /// 0 必定顯示；數字越大，空間不足時越先捨棄。
    pub priority: u8,
}

/// 取出非空字串；數字會轉成字串。
pub fn text(data: &Value, ptr: &str) -> Option<String> {
    match data.pointer(ptr)? {
        Value::String(s) if !s.is_empty() => Some(s.clone()),
        Value::Number(n) => Some(n.to_string()),
        _ => None,
    }
}

fn num(data: &Value, ptr: &str) -> Option<f64> {
    data.pointer(ptr)?.as_f64()
}

fn round(n: f64) -> i64 {
    n.round_ties_even() as i64
}

fn leaf(path: &Path) -> String {
    path.file_name().unwrap_or(path.as_os_str()).to_string_lossy().into_owned()
}

struct Items(Vec<Item>);

impl Items {
    fn push(&mut self, priority: u8, width: usize, text: String) {
        self.0.push(Item { text, width, priority });
    }

    fn plain(&mut self, priority: u8, text: String) {
        self.push(priority, len(&text), text);
    }

    fn icon(&mut self, priority: u8, icon: &str, color: &str, body: &str) {
        let reset = if color.is_empty() { "" } else { RESET };
        self.push(priority, 3 + len(body), format!("{icon} {color}{body}{reset}"));
    }

    fn rate_limit(&mut self, data: &Value, window: &str, icon: &str, name: &str, days: bool) {
        let Some(pct) = num(data, &format!("/rate_limits/{window}/used_percentage")).map(round) else {
            return;
        };
        let color = usage_color(pct);
        let mut text = format!("{icon} {name} {color}{}{RESET} {color}{pct}%{RESET}", bar(pct));
        let mut width = 2 + 1 + len(name) + 1 + 10 + 1 + len(&pct.to_string()) + 1;
        if let Some(at) = num(data, &format!("/rate_limits/{window}/resets_at")) {
            let now = SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| d.as_secs() as i64);
            let reset = reset_countdown(round(at) - now, days);
            width += 1 + len(&reset);
            text = format!("{text} {reset}");
        }
        self.push(2, width, text);
    }
}

pub fn build(data: &Value, project_dir: Option<&str>, git: &Git, claude_md: usize) -> Vec<Item> {
    let get = |ptr| text(data, ptr);
    let mut out = Items(Vec::with_capacity(32));

    out.0.push(model_item(data));

    if let Some(mode) = get("/vim/mode") {
        let color = match mode.as_str() {
            "INSERT" => GREEN,
            "NORMAL" => YELLOW,
            "VISUAL" | "VISUAL LINE" => MAGENTA,
            _ => RESET,
        };
        out.push(1, 4 + len(&mode), format!("{BOLD}{color}VIM:{mode}{RESET}"));
    }
    if let Some(agent) = get("/agent/name") {
        out.icon(1, "🤖", CYAN, &format!("agent:{}", truncate(&agent, 20)));
    }
    if let Some(name) = get("/session_name") {
        out.icon(1, "🏷", CYAN, &truncate(&name, 30));
    }

    let worktree = get("/workspace/git_worktree");
    if let Some(dir) = project_dir.map(Path::new) {
        let parent = dir.parent().filter(|p| worktree.is_some() && !p.as_os_str().is_empty());
        out.icon(1, "📁", YELLOW, &leaf(parent.unwrap_or(dir)));
    }
    if let Some(name) = &worktree {
        out.icon(1, "🪵", CYAN, &truncate(name, 28));
    }

    push_git(&mut out, git, worktree.as_deref());

    let tokens = |ptr: &str| num(data, ptr).map(round);
    let total = tokens("/context_window/total_input_tokens").unwrap_or(0)
        + tokens("/context_window/total_output_tokens").unwrap_or(0);
    out.plain(1, format!("{total} tokens"));

    let subagents = get("/session_id").map_or(0, |id| fsinfo::count_subagents(&id));
    if subagents > 0 {
        let body = format!("{subagents} sub-agent{}", if subagents > 1 { "s" } else { "" });
        out.push(3, 3 + len(&body), format!("{CYAN}🤖 {body}{RESET}"));
    }
    if let (Some(owner), Some(name)) = (get("/workspace/repo/owner"), get("/workspace/repo/name")) {
        out.icon(2, "⬡", DIM, &format!("{owner}/{name}"));
    }
    if let Some(number) = get("/pr/number") {
        let state = get("/pr/review_state");
        let (color, state) = match state.as_deref() {
            Some("approved") => (GREEN, "approved"),
            Some("changes_requested") => (RED, "changes"),
            Some("draft") => (DIM, "draft"),
            other => (YELLOW, other.unwrap_or("open")),
        };
        let body = format!("PR #{number} ({state})");
        out.push(2, len(&body), format!("{color}{body}{RESET}"));
    }

    let ctx = num(data, "/context_window/used_percentage").map(round);
    let color = usage_color(ctx.unwrap_or(0));
    out.push(0, 21, format!("🗃️ Context {color}{}{RESET}", bar(ctx.unwrap_or(0))));
    if let Some(pct) = ctx {
        out.push(1, len(&pct.to_string()) + 1, format!("{color}{pct}%{RESET}"));
    }
    out.rate_limit(data, "five_hour", "🕔", "Usage", false);
    out.rate_limit(data, "seven_day", "📅", "Weekly", true);

    if let Some(version) = get("/version") {
        out.plain(2, format!("current: {version}"));
    }
    if let Some(style) = get("/output_style/name").filter(|s| !s.eq_ignore_ascii_case("default")) {
        out.icon(3, "✎", "", &style);
    }
    if data.pointer("/thinking/enabled") == Some(&Value::Bool(true)) {
        out.icon(3, "💭", "", "thinking");
    }
    out.plain(3, format!("{claude_md} CLAUDE.md"));
    out.icon(3, "🪝", "", &format!("{} hooks", fsinfo::count_hooks()));

    if let Some(input) = tokens("/context_window/current_usage/input_tokens") {
        let usage = |key| tokens(&format!("/context_window/current_usage/{key}")).unwrap_or(0);
        let read = usage("cache_read_input_tokens");
        let all = input + usage("cache_creation_input_tokens") + read;
        let hit = if all > 0 { read * 100 / all } else { 0 };
        out.push(3, 8 + len(&hit.to_string()), format!("cache: {}{hit}%{RESET}", cache_color(hit)));
        let output = compact_tokens(usage("output_tokens"));
        out.plain(3, format!("in: {} out: {output}", compact_tokens(input)));
    }
    if let Some(cost) = num(data, "/cost/total_cost_usd").filter(|&c| c != 0.0) {
        out.icon(2, "💰", "", &format!("${cost:.4}"));
    }
    if let Some(time) = num(data, "/cost/total_duration_ms").and_then(active_time) {
        out.icon(3, "⚡", "", &time);
    }
    if let Some(time) = num(data, "/cost/total_api_duration_ms").and_then(api_duration) {
        out.icon(3, "⏱", "", &time);
    }
    let mins = get("/transcript_path").map_or(0, |p| fsinfo::session_minutes(&p));
    if mins > 0 {
        out.icon(3, "🕐", "", &format!("{mins}m"));
    }
    out.0
}

fn model_item(data: &Value) -> Item {
    let model = text(data, "/model/display_name").unwrap_or_else(|| "Unknown".to_owned());
    let (effort, effort_width) = match text(data, "/effort/level") {
        Some(level) => {
            let color = match level.as_str() {
                "low" => GREEN,
                "medium" => YELLOW,
                "high" => ORANGE,
                "xhigh" | "max" => RED,
                _ => RESET,
            };
            (format!(" / {color}{level}{RESET}{BOLD}"), 3 + len(&level))
        }
        None => (String::new(), 0),
    };
    Item {
        text: format!("🧠 {BOLD}[{model}{effort}]{RESET}"),
        width: 5 + len(&model) + effort_width,
        priority: 0,
    }
}

fn push_git(out: &mut Items, git: &Git, worktree: Option<&str>) {
    if !git.branch.is_empty() && !worktree.is_some_and(|w| git.branch.contains(w)) {
        let short = truncate(&git.branch, if worktree.is_some() { 28 } else { 30 });
        out.push(1, 9 + len(&short), format!("🌿 git:({MAGENTA}{short}{RESET})"));
    }

    let count = |color: &str, sign: &str, n: u64| format!("{color}{sign}{n}{RESET}");
    let width = |n: u64| 1 + len(&n.to_string());
    match (git.ahead, git.behind) {
        (0, 0) => {}
        (a, 0) => out.push(2, width(a), count(GREEN, "↑", a)),
        (0, b) => out.push(2, width(b), count(RED, "↓", b)),
        (a, b) => {
            let text = format!("{} {}", count(GREEN, "↑", a), count(RED, "↓", b));
            out.push(2, width(a) + 1 + width(b), text);
        }
    }
    for (priority, color, sign, n) in [
        (2, GREEN, "+", git.staged),
        (2, YELLOW, "~", git.modified),
        (3, DIM, "?", git.untracked),
    ] {
        if n > 0 {
            out.push(priority, width(n), count(color, sign, n));
        }
    }
    if git.added > 0 || git.deleted > 0 {
        let (added, deleted) = (count(GREEN, "+", git.added), count(RED, "-", git.deleted));
        out.push(3, width(git.added) + 1 + width(git.deleted) + 6, format!("{added}/{deleted} lines"));
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn model_includes_effort_when_present() {
        let item = model_item(&json!({
            "model": {"display_name": "Opus 5.6"}, "effort": {"level": "medium"},
        }));
        assert_eq!(item.text, format!("🧠 {BOLD}[Opus 5.6 / {YELLOW}medium{RESET}{BOLD}]{RESET}"));
        assert_eq!(item.width, len("🧠 [Opus 5.6 / medium]"));

        let item = model_item(&json!({"model": {"display_name": "Haiku"}}));
        assert_eq!(item.text, format!("🧠 {BOLD}[Haiku]{RESET}"));
        assert_eq!(item.width, len("🧠 [Haiku]"));
    }
}
