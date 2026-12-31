//! The names a program introduces.
use super::*;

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
/// How a phrase of the author's own is used.
#[derive(Clone, Copy, PartialEq, Debug)]
pub enum Role {
    Value,
    Test,
    Action,
}
/// One wording of a calculation or procedure: "the distance from (a) to (b)".
#[derive(Clone, Debug)]
pub struct Phrase {
    /// the language it is written in
    pub lang: String,
    pub text: String,
    pub pat: Vec<Pat>,
    /// articles of its language, which may be added or left out
    pub skip: Vec<Vec<char>>,
}
impl Phrase {
    /// Also gives the names of its inputs.
    pub fn new(text: &str, l: &Lang, role: Role) -> (Phrase, Vec<String>) {
        let (pat, names) = phrase(text, l, role);
        (Phrase { lang: l.code.clone(), text: text.into(), pat, skip: l.articles.clone() }, names)
    }
}
#[derive(Clone, Default)]
pub struct Names {
    pub v: Vec<Name>,
    /// For each calculation: how many inputs "the X of a and b" takes, or its phrases.
    pub funcs: Vec<Func>,
}
#[derive(Clone)]
pub enum Func {
    Of(usize),
    Phrase(Role, Vec<Phrase>),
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
        let same = |f: &str| f.chars().map(lower).eq(w.chars().map(lower));
        self.v.iter().find(|n| n.class == c && n.forms.iter().any(|f| same(f))).map(|n| n.idx)
    }
    pub fn name(&self, c: Sym, i: usize, many: bool) -> String {
        let n = self.v.iter().find(|n| n.class == c && n.idx == i);
        n.map_or_else(|| format!("?{i}"), |n| n.forms[(many && n.forms.len() > 1) as usize].clone())
    }
    /// The words of a phrase, if this is one.
    pub fn phrase_of(&self, c: Sym, i: usize, lang: &str) -> Option<String> {
        (c == Sym::Func).then(|| self.phrase(i, lang)).flatten().map(|p| p.text.clone())
    }
    /// The wording of a phrase in a language, or as the author wrote it.
    pub fn phrase(&self, i: usize, lang: &str) -> Option<&Phrase> {
        let Func::Phrase(_, v) = &self.funcs[i] else { return None };
        v.iter().find(|p| p.lang == lang).or(v.first())
    }
}
/// Turns "the distance from (a) to (b)" into something that can be recognized, and lists the inputs.
/// Articles do not matter.
pub fn phrase(text: &str, l: &Lang, role: Role) -> (Vec<Pat>, Vec<String>) {
    let cs: Vec<char> = l.long(text).chars().collect();
    let (mut pat, mut names, mut i) = (vec![], vec![], 0);
    while i < cs.len() {
        let open = (i..cs.len()).find(|j| normal(cs[*j]) == '(').unwrap_or(cs.len());
        let word: Vec<char> = cs[i..open].iter().map(|c| lower(normal(*c))).collect();
        words(&word, &mut pat);
        if open == cs.len() {
            break;
        }
        let close = (open..cs.len()).find(|j| normal(cs[*j]) == ')').unwrap_or(cs.len());
        names.push(cs[open + 1..close].iter().collect::<String>().trim().to_string());
        // Like the built-in ones: the last input of a value ends at the first operator.
        let last = close + 1 >= cs.len();
        pat.push(Pat::Slot(names.len(), if last && role == Role::Value { 't' } else { 'e' }));
        i = close + 1;
    }
    pat.retain(|p| !matches!(p, Pat::Lit(w) if l.articles.contains(w)));
    (pat, names)
}
