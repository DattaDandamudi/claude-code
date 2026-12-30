mod gen; mod ops; mod program; mod syntax; #[cfg(test)] mod tests;
use program::Program; use std::{fs, path::{Path, PathBuf}, process::{exit, Command}, time::Instant}; use syntax::*;

const GRAMMARS: &[&str] = &[include_str!("../grammar/en.txt"), include_str!("../grammar/es.txt"), include_str!("../grammar/fr.txt"), include_str!("../grammar/de.txt"), include_str!("../grammar/pt.txt"), include_str!("../grammar/hi.txt"), include_str!("../grammar/ja.txt"), include_str!("../grammar/zh.txt")];
macro_rules! rt { ($($f:literal),*) => { &[$(($f, include_str!(concat!("../runtime/", $f)))),*] } }
const RUNTIME: &[(&str, &str)] = rt!["base.hpp", "game.hpp", "lib.hpp", "mesh.hpp", "mesh.cpp", "city.cpp", "render.hpp", "raster.cpp", "shade.cpp", "main.cpp"];
const UNITS: &[&str] = &["mesh", "city", "raster", "shade", "main"];
const HELP: &str = "utter — write a game in plain sentences

  utter build FILE... [-o NAME] [--ship] [--cpu native|v3|v4]   make a program
  utter run   FILE... [-- OPTIONS]                              build, then run it
  utter test  FILE...                                           build, then run its checks and budgets
  utter check FILE...                                           read only; report mistakes
  utter explain FILE... [--to LANG]                             read the program back, every step in parentheses
  utter translate FILE... --to LANG                             the same program in another language
  utter cpp   FILE...                                           show the generated code
  utter phrases --to LANG                                       every sentence form of a language
  utter languages                                               list languages

Options for a built program: run it with --help.";

fn die(m: impl AsRef<str>) -> ! { eprintln!("{}", m.as_ref()); exit(1) }
fn langs() -> Vec<Lang> { GRAMMARS.iter().map(|g| Lang::load(g).unwrap_or_else(|e| die(format!("grammar error: {e}")))).collect() }

/// The language that understands the most sentences wins.
fn detect<'a>(ls: &'a [Lang], text: &str, base: &Program) -> &'a Lang {
    ls.iter().max_by_key(|l| { let Ok(src) = Source::new(text, l) else { return (0, false) }; let mut names = base.names.clone(); for (i, p) in ops::PROPS.iter().enumerate() { names.v[i].forms.push(l.props[*p].clone()); }
        (src.sentences().iter().take(12).filter(|(a, b)| match Parser::new(l, &src, &names, *b).sentence(*a) { Ok(_) => true, Err(Failure::Ambiguous(_)) => true, _ => false }).count(), l.code == "en") }).unwrap()
}
fn read<'a>(ls: &'a [Lang], files: &[String], force: &Option<String>) -> (Program, &'a Lang) {
    let mut p = Program::new(); let mut first = None; let mut errs = vec![];
    for (i, f) in files.iter().enumerate() {
        let t = fs::read_to_string(f).unwrap_or_else(|e| die(format!("{f}: {e}")));
        let l = match force { Some(c) => pick(ls, c), None => detect(ls, &t, &p) }; first.get_or_insert(l); if let Err(e) = p.read(&t, l, i, f) { errs.extend(e); }
    }
    if !errs.is_empty() { die(errs.join("\n\n")); } if files.is_empty() { die(HELP); } (p, first.unwrap())
}
fn pick<'a>(ls: &'a [Lang], c: &str) -> &'a Lang { ls.iter().find(|l| l.code == c || l.name.to_lowercase() == c.to_lowercase()).unwrap_or_else(|| die(format!("unknown language {c}; try: {}", ls.iter().map(|l| l.code.clone()).collect::<Vec<_>>().join(" ")))) }

fn cpp(p: &Program, l: &Lang, files: &[String]) -> (String, usize) {
    let mut g = gen::Gen::new(p); let w = Writer { l, names: &p.names, parens: false, quoted: false };
    match g.run() {
        Err(es) => die(es.iter().map(|(i, m)| format!("{}:{}: {}\n    {}", files[p.sents[*i].file], p.sents[*i].line, m, w.sentence(&p.sents[*i].n))).collect::<Vec<_>>().join("\n\n")),
        Ok(mut s) => { for w in &g.warnings { eprintln!("note: {w}"); } for (i, x) in p.sents.iter().enumerate() { if matches!(x.n.op, "check" | "always") { s = s.replace(&format!("CHECK_{i}, "), &format!("\"{}\", ", w.sentence(&x.n).replace('\\', "\\\\").replace('"', "\\\"").replace('\n', " "))); } } (s, g.memory) }
    }
}
fn cache() -> PathBuf { std::env::var("UTTER_CACHE").map(PathBuf::from).unwrap_or_else(|_| PathBuf::from(std::env::var("HOME").unwrap_or("/tmp".into())).join(".cache/utter")) }
fn fnv(s: &str) -> u64 { s.bytes().fold(0xcbf29ce484222325, |h, b| (h ^ b as u64).wrapping_mul(0x100000001b3)) }
fn cc(args: &[String]) { let r = Command::new("clang++").args(args).output().unwrap_or_else(|e| die(format!("clang++ is needed to build: {e}"))); if !r.status.success() { die(format!("the code generator produced code that does not compile. This is a bug in utter.\n{}", String::from_utf8_lossy(&r.stderr))); } }

struct Built { exe: PathBuf, size: u64 }
fn build(p: &Program, l: &Lang, files: &[String], out: &str, ship: bool, cpu: &str) -> Built {
    let t0 = Instant::now(); let (code, mem) = cpp(p, l, files); let t1 = Instant::now();
    let march = match cpu { "native" => "-march=native", "v3" => "-march=x86-64-v3", "v4" => "-march=x86-64-v4", "arm" => "-mcpu=native", c => die(format!("unknown cpu {c}")) };
    // No fast-math and no fused multiply-add: results must be the same on every machine.
    let mut fl: Vec<String> = ["-std=c++20", "-O3", march, "-ffp-contract=off", "-fno-math-errno", "-fno-trapping-math", "-fno-exceptions", "-fno-rtti", "-fno-threadsafe-statics", "-ffunction-sections", "-fdata-sections", "-fno-asynchronous-unwind-tables", "-fno-stack-protector", "-Wall", "-Wno-psabi", "-Wno-invalid-feature-combination", "-Wno-unused-function", "-Wno-unused-variable", "-Wno-unused-but-set-variable"].iter().map(|s| s.to_string()).collect(); if ship { fl.push("-flto".into()); }
    let host = if cpu == "native" { fs::read_to_string("/proc/cpuinfo").ok().and_then(|c| c.lines().find(|l| l.starts_with("flags")).map(|s| s.to_string())).unwrap_or_default() } else { String::new() };
    let key = fnv(&(RUNTIME.iter().map(|r| r.1).collect::<String>() + &fl.join(" ") + &host)); let dir = cache().join(format!("{key:016x}")); fs::create_dir_all(&dir).unwrap_or_else(|e| die(format!("{}: {e}", dir.display())));
    for (n, s) in RUNTIME { let f = dir.join(n); if !f.exists() { fs::write(&f, s).ok(); } }
    let hs: Vec<_> = UNITS.iter().filter(|u| !dir.join(format!("{u}.o")).exists()).map(|u| { let (dir, fl) = (dir.clone(), fl.clone()); let u = u.to_string(); std::thread::spawn(move || { let tmp = dir.join(format!("{u}.{}.tmp.o", std::process::id())); let mut a = fl; a.extend(["-c".into(), dir.join(format!("{u}.cpp")).display().to_string(), "-o".into(), tmp.display().to_string()]); cc(&a); fs::rename(&tmp, dir.join(format!("{u}.o"))).ok(); }) }).collect(); let cold = !hs.is_empty(); for h in hs { h.join().ok(); }
    let t2 = Instant::now(); let src = dir.join(format!("game_{:016x}_{}.cpp", p.hash(), std::process::id())); fs::write(&src, &code).unwrap(); let obj = src.with_extension("o");
    let mut a = fl.clone(); a.extend(["-c".into(), "-I".into(), dir.display().to_string(), src.display().to_string(), "-o".into(), obj.display().to_string()]); cc(&a);
    let exe = PathBuf::from(out); if let Some(d) = exe.parent() { fs::create_dir_all(d).ok(); }
    let mut a = fl; a.extend(["-fuse-ld=lld", "-Wl,--gc-sections,--icf=all,-O2,-s", "-nostdlib++", "-pthread"].iter().map(|s| s.to_string())); a.push(obj.display().to_string()); for u in UNITS { a.push(dir.join(format!("{u}.o")).display().to_string()); } a.extend(["-o".into(), out.into()]); cc(&a);
    fs::remove_file(&src).ok(); fs::remove_file(&obj).ok(); let size = fs::metadata(&exe).map(|m| m.len()).unwrap_or(0); let ms = |a: Instant, b: Instant| b.duration_since(a).as_secs_f64() * 1e3; let end = Instant::now();
    eprintln!("{}: {} sentences ({}), meaning {:016x}, {:.0} KB program, {:.1} MB of things in memory; read+check {:.1} ms, compile {:.0} ms{}", out, p.sents.len(), l.name, p.hash(), size as f64 / 1024.0, mem as f64 / 1048576.0, ms(t0, t1), ms(t2, end), if cold { format!(", runtime {:.1} s (first time only)", ms(t1, t2) / 1e3) } else { String::new() });
    if let Some(m) = p.sents.iter().filter(|s| s.n.op == "fit").filter_map(|s| constant(&s.n.kids[0])).last() { let mb = size as f64 / 1e6; if mb > m { fs::remove_file(&exe).ok(); die(format!("size budget broken: the game is {mb:.2} MB, the program allows {m} MB")); } eprintln!("size budget: {mb:.3} MB of {m} MB"); }
    Built { exe, size }
}

fn main() {
    let mut a: Vec<String> = std::env::args().skip(1).collect(); if a.is_empty() { die(HELP); } let cmd = a.remove(0); let rest = a.iter().position(|x| x == "--").map(|i| { let r = a.split_off(i); r[1..].to_vec() }).unwrap_or_default();
    let mut opt = |n: &str| a.iter().position(|x| x == n).map(|i| { a.remove(i); if i < a.len() { a.remove(i) } else { die(format!("{n} needs a value")) } });
    let (out, to, from, cpu) = (opt("-o"), opt("--to"), opt("--from"), opt("--cpu").unwrap_or("native".into())); let ship = a.iter().any(|x| x == "--ship"); a.retain(|x| x != "--ship"); if let Some(b) = a.iter().find(|x| x.starts_with('-') && x.len() > 1) { die(format!("unknown option {b}")); }
    let ls = langs(); let stem = |a: &[String]| format!("build/{}", Path::new(a.first().map(|s| s.as_str()).unwrap_or("game")).file_stem().and_then(|s| s.to_str()).unwrap_or("game"));
    match cmd.as_str() {
        "languages" => for l in &ls { println!("{}  {}", l.code, l.name); },
        "phrases" => { let n = Names::default(); print!("{}", Writer { l: pick(&ls, to.as_deref().unwrap_or("en")), names: &n, parens: false, quoted: false }.phrasebook()); }
        "check" => { let (p, l) = read(&ls, &a, &from); cpp(&p, l, &a); println!("{}: {} sentences, meaning {:016x}", l.name, p.sents.len(), p.hash()); }
        "explain" => { let (p, l) = read(&ls, &a, &from); cpp(&p, l, &a); print!("{}", p.write(to.as_ref().map_or(l, |t| pick(&ls, t)), true).unwrap_or_else(|e| die(e))); }
        "translate" => { let (p, _) = read(&ls, &a, &from); print!("{}", p.write(pick(&ls, &to.unwrap_or_else(|| die("translate needs --to LANG"))), false).unwrap_or_else(|e| die(e))); }
        "cpp" => { let (p, l) = read(&ls, &a, &from); print!("{}", cpp(&p, l, &a).0); }
        "build" => { let (p, l) = read(&ls, &a, &from); let b = build(&p, l, &a, &out.unwrap_or_else(|| stem(&a)), ship, &cpu); let _ = b.size; }
        "run" | "test" => { let (p, l) = read(&ls, &a, &from); let b = build(&p, l, &a, &out.unwrap_or_else(|| stem(&a)), ship, &cpu); let exe = fs::canonicalize(&b.exe).unwrap(); let mut c = Command::new(exe); if cmd == "test" { c.arg("--test"); } let st = c.args(rest).status().unwrap_or_else(|e| die(e.to_string())); exit(st.code().unwrap_or(1)) }
        "help" | "--help" | "-h" => println!("{HELP}"), c => die(format!("unknown command {c}\n\n{HELP}")),
    }
}
