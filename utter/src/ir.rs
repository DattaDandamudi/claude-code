//! The intermediate form: typed values in single-assignment form, in blocks with parameters.
//!
//! Lane types hold 16 numbers at once. Building already folds constants and never computes the same thing twice;
//! `optimize` then moves work out of loops and removes what nobody uses. Every rewrite here is exact: no
//! floating-point rule is used that could change a single bit of a result.
use std::collections::HashMap;

mod inline;
mod split;
mod widen;
pub use inline::inline;
pub use split::split;
pub use widen::widen;

pub type V = u32;
pub type B = usize;
pub const NONE: u32 = u32::MAX;

#[derive(Clone, Copy, PartialEq, Eq, Hash, Debug)]
pub enum Ty {
    /// 16 x f32, 16 x i32, 16 x yes/no
    F,
    I,
    M,
    /// as many f64 as a register holds: 8, or 4 without AVX-512. Only `widen` makes these.
    W,
    /// f64, f32, i64 (also addresses and yes/no as 1/0)
    D,
    S,
    L,
    Void,
}
#[derive(Clone, Copy, PartialEq, Eq, Hash, Debug)]
pub enum Op {
    Param,
    /// `imm` holds the bits, or the whole number
    Const,
    /// lanes imm, imm+1, ...
    Iota,
    /// address of `sym` + imm
    Addr,
    /// address of stack slot `sym`
    Slot,
    Add,
    Sub,
    Mul,
    Div,
    /// a < b ? a : b, and a > b ? a : b
    Min,
    Max,
    Sqrt,
    Floor,
    Abs,
    Neg,
    And,
    Or,
    Xor,
    Not,
    Shl,
    Shr,
    Sar,
    Lt,
    Le,
    Eq,
    Ne,
    /// unsigned less-than, for checking a position against a length
    Below,
    Sel,
    /// between number types; to whole numbers it cuts toward zero
    Cvt,
    Splat,
    Lane0,
    /// lane signs as bits
    Bits,
    HSum,
    /// lanes as whole millionths (2^-20), summed exactly
    FixSum,
    Load,
    /// whole numbers stored in 4 bytes and 1 byte
    Load32,
    Load8,
    /// one number to all lanes
    LoadSplat,
    Gather,
    Store,
    AtomicAdd,
    Call,
    /// further results of the call just before
    Res,
    /// the stack pointer
    Sp,
    /// the same value in a second place
    Copy,
}
/// What a memory access can touch. Accesses with no kind in common never overlap.
pub mod mem {
    pub const HEAD: u8 = 1; // lengths and data addresses of lists
    pub const ITEM: u8 = 2; // list items
    pub const GLOB: u8 = 4; // shared numbers and variables
    pub const THING: u8 = 8; // properties of things
    pub const GRID: u8 = 16;
    pub const STACK: u8 = 32;
    pub const FIXED: u8 = 64; // never changes while a rule runs
    pub const ARENA: u8 = 128;
    pub const ALL: u8 = 0xbf;
}
#[derive(Clone, Copy, PartialEq, Eq, Hash, Debug)]
pub struct Val {
    pub op: Op,
    pub ty: Ty,
    /// operands; for memory: base, index, stored value
    pub a: [V; 3],
    pub imm: i64,
    pub sym: u32,
    pub scale: u8,
    pub kind: u8,
}
impl Val {
    /// Memory whose reads must not be delayed past this store. Giving back temporary memory ends the life of the
    /// lists and texts in it.
    pub fn ends(&self) -> u8 {
        if self.op == Op::Store && self.kind == mem::ARENA {
            mem::ARENA | mem::HEAD | mem::ITEM
        } else {
            self.kind
        }
    }
    pub fn is_mem(&self) -> bool {
        matches!(self.op, Op::Load | Op::Load32 | Op::Load8 | Op::LoadSplat | Op::Gather | Op::Store | Op::AtomicAdd)
    }
    /// Costs nothing where it stands: it becomes part of the instruction that uses it.
    pub fn is_free(&self) -> bool {
        matches!(self.op, Op::Const | Op::Addr | Op::Slot | Op::Iota)
    }
    pub fn has_effect(&self) -> bool {
        matches!(self.op, Op::Store | Op::AtomicAdd | Op::Call | Op::Res)
    }
}
#[derive(Clone, Copy, PartialEq, Debug)]
pub struct Mem {
    pub base: V,
    pub index: V,
    pub scale: u8,
    pub disp: i64,
    pub sym: u32,
    pub kind: u8,
}
pub fn at(sym: u32, disp: i64, kind: u8) -> Mem {
    Mem { base: NONE, index: NONE, scale: 1, disp, sym, kind }
}
pub fn ptr(base: V, disp: i64, kind: u8) -> Mem {
    Mem { base, index: NONE, scale: 1, disp, sym: NONE, kind }
}
impl Mem {
    pub fn idx(self, index: V, scale: u8) -> Mem {
        Mem { index, scale, ..self }
    }
    pub fn off(self, d: i64) -> Mem {
        Mem { disp: self.disp + d, ..self }
    }
}
#[derive(Clone, Debug)]
pub enum Term {
    None,
    Jmp(B, Vec<V>),
    /// condition, then, otherwise; neither side passes values
    Br(V, B, B),
    Ret(Vec<V>),
    /// after a call that never returns
    Dead,
}
#[derive(Clone, Debug)]
pub struct Block {
    pub params: Vec<V>,
    pub ins: Vec<V>,
    pub term: Term,
    /// how many loops contain it
    pub depth: u32,
}
#[derive(Clone, Debug)]
pub struct CallInfo {
    pub args: Vec<V>,
    /// kinds of memory it may change
    pub writes: u8,
    pub ends: bool,
}
#[derive(Clone)]
pub struct Loop {
    pub before: B,
    pub first: B,
    pub last: B,
    /// Its test stands at the end: once the loop is entered, there is a first round.
    pub turned: bool,
}
#[derive(Clone)]
pub struct Func {
    pub name: String,
    pub sym: u32,
    pub params: Vec<V>,
    pub ret: Vec<Ty>,
    pub vals: Vec<Val>,
    pub blocks: Vec<Block>,
    pub calls: Vec<CallInfo>,
    pub slots: Vec<usize>,
    pub loops: Vec<Loop>,
}

type Outside = (B, Vec<HashMap<(Val, u32), V>>, Vec<Vec<V>>);
/// Builds one function. Blocks are created in order; a loop's blocks are exactly those made between `loop_begin`
/// and `loop_end`.
pub struct Build {
    pub f: Func,
    pub cur: B,
    seen: Vec<HashMap<(Val, u32), V>>,
    /// conditions that are certainly false from here on, because a check on them has passed; one set per scope
    passed: Vec<Vec<V>>,
    version: [u32; 8],
    depth: u32,
}
fn f32_of(v: &Val) -> f32 {
    f32::from_bits(v.imm as u32)
}
fn f64_of(v: &Val) -> f64 {
    f64::from_bits(v.imm as u64)
}
impl Build {
    pub fn new(name: &str, sym: u32, params: &[Ty], ret: &[Ty]) -> Build {
        let f = Func {
            name: name.into(),
            sym,
            params: vec![],
            ret: ret.to_vec(),
            vals: vec![],
            blocks: vec![],
            calls: vec![],
            slots: vec![],
            loops: vec![],
        };
        let mut b = Build { f, cur: 0, seen: vec![HashMap::new()], passed: vec![vec![]], version: [0; 8], depth: 0 };
        b.block();
        b.f.params = params.iter().map(|t| b.raw(Op::Param, *t, [NONE; 3], 0)).collect();
        b
    }
    fn raw(&mut self, op: Op, ty: Ty, a: [V; 3], imm: i64) -> V {
        self.f.vals.push(Val { op, ty, a, imm, sym: NONE, scale: 1, kind: 0 });
        self.f.vals.len() as V - 1
    }
    pub fn ty(&self, v: V) -> Ty {
        self.f.vals[v as usize].ty
    }
    fn val(&self, v: V) -> Val {
        self.f.vals[v as usize]
    }
    pub fn whole(&self, v: V) -> Option<i64> {
        let x = self.val(v);
        (x.op == Op::Const && x.ty == Ty::L).then_some(x.imm)
    }
    pub fn number(&self, v: V) -> Option<f64> {
        let x = self.val(v);
        (x.op == Op::Const && x.ty == Ty::D).then(|| f64_of(&x))
    }

    // ---- blocks
    pub fn block(&mut self) -> B {
        self.f.blocks.push(Block { params: vec![], ins: vec![], term: Term::None, depth: self.depth });
        self.f.blocks.len() - 1
    }
    pub fn param(&mut self, b: B, ty: Ty) -> V {
        let v = self.raw(Op::Param, ty, [NONE; 3], 0);
        self.f.blocks[b].params.push(v);
        v
    }
    pub fn open(&self) -> bool {
        matches!(self.f.blocks[self.cur].term, Term::None)
    }
    fn end(&mut self, t: Term) {
        if self.open() {
            self.f.blocks[self.cur].term = t;
        }
    }
    pub fn jmp(&mut self, b: B, a: Vec<V>) {
        self.end(Term::Jmp(b, a));
    }
    pub fn br(&mut self, c: V, t: B, e: B) {
        // "if not x" is "if x" with the sides exchanged.
        let x = self.val(c);
        if x.op == Op::Eq && self.whole(x.a[1]) == Some(0) && self.is_truth(x.a[0]) {
            return self.br(x.a[0], e, t);
        }
        match self.whole(c) {
            Some(0) => self.end(Term::Jmp(e, vec![])),
            Some(_) => self.end(Term::Jmp(t, vec![])),
            None => self.end(Term::Br(c, t, e)),
        }
    }
    /// Does block `b` go on to `to` and nowhere else?
    pub fn goes(&self, b: B, to: B) -> bool {
        matches!(self.f.blocks[b].term, Term::Jmp(t, _) if t == to)
    }
    fn is_truth(&self, v: V) -> bool {
        matches!(self.val(v).op, Op::Lt | Op::Le | Op::Eq | Op::Ne | Op::Below)
    }
    pub fn ret(&mut self, v: Vec<V>) {
        self.end(Term::Ret(v));
    }
    pub fn dead(&mut self) {
        self.end(Term::Dead);
    }
    /// Values found from here to the matching `scope_end` are not reused after it.
    pub fn scope(&mut self) {
        self.seen.push(HashMap::new());
        self.passed.push(vec![]);
    }
    pub fn scope_end(&mut self) {
        self.seen.pop();
        self.passed.pop();
    }
    /// Has a check that `bad` is false passed already on every way to here?
    pub fn is_past(&self, bad: V) -> bool {
        self.passed.iter().any(|s| s.contains(&bad))
    }
    pub fn past(&mut self, bad: V) {
        self.passed.last_mut().unwrap().push(bad);
    }
    /// Closes the current block for now; `release` opens it again.
    pub fn hold(&mut self) {
        self.dead();
    }
    pub fn release(&mut self, b: B) {
        self.f.blocks[b].term = Term::None;
    }
    /// Continues in a block written earlier. Nothing worked out since is reused there, since it may not be known yet.
    pub fn go_outside(&mut self, b: B) -> Outside {
        (
            std::mem::replace(&mut self.cur, b),
            std::mem::replace(&mut self.seen, vec![HashMap::new()]),
            std::mem::replace(&mut self.passed, vec![vec![]]),
        )
    }
    pub fn come_back(&mut self, was: Outside) {
        (self.cur, self.seen, self.passed) = was;
    }
    pub fn outside<X>(&mut self, b: B, f: impl FnOnce(&mut Self) -> X) -> X {
        let was = self.go_outside(b);
        let x = f(self);
        self.come_back(was);
        x
    }
    /// Memory may differ on the paths that meet here.
    pub fn meet(&mut self) {
        self.clobber(mem::ALL);
    }
    pub fn clobber(&mut self, kinds: u8) {
        for i in 0..8 {
            if kinds >> i & 1 != 0 {
                self.version[i] += 1;
            }
        }
    }
    /// Starts a loop: returns its first block, with one parameter per starting value.
    pub fn loop_begin(&mut self, start: &[V]) -> (B, Vec<V>, usize) {
        let before = self.cur;
        self.depth += 1;
        let h = self.block();
        let p = start.iter().map(|s| self.param(h, self.ty(*s))).collect();
        self.jmp(h, start.to_vec());
        self.cur = h;
        self.scope();
        self.meet();
        self.f.loops.push(Loop { before, first: h, last: h, turned: false });
        (h, p, self.f.loops.len() - 1)
    }
    /// Ends the loop and continues in `exit`, which must have been made with `loop_exit`.
    pub fn loop_end(&mut self, id: usize) {
        self.f.loops[id].last = self.f.blocks.len() - 1;
        self.depth -= 1;
        self.scope_end();
        self.meet();
    }

    // ---- constants
    pub fn cf(&mut self, v: f32) -> V {
        self.pure(Op::Const, Ty::F, [NONE; 3], v.to_bits() as i64)
    }
    pub fn ci(&mut self, v: i32) -> V {
        self.pure(Op::Const, Ty::I, [NONE; 3], v as i64)
    }
    pub fn cd(&mut self, v: f64) -> V {
        self.pure(Op::Const, Ty::D, [NONE; 3], v.to_bits() as i64)
    }
    pub fn cl(&mut self, v: i64) -> V {
        self.pure(Op::Const, Ty::L, [NONE; 3], v)
    }
    pub fn cm(&mut self, v: bool) -> V {
        self.pure(Op::Const, Ty::M, [NONE; 3], if v { -1 } else { 0 })
    }
    pub fn iota(&mut self) -> V {
        self.pure(Op::Iota, Ty::I, [NONE; 3], 0)
    }
    pub fn addr(&mut self, sym: u32, disp: i64) -> V {
        self.keyed(Val { op: Op::Addr, ty: Ty::L, a: [NONE; 3], imm: disp, sym, scale: 1, kind: 0 }, 0)
    }
    pub fn slot(&mut self, bytes: usize) -> V {
        self.f.slots.push(bytes);
        let n = self.f.slots.len() as u32 - 1;
        self.keyed(Val { op: Op::Slot, ty: Ty::L, a: [NONE; 3], imm: 0, sym: n, scale: 1, kind: 0 }, 0)
    }

    // ---- values
    fn keyed(&mut self, v: Val, version: u32) -> V {
        if let Some(x) = self.seen.iter().rev().find_map(|m| m.get(&(v, version))) {
            return *x;
        }
        self.f.vals.push(v);
        let id = self.f.vals.len() as V - 1;
        let c = self.cur;
        // Free values live outside the blocks.
        if !v.is_free() {
            self.f.blocks[c].ins.push(id);
        }
        let depth = if v.is_free() { 0 } else { self.seen.len() - 1 };
        self.seen[depth].insert((v, version), id);
        id
    }
    fn pure(&mut self, op: Op, ty: Ty, a: [V; 3], imm: i64) -> V {
        self.keyed(Val { op, ty, a, imm, sym: NONE, scale: 1, kind: 0 }, 0)
    }
    pub fn un(&mut self, op: Op, a: V) -> V {
        let (x, ty) = (self.val(a), self.ty(a));
        if x.op == Op::Const {
            let r = match (op, ty) {
                (Op::Sqrt, Ty::F) => Some(f32_of(&x).sqrt().to_bits() as i64),
                (Op::Floor, Ty::F) => Some(f32_of(&x).floor().to_bits() as i64),
                (Op::Abs, Ty::F) => Some(f32_of(&x).abs().to_bits() as i64),
                (Op::Neg, Ty::F) => Some((-f32_of(&x)).to_bits() as i64),
                (Op::Sqrt, Ty::D) => Some(f64_of(&x).sqrt().to_bits() as i64),
                (Op::Floor, Ty::D) => Some(f64_of(&x).floor().to_bits() as i64),
                (Op::Abs, Ty::D) => Some(f64_of(&x).abs().to_bits() as i64),
                (Op::Neg, Ty::D) => Some((-f64_of(&x)).to_bits() as i64),
                (Op::Not, Ty::M) => Some(!x.imm),
                _ => None,
            };
            if let Some(r) = r {
                return self.pure(Op::Const, ty, [NONE; 3], r);
            }
        }
        if (op == Op::Neg || op == Op::Not) && x.op == op {
            return x.a[0];
        }
        self.pure(op, ty, [a, NONE, NONE], 0)
    }
    pub fn bin(&mut self, op: Op, mut a: V, mut b: V) -> V {
        let ty = self.ty(a);
        debug_assert_eq!(ty, self.ty(b), "{op:?}");
        let test = matches!(op, Op::Lt | Op::Le | Op::Eq | Op::Ne | Op::Below);
        let out = match (test, ty) {
            (true, Ty::F | Ty::I) => Ty::M,
            (true, _) => Ty::L,
            _ => ty,
        };
        let (x, y) = (self.val(a), self.val(b));
        if x.op == Op::Const && y.op == Op::Const {
            if let Some(r) = fold(op, ty, &x, &y) {
                return self.pure(Op::Const, out, [NONE; 3], r);
            }
        }
        // Keep constants on the right where order does not matter.
        if x.op == Op::Const && matches!(op, Op::Add | Op::Mul | Op::And | Op::Or | Op::Xor | Op::Eq | Op::Ne) {
            std::mem::swap(&mut a, &mut b);
        }
        let y = self.val(b);
        if y.op == Op::Const {
            let float = |v: f64| match ty {
                Ty::F => y.imm as u32 == (v as f32).to_bits(),
                Ty::D => y.imm as u64 == v.to_bits(),
                _ => false,
            };
            let int = |v: i64| matches!(ty, Ty::I | Ty::L | Ty::M) && y.imm == v;
            match op {
                Op::Mul | Op::Div if float(1.0) => return a,
                Op::Sub if float(0.0) || int(0) => return a,
                Op::Add if float(-0.0) || int(0) => return a,
                Op::Or | Op::Xor if int(0) => return a,
                Op::And if int(-1) => return a,
                Op::And if int(0) => return b,
                Op::Or if int(-1) => return b,
                Op::Mul if int(1) => return a,
                Op::Mul if ty == Ty::L && y.imm > 0 && y.imm.count_ones() == 1 => {
                    let n = y.imm.trailing_zeros() as i64;
                    return self.shift(Op::Shl, a, n);
                }
                // Dividing by a power of two is multiplying by its exact inverse.
                Op::Div if ty == Ty::F => {
                    let (v, r) = (f32_of(&y), 1.0 / f32_of(&y));
                    if v.is_normal() && r.is_normal() && v.to_bits() & 0x7f_ffff == 0 {
                        let r = self.cf(r);
                        return self.bin(Op::Mul, a, r);
                    }
                }
                Op::Div if ty == Ty::D => {
                    let (v, r) = (f64_of(&y), 1.0 / f64_of(&y));
                    if v.is_normal() && r.is_normal() && v.to_bits() << 12 == 0 {
                        let r = self.cd(r);
                        return self.bin(Op::Mul, a, r);
                    }
                }
                _ => {}
            }
        }
        if a == b && matches!(op, Op::And | Op::Or) {
            return a;
        }
        self.pure(op, out, [a, b, NONE], 0)
    }
    pub fn shift(&mut self, op: Op, a: V, n: i64) -> V {
        let x = self.val(a);
        if n == 0 {
            return a;
        }
        if x.op == Op::Const && x.ty == Ty::L && op == Op::Shl {
            return self.cl(x.imm << n);
        }
        self.pure(op, x.ty, [a, NONE, NONE], n)
    }
    pub fn sel(&mut self, c: V, a: V, b: V) -> V {
        if a == b {
            return a;
        }
        let x = self.val(c);
        if x.op == Op::Const {
            return if x.imm != 0 { a } else { b };
        }
        if x.op == Op::Not {
            return self.sel(x.a[0], b, a);
        }
        let ty = self.ty(a);
        if ty == Ty::M {
            let (n, p) = (self.un(Op::Not, c), self.bin(Op::And, c, a));
            let q = self.bin(Op::And, n, b);
            return self.bin(Op::Or, p, q);
        }
        self.pure(Op::Sel, ty, [c, a, b], 0)
    }
    pub fn cvt(&mut self, a: V, to: Ty) -> V {
        let x = self.val(a);
        if x.ty == to {
            return a;
        }
        if x.op == Op::Const {
            let r = match (x.ty, to) {
                (Ty::L, Ty::D) => Some((x.imm as f64).to_bits() as i64),
                (Ty::D, Ty::S) => Some((f64_of(&x) as f32).to_bits() as i64),
                (Ty::S, Ty::D) => Some((f32_of(&x) as f64).to_bits() as i64),
                (Ty::I, Ty::F) => Some((x.imm as i32 as f32).to_bits() as i64),
                _ => None,
            };
            if let Some(r) = r {
                return self.pure(Op::Const, to, [NONE; 3], r);
            }
        }
        if x.op == Op::Cvt && x.ty == Ty::D && self.ty(x.a[0]) == to {
            return x.a[0]; // there and back through f64 is exact for f32, and for the whole numbers used here
        }
        self.pure(Op::Cvt, to, [a, NONE, NONE], 0)
    }
    /// The same bits as another lane type.
    pub fn bits_as(&mut self, a: V, to: Ty) -> V {
        let x = self.val(a);
        if x.ty == to {
            return a;
        }
        if x.op == Op::Const {
            return self.pure(
                Op::Const,
                to,
                [NONE; 3],
                if to == Ty::I { x.imm as u32 as i32 as i64 } else { x.imm as u32 as i64 },
            );
        }
        self.pure(Op::Cvt, to, [a, NONE, NONE], 1)
    }
    pub fn splat(&mut self, a: V) -> V {
        let x = self.val(a);
        match x.ty {
            Ty::F | Ty::I => a,
            Ty::D => {
                let s = self.cvt(a, Ty::S);
                self.splat(s)
            }
            _ if x.op == Op::Const && x.ty == Ty::S => self.cf(f32_of(&x)),
            Ty::S => self.pure(Op::Splat, Ty::F, [a, NONE, NONE], 0),
            _ if x.op == Op::Const => self.ci(x.imm as i32),
            _ => self.pure(Op::Splat, Ty::I, [a, NONE, NONE], 0),
        }
    }
    pub fn lane0(&mut self, a: V) -> V {
        let x = self.val(a);
        match x.op {
            Op::Splat => x.a[0],
            Op::Const => self.pure(Op::Const, Ty::S, [NONE; 3], x.imm),
            _ => self.pure(Op::Lane0, Ty::S, [a, NONE, NONE], 0),
        }
    }
    pub fn bits(&mut self, m: V) -> V {
        self.pure(Op::Bits, Ty::L, [m, NONE, NONE], 0)
    }
    pub fn fix_sum(&mut self, v: V) -> V {
        self.pure(Op::FixSum, Ty::L, [v, NONE, NONE], 0)
    }
    pub fn hsum(&mut self, v: V) -> V {
        self.pure(Op::HSum, Ty::S, [v, NONE, NONE], 0)
    }

    // ---- memory
    fn mem_val(&mut self, op: Op, ty: Ty, mut m: Mem, c: V) -> Val {
        // Fold additions of constants into the address.
        for _ in 0..4 {
            if m.base != NONE {
                let x = self.val(m.base);
                if x.op == Op::Addr && m.sym == NONE {
                    m = Mem { base: NONE, sym: x.sym, disp: m.disp + x.imm, ..m };
                } else if x.op == Op::Add && self.val(x.a[1]).op == Op::Const {
                    m = Mem { base: x.a[0], disp: m.disp + self.val(x.a[1]).imm, ..m };
                }
            }
            if m.index != NONE && op != Op::Gather {
                let x = self.val(m.index);
                if x.op == Op::Const {
                    m = Mem { index: NONE, disp: m.disp + x.imm * m.scale as i64, scale: 1, ..m };
                } else if x.op == Op::Add && self.val(x.a[1]).op == Op::Const {
                    m = Mem { index: x.a[0], disp: m.disp + self.val(x.a[1]).imm * m.scale as i64, ..m };
                } else if x.op == Op::Shl && (m.scale as i64) << x.imm <= 8 {
                    m = Mem { index: x.a[0], scale: m.scale << x.imm, ..m };
                }
            }
        }
        Val { op, ty, a: [m.base, m.index, c], imm: m.disp, sym: m.sym, scale: m.scale, kind: m.kind }
    }
    fn load_op(&mut self, op: Op, ty: Ty, m: Mem) -> V {
        let v = self.mem_val(op, ty, m, NONE);
        let ver = (0..8).filter(|i| m.kind >> i & 1 != 0).map(|i| self.version[i]).sum();
        self.keyed(v, ver)
    }
    pub fn load(&mut self, ty: Ty, m: Mem) -> V {
        self.load_op(Op::Load, ty, m)
    }
    pub fn load32(&mut self, m: Mem) -> V {
        self.load_op(Op::Load32, Ty::L, m)
    }
    pub fn load8(&mut self, m: Mem) -> V {
        self.load_op(Op::Load8, Ty::L, m)
    }
    pub fn sp(&mut self) -> V {
        self.pure(Op::Sp, Ty::L, [NONE; 3], 0)
    }
    pub fn load_splat(&mut self, m: Mem) -> V {
        self.load_op(Op::LoadSplat, Ty::F, m)
    }
    pub fn gather(&mut self, m: Mem) -> V {
        self.load_op(Op::Gather, Ty::F, m)
    }
    pub fn store(&mut self, m: Mem, x: V) {
        if !self.open() {
            return;
        }
        let v = self.mem_val(Op::Store, Ty::Void, m, x);
        self.f.vals.push(v);
        let (id, c) = (self.f.vals.len() as V - 1, self.cur);
        self.f.blocks[c].ins.push(id);
        self.clobber(m.kind);
    }
    pub fn atomic_add(&mut self, m: Mem, x: V) {
        let v = self.mem_val(Op::AtomicAdd, Ty::Void, m, x);
        self.f.vals.push(v);
        let (id, c) = (self.f.vals.len() as V - 1, self.cur);
        self.f.blocks[c].ins.push(id);
        self.clobber(m.kind);
    }
    /// Calls `sym`. `writes` says which kinds of memory it may change.
    pub fn call(&mut self, sym: u32, args: Vec<V>, ret: &[Ty], writes: u8) -> Vec<V> {
        if !self.open() {
            return ret.iter().map(|t| self.raw(Op::Const, *t, [NONE; 3], 0)).collect();
        }
        self.f.calls.push(CallInfo { args, writes, ends: false });
        let mut out = vec![];
        for (i, t) in ret.iter().chain((ret.is_empty()).then_some(&Ty::Void)).enumerate() {
            let op = if i == 0 { Op::Call } else { Op::Res };
            let v = self.raw(op, *t, [NONE; 3], if i == 0 { self.f.calls.len() as i64 - 1 } else { i as i64 });
            self.f.vals[v as usize].sym = sym;
            let c = self.cur;
            self.f.blocks[c].ins.push(v);
            out.push(v);
        }
        self.clobber(writes);
        out
    }
    pub fn call_end(&mut self, sym: u32, args: Vec<V>) {
        self.call(sym, args, &[], 0);
        if let Some(c) = self.f.calls.last_mut() {
            c.ends = true;
        }
        self.dead();
    }
}
fn fold(op: Op, ty: Ty, x: &Val, y: &Val) -> Option<i64> {
    let b = |c: bool| Some(if c { 1 } else { 0 });
    let m = |c: bool| Some(if c { -1 } else { 0 });
    match ty {
        Ty::F => {
            let (a, c) = (f32_of(x), f32_of(y));
            let r = match op {
                Op::Add => a + c,
                Op::Sub => a - c,
                Op::Mul => a * c,
                Op::Div => a / c,
                Op::Min => {
                    if a < c {
                        a
                    } else {
                        c
                    }
                }
                Op::Max => {
                    if a > c {
                        a
                    } else {
                        c
                    }
                }
                Op::Lt => return m(a < c),
                Op::Le => return m(a <= c),
                Op::Eq => return m(a == c),
                Op::Ne => return m(a != c),
                _ => return None,
            };
            (!r.is_nan()).then_some(r.to_bits() as i64)
        }
        Ty::D => {
            let (a, c) = (f64_of(x), f64_of(y));
            let r = match op {
                Op::Add => a + c,
                Op::Sub => a - c,
                Op::Mul => a * c,
                Op::Div => a / c,
                Op::Min => {
                    if a < c {
                        a
                    } else {
                        c
                    }
                }
                Op::Max => {
                    if a > c {
                        a
                    } else {
                        c
                    }
                }
                Op::Lt => return b(a < c),
                Op::Le => return b(a <= c),
                Op::Eq => return b(a == c),
                Op::Ne => return b(a != c),
                _ => return None,
            };
            (!r.is_nan()).then_some(r.to_bits() as i64)
        }
        Ty::L => Some(match op {
            Op::Add => x.imm.wrapping_add(y.imm),
            Op::Sub => x.imm.wrapping_sub(y.imm),
            Op::Mul => x.imm.wrapping_mul(y.imm),
            Op::And => x.imm & y.imm,
            Op::Or => x.imm | y.imm,
            Op::Xor => x.imm ^ y.imm,
            Op::Lt => return b(x.imm < y.imm),
            Op::Le => return b(x.imm <= y.imm),
            Op::Eq => return b(x.imm == y.imm),
            Op::Ne => return b(x.imm != y.imm),
            Op::Below => return b((x.imm as u64) < y.imm as u64),
            _ => return None,
        }),
        Ty::M => Some(match op {
            Op::And => x.imm & y.imm,
            Op::Or => x.imm | y.imm,
            Op::Xor => x.imm ^ y.imm,
            _ => return None,
        }),
        _ => None,
    }
}

// ------------------------------------------------------------------ whole-function passes
pub fn operands(f: &Func, v: V, mut see: impl FnMut(V)) {
    let x = &f.vals[v as usize];
    if x.op == Op::Call {
        f.calls[x.imm as usize].args.iter().for_each(|a| see(*a));
    } else {
        x.a.iter().filter(|a| **a != NONE).for_each(|a| see(*a));
    }
}
pub fn term_operands(t: &Term, mut see: impl FnMut(V)) {
    match t {
        Term::Jmp(_, a) | Term::Ret(a) => a.iter().for_each(|v| see(*v)),
        Term::Br(c, ..) => see(*c),
        _ => {}
    }
}
pub fn optimize(f: &mut Func) {
    hoist(f);
    sweep(f);
    sink(f);
    sweep(f);
}
/// Moves work that only a failure message needs to where the message is made.
fn sink(f: &mut Func) {
    let ends = |f: &Func, b: B| b != 0 && matches!(f.blocks[b].term, Term::Dead);
    // A counter as a number is often needed by several messages and nothing else. Each makes its own.
    let mut calm = vec![true; f.vals.len()];
    for (b, k) in f.blocks.iter().enumerate().filter(|(b, _)| !ends(f, *b)) {
        let _ = b;
        term_operands(&k.term, |a| calm[a as usize] = false);
        k.ins.iter().for_each(|v| operands(f, *v, |a| calm[a as usize] = false));
    }
    for b in 0..f.blocks.len() {
        if !ends(f, b) {
            continue;
        }
        let own = f.blocks[b].ins.clone();
        let mut new: Vec<(V, V)> = vec![];
        for v in &own {
            let mut need = vec![];
            operands(f, *v, |a| need.push(a));
            for a in need {
                if f.vals[a as usize].op == Op::Cvt && calm[a as usize] && !own.contains(&a) && !new.iter().any(|n| n.0 == a) {
                    f.vals.push(f.vals[a as usize]);
                    new.push((a, f.vals.len() as V - 1));
                }
            }
        }
        if new.is_empty() {
            continue;
        }
        for v in &own {
            let to = |a: &mut V| {
                if let Some(n) = new.iter().find(|n| n.0 == *a) {
                    *a = n.1
                }
            };
            f.vals[*v as usize].a.iter_mut().for_each(to);
            if f.vals[*v as usize].op == Op::Call {
                let i = f.vals[*v as usize].imm as usize;
                f.calls[i].args.iter_mut().for_each(to);
            }
        }
        f.blocks[b].ins = new.iter().map(|n| n.1).chain(own).collect();
    }
    // The only block that uses each value: none yet, one, or several.
    let mut user: Vec<Option<B>> = vec![None; f.vals.len()];
    const MANY: B = B::MAX;
    fn note(user: &mut [Option<B>], a: V, b: B) {
        let u = &mut user[a as usize];
        *u = Some(if u.is_none() || *u == Some(b) { b } else { MANY });
    }
    for (b, k) in f.blocks.iter().enumerate() {
        term_operands(&k.term, |a| note(&mut user, a, b));
        k.ins.iter().filter(|v| f.vals[**v as usize].has_effect()).for_each(|v| operands(f, *v, |a| note(&mut user, a, b)));
        k.params.iter().for_each(|p| user[*p as usize] = Some(MANY));
    }
    // Uses come after what they use, except in blocks written out of order; those just stay where they are.
    let mut placed = vec![false; f.vals.len()];
    let mut moved: Vec<Vec<V>> = vec![vec![]; f.blocks.len()];
    let mut order = order(f);
    order.sort_by_key(|b| !ends(f, *b)); // the messages themselves first, then the rest from the back
    let split = order.iter().filter(|b| ends(f, **b)).count();
    order[split..].reverse();
    for b in order {
        let ins = std::mem::take(&mut f.blocks[b].ins);
        let mut keep = Vec::with_capacity(ins.len());
        for v in ins.into_iter().rev() {
            let x = f.vals[v as usize];
            let to = match user[v as usize] {
                Some(t) if t != MANY && t != b && ends(f, t) && !x.has_effect() && !x.is_mem() && x.op != Op::Sp => t,
                _ => b,
            };
            if !x.has_effect() {
                operands(f, v, |a| if placed[a as usize] { user[a as usize] = Some(MANY) } else { note(&mut user, a, to) });
            }
            placed[v as usize] = true;
            if to == b {
                keep.push(v);
            } else {
                moved[to].push(v);
            }
        }
        keep.reverse();
        f.blocks[b].ins = keep;
    }
    for (b, mut m) in moved.into_iter().enumerate() {
        if !m.is_empty() {
            m.reverse();
            m.append(&mut f.blocks[b].ins);
            f.blocks[b].ins = m;
        }
    }
}
/// Moves work that gives the same result every time round to just before the loop, innermost loops first.
/// Where the loop's test stands at its end, what the loop begins with happens for certain once it is entered. So
/// checks that always give the same answer can move too, and with them the loads that they protect.
fn hoist(f: &mut Func) {
    let mut home = vec![usize::MAX; f.vals.len()]; // block of each value; constants have none
    let mut comes = vec![0u32; f.blocks.len()]; // how many ways lead to each block
    for (b, k) in f.blocks.iter().enumerate() {
        k.params.iter().chain(&k.ins).for_each(|v| home[*v as usize] = b);
        match &k.term {
            Term::Jmp(t, _) => comes[*t] += 1,
            Term::Br(_, t, e) => {
                comes[*t] += 1;
                comes[*e] += 1;
            }
            _ => {}
        }
    }
    // Blocks added on the way stand at the end for now; `like` is the block each one follows.
    let old = f.blocks.len();
    let mut like: Vec<B> = (0..old).collect();
    for i in (0..f.loops.len()).rev() {
        let l = f.loops[i].clone();
        // Kinds of memory that change, and which items: numbers, or texts and lists.
        let (mut changed, mut items) = (0u8, [false; 2]);
        for b in l.first..=l.last {
            for v in &f.blocks[b].ins {
                let x = &f.vals[*v as usize];
                match x.op {
                    Op::Store | Op::AtomicAdd => {
                        changed |= x.kind;
                        items[(x.op == Op::Store && f.vals[x.a[2] as usize].ty == Ty::L) as usize] |= x.kind & mem::ITEM != 0;
                    }
                    Op::Call => {
                        let w = f.calls[x.imm as usize].writes;
                        changed |= w;
                        items = items.map(|x| x || w & (mem::ITEM | mem::ARENA) != 0);
                    }
                    _ => {}
                }
            }
        }
        let inside = |home: &[usize], like: &[B], v: V| {
            home[v as usize] != usize::MAX && (l.first..=l.last).contains(&like[home[v as usize]])
        };
        let mut before = l.before;
        // The blocks that every round passes first, as long as nothing has happened that others could see.
        let (mut b, mut sure) = (l.first, l.turned);
        let mut done = vec![false; l.last + 1 - l.first];
        let mut rest = l.first..=l.last;
        loop {
            let first = sure;
            if !sure {
                match rest.next() {
                    Some(r) => b = r,
                    None => break,
                }
            }
            if std::mem::replace(&mut done[b - l.first], true) {
                sure = false;
                continue;
            }
            let ins = std::mem::take(&mut f.blocks[b].ins);
            let mut keep = Vec::with_capacity(ins.len());
            for v in ins {
                let x = f.vals[v as usize];
                sure &= !x.has_effect();
                let item = x.kind & mem::ITEM != 0;
                let mut fixed = !x.has_effect();
                if x.is_mem() && item {
                    fixed &= first && sure && !items[(x.ty == Ty::L) as usize];
                } else if x.is_mem() {
                    fixed &= x.kind & changed == 0;
                }
                operands(f, v, |a| fixed &= !inside(&home, &like, a));
                if fixed {
                    home[v as usize] = before;
                    f.blocks[before].ins.push(v);
                } else {
                    keep.push(v);
                }
            }
            f.blocks[b].ins = keep;
            if !first {
                continue;
            }
            // Is this the end of a check?
            let Term::Br(c, t, e) = f.blocks[b].term.clone() else {
                sure = false;
                continue;
            };
            let fails = |x: B| matches!(f.blocks[x].term, Term::Dead) && comes[x] == 1;
            let (stop, go) = if fails(t) {
                (t, e)
            } else if fails(e) {
                (e, t)
            } else {
                sure = false;
                continue;
            };
            let mut fixed = sure && comes[go] == 1 && !inside(&home, &like, c);
            for v in &f.blocks[stop].ins {
                operands(f, *v, |a| fixed &= home[a as usize] == stop || !inside(&home, &like, a));
            }
            if fixed {
                let depth = f.blocks[before].depth;
                let n = f.blocks.len();
                let term =
                    std::mem::replace(&mut f.blocks[before].term, if stop == t { Term::Br(c, t, n) } else { Term::Br(c, n, e) });
                f.blocks.push(Block { params: vec![], ins: vec![], term, depth });
                like.push(like[before]);
                comes.push(1);
                f.blocks[b].term = Term::Jmp(go, vec![]);
                before = n;
                b = go;
            } else {
                sure = false;
            }
        }
        f.loops[i].before = before;
    }
    if f.blocks.len() > old {
        renumber(f, |b| (like[b], b));
    }
}
/// Puts the blocks into the order of `key`; those with the same one stay in the order they had.
fn renumber(f: &mut Func, key: impl Fn(B) -> (B, usize)) {
    let mut order: Vec<B> = (0..f.blocks.len()).collect();
    order.sort_by_key(|b| key(*b));
    let mut at = vec![0; order.len()];
    order.iter().enumerate().for_each(|(i, b)| at[*b] = i);
    let mut blocks: Vec<Option<Block>> = std::mem::take(&mut f.blocks).into_iter().map(Some).collect();
    f.blocks = order.iter().map(|b| blocks[*b].take().unwrap()).collect();
    for k in &mut f.blocks {
        match &mut k.term {
            Term::Jmp(t, _) => *t = at[*t],
            Term::Br(_, t, e) => (*t, *e) = (at[*t], at[*e]),
            _ => {}
        }
    }
    for l in &mut f.loops {
        *l = Loop { before: at[l.before], first: at[l.first], last: at[l.last], ..*l };
    }
}
/// Removes unreachable blocks' contents and values that nothing needs.
fn sweep(f: &mut Func) {
    let mut reach = vec![false; f.blocks.len()];
    let mut todo = vec![0];
    while let Some(b) = todo.pop() {
        if std::mem::replace(&mut reach[b], true) {
            continue;
        }
        match &f.blocks[b].term {
            Term::Jmp(t, _) => todo.push(*t),
            Term::Br(_, t, e) => todo.extend([*t, *e]),
            _ => {}
        }
    }
    for (b, k) in f.blocks.iter_mut().enumerate() {
        if !reach[b] {
            k.ins.clear();
            k.params.clear();
            k.term = Term::Dead;
        }
    }
    let mut used = vec![false; f.vals.len()];
    let mut todo: Vec<V> = vec![];
    for k in &f.blocks {
        for v in &k.ins {
            if f.vals[*v as usize].has_effect() {
                todo.push(*v);
            }
        }
        if let Term::Br(..) | Term::Ret(..) = k.term {
            term_operands(&k.term, |v| todo.push(v));
        }
    }
    // A block parameter is needed only if something needs it; then so are the values passed for it.
    let mut feeds: HashMap<V, Vec<V>> = HashMap::new();
    for k in &f.blocks {
        if let Term::Jmp(t, a) = &k.term {
            for (p, v) in f.blocks[*t].params.iter().zip(a) {
                feeds.entry(*p).or_default().push(*v);
            }
        }
    }
    while let Some(v) = todo.pop() {
        if std::mem::replace(&mut used[v as usize], true) {
            continue;
        }
        operands(f, v, |a| todo.push(a));
        if let Some(a) = feeds.get(&v) {
            todo.extend(a);
        }
    }
    let keep: Vec<Vec<bool>> = f.blocks.iter().map(|k| k.params.iter().map(|p| used[*p as usize]).collect()).collect();
    for k in f.blocks.iter_mut() {
        k.ins.retain(|v| used[*v as usize]);
        k.params.retain(|v| used[*v as usize]);
        if let Term::Jmp(t, a) = &mut k.term {
            let mut i = 0;
            a.retain(|_| {
                i += 1;
                keep[*t][i - 1]
            });
        }
    }
}

/// All blocks, each after those that every way to it passes through. Blocks are not stored in that order.
fn order(f: &Func) -> Vec<usize> {
    let mut seen = vec![false; f.blocks.len()];
    let mut out = vec![];
    let mut todo = vec![(0, false)];
    while let Some((b, left)) = todo.pop() {
        if left {
            out.push(b);
        } else if !std::mem::replace(&mut seen[b], true) {
            todo.push((b, true));
            match &f.blocks[b].term {
                Term::Jmp(t, _) => todo.push((*t, false)),
                Term::Br(_, t, e) => todo.extend([(*t, false), (*e, false)]),
                _ => {}
            }
        }
    }
    out.reverse();
    out.extend((0..f.blocks.len()).filter(|b| !seen[*b]));
    out
}
/// Splits every lane value into two halves, for processors whose registers hold 8 numbers.
/// A value that is the same in every lane is kept once.
pub fn halve(f: &Func) -> Func {
    let mut o = Func { vals: vec![], blocks: vec![], params: vec![], calls: f.calls.clone(), ..f.clone() };
    let mut map: Vec<[V; 2]> = vec![[NONE; 2]; f.vals.len()];
    let add = |vals: &mut Vec<Val>, v: Val| {
        vals.push(v);
        vals.len() as V - 1
    };
    let lanes = |t: Ty| matches!(t, Ty::F | Ty::I | Ty::M);
    for (i, v) in f.vals.iter().enumerate() {
        if v.op == Op::Iota {
            map[i] = [add(&mut o.vals, *v), add(&mut o.vals, Val { imm: v.imm + 8, ..*v })];
        } else if v.is_free() {
            map[i] = [add(&mut o.vals, *v); 2];
        } else if v.op == Op::Param {
            let a = add(&mut o.vals, *v);
            map[i] = [a, if lanes(v.ty) { add(&mut o.vals, *v) } else { a }];
        }
    }
    o.params = f.params.iter().map(|p| map[*p as usize][0]).collect();
    o.blocks = f.blocks.iter().map(|k| Block { params: vec![], ins: vec![], term: Term::None, depth: k.depth }).collect();
    for b in order(f) {
        let k = &f.blocks[b];
        let params = k
            .params
            .iter()
            .flat_map(|p| {
                let m = map[*p as usize];
                if m[0] == m[1] {
                    vec![m[0]]
                } else {
                    m.to_vec()
                }
            })
            .collect();
        let mut ins = vec![];
        for id in &k.ins {
            let v = f.vals[*id as usize];
            let mut put = |vals: &mut Vec<Val>, v: Val| {
                let i = add(vals, v);
                ins.push(i);
                i
            };
            let pair = |i: usize| v.a.map(|a| if a == NONE { NONE } else { map[a as usize][i] });
            let half = |i: usize| Val { a: pair(i), ..v };
            map[*id as usize] = match v.op {
                Op::Call => {
                    o.calls[v.imm as usize].args = f.calls[v.imm as usize].args.iter().map(|a| map[*a as usize][0]).collect();
                    [put(&mut o.vals, v); 2]
                }
                Op::Bits => {
                    let [a, b] = map[v.a[0] as usize];
                    let lo = put(&mut o.vals, Val { a: [a, NONE, NONE], ..v });
                    let hi = put(&mut o.vals, Val { a: [b, NONE, NONE], ..v });
                    let hi = put(&mut o.vals, Val { op: Op::Shl, a: [hi, NONE, NONE], imm: 8, ..v });
                    [put(&mut o.vals, Val { op: Op::Or, a: [lo, hi, NONE], ..v }); 2]
                }
                Op::FixSum => {
                    let [a, b] = map[v.a[0] as usize];
                    let lo = put(&mut o.vals, Val { a: [a, NONE, NONE], ..v });
                    let hi = put(&mut o.vals, Val { a: [b, NONE, NONE], ..v });
                    [put(&mut o.vals, Val { op: Op::Add, a: [lo, hi, NONE], ..v }); 2]
                }
                Op::HSum => {
                    let [a, b] = map[v.a[0] as usize];
                    let s = put(&mut o.vals, Val { op: Op::Add, ty: Ty::F, a: [a, b, NONE], ..v });
                    [put(&mut o.vals, Val { a: [s, NONE, NONE], ..v }); 2]
                }
                Op::Load if lanes(v.ty) => [put(&mut o.vals, half(0)), put(&mut o.vals, Val { imm: v.imm + 32, ..half(0) })],
                Op::Store if lanes(f.vals[v.a[2] as usize].ty) => [
                    put(&mut o.vals, half(0)),
                    put(&mut o.vals, Val { imm: v.imm + 32, a: [pair(0)[0], pair(0)[1], pair(1)[2]], ..v }),
                ],
                Op::Gather => [put(&mut o.vals, half(0)), put(&mut o.vals, Val { a: [pair(0)[0], pair(1)[1], NONE], ..v })],
                _ if lanes(v.ty) && v.op != Op::LoadSplat && pair(0) != pair(1) => {
                    [put(&mut o.vals, half(0)), put(&mut o.vals, half(1))]
                }
                _ => [put(&mut o.vals, half(0)); 2],
            };
        }
        (o.blocks[b].params, o.blocks[b].ins) = (params, ins);
    }
    // Values passed to a block may be defined after it in the text, so jumps come last.
    for (b, k) in f.blocks.iter().enumerate() {
        let m = |v: &V| map[*v as usize];
        o.blocks[b].term = match &k.term {
            Term::Jmp(t, a) => Term::Jmp(
                *t,
                a.iter()
                    .zip(&f.blocks[*t].params)
                    .flat_map(|(v, p)| if lanes(f.vals[*p as usize].ty) { m(v).to_vec() } else { vec![m(v)[0]] })
                    .collect(),
            ),
            Term::Br(c, t, e) => Term::Br(m(c)[0], *t, *e),
            Term::Ret(a) => Term::Ret(a.iter().map(|v| m(v)[0]).collect()),
            t => t.clone(),
        };
    }
    o
}
/// Orders each block so that values are made just before they are needed, which keeps fewer of them alive at once.
pub fn schedule(f: &mut Func) {
    let mut block_of = vec![usize::MAX; f.vals.len()];
    for (b, k) in f.blocks.iter().enumerate() {
        k.ins.iter().for_each(|v| block_of[*v as usize] = b);
    }
    let mut outside = vec![false; f.vals.len()];
    for (b, k) in f.blocks.iter().enumerate() {
        for v in &k.ins {
            operands(f, *v, |a| {
                if block_of[a as usize] != b {
                    outside[a as usize] = true
                }
            });
        }
        term_operands(&k.term, |a| outside[a as usize] = true);
    }
    let mut done = vec![false; f.vals.len()];
    for b in 0..f.blocks.len() {
        let ins = std::mem::take(&mut f.blocks[b].ins);
        let mut out: Vec<V> = Vec::with_capacity(ins.len());
        fn emit(f: &Func, v: V, b: usize, block_of: &[usize], done: &mut [bool], out: &mut Vec<V>) {
            // An explicit stack: expressions can be nested very deeply.
            let mut st = vec![(v, false)];
            while let Some((v, ready)) = st.pop() {
                if done[v as usize] || block_of[v as usize] != b {
                    continue;
                }
                if ready {
                    done[v as usize] = true;
                    out.push(v);
                    continue;
                }
                st.push((v, true));
                let mut a = vec![];
                operands(f, v, |x| a.push(x));
                st.extend(a.iter().rev().map(|x| (*x, false)));
            }
        }
        let mut from = 0;
        for (i, v) in ins.iter().enumerate() {
            let x = f.vals[*v as usize];
            if !x.has_effect() {
                continue;
            }
            let hits = match x.op {
                Op::Call => f.calls[x.imm as usize].writes,
                Op::Res => 0,
                _ => x.ends(),
            };
            if hits != 0 {
                for w in &ins[from..i] {
                    let y = &f.vals[*w as usize];
                    if y.is_mem() && !y.has_effect() && y.kind & hits != 0 {
                        emit(f, *w, b, &block_of, &mut done, &mut out);
                    }
                }
                if hits == mem::ALL {
                    from = i;
                }
            }
            emit(f, *v, b, &block_of, &mut done, &mut out);
        }
        for v in &ins {
            if outside[*v as usize] {
                emit(f, *v, b, &block_of, &mut done, &mut out);
            }
        }
        for v in &ins {
            emit(f, *v, b, &block_of, &mut done, &mut out);
        }
        f.blocks[b].ins = out;
    }
}
