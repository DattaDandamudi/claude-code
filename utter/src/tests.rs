//! Tests of the language itself. Tests of built programs are in tests/.
use crate::{langs, ops::*, program::*, syntax::*};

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

/// Any tree the grammar allows, with no regard for whether it makes a sensible game.
fn grow(d: &mut Dice, ty: char, deep: usize, params: usize) -> N {
    let class = |d: &mut Dice, c: Class, deep: usize, params: usize| -> N {
        let o: Vec<_> = OPS
            .iter()
            .filter(|o| {
                o.class == c
                    && !(params > 0 && o.name.starts_with("call"))
                    && (deep > 0 || o.slots.chars().all(|s| !matches!(s, 'e' | 't' | 'c' | 'S')))
            })
            .collect();
        let o = o[d.below(o.len())];
        let mut k: Vec<N> = o.slots.chars().map(|s| grow(d, s, deep.saturating_sub(1), params)).collect();
        if o.name == "call1" {
            k[0] = Node::sym("func#", 0);
        }
        if o.name == "call2" {
            k[0] = Node::sym("func#", 1);
        }
        Node::new(o.name, k)
    };
    match ty {
        '#' => Node::num(NUMS[d.below(NUMS.len())]),
        'h' => Node::num((d.below(1440) as f64) / 60.0),
        's' => Node::text("text", ["W", "Harbor City", "One, two: three (four)", "a.b, c", "それ、を"][d.below(5)]),
        'k' | 'K' | 'W' => Node::sym("kind#", d.below(2)),
        'p' => Node::sym("prop#", d.below(PROPS.len() + 2)),
        'g' => Node::sym("glob#", d.below(2)),
        'f' => Node::sym("func#", 0),
        'n' => {
            let v = grow(d, '#', 0, 0);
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
            let n = 1 + d.below(3);
            Node::new("seq", (0..n).map(|_| class(d, Class::Act, deep, params)).collect())
        }
        'c' => match if deep > 0 { d.below(4) } else { 9 } {
            0 => Node::new("and", vec![grow(d, 'c', deep - 1, params), grow(d, 'c', deep - 1, params)]),
            1 => Node::new("or", vec![grow(d, 'c', deep - 1, params), grow(d, 'c', deep - 1, params)]),
            _ => class(d, Class::Cond, deep, params),
        },
        _ => match if deep > 0 { d.below(8) } else { 7 } {
            0 | 1 => {
                let o = INFIX[d.below(INFIX.len())].0;
                Node::new(o, vec![grow(d, 'e', deep - 1, params), grow(d, 'e', deep - 1, params)])
            }
            2 => Node::new("vec", (0..3).map(|_| grow(d, 'e', deep - 1, params)).collect()),
            7 => match d.below(4) {
                0 => grow(d, 'n', 0, 0),
                1 if params > 0 => Node::sym("param#", d.below(params)),
                2 => Node::sym("glob#", d.below(2)),
                _ => Node::new("its", vec![grow(d, 'p', 0, 0)]),
            },
            _ => class(d, Class::Expr, deep, params),
        },
    }
}
/// `parse(print(tree)) = tree` for random programs, in every language. `write` proves each sentence as it
/// goes and fails if it cannot; the whole text is then read again from nothing.
macro_rules! survives { ($($c:ident)*) => { $(mod $c { #[test] fn any_program_survives() { super::survives(stringify!($c)); } })* } }
survives!(en es fr de pt hi ja zh);
fn survives(code: &str) {
    let ls = langs();
    let mut d = Dice(0x9e3779b97f4a7c15);
    let mut plain = 0;
    let mut total = 0;
    let mut used = std::collections::BTreeSet::new();
    for round in 0..400 {
        let mut p = Program::new();
        let en = &ls[0];
        p.read("A car is a kind of thing. A street light is a kind of thing. Each car has a speed that starts at 1. Each street light has a top speed that starts at 2. There is a number called flight height that starts at 60. There is a number called score that starts at 0.", en, 0, "pre").unwrap();
        let b1 = grow(&mut d, 'e', 3, 1);
        let b2 = grow(&mut d, 'e', 3, 2);
        let new = |t: &str| Node::text("new", t);
        for f in [
            Node::new("func1", vec![new("wave"), new("input"), b1]),
            Node::new("func2", vec![new("big wave"), new("left side"), new("amount"), b2]),
        ] {
            let n = p.declare(f, en).unwrap();
            p.sents.push(Sent { n, file: 0, line: 0 });
        }
        let sent: Vec<_> = OPS
            .iter()
            .filter(|o| o.class == Class::Sent && !matches!(o.name, "kind" | "prop" | "global" | "func1" | "func2"))
            .collect();
        for i in 0..12 {
            let o = sent[(round * 12 + i) % sent.len()];
            let n = Node::new(o.name, o.slots.chars().map(|s| grow(&mut d, s, 3, 0)).collect());
            p.sents.push(Sent { n, file: 0, line: 0 });
        }
        fn walk(n: &N, u: &mut std::collections::BTreeSet<&'static str>) {
            u.insert(n.op);
            for k in &n.kids {
                walk(k, u);
            }
        }
        for s in &p.sents {
            walk(&s.n, &mut used);
        }
        total += p.sents.len();
        for l in ls.iter().filter(|l| l.code == code) {
            let t = p.write(l, false).unwrap_or_else(|e| panic!("{} round {round}: {e}", l.code));
            let mut q = Program::new();
            q.read(&t, l, 0, "again").unwrap_or_else(|e| panic!("{}: {}", l.code, e.join("\n")));
            assert_eq!(p.hash(), q.hash(), "{} round {round}\n{t}", l.code);
            plain += p
                .sents
                .iter()
                .filter(|s| t.contains(&Writer { l, names: &p.names, parens: false, quoted: false }.sentence(&s.n)))
                .count();
            let t = p.write(l, true).unwrap();
            let mut q = Program::new();
            q.read(&t, l, 0, "explained").unwrap();
            assert_eq!(p.hash(), q.hash());
        }
    }
    let never: Vec<_> = OPS.iter().map(|o| o.name).chain(INFIX.iter().map(|o| o.0)).filter(|o| !used.contains(o)).collect();
    assert!(never.is_empty(), "constructs never exercised: {never:?}");
    println!("{code}: {plain} of {total} random sentences needed no extra parentheses");
}

fn read(l: &str, t: &str) -> Result<Program, String> {
    let ls = langs();
    let l = ls.iter().find(|x| x.code == l).unwrap();
    let mut p = Program::new();
    p.read(t, l, 0, "t").map_err(|e| e.join("\n"))?;
    Ok(p)
}
/// Compiles without writing a program; gives the notes for the author.
fn lower(t: &str) -> Result<Vec<String>, String> {
    let p = read("en", t)?;
    let (ls, files) = (langs(), ["t".to_string()]);
    let r = crate::lower::Low::new(&p, &files, &ls[0]).run(&|_| String::new());
    r.map(|r| r.warnings).map_err(|e| e.into_iter().map(|x| x.2).collect::<Vec<_>>().join("\n"))
}

/// Eight programs written by hand with natural names, one per language, are one program.
#[test]
fn hand_written_programs_agree() {
    let ls = langs();
    let h: Vec<_> = ["en", "es", "fr", "de", "pt", "hi", "ja", "zh"]
        .iter()
        .map(|c| {
            let f = format!("{}/examples/hello/{c}.utter", env!("CARGO_MANIFEST_DIR"));
            let t = std::fs::read_to_string(&f).unwrap();
            let base = Program::new();
            let l = crate::detect(&ls, &t, &base);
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
        ("The streets are 70 wet.", "0 to 100 percent"),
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
fn recursion_is_impossible() {
    assert!(read("en", "To find the loop of x, use the loop of x.").is_err());
}
#[test]
fn omissions_are_pointed_out() {
    let w = lower("A car is a kind of thing. The shape of a car is a ball of radius 1.").unwrap().join("\n");
    assert!(w.contains("car") && w.contains("camera"), "{w}");
}
