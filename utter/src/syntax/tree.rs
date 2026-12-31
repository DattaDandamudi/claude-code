//! The tree every sentence becomes, whatever language it was written in.
use crate::ops::*;
use std::rc::Rc;

pub type N = Rc<Node>;
#[derive(Clone, Debug, PartialEq)]
pub struct Node {
    pub op: &'static str,
    pub kids: Vec<N>,
    /// a number, the number of a name, or for actions the line they are in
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
    /// The same node with other parts.
    pub fn with(&self, kids: Vec<N>) -> N {
        Rc::new(Node { op: self.op, kids, num: self.num, text: self.text.clone() })
    }
}
/// The names of the inputs of a calculation or procedure.
pub fn inputs(n: &Node) -> Vec<String> {
    let v = if n.kids[0].kids.is_empty() { &n.kids[1..] } else { &n.kids[0].kids[..] };
    v.iter().filter(|k| k.op == "new").map(|k| k.text.clone()).collect()
}
/// The name an action introduces for the actions after it, or for those inside it.
pub fn introduces(n: &Node) -> Option<&str> {
    matches!(n.op, "let" | "foreach" | "countup" | "countstep" | "countdown").then(|| n.kids[0].text.as_str())
}

/// The value of something that never changes.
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
    let mut s = String::new();
    mean(n, &mut s);
    s
}
fn mean(n: &Node, out: &mut String) {
    if let Some(v) = constant(n) {
        *out += &format!("{v}");
        return;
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
    match n.op {
        "new" => *out += "new",
        "text" => *out += &format!("{:?}", n.text),
        o if o.ends_with('#') => *out += &format!("{o}{}", n.id()),
        // A group that holds one group is that group.
        "seq" if matches!(&n.kids[..], [k] if k.op == "seq") => mean(&n.kids[0], out),
        _ => {
            let mut v = vec![];
            if matches!(n.op, "and" | "or") {
                chain(n, n.op, &mut v);
            } else {
                v.extend(n.kids.iter().map(|k| &**k));
            }
            out.push('(');
            *out += n.op;
            for k in v {
                out.push(' ');
                mean(k, out);
            }
            out.push(')');
        }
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
