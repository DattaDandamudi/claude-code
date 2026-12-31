//! JSON, for talking to editors.
use std::fmt::Write;

#[derive(Clone, Debug, PartialEq)]
pub enum J {
    Null,
    Bool(bool),
    Num(f64),
    Str(String),
    List(Vec<J>),
    Map(Vec<(String, J)>),
}
impl From<&str> for J {
    fn from(s: &str) -> J {
        J::Str(s.into())
    }
}
impl From<String> for J {
    fn from(s: String) -> J {
        J::Str(s)
    }
}
impl From<usize> for J {
    fn from(n: usize) -> J {
        J::Num(n as f64)
    }
}
impl From<bool> for J {
    fn from(b: bool) -> J {
        J::Bool(b)
    }
}
impl From<Vec<J>> for J {
    fn from(v: Vec<J>) -> J {
        J::List(v)
    }
}
/// A map from pairs of names and values.
pub fn map<const N: usize>(v: [(&str, J); N]) -> J {
    J::Map(v.into_iter().map(|(k, v)| (k.to_string(), v)).collect())
}
impl J {
    pub fn get(&self, key: &str) -> &J {
        let J::Map(m) = self else { return &J::Null };
        m.iter().find(|x| x.0 == key).map_or(&J::Null, |x| &x.1)
    }
    pub fn str(&self) -> &str {
        if let J::Str(s) = self {
            s
        } else {
            ""
        }
    }
    pub fn num(&self) -> usize {
        if let J::Num(n) = self {
            *n as usize
        } else {
            0
        }
    }
    pub fn read(s: &str) -> Option<J> {
        let c: Vec<char> = s.chars().collect();
        let mut p = 0;
        let j = value(&c, &mut p, 0)?;
        space(&c, &mut p);
        (p == c.len()).then_some(j)
    }
}
fn space(c: &[char], p: &mut usize) {
    while c.get(*p).is_some_and(|c| c.is_ascii_whitespace()) {
        *p += 1;
    }
}
fn value(c: &[char], p: &mut usize, depth: usize) -> Option<J> {
    if depth > 200 {
        return None;
    }
    space(c, p);
    let word = |p: &mut usize, w: &str, j: J| {
        let n = w.len();
        (c.len() >= *p + n && c[*p..*p + n].iter().copied().eq(w.chars())).then(|| {
            *p += n;
            j
        })
    };
    match *c.get(*p)? {
        'n' => word(p, "null", J::Null),
        't' => word(p, "true", J::Bool(true)),
        'f' => word(p, "false", J::Bool(false)),
        '"' => text(c, p).map(J::Str),
        o @ ('[' | '{') => {
            let end = if o == '[' { ']' } else { '}' };
            *p += 1;
            let (mut list, mut pairs) = (vec![], vec![]);
            space(c, p);
            if *c.get(*p)? == end {
                *p += 1;
            } else {
                loop {
                    if o == '{' {
                        space(c, p);
                        let k = text(c, p)?;
                        space(c, p);
                        if *c.get(*p)? != ':' {
                            return None;
                        }
                        *p += 1;
                        pairs.push((k, value(c, p, depth + 1)?));
                    } else {
                        list.push(value(c, p, depth + 1)?);
                    }
                    space(c, p);
                    *p += 1;
                    match c.get(*p - 1)? {
                        ',' => {}
                        e if *e == end => break,
                        _ => return None,
                    }
                }
            }
            Some(if o == '[' { J::List(list) } else { J::Map(pairs) })
        }
        _ => {
            let a = *p;
            while c.get(*p).is_some_and(|c| c.is_ascii_alphanumeric() || "+-.".contains(*c)) {
                *p += 1;
            }
            c[a..*p].iter().collect::<String>().parse().ok().map(J::Num)
        }
    }
}
fn text(c: &[char], p: &mut usize) -> Option<String> {
    if *c.get(*p)? != '"' {
        return None;
    }
    *p += 1;
    let mut units: Vec<u16> = vec![]; // escapes give halves of characters, so everything is gathered as UTF-16
    loop {
        let x = *c.get(*p)?;
        *p += 1;
        let x = match x {
            '"' => return String::from_utf16(&units).ok(),
            '\\' => {
                let e = *c.get(*p)?;
                *p += 1;
                match e {
                    'n' => '\n',
                    't' => '\t',
                    'r' => '\r',
                    'b' => '\u{8}',
                    'f' => '\u{c}',
                    'u' => {
                        let h: String = c.get(*p..*p + 4)?.iter().collect();
                        *p += 4;
                        units.push(u16::from_str_radix(&h, 16).ok()?);
                        continue;
                    }
                    e => e,
                }
            }
            x => x,
        };
        units.extend(x.encode_utf16(&mut [0; 2]).iter());
    }
}
impl std::fmt::Display for J {
    fn fmt(&self, f: &mut std::fmt::Formatter) -> std::fmt::Result {
        let quote = |f: &mut std::fmt::Formatter, s: &str| {
            f.write_char('"')?;
            for c in s.chars() {
                match c {
                    '"' => f.write_str("\\\"")?,
                    '\\' => f.write_str("\\\\")?,
                    '\n' => f.write_str("\\n")?,
                    c if (c as u32) < 32 => write!(f, "\\u{:04x}", c as u32)?,
                    c => f.write_char(c)?,
                }
            }
            f.write_char('"')
        };
        match self {
            J::Null => f.write_str("null"),
            J::Bool(b) => write!(f, "{b}"),
            J::Num(n) => write!(f, "{n}"),
            J::Str(s) => quote(f, s),
            J::List(v) => {
                f.write_char('[')?;
                for (i, x) in v.iter().enumerate() {
                    write!(f, "{}{x}", if i > 0 { "," } else { "" })?;
                }
                f.write_char(']')
            }
            J::Map(v) => {
                f.write_char('{')?;
                for (i, (k, x)) in v.iter().enumerate() {
                    f.write_str(if i > 0 { "," } else { "" })?;
                    quote(f, k)?;
                    write!(f, ":{x}")?;
                }
                f.write_char('}')
            }
        }
    }
}
