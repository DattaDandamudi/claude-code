//! A number that is needed again after a call has to wait for it in memory, because calls may use every number
//! register. Here such a number is copied to memory as late as possible, just before the first call it has to
//! outlast. Up to there, and on every way that makes no call, it stays in its register.
use super::*;

/// A place in a block: before instruction `1`, or before what ends the block if that is their count.
type Spot = (B, usize);

struct Flow {
    /// position of each block in an order where dominating blocks come first; `usize::MAX` if it is never reached
    rank: Vec<usize>,
    above: Vec<B>,
    from: Vec<Vec<B>>,
}
impl Flow {
    fn new(f: &Func) -> Flow {
        let n = f.blocks.len();
        let goes = |b: B| match &f.blocks[b].term {
            Term::Jmp(t, _) => vec![*t],
            Term::Br(_, t, e) => vec![*t, *e],
            _ => vec![],
        };
        let mut rank = vec![usize::MAX; n];
        let mut from: Vec<Vec<B>> = vec![vec![]; n];
        let mut list = vec![];
        rank[0] = 0;
        for b in order(f) {
            // Every block that is reached comes after one that leads to it.
            if rank[b] != usize::MAX {
                rank[b] = list.len();
                list.push(b);
                for t in goes(b) {
                    from[t].push(b);
                    rank[t] = rank[t].min(usize::MAX - 1);
                }
            }
        }
        let mut above = vec![usize::MAX; n];
        above[0] = 0;
        let mut flow = Flow { rank, above: vec![], from };
        let mut again = true;
        while std::mem::take(&mut again) {
            for b in &list[1..] {
                let ways = flow.from[*b].iter().filter(|p| above[**p] != usize::MAX).copied();
                let new = ways.reduce(|x, y| flow.meet(&above, x, y)).unwrap();
                again |= above[*b] != new;
                above[*b] = new;
            }
        }
        flow.above = above;
        flow
    }
    fn meet(&self, above: &[B], mut x: B, mut y: B) -> B {
        while x != y {
            if self.rank[x] > self.rank[y] {
                x = above[x];
            } else {
                y = above[y];
            }
        }
        x
    }
    fn dominates(&self, a: B, mut b: B) -> bool {
        while self.rank[b] > self.rank[a] {
            b = self.above[b];
        }
        a == b
    }
}
pub fn split(f: &mut Func) {
    let calls: Vec<Vec<usize>> = f
        .blocks
        .iter()
        .map(|k| {
            let is = |v: &V| f.vals[*v as usize].op == Op::Call && !f.calls[f.vals[*v as usize].imm as usize].ends;
            k.ins.iter().enumerate().filter(|x| is(x.1)).map(|x| x.0).collect()
        })
        .collect();
    if calls.iter().all(|c| c.is_empty()) {
        return;
    }
    let flow = Flow::new(f);
    let single = |f: &Func, v: V| matches!(f.vals[v as usize].ty, Ty::D | Ty::S) && !f.vals[v as usize].is_free();
    let mut made: Vec<(V, B, usize)> = f.params.iter().map(|p| (*p, 0, 0)).collect();
    let mut uses: HashMap<V, Vec<Spot>> = HashMap::new();
    for (b, k) in f.blocks.iter().enumerate().filter(|b| flow.rank[b.0] != usize::MAX) {
        made.extend(k.params.iter().map(|p| (*p, b, 0)));
        for (i, v) in k.ins.iter().enumerate() {
            made.push((*v, b, i + 1));
            operands(f, *v, |a| uses.entry(a).or_default().push((b, i)));
        }
        term_operands(&k.term, |a| uses.entry(a).or_default().push((b, k.ins.len())));
    }
    let mut copies: Vec<(Spot, V)> = vec![];
    for (v, home, start) in made {
        if !single(f, v) {
            continue;
        }
        let Some(uses) = uses.get(&v) else { continue };
        // The calls between where the value is made and these uses.
        let outlasts = |uses: &[Spot]| {
            let mut out: Vec<Spot> = vec![];
            let mut seen: Vec<B> = vec![];
            let mut todo: Vec<(B, usize)> = uses.to_vec();
            while let Some((b, end)) = todo.pop() {
                let from = if b == home { start } else { 0 };
                out.extend(calls[b].iter().filter(|c| **c >= from && **c < end).map(|c| (b, *c)));
                if b != home && !seen.contains(&b) {
                    seen.push(b);
                    todo.extend(flow.from[b].iter().map(|p| (*p, f.blocks[*p].ins.len())));
                }
            }
            out
        };
        let over = outlasts(uses);
        let Some(mut at) = over.iter().map(|c| c.0).reduce(|x, y| flow.meet(&flow.above, x, y)) else { continue };
        let holds = |l: &Loop, b: B| (l.first..=l.last).contains(&b);
        let spot = loop {
            let spot = (at, over.iter().filter(|c| c.0 == at).map(|c| c.1).min().unwrap_or(f.blocks[at].ins.len()));
            let later = |u: &Spot| if u.0 == at { u.1 > spot.1 } else { flow.dominates(at, u.0) };
            let early: Vec<Spot> = uses.iter().filter(|u| !later(u)).copied().collect();
            let again = f.loops.iter().any(|l| holds(l, at) && !holds(l, home)) || !outlasts(&early).is_empty();
            if at == home {
                break (!again && !early.is_empty()).then_some(spot);
            }
            if !again {
                break Some(spot);
            }
            at = flow.above[at];
        };
        let Some(spot) = spot else { continue };
        let ty = f.vals[v as usize].ty;
        f.vals.push(Val { op: Op::Copy, ty, a: [v, NONE, NONE], imm: 0, sym: NONE, scale: 1, kind: 0 });
        let new = f.vals.len() as V - 1;
        copies.push((spot, new));
        for u in uses.iter().filter(|u| if u.0 == at { u.1 > spot.1 } else { flow.dominates(at, u.0) }) {
            let to = |a: &mut V| {
                if *a == v {
                    *a = new
                }
            };
            let Some(w) = f.blocks[u.0].ins.get(u.1).copied() else {
                match &mut f.blocks[u.0].term {
                    Term::Jmp(_, a) | Term::Ret(a) => a.iter_mut().for_each(to),
                    _ => {}
                }
                continue;
            };
            let x = &mut f.vals[w as usize];
            if x.op == Op::Call {
                f.calls[x.imm as usize].args.iter_mut().for_each(to);
            } else {
                x.a.iter_mut().for_each(to);
            }
        }
    }
    // The last ones first, so that the places of the others stay true.
    copies.sort_by_key(|c| std::cmp::Reverse(c.0));
    for ((b, i), v) in copies {
        f.blocks[b].ins.insert(i, v);
    }
}
