use std::process::{Child, Command, Stdio};

#[derive(Default, Debug, PartialEq)]
pub struct Git {
    pub branch: String,
    pub ahead: u64,
    pub behind: u64,
    pub staged: u64,
    pub modified: u64,
    pub untracked: u64,
    pub added: u64,
    pub deleted: u64,
    index_dirty: bool,
    tree_dirty: bool,
}

pub fn collect(dir: &str) -> Git {
    let status = ["status", "--porcelain=v2", "--branch", "--ahead-behind"];
    let mut git = finish(spawn(dir, &status)).map(|s| parse_status(&s)).unwrap_or_default();

    if git.branch.is_empty() {
        // detached HEAD，或 status 無法執行（例如 bare repo）。
        git.branch = finish(spawn(dir, &["symbolic-ref", "--short", "HEAD"]))
            .or_else(|| finish(spawn(dir, &["rev-parse", "--short", "HEAD"])))
            .map(|s| s.trim().to_owned())
            .unwrap_or_default();
    }

    let tree = git.tree_dirty.then(|| spawn(dir, &["diff", "--numstat"]));
    let index = git.index_dirty.then(|| spawn(dir, &["diff", "--cached", "--numstat"]));
    for out in [tree, index].into_iter().flatten().filter_map(finish) {
        for line in out.lines() {
            let mut cols = line.split('\t').map(|n| n.parse().unwrap_or(0));
            git.added += cols.next().unwrap_or(0);
            git.deleted += cols.next().unwrap_or(0);
        }
    }
    git
}

fn spawn(dir: &str, args: &[&str]) -> Option<Child> {
    Command::new("git")
        .args(["-C", dir, "--no-optional-locks"])
        .args(args)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()
        .ok()
}

fn finish(child: Option<Child>) -> Option<String> {
    let out = child?.wait_with_output().ok()?;
    out.status.success().then(|| String::from_utf8_lossy(&out.stdout).into_owned())
}

fn parse_status(out: &str) -> Git {
    let mut git = Git::default();
    for line in out.lines() {
        if let Some(head) = line.strip_prefix("# branch.head ") {
            if head != "(detached)" {
                git.branch = head.to_owned();
            }
        } else if let Some(ab) = line.strip_prefix("# branch.ab ") {
            let mut n = ab.split(' ').map(|n| n[1..].parse().unwrap_or(0));
            git.ahead = n.next().unwrap_or(0);
            git.behind = n.next().unwrap_or(0);
        } else if line.starts_with("? ") {
            git.untracked += 1;
        } else if let [b'1' | b'2' | b'u', b' ', x, y, ..] = *line.as_bytes() {
            git.staged += matches!(x, b'A' | b'M' | b'D' | b'R' | b'C') as u64;
            git.modified += matches!(y, b'M' | b'D') as u64;
            git.index_dirty |= x != b'.';
            git.tree_dirty |= y != b'.';
        }
    }
    if git.staged == 0 && git.modified == 0 {
        git.index_dirty = false;
        git.tree_dirty = false;
    }
    git
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_porcelain_v2() {
        let git = parse_status(
            "# branch.oid abc\n# branch.head feat/x\n# branch.upstream origin/feat/x\n# branch.ab +2 -13\n\
             1 M. N... 100644 100644 100644 a b src/a.rs\n\
             1 .M N... 100644 100644 100644 a b src/b.rs\n\
             2 R. N... 100644 100644 100644 a b R100 new\told\n\
             ? notes.txt\n",
        );
        assert_eq!(git.branch, "feat/x");
        assert_eq!((git.ahead, git.behind), (2, 13));
        assert_eq!((git.staged, git.modified, git.untracked), (2, 1, 1));
        assert!(git.index_dirty && git.tree_dirty);
    }

    #[test]
    fn detached_head_has_no_branch() {
        assert_eq!(parse_status("# branch.oid abc\n# branch.head (detached)\n"), Git::default());
    }
}
