//! The command line: reads the sources, compiles them, and writes or runs the program.
mod asm;
mod cdump;
mod files;
#[cfg(test)]
mod fuzz;
mod ir;
mod json;
mod library;
mod link;
mod lower;
mod ops;
mod program;
mod say;
mod serve;
mod start;
mod syntax;
#[cfg(test)]
mod tests;
mod tidy;
mod x86;
use files::Loaded;
use program::*;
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

  utter new   NAME [--to LANG] [--game]                    begin a program or a game in a new folder
  utter build FILE... [-o NAME] [--cpu any|v3|v4|native]   make a program
  utter run   FILE... [-- OPTIONS]                         build, then run it
  utter test  FILE...                                      build, then run its checks and budgets
  utter check FILE...                                      read only; report mistakes
  utter format FILE... [--check]                           lay the text out evenly; the meaning stays the same
  utter explain FILE... [--to LANG]                        read the program back, every step in parentheses
  utter translate FILE... --to LANG                        the same program in another language
  utter cpp   FILE...                                      the compiled steps, written as C++
  utter phrases --to LANG                                  every sentence form of a language
  utter libraries [NAME] [--to LANG]                       the libraries, or the phrases of one
  utter languages                                          list languages
  utter serve                                              answer an editor (Language Server Protocol)

Options for a built program: run it with --help.";

fn die(m: impl AsRef<str>) -> ! {
    eprintln!("{}", m.as_ref());
    exit(1)
}
/// All languages.
pub fn all() -> &'static [Lang] {
    static ALL: OnceLock<Vec<Lang>> = OnceLock::new();
    ALL.get_or_init(|| GRAMMARS.iter().map(|g| Lang::load(g).unwrap_or_else(|e| die(format!("grammar error: {e}")))).collect())
}

/// A language by its code.
pub fn language(code: &str) -> Option<&'static Lang> {
    all().iter().find(|l| l.code == code)
}
/// Reads the files, and everything they ask for.
fn read(files: &[String], force: &Option<String>) -> Loaded {
    if files.is_empty() {
        die(HELP);
    }
    files::load(files, force.as_ref().map(|c| pick(c)), &files::from_disk).unwrap_or_else(|e| die(listed(&e)))
}
fn pick(c: &str) -> &'static Lang {
    let known = || all().iter().map(|l| l.code.clone()).collect::<Vec<_>>().join(" ");
    let same = |l: &&Lang| l.code == c || l.name.to_lowercase() == c.to_lowercase();
    all().iter().find(same).unwrap_or_else(|| die(format!("unknown language {c}; try: {}", known())))
}

fn lower(p: &Loaded) -> lower::Lowered {
    let r = p.lower().unwrap_or_else(|e| die(listed(&e)));
    r.warnings.iter().for_each(|w| eprintln!("note: {}", w.to(p.lang)));
    r
}
fn size(p: &Loaded) -> String {
    match p.program.own().count() {
        1 => "1 sentence".into(),
        n => format!("{n} sentences"),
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
fn build(p: &Loaded, out: &str, cpu: &str) -> PathBuf {
    let cpu = match cpu {
        "any" => link::Cpu::Any,
        "v3" => link::Cpu::V3,
        "v4" => link::Cpu::V4,
        "native" => host(),
        c => die(format!("unknown processor {c}; try: any v3 v4 native")),
    };
    let start = Instant::now();
    let r = lower(p);
    let middle = Instant::now();
    let b = link::executable(&r.funcs, &r.module, cpu).unwrap_or_else(|e| die(e.to(p.lang)));
    let end = Instant::now();
    let ms = |a: Instant, b: Instant| b.duration_since(a).as_secs_f64() * 1e3;
    let mb = b.len() as f64 / 1e6;
    if let Some(m) = r.fit.filter(|m| mb > *m) {
        die(say!("size budget broken: the program is {} MB, but it may have only {} MB", format!("{mb:.2}"), m).to(p.lang));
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
        "{out}: {} ({}), meaning {:016x}, {:.0} KB{budget}, {:.1} MB of things in memory; meaning {:.1} ms, machine code {:.1} ms",
        size(p),
        p.lang.name,
        p.program.hash(),
        b.len() as f64 / 1024.0,
        r.module.memory() as f64 / 1048576.0,
        ms(start, middle),
        ms(middle, end)
    );
    exe
}

/// Lays out files evenly. Each result is read again; if it did not mean the same, the file would stay as it is.
fn format(files: &[String], force: &Option<String>, only: bool) -> i32 {
    let mut uneven = 0;
    for f in files {
        let meaning = |t: Option<&String>| {
            let open = |g: &str| t.filter(|_| g == f).map_or_else(|| files::from_disk(g), |t| Ok(t.clone()));
            files::load(&[f.clone()], force.as_ref().map(|c| pick(c)), &open).unwrap_or_else(|e| die(listed(&e)))
        };
        let p = meaning(None);
        let old = files::from_disk(f).unwrap_or_else(|e| die(format!("{f}: {e}")));
        let lang = force.as_ref().map_or_else(|| files::detect(&old), |c| pick(c));
        let new = tidy::tidy(&old, lang, &p.program.own_words()).unwrap_or_else(|(l, m)| die(format!("{f}:{l}: {m}")));
        if new == old {
            continue;
        }
        if meaning(Some(&new)).program.hash() != p.program.hash() {
            die(format!("{f}: laying it out would change its meaning. This is a bug in utter; the file stays as it is."));
        }
        uneven += 1;
        println!("{f}");
        if !only {
            let part = format!("{f}.{}.new", std::process::id());
            let put = || {
                fs::write(&part, &new)?;
                fs::set_permissions(&part, fs::metadata(f)?.permissions())?;
                fs::rename(&part, f)
            };
            put().unwrap_or_else(|e: std::io::Error| die(format!("{f}: {e}")));
        }
    }
    (only && uneven > 0) as i32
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
    let mut flag = |n: &str| a.iter().position(|x| x == n).map(|i| a.remove(i)).is_some();
    let (only, game) = (cmd == "format" && flag("--check"), cmd == "new" && flag("--game"));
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
        "libraries" => {
            let l = pick(to.as_deref().unwrap_or("en"));
            let text = a.first().map_or_else(|| Ok(library::overview(l)), |n| library::describe(n, l));
            print!("{}", text.unwrap_or_else(|e| die(e)));
        }
        "new" => {
            let Some(n) = a.first() else { die("new needs a name") };
            println!("{}", start::start(n, pick(to.as_deref().unwrap_or("en")), game).unwrap_or_else(|e| die(e)));
        }
        "format" => exit(format(&a, &from, only)),
        "serve" => serve::serve(),
        "check" => {
            let p = read(&a, &from);
            lower(&p);
            println!("{}: {}, meaning {:016x}", p.lang.name, size(&p), p.program.hash());
        }
        "explain" => {
            let p = read(&a, &from);
            lower(&p);
            print!("{}", p.program.write(to.as_ref().map_or(p.lang, |t| pick(t)), true).unwrap_or_else(|e| die(e)));
        }
        "translate" => {
            let p = read(&a, &from).program;
            let to = to.unwrap_or_else(|| die("translate needs --to LANG"));
            print!("{}", p.write(pick(&to), false).unwrap_or_else(|e| die(e)));
        }
        "cpp" => {
            let r = lower(&read(&a, &from));
            let name = |s: u32| r.module.runtime_name(s).map_or_else(|| format!("u{s}"), |n| n.to_string());
            print!("{}", cdump::dump(&r.funcs, &name));
        }
        "build" => {
            build(&read(&a, &from), &out, cpu.as_deref().unwrap_or("any"));
        }
        "run" | "test" => {
            let exe = build(&read(&a, &from), &out, cpu.as_deref().unwrap_or("native"));
            let mut c = Command::new(fs::canonicalize(&exe).unwrap_or(exe));
            if cmd == "test" {
                c.arg("--test");
            }
            let st = c.args(rest).status().unwrap_or_else(|e| die(e.to_string()));
            exit(st.code().unwrap_or(1))
        }
        "help" | "--help" | "-h" => println!("{HELP}"),
        c => die(format!("unknown command {c}; this lists all: utter help")),
    }
}
