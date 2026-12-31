//! Tests of the language itself. Tests of built programs are in tests/.
use crate::{ops::*, program::*, syntax::*};

struct Dice(u64);
impl Dice {
    fn next(&mut self) -> u64 {
        self.0 ^= self.0 << 13;
        self.0 ^= self.0 >> 7;
        self.0 ^= self.0 << 17;
        self.0
    }
    fn below(&mut self, n: usize) -> usize {
        (self.next() >> 20) as usize % n
    }
}
const NUMS: &[f64] = &[0.0, 1.0, 2.0, 0.5, 14.0, 0.02, 1200.0, 1200300.0, 3.25, 100.0, 0.001];

/// Any tree the grammar allows, with no regard for whether it makes a sensible program. `scope` holds the
/// names known at this place.
fn grow(d: &mut Dice, ty: char, deep: usize, scope: &mut Vec<String>) -> N {
    let class = |d: &mut Dice, c: Class, deep: usize, scope: &mut Vec<String>| -> N {
        let nested = |s: char| matches!(s, 'e' | '0' | 't' | 'c' | 'S' | 'a');
        let o: Vec<_> = OPS.iter().filter(|o| o.class == c && (deep > 0 || !o.slots.chars().any(nested))).collect();
        let o = o[d.below(o.len())];
        node(d, o, deep, scope)
    };
    match ty {
        '#' => Node::num(NUMS[d.below(NUMS.len())]),
        'h' => Node::num((d.below(1440) as f64) / 60.0),
        's' => Node::text("text", ["W", "Harbor City", "One, two: three (four)", "a.b, c", "それ、を"][d.below(5)]),
        'k' | 'K' | 'W' => Node::sym("kind#", d.below(2)),
        'p' => Node::sym("prop#", d.below(PROPS.len() + 2)),
        'f' => Node::sym("func#", 0),
        'y' if deep > 0 => class(d, Class::Type, deep, scope),
        'y' => Node::new(["t_number", "t_text"][d.below(2)], vec![]),
        'l' => match if deep > 0 { d.below(6) } else { d.below(2) } {
            0 if !scope.is_empty() => Node::sym("param#", d.below(scope.len())),
            2 => Node::new("item", vec![grow(d, 'e', deep - 1, scope), grow(d, 'l', deep - 1, scope)]),
            3 => Node::new("entry", vec![grow(d, 'e', deep - 1, scope), grow(d, 'l', deep - 1, scope)]),
            4 => Node::new("last", vec![grow(d, 'l', deep - 1, scope)]),
            5 => Node::new("propof", vec![grow(d, 'p', 0, scope), grow(d, 'k', 0, scope), grow(d, 'e', deep - 1, scope)]),
            _ => Node::sym("glob#", d.below(2)),
        },
        'n' => {
            let v = grow(d, '#', 0, scope);
            let v = if d.below(3) == 0 {
                v
            } else {
                let u: Vec<_> = OPS.iter().filter(|o| unit(o.name).is_some()).collect();
                Node::new(u[d.below(u.len())].name, vec![v])
            };
            if d.below(5) == 0 {
                Node::new("neg", vec![v])
            } else {
                v
            }
        }
        'S' => {
            let known = scope.len();
            let mut v = vec![];
            for _ in 0..1 + d.below(3) {
                let a = match d.below(12) {
                    0 => Node::new(
                        "do",
                        vec![Node::sym("func#", 4), grow(d, 'e', deep.min(1), scope), grow(d, 'e', deep.min(1), scope)],
                    ),
                    // names that end with a list in parentheses
                    1 if deep > 0 => {
                        let n = scope.len();
                        let first = node(d, def("let").unwrap(), deep, scope);
                        scope.push(first.kids[0].text.clone());
                        let second = class(d, Class::Act, deep - 1, scope);
                        scope.truncate(n);
                        Node::new("seq", vec![first, second])
                    }
                    _ => class(d, Class::Act, deep, scope),
                };
                if a.op == "let" {
                    scope.push(a.kids[0].text.clone());
                }
                v.push(a);
            }
            scope.truncate(known);
            Node::new("seq", v)
        }
        'c' => match if deep > 0 { d.below(5) } else { 9 } {
            0 => Node::new("and", vec![grow(d, 'c', deep - 1, scope), grow(d, 'c', deep - 1, scope)]),
            1 => Node::new("or", vec![grow(d, 'c', deep - 1, scope), grow(d, 'c', deep - 1, scope)]),
            2 => Node::new("istrue", vec![Node::new("call", vec![Node::sym("func#", 3), grow(d, 'e', deep - 1, scope)])]),
            _ => class(d, Class::Cond, deep, scope),
        },
        _ => match if deep > 0 { d.below(9) } else { 7 } {
            0 | 1 => {
                let o = INFIX[d.below(INFIX.len())].0;
                Node::new(o, vec![grow(d, 'e', deep - 1, scope), grow(d, 'e', deep - 1, scope)])
            }
            2 => Node::new("vec", (0..3).map(|_| grow(d, 'e', deep - 1, scope)).collect()),
            3 => Node::new("call", vec![Node::sym("func#", 2), grow(d, 'e', deep - 1, scope), grow(d, 'e', deep - 1, scope)]),
            7 => match d.below(5) {
                0 => grow(d, 'n', 0, scope),
                1 if !scope.is_empty() => Node::sym("param#", d.below(scope.len())),
                2 => Node::sym("glob#", d.below(2)),
                3 => Node::text(
                    "text",
                    ["", "one", " two, and three. ", "a \"quoted\" word", "speed", "score", "x: (y)"][d.below(7)],
                ),
                _ => Node::new("its", vec![grow(d, 'p', 0, scope)]),
            },
            _ => class(d, Class::Expr, deep, scope),
        },
    }
}
fn node(d: &mut Dice, o: &'static OpDef, deep: usize, scope: &mut Vec<String>) -> N {
    let less = deep.saturating_sub(1);
    let known = scope.len();
    let mut k: Vec<N> = vec![];
    let mut name = None;
    for s in o.slots.chars() {
        match s {
            'u' => {
                let mut t = ["i", "old amount", "left", "Wert"][d.below(4)].to_string();
                while scope.contains(&t) {
                    t += "x";
                }
                name = Some(t.clone());
                k.push(Node::text("new", &t));
            }
            'a' => {
                let n = 1 + d.below(if o.name == "call" { 2 } else { 4 });
                if o.name == "call" {
                    k[0] = Node::sym("func#", n - 1);
                }
                k.extend((0..n).map(|_| grow(d, 'e', less, scope)));
            }
            'S' => {
                scope.extend(name.clone());
                k.push(grow(d, s, less, scope));
                scope.truncate(known);
            }
            _ => k.push(grow(d, s, less, scope)),
        }
    }
    Node::new(o.name, k)
}
const WORLD: &str = "A car is a kind of thing. A street light is a kind of thing. Each car has a speed that starts at 1.
Each street light has a top speed that starts at 2. There is a number called flight height that starts at 60.
There is a number called score that starts at 0.";
/// `parse(print(tree)) = tree` for random programs, in every language. `write` proves each sentence as it
/// goes and fails if it cannot; the whole text is then read again from nothing.
macro_rules! survives { ($($c:ident)*) => { $(mod $c { #[test] fn any_program_survives() { super::survives(stringify!($c)); } })* } }
survives!(en es fr de pt hi ja zh);
/// `UTTER_ROUNDS=3000 cargo test --release` looks harder.
fn rounds() -> usize {
    std::env::var("UTTER_ROUNDS").ok().and_then(|r| r.parse().ok()).unwrap_or(300)
}
fn survives(code: &str) {
    let mut d = Dice(0x9e3779b97f4a7c15);
    let mut used = std::collections::BTreeSet::new();
    let l = crate::language(code).unwrap();
    let (mut plain, mut total) = (0, 0);
    for round in 0..rounds() {
        let mut p = read("en", WORLD).unwrap();
        let new = |t: &str| Node::text("new", t);
        let phrase = |t: &str, inputs: &[&str]| {
            std::rc::Rc::new(Node { op: "phrase", kids: inputs.iter().map(|i| new(i)).collect(), num: 0.0, text: t.into() })
        };
        let mut body = |ty, names: &[&str]| grow(&mut d, ty, 3, &mut names.iter().map(|s| s.to_string()).collect());
        let (one, two) = (["input"], ["left side", "amount"]);
        let long = round % 2 == 1;
        let units = [
            Node::new(["func", "calc"][long as usize], vec![new("wave"), new("input"), body(['e', 'S'][long as usize], &one)]),
            Node::new("func", vec![new("big wave"), new("left side"), new("amount"), body('e', &two)]),
            Node::new(
                ["value", "valueis"][long as usize],
                vec![phrase("the way from (left side) to (amount)", &two), body(['S', 'e'][long as usize], &two)],
            ),
            Node::new(
                ["testis", "test"][long as usize],
                vec![phrase("(input) is rather big", &one), body(['c', 'S'][long as usize], &one)],
            ),
            Node::new("action", vec![phrase("shake (left side) by (amount)", &two), body('S', &two)]),
        ];
        let en = crate::language("en").unwrap();
        let names: Vec<N> = units.iter().map(|u| p.declare(u, en).unwrap()).collect();
        for (u, s) in units.iter().zip(names) {
            let mut k = u.kids.clone();
            k[0] = s;
            p.sents.push(Sent { n: u.with(k), file: 0, line: 0, lib: false });
        }
        let sent: Vec<_> = OPS.iter().filter(|o| o.class == Class::Sent && introduced(o.name).is_none()).collect();
        for i in 0..12 {
            let n = node(&mut d, sent[(round * 12 + i) % sent.len()], 4, &mut vec![]);
            p.sents.push(Sent { n, file: 0, line: 0, lib: false });
        }
        let g = OPS.iter().filter(|o| o.name.starts_with("glob")).nth(round % 6).unwrap();
        let n = Node::new(g.name, vec![new("late"), grow(&mut d, 'e', 2, &mut vec![])]);
        let k = vec![p.declare(&n, en).unwrap(), n.kids[1].clone()];
        p.sents.push(Sent { n: n.with(k), file: 0, line: 0, lib: false });
        fn walk(n: &N, u: &mut std::collections::BTreeSet<&'static str>) {
            u.insert(n.op);
            n.kids.iter().for_each(|k| walk(k, u));
        }
        p.sents.iter().for_each(|s| walk(&s.n, &mut used));
        total += p.sents.len();
        for parens in [false, true] {
            let t = p.write(l, parens).unwrap_or_else(|e| panic!("{code} round {round}: {e}"));
            let q = read(code, &t).unwrap_or_else(|e| panic!("{code} round {round}: {e}\n{t}"));
            assert_eq!(p.hash(), q.hash(), "{code} round {round}\n{t}");
            if !parens {
                let w = Writer { l, names: &p.names, parens: false, quoted: false, blocks: true };
                plain += p.sents.iter().filter(|s| t.contains(&w.sentence(&s.n))).count();
            }
        }
    }
    let never: Vec<_> = OPS.iter().map(|o| o.name).chain(INFIX.iter().map(|o| o.0)).filter(|o| !used.contains(o)).collect();
    assert!(never.is_empty(), "constructs never exercised: {never:?}");
    println!("{code}: {plain} of {total} random sentences needed no extra parentheses");
}

fn read(code: &str, t: &str) -> Result<Program, String> {
    let mut p = Program::new();
    let lang = crate::language(code).unwrap();
    p.read(&[Input { name: "t".into(), text: t.into(), lang, wording: None }], 0).map_err(|e| listed(&e))?;
    Ok(p)
}
/// Every library phrase has a wording in every language, and so has every library's name.
#[test]
fn libraries_speak_every_language() {
    for name in crate::library::names() {
        let l = crate::library::find(name).unwrap();
        let lang = crate::language("en").unwrap();
        let mut files = vec![Input { name: name.into(), text: l.text.into(), lang, wording: Some(l.wording) }];
        for (_, other, _) in Program::uses(l.text, lang) {
            let o = crate::library::find(&other).unwrap();
            files.insert(0, Input { name: other, text: o.text.into(), lang, wording: Some(o.wording) });
        }
        let mut p = Program::new();
        p.read(&files, 0).unwrap_or_else(|e| panic!("{}", listed(&e)));
        for f in &p.names.funcs {
            let crate::syntax::Func::Phrase(_, v) = f else { panic!("{name}: only phrases can be translated") };
            for l in crate::all() {
                assert!(v.iter().any(|w| w.lang == l.code), "{name}: \"{}\" has no wording in {}", v[0].text, l.code);
            }
        }
        for l in crate::all() {
            let title = crate::library::find(name).unwrap().title(&l.code);
            assert_eq!(crate::library::find(title).map(|x| x.name), Some(name), "{title}");
        }
    }
}
/// Compiles without writing a program; gives the notes for the author.
fn lower(t: &str) -> Result<Vec<String>, String> {
    let p = read("en", t)?;
    let files = ["t".to_string()];
    let r = crate::lower::Low::new(&p, &files, crate::language("en").unwrap()).run(&|_| String::new());
    let en = crate::language("en").unwrap();
    r.map(|r| r.warnings.iter().map(|w| w.to(en)).collect())
        .map_err(|e| e.into_iter().map(|x| x.2.to(en)).collect::<Vec<_>>().join("\n"))
}

/// Eight programs written by hand with natural names, one per language, are one program.
#[test]
fn hand_written_programs_agree() {
    let h: Vec<_> = ["en", "es", "fr", "de", "pt", "hi", "ja", "zh"]
        .iter()
        .map(|c| {
            let f = format!("{}/examples/hello/{c}.utter", env!("CARGO_MANIFEST_DIR"));
            let t = std::fs::read_to_string(&f).unwrap();
            let l = crate::files::detect(&t);
            assert_eq!(l.code, *c, "language detection of {f}");
            let p = read(c, &t).unwrap_or_else(|e| panic!("{c}: {e}"));
            (c, p.hash())
        })
        .collect();
    assert!(h.iter().all(|x| x.1 == h[0].1), "{h:x?}");
}
#[test]
fn ambiguity_is_an_error_not_a_guess() {
    let e = read("en", "There is a number called a that starts at 1. There is a number called b that starts at 1. There is a number called c that starts at 1. Every tick: if a is greater than 1 and it is not true that b is greater than 1 and c is greater than 1, a becomes 0.").err().unwrap();
    assert!(e.contains("more than one meaning") && e.matches("•").count() == 2, "{e}");
}
#[test]
fn numbers_that_differ_by_country() {
    assert!(read("es", "La semilla es 1.000.").is_err());
    assert_eq!(read("es", "La semilla es 1,5.").unwrap().hash(), read("en", "The seed is 1.5.").unwrap().hash());
    assert_eq!(read("en", "The seed is 1,000.").unwrap().hash(), read("es", "La semilla es 1000.").unwrap().hash());
    assert_eq!(read("hi", "बीज १,००,००० है।").unwrap().hash(), read("en", "The seed is 100,000.").unwrap().hash());
    assert_eq!(
        read("ja", "カメラは(1、200、300)にあり、(0、0、0)を見ています。").unwrap().hash(),
        read("en", "The camera is at (1, 200, 300) and looks at (0, 0, 0).").unwrap().hash()
    );
}
#[test]
fn hidden_direction_marks_are_refused() {
    for c in ['\u{202e}', '\u{2066}', '\u{200f}'] {
        assert!(read("en", &format!("The seed{c} is 7.")).err().unwrap().contains("hidden"));
    }
}
#[test]
fn contractions_and_inflection() {
    let a = read("es", "Coche/coches es un tipo de cosa. El color del coche es (1; 0; 0).").unwrap().hash();
    assert_eq!(a, read("es", "Coche/coches es un tipo de cosa. El color de cada coche es (1; 0; 0).").unwrap().hash());
    assert_eq!(
        a,
        read("fr", "Une voiture/voitures est un type de chose. La couleur de la voiture est (1 ; 0 ; 0).").unwrap().hash()
    );
}
#[test]
fn mistakes_are_explained() {
    let k = "A car is a kind of thing. There are 5 cars. ";
    let bad = |t: &str, w: &str| {
        let e = lower(&format!("{k}{t}")).err().unwrap_or_else(|| panic!("accepted: {t}"));
        assert!(e.contains(w), "{t}\n{e}");
    };
    bad("The seed is purple.", "⟦?⟧ purple");
    bad("Every tick, for each car: its position becomes 4.", "three parts");
    bad("Every tick, for each car: its fuel becomes 4.", "expected");
    bad("There is a number called score that starts at 0. Every tick, for each car: score becomes 4.", "only one could win");
    bad("A car is a kind of thing.", "already exists");
    bad("Every tick: score increases by 1.", "expected");
}
#[test]
fn numbers_must_make_sense() {
    for (t, w) in [
        ("There are 2.5 cars.", "whole number"),
        ("There are minus 5 cars.", "outside"),
        ("There are 4,000,000,000 cars.", "outside"),
        ("After 5 meters, it must be true that 1 is less than 2.", "a time is needed here, not a distance"),
        ("The camera sees 68.", "degrees"),
        ("The camera sees 200 degrees.", "1 to 170"),
        ("The streets are 70 wet.", "0 to 100%"),
        ("The streets are 70 percent wet.", ""),
        ("There is fog with a visibility of (5 divided by 0).", "⟦?⟧"),
        ("Every tick, for each car: if there is another car within 3 seconds, it disappears.", "a distance is needed"),
        ("The camera sees 1.2 kilometers.", "an angle is needed"),
    ] {
        let r = lower(&format!("A car is a kind of thing. {t}"));
        if w.is_empty() {
            assert!(r.is_ok());
        } else {
            let e = r.err().unwrap_or_else(|| panic!("accepted: {t}"));
            assert!(e.contains(w), "{t}\n{e}");
        }
    }
}
#[test]
fn recursion_needs_steps() {
    let bad = lower("To find the loop of x, use the loop of x. Every tick: say the loop of 1.").err().unwrap();
    assert!(bad.contains("steps"), "{bad}");
    let bad = lower("To find the loop of x: the answer is the loop of x. Every tick: say the loop of 1.").err().unwrap();
    assert!(bad.contains("simplest case first"), "{bad}");
}
#[test]
fn omissions_are_pointed_out() {
    let w = lower("A car is a kind of thing. The shape of a car is a ball of radius 1.").unwrap().join("\n");
    assert!(w.contains("car") && w.contains("camera"), "{w}");
}
