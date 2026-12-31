//! A whole program: sentences in order, plus the names they introduced.
use crate::{ops::*, say, say::Say, syntax::*};
use std::collections::HashSet;
use std::rc::Rc;

#[derive(Clone)]
pub struct Sent {
    pub n: N,
    pub file: usize,
    pub line: usize,
    /// from a library rather than the author
    pub lib: bool,
}
#[derive(Clone)]
pub struct Program {
    pub names: Names,
    pub sents: Vec<Sent>,
    pub kind_props: Vec<Vec<usize>>,
}
/// A source file with the language it is written in.
pub struct Input<'a> {
    pub name: String,
    pub text: String,
    pub lang: &'a Lang,
    /// For a library: the wording of its phrases in other languages.
    pub wording: Option<&'a str>,
}

/// A mistake, where it is, and what would have made sense there.
#[derive(Clone, Debug)]
pub struct Fault {
    pub file: String,
    pub line: usize,
    pub text: String,
    /// the first and last character it is about, counted from the start of the file
    pub span: Option<(usize, usize)>,
    /// words that could stand at the start of `span`
    pub want: Vec<String>,
}
impl Fault {
    pub fn new(file: &str, line: usize, text: impl Into<String>) -> Fault {
        Fault { file: file.into(), line, text: text.into(), span: None, want: vec![] }
    }
}
impl std::fmt::Display for Fault {
    fn fmt(&self, f: &mut std::fmt::Formatter) -> std::fmt::Result {
        write!(f, "{}:{}: {}", self.file, self.line, self.text)
    }
}
pub fn listed(v: &[Fault]) -> String {
    v.iter().map(|f| f.to_string()).collect::<Vec<_>>().join("\n\n")
}

fn define(names: &mut Names, c: Sym, forms: Vec<String>) -> Result<usize, Say> {
    match forms.iter().find(|f| names.find(c, f).is_some()) {
        Some(f) => Err(say!("\"{}\" already exists", f.clone())),
        None => Ok(names.add(c, forms)),
    }
}
/// Of two attempts to read something, the one that got further; what both would have accepted there.
fn further(a: Failure, b: Failure) -> Failure {
    match (a, b) {
        (Failure::Stuck(p, mut v), Failure::Stuck(q, w)) if p == q => {
            v.extend(w.into_iter().filter(|x| !v.contains(x)).collect::<Vec<_>>());
            Failure::Stuck(p, v)
        }
        (Failure::Stuck(p, v), Failure::Stuck(q, _)) if p > q => Failure::Stuck(p, v),
        (_, b) => b,
    }
}
/// The innermost sentence at a position.
fn at_part(parts: &[Part], at: usize) -> Option<&Part> {
    let p = parts.iter().rev().find(|p| p.a <= at)?;
    p.kids.first().filter(|k| k.a <= at).and_then(|_| at_part(&p.kids, at)).or(Some(p))
}
impl Program {
    pub fn new() -> Self {
        let mut names = Names::default();
        for p in PROPS {
            names.add(Sym::Prop, vec![format!("\u{0}{p}")]);
        }
        Program { names, sents: vec![], kind_props: vec![] }
    }
    /// Registers what a sentence introduces; gives what stands for the new word from now on.
    pub fn declare(&mut self, n: &N, l: &Lang) -> Result<N, Say> {
        let new = &n.kids[introduced(n.op).unwrap()];
        let t = &new.text;
        Ok(match n.op {
            "kind" => {
                let mut f: Vec<String> = t.split('/').map(|s| s.to_string()).collect();
                if f.len() == 1 && l.code == "en" {
                    let p = plural(&f[0]);
                    f.push(p);
                }
                let i = define(&mut self.names, Sym::Kind, f)?;
                self.kind_props.push((0..PROPS.len()).collect());
                Node::sym("kind#", i)
            }
            "prop" => {
                let i = self.names.find(Sym::Prop, t).unwrap_or_else(|| self.names.add(Sym::Prop, vec![t.clone()]));
                let mine = &mut self.kind_props[n.kids[0].id()];
                if !mine.contains(&i) {
                    mine.push(i);
                } else if i >= PROPS.len() {
                    return Err(say!("\"{}\" already exists", t.clone()));
                }
                Node::sym("prop#", i)
            }
            o if is_unit(o) => {
                let role = match o {
                    "valueis" | "value" => Role::Value,
                    "testis" | "test" => Role::Test,
                    _ => Role::Action,
                };
                let names = inputs(n);
                if let Some(i) = (1..names.len()).find(|i| names[..*i].contains(&names[*i])) {
                    return Err(say!("\"{}\" is the name of two inputs", names[i].clone()));
                }
                let i = define(&mut self.names, Sym::Func, vec![t.clone()])?;
                self.names.funcs.push(if new.op == "phrase" {
                    let ph = Phrase::new(t, l, role).0;
                    if !ph.pat.iter().any(|p| matches!(p, Pat::Lit(_))) {
                        return Err(say!("\"{}\" needs at least one word beside its inputs", t.clone()));
                    }
                    Func::Phrase(role, vec![ph])
                } else {
                    Func::Of(names.len())
                });
                Rc::new(Node { op: "func#", kids: new.kids.clone(), num: i as f64, text: String::new() })
            }
            _ => Node::sym("glob#", define(&mut self.names, Sym::Glob, vec![t.clone()])?),
        })
    }
    /// The names, with those of built-in properties in this language.
    pub fn local_props(&self, l: &Lang) -> Names {
        let mut n = self.names.clone();
        for (i, p) in PROPS.iter().enumerate() {
            n.v[i].forms = vec![n.v[i].forms[0].clone(), l.props[*p].clone()];
        }
        n
    }
    /// Reads all files. First the names, so that it does not matter in which order things are explained.
    pub fn read(&mut self, files: &[Input], first: usize) -> Result<(), Vec<Fault>> {
        let mut errs = vec![];
        let mut srcs = vec![];
        for f in files {
            let r = Source::new(&f.text, f.lang).and_then(|s| {
                let p = s.parts().map_err(|(at, m)| (s.line(at), m))?;
                Ok((s, p))
            });
            match r {
                Ok(x) => srcs.push(x),
                Err((line, m)) => errs.push(Fault::new(&f.name, line, m.to(f.lang))),
            }
        }
        if !errs.is_empty() {
            return Err(errs);
        }
        let mut found: Vec<Vec<Option<Result<N, ()>>>> = srcs.iter().map(|s| vec![None; s.1.len()]).collect();
        for kinds in [true, false] {
            for (f, (src, parts)) in files.iter().zip(&srcs).enumerate().map(|(i, (f, s))| ((i, f), s)) {
                for (i, part) in parts.iter().enumerate() {
                    let names = self.local_props(f.1.lang);
                    let Some(n) = Parser::new(f.1.lang, src, &names, part, vec![]).heading(part.a) else { continue };
                    if (n.op == "kind") != kinds {
                        continue;
                    }
                    found[f.0][i] = Some(self.declare(&n, f.1.lang).map_err(|e| {
                        errs.push(Fault {
                            span: Some(src.span(part.a, part.b)),
                            ..Fault::new(&f.1.name, src.line(part.a), e.to(f.1.lang))
                        });
                    }));
                }
            }
        }
        for f in files {
            if let Some(w) = f.wording {
                if let Err(e) = self.reword(w) {
                    errs.push(Fault::new(&f.name, 1, e));
                }
            }
        }
        for (fi, (f, (src, parts))) in files.iter().zip(&srcs).enumerate() {
            let (l, name) = (f.lang, &f.name);
            let names = self.local_props(l);
            // Actions that stand outside of any block run when the program starts, all together.
            let (mut loose, mut scope, mut begin) = (vec![], vec![], None);
            // After one of them fails, names may be missing in the others; they would only repeat the mistake.
            let mut broken = false;
            for (i, part) in parts.iter().enumerate() {
                let p = Parser::new(l, src, &names, part, vec![]);
                let read = p.sentence(part.a).or_else(|e| {
                    let r = if f.wording.is_none() && !matches!(e, Failure::Ambiguous(..)) {
                        Parser::new(l, src, &names, part, scope.clone()).statement(&mut loose, &mut scope)
                    } else {
                        return Err(e);
                    };
                    match r {
                        Ok(()) => Ok(Node::new("loose", vec![])),
                        Err(o) => {
                            let action = p.vague.get() && !matches!(o, Failure::Stuck(at, _) if at <= part.a);
                            if action && std::mem::replace(&mut broken, true) {
                                return Ok(Node::new("skip", vec![]));
                            }
                            Err(if action { o } else { further(e, o) })
                        }
                    }
                });
                match read {
                    Ok(n) if n.op == "skip" => {}
                    Ok(n) if n.op == "loose" => {
                        begin.get_or_insert((self.sents.len(), src.line(part.a)));
                    }
                    Ok(n) => {
                        let mut n = n;
                        if let Some(at) = introduced(n.op) {
                            let new = match &found[fi][i] {
                                Some(Ok(s)) => s.clone(),
                                Some(Err(())) => continue,
                                None => {
                                    errs.push(Fault::new(name, src.line(part.a), &l.msgs["ambiguous"][..]));
                                    continue;
                                }
                            };
                            let mut k = n.kids.clone();
                            k[at] = new;
                            n = n.with(k);
                        }
                        self.sents.push(Sent { n, file: first + fi, line: src.line(part.a), lib: f.wording.is_some() });
                    }
                    Err(e) => errs.push(self.explain(e, src, parts, l, name)),
                }
            }
            if let Some((at, line)) = begin {
                let n = Node::new("begin", vec![Node::new("seq", loose)]);
                self.sents.insert(at, Sent { n, file: first + fi, line, lib: false });
            }
        }
        if errs.is_empty() {
            Ok(())
        } else {
            Err(errs)
        }
    }
    fn explain(&self, e: Failure, src: &Source, parts: &[Part], l: &Lang, name: &str) -> Fault {
        let end = |at| at_part(parts, at).map_or(at, |p| p.b.max(at));
        let fault = |at, text| Fault { span: Some(src.span(at, end(at))), ..Fault::new(name, src.line(at), text) };
        match e {
            Failure::Say(at, m) => fault(at, m),
            Failure::Ambiguous(at, v) => {
                let v: String = v.iter().map(|t| format!("\n    • {}", t.replace('\n', "\n      "))).collect();
                fault(at, format!("{}\n  {}{v}", l.msgs["ambiguous"], l.msgs["reading"]))
            }
            Failure::Stuck(at, want) => {
                let part = at_part(parts, at).unwrap();
                let at = at.min(part.b).max(part.a);
                let mut want: Vec<String> = want.into_iter().filter(|w| !matches!(&w[..], "+" | "*" | "/" | "^" | "-")).collect();
                if at <= part.a {
                    let m = format!("{}\n    {}", l.msgs["stuck"], src.show(part.a, part.b));
                    return Fault { want, ..fault(at, m) };
                }
                let (head, tail) = (src.show(part.a, at), src.show(at, part.b));
                let mut m = format!("{}\n    {head}⟦?⟧ {}", l.msgs["stuck"], tail.trim_start());
                if !want.is_empty() {
                    let more = if want.len() > 14 { " …" } else { "" };
                    let w = &want[..want.len().min(14)];
                    m += &format!("\n  {}\n    {}{more}", l.msgs["expected"], w.join(" · "));
                }
                want.sort();
                Fault { want, ..fault(at, m) }
            }
        }
    }
    /// Adds the wording of library phrases in other languages: "@es" and then lines "phrase = frase".
    fn reword(&mut self, table: &str) -> Result<(), String> {
        let mut a = "";
        // The first entry is the name of the library itself.
        for t in table.lines().skip_while(|t| t.starts_with("library ") || t.starts_with(' ')) {
            let Some(line) = t.strip_prefix("  ") else {
                a = t;
                continue;
            };
            let (l, b) = line.split_once(' ').ok_or_else(|| format!("no wording in: {t}"))?;
            let l = crate::language(l).ok_or_else(|| format!("no language {l}"))?;
            let i = self.names.find(Sym::Func, a).ok_or_else(|| format!("no phrase \"{a}\""))?;
            let Func::Phrase(role, v) = &mut self.names.funcs[i] else { return Err(format!("not a phrase: {a}")) };
            // The inputs keep their names, but may come in another order.
            let ours = phrase(a, l, *role).1;
            let (mut ph, theirs) = Phrase::new(b, l, *role);
            for p in ph.pat.iter_mut() {
                if let Pat::Slot(i, _) = p {
                    *i = ours.iter().position(|o| *o == theirs[*i - 1]).ok_or_else(|| format!("other inputs in: {b}"))? + 1;
                }
            }
            if ours.len() != theirs.len() {
                return Err(format!("other inputs in: {b}"));
            }
            v.push(ph);
        }
        Ok(())
    }
    /// How well a language understands the first sentences.
    pub fn understood(text: &str, l: &Lang) -> usize {
        let Ok(src) = Source::new(text, l) else { return 0 };
        let Ok(parts) = src.parts() else { return 0 };
        let mut p = Program::new();
        for kinds in [true, false] {
            for part in &parts {
                let names = p.local_props(l);
                if let Some(n) = Parser::new(l, &src, &names, part, vec![]).heading(part.a).filter(|n| (n.op == "kind") == kinds)
                {
                    p.declare(&n, l).ok();
                }
            }
        }
        let names = p.local_props(l);
        let (mut loose, mut scope) = (vec![], vec![]);
        let mut known = |p: &&Part| {
            let stuck = |r: Result<(), Failure>| matches!(r, Err(Failure::Stuck(..)));
            !stuck(Parser::new(l, &src, &names, p, vec![]).sentence(p.a).map(|_| ()))
                || !stuck(Parser::new(l, &src, &names, p, scope.clone()).statement(&mut loose, &mut scope))
        };
        // Sentences with mistakes still show their language by their words.
        parts.iter().take(12).filter(|p| known(p)).count() * 100 + l.familiar(&src.low)
    }
    /// The libraries and files a text asks for: is it a file, its name, and the line.
    pub fn uses(text: &str, l: &Lang) -> Vec<(bool, String, usize)> {
        let Ok(src) = Source::new(text, l) else { return vec![] };
        let names = Program::new().local_props(l);
        let one = |p: &Part| {
            let n = Parser::new(l, &src, &names, p, vec![]).only(p.a, &["use", "usefile"])?;
            Some((n.op == "usefile", n.kids[0].text.clone(), src.line(p.a)))
        };
        src.parts().unwrap_or_default().iter().filter_map(one).collect()
    }
    /// The author's own sentences.
    pub fn own(&self) -> impl Iterator<Item = &Sent> {
        self.sents.iter().filter(|s| !s.lib)
    }
    /// The words that names of the author's own begin with.
    pub fn own_words(&self) -> HashSet<String> {
        let mut v: Vec<String> = self.names.v.iter().flat_map(|n| n.forms.clone()).collect();
        fn walk(n: &Node, v: &mut Vec<String>) {
            v.extend(introduces(n).map(|s| s.to_string()));
            n.kids.iter().for_each(|k| walk(k, v));
        }
        for s in self.own() {
            walk(&s.n, &mut v);
            if is_unit(s.n.op) {
                v.extend(inputs(&s.n));
            }
        }
        v.iter().filter_map(|t| t.split(|c| !is_word(c)).find(|w| !w.is_empty())).map(|w| w.to_lowercase()).collect()
    }
    pub fn hash(&self) -> u64 {
        let mut h = 0xcbf29ce484222325u64;
        for s in self.own() {
            for b in meaning(&s.n).bytes() {
                h = (h ^ b as u64).wrapping_mul(0x100000001b3);
            }
            h = (h ^ 10).wrapping_mul(0x100000001b3);
        }
        h
    }
    /// Writes the program in any language. Every sentence is read back; if the plain wording would be
    /// misread, the grouping is spelled out, and then the names are marked.
    pub fn write(&self, l: &Lang, parens: bool) -> Result<String, String> {
        let names = self.local_props(l);
        // The new name itself does not matter here, only that there is one.
        let plain = |n: &N| {
            let mut k = n.kids.clone();
            if let Some(i) = introduced(n.op) {
                k[i] = Node::text("new", "");
            }
            meaning(&n.with(k))
        };
        let back = |t: &str| -> Result<N, String> {
            let src = Source::new(t, l).map_err(|e| e.1.to(l))?;
            let parts = src.parts().map_err(|e| e.1.to(l))?;
            let [part] = &parts[..] else { return Err(format!("this became {} sentences", parts.len())) };
            Parser::new(l, &src, &names, part, vec![])
                .sentence(part.a)
                .map_err(|e| self.explain(e, &src, &parts, l, "again").to_string())
        };
        let (mut s, mut last, mut tall) = (String::new(), "", false);
        for x in self.own() {
            let want = plain(&x.n);
            let write = |(parens, quoted)| Writer { l, names: &names, parens, quoted, blocks: true }.sentence(&x.n);
            let ways = [(parens, false), (true, false), (true, true)];
            let t = ways.into_iter().map(write).find(|t| back(t).is_ok_and(|n| plain(&n) == want));
            let t = t.ok_or_else(|| {
                let t = write((true, true));
                format!(
                    "line {}: cannot be written in {} without changing its meaning. This is a bug in utter.\n{}",
                    x.line,
                    l.name,
                    back(&t).map_or_else(
                        |e| format!("{t}\nwanted {want}\n{e}"),
                        |n| format!("{t}\nwanted {want}\ngot    {}", plain(&n))
                    )
                )
            })?;
            let g = match x.n.op {
                "kind" => "kind",
                "prop" | "count" | "reach" | "shape" | "color" | "glow" | "rough" | "metal" | "shine" | "start" => "thing",
                "check" | "always" | "fit" | "frametime" => "tests",
                "each" | "tick" | "begin" => "rules",
                o if o.starts_with("glob") => "rules",
                o if is_unit(o) => "rules",
                _ => "world",
            };
            let now = t.contains('\n');
            if !last.is_empty() && (now || tall || g != last && !(last == "kind" && g == "thing")) {
                s.push('\n');
            }
            (last, tall) = (g, now);
            s += &t;
            s.push('\n');
        }
        Ok(s)
    }
}
