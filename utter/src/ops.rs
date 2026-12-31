//! The abstract syntax: every construct of the language, independent of any human language.
//! A grammar file gives each of these a wording. Nothing here knows about words.

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum Class {
    Sent,
    Act,
    Cond,
    Expr,
    Type,
}

pub struct OpDef {
    pub name: &'static str,
    pub class: Class,
    pub slots: &'static str,
}

use Class::*;
macro_rules! ops { ($($c:ident $n:literal $s:literal;)*) => { pub const OPS: &[OpDef] = &[$(OpDef { name: $n, class: $c, slots: $s }),*]; } }

// Slot letters:
//  n constant  e expression  t tight expression  c condition  S actions  a one or more expressions
//  k kind (one)  K kind (many)  p property  f calculation  l something that can change  y kind of value
//  w new word  W new word with plural  i new inputs  u new variable  s text  h clock  # bare numeral
//  V C A new phrase for a value, a condition, an action
ops! {
    // The world
    Sent "title" "s"; Sent "seed" "n"; Sent "clock" "h"; Sent "city" "nn"; Sent "fog" "n"; Sent "fogdeep" "n";
    Sent "wet" "n"; Sent "bloom" "n"; Sent "exposure" "n"; Sent "water" "n"; Sent "clouds" "n"; Sent "ground" "e";
    Sent "groundcolor" "e"; Sent "fit" "n"; Sent "frametime" "n"; Sent "lens" "n"; Sent "camera" "ee"; Sent "sound" "e";
    // Things
    Sent "kind" "W"; Sent "prop" "kwe"; Sent "count" "nK"; Sent "reach" "kn"; Sent "shape" "ke"; Sent "color" "ke";
    Sent "glow" "ke"; Sent "rough" "ke"; Sent "metal" "ke"; Sent "shine" "ken";
    // Shared values
    Sent "global" "we"; Sent "globtext" "we"; Sent "globpos" "we"; Sent "globtruth" "we"; Sent "globlist" "we"; Sent "globtable" "we";
    // Calculations and procedures
    Sent "func" "wie"; Sent "calc" "wiS"; Sent "valueis" "Ve"; Sent "value" "VS"; Sent "testis" "Cc"; Sent "test" "CS"; Sent "action" "AS";
    // Behaviour
    Sent "begin" "S"; Sent "start" "kS"; Sent "each" "kS"; Sent "tick" "S"; Sent "check" "nc"; Sent "always" "c";
    Sent "use" "s"; Sent "usefile" "s"; Sent "allowread" ""; Sent "allowwrite" "";
    // Actions
    Act "set" "pe"; Act "add" "pe"; Act "sub" "pe"; Act "addps" "pe"; Act "move" "e"; Act "vanish" ""; Act "appear" "";
    Act "let" "ue"; Act "gset" "le"; Act "gadd" "le"; Act "gsub" "le";
    Act "if" "cS"; Act "ifelse" "cSS"; Act "while" "cS"; Act "repeat" "eS"; Act "foreach" "ueS"; Act "countup" "ueeS";
    Act "countstep" "ueeeS"; Act "countdown" "ueeS"; Act "stop" ""; Act "next" ""; Act "answer" "e"; Act "finish" "";
    Act "say" "e"; Act "append" "el"; Act "insert" "eel"; Act "remove" "el"; Act "drop" "el"; Act "empty" "l";
    Act "write" "ee"; Act "appendfile" "ee"; Act "halt" "e"; Act "quit" ""; Act "assert" "c";
    // Conditions
    Cond "gt" "ee"; Cond "lt" "ee"; Cond "ge" "ee"; Cond "le" "ee"; Cond "between" "eet"; Cond "eq" "ee"; Cond "ne" "ee";
    Cond "istrue" "e"; Cond "contains" "ee"; Cond "hasentry" "ee"; Cond "isempty" "e"; Cond "isnumber" "e"; Cond "moreinput" "";
    Cond "fileexists" "e"; Cond "near" "kn"; Cond "key" "s"; Cond "not" "c";
    // Values
    Expr "its" "p"; Expr "facing" ""; Expr "number" ""; Expr "pi" ""; Expr "time" ""; Expr "point" ""; Expr "normal" "";
    Expr "countnear" "Kn"; Expr "avgnear" "pKn"; Expr "nearest" "pkn"; Expr "distnear" "kn"; Expr "pushnear" "Kn";
    Expr "avgall" "pK"; Expr "sumall" "pK"; Expr "maxall" "pK"; Expr "minall" "pK"; Expr "countall" "K"; Expr "countif" "Kc"; Expr "first" "pk"; Expr "propof" "pke"; Expr "groundat" "t"; Expr "street" "t";
    Expr "x" "t"; Expr "y" "t"; Expr "z" "t"; Expr "sin" "t"; Expr "cos" "t"; Expr "exp" "t"; Expr "log" "t"; Expr "abs" "t"; Expr "sqrt" "t";
    Expr "floor" "t"; Expr "frac" "t"; Expr "len" "t"; Expr "dir" "t"; Expr "min" "et"; Expr "max" "et"; Expr "dist" "et"; Expr "mix" "eet";
    Expr "bitand" "et"; Expr "bitor" "et"; Expr "bitxor" "et";
    Expr "noise" "t"; Expr "rough_noise" "t"; Expr "random" "et"; Expr "pick" "et"; Expr "choose" "ce0"; Expr "angle" "t"; Expr "neg" "t";
    Expr "ball" "t"; Expr "box" "t"; Expr "cylinder" "tt"; Expr "blend" "eet"; Expr "call" "fa";
    Expr "whether" "c"; Expr "yes" ""; Expr "no" "";
    // Texts, lists and tables
    Expr "newline" ""; Expr "char" "et"; Expr "part" "eee"; Expr "place" "ee"; Expr "upper" "t"; Expr "lower" "t"; Expr "trim" "t";
    Expr "replace" "eee"; Expr "split" "ee"; Expr "glue" "ee"; Expr "tonum" "t"; Expr "fixed" "ee"; Expr "astext" "t"; Expr "code" "t";
    Expr "fromcode" "t"; Expr "list" "a"; Expr "nolist" "y"; Expr "notable" "yy"; Expr "item" "ee"; Expr "last" "t"; Expr "entry" "ee";
    Expr "entryor" "eee"; Expr "keys" "t"; Expr "sorted" "t"; Expr "reversed" "t";
    Expr "input" ""; Expr "file" "t"; Expr "args" ""; Expr "stopwatch" "";
    Expr "m" "#"; Expr "km" "#"; Expr "cm" "#"; Expr "sec" "#"; Expr "minute" "#"; Expr "ms" "#"; Expr "deg" "#"; Expr "kmh" "#"; Expr "pct" "#"; Expr "mb" "#";
    // Kinds of values, for lists that begin empty
    Type "t_number" ""; Type "t_text" ""; Type "t_position" ""; Type "t_truth" ""; Type "t_list" "y"; Type "t_table" "yy";
}

/// Binary operators: name and binding strength (higher binds tighter). All associate to the left.
pub const INFIX: &[(&str, u8)] = &[
    ("followed", 0),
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
    ("turned", 4),
    ("scaled", 4),
    ("repeated", 4),
    ("mirrored", 4),
    ("warped", 4),
];
pub const TIGHT: u8 = 5;
/// The one value whose last part is a whole calculation; inside another calculation it stands in parentheses.
pub const WIDE: &str = "choose";
pub const PROPS: &[&str] = &["position", "velocity", "heading", "size"];
pub const MSGS: &[&str] = &["stuck", "expected", "ambiguous", "reading", "unknown_word", "yes", "no"];

pub fn def(name: &str) -> Option<&'static OpDef> {
    OPS.iter().find(|o| o.name == name)
}
/// Does this end with actions, so that everything up to the end of the sentence belongs to it?
pub fn holds_actions(op: &str) -> bool {
    def(op).is_some_and(|d| d.slots.ends_with('S'))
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
/// Which part of a sentence is the name it introduces.
pub fn introduced(op: &str) -> Option<usize> {
    match op {
        "kind" => Some(0),
        "prop" => Some(1),
        _ if op.starts_with("glob") || is_unit(op) => Some(0),
        _ => None,
    }
}
/// Sentences that introduce a calculation or procedure.
pub fn is_unit(op: &str) -> bool {
    matches!(op, "func" | "calc" | "valueis" | "value" | "testis" | "test" | "action")
}
