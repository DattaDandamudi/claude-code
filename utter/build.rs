//! Builds the runtime once, when Utter itself is built, into one finished executable image per processor level.
//! `utter build` later adds compiled game code to a copy of that image, so its users need no other tools.
use std::{env, fs, path::Path, process::Command, thread};

const UNITS: &[&str] = &["os", "rt", "mesh", "city", "raster", "shade", "main"];
/// Processor level, where the image is loaded, and extra flags.
const LEVELS: &[(&str, &str, u64)] = &[("v3", "x86-64-v3", 0x40_0000), ("v4", "x86-64-v4", 0x1000_0000)];

fn run(c: &mut Command) {
    let o = c.output().unwrap_or_else(|e| panic!("{c:?}: {e} (building Utter needs clang++ and lld)"));
    if !o.status.success() {
        panic!("{c:?}\n{}", String::from_utf8_lossy(&o.stderr));
    }
}
fn main() {
    println!("cargo:rerun-if-changed=runtime");
    println!("cargo:rerun-if-changed=build.rs");
    println!("cargo:rerun-if-changed=grammar/messages.txt");
    let out = env::var("OUT_DIR").unwrap();
    // The messages of a running program, in English; the compiler replaces them in other languages.
    let says = fs::read_to_string("grammar/messages.txt").unwrap();
    let says = says.split_once("\n# While a program runs").unwrap().1.lines().skip(1);
    let says: String = says.filter(|l| !l.starts_with("  ")).map(|l| format!("{l:?},\n")).collect();
    fs::write(Path::new(&out).join("says.inc"), says).unwrap();
    let rustc = env::var("RUSTC").unwrap_or("rustc".into());
    let flags = "-std=c++20 -O3 -ffp-contract=off -fno-math-errno -fno-trapping-math -fno-exceptions -fno-rtti -fno-pic \
        -fno-threadsafe-statics -ffunction-sections -fdata-sections -fno-asynchronous-unwind-tables -fno-stack-protector \
        -Wall -Werror=return-type -Wno-psabi -Wno-invalid-feature-combination -Wno-unused-function -Wno-c99-designator";
    let mut jobs = vec![];
    for (level, cpu, base) in LEVELS {
        let dir = Path::new(&out).join(level);
        fs::create_dir_all(&dir).unwrap();
        let mut parts = vec![];
        for u in UNITS {
            let (dir, flags, u) = (dir.clone(), flags.to_string(), u.to_string());
            let (cpu, says) = (cpu.to_string(), format!("-I{out}"));
            parts.push(thread::spawn(move || {
                let mut c = Command::new("clang++");
                c.args(flags.split_whitespace()).arg(says).arg(format!("-march={cpu}"));
                if u == "os" {
                    c.arg("-fno-builtin");
                }
                run(c.arg("-c").arg(format!("runtime/{u}.cpp")).arg("-o").arg(dir.join(format!("{u}.o"))));
            }));
        }
        let (d, rustc) = (dir.clone(), rustc.clone());
        parts.push(thread::spawn(move || {
            let cg = "-Copt-level=s -Cpanic=abort -Crelocation-model=static -Ctarget-feature=+avx2 -Coverflow-checks=off";
            run(Command::new(rustc)
                .args(["--crate-type=staticlib", "--edition=2021", "-Dwarnings"])
                .args(cg.split_whitespace())
                .arg("runtime/num.rs")
                .arg("-o")
                .arg(d.join("num.a")));
        }));
        let (image, base) = (Path::new(&out).join(format!("{level}.elf")), *base);
        jobs.push(thread::spawn(move || {
            for p in parts {
                p.join().unwrap();
            }
            let mut c = Command::new("ld.lld");
            c.args([
                "-static",
                "-nostdlib",
                "--gc-sections",
                "--icf=all",
                "-O2",
                "--build-id=none",
                "-z",
                "norelro",
                "-z",
                "noseparate-code",
            ]);
            c.args(["--export-dynamic-symbol=rt_*", "--no-gc-sections", "-e", "_start"]).arg(format!("--image-base={base:#x}"));
            for u in UNITS {
                c.arg(dir.join(format!("{u}.o")));
            }
            run(c.arg(dir.join("num.a")).arg("-o").arg(image));
        }));
    }
    for j in jobs {
        j.join().unwrap();
    }
}
