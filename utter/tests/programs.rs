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
                for (n, kind) in [(n, ""), (2 * n, "loops")] {
                    let range = [n * part / 4, n * (part + 1) / 4].map(|x| x.to_string());
                    let mut c = Command::new("python3");
                    let o = c.arg(script).arg(env!("CARGO_BIN_EXE_utter")).arg(&d).args(range).arg(kind).output().unwrap();
                    assert!(o.status.success(), "{}{}", say(&o.stdout), say(&o.stderr));
                }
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
        ("For each n from 1 to 3:\nSay n.", "begin further to the right"),
        ("When the program starts:\n    Say 1.\n    If 1 is 2:\n", "begin further to the right"),
        ("When the program starts:\n    Say 1.\n     Say 2.\n", "exactly below"),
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
/// The same mistakes, found while reading and while running, explained in the language of the program.
#[test]
fn mistakes_speak_every_language() {
    let d = dir("speak");
    let reading = "To find the half of x: say x. When the program starts: say the half of 1.";
    let running = "When the program starts: let xs be a list of 1, 2 and 3, then say item 4 of xs.";
    fs::write(d.join("reading.utter"), reading).unwrap();
    fs::write(d.join("running.utter"), running).unwrap();
    for (l, one, two) in [
        ("es", "este cálculo nunca da una respuesta («la respuesta es …»)", "no hay elemento 4; los elementos van del 1 al 3"),
        (
            "fr",
            "ce calcul ne donne jamais de réponse (« la réponse est … »)",
            "il n'y a pas d'élément 4 ; les éléments vont de 1 à 3",
        ),
        (
            "de",
            "diese Berechnung gibt nie eine Antwort („die Antwort ist …“)",
            "es gibt kein Element 4; die Elemente haben die Nummern 1 bis 3",
        ),
        ("pt", "este cálculo nunca dá uma resposta (\"a resposta é …\")", "não há item 4; os itens vão de 1 a 3"),
        ("hi", "यह गणना कभी उत्तर नहीं देती (\"उत्तर … है\")", "तत्व 4 नहीं है; तत्व 1 से 3 तक हैं"),
        ("ja", "この計算は答えを出しません（「答えは…です」）", "4番目はありません。番号は1から3までです"),
        ("zh", "这个计算从不给出答案（“答案是…”）", "没有第4项；各项编号为1到3"),
    ] {
        for (from, want) in [("reading", one), ("running", two)] {
            let o = utter(&["translate", d.join(format!("{from}.utter")).to_str().unwrap(), "--to", l]);
            let name = format!("{from}_{l}");
            fs::write(d.join(format!("{name}.utter")), o.stdout).unwrap();
            let e = match build(&d, &name, &[]) {
                Err(e) => e,
                Ok(exe) => say(&run(&d, &exe, &[], b"").stderr),
            };
            assert!(e.contains(want), "{l}\nwanted: {want}\ngot: {e}");
        }
    }
}
#[test]
fn small_calculations() {
    golden("calls", &[], 0);
    golden("handing", &[], 0);
}
#[test]
fn loose_actions() {
    golden("loose", &[], 0);
}
/// Every program here, laid out badly and then evenly again, keeps its meaning, and once is enough.
#[test]
fn layout() {
    let d = dir("layout");
    let root = Path::new(env!("CARGO_MANIFEST_DIR"));
    fs::copy(root.join("tests/programs/data.json"), d.join("data.json")).unwrap();
    let mut n = 0;
    for from in ["examples", "examples/hello", "tests/programs", "bench/general"] {
        for f in fs::read_dir(root.join(from)).unwrap().map(|f| f.unwrap().path()) {
            if f.extension().is_none_or(|e| e != "utter") {
                continue;
            }
            let mine = d.join(format!("{}_{}", from.replace('/', "_"), f.file_name().unwrap().to_str().unwrap()));
            let text = fs::read_to_string(&f).unwrap();
            // Deeper lines, more empty lines and spaces after each line; long notes and texts are left as they are.
            let bad = |l: &str| format!("{}{l}  \n", " ".repeat(l.len() - l.trim_start().len()));
            let simple = !text.contains("\n[") && !text.contains("\\\n");
            let bad: String = text.lines().map(|l| if simple { bad(l) } else { format!("{l}\n") }).collect();
            fs::write(&mine, bad + "\n\n\n").unwrap();
            let mine = mine.to_str().unwrap();
            let hash = || say(&utter(&["check", mine]).stdout);
            let before = hash();
            if before.is_empty() {
                continue; // it uses other files
            }
            let o = utter(&["format", mine]);
            assert!(o.status.success(), "{mine}: {}", say(&o.stderr));
            assert_eq!(before, hash(), "{mine}");
            let o = utter(&["format", mine, "--check"]);
            assert!(o.status.success() && o.stdout.is_empty(), "{mine} is still uneven");
            let ours = utter(&["format", f.to_str().unwrap(), "--check"]);
            assert!(ours.status.success(), "{} is not laid out evenly", f.display());
            n += 1;
        }
    }
    assert!(n >= 40, "{n}");
}
#[test]
fn beginnings_in_every_language() {
    let d = dir("new");
    for (l, ..) in LANGS {
        for game in [false, true] {
            let name = format!("{}{l}", if game { "game_" } else { "program_" });
            fs::remove_dir_all(d.join(&name)).ok();
            let p = d.join(&name);
            let mut a = vec!["new", p.to_str().unwrap(), "--to", l];
            a.extend(game.then_some("--game"));
            assert!(utter(&a).status.success());
            assert!(!utter(&a).status.success(), "an existing folder is left alone");
            let exe = build(&p, &name, &[]).unwrap();
            let o = run(&d, &exe, if game { &["--test"] } else { &[] }, b"");
            let want = if game { "0 of 1 checks failed" } else { "5 × 5 = 25" };
            assert!(o.status.success() && say(&o.stdout).contains(want), "{name}: {}{}", say(&o.stdout), say(&o.stderr));
        }
    }
}
#[test]
fn an_editor() {
    if Command::new("python3").arg("--version").output().is_err() {
        return;
    }
    let script = Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/editor.py");
    let o = Command::new("python3").arg(script).arg(UTTER).arg(dir("editor")).output().unwrap();
    assert!(o.status.success(), "{}{}", say(&o.stdout), say(&o.stderr));
}
/// Every program in the guide and in the reference of the libraries is run, every mistake is made, and every list of
/// phrases is compared. `UTTER_KEEP=1` writes what came out into the documents.
#[test]
fn the_documents_are_true() {
    let docs = Path::new(env!("CARGO_MANIFEST_DIR")).join("docs");
    for name in ["GUIDE.md", "LIBRARIES.md", "../README.md"] {
        let text = fs::read_to_string(docs.join(name)).unwrap();
        // Text outside and inside of fences, in turns; a block begins with its kind.
        let mut parts: Vec<String> = text.split("```").map(String::from).collect();
        let jobs: Vec<usize> = (1..parts.len()).step_by(2).collect();
        let results: Vec<Option<(usize, String)>> = std::thread::scope(|s| {
            let all: Vec<_> = (0..4)
                .map(|k| {
                    let (jobs, parts) = (&jobs, &parts);
                    let mine = jobs.iter().filter(move |i| *i / 2 % 4 == k);
                    s.spawn(move || mine.map(|i| document_block(name, parts, *i)).collect::<Vec<_>>())
                })
                .collect();
            all.into_iter().flat_map(|t| t.join().unwrap()).collect()
        });
        for (i, new) in results.into_iter().flatten() {
            if std::env::var("UTTER_KEEP").is_ok() {
                parts[i] = new;
            } else {
                assert_eq!(parts[i], new, "{name}: the block after{}", parts[i - 1]);
            }
        }
        if std::env::var("UTTER_KEEP").is_ok() {
            fs::write(docs.join(name), parts.join("```")).unwrap();
        }
    }
}
/// What the block that follows, or this list of phrases, should contain.
fn document_block(name: &str, parts: &[String], i: usize) -> Option<(usize, String)> {
    let (kind, code) = parts[i].split_once('\n').unwrap();
    let d = dir(&format!("{}_{i}", name.trim_start_matches("../")));
    let file = d.join("program.utter");
    fs::write(&file, code).unwrap();
    let shown = |t: String| (parts.get(i + 2)?.starts_with("text\n")).then(|| (i + 2, format!("text\n{}\n", t.trim_end())));
    match kind {
        "utter" => {
            let exe = build(&d, "program", &[]).unwrap_or_else(|e| panic!("{name}: {e}"));
            let game = code.contains("is a kind of thing");
            let args: &[&str] = if game { &["--test"] } else { &["first", "second"] };
            let o = run(&d, &exe, if code.contains("The sound is") && !game { &[] } else { args }, b"12\nabc\n30\n");
            assert!(o.status.success(), "{name}: {code}{}", say(&o.stderr));
            shown(say(&o.stdout))
        }
        "mistake" => {
            let o = utter(&["check", file.to_str().unwrap()]);
            assert!(!o.status.success(), "{name}: this should be a mistake: {code}");
            shown(say(&o.stderr).replace(file.to_str().unwrap(), "program.utter"))
        }
        "phrases" => {
            let title = parts[..i].iter().rev().find_map(|p| p.rsplit_once("\n## ")).unwrap().1;
            let library = title.split('\n').next().unwrap();
            let o = say(&utter(&["libraries", library]).stdout);
            let list: Vec<&str> = o.trim_end().lines().skip(2).map(|l| l.trim_start()).collect();
            Some((i, format!("phrases\n{}\n", list.join("\n"))))
        }
        _ => None,
    }
}
