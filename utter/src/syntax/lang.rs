//! A human language: the wording of every construct, read from its grammar file.
use super::*;
use crate::ops::*;
use std::collections::{BTreeSet, HashMap, HashSet};

#[derive(Clone, Debug, PartialEq)]
pub enum Pat {
    Lit(Vec<char>),
    Slot(usize, char),
}
pub struct Entry {
    pub op: &'static str,
    /// Wordings; the first is used for writing.
    pub alts: Vec<Vec<Pat>>,
    /// The first wording with a colon before the last slot, for actions in the lines below.
    pub block: Vec<Pat>,
    /// Everything that is understood.
    pub reads: Vec<Vec<Pat>>,
}
pub struct Lang {
    pub code: String,
    pub name: String,
    pub spaced: bool,
    pub decimal_comma: bool,
    pub articles: Vec<Vec<char>>,
    /// words that join two inputs, and so cannot be inside an unquoted new name
    pub apart: Vec<Vec<char>>,
    pub by_class: [Vec<Entry>; 5],
    pub infix: Vec<(&'static str, u8, Vec<Vec<Pat>>)>,
    pub and: Vec<Vec<Pat>>,
    pub or: Vec<Vec<Pat>>,
    pub seq: Vec<Vec<Pat>>,
    /// "otherwise" and "otherwise, if ..." as lines of their own
    pub other: Vec<Vec<Pat>>,
    pub other_if: Vec<Vec<Pat>>,
    /// between the parts of a list, and before the last one
    pub list_next: Vec<Vec<Pat>>,
    pub list_last: Vec<Vec<Pat>>,
    pub msgs: HashMap<String, String>,
    pub props: HashMap<String, String>,
    pub same: Vec<Vec<Vec<char>>>,
    contract: Vec<(Vec<char>, Vec<char>)>,
    rewrite: Vec<(String, String)>,
    /// all words of its sentences; single characters where words are not set apart
    vocabulary: HashSet<Vec<char>>,
}

pub fn is_word(c: char) -> bool {
    c.is_alphanumeric() || c == '_' || ('\u{900}'..='\u{963}').contains(&c) || ('\u{300}'..='\u{36f}').contains(&c)
}
pub fn is_cjk(c: char) -> bool {
    ('\u{3040}'..='\u{30ff}').contains(&c) || ('\u{3400}'..='\u{9fff}').contains(&c)
}
pub fn lower(c: char) -> char {
    let mut l = c.to_lowercase();
    match (l.next(), l.next()) {
        (Some(a), None) => a,
        _ => c,
    }
}

/// Words that hold sentences together.
const PARTS: &[&str] = &["cond.and", "cond.or", "seq", "otherwise", "list.next", "list.last"];

/// `(a|b)` in a grammar line stands for two lines; the first choice is the one used for writing.
fn expand(src: &str) -> Vec<String> {
    let mut from = 0;
    while let Some(a) = src[from..].find('(').map(|i| i + from) {
        let Some(b) = src[a..].find(')').map(|i| i + a) else { break };
        let inner = &src[a + 1..b];
        if inner.contains('|') {
            return inner.split('|').flat_map(|w| expand(&format!("{}{}{}", &src[..a], w, &src[b + 1..]))).collect();
        }
        from = b;
    }
    vec![src.into()]
}
/// Does the wording begin with a value? Such phrases are found by growing the value before them.
pub fn leads(p: &[Pat]) -> bool {
    matches!(p.first(), Some(Pat::Slot(_, 'e' | 't' | 'n' | 'a' | '#' | 'c')))
}
/// Splits wording into words and signs.
pub fn words(cs: &[char], out: &mut Vec<Pat>) {
    let mut i = 0;
    while i < cs.len() {
        let s = i;
        i += 1;
        if cs[s].is_whitespace() {
            continue;
        }
        while is_word(cs[s]) && i < cs.len() && is_word(cs[i]) {
            i += 1;
        }
        out.push(Pat::Lit(cs[s..i].to_vec()));
    }
}
fn compile(src: &str, slots: &str) -> Result<Vec<Pat>, String> {
    let cs: Vec<char> = src.trim().chars().map(normal).collect();
    let (mut out, mut i) = (vec![], 0);
    while i < cs.len() {
        let e = (i..cs.len()).find(|j| cs[*j] == '{').unwrap_or(cs.len());
        words(&cs[i..e], &mut out);
        if e < cs.len() {
            let d = cs[e + 1].to_digit(10).ok_or("bad slot")? as usize;
            out.push(Pat::Slot(d, slots.chars().nth(d).ok_or_else(|| format!("slot {d} does not exist in '{src}'"))?));
        }
        i = e + 3;
    }
    Ok(out)
}
fn block_form(p: &[Pat]) -> Option<Vec<Pat>> {
    let (Pat::Slot(_, 'S'), n) = (p.last()?, p.len() - 1) else { return None };
    let mut v = p[..n].to_vec();
    match v.last() {
        Some(Pat::Lit(w)) if w == &[':'] => return Some(p.to_vec()),
        Some(Pat::Lit(w)) if w == &[','] => _ = v.pop(),
        _ => {}
    }
    v.push(Pat::Lit(vec![':']));
    v.push(p[n].clone());
    Some(v)
}

impl Lang {
    pub fn load(src: &str) -> Result<Lang, String> {
        let mut l = Lang {
            code: String::new(),
            name: String::new(),
            spaced: true,
            decimal_comma: false,
            articles: vec![],
            apart: vec![],
            by_class: Default::default(),
            infix: vec![],
            and: vec![],
            or: vec![],
            seq: vec![],
            other: vec![],
            other_if: vec![],
            list_next: vec![],
            list_last: vec![],
            msgs: HashMap::new(),
            props: HashMap::new(),
            same: vec![],
            contract: vec![],
            vocabulary: HashSet::new(),
            rewrite: vec![],
        };
        let list =
            |v: &str| -> Vec<Vec<char>> { v.split_whitespace().map(|w| w.chars().map(normal).map(lower).collect()).collect() };
        let mut raw: Vec<(String, Vec<String>)> = vec![];
        for line in src.lines() {
            let t = line.trim_end();
            if t.is_empty() || t.starts_with('#') {
                continue;
            }
            if let Some(r) = t.strip_prefix('@') {
                let (k, v) = r.split_once(' ').unwrap_or((r, ""));
                match k {
                    "code" => l.code = v.into(),
                    "name" => l.name = v.into(),
                    "spaced" => l.spaced = v == "yes",
                    "comma" => l.decimal_comma = v == "decimal",
                    "articles" => l.articles = list(v),
                    "apart" => l.apart = list(v),
                    // Forms of one word that differ only in gender, number or case are read as the same word.
                    "same" => l.same.push(list(v)),
                    // "del = de el": read as the long form, written as the short one.
                    "contract" => {
                        let (a, b) = v.split_once(" = ").ok_or("bad @contract")?;
                        let long = b.to_string() + if a.ends_with('\'') { " " } else { "" };
                        l.contract.push((a.chars().collect(), long.chars().collect()));
                    }
                    // Agreement applied only when writing.
                    "write" => {
                        let (a, b) = v.split_once(" = ").ok_or("bad @write")?;
                        l.rewrite.push((a.into(), b.into()));
                    }
                    _ => return Err(format!("unknown setting @{k}")),
                }
            } else if let Some(r) = t.trim_start().strip_prefix("| ") {
                raw.last_mut().ok_or("alternative without an entry")?.1.push(r.into());
            } else {
                let (k, v) = t.split_once('=').ok_or_else(|| format!("line without '=': {t}"))?;
                raw.push((k.trim().into(), vec![v.trim().into()]));
            }
        }
        let mut seen = BTreeSet::new();
        for (k, alts) in raw {
            if !seen.insert(k.clone()) {
                return Err(format!("{}: '{k}' is defined twice", l.code));
            }
            let comp = |slots: &str| -> Result<Vec<Vec<Pat>>, String> {
                alts.iter().flat_map(|a| expand(a)).map(|a| compile(&l.long(&a), slots)).collect()
            };
            if let Some(m) = k.strip_prefix("msg.") {
                l.msgs.insert(m.into(), alts[0].clone());
            } else if let Some(p) = k.strip_prefix("prop.") {
                l.props.insert(p.into(), alts[0].clone());
            } else if let Some(op) = k.strip_prefix("infix.") {
                let (name, lv) = INFIX.iter().find(|o| o.0 == op).ok_or_else(|| format!("unknown operator {op}"))?;
                let right = (b'0' + lv + 1) as char;
                let mut a = comp(&format!(" {right}"))?;
                for p in a.iter_mut() {
                    if !p.iter().any(|x| matches!(x, Pat::Slot(..))) {
                        p.push(Pat::Slot(1, right));
                    }
                }
                let sign = match op {
                    "plus" => "+",
                    "minus" => "-",
                    "times" => "*",
                    "over" => "/",
                    "power" => "^",
                    _ => "",
                };
                if !sign.is_empty() {
                    let mut p = compile(sign, "")?;
                    p.push(Pat::Slot(1, right));
                    a.push(p);
                }
                l.infix.push((name, *lv, a));
            } else if let Some(i) = PARTS.iter().position(|x| *x == k) {
                let a = comp("")?;
                *[&mut l.and, &mut l.or, &mut l.seq, &mut l.other, &mut l.list_next, &mut l.list_last][i] = a;
            } else if k == "otherwise.if" {
                l.other_if = comp("c")?;
            } else {
                let d = def(&k).ok_or_else(|| format!("{}: unknown construct '{k}'", l.code))?;
                let mut a = comp(d.slots)?;
                if a.iter().any(|p| p.iter().filter(|x| matches!(x, Pat::Slot(..))).count() != d.slots.len()) {
                    return Err(format!("{}: '{k}' must use each of its {} slots once", l.code, d.slots.len()));
                }
                if d.class == Class::Expr {
                    // A phrase that ends with a value stops before the next operator.
                    for p in a.iter_mut() {
                        if let Some(Pat::Slot(_, t @ 'e')) = p.last_mut() {
                            *t = 't';
                        }
                    }
                }
                let blocks: Vec<_> = a.iter().filter_map(|p| block_form(p)).collect();
                if d.slots.ends_with('S') && blocks.len() != a.len() {
                    return Err(format!("{}: in '{k}' the actions must come last", l.code));
                }
                if let Some(i) = introduced(d.name) {
                    let at = |p: &[Pat], f: &dyn Fn(usize, char) -> bool| {
                        p.iter().position(|x| matches!(x, Pat::Slot(n, t) if f(*n, *t)))
                    };
                    if a.iter().any(|p| at(p, &|n, _| n == i) > at(p, &|_, t| matches!(t, 'e' | 'c' | 'S')).or(Some(99))) {
                        return Err(format!("{}: in '{k}' the new name must come before its meaning", l.code));
                    }
                }
                let mut reads = a.clone();
                reads.extend(blocks.iter().filter(|b| !a.contains(b)).cloned());
                // "Every tick: …" and "Every tick, …" are both fine.
                if d.class == Class::Sent {
                    let (colon, comma) = (Pat::Lit(vec![':']), Pat::Lit(vec![',']));
                    for r in reads.clone().iter().filter(|r| r.contains(&colon)) {
                        let r = r.iter().map(|x| if *x == colon { comma.clone() } else { x.clone() }).collect();
                        if !reads.contains(&r) {
                            reads.push(r);
                        }
                    }
                }
                l.by_class[d.class as usize].push(Entry {
                    op: d.name,
                    block: blocks.into_iter().next().unwrap_or_default(),
                    alts: a,
                    reads,
                });
            }
        }
        for v in [&mut l.other, &mut l.other_if] {
            // ":" for lines below, "," for a short action behind it
            *v = [':', ',']
                .iter()
                .flat_map(|c| v.iter().map(|p| [&p[..], &[Pat::Lit(vec![*c]), Pat::Slot(9, 'S')]].concat()))
                .collect();
        }
        let has = |k: String| seen.contains(&k);
        let mut missing: Vec<&str> = OPS.iter().map(|o| o.name).filter(|o| !has(o.to_string())).collect();
        missing.extend(INFIX.iter().map(|o| o.0).filter(|o| !has(format!("infix.{o}"))));
        missing.extend(MSGS.iter().filter(|o| !has(format!("msg.{o}"))));
        missing.extend(PROPS.iter().filter(|o| !has(format!("prop.{o}"))));
        missing.extend(PARTS.iter().chain(&["otherwise.if"]).filter(|o| !has(o.to_string())));
        if !missing.is_empty() {
            return Err(format!("{} grammar lacks: {}", l.code, missing.join(", ")));
        }
        let forms = l.by_class.iter().flatten().flat_map(|e| &e.reads).chain(l.infix.iter().flat_map(|i| &i.2));
        let words = forms.flatten().filter_map(|p| if let Pat::Lit(w) = p { Some(l.units(w)) } else { None });
        l.vocabulary = words.flatten().collect();
        Ok(l)
    }
    /// Its words, or its characters where words are not set apart.
    fn units(&self, cs: &[char]) -> Vec<Vec<char>> {
        let cs: Vec<char> = cs.iter().map(|c| lower(*c)).collect();
        if self.spaced {
            cs.split(|c| !is_word(*c)).filter(|w| w.len() > 1).map(|w| w.to_vec()).collect()
        } else {
            cs.iter().filter(|c| !c.is_ascii() && is_word(**c)).map(|c| vec![*c]).collect()
        }
    }
    /// Does a text begin with a word of this language, rather than with a name?
    pub fn opens(&self, cs: &[char], names: &HashSet<String>) -> bool {
        let e = cs.iter().position(|c| !is_word(*c)).unwrap_or(cs.len());
        let w: Vec<char> = cs[..e].iter().map(|c| lower(*c)).collect();
        self.spaced && self.vocabulary.contains(&w) && !names.contains(&w.iter().collect::<String>())
    }
    /// How many of a hundred words of a text belong to this language.
    pub fn familiar(&self, cs: &[char]) -> usize {
        let (mut n, mut all) = (0, 1);
        for w in cs.split(|c| !is_word(*c)).filter(|w| w.len() > 1 && !w[0].is_ascii_digit()).take(300) {
            all += 1;
            let u = self.units(w);
            n += (!u.is_empty() && u.iter().all(|u| self.vocabulary.contains(u))) as usize;
        }
        n * 100 / all
    }
    /// Expands contractions in the author's words; `out` receives each new character with the index it came from.
    pub fn lengthen(&self, cs: &[char], mine: impl Fn(usize) -> bool, mut out: impl FnMut(char, usize)) {
        let mut i = 0;
        while i < cs.len() {
            if mine(i) && (i == 0 || !is_word(cs[i - 1])) {
                if let Some((a, b)) = self.contract.iter().find(|(a, _)| {
                    cs.len() >= i + a.len()
                        && cs[i..i + a.len()].iter().zip(a).all(|(x, y)| lower(normal(*x)) == *y)
                        && (a[a.len() - 1] == '\'' || cs.get(i + a.len()).is_none_or(|c| !is_word(*c)))
                }) {
                    b.iter().for_each(|c| out(*c, i));
                    i += a.len();
                    continue;
                }
            }
            out(cs[i], i);
            i += 1;
        }
    }
    pub fn long(&self, s: &str) -> String {
        let c: Vec<char> = s.chars().collect();
        let mut o = String::new();
        self.lengthen(&c, |_| true, |c, _| o.push(c));
        o
    }
    /// Words of a sentence form, one after the other.
    pub fn joined(&self, words: &[String]) -> String {
        let mut t = String::new();
        for w in words {
            if !t.is_empty() && self.spaced && !matches!(&w[..], "," | ":" | "'" | ";" | "%") && !t.ends_with('\'') {
                t.push(' ');
            }
            t += w;
        }
        self.shorten(&t)
    }
    /// The reverse of `lengthen`, for writing: whole words only.
    pub fn shorten(&self, s: &str) -> String {
        if self.contract.is_empty() && self.rewrite.is_empty() {
            return s.into();
        }
        let mut c: Vec<char> = s.chars().collect();
        let list = |s: &String| s.chars().collect::<Vec<_>>();
        let rewrite = self.rewrite.iter().map(|(a, b)| (list(a), list(b)));
        for (a, b) in rewrite.chain(self.contract.iter().map(|(a, b)| (b.clone(), a.clone()))) {
            let elide = b[b.len() - 1] == '\'';
            let mut i = 0;
            while i + a.len() <= c.len() {
                let end = i + a.len();
                let next = c.get(end).copied();
                let fits = if elide {
                    next.is_some_and(|v| "aeiouyàâéèêëîïôûAEIOUÉ".contains(v))
                } else {
                    next.is_none_or(|v| !is_word(v))
                };
                if fits && (i == 0 || !is_word(c[i - 1])) && c[i..end].iter().zip(&a).all(|(x, y)| lower(*x) == lower(*y)) {
                    let mut b2 = b.clone();
                    if c[i].is_uppercase() {
                        b2[0] = b2[0].to_uppercase().next().unwrap();
                    }
                    let n = b2.len();
                    c.splice(i..end, b2);
                    i += n;
                } else {
                    i += 1;
                }
            }
        }
        c.into_iter().collect()
    }
    pub fn entry(&self, class: Class, op: &str) -> &Entry {
        self.by_class[class as usize].iter().find(|e| e.op == op).unwrap()
    }
}
