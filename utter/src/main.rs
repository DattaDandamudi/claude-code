//! The command line: reads the sources, compiles them, and writes or runs the program.
mod asm;
mod cdump;
#[cfg(test)]
mod fuzz;
mod ir;
mod library;
mod link;
mod lower;
mod ops;
mod program;
mod syntax;
#[cfg(test)]
mod tests;
mod x86;
use program::Program;
use std::os::unix::fs::PermissionsExt;
use std::path::{Path, PathBuf};
use std::process::{exit, Command};
use std::sync::OnceLock;
use std::{fs, time::Instant};
use syntax::*;

const GRAMMARS: &[&str] = &[
    include_str!("../grammar/en.txt"),
    include_str!("../grammar/es.txt"),
    include_str!("../grammar/fr.txt"),
    include_str!("../grammar/de.txt"),
    include_str!("../grammar/pt.txt"),
    include_str!("../grammar/hi.txt"),
    include_str!("../grammar/ja.txt"),
    include_str!("../grammar/zh.txt"),
];
const HELP: &str = "utter - write programs and games in plain sentences

  utter build FILE... [-o NAME] [--cpu any|v3|v4|native]   make a program
  utter run   FILE... [-- OPTIONS]                         build, then run it
  utter test  FILE...                                      build, then run its checks and budgets
  utter check FILE...                                      read only; report mistakes
  utter explain FILE... [--to LANG]                        read the program back, every step in parentheses
  utter translate FILE... --to LANG                        the same program in another language
  utter cpp   FILE...                                      the compiled steps, written as C++
  utter phrases --to LANG                                  every sentence form of a language
  utter languages                                          list languages

Options for a built program: run it with --help.";

fn die(m: impl AsRef<str>) -> ! {
    eprintln!("{}", m.as_ref());
    exit(1)
}
fn all() -> &'static [Lang] {
    static ALL: OnceLock<Vec<Lang>> = OnceLock::new();
    ALL.get_or_init(|| GRAMMARS.iter().map(|g| Lang::load(g).unwrap_or_else(|e| die(format!("grammar error: {e}")))).collect())
}

/// A language by its code.
pub fn language(code: &str) -> Option<&'static Lang> {
    all().iter().find(|l| l.code == code)
}
/// The language that understands the most sentences wins.
fn detect(text: &str) -> &'static Lang {
    all().iter().max_by_key(|l| (Program::understood(text, l), l.code == "en")).unwrap()
}
/// Reads the files, and everything they ask for. Returns the program, its language, and the names of all files.
fn read(files: &[String], force: &Option<String>) -> (Program, &'static Lang, Vec<String>) {
    if files.is_empty() {
        die(HELP);
    }
    let load = |f: &str, why: &str| {
        let text = fs::read_to_string(f).unwrap_or_else(|e| die(format!("{why}{f}: {e}")));
        let lang = force.as_ref().map_or_else(|| detect(&text), |c| pick(c));
        program::Input { name: f.to_string(), text, lang, wording: None }
    };
    let mut own: Vec<program::Input> = files.iter().map(|f| load(f, "")).collect();
    let mut libs: Vec<program::Input> = vec![];
    let (mut i, mut j) = (0, 0);
    while i < own.len() || j < libs.len() {
        let f = if i < own.len() { &own[i] } else { &libs[j] };
        let (name, asks) = (f.name.clone(), Program::uses(&f.text, f.lang));
        if i < own.len() {
            i += 1
        } else {
            j += 1
        }
        for (is_file, what, line) in asks {
            if is_file {
                let path = Path::new(&name).with_file_name(&what).to_string_lossy().to_string();
                if !own.iter().any(|f| f.name == path) {
                    own.push(load(&path, &format!("{name}:{line}: ")));
                }
                continue;
            }
            let Some(l) = library::find(&what) else {
                die(format!("{name}:{line}: there is no library \"{what}\"; there are: {}", library::names().join(", ")))
            };
            let lang = language("en").unwrap();
            if !libs.iter().any(|x| x.name == l.name) {
                libs.push(program::Input { name: l.name.into(), text: l.text.into(), lang, wording: Some(l.wording) });
            }
        }
    }
    let mut p = Program::new();
    let lang = own[0].lang;
    libs.append(&mut own);
    if let Err(e) = p.read(&libs, 0) {
        die(e.join("\n\n"));
    }
    (p, lang, libs.into_iter().map(|f| f.name).collect())
}
fn pick(c: &str) -> &'static Lang {
    let known = || all().iter().map(|l| l.code.clone()).collect::<Vec<_>>().join(" ");
    let same = |l: &&Lang| l.code == c || l.name.to_lowercase() == c.to_lowercase();
    all().iter().find(same).unwrap_or_else(|| die(format!("unknown language {c}; try: {}", known())))
}

/// Checks the meaning and compiles to the intermediate form.
fn lower(p: &Program, l: &Lang, files: &[String]) -> lower::Lowered {
    let w = Writer { l, names: &p.names, parens: false, quoted: false, blocks: false };
    match lower::Low::new(p, files, l).run(&|i| w.sentence(&p.sents[i].n).replace('\n', " ")) {
        Err(es) => die(es.iter().map(|(f, l, m)| format!("{}:{l}: {m}", files[*f])).collect::<Vec<_>>().join("\n\n")),
        Ok(r) => {
            r.warnings.iter().for_each(|w| eprintln!("note: {w}"));
            r
        }
    }
}
fn host() -> link::Cpu {
    let four = ["avx512f", "avx512bw", "avx512cd", "avx512dq", "avx512vl"];
    let info = fs::read_to_string("/proc/cpuinfo").unwrap_or_default();
    let flags: Vec<&str> = info.lines().find(|l| l.starts_with("flags")).unwrap_or("").split_whitespace().collect();
    if four.iter().all(|f| flags.contains(f)) {
        link::Cpu::V4
    } else {
        link::Cpu::V3
    }
}
fn build(p: &Program, l: &Lang, files: &[String], out: &str, cpu: &str) -> PathBuf {
    let cpu = match cpu {
        "any" => link::Cpu::Any,
        "v3" => link::Cpu::V3,
        "v4" => link::Cpu::V4,
        "native" => host(),
        c => die(format!("unknown processor {c}; try: any v3 v4 native")),
    };
    let start = Instant::now();
    let r = lower(p, l, files);
    let middle = Instant::now();
    let b = link::executable(&r.funcs, &r.module, cpu).unwrap_or_else(|e| die(e));
    let end = Instant::now();
    let ms = |a: Instant, b: Instant| b.duration_since(a).as_secs_f64() * 1e3;
    let mb = b.len() as f64 / 1e6;
    if let Some(m) = r.fit.filter(|m| mb > *m) {
        die(format!("size budget broken: the program is {mb:.2} MB, but it may have only {m} MB"));
    }
    let exe = PathBuf::from(out);
    if let Some(d) = exe.parent() {
        fs::create_dir_all(d).ok();
    }
    // A program that is running cannot be written to, but it can be replaced.
    let new = exe.with_extension(format!("{}.new", std::process::id()));
    let put = || {
        fs::write(&new, &b)?;
        fs::set_permissions(&new, fs::Permissions::from_mode(0o755))?;
        fs::rename(&new, &exe)
    };
    put().unwrap_or_else(|e: std::io::Error| die(format!("{out}: {e}")));
    let budget = r.fit.map(|m| format!(" of the {m} MB allowed")).unwrap_or_default();
    eprintln!(
        "{out}: {} sentences ({}), meaning {:016x}, {:.0} KB{budget}, {:.1} MB of things in memory; meaning {:.1} ms, machine code {:.1} ms",
        p.own().count(),
        l.name,
        p.hash(),
        b.len() as f64 / 1024.0,
        r.module.memory() as f64 / 1048576.0,
        ms(start, middle),
        ms(middle, end)
    );
    exe
}

fn main() {
    let mut a: Vec<String> = std::env::args().skip(1).collect();
    if a.is_empty() {
        die(HELP);
    }
    let cmd = a.remove(0);
    let rest = a.iter().position(|x| x == "--").map(|i| a.split_off(i)[1..].to_vec()).unwrap_or_default();
    let mut opt = |n: &str| {
        let i = a.iter().position(|x| x == n)?;
        a.remove(i);
        if i == a.len() {
            die(format!("{n} needs a value"));
        }
        Some(a.remove(i))
    };
    let (out, to, from, cpu) = (opt("-o"), opt("--to"), opt("--from"), opt("--cpu"));
    if let Some(b) = a.iter().find(|x| x.starts_with('-') && x.len() > 1) {
        die(format!("unknown option {b}"));
    }
    let name = Path::new(a.first().map_or("program", |s| s)).file_stem().and_then(|s| s.to_str()).unwrap_or("program");
    let out = out.unwrap_or_else(|| format!("build/{name}"));
    match cmd.as_str() {
        "languages" => all().iter().for_each(|l| println!("{}  {}", l.code, l.name)),
        "phrases" => {
            let n = Names::default();
            print!(
                "{}",
                Writer { l: pick(to.as_deref().unwrap_or("en")), names: &n, parens: false, quoted: false, blocks: false }
                    .phrasebook()
            );
        }
        "check" => {
            let (p, l, a) = read(&a, &from);
            lower(&p, l, &a);
            println!("{}: {} sentences, meaning {:016x}", l.name, p.own().count(), p.hash());
        }
        "explain" => {
            let (p, l, a) = read(&a, &from);
            lower(&p, l, &a);
            print!("{}", p.write(to.as_ref().map_or(l, |t| pick(t)), true).unwrap_or_else(|e| die(e)));
        }
        "translate" => {
            let (p, _, _) = read(&a, &from);
            let to = to.unwrap_or_else(|| die("translate needs --to LANG"));
            print!("{}", p.write(pick(&to), false).unwrap_or_else(|e| die(e)));
        }
        "cpp" => {
            let (p, l, a) = read(&a, &from);
            let r = lower(&p, l, &a);
            let name = |s: u32| r.module.runtime_name(s).map_or_else(|| format!("u{s}"), |n| n.to_string());
            print!("{}", cdump::dump(&r.funcs, &name));
        }
        "build" => {
            let (p, l, a) = read(&a, &from);
            build(&p, l, &a, &out, cpu.as_deref().unwrap_or("any"));
        }
        "run" | "test" => {
            let (p, l, a) = read(&a, &from);
            let exe = build(&p, l, &a, &out, cpu.as_deref().unwrap_or("native"));
            let mut c = Command::new(fs::canonicalize(&exe).unwrap_or(exe));
            if cmd == "test" {
                c.arg("--test");
            }
            let st = c.args(rest).status().unwrap_or_else(|e| die(e.to_string()));
            exit(st.code().unwrap_or(1))
        }
        "help" | "--help" | "-h" => println!("{HELP}"),
        c => die(format!("unknown command {c}\n\n{HELP}")),
    }
}
