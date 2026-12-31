//! `utter serve`: tells editors about mistakes, what can come next, what a sentence means, and where names come
//! from. It speaks the Language Server Protocol over its input and output.
use crate::{files, json::*, ops::*, program::*, syntax::*, tidy};
use std::collections::{BTreeSet, HashMap};
use std::io::{BufRead, Read, Write};

struct Server {
    /// open files with their text as it is in the editor
    open: HashMap<String, String>,
    /// for each open file, the mistakes found from there, in it and in the files that it uses
    found: HashMap<String, HashMap<String, Vec<J>>>,
}
fn path_of(uri: &str) -> String {
    let Some(p) = uri.strip_prefix("file://") else { return uri.into() };
    let b = p.as_bytes();
    let (mut out, mut i) = (vec![], 0);
    while i < b.len() {
        let hex = |s: &[u8]| u8::from_str_radix(std::str::from_utf8(s).ok()?, 16).ok();
        match b.get(i + 1..i + 3).filter(|_| b[i] == b'%').and_then(hex) {
            Some(x) => {
                out.push(x);
                i += 3;
            }
            None => {
                out.push(b[i]);
                i += 1;
            }
        }
    }
    String::from_utf8_lossy(&out).into()
}
fn uri_of(path: &str) -> String {
    if !path.starts_with('/') {
        return path.into();
    }
    let plain = |b: u8| b.is_ascii_alphanumeric() || b"/-_.~".contains(&b);
    path.bytes().fold("file://".into(), |s, b| if plain(b) { s + &(b as char).to_string() } else { format!("{s}%{b:02X}") })
}
/// Editors count lines from 0 and, within a line, halves of UTF-16.
fn place(cs: &[char], i: usize) -> J {
    let i = i.min(cs.len());
    let start = cs[..i].iter().rposition(|c| *c == '\n').map_or(0, |p| p + 1);
    let line = cs[..i].iter().filter(|c| **c == '\n').count();
    map([("line", line.into()), ("character", cs[start..i].iter().map(|c| c.len_utf16()).sum::<usize>().into())])
}
fn index(cs: &[char], at: &J) -> usize {
    let (line, col) = (at.get("line").num(), at.get("character").num());
    let mut i = 0;
    for _ in 0..line {
        i = cs[i..].iter().position(|c| *c == '\n').map_or(cs.len(), |p| i + p + 1);
    }
    let mut n = 0;
    while n < col && i < cs.len() && cs[i] != '\n' {
        n += cs[i].len_utf16();
        i += 1;
    }
    i
}
fn range(cs: &[char], a: usize, b: usize) -> J {
    map([("start", place(cs, a)), ("end", place(cs, b))])
}
/// The characters of a line (counted from 1), without the space before them.
fn line_span(cs: &[char], line: usize) -> (usize, usize) {
    let a = index(cs, &map([("line", line.saturating_sub(1).into()), ("character", 0usize.into())]));
    let b = cs[a..].iter().position(|c| *c == '\n').map_or(cs.len(), |p| a + p);
    ((a..b).find(|i| !cs[*i].is_whitespace()).unwrap_or(b), b)
}
/// The innermost action that stands on a line, and the names known there.
fn on_line(n: &N, line: usize, scope: &[String]) -> Option<(N, Vec<String>)> {
    let mut inner = Writer::inside(n, &scope.to_vec());
    for k in &n.kids {
        if let Some(r) = on_line(k, line, &inner) {
            return Some(r);
        }
        inner.extend(introduces(k).filter(|_| k.op == "let").map(|s| s.to_string()));
    }
    let mine = def(n.op).is_some_and(|d| d.class == Class::Act) && n.num as usize == line;
    mine.then(|| (n.clone(), scope.to_vec()))
}
fn symbols(n: &N, out: &mut Vec<(Sym, usize)>) {
    let c = match n.op {
        "kind#" => Some(Sym::Kind),
        "prop#" => Some(Sym::Prop),
        "glob#" => Some(Sym::Glob),
        "func#" => Some(Sym::Func),
        _ => None,
    };
    out.extend(c.map(|c| (c, n.id())));
    n.kids.iter().for_each(|k| symbols(k, out));
}
impl Server {
    fn text(&self, path: &str) -> String {
        self.open.get(path).cloned().or_else(|| files::from_disk(path).ok()).unwrap_or_default()
    }
    fn load(&self, path: &str) -> Result<files::Loaded, Vec<Fault>> {
        files::load(&[path.into()], None, &|f| self.open.get(f).cloned().map_or_else(|| files::from_disk(f), Ok))
    }
    /// Replaces what was found from one file; the messages for the editor. A file may be used by several others that
    /// all find the same mistakes in it.
    fn show(&mut self, path: &str, new: Option<HashMap<String, Vec<J>>>) -> Vec<J> {
        let old = match new {
            Some(n) => self.found.insert(path.into(), n),
            None => self.found.remove(path),
        };
        let now = self.found.get(path).into_iter().flat_map(|m| m.keys());
        let files: BTreeSet<String> = now.chain(old.iter().flat_map(|m| m.keys())).cloned().collect();
        let one = |f: String| {
            let mut v: Vec<J> = vec![];
            for d in self.found.values().filter_map(|m| m.get(&f)).flatten() {
                if !v.contains(d) {
                    v.push(d.clone());
                }
            }
            map([
                ("jsonrpc", "2.0".into()),
                ("method", "textDocument/publishDiagnostics".into()),
                ("params", map([("uri", uri_of(&f).into()), ("diagnostics", v.into())])),
            ])
        };
        files.into_iter().map(one).collect()
    }
    /// Looks for mistakes in a file and in those it uses.
    fn review(&mut self, path: &str) -> Vec<J> {
        let r = self.load(path);
        let faults = match r.and_then(|p| p.lower()) {
            Ok(l) => {
                let note = |w: &String| (2, Fault::new(path, 1, &w[..]));
                l.warnings.iter().map(note).collect()
            }
            Err(e) => e.into_iter().map(|f| (1, f)).collect::<Vec<_>>(),
        };
        let mut per: HashMap<String, Vec<J>> = HashMap::from([(path.into(), vec![])]);
        for (how, f) in faults {
            let cs: Vec<char> = self.text(&f.file).chars().filter(|c| *c != '\r' && *c != '\u{feff}').collect();
            let (mut a, mut b) = f.span.unwrap_or_else(|| line_span(&cs, f.line));
            while a > 0 && (a >= b || cs[a..b].iter().all(|c| c.is_whitespace())) && cs[a - 1] != '\n' {
                a -= 1; // something to underline
            }
            b = cs[a..b].iter().position(|c| *c == '\n').map_or(b, |p| a + p);
            per.entry(f.file).or_default().push(map([
                ("range", range(&cs, a, b)),
                ("severity", J::Num(how as f64)),
                ("source", "utter".into()),
                ("message", f.text.into()),
            ]));
        }
        self.show(path, Some(per))
    }
    /// What can come next: a mark that nothing understands is put at the cursor, and the parser says what it had
    /// expected in its place.
    fn complete(&self, path: &str, at: &J) -> J {
        const MARK: char = '\u{2}';
        let cs: Vec<char> = self.text(path).chars().filter(|c| *c != '\r' && *c != '\u{feff}').collect();
        let cursor = index(&cs, at);
        let lang = files::detect(&cs.iter().collect::<String>());
        let end = cs[cursor..].iter().position(|c| *c == '\n').map_or(cs.len(), |p| cursor + p);
        let mut from = cursor;
        while lang.spaced && from > 0 && is_word(cs[from - 1]) {
            from -= 1;
        }
        let below = cs[cursor..end].iter().rev().find(|c| !c.is_whitespace()).is_some_and(|c| ":：".contains(*c));
        let mut t: String = cs[..from].iter().collect();
        t.push(MARK);
        t += if below { ":" } else { ".\n" };
        t.extend(&cs[end..]);
        let open = |f: &str| {
            if f == path {
                return Ok(t.clone());
            }
            self.open.get(f).cloned().map_or_else(|| files::from_disk(f), Ok)
        };
        let Err(e) = files::load(&[path.into()], Some(lang), &open) else { return J::List(vec![]) };
        let here = |f: &&Fault| {
            let Some((a, _)) = f.span else { return false };
            f.file == path && a <= from && cs[a..from].iter().all(|c| *c != '\n') && !f.want.is_empty()
        };
        let Some(f) = e.iter().filter(here).max_by_key(|f| f.span) else { return J::List(vec![]) };
        let a = f.span.unwrap().0;
        let a = (a..from).find(|i| !cs[*i].is_whitespace()).unwrap_or(from);
        let typed: String = cs[a..cursor].iter().map(|c| lower(*c)).collect();
        let first = f.line; // a capital letter where a sentence begins
        let begins = lang.spaced && line_span(&cs, first).0 == a;
        let one = |w: &String| {
            let mut c = w.chars();
            let up =
                if begins { c.next().map(|c| c.to_uppercase().collect::<String>()).unwrap_or_default() } else { String::new() };
            let new = up + c.as_str();
            let edit = map([("range", range(&cs, a, cursor)), ("newText", new.clone().into())]);
            map([("label", new.into()), ("kind", J::Num(14.0)), ("filterText", w.clone().into()), ("textEdit", edit)])
        };
        let fits = |w: &&String| w.to_lowercase().starts_with(&typed) && !w.contains(['…', '\u{2}']) && w.chars().any(is_word);
        J::List(f.want.iter().filter(fits).map(one).collect())
    }
    /// The sentence at a place, with every step in parentheses; for other languages also in English.
    fn explain(&self, path: &str, at: &J) -> J {
        let Ok(p) = self.load(path) else { return J::Null };
        let line = at.get("line").num() + 1;
        let Some((s, n, scope)) = sentence_at(&p, path, line) else { return J::Null };
        let say = |l: &Lang| {
            let names = p.program.local_props(l);
            let t = Writer { l, names: &names, parens: true, quoted: false, blocks: false }.any(&n, &scope);
            let mut v: Vec<&str> = t.lines().take(12).collect();
            if t.lines().count() > 12 {
                v.push("…");
            }
            v.join("\n")
        };
        let mut t = say(p.lang);
        if p.lang.code != "en" {
            t += &format!("\n\n{}", say(crate::language("en").unwrap()));
        }
        let cs: Vec<char> = self.text(path).chars().collect();
        let (a, b) = line_span(&cs, if std::rc::Rc::ptr_eq(&n, &s.n) { s.line } else { line });
        map([("contents", map([("kind", "plaintext".into()), ("value", t.into())])), ("range", range(&cs, a, b))])
    }
    /// Where the name at a place is introduced.
    fn origin(&self, path: &str, at: &J) -> J {
        let Ok(p) = self.load(path) else { return J::Null };
        let cs: Vec<char> = self.text(path).chars().collect();
        let i = index(&cs, at);
        let lang = p.lang;
        let a = (0..i).rev().take_while(|j| is_word(cs[*j])).last().unwrap_or(i);
        let b = (i..cs.len()).find(|j| !is_word(cs[*j])).unwrap_or(cs.len());
        let word: String = cs[a..b].iter().map(|c| lower(*c)).collect();
        let near: String = cs[i.saturating_sub(1)..(i + 1).min(cs.len())].iter().collect();
        let Some((s, n, _)) = sentence_at(&p, path, at.get("line").num() + 1) else { return J::Null };
        let mut v = vec![];
        symbols(&n, &mut v);
        symbols(&s.n, &mut v);
        let has = |(c, i): &&(Sym, usize)| {
            let names = &p.program.names;
            let forms: Vec<String> = match names.phrase_of(*c, *i, &lang.code) {
                Some(t) => vec![t],
                None => names.v.iter().find(|n| n.class == *c && n.idx == *i).map(|n| n.forms.clone()).unwrap_or_default(),
            };
            forms.iter().map(|f| f.to_lowercase()).any(|f| {
                if lang.spaced {
                    f.split(|c| !is_word(c)).any(|w| w == word)
                } else {
                    !near.trim().is_empty() && f.contains(near.trim())
                }
            })
        };
        let Some((c, i)) = v.iter().find(has) else { return J::Null };
        let of = |s: &&Sent| {
            let mut v = vec![];
            introduced(s.n.op).into_iter().for_each(|k| symbols(&s.n.kids[k], &mut v));
            v.contains(&(*c, *i))
        };
        let Some(d) = p.program.sents.iter().find(of).filter(|d| !d.lib) else { return J::Null };
        let file = &p.files[d.file];
        let cs: Vec<char> = self.text(file).chars().collect();
        let (a, b) = line_span(&cs, d.line);
        map([("uri", uri_of(file).into()), ("range", range(&cs, a, b))])
    }
    /// The things, values and procedures that a file introduces.
    fn outline(&self, path: &str) -> J {
        let Ok(p) = self.load(path) else { return J::List(vec![]) };
        let cs: Vec<char> = self.text(path).chars().collect();
        let mine = p.program.own().filter(|s| p.files[s.file] == path);
        let one = |s: &Sent| {
            let (a, b) = line_span(&cs, s.line);
            let kind = match s.n.op {
                "kind" => 5,
                "prop" => 7,
                o if o.starts_with("glob") => 13,
                o if is_unit(o) => 12,
                _ => 24,
            };
            let name: String = cs[a..b].iter().take(80).collect();
            let r = range(&cs, a, b);
            map([("name", name.into()), ("kind", J::Num(kind as f64)), ("range", r.clone()), ("selectionRange", r)])
        };
        J::List(mine.map(one).collect())
    }
    fn answer(&mut self, method: &str, p: &J) -> J {
        let path = path_of(p.get("textDocument").get("uri").str());
        let at = p.get("position");
        match method {
            "initialize" => map([
                (
                    "capabilities",
                    map([
                        ("textDocumentSync", map([("openClose", true.into()), ("change", J::Num(1.0)), ("save", true.into())])),
                        ("completionProvider", map([("triggerCharacters", J::List(vec![" ".into()]))])),
                        ("hoverProvider", true.into()),
                        ("definitionProvider", true.into()),
                        ("documentSymbolProvider", true.into()),
                        ("documentFormattingProvider", true.into()),
                    ]),
                ),
                ("serverInfo", map([("name", "utter".into()), ("version", env!("CARGO_PKG_VERSION").into())])),
            ]),
            "textDocument/completion" => self.complete(&path, at),
            "textDocument/hover" => self.explain(&path, at),
            "textDocument/definition" => self.origin(&path, at),
            "textDocument/documentSymbol" => self.outline(&path),
            "textDocument/formatting" => {
                let t = self.text(&path);
                let cs: Vec<char> = t.chars().collect();
                let Ok(p) = self.load(&path) else { return J::List(vec![]) };
                match tidy::tidy(&t, files::detect(&t), &p.program.own_words()) {
                    Ok(new) if new != t => J::List(vec![map([("range", range(&cs, 0, cs.len())), ("newText", new.into())])]),
                    _ => J::List(vec![]),
                }
            }
            _ => J::Null,
        }
    }
}
/// The sentence that a line belongs to, the action on that line, if it is one, and the names known there.
fn sentence_at<'a>(p: &'a files::Loaded, path: &str, line: usize) -> Option<(&'a Sent, N, Vec<String>)> {
    let mine = || p.program.own().filter(|s| p.files[s.file] == path);
    let act = mine().find_map(|s| on_line(&s.n, line, &[]).map(|(n, scope)| (s, n, scope)));
    act.or_else(|| mine().filter(|s| s.line <= line).max_by_key(|s| s.line).map(|s| (s, s.n.clone(), vec![])))
}
pub fn serve() {
    let (mut input, mut out) = (std::io::stdin().lock(), std::io::stdout().lock());
    let mut s = Server { open: HashMap::new(), found: HashMap::new() };
    let mut left = false;
    loop {
        let mut size = 0;
        loop {
            let mut h = String::new();
            if input.read_line(&mut h).unwrap_or(0) == 0 {
                return;
            }
            let h = h.trim();
            if h.is_empty() {
                break;
            }
            if let Some((k, v)) = h.split_once(':') {
                if k.eq_ignore_ascii_case("content-length") {
                    size = v.trim().parse().unwrap_or(0);
                }
            }
        }
        let mut b = vec![0; size];
        if input.read_exact(&mut b).is_err() {
            return;
        }
        let Some(m) = J::read(&String::from_utf8_lossy(&b)) else { continue };
        let (method, p, id) = (m.get("method").str().to_string(), m.get("params"), m.get("id"));
        let doc = p.get("textDocument");
        let path = path_of(doc.get("uri").str());
        let mut replies = vec![];
        match method.as_str() {
            "exit" => std::process::exit(!left as i32),
            "shutdown" => left = true,
            "textDocument/didOpen" => {
                s.open.insert(path.clone(), doc.get("text").str().into());
                replies = s.review(&path);
            }
            "textDocument/didChange" => {
                if let J::List(v) = p.get("contentChanges") {
                    if let Some(c) = v.last() {
                        s.open.insert(path.clone(), c.get("text").str().into());
                    }
                }
                replies = s.review(&path);
            }
            "textDocument/didSave" => replies = s.review(&path),
            "textDocument/didClose" => {
                s.open.remove(&path);
                replies = s.show(&path, None);
            }
            _ => {}
        }
        if *id != J::Null && !method.is_empty() {
            let known = method == "shutdown" || method == "initialize" || method.starts_with("textDocument/");
            let r = s.answer(&method, p);
            let body = if known {
                ("result", r)
            } else {
                ("error", map([("code", J::Num(-32601.0)), ("message", format!("no method {method}").into())]))
            };
            replies.push(map([("jsonrpc", "2.0".into()), ("id", id.clone()), body]));
        }
        for r in replies {
            let t = r.to_string();
            if write!(out, "Content-Length: {}\r\n\r\n{t}", t.len()).and_then(|_| out.flush()).is_err() {
                return;
            }
        }
    }
}
