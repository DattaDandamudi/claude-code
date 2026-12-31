//! From the intermediate form to x86-64 machine code.
//!
//! Every value gets one place for its whole life, a register or a stack slot, chosen by how often it is used and
//! how deep in loops. Loads used once become part of the instruction that uses them, comparisons merge with
//! their jump, and loop tests are repeated at the bottom of the loop so each round costs one jump.
use crate::asm::*;
use crate::ir::*;
use crate::link::Module;
use std::collections::BTreeMap;

const G0: u8 = RAX; // scratch registers of each class
const G1: u8 = 11;
const FREE_G: [u8; 12] = [1, 2, 6, 7, 8, 9, 10, 3, 12, 13, 14, 15];
const SPREAD: Enc = Enc { single: true, ..enc(1, 2, 0x18, false, 4) };
const GATHER: Enc = Enc { single: true, ..enc(1, 2, 0x92, false, 4) };
const KEPT: [u8; 5] = [3, 12, 13, 14, 15]; // a called function gives these back unchanged
const ARGS: [u8; 6] = [7, 6, 2, 1, 8, 9];
const RETS: [u8; 4] = [RAX, 2, 7, 6];

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
enum Class {
    G,
    X,
    K,
}
#[derive(Clone, Copy, PartialEq, Debug)]
enum Loc {
    None,
    R(u8),
    /// bytes from the start of the spill area
    S(i32),
}
#[derive(Clone, Copy, PartialEq, Debug)]
enum Place {
    R(Class, u8),
    M(MemRef),
}
#[derive(Clone, Copy, PartialEq, Debug)]
enum Src {
    At(Place),
    Free(V),
}
type Ranges = Vec<(u32, u32)>;

struct Gen<'a> {
    f: Func,
    v4: bool,
    m: &'a mut Module,
    a: Asm,
    loc: Vec<Loc>,
    /// part of the one instruction that uses it
    folded: Vec<bool>,
    order: Vec<B>,
    place_of: Vec<usize>,
    label: Vec<Label>,
    head: Vec<bool>,
    spill_at: i32,
    wide: bool,
    slot_at: Vec<i32>,
    kept: Vec<u8>,
    frame: bool,
}
/// Where arguments travel: the C convention, so compiled code and the runtime can call each other.
fn arg_places(tys: &[Ty]) -> Vec<Result<(Class, u8), i32>> {
    let (mut g, mut x, mut s) = (0, 0, 0);
    tys.iter()
        .map(|t| {
            let r = match t {
                Ty::L if g < ARGS.len() => Ok((Class::G, ARGS[g])),
                Ty::D | Ty::S if x < 8 => Ok((Class::X, x)),
                Ty::L | Ty::D | Ty::S => Err(s),
                _ => panic!("lanes are passed by address"),
            };
            match r {
                Ok((Class::G, _)) => g += 1,
                Ok(_) => x += 1,
                Err(_) => s += 8,
            }
            r
        })
        .collect()
}
fn ret_places(tys: &[Ty]) -> Vec<(Class, u8)> {
    let (mut g, mut x) = (0, 0);
    tys.iter()
        .map(|t| {
            if *t == Ty::L {
                g += 1;
                (Class::G, RETS[g - 1])
            } else {
                x += 1;
                (Class::X, x - 1)
            }
        })
        .collect()
}
fn truth(op: Op) -> bool {
    matches!(op, Op::Lt | Op::Le | Op::Eq | Op::Ne | Op::Below)
}
/// Whether an address is built from register `r`.
fn touches(m: &Rm, r: u8) -> bool {
    matches!(m, Rm::M(m) if m.base == Some(r) || m.index == Some(r))
}
fn swaps(op: Op) -> bool {
    matches!(op, Op::Add | Op::Mul | Op::And | Op::Or | Op::Xor)
}

pub fn compile(f: &Func, v4: bool, m: &mut Module) -> (Vec<u8>, Vec<Reloc>) {
    let mut f = if v4 { f.clone() } else { halve(f) };
    widen(&mut f, if v4 { 8 } else { 4 });
    schedule(&mut f);
    split(&mut f);
    let n = f.vals.len();
    let mut reach = vec![false; f.blocks.len()];
    let mut todo = vec![0];
    while let Some(b) = todo.pop() {
        if !std::mem::replace(&mut reach[b], true) {
            match &f.blocks[b].term {
                Term::Jmp(t, _) => todo.push(*t),
                Term::Br(_, t, e) => todo.extend([*t, *e]),
                Term::None => panic!("{}: block {b} has no end", f.name),
                _ => {}
            }
        }
    }
    let cold = |b: &B| matches!(f.blocks[*b].term, Term::Dead);
    let live: Vec<B> = (0..f.blocks.len()).filter(|b| reach[*b]).collect();
    let order: Vec<B> =
        live.iter().filter(|b| **b == 0 || !cold(b)).chain(live.iter().filter(|b| **b != 0 && cold(b))).copied().collect();
    let mut place_of = vec![usize::MAX; f.blocks.len()];
    order.iter().enumerate().for_each(|(i, b)| place_of[*b] = i);
    let mut g = Gen {
        v4,
        m,
        a: Asm::default(),
        loc: vec![Loc::None; n],
        folded: vec![false; n],
        place_of,
        label: vec![],
        head: vec![false; f.blocks.len()],
        spill_at: 0,
        wide: false,
        slot_at: vec![],
        kept: vec![],
        frame: false,
        order,
        f,
    };
    g.fold();
    g.allocate();
    g.emit();
    g.a.finish()
}

impl Gen<'_> {
    fn class(&self, t: Ty) -> Class {
        match t {
            Ty::L => Class::G,
            Ty::M if self.v4 => Class::K,
            _ => Class::X,
        }
    }
    fn width(&self, t: Ty) -> Width {
        match t {
            Ty::D | Ty::S => Width::Scalar,
            _ if self.v4 => Width::Z,
            _ => Width::Y,
        }
    }
    fn val(&self, v: V) -> Val {
        self.f.vals[v as usize]
    }
    /// Values an instruction reads from registers or slots, seeing through merged operands.
    fn reads(&self, v: V, out: &mut Vec<V>) {
        operands(&self.f, v, |a| {
            if self.folded[a as usize] {
                self.reads(a, out);
            } else if !self.f.vals[a as usize].is_free() {
                out.push(a);
            }
        });
    }
    fn term_reads(&self, b: B, out: &mut Vec<V>) {
        term_operands(&self.f.blocks[b].term, |a| {
            if self.folded[a as usize] {
                self.reads(a, out);
            } else if !self.f.vals[a as usize].is_free() {
                out.push(a);
            }
        });
    }

    // ------------------------------------------------------------------ merging
    fn fold(&mut self) {
        let mut uses = vec![0u32; self.f.vals.len()];
        for b in &self.order {
            self.f.blocks[*b].ins.iter().for_each(|v| operands(&self.f, *v, |a| uses[a as usize] += 1));
            term_operands(&self.f.blocks[*b].term, |a| uses[a as usize] += 1);
        }
        for bi in 0..self.order.len() {
            let b = self.order[bi];
            let ins = self.f.blocks[b].ins.clone();
            let mut near: Vec<V> = vec![]; // loads of this block whose memory has not changed since
            let mut tests: Vec<V> = vec![];
            for v in &ins {
                let x = self.val(*v);
                let is_near = |a: V, near: &Vec<V>| a != NONE && near.contains(&a);
                let pick = match x.op {
                    Op::Add | Op::Sub | Op::Mul | Op::Div | Op::Min | Op::Max | Op::And | Op::Or | Op::Xor if x.ty != Ty::M => {
                        if is_near(x.a[1], &near) {
                            Some(1)
                        } else if swaps(x.op) && is_near(x.a[0], &near) && !self.val(x.a[1]).is_free() {
                            let e = &mut self.f.vals[*v as usize];
                            e.a.swap(0, 1);
                            Some(1)
                        } else {
                            None
                        }
                    }
                    Op::Lt | Op::Le | Op::Eq | Op::Ne | Op::Below
                        if is_near(x.a[1], &near) && (self.val(x.a[0]).ty != Ty::I || self.v4) =>
                    {
                        // For numbers "less" reads its first side from memory.
                        let t = self.val(x.a[0]).ty;
                        (matches!(t, Ty::F | Ty::I | Ty::L)).then_some(1)
                    }
                    Op::Lt | Op::Le if matches!(self.val(x.a[0]).ty, Ty::D | Ty::S) && is_near(x.a[0], &near) => Some(0),
                    Op::Sel if matches!(x.ty, Ty::F | Ty::I) && is_near(x.a[1], &near) => Some(1),
                    Op::Cvt
                        if x.imm == 0
                            && matches!((self.val(x.a[0]).ty, x.ty), (Ty::I, Ty::F) | (Ty::F, Ty::I))
                            && is_near(x.a[0], &near) =>
                    {
                        Some(0)
                    }
                    _ => None,
                };
                if let Some(i) = pick {
                    let l = self.val(*v).a[i];
                    let y = self.val(l);
                    let ok = y.op == Op::Load || (y.op == Op::LoadSplat && self.v4 && x.op != Op::Cvt);
                    if ok {
                        self.folded[l as usize] = true;
                    }
                }
                if x.op == Op::Sel && tests.contains(&x.a[0]) && !matches!(x.ty, Ty::F | Ty::I) {
                    let c = self.val(x.a[0]);
                    let t = self.val(c.a[0]).ty;
                    if x.ty == Ty::L && (t == Ty::L || matches!(c.op, Op::Lt | Op::Le)) || x.ty == t && matches!(t, Ty::D | Ty::S)
                    {
                        self.folded[x.a[0] as usize] = true;
                    }
                }
                if x.has_effect() {
                    let hits = if x.op == Op::Call { self.f.calls[x.imm as usize].writes } else { x.ends() };
                    near.retain(|l| self.f.vals[*l as usize].kind & hits == 0);
                    // A merged comparison may itself read memory.
                    tests.retain(|t| {
                        !self.f.vals[*t as usize]
                            .a
                            .iter()
                            .any(|a| *a != NONE && self.folded[*a as usize] && self.f.vals[*a as usize].kind & hits != 0)
                    });
                } else if x.op == Op::Load && matches!(x.ty, Ty::F | Ty::I | Ty::W | Ty::D | Ty::S | Ty::L)
                    || x.op == Op::LoadSplat
                {
                    if uses[*v as usize] == 1 {
                        near.push(*v);
                    }
                } else if truth(x.op) && x.ty == Ty::L && uses[*v as usize] == 1 {
                    tests.push(*v);
                }
            }
            if let Term::Br(c, ..) = self.f.blocks[b].term {
                if tests.contains(&c) {
                    self.folded[c as usize] = true;
                }
            }
        }
    }

    // ------------------------------------------------------------------ register allocation
    fn allocate(&mut self) {
        let (n, words) = (self.f.vals.len(), self.f.vals.len().div_ceil(64));
        let nb = self.f.blocks.len();
        let bit = |s: &mut [u64], v: V| s[v as usize / 64] |= 1 << (v % 64);
        let clear = |s: &mut [u64], v: V| s[v as usize / 64] &= !(1 << (v % 64));
        // What is alive at the start of each block.
        let mut live_in = vec![vec![0u64; words]; nb];
        let mut gen = vec![vec![0u64; words]; nb];
        let mut kill = vec![vec![0u64; words]; nb];
        let mut tmp = vec![];
        for b in &self.order {
            let k = &self.f.blocks[*b];
            tmp.clear();
            self.term_reads(*b, &mut tmp);
            tmp.iter().for_each(|v| bit(&mut gen[*b], *v));
            for v in k.ins.iter().rev().filter(|v| !self.folded[**v as usize]) {
                clear(&mut gen[*b], *v);
                bit(&mut kill[*b], *v);
                tmp.clear();
                self.reads(*v, &mut tmp);
                tmp.iter().for_each(|v| bit(&mut gen[*b], *v));
            }
            for p in &k.params {
                clear(&mut gen[*b], *p);
                bit(&mut kill[*b], *p);
            }
        }
        let next = |t: &Term| match t {
            Term::Jmp(t, _) => vec![*t],
            Term::Br(_, t, e) => vec![*t, *e],
            _ => vec![],
        };
        let mut again = true;
        while again {
            again = false;
            for b in self.order.iter().rev() {
                let mut s = vec![0u64; words];
                for t in next(&self.f.blocks[*b].term) {
                    s.iter_mut().zip(&live_in[t]).for_each(|(a, b)| *a |= b);
                }
                for i in 0..words {
                    s[i] = s[i] & !kill[*b][i] | gen[*b][i];
                }
                if s != live_in[*b] {
                    live_in[*b] = s;
                    again = true;
                }
            }
        }
        // Live ranges, back to front. Instruction i reads at 4i+1 and writes at 4i+2; a call writes at 4i+3.
        let mut ranges: Vec<Ranges> = vec![vec![]; n];
        let mut weight = vec![0f64; n];
        let mut hints: Vec<Vec<Result<u8, V>>> = vec![vec![]; n];
        let mut calls: Vec<u32> = vec![];
        let total: usize = self.order.iter().map(|b| self.f.blocks[*b].ins.len() + 2).sum();
        let mut pos = total as u32;
        fn add(r: &mut Ranges, from: u32, to: u32) {
            match r.last_mut() {
                Some(l) if l.0 <= to => *l = (from.min(l.0), l.1.max(to)),
                _ => r.push((from, to)),
            }
        }
        for b in self.order.iter().rev() {
            let k = &self.f.blocks[*b];
            let end = pos * 4;
            pos -= k.ins.len() as u32 + 2;
            let start = pos * 4;
            let w = if matches!(k.term, Term::Dead) { 0.01 } else { 8f64.powi(k.depth.min(6) as i32) };
            let mut out = vec![0u64; words];
            for t in next(&k.term) {
                out.iter_mut().zip(&live_in[t]).for_each(|(a, b)| *a |= b);
            }
            for (i, word) in out.iter().enumerate() {
                let mut x = *word;
                while x != 0 {
                    add(&mut ranges[i * 64 + x.trailing_zeros() as usize], start, end);
                    x &= x - 1;
                }
            }
            tmp.clear();
            self.term_reads(*b, &mut tmp);
            for v in &tmp {
                add(&mut ranges[*v as usize], start, end - 2);
                weight[*v as usize] += w;
            }
            if let Term::Jmp(t, a) = &k.term {
                for (p, v) in self.f.blocks[*t].params.iter().zip(a) {
                    hints[*p as usize].push(Err(*v));
                    hints[*v as usize].push(Err(*p));
                }
            }
            if let Term::Ret(a) = &k.term {
                let tys: Vec<Ty> = a.iter().map(|v| self.val(*v).ty).collect();
                a.iter().zip(ret_places(&tys)).for_each(|(v, p)| hints[*v as usize].push(Ok(p.1)));
            }
            for (i, v) in k.ins.iter().enumerate().rev() {
                if self.folded[*v as usize] {
                    continue;
                }
                let x = self.val(*v);
                let mut i = i;
                while self.f.vals[k.ins[i] as usize].op == Op::Res {
                    i -= 1; // written by the call itself
                }
                let at = (pos + 1 + i as u32) * 4;
                let early = match x.op {
                    Op::Gather | Op::FixSum | Op::HSum => true,
                    Op::Sel => !matches!(x.ty, Ty::F | Ty::I),
                    _ => false,
                };
                let def = match x.op {
                    Op::Call | Op::Res => at + 3,
                    _ if early => at + 1,
                    _ => at + 2,
                };
                if x.ty != Ty::Void {
                    let r = &mut ranges[*v as usize];
                    match r.last_mut() {
                        Some(l) if l.0 <= def => l.0 = def,
                        _ => r.push((def, def + 1)),
                    }
                    weight[*v as usize] += w;
                }
                if x.op == Op::Call {
                    calls.push(at + 2);
                    let c = &self.f.calls[x.imm as usize];
                    let tys: Vec<Ty> = c.args.iter().map(|a| self.val(*a).ty).collect();
                    c.args.iter().zip(arg_places(&tys)).for_each(|(a, p)| {
                        if let Ok(p) = p {
                            hints[*a as usize].push(Ok(p.1))
                        }
                    });
                }
                tmp.clear();
                self.reads(*v, &mut tmp);
                for a in &tmp {
                    add(&mut ranges[*a as usize], start, at + 2);
                    weight[*a as usize] += w;
                }
                // Reusing the first operand's register saves a move for whole numbers.
                if x.ty == Ty::L && x.a[0] != NONE && !x.is_mem() && x.op != Op::Call {
                    hints[*v as usize].push(Err(x.a[0]));
                    hints[x.a[0] as usize].push(Err(*v));
                }
            }
            for p in &k.params {
                match ranges[*p as usize].last_mut() {
                    Some(l) if l.0 <= start => l.0 = start,
                    _ => ranges[*p as usize].push((start, start + 1)),
                }
                weight[*p as usize] += w;
            }
        }
        let ptys: Vec<Ty> = self.f.params.iter().map(|p| self.val(*p).ty).collect();
        for (p, at) in self.f.params.iter().zip(arg_places(&ptys)) {
            if let Some(l) = ranges[*p as usize].last_mut() {
                l.0 = 0;
            }
            if let Ok(at) = at {
                hints[*p as usize].push(Ok(at.1));
            }
        }
        calls.sort();
        let crosses = |r: &Ranges| r.iter().any(|(a, b)| calls.get(calls.partition_point(|c| c < a)).is_some_and(|c| c < b));
        let mut todo: Vec<(f64, V)> = (0..n as V)
            .filter(|v| !ranges[*v as usize].is_empty())
            .map(|v| {
                let len: u32 = ranges[v as usize].iter().map(|r| r.1 - r.0).sum();
                (weight[v as usize] / (len as f64 + 60.0), v)
            })
            .collect();
        todo.sort_by(|a, b| b.0.total_cmp(&a.0).then(a.1.cmp(&b.1)));
        let xs: Vec<u8> = (0..if self.v4 { 30 } else { 14 }).collect();
        let ks: Vec<u8> = (1..6).collect();
        type Used = BTreeMap<u32, u32>;
        let mut used: Vec<Vec<Used>> = vec![vec![Used::new(); 32]; 3];
        let mut slots: Vec<(i32, Vec<Used>)> = vec![(8, vec![]), (64, vec![]), (32, vec![])];
        let clash = |u: &Used, r: &Ranges| r.iter().any(|(a, b)| u.range(..b).next_back().is_some_and(|(_, e)| e > a));
        let take = |u: &mut Used, r: &Ranges| r.iter().for_each(|(a, b)| _ = u.insert(*a, *b));
        let mut spilled: Vec<(V, usize, usize)> = vec![];
        for (_, v) in &todo {
            let (r, t) = (&ranges[*v as usize], self.val(*v).ty);
            let c = self.class(t);
            let across = crosses(r);
            let regs: &[u8] = match c {
                Class::G if across => &KEPT,
                Class::G => &FREE_G,
                _ if across => &[],
                Class::X => &xs,
                Class::K => &ks,
            };
            let hinted = hints[*v as usize].iter().filter_map(|h| match h {
                Ok(r) => Some(*r),
                Err(o) => match self.loc[*o as usize] {
                    Loc::R(r) if self.class(self.val(*o).ty) == c => Some(r),
                    _ => None,
                },
            });
            let pick = hinted.chain(regs.iter().copied()).find(|q| regs.contains(q) && !clash(&used[c as usize][*q as usize], r));
            if let Some(q) = pick {
                take(&mut used[c as usize][q as usize], r);
                self.loc[*v as usize] = Loc::R(q);
                if c == Class::G && KEPT.contains(&q) && !self.kept.contains(&q) {
                    self.kept.push(q);
                }
            } else {
                let kind = match t {
                    Ty::F | Ty::I | Ty::W | Ty::M if c == Class::X => {
                        if self.v4 {
                            1
                        } else {
                            2
                        }
                    }
                    _ => 0,
                };
                let i = slots[kind].1.iter().position(|u| !clash(u, r)).unwrap_or_else(|| {
                    slots[kind].1.push(Used::new());
                    slots[kind].1.len() - 1
                });
                take(&mut slots[kind].1[i], r);
                spilled.push((*v, kind, i));
            }
        }
        // Stack layout from the bottom: outgoing arguments, wide slots, named slots, narrow slots.
        let mut at = 0;
        let made = self
            .order
            .iter()
            .flat_map(|b| &self.f.blocks[*b].ins)
            .map(|v| &self.f.vals[*v as usize])
            .filter(|x| x.op == Op::Call);
        for c in made.map(|x| &self.f.calls[x.imm as usize]) {
            let tys: Vec<Ty> = c.args.iter().map(|a| self.f.vals[*a as usize].ty).collect();
            at = at.max(arg_places(&tys).iter().filter_map(|p| p.err()).max().map_or(0, |x| x + 8));
        }
        let mut base = [0; 3];
        for kind in [1, 2, 0] {
            let (size, list) = &slots[kind];
            if !list.is_empty() {
                at = (at + size - 1) & -size;
            }
            base[kind] = at;
            at += size * list.len() as i32;
        }
        for (v, kind, i) in spilled {
            self.loc[v as usize] = Loc::S(base[kind] + slots[kind].0 * i as i32);
        }
        // Only lanes and named slots need the stack aligned to 64; calls need 16.
        self.wide = !slots[1].1.is_empty() || !slots[2].1.is_empty() || !self.f.slots.is_empty();
        at = if self.wide { (at + 63) & !63 } else { (at + 15) & !15 };
        for s in &self.f.slots {
            self.slot_at.push(at);
            at += (*s as i32 + 63) & !63;
        }
        self.spill_at = at;
        self.frame = at > 0 || !self.kept.is_empty() || !calls.is_empty() || arg_places(&ptys).iter().any(|p| p.is_err());
        for l in self.f.loops.clone() {
            if self.place_of[l.first] != usize::MAX {
                self.head[l.first] = true;
            }
        }
    }

    // ------------------------------------------------------------------ operands
    fn sp(&self, off: i32) -> MemRef {
        MemRef { base: Some(RSP), index: None, scale: 1, disp: off, sym: None }
    }
    fn pool(&mut self, bytes: &[u8]) -> MemRef {
        let s = self.m.constant(bytes);
        MemRef { base: None, index: None, scale: 1, disp: 0, sym: Some(s) }
    }
    fn vector_const(&mut self, x: &Val) -> Rm {
        let four = (x.imm as u32).to_le_bytes();
        match x.ty {
            Ty::W => {
                assert!(x.op == Op::Iota);
                let b: Vec<u8> = (0..if self.v4 { 8 } else { 4 }).flat_map(|i| (i as f64).to_le_bytes()).collect();
                Rm::M(self.pool(&b))
            }
            _ if x.op == Op::Iota => {
                let b: Vec<u8> = (0..if self.v4 { 16 } else { 8 }).flat_map(|i| (x.imm as i32 + i).to_le_bytes()).collect();
                Rm::M(self.pool(&b))
            }
            Ty::D => Rm::M(self.pool(&x.imm.to_le_bytes())),
            Ty::S => Rm::M(self.pool(&four)),
            _ if self.v4 => Rm::Each(self.pool(&four)),
            _ => Rm::M(self.pool(&four.repeat(8))),
        }
    }
    /// Brings an address into a form one instruction can use; needs at most the second scratch register.
    fn mem(&mut self, x: &Val) -> MemRef {
        let mut m = MemRef {
            base: None,
            index: None,
            scale: x.scale,
            disp: i32::try_from(x.imm).expect("address offset"),
            sym: (x.sym != NONE).then_some(x.sym),
        };
        if x.a[0] != NONE {
            let b = self.val(x.a[0]);
            if b.op == Op::Slot {
                m.base = Some(RSP);
                m.disp += self.slot_at[b.sym as usize];
            } else {
                m.base = Some(self.int(x.a[0], G1));
            }
        }
        if x.a[1] != NONE && x.op != Op::Gather {
            if m.base == Some(G1) && !matches!(self.loc[x.a[1] as usize], Loc::R(_)) {
                let i = self.int(x.a[1], G0);
                self.a.int(
                    true,
                    &[0x8d],
                    G1,
                    Rm::M(MemRef { base: Some(G1), index: Some(i), scale: x.scale, disp: 0, sym: None }),
                );
            } else {
                m.index = Some(self.int(x.a[1], G1));
            }
        }
        if m.index.is_none() {
            m.scale = 1;
        }
        m
    }
    /// A whole number in a register: its own, or `tmp`. Leaves the flags alone.
    fn int(&mut self, v: V, tmp: u8) -> u8 {
        let x = self.val(v);
        match (x.op, self.loc[v as usize]) {
            (Op::Const, _) => {
                if x.imm == 0 {
                    self.a.b.extend(if tmp > 7 {
                        vec![0x41, 0xb8 | (tmp & 7), 0, 0, 0, 0]
                    } else {
                        vec![0xb8 | tmp, 0, 0, 0, 0]
                    });
                } else {
                    self.a.mov_imm(tmp, x.imm);
                }
                tmp
            }
            (Op::Addr, _) => {
                self.a.mov_addr(tmp, x.sym, x.imm);
                tmp
            }
            (Op::Slot, _) => {
                let m = self.sp(self.slot_at[x.sym as usize]);
                self.a.int(true, &[0x8d], tmp, Rm::M(m));
                tmp
            }
            (_, Loc::R(r)) => r,
            (_, Loc::S(s)) => {
                let m = self.sp(s);
                self.a.int(true, &[0x8b], tmp, Rm::M(m));
                tmp
            }
            _ if self.folded[v as usize] => {
                let m = self.mem(&x);
                self.a.int(true, &[0x8b], tmp, Rm::M(m));
                tmp
            }
            o => panic!("{}: value {v} has no place: {x:?} {o:?}", self.f.name),
        }
    }
    fn int_rm(&mut self, v: V, tmp: u8) -> Rm {
        match self.loc[v as usize] {
            Loc::S(s) => Rm::M(self.sp(s)),
            _ if self.folded[v as usize] => {
                let x = self.val(v);
                Rm::M(self.mem(&x))
            }
            _ => Rm::R(self.int(v, tmp)),
        }
    }
    /// A vector or number as the last operand of an instruction, which may be memory.
    fn vec_rm(&mut self, v: V) -> Rm {
        let x = self.val(v);
        match self.loc[v as usize] {
            Loc::R(r) => Rm::R(r),
            Loc::S(s) => Rm::M(self.sp(s)),
            Loc::None if x.is_free() => self.vector_const(&x),
            Loc::None => {
                assert!(self.folded[v as usize], "{}: value {v} has no place: {x:?}", self.f.name);
                let m = self.mem(&x);
                if x.op == Op::LoadSplat {
                    Rm::Each(m)
                } else {
                    Rm::M(m)
                }
            }
        }
    }
    fn load(&mut self, t: Ty, to: u8, rm: Rm) {
        let w = self.width(t);
        match (rm, t) {
            (Rm::R(r), _) => {
                if r != to {
                    let w = if w == Width::Scalar { Width::X } else { w };
                    self.a.vec(enc(0, 1, 0x28, false, 4), w, to, 0, rm);
                }
            }
            (Rm::Each(m), _) => self.a.vec(SPREAD, if w == Width::Z { w } else { Width::Y }, to, 0, Rm::M(MemRef { ..m })),
            (_, Ty::D) => self.a.vec(enc8(3, 1, 0x10), w, to, 0, rm),
            (_, Ty::S) => self.a.vec(enc(2, 1, 0x10, false, 4), w, to, 0, rm),
            _ => self.a.vec(enc(0, 1, 0x10, false, 4), w, to, 0, rm),
        }
    }
    fn vec(&mut self, v: V, tmp: u8) -> u8 {
        if let Loc::R(r) = self.loc[v as usize] {
            return r;
        }
        let x = self.val(v);
        if x.op == Op::Const && x.imm == 0 {
            self.zero(tmp);
            return tmp;
        }
        let rm = self.vec_rm(v);
        // `Each` loads use a scaled offset of 4, as the broadcast instruction does.
        self.load(x.ty, tmp, rm);
        tmp
    }
    fn zero(&mut self, r: u8) {
        self.a.vec(
            if r > 15 { enc(1, 1, 0xef, false, 4) } else { enc(0, 1, 0x57, false, 4) },
            if r > 15 { Width::Z } else { Width::X },
            r,
            r,
            Rm::R(r),
        );
    }
    fn mask(&mut self, v: V, tmp: u8) -> u8 {
        let x = self.val(v);
        match self.loc[v as usize] {
            Loc::R(r) => r,
            Loc::S(s) => {
                let m = self.sp(s);
                self.a.mask(0, false, 0x90, tmp, 0, Rm::M(m));
                tmp
            }
            Loc::None => {
                assert!(x.op == Op::Const);
                self.a.mask(0, true, if x.imm != 0 { 0x46 } else { 0x47 }, tmp, tmp, Rm::R(tmp));
                tmp
            }
        }
    }
    /// The register a result is computed in.
    fn out(&self, v: V) -> u8 {
        match self.loc[v as usize] {
            Loc::R(r) => r,
            _ => match self.class(self.f.vals[v as usize].ty) {
                Class::G => G0,
                Class::X => self.x0(),
                Class::K => 7,
            },
        }
    }
    fn done(&mut self, v: V) {
        if let Loc::S(s) = self.loc[v as usize] {
            let (r, t, m) = (self.out(v), self.val(v).ty, self.sp(s));
            self.save(t, m, r);
        }
    }
    fn save(&mut self, t: Ty, m: MemRef, r: u8) {
        let w = self.width(t);
        match t {
            Ty::L => self.a.int(true, &[0x89], r, Rm::M(m)),
            Ty::M if self.v4 => self.a.mask(0, false, 0x91, r, 0, Rm::M(m)),
            Ty::D => self.a.vec(enc8(3, 1, 0x11), w, r, 0, Rm::M(m)),
            Ty::S => self.a.vec(enc(2, 1, 0x11, false, 4), w, r, 0, Rm::M(m)),
            _ => self.a.vec(enc(0, 1, 0x11, false, 4), w, r, 0, Rm::M(m)),
        }
    }
    fn x0(&self) -> u8 {
        if self.v4 {
            30
        } else {
            14
        }
    }
    fn x1(&self) -> u8 {
        self.x0() + 1
    }

    // ------------------------------------------------------------------ moves that happen all at once
    fn src(&self, v: V) -> Src {
        match self.loc[v as usize] {
            Loc::R(r) => Src::At(Place::R(self.class(self.f.vals[v as usize].ty), r)),
            Loc::S(s) => Src::At(Place::M(self.sp(s))),
            Loc::None => Src::Free(v),
        }
    }
    fn one_move(&mut self, to: Place, t: Ty, from: Src) {
        let c = self.class(t);
        let tmp = match c {
            Class::G => G0,
            Class::X => self.x0(),
            Class::K => 7,
        };
        let target = if let Place::R(_, r) = to { r } else { tmp };
        let have = match from {
            Src::At(Place::R(_, r)) => r,
            Src::At(Place::M(m)) => {
                match c {
                    Class::G => self.a.int(true, &[0x8b], target, Rm::M(m)),
                    Class::X => self.load(t, target, Rm::M(m)),
                    Class::K => self.a.mask(0, false, 0x90, target, 0, Rm::M(m)),
                }
                target
            }
            Src::Free(v) => match c {
                Class::G => self.int(v, target),
                Class::X => self.vec(v, target),
                Class::K => self.mask(v, target),
            },
        };
        match to {
            Place::M(m) => self.save(t, m, have),
            Place::R(..) if have == target => {}
            Place::R(..) => match c {
                Class::G => self.a.mov(target, have),
                Class::X => self.load(t, target, Rm::R(have)),
                Class::K => self.a.mask(0, false, 0x90, target, 0, Rm::R(have)),
            },
        }
    }
    fn moves(&mut self, list: Vec<(Place, Ty, Src)>) {
        let (mut todo, free): (Vec<_>, Vec<_>) =
            list.into_iter().filter(|m| m.2 != Src::At(m.0)).partition(|m| matches!(m.2, Src::At(_)));
        while !todo.is_empty() {
            if let Some(i) =
                (0..todo.len()).find(|i| !todo.iter().enumerate().any(|(j, m)| j != *i && m.2 == Src::At(todo[*i].0)))
            {
                let (to, t, from) = todo.swap_remove(i);
                self.one_move(to, t, from);
            } else {
                // Everything left is a ring: step out of it through a scratch register.
                let (_, t, from) = todo[0];
                let c = self.class(t);
                let hold = Place::R(
                    c,
                    match c {
                        Class::G => G1,
                        Class::X => self.x1(),
                        Class::K => 6,
                    },
                );
                self.one_move(hold, t, from);
                todo.iter_mut().filter(|m| m.2 == from).for_each(|m| m.2 = Src::At(hold));
            }
        }
        for (to, t, from) in free {
            self.one_move(to, t, from);
        }
    }
    fn edge(&self, t: B, args: &[V]) -> Vec<(Place, Ty, Src)> {
        self.f.blocks[t]
            .params
            .iter()
            .zip(args)
            .filter(|(p, _)| self.loc[**p as usize] != Loc::None)
            .map(|(p, v)| {
                let Src::At(to) = self.src(*p) else { unreachable!() };
                (to, self.val(*p).ty, self.src(*v))
            })
            .filter(|m| m.2 != Src::At(m.0))
            .collect()
    }

    // ------------------------------------------------------------------ code
    fn emit(&mut self) {
        self.label = (0..self.f.blocks.len()).map(|_| self.a.label()).collect();
        let kept = self.kept.clone();
        if self.frame {
            self.a.push(RBP);
            self.a.mov(RBP, RSP);
            kept.iter().for_each(|r| self.a.push(*r));
            // The spill area is measured from an aligned stack pointer.
            if self.wide {
                self.a.arith_imm(5, Rm::R(RSP), self.spill_at + 64);
                self.a.arith_imm(4, Rm::R(RSP), -64);
            } else {
                let size = self.spill_at + kept.len() as i32 % 2 * 8;
                if size > 0 {
                    self.a.arith_imm(5, Rm::R(RSP), size);
                }
            }
        }
        let tys: Vec<Ty> = self.f.params.iter().map(|p| self.val(*p).ty).collect();
        let list = self
            .f
            .params
            .clone()
            .iter()
            .zip(arg_places(&tys))
            .filter_map(|(p, at)| {
                let Src::At(to) = self.src(*p) else { return None };
                let from = match at {
                    Ok((c, r)) => Place::R(c, r),
                    Err(s) => Place::M(MemRef { base: Some(RBP), index: None, scale: 1, disp: 16 + s, sym: None }),
                };
                Some((to, self.val(*p).ty, Src::At(from)))
            })
            .collect();
        self.moves(list);
        for i in 0..self.order.len() {
            let b = self.order[i];
            let deepest = self.head[b]
                && !self.f.loops.iter().any(|l| l.first > b && self.f.loops.iter().any(|o| o.first == b && l.first <= o.last));
            if deepest {
                self.a.align();
            }
            // Every way into a block that only passes control on leads past it.
            if i > 0 && self.target(b) != b {
                continue;
            }
            let next = self.order[i + 1..].iter().copied().find(|n| self.target(*n) == *n);
            let l = self.label[b];
            self.a.bind(l);
            self.body(b);
            self.term(b, next, true);
        }
    }
    fn body(&mut self, b: B) {
        for i in 0..self.f.blocks[b].ins.len() {
            let v = self.f.blocks[b].ins[i];
            if !self.folded[v as usize] {
                self.ins(b, i, v);
            }
        }
    }
    /// Skips blocks that only pass control on.
    fn target(&self, mut b: B) -> B {
        // Every circle has a loop's first block in it, so this ends.
        for _ in 0..self.f.blocks.len() {
            let k = &self.f.blocks[b];
            match &k.term {
                Term::Jmp(t, a)
                    if !self.head[b] && k.ins.iter().all(|v| self.folded[*v as usize]) && self.edge(*t, a).is_empty() =>
                {
                    b = *t
                }
                _ => break,
            }
        }
        b
    }
    fn term(&mut self, b: B, next: Option<B>, first: bool) {
        match self.f.blocks[b].term.clone() {
            Term::Jmp(t, a) => {
                let m = self.edge(t, &a);
                self.moves(m);
                let back = self.head[t] && self.place_of[t] <= self.place_of[b];
                if back && first && matches!(self.f.blocks[t].term, Term::Br(..)) && self.f.blocks[t].ins.len() <= 16 {
                    // Repeat the loop's test here instead of jumping up to it.
                    self.body(t);
                    return self.term(t, next, false);
                }
                let t = self.target(t);
                if next != Some(t) {
                    self.a.jmp(self.label[t]);
                }
            }
            Term::Br(c, t, e) => {
                let (t, e) = (self.target(t), self.target(e));
                let (lt, le) = (self.label[t], self.label[e]);
                let x = self.val(c);
                let ty = if x.a[0] != NONE { self.val(x.a[0]).ty } else { Ty::L };
                if self.folded[c as usize] && matches!(x.op, Op::Eq | Op::Ne) && ty != Ty::L {
                    // Not-a-number compares unequal to everything, itself included.
                    self.test(&x);
                    let (on, off) = if x.op == Op::Eq { (le, lt) } else { (lt, le) };
                    self.a.jcc(Cc::Ne, on);
                    self.a.jcc(Cc::P, on);
                    if next != Some(if x.op == Op::Eq { t } else { e }) {
                        self.a.jmp(off);
                    }
                    return;
                }
                let cc = if self.folded[c as usize] {
                    self.test(&x)
                } else {
                    let r = self.int(c, G0);
                    self.a.int(false, &[0x85], r, Rm::R(r));
                    Cc::Ne
                };
                if next == Some(t) {
                    self.a.jcc(cc.not(), le);
                } else {
                    self.a.jcc(cc, lt);
                    if next != Some(e) {
                        self.a.jmp(le);
                    }
                }
            }
            Term::Ret(a) => {
                let tys: Vec<Ty> = a.iter().map(|v| self.val(*v).ty).collect();
                let list = a.iter().zip(ret_places(&tys)).zip(&tys).map(|((v, p), t)| (Place::R(p.0, p.1), *t, self.src(*v)));
                // The first result travels in a scratch register. Moves between registers leave it alone.
                let (first, rest) = list.partition(|m| m.0 == Place::R(Class::G, RAX));
                self.moves(first);
                self.moves(rest);
                if self.frame {
                    for (i, r) in self.kept.clone().iter().enumerate() {
                        self.a.int(
                            true,
                            &[0x8b],
                            *r,
                            Rm::M(MemRef { base: Some(RBP), index: None, scale: 1, disp: -8 * (i as i32 + 1), sym: None }),
                        );
                    }
                    self.a.b.push(0xc9);
                }
                self.a.b.push(0xc3);
            }
            Term::Dead => self.a.b.extend([0x0f, 0x0b]),
            Term::None => unreachable!(),
        }
    }
    /// Compares two single values and says which condition means "true".
    fn test(&mut self, x: &Val) -> Cc {
        let t = self.val(x.a[0]).ty;
        if t == Ty::L {
            let y = self.val(x.a[1]);
            let cc = match x.op {
                Op::Lt => Cc::L,
                Op::Le => Cc::Le,
                Op::Below => Cc::B,
                Op::Ne => Cc::Ne,
                _ => Cc::E,
            };
            if y.op == Op::Const && y.imm == y.imm as i32 as i64 {
                if y.imm == 0 && matches!(x.op, Op::Eq | Op::Ne) {
                    let r = self.int(x.a[0], G0);
                    self.a.int(true, &[0x85], r, Rm::R(r));
                } else {
                    let a = self.int_rm(x.a[0], G0);
                    self.a.arith_imm(7, a, y.imm as i32);
                }
            } else {
                let b = self.int_rm(x.a[1], G1);
                let a = self.int(x.a[0], G0);
                self.a.arith(7, a, b);
            }
            return cc;
        }
        let e = if t == Ty::D { enc8(1, 1, 0x2e) } else { enc(0, 1, 0x2e, false, 4) };
        // "a < b" is asked as "b > a", which is false when either is not a number.
        let (a, b, cc) = match x.op {
            Op::Lt => (x.a[1], x.a[0], Cc::A),
            Op::Le => (x.a[1], x.a[0], Cc::Ae),
            Op::Ne => (x.a[0], x.a[1], Cc::Ne),
            _ => (x.a[0], x.a[1], Cc::E),
        };
        let rm = self.vec_rm(b);
        let a = self.vec(a, self.x0());
        self.a.vec(e, Width::Scalar, a, 0, rm);
        cc
    }
    /// Compares lanes, or single numbers, into a mask; `to` is a mask register on AVX-512, a vector register before it.
    fn compare(&mut self, x: &Val, to: u8) {
        let t = self.val(x.a[0]).ty;
        let w = self.width(t);
        let (x0, x1) = (self.x0(), self.x1());
        if t == Ty::I {
            if self.v4 {
                let b = self.vec_rm(x.a[1]);
                let a = self.vec(x.a[0], x0);
                self.a.vec(enc(1, 3, 0x1f, false, 4), w, to, a, b);
                self.a.b.push(match x.op {
                    Op::Eq => 0,
                    Op::Lt => 1,
                    Op::Le => 2,
                    _ => 4,
                });
                return;
            }
            let (a, b) = if x.op == Op::Lt { (x.a[1], x.a[0]) } else { (x.a[0], x.a[1]) };
            let b = self.vec_rm(b);
            let a = self.vec(a, x0);
            self.a.vec(enc(1, 1, if matches!(x.op, Op::Lt | Op::Le) { 0x66 } else { 0x76 }, false, 4), w, to, a, b);
            if matches!(x.op, Op::Le | Op::Ne) {
                self.a.vec(enc(1, 1, 0x76, false, 4), w, x1, x1, Rm::R(x1));
                self.a.vec(enc(0, 1, 0x57, false, 4), w, to, to, Rm::R(x1));
            }
            return;
        }
        let b = self.vec_rm(x.a[1]);
        let a = self.vec(x.a[0], x0);
        let e = match t {
            Ty::D => enc8(3, 1, 0xc2),
            Ty::S => enc(2, 1, 0xc2, false, 4),
            _ => enc(0, 1, 0xc2, false, 4),
        };
        // Always the EVEX form on AVX-512: only that one writes a mask register.
        if self.v4 {
            self.a.evex(e, w, to, a, &b, 0, false);
        } else {
            self.a.vec(e, w, to, a, b);
        }
        self.a.b.push(match x.op {
            Op::Lt => 0x11,
            Op::Le => 0x12,
            Op::Eq => 0,
            _ => 4,
        });
    }
    fn ins(&mut self, b: B, i: usize, v: V) {
        let x = self.val(v);
        let (x0, x1) = (self.x0(), self.x1());
        let w = self.width(x.ty);
        let lanes = matches!(x.ty, Ty::F | Ty::I | Ty::W);
        let e4 = |pp: u8, map: u8, op: u8| enc(pp, map, op, false, 4);
        match x.op {
            Op::Param | Op::Const | Op::Iota | Op::Addr | Op::Slot | Op::Res => {}
            Op::Copy => {
                if let Src::At(to) = self.src(v) {
                    self.moves(vec![(to, x.ty, self.src(x.a[0]))]);
                }
            }
            Op::Sp => {
                let d = self.out(v);
                self.a.mov(d, RSP);
                self.done(v);
            }
            // ---- masks
            _ if x.ty == Ty::M && matches!(x.op, Op::And | Op::Or | Op::Xor | Op::Not) => {
                let d = self.out(v);
                if self.v4 {
                    let a = self.mask(x.a[0], 6);
                    if x.op == Op::Not {
                        self.a.mask(0, false, 0x44, d, 0, Rm::R(a));
                    } else {
                        let b = self.mask(x.a[1], 7);
                        self.a.mask(
                            0,
                            true,
                            match x.op {
                                Op::And => 0x41,
                                Op::Or => 0x45,
                                _ => 0x47,
                            },
                            d,
                            a,
                            Rm::R(b),
                        );
                    }
                } else {
                    let a = self.vec(x.a[0], x0);
                    let b = if x.op == Op::Not { Rm::M(self.pool(&[255; 32])) } else { self.vec_rm(x.a[1]) };
                    self.a.vec(
                        e4(
                            0,
                            1,
                            match x.op {
                                Op::And => 0x54,
                                Op::Or => 0x56,
                                _ => 0x57,
                            },
                        ),
                        w,
                        d,
                        a,
                        b,
                    );
                }
                self.done(v);
            }
            _ if truth(x.op) => {
                let d = self.out(v);
                if x.ty == Ty::M {
                    self.compare(&x, d);
                } else if self.val(x.a[0]).ty == Ty::L {
                    let cc = self.test(&x);
                    self.a.setcc(cc, d);
                } else if self.v4 {
                    self.compare(&x, 7);
                    self.a.mask(0, false, 0x93, d, 0, Rm::R(7));
                } else {
                    self.compare(&x, x1);
                    self.a.vec(enc(1, 1, 0x7e, true, 8), Width::X, x1, 0, Rm::R(d));
                    self.a.arith_imm(4, Rm::R(d), 1);
                }
                self.done(v);
            }
            // ---- whole numbers
            Op::Add | Op::Sub | Op::Mul | Op::And | Op::Or | Op::Xor if x.ty == Ty::L => self.int_op(v, &x),
            Op::Shl | Op::Shr | Op::Sar if x.ty == Ty::L => {
                let d = self.out(v);
                let a = self.int(x.a[0], d);
                self.a.mov(d, a);
                self.a.shift(
                    match x.op {
                        Op::Shl => 4,
                        Op::Shr => 5,
                        _ => 7,
                    },
                    d,
                    x.imm as u8,
                );
                self.done(v);
            }
            // ---- numbers and lanes
            Op::Add | Op::Sub | Op::Mul | Op::Div | Op::Min | Op::Max | Op::And | Op::Or | Op::Xor => {
                let d = self.out(v);
                let b = self.vec_rm(x.a[1]);
                let a = self.vec(x.a[0], x0);
                let e = if x.ty == Ty::I {
                    match x.op {
                        Op::Add => e4(1, 1, 0xfe),
                        Op::Sub => e4(1, 1, 0xfa),
                        Op::Mul => e4(1, 2, 0x40),
                        Op::Min => e4(1, 2, 0x39),
                        Op::Max => e4(1, 2, 0x3d),
                        Op::And => e4(1, 1, 0xdb),
                        Op::Or => e4(1, 1, 0xeb),
                        Op::Xor => e4(1, 1, 0xef),
                        o => panic!("{o:?} on whole lanes"),
                    }
                } else {
                    let op = match x.op {
                        Op::Add => 0x58,
                        Op::Sub => 0x5c,
                        Op::Mul => 0x59,
                        Op::Div => 0x5e,
                        Op::Min => 0x5d,
                        Op::Max => 0x5f,
                        Op::And => 0x54,
                        Op::Or => 0x56,
                        _ => 0x57,
                    };
                    match x.ty {
                        Ty::W => enc8(1, 1, op),
                        Ty::D => enc8(3, 1, op),
                        Ty::S => e4(2, 1, op),
                        _ => e4(0, 1, op),
                    }
                };
                self.a.vec(e, w, d, a, b);
                self.done(v);
            }
            Op::Shl | Op::Shr | Op::Sar => {
                let d = self.out(v);
                let a = self.vec(x.a[0], x0);
                self.a.vec(
                    e4(1, 1, 0x72),
                    w,
                    match x.op {
                        Op::Shl => 6,
                        Op::Shr => 2,
                        _ => 4,
                    },
                    d,
                    Rm::R(a),
                );
                self.a.b.push(x.imm as u8);
                self.done(v);
            }
            Op::Sqrt => {
                let d = self.out(v);
                let a = self.vec(x.a[0], x0);
                let e = match x.ty {
                    Ty::W => enc8(1, 1, 0x51),
                    Ty::D => enc8(3, 1, 0x51),
                    Ty::S => e4(2, 1, 0x51),
                    _ => e4(0, 1, 0x51),
                };
                self.a.vec(e, w, d, if lanes { 0 } else { a }, Rm::R(a));
                self.done(v);
            }
            Op::Floor => {
                let d = self.out(v);
                let a = self.vec(x.a[0], x0);
                let e = match x.ty {
                    Ty::W => Enc { evex_w: true, ..enc(1, 3, 0x09, false, 8) },
                    Ty::D => Enc { evex_w: true, ..enc(1, 3, 0x0b, false, 8) },
                    Ty::S => e4(1, 3, 0x0a),
                    _ => e4(1, 3, 0x08),
                };
                self.a.vec(e, w, d, if lanes { 0 } else { a }, Rm::R(a));
                self.a.b.push(9);
                self.done(v);
            }
            Op::Abs | Op::Neg => {
                let d = self.out(v);
                let a = self.vec(x.a[0], x0);
                let abs = x.op == Op::Abs;
                if x.ty == Ty::W {
                    let k: u64 = if abs { u64::MAX >> 1 } else { 1 << 63 };
                    let k = if self.v4 {
                        Rm::Each(self.pool(&k.to_le_bytes()))
                    } else {
                        Rm::M(self.pool(&k.to_le_bytes().repeat(4)))
                    };
                    self.a.vec(enc8(1, 1, if abs { 0x54 } else { 0x57 }), w, d, a, k);
                } else if x.ty == Ty::D {
                    let k = if abs { u64::MAX >> 1 } else { 1 << 63 };
                    let k = Rm::M(self.pool(&k.to_le_bytes().repeat(2)));
                    self.a.vec(enc8(1, 1, if abs { 0x54 } else { 0x57 }), Width::X, d, a, k);
                } else {
                    let k: u32 = if abs { u32::MAX >> 1 } else { 1 << 31 };
                    let k = if self.v4 && lanes {
                        Rm::Each(self.pool(&k.to_le_bytes()))
                    } else {
                        Rm::M(self.pool(&k.to_le_bytes().repeat(8)))
                    };
                    self.a.vec(e4(0, 1, if abs { 0x54 } else { 0x57 }), if lanes { w } else { Width::X }, d, a, k);
                }
                self.done(v);
            }
            Op::Sel => self.select(v, &x),
            Op::Cvt => {
                let from = self.val(x.a[0]).ty;
                let d = self.out(v);
                match (from, x.ty) {
                    _ if x.imm == 1 => {
                        let r = self.vec_rm(x.a[0]);
                        self.load(Ty::F, d, r);
                    }
                    (Ty::I, Ty::F) | (Ty::F, Ty::I) => {
                        let r = self.vec_rm(x.a[0]);
                        self.a.vec(e4(if from == Ty::I { 0 } else { 2 }, 1, 0x5b), w, d, 0, r);
                    }
                    (Ty::D, Ty::S) | (Ty::S, Ty::D) => {
                        let a = self.vec(x.a[0], x0);
                        self.a.vec(if from == Ty::D { enc8(3, 1, 0x5a) } else { e4(2, 1, 0x5a) }, w, d, a, Rm::R(a));
                    }
                    (Ty::L, Ty::D) => {
                        self.zero(x1);
                        let r = self.int_rm(x.a[0], G0);
                        self.a.vec(enc(3, 1, 0x2a, true, 8), w, d, x1, r);
                    }
                    (Ty::D, Ty::L) => {
                        let r = self.vec_rm(x.a[0]);
                        self.a.vec(enc(3, 1, 0x2c, true, 8), Width::Scalar, d, 0, r);
                    }
                    o => panic!("no conversion {o:?}"),
                }
                self.done(v);
            }
            Op::Splat => {
                let d = self.out(v);
                let wide = self.width(Ty::F);
                if x.ty == Ty::W {
                    let r = self.vec_rm(x.a[0]);
                    self.a.vec(Enc { single: true, ..enc8(1, 2, 0x19) }, wide, d, 0, r);
                } else if x.ty == Ty::F {
                    let r = self.vec_rm(x.a[0]);
                    self.a.vec(SPREAD, wide, d, 0, r);
                } else {
                    let r = self.int(x.a[0], G0);
                    if self.v4 {
                        self.a.evex(e4(1, 2, 0x7c), wide, d, 0, &Rm::R(r), 0, false);
                    } else {
                        self.a.vec(e4(1, 1, 0x6e), Width::X, x1, 0, Rm::R(r));
                        self.a.vec(e4(1, 2, 0x58), wide, d, 0, Rm::R(x1));
                    }
                }
                self.done(v);
            }
            Op::Lane0 => {
                let d = self.out(v);
                let r = match self.vec_rm(x.a[0]) {
                    Rm::Each(m) => Rm::M(m),
                    r => r,
                };
                self.load(Ty::S, d, r);
                self.done(v);
            }
            Op::Bits => {
                let d = self.out(v);
                if self.v4 {
                    let k = self.mask(x.a[0], 7);
                    self.a.mask(0, false, 0x93, d, 0, Rm::R(k));
                } else {
                    let a = self.vec(x.a[0], x0);
                    self.a.vec(e4(0, 1, 0x50), Width::Y, d, 0, Rm::R(a));
                }
                self.done(v);
            }
            Op::HSum => {
                let mut a = self.vec(x.a[0], x0);
                let add = e4(0, 1, 0x58);
                if self.v4 {
                    self.a.vec(enc(1, 3, 0x1b, true, 8), Width::Z, a, 0, Rm::R(x1));
                    self.a.b.push(1);
                    self.a.vec(add, Width::Y, x0, a, Rm::R(x1));
                    a = x0;
                }
                self.a.vec(e4(1, 3, 0x19), Width::Y, a, 0, Rm::R(x1));
                self.a.b.push(1);
                self.a.vec(add, Width::X, x0, a, Rm::R(x1));
                self.a.vec(e4(0, 1, 0x12), Width::X, x1, x0, Rm::R(x0));
                self.a.vec(add, Width::X, x0, x0, Rm::R(x1));
                self.a.vec(e4(2, 1, 0x16), Width::X, x1, 0, Rm::R(x0));
                let d = self.out(v);
                self.a.vec(e4(2, 1, 0x58), Width::Scalar, d, x0, Rm::R(x1));
                self.done(v);
            }
            Op::FixSum => self.fix_sum(v, &x),
            // ---- memory
            Op::Load => {
                let d = self.out(v);
                let m = self.mem(&x);
                if x.ty == Ty::L {
                    self.a.int(true, &[0x8b], d, Rm::M(m));
                } else {
                    self.load(x.ty, d, Rm::M(m));
                }
                self.done(v);
            }
            Op::Load32 | Op::Load8 => {
                let d = self.out(v);
                let m = self.mem(&x);
                self.a.int(x.op == Op::Load32, if x.op == Op::Load32 { &[0x63] } else { &[0x0f, 0xb6] }, d, Rm::M(m));
                self.done(v);
            }
            Op::LoadSplat => {
                let d = self.out(v);
                let m = self.mem(&x);
                self.a.vec(SPREAD, w, d, 0, Rm::M(m));
                self.done(v);
            }
            Op::Gather => {
                let d = self.out(v);
                let idx = self.vec(x.a[1], x1);
                let mut m = self.mem(&x);
                m.index = Some(idx);
                m.scale = x.scale;
                self.zero(d);
                if self.v4 {
                    self.a.mask(0, true, 0x46, 7, 7, Rm::R(7));
                    self.a.evex(GATHER, w, d, 0, &Rm::M(m), 7, false);
                } else {
                    let mask = if d != x0 {
                        x0
                    } else if idx != x1 {
                        x1
                    } else {
                        13
                    };
                    let keep = self.sp(0);
                    if mask == 13 {
                        // Result and index both live on the stack: borrow a register.
                        self.a.arith_imm(5, Rm::R(RSP), 32);
                        self.save(Ty::F, keep, 13);
                        if m.base == Some(RSP) {
                            m.disp += 32;
                        }
                    }
                    self.a.vec(e4(1, 1, 0x76), w, mask, mask, Rm::R(mask));
                    self.a.vec(GATHER, w, d, mask, Rm::M(m));
                    if mask == 13 {
                        self.load(Ty::F, 13, Rm::M(keep));
                        self.a.arith_imm(0, Rm::R(RSP), 32);
                    }
                }
                self.done(v);
            }
            Op::Store => {
                let t = self.val(x.a[2]).ty;
                let m = self.mem(&x);
                if t == Ty::L {
                    let y = self.val(x.a[2]);
                    if y.op == Op::Const && y.imm == y.imm as i32 as i64 {
                        self.a.int(true, &[0xc7], 0, Rm::M(m));
                        self.a.b.extend((y.imm as i32).to_le_bytes());
                    } else {
                        let r = self.int(x.a[2], G0);
                        self.save(t, m, r);
                    }
                } else {
                    assert!(t != Ty::M, "masks are not stored");
                    let r = self.vec(x.a[2], x0);
                    self.save(t, m, r);
                }
            }
            Op::AtomicAdd => {
                let m = self.mem(&x);
                let r = self.int(x.a[2], G0);
                self.a.b.push(0xf0);
                self.a.int(true, &[0x01], r, Rm::M(m));
            }
            Op::Call => {
                let args = self.f.calls[x.imm as usize].args.clone();
                let tys: Vec<Ty> = args.iter().map(|a| self.val(*a).ty).collect();
                let list = args
                    .iter()
                    .zip(arg_places(&tys))
                    .zip(&tys)
                    .map(|((a, p), t)| {
                        (
                            match p {
                                Ok((c, r)) => Place::R(c, r),
                                Err(s) => Place::M(self.sp(s)),
                            },
                            *t,
                            self.src(*a),
                        )
                    })
                    .collect();
                self.moves(list);
                self.a.call(x.sym);
                let ins = &self.f.blocks[b].ins;
                let outs: Vec<V> = std::iter::once(v)
                    .chain(ins[i + 1..].iter().copied().take_while(|r| self.f.vals[*r as usize].op == Op::Res))
                    .filter(|r| self.f.vals[*r as usize].ty != Ty::Void)
                    .collect();
                let tys: Vec<Ty> = outs.iter().map(|r| self.val(*r).ty).collect();
                let list =
                    outs.iter()
                        .zip(ret_places(&tys))
                        .zip(&tys)
                        .filter_map(|((r, p), t)| {
                            if let Src::At(to) = self.src(*r) {
                                Some((to, *t, Src::At(Place::R(p.0, p.1))))
                            } else {
                                None
                            }
                        })
                        .collect();
                self.moves(list);
            }
            o => panic!("{o:?} cannot be compiled"),
        }
    }
    fn int_op(&mut self, v: V, x: &Val) {
        let d = self.out(v);
        let y = self.val(x.a[1]);
        let small = (y.op == Op::Const && y.imm == y.imm as i32 as i64).then_some(y.imm as i32);
        let which = match x.op {
            Op::Add => 0,
            Op::Or => 1,
            Op::And => 4,
            Op::Sub => 5,
            _ => 6,
        };
        match (x.op, small) {
            (Op::Mul, Some(k)) => {
                let a = self.int_rm(x.a[0], G0);
                self.a.int(true, &[0x69], d, a);
                self.a.b.extend(k.to_le_bytes());
            }
            (Op::Mul, None) => {
                let b = self.int_rm(x.a[1], G1);
                let a = self.int(x.a[0], G0);
                if b == Rm::R(d) && a != d {
                    self.a.int(true, &[0x0f, 0xaf], d, Rm::R(a));
                } else {
                    let t = if a != d && touches(&b, d) { G0 } else { d };
                    self.a.mov(t, a);
                    self.a.int(true, &[0x0f, 0xaf], t, b);
                    self.a.mov(d, t);
                }
            }
            (op, Some(k)) => {
                let a = self.int(x.a[0], d);
                let k2 = if op == Op::Sub { k.checked_neg() } else { Some(k) };
                if matches!(op, Op::Add | Op::Sub) && a != d && k2.is_some() {
                    self.a.int(
                        true,
                        &[0x8d],
                        d,
                        Rm::M(MemRef { base: Some(a), index: None, scale: 1, disp: k2.unwrap(), sym: None }),
                    );
                } else {
                    self.a.mov(d, a);
                    self.a.arith_imm(which, Rm::R(d), k);
                }
            }
            (op, None) => {
                let b = self.int_rm(x.a[1], G1);
                let a = self.int(x.a[0], G0);
                match b {
                    Rm::R(b) if op == Op::Add && a != d && b != d => self.a.int(
                        true,
                        &[0x8d],
                        d,
                        Rm::M(MemRef { base: Some(a), index: Some(b), scale: 1, disp: 0, sym: None }),
                    ),
                    Rm::R(b) if b == d && a != d => {
                        if op == Op::Sub {
                            self.a.mov(G0, a);
                            self.a.arith(which, G0, Rm::R(b));
                            self.a.mov(d, G0);
                        } else {
                            self.a.arith(which, d, Rm::R(a));
                        }
                    }
                    _ => {
                        // The address of `b` may use the register `d`.
                        let t = if a != d && touches(&b, d) { G0 } else { d };
                        self.a.mov(t, a);
                        self.a.arith(which, t, b);
                        self.a.mov(d, t);
                    }
                }
            }
        }
        self.done(v);
    }
    fn select(&mut self, v: V, x: &Val) {
        let (x0, x1) = (self.x0(), self.x1());
        let d = self.out(v);
        let c = self.val(x.a[0]);
        if x.ty == Ty::L {
            let cc = if self.folded[x.a[0] as usize] {
                self.test(&c)
            } else {
                let r = self.int(x.a[0], G0);
                self.a.int(false, &[0x85], r, Rm::R(r));
                Cc::Ne
            };
            let a = self.int_rm(x.a[1], G1);
            let b = self.int(x.a[2], G0);
            self.a.mov(G0, b);
            self.a.int(true, &[0x0f, 0x40 | cc as u8], G0, a);
            self.a.mov(d, G0);
            return self.done(v);
        }
        if matches!(x.ty, Ty::F | Ty::I) {
            let zero = self.val(x.a[2]);
            let zero = zero.op == Op::Const && zero.imm == 0;
            let w = self.width(x.ty);
            if self.v4 {
                let k = self.mask(x.a[0], 7);
                let a = self.vec_rm(x.a[1]);
                if zero && !matches!(a, Rm::Each(_)) {
                    self.a.vec_masked(enc(0, 1, 0x10, false, 4), w, d, 0, a, k, true);
                } else {
                    let b = self.vec(x.a[2], x0);
                    self.a.evex(enc(1, 2, 0x65, false, 4), w, d, b, &a, k, false);
                }
            } else {
                let a = self.vec_rm(x.a[1]);
                let k = self.vec(x.a[0], x0);
                if zero {
                    self.a.vec(enc(0, 1, 0x54, false, 4), w, d, k, a);
                } else {
                    let b = self.vec(x.a[2], x1);
                    self.a.vec(enc(1, 3, 0x4a, false, 4), w, d, b, a);
                    self.a.b.push(k << 4);
                }
            }
            return self.done(v);
        }
        // One number out of two.
        let fused = self.folded[x.a[0] as usize];
        if self.v4 {
            if fused {
                self.compare(&c, 7);
            } else {
                let r = self.int(x.a[0], G0);
                self.a.mask(0, false, 0x92, 7, 0, Rm::R(r));
            }
            let a = self.vec(x.a[1], x0);
            let b = self.vec(x.a[2], x1);
            self.a.evex(
                if x.ty == Ty::D { enc(1, 2, 0x65, true, 8) } else { enc(1, 2, 0x65, false, 4) },
                Width::X,
                d,
                b,
                &Rm::R(a),
                7,
                false,
            );
        } else {
            if fused {
                self.compare(&c, x1);
            } else {
                let r = self.int(x.a[0], G0);
                self.a.mov(G0, r);
                self.a.shift(4, G0, if x.ty == Ty::S { 31 } else { 63 });
                self.a.vec(enc(1, 1, 0x6e, true, 8), Width::X, x1, 0, Rm::R(G0));
            }
            let blend = enc(1, 3, if x.ty == Ty::S { 0x4a } else { 0x4b }, false, 8);
            let a = match self.vec_rm(x.a[1]) {
                Rm::R(r) => r,
                m => {
                    self.load(x.ty, x0, m);
                    x0
                }
            };
            // The mask sits in x1, so a second value from memory has to come straight from there.
            match self.loc[x.a[2] as usize] {
                Loc::R(b) => {
                    self.a.vec(blend, Width::X, d, b, Rm::R(a));
                    self.a.b.push(x1 << 4);
                }
                _ => {
                    // Choose the other way round: where the mask is clear, take the value in memory.
                    let b = self.vec_rm(x.a[2]);
                    let ones = self.pool(&[255; 32]);
                    self.a.vec(enc(0, 1, 0x57, false, 4), Width::X, x1, x1, Rm::M(ones));
                    self.a.vec(blend, Width::X, d, a, b);
                    self.a.b.push(x1 << 4);
                }
            }
        }
        self.done(v);
    }
    /// Adds the lanes as whole multiples of 2^-20. Whole-number addition has no rounding, so the order of adding,
    /// and with it the number of threads, cannot change the total.
    fn fix_sum(&mut self, v: V, x: &Val) {
        let (x0, x1) = (self.x0(), self.x1());
        let a = self.vec(x.a[0], x1);
        let eight = |k: f64| k.to_le_bytes().repeat(8);
        let w = if self.v4 { Width::Z } else { Width::Y };
        let (scale, top, low) =
            (self.pool(&eight(1048576.0)), self.pool(&eight(1125899906842624.0)), self.pool(&eight(-1125899906842624.0)));
        let magic = self.pool(&eight(6755399441055744.0));
        let d = self.out(v);
        self.a.int(false, &[0x31], G1, Rm::R(G1));
        for half in 0..2 {
            if half == 0 {
                self.a.vec(enc(0, 1, 0x5a, false, 4), w, x0, 0, Rm::R(a));
            } else {
                self.a.vec(if self.v4 { enc(1, 3, 0x1b, true, 8) } else { enc(1, 3, 0x19, false, 4) }, w, a, 0, Rm::R(x0));
                self.a.b.push(1);
                self.a.vec(enc(0, 1, 0x5a, false, 4), w, x0, 0, Rm::R(x0));
            }
            self.a.vec(enc8(1, 1, 0x59), w, x0, x0, Rm::M(scale));
            self.a.vec(enc8(1, 1, 0x5d), w, x0, x0, Rm::M(top));
            self.a.vec(enc8(1, 1, 0x5f), w, x0, x0, Rm::M(low));
            // Cut toward zero, then read the whole number out of the low bits of a large sum.
            self.a.vec(Enc { evex_w: true, ..enc(1, 3, 0x09, false, 8) }, w, x0, 0, Rm::R(x0));
            self.a.b.push(11);
            self.a.vec(enc8(1, 1, 0x58), w, x0, x0, Rm::M(magic));
            self.a.vec(enc8(1, 1, 0xfb), w, x0, x0, Rm::M(magic));
            // Fold the lanes together; the last half reuses the register that held the input.
            let t = if half == 0 && a == x1 { None } else { Some(x1) };
            let add = enc8(1, 1, 0xd4);
            match t {
                Some(t) => {
                    if self.v4 {
                        self.a.vec(enc(1, 3, 0x3b, true, 8), w, x0, 0, Rm::R(t));
                        self.a.b.push(1);
                        self.a.vec(add, Width::Y, x0, x0, Rm::R(t));
                    }
                    self.a.vec(enc(1, 3, 0x39, false, 4), Width::Y, x0, 0, Rm::R(t));
                    self.a.b.push(1);
                    self.a.vec(add, Width::X, x0, x0, Rm::R(t));
                    self.a.vec(enc8(1, 1, 0x6d), Width::X, t, x0, Rm::R(x0));
                    self.a.vec(add, Width::X, x0, x0, Rm::R(t));
                    self.a.vec(enc(1, 1, 0x7e, true, 8), Width::X, x0, 0, Rm::R(G0));
                    self.a.arith(0, G1, Rm::R(G0));
                }
                None => {
                    // No second scratch register is free: go through the stack.
                    self.a.arith_imm(5, Rm::R(RSP), 64);
                    let s = self.sp(0);
                    self.a.vec(enc(0, 1, 0x11, false, 4), w, x0, 0, Rm::M(s));
                    for i in 0..if self.v4 { 8 } else { 4 } {
                        let s = self.sp(i * 8);
                        self.a.arith(0, G1, Rm::M(s));
                    }
                    self.a.arith_imm(0, Rm::R(RSP), 64);
                }
            }
        }
        self.a.mov(d, G1);
        self.done(v);
    }
}
