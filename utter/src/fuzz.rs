//! Random programs in the intermediate form, run three ways: our code for AVX2, our code for AVX-512, and clang's
//! code for the unoptimized form. All three must leave the same bits in memory.
use crate::{cdump, ir::*, link};
use std::ffi::{c_char, c_void, CString};

extern "C" {
    fn mmap(at: *mut c_void, n: usize, prot: i32, flags: i32, fd: i32, off: i64) -> *mut c_void;
    fn munmap(at: *mut c_void, n: usize) -> i32;
    fn dlopen(f: *const c_char, flags: i32) -> *mut c_void;
    fn dlsym(h: *mut c_void, n: *const c_char) -> *mut c_void;
}
pub struct Rng(pub u64);
impl Rng {
    pub fn next(&mut self) -> u64 {
        self.0 = self.0.wrapping_add(0x9e3779b97f4a7c15);
        let mut z = self.0;
        z = (z ^ z >> 30).wrapping_mul(0xbf58476d1ce4e5b9);
        z = (z ^ z >> 27).wrapping_mul(0x94d049bb133111eb);
        z ^ z >> 31
    }
    pub fn to(&mut self, n: usize) -> usize {
        (self.next() % n as u64) as usize
    }
}
const IN: usize = 1024;
struct Make<'a> {
    b: Build,
    r: &'a mut Rng,
    have: Vec<Vec<V>>,
    callee: Option<u32>,
}
const TYS: [Ty; 6] = [Ty::F, Ty::I, Ty::M, Ty::D, Ty::L, Ty::S];
impl Make<'_> {
    fn any(&mut self, t: Ty) -> V {
        let l = &self.have[TYS.iter().position(|x| *x == t).unwrap()];
        if l.is_empty() || self.r.to(8) == 0 {
            let k = self.r.to(9) as i64 - 4;
            return match t {
                Ty::F => self.b.cf(k as f32 * 0.75),
                Ty::I => {
                    if self.r.to(3) == 0 {
                        self.b.iota()
                    } else {
                        self.b.ci(k as i32)
                    }
                }
                Ty::M => self.b.cm(k > 0),
                Ty::D => self.b.cd(k as f64 * 1.5),
                Ty::S => {
                    let d = self.b.cd(k as f64);
                    self.b.cvt(d, Ty::S)
                }
                _ => self.b.cl(if self.r.to(6) == 0 { k << 40 } else { k }),
            };
        }
        // Recent values are likelier, old ones keep registers busy.
        let n = l.len();
        let i = if self.r.to(2) == 0 { n - 1 - self.r.to(n.min(4)) } else { self.r.to(n) };
        l[i]
    }
    fn keep(&mut self, v: V) {
        let t = self.b.ty(v);
        self.have[TYS.iter().position(|x| *x == t).unwrap()].push(v);
    }
    fn place(&mut self, base: V, t: Ty) -> Mem {
        let size = if matches!(t, Ty::F | Ty::I) { 64 } else { 8 };
        let slot = self.r.to(8) as i64;
        if self.r.to(3) == 0 {
            let l = self.any(Ty::L);
            let seven = self.b.cl(7);
            let i = self.b.bin(Op::And, l, seven);
            ptr(base, slot * size, mem::ITEM).idx(i, 8)
        } else {
            ptr(base, slot * size, mem::ITEM)
        }
    }
    fn step(&mut self, p: &[V]) {
        let t = TYS[self.r.to(6)];
        let num = [Op::Add, Op::Sub, Op::Mul, Op::Div, Op::Min, Op::Max];
        let cmp = [Op::Lt, Op::Le, Op::Eq, Op::Ne];
        let v = match (self.r.to(12), t) {
            (0, Ty::F | Ty::I | Ty::D | Ty::L) => {
                let k = self.r.to(2);
                let m = self.place(p[k], t);
                self.b.load(t, m)
            }
            (1, Ty::F | Ty::I | Ty::D | Ty::L) => {
                let m = self.place(p[1], t);
                let mut x = self.any(t);
                if matches!(t, Ty::F | Ty::D) {
                    // The bits of a not-a-number may differ, and whole numbers are read from here too.
                    let c = self.b.bin(Op::Eq, x, x);
                    let zero = if t == Ty::F { self.b.cf(0.0) } else { self.b.cd(0.0) };
                    x = self.b.sel(c, x, zero);
                }
                return self.b.store(m, x);
            }
            (2, Ty::F | Ty::I | Ty::D | Ty::S | Ty::L | Ty::M) => {
                let c = self.any(if matches!(t, Ty::F | Ty::I | Ty::M) { Ty::M } else { Ty::L });
                let c = if self.b.ty(c) == Ty::L {
                    let ct = [Ty::L, Ty::D, Ty::S][self.r.to(3)];
                    let (x, y) = (self.any(ct), self.any(ct));
                    if self.r.to(4) == 0 {
                        let z = self.b.cl(0);
                        self.b.bin(Op::Ne, c, z)
                    } else {
                        self.b.bin(cmp[self.r.to(4)], x, y)
                    }
                } else {
                    c
                };
                let (x, y) = (self.any(t), self.any(t));
                self.b.sel(c, x, y)
            }
            (3, Ty::F | Ty::D | Ty::S) => {
                let x = self.any(t);
                self.b.un([Op::Sqrt, Op::Floor, Op::Abs, Op::Neg][self.r.to(4)], x)
            }
            (3 | 4, Ty::I | Ty::L) => {
                let x = self.any(t);
                let n = self.r.to(9) as i64;
                let op = [Op::Shl, Op::Shr, Op::Sar][self.r.to(if t == Ty::I { 3 } else { 2 })];
                self.b.shift(op, x, n)
            }
            (5, Ty::F) => match self.r.to(4) {
                0 => {
                    let x = self.any(Ty::I);
                    self.b.cvt(x, Ty::F)
                }
                1 => {
                    let x = self.any(Ty::D);
                    self.b.splat(x)
                }
                2 => {
                    let m = self.place(p[0], Ty::D);
                    self.b.load_splat(m)
                }
                _ => {
                    let x = self.any(Ty::I);
                    let k = self.b.ci(127);
                    let i = self.b.bin(Op::And, x, k);
                    let a = ptr(p[0], 4 * self.r.to(16) as i64, mem::FIXED).idx(i, 4);
                    self.b.gather(a)
                }
            },
            (5, Ty::I) => {
                if self.r.to(2) == 0 {
                    let x = self.any(Ty::L);
                    self.b.splat(x)
                } else {
                    let x = self.any(Ty::F);
                    let (lo, hi) = (self.b.cf(-1e6), self.b.cf(1e6));
                    let x = self.b.bin(Op::Max, x, lo);
                    let x = self.b.bin(Op::Min, x, hi);
                    self.b.cvt(x, Ty::I)
                }
            }
            (5, Ty::D) => {
                let f = [Ty::L, Ty::S][self.r.to(2)];
                let x = self.any(f);
                self.b.cvt(x, Ty::D)
            }
            (5, Ty::S) => {
                let x = self.any(Ty::F);
                if self.r.to(2) == 0 {
                    self.b.lane0(x)
                } else {
                    self.b.hsum(x)
                }
            }
            (5, Ty::L) => match self.r.to(3) {
                0 => {
                    let x = self.any(Ty::M);
                    self.b.bits(x)
                }
                1 => {
                    let x = self.any(Ty::F);
                    self.b.fix_sum(x)
                }
                _ => {
                    let x = self.any(Ty::D);
                    let (lo, hi) = (self.b.cd(-1e9), self.b.cd(1e9));
                    let x = self.b.bin(Op::Max, x, lo);
                    let x = self.b.bin(Op::Min, x, hi);
                    self.b.cvt(x, Ty::L)
                }
            },
            (6, Ty::L | Ty::D) if self.callee.is_some() => {
                let a = vec![
                    p[0],
                    p[1],
                    self.any(Ty::D),
                    self.any(Ty::L),
                    self.any(Ty::D),
                    self.any(Ty::L),
                    self.any(Ty::L),
                    self.any(Ty::L),
                    self.any(Ty::L),
                    self.any(Ty::S),
                ];
                self.b.call(self.callee.unwrap(), a, &[Ty::D], mem::ALL)[0]
            }
            (_, Ty::M) => {
                if self.r.to(2) == 0 {
                    let ct = [Ty::F, Ty::I][self.r.to(2)];
                    let (x, y) = (self.any(ct), self.any(ct));
                    self.b.bin(cmp[self.r.to(4)], x, y)
                } else {
                    let (x, y) = (self.any(Ty::M), self.any(Ty::M));
                    if self.r.to(5) == 0 {
                        self.b.un(Op::Not, x)
                    } else {
                        self.b.bin([Op::And, Op::Or, Op::Xor][self.r.to(3)], x, y)
                    }
                }
            }
            (_, Ty::L) => {
                let (x, y) = (self.any(t), self.any(t));
                let ops = [Op::Add, Op::Sub, Op::Mul, Op::And, Op::Or, Op::Xor, Op::Lt, Op::Below];
                self.b.bin(ops[self.r.to(8)], x, y)
            }
            (_, Ty::I) => {
                let (x, y) = (self.any(t), self.any(t));
                let ops = [Op::Add, Op::Sub, Op::Mul, Op::And, Op::Or, Op::Xor, Op::Min, Op::Max];
                self.b.bin(ops[self.r.to(8)], x, y)
            }
            _ => {
                let (x, y) = (self.any(t), self.any(t));
                self.b.bin(num[self.r.to(6)], x, y)
            }
        };
        self.keep(v);
    }
    fn body(&mut self, p: &[V], n: usize, depth: usize) {
        for _ in 0..n {
            let k = self.r.to(30);
            if k > 1 || depth > 2 {
                self.step(p);
                continue;
            }
            let marks: Vec<usize> = self.have.iter().map(|h| h.len()).collect();
            let undo = |m: &mut Self| m.have.iter_mut().zip(&marks).for_each(|(h, n)| h.truncate(*n));
            let few = 3 + self.r.to(14);
            // Two values travel through the meeting point or round the loop.
            let (t1, t2) = (TYS[self.r.to(6)], TYS[self.r.to(6)]);
            let (x, y) = (self.any(t1), self.any(t2));
            if k == 0 {
                let ct = [Ty::L, Ty::D][self.r.to(2)];
                let (a, c) = (self.any(ct), self.any(ct));
                let ops = [Op::Lt, Op::Le, Op::Eq, Op::Ne];
                let c = self.b.bin(ops[self.r.to(4)], a, c);
                let (yes, no, end) = (self.b.block(), self.b.block(), self.b.block());
                let (q1, q2) = (self.b.param(end, t1), self.b.param(end, t2));
                self.b.br(c, yes, no);
                for side in [yes, no] {
                    self.b.cur = side;
                    self.b.scope();
                    self.b.meet();
                    self.body(p, few, depth + 1);
                    let (x, y) = (self.any(t1), self.any(t2));
                    self.b.jmp(end, vec![x, y]);
                    self.b.scope_end();
                    undo(self);
                }
                self.b.cur = end;
                self.b.meet();
                self.keep(q1);
                self.keep(q2);
            } else {
                let zero = self.b.cl(0);
                let (h, q, id) = self.b.loop_begin(&[zero, x, y]);
                let times = 1 + self.r.to(5) as i64;
                let last = self.b.cl(times);
                let c = self.b.bin(Op::Lt, q[0], last);
                let (go, end) = (self.b.block(), self.b.block());
                self.b.br(c, go, end);
                self.b.cur = go;
                self.keep(q[1]);
                self.keep(q[2]);
                self.body(p, few, depth + 1);
                let (x, y) = (self.any(t1), self.any(t2));
                let one = self.b.cl(1);
                let i = self.b.bin(Op::Add, q[0], one);
                self.b.jmp(h, vec![i, x, y]);
                self.b.loop_end(id);
                undo(self);
                self.b.cur = end;
                self.keep(q[1]);
                self.keep(q[2]);
            }
        }
    }
}
fn make(r: &mut Rng, sym: u32, callee: Option<u32>, size: usize) -> Func {
    let more = [Ty::D, Ty::L, Ty::D, Ty::L, Ty::L, Ty::L, Ty::L, Ty::S];
    let mut tys = vec![Ty::L, Ty::L];
    if callee.is_none() {
        tys.extend(more);
    }
    let b = Build::new("random", sym, &tys, if callee.is_none() { &[Ty::D] } else { &[] });
    let p = b.f.params.clone();
    let mut m = Make { b, r, have: vec![vec![]; 6], callee };
    p[2..].iter().for_each(|v| m.keep(*v));
    m.body(&p[..2], size, 0);
    // Everything still known goes to memory.
    let mut at = 512;
    for t in [Ty::F, Ty::I, Ty::D, Ty::L] {
        for _ in 0..4 {
            let v = m.any(t);
            m.b.store(ptr(p[1], at, mem::ITEM), v);
            at += 64;
        }
    }
    for t in [Ty::M, Ty::S] {
        let v = m.any(t);
        let v = if t == Ty::M { m.b.bits(v) } else { m.b.cvt(v, Ty::D) };
        m.b.store(ptr(p[1], at, mem::ITEM), v);
        at += 64;
    }
    let v = if callee.is_none() { vec![m.any(Ty::D)] } else { vec![] };
    m.b.ret(v);
    m.b.f
}
fn same(a: &[u8], b: &[u8]) -> Result<(), usize> {
    for i in (0..a.len()).step_by(8) {
        if a[i..i + 8] == b[i..i + 8] {
            continue;
        }
        let (x, y) = (f64::from_le_bytes(a[i..i + 8].try_into().unwrap()), f64::from_le_bytes(b[i..i + 8].try_into().unwrap()));
        let half = |s: &[u8]| f32::from_le_bytes(s.try_into().unwrap());
        // Which not-a-number comes out depends on operand order, which nobody promises.
        let ok = |o: usize| {
            a[i + o..i + o + 4] == b[i + o..i + o + 4]
                || half(&a[i + o..i + o + 4]).is_nan() && half(&b[i + o..i + o + 4]).is_nan()
        };
        if !(x.is_nan() && y.is_nan() || ok(0) && ok(4)) {
            return Err(i);
        }
    }
    Ok(())
}
/// Runs `n` random programs starting from `seed`.
pub fn run(seed: u64, n: usize, size: usize) {
    let dir = std::env::temp_dir().join(format!("utter_fuzz_{}_{seed}", std::process::id()));
    std::fs::create_dir_all(&dir).unwrap();
    // One clang run for many programs.
    let mut all = String::new();
    let mut progs = vec![];
    for i in 0..n {
        let mut r = Rng(seed + i as u64);
        let mut m = link::Module::default();
        let (main, helper) = (m.code(), m.code());
        let size = 10 + r.to(size);
        let fs = [make(&mut r, main, Some(helper), size), make(&mut r, helper, None, 12)];
        let code = cdump::dump(&fs, &|s| format!("p{i}_{s}"));
        let head = code.find("extern \"C\"").unwrap();
        all += if i == 0 { &code } else { &code[head..] };
        progs.push((m, fs));
    }
    let (src, so) = (dir.join("a.cpp"), dir.join("a.so"));
    std::fs::write(&src, &all).unwrap();
    let o = std::process::Command::new("clang++")
        .args([
            "-O1",
            "-shared",
            "-fPIC",
            "-w",
            "-march=x86-64-v3",
            "-std=c++20",
            "-ffp-contract=off",
            "-fno-math-errno",
            "-fwrapv",
            "-fno-strict-aliasing",
            "-Wno-psabi",
            "-o",
        ])
        .args([&so, &src])
        .output()
        .unwrap();
    assert!(o.status.success(), "{}", String::from_utf8_lossy(&o.stderr));
    let has_v4 = std::arch::is_x86_feature_detected!("avx512dq") && std::arch::is_x86_feature_detected!("avx512vl");
    #[repr(align(64))]
    struct Room([u8; IN + 2048]);
    unsafe {
        let h = dlopen(CString::new(so.to_str().unwrap()).unwrap().as_ptr(), 2);
        assert!(!h.is_null());
        for (i, (m, fs)) in progs.iter().enumerate() {
            let mut r = Rng(seed + i as u64 + 77);
            let mut input = Box::new(Room([0; IN + 2048]));
            for k in 0..IN / 4 {
                let v: f32 = [0.0, -0.0, 1.5, -2.25, 1e-3, 7.0, 1e9, r.to(1000) as f32 * 0.1 - 50.0][r.to(8)];
                input.0[k * 4..k * 4 + 4].copy_from_slice(&if r.to(3) == 0 {
                    (r.to(200) as i32 - 100).to_le_bytes()
                } else {
                    v.to_le_bytes()
                });
            }
            let mut want = Box::new(Room([0; IN + 2048]));
            let f = dlsym(h, CString::new(format!("p{i}_{}", fs[0].sym)).unwrap().as_ptr());
            let f: extern "C" fn(*const u8, *mut u8) = std::mem::transmute(f);
            f(input.0.as_ptr(), want.0.as_mut_ptr());
            for l in 0..if has_v4 { 2 } else { 1 } {
                for opt in [false, true] {
                    let mut fs = fs.clone();
                    if opt {
                        fs.iter_mut().for_each(optimize);
                    }
                    let (entry, segs) = link::for_tests(&fs, m, l);
                    for (at, b) in &segs {
                        let p = (*at & !4095) as *mut c_void;
                        assert_eq!(mmap(p, b.len() + 8192, 7, 0x32, -1, 0), p);
                        std::ptr::copy_nonoverlapping(b.as_ptr(), *at as *mut u8, b.len());
                    }
                    if std::env::var("UTTER_FUZZ_KEEP").is_ok() {
                        std::fs::write(dir.join("last.bin"), &segs[0].1).unwrap();
                        eprintln!("program {} level {l} optimized {opt}", seed + i as u64);
                    }
                    let mut got = Box::new(Room([0; IN + 2048]));
                    let f: extern "C" fn(*const u8, *mut u8) = std::mem::transmute(entry as *const u8);
                    f(input.0.as_ptr(), got.0.as_mut_ptr());
                    if let Err(at) = same(&got.0, &want.0) {
                        std::fs::write(dir.join("bad.bin"), &segs[0].1).unwrap();
                        std::fs::write(dir.join("bad.cpp"), cdump::dump(&fs, &|s| format!("p_{s}"))).unwrap();
                        panic!("program {} differs at byte {at}, level {l}, optimized {opt}: got {:02x?}, wanted {:02x?}; files in {}", seed + i as u64, &got.0[at..at + 8], &want.0[at..at + 8], dir.display());
                    }
                    for (at, b) in &segs {
                        munmap((*at & !4095) as *mut c_void, b.len() + 8192);
                    }
                }
            }
        }
    }
    std::fs::remove_dir_all(&dir).ok();
}
/// `UTTER_FUZZ=1000 cargo test --release fuzz` tries more; every program names its seed when it fails.
#[test]
fn compiled_code_agrees_with_clang() {
    let n = std::env::var("UTTER_FUZZ").ok().and_then(|n| n.parse().ok()).unwrap_or(120);
    run(1, n, 60);
}
