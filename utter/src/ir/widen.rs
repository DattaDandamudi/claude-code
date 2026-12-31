//! A loop that does the same with every item of some lists of numbers can work on 8 items at once, or 4 without
//! AVX-512. The loop as written stays: it does the last items, short lists, and everything unusual. In front of it
//! comes a wide one, entered only if a look at the numbers shows that it would do exactly the same: every item
//! exists, and what is written is read nowhere else. Sums are left alone, because adding in another order rounds
//! differently.
use super::*;

struct Plan {
    /// the block that enters the loop, and the values it passes
    enter: B,
    given: Vec<V>,
    /// the counter, and which parameter of the loop it is
    counter: V,
    which: usize,
    /// what each round does, in order
    steps: Vec<Step>,
    /// the counter's last value, or one more
    end: V,
    before_end: bool,
}
enum Step {
    /// the same every round
    Fixed(V),
    /// must be true, or false, and is the same every round
    Sure(V, bool),
    /// counter + number must be a place below this length
    Place(i64, V),
    /// works on items
    Wide(V),
}
struct Look<'a> {
    f: &'a Func,
    home: Vec<B>,
    range: (B, B),
    counter: V,
    /// parameters of the loop that never change
    fixed: Vec<V>,
}
impl Look<'_> {
    fn inside(&self, v: V) -> bool {
        let h = self.home[v as usize];
        h != B::MAX && (self.range.0..=self.range.1).contains(&h) && !self.fixed.contains(&v)
    }
    /// The number that this is more than the counter.
    fn ahead(&self, v: V) -> Option<i64> {
        if v == self.counter {
            return Some(0);
        }
        let x = &self.f.vals[v as usize];
        if v == NONE || !self.inside(v) || x.ty != Ty::L {
            return None;
        }
        let known = |v: V| Some(&self.f.vals[v as usize]).filter(|x| x.op == Op::Const && x.imm.abs() < 1 << 20).map(|x| x.imm);
        match x.op {
            Op::Add => match known(x.a[1]) {
                Some(c) => Some(self.ahead(x.a[0])? + c),
                None => Some(self.ahead(x.a[1])? + known(x.a[0])?),
            },
            Op::Sub => Some(self.ahead(x.a[0])? - known(x.a[1])?),
            _ => None,
        }
    }
}
fn plan(f: &Func, l: &Loop) -> Option<Plan> {
    if f.loops.iter().any(|o| o.first > l.first && o.last <= l.last) {
        return None;
    }
    let mut home = vec![B::MAX; f.vals.len()];
    let mut from: Vec<Vec<B>> = vec![vec![]; f.blocks.len()];
    for (b, k) in f.blocks.iter().enumerate() {
        k.params.iter().chain(&k.ins).for_each(|v| home[*v as usize] = b);
        match &k.term {
            Term::Jmp(t, _) => from[*t].push(b),
            Term::Br(_, t, e) => {
                from[*t].push(b);
                from[*e].push(b);
            }
            _ => {}
        }
    }
    let [one, other] = from[l.first][..] else { return None };
    let within = |b: B| (l.first..=l.last).contains(&b);
    let (enter, round) = if within(one) { (other, one) } else { (one, other) };
    if within(enter) || !within(round) {
        return None;
    }
    let (Term::Jmp(_, given), Term::Jmp(_, back)) = (&f.blocks[enter].term, &f.blocks[round].term) else { return None };
    let params = &f.blocks[l.first].params;
    let changes: Vec<usize> = (0..params.len()).filter(|i| back[*i] != params[*i]).collect();
    let [which] = changes[..] else { return None };
    let fixed = params.iter().enumerate().filter(|p| p.0 != which).map(|p| *p.1).collect();
    let look = Look { f, home, range: (l.first, l.last), counter: params[which], fixed };
    if f.vals[look.counter as usize].ty != Ty::L || look.ahead(back[which]) != Some(1) {
        return None;
    }
    let mut steps = vec![];
    let (mut b, mut stores) = (l.first, 0);
    let mut wide = vec![false; f.vals.len()];
    let (end, before_end) = loop {
        for v in &f.blocks[b].ins {
            let x = &f.vals[*v as usize];
            let mut fixed = !matches!(x.op, Op::Store | Op::AtomicAdd | Op::Call | Op::Res | Op::Sp);
            operands(f, *v, |a| fixed &= !look.inside(a));
            // An operand made here is fine if it is itself the same every round.
            let same = |a: V, steps: &[Step]| !look.inside(a) || steps.iter().any(|s| matches!(s, Step::Fixed(v) if *v == a));
            if !fixed && !x.has_effect() {
                fixed = true;
                operands(f, *v, |a| fixed &= same(a, &steps));
            }
            if fixed {
                // A number read again and again may be one that is written; that is looked at before the loop.
                if x.is_mem() && !(x.op == Op::Load && matches!(x.ty, Ty::L | Ty::D) && x.a[0] != NONE && x.sym == NONE) {
                    return None;
                }
                steps.push(Step::Fixed(*v));
                continue;
            }
            if look.ahead(*v).is_some() || matches!(x.op, Op::Lt | Op::Le | Op::Eq | Op::Ne | Op::Below) {
                continue;
            }
            let item =
                |x: &Val| x.a[0] != NONE && x.sym == NONE && same(x.a[0], &steps) && x.scale == 8 && look.ahead(x.a[1]).is_some();
            let number = |a: V| f.vals[a as usize].ty == Ty::D && (wide[a as usize] || same(a, &steps));
            let fits = match x.op {
                Op::Load => x.ty == Ty::D && item(x),
                Op::Store => {
                    stores += 1;
                    item(x) && number(x.a[2])
                }
                Op::Cvt => x.ty == Ty::D && x.imm == 0 && look.ahead(x.a[0]).is_some(),
                Op::Add | Op::Sub | Op::Mul | Op::Div | Op::Min | Op::Max => x.ty == Ty::D && number(x.a[0]) && number(x.a[1]),
                Op::Sqrt | Op::Floor | Op::Abs | Op::Neg => x.ty == Ty::D && number(x.a[0]),
                _ => false,
            };
            if !fits {
                return None;
            }
            wide[*v as usize] = true;
            steps.push(Step::Wide(*v));
        }
        let dead = |b: B| matches!(f.blocks[b].term, Term::Dead);
        match &f.blocks[b].term {
            Term::Jmp(t, a) if a.is_empty() && *t > b && within(*t) => b = *t,
            Term::Br(c, t, e) => {
                let x = &f.vals[*c as usize];
                if *t == round || *e == round {
                    let same = |a: V| !look.inside(a);
                    break match x.op {
                        _ if !f.blocks[round].ins.is_empty() => return None,
                        Op::Le if *t == round && look.ahead(x.a[0]) == Some(1) && same(x.a[1]) => (x.a[1], false),
                        Op::Lt if *t == round && look.ahead(x.a[0]) == Some(1) && same(x.a[1]) => (x.a[1], true),
                        Op::Lt if *e == round && look.ahead(x.a[1]) == Some(1) && same(x.a[0]) => (x.a[0], false),
                        Op::Le if *e == round && look.ahead(x.a[1]) == Some(1) && same(x.a[0]) => (x.a[0], true),
                        _ => return None,
                    };
                }
                let (go, yes) = if dead(*e) { (*t, true) } else { (*e, false) };
                if dead(*t) == dead(*e) || go <= b || !within(go) {
                    return None;
                }
                let same = |a: V| !look.inside(a) || steps.iter().any(|s| matches!(s, Step::Fixed(v) if *v == a));
                if same(*c) {
                    steps.push(Step::Sure(*c, yes));
                } else if x.op == Op::Below && yes && same(x.a[1]) {
                    steps.push(Step::Place(look.ahead(x.a[0])?, x.a[1]));
                } else {
                    return None;
                }
                b = go;
            }
            _ => return None,
        }
    };
    (stores > 0).then(|| Plan { enter, given: given.clone(), counter: look.counter, which, steps, end, before_end })
}

/// Writes new blocks. They stand at the end until all blocks are numbered again.
struct Write<'a> {
    f: &'a mut Func,
    at: B,
    depth: u32,
    /// the loop as written, as a way out for anything unusual
    plain: B,
    /// what values of the loop have become
    now: HashMap<V, V>,
}
impl Write<'_> {
    fn val(&mut self, x: Val) -> V {
        self.f.vals.push(x);
        let v = self.f.vals.len() as V - 1;
        if !x.is_free() {
            self.f.blocks[self.at].ins.push(v);
        }
        v
    }
    fn op(&mut self, op: Op, ty: Ty, a: V, b: V) -> V {
        self.val(Val { op, ty, a: [a, b, NONE], imm: 0, sym: NONE, scale: 1, kind: 0 })
    }
    fn int(&mut self, imm: i64) -> V {
        self.val(Val { op: Op::Const, ty: Ty::L, a: [NONE; 3], imm, sym: NONE, scale: 1, kind: 0 })
    }
    fn more(&mut self, v: V, by: i64) -> V {
        let x = self.f.vals[v as usize];
        if x.op == Op::Const {
            return self.int(x.imm + by);
        }
        let by = self.int(by);
        self.op(Op::Add, Ty::L, v, by)
    }
    fn block(&mut self) -> B {
        self.f.blocks.push(Block { params: vec![], ins: vec![], term: Term::None, depth: self.depth });
        self.f.blocks.len() - 1
    }
    /// From here on this is true; otherwise the loop runs as written.
    fn must(&mut self, c: V, yes: bool) {
        let next = self.block();
        let (t, e) = if yes { (next, self.plain) } else { (self.plain, next) };
        self.f.blocks[self.at].term = Term::Br(c, t, e);
        self.at = next;
    }
    fn get(&self, v: V) -> V {
        self.now.get(&v).copied().unwrap_or(v)
    }
}
/// Where a round reads or writes: the address for a counter of zero, or one address for all rounds.
#[derive(Clone, Copy, PartialEq)]
struct Spot {
    base: V,
    index: V,
    scale: u8,
    at: i64,
    moves: bool,
    writes: bool,
}
fn build(f: &mut Func, l: usize, p: Plan, lanes: i64) {
    let first = f.loops[l].first;
    let (old, inner) = (f.blocks.len(), f.blocks[first].depth);
    let depth = f.blocks[p.enter].depth;
    let look = |f: &Func, v: V| {
        // Every index that got here is the counter and a number.
        let mut c = 0;
        let mut v = v;
        while v != p.counter {
            let x = f.vals[v as usize];
            let known = |v: V| Some(&f.vals[v as usize]).filter(|x| x.op == Op::Const).map(|x| x.imm);
            (c, v) = match (x.op, known(x.a[1])) {
                (Op::Sub, Some(n)) => (c - n, x.a[0]),
                (_, Some(n)) => (c + n, x.a[0]),
                _ => (c + known(x.a[0]).unwrap(), x.a[1]),
            };
        }
        c
    };
    let mut w = Write { f, at: old, depth, plain: old + 1, now: HashMap::new() };
    let start = w.block();
    let plain = w.block();
    w.f.blocks[p.enter].term = Term::Jmp(start, vec![]);
    w.f.blocks[plain].term = Term::Jmp(first, p.given.clone());
    let params = w.f.blocks[first].params.clone();
    params.iter().zip(&p.given).for_each(|(p, g)| _ = w.now.insert(*p, *g));
    let from = p.given[p.which];
    // Enough rounds to be worth it, and one for the loop as written, which knows where to go on afterwards.
    let end = if p.before_end { w.more(p.end, -1) } else { p.end };
    let enough = w.more(from, 2 * lanes);
    let c = w.op(Op::Le, Ty::L, enough, end);
    w.must(c, true);
    let mut last = w.more(end, -1);
    let mut spots: Vec<Spot> = vec![];
    for s in &p.steps {
        match s {
            Step::Fixed(v) => {
                let mut x = w.f.vals[*v as usize];
                x.a = x.a.map(|a| if a == NONE { a } else { w.get(a) });
                if x.op == Op::Load && x.ty == Ty::D {
                    spots.push(Spot { base: x.a[0], index: x.a[1], scale: x.scale, at: x.imm, moves: false, writes: false });
                }
                let new = w.val(x);
                w.now.insert(*v, new);
            }
            Step::Sure(c, yes) => {
                let c = w.get(*c);
                w.must(c, *yes);
            }
            Step::Place(ahead, len) => {
                let (at, zero) = (w.more(from, *ahead), w.int(0));
                let c = w.op(Op::Le, Ty::L, zero, at);
                w.must(c, true);
                let len = w.get(*len);
                let top = w.more(len, -1 - ahead);
                let c = w.op(Op::Lt, Ty::L, top, last);
                last = w.val(Val { op: Op::Sel, ty: Ty::L, a: [c, top, last], imm: 0, sym: NONE, scale: 1, kind: 0 });
            }
            Step::Wide(v) => {
                let x = w.f.vals[*v as usize];
                if x.is_mem() {
                    let base = w.get(x.a[0]);
                    let at = x.imm + 8 * look(w.f, x.a[1]);
                    spots.push(Spot { base, index: NONE, scale: 8, at, moves: true, writes: x.op == Op::Store });
                }
            }
        }
    }
    // The counter's last value for a wide round.
    let last = w.more(last, 1 - lanes);
    let c = w.op(Op::Le, Ty::L, from, last);
    w.must(c, true);
    // What is written must lie apart from everything else that is read or written, or be the very same item.
    let mut seen: Vec<Spot> = vec![];
    spots.retain(|s| !seen.contains(s) && (seen.push(*s), true).1);
    let mut ends: HashMap<usize, (V, V)> = HashMap::new();
    for i in 0..spots.len() {
        for j in 0..spots.len() {
            let (a, b) = (spots[i], spots[j]);
            let same = a.moves && b.moves && a.base == b.base && a.at == b.at;
            if i == j || !a.writes || b.writes && j < i || same {
                continue;
            }
            for k in [i, j] {
                if ends.contains_key(&k) {
                    continue;
                }
                let s = spots[k];
                let place = |w: &mut Write, i: V| {
                    let i = if i == NONE { w.int(0) } else { i };
                    let shift = Val {
                        op: Op::Shl,
                        ty: Ty::L,
                        a: [i, NONE, NONE],
                        imm: s.scale.trailing_zeros() as i64,
                        sym: NONE,
                        scale: 1,
                        kind: 0,
                    };
                    let i = w.val(shift);
                    let a = w.op(Op::Add, Ty::L, s.base, i);
                    w.more(a, s.at)
                };
                let low = place(&mut w, if s.moves { from } else { s.index });
                let high = if s.moves { place(&mut w, last) } else { low };
                let high = w.more(high, if s.moves { 8 * lanes } else { 8 });
                ends.insert(k, (low, high));
            }
            let (a, b) = (ends[&i], ends[&j]);
            let (x, y) = (w.op(Op::Le, Ty::L, a.1, b.0), w.op(Op::Le, Ty::L, b.1, a.0));
            let c = w.op(Op::Or, Ty::L, x, y);
            w.must(c, true);
        }
    }
    // Numbers that are the same every round, once in every lane.
    let mut spread: HashMap<V, V> = HashMap::new();
    for s in &p.steps {
        let Step::Wide(v) = s else { continue };
        let x = w.f.vals[*v as usize];
        for a in if x.is_mem() { [x.a[2], NONE, NONE] } else { x.a } {
            let wide = |s: &Step| matches!(s, Step::Wide(v) if *v == a);
            if a != NONE && w.f.vals[a as usize].ty == Ty::D && !p.steps.iter().any(wide) && !spread.contains_key(&a) {
                let one = w.get(a);
                let all = w.op(Op::Splat, Ty::W, one, NONE);
                spread.insert(a, all);
            }
        }
    }
    let before = w.at;
    w.depth = inner;
    let (round, again, done) = (w.block(), w.block(), w.block());
    w.f.blocks[done].depth = depth;
    w.f.blocks[before].term = Term::Jmp(round, vec![from]);
    w.at = round;
    let mut param = w.f.vals[p.counter as usize];
    param.op = Op::Param;
    w.f.vals.push(param);
    let counter = w.f.vals.len() as V - 1;
    w.f.blocks[round].params.push(counter);
    for s in &p.steps {
        let Step::Wide(v) = s else { continue };
        let mut x = w.f.vals[*v as usize];
        let wide = |w: &Write, a: V| if a == NONE { a } else { *spread.get(&a).unwrap_or_else(|| &w.now[&a]) };
        if x.is_mem() {
            x.imm += 8 * look(w.f, x.a[1]);
            x.a = [w.get(x.a[0]), counter, wide(&w, x.a[2])];
        } else if x.op == Op::Cvt {
            // The counter as a number, and one more in each lane. It is the place of an item, so this is exact.
            let i = w.more(counter, look(w.f, x.a[0]));
            let i = w.op(Op::Cvt, Ty::D, i, NONE);
            let i = w.op(Op::Splat, Ty::W, i, NONE);
            let steps = w.val(Val { op: Op::Iota, ty: Ty::W, a: [NONE; 3], imm: 0, sym: NONE, scale: 1, kind: 0 });
            x = Val { op: Op::Add, a: [i, steps, NONE], ..x };
        } else {
            x.a = x.a.map(|a| wide(&w, a));
        }
        if x.op != Op::Store {
            x.ty = Ty::W;
        }
        let new = w.val(x);
        w.now.insert(*v, new);
    }
    let next = w.more(counter, lanes);
    let c = w.op(Op::Le, Ty::L, next, last);
    w.f.blocks[round].term = Term::Br(c, again, done);
    w.f.blocks[again].term = Term::Jmp(round, vec![next]);
    let mut rest = p.given.clone();
    rest[p.which] = next;
    w.f.blocks[done].term = Term::Jmp(first, rest);
    f.loops.push(Loop { before, first: round, last: again, turned: true });
    // The new blocks belong right in front of the loop.
    renumber(f, |b| if b < old { (b, 1) } else { (first, 0) });
}
pub fn widen(f: &mut Func, lanes: i64) {
    for l in 0..f.loops.len() {
        if let Some(p) = plan(f, &f.loops[l]) {
            build(f, l, p, lanes);
        }
    }
}
