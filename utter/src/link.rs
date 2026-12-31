//! Joins compiled code with the ready-made runtime image and writes the finished Linux executable.
//!
//! Every part has a fixed address, so programs start without any loading work:
//!   image for AVX2      from 0x0040_0000, its compiled code from 0x0800_0000
//!   image for AVX-512   from 0x1000_0000, its compiled code from 0x1800_0000
//!   memory of the game  from 0x2000_0000 (up to 1.5 GB, shared by both)
use crate::{asm::Reloc, ir, say, say::Say, x86};
use std::collections::HashMap;

/// The runtime for each processor level, built by build.rs.
const IMAGES: [&[u8]; 2] =
    [include_bytes!(concat!(env!("OUT_DIR"), "/v3.elf")), include_bytes!(concat!(env!("OUT_DIR"), "/v4.elf"))];
const CODE_AT: [u64; 2] = [0x0800_0000, 0x1800_0000];
const STUB_AT: u64 = 0x0030_0000;
const ROOM_AT: u64 = 0x2000_0000;
const ROOM_END: u64 = 0x7fff_0000;
const PAGE: u64 = 4096;

#[derive(Clone, Copy, PartialEq, Debug)]
pub enum Cpu {
    /// AVX2 and AVX-512, chosen when the program starts
    Any,
    V3,
    V4,
}
#[derive(Clone, Copy, PartialEq, Debug)]
enum Sym {
    /// a function or table of the runtime
    Runtime(usize),
    Code(usize),
    Blob(usize),
    /// memory that starts as zeros
    Room(u64),
}
#[derive(Clone)]
struct Blob {
    bytes: Vec<u8>,
    align: usize,
    relocs: Vec<(usize, u32, i64)>,
    writable: bool,
}
#[derive(Clone, Default)]
pub struct Module {
    syms: Vec<Sym>,
    names: Vec<String>,
    by_name: HashMap<String, u32>,
    consts: HashMap<Vec<u8>, u32>,
    blobs: Vec<Blob>,
    codes: usize,
    room: u64,
    /// changes to the runtime's own tables: name, offset, value
    patches: Vec<(String, usize, Patch)>,
}
#[derive(Clone)]
pub enum Patch {
    Bytes(Vec<u8>),
    Addr(u32, i64),
}
impl Default for Sym {
    fn default() -> Self {
        Sym::Room(0)
    }
}
impl Module {
    fn sym(&mut self, s: Sym) -> u32 {
        self.syms.push(s);
        self.syms.len() as u32 - 1
    }
    pub fn runtime(&mut self, name: &str) -> u32 {
        if let Some(s) = self.by_name.get(name) {
            return *s;
        }
        self.names.push(name.into());
        let s = self.sym(Sym::Runtime(self.names.len() - 1));
        self.by_name.insert(name.into(), s);
        s
    }
    pub fn runtime_name(&self, s: u32) -> Option<&str> {
        match self.syms[s as usize] {
            Sym::Runtime(i) => Some(&self.names[i]),
            _ => None,
        }
    }
    pub fn code(&mut self) -> u32 {
        self.codes += 1;
        self.sym(Sym::Code(self.codes - 1))
    }
    /// Read-only bytes; equal ones are kept once.
    pub fn constant(&mut self, b: &[u8]) -> u32 {
        if let Some(s) = self.consts.get(b) {
            return *s;
        }
        let align = b.len().next_power_of_two().min(64);
        let s = self.blob(b.to_vec(), align, vec![]);
        self.consts.insert(b.to_vec(), s);
        s
    }
    pub fn blob(&mut self, bytes: Vec<u8>, align: usize, relocs: Vec<(usize, u32, i64)>) -> u32 {
        self.blobs.push(Blob { bytes, align, relocs, writable: false });
        self.sym(Sym::Blob(self.blobs.len() - 1))
    }
    pub fn room(&mut self, bytes: usize, align: u64) -> u32 {
        self.room = (self.room + align - 1) & !(align - 1);
        let s = self.sym(Sym::Room(self.room));
        self.room += bytes as u64;
        s
    }
    pub fn memory(&self) -> u64 {
        self.room
    }
    pub fn patch(&mut self, name: &str, at: usize, p: Patch) {
        self.patches.push((name.into(), at, p));
    }
}

struct Seg {
    at: u64,
    bytes: Vec<u8>,
    memory: u64,
    flags: u32,
}
struct Image {
    segs: Vec<Seg>,
    entry: u64,
    names: HashMap<String, u64>,
}
fn word<const N: usize>(b: &[u8], at: usize) -> u64 {
    let mut v = [0; 8];
    v[..N].copy_from_slice(&b[at..at + N]);
    u64::from_le_bytes(v)
}
impl Image {
    fn read(b: &[u8]) -> Image {
        let (ph, sh) = (word::<8>(b, 32) as usize, word::<8>(b, 40) as usize);
        let segs = (0..word::<2>(b, 56) as usize)
            .map(|i| ph + i * 56)
            .filter(|p| word::<4>(b, *p) == 1)
            .map(|p| {
                let (from, len) = (word::<8>(b, p + 8) as usize, word::<8>(b, p + 32) as usize);
                Seg {
                    at: word::<8>(b, p + 16),
                    bytes: b[from..from + len].to_vec(),
                    memory: word::<8>(b, p + 40),
                    flags: word::<4>(b, p + 4) as u32,
                }
            })
            .collect();
        let section = |i: usize| (word::<8>(b, sh + i * 64 + 24) as usize, word::<8>(b, sh + i * 64 + 32) as usize);
        let mut names = HashMap::new();
        for i in 0..word::<2>(b, 60) as usize {
            if word::<4>(b, sh + i * 64 + 4) != 2 {
                continue;
            }
            let (from, len) = section(i);
            let (text, _) = section(word::<4>(b, sh + i * 64 + 40) as usize);
            for s in (from..from + len).step_by(24) {
                let n = &b[text + word::<4>(b, s) as usize..];
                let n = String::from_utf8_lossy(&n[..n.iter().position(|c| *c == 0).unwrap()]).into_owned();
                if n.starts_with("rt_") || n.starts_with("g_") {
                    names.insert(n, word::<8>(b, s + 8));
                }
            }
        }
        Image { segs, entry: word::<8>(b, 24), names }
    }
}

/// Compiles everything for the processors asked for and returns the executable file.
pub fn executable(funcs: &[ir::Func], module: &Module, cpu: Cpu) -> Result<Vec<u8>, Say> {
    if ROOM_AT + module.room > ROOM_END {
        let gb = format!("{:.1}", module.room as f64 / 1e9);
        return Err(say!("the things of this program need {} GB of memory; the most a program can have is 1.6 GB", gb));
    }
    let levels: &[usize] = match cpu {
        Cpu::Any => &[0, 1],
        Cpu::V3 => &[0],
        Cpu::V4 => &[1],
    };
    let done: Vec<(Vec<Seg>, u64)> = std::thread::scope(|s| {
        let jobs: Vec<_> = levels.iter().map(|l| s.spawn(move || level(funcs, module, *l))).collect();
        jobs.into_iter().map(|j| j.join().unwrap()).collect::<Result<_, Say>>()
    })?;
    let entries: Vec<u64> = done.iter().map(|d| d.1).collect();
    let mut segs: Vec<Seg> = done.into_iter().flat_map(|d| d.0).collect();
    segs.push(stub(levels, &entries));
    if module.room > 0 {
        segs.push(Seg { at: ROOM_AT, bytes: vec![], memory: module.room, flags: 6 });
    }
    segs.sort_by_key(|s| s.at);
    Ok(write(&segs, STUB_AT + 0x1000))
}
/// Compiles a function on each processor core at a time and returns the results in order.
fn compile_all(funcs: &[ir::Func], v4: bool, m: &mut Module) -> Vec<(Vec<u8>, Vec<Reloc>)> {
    funcs.iter().map(|f| x86::compile(f, v4, m)).collect()
}
fn level(funcs: &[ir::Func], module: &Module, l: usize) -> Result<(Vec<Seg>, u64), Say> {
    let mut m = module.clone();
    let mut image = Image::read(IMAGES[l]);
    let code = compile_all(funcs, l == 1, &mut m);
    let mut place = vec![0u64; m.syms.len()];
    let up = |a: u64, n: u64| (a + n - 1) & !(n - 1);
    // Code, then constants from the widest to the narrowest.
    let mut at = CODE_AT[l];
    let mut code_at = vec![0; m.codes];
    for (f, (b, _)) in funcs.iter().zip(&code) {
        at = up(at, 32);
        let Sym::Code(i) = m.syms[f.sym as usize] else { unreachable!() };
        code_at[i] = at;
        at += b.len() as u64;
    }
    let code_end = at;
    let consts_at = up(at, PAGE) + at % PAGE;
    at = consts_at;
    let mut blob_at = vec![0; m.blobs.len()];
    let mut by_align: Vec<usize> = (0..m.blobs.len()).collect();
    by_align.sort_by_key(|i| std::cmp::Reverse(m.blobs[*i].align));
    for i in &by_align {
        at = up(at, m.blobs[*i].align as u64);
        blob_at[*i] = at;
        at += m.blobs[*i].bytes.len() as u64;
    }
    let consts_end = at + 64; // reading past the last constant stays inside
    for (i, s) in m.syms.iter().enumerate() {
        place[i] = match s {
            Sym::Runtime(n) => {
                *image.names.get(&m.names[*n]).ok_or_else(|| say!("internal: the runtime has no {}", m.names[*n].clone()))?
            }
            Sym::Code(c) => code_at[*c],
            Sym::Blob(b) => blob_at[*b],
            Sym::Room(o) => ROOM_AT + o,
        };
    }
    let mut text = vec![0xcc; (code_end - CODE_AT[l]) as usize];
    for (f, (b, relocs)) in funcs.iter().zip(&code) {
        let from = place[f.sym as usize];
        let o = (from - CODE_AT[l]) as usize;
        text[o..o + b.len()].copy_from_slice(b);
        for r in relocs {
            let to = place[r.sym as usize] as i64 + r.add;
            let v = if r.rel { to - (from as i64 + r.at as i64 + 4) } else { to };
            let v = i32::try_from(v).map_err(|_| "internal: an address does not fit")?;
            text[o + r.at..o + r.at + 4].copy_from_slice(&v.to_le_bytes());
        }
    }
    let mut consts = vec![0; (consts_end - consts_at) as usize];
    for (i, b) in m.blobs.iter().enumerate() {
        debug_assert!(!b.writable);
        let o = (blob_at[i] - consts_at) as usize;
        consts[o..o + b.bytes.len()].copy_from_slice(&b.bytes);
        for (at, s, add) in &b.relocs {
            consts[o + at..o + at + 8].copy_from_slice(&(place[*s as usize] as i64 + add).to_le_bytes());
        }
    }
    for (name, off, p) in &m.patches {
        let a = image.names.get(name).ok_or_else(|| say!("internal: the runtime has no {}", name.clone()))? + *off as u64;
        let b = match p {
            Patch::Bytes(b) => b.clone(),
            Patch::Addr(s, add) => (place[*s as usize] as i64 + add).to_le_bytes().to_vec(),
        };
        let s = image
            .segs
            .iter_mut()
            .find(|s| a >= s.at && a + b.len() as u64 <= s.at + s.bytes.len() as u64)
            .ok_or_else(|| say!("internal: {} is not in the file", name.clone()))?;
        let o = (a - s.at) as usize;
        s.bytes[o..o + b.len()].copy_from_slice(&b);
    }
    let mut segs = image.segs;
    segs.push(Seg { at: CODE_AT[l], memory: text.len() as u64, bytes: text, flags: 5 });
    segs.push(Seg { at: consts_at, memory: consts.len() as u64, bytes: consts, flags: 4 });
    Ok((segs, image.entry))
}
/// The first code to run: asks the processor what it can do and picks the matching program.
fn stub(levels: &[usize], entries: &[u64]) -> Seg {
    let mut b: Vec<u8> = vec![];
    let sorry = b"This program needs a processor with AVX2 (Intel from 2013, AMD from 2015).\n".to_vec();
    let sorry4 = b"This program was built for processors with AVX-512. Build it with --cpu any to run it everywhere.\n".to_vec();
    let base = STUB_AT + 0x1000;
    // Bits of leaf 7 ebx: AVX2 5, BMI1 3, BMI2 8, AVX-512 F 16, DQ 17, CD 28, BW 30, VL 31. Leaf 1 ecx: FMA 12, saved state 27, AVX 28.
    b.extend([0xb8, 1, 0, 0, 0, 0x31, 0xc9, 0x0f, 0xa2]); // cpuid(1)
    b.extend([0x81, 0xe1]);
    b.extend((1u32 << 12 | 1 << 27 | 1 << 28).to_le_bytes()); // and ecx, wanted
    b.extend([0x81, 0xf9]);
    b.extend((1u32 << 12 | 1 << 27 | 1 << 28).to_le_bytes()); // cmp ecx, wanted
    let mut fail = vec![];
    b.extend([0x0f, 0x85]);
    fail.push(b.len());
    b.extend([0; 4]);
    b.extend([0x31, 0xc9, 0x0f, 0x01, 0xd0, 0x41, 0x89, 0xc0]); // xgetbv -> r8d
    b.extend([0x31, 0xc9, 0xb8, 7, 0, 0, 0, 0x0f, 0xa2]); // cpuid(7) -> ebx
    let check = |b: &mut Vec<u8>, cpu: u32, state: u8, entry: u64| {
        b.extend([0x89, 0xd8, 0x25]);
        b.extend(cpu.to_le_bytes()); // mov eax, ebx; and eax, cpu
        b.push(0x3d);
        b.extend(cpu.to_le_bytes()); // cmp eax, cpu
        b.extend([0x75, 0]);
        let a = b.len();
        b.extend([0x44, 0x89, 0xc0, 0x25, state, 0, 0, 0, 0x3d, state, 0, 0, 0]); // eax = r8d & state; cmp
        b.extend([0x75, 0]);
        let c = b.len();
        b.push(0xe9);
        let at = base + b.len() as u64 + 4;
        b.extend((entry.wrapping_sub(at) as u32).to_le_bytes());
        for f in [a, c] {
            b[f - 1] = (b.len() - f) as u8;
        }
    };
    for (l, e) in levels.iter().zip(entries).rev() {
        if *l == 1 {
            check(&mut b, 1 << 5 | 1 << 3 | 1 << 8 | 1 << 16 | 1 << 17 | 1 << 28 | 1 << 30 | 1 << 31, 0xe6u8, *e);
        } else {
            check(&mut b, 1 << 5 | 1 << 3 | 1 << 8, 6, *e);
        }
    }
    for f in fail {
        let d = (b.len() - f - 4) as i32;
        b[f..f + 4].copy_from_slice(&d.to_le_bytes());
    }
    let sorry = if levels == [1] { sorry4 } else { sorry };
    // write(2, sorry), exit(4)
    b.extend([0xb8, 1, 0, 0, 0, 0xbf, 2, 0, 0, 0, 0xbe]);
    let at = b.len();
    b.extend([0; 4]);
    b.push(0xba);
    b.extend((sorry.len() as u32).to_le_bytes());
    b.extend([0x0f, 0x05, 0xb8, 231, 0, 0, 0, 0xbf, 4, 0, 0, 0, 0x0f, 0x05]);
    let text = (base + b.len() as u64) as u32;
    b[at..at + 4].copy_from_slice(&text.to_le_bytes());
    b.extend(sorry);
    Seg { at: base, memory: b.len() as u64, bytes: b, flags: 5 }
}
fn write(segs: &[Seg], entry: u64) -> Vec<u8> {
    let mut o: Vec<u8> = vec![0x7f, b'E', b'L', b'F', 2, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 2, 0, 62, 0, 1, 0, 0, 0];
    o.extend(entry.to_le_bytes());
    o.extend(64u64.to_le_bytes());
    o.extend(0u64.to_le_bytes());
    o.extend([0, 0, 0, 0, 64, 0, 56, 0]);
    o.extend((segs.len() as u16 + 1).to_le_bytes());
    o.extend([64, 0, 0, 0, 0, 0]);
    let mut at = o.len() as u64 + 56 * (segs.len() as u64 + 1);
    let mut body: Vec<u8> = vec![];
    let head = at;
    for s in segs {
        // The file position and the address must agree within a page.
        let pad = if s.bytes.is_empty() { 0 } else { s.at.wrapping_sub(at) % PAGE };
        body.resize(body.len() + pad as usize, 0);
        at += pad;
        o.extend(1u32.to_le_bytes());
        o.extend(s.flags.to_le_bytes());
        for v in [if s.bytes.is_empty() { s.at % PAGE } else { at }, s.at, s.at, s.bytes.len() as u64, s.memory, PAGE] {
            o.extend(v.to_le_bytes());
        }
        body.extend(&s.bytes);
        at += s.bytes.len() as u64;
    }
    // The stack holds data only.
    o.extend(0x6474_e551u32.to_le_bytes());
    o.extend(6u32.to_le_bytes());
    o.extend([0; 40]);
    o.extend(16u64.to_le_bytes());
    debug_assert_eq!(o.len() as u64, head);
    o.extend(body);
    o
}
/// The compiled code and constants alone, with their addresses.
#[cfg(test)]
pub fn for_tests(funcs: &[ir::Func], module: &Module, l: usize) -> (u64, Vec<(u64, Vec<u8>)>) {
    let (segs, _) = level(funcs, module, l).unwrap();
    let n = segs.len();
    (CODE_AT[l], segs.into_iter().skip(n - 2).map(|s| (s.at, s.bytes)).collect())
}
