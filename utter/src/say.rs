//! What the compiler, and the programs it makes, say about mistakes, in the language of the program.
//!
//! Messages are written in English where they arise; `grammar/messages.txt` holds them in the other languages.
use crate::syntax::{Lang, Pat};
use std::collections::HashMap;
use std::sync::OnceLock;

const TABLE: &str = include_str!("../grammar/messages.txt");
/// Between the messages of the compiler and those of a running program.
const RUNNING: &str = "\n# While a program runs";

/// Something filled into a message.
#[derive(Clone, Debug)]
pub enum With {
    /// a message itself, such as "a list of numbers"
    Word(&'static str),
    Own(String),
}
#[derive(Clone, Debug)]
pub struct Say {
    pub text: &'static str,
    pub with: Vec<With>,
}
impl From<&'static str> for With {
    fn from(s: &'static str) -> With {
        With::Word(s)
    }
}
impl From<String> for With {
    fn from(s: String) -> With {
        With::Own(s)
    }
}
impl From<f64> for With {
    fn from(v: f64) -> With {
        With::Own(v.to_string())
    }
}
impl From<&'static str> for Say {
    fn from(text: &'static str) -> Say {
        Say { text, with: vec![] }
    }
}
/// A message with its gaps `{}` filled in, still open to any language.
#[macro_export]
macro_rules! say {
    ($t:literal $(, $w:expr)* $(,)?) => { $crate::say::Say { text: $t, with: vec![$($crate::say::With::from($w)),*] } };
}

type Wordings = HashMap<&'static str, &'static str>;
fn table() -> &'static HashMap<&'static str, Wordings> {
    static T: OnceLock<HashMap<&'static str, Wordings>> = OnceLock::new();
    T.get_or_init(|| entries(TABLE).into_iter().map(|(t, w)| (t, w.into_iter().collect())).collect())
}
type Entry = (&'static str, Vec<(&'static str, &'static str)>);
fn entries(s: &'static str) -> Vec<Entry> {
    let mut v: Vec<Entry> = vec![];
    for l in s.lines().filter(|l| !l.starts_with('#')) {
        match l.strip_prefix("  ") {
            Some(l) => v.last_mut().unwrap().1.push(l.split_at(2)),
            None => v.push((l, vec![])),
        }
    }
    v.iter_mut().for_each(|e| e.1.iter_mut().for_each(|w| w.1 = &w.1[1..]));
    v
}
/// One message in a language, with sentence forms in place but its gaps still open.
fn wording(text: &'static str, l: &Lang) -> String {
    let Some(t) = table().get(text).and_then(|w| w.get(l.code.as_str())) else { return text.into() };
    let mut s = String::new();
    let mut rest = *t;
    while let Some((a, b)) = rest.split_once('[') {
        s += a;
        match b.split_once(']') {
            Some((op, after)) if !op.is_empty() && op.bytes().all(|c| c.is_ascii_lowercase()) => {
                s += &form(op, l);
                rest = after;
            }
            _ => {
                s.push('[');
                rest = b;
            }
        }
    }
    s + rest
}
/// How a sentence form looks, with "…" for what goes into it.
fn form(op: &str, l: &Lang) -> String {
    let show = |p: &[Pat]| {
        let words: Vec<String> = p
            .iter()
            .map(|x| match x {
                Pat::Lit(w) => w.iter().collect(),
                Pat::Slot(..) => "…".into(),
            })
            .collect();
        l.joined(&words).trim_end_matches(['…', ' ', ':', ',']).to_string()
    };
    if let Some((_, _, a)) = l.infix.iter().find(|x| x.0 == op) {
        return format!("… {} …", show(&a[0]));
    }
    let e = l.by_class.iter().flatten().find(|e| e.op == op).unwrap_or_else(|| panic!("messages: no sentence form {op}"));
    let ends = matches!(e.alts[0].last(), Some(Pat::Slot(_, t)) if *t != 'S');
    show(&e.alts[0])
        + if !ends {
            ""
        } else if l.spaced {
            " …"
        } else {
            "…"
        }
}
impl Say {
    pub fn to(&self, l: &Lang) -> String {
        let t = wording(self.text, l);
        let with = |i: usize| match self.with.get(i) {
            Some(With::Word(w)) => wording(w, l),
            Some(With::Own(s)) => s.clone(),
            None => String::new(),
        };
        let (mut s, mut n, mut rest) = (String::new(), 0, &t[..]);
        while let Some((a, b)) = rest.split_once('{') {
            let Some((i, after)) = b.split_once('}') else { break };
            s += a;
            s += &with(i.parse().unwrap_or(n));
            n += 1;
            rest = after;
        }
        s + rest
    }
}
/// The messages of a running program, in the order of the runtime's table.
pub fn running(l: &Lang) -> Vec<String> {
    let from = TABLE.split_once(RUNNING).unwrap().1.split_once('\n').unwrap().1;
    entries(from).into_iter().map(|e| wording(e.0, l)).collect()
}

/// Every message the compiler can give exists in every language, with the same gaps.
#[test]
fn messages_are_complete() {
    let all = entries(TABLE);
    let gaps = |t: &str| (t.matches('{').count(), t.matches('#').count(), t.matches('@').count());
    for (t, w) in &all {
        let codes: Vec<&str> = w.iter().map(|x| x.0).collect();
        assert_eq!(codes, ["es", "fr", "de", "pt", "hi", "ja", "zh"], "{t}");
        for (c, x) in w {
            assert_eq!(gaps(t), gaps(x), "{c}: {x}");
            let l = crate::language(c).unwrap();
            assert!(!wording(t, l).contains('['), "{c}: {}", wording(t, l));
        }
    }
    let known: std::collections::HashSet<&str> = all.iter().map(|e| e.0).collect();
    assert_eq!(known.len(), all.len(), "a message stands in the table twice");
    let mut used = 0;
    let mut dirs = vec![std::path::PathBuf::from(concat!(env!("CARGO_MANIFEST_DIR"), "/src"))];
    while let Some(d) = dirs.pop() {
        for f in std::fs::read_dir(d).unwrap().map(|f| f.unwrap().path()) {
            if f.is_dir() {
                dirs.push(f);
                continue;
            }
            if f.ends_with("say.rs") {
                continue;
            }
            let s = std::fs::read_to_string(&f).unwrap();
            for start in ["say!(", "e(\"", "no(\""] {
                for (i, _) in s.match_indices(start).filter(|m| !s[..m.0].ends_with(|c: char| c.is_alphanumeric() || c == '_')) {
                    let Some(rest) = s[i + start.len() - start.ends_with('"') as usize..].trim_start().strip_prefix('"') else {
                        continue;
                    };
                    let mut t = String::new();
                    let mut c = rest.chars();
                    loop {
                        match c.next().unwrap() {
                            '"' => break,
                            '\\' => t.push(c.next().unwrap()),
                            x => t.push(x),
                        }
                    }
                    if !t.starts_with("internal") {
                        assert!(known.contains(&t[..]), "{}: not in grammar/messages.txt: {t}", f.display());
                        used += 1;
                    }
                }
            }
        }
    }
    assert!(used > 90, "{used}");
}
