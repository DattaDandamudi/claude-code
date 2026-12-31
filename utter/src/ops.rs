//! The abstract syntax: every construct of the language, independent of any human language.
//! A grammar file gives each of these a wording. Nothing here knows about words.

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum Class {
    Sent,
    Act,
    Cond,
    Expr,
}

pub struct OpDef {
    pub name: &'static str,
    pub class: Class,
    pub slots: &'static str,
}

use Class::*;
macro_rules! ops { ($($c:ident $n:literal $s:literal;)*) => { pub const OPS: &[OpDef] = &[$(OpDef { name: $n, class: $c, slots: $s }),*]; } }

// Slot letters:
//  n constant  e expression  t tight expression  c condition  S actions
//  k kind (one)  K kind (many)  p property  g number  f function
//  w new word  W new word with plural  v new input  s text  h clock  # bare numeral
ops! {
    // The world
    Sent "title" "s"; Sent "seed" "n"; Sent "clock" "h"; Sent "city" "nn"; Sent "fog" "n"; Sent "fogdeep" "n";
    Sent "wet" "n"; Sent "bloom" "n"; Sent "exposure" "n"; Sent "water" "n"; Sent "clouds" "n"; Sent "ground" "e";
    Sent "groundcolor" "e"; Sent "fit" "n"; Sent "frametime" "n"; Sent "lens" "n"; Sent "camera" "ee"; Sent "sound" "e";
    // Things
    Sent "kind" "W"; Sent "prop" "kwe"; Sent "count" "nK"; Sent "global" "we"; Sent "func1" "wve"; Sent "func2" "wvve";
    Sent "reach" "kn"; Sent "shape" "ke"; Sent "color" "ke"; Sent "glow" "ke"; Sent "rough" "ke"; Sent "metal" "ke"; Sent "shine" "ken";
    // Behaviour
    Sent "start" "kS"; Sent "each" "kS"; Sent "tick" "S"; Sent "check" "nc"; Sent "always" "c";
    Act "set" "pe"; Act "add" "pe"; Act "addps" "pe"; Act "move" "e"; Act "gset" "ge"; Act "gadd" "ge"; Act "vanish" ""; Act "appear" "";
    Act "if" "cS"; Act "ifelse" "cSS";
    Cond "gt" "ee"; Cond "lt" "ee"; Cond "ge" "ee"; Cond "le" "ee"; Cond "between" "eet"; Cond "near" "kn"; Cond "key" "s"; Cond "not" "c";
    // Values
    Expr "its" "p"; Expr "facing" ""; Expr "number" ""; Expr "pi" ""; Expr "time" ""; Expr "point" ""; Expr "normal" "";
    Expr "countnear" "Kn"; Expr "avgnear" "pKn"; Expr "nearest" "pkn"; Expr "distnear" "kn"; Expr "pushnear" "Kn";
    Expr "avgall" "pK"; Expr "sumall" "pK"; Expr "countall" "K"; Expr "first" "pk"; Expr "groundat" "t"; Expr "street" "t";
    Expr "x" "t"; Expr "y" "t"; Expr "z" "t"; Expr "sin" "t"; Expr "cos" "t"; Expr "abs" "t"; Expr "sqrt" "t"; Expr "floor" "t";
    Expr "frac" "t"; Expr "len" "t"; Expr "dir" "t"; Expr "min" "et"; Expr "max" "et"; Expr "dist" "et"; Expr "mix" "eet";
    Expr "noise" "t"; Expr "rough_noise" "t"; Expr "random" "et"; Expr "choose" "cet"; Expr "angle" "t"; Expr "neg" "t";
    Expr "ball" "t"; Expr "box" "t"; Expr "cylinder" "tt"; Expr "blend" "eet"; Expr "call1" "ft"; Expr "call2" "fet";
    Expr "m" "#"; Expr "km" "#"; Expr "cm" "#"; Expr "sec" "#"; Expr "minute" "#"; Expr "ms" "#"; Expr "deg" "#"; Expr "kmh" "#"; Expr "pct" "#"; Expr "mb" "#";
}

/// Binary operators: name and binding strength (higher binds tighter). All associate to the left.
pub const INFIX: &[(&str, u8)] = &[
    ("join", 0),
    ("cut", 0),
    ("common", 0),
    ("plus", 1),
    ("minus", 1),
    ("times", 2),
    ("over", 2),
    ("mod", 2),
    ("power", 3),
    ("moved", 4),
];
pub const TIGHT: u8 = 5;
pub const PROPS: &[&str] = &["position", "velocity", "heading", "size"];
pub const MSGS: &[&str] = &["stuck", "expected", "ambiguous", "reading", "unknown_word"];

pub fn def(name: &str) -> Option<&'static OpDef> {
    OPS.iter().find(|o| o.name == name)
}
pub fn infix_level(op: &str) -> Option<u8> {
    INFIX.iter().find(|o| o.0 == op).map(|o| o.1)
}
/// Value of one unit in the units the machine uses (metres, seconds, radians).
pub fn unit(op: &str) -> Option<f64> {
    Some(match op {
        "m" | "sec" | "mb" | "ms" => 1.0,
        "km" => 1000.0,
        "cm" => 0.01,
        "minute" => 60.0,
        "deg" => std::f64::consts::PI / 180.0,
        "kmh" => 1.0 / 3.6,
        "pct" => 0.01,
        _ => return None,
    })
}

/// Constructs that exist for 0 to 6 inputs, such as "call2": the common name and the number of inputs.
pub fn family(op: &'static str) -> Option<(&'static str, usize)> {
    let (a, n) = op.split_at(op.len() - 1);
    let n = n.parse().ok()?;
    matches!(a, "call" | "func" | "calc" | "proc" | "do").then_some((a, n))
}
