//! `utter format`: the same words, evenly laid out. Notes and quoted text stay as they are.
use crate::syntax::*;
use std::collections::HashSet;

/// Where each sentence begins, and how many blocks it stands in.
fn starts(parts: &[Part], depth: usize, out: &mut Vec<(usize, usize)>) {
    for p in parts {
        out.push((p.a, depth));
        starts(&p.kids, depth + 1, out);
    }
}
/// Four spaces for each block, one space between words, a capital letter at the beginning of each sentence that does not
/// begin with a name of the author's own, and never two empty lines in a row.
pub fn tidy(text: &str, l: &Lang, own: &HashSet<String>) -> Result<String, (usize, String)> {
    let src = Source::new(text, l).map_err(|(line, m)| (line, m.to(l)))?;
    let parts = src.parts().map_err(|(at, m)| (src.line(at), m.to(l)))?;
    let mut at = vec![];
    starts(&parts, 0, &mut at);
    let begins: Vec<(usize, usize)> = at.iter().map(|(p, d)| (src.span(*p, *p).0, *d)).collect();
    let cs = src.author();
    let mut out = String::new();
    let (mut i, mut next, mut empty, mut depth) = (0, 0, true, 0);
    while i < cs.len() {
        let end = (i..cs.len()).find(|j| cs[*j] == '\n').unwrap_or(cs.len());
        let first = (i..end).find(|j| !cs[*j].is_whitespace()).unwrap_or(end);
        while next < begins.len() && begins[next].0 < first {
            depth = begins[next].1;
            next += 1;
        }
        // A line that goes on with a note or a text from the line before is left alone.
        let inside = first > i && !src.is_code(i) || first == i && i > 0 && !src.is_code(i - 1);
        if first == end && !inside {
            if !empty {
                out.push('\n');
            }
            empty = true;
            i = end + 1;
            continue;
        }
        empty = false;
        let from = if inside {
            i
        } else {
            let own = begins.get(next).filter(|b| b.0 == first);
            // A note stands with the sentence below it; the rest of a long sentence stands further to the right.
            let deep = match own {
                Some(b) => b.1,
                None if src.is_code(first) => depth + 2,
                None => begins.get(next).map_or(depth, |b| b.1),
            };
            out.push_str(&"    ".repeat(deep));
            first
        };
        let mut line = String::new();
        for j in from..end {
            let c = cs[j];
            let start = begins.binary_search_by_key(&j, |b| b.0).is_ok();
            if !src.is_code(j) {
                line.push(c);
            } else if c == ' ' || c == '\t' {
                if !line.ends_with(' ') {
                    line.push(' ');
                }
            } else if start && l.opens(&cs[j..end], own) && c.is_lowercase() && c.to_uppercase().count() == 1 {
                line.extend(c.to_uppercase());
            } else {
                line.push(c);
            }
        }
        // Spaces at the end of a line belong to a text only if the text goes on below.
        out.push_str(if end < cs.len() && !src.is_code(end) { &line } else { line.trim_end() });
        out.push('\n');
        i = end + 1;
    }
    while out.ends_with("\n\n") {
        out.pop();
    }
    Ok(out)
}
