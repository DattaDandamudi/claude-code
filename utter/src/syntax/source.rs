//! Source text: characters, quotes, comments, and how sentences and blocks lie in it.
use super::*;
use crate::{say, say::Say};

/// One character in, one character out, so error positions stay true.
pub fn normal(c: char) -> char {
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
        '’' | '‘' => '\'',
        '。' | '।' => STOP,
        '\u{3000}' | '\u{a0}' | '\u{202f}' => ' ',
        '０'..='９' => char::from_digit(c as u32 - '０' as u32, 10).unwrap(),
        '०'..='९' => char::from_digit(c as u32 - '०' as u32, 10).unwrap(),
        _ => c,
    }
}
/// A full stop that needs no space after it.
const STOP: char = '\u{1}';

/// Opening and closing marks of quoted text.
const QUOTES: &[(char, &[char])] = &[
    ('"', &['"']),
    ('“', &['”']),
    ('„', &['“', '”']),
    ('«', &['»']),
    ('»', &['«']),
    ('「', &['」']),
    ('『', &['』']),
    ('‹', &['›']),
];
#[derive(Clone, Copy, PartialEq)]
pub enum Quoted {
    /// the author's own text
    Text,
    /// a name, set off from the words around it
    Name,
    /// a name if there is one like that, otherwise text
    Either,
}
#[derive(Clone, Copy, PartialEq)]
enum Is {
    Code,
    Comment,
    /// an opening quote, a character of quoted text, a closing quote
    Open,
    Text,
    Close,
}
fn mark(cs: &[char], line: impl Fn(usize) -> usize) -> Result<Vec<Is>, (usize, Say)> {
    let mut v = Vec::with_capacity(cs.len());
    let (mut depth, mut opened) = (0, 0);
    let mut ends: Option<&[char]> = None;
    for (i, c) in cs.iter().enumerate() {
        v.push(if let Some(e) = ends {
            if e.contains(c) {
                ends = None;
                Is::Close
            } else {
                Is::Text
            }
        } else if *c == '[' {
            if depth == 0 {
                opened = i;
            }
            depth += 1;
            Is::Comment
        } else if depth > 0 {
            depth -= (*c == ']') as i32;
            Is::Comment
        } else if let Some(q) = QUOTES.iter().find(|q| q.0 == *c) {
            ends = Some(q.1);
            opened = i;
            Is::Open
        } else {
            Is::Code
        });
    }
    match (ends, depth) {
        (Some(e), _) => Err((line(opened), say!("this text never ends; {} is missing", e[0].to_string()))),
        (_, 1..) => Err((line(opened), "this comment never ends; ] is missing".into())),
        _ => Ok(v),
    }
}

/// A sentence, without its full stop. If it opens a block, it ends just after the colon.
#[derive(Debug)]
pub struct Part {
    pub a: usize,
    pub b: usize,
    pub kids: Vec<Part>,
}
pub struct Source {
    pub raw: Vec<char>,
    /// normalized; comments and quoted text are blank
    pub cs: Vec<char>,
    pub low: Vec<char>,
    is: Vec<Is>,
    orig: Vec<char>,
    marks: Vec<Is>,
    from: Vec<usize>,
    /// where each line begins
    lines: Vec<usize>,
    zh: bool,
}
impl Source {
    pub fn new(s: &str, l: &Lang) -> Result<Source, (usize, Say)> {
        let orig: Vec<char> = s.chars().filter(|c| *c != '\r' && *c != '\u{feff}').collect();
        let line = |i: usize| orig[..i].iter().filter(|c| **c == '\n').count() + 1;
        // Hidden direction marks can make a program read differently from what it does.
        let hidden = |c: &char| matches!(c, '\u{202a}'..='\u{202e}' | '\u{2066}'..='\u{2069}' | '\u{200e}' | '\u{200f}');
        if let Some(p) = orig.iter().position(hidden) {
            return Err((line(p), "hidden text-direction character; remove it".into()));
        }
        let marks = mark(&orig, line)?;
        let (mut raw, mut from) = (vec![], vec![]);
        l.lengthen(
            &orig,
            |i| marks[i] == Is::Code,
            |c, i| {
                raw.push(c);
                from.push(i);
            },
        );
        let is: Vec<Is> = from.iter().map(|i| marks[*i]).collect();
        from.push(orig.len());
        let cs: Vec<char> = raw
            .iter()
            .zip(&is)
            .map(|(c, is)| match is {
                Is::Code => normal(*c),
                Is::Open => '"',
                _ if *c == '\n' => '\n',
                _ => ' ',
            })
            .collect();
        let low = cs.iter().map(|c| lower(*c)).collect();
        let mut lines = vec![0];
        lines.extend(raw.iter().enumerate().filter(|x| *x.1 == '\n').map(|x| x.0 + 1));
        Ok(Source { raw, cs, low, is, orig, marks, from, lines, zh: l.code == "zh" })
    }
    /// The author's own text between two positions, on one line.
    pub fn show(&self, a: usize, b: usize) -> String {
        self.orig[self.from[a]..self.from[b]].iter().map(|c| if *c == '\n' { ' ' } else { *c }).collect()
    }
    pub fn author(&self) -> &[char] {
        &self.orig
    }
    /// Is this character of the author's text neither in a note nor in quotes?
    pub fn is_code(&self, i: usize) -> bool {
        self.marks[i] == Is::Code
    }
    /// Two positions as characters of the author's own text.
    pub fn span(&self, a: usize, b: usize) -> (usize, usize) {
        (self.from[a.min(self.cs.len())], self.from[b.min(self.cs.len())])
    }
    pub fn line(&self, p: usize) -> usize {
        self.lines.partition_point(|l| *l <= p)
    }
    /// Quoted text at `p`: where it ends, what it says, and how to take it.
    pub fn quoted(&self, p: usize) -> Option<(usize, String, Quoted)> {
        if self.is.get(p) != Some(&Is::Open) {
            return None;
        }
        let e = (p..self.is.len()).find(|i| self.is[*i] == Is::Close)?;
        let how = match self.raw[p] {
            '‹' => Quoted::Name,
            '「' => Quoted::Either,
            '“' if self.zh => Quoted::Either,
            _ => Quoted::Text,
        };
        Some((e + 1, self.raw[p + 1..e].iter().collect(), how))
    }
    pub fn is_quote(&self, p: usize) -> bool {
        self.is.get(p) == Some(&Is::Open)
    }
    fn indent(&self, p: usize) -> i64 {
        let a = self.lines[self.line(p) - 1];
        let mut n = 0;
        for i in a..self.cs.len() {
            match self.raw[i] {
                '\t' => n = (n / 8 + 1) * 8,
                '\u{3000}' => n += 2,
                _ if self.cs[i] == ' ' => n += 1,
                _ => break,
            }
        }
        n
    }
    fn skip(&self, mut p: usize) -> usize {
        while p < self.cs.len() && self.cs[p].is_whitespace() {
            p += 1;
        }
        p
    }
    /// The sentences of the file. A line that ends with a colon opens a block; the lines below it that stand
    /// further to the right belong to it.
    pub fn parts(&self) -> Result<Vec<Part>, (usize, Say)> {
        let mut at = 0;
        self.block(&mut at, -1)
    }
    fn block(&self, at: &mut usize, outer: i64) -> Result<Vec<Part>, (usize, Say)> {
        let mut out = vec![];
        let mut own = None;
        loop {
            let s = self.skip(*at);
            *at = s;
            if s == self.cs.len() {
                return Ok(out);
            }
            let ind = self.indent(s);
            let first_on_line = out.is_empty() || self.line(s) != self.line(out.last().map_or(0, |p: &Part| self.end_of(p)));
            if first_on_line {
                if ind <= outer {
                    return Ok(out);
                }
                if outer >= 0 && *own.get_or_insert(ind) != ind {
                    return Err((s, "this line should begin exactly below the other lines of its block".into()));
                }
            }
            let mut j = s;
            loop {
                let c = self.cs.get(j).copied().unwrap_or(STOP);
                let next = self.cs.get(j + 1).copied().unwrap_or(' ');
                if self.is.get(j) == Some(&Is::Open) {
                    j = self.quoted(j).map_or(j, |q| q.0 - 1);
                } else if c == STOP || c == '.' && next.is_whitespace() {
                    out.push(Part { a: s, b: j.min(self.cs.len()), kids: vec![] });
                    *at = (j + 1).min(self.cs.len());
                    break;
                } else if c == ':' && next.is_whitespace() {
                    let n = self.skip(j + 1);
                    if n == self.cs.len() || self.line(n) > self.line(j) {
                        *at = n;
                        let kids = if n < self.cs.len() { self.block(at, ind)? } else { vec![] };
                        if kids.is_empty() {
                            return Err((
                                s,
                                "a line that ends with a colon needs lines below it that begin further to the right".into(),
                            ));
                        }
                        out.push(Part { a: s, b: j + 1, kids });
                        break;
                    }
                }
                j += 1;
            }
        }
    }
    fn end_of(&self, p: &Part) -> usize {
        p.kids.last().map_or(p.b, |k| self.end_of(k))
    }
}
