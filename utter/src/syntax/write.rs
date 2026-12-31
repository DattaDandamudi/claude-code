//! The writer: turns the tree back into sentences of any language.
use super::*;
use crate::ops::*;

/// `parens` spells out every grouping; `quoted` leaves nothing open: names marked, every part in parentheses; `blocks` puts longer lists of actions on
/// lines of their own.
pub struct Writer<'a> {
    pub l: &'a Lang,
    pub names: &'a Names,
    pub parens: bool,
    pub quoted: bool,
    pub blocks: bool,
}
/// Stands for a character of the author's own text while the sentence is put together, so that nothing touches it.
const HELD: u32 = 0xf0000;
fn hold(s: &str) -> String {
    s.chars().map(|c| char::from_u32(HELD + c as u32).filter(|_| (c as u32) < 0xfffd).unwrap_or(c)).collect()
}
fn release(s: &str) -> String {
    s.chars().map(|c| if c as u32 >= HELD { char::from_u32(c as u32 - HELD).unwrap() } else { c }).collect()
}
/// Before a name, which keeps its small letter at the start of a sentence.
const NAME: char = '\u{e000}';
type Scope = Vec<String>;

impl<'a> Writer<'a> {
    fn text(&self, s: &str) -> String {
        let ja = self.l.code == "ja" && !self.quoted;
        let first = if self.l.code == "ja" { ('『', '』') } else { ('"', '"') };
        let all = [('「', '」'), first, ('"', '"'), ('«', '»'), ('„', '“'), ('『', '』')];
        let q = all[if ja { 0 } else { 1 }..].iter().find(|q| !s.contains(q.1) && (q.0 != '„' || !s.contains('”')));
        let q = q.unwrap_or(&all[1]);
        format!("{}{}{}", q.0, hold(s), q.1)
    }
    fn name(&self, s: &str) -> String {
        let strange = |c: char| !is_word(c) && c != '/' && c != ' ';
        let digit = s.starts_with(|c: char| c.is_ascii_digit());
        let long = s.split(' ').count() > 4 || s.split(' ').any(|w| self.l.apart.contains(&w.chars().map(lower).collect()));
        if !self.l.spaced {
            let q = if self.l.code == "ja" { ('「', '」') } else { ('“', '”') };
            return if s.contains(q.1) { format!("‹{}›", hold(s)) } else { format!("{}{}{}", q.0, hold(s), q.1) };
        }
        if self.quoted || digit || long || s.chars().any(strange) {
            format!("‹{}›", hold(s))
        } else {
            format!("{NAME}{s}")
        }
    }
    fn sym(&self, c: Sym, i: usize, many: bool) -> String {
        self.name(&self.names.name(c, i, many))
    }
    fn number(&self, v: f64) -> String {
        let s = format!("{v}");
        if self.l.decimal_comma {
            s.replace('.', ",")
        } else {
            s
        }
    }
    fn expr(&self, n: &Node, ty: char, need: u8, scope: &Scope, out: &mut Vec<String>) {
        match n.op {
            "num" if ty == 'h' => {
                let m = (n.num * 60.0).round() as u32;
                out.push(format!("{}:{:02}", m / 60, m % 60));
            }
            "num" => out.push(self.number(n.num)),
            "text" => out.push(self.text(&n.text)),
            "phrase" => out.push(self.text(&n.text)),
            "new" => out.push(self.name(&n.text)),
            "kind#" if ty == 'W' => {
                let (a, b) = (self.names.name(Sym::Kind, n.id(), false), self.names.name(Sym::Kind, n.id(), true));
                let one = a == b || (self.l.code == "en" && plural(&a) == b);
                out.push(self.name(&if one { a } else { format!("{a}/{b}") }));
            }
            "kind#" => out.push(self.sym(Sym::Kind, n.id(), ty == 'K')),
            "glob#" => out.push(self.sym(Sym::Glob, n.id(), false)),
            "func#" if matches!(ty, 'V' | 'C' | 'A') => {
                out.push(self.text(&self.names.phrase(n.id(), &self.l.code).map_or(String::new(), |p| p.text.clone())))
            }
            "func#" => out.push(self.sym(Sym::Func, n.id(), false)),
            "prop#" if n.id() < PROPS.len() => out.push(self.l.props[PROPS[n.id()]].clone()),
            "prop#" => out.push(self.sym(Sym::Prop, n.id(), false)),
            "param#" => out.push(self.name(scope.get(n.id()).map_or("?", |s| s))),
            "vec" => {
                let sep = if self.l.decimal_comma { ";" } else { "," };
                out.push("(".into());
                for (i, k) in n.kids.iter().enumerate() {
                    if i > 0 {
                        out.push(sep.into());
                    }
                    self.expr(k, 'e', 0, scope, out);
                }
                out.push(")".into());
            }
            "neg" if n.kids[0].op == "num" => {
                out.push("-".into());
                out.push(self.number(n.kids[0].num));
            }
            "seq" => {
                let mut scope = scope.clone();
                for (i, k) in n.kids.iter().enumerate() {
                    if i > 0 {
                        self.lits(&self.l.seq[0], out);
                    }
                    let w = (i + 1 < n.kids.len() || (self.parens && i > 0)) && holds_actions(k.op);
                    self.wrapped(w, out, |out| self.pattern(k, &scope, out));
                    scope.extend(introduces(k).filter(|_| k.op == "let").map(|s| s.to_string()));
                }
            }
            "and" | "or" => {
                let lv = if n.op == "or" { 0 } else { 1 };
                let (a, b) = if self.parens { (2, 2) } else { (lv, lv + 1) };
                self.wrapped(need > lv || (self.parens && need > 0), out, |out| {
                    self.expr(&n.kids[0], 'c', a, scope, out);
                    self.lits(if lv == 0 { &self.l.or[0] } else { &self.l.and[0] }, out);
                    self.expr(&n.kids[1], 'c', b, scope, out);
                });
            }
            op if infix_level(op).is_some() => {
                let lv = infix_level(op).unwrap();
                let inner = if self.parens { 'q' } else { 'e' };
                self.wrapped(lv < need || (self.parens && ty == 'q'), out, |out| {
                    self.expr(&n.kids[0], inner, if n.kids[0].op == WIDE { TIGHT } else { lv }, scope, out);
                    for x in &self.l.infix.iter().find(|x| x.0 == op).unwrap().2[0] {
                        match x {
                            Pat::Lit(w) => out.push(w.iter().collect()),
                            Pat::Slot(..) => self.expr(&n.kids[1], inner, lv + 1, scope, out),
                        }
                    }
                });
            }
            _ => {
                let c = def(n.op).map(|d| d.class);
                let w = self.parens
                    && need > 0
                    && unit(n.op).is_none()
                    && !n.kids.is_empty()
                    && n.op != "its"
                    && matches!(c, Some(Class::Expr | Class::Cond) | None);
                self.wrapped(w || need > 0 && n.op == WIDE, out, |out| self.pattern(n, scope, out));
            }
        }
    }
    fn wrapped(&self, w: bool, out: &mut Vec<String>, f: impl FnOnce(&mut Vec<String>)) {
        if w {
            out.push("(".into());
        }
        f(out);
        if w {
            out.push(")".into());
        }
    }
    fn lits(&self, a: &[Pat], out: &mut Vec<String>) {
        out.extend(a.iter().filter_map(|x| if let Pat::Lit(w) = x { Some(w.iter().collect()) } else { None }));
    }
    /// A use of one of the author's own phrases.
    fn call(&self, n: &Node, scope: &Scope, out: &mut Vec<String>) {
        let f = n.kids[0].id();
        let (Func::Phrase(role, _), Some(ph)) = (&self.names.funcs[f], self.names.phrase(f, &self.l.code)) else { return };
        let slots: Vec<usize> = ph.pat.iter().filter_map(|p| if let Pat::Slot(i, _) = p { Some(*i) } else { None }).collect();
        let pieces: Vec<String> = pieces(&ph.text);
        for (i, piece) in pieces.iter().enumerate() {
            let mut words = vec![];
            super::lang::words(&piece.chars().collect::<Vec<_>>(), &mut words);
            self.lits(&words, out);
            if let Some(s) = slots.get(i) {
                let first = i == 0 && words.is_empty();
                let last = i + 1 == slots.len() && pieces.get(i + 1).is_none_or(|p| p.trim().is_empty());
                let tight = *role == Role::Value && (first || last) || first && *role == Role::Test;
                self.expr(&n.kids[*s], 'e', if tight { TIGHT } else { 0 }, scope, out);
            }
        }
    }
    fn pattern(&self, n: &Node, scope: &Scope, out: &mut Vec<String>) {
        let phrase = |n: &Node| matches!(n.op, "call" | "do") && matches!(self.names.funcs[n.kids[0].id()], Func::Phrase(..));
        if phrase(n) {
            return self.call(n, scope, out);
        }
        if n.op == "istrue"
            && phrase(&n.kids[0])
            && matches!(self.names.funcs[n.kids[0].kids[0].id()], Func::Phrase(Role::Test, _))
        {
            return self.call(&n.kids[0], scope, out);
        }
        if n.op == "seq" {
            return self.wrapped(true, out, |out| self.expr(n, 'S', 0, scope, out));
        }
        let d = def(n.op).unwrap();
        // Where every word must be plain, a list says where it begins: "A, B and C の list" does not.
        let alts = &self.l.entry(d.class, n.op).alts;
        let alt = if self.quoted && n.op == "list" { alts.last() } else { alts.first() };
        self.slots(n, alt.unwrap(), scope, out);
    }
    /// Which parts of a node belong to a slot: one, or several where a slot takes a whole list.
    fn parts<'n>(d: &OpDef, n: &'n Node, i: usize) -> &'n [N] {
        let several = d.slots.find(['a', 'i']);
        let extra = n.kids.len() + several.is_some() as usize - d.slots.len();
        let extra = if several.is_some() { extra - 1 } else { extra };
        match several {
            Some(s) if i == s => &n.kids[s..=s + extra],
            Some(s) if i > s => &n.kids[i + extra..=i + extra],
            _ => &n.kids[i..=i],
        }
    }
    /// Names known inside a sentence or action: its inputs, or the name of the loop.
    /// The names known in the parts of a sentence, given those known around it.
    pub fn inside(n: &Node, scope: &Scope) -> Scope {
        let mut s = scope.clone();
        if is_unit(n.op) {
            s = inputs(n);
        } else if n.op != "let" {
            s.extend(introduces(n).map(|s| s.to_string()));
        }
        s
    }
    fn slots(&self, n: &Node, pat: &[Pat], scope: &Scope, out: &mut Vec<String>) {
        let d = def(n.op).unwrap();
        let inner = Self::inside(n, scope);
        // An inner "if" would swallow the outer "otherwise".
        let clash = |i: usize| {
            let k = &n.kids[i];
            n.op == "ifelse" && i == 1 && k.kids.last().is_some_and(|k| holds_actions(k.op))
                || self.parens && i > 0 && matches!(n.op, "if" | "ifelse") && k.kids.iter().any(|k| holds_actions(k.op))
        };
        for (j, x) in pat.iter().enumerate() {
            let (i, ty) = match x {
                Pat::Lit(w) => {
                    out.push(w.iter().collect());
                    continue;
                }
                Pat::Slot(i, ty) => (*i, *ty),
            };
            let ps = Self::parts(d, n, i);
            let first = j == 0 && d.class == Class::Expr;
            if ty == 'S' {
                self.wrapped(clash(i), out, |out| self.expr(&ps[0], ty, 0, &inner, out));
                continue;
            }
            let scope = if is_unit(n.op) { &inner } else { scope };
            for (q, p) in ps.iter().enumerate() {
                if q > 0 {
                    self.lits(if q + 1 == ps.len() { &self.l.list_last[0] } else { &self.l.list_next[0] }, out);
                }
                let end = ty == 'a' && q + 1 == ps.len() && j + 1 == pat.len();
                let need = match ty {
                    't' | 'n' | 'l' => TIGHT,
                    'e' | 'a' if first && q == 0 || end => TIGHT,
                    'c' if self.parens => 2,
                    'e' | 'a' | '0' if self.quoted => TIGHT,
                    _ => 0,
                };
                self.expr(p, ty, need, scope, out);
            }
        }
    }

    // ------------------------------------------------------------------ lines
    /// Puts words together: spaces, capitals, contractions, and the signs the language uses.
    fn polish(&self, mut t: Vec<String>, stop: bool) -> String {
        let named = t[0].starts_with(NAME);
        t.iter_mut().for_each(|w| *w = w.trim_start_matches(NAME).into());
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
            let first = w.chars().next().unwrap_or(' ');
            let gap = match prev {
                None | Some('(') | Some('\'') => false,
                Some('-') if i > 0 && t[i - 1] == "-" => false,
                // "rain-bow"
                Some(p) if w == "-" && p.is_alphabetic() && t.get(i + 1).is_some_and(|n| n.starts_with(char::is_alphabetic)) => {
                    false
                }
                Some(_) if self.l.code == "fr" && matches!(first, ';' | ':') => true,
                Some(p) => {
                    !matches!(first, ',' | ';' | ':' | ')' | '%' | '\'')
                        && (self.l.spaced
                            || matches!(p, ',' | ';')
                            || p.is_ascii() && first.is_ascii() && !matches!(p, '"' | ':') && first != '"')
                }
            };
            if gap {
                s.push(' ');
            }
            s.push_str(w);
        }
        if self.l.spaced && !named {
            if let Some(c) = s.chars().next().filter(|c| (*c as u32) < HELD) {
                s = c.to_uppercase().collect::<String>() + &s[c.len_utf8()..];
            }
        }
        s = self.l.shorten(&s);
        let comma = match self.l.code.as_str() {
            "ja" => Some('、'),
            "zh" => Some('，'),
            _ => None,
        };
        if let Some(comma) = comma {
            let c: Vec<char> = s.chars().collect();
            s = String::new();
            for (i, x) in c.iter().enumerate() {
                s.push(match x {
                    ',' => comma,
                    ':' if i > 0 && !c[i - 1].is_ascii_digit() => '：',
                    ' ' if i > 0 && matches!(c[i - 1], ',' | ';') => continue,
                    ';' => '；',
                    x => *x,
                });
            }
        }
        s = release(&s);
        if stop {
            s.push_str(match self.l.code.as_str() {
                "ja" | "zh" => "。",
                "hi" => "।",
                _ => ".",
            });
        }
        s
    }
    /// Fits on one line: a single action that holds no others.
    fn short(n: &Node) -> bool {
        let one = |s: &Node| s.kids.len() == 1 && !holds_actions(s.kids[0].op);
        match n.op {
            "ifelse" => one(&n.kids[1]) && one(&n.kids[2]) && n.kids[2].kids[0].op != "seq",
            _ => n.kids.last().is_none_or(|k| k.op != "seq" || one(k)),
        }
    }
    /// One action or sentence, with the lines below it.
    fn lines(&self, n: &Node, scope: &Scope, depth: usize, out: &mut Vec<String>) {
        let pad = |s: String| "    ".repeat(depth) + &s;
        if !self.blocks || !holds_actions(n.op) || Self::short(n) {
            let mut t = vec![];
            self.pattern(n, scope, &mut t);
            out.push(pad(self.polish(t, true)));
            return;
        }
        let head = |n: &Node, pat: &[Pat], out: &mut Vec<String>| {
            let mut t = vec![];
            self.slots(n, &pat[..pat.len() - 1], scope, &mut t);
            out.push(pad(self.polish(t, false)));
        };
        if n.op != "ifelse" {
            head(n, &self.l.entry(def(n.op).unwrap().class, n.op).block, out);
            return self.body(n.kids.last().unwrap(), &Self::inside(n, scope), depth + 1, out);
        }
        let block = &self.l.entry(Class::Act, "if").block;
        head(&Node { op: "if", kids: n.kids[..2].to_vec(), num: 0.0, text: String::new() }, block, out);
        self.body(&n.kids[1], scope, depth + 1, out);
        let mut other = &n.kids[2];
        while let [k] = &other.kids[..] {
            if !matches!(k.op, "if" | "ifelse") {
                break;
            }
            head(k, &self.l.other_if[0], out);
            self.body(&k.kids[1], scope, depth + 1, out);
            if k.op == "if" {
                return;
            }
            other = &k.kids[2];
        }
        let mut t = vec![];
        self.lits(&self.l.other[0], &mut t);
        out.push(pad(self.polish(t, false)));
        self.body(other, scope, depth + 1, out);
    }
    fn body(&self, seq: &Node, scope: &Scope, depth: usize, out: &mut Vec<String>) {
        let mut scope = scope.clone();
        for k in &seq.kids {
            self.lines(k, &scope, depth, out);
            scope.extend(introduces(k).filter(|_| k.op == "let").map(|s| s.to_string()));
        }
    }
    pub fn sentence(&self, n: &Node) -> String {
        let mut v = vec![];
        let title = crate::library::find(&n.kids.first().map_or(String::new(), |k| k.text.clone())).filter(|_| n.op == "use");
        if let Some(l) = title {
            let n = Node::new("use", vec![Node::text("text", l.title(&self.l.code))]);
            self.lines(&n, &vec![], 0, &mut v);
            return v.join("\n");
        }
        self.lines(n, &vec![], 0, &mut v);
        v.join("\n")
    }
    /// Any part of a program, for messages.
    pub fn any(&self, n: &Node, scope: &[String]) -> String {
        if def(n.op).is_some_and(|d| d.class == Class::Sent) {
            return self.sentence(n);
        }
        let mut t = vec![];
        self.expr(n, 'e', 0, &scope.to_vec(), &mut t);
        self.polish(t, true)
    }
    /// One line per sentence form, for people learning the language.
    pub fn phrasebook(&self) -> String {
        let show = |p: &[Pat]| {
            let word = |x: &Pat| match x {
                Pat::Lit(w) => w.iter().collect::<String>(),
                Pat::Slot(_, ty) => match ty {
                    'n' | '#' => "‹123›",
                    'c' => "‹condition›",
                    'S' => "‹actions›",
                    'k' | 'K' | 'W' => "‹thing›",
                    'p' => "‹property›",
                    'f' => "‹calculation›",
                    'a' => "‹value, …›",
                    'l' => "‹name›",
                    'y' => "‹numbers, texts, …›",
                    'w' | 'u' => "‹new name›",
                    'i' => "‹new name, …›",
                    'V' | 'C' | 'A' => "‹\"words (new name) …\"›",
                    's' => "‹\"text\"›",
                    'h' => "‹18:40›",
                    _ => "‹value›",
                }
                .to_string(),
            };
            let mut t = String::new();
            for w in p.iter().map(word) {
                if !t.is_empty() && self.l.spaced && !matches!(w.as_str(), "," | ":" | "'" | ";" | "%") && !t.ends_with('\'') {
                    t.push(' ');
                }
                t += &w;
            }
            t
        };
        let mut s: String =
            OPS.iter().map(|d| format!("{:<12} {}\n", d.name, show(&self.l.entry(d.class, d.name).alts[0]))).collect();
        self.l.infix.iter().for_each(|(op, _, a)| s += &format!("{op:<12} ‹value› {}\n", show(&a[0])));
        s
    }
}
/// The words around the inputs of a phrase.
fn pieces(text: &str) -> Vec<String> {
    let (mut v, mut open) = (vec![String::new()], false);
    for c in text.chars() {
        match normal(c) {
            '(' => open = true,
            ')' => {
                open = false;
                v.push(String::new());
            }
            _ if open => {}
            _ => v.last_mut().unwrap().push(c),
        }
    }
    v
}
