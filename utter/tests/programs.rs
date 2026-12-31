//! Programs without pictures: what they print, in every language, and what is said about mistakes.
use std::{
    fs,
    io::Write,
    path::{Path, PathBuf},
    process::{Command, Output, Stdio},
};
const UTTER: &str = env!("CARGO_BIN_EXE_utter");
const LANGS: [(&str, &str, &str); 8] = [
    ("en", "yes", "no"),
    ("es", "sí", "no"),
    ("fr", "oui", "non"),
    ("de", "ja", "nein"),
    ("pt", "sim", "não"),
    ("hi", "हाँ", "ना"),
    ("ja", "はい", "いいえ"),
    ("zh", "真", "假"),
];
fn dir(name: &str) -> PathBuf {
    let d = Path::new(env!("CARGO_TARGET_TMPDIR")).join("programs").join(name);
    fs::create_dir_all(&d).unwrap();
    d
}
fn utter(a: &[&str]) -> Output {
    Command::new(UTTER).args(a).output().unwrap()
}
fn say(b: &[u8]) -> String {
    String::from_utf8_lossy(b).into()
}
fn build(d: &Path, name: &str, more: &[&str]) -> Result<PathBuf, String> {
    let (src, exe) = (d.join(format!("{name}.utter")), d.join(name));
    let mut a = vec!["build", src.to_str().unwrap(), "-o", exe.to_str().unwrap()];
    a.extend(more);
    let o = utter(&a);
    if o.status.success() {
        Ok(exe)
    } else {
        Err(say(&o.stderr))
    }
}
fn run(d: &Path, exe: &Path, args: &[&str], input: &[u8]) -> Output {
    let mut c = Command::new(exe);
    c.current_dir(d).args(args).stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::piped());
    let mut c = c.spawn().unwrap();
    // A program that does not read its input may already have closed it.
    let _ = c.stdin.take().unwrap().write_all(input);
    c.wait_with_output().unwrap()
}
/// Runs `tests/programs/NAME.utter`, then its translation to each language, and compares with `NAME.out`.
/// `UTTER_KEEP=1` writes a new `.out`.
fn golden(name: &str, args: &[&str], code: i32) {
    let here = Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/programs");
    let input = fs::read(here.join(format!("{name}.in"))).unwrap_or_default();
    let src = here.join(format!("{name}.utter"));
    std::thread::scope(|s| {
        for (l, yes, no) in LANGS {
            let (src, here, input) = (&src, &here, &input);
            s.spawn(move || {
                let d = dir(&format!("{name}_{l}"));
                let t = utter(&["translate", src.to_str().unwrap(), "--to", l]);
                assert!(t.status.success(), "{l}: {}", say(&t.stderr));
                fs::write(d.join("p.utter"), t.stdout).unwrap();
                let _ = fs::copy(here.join("data.json"), d.join("data.json"));
                let exe = build(&d, "p", &[]).unwrap_or_else(|e| panic!("{l}: {e}"));
                let o = run(&d, &exe, args, input);
                assert_eq!(o.status.code(), Some(code), "{l}: {}", say(&o.stderr));
                let words = |w: &str| {
                    if w == yes {
                        "yes"
                    } else if w == no {
                        "no"
                    } else {
                        w
                    }
                    .to_string()
                };
                let got: String = say(&o.stdout).lines().map(|w| words(w) + "\n").collect();
                let out = here.join(format!("{name}.out"));
                if l == "en" && std::env::var("UTTER_KEEP").is_ok() {
                    fs::write(&out, &got).unwrap();
                }
                if l == "en" || std::env::var("UTTER_KEEP").is_err() {
                    assert_eq!(got, fs::read_to_string(&out).unwrap(), "{l}");
                }
            });
        }
    });
}
#[test]
fn loops_tests_and_lists() {
    golden("primes", &[], 0);
}
#[test]
fn every_kind_of_value() {
    golden("values", &[], 0);
}
#[test]
fn files_input_and_words() {
    golden("files", &["a", "b c"], 1);
}
/// Lists and texts that exist only within one sentence.
#[test]
fn temporary_lists() {
    golden("temporaries", &[], 0);
    golden("lasting", &[], 0);
}
/// Random programs written twice, in Utter and in Python, print the same. `UTTER_COMPARE=5000` tries more.
#[test]
fn random_programs_agree_with_python() {
    if Command::new("python3").arg("--version").output().is_err() {
        return eprintln!("skipped: there is no python3 here");
    }
    let n: usize = std::env::var("UTTER_COMPARE").ok().and_then(|n| n.parse().ok()).unwrap_or(160);
    let script = Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/compare.py");
    std::thread::scope(|s| {
        for part in 0..4 {
            let script = &script;
            s.spawn(move || {
                let d = dir(&format!("compare{part}"));
                let range = [n * part / 4, n * (part + 1) / 4].map(|x| x.to_string());
                let o = Command::new("python3").arg(script).arg(env!("CARGO_BIN_EXE_utter")).arg(&d).args(range).output();
                let o = o.unwrap();
                assert!(o.status.success(), "{}{}", say(&o.stdout), say(&o.stderr));
            });
        }
    });
}
/// The expected results come from Python: math, statistics, numpy, datetime, hashlib, zlib, base64, csv and json.
#[test]
fn libraries() {
    for names in [
        ["mathematics", "statistics", "lists", "texts", "chance"],
        ["easing", "geometry", "colors", "patterns", "motion"],
        ["grids", "data", "dates", "codes", "matrices"],
    ] {
        std::thread::scope(|s| names.iter().for_each(|n| drop(s.spawn(move || golden(&format!("lib_{n}"), &[], 0)))));
    }
}
#[test]
fn sixteen_at_once() {
    let d = dir("ants");
    fs::copy(Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/programs/ants.utter"), d.join("ants.utter")).unwrap();
    for cpu in ["v3", "any"] {
        let o = run(&d, &build(&d, "ants", &["--cpu", cpu]).unwrap(), &["--test"], b"");
        let t = say(&o.stdout);
        // Checked against the same sums in Python.
        assert!(t.starts_with("111\n27\n216\n46469\n178\n0\n94\n-4\n") && o.status.success(), "{t}");
    }
}
/// `utter cpp` shows the compiled steps as C++ that a C++ compiler accepts.
#[test]
fn compiled_steps_can_be_read_as_cpp() {
    let d = dir("cpp");
    let mut jobs = vec![];
    for f in ["programs/values", "programs/ants", "programs/files", "../examples/harbor", "../examples/coast"] {
        let src = Path::new(env!("CARGO_MANIFEST_DIR")).join("tests").join(format!("{f}.utter"));
        let o = utter(&["cpp", src.to_str().unwrap()]);
        assert!(o.status.success(), "{f}: {}", say(&o.stderr));
        let out = d.join(f.replace('/', "_").replace("..", "") + ".cpp");
        fs::write(&out, o.stdout).unwrap();
        let a = ["-std=c++20", "-march=x86-64-v3", "-w", "-Wno-psabi", "-fsyntax-only"];
        jobs.push((f, Command::new("clang++").args(a).arg(out).stderr(Stdio::piped()).spawn().unwrap()));
    }
    for (f, j) in jobs {
        let o = j.wait_with_output().unwrap();
        assert!(o.status.success(), "{f}: {}", say(&o.stderr));
    }
}
/// A mistake found while the program is read: nothing is built and the message says what is wrong.
#[test]
fn mistakes_are_found_before_the_program_runs() {
    let d = dir("mistakes");
    for (i, (src, want)) in [
        ("When the program starts: say the lenght of 3.", "I do not understand"),
        ("When the program starts: say \"a\" plus 1.", "a number is needed here"),
        ("When the program starts: say \"a\", 1 and 2 in order.", "I do not understand"),
        (
            "There is a list called xs that starts as an empty list of numbers. When the program starts: add \"a\" to xs.",
            "cannot be added",
        ),
        ("When the program starts: let x be 1, then x becomes \"a\".", "a number"),
        ("When the program starts: say the text of the file \"x\".", "may read files"),
        ("When the program starts: write \"a\" to the file \"x\".", "may write files"),
        ("When the program starts: leave the loop.", "loop"),
        ("To find the half of x: say x. When the program starts: say the half of 1.", "answer"),
        ("When the program starts: say the first item of 3.", "I do not understand"),
        ("When the program starts: say its position.", "for each"),
        ("When the program starts: say x.", "I do not understand"),
    ]
    .iter()
    .enumerate()
    {
        let name = format!("m{i}");
        fs::write(d.join(format!("{name}.utter")), src).unwrap();
        let e = build(&d, &name, &[]).expect_err(src);
        assert!(e.contains(want), "{src}\nwanted: {want}\ngot: {e}");
    }
}
/// A mistake that only shows while running: the program stops, says where and why, and ends with 1.
#[test]
fn running_mistakes_stop_with_a_reason() {
    let d = dir("stops");
    for (i, (src, want)) in [
        ("Let xs be a list of 1, 2 and 3. Say item 4 of xs.", "there is no item 4; the items are numbered 1 to 3"),
        ("Let xs be a list of 1, 2 and 3. Say item 0 of xs.", "there is no item 0"),
        ("Let xs be an empty list of texts. Say the last item of xs.", "empty"),
        ("Let t be an empty table of texts to numbers. Say the entry for \"a\" in t.", "a"),
        ("Say the number written in \"twelve\".", "twelve"),
        ("Make sure that 1 is greater than 2.", "1 is greater than 2"),
        ("Stop the program because \"of the rain\".", "of the rain"),
        ("For each i from 1 to 10 in steps of 0: say i.", "step"),
        ("Say the forever of 1.", "too many times"),
    ]
    .iter()
    .enumerate()
    {
        let name = format!("s{i}");
        let body = src.replace(". ", ".\n    ");
        let t = format!("To find the forever of x:\n    If x is 0, the answer is 1.\n    The answer is 1 plus the forever of (x plus 1).\nWhen the program starts:\n    {body}\n");
        fs::write(d.join(format!("{name}.utter")), &t).unwrap();
        let exe = build(&d, &name, &[]).unwrap_or_else(|e| panic!("{src}: {e}"));
        let o = run(&d, &exe, &[], b"");
        let e = say(&o.stderr);
        assert_eq!(o.status.code(), Some(1), "{src}: {e}");
        assert!(e.contains(want) && e.contains(".utter:"), "{src}\nwanted: {want}\ngot: {e}");
    }
}
