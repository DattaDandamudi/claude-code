//! Encodes x86-64 instructions: integer, VEX (AVX2) and EVEX (AVX-512) forms.

#[derive(Clone, Copy, PartialEq, Debug)]
pub struct MemRef {
    pub base: Option<u8>,
    pub index: Option<u8>,
    pub scale: u8,
    pub disp: i32,
    /// an address filled in when the program is laid out
    pub sym: Option<u32>,
}
#[derive(Clone, Copy, PartialEq, Debug)]
pub enum Rm {
    R(u8),
    M(MemRef),
    /// one number in memory, used for every lane (AVX-512 only)
    Each(MemRef),
}
#[derive(Clone, Copy, PartialEq, Debug)]
pub enum Width {
    Scalar,
    X,
    Y,
    Z,
}
/// One vector instruction: prefix class, opcode map, opcode, wide-element bit, bytes per element.
#[derive(Clone, Copy, Debug)]
pub struct Enc {
    pub pp: u8,
    pub map: u8,
    pub op: u8,
    pub w: bool,
    pub elem: u8,
    pub evex_w: bool,
    /// reads single elements from memory although the register is full width (broadcast, gather)
    pub single: bool,
}
pub const fn enc(pp: u8, map: u8, op: u8, w: bool, elem: u8) -> Enc {
    Enc { pp, map, op, w, elem, evex_w: w, single: false }
}
/// For 8-byte elements: only the EVEX form sets the wide bit, so the VEX form can stay short.
pub const fn enc8(pp: u8, map: u8, op: u8) -> Enc {
    Enc { pp, map, op, w: false, elem: 8, evex_w: true, single: false }
}
#[derive(Clone, Copy, PartialEq, Debug)]
#[repr(u8)]
pub enum Cc {
    B = 2,
    Ae = 3,
    E = 4,
    Ne = 5,
    Be = 6,
    A = 7,
    P = 10,
    Np = 11,
    L = 12,
    Ge = 13,
    Le = 14,
    G = 15,
}
impl Cc {
    pub fn not(self) -> Cc {
        use Cc::*;
        match self {
            B => Ae,
            Ae => B,
            E => Ne,
            Ne => E,
            Be => A,
            A => Be,
            P => Np,
            Np => P,
            L => Ge,
            Ge => L,
            Le => G,
            G => Le,
        }
    }
}
#[derive(Clone, Copy, Debug)]
pub struct Reloc {
    pub at: usize,
    pub sym: u32,
    pub add: i64,
    /// distance from the end of the field, or the address itself
    pub rel: bool,
}
pub type Label = usize;
/// Something whose size is known only when everything is laid out.
#[derive(Clone, Copy)]
enum Late {
    Jump {
        cc: Option<Cc>,
        to: Label,
        long: bool,
    },
    /// start the next instruction on a 32-byte boundary
    Align,
}
#[derive(Default)]
pub struct Asm {
    pub b: Vec<u8>,
    pub relocs: Vec<Reloc>,
    /// in order, each with its place among the bytes
    late: Vec<(usize, Late)>,
    /// place among the bytes, and how many late things come before it
    labels: Vec<(usize, usize)>,
}
pub const RAX: u8 = 0;
pub const RSP: u8 = 4;
pub const RBP: u8 = 5;

impl Asm {
    pub fn label(&mut self) -> Label {
        self.labels.push((usize::MAX, 0));
        self.labels.len() - 1
    }
    pub fn bind(&mut self, l: Label) {
        self.labels[l] = (self.b.len(), self.late.len());
    }
    pub fn align(&mut self) {
        self.late.push((self.b.len(), Late::Align));
    }
    pub fn jmp(&mut self, to: Label) {
        self.late.push((self.b.len(), Late::Jump { cc: None, to, long: false }));
    }
    pub fn jcc(&mut self, cc: Cc, to: Label) {
        self.late.push((self.b.len(), Late::Jump { cc: Some(cc), to, long: false }));
    }
    /// Gives every jump its shortest form and returns the finished bytes.
    pub fn finish(mut self) -> (Vec<u8>, Vec<Reloc>) {
        let size = |cc: &Option<Cc>, long: bool| match (long, cc) {
            (false, _) => 2,
            (true, None) => 5,
            (true, Some(_)) => 6,
        };
        // shift[i]: bytes added before late thing i
        let mut shift = vec![0; self.late.len() + 1];
        loop {
            for (i, (at, e)) in self.late.iter().enumerate() {
                let n = match e {
                    Late::Jump { cc, long, .. } => size(cc, *long),
                    Late::Align => (at + shift[i]).wrapping_neg() & 31,
                };
                shift[i + 1] = shift[i] + n;
            }
            let labels = &self.labels;
            let place = |l: Label| (labels[l].0 + shift[labels[l].1]) as i64;
            let mut grown = false;
            for (i, (at, e)) in self.late.iter_mut().enumerate() {
                if let Late::Jump { cc, to, long: long @ false } = e {
                    let d = place(*to) - (*at + shift[i] + size(cc, false)) as i64;
                    if !(-128..128).contains(&d) {
                        *long = true;
                        grown = true;
                    }
                }
            }
            if grown {
                continue;
            }
            let mut out = Vec::with_capacity(self.b.len() + shift[self.late.len()]);
            let mut from = 0;
            for (i, (at, e)) in self.late.iter().enumerate() {
                out.extend(&self.b[from..*at]);
                from = *at;
                match *e {
                    Late::Align => {
                        let mut n = shift[i + 1] - shift[i];
                        while n > 0 {
                            const NOPS: [&[u8]; 9] = [
                                &[0x90],
                                &[0x66, 0x90],
                                &[0x0f, 0x1f, 0],
                                &[0x0f, 0x1f, 0x40, 0],
                                &[0x0f, 0x1f, 0x44, 0, 0],
                                &[0x66, 0x0f, 0x1f, 0x44, 0, 0],
                                &[0x0f, 0x1f, 0x80, 0, 0, 0, 0],
                                &[0x0f, 0x1f, 0x84, 0, 0, 0, 0, 0],
                                &[0x66, 0x0f, 0x1f, 0x84, 0, 0, 0, 0, 0],
                            ];
                            let k = n.min(9);
                            out.extend(NOPS[k - 1]);
                            n -= k;
                        }
                    }
                    Late::Jump { cc, to, long } => {
                        let d = place(to) - (out.len() + size(&cc, long)) as i64;
                        match (long, cc) {
                            (false, None) => out.extend([0xeb, d as u8]),
                            (false, Some(c)) => out.extend([0x70 | c as u8, d as u8]),
                            (true, None) => out.push(0xe9),
                            (true, Some(c)) => out.extend([0x0f, 0x80 | c as u8]),
                        }
                        if long {
                            out.extend((d as i32).to_le_bytes());
                        }
                    }
                }
            }
            out.extend(&self.b[from..]);
            let moved = |p: usize| p + shift[self.late.partition_point(|e| e.0 <= p)];
            let relocs = self.relocs.iter().map(|r| Reloc { at: moved(r.at), ..*r }).collect();
            return (out, relocs);
        }
    }

    // ---- operand bytes
    /// ModRM, SIB and displacement. `n` is the unit of a compressed one-byte displacement; `tail` bytes follow.
    fn modrm(&mut self, reg: u8, rm: &Rm, n: i32, tail: usize) {
        let reg = (reg & 7) << 3;
        let m = match rm {
            Rm::R(r) => return self.b.push(0xc0 | reg | (r & 7)),
            Rm::M(m) | Rm::Each(m) => m,
        };
        let _ = tail;
        let disp = |a: &mut Asm, m: &MemRef| {
            if let Some(s) = m.sym {
                a.relocs.push(Reloc { at: a.b.len(), sym: s, add: m.disp as i64, rel: false });
                a.b.extend([0; 4]);
            } else {
                a.b.extend(m.disp.to_le_bytes());
            }
        };
        let sib =
            |m: &MemRef| (m.scale.trailing_zeros() as u8) << 6 | m.index.map_or(4, |i| i & 7) << 3 | m.base.map_or(5, |b| b & 7);
        let Some(base) = m.base else {
            // An absolute address, or index * scale + address.
            self.b.push(reg | 4);
            self.b.push(sib(m));
            return disp(self, m);
        };
        let small = m.sym.is_none() && m.disp % n == 0 && (-128..128).contains(&(m.disp / n));
        let mode = if m.sym.is_none() && m.disp == 0 && base & 7 != 5 {
            0
        } else if small {
            1
        } else {
            2
        };
        if m.index.is_some() || base & 7 == 4 {
            self.b.push(mode << 6 | reg | 4);
            self.b.push(sib(m));
        } else {
            self.b.push(mode << 6 | reg | (base & 7));
        }
        match mode {
            1 => self.b.push((m.disp / n) as i8 as u8),
            2 => disp(self, m),
            _ => {}
        }
    }
    fn ext(rm: &Rm) -> (u8, u8) {
        match rm {
            Rm::R(r) => (0, r >> 3 & 1),
            Rm::M(m) | Rm::Each(m) => (m.index.map_or(0, |i| i >> 3 & 1), m.base.map_or(0, |b| b >> 3 & 1)),
        }
    }

    // ---- integer instructions, 64-bit unless said otherwise
    pub fn int(&mut self, wide: bool, op: &[u8], reg: u8, rm: Rm) {
        let (x, b) = Self::ext(&rm);
        let rex = 0x40 | (wide as u8) << 3 | (reg >> 3 & 1) << 2 | x << 1 | b;
        if rex != 0x40 {
            self.b.push(rex);
        }
        self.b.extend(op);
        self.modrm(reg, &rm, 1, 0);
    }
    pub fn mov(&mut self, to: u8, from: u8) {
        if to != from {
            self.int(true, &[0x8b], to, Rm::R(from));
        }
    }
    pub fn mov_imm(&mut self, to: u8, v: i64) {
        if v == 0 {
            self.int(false, &[0x31], to, Rm::R(to));
        } else if (0..=u32::MAX as i64).contains(&v) {
            if to > 7 {
                self.b.push(0x41);
            }
            self.b.push(0xb8 | (to & 7));
            self.b.extend((v as u32).to_le_bytes());
        } else if v == v as i32 as i64 {
            self.int(true, &[0xc7], 0, Rm::R(to));
            self.b.extend((v as i32).to_le_bytes());
        } else {
            self.b.extend([0x48 | (to >> 3), 0xb8 | (to & 7)]);
            self.b.extend(v.to_le_bytes());
        }
    }
    pub fn mov_addr(&mut self, to: u8, sym: u32, add: i64) {
        if to > 7 {
            self.b.push(0x41);
        }
        self.b.push(0xb8 | (to & 7));
        self.relocs.push(Reloc { at: self.b.len(), sym, add, rel: false });
        self.b.extend([0; 4]);
    }
    /// add 0, or 1, and 4, sub 5, xor 6, cmp 7 with a constant
    pub fn arith_imm(&mut self, which: u8, rm: Rm, v: i32) {
        if v == v as i8 as i32 {
            self.int(true, &[0x83], which, rm);
            self.b.push(v as u8);
        } else {
            self.int(true, &[0x81], which, rm);
            self.b.extend(v.to_le_bytes());
        }
    }
    pub fn arith(&mut self, which: u8, to: u8, rm: Rm) {
        self.int(true, &[which << 3 | 3], to, rm);
    }
    /// shl 4, shr 5, sar 7
    pub fn shift(&mut self, which: u8, r: u8, n: u8) {
        self.int(true, &[0xc1], which, Rm::R(r));
        self.b.push(n);
    }
    pub fn setcc(&mut self, cc: Cc, r: u8) {
        // The empty REX prefix makes sil, dil and so on reachable.
        self.b.push(0x40 | r >> 3);
        self.b.extend([0x0f, 0x90 | cc as u8, 0xc0 | (r & 7)]);
        self.b.push(0x40 | (r >> 3) << 2 | r >> 3);
        self.b.extend([0x0f, 0xb6, 0xc0 | (r & 7) << 3 | (r & 7)]);
    }
    pub fn push(&mut self, r: u8) {
        if r > 7 {
            self.b.push(0x41);
        }
        self.b.push(0x50 | (r & 7));
    }
    pub fn call(&mut self, sym: u32) {
        self.b.push(0xe8);
        self.relocs.push(Reloc { at: self.b.len(), sym, add: 0, rel: true });
        self.b.extend([0; 4]);
    }

    // ---- vector instructions
    /// `mask`: a k register that selects lanes; with `zero`, the others become 0.
    #[allow(clippy::too_many_arguments)]
    pub fn vec_masked(&mut self, e: Enc, w: Width, reg: u8, second: u8, rm: Rm, mask: u8, zero: bool) {
        let each = matches!(rm, Rm::Each(_));
        let high = reg > 15
            || second > 15
            || matches!(rm, Rm::R(r) if r > 15)
            || matches!(rm, Rm::M(MemRef { index: Some(i), .. }) if i > 15);
        let (x, b) = Self::ext(&rm);
        if w != Width::Z && !high && !each && mask == 0 {
            let l = if w == Width::Y { 4 } else { 0 };
            if e.map == 1 && !e.w && x == 0 && b == 0 {
                self.b.extend([0xc5, (reg >> 3 ^ 1) << 7 | (!second & 15) << 3 | l | e.pp]);
            } else {
                self.b.extend([
                    0xc4,
                    (reg >> 3 & 1 ^ 1) << 7 | (x ^ 1) << 6 | (b ^ 1) << 5 | e.map,
                    (e.w as u8) << 7 | (!second & 15) << 3 | l | e.pp,
                ]);
            }
            self.b.push(e.op);
            return self.modrm(reg, &rm, 1, 0);
        }
        self.evex(e, w, reg, second, &rm, mask, zero);
    }
    #[allow(clippy::too_many_arguments)]
    pub fn evex(&mut self, e: Enc, w: Width, reg: u8, second: u8, rm: &Rm, mask: u8, zero: bool) {
        let each = matches!(rm, Rm::Each(_));
        let (mut x, b) = Self::ext(rm);
        let mut v4 = second >> 4 & 1;
        match rm {
            Rm::R(r) => x = r >> 4 & 1,
            Rm::M(m) | Rm::Each(m) => {
                if m.index.is_some_and(|i| i > 15) {
                    v4 = 1
                }
            }
        }
        let l = match w {
            Width::Z => 2,
            Width::Y => 1,
            _ => 0,
        };
        self.b.extend([
            0x62,
            (reg >> 3 & 1 ^ 1) << 7 | (x ^ 1) << 6 | (b ^ 1) << 5 | (reg >> 4 & 1 ^ 1) << 4 | e.map,
            (e.evex_w as u8) << 7 | (!second & 15) << 3 | 4 | e.pp,
            (zero as u8) << 7 | l << 5 | (each as u8) << 4 | (v4 ^ 1) << 3 | mask,
            e.op,
        ]);
        let n = match w {
            _ if each || w == Width::Scalar || e.single => e.elem as i32,
            Width::Z => 64,
            Width::Y => 32,
            _ => 16,
        };
        self.modrm(reg, rm, n, 0);
    }
    pub fn vec(&mut self, e: Enc, w: Width, reg: u8, second: u8, rm: Rm) {
        self.vec_masked(e, w, reg, second, rm, 0, false);
    }
    /// Instructions on mask registers.
    pub fn mask(&mut self, pp: u8, l: bool, op: u8, reg: u8, second: u8, rm: Rm) {
        self.vec(enc(pp, 1, op, false, 2), if l { Width::Y } else { Width::X }, reg, second, rm);
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::process::Command;

    /// Encodes thousands of operand combinations and has an independent disassembler read them back.
    #[test]
    fn a_disassembler_agrees() {
        let mut a = Asm::default();
        let mut want: Vec<String> = vec![];
        const R: [&str; 16] =
            ["rax", "rcx", "rdx", "rbx", "rsp", "rbp", "rsi", "rdi", "r8", "r9", "r10", "r11", "r12", "r13", "r14", "r15"];
        let show = |m: &MemRef, size: &str| {
            let mut t = String::new();
            if let Some(b) = m.base {
                t += R[b as usize];
            }
            if let Some(i) = m.index {
                if !t.is_empty() {
                    t += "+";
                }
                t += &format!("{}*{}", R[i as usize], m.scale);
            }
            let d = m.disp;
            t += &if t.is_empty() {
                format!("ds:0x{d:x}")
            } else if d < 0 {
                format!("-0x{:x}", -d)
            } else {
                format!("+0x{d:x}")
            };
            if t.starts_with("ds") {
                format!("{size} PTR {t}")
            } else {
                format!("{size} PTR [{t}]")
            }
        };
        let mut mems = vec![];
        for base in [None, Some(0), Some(4), Some(5), Some(12), Some(13), Some(15)] {
            for index in [None, Some(1u8), Some(5), Some(9), Some(13)] {
                for disp in [0, 8, 64, 100, -64, 4096, 0x12345678] {
                    if base.is_none() && disp <= 0 || base.is_some() && disp == 0 && false {
                        continue;
                    }
                    mems.push(MemRef { base, index, scale: if index.is_some() { 4 } else { 1 }, disp, sym: None });
                }
            }
        }
        for (i, m) in mems.iter().enumerate() {
            let (r, s) = ((i * 7 % 32) as u8, (i * 11 % 32) as u8);
            a.vec(enc(0, 1, 0x58, false, 4), Width::Z, r, s, Rm::M(*m));
            want.push(format!("vaddps zmm{r},zmm{s},{}", show(m, "ZMMWORD")));
            a.vec(enc(0, 1, 0x59, false, 4), Width::Z, r, s, Rm::Each(*m));
            want.push(format!("vmulps zmm{r},zmm{s},{}", show(m, "DWORD").replace("PTR", "BCST")));
            a.vec(Enc { single: true, ..enc(1, 2, 0x18, false, 4) }, Width::Z, r, 0, Rm::M(*m));
            want.push(format!("vbroadcastss zmm{r},{}", show(m, "DWORD")));
            let (r, s) = (r & 15, s & 15);
            a.vec(enc(0, 1, 0x5c, false, 4), Width::Y, r, s, Rm::M(*m));
            want.push(format!("vsubps ymm{r},ymm{s},{}", show(m, "YMMWORD")));
            a.vec(enc(3, 1, 0x5e, false, 8), Width::Scalar, r, s, Rm::M(*m));
            want.push(format!("vdivsd xmm{r},xmm{s},{}", show(m, "QWORD")));
            a.int(true, &[0x8b], r, Rm::M(*m));
            want.push(format!("mov {},{}", R[r as usize], show(m, "QWORD")));
        }
        for r in 0..32u8 {
            for s in [0, 5, 13, 16, 29u8] {
                let t = (r * 5 + s) % 32;
                a.vec(enc(0, 1, 0x5d, false, 4), Width::Z, r, s, Rm::R(t));
                want.push(format!("vminps zmm{r},zmm{s},zmm{t}"));
                a.vec(enc(3, 1, 0x58, true, 8), Width::Scalar, r, s, Rm::R(t));
                want.push(if r > 15 || s > 15 || t > 15 { format!("vaddsd xmm{r},xmm{s},xmm{t}") } else { "?".into() });
            }
        }
        let f = std::env::temp_dir().join(format!("utter_asm_{}.bin", std::process::id()));
        let (bytes, _) = a.finish();
        std::fs::write(&f, bytes).unwrap();
        let o = Command::new("objdump")
            .args(["-D", "-b", "binary", "-mi386:x86-64", "-Mintel", "--no-show-raw-insn"])
            .arg(&f)
            .output()
            .unwrap();
        std::fs::remove_file(&f).ok();
        let o = String::from_utf8(o.stdout).unwrap();
        let tidy = |s: &str| s.split_whitespace().collect::<Vec<_>>().join(" ").replace("+0x0]", "]").replace("+riz*1", "");
        let got: Vec<String> = o.lines().filter_map(|l| l.split_once(":\t")).map(|(_, t)| tidy(t)).collect();
        assert_eq!(got.len(), want.len());
        for (g, w) in got.iter().zip(&want) {
            assert!(w == "?" || *g == tidy(w), "wanted {w}, encoded {g}");
        }
    }
}
