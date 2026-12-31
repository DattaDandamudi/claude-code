//! Whole rules, looking around, the look of things, and the tables the runtime reads.
use super::acts::{effects, Effects};
use super::*;

/// Offsets in `Game` and `KindInfo` of runtime/game.hpp.
mod slot {
    pub const KINDS: usize = 88;
    pub const CHECK_TEXT: usize = 96;
    pub const CHECK_TIME: usize = 104;
    pub const PARTS: usize = 112;
    pub const NPARTS: usize = 120;
    pub const WORDS: usize = 128;
    pub const SHAPE: usize = 144;
    pub const GROUND: usize = 152;
    pub const GROUND_COLOR: usize = 160;
    pub const SURFACE: usize = 168;
    pub const LIGHT: usize = 176;
    pub const CAMERA: usize = 184;
    pub const START: usize = 192;
    pub const TICK: usize = 200;
    pub const CHECK: usize = 208;
    pub const SOUND: usize = 216;
}
/// Bytes of the three lanes of a position.
const V3: i64 = 192;
/// Offsets in `Surf`.
const SURF_WP: i64 = V3;
const SURF_ENT: i64 = 3 * V3;
const SURF_COLOR: i64 = SURF_ENT + 64;

impl Low<'_> {
    fn load3(cx: &mut Cx, p: V, at: i64) -> Val {
        Val { t: VEC, v: [0, 64, 128].map(|c| cx.b.load(Ty::F, ptr(p, at + c, mem::FIXED))) }
    }
    fn store3(cx: &mut Cx, p: V, at: i64, v: Val) {
        for c in 0..3 {
            cx.b.store(ptr(p, at + c as i64 * 64, mem::STACK), if v.t == VEC { v.v[c] } else { v.v[0] });
        }
    }
    /// Averages and the like that rules or pictures need, stored for all lanes.
    fn prepare(&mut self, cx: &mut Cx, list: Vec<(N, u32)>) -> R<()> {
        for (n, s) in list {
            let v = self.whole_kind(cx, &n)?;
            for c in 0..Self::parts(v.t) {
                let x = cx.b.cvt(v.v[c], Ty::S);
                cx.b.store(at(s, c as i64 * 4, mem::STACK), x);
            }
        }
        if std::mem::take(&mut cx.temps) {
            self.wind(cx);
        }
        Ok(())
    }
    /// One rule for all things of a kind: 16 things at a time, in chunks that threads share out.
    pub(super) fn each(&mut self, kd: usize, body: &N, name: &str) -> R<u32> {
        let sym = self.m.code();
        let mut cx = self.cx(&format!("{name} chunk"), sym, &[Ty::L], &[], At::Each(kd));
        let grains = [cx.b.f.params[0], 0]; // known once the body shows whether it looks around
        let grain =
            if within(body, &mut |n| matches!(n.op, "near" | "countnear" | "avgnear" | "nearest" | "distnear" | "pushnear")) {
                512
            } else {
                4096
            };
        let n = self.count[kd] as i64;
        let g = cx.b.cl(grain);
        let lo = cx.b.bin(Op::Mul, grains[0], g);
        let hi = cx.b.bin(Op::Add, lo, g);
        let n_ = cx.b.cl(n);
        let less = cx.b.bin(Op::Lt, hi, n_);
        let hi = cx.b.sel(less, hi, n_);
        let (h, p, id) = cx.b.loop_begin(&[lo]);
        let c = cx.b.bin(Op::Lt, p[0], hi);
        let (go, end) = (cx.b.block(), cx.b.block());
        cx.b.br(c, go, end);
        cx.b.cur = go;
        cx.entry = go;
        cx.lo = p[0];
        let (i, l) = (cx.b.iota(), cx.b.splat(p[0]));
        cx.id = cx.b.bin(Op::Add, i, l);
        let a = self.alive[kd];
        let (v, z) = (cx.b.load(Ty::F, at(a, 0, mem::THING).idx(p[0], 4)), cx.b.cf(0.0));
        let live = cx.b.bin(Op::Lt, z, v);
        cx.live = Self::cell(&mut cx, live);
        self.act(body, &mut cx)?;
        for (p, (c, written)) in cx.props.clone() {
            if written {
                for i in 0..Self::parts(self.pty(p)?) {
                    let (s, x) = (self.col(kd, p, i), Self::get(&cx, c + i));
                    cx.b.store(at(s, 0, mem::THING).idx(cx.lo, 4), x);
                }
            }
        }
        if cx.vanishes {
            let l = Self::get(&cx, cx.live);
            let n = cx.b.ci(n as i32);
            let real = cx.b.bin(Op::Lt, cx.id, n);
            let l = cx.b.bin(Op::And, l, real);
            let one_ = cx.b.cf(1.0);
            let x = cx.b.sel(l, one_, z);
            cx.b.store(at(a, 0, mem::THING).idx(cx.lo, 4), x);
        }
        let step = cx.b.cl(16);
        let next = cx.b.bin(Op::Add, cx.lo, step);
        cx.b.jmp(h, vec![next]);
        cx.b.loop_end(id);
        cx.b.cur = end;
        // Every total starts at zero before the loop and goes to the shared one after it.
        let adds: Vec<(usize, V, u32)> = cx.adds.clone().into_iter().map(|(g, s)| (g, s, self.m.room(8, 64))).collect();
        for (_, s, total) in &adds {
            let zero = cx.b.cl(0);
            let v = cx.b.load(Ty::L, ptr(*s, 0, mem::STACK));
            cx.b.atomic_add(at(*total, 0, mem::GLOB), v);
            cx.entry = 0;
            self.enter(&mut cx, |_, cx| cx.b.store(ptr(*s, 0, mem::STACK), zero));
        }
        cx.b.ret(vec![]);
        let (queries, uniforms) = (std::mem::take(&mut cx.queries), std::mem::take(&mut cx.uniforms));
        cx.entry = 0;
        self.finish(cx);
        for q in queries {
            self.scan(q);
        }
        let all = self.m.code();
        let mut cx = self.cx(name, all, &[], &[], At::Rule);
        self.prepare(&mut cx, uniforms)?;
        for (_, _, total) in &adds {
            let zero = cx.b.cl(0);
            cx.b.store(at(*total, 0, mem::GLOB), zero);
        }
        let (f, c) = (cx.b.addr(sym, 0), cx.b.cl((n + grain - 1) / grain));
        self.rt(&mut cx, "rt_parallel", vec![f, c], &[]);
        for (g, _, total) in &adds {
            let v = cx.b.load(Ty::L, at(*total, 0, mem::GLOB));
            let v = cx.b.cvt(v, Ty::D);
            let v = Self::mul(&mut cx, v, 1.0 / 1048576.0);
            let old = cx.b.load(Ty::D, at(self.glob_at[*g], 0, mem::GLOB));
            let v = cx.b.bin(Op::Add, old, v);
            cx.b.store(at(self.glob_at[*g], 0, mem::GLOB), v);
        }
        self.finish(cx);
        Ok(all)
    }
    /// One pass over the neighbours of 16 things collects everything a rule asked about them.
    fn scan(&mut self, q: Query) {
        let mut cx = self.cx("look around", q.sym, &[Ty::L, Ty::L], &[], At::Rule);
        let (lo, out) = (cx.b.f.params[0], cx.b.f.params[1]);
        let g = self.grid(q.kind);
        let r2 = (q.radius as f32) * (q.radius as f32);
        let me: Vec<u32> = (0..3).map(|c| self.col(q.me, 0, c)).collect();
        let near: Vec<u32> = (0..3).map(|c| self.grid_col(q.kind, 0, c)).collect();
        let ids = self.grid_id(q.kind);
        let alive = self.alive[q.me];
        // What lanes without a thing report.
        let (none, far) = (cx.b.cf(0.0), cx.b.cf(r2));
        for i in 0..q.cols.len() + 2 {
            cx.b.store(ptr(out, i as i64 * 64, mem::STACK), if i == 1 { far } else { none });
        }
        let s = |cx: &mut Cx, v: f32| {
            let v = cx.b.cd(v as f64);
            cx.b.cvt(v, Ty::S)
        };
        let grid = |cx: &mut Cx, d: i64| cx.b.load(Ty::S, at(g, d, mem::GRID));
        let (x0, z0, inv) = (grid(&mut cx, 0), grid(&mut cx, 4), grid(&mut cx, 8));
        let (nx, nz) = (cx.b.load32(at(g, 12, mem::GRID)), cx.b.load32(at(g, 16, mem::GRID)));
        let starts = cx.b.load(Ty::L, at(g, 24, mem::GRID));
        let (zero, one_, sixteen) = (cx.b.cl(0), cx.b.cl(1), cx.b.cl(16));
        let radius = s(&mut cx, q.radius as f32);
        let szero = s(&mut cx, 0.0);

        let (h, l, lanes) = cx.b.loop_begin(&[zero]);
        let l = l[0];
        let c = cx.b.bin(Op::Lt, l, sixteen);
        let (go, end) = (cx.b.block(), cx.b.block());
        cx.b.br(c, go, end);
        cx.b.cur = go;
        let i = cx.b.bin(Op::Add, lo, l);
        let a = cx.b.load(Ty::S, at(alive, 0, mem::THING).idx(i, 4));
        let c = cx.b.bin(Op::Lt, szero, a);
        let (work, next) = (cx.b.block(), cx.b.block());
        cx.b.br(c, work, next);
        cx.b.cur = work;
        let p: Vec<V> = me.iter().map(|m| cx.b.load(Ty::S, at(*m, 0, mem::THING).idx(i, 4))).collect();
        // The cell of a coordinate, kept inside the grid; "not a number" lands in cell 0.
        let cell = |cx: &mut Cx, v: V, from: V, n: V| {
            let v = cx.b.bin(Op::Sub, v, from);
            let v = cx.b.bin(Op::Mul, v, inv);
            let v = cx.b.bin(Op::Max, v, szero);
            let v = cx.b.cvt(v, Ty::D);
            let v = cx.b.cvt(v, Ty::L);
            let last = cx.b.bin(Op::Sub, n, one_);
            let inside = cx.b.bin(Op::Below, v, n);
            cx.b.sel(inside, v, last)
        };
        let (xl, xh) = (cx.b.bin(Op::Sub, p[0], radius), cx.b.bin(Op::Add, p[0], radius));
        let (zl, zh) = (cx.b.bin(Op::Sub, p[2], radius), cx.b.bin(Op::Add, p[2], radius));
        let (cx0, cx1) = (cell(&mut cx, xl, x0, nx), cell(&mut cx, xh, x0, nx));
        let (cz0, cz1) = (cell(&mut cx, zl, z0, nz), cell(&mut cx, zh, z0, nz));
        let wide: Vec<V> = p.iter().map(|p| cx.b.splat(*p)).collect();
        let id = cx.b.splat(i);
        // What is gathered: count, nearest and where, sums and the push.
        let minus = cx.b.ci(-1);
        let sums: Vec<usize> = (0..q.cols.len()).filter(|c| !matches!(q.cols[*c], Found::Nearest(..))).collect();
        let mut start = vec![none, far, minus];
        start.extend(sums.iter().map(|_| none));
        let mut rows = start.clone();
        rows.push(cz0);
        let (row, rp, rid) = cx.b.loop_begin(&rows);
        let k = rp.len() - 1;
        let c = cx.b.bin(Op::Le, rp[k], cz1);
        let (rgo, rend) = (cx.b.block(), cx.b.block());
        cx.b.br(c, rgo, rend);
        cx.b.cur = rgo;
        let line = cx.b.bin(Op::Mul, rp[k], nx);
        let (a, b) = (cx.b.bin(Op::Add, line, cx0), cx.b.bin(Op::Add, line, cx1));
        let from = cx.b.load32(ptr(starts, 0, mem::GRID).idx(a, 4));
        let to = cx.b.load32(ptr(starts, 4, mem::GRID).idx(b, 4));
        let mut inner = rp[..k].to_vec();
        inner.push(from);
        let (col, ip, iid) = cx.b.loop_begin(&inner);
        let j = ip[k];
        let c = cx.b.bin(Op::Lt, j, to);
        let (igo, iend) = (cx.b.block(), cx.b.block());
        cx.b.br(c, igo, iend);
        cx.b.cur = igo;
        let d: Vec<V> = (0..3)
            .map(|c| {
                let v = cx.b.load(Ty::F, at(near[c], 0, mem::GRID).idx(j, 4));
                cx.b.bin(Op::Sub, v, wide[c])
            })
            .collect();
        let d2 = Self::dot(&mut cx, Val { t: VEC, v: [d[0], d[1], d[2]] }, Val { t: VEC, v: [d[0], d[1], d[2]] });
        let (iota, wj, wto) = (cx.b.iota(), cx.b.splat(j), cx.b.splat(to));
        let at_ = cx.b.bin(Op::Add, iota, wj);
        let (real, close) = (cx.b.bin(Op::Lt, at_, wto), cx.b.bin(Op::Le, d2, far));
        let mut m = cx.b.bin(Op::And, real, close);
        if q.me == q.kind {
            let other = cx.b.load(Ty::I, at(ids, 0, mem::GRID).idx(j, 4));
            let other = cx.b.bin(Op::Ne, other, id);
            m = cx.b.bin(Op::And, m, other);
        }
        let unit = cx.b.cf(1.0);
        let one_each = cx.b.sel(m, unit, none);
        let mut now = vec![cx.b.bin(Op::Add, ip[0], one_each)];
        if q.best {
            let better = cx.b.bin(Op::Lt, d2, ip[1]);
            let better = cx.b.bin(Op::And, m, better);
            now.push(cx.b.sel(better, d2, ip[1]));
            now.push(cx.b.sel(better, at_, ip[2]));
        } else {
            now.extend([ip[1], ip[2]]);
        }
        let mut push = NONE;
        for (n, c) in sums.iter().enumerate() {
            let old = ip[3 + n];
            now.push(match q.cols[*c] {
                Found::Push(c) => {
                    if push == NONE {
                        let tiny = cx.b.cf(1e-4);
                        let d = cx.b.bin(Op::Max, d2, tiny);
                        let w = cx.b.bin(Op::Div, unit, d);
                        push = cx.b.sel(m, w, none);
                    }
                    let w = cx.b.bin(Op::Mul, d[c], push);
                    cx.b.bin(Op::Sub, old, w)
                }
                Found::Sum(p, c) => {
                    let s = self.grid_col(q.kind, p, c);
                    let v = cx.b.load(Ty::F, at(s, 0, mem::GRID).idx(j, 4));
                    let v = cx.b.sel(m, v, none);
                    cx.b.bin(Op::Add, old, v)
                }
                _ => unreachable!(),
            });
        }
        now.push(cx.b.bin(Op::Add, j, sixteen));
        cx.b.jmp(col, now);
        cx.b.loop_end(iid);
        cx.b.cur = iend;
        let mut now = ip[..k].to_vec();
        now.push(cx.b.bin(Op::Add, rp[k], one_));
        cx.b.jmp(row, now);
        cx.b.loop_end(rid);
        cx.b.cur = rend;
        let put = |cx: &mut Cx, i: usize, v: V| cx.b.store(ptr(out, i as i64 * 64, mem::STACK).idx(l, 4), v);
        let total = cx.b.hsum(rp[0]);
        put(&mut cx, 0, total);
        for (n, c) in sums.iter().enumerate() {
            let v = cx.b.hsum(rp[3 + n]);
            put(&mut cx, 2 + c, v);
        }
        if q.best {
            // The best of 16 lanes; the first of equals.
            let (b, w) = (cx.b.slot(64), cx.b.slot(64));
            cx.b.store(ptr(b, 0, mem::STACK), rp[1]);
            cx.b.store(ptr(w, 0, mem::STACK), rp[2]);
            let more = s(&mut cx, r2 * 1.0001);
            let neg = cx.b.cl(-1);
            let (h, p, bid) = cx.b.loop_begin(&[zero, more, neg]);
            let c = cx.b.bin(Op::Lt, p[0], sixteen);
            let (bgo, bend) = (cx.b.block(), cx.b.block());
            cx.b.br(c, bgo, bend);
            cx.b.cur = bgo;
            let v = cx.b.load(Ty::S, ptr(b, 0, mem::STACK).idx(p[0], 4));
            let wh = cx.b.load32(ptr(w, 0, mem::STACK).idx(p[0], 4));
            let (some, less) = (cx.b.bin(Op::Le, zero, wh), cx.b.bin(Op::Lt, v, p[1]));
            let c = cx.b.bin(Op::And, some, less);
            let (v, wh) = (cx.b.sel(c, v, p[1]), cx.b.sel(c, wh, p[2]));
            let n = cx.b.bin(Op::Add, p[0], one_);
            cx.b.jmp(h, vec![n, v, wh]);
            cx.b.loop_end(bid);
            cx.b.cur = bend;
            let some = cx.b.bin(Op::Le, zero, p[2]);
            let (yes, done) = (cx.b.block(), cx.b.block());
            cx.b.br(some, yes, done);
            cx.b.cur = yes;
            put(&mut cx, 1, p[1]);
            for (i, c) in q.cols.iter().enumerate() {
                if let Found::Nearest(prop, c) = c {
                    let g = self.grid_col(q.kind, *prop, *c);
                    let v = cx.b.load(Ty::S, at(g, 0, mem::GRID).idx(p[2], 4));
                    put(&mut cx, 2 + i, v);
                }
            }
            cx.b.jmp(done, vec![]);
            cx.b.cur = done;
        }
        cx.b.jmp(next, vec![]);
        cx.b.cur = next;
        let n = cx.b.bin(Op::Add, l, one_);
        cx.b.jmp(h, vec![n]);
        cx.b.loop_end(lanes);
        cx.b.cur = end;
        self.finish(cx);
    }
    /// Sorts the things of a kind into the grid.
    fn look(&mut self, cx: &mut Cx, k: usize) {
        let (radius, props) = self.grids[&k].clone();
        let mut cols = vec![];
        for p in &props {
            for c in 0..Self::parts(self.prop_ty[*p].unwrap()) {
                cols.push((self.col(k, *p, c), self.grid_col(k, *p, c)));
            }
        }
        let n = self.count[k] as i64;
        let relocs = cols.iter().enumerate().flat_map(|(i, (a, b))| [(i * 16, *a, 0), (i * 16 + 8, *b, 0)]).collect();
        let table = self.m.blob(vec![0; cols.len() * 16], 16, relocs);
        let r = cx.b.cd(radius as f32 as f64);
        let r = cx.b.cvt(r, Ty::S);
        let (g, ids, pos, alive) = (self.grid(k), self.grid_id(k), self.col(k, 0, 0), self.alive[k]);
        let a = vec![
            cx.b.addr(g, 0),
            r,
            cx.b.cl(n),
            cx.b.addr(pos, 0),
            cx.b.addr(alive, 0),
            cx.b.addr(ids, 0),
            cx.b.addr(table, 0),
            cx.b.cl(cols.len() as i64),
            cx.b.cl(self.stride(k)),
        ];
        self.rt(cx, "rt_grid", a, &[]);
    }
    fn stride(&self, k: usize) -> i64 {
        ((self.count[k] + 15) & !15).max(16) as i64
    }
    /// A function the runtime calls with a kind first: goes to the one for that kind.
    fn by_kind(&mut self, name: &str, params: &[Ty], list: &[(usize, u32)]) -> u32 {
        let sym = self.m.code();
        let mut cx = self.cx(name, sym, params, &[], At::Rule);
        let p = cx.b.f.params.clone();
        for (k, f) in list {
            let k = cx.b.cl(*k as i64);
            let c = cx.b.bin(Op::Eq, p[0], k);
            let (yes, no) = (cx.b.block(), cx.b.block());
            cx.b.br(c, yes, no);
            cx.b.cur = yes;
            cx.b.call(*f, p[1..].to_vec(), &[], mem::ALL);
            cx.b.ret(vec![]);
            cx.b.cur = no;
        }
        if name == "shape" {
            let far = cx.b.cf(1e9);
            cx.b.store(ptr(p[2], 0, mem::STACK), far);
        }
        self.finish(cx);
        sym
    }
    fn place_function(&mut self, at_: usize, sym: u32) {
        self.m.patch("g_game", at_, Patch::Addr(sym, 0));
    }

    /// Compiles the whole program. Mistakes come with the file and line they are in.
    pub fn run(mut self, texts: &dyn Fn(usize) -> String) -> Result<Lowered, Vec<(usize, usize, Say)>> {
        let p = self.p;
        let nk = p.names.count(Sym::Kind);
        for s in &p.sents {
            if s.n.op == "count" {
                self.count[s.n.kids[1].id()] += constant(&s.n.kids[0]).unwrap_or(0.0).clamp(0.0, 1e7) as usize;
            }
            self.may_read |= s.n.op == "allowread";
            self.may_write |= s.n.op == "allowwrite";
            if is_unit(s.n.op) {
                let kind = match s.n.op {
                    "func" | "valueis" | "testis" => UnitKind::Formula,
                    "action" => UnitKind::Proc,
                    _ => UnitKind::Calc,
                };
                let mut body = s.n.kids.last().unwrap().clone();
                if s.n.op == "testis" {
                    body = Node::new("whether", vec![body]);
                }
                let unit = Unit { inputs: inputs(&s.n), body, kind, file: s.file, line: s.line, lib: s.lib };
                self.units[s.n.kids[0].id()] = Some(unit);
            }
        }
        self.effects = self
            .units
            .iter()
            .map(|u| Effects { shared: false, inputs: vec![false; u.as_ref().map_or(0, |u| u.inputs.len())] })
            .collect();
        loop {
            let mut next = self.effects.clone();
            for (u, f) in self.units.iter().zip(&mut next) {
                if let Some(u) = u {
                    effects(&u.body, u.inputs.len(), &self.effects, f);
                }
            }
            if next == self.effects {
                break;
            }
            self.effects = next;
        }
        for k in 0..nk {
            let n = self.stride(k) as usize * 4;
            let s = self.m.room(n, 64);
            self.alive.push(s);
            for q in p.kind_props[k].iter().take(PROPS.len()) {
                self.col(k, *q, 0);
            }
        }

        let mut errs = vec![];
        let mut set: BTreeMap<&str, f64> =
            [("seed", 1.0), ("clock", 14.0), ("bloom", 1.0), ("exposure", 1.0), ("lens", 1.05)].into();
        let mut title = String::new();
        let (mut shape, mut light, mut surface) = (vec![], vec![], vec![]);
        let mut looks: BTreeMap<usize, Vec<N>> = BTreeMap::new();
        let mut look_site: BTreeMap<usize, u32> = BTreeMap::new();
        let (mut reach, mut range) = (vec![0.0f64; nk], vec![0.0f64; nk]);
        let mut checks: Vec<(f64, u32, usize)> = vec![];
        let (mut start, mut tick): (Vec<Step>, Vec<Step>) = (vec![], vec![]);
        let mut world = false;
        let mut seen: BTreeMap<&str, usize> = BTreeMap::new();
        // Shared values and properties are known everywhere, wherever they are introduced.
        let known = |s: &Sent| s.n.op == "prop" || s.n.op.starts_with("glob");
        let (first, rest): (Vec<_>, Vec<_>) = p.sents.iter().enumerate().partition(|s| known(s.1));
        for (si, s) in first.into_iter().chain(rest) {
            let (n, k) = (&s.n, &s.n.kids);
            self.file = s.file;
            self.line = s.line;
            self.site = 1000 + si as u32 * 64;
            self.trouble = None;
            seen.entry(n.op).or_insert(s.line);
            world |= !matches!(
                n.op,
                "begin"
                    | "global"
                    | "globtext"
                    | "globlist"
                    | "globtable"
                    | "globpos"
                    | "globtruth"
                    | "title"
                    | "seed"
                    | "allowread"
                    | "allowwrite"
                    | "fit"
                    | "use"
                    | "usefile"
            ) && !is_unit(n.op);
            let r = (|| -> R<()> {
                let me = &mut self;
                limits(n)?;
                match n.op {
                    "title" => title = k[0].text.replace('\n', " "),
                    "clock" => _ = set.insert("clock", k[0].num),
                    "city" => {
                        set.insert("city", constant(&k[0]).unwrap());
                        set.insert("tall", constant(&k[1]).unwrap());
                    }
                    "seed" | "fog" | "fogdeep" | "wet" | "bloom" | "exposure" | "clouds" | "fit" | "frametime" | "lens"
                    | "water" => {
                        set.insert(n.op, constant(&k[0]).unwrap());
                        if n.op == "seed" {
                            me.seed = constant(&k[0]).unwrap() as u32;
                        }
                    }
                    "kind" | "count" | "allowread" | "allowwrite" | "use" | "usefile" => {}
                    "prop" => {
                        let (kd, pr) = (k[0].id(), k[1].id());
                        let t = {
                            // A trial run, only to learn the type.
                            let mut cx = me.cx("", 0, &[], &[], At::Each(kd));
                            cx.live = Self::cell(&mut cx, NONE);
                            cx.lo = cx.b.cl(0);
                            cx.id = cx.b.ci(0);
                            me.ex(&k[2], &mut cx)?.t
                        };
                        if t > VEC {
                            return e(say!("things can have numbers and positions, but this is {}", type_name(t)));
                        }
                        if me.prop_ty[pr].is_some_and(|o| o != t) {
                            return e(say!("\"{}\" was a different kind of value before", me.pname(pr)));
                        }
                        me.prop_ty[pr] = Some(t);
                        me.site = 1000 + si as u32 * 64;
                        let a = Node::new("set", vec![k[1].clone(), k[2].clone()]);
                        let f = me.each(kd, &a, &format!("start of {}", me.pname(pr)))?;
                        start.push(Step::Call(f));
                    }
                    "global" | "globtext" | "globlist" | "globtable" | "globpos" | "globtruth" => {
                        let f = me.a_global(n)?;
                        start.push(Step::Call(f));
                    }
                    "reach" => reach[k[0].id()] = constant(&k[1]).unwrap(),
                    "shape" => {
                        let sym = me.m.code();
                        let mut cx = me.cx("shape", sym, &[Ty::L, Ty::L], &[], At::Shape);
                        let q = cx.b.f.params.clone();
                        cx.point = Self::load3(&mut cx, q[0], 0);
                        let v = me.num(&k[1], &mut cx)?;
                        cx.b.store(ptr(q[1], 0, mem::STACK), v);
                        me.finish(cx);
                        shape.retain(|x: &(usize, u32)| x.0 != k[0].id());
                        shape.push((k[0].id(), sym));
                    }
                    "color" | "glow" | "rough" | "metal" => {
                        // All sentences about one kind become one function, below; here each is only checked.
                        let kd = k[0].id();
                        let site = *look_site.entry(kd).or_insert(me.site);
                        let mut l = looks.get(&kd).cloned().unwrap_or_default();
                        l.push(n.clone());
                        me.site = site;
                        me.looks(kd, &l, 0)?;
                        looks.insert(kd, l);
                    }
                    "shine" => {
                        let kd = k[0].id();
                        let sym = me.m.code();
                        let mut cx = me.cx("light", sym, &[Ty::L, Ty::L], &[], At::Light(kd));
                        let q = cx.b.f.params.clone();
                        cx.first = q[0];
                        let (i, l) = (cx.b.iota(), cx.b.splat(q[0]));
                        cx.id = cx.b.bin(Op::Add, i, l);
                        let v = me.vec(&k[1], &mut cx)?;
                        Self::store3(&mut cx, q[1], 0, v);
                        me.finish(cx);
                        light.retain(|x: &(usize, u32)| x.0 != kd);
                        light.push((kd, sym));
                        range[kd] = constant(&k[2]).unwrap();
                    }
                    "ground" => {
                        let sym = me.m.code();
                        let mut cx = me.cx("ground", sym, &[Ty::L, Ty::L], &[], At::Ground);
                        let q = cx.b.f.params.clone();
                        cx.point = Self::load3(&mut cx, q[0], 0);
                        let v = me.num(&k[0], &mut cx)?;
                        cx.b.store(ptr(q[1], 0, mem::STACK), v);
                        me.finish(cx);
                        me.place_function(slot::GROUND, sym);
                    }
                    "groundcolor" => {
                        let sym = me.m.code();
                        let mut cx = me.cx("ground color", sym, &[Ty::L; 3], &[], At::GroundColor);
                        let q = cx.b.f.params.clone();
                        cx.point = Self::load3(&mut cx, q[0], 0);
                        cx.normal = Some(Self::load3(&mut cx, q[1], 0));
                        let v = me.vec(&k[0], &mut cx)?;
                        Self::store3(&mut cx, q[2], 0, v);
                        me.finish(cx);
                        me.place_function(slot::GROUND_COLOR, sym);
                    }
                    "sound" => {
                        let sym = me.m.code();
                        let mut cx = me.cx("sound", sym, &[Ty::L, Ty::L], &[], At::Sound);
                        let q = cx.b.f.params.clone();
                        cx.time = cx.b.load(Ty::F, ptr(q[0], 0, mem::FIXED));
                        let v = me.num(&k[0], &mut cx)?;
                        cx.b.store(ptr(q[1], 0, mem::STACK), v);
                        me.finish(cx);
                        me.place_function(slot::SOUND, sym);
                    }
                    "camera" => me.camera(&k[0], &k[1])?,
                    "start" | "each" => {
                        let kd = k[0].id();
                        let f = me.each(kd, &k[1], &format!("rule in line {}", s.line))?;
                        if n.op == "start" {
                            start.push(Step::Rule(f, near_kinds(&k[1])));
                        } else {
                            tick.push(Step::Call(f));
                        }
                    }
                    "tick" | "begin" => {
                        let sym = me.m.code();
                        let at_ = if n.op == "tick" { At::Rule } else { At::Script };
                        let mut cx = me.cx(&format!("line {}", s.line), sym, &[], &[], at_);
                        me.act(&k[0], &mut cx)?;
                        me.finish(cx);
                        if n.op == "tick" { &mut tick } else { &mut start }.push(Step::Call(sym));
                    }
                    "check" | "always" => {
                        let sym = me.m.code();
                        let mut cx = me.cx(&format!("check in line {}", s.line), sym, &[], &[Ty::L], At::View);
                        let c = me.cond(&k[k.len() - 1], &mut cx)?;
                        if cx.temps {
                            me.wind(&mut cx);
                        }
                        cx.b.ret(vec![c]);
                        me.finish(cx);
                        checks.push((if n.op == "check" { constant(&k[0]).unwrap() } else { -1.0 }, sym, si));
                    }
                    o if is_unit(o) => {}
                    o => return e(say!("internal: {}", o.to_string())),
                }
                Ok(())
            })();
            if let Err(m) = r {
                let (f, l) = self.trouble.take().unwrap_or((s.file, self.line));
                errs.push((f, l, m));
            }
        }
        for (f, l) in &looks {
            self.site = look_site[f];
            let sym = self.m.code();
            if self.looks(*f, l, sym).is_ok() {
                surface.push((*f, sym));
            }
        }
        if !errs.is_empty() {
            errs.sort_by_key(|x: &(usize, usize, Say)| (x.0, x.1));
            return Err(errs);
        }
        // Omissions are the most common mistake in natural-language programs, so look for them.
        let (has_shape, has_light) = (|k: usize| shape.iter().any(|x| x.0 == k), |k: usize| light.iter().any(|x| x.0 == k));
        for k in 0..nk {
            let many = p.names.name(Sym::Kind, k, true);
            if self.count[k] == 0 {
                self.warnings.push(say!("there are no {}: no sentence says how many exist", many.to_string()));
            }
            if !has_shape(k) && !has_light(k) {
                self.warnings.push(say!("{} are invisible: they have no shape and do not shine", many.to_string()));
            }
            if has_shape(k) && reach[k] == 0.0 {
                self.warnings.push(say!("no sentence says how big a {} can be; assuming 5 meters", self.kname(k)));
                reach[k] = 5.0;
            }
        }
        if world && !seen.contains_key("camera") {
            self.warnings.push("no camera: using a default view".into());
        }
        for (i, u) in self.units.iter().enumerate() {
            if u.as_ref().is_some_and(|u| u.kind != UnitKind::Formula && !u.lib)
                && !self.insts.keys().any(|k| k.0 == i)
                && !p.sents.iter().any(|s| within(&s.n, &mut |n| matches!(n.op, "call" | "do") && n.kids[0].id() == i))
            {
                self.warnings
                    .push(say!("\"{}\" is never used, so its meaning was not checked", p.names.name(Sym::Func, i, false)));
            }
        }
        if !seen.contains_key("camera") {
            let v = |x: f64, y: f64, z: f64| Node::new("vec", [x, y, z].map(Node::num).to_vec());
            self.camera(&v(0.0, 40.0, -120.0), &v(0.0, 10.0, 0.0)).unwrap();
        }
        self.frame_functions(nk, start, tick);
        self.tables(nk, &title, &set, &reach, &range, &has_shape, &has_light, &checks, &seen, world, texts);
        let f = self.by_kind("shape", &[Ty::L; 3], &shape);
        self.place_function(slot::SHAPE, f);
        let f = self.by_kind("surface", &[Ty::L; 2], &surface);
        self.place_function(slot::SURFACE, f);
        let f = self.by_kind("light", &[Ty::L; 3], &light);
        self.place_function(slot::LIGHT, f);
        // What nobody wrote: flat ground, no color of its own, silence.
        for (op, at_, params) in [("ground", slot::GROUND, 2), ("groundcolor", slot::GROUND_COLOR, 3), ("sound", slot::SOUND, 2)]
        {
            if !seen.contains_key(op) {
                let sym = self.m.code();
                let mut cx = self.cx(op, sym, &[Ty::L; 3][..params], &[], At::Rule);
                if op != "groundcolor" {
                    let (z, q) = (cx.b.cf(0.0), cx.b.f.params[1]);
                    cx.b.store(ptr(q, 0, mem::STACK), z);
                }
                self.finish(cx);
                self.place_function(at_, sym);
            }
        }
        let calculations: Vec<u32> = self.insts.values().map(|i| i.sym).collect();
        crate::ir::inline(&mut self.funcs, &calculations);
        Ok(Lowered { funcs: self.funcs, module: self.m, warnings: self.warnings, fit: set.get("fit").copied() })
    }
    /// The look of one kind; with `sym` 0 the code is thrown away.
    fn looks(&mut self, kd: usize, list: &[N], sym: u32) -> R<()> {
        let trial = sym == 0;
        let mut cx = self.cx("surface", sym, &[Ty::L], &[], At::Surface(kd));
        let s = cx.b.f.params[0];
        cx.point = Self::load3(&mut cx, s, 0);
        cx.normal = Some(Self::load3(&mut cx, s, SURF_WP + V3));
        cx.id = cx.b.load(Ty::I, ptr(s, SURF_ENT, mem::FIXED));
        for n in list {
            let v = self.ex(&n.kids[1], &mut cx)?;
            let v = if v.t > VEC { self.vec(&n.kids[1], &mut cx)? } else { v };
            match n.op {
                "color" => Self::store3(&mut cx, s, SURF_COLOR, v),
                "glow" => Self::store3(&mut cx, s, SURF_COLOR + V3 + 128, v),
                _ if v.t == VEC => return e("this must be a single number"),
                _ => cx.b.store(ptr(s, SURF_COLOR + V3 + if n.op == "rough" { 0 } else { 64 }, mem::STACK), v.v[0]),
            }
        }
        if !trial {
            self.finish(cx);
        }
        Ok(())
    }
    fn camera(&mut self, from: &N, to: &N) -> R<()> {
        let sym = self.m.code();
        let mut cx = self.cx("camera", sym, &[Ty::L], &[], At::View);
        let q = cx.b.f.params[0];
        let (a, b) = (self.vec(from, &mut cx)?, self.vec(to, &mut cx)?);
        for (i, v) in a.v.iter().chain(&b.v).enumerate() {
            cx.b.store(ptr(q, i as i64 * 8, mem::STACK), *v);
        }
        if cx.temps {
            self.wind(&mut cx);
        }
        self.finish(cx);
        self.place_function(slot::CAMERA, sym);
        Ok(())
    }
    /// Room for a shared value and the code that gives it its first content.
    fn a_global(&mut self, n: &N) -> R<u32> {
        let sym = self.m.code();
        let mut cx = self.cx("shared value", sym, &[], &[], At::Script);
        let v = self.ex(&n.kids[1], &mut cx)?;
        let fits = match n.op {
            "global" => v.t == NUM,
            "globtext" => v.t == TEXT,
            "globlist" => v.t & 15 == LIST,
            "globtable" => v.t & 15 == TABLE,
            "globpos" => v.t == VEC,
            _ => v.t == TRUTH,
        };
        if !fits {
            if n.op == "global" {
                self.num(&n.kids[1], &mut cx)?;
            }
            return e(say!("this starts as {}, which does not fit the sentence{}", type_name(v.t), self.quote(&cx, &n.kids[1])));
        }
        let g = n.kids[0].id();
        let room = match v.t & 15 {
            LIST => 40,
            TABLE => 64,
            _ => Self::parts(v.t) * 8,
        };
        let s = self.m.room(room, 8);
        self.glob_at[g] = s;
        self.glob_ty[g] = Some(v.t);
        let t = cx.b.cl(v.t);
        match v.t & 15 {
            LIST | TABLE => {
                let a = cx.b.addr(s, 0);
                self.rt(&mut cx, "rt_keep", vec![a, v.v[0], t], &[]);
            }
            TEXT => {
                let p = self.rt(&mut cx, "rt_own", vec![v.v[0], t], &[Ty::L]);
                cx.b.store(at(s, 0, mem::GLOB), p);
            }
            _ => self.store_item(&mut cx, at(s, 0, mem::GLOB), v),
        }
        if cx.temps {
            self.wind(&mut cx);
        }
        self.finish(cx);
        Ok(sym)
    }
    fn frame_functions(&mut self, nk: usize, start: Vec<Step>, tick: Vec<Step>) {
        let frame = std::mem::take(&mut self.frame);
        let sym = self.m.code();
        let mut cx = self.cx("start", sym, &[], &[], At::Rule);
        for k in 0..nk {
            let one_ = cx.b.cd(1.0);
            for (s, n) in [(self.alive[k], self.count[k] as i64), (self.col(k, 3, 0), self.stride(k))] {
                let (a, n) = (cx.b.addr(s, 0), cx.b.cl(n));
                self.rt(&mut cx, "rt_fill", vec![a, n, one_], &[]);
            }
        }
        for s in start {
            let (f, near) = match s {
                Step::Call(f) => (f, vec![]),
                Step::Rule(f, k) => (f, k),
            };
            for k in near {
                self.look(&mut cx, k);
            }
            cx.b.call(f, vec![], &[], mem::ALL);
        }
        self.prepare(&mut cx, frame.clone()).ok();
        self.finish(cx);
        self.place_function(slot::START, sym);

        let sym = self.m.code();
        let mut cx = self.cx("tick", sym, &[], &[], At::Rule);
        for k in self.grids.keys().copied().collect::<Vec<_>>() {
            self.look(&mut cx, k);
        }
        for s in tick {
            let (Step::Call(f) | Step::Rule(f, _)) = s;
            cx.b.call(f, vec![], &[], mem::ALL);
        }
        for k in 0..nk {
            if self.moves[k] {
                let (p, v) = (self.col(k, 0, 0), self.col(k, 1, 0));
                let a = vec![cx.b.addr(p, 0), cx.b.addr(v, 0), cx.b.cl(self.stride(k)), cx.b.cl(self.count[k] as i64)];
                self.rt(&mut cx, "rt_integrate", a, &[]);
            }
        }
        self.prepare(&mut cx, frame).ok();
        self.finish(cx);
        self.place_function(slot::TICK, sym);
    }
    #[allow(clippy::too_many_arguments)]
    fn tables(
        &mut self,
        nk: usize,
        title: &str,
        set: &BTreeMap<&str, f64>,
        reach: &[f64],
        range: &[f64],
        shape: &dyn Fn(usize) -> bool,
        light: &dyn Fn(usize) -> bool,
        checks: &[(f64, u32, usize)],
        seen: &BTreeMap<&str, usize>,
        world: bool,
        texts: &dyn Fn(usize) -> String,
    ) {
        let get = |k: &str| (set.get(k).copied().unwrap_or(0.0) as f32).to_le_bytes();
        let yes = |b: bool| (b as i32).to_le_bytes();
        let mut info = vec![];
        info.extend(self.seed.to_le_bytes());
        for k in ["clock", "city", "tall", "fog", "fogdeep", "wet", "bloom", "exposure", "clouds", "water", "lens", "frametime"] {
            info.extend(get(k));
        }
        info.extend([0; 4]);
        info.extend(yes(set.contains_key("water")));
        info.extend(yes(seen.contains_key("ground")));
        info.extend(yes(seen.contains_key("sound")));
        info.extend((nk as i32).to_le_bytes());
        info.extend((checks.len() as i32).to_le_bytes());
        info.extend(yes(!world));
        let t = self.m.constant(format!("{title}\0").as_bytes());
        self.m.patch("g_game", 0, Patch::Addr(t, 0));
        if self.lang.code != "en" {
            for (i, t) in crate::say::running(self.lang).into_iter().enumerate() {
                let t = self.m.constant(format!("{t}\0").as_bytes());
                self.m.patch("g_says", i * 8, Patch::Addr(t, 0));
            }
        }
        self.m.patch("g_game", 8, Patch::Bytes(info));

        let mut kinds = vec![];
        let mut relocs = vec![];
        let mut parts: Vec<(u32, i64)> = vec![];
        for k in 0..nk {
            kinds.extend((self.count[k] as i64).to_le_bytes());
            kinds.extend((reach[k] as f32).to_le_bytes());
            kinds.extend((range[k] as f32).to_le_bytes());
            kinds.extend((shape(k) as i64).to_le_bytes());
            kinds.extend((light(k) as i64).to_le_bytes());
            for s in
                [self.col(k, 0, 0), self.col(k, 0, 1), self.col(k, 0, 2), self.col(k, 2, 0), self.col(k, 3, 0), self.alive[k]]
            {
                relocs.push((kinds.len(), s, 0));
                kinds.extend([0; 8]);
            }
            for p in &self.p.kind_props[k].clone() {
                for c in 0..self.prop_ty[*p].map_or(1, Self::parts) {
                    parts.push((self.col(k, *p, c), self.count[k] as i64 * 4));
                }
            }
            parts.push((self.alive[k], self.count[k] as i64 * 4));
        }
        for (t, s) in self.glob_ty.iter().zip(&self.glob_at) {
            if let Some(NUM | VEC | TRUTH) = t {
                parts.push((*s, Self::parts(t.unwrap()) as i64 * 8));
            }
        }
        kinds.extend([0; 80]);
        let s = self.m.blob(kinds, 16, relocs);
        self.m.patch("g_game", slot::KINDS, Patch::Addr(s, 0));
        let mut b = vec![];
        for (_, n) in &parts {
            b.extend([0; 8]);
            b.extend(n.to_le_bytes());
        }
        let relocs = parts.iter().enumerate().map(|(i, x)| (i * 16, x.0, 0)).collect();
        let s = self.m.blob(b, 16, relocs);
        self.m.patch("g_game", slot::PARTS, Patch::Addr(s, 0));
        self.m.patch("g_game", slot::NPARTS, Patch::Bytes((parts.len() as i64).to_le_bytes().to_vec()));
        for (i, w) in self.words.into_iter().enumerate() {
            self.m.patch("g_game", slot::WORDS + i * 8, Patch::Addr(w, 0));
        }

        let relocs =
            checks.iter().enumerate().map(|(i, c)| (i * 8, self.m.constant(format!("{}\0", texts(c.2)).as_bytes()), 0)).collect();
        let s = self.m.blob(vec![0; checks.len() * 8 + 8], 8, relocs);
        self.m.patch("g_game", slot::CHECK_TEXT, Patch::Addr(s, 0));
        let s = self.m.blob(checks.iter().flat_map(|c| (c.0 as f32).to_le_bytes()).chain([0; 4]).collect(), 4, vec![]);
        self.m.patch("g_game", slot::CHECK_TIME, Patch::Addr(s, 0));
        let sym = self.m.code();
        let mut cx = self.cx("check", sym, &[Ty::L], &[Ty::L], At::Rule);
        let q = cx.b.f.params[0];
        for (i, c) in checks.iter().enumerate() {
            let i = cx.b.cl(i as i64);
            let hit = cx.b.bin(Op::Eq, q, i);
            let (yes, no) = (cx.b.block(), cx.b.block());
            cx.b.br(hit, yes, no);
            cx.b.cur = yes;
            let r = cx.b.call(c.1, vec![], &[Ty::L], mem::ALL);
            cx.b.ret(r);
            cx.b.cur = no;
        }
        let good = cx.b.cl(1);
        cx.b.ret(vec![good]);
        self.finish(cx);
        self.place_function(slot::CHECK, sym);
    }
}
/// Kinds a rule looks for around itself.
fn near_kinds(n: &N) -> Vec<usize> {
    let mut v = BTreeSet::new();
    within(n, &mut |x| {
        if matches!(x.op, "near" | "countnear" | "distnear" | "pushnear") {
            v.insert(x.kids[0].id());
        } else if matches!(x.op, "avgnear" | "nearest") {
            v.insert(x.kids[1].id());
        }
        false
    });
    v.into_iter().collect()
}
enum Step {
    Call(u32),
    /// with the kinds whose grids must be ready first
    Rule(u32, Vec<usize>),
}
