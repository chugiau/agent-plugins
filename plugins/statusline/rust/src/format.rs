pub const GREEN: &str = "\x1b[0;32m";
pub const RED: &str = "\x1b[0;31m";
pub const ORANGE: &str = "\x1b[0;33m";
pub const YELLOW: &str = "\x1b[1;33m";
pub const MAGENTA: &str = "\x1b[0;35m";
pub const CYAN: &str = "\x1b[0;36m";
pub const RESET: &str = "\x1b[0m";
pub const DIM: &str = "\x1b[2m";
pub const BOLD: &str = "\x1b[1m";

pub fn bar(pct: i64) -> String {
    let filled = ((pct * 10 + 50).div_euclid(100)).clamp(0, 10) as usize;
    "█".repeat(filled) + &"░".repeat(10 - filled)
}

pub fn compact_tokens(n: i64) -> String {
    match n {
        1_000_000.. => format!("{}.{}m", n / 1_000_000, n % 1_000_000 / 100_000),
        1_000.. => format!("{}.{}k", n / 1_000, n % 1_000 / 100),
        _ => n.to_string(),
    }
}

/// 以 UTF-16 長度估算可見寬度：emoji 為 2，其餘多為 1。
pub fn len(s: &str) -> usize {
    s.encode_utf16().count()
}

pub fn prefix(s: &str, max: usize) -> &str {
    let mut used = 0;
    let end = s.char_indices().find(|(_, c)| {
        used += c.len_utf16();
        used > max
    });
    end.map_or(s, |(i, _)| &s[..i])
}

pub fn truncate(name: &str, max: usize) -> String {
    let short = prefix(name, max);
    if short.len() < name.len() { format!("{short}…") } else { name.to_owned() }
}

pub fn active_time(ms: f64) -> Option<String> {
    let secs = (ms / 1000.0) as i64;
    let (h, m) = (secs / 3600, secs % 3600 / 60);
    match secs {
        ..=0 => None,
        _ if h > 0 => Some(format!("{h}h {m}m")),
        _ => Some(format!("{m}m")),
    }
}

pub fn api_duration(ms: f64) -> Option<String> {
    let secs = (ms / 1000.0) as i64;
    let (h, m, s) = (secs / 3600, secs % 3600 / 60, secs % 60);
    match secs {
        ..=0 => None,
        _ if h > 0 => Some(format!("{h}h {m}m {s}s")),
        _ if m > 0 => Some(format!("{m}m {s}s")),
        _ => Some(format!("{s}s")),
    }
}

pub fn reset_countdown(secs_left: i64, days: bool) -> String {
    if secs_left <= 0 {
        "(resetting)".to_owned()
    } else if days {
        format!("(resets in {}d {}h)", secs_left / 86400, secs_left % 86400 / 3600)
    } else {
        format!("(resets in {}h {}m)", secs_left / 3600, secs_left % 3600 / 60)
    }
}

pub fn usage_color(pct: i64) -> &'static str {
    match pct {
        90.. => RED,
        80.. => ORANGE,
        40.. => YELLOW,
        _ => GREEN,
    }
}

pub fn cache_color(pct: i64) -> &'static str {
    match pct {
        75.. => GREEN,
        50.. => YELLOW,
        25.. => ORANGE,
        _ => RED,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn formats() {
        assert_eq!(bar(0), "░░░░░░░░░░");
        assert_eq!(bar(45), "█████░░░░░");
        assert_eq!(bar(250), "██████████");
        assert_eq!(compact_tokens(999), "999");
        assert_eq!(compact_tokens(170_234), "170.2k");
        assert_eq!(compact_tokens(1_234_567), "1.2m");
        assert_eq!(truncate("中文字", 3), "中文字");
        assert_eq!(truncate("中文字串", 3), "中文字…");
        assert_eq!(active_time(999.0), None);
        assert_eq!(active_time(4_320_000.0).unwrap(), "1h 12m");
        assert_eq!(api_duration(3_792_000.0).unwrap(), "1h 3m 12s");
        assert_eq!(reset_countdown(0, false), "(resetting)");
        assert_eq!(reset_countdown(7_500, false), "(resets in 2h 5m)");
        assert_eq!(reset_countdown(100_000, true), "(resets in 1d 3h)");
    }
}
