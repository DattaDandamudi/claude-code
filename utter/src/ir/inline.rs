//! Puts small calculations and procedures where they are called, which saves the call and lets their work take part
//! in what is around it. A small one that uses itself is unfolded once, so it calls itself less than half as often.
use super::*;

/// The most work a function may hold to be copied, and the most that is copied into one function.
const SMALL: usize = 40;
const SMALL_AGAIN: usize = 24;
const ROOM: usize = 700;

/// Does it begin by looking whether the stack is nearly full, as every function does that may call itself?
fn asks_for_stack(f: &Func) -> Option<B> {
    let Term::Br(c, _, go) = f.blocks[0].term else { return None };
    let x = &f.vals[c as usize];
    (x.op == Op::Below && f.vals[x.a[0] as usize].op == Op::Sp).then_some(go)
}
/// Its instructions, without those that only make failure messages.
fn size(f: &Func) -> usize {
    f.blocks.iter().filter(|b| !matches!(b.term, Term::Dead)).map(|b| b.ins.len() + 1).sum()
}
struct Paste<'a> {
    b: Build,
    own: &'a Func,
    known: &'a HashMap<u32, Func>,
    room: usize,
    /// the block that stands behind each one
    next: Vec<B>,
    /// A call in the middle cuts a block in two. The first piece of each block, and the last piece of each first one.
    head: Vec<B>,
    tail: Vec<B>,
    copied: bool,
}
impl Paste<'_> {
    fn block(&mut self, depth: u32, behind: B) -> B {
        let n = self.b.block();
        self.b.f.blocks[n].depth = depth;
        let then = std::mem::replace(&mut self.next[behind], n);
        self.next.push(then);
        self.head.push(n);
        self.tail.push(n);
        n
    }
    /// What to put in place of a call.
    fn callee(&self, sym: u32, level: usize) -> Option<Func> {
        if level > 0 {
            return None;
        }
        let f = if sym == self.own.sym { self.own } else { self.known.get(&sym)? };
        let most = if sym == self.own.sym { SMALL_AGAIN } else { SMALL };
        let fits = size(f) <= most.min(self.room) && (sym == self.own.sym || asks_for_stack(f).is_none());
        fits.then(|| f.clone())
    }
    fn value(&mut self, g: &Func, map: &mut [V], v: V) -> V {
        if v == NONE || map[v as usize] != NONE {
            return if v == NONE { v } else { map[v as usize] };
        }
        let x = g.vals[v as usize];
        debug_assert!(x.is_free(), "{}: {x:?}", g.name);
        let n = if x.op == Op::Slot { self.b.slot(g.slots[x.sym as usize]) } else { self.b.keyed(x, 0) };
        if x.op == Op::Slot {
            let same = |y: &&V| g.vals[**y as usize].op == Op::Slot && g.vals[**y as usize].sym == x.sym;
            (0..map.len() as V).collect::<Vec<_>>().iter().filter(same).for_each(|y| map[*y as usize] = n);
        }
        map[v as usize] = n;
        n
    }
    /// Copies `g` behind the current block and into it; continues after it and gives its answers.
    fn paste(&mut self, g: &Func, args: &[V], level: usize) -> Vec<V> {
        let from = self.b.cur;
        let depth = self.b.f.blocks[from].depth;
        let mut map = vec![NONE; g.vals.len()];
        g.params.iter().zip(args).for_each(|(p, a)| map[*p as usize] = *a);
        let mut at: Vec<B> = vec![];
        for (i, k) in g.blocks.iter().enumerate() {
            let n = if level == 0 && i == 0 { 0 } else { self.block(depth + k.depth, at.last().copied().unwrap_or(from)) };
            at.push(n);
            for p in &k.params {
                map[*p as usize] = self.b.param(n, g.vals[*p as usize].ty);
            }
        }
        for l in &g.loops {
            self.b.f.loops.push(Loop { before: at[l.before], first: at[l.first], last: at[l.last], turned: l.turned });
        }
        let order = order(g);
        let mut reach = vec![false; g.blocks.len()];
        reach[0] = true;
        for b in &order {
            if reach[*b] {
                match &g.blocks[*b].term {
                    Term::Jmp(t, _) => reach[*t] = true,
                    Term::Br(_, t, e) => (reach[*t], reach[*e]) = (true, true),
                    _ => {}
                }
            }
        }
        let answers: Vec<B> = order.iter().copied().filter(|b| reach[*b] && matches!(g.blocks[*b].term, Term::Ret(_))).collect();
        // Where it goes on, with the answers unless there is only one way to them.
        let mut after = NONE as B;
        let mut out = vec![];
        if level > 0 {
            after = self.block(depth, *at.last().unwrap());
            let h = self.head[from];
            self.head[after] = h;
            self.tail[h] = after;
            if answers.len() != 1 {
                out = g.ret.iter().map(|t| self.b.param(after, *t)).collect();
            }
            self.b.jmp(at[0], vec![]);
        }
        for b in order {
            let term = if reach[b] { &g.blocks[b].term } else { &Term::Dead };
            self.b.cur = at[b];
            if b != 0 {
                self.b.scope();
                self.b.meet();
            }
            let ins: &[V] = if reach[b] { &g.blocks[b].ins } else { &[] };
            for (i, v) in ins.iter().enumerate() {
                self.copy(g, &mut map, ins, i, *v, level);
            }
            match term {
                Term::Jmp(t, a) => {
                    let a = a.iter().map(|v| self.value(g, &mut map, *v)).collect();
                    self.b.jmp(at[*t], a);
                }
                Term::Br(_, _, go) if level > 0 && b == 0 && asks_for_stack(g).is_some() => self.b.jmp(at[*go], vec![]),
                Term::Br(c, t, e) => {
                    let c = self.value(g, &mut map, *c);
                    self.b.br(c, at[*t], at[*e]);
                }
                Term::Ret(v) => {
                    let v: Vec<V> = v.iter().map(|v| self.value(g, &mut map, *v)).collect();
                    if level == 0 {
                        self.b.ret(v);
                    } else if answers.len() == 1 {
                        out = v;
                        self.b.jmp(after, vec![]);
                    } else {
                        self.b.jmp(after, v);
                    }
                }
                Term::Dead | Term::None => self.b.dead(),
            }
            if b != 0 {
                self.b.scope_end();
            }
        }
        if level > 0 {
            if answers.is_empty() {
                // It never comes back; what follows is never reached.
                out = g.ret.iter().map(|t| self.b.raw(Op::Const, *t, [NONE; 3], 0)).collect();
            }
            self.b.cur = after;
            self.b.meet();
        }
        out
    }
    fn copy(&mut self, g: &Func, map: &mut [V], ins: &[V], i: usize, v: V, level: usize) {
        let x = g.vals[v as usize];
        if x.op == Op::Res {
            return; // with its call
        }
        if x.op == Op::Call {
            let c = g.calls[x.imm as usize].clone();
            let args: Vec<V> = c.args.iter().map(|a| self.value(g, map, *a)).collect();
            let all: Vec<V> = std::iter::once(v)
                .chain(ins[i + 1..].iter().copied().take_while(|r| g.vals[*r as usize].op == Op::Res))
                .collect();
            let new = if let Some(h) = self.callee(x.sym, level) {
                self.room -= size(&h);
                self.copied = true;
                self.paste(&h, &args, level + 1)
            } else {
                let ret: Vec<Ty> = all.iter().map(|r| g.vals[*r as usize].ty).filter(|t| *t != Ty::Void).collect();
                let r = self.b.call(x.sym, args, &ret, c.writes);
                self.b.f.calls.last_mut().unwrap().ends = c.ends;
                r
            };
            all.iter().zip(new).for_each(|(r, n)| map[*r as usize] = n);
            return;
        }
        let a = x.a.map(|a| self.value(g, map, a));
        let m = Mem { base: a[0], index: a[1], scale: x.scale, disp: x.imm, sym: x.sym, kind: x.kind };
        map[v as usize] = match x.op {
            Op::Load | Op::Load32 | Op::Load8 | Op::LoadSplat | Op::Gather => self.b.load_op(x.op, x.ty, m),
            Op::Store => {
                self.b.store(m, a[2]);
                return;
            }
            Op::AtomicAdd => {
                self.b.atomic_add(m, a[2]);
                return;
            }
            Op::Sqrt | Op::Floor | Op::Abs | Op::Neg | Op::Not => self.b.un(x.op, a[0]),
            Op::Shl | Op::Shr | Op::Sar if a[1] == NONE => self.b.shift(x.op, a[0], x.imm),
            Op::Add | Op::Sub | Op::Mul | Op::Div | Op::Min | Op::Max => self.b.bin(x.op, a[0], a[1]),
            Op::And | Op::Or | Op::Xor | Op::Lt | Op::Le | Op::Eq | Op::Ne | Op::Below => self.b.bin(x.op, a[0], a[1]),
            Op::Sel => self.b.sel(a[0], a[1], a[2]),
            Op::Cvt if x.imm == 0 => self.b.cvt(a[0], x.ty),
            _ => self.b.keyed(Val { a, ..x }, 0),
        };
    }
    /// Numbers the blocks as they stand.
    fn done(self) -> Func {
        let (mut f, mut at, mut order, mut b) = (self.b.f, vec![0; self.next.len()], vec![], 0);
        while b != NONE as B {
            at[b] = order.len();
            order.push(b);
            b = self.next[b];
        }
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
            *l = Loop { before: at[self.tail[l.before]], first: at[l.first], last: at[self.tail[l.last]], ..*l };
        }
        f
    }
}
/// `funcs` holds what is called before what calls it. Functions in `only_called` go once nobody calls them any more.
pub fn inline(funcs: &mut Vec<Func>, only_called: &[u32]) {
    let mut known: HashMap<u32, Func> = HashMap::new();
    for f in funcs.iter_mut() {
        let calls = |s: &dyn Fn(u32) -> bool| f.vals.iter().any(|v| v.op == Op::Call && s(v.sym));
        if calls(&|s| s == f.sym || known.contains_key(&s)) {
            let types: Vec<Ty> = f.params.iter().map(|p| f.vals[*p as usize].ty).collect();
            let b = Build::new(&f.name, f.sym, &types, &f.ret);
            let args = b.f.params.clone();
            let end = NONE as B;
            let mut p =
                Paste { b, own: f, known: &known, room: ROOM, next: vec![end], head: vec![0], tail: vec![0], copied: false };
            p.paste(f, &args, 0);
            if p.copied {
                let mut new = p.done();
                optimize(&mut new);
                *f = new;
            }
        }
        if only_called.contains(&f.sym) && size(f) <= SMALL {
            known.insert(f.sym, f.clone());
        }
    }
    loop {
        let used: std::collections::HashSet<u32> =
            funcs.iter().flat_map(|f| f.vals.iter().filter(|v| v.sym != NONE && v.sym != f.sym).map(|v| v.sym)).collect();
        let n = funcs.len();
        funcs.retain(|f| !only_called.contains(&f.sym) || used.contains(&f.sym));
        if funcs.len() == n {
            break;
        }
    }
}
