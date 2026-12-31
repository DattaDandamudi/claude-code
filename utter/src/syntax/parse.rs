//! The parser. Every rule returns all the ways it can match; a sentence is accepted only if what survives
//! has a single meaning.
use super::*;
use crate::{ops::*, say};
use std::cell::{Cell, RefCell};
use std::collections::{BTreeSet, HashMap};
use std::rc::Rc;

type Hits = Rc<Vec<(usize, N)>>;
#[derive(Clone, Copy, PartialEq, Eq, Hash)]
enum Nt {
    E(u8),
    C(u8),
    Act,
    Seq,
}
pub enum Failure {
    /// where it stopped making sense, and what would have
    Stuck(usize, Vec<String>),
    /// all readings
    Ambiguous(usize, Vec<String>),
    Say(usize, String),
}
/// Half of a match: where it ends, what each slot holds, and the names known to the slots that follow and
/// to the actions at the end.
#[derive(Clone)]
struct Way {
    at: usize,
    got: Vec<(usize, N)>,
    names: usize,
    inside: usize,
}
pub struct Parser<'a> {
    l: &'a Lang,
    s: &'a Source,
    names: &'a Names,
    start: usize,
    end: usize,
    /// statements of the block that the text up to `end` opens
    kids: &'a [Part],
    memo: RefCell<HashMap<(Nt, usize, usize, bool), Hits>>,
    /// where a condition is being read that a value begins with ("…かどうか"): there, no other such value begins
    plain: Cell<usize>,
    scopes: RefCell<Vec<Vec<String>>>,
    blocks: RefCell<HashMap<usize, Option<N>>>,
    far: RefCell<(usize, BTreeSet<String>)>,
    deep: RefCell<Option<Failure>>,
    /// The mistake was explained only by sentences that open with a new name, which could be about anything.
    pub vague: Cell<bool>,
}

impl<'a> Parser<'a> {
    pub fn new(l: &'a Lang, s: &'a Source, names: &'a Names, part: &'a Part, scope: Vec<String>) -> Self {
        // A block of one plain sentence reads the same as that sentence behind the colon.
        let (end, kids) = match &part.kids[..] {
            [k] if k.kids.is_empty() => (k.b, &k.kids[..]),
            k => (part.b, k),
        };
        Parser {
            l,
            s,
            names,
            start: part.a,
            end,
            kids,
            memo: Default::default(),
            plain: Cell::new(usize::MAX),
            scopes: RefCell::new(vec![scope]),
            blocks: Default::default(),
            far: RefCell::new((0, BTreeSet::new())),
            vague: Cell::new(false),
            deep: RefCell::new(None),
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
    fn trouble(&self, f: Failure) {
        self.deep.borrow_mut().get_or_insert(f);
    }

    // ------------------------------------------------------------------ words
    fn word(&self, w: &[char], p: usize) -> Option<usize> {
        let p = self.ws(p);
        let e = p + w.len();
        if e > self.end || !self.s.low[p..e].iter().zip(w).all(|(a, b)| *a == lower(*b) || (*b == ' ' && a.is_whitespace())) {
            return None;
        }
        if self.s.is_quote(p) != (w[0] == '"') {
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
            if self.l.same.is_empty() {
                return None;
            }
            let lw: Vec<char> = w.iter().map(|c| lower(*c)).collect();
            self.l.same.iter().filter(|g| g.contains(&lw)).flat_map(|g| g.iter()).find_map(|f| self.word(f, p))
        });
        if r.is_none() {
            self.fail(self.ws(p), w.iter().collect());
        }
        r
    }
    fn fixed(&self, alts: &[Vec<Pat>], p: usize) -> Vec<usize> {
        let step = |p: usize, x: &Pat| if let Pat::Lit(w) = x { self.lit(w, p) } else { None };
        let mut v: Vec<usize> = alts.iter().filter_map(|a| a.iter().try_fold(p, step)).collect();
        v.sort();
        v.dedup();
        v
    }
    fn articles(&self, p: usize) -> Vec<usize> {
        let mut v = vec![p];
        v.extend(self.l.articles.iter().filter_map(|a| self.word(a, p)));
        v
    }
    fn quoted(&self, p: usize) -> Option<(usize, String, Quoted)> {
        let p = self.ws(p);
        self.s.quoted(p).filter(|q| q.0 <= self.end)
    }
    /// A new name: up to four words, or anything in quotes. Later words of the sentence decide where it ends.
    fn fresh(&self, p: usize) -> Vec<(usize, String)> {
        if let Some((e, t, _)) = self.quoted(p) {
            return vec![(e, t.trim().to_string())];
        }
        let (mut p, mut v, mut name) = (self.ws(p), vec![], String::new());
        let cs = &self.s.cs;
        for _ in 0..if self.l.spaced { 4 } else { 1 } {
            let mut e = p;
            while e < self.end
                && (is_word(cs[e]) || (cs[e] == '/' && e > p && e + 1 < self.end && is_word(cs[e + 1])))
                && (self.l.spaced || !is_cjk(cs[e]))
            {
                e += 1;
            }
            if e == p || cs[p].is_ascii_digit() || self.l.apart.iter().any(|a| self.s.low[p..e] == a[..]) {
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
        let all = || {
            self.names
                .v
                .iter()
                .filter(move |n| n.class == c && (c != Sym::Func || matches!(self.names.funcs[n.idx], Func::Of(_))))
        };
        for q in self.articles(p) {
            if let Some((e, t, _)) = self.quoted(q) {
                v.extend(self.names.find(c, t.trim()).map(|i| (e, i)));
                continue;
            }
            for n in all() {
                v.extend(n.forms.iter().filter_map(|f| self.word(&f.chars().collect::<Vec<_>>(), q)).map(|e| (e, n.idx)));
            }
        }
        if v.is_empty() {
            for n in all() {
                self.fail(
                    self.ws(p),
                    if n.forms[0].starts_with('\0') { self.l.props[PROPS[n.idx]].clone() } else { n.forms[0].clone() },
                );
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
        let digits = |e: &mut usize, t: &mut String| {
            while dig(*e) {
                t.push(cs[*e]);
                *e += 1;
            }
        };
        digits(&mut e, &mut t);
        let is = |i: usize, c: char| i < self.end && cs[i] == c;
        let group = |i: usize| (i + 1..i + 4).all(dig) && !dig(i + 4);
        if self.l.decimal_comma {
            if is(e, '.') && e - p <= 3 && group(e) && t != "0" {
                let g: String = cs[e + 1..e + 4].iter().collect();
                self.fail(e, format!("{t}{g} / {t},{g}"));
                return None;
            }
            if (is(e, ',') || is(e, '.')) && dig(e + 1) {
                t.push('.');
                e += 1;
                digits(&mut e, &mut t);
            }
        } else {
            while e < self.end && self.s.raw[e] == ',' && (group(e) || (dig(e + 1) && dig(e + 2) && is(e + 3, ','))) {
                e += 1;
                digits(&mut e, &mut t);
            }
            if is(e, '.') && dig(e + 1) {
                t.push('.');
                e += 1;
                digits(&mut e, &mut t);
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
        let (mut e, mut h) = (p, 0u32);
        while e < self.end && cs[e].is_ascii_digit() && e < p + 2 {
            h = h * 10 + cs[e].to_digit(10)?;
            e += 1;
        }
        if e == p || h > 24 {
            self.fail(p, "18:40".into());
            return None;
        }
        if e + 2 < self.end
            && matches!(cs[e], ':' | 'h' | '時' | '点')
            && cs[e + 1].is_ascii_digit()
            && cs[e + 2].is_ascii_digit()
        {
            let m = cs[e + 1].to_digit(10)? * 10 + cs[e + 2].to_digit(10)?;
            return (m < 60).then_some((e + 3, (h * 60 + m) as f64 / 60.0));
        }
        Some((e, h as f64))
    }

    // ------------------------------------------------------------------ scopes
    /// The names of `sc` and one more. The same question gets the same answer, so that results can be reused.
    fn with(&self, sc: usize, name: &str) -> usize {
        let mut s = self.scopes.borrow_mut();
        let mut v = s[sc].clone();
        v.push(name.into());
        s.iter().position(|x| *x == v).unwrap_or_else(|| {
            s.push(v);
            s.len() - 1
        })
    }
    /// The names known after some actions.
    fn after(&self, sc: usize, acts: &[N]) -> usize {
        acts.iter().filter(|a| a.op == "let").fold(sc, |sc, a| self.with(sc, &a.kids[0].text))
    }
    fn var(&self, sc: usize, name: &str) -> Option<usize> {
        let same = |f: &String| f.chars().map(lower).eq(name.chars().map(lower));
        self.scopes.borrow()[sc].iter().position(same)
    }

    // ------------------------------------------------------------------ slots
    fn slot(&self, ty: char, last: bool, w: &Way) -> Vec<(usize, N)> {
        let (p, sc) = (w.at, w.names);
        let sym =
            |op: &'static str, v: Vec<(usize, usize)>| v.into_iter().map(|(e, i)| (e, Node::sym(op, i))).collect::<Vec<_>>();
        let tight = || self.nt(Nt::E(TIGHT), p, sc).to_vec();
        match ty {
            'e' => self.nt(Nt::E(0), p, sc).to_vec(),
            't' => tight(),
            'c' => self.nt(Nt::C(0), p, sc).to_vec(),
            'S' => {
                if self.ws(p) >= self.end && !self.kids.is_empty() {
                    return self.block(w.inside).map(|n| (self.end, n)).into_iter().collect();
                }
                self.nt(Nt::Seq, p, w.inside).to_vec()
            }
            '0'..='9' => self.nt(Nt::E(ty as u8 - b'0'), p, sc).to_vec(),
            'n' => tight().into_iter().filter(|x| constant(&x.1).is_some()).collect(),
            'l' => tight()
                .into_iter()
                .filter(|x| matches!(x.1.op, "param#" | "glob#" | "item" | "last" | "entry" | "propof"))
                .collect(),
            'a' => {
                let mut out = vec![];
                if last {
                    tight().into_iter().for_each(|(e, n)| push(&mut out, e, many(vec![n])));
                }
                for (e, n) in self.nt(Nt::E(0), p, sc).iter() {
                    if !last {
                        push(&mut out, *e, many(vec![n.clone()]));
                    }
                    self.more(*e, vec![n.clone()], sc, last, &mut out);
                }
                out
            }
            'k' | 'K' => sym("kind#", self.known(Sym::Kind, p)),
            'p' => sym("prop#", self.known(Sym::Prop, p)),
            'f' => sym("func#", self.known(Sym::Func, p)),
            's' => match self.quoted(p) {
                Some((e, t, _)) => vec![(e, Node::text("text", t.trim()))],
                None => {
                    self.fail(self.ws(p), "\"…\"".into());
                    vec![]
                }
            },
            '#' => self.numeral(p).map(|(e, v)| (e, Node::num(v))).into_iter().collect(),
            'h' => self.clock(p).map(|(e, v)| (e, Node::num(v))).into_iter().collect(),
            'w' | 'W' | 'u' => {
                // At the start of a sentence the capital is not part of the name (except where all nouns have one).
                let small = |t: &str| match t
                    .chars()
                    .next()
                    .filter(|_| self.ws(p) == self.start && self.l.code != "de" && !self.s.is_quote(self.ws(p)))
                {
                    Some(c) if !t.chars().nth(1).is_some_and(|d| d.is_uppercase()) => lower(c).to_string() + &t[c.len_utf8()..],
                    _ => t.to_string(),
                };
                let at = self.articles(p).into_iter().rev();
                at.flat_map(|q| self.fresh(q)).map(|(e, t)| (e, Node::text("new", &small(&t)))).collect()
            }
            'i' => {
                let mut out = vec![];
                let mut open: Vec<(usize, Vec<N>)> = vec![(p, vec![])];
                while let Some((p, v)) = open.pop() {
                    for (e, t) in self.fresh(p) {
                        let mut v = v.clone();
                        v.push(Node::text("new", &t));
                        push(&mut out, e, many(v.clone()));
                        open.extend(self.fixed(&self.l.list_next, e).into_iter().map(|q| (q, v.clone())));
                        for q in self.fixed(&self.l.list_last, e) {
                            for (e, t) in self.fresh(q) {
                                let mut v = v.clone();
                                v.push(Node::text("new", &t));
                                push(&mut out, e, many(v));
                            }
                        }
                    }
                }
                out
            }
            'V' | 'C' | 'A' => match self.articles(p).into_iter().find_map(|p| self.quoted(p)) {
                Some((e, t, _)) => {
                    let role = [Role::Value, Role::Test, Role::Action]["VCA".find(ty).unwrap()];
                    let inputs = phrase(&t, self.l, role).1;
                    let kids = inputs.iter().map(|i| Node::text("new", i)).collect();
                    vec![(e, Rc::new(Node { op: "phrase", kids, num: 0.0, text: t.trim().into() }))]
                }
                None => {
                    self.fail(self.ws(p), "\"… (x) …\"".into());
                    vec![]
                }
            },
            'y' => self.types(p, sc),
            _ => unreachable!(),
        }
    }
    /// The rest of "a, b and c" after "a". At the end of a phrase the last one stops before the next operator.
    fn more(&self, e: usize, v: Vec<N>, sc: usize, last: bool, out: &mut Vec<(usize, N)>) {
        for q in self.fixed(&self.l.list_next, e) {
            for (e, n) in self.nt(Nt::E(0), q, sc).iter() {
                let mut v = v.clone();
                v.push(n.clone());
                self.more(*e, v, sc, last, out);
            }
            // "a, b, c" does without the "and".
            for (e, n) in self.nt(Nt::E(if last { TIGHT } else { 0 }), q, sc).iter() {
                let mut v = v.clone();
                v.push(n.clone());
                push(out, *e, many(v));
            }
        }
        for q in self.fixed(&self.l.list_last, e) {
            for (e, n) in self.nt(Nt::E(if last { TIGHT } else { 0 }), q, sc).iter() {
                let mut v = v.clone();
                v.push(n.clone());
                push(out, *e, many(v));
            }
        }
    }
    /// The places after one or two articles.
    fn past(&self, articles: Option<&[Vec<char>]>, at: usize) -> Vec<usize> {
        let next = |at: usize| articles.unwrap_or(&[]).iter().filter_map(move |a| self.word(a, at));
        let one: Vec<usize> = next(at).collect();
        let two: Vec<usize> = one.iter().flat_map(|p| next(*p)).collect();
        [one, two].concat()
    }
    /// Follows a pattern. In the author's own phrases, articles may be added or left out.
    fn follow(&self, pat: &[Pat], skip: Option<&[Vec<char>]>, start: Way) -> Vec<Way> {
        let mut ways = vec![start];
        for (i, x) in pat.iter().enumerate() {
            let mut next: Vec<Way> = vec![];
            for w in ways {
                match x {
                    Pat::Lit(t) => {
                        let skipped = || self.past(skip, w.at).into_iter().find_map(|at| self.lit(t, at));
                        if let Some(at) = self.lit(t, w.at).or_else(skipped) {
                            next.push(Way { at, ..w });
                        }
                    }
                    Pat::Slot(s, ty) => {
                        let mut found = self.slot(*ty, i + 1 == pat.len(), &w);
                        // "a" can also be a small word that belongs to the phrase, as in Portuguese "de (x) a (y)".
                        for at in self.past(skip, w.at) {
                            for (e, n) in self.slot(*ty, i + 1 == pat.len(), &Way { at, ..w.clone() }) {
                                push(&mut found, e, n);
                            }
                        }
                        for (at, n) in found {
                            let mut w = Way { at, ..w.clone() };
                            match ty {
                                'u' => w.inside = self.with(w.inside, &n.text),
                                'i' | 'V' | 'C' | 'A' => {
                                    w.names = n.kids.iter().fold(w.names, |s, k| self.with(s, &k.text));
                                    w.inside = w.names;
                                }
                                _ => {}
                            }
                            w.got.push((*s, n));
                            next.push(w);
                        }
                    }
                }
            }
            ways = next;
            if ways.is_empty() {
                break;
            }
        }
        ways
    }
    fn way(at: usize, sc: usize) -> Way {
        Way { at, got: vec![], names: sc, inside: sc }
    }
    /// The finished node, or nothing if the number of inputs does not fit.
    fn build(&self, op: &'static str, mut got: Vec<(usize, N)>, start: usize) -> Option<N> {
        got.sort_by_key(|x| x.0);
        let mut kids = Vec::with_capacity(got.len());
        for (_, n) in got {
            if n.op == "many" {
                kids.extend(n.kids.iter().cloned());
            } else {
                kids.push(n);
            }
        }
        if op == "call" && matches!(self.names.funcs[kids[0].id()], Func::Of(n) if n != kids.len() - 1) {
            return None;
        }
        if op == "use" {
            // Libraries have a name in every language.
            if let Some(l) = crate::library::find(&kids[0].text) {
                kids[0] = Node::text("text", l.name);
            }
        }
        let num = if def(op).is_some_and(|d| d.class == Class::Act) { self.s.line(self.ws(start)) as f64 } else { 0.0 };
        Some(Rc::new(Node { op, kids, num, text: String::new() }))
    }
    fn class(&self, c: Class, p: usize, sc: usize) -> Vec<(usize, N)> {
        let mut out = vec![];
        for en in self.l.by_class[c as usize].iter().filter(|en| en.op != WIDE) {
            for a in
                en.reads.iter().filter(|a| !(c == Class::Expr && leads(a) || c == Class::Type && matches!(a[0], Pat::Slot(..))))
            {
                for w in self.follow(a, None, Self::way(p, sc)) {
                    if let Some(n) = self.build(en.op, w.got, p) {
                        if introduces(&n).is_some_and(|v| self.var(sc, v).is_some()) {
                            self.trouble(Failure::Say(
                                p,
                                say!(
                                    "\"{}\" already has a value here; choose another name, or change it",
                                    n.kids[0].text.clone()
                                )
                                .to(self.l),
                            ));
                            continue;
                        }
                        push(&mut out, w.at, n);
                    }
                }
            }
        }
        out
    }
    /// Kinds of values: "lists of numbers".
    fn types(&self, p: usize, sc: usize) -> Vec<(usize, N)> {
        let mut out = self.class(Class::Type, p, sc);
        let mut i = 0;
        while i < out.len() {
            let (e, a) = out[i].clone();
            for en in &self.l.by_class[Class::Type as usize] {
                for pat in en.reads.iter().filter(|p| matches!(p[0], Pat::Slot(..))) {
                    for mut w in self.follow(&pat[1..], None, Self::way(e, sc)) {
                        w.got.push((0, a.clone()));
                        w.got.sort_by_key(|x| x.0);
                        push(&mut out, w.at, Node::new(en.op, w.got.into_iter().map(|x| x.1).collect()));
                    }
                }
            }
            i += 1;
        }
        out
    }
    /// The author's own phrases for one role.
    fn phrases(&self, role: Role) -> impl Iterator<Item = (usize, &'a Phrase)> {
        let code = &self.l.code;
        self.names.funcs.iter().enumerate().flat_map(move |(i, f)| {
            let v = if let Func::Phrase(r, v) = f {
                if *r == role {
                    &v[..]
                } else {
                    &[]
                }
            } else {
                &[]
            };
            let own = v.iter().any(|p| p.lang == *code);
            v.iter().filter(move |p| !own || p.lang == *code).map(move |p| (i, p))
        })
    }
    fn own_phrases(&self, role: Role, op: &'static str, p: usize, sc: usize) -> Vec<(usize, N)> {
        let mut out = vec![];
        for (i, ph) in self.phrases(role).filter(|x| role != Role::Value || !leads(&x.1.pat)) {
            for mut w in self.follow(&ph.pat, Some(&ph.skip), Self::way(p, sc)) {
                w.got.push((0, Node::sym("func#", i)));
                out.extend(self.build(op, w.got, p).map(|n| (w.at, n)));
            }
        }
        out
    }

    // ------------------------------------------------------------------ rules
    fn nt(&self, nt: Nt, p: usize, sc: usize) -> Hits {
        let p = self.ws(p);
        let plain = self.plain.get();
        let key = (nt, p, sc, plain == p);
        if let Some(h) = self.memo.borrow().get(&key) {
            return h.clone();
        }
        if plain != p {
            self.plain.set(usize::MAX);
        }
        let out = match nt {
            Nt::E(TIGHT) => self.tight(p, sc),
            Nt::E(l) => self.infix(l, p, sc),
            Nt::C(2) => {
                let mut out = vec![];
                if let Some(q) = self.word(&['('], p) {
                    self.closed(Nt::C(0), q, sc, &mut out);
                }
                out.extend(self.class(Class::Cond, p, sc));
                out.extend(
                    self.own_phrases(Role::Test, "call", p, sc).into_iter().map(|(e, n)| (e, Node::new("istrue", vec![n]))),
                );
                out
            }
            Nt::C(l) => {
                let (alts, op) = if l == 0 { (&self.l.or, "or") } else { (&self.l.and, "and") };
                let mut out = self.nt(Nt::C(l + 1), p, sc).to_vec();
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
                out
            }
            Nt::Act => {
                let mut out = vec![];
                if let Some(q) = self.word(&['('], p) {
                    self.closed(Nt::Seq, q, sc, &mut out);
                }
                out.extend(self.class(Class::Act, p, sc));
                out.extend(self.own_phrases(Role::Action, "do", p, sc).into_iter().map(|(e, n)| {
                    (e, Rc::new(Node { op: "do", kids: n.kids.clone(), num: self.s.line(p) as f64, text: String::new() }))
                }));
                out
            }
            Nt::Seq => {
                let mut out = vec![];
                for (e, a) in self.nt(Nt::Act, p, sc).iter() {
                    push(&mut out, *e, Node::new("seq", flat(a)));
                    // An action that holds actions runs to the end of the list; parentheses close it earlier.
                    if holds_actions(a.op) {
                        continue;
                    }
                    for q in self.fixed(&self.l.seq, *e) {
                        for (e2, r) in self.nt(Nt::Seq, q, self.after(sc, std::slice::from_ref(a))).iter() {
                            let mut k = flat(a);
                            k.extend(r.kids.iter().cloned());
                            push(&mut out, *e2, Node::new("seq", k));
                        }
                    }
                }
                out
            }
        };
        self.plain.set(plain);
        let r = Rc::new(out);
        self.memo.borrow_mut().insert(key, r.clone());
        r
    }
    /// Something in parentheses, after the opening one.
    fn closed(&self, nt: Nt, q: usize, sc: usize, out: &mut Vec<(usize, N)>) {
        for (e, a) in self.nt(nt, q, sc).iter() {
            if let Some(e) = self.word(&[')'], *e) {
                push(out, e, a.clone());
            }
        }
    }
    fn infix(&self, l: u8, p: usize, sc: usize) -> Vec<(usize, N)> {
        let mut out = self.nt(Nt::E(l + 1), p, sc).to_vec();
        let mut i = 0;
        while i < out.len() {
            let (e, a) = out[i].clone();
            for (op, _, alts) in self.l.infix.iter().filter(|x| x.1 == l) {
                for alt in alts {
                    for mut w in self.follow(alt, None, Self::way(e, sc)) {
                        push(&mut out, w.at, Node::new(op, vec![a.clone(), w.got.pop().unwrap().1]));
                    }
                }
            }
            i += 1;
        }
        if l == 0 {
            // "either, when …, a or else b" reaches as far as it can: "b plus 1" is all part of the last choice.
            for en in self.l.by_class[Class::Expr as usize].iter().filter(|en| en.op == WIDE) {
                for w in en.reads.iter().flat_map(|a| self.follow(a, None, Self::way(p, sc))) {
                    if let Some(n) = self.build(en.op, w.got, p) {
                        push(&mut out, w.at, n);
                    }
                }
            }
        }
        out
    }
    fn tight(&self, p: usize, sc: usize) -> Vec<(usize, N)> {
        let mut out: Vec<(usize, N)> = vec![];
        if let Some((e, v)) = self.numeral(p) {
            push(&mut out, e, Node::num(v));
        }
        if let Some(q) = self.word(&['-'], p) {
            // "-600" is a number; the sign never reaches past it into a longer phrase.
            let digit = q < self.end && self.s.cs[q].is_ascii_digit();
            let v = if !digit {
                self.nt(Nt::E(TIGHT), q, sc).to_vec()
            } else {
                let mut v: Vec<(usize, N)> = self.numeral(q).map(|(e, v)| (e, Node::num(v))).into_iter().collect();
                for en in self.l.by_class[Class::Expr as usize].iter().filter(|e| unit(e.op).is_some()) {
                    for w in en.reads.iter().flat_map(|a| self.follow(a, None, Self::way(q, sc))) {
                        v.extend(self.build(en.op, w.got, q).map(|n| (w.at, n)));
                    }
                }
                v
            };
            v.into_iter().for_each(|(e, n)| push(&mut out, e, Node::new("neg", vec![n])));
        }
        if let Some(q) = self.word(&['('], p) {
            for (e, a) in self.nt(Nt::E(0), q, sc).iter() {
                if let Some(e) = self.word(&[')'], *e) {
                    push(&mut out, e, a.clone());
                }
                for sep in [',', ';'] {
                    let Some(q) = self.word(&[sep], *e) else { continue };
                    for (e, b) in self.nt(Nt::E(0), q, sc).iter() {
                        let Some(q) = self.word(&[sep], *e) else { continue };
                        for (e, c) in self.nt(Nt::E(0), q, sc).iter() {
                            if let Some(e) = self.word(&[')'], *e) {
                                push(&mut out, e, Node::new("vec", vec![a.clone(), b.clone(), c.clone()]));
                            }
                        }
                    }
                }
            }
        }
        // Names: the closest one wins, and a name wins over a built-in word.
        let mut own: Vec<usize> = vec![];
        let vars = self.scopes.borrow()[sc].clone();
        for q in self.articles(p) {
            if let Some((e, t, how)) = self.quoted(q) {
                let name = t.trim();
                let sym = || {
                    let v = self.var(sc, name).map(|i| Node::sym("param#", i));
                    v.or_else(|| self.names.find(Sym::Glob, name).map(|i| Node::sym("glob#", i)))
                };
                let n = if how == Quoted::Text { None } else { sym() };
                match n {
                    Some(n) => push(&mut out, e, n),
                    None if how == Quoted::Name => self.fail(self.ws(q), self.l.msgs["unknown_word"].clone()),
                    None => push(&mut out, e, Node::text("text", &t)),
                }
                continue;
            }
            for (i, w) in vars.iter().enumerate() {
                let w: Vec<char> = w.chars().collect();
                if let Some(e) = self.word(&w, q) {
                    own.push(e);
                    push(&mut out, e, Node::sym("param#", i));
                } else {
                    self.fail(self.ws(q), w.into_iter().collect());
                }
            }
        }
        if !self.s.is_quote(p) {
            for (e, i) in self.known(Sym::Glob, p) {
                if !own.contains(&e) {
                    push(&mut out, e, Node::sym("glob#", i));
                }
            }
        }
        own.extend(out.iter().filter(|x| x.1.op == "glob#").map(|x| x.0));
        out.extend(self.class(Class::Expr, p, sc).into_iter().filter(|x| !x.1.kids.is_empty() || !own.contains(&x.0)));
        out.extend(self.own_phrases(Role::Value, "call", p, sc));
        if self.plain.get() != p {
            for en in &self.l.by_class[Class::Expr as usize] {
                for pat in en.reads.iter().filter(|a| matches!(a[0], Pat::Slot(_, 'c'))) {
                    self.plain.set(p);
                    let conds = self.nt(Nt::C(0), p, sc);
                    self.plain.set(usize::MAX);
                    for (e, c) in conds.iter() {
                        for mut w in self.follow(&pat[1..], None, Self::way(*e, sc)) {
                            w.got.push((0, c.clone()));
                            out.extend(self.build(en.op, w.got, p).map(|n| (w.at, n)));
                        }
                    }
                }
            }
        }
        // Phrases that name the operand first ("Xの長さ"): grow what is already understood.
        let grown: Vec<(&'static str, Option<(usize, &Phrase)>, &[Pat])> = self.l.by_class[Class::Expr as usize]
            .iter()
            .flat_map(|en| en.reads.iter().filter(|p| leads(p)).map(|p| (en.op, None, &p[..])))
            .chain(self.phrases(Role::Value).filter(|x| leads(&x.1.pat)).map(|(i, p)| ("call", Some((i, p)), &p.pat[..])))
            .collect();
        let mut i = 0;
        while i < out.len() {
            let (e, a) = out[i].clone();
            for (op, func, pat) in &grown {
                let Pat::Slot(s0, ty) = pat[0] else { continue };
                if ty == 'n' && constant(&a).is_none() || ty == '#' && a.op != "num" || ty == 'c' {
                    continue;
                }
                let mut first = vec![(e, a.clone())];
                if ty == 'a' {
                    first = vec![(e, many(vec![a.clone()]))];
                    self.more(e, vec![a.clone()], sc, false, &mut first);
                }
                for (e, a) in first {
                    for mut w in self.follow(&pat[1..], func.map(|f| &f.1.skip[..]), Self::way(e, sc)) {
                        w.got.push((s0, a.clone()));
                        w.got.extend(func.map(|f| (0, Node::sym("func#", f.0))));
                        if let Some(n) = self.build(op, w.got, p) {
                            push(&mut out, w.at, n);
                        }
                    }
                }
            }
            i += 1;
        }
        out
    }

    // ------------------------------------------------------------------ blocks and sentences
    /// The statements below this one, read with the names of `sc`.
    fn block(&self, sc: usize) -> Option<N> {
        if let Some(r) = self.blocks.borrow().get(&sc) {
            return r.clone();
        }
        let r = match self.statements(self.kids, self.scopes.borrow()[sc].clone()) {
            Ok(v) => Some(Node::new("seq", v)),
            Err(f) => {
                self.trouble(f);
                None
            }
        };
        self.blocks.borrow_mut().insert(sc, r.clone());
        r
    }
    fn statements(&self, parts: &'a [Part], mut scope: Vec<String>) -> Result<Vec<N>, Failure> {
        let mut out: Vec<N> = vec![];
        for part in parts {
            Parser::new(self.l, self.s, self.names, part, scope.clone()).statement(&mut out, &mut scope)?;
        }
        Ok(out)
    }
    /// Reads the sentence as an action that follows those in `out`. `scope` holds the names known there, the same
    /// that this parser was made with; the names that the action introduces are added.
    pub fn statement(&self, out: &mut Vec<N>, scope: &mut Vec<String>) -> Result<(), Failure> {
        let start = self.ws(self.start);
        // "Otherwise:" goes on with the "if" just before it.
        if let Some(open) = out.last().filter(|l| open_if(l)) {
            let other = [&self.l.other, &self.l.other_if].into_iter().enumerate().flat_map(|(i, alts)| {
                alts.iter().flat_map(|a| self.follow(a, None, Self::way(start, 0))).map(move |w| (i == 1, w)).collect::<Vec<_>>()
            });
            let mut found: Vec<N> = vec![];
            for (more, mut w) in other.filter(|x| self.ws(x.1.at) >= self.end) {
                w.got.sort_by_key(|x| x.0);
                let mut k: Vec<N> = w.got.into_iter().map(|x| x.1).collect();
                let n = if more {
                    let line = self.s.line(start) as f64;
                    Node::new("seq", vec![Rc::new(Node { op: "if", kids: k, num: line, text: String::new() })])
                } else {
                    k.pop().unwrap()
                };
                if !found.iter().any(|f| meaning(f) == meaning(&n)) {
                    found.push(n);
                }
            }
            found = sense::sensible(found);
            match found.len() {
                0 if !self.l.other.iter().any(|a| self.fixed(&[a[..a.len() - 2].to_vec()], start).len() > 0) => {}
                0 => return Err(self.failure(start)),
                1 => {
                    let n = otherwise(open, found.pop().unwrap());
                    *out.last_mut().unwrap() = n;
                    return Ok(());
                }
                _ => return Err(self.ambiguous(start, &found, scope)),
            }
        }
        let mut found: Vec<N> = vec![];
        for (e, n) in self.nt(Nt::Seq, start, 0).iter() {
            if self.ws(*e) < self.end {
                self.fail(self.ws(*e), String::new());
            } else if !found.iter().any(|f| meaning(f) == meaning(n)) {
                found.push(n.clone());
            }
        }
        found = sense::sensible(found);
        match found.len() {
            0 => return Err(self.failure(start)),
            1 => {
                let n = found.pop().unwrap();
                scope.extend(n.kids.iter().filter(|k| k.op == "let").map(|k| k.kids[0].text.clone()));
                out.extend(n.kids.iter().cloned());
            }
            _ => return Err(self.ambiguous(start, &found, scope)),
        }
        Ok(())
    }
    fn failure(&self, start: usize) -> Failure {
        if let Some(f) = self.deep.borrow_mut().take() {
            return f;
        }
        let f = self.far.borrow().clone();
        Failure::Stuck(f.0.max(start), f.1.into_iter().collect())
    }
    fn ambiguous(&self, start: usize, v: &[N], scope: &[String]) -> Failure {
        let w = Writer { l: self.l, names: self.names, parens: true, quoted: false, blocks: false };
        Failure::Ambiguous(start, v.iter().map(|n| w.any(n, scope)).collect())
    }
    /// Reads one sentence with everything that belongs to it.
    pub fn sentence(&self, start: usize) -> Result<N, Failure> {
        let start = self.ws(start);
        let mut v: Vec<N> = vec![];
        let mut first = None;
        // Sentences that open with a new name accept almost any opening, so they explain a mistake only when nothing else can.
        for open in [false, true] {
            for en in &self.l.by_class[Class::Sent as usize] {
                for a in en.reads.iter().filter(|a| matches!(a[0], Pat::Slot(_, 'W' | 'w')) == open) {
                    for w in self.follow(a, None, Self::way(start, 0)) {
                        if self.ws(w.at) < self.end {
                            self.fail(self.ws(w.at), String::new());
                            continue;
                        }
                        if let Some(n) = self.build(en.op, w.got, start) {
                            if !v.iter().any(|o| meaning(o) == meaning(&n)) {
                                v.push(n);
                            }
                        }
                    }
                }
            }
            if !open {
                first = Some(self.far.borrow().clone());
            }
        }
        v = sense::sensible(v);
        match v.len() {
            1 => Ok(v.pop().unwrap()),
            0 => {
                match first.filter(|f| f.0 > start) {
                    Some(f) => *self.far.borrow_mut() = f,
                    None => self.vague.set(true),
                }
                Err(self.failure(start))
            }
            _ => Err(self.ambiguous(start, &v, &[])),
        }
    }
    /// The sentence, if it is one of these.
    pub fn only(&self, start: usize, ops: &[&str]) -> Option<N> {
        let mut all = self.l.by_class[Class::Sent as usize].iter().filter(|e| ops.contains(&e.op));
        all.find_map(|en| {
            let ways = en.reads.iter().flat_map(|a| self.follow(a, None, Self::way(start, 0)));
            ways.filter(|w| self.ws(w.at) >= self.end).find_map(|w| self.build(en.op, w.got, start))
        })
    }
    /// Only the beginning of a sentence that introduces a name: the sentence, with nothing where its value or
    /// its actions will be. This is how names are known before the sentences that explain them.
    pub fn heading(&self, start: usize) -> Option<N> {
        let start = self.ws(start);
        let mut found: Option<N> = None;
        for en in self.l.by_class[Class::Sent as usize].iter().filter(|e| introduced(e.op).is_some()) {
            for a in &en.reads {
                // up to the first slot that could hold other names
                let stop = a.iter().position(|x| matches!(x, Pat::Slot(_, 'e' | 'c' | 'S'))).unwrap_or(a.len());
                for w in self.follow(&a[..stop], None, Self::way(start, 0)) {
                    if stop == a.len() && self.ws(w.at) < self.end {
                        continue;
                    }
                    let Some(n) = self.build(en.op, w.got, start) else { continue };
                    found.get_or_insert(n);
                }
            }
        }
        found
    }
}
fn many(kids: Vec<N>) -> N {
    Node::new("many", kids)
}
fn push(v: &mut Vec<(usize, N)>, e: usize, n: N) {
    if !v.iter().any(|x| x.0 == e && x.1 == n) {
        v.push((e, n));
    }
}
/// A list of actions in parentheses is part of the list around it, unless it keeps names for itself.
fn flat(a: &N) -> Vec<N> {
    if a.op == "seq" && !a.kids.iter().any(|k| k.op == "let") {
        a.kids.clone()
    } else {
        vec![a.clone()]
    }
}
/// Can "otherwise" still be said about this?
fn open_if(n: &N) -> bool {
    n.op == "if" || n.op == "ifelse" && n.kids[2].kids.len() == 1 && open_if(&n.kids[2].kids[0])
}
fn otherwise(n: &N, other: N) -> N {
    let mut k = n.kids.clone();
    if n.op == "if" {
        k.push(other);
    } else {
        k[2] = Node::new("seq", vec![otherwise(&n.kids[2].kids[0], other)]);
    }
    Rc::new(Node { op: "ifelse", kids: k, num: n.num, text: String::new() })
}
