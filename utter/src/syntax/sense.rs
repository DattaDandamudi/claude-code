//! Of several readings, some cannot mean anything: "3 with 2 decimals" is a text, and a text has no square root.
//! This is a first look with what a sentence alone shows; the compiler later checks every type fully.
use super::*;
use crate::ops::unit;

/// Kinds of values, as bits; a value that could be anything has them all.
const N: u8 = 1;
const P: u8 = 2;
const T: u8 = 4;
const L: u8 = 8;
const B: u8 = 16;
const Y: u8 = 32;
const ANY: u8 = 63;
const NP: u8 = N | P;

/// What an operation takes, and what it gives.
fn rule(op: &str) -> Option<(&'static [u8], u8)> {
    Some(match op {
        "mod" | "bitand" | "bitor" | "bitxor" => (&[N, N], N),
        "plus" | "minus" | "times" | "over" | "power" | "min" | "max" | "random" | "pick" => (&[NP, NP], NP),
        "sin" | "cos" | "exp" | "log" | "abs" | "sqrt" | "floor" | "frac" | "neg" => (&[NP], NP),
        "mix" => (&[NP, NP, NP], NP),
        "dist" => (&[NP, NP], N),
        "x" | "y" | "z" | "angle" => (&[P], N),
        "dir" => (&[P], P),
        "vec" => (&[N, N, N], P),
        "len" => (&[P | T | L | B], N),
        "char" => (&[N, T], T),
        "part" => (&[T | L, N, N], T | L),
        "place" => (&[ANY, T | L], N),
        "upper" | "lower" | "trim" => (&[T], T),
        "replace" => (&[T, T, T], T),
        "split" => (&[T, T], L),
        "glue" => (&[L, T], T),
        "tonum" | "code" => (&[T], N),
        "fixed" => (&[N, N], T),
        "astext" => (&[ANY], T),
        "fromcode" => (&[N], T),
        "newline" | "input" | "file" => (&[T], T),
        "nolist" | "args" => (&[ANY], L),
        "list" => (&[], L),
        "notable" => (&[ANY, ANY], B),
        "item" => (&[N, L], ANY),
        "last" => (&[L], ANY),
        "entry" => (&[ANY, B], ANY),
        "entryor" => (&[ANY, B, ANY], ANY),
        "keys" => (&[B], L),
        "sorted" => (&[L], L),
        "reversed" => (&[L | T], L | T),
        "yes" | "no" | "whether" => (&[ANY], Y),
        "text" => (&[], T),
        "num" | "number" | "pi" | "time" | "stopwatch" | "countall" | "countif" | "countnear" | "distnear" => (&[], N),
        "gt" | "lt" | "ge" | "le" => (&[N | T, N | T], Y),
        "between" => (&[N | T, N | T, N | T], Y),
        "eq" | "ne" => (&[ANY, ANY], Y),
        "contains" => (&[T | L, ANY], Y),
        "hasentry" => (&[B, ANY], Y),
        "isempty" => (&[T | L | B], Y),
        "isnumber" | "fileexists" => (&[T], Y),
        "istrue" => (&[Y], Y),
        "repeat" => (&[N], 0),
        "append" => (&[ANY, L | NP], 0),
        "insert" => (&[ANY, N, L], 0),
        "write" | "appendfile" => (&[ANY, T], 0),
        _ => return None,
    })
}
/// The kinds a value can be of, or nothing if some part of it cannot be right.
fn kind(n: &Node) -> Option<u8> {
    let kids: Vec<u8> = n.kids.iter().map(|k| kind(k)).collect::<Option<_>>()?;
    if unit(n.op).is_some() {
        return Some(N);
    }
    if n.op == "followed" {
        // Two lists give a list; anything else gives a text.
        return Some(if kids[0] & kids[1] & L == 0 {
            T
        } else if kids[0] == L && kids[1] == L {
            L
        } else {
            T | L
        });
    }
    let Some((takes, gives)) = rule(n.op) else { return Some(ANY) };
    if kids.iter().zip(takes).any(|(k, t)| k & t == 0) {
        return None;
    }
    // Numbers in, a number out.
    Some(if gives == NP && kids.iter().all(|k| *k == N) { N } else { gives })
}
/// Leaves out readings that cannot mean anything, unless none would be left.
pub(super) fn sensible(mut v: Vec<Tree>) -> Vec<Tree> {
    if v.len() > 1 && v.iter().any(|n| kind(n).is_some()) {
        v.retain(|n| kind(n).is_some());
    }
    v
}
type Tree = super::N;
