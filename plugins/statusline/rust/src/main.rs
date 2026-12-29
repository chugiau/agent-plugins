mod format;
mod fsinfo;
mod git;
mod items;
mod layout;

use serde_json::Value;
use std::io::{Read, Write};

fn main() {
    let mut raw = Vec::new();
    let _ = std::io::stdin().read_to_end(&mut raw);
    let data: Value = serde_json::from_slice(&raw).unwrap_or(Value::Null);

    let cwd = items::text(&data, "/workspace/current_dir").or_else(|| items::text(&data, "/cwd"));
    let project_dir = items::text(&data, "/workspace/project_dir").or_else(|| cwd.clone());

    let (git, claude_md) = std::thread::scope(|s| {
        let scan = s.spawn(|| project_dir.as_deref().map_or(0, fsinfo::count_claude_md));
        let git = cwd.as_deref().map(git::collect).unwrap_or_default();
        (git, scan.join().unwrap_or(0))
    });

    let items = items::build(&data, project_dir.as_deref(), &git, claude_md);
    let out = layout::render(items, columns());
    let _ = std::io::stdout().write_all(out.as_bytes());
}

fn columns() -> usize {
    ["CLAUDE_STATUSLINE_COLS", "COLUMNS"]
        .iter()
        .filter_map(|k| std::env::var(k).ok()?.parse().ok())
        .find(|&n| n > 0)
        .unwrap_or(80)
}
