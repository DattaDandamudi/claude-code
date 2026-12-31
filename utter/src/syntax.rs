//! Reads any supported human language into one tree, and writes the tree back out in any of them.
use crate::ops::*;
use std::cell::RefCell;
use std::collections::{BTreeSet, HashMap};
use std::rc::Rc;

pub type N = Rc<Node>;
#[derive(Clone, Debug, PartialEq)]
pub struct Node {
    pub op: &'static str,
    pub kids: Vec<N>,
    pub num: f64,
    pub text: String,
}
impl Node {
    pub fn new(op: &'static str, kids: Vec<N>) -> N {
        Rc::new(Node { op, kids, num: 0.0, text: String::new() })
    }
    pub fn num(v: f64) -> N {
        Rc::new(Node { op: "num", kids: vec![], num: v, text: String::new() })
    }
    pub fn sym(op: &'static str, i: usize) -> N {
        Rc::new(Node { op, kids: vec![], num: i as f64, text: String::new() })
    }
    pub fn text(op: &'static str, t: &str) -> N {
        Rc::new(Node { op, kids: vec![], num: 0.0, text: t.into() })
    }
    pub fn id(&self) -> usize {
        self.num as usize
    }
}

// ------------------------------------------------------------------ grammar tables
#[derive(Clone, Debug)]
enum Pat {
    Lit(Vec<char>),
    Slot(usize, char),
}
struct Entry {
    op: &'static str,
    alts: Vec<Vec<Pat>>,
}
pub struct Lang {
    pub code: String,
    pub name: String,
    pub spaced: bool,
    decimal_comma: bool,
    articles: Vec<Vec<char>>,
    by_class: [Vec<Entry>; 4],
    infix: Vec<(&'static str, u8, Vec<Vec<Pat>>)>,
    and: Vec<Vec<Pat>>,
    or: Vec<Vec<Pat>>,
    seq: Vec<Vec<Pat>>,
    pub msgs: HashMap<String, String>,
    pub props: HashMap<String, String>,
    same: Vec<Vec<Vec<char>>>,
    contract: Vec<(Vec<char>, Vec<char>)>,
    rewrite: Vec<(String, String)>,
}

fn is_word(c: char) -> bool {
    c.is_alphanumeric() || c == '_' || ('\u{900}'..='\u{963}').contains(&c) || ('\u{300}'..='\u{36f}').contains(&c)
}
fn is_cjk(c: char) -> bool {
    ('\u{3040}'..='\u{30ff}').contains(&c) || ('\u{3400}'..='\u{9fff}').contains(&c)
}
fn lower(c: char) -> char {
    let mut l = c.to_lowercase();
    let a = l.next().unwrap_or(c);
    if l.next().is_some() {
        c
    } else {
        a
    }
}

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
fn leads(p: &[Pat]) -> bool {
    matches!(p.first(), Some(Pat::Slot(_, 'e' | 't' | 'n')))
}
fn compile(src: &str, slots: &str) -> Result<Vec<Pat>, String> {
    let cs: Vec<char> = src.trim().chars().map(normal).collect();
    let (mut out, mut i) = (vec![], 0);
    while i < cs.len() {
        let c = cs[i];
        if c.is_whitespace() {
            i += 1;
            continue;
        }
        if c == '{' {
            let d = cs[i + 1].to_digit(10).ok_or("bad slot")? as usize;
            out.push(Pat::Slot(d, slots.chars().nth(d).ok_or_else(|| format!("slot {d} does not exist in '{src}'"))?));
            i += 3;
            continue;
        }
        let s = i;
        if is_word(c) {
            while i < cs.len() && is_word(cs[i]) {
                i += 1;
            }
        } else {
            i += 1;
        }
        out.push(Pat::Lit(cs[s..i].to_vec()));
    }
    Ok(out)
}

impl Lang {
    pub fn load(src: &str) -> Result<Lang, String> {
        let mut l = Lang {
            code: String::new(),
            name: String::new(),
            spaced: true,
            decimal_comma: false,
            articles: vec![],
            by_class: Default::default(),
            infix: vec![],
            and: vec![],
            or: vec![],
            seq: vec![],
            msgs: HashMap::new(),
            props: HashMap::new(),
            same: vec![],
            contract: vec![],
            rewrite: vec![],
        };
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
                    "articles" => l.articles = v.split_whitespace().map(|w| w.chars().map(normal).map(lower).collect()).collect(),
                    // Forms of one word that differ only in gender, number or case are read as the same word.
                    "same" => l.same.push(v.split_whitespace().map(|w| w.chars().map(lower).collect()).collect()),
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
            let comp = |slots: &str| {
                alts.iter().flat_map(|a| expand(a)).map(|a| compile(&l.long(&a), slots)).collect::<Result<Vec<_>, _>>()
            };
            if let Some(m) = k.strip_prefix("msg.") {
                l.msgs.insert(m.into(), alts[0].clone());
            } else if let Some(p) = k.strip_prefix("prop.") {
                l.props.insert(p.into(), alts[0].clone());
            } else if let Some(op) = k.strip_prefix("infix.") {
                let (name, lv) = INFIX.iter().find(|o| o.0 == op).ok_or_else(|| format!("unknown operator {op}"))?;
                let mut a = comp(&format!(" {}", (b'0' + lv + 1) as char))?;
                for p in a.iter_mut() {
                    if !p.iter().any(|x| matches!(x, Pat::Slot(..))) {
                        p.push(Pat::Slot(1, (b'0' + lv + 1) as char));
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
                    p.push(Pat::Slot(1, (b'0' + lv + 1) as char));
                    a.push(p);
                }
                l.infix.push((name, *lv, a));
            } else if k == "cond.and" {
                l.and = comp("")?;
            } else if k == "cond.or" {
                l.or = comp("")?;
            } else if k == "seq" {
                l.seq = comp("")?;
            } else {
                let d = def(&k).ok_or_else(|| format!("{}: unknown construct '{k}'", l.code))?;
                let a = comp(d.slots)?;
                if a.iter().any(|p| p.iter().filter(|x| matches!(x, Pat::Slot(..))).count() != d.slots.len()) {
                    return Err(format!("{}: '{k}' must use each of its {} slots once", l.code, d.slots.len()));
                }
                l.by_class[d.class as usize].push(Entry { op: d.name, alts: a });
            }
        }
        let missing: Vec<_> = OPS
            .iter()
            .filter(|o| !seen.contains(o.name))
            .map(|o| o.name.to_string())
            .chain(INFIX.iter().filter(|o| !seen.contains(&format!("infix.{}", o.0))).map(|o| o.0.to_string()))
            .chain(MSGS.iter().filter(|m| !seen.contains(&format!("msg.{m}"))).map(|m| m.to_string()))
            .chain(PROPS.iter().filter(|m| !seen.contains(&format!("prop.{m}"))).map(|m| m.to_string()))
            .collect();
        if !missing.is_empty() {
            return Err(format!("{} grammar lacks: {}", l.code, missing.join(", ")));
        }
        Ok(l)
    }
    /// Expands contractions; `out` receives each new character with the index it came from.
    fn lengthen(&self, cs: &[char], mut out: impl FnMut(char, usize)) {
        let (mut i, mut q) = (0, false);
        while i < cs.len() {
            if normal(cs[i]) == '"' {
                q = !q;
            }
            if !q && (i == 0 || !is_word(cs[i - 1])) {
                if let Some((a, b)) = self.contract.iter().find(|(a, _)| {
                    cs.len() >= i + a.len()
                        && cs[i..i + a.len()].iter().zip(a).all(|(x, y)| lower(normal(*x)) == *y)
                        && (a[a.len() - 1] == '\'' || cs.get(i + a.len()).map_or(true, |c| !is_word(*c)))
                }) {
                    for c in b {
                        out(*c, i);
                    }
                    i += a.len();
                    continue;
                }
            }
            out(cs[i], i);
            i += 1;
        }
    }
    fn long(&self, s: &str) -> String {
        let c: Vec<char> = s.chars().collect();
        let mut o = String::new();
        self.lengthen(&c, |c, _| o.push(c));
        o
    }
    /// The reverse, for writing: whole words only, never inside quotes.
    fn shorten(&self, s: &str) -> String {
        if self.contract.is_empty() && self.rewrite.is_empty() {
            return s.into();
        }
        let part = |s: &str| -> String {
            let mut c: Vec<char> = s.chars().collect();
            for (a, b) in self
                .rewrite
                .iter()
                .map(|(a, b)| (a.chars().collect::<Vec<_>>(), b.chars().collect::<Vec<_>>()))
                .chain(self.contract.iter().map(|(a, b)| (b.clone(), a.clone())))
            {
                let mut i = 0;
                while i + a.len() <= c.len() {
                    let end = i + a.len();
                    let elide = b[b.len() - 1] == '\'';
                    if (i == 0 || !is_word(c[i - 1]))
                        && c[i..end].iter().zip(&a).all(|(x, y)| lower(*x) == lower(*y))
                        && if elide {
                            c.get(end).map_or(false, |v| "aeiouyàâéèêëîïôûAEIOUÉ".contains(*v))
                        } else {
                            c.get(end).map_or(true, |v| !is_word(*v))
                        }
                    {
                        let cap = c[i].is_uppercase();
                        let mut b2 = b.clone();
                        if cap {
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
        };
        s.split('"').enumerate().map(|(i, x)| if i % 2 == 0 { part(x) } else { x.into() }).collect::<Vec<String>>().join("\"")
    }
    fn alts(&self, class: Class, op: &str) -> &Vec<Vec<Pat>> {
        &self.by_class[class as usize].iter().find(|e| e.op == op).unwrap().alts
    }
}

// ------------------------------------------------------------------ source text
/// One character in, one character out, so error positions stay true.
fn normal(c: char) -> char {
    match c {
        '，' | '、' | '،' => ',',
        '：' => ':',
        '；' => ';',
        '（' => '(',
        '）' => ')',
        '％' => '%',
        '＋' => '+',
        '－' | '−' => '-',
        '＊' | '×' => '*',
        '／' | '÷' => '/',
        '“' | '”' | '„' | '«' | '»' | '「' | '」' | '『' | '』' => '"',
        '’' | '‘' => '\'',
        '。' | '।' => '\u{1}',
        '\u{3000}' | '\u{a0}' | '\u{202f}' => ' ',
        '０'..='９' => char::from_digit(c as u32 - '０' as u32, 10).unwrap(),
        '०'..='९' => char::from_digit(c as u32 - '०' as u32, 10).unwrap(),
        _ => c,
    }
}
pub struct Source {
    pub raw: Vec<char>,
    pub cs: Vec<char>,
    low: Vec<char>,
    orig: Vec<char>,
    from: Vec<usize>,
}
impl Source {
    pub fn new(s: &str, l: &Lang) -> Result<Source, String> {
        // Hidden direction marks can make a program read differently from what it does.
        if let Some(p) =
            s.chars().position(|c| matches!(c, '\u{202a}'..='\u{202e}' | '\u{2066}'..='\u{2069}' | '\u{200e}' | '\u{200f}'))
        {
            return Err(format!(
                "line {}: hidden text-direction character; remove it",
                s.chars().take(p).filter(|c| *c == '\n').count() + 1
            ));
        }
        let orig: Vec<char> = s.chars().filter(|c| *c != '\r' && *c != '\u{feff}').collect();
        let (mut raw, mut from) = (vec![], vec![]);
        l.lengthen(&orig, |c, i| {
            raw.push(c);
            from.push(i);
        });
        from.push(orig.len());
        let mut cs: Vec<char> = raw.iter().map(|c| normal(*c)).collect();
        let mut depth = 0;
        for c in cs.iter_mut() {
            if *c == '[' {
                depth += 1;
            }
            let hide = depth > 0;
            if *c == ']' && depth > 0 {
                depth -= 1;
            }
            if hide && *c != '\n' {
                *c = ' ';
            }
        }
        let low = cs.iter().map(|c| lower(*c)).collect();
        Ok(Source { raw, cs, low, orig, from })
    }
    /// The author's own text between two positions, on one line.
    pub fn show(&self, a: usize, b: usize) -> String {
        self.orig[self.from[a]..self.from[b]].iter().map(|c| if *c == '\n' { ' ' } else { *c }).collect()
    }
    pub fn sentences(&self) -> Vec<(usize, usize)> {
        let (mut v, mut s, mut q) = (vec![], 0, false);
        for i in 0..self.cs.len() {
            let c = self.cs[i];
            if c == '"' {
                q = !q;
            }
            let end = !q && (c == '\u{1}' || (c == '.' && self.cs.get(i + 1).map_or(true, |n| n.is_whitespace())));
            if end {
                v.push((s, i));
                s = i + 1;
            }
        }
        if self.cs[s..].iter().any(|c| !c.is_whitespace()) {
            v.push((s, self.cs.len()));
        }
        v.into_iter().filter(|(a, b)| self.cs[*a..*b].iter().any(|c| !c.is_whitespace())).collect()
    }
    pub fn line(&self, p: usize) -> usize {
        self.cs[..p.min(self.cs.len())].iter().filter(|c| **c == '\n').count() + 1
    }
}

// ------------------------------------------------------------------ names
#[derive(Clone, Copy, PartialEq, Eq, Debug, Hash)]
pub enum Sym {
    Kind,
    Prop,
    Glob,
    Func,
}
#[derive(Clone, Debug)]
pub struct Name {
    pub class: Sym,
    pub idx: usize,
    pub forms: Vec<String>,
}
#[derive(Clone, Default)]
pub struct Names {
    pub v: Vec<Name>,
    /** inputs each calculation takes */
    pub arity: Vec<usize>,
}
impl Names {
    pub fn count(&self, c: Sym) -> usize {
        self.v.iter().filter(|n| n.class == c).count()
    }
    pub fn add(&mut self, c: Sym, forms: Vec<String>) -> usize {
        let idx = self.count(c);
        self.v.push(Name { class: c, idx, forms });
        idx
    }
    pub fn find(&self, c: Sym, w: &str) -> Option<usize> {
        let w: String = w.chars().map(lower).collect();
        self.v
            .iter()
            .find(|n| n.class == c && n.forms.iter().any(|f| f.chars().map(lower).collect::<String>() == w))
            .map(|n| n.idx)
    }
    pub fn name(&self, c: Sym, i: usize, many: bool) -> String {
        self.v
            .iter()
            .find(|n| n.class == c && n.idx == i)
            .map(|n| n.forms[if many && n.forms.len() > 1 { 1 } else { 0 }].clone())
            .unwrap_or_else(|| format!("?{i}"))
    }
}

// ------------------------------------------------------------------ parser
// Every rule returns all the ways it can match. A sentence is accepted only if
// what survives has a single meaning.
type Hits = Rc<Vec<(usize, N)>>;
#[derive(Clone, Copy, PartialEq, Eq, Hash)]
enum Nt {
    E(u8),
    C(u8),
    Act,
    Seq,
}
pub struct Parser<'a> {
    l: &'a Lang,
    s: &'a Source,
    names: &'a Names,
    end: usize,
    memo: RefCell<HashMap<(Nt, usize, usize), Hits>>,
    scopes: RefCell<Vec<Vec<String>>>,
    far: RefCell<(usize, BTreeSet<String>)>,
}
type Bind = Vec<(usize, N)>;

impl<'a> Parser<'a> {
    pub fn new(l: &'a Lang, s: &'a Source, names: &'a Names, end: usize) -> Self {
        Parser {
            l,
            s,
            names,
            end,
            memo: Default::default(),
            scopes: RefCell::new(vec![vec![]]),
            far: RefCell::new((0, BTreeSet::new())),
        }
    }
    fn ws(&self, mut p: usize) -> usize {
        while p < self.end && self.s.cs[p].is_whitespace() {
            p += 1;
        }
        p
    }
    fn fail(&self, p: usize, want: String) {
        let mut f = self.far.borrow_mut();
        if p > f.0 {
            *f = (p, BTreeSet::new());
        }
        if p == f.0 && !want.is_empty() {
            f.1.insert(want);
        }
    }
    fn word(&self, w: &[char], p: usize) -> Option<usize> {
        let p = self.ws(p);
        let e = p + w.len();
        if e > self.end || !self.s.low[p..e].iter().zip(w).all(|(a, b)| *a == lower(*b) || (*b == ' ' && a.is_whitespace())) {
            return None;
        }
        if self.l.spaced && is_word(w[w.len() - 1]) && e < self.end && is_word(self.s.cs[e]) {
            return None;
        }
        if !self.l.spaced && w[w.len() - 1].is_ascii_alphanumeric() && e < self.end && self.s.cs[e].is_ascii_alphanumeric() {
            return None;
        }
        Some(e)
    }
    fn lit(&self, w: &[char], p: usize) -> Option<usize> {
        let r = self.word(w, p).or_else(|| {
            let lw: Vec<char> = w.iter().map(|c| lower(*c)).collect();
            self.l.same.iter().filter(|g| g.contains(&lw)).flat_map(|g| g.iter()).find_map(|f| self.word(f, p))
        });
        if r.is_none() {
            self.fail(self.ws(p), w.iter().collect());
        }
        r
    }
    fn fixed(&self, alts: &[Vec<Pat>], p: usize) -> Vec<usize> {
        let mut v: Vec<usize> = alts
            .iter()
            .filter_map(|a| {
                a.iter().try_fold(p, |p, x| match x {
                    Pat::Lit(w) => self.lit(w, p),
                    _ => None,
                })
            })
            .collect();
        v.sort();
        v.dedup();
        v
    }
    fn articles(&self, p: usize) -> Vec<usize> {
        let mut v = vec![p];
        v.extend(self.l.articles.iter().filter_map(|a| self.word(a, p)));
        v
    }
    fn text(&self, p: usize) -> Option<(usize, String)> {
        let p = self.ws(p);
        if p >= self.end || self.s.cs[p] != '"' {
            return None;
        }
        let e = (p + 1..self.end).find(|i| self.s.cs[*i] == '"')?;
        Some((e + 1, self.s.raw[p + 1..e].iter().collect::<String>().trim().to_string()))
    }
    /// A new name: up to four words, or anything in quotes. Later words of the sentence decide where it ends.
    fn fresh(&self, p: usize) -> Vec<(usize, String)> {
        if let Some(t) = self.text(p) {
            return vec![t];
        }
        let (mut p, mut v, mut name) = (self.ws(p), vec![], String::new());
        for _ in 0..if self.l.spaced { 4 } else { 1 } {
            let mut e = p;
            while e < self.end
                && (is_word(self.s.cs[e]) || (self.s.cs[e] == '/' && e > p && e + 1 < self.end && is_word(self.s.cs[e + 1])))
                && (self.l.spaced || !is_cjk(self.s.cs[e]))
            {
                e += 1;
            }
            if e == p || self.s.cs[p].is_ascii_digit() {
                break;
            }
            if !name.is_empty() {
                name.push(' ');
            }
            name.extend(&self.s.raw[p..e]);
            v.push((e, name.clone()));
            p = self.ws(e);
        }
        if v.is_empty() {
            self.fail(p, "\"…\"".into());
        }
        v
    }
    fn known(&self, c: Sym, p: usize) -> Vec<(usize, usize)> {
        let mut v = vec![];
        for q in self.articles(p) {
            if let Some((e, t)) = self.text(q) {
                if let Some(i) = self.names.find(c, &t) {
                    v.push((e, i));
                }
            }
            for n in self.names.v.iter().filter(|n| n.class == c) {
                for f in &n.forms {
                    let w: Vec<char> = f.chars().map(lower).collect();
                    if let Some(e) = self.word(&w, q) {
                        v.push((e, n.idx));
                    }
                }
            }
        }
        if v.is_empty() {
            for n in self.names.v.iter().filter(|n| n.class == c) {
                let f = if n.forms[0].starts_with('\0') { self.l.props[PROPS[n.idx]].clone() } else { n.forms[0].clone() };
                self.fail(self.ws(p), f);
            }
        }
        v.sort();
        v.dedup();
        v
    }
    /// A plain numeral. Returns nothing for forms that mean different numbers in different countries.
    fn numeral(&self, p: usize) -> Option<(usize, f64)> {
        let p = self.ws(p);
        let cs = &self.s.cs;
        let dig = |i: usize| i < self.end && cs[i].is_ascii_digit();
        if !dig(p) {
            self.fail(p, "0…9".into());
            return None;
        }
        let (mut e, mut t) = (p, String::new());
        while dig(e) {
            t.push(cs[e]);
            e += 1;
        }
        let group = |i: usize| (i + 1..i + 4).all(dig) && !dig(i + 4);
        if self.l.decimal_comma {
            if e < self.end && cs[e] == '.' && e - p <= 3 && group(e) && t != "0" {
                self.fail(
                    e,
                    format!(
                        "{t}{} / {t},{}",
                        cs[e + 1..e + 4].iter().collect::<String>(),
                        cs[e + 1..e + 4].iter().collect::<String>()
                    ),
                );
                return None;
            }
            if e < self.end && (cs[e] == ',' || cs[e] == '.') && dig(e + 1) {
                t.push('.');
                e += 1;
                while dig(e) {
                    t.push(cs[e]);
                    e += 1;
                }
            }
        } else {
            while e < self.end
                && self.s.raw[e] == ','
                && (group(e) || (dig(e + 1) && dig(e + 2) && e + 3 < self.end && cs[e + 3] == ','))
            {
                e += 1;
                while dig(e) {
                    t.push(cs[e]);
                    e += 1;
                }
            }
            if e < self.end && cs[e] == '.' && dig(e + 1) {
                t.push('.');
                e += 1;
                while dig(e) {
                    t.push(cs[e]);
                    e += 1;
                }
            }
        }
        if self.l.spaced && e < self.end && is_word(cs[e]) && !cs[e].is_alphabetic() {
            return None;
        }
        t.parse().ok().map(|v| (e, v))
    }
    fn clock(&self, p: usize) -> Option<(usize, f64)> {
        let p = self.ws(p);
        let cs = &self.s.cs;
        let mut e = p;
        let mut h = 0u32;
        while e < self.end && cs[e].is_ascii_digit() && e < p + 2 {
            h = h * 10 + cs[e].to_digit(10)?;
            e += 1;
        }
        if e == p || h > 24 {
            self.fail(p, "18:40".into());
            return None;
        }
        if e + 2 < self.end + 0
            && matches!(cs[e], ':' | 'h' | '時' | '点')
            && cs[e + 1].is_ascii_digit()
            && cs[e + 2].is_ascii_digit()
        {
            let m = cs[e + 1].to_digit(10)? * 10 + cs[e + 2].to_digit(10)?;
            if m > 59 {
                return None;
            }
            return Some((e + 3, h as f64 + m as f64 / 60.0));
        }
        Some((e, h as f64))
    }
    fn slot(&self, ty: char, p: usize, sc: usize) -> Vec<(usize, N, usize)> {
        let k =
            |op: &'static str, v: Vec<(usize, usize)>| v.into_iter().map(|(e, i)| (e, Node::sym(op, i), sc)).collect::<Vec<_>>();
        let h = |v: Hits| v.iter().map(|(e, n)| (*e, n.clone(), sc)).collect::<Vec<_>>();
        match ty {
            'e' => h(self.nt(Nt::E(0), p, sc)),
            't' => h(self.nt(Nt::E(TIGHT), p, sc)),
            'c' => h(self.nt(Nt::C(0), p, sc)),
            'S' => h(self.nt(Nt::Seq, p, sc)),
            '0'..='9' => h(self.nt(Nt::E(ty as u8 - b'0'), p, sc)),
            'n' => h(self.nt(Nt::E(TIGHT), p, sc)).into_iter().filter(|x| constant(&x.1).is_some()).collect(),
            'k' | 'K' => k("kind#", self.known(Sym::Kind, p)),
            'p' => k("prop#", self.known(Sym::Prop, p)),
            'g' => k("glob#", self.known(Sym::Glob, p)),
            'f' => k("func#", self.known(Sym::Func, p)),
            's' => self
                .text(p)
                .map(|(e, t)| (e, Node::text("text", &t), sc))
                .or_else(|| {
                    self.fail(self.ws(p), "\"…\"".into());
                    None
                })
                .into_iter()
                .collect(),
            '#' => self.numeral(p).map(|(e, v)| (e, Node::num(v), sc)).into_iter().collect(),
            'h' => self.clock(p).map(|(e, v)| (e, Node::num(v), sc)).into_iter().collect(),
            'w' | 'W' => self
                .articles(p)
                .into_iter()
                .rev()
                .flat_map(|q| self.fresh(q))
                .map(|(e, t)| (e, Node::text("new", &t), sc))
                .collect(),
            'v' => self
                .fresh(p)
                .into_iter()
                .map(|(e, t)| {
                    let mut s = self.scopes.borrow_mut();
                    let mut n = s[sc].clone();
                    n.push(t.clone());
                    s.push(n);
                    (e, Node::text("new", &t), s.len() - 1)
                })
                .into_iter()
                .collect(),
            _ => unreachable!(),
        }
    }
    fn seq_pat(&self, pat: &[Pat], p: usize, sc: usize) -> Vec<(usize, Bind)> {
        let mut st: Vec<(usize, Bind, usize)> = vec![(p, vec![], sc)];
        for x in pat {
            let mut nx = vec![];
            for (p, b, sc) in st {
                match x {
                    Pat::Lit(w) => {
                        if let Some(e) = self.lit(w, p) {
                            nx.push((e, b, sc));
                        }
                    }
                    Pat::Slot(i, ty) => {
                        for (e, n, s2) in self.slot(*ty, p, sc) {
                            let mut b2 = b.clone();
                            b2.push((*i, n));
                            nx.push((e, b2, s2));
                        }
                    }
                }
            }
            st = nx;
            if st.is_empty() {
                break;
            }
        }
        st.into_iter().map(|(e, b, _)| (e, b)).collect()
    }
    fn arity_ok(&self, op: &str, b: &Bind) -> bool {
        match op {
            "call1" | "call2" => self.names.arity[b[0].1.id()] == if op == "call1" { 1 } else { 2 },
            _ => true,
        }
    }
    fn class(&self, c: Class, p: usize, sc: usize) -> Vec<(usize, N)> {
        let mut out = vec![];
        for en in &self.l.by_class[c as usize] {
            for a in &en.alts {
                if c == Class::Expr && leads(a) {
                    continue;
                }
                for (e, mut b) in self.seq_pat(a, p, sc) {
                    b.sort_by_key(|x| x.0);
                    if !self.arity_ok(en.op, &b) {
                        continue;
                    }
                    push(&mut out, e, Node::new(en.op, b.into_iter().map(|x| x.1).collect()));
                }
            }
        }
        out
    }
    fn nt(&self, nt: Nt, p: usize, sc: usize) -> Hits {
        let p = self.ws(p);
        let key = (nt, p, sc);
        if let Some(h) = self.memo.borrow().get(&key) {
            return h.clone();
        }
        let mut out: Vec<(usize, N)> = vec![];
        match nt {
            Nt::E(TIGHT) => {
                if let Some((e, v)) = self.numeral(p) {
                    push(&mut out, e, Node::num(v));
                }
                if let Some(q) = self.word(&['-'], p) {
                    // "-600" is a number; the sign never reaches past it into a longer phrase.
                    if q < self.end && self.s.cs[q].is_ascii_digit() {
                        let mut v: Vec<(usize, N)> = self.numeral(q).map(|(e, v)| (e, Node::num(v))).into_iter().collect();
                        for en in &self.l.by_class[Class::Expr as usize] {
                            if unit(en.op).is_none() {
                                continue;
                            }
                            for a in &en.alts {
                                for (e, mut b) in self.seq_pat(a, q, sc) {
                                    v.push((e, Node::new(en.op, vec![b.pop().unwrap().1])));
                                }
                            }
                        }
                        for (e, n) in v {
                            push(&mut out, e, Node::new("neg", vec![n]));
                        }
                    } else {
                        for (e, n) in self.nt(Nt::E(TIGHT), q, sc).iter() {
                            push(&mut out, *e, Node::new("neg", vec![n.clone()]));
                        }
                    }
                }
                if let Some(q) = self.word(&['('], p) {
                    for (e, a) in self.nt(Nt::E(0), q, sc).iter() {
                        if let Some(e) = self.word(&[')'], *e) {
                            push(&mut out, e, a.clone());
                        }
                        for sep in [',', ';'] {
                            if let Some(q) = self.word(&[sep], *e) {
                                for (e, b) in self.nt(Nt::E(0), q, sc).iter() {
                                    if let Some(q) = self.word(&[sep], *e) {
                                        for (e, c) in self.nt(Nt::E(0), q, sc).iter() {
                                            if let Some(e) = self.word(&[')'], *e) {
                                                push(&mut out, e, Node::new("vec", vec![a.clone(), b.clone(), c.clone()]));
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
                let params = self.scopes.borrow()[sc].clone();
                for (i, w) in params.iter().enumerate() {
                    let w: Vec<char> = w.chars().map(lower).collect();
                    for q in self.articles(p) {
                        let q = self.ws(q);
                        let quoted = q < self.end && self.s.cs[q] == '"';
                        if let Some(e) = self.word(&w, if quoted { q + 1 } else { q }) {
                            push(&mut out, if quoted { e + 1 } else { e }, Node::sym("param#", i));
                        }
                    }
                }
                for (e, i) in self.known(Sym::Glob, p) {
                    push(&mut out, e, Node::sym("glob#", i));
                }
                out.extend(self.class(Class::Expr, p, sc).into_iter());
                // Phrases that name the operand first ("Xの長さ"): grow what is already understood.
                let mut i = 0;
                while i < out.len() {
                    let (e, a) = out[i].clone();
                    for en in &self.l.by_class[Class::Expr as usize] {
                        for pat in en.alts.iter().filter(|p| leads(p)) {
                            let Pat::Slot(s0, ty) = pat[0] else { continue };
                            if ty == 'n' && constant(&a).is_none() {
                                continue;
                            }
                            for (e2, mut b) in self.seq_pat(&pat[1..], e, sc) {
                                b.push((s0, a.clone()));
                                b.sort_by_key(|x| x.0);
                                if !self.arity_ok(en.op, &b) {
                                    continue;
                                }
                                push(&mut out, e2, Node::new(en.op, b.into_iter().map(|x| x.1).collect()));
                            }
                        }
                    }
                    i += 1;
                }
            }
            Nt::E(l) => {
                out = self.nt(Nt::E(l + 1), p, sc).to_vec();
                let mut i = 0;
                while i < out.len() {
                    let (e, a) = out[i].clone();
                    for (op, lv, alts) in &self.l.infix {
                        if *lv != l {
                            continue;
                        }
                        for alt in alts {
                            for (e2, mut b) in self.seq_pat(alt, e, sc) {
                                push(&mut out, e2, Node::new(op, vec![a.clone(), b.pop().unwrap().1]));
                            }
                        }
                    }
                    i += 1;
                }
            }
            Nt::C(2) => {
                if let Some(q) = self.word(&['('], p) {
                    for (e, a) in self.nt(Nt::C(0), q, sc).iter() {
                        if let Some(e) = self.word(&[')'], *e) {
                            push(&mut out, e, a.clone());
                        }
                    }
                }
                out.extend(self.class(Class::Cond, p, sc));
            }
            Nt::C(l) => {
                let (alts, op) = if l == 0 { (&self.l.or, "or") } else { (&self.l.and, "and") };
                out = self.nt(Nt::C(l + 1), p, sc).to_vec();
                let mut i = 0;
                while i < out.len() {
                    let (e, a) = out[i].clone();
                    for q in self.fixed(alts, e) {
                        for (e2, b) in self.nt(Nt::C(l + 1), q, sc).iter() {
                            push(&mut out, *e2, Node::new(op, vec![a.clone(), b.clone()]));
                        }
                    }
                    i += 1;
                }
            }
            Nt::Act => {
                if let Some(q) = self.word(&['('], p) {
                    for (e, a) in self.nt(Nt::Seq, q, sc).iter() {
                        if let Some(e) = self.word(&[')'], *e) {
                            push(&mut out, e, a.clone());
                        }
                    }
                }
                out.extend(self.class(Class::Act, p, sc));
            }
            Nt::Seq => {
                // an "if" runs to the end of its list; parentheses close it earlier
                for (e, a) in self.nt(Nt::Act, p, sc).iter() {
                    push(&mut out, *e, Node::new("seq", flat(a)));
                    if matches!(a.op, "if" | "ifelse") {
                        continue;
                    }
                    for q in self.fixed(&self.l.seq, *e) {
                        for (e2, r) in self.nt(Nt::Seq, q, sc).iter() {
                            let mut k = flat(a);
                            k.extend(r.kids.iter().cloned());
                            push(&mut out, *e2, Node::new("seq", k));
                        }
                    }
                }
            }
        }
        let r = Rc::new(out);
        self.memo.borrow_mut().insert(key, r.clone());
        r
    }
    pub fn sentence(&self, start: usize) -> Result<N, Failure> {
        let mut v: Vec<N> = vec![];
        let mut first = None;
        // Sentences that open with a new name accept almost any opening, so they explain a mistake only when nothing else can.
        for open in [false, true] {
            for en in &self.l.by_class[Class::Sent as usize] {
                for a in en.alts.iter().filter(|a| matches!(a[0], Pat::Slot(_, 'W' | 'w')) == open) {
                    for (e, mut b) in self.seq_pat(a, start, 0) {
                        if self.ws(e) != self.end {
                            self.fail(self.ws(e), String::new());
                            continue;
                        }
                        b.sort_by_key(|x| x.0);
                        let n = Node::new(en.op, b.into_iter().map(|x| x.1).collect());
                        if !v.iter().any(|o| meaning(o) == meaning(&n)) {
                            v.push(n);
                        }
                    }
                }
            }
            if !open {
                first = Some(self.far.borrow().clone());
            }
        }
        let f = first.filter(|f| f.0 > self.ws(start)).unwrap_or_else(|| self.far.borrow().clone());
        match v.len() {
            1 => Ok(v.pop().unwrap()),
            0 => Err(Failure::Stuck(f.0.max(self.ws(start)), f.1.into_iter().collect())),
            _ => Err(Failure::Ambiguous(v)),
        }
    }
}
pub enum Failure {
    Stuck(usize, Vec<String>),
    Ambiguous(Vec<N>),
}
fn push(v: &mut Vec<(usize, N)>, e: usize, n: N) {
    if !v.iter().any(|x| x.0 == e && x.1 == n) {
        v.push((e, n));
    }
}
fn flat(a: &N) -> Vec<N> {
    if a.op == "seq" {
        a.kids.clone()
    } else {
        vec![a.clone()]
    }
}

pub fn constant(n: &Node) -> Option<f64> {
    if let Some(u) = unit(n.op) {
        return Some(n.kids[0].num * u);
    }
    let k = |i: usize| constant(&n.kids[i]);
    Some(match n.op {
        "num" => n.num,
        "neg" => -k(0)?,
        "pi" => std::f64::consts::PI,
        "plus" => k(0)? + k(1)?,
        "minus" => k(0)? - k(1)?,
        "times" => k(0)? * k(1)?,
        "over" => {
            let d = k(1)?;
            if d == 0.0 {
                return None;
            }
            k(0)? / d
        }
        _ => return None,
    })
}
/// The program with wording removed: constants folded, names replaced by the order in which they appear.
pub fn meaning(n: &Node) -> String {
    if let Some(v) = constant(n) {
        return format!("{}", v as f32);
    }
    // "a and (b and c)" and "(a and b) and c" are the same thing.
    fn chain<'a>(n: &'a Node, op: &str, out: &mut Vec<&'a Node>) {
        for k in &n.kids {
            if k.op == op {
                chain(k, op, out)
            } else {
                out.push(k)
            }
        }
    }
    if matches!(n.op, "and" | "or") {
        let mut v = vec![];
        chain(n, n.op, &mut v);
        return format!("({}{})", n.op, v.iter().map(|k| format!(" {}", meaning(k))).collect::<String>());
    }
    match n.op {
        "new" => "new".into(),
        "text" => format!("{:?}", n.text),
        o if o.ends_with('#') => format!("{o}{}", n.id()),
        _ => format!("({}{})", n.op, n.kids.iter().map(|k| format!(" {}", meaning(k))).collect::<String>()),
    }
}

// ------------------------------------------------------------------ writer
/// `parens` spells out every grouping; `quoted` puts all names in quotes.
pub struct Writer<'a> {
    pub l: &'a Lang,
    pub names: &'a Names,
    pub parens: bool,
    pub quoted: bool,
}
const HOLD: [(char, char); 2] = [(',', '\u{e000}'), (':', '\u{e001}')]; // punctuation inside the author's own text stays as written
impl<'a> Writer<'a> {
    fn quote(&self, s: &str) -> String {
        let s: String = s.chars().map(|c| HOLD.iter().find(|h| h.0 == c).map_or(c, |h| h.1)).collect();
        match self.l.code.as_str() {
            "ja" => format!("「{s}」"),
            "zh" => format!("“{s}”"),
            _ => format!("\"{s}\""),
        }
    }
    fn name(&self, s: String, fresh: bool) -> String {
        let _ = fresh;
        if self.quoted || !self.l.spaced || s.chars().any(|c| !is_word(c) && c != '/' && c != ' ') {
            self.quote(&s)
        } else {
            s
        }
    }
    fn number(&self, v: f64) -> String {
        let s = format!("{v}");
        if self.l.decimal_comma {
            s.replace('.', ",")
        } else {
            s
        }
    }
    fn put(&self, n: &Node, ty: char, params: &[String], out: &mut Vec<String>) {
        let need = match ty {
            't' | 'n' => TIGHT,
            'c' if self.parens => 2,
            _ => 0,
        };
        self.expr(n, ty, need, params, out)
    }
    fn expr(&self, n: &Node, ty: char, need: u8, params: &[String], out: &mut Vec<String>) {
        match n.op {
            "num" if ty == 'h' => {
                let m = (n.num * 60.0).round() as u32;
                out.push(format!("{}:{:02}", m / 60, m % 60));
            }
            "num" => out.push(self.number(n.num)),
            "text" => out.push(self.quote(&n.text)),
            "new" => out.push(self.name(n.text.clone(), true)),
            "kind#" if ty == 'W' => {
                let (a, b) = (self.names.name(Sym::Kind, n.id(), false), self.names.name(Sym::Kind, n.id(), true));
                out.push(
                    self.name(if a == b || (self.l.code == "en" && plural(&a) == b) { a } else { format!("{a}/{b}") }, true),
                );
            }
            "kind#" => out.push(self.name(self.names.name(Sym::Kind, n.id(), ty == 'K'), false)),
            "glob#" => out.push(self.name(self.names.name(Sym::Glob, n.id(), false), false)),
            "func#" => out.push(self.name(self.names.name(Sym::Func, n.id(), false), false)),
            "prop#" => {
                let i = n.id();
                out.push(if i < PROPS.len() {
                    self.l.props[PROPS[i]].clone()
                } else {
                    self.name(self.names.name(Sym::Prop, i, false), false)
                })
            }
            "param#" => out.push(self.name(params[n.id()].clone(), false)),
            "vec" => {
                let sep = if self.l.decimal_comma { ";" } else { "," };
                out.push("(".into());
                for (i, k) in n.kids.iter().enumerate() {
                    if i > 0 {
                        out.push(sep.into());
                    }
                    self.expr(k, 'e', 0, params, out);
                }
                out.push(")".into());
            }
            "neg" if n.kids[0].op == "num" => {
                out.push("-".into());
                out.push(self.number(n.kids[0].num));
            }
            "seq" => {
                for (i, k) in n.kids.iter().enumerate() {
                    if i > 0 {
                        self.lits(&self.l.seq[0], out);
                    }
                    let w = (i + 1 < n.kids.len() || (self.parens && i > 0)) && matches!(k.op, "if" | "ifelse");
                    if w {
                        out.push("(".into());
                    }
                    self.pattern(Class::Act, k, params, out);
                    if w {
                        out.push(")".into());
                    }
                }
            }
            "and" | "or" => {
                let lv = if n.op == "or" { 0 } else { 1 };
                let wrap = need > lv || (self.parens && need > 0);
                if wrap {
                    out.push("(".into());
                }
                let (a, b) = if self.parens { (2, 2) } else { (lv, lv + 1) };
                self.expr(&n.kids[0], 'c', a, params, out);
                self.lits(if lv == 0 { &self.l.or[0] } else { &self.l.and[0] }, out);
                self.expr(&n.kids[1], 'c', b, params, out);
                if wrap {
                    out.push(")".into());
                }
            }
            op if infix_level(op).is_some() => {
                let lv = infix_level(op).unwrap();
                let wrap = lv < need || (self.parens && ty == 'q');
                if wrap {
                    out.push("(".into());
                }
                let inner = if self.parens { 'q' } else { 'e' };
                self.expr(&n.kids[0], inner, lv, params, out);
                for x in &self.l.infix.iter().find(|x| x.0 == op).unwrap().2[0] {
                    match x {
                        Pat::Lit(w) => out.push(w.iter().collect()),
                        Pat::Slot(..) => self.expr(&n.kids[1], inner, lv + 1, params, out),
                    }
                }
                if wrap {
                    out.push(")".into());
                }
            }
            _ => {
                let c = def(n.op).unwrap().class;
                let wrap = self.parens
                    && need > 0
                    && unit(n.op).is_none()
                    && !n.kids.is_empty()
                    && n.op != "its"
                    && matches!(c, Class::Expr | Class::Cond);
                if wrap {
                    out.push("(".into());
                }
                self.pattern(c, n, params, out);
                if wrap {
                    out.push(")".into());
                }
            }
        }
    }
    fn lits(&self, a: &[Pat], out: &mut Vec<String>) {
        for x in a {
            if let Pat::Lit(w) = x {
                out.push(w.iter().collect());
            }
        }
    }
    fn pattern(&self, c: Class, n: &Node, params: &[String], out: &mut Vec<String>) {
        if n.op == "seq" {
            out.push("(".into());
            self.expr(n, 'S', 0, params, out);
            out.push(")".into());
            return;
        }
        // An inner "if" would swallow the outer "otherwise".
        let clash = |i: usize| {
            (self.parens
                && i > 0
                && matches!(n.op, "if" | "ifelse")
                && n.kids[i].kids.iter().any(|k| matches!(k.op, "if" | "ifelse")))
                || n.op == "ifelse" && i == 1 && n.kids[1].kids.last().map_or(false, |k| matches!(k.op, "if" | "ifelse"))
        };
        for (j, x) in self.l.alts(c, n.op)[0].iter().enumerate() {
            match x {
                Pat::Lit(w) => out.push(w.iter().collect()),
                Pat::Slot(i, ty) => {
                    let w = clash(*i);
                    if w {
                        out.push("(".into());
                    }
                    self.put(&n.kids[*i], if j == 0 && c == Class::Expr && *ty == 'e' { 't' } else { *ty }, params, out);
                    if w {
                        out.push(")".into());
                    }
                }
            }
        }
    }
    /// One line per sentence form, for people learning the language.
    pub fn phrasebook(&self) -> String {
        let mut s = String::new();
        for d in OPS {
            let show = |p: &Vec<Pat>| {
                let mut t = String::new();
                for x in p {
                    let w = match x {
                        Pat::Lit(w) => w.iter().collect::<String>(),
                        Pat::Slot(_, ty) => match ty {
                            'n' | '#' => "‹123›",
                            'e' | 't' => "‹value›",
                            'c' => "‹condition›",
                            'S' => "‹actions›",
                            'k' | 'K' | 'W' => "‹thing›",
                            'p' => "‹property›",
                            'g' => "‹number name›",
                            'f' => "‹calculation›",
                            'w' | 'v' => "‹new name›",
                            's' => "‹\"text\"›",
                            'h' => "‹18:40›",
                            _ => "?",
                        }
                        .to_string(),
                    };
                    if !t.is_empty() && self.l.spaced && !matches!(w.as_str(), "," | ":" | "'" | ";" | "%") && !t.ends_with('\'')
                    {
                        t.push(' ');
                    }
                    t += &w;
                }
                t
            };
            let a = &self.l.alts(d.class, d.name);
            s += &format!("{:<12} {}\n", d.name, show(&a[0]));
        }
        for (op, _, a) in &self.l.infix {
            s += &format!(
                "{:<12} ‹value› {}\n",
                op,
                a[0].iter()
                    .map(|x| if let Pat::Lit(w) = x { w.iter().collect() } else { "‹value›".into() })
                    .collect::<Vec<String>>()
                    .join(" ")
            );
        }
        s
    }
    pub fn sentence(&self, n: &Node) -> String {
        let params: Vec<String> = match n.op {
            "func1" => vec![n.kids[1].text.clone()],
            "func2" => vec![n.kids[1].text.clone(), n.kids[2].text.clone()],
            _ => vec![],
        };
        let mut t = vec![];
        self.pattern(Class::Sent, n, &params, &mut t);
        if self.l.code == "en" {
            for i in 0..t.len().saturating_sub(1) {
                if t[i] == "a" && t[i + 1].starts_with(|c: char| "aeiouAEIOU".contains(c)) {
                    t[i] = "an".into();
                }
            }
        }
        let mut s = String::new();
        for (i, w) in t.iter().enumerate() {
            let prev = s.chars().last();
            let first = w.chars().next().unwrap();
            let gap = match prev {
                None | Some('(') => false,
                Some('-') if i > 0 && t[i - 1] == "-" => false,
                Some('\'') => false,
                Some(_) if self.l.code == "fr" && matches!(first, ';' | ':') => true,
                Some(p) => {
                    !matches!(first, ',' | ';' | ':' | ')' | '%' | '\'')
                        && (self.l.spaced || (p.is_ascii() && first.is_ascii() && !matches!(p, '"' | ',' | ':')))
                }
            };
            if gap {
                s.push(' ');
            }
            s.push_str(w);
        }
        if self.l.spaced {
            if let Some(c) = s.chars().next() {
                let up: String = c.to_uppercase().collect();
                s = up + &s[c.len_utf8()..];
            }
        }
        if let Some(comma) = match self.l.code.as_str() {
            "ja" => Some('、'),
            "zh" => Some('，'),
            _ => None,
        } {
            let c: Vec<char> = s.chars().collect();
            s = c
                .iter()
                .enumerate()
                .map(|(i, x)| match x {
                    ',' => comma,
                    ':' if i > 0 && !c[i - 1].is_ascii_digit() => '：',
                    x => *x,
                })
                .collect();
        }
        s = self.l.shorten(&s);
        s = s.chars().map(|c| HOLD.iter().find(|h| h.1 == c).map_or(c, |h| h.0)).collect();
        s.push_str(match self.l.code.as_str() {
            "ja" | "zh" => "。",
            "hi" => "।",
            _ => ".",
        });
        s
    }
}

pub fn plural(s: &str) -> String {
    let c: Vec<char> = s.chars().collect();
    let vowel = |i: usize| c.len() > i && "aeiou".contains(c[c.len() - 1 - i]);
    if s.ends_with('y') && !vowel(1) {
        format!("{}ies", &s[..s.len() - 1])
    } else if ["s", "x", "z", "ch", "sh"].iter().any(|e| s.ends_with(e)) {
        format!("{s}es")
    } else {
        format!("{s}s")
    }
}
