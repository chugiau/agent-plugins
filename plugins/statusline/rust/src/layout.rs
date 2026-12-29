use crate::format::prefix;
use crate::items::Item;

const MAX_LINES: usize = 5;
const SEP: &str = " | ";

pub fn render(mut items: Vec<Item>, columns: usize) -> String {
    let cap = columns.saturating_sub(1);
    items.retain(|i| i.priority == 0 || i.width <= cap);

    let mut lines = pack(&items, cap);
    while lines.len() > MAX_LINES {
        // max_by_key 在同分時取最後一個，即最右側的項目。
        let Some((idx, _)) =
            items.iter().enumerate().filter(|(_, i)| i.priority > 0).max_by_key(|(_, i)| i.priority)
        else {
            break;
        };
        items.remove(idx);
        lines = pack(&items, cap);
    }

    let mut out = String::new();
    for (text, width) in lines {
        if width <= columns {
            out.push_str(&text);
        } else {
            out.push_str(prefix(&strip_ansi(&text), cap));
            out.push('…');
        }
        out.push('\n');
    }
    out
}

fn pack(items: &[Item], cap: usize) -> Vec<(String, usize)> {
    let mut lines: Vec<(String, usize)> = Vec::new();
    for item in items {
        match lines.last_mut() {
            Some((text, width)) if *width + SEP.len() + item.width <= cap => {
                text.push_str(SEP);
                text.push_str(&item.text);
                *width += SEP.len() + item.width;
            }
            _ => lines.push((item.text.clone(), item.width)),
        }
    }
    lines
}

fn strip_ansi(text: &str) -> String {
    let mut parts = text.split("\x1b[");
    let mut out = parts.next().unwrap_or_default().to_owned();
    for part in parts {
        out.push_str(part.split_once('m').map_or(part, |(_, rest)| rest));
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    fn item(text: &str, priority: u8) -> Item {
        Item { text: text.to_owned(), width: text.len(), priority }
    }

    #[test]
    fn wraps_within_width() {
        let items = || vec![item("aaaa", 0), item("bbbb", 1), item("cccc", 2)];
        assert_eq!(render(items(), 80), "aaaa | bbbb | cccc\n");
        assert_eq!(render(items(), 12), "aaaa | bbbb\ncccc\n");
    }

    #[test]
    fn drops_rightmost_lowest_priority_first() {
        let items = vec![
            item("p0", 0), item("x3", 3), item("a1", 1), item("b2", 2),
            item("y3", 3), item("c1", 1), item("d1", 1),
        ];
        assert_eq!(render(items, 4), "p0\na1\nb2\nc1\nd1\n");
    }

    #[test]
    fn truncates_oversized_required_item() {
        let mut long = item("\x1b[1mabcdefgh\x1b[0m", 0);
        long.width = 8;
        assert_eq!(render(vec![long, item("too long", 1)], 5), "abcd…\n");
    }
}
