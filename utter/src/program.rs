//! A whole program: sentences in order, plus the names they introduced.
use crate::{ops::*, syntax::*};

pub struct Sent { pub n: N, pub file: usize, pub line: usize }
pub struct Program { pub names: Names, pub sents: Vec<Sent>, pub kind_props: Vec<Vec<usize>>, pub func_arity: Vec<usize> }

fn define(names: &mut Names, c: Sym, forms: Vec<String>) -> Result<usize, String> {
    for f in &forms { if names.find(c, f).is_some() { return Err(format!("\"{f}\" already exists")); } } Ok(names.add(c, forms))
}
impl Program {
    pub fn new() -> Self { let mut names = Names::default(); for p in PROPS { names.add(Sym::Prop, vec![format!("\u{0}{p}")]); } Program { names, sents: vec![], kind_props: vec![], func_arity: vec![] } }
    /// Registers what a sentence introduces and replaces the new word by its number.
    fn declare(&mut self, n: N, l: &Lang) -> Result<N, String> {
        let swap = |i: usize, s: N| { let mut k = n.kids.clone(); k[i] = s; Node::new(n.op, k) };
        Ok(match n.op {
            "kind" => { let mut f: Vec<String> = n.kids[0].text.split('/').map(|s| s.to_string()).collect(); if f.len() == 1 && l.code == "en" { let p = plural(&f[0]); f.push(p); }
                let i = define(&mut self.names, Sym::Kind, f)?; self.kind_props.push((0..PROPS.len()).collect()); swap(0, Node::sym("kind#", i)) }
            "prop" => { let t = &n.kids[1].text; let i = match self.names.find(Sym::Prop, t) { Some(i) => i, None => self.names.add(Sym::Prop, vec![t.clone()]) }; let k = n.kids[0].id();
                if self.kind_props[k].contains(&i) && i >= PROPS.len() { return Err(format!("\"{t}\" already exists")); } if !self.kind_props[k].contains(&i) { self.kind_props[k].push(i); } swap(1, Node::sym("prop#", i)) }
            "global" => { let i = define(&mut self.names, Sym::Glob, vec![n.kids[0].text.clone()])?; swap(0, Node::sym("glob#", i)) }
            "func1" | "func2" => { let i = define(&mut self.names, Sym::Func, vec![n.kids[0].text.clone()])?; self.func_arity.push(if n.op == "func1" { 1 } else { 2 }); swap(0, Node::sym("func#", i)) }
            _ => n,
        })
    }
    /// Adds one file. Built-in property names follow the language of the file being read.
    pub fn read(&mut self, text: &str, l: &Lang, file: usize, fname: &str) -> Result<(), Vec<String>> {
        let src = Source::new(text).map_err(|e| vec![format!("{fname}: {e}")])?; let mut errs = vec![];
        for (i, p) in PROPS.iter().enumerate() { let w = l.props[*p].clone(); let f = &mut self.names.v[i].forms; if !f.contains(&w) { f.push(w); } }
        for (a, b) in src.sentences() {
            let start = (a..b).find(|i| !src.cs[*i].is_whitespace()).unwrap_or(a); let line = src.line(start);
            let r = { let p = Parser::new(l, &src, &self.names, b); p.sentence(a) };
            match r {
                Ok(n) => match self.declare(n, l) { Ok(n) => self.sents.push(Sent { n, file, line }), Err(e) => errs.push(format!("{fname}:{line}: {e}")) },
                Err(Failure::Stuck(at, want)) => {
                    let at = at.min(b); let shown: String = src.raw[start..b].iter().map(|c| if *c == '\n' { ' ' } else { *c }).collect(); let head: String = src.raw[start..at].iter().map(|c| if *c == '\n' { ' ' } else { *c }).collect(); let tail: String = src.raw[at..b].iter().map(|c| if *c == '\n' { ' ' } else { *c }).collect();
                    let mut m = format!("{fname}:{}: {}\n    {}⟦?⟧ {}", src.line(at), l.msgs["stuck"], head, tail.trim_start()); if at <= start { m = format!("{fname}:{line}: {}\n    {}", l.msgs["stuck"], shown); }
                    if !want.is_empty() && at > start { let mut w: Vec<String> = want.into_iter().filter(|w| !matches!(w.as_str(), "+" | "*" | "/" | "^" | "-")).collect(); let more = w.len() > 14; w.truncate(14); m += &format!("\n  {}\n    {}{}", l.msgs["expected"], w.join(" · "), if more { " …" } else { "" }); }
                    errs.push(m) }
                Err(Failure::Ambiguous(v)) => { let w = Writer { l, names: &self.names, parens: true }; errs.push(format!("{fname}:{line}: {}\n  {}{}", l.msgs["ambiguous"], l.msgs["reading"], v.iter().map(|n| format!("\n    • {}", w.sentence(n))).collect::<String>())) }
            }
        }
        if errs.is_empty() { Ok(()) } else { Err(errs) }
    }
    pub fn hash(&self) -> u64 { let mut h = 0xcbf29ce484222325u64; for s in &self.sents { for b in meaning(&s.n).bytes() { h = (h ^ b as u64).wrapping_mul(0x100000001b3); } h = (h ^ 10).wrapping_mul(0x100000001b3); } h }
    pub fn write(&self, l: &Lang, parens: bool) -> String {
        let w = Writer { l, names: &self.names, parens }; let mut s = String::new(); let mut last = "";
        let group = |op: &str| -> &'static str { match op { "kind" => "kind", "prop" | "count" | "reach" | "shape" | "color" | "glow" | "rough" | "metal" | "shine" | "start" => "thing", "global" | "func1" | "func2" | "each" | "tick" => "rules", "check" | "always" | "fit" | "frametime" => "tests", _ => "world" } };
        for x in &self.sents { let g = group(x.n.op); if !last.is_empty() && g != last && !(last == "kind" && g == "thing") { s.push('\n'); } last = g; s += &w.sentence(&x.n); s.push('\n'); } s
    }
}
