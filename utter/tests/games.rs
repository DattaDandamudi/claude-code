//! Builds real programs and checks what they do.
use std::{
    fs,
    path::{Path, PathBuf},
    process::{Command, Output},
};
const UTTER: &str = env!("CARGO_BIN_EXE_utter");
const ROOT: &str = env!("CARGO_MANIFEST_DIR");
fn dir() -> PathBuf {
    let d = Path::new(env!("CARGO_TARGET_TMPDIR")).join("games");
    fs::create_dir_all(&d).unwrap();
    d
}
fn utter(a: &[&str]) -> Output {
    Command::new(UTTER).args(a).output().unwrap()
}
fn text(o: &Output) -> String {
    format!("{}{}", String::from_utf8_lossy(&o.stdout), String::from_utf8_lossy(&o.stderr))
}
/// Builds a program from text and returns the path of the executable.
fn build(name: &str, src: &str, more: &[&str]) -> PathBuf {
    let f = dir().join(format!("{name}.utter"));
    fs::write(&f, src).unwrap();
    build_file(name, f.to_str().unwrap(), more)
}
fn build_file(name: &str, file: &str, more: &[&str]) -> PathBuf {
    let exe = dir().join(name);
    let mut a = vec!["build", file, "-o", exe.to_str().unwrap()];
    a.extend(more);
    let o = utter(&a);
    assert!(o.status.success(), "{name}: {}", text(&o));
    exe
}
fn run(exe: &Path, a: &[&str]) -> Output {
    Command::new(exe).args(a).output().unwrap()
}
fn hash(exe: &Path, a: &[&str]) -> String {
    let mut v = vec!["--hash", "--at", "2"];
    v.extend(a);
    let o = run(exe, &v);
    assert!(o.status.success());
    String::from_utf8(o.stdout).unwrap().trim().into()
}
/// The last frame as raw colours.
fn frame(exe: &Path, a: &[&str]) -> Vec<u8> {
    let mut v = vec!["--stream", "--quality", "1", "--size", "640x360"];
    v.extend(a);
    let o = run(exe, &v).stdout;
    let n = 640 * 360 * 3;
    assert!(o.len() >= n && o.len() % n == 0);
    o[o.len() - n..].to_vec()
}
fn psnr(a: &[u8], b: &[u8]) -> f64 {
    let e: f64 = a.iter().zip(b).map(|(x, y)| (*x as f64 - *y as f64).powi(2)).sum::<f64>() / a.len() as f64;
    10.0 * (255.0 * 255.0 / e.max(1e-9)).log10()
}
fn passes(name: &str, src: &str, want: usize) {
    let o = run(&build(name, src, &[]), &["--test"]);
    let t = text(&o);
    assert!(o.status.success() && t.matches("pass  ").count() == want, "{t}");
}

#[test]
fn every_language_makes_the_same_game() {
    let r: Vec<_> = std::thread::scope(|s| {
        ["en", "es", "fr", "de", "pt", "hi", "ja", "zh"]
            .map(|l| {
                s.spawn(move || {
                    let e = build_file(&format!("hello_{l}"), &format!("{ROOT}/examples/hello/{l}.utter"), &[]);
                    let t = run(&e, &["--test"]);
                    assert!(t.status.success(), "{l}: {}", text(&t));
                    hash(&e, &[])
                })
            })
            .into_iter()
            .map(|h| h.join().unwrap())
            .collect()
    });
    assert!(r.iter().all(|h| *h == r[0]), "{r:?}");
    assert!(frame(&dir().join("hello_en"), &[]) == frame(&dir().join("hello_zh"), &[]), "pictures differ");
}
#[test]
fn same_world_and_picture_on_any_threads_and_cpu() {
    let f = format!("{ROOT}/examples/harbor.utter");
    let (a, b) = std::thread::scope(|s| {
        let x = s.spawn(|| build_file("h_native", &f, &["--cpu", "native"]));
        let y = s.spawn(|| build_file("h_v3", &f, &["--cpu", "v3"]));
        (x.join().unwrap(), y.join().unwrap())
    });
    let h = hash(&a, &["--threads", "1"]);
    for (e, t) in [(&a, "2"), (&a, "7"), (&b, "4")] {
        assert_eq!(h, hash(e, &["--threads", t]), "{} threads {t}", e.display());
    }
    let p = frame(&a, &["--at", "1"]);
    assert!(p == frame(&a, &["--at", "1", "--threads", "1"]), "threads change the picture");
    assert!(p == frame(&b, &["--at", "1"]), "the instruction set changes the picture");
    assert!(p == frame(&a, &["--at", "0.8", "--frames", "13"]), "earlier frames change the picture");
    let full = frame(&a, &["--at", "1", "--detail", "0"]);
    let q = psnr(&p, &full);
    assert!(q > 27.0, "automatic detail strays from drawing every triangle: {q:.1} dB");
    println!("detail at 1 px against every triangle: {q:.1} dB");
}
#[test]
fn examples_build_pass_and_survive_translation() {
    std::thread::scope(|s| {
        for n in ["harbor", "flock", "coast", "gallery"] {
            s.spawn(move || {
                let f = format!("{ROOT}/examples/{n}.utter");
                let e = build_file(&format!("ex_{n}"), &f, &[]);
                let o = run(&e, &["--test"]);
                assert!(o.status.success(), "{n}: {}", text(&o));
                let m = |f: &str| {
                    let o = utter(&["check", f]);
                    assert!(o.status.success(), "{f}: {}", text(&o));
                    String::from_utf8_lossy(&o.stdout).rsplit(' ').next().unwrap().trim().to_string()
                };
                let h = m(&f);
                for l in ["es", "fr", "de", "pt", "hi", "ja", "zh"] {
                    let t = dir().join(format!("{n}_{l}.utter"));
                    let o = utter(&["translate", &f, "--to", l]);
                    assert!(o.status.success(), "{}", text(&o));
                    fs::write(&t, &o.stdout).unwrap();
                    assert_eq!(h, m(t.to_str().unwrap()), "{n} in {l}");
                }
            });
        }
    });
}
/// Every calculation, checked against known answers.
#[test]
fn arithmetic() {
    let near = |e: &str, v: f64| {
        let d = 2e-4 * v.abs().max(1.0);
        format!("After 0.1 seconds, it must be true that {e} is between {:.6} and {:.6}.\n", v - d, v + d)
    };
    use std::f64::consts::PI;
    let mut s = String::from(
        "The seed is 1.\nTo find the double of n, use n times 2.\nTo find the mean of a and b, use (a plus b) divided by 2.\n",
    );
    let mut n = 0;
    for (e, v) in [
        ("2 plus 3 times 4", 14.0),
        ("(2 plus 3) times 4", 20.0),
        ("10 minus 4 minus 3", 3.0),
        ("24 divided by 4 divided by 2", 3.0),
        ("2 times 3 to the power of 2", 18.0),
        ("7.5 modulo 2", 1.5),
        ("minus 7.5 modulo 2", 0.5),
        ("minus 3 plus 5", 2.0),
        ("the sine of 1", 1f64.sin()),
        ("the cosine of 100", 100f64.cos()),
        ("the sine of 90 degrees", 1.0),
        ("the square root of 2", 2f64.sqrt()),
        ("the absolute value of (3 minus 5)", 2.0),
        ("the whole part of 2.7", 2.0),
        ("the fractional part of 2.75", 0.75),
        ("the smaller of 3 and 2", 2.0),
        ("the larger of 3 and 2", 3.0),
        ("the length of (3, 4, 12)", 13.0),
        ("the y of the direction of (0, 5, 0)", 1.0),
        ("the distance between (1, 2, 3) and (1, 2, 8)", 5.0),
        ("the blend from 10 to 20 by 0.25", 12.5),
        ("either, when 1 is greater than 2, 5 or else 6", 6.0),
        ("the double of the mean of 2 and 6", 8.0),
        ("the angle of (1, 0, 0)", PI / 2.0),
        ("pi", PI),
        ("36 km/h", 10.0),
        ("2 km", 2000.0),
        ("50 percent", 0.5),
        ("2 minutes", 120.0),
        ("the x of ((1, 2, 3) times (4, 5, 6))", 4.0),
        ("0.5 to the power of 3", 0.125),
        ("the time", 0.1),
    ] {
        s += &near(&e.replace("2 km", "2 kilometers").replace("36 kilometers/h", "36 km/h"), v);
        n += 1;
    }
    s += "After 0.1 seconds, it must be true that it is not true that 1 is greater than 2 and (3 is at least 3 or 1 is less than 0).\n";
    n += 1;
    let e = s.replace("it is not true that 1 is greater than 2 and", "(it is not true that 1 is greater than 2) and");
    passes("arithmetic", &e, n);
}
#[test]
fn things_vanish_return_and_add_up() {
    passes("life", "The seed is 4. A coin is a kind of thing. There are 1000 coins. Each coin has a value that starts at 3. There is a number called purse that starts at 0. There is a number called marks that starts at 0.
Every tick, for each coin: if its number is less than 401 and the time is less than 0.5, purse increases by its value, and it disappears.
Every tick, for each coin: marks increases by 0.001.
Every tick, for each coin: if the time is greater than 0.7, it appears.
After 0.02 seconds, it must be true that purse is between 1199.9 and 1200.1 and the number of all coins is between 600 and 600.
After 0.4 seconds, it must be true that purse is between 1199.9 and 1200.1.", 2);
}
#[test]
fn neighbours_match_a_hand_count() {
    // a row of posts 1 m apart: inside ones see 4 others within 2.5 m, the ends see 2
    passes("row", "The seed is 1. A post is a kind of thing. There are 100 posts. Each post has a tally that starts at 0. Each post has a gap that starts at 0. Each post has a pull that starts at 0.
At the start, for each post: its position becomes (its number, 0, 0).
Every tick, for each post: its tally becomes the number of posts within 2.5 meters, and its gap becomes the distance to the nearest post within 2.5 meters, and its pull becomes the x of the push from posts within 2.5 meters.
After 0.1 seconds, it must be true that the total tally of all posts is between 394 and 394.
After 0.1 seconds, it must be true that the average gap of all posts is between 0.9999 and 1.0001.
After 0.1 seconds, it must be true that the total pull of all posts is between -0.001 and 0.001.
After 0.1 seconds, it must be true that the tally of the first post is between 2 and 2.", 4);
}
#[test]
fn recorded_input_moves_the_game() {
    let e = build("keys", "A hero is a kind of thing. There is 1 hero. Every tick, for each hero: if the key \"W\" is held, it moves by (0, 0, 6) per second. After 2 seconds, it must be true that the z of the position of the first hero is between 5.9 and 6.1.", &[]);
    let k = dir().join("keys.txt");
    fs::write(&k, "0.5 + W\n1.5 - W\n").unwrap();
    assert!(run(&e, &["--test", "--keys", k.to_str().unwrap()]).status.success());
    assert_eq!(run(&e, &["--test"]).status.code(), Some(1), "without input the check must fail");
}
#[test]
fn sound_is_the_written_formula() {
    let e = build("tone", "The sound is 0.5 times the sine of (the time times 440 times 2 times pi).", &[]);
    let f = dir().join("tone.wav");
    assert!(run(&e, &["--sound", f.to_str().unwrap()]).status.success());
    let w = fs::read(f).unwrap();
    assert_eq!((&w[..4], &w[8..12]), (&b"RIFF"[..], &b"WAVE"[..]));
    let s: Vec<i16> = w[44..].chunks_exact(2).map(|c| i16::from_le_bytes([c[0], c[1]])).collect();
    assert!(s.len() >= 48000);
    let up = s[..48000].windows(2).filter(|x| x[0] < 0 && x[1] >= 0).count();
    assert!((439..=441).contains(&up), "{up} waves in one second");
    let top = *s.iter().max().unwrap();
    assert!((16300..=16400).contains(&top), "{top}");
}
#[test]
fn budgets_and_checks_can_fail() {
    let f = dir().join("fat.utter");
    fs::write(&f, "The game must fit in 0.01 megabytes.").unwrap();
    let o = utter(&["build", f.to_str().unwrap(), "-o", dir().join("fat").to_str().unwrap()]);
    assert!(!o.status.success() && text(&o).contains("size budget"), "{}", text(&o));
    let e = build("never", "There is a number called n that starts at 0. Every tick: n increases by 1. It must always be true that n is less than 30.", &[]);
    let o = run(&e, &["--test"]);
    assert_eq!(o.status.code(), Some(1));
    assert!(text(&o).contains("tick 30"), "{}", text(&o));
    let e = build("late", "The seed is 1. A frame must take less than 0.001 milliseconds.", &[]);
    assert_eq!(run(&e, &["--test", "--size", "64x64"]).status.code(), Some(1));
}
#[test]
fn pictures_are_well_formed() {
    let e = build("sky", "The time of day is 12:00.", &["--cpu", "any"]);
    let f = dir().join("sky.png");
    assert!(run(&e, &["--size", "317x211", "--quality", "1", "--out", f.to_str().unwrap()]).status.success());
    let p = fs::read(f).unwrap();
    assert_eq!(&p[..8], b"\x89PNG\r\n\x1a\n");
    assert_eq!((&p[16..20], &p[20..24]), (&317u32.to_be_bytes()[..], &211u32.to_be_bytes()[..]));
    assert_eq!(&p[p.len() - 8..p.len() - 4], b"IEND");
}
/// Checks the virtual geometry itself, with shapes and cameras of its own: no version of a mesh has a hole.
#[test]
fn every_version_of_a_mesh_is_closed() {
    let (os, exe) = (dir().join("os.o"), dir().join("watertight"));
    let flags = "-std=c++20 -O2 -ffp-contract=off -fno-math-errno -fno-trapping-math -fno-exceptions -fno-rtti -fno-pic \
        -fno-threadsafe-statics -fno-stack-protector -Wno-psabi -march=x86-64-v3 -nostdlib -static";
    let clang = |a: &[&str]| {
        let o = Command::new("clang++")
            .current_dir(ROOT)
            .args(flags.split(' ').filter(|f| !f.is_empty()))
            .arg(concat!("-I", env!("OUT_DIR")))
            .args(a)
            .output()
            .unwrap();
        assert!(o.status.success(), "{}", text(&o));
    };
    let (os, exe) = (os.to_str().unwrap(), exe.to_str().unwrap());
    clang(&["-fno-builtin", "-c", "runtime/os.cpp", "-o", os]);
    clang(&["tests/watertight.cpp", os, "-fuse-ld=lld", "-o", exe]);
    let jobs: Vec<_> = (0..5).map(|i| Command::new(exe).arg(i.to_string()).spawn().unwrap()).collect();
    for mut j in jobs {
        assert!(j.wait().unwrap().success(), "a version of a mesh has holes; the line above says which");
    }
}
