//! Values and conditions.
use super::*;

/// Constructs that are one call of the runtime: which inputs it takes (number of the input and its type:
/// Text, Number, List of texts), whether it wants to know the line for its messages, and what it returns.
const CALLS: &[(&str, &str, &str, bool, T)] = &[
    ("char", "rt_char", "1T0N", true, TEXT),
    ("upper", "rt_upper", "0T", false, TEXT),
    ("lower", "rt_lower", "0T", false, TEXT),
    ("trim", "rt_trim", "0T", false, TEXT),
    ("replace", "rt_replace", "0T1T2T", false, TEXT),
    ("split", "rt_split", "0T1T", false, LIST | TEXT << 4),
    ("tonum", "rt_parse", "0T", true, NUM),
    ("fixed", "rt_fixed", "0N1N", false, TEXT),
    ("code", "rt_code", "0T", true, NUM),
    ("fromcode", "rt_from_code", "0N", true, TEXT),
    ("file", "rt_read_file", "0T", true, TEXT),
    ("input", "rt_input", "", false, TEXT),
    ("args", "rt_words", "", false, LIST | TEXT << 4),
    ("stopwatch", "rt_clock", "", false, NUM),
];
/// The type an "empty list of ..." names.
pub(super) fn named_type(n: &N) -> T {
    match n.op {
        "t_number" => NUM,
        "t_position" => VEC,
        "t_truth" => TRUTH,
        "t_text" => TEXT,
        "t_list" => list_of(named_type(&n.kids[0])),
        _ => table_of(named_type(&n.kids[0]), named_type(&n.kids[1])),
    }
}
/// The parts of "a followed by b followed by c".
pub(super) fn chain<'a>(n: &'a N, op: &str, out: &mut Vec<&'a N>) {
    if n.op == op {
        chain(&n.kids[0], op, out);
        out.push(&n.kids[1]);
    } else {
        out.push(n);
    }
}

impl Low<'_> {
    pub(super) fn num(&mut self, n: &N, cx: &mut Cx) -> R<V> {
        let v = self.ex(n, cx)?;
        match v.t {
            NUM => Ok(v.v[0]),
            VEC => e(format!("a single number is needed here, but this has three parts (x, y, z){}", self.quote(cx, n))),
            t => e(format!("a single number is needed here, but this is {}{}", type_name(t), self.quote(cx, n))),
        }
    }
    pub(super) fn vec(&mut self, n: &N, cx: &mut Cx) -> R<Val> {
        let v = self.ex(n, cx)?;
        match v.t {
            VEC => Ok(v),
            NUM => e(format!("three parts (x, y, z) are needed here, but this is a single number{}", self.quote(cx, n))),
            t => e(format!("three parts (x, y, z) are needed here, but this is {}{}", type_name(t), self.quote(cx, n))),
        }
    }
    /// A number, or three.
    fn parts_of(&mut self, n: &N, cx: &mut Cx) -> R<Val> {
        let v = self.ex(n, cx)?;
        if v.t > VEC {
            return e(format!("a number is needed here, but this is {}{}", type_name(v.t), self.quote(cx, n)));
        }
        Ok(v)
    }
    pub(super) fn text(&mut self, n: &N, cx: &mut Cx) -> R<V> {
        let v = self.ex(n, cx)?;
        if v.t != TEXT {
            return e(format!("a text is needed here, but this is {}{}", type_name(v.t), self.quote(cx, n)));
        }
        Ok(v.v[0])
    }
    fn list(&mut self, n: &N, cx: &mut Cx) -> R<Val> {
        let v = self.ex(n, cx)?;
        if v.t & 15 != LIST {
            return e(format!("a list is needed here, but this is {}{}", type_name(v.t), self.quote(cx, n)));
        }
        Ok(v)
    }
    pub(super) fn table(&mut self, n: &N, cx: &mut Cx) -> R<Val> {
        let v = self.ex(n, cx)?;
        if v.t & 15 != TABLE {
            return e(format!("a table is needed here, but this is {}{}", type_name(v.t), self.quote(cx, n)));
        }
        Ok(v)
    }
    pub(super) fn texts_only_in_scripts(cx: &Cx) -> R<()> {
        if !Self::lanes(cx) {
            return Ok(());
        }
        e("texts, lists and tables work in rules without \"for each\", not in what happens to all things at once")
    }
    /// Any value as text, the way "say" shows it.
    pub(super) fn show(&mut self, cx: &mut Cx, v: Val) -> V {
        match v.t {
            NUM => self.rt(cx, "rt_num_text", vec![v.v[0]], &[Ty::L]),
            VEC => self.rt(cx, "rt_vec_text", v.v.to_vec(), &[Ty::L]),
            TRUTH => {
                let (y, n) = (cx.b.addr(self.words[0], 0), cx.b.addr(self.words[1], 0));
                cx.b.sel(v.v[0], y, n)
            }
            TEXT => v.v[0],
            t => {
                let t = cx.b.cl(t);
                self.rt(cx, "rt_show", vec![v.v[0], t], &[Ty::L])
            }
        }
    }
    /// Puts a value where the runtime can read it, laid out like a list item.
    pub(super) fn boxed(&mut self, cx: &mut Cx, v: Val) -> V {
        let s = cx.b.slot(24);
        self.store_item(cx, ptr(s, 0, mem::STACK), v);
        s
    }
    pub(super) fn store_item(&mut self, cx: &mut Cx, m: Mem, v: Val) {
        (0..Self::parts(v.t)).for_each(|c| cx.b.store(m.off(c as i64 * 8), v.v[c]));
    }
    pub(super) fn load_item(cx: &mut Cx, m: Mem, t: T) -> Val {
        let ty = if t <= VEC { Ty::D } else { Ty::L };
        let mut v = [NONE; 3];
        (0..Self::parts(t)).for_each(|c| v[c] = cx.b.load(ty, m.off(c as i64 * 8)));
        Val { t, v }
    }
    /// A table key as the runtime takes it: the bits of a number, or the address of a text.
    pub(super) fn key(&mut self, cx: &mut Cx, v: Val, n: &N, table: T) -> R<V> {
        let want = table >> 4 & 15;
        if v.t != want {
            return e(format!(
                "the entries of this table are found by {}, not by {}{}",
                type_name(want),
                type_name(v.t),
                self.quote(cx, n)
            ));
        }
        if want == TEXT {
            return Ok(v.v[0]);
        }
        let s = cx.b.slot(8);
        cx.b.store(ptr(s, 0, mem::STACK), v.v[0]);
        Ok(cx.b.load(Ty::L, ptr(s, 0, mem::STACK)))
    }
    pub(super) fn head(cx: &mut Cx, list: V, at: i64) -> V {
        cx.b.load(Ty::L, ptr(list, at, mem::HEAD))
    }
    /// The address of an item, after checking that it exists.
    pub(super) fn item(&mut self, cx: &mut Cx, l: Val, i: V) -> Mem {
        let len = Self::head(cx, l.v[0], 0);
        let at = Self::whole(cx, i).map(|x| x.0).unwrap_or_else(|| cx.b.cvt(i, Ty::L));
        let one_ = cx.b.cl(1);
        let from0 = cx.b.bin(Op::Sub, at, one_);
        let good = cx.b.bin(Op::Below, from0, len);
        let zero = cx.b.cl(0);
        let bad = cx.b.bin(Op::Eq, good, zero);
        self.guard(cx, bad, |me, cx| {
            let w = me.here(cx);
            let f = me.m.runtime("rt_fail_index");
            cx.b.call_end(f, vec![i, len, w]);
        });
        let data = Self::head(cx, l.v[0], 16);
        if l.t >> 4 == VEC {
            let three = cx.b.cl(3);
            let k = cx.b.bin(Op::Mul, at, three);
            return ptr(data, -24, mem::ITEM).idx(k, 8);
        }
        ptr(data, -8, mem::ITEM).idx(at, 8)
    }
    /// Memory of property `p` of the thing with number `i`, after checking that it exists.
    pub(super) fn thing(&mut self, cx: &mut Cx, k: usize, p: usize, i: V) -> R<(T, Vec<Mem>)> {
        self.has(k, p)?;
        let t = self.pty(p)?;
        let at_ = Self::whole(cx, i).map(|x| x.0).unwrap_or_else(|| cx.b.cvt(i, Ty::L));
        // Things are numbered from 1, like the items of a list.
        let back = cx.b.cl(-1);
        let at_ = cx.b.bin(Op::Add, at_, back);
        let n = cx.b.cl(self.count[k] as i64);
        let good = cx.b.bin(Op::Below, at_, n);
        let zero = cx.b.cl(0);
        let bad = cx.b.bin(Op::Eq, good, zero);
        self.guard(cx, bad, |me, cx| {
            let w = me.here(cx);
            let f = me.m.runtime("rt_fail_thing");
            cx.b.call_end(f, vec![i, n, w]);
        });
        Ok((t, (0..Self::parts(t)).map(|c| at(self.col(k, p, c), 0, mem::THING).idx(at_, 4)).collect()))
    }

    // ------------------------------------------------------------------ things
    /// The cells that hold a property of the current thing, loaded when first needed.
    pub(super) fn prop(&mut self, cx: &mut Cx, k: usize, p: usize) -> R<(usize, T)> {
        self.has(k, p)?;
        let t = self.pty(p)?;
        if let Some((c, _)) = cx.props.get(&p) {
            return Ok((*c, t));
        }
        let first = cx.base.len();
        for c in 0..Self::parts(t) {
            let s = self.col(k, p, c);
            let lo = cx.lo;
            let v = self.enter(cx, |_, cx| cx.b.load(Ty::F, at(s, 0, mem::THING).idx(lo, 4)));
            Self::cell(cx, v);
        }
        cx.props.insert(p, (first, false));
        Ok((first, t))
    }
    pub(super) fn read_cells(cx: &Cx, first: usize, t: T) -> Val {
        let mut v = [NONE; 3];
        (0..Self::parts(t)).for_each(|c| v[c] = Self::get(cx, first + c));
        Val { t, v }
    }
    fn its(&mut self, p: usize, cx: &mut Cx) -> R<Val> {
        match cx.at {
            At::Each(k) => {
                let (c, t) = self.prop(cx, k, p)?;
                Ok(Self::read_cells(cx, c, t))
            }
            At::Surface(k) | At::Light(k) => {
                self.has(k, p)?;
                let t = self.pty(p)?;
                let mut v = [NONE; 3];
                for (c, x) in v.iter_mut().enumerate().take(Self::parts(t)) {
                    let s = self.col(k, p, c);
                    *x = match cx.at {
                        At::Light(_) => cx.b.load(Ty::F, at(s, 0, mem::THING).idx(cx.first, 4)),
                        _ => cx.b.gather(at(s, 0, mem::THING).idx(cx.id, 4)),
                    };
                }
                Ok(Val { t, v })
            }
            _ => e("\"its\" needs a thing: use it inside \"for each\" or in the look of a thing"),
        }
    }
    /// Results of looking around, in memory: how many are near, the nearest distance squared, then what was asked for.
    pub(super) fn query(&mut self, cx: &mut Cx, k: usize, r: &N) -> R<usize> {
        let At::Each(me) = cx.at else { return e("looking around only works inside \"for each\"") };
        let r = constant(r).unwrap();
        if r <= 0.0 {
            return e("a distance must be more than zero");
        }
        let g = self.grids.entry(k).or_insert_with(|| (r, BTreeSet::from([0])));
        g.0 = g.0.max(r);
        if let Some(i) = cx.queries.iter().position(|q| q.kind == k && q.radius == r) {
            return Ok(i);
        }
        self.prop(cx, me, 0)?;
        let sym = self.m.code();
        let (lo, out) = (cx.lo, cx.b.slot(128));
        self.enter(cx, |_, cx| cx.b.call(sym, vec![lo, out], &[], mem::STACK));
        cx.queries.push(Query { sym, me, kind: k, radius: r, cols: vec![], out, best: false });
        Ok(cx.queries.len() - 1)
    }
    /// One column of a query's results.
    fn found(&mut self, cx: &mut Cx, q: usize, c: Found) -> V {
        let i = match c {
            Found::Count => 0,
            Found::Best => {
                cx.queries[q].best = true;
                1
            }
            c => {
                if matches!(c, Found::Nearest(..)) {
                    cx.queries[q].best = true;
                }
                let l = &mut cx.queries[q].cols;
                2 + l.iter().position(|x| *x == c).unwrap_or_else(|| {
                    l.push(c);
                    l.len() - 1
                })
            }
        };
        let out = cx.queries[q].out;
        let s = cx.b.f.vals[out as usize].sym as usize;
        cx.b.f.slots[s] = cx.b.f.slots[s].max((i + 1) * 64);
        cx.b.load(Ty::F, ptr(out, i as i64 * 64, mem::STACK))
    }
    pub(super) fn is_near(&mut self, cx: &mut Cx, q: usize) -> V {
        let (c, z) = (self.found(cx, q, Found::Count), cx.b.cf(0.0));
        cx.b.bin(Op::Lt, z, c)
    }

    // ------------------------------------------------------------------ whole kinds
    /// Averages, sums and counts over all things of a kind, and properties of the first one: one number at a time.
    pub(super) fn whole_kind(&mut self, cx: &mut Cx, n: &N) -> R<Val> {
        let k = &n.kids;
        if n.op == "call" {
            return self.call(n, cx);
        }
        if n.op == "countall" {
            let (a, c) = (cx.b.addr(self.alive[k[0].id()], 0), cx.b.cl(self.count[k[0].id()] as i64));
            return Ok(one(NUM, self.rt(cx, "rt_count", vec![a, c], &[Ty::D])));
        }
        if n.op == "countif" {
            // A rule of its own that adds 1 to a hidden shared number.
            let (g, s) = (self.glob_ty.len(), self.m.room(8, 8));
            self.glob_ty.push(Some(NUM));
            self.glob_at.push(s);
            let more = Node::new("gadd", vec![Node::sym("glob#", g), Node::num(1.0)]);
            let rule = Node::new("if", vec![k[1].clone(), Node::new("seq", vec![more])]);
            let f = self.each(k[0].id(), &Node::new("seq", vec![rule]), "counting")?;
            let zero = cx.b.cd(0.0);
            cx.b.store(at(s, 0, mem::GLOB), zero);
            cx.b.call(f, vec![], &[], mem::ALL);
            return Ok(one(NUM, cx.b.load(Ty::D, at(s, 0, mem::GLOB))));
        }
        let (p, kd) = (k[0].id(), k[1].id());
        self.has(kd, p)?;
        let t = self.pty(p)?;
        if n.op == "first" && self.count[kd] == 0 {
            return e(format!("there are no {}", self.p.names.name(Sym::Kind, kd, true)));
        }
        let mut v = [NONE; 3];
        for (c, x) in v.iter_mut().enumerate().take(Self::parts(t)) {
            let s = self.col(kd, p, c);
            *x = if n.op == "first" {
                let s = cx.b.load(Ty::S, at(s, 0, mem::THING));
                cx.b.cvt(s, Ty::D)
            } else {
                let (a, l, c) = (cx.b.addr(s, 0), cx.b.addr(self.alive[kd], 0), cx.b.cl(self.count[kd] as i64));
                if matches!(n.op, "maxall" | "minall") {
                    let sign = cx.b.cd(if n.op == "maxall" { 1.0 } else { -1.0 });
                    *x = self.rt(cx, "rt_most", vec![a, l, c, sign], &[Ty::D]);
                    continue;
                }
                self.rt(cx, if n.op == "avgall" { "rt_average" } else { "rt_sum" }, vec![a, l, c], &[Ty::D])
            };
        }
        Ok(Val { t, v })
    }
    /// Is this the same for every thing, every place and every sample?
    fn alike(&self, n: &N, inside: bool) -> bool {
        let here = match n.op {
            "its" | "facing" | "number" | "point" | "normal" | "countnear" | "avgnear" | "nearest" | "distnear" | "pushnear"
            | "near" | "random" | "pick" | "time" | "ball" | "box" | "cylinder" => false,
            "param#" => inside,
            "call" => self.units[n.kids[0].id()].as_ref().is_some_and(|u| self.alike(&u.body, true)),
            _ => true,
        };
        here && n.kids.iter().all(|k| self.alike(k, inside))
    }
    /// The same for 16 lanes: worked out once, before the rule or the picture begins.
    fn uniform(&mut self, cx: &mut Cx, n: &N) -> R<Val> {
        if !Self::lanes(cx) {
            return self.whole_kind(cx, n);
        }
        let t = match n.op {
            "countall" | "countif" => NUM,
            "call" => {
                let mut trial = self.cx("", 0, &[], &[], At::Rule);
                self.call(n, &mut trial)?.t
            }
            _ => {
                self.has(n.kids[1].id(), n.kids[0].id())?;
                self.pty(n.kids[0].id())?
            }
        };
        if t > VEC {
            return self.call(n, cx);
        }
        let each = matches!(cx.at, At::Each(_));
        let list = if each { &cx.uniforms } else { &self.frame };
        let s = match list.iter().find(|u| meaning(&u.0) == meaning(n)) {
            Some(u) => u.1,
            None => {
                let s = self.m.room(12, 4);
                if each { &mut cx.uniforms } else { &mut self.frame }.push((n.clone(), s));
                s
            }
        };
        let mut v = [NONE; 3];
        (0..Self::parts(t)).for_each(|c| v[c] = cx.b.load_splat(at(s, c as i64 * 4, mem::FIXED)));
        Ok(Val { t, v })
    }

    // ------------------------------------------------------------------ all values
    pub(super) fn ex(&mut self, n: &N, cx: &mut Cx) -> R<Val> {
        if let Some(v) = constant(n) {
            return Ok(one(NUM, Self::k(cx, v)));
        }
        let k = &n.kids;
        let lanes = Self::lanes(cx);
        if let Some(c) = CALLS.iter().find(|c| c.0 == n.op) {
            return self.simple(cx, n, c);
        }
        Ok(match n.op {
            "call" if lanes && self.alike(n, false) => return self.uniform(cx, n),
            "call" => return self.call(n, cx),
            "vec" => {
                let mut v = [NONE; 3];
                for i in 0..3 {
                    v[i] = self.num(&k[i], cx)?;
                }
                Val { t: VEC, v }
            }
            "plus" | "minus" => {
                let (a, b) = (self.parts_of(&k[0], cx)?, self.parts_of(&k[1], cx)?);
                if a.t != b.t {
                    return e(format!(
                        "a single number and a triple (x, y, z) cannot be added or subtracted{}",
                        self.quote(cx, n)
                    ));
                }
                Self::op2(cx, if n.op == "plus" { Op::Add } else { Op::Sub }, a, b)
            }
            "times" | "over" => {
                let (a, b) = (self.parts_of(&k[0], cx)?, self.parts_of(&k[1], cx)?);
                Self::op2(cx, if n.op == "times" { Op::Mul } else { Op::Div }, a, b)
            }
            "mod" => {
                let (a, b) = (self.parts_of(&k[0], cx)?, self.parts_of(&k[1], cx)?);
                if a.t == NUM && b.t == VEC {
                    return e("the right side of \"modulo\" must be a single number here");
                }
                Self::zip(cx, a, b, Self::modulo)
            }
            "power" => {
                let (a, b) = (self.num(&k[0], cx)?, self.num(&k[1], cx)?);
                one(NUM, self.power(cx, a, b))
            }
            "neg" => {
                let a = self.parts_of(&k[0], cx)?;
                Self::map(cx, a, |cx, x| cx.b.un(Op::Neg, x))
            }
            "join" | "cut" | "common" => {
                let (a, b) = (self.num(&k[0], cx)?, self.num(&k[1], cx)?);
                let b = if n.op == "cut" { cx.b.un(Op::Neg, b) } else { b };
                one(NUM, cx.b.bin(if n.op == "join" { Op::Min } else { Op::Max }, a, b))
            }
            "moved" | "turned" | "scaled" | "repeated" | "mirrored" | "warped" => {
                if !matches!(cx.at, At::Shape | At::Ground | At::GroundColor | At::Surface(_)) {
                    return e(
                        "shapes, colors and the ground can be moved, turned, scaled, repeated or mirrored; other values cannot",
                    );
                }
                let by = self.parts_of(&k[1], cx)?;
                if by.t == NUM && matches!(n.op, "moved" | "repeated" | "mirrored" | "warped") {
                    return self.vec(&k[1], cx);
                }
                // The point goes the other way, and what is there is looked up.
                let p = self.seen_from(cx, n.op, by);
                let old = std::mem::replace(&mut cx.point, p);
                let a = self.parts_of(&k[0], cx);
                cx.point = old;
                let mut a = a?;
                if n.op == "scaled" && cx.at == At::Shape {
                    let s = Self::map(cx, by, |cx, x| cx.b.un(Op::Abs, x));
                    let s = if by.t == NUM {
                        s.v[0]
                    } else {
                        let m = cx.b.bin(Op::Min, s.v[0], s.v[1]);
                        cx.b.bin(Op::Min, m, s.v[2])
                    };
                    a = Self::map(cx, a, |cx, x| cx.b.bin(Op::Mul, x, s));
                }
                a
            }
            "ball" | "box" | "cylinder" => {
                if cx.at != At::Shape {
                    return e("shapes can only be used in \"the shape of …\"");
                }
                one(NUM, self.solid(n, cx)?)
            }
            "blend" => {
                let (a, b, r) = (self.num(&k[0], cx)?, self.num(&k[1], cx)?, self.num(&k[2], cx)?);
                let d = cx.b.bin(Op::Sub, b, a);
                let d = Self::mul(cx, d, 0.5);
                let tiny = Self::k(cx, 1e-6);
                let q = cx.b.bin(Op::Max, r, tiny);
                let d = cx.b.bin(Op::Div, d, q);
                let h = Self::add(cx, d, 0.5);
                let (zero, one_) = (Self::k(cx, 0.0), Self::k(cx, 1.0));
                let h = cx.b.bin(Op::Max, h, zero);
                let h = cx.b.bin(Op::Min, h, one_);
                let m = Self::lerp(cx, b, a, h);
                let (rh, u) = (cx.b.bin(Op::Mul, r, h), cx.b.bin(Op::Sub, one_, h));
                let c = cx.b.bin(Op::Mul, rh, u);
                one(NUM, cx.b.bin(Op::Sub, m, c))
            }
            "its" => self.its(k[0].id(), cx)?,
            "facing" => {
                let At::Each(kd) = cx.at else { return e("\"its direction\" only works inside \"for each\"") };
                let (c, _) = self.prop(cx, kd, 2)?;
                let h = Self::get(cx, c);
                let (s, z, c) = (self.sin(cx, h), cx.b.cf(0.0), self.cos(cx, h));
                Val { t: VEC, v: [s, z, c] }
            }
            "number" => match cx.at {
                At::Each(_) | At::Surface(_) | At::Light(_) => {
                    let one_ = cx.b.ci(1);
                    let id = cx.b.bin(Op::Add, cx.id, one_);
                    one(NUM, cx.b.cvt(id, Ty::F))
                }
                _ => return e("\"its number\" needs a thing"),
            },
            "time" => match cx.at {
                At::Sound => one(NUM, cx.time),
                At::Script => {
                    return e("the time of the game runs only in rules; use \"the clock in seconds\" to measure time here")
                }
                _ => {
                    let s = self.m.runtime(if lanes { "g_timef" } else { "g_time" });
                    one(NUM, if lanes { cx.b.load_splat(at(s, 0, mem::FIXED)) } else { cx.b.load(Ty::D, at(s, 0, mem::FIXED)) })
                }
            },
            "point" => match cx.at {
                At::Shape | At::Ground | At::GroundColor | At::Surface(_) => cx.point,
                _ => return e("\"the point\" only works in shapes, colors and the ground"),
            },
            "normal" => cx.normal.ok_or("\"the surface direction\" only works in colors")?,
            "countnear" => {
                let q = self.query(cx, k[0].id(), &k[1])?;
                one(NUM, self.found(cx, q, Found::Count))
            }
            "distnear" => {
                let q = self.query(cx, k[0].id(), &k[1])?;
                let d = self.found(cx, q, Found::Best);
                one(NUM, Self::sqrt(cx, d))
            }
            "pushnear" => {
                let q = self.query(cx, k[0].id(), &k[1])?;
                Val { t: VEC, v: [0, 1, 2].map(|c| self.found(cx, q, Found::Push(c))) }
            }
            "avgnear" | "nearest" => {
                let (p, kd) = (k[0].id(), k[1].id());
                self.has(kd, p)?;
                let t = self.pty(p)?;
                let q = self.query(cx, kd, &k[2])?;
                self.grids.get_mut(&kd).unwrap().1.insert(p);
                let At::Each(me) = cx.at else { unreachable!() };
                // With nobody near, the answer is the thing's own value as the tick began.
                let own = if self.p.kind_props[me].contains(&p) { Some(self.prop(cx, me, p)?.0) } else { None };
                let near = self.is_near(cx, q);
                let mut v = [NONE; 3];
                for (c, x) in v.iter_mut().enumerate().take(Self::parts(t)) {
                    let own = own.map_or_else(|| cx.b.cf(0.0), |o| cx.base[o + c]);
                    let mut r = self.found(cx, q, if n.op == "avgnear" { Found::Sum(p, c) } else { Found::Nearest(p, c) });
                    if n.op == "avgnear" {
                        let (n, one_) = (self.found(cx, q, Found::Count), cx.b.cf(1.0));
                        let n = cx.b.bin(Op::Max, n, one_);
                        r = cx.b.bin(Op::Div, r, n);
                    }
                    *x = cx.b.sel(near, r, own);
                }
                Val { t, v }
            }
            "avgall" | "sumall" | "maxall" | "minall" | "countall" | "countif" | "first" => self.uniform(cx, n)?,
            "groundat" | "street" => {
                let p = self.vec(&k[0], cx)?;
                let heading = match (n.op, cx.at) {
                    ("street", At::Each(kd)) => {
                        let (c, _) = self.prop(cx, kd, 2)?;
                        Some(Self::get(cx, c))
                    }
                    ("street", _) => Some(cx.b.cf(0.0)),
                    _ => None,
                };
                let a: Vec<V> = p.v.iter().map(|v| cx.b.splat(*v)).chain(heading).collect();
                let r = self.lane_call(
                    cx,
                    if n.op == "street" { "rt_street" } else { "rt_ground" },
                    &a,
                    if n.op == "street" { 3 } else { 1 },
                );
                let r = Val { t: if n.op == "street" { VEC } else { NUM }, v: r };
                if lanes {
                    r
                } else {
                    Self::first_lane(cx, r)
                }
            }
            "x" | "y" | "z" => {
                let v = self.vec(&k[0], cx)?;
                one(NUM, v.v[(n.op.as_bytes()[0] - b'x') as usize])
            }
            "sin" | "cos" | "exp" | "log" => {
                let a = self.parts_of(&k[0], cx)?;
                let mut v = [NONE; 3];
                for (x, a) in v.iter_mut().zip(a.v).take(Self::parts(a.t)) {
                    *x = match n.op {
                        "sin" => self.sin(cx, a),
                        "cos" => self.cos(cx, a),
                        "exp" if !lanes => self.rt(cx, "rt_exp", vec![a], &[Ty::D]),
                        "log" if !lanes => self.rt(cx, "rt_log", vec![a], &[Ty::D]),
                        "exp" => {
                            let x = Self::mul(cx, a, 1.44269504088896);
                            Self::exp2(cx, x)
                        }
                        _ => {
                            let x = Self::log2(cx, a);
                            Self::mul(cx, x, std::f64::consts::LN_2)
                        }
                    };
                }
                Val { t: a.t, v }
            }
            "abs" => {
                let a = self.parts_of(&k[0], cx)?;
                Self::map(cx, a, |cx, x| cx.b.un(Op::Abs, x))
            }
            "sqrt" => {
                let a = self.parts_of(&k[0], cx)?;
                Self::map(cx, a, Self::sqrt)
            }
            "floor" => {
                let a = self.parts_of(&k[0], cx)?;
                Self::map(cx, a, Self::floor)
            }
            "frac" => {
                let a = self.parts_of(&k[0], cx)?;
                Self::map(cx, a, |cx, x| {
                    let f = cx.b.un(Op::Floor, x);
                    cx.b.bin(Op::Sub, x, f)
                })
            }
            "len" => {
                let a = self.ex(&k[0], cx)?;
                match a.t & 15 {
                    NUM | VEC => one(NUM, Self::length(cx, a)),
                    TRUTH => return e(format!("yes or no has no length{}", self.quote(cx, n))),
                    t => {
                        // Texts count characters, lists items, tables entries.
                        let l = cx.b.load(
                            Ty::L,
                            ptr(a.v[0], if t == TEXT { 8 } else { 0 }, if t == TEXT { mem::ITEM } else { mem::HEAD }),
                        );
                        let d = cx.b.cvt(l, Ty::D);
                        one(NUM, if lanes { cx.b.splat(d) } else { d })
                    }
                }
            }
            "dir" => {
                let a = self.vec(&k[0], cx)?;
                Self::direction(cx, a)
            }
            "angle" => {
                let a = self.vec(&k[0], cx)?;
                one(NUM, self.atan2(cx, a.v[0], a.v[2]))
            }
            "min" | "max" => {
                let (a, b) = (self.parts_of(&k[0], cx)?, self.parts_of(&k[1], cx)?);
                if a.t != b.t {
                    return e("both sides must be the same kind of value");
                }
                Self::op2(cx, if n.op == "min" { Op::Min } else { Op::Max }, a, b)
            }
            "dist" => {
                let (a, b) = (self.parts_of(&k[0], cx)?, self.parts_of(&k[1], cx)?);
                if a.t != b.t {
                    return e("a distance needs two positions");
                }
                let d = Self::op2(cx, Op::Sub, a, b);
                one(NUM, Self::length(cx, d))
            }
            "mix" => {
                let (a, b) = (self.parts_of(&k[0], cx)?, self.parts_of(&k[1], cx)?);
                if a.t != b.t {
                    return e("both ends of a blend must be the same kind of value");
                }
                let t = self.num(&k[2], cx)?;
                Self::zip(cx, a, b, |cx, a, b| Self::lerp(cx, a, b, t))
            }
            "choose" => self.choose(n, cx)?,
            "noise" | "rough_noise" => {
                let p = self.parts_of(&k[0], cx)?;
                let zero = Self::k(cx, 0.0);
                let p = if p.t == VEC { p.v } else { [p.v[0], zero, zero] };
                let p = p.map(|v| cx.b.splat(v));
                let r = self.lane_call(cx, if n.op == "noise" { "rt_noise" } else { "rt_rough" }, &p, 1);
                if lanes {
                    Val { t: NUM, v: r }
                } else {
                    Self::first_lane(cx, Val { t: NUM, v: r })
                }
            }
            "random" | "pick" => {
                self.site += 1;
                let s = self.site;
                let (a, b) = (self.num(&k[0], cx)?, self.num(&k[1], cx)?);
                let r = self.dice(cx, s);
                if n.op == "random" {
                    one(NUM, Self::lerp(cx, a, b, r))
                } else {
                    // A whole number from a to b, both included.
                    let d = cx.b.bin(Op::Sub, b, a);
                    let d = Self::add(cx, d, 1.0);
                    let r = cx.b.bin(Op::Mul, r, d);
                    let r = cx.b.un(Op::Floor, r);
                    let r = cx.b.bin(Op::Add, a, r);
                    one(NUM, cx.b.bin(Op::Min, r, b))
                }
            }
            "param#" => match cx.vars.get(n.id()).copied().flatten() {
                Some(Var { t, home: Home::Cells(c), .. }) => Self::read_cells(cx, c, t),
                Some(Var { t, home: Home::Text(p), .. }) => one(t, cx.b.load(Ty::L, ptr(p, 0, mem::STACK))),
                Some(Var { t, home: Home::Box(p) | Home::Lent(p), .. }) => one(t, p),
                None => return e("this name has no value yet"),
            },
            "glob#" => {
                let g = n.id();
                let t = self.glob_ty[g].ok_or("this number is used before it is introduced")?;
                let s = self.glob_at[g];
                if lanes && (t == TEXT || t & 15 == TABLE) {
                    Self::texts_only_in_scripts(cx)?;
                }
                match t & 15 {
                    LIST | TABLE => one(t, cx.b.addr(s, 0)),
                    TEXT => one(t, cx.b.load(Ty::L, at(s, 0, mem::GLOB))),
                    TRUTH if lanes => {
                        let v = cx.b.load(Ty::L, at(s, 0, mem::GLOB));
                        one(t, Self::all_lanes(cx, v))
                    }
                    _ => {
                        let v = Self::load_item(cx, at(s, 0, mem::GLOB), t);
                        if lanes {
                            Self::map(cx, v, |cx, x| cx.b.splat(x))
                        } else {
                            v
                        }
                    }
                }
            }
            "whether" => one(TRUTH, self.cond(&k[0], cx)?),
            "yes" | "no" => one(TRUTH, if lanes { cx.b.cm(n.op == "yes") } else { cx.b.cl((n.op == "yes") as i64) }),
            "propof" => {
                Self::only_scripts(cx, "a thing chosen by its number")?;
                let i = self.num(&k[2], cx)?;
                let (t, m) = self.thing(cx, k[1].id(), k[0].id(), i)?;
                let mut v = [NONE; 3];
                m.iter().enumerate().for_each(|(c, m)| {
                    let s = cx.b.load(Ty::S, *m);
                    v[c] = cx.b.cvt(s, Ty::D);
                });
                Val { t, v }
            }
            "bitand" | "bitor" | "bitxor" => {
                Self::only_scripts(cx, "this")?;
                let (a, b) = (self.num(&k[0], cx)?, self.num(&k[1], cx)?);
                let (a, b) = (cx.b.cvt(a, Ty::L), cx.b.cvt(b, Ty::L));
                let op = [Op::And, Op::Or, Op::Xor][["bitand", "bitor", "bitxor"].iter().position(|o| *o == n.op).unwrap()];
                let r = cx.b.bin(op, a, b);
                one(NUM, cx.b.cvt(r, Ty::D))
            }
            "text" | "newline" => {
                Self::texts_only_in_scripts(cx)?;
                let s = text_blob(&mut self.m, if n.op == "text" { &n.text } else { "\n" });
                one(TEXT, cx.b.addr(s, 0))
            }
            "followed" => {
                Self::texts_only_in_scripts(cx)?;
                let (a, b) = (self.ex(&k[0], cx)?, self.ex(&k[1], cx)?);
                if a.t & 15 == LIST && a.t == b.t {
                    return Ok(one(a.t, self.rt(cx, "rt_chain", vec![a.v[0], b.v[0]], &[Ty::L])));
                }
                let (a, b) = (self.show(cx, a), self.show(cx, b));
                one(TEXT, self.rt(cx, "rt_join", vec![a, b], &[Ty::L]))
            }
            "astext" => {
                Self::texts_only_in_scripts(cx)?;
                let v = self.ex(&k[0], cx)?;
                one(TEXT, self.show(cx, v))
            }
            "part" => {
                let v = self.ex(&k[0], cx)?;
                if v.t != TEXT && v.t & 15 != LIST {
                    return e(format!(
                        "a text or a list is needed here, but this is {}{}",
                        type_name(v.t),
                        self.quote(cx, &k[0])
                    ));
                }
                let (a, b) = (self.num(&k[1], cx)?, self.num(&k[2], cx)?);
                one(v.t, self.rt(cx, if v.t == TEXT { "rt_part" } else { "rt_slice" }, vec![v.v[0], a, b], &[Ty::L]))
            }
            "place" => {
                Self::texts_only_in_scripts(cx)?;
                let (x, v) = (self.ex(&k[0], cx)?, self.ex(&k[1], cx)?);
                one(NUM, self.place_in(cx, x, v, &k[0], &k[1])?)
            }
            "glue" => {
                let (l, by) = (self.list(&k[0], cx)?, self.text(&k[1], cx)?);
                one(TEXT, self.rt(cx, "rt_glue", vec![l.v[0], by], &[Ty::L]))
            }
            "list" => {
                Self::texts_only_in_scripts(cx)?;
                let items = k.iter().map(|x| self.ex(x, cx)).collect::<R<Vec<_>>>()?;
                let t = items[0].t;
                if let Some((x, i)) = items.iter().zip(k).find(|x| x.0.t != t) {
                    return e(format!(
                        "all items of a list must be alike: the first is {}, but this is {}{}",
                        type_name(t),
                        type_name(x.t),
                        self.quote(cx, i)
                    ));
                }
                self.fits_in_list(t)?;
                let l = self.empty(cx, list_of(t), false);
                for x in items {
                    let p = self.rt(cx, "rt_grow", vec![l], &[Ty::L]);
                    self.store_item(cx, ptr(p, 0, mem::ITEM), x);
                }
                one(list_of(t), l)
            }
            "nolist" | "notable" => {
                Self::texts_only_in_scripts(cx)?;
                let t =
                    if n.op == "nolist" { list_of(named_type(&k[0])) } else { table_of(named_type(&k[0]), named_type(&k[1])) };
                self.fits_in_list(t)?;
                one(t, self.empty(cx, t, false))
            }
            "item" if lanes => {
                let (i, l) = (self.num(&k[0], cx)?, self.list(&k[1], cx)?);
                if l.t >> 4 > VEC {
                    Self::texts_only_in_scripts(cx)?;
                }
                let (a, r, w) = (cx.b.slot(128), cx.b.slot(192), self.here(cx));
                let (m, yes, no) = (Self::now(cx), cx.b.ci(1), cx.b.ci(0));
                let m = cx.b.sel(m, yes, no);
                cx.b.store(ptr(a, 0, mem::STACK), i);
                cx.b.store(ptr(a, 64, mem::STACK), m);
                self.rt(cx, "rt_lane_item", vec![l.v[0], a, r, w], &[]);
                let mut v = [NONE; 3];
                (0..Self::parts(l.t >> 4)).for_each(|c| v[c] = cx.b.load(Ty::F, ptr(r, c as i64 * 64, mem::STACK)));
                Val { t: l.t >> 4, v }
            }
            "item" => {
                let (i, l) = (self.num(&k[0], cx)?, self.ex(&k[1], cx)?);
                if l.t == TEXT {
                    return e(format!("a text has characters, not items: say \"character … of\"{}", self.quote(cx, n)));
                }
                if l.t & 15 != LIST {
                    return e(format!("a list is needed here, but this is {}{}", type_name(l.t), self.quote(cx, &k[1])));
                }
                let m = self.item(cx, l, i);
                Self::load_item(cx, m, l.t >> 4)
            }
            "last" => {
                Self::texts_only_in_scripts(cx)?;
                let l = self.list(&k[0], cx)?;
                let m = self.last(cx, l);
                Self::load_item(cx, m, l.t >> 4)
            }
            "entry" => {
                Self::texts_only_in_scripts(cx)?;
                let (key, t) = (self.ex(&k[0], cx)?, self.table(&k[1], cx)?);
                let (key, no, w) = (self.key(cx, key, &k[0], t.t)?, cx.b.cl(0), self.here(cx));
                let p = self.rt(cx, "rt_entry", vec![t.v[0], key, no, w], &[Ty::L]);
                Self::load_item(cx, ptr(p, 0, mem::ITEM), t.t >> 8)
            }
            "entryor" => {
                Self::texts_only_in_scripts(cx)?;
                let (key, t) = (self.ex(&k[0], cx)?, self.table(&k[1], cx)?);
                let key = self.key(cx, key, &k[0], t.t)?;
                let p = self.rt(cx, "rt_look", vec![t.v[0], key], &[Ty::L]);
                let (yes, no) = (cx.b.block(), cx.b.block());
                cx.b.br(p, yes, no);
                let vt = t.t >> 8;
                self.either(
                    cx,
                    yes,
                    no,
                    |_, cx| Ok(Self::load_item(cx, ptr(p, 0, mem::ITEM), vt)),
                    |me, cx| {
                        let v = me.ex(&k[2], cx)?;
                        if v.t != vt {
                            return e(format!(
                                "the entries of this table are {}, but this is {}{}",
                                type_name(vt),
                                type_name(v.t),
                                me.quote(cx, &k[2])
                            ));
                        }
                        Ok(v)
                    },
                )?
            }
            "keys" => {
                Self::texts_only_in_scripts(cx)?;
                let t = self.table(&k[0], cx)?;
                one(list_of(t.t >> 4 & 15), self.rt(cx, "rt_keys", vec![t.v[0]], &[Ty::L]))
            }
            "sorted" | "reversed" => {
                Self::texts_only_in_scripts(cx)?;
                let l = self.ex(&k[0], cx)?;
                if l.t == TEXT && n.op == "reversed" {
                    let none = cx.b.addr(self.empty_text, 0);
                    let r = ["rt_split", "rt_reversed", "rt_glue"];
                    let v = self.rt(cx, r[0], vec![l.v[0], none], &[Ty::L]);
                    let v = self.rt(cx, r[1], vec![v], &[Ty::L]);
                    return Ok(one(TEXT, self.rt(cx, r[2], vec![v, none], &[Ty::L])));
                }
                if l.t & 15 != LIST {
                    return e(format!("a list is needed here, but this is {}{}", type_name(l.t), self.quote(cx, &k[0])));
                }
                if n.op == "sorted" && !matches!(l.t >> 4, NUM | TEXT) {
                    return e(format!("only lists of numbers and lists of texts can be sorted{}", self.quote(cx, n)));
                }
                one(l.t, self.rt(cx, if n.op == "sorted" { "rt_sorted" } else { "rt_reversed" }, vec![l.v[0]], &[Ty::L]))
            }
            o => return e(format!("\"{o}\" cannot be used as a value")),
        })
    }
    /// Lists and tables may nest, up to the depth their type number can hold.
    pub(super) fn fits_in_list(&self, t: T) -> R<()> {
        if t >> 40 != 0 {
            return e("lists inside lists go too deep here");
        }
        if t & 15 == TABLE && !matches!(t >> 4 & 15, NUM | TEXT) {
            return e("the entries of a table are found by a number or a text");
        }
        Ok(())
    }
    pub(super) fn empty(&mut self, cx: &mut Cx, t: T, owned: bool) -> V {
        let (t, o) = (cx.b.cl(t), cx.b.cl(owned as i64));
        self.rt(cx, if owned { "rt_empty_own" } else { "rt_empty" }, vec![t, o], &[Ty::L])
    }
    pub(super) fn last(&mut self, cx: &mut Cx, l: Val) -> Mem {
        let n = Self::head(cx, l.v[0], 0);
        let i = cx.b.cvt(n, Ty::D);
        self.item(cx, l, i)
    }
    pub(super) fn only_scripts(cx: &Cx, what: &str) -> R<()> {
        if Self::lanes(cx) {
            return e(format!("{what} works in rules without \"for each\", not in what happens to all things at once"));
        }
        Ok(())
    }
    /// Where a text or an item stands, from 1; 0 if it is not there.
    pub(super) fn place_in(&mut self, cx: &mut Cx, x: Val, v: Val, what: &N, whole: &N) -> R<V> {
        if v.t == TEXT {
            if x.t != TEXT {
                return e(format!("only a text can be looked for in a text{}", self.quote(cx, what)));
            }
            return Ok(self.rt(cx, "rt_find", vec![v.v[0], x.v[0]], &[Ty::D]));
        }
        if v.t & 15 != LIST {
            return e(format!("a text or a list is needed here, but this is {}{}", type_name(v.t), self.quote(cx, whole)));
        }
        if x.t != v.t >> 4 {
            return e(format!(
                "this list holds {}, so it cannot contain {}{}",
                type_name(v.t >> 4),
                type_name(x.t),
                self.quote(cx, what)
            ));
        }
        let b = self.boxed(cx, x);
        Ok(self.rt(cx, "rt_place", vec![v.v[0], b], &[Ty::D]))
    }
    fn simple(&mut self, cx: &mut Cx, n: &N, c: &(&str, &str, &str, bool, T)) -> R<Val> {
        Self::texts_only_in_scripts(cx)?;
        if matches!(n.op, "file" | "input" | "args" | "stopwatch") && !matches!(cx.at, At::Script) {
            return e("files, input and the clock can only be used when the program starts, and in what is called from there: rules must give the same result every time");
        }
        if n.op == "file" && !self.may_read {
            return e("this program reads files, so it must say so: write \"this program may read files\" near the top");
        }
        let b = c.2.as_bytes();
        let mut a = vec![];
        for x in b.chunks(2) {
            let k = &n.kids[(x[0] - b'0') as usize];
            a.push(if x[1] == b'T' { self.text(k, cx)? } else { self.num(k, cx)? });
        }
        if c.3 {
            a.push(self.here(cx));
        }
        Ok(one(c.4, self.rt(cx, c.1, a, &[if c.4 == NUM { Ty::D } else { Ty::L }])))
    }
    /// Where the point lies before something was moved, turned, scaled, repeated or mirrored.
    fn seen_from(&mut self, cx: &mut Cx, op: &str, by: Val) -> Val {
        let p = cx.point;
        match op {
            "moved" => Self::op2(cx, Op::Sub, p, by),
            "scaled" => Self::op2(cx, Op::Div, p, by),
            "warped" => by,
            "repeated" => {
                let (mut q, zero) = (p, cx.b.cf(0.0));
                for i in 0..3 {
                    // Nothing repeats along an axis where the step is 0.
                    let n = cx.b.bin(Op::Div, p.v[i], by.v[i]);
                    let n = Self::add(cx, n, 0.5);
                    let n = cx.b.un(Op::Floor, n);
                    let d = cx.b.bin(Op::Mul, n, by.v[i]);
                    let r = cx.b.bin(Op::Sub, p.v[i], d);
                    let still = cx.b.bin(Op::Eq, by.v[i], zero);
                    q.v[i] = cx.b.sel(still, p.v[i], r);
                }
                q
            }
            "mirrored" => {
                // What lies behind the plane through 0 is seen from the front.
                let zero = cx.b.cf(0.0);
                let m = Self::op2(cx, Op::Mul, p, by);
                let d = cx.b.bin(Op::Add, m.v[0], m.v[1]);
                let d = cx.b.bin(Op::Add, d, m.v[2]);
                let d = cx.b.bin(Op::Min, d, zero);
                let d = Self::mul(cx, d, 2.0);
                let back = Self::map(cx, by, |cx, x| cx.b.bin(Op::Mul, x, d));
                Self::op2(cx, Op::Sub, p, back)
            }
            _ => {
                // First the heading is undone, then the pitch, then the roll.
                let turn = |me: &mut Self, cx: &mut Cx, a: V, b: V, by: V| {
                    let (s, c) = (me.sin(cx, by), me.cos(cx, by));
                    let (ac, bs, as_, bc) =
                        (cx.b.bin(Op::Mul, a, c), cx.b.bin(Op::Mul, b, s), cx.b.bin(Op::Mul, a, s), cx.b.bin(Op::Mul, b, c));
                    (cx.b.bin(Op::Sub, ac, bs), cx.b.bin(Op::Add, as_, bc))
                };
                let ([mut x, mut y, mut z], one_way) = (p.v, by.t == NUM);
                (x, z) = turn(self, cx, x, z, if one_way { by.v[0] } else { by.v[1] });
                if !one_way {
                    (y, z) = turn(self, cx, y, z, by.v[0]);
                    (y, x) = turn(self, cx, y, x, by.v[2]);
                }
                Val { t: VEC, v: [x, y, z] }
            }
        }
    }
    fn solid(&mut self, n: &N, cx: &mut Cx) -> R<V> {
        let k = &n.kids;
        let p = cx.point;
        let zero = cx.b.cf(0.0);
        Ok(match n.op {
            "ball" => {
                let (l, r) = (Self::length(cx, p), self.num(&k[0], cx)?);
                cx.b.bin(Op::Sub, l, r)
            }
            "box" => {
                let s = self.parts_of(&k[0], cx)?;
                let s = Self::map(cx, s, |cx, x| Self::mul(cx, x, 0.5));
                let a = Self::map(cx, p, |cx, x| cx.b.un(Op::Abs, x));
                let q = Self::op2(cx, Op::Sub, a, s);
                let out = Self::map(cx, q, |cx, x| cx.b.bin(Op::Max, x, zero));
                let l = Self::length(cx, out);
                let m = cx.b.bin(Op::Max, q.v[1], q.v[2]);
                let m = cx.b.bin(Op::Max, q.v[0], m);
                let m = cx.b.bin(Op::Min, m, zero);
                cx.b.bin(Op::Add, l, m)
            }
            _ => {
                let (r, h) = (self.num(&k[0], cx)?, self.num(&k[1], cx)?);
                let flat = |cx: &mut Cx, a: V, b: V| {
                    let (a, b) = (cx.b.bin(Op::Mul, a, a), cx.b.bin(Op::Mul, b, b));
                    let s = cx.b.bin(Op::Add, a, b);
                    Self::sqrt(cx, s)
                };
                let l = flat(cx, p.v[0], p.v[2]);
                let a = cx.b.bin(Op::Sub, l, r);
                let (y, half) = (cx.b.un(Op::Abs, p.v[1]), Self::mul(cx, h, 0.5));
                let b = cx.b.bin(Op::Sub, y, half);
                let (ox, oy) = (cx.b.bin(Op::Max, a, zero), cx.b.bin(Op::Max, b, zero));
                let o = flat(cx, ox, oy);
                let i = cx.b.bin(Op::Max, a, b);
                let i = cx.b.bin(Op::Min, i, zero);
                cx.b.bin(Op::Add, o, i)
            }
        })
    }
    pub(super) fn lerp(cx: &mut Cx, a: V, b: V, t: V) -> V {
        let d = cx.b.bin(Op::Sub, b, a);
        let d = cx.b.bin(Op::Mul, d, t);
        cx.b.bin(Op::Add, a, d)
    }
    fn first_lane(cx: &mut Cx, v: Val) -> Val {
        Self::map(cx, v, |cx, x| {
            let s = cx.b.lane0(x);
            cx.b.cvt(s, Ty::D)
        })
    }
    /// A truth for all lanes at once.
    pub(super) fn all_lanes(cx: &mut Cx, v: V) -> V {
        let (i, z) = (cx.b.splat(v), cx.b.ci(0));
        cx.b.bin(Op::Ne, i, z)
    }
    /// From 0 to 1, never 1 itself.
    fn dice(&mut self, cx: &mut Cx, site: u32) -> V {
        if matches!(cx.at, At::Script | At::Rule) {
            return self.rt(cx, "rt_random", vec![], &[Ty::D]);
        }
        let zero = cx.b.ci(0);
        let who = if cx.id == NONE { zero } else { cx.id };
        let when = if matches!(cx.at, At::Each(_) | At::View) {
            let t = cx.b.load(Ty::L, at(self.ticks, 0, mem::FIXED));
            cx.b.splat(t)
        } else {
            zero
        };
        let when = if cx.salt == NONE { when } else { cx.b.bin(Op::Add, when, cx.salt) };
        let r = self.random(cx, site, who, when);
        if Self::lanes(cx) {
            return r;
        }
        let s = cx.b.lane0(r);
        cx.b.cvt(s, Ty::D)
    }
    /// One of two values; only the chosen one is worked out.
    fn choose(&mut self, n: &N, cx: &mut Cx) -> R<Val> {
        let k = &n.kids;
        fn cheap(n: &N) -> bool {
            constant(n).is_some()
                || matches!(n.op, "param#" | "glob#" | "text" | "yes" | "no")
                || n.op == "vec" && n.kids.iter().all(cheap)
        }
        let same = |a: T, b: T| if a == b { Ok(()) } else { e("both choices must be the same kind of value") };
        if Self::lanes(cx) || cheap(&k[1]) && cheap(&k[2]) {
            let c = self.cond(&k[0], cx)?;
            let (a, b) = (self.ex(&k[1], cx)?, self.ex(&k[2], cx)?);
            same(a.t, b.t)?;
            if is_ref(a.t) && a.t != TEXT && Self::lanes(cx) {
                Self::texts_only_in_scripts(cx)?;
            }
            return Ok(Self::zip(cx, a, b, |cx, x, y| cx.b.sel(c, x, y)));
        }
        let (yes, no) = (cx.b.block(), cx.b.block());
        self.branch(&k[0], cx, yes, no)?;
        self.either(cx, yes, no, |me, cx| me.ex(&k[1], cx), |me, cx| me.ex(&k[2], cx))
    }
    /// Works out a value on two paths and continues where they meet.
    fn either(
        &mut self,
        cx: &mut Cx,
        yes: B,
        no: B,
        a: impl FnOnce(&mut Self, &mut Cx) -> R<Val>,
        b: impl FnOnce(&mut Self, &mut Cx) -> R<Val>,
    ) -> R<Val> {
        let cells = cx.cells.clone();
        let mut got: Vec<(B, Val)> = vec![];
        cx.b.cur = yes;
        cx.b.scope();
        cx.b.meet();
        let x = a(self, cx);
        cx.b.scope_end();
        got.push((cx.b.cur, x?));
        cx.b.cur = no;
        cx.b.scope();
        cx.b.meet();
        let y = b(self, cx);
        cx.b.scope_end();
        got.push((cx.b.cur, y?));
        if got[0].1.t != got[1].1.t {
            return e("both choices must be the same kind of value");
        }
        let t = got[0].1.t;
        let end = cx.b.block();
        let mut v = [NONE; 3];
        for (c, x) in v.iter_mut().enumerate().take(Self::parts(t)) {
            let ty = cx.b.ty(got[0].1.v[c]);
            *x = cx.b.param(end, ty);
        }
        for (b, x) in got {
            cx.b.cur = b;
            cx.b.jmp(end, x.v[..Self::parts(t)].to_vec());
        }
        cx.b.cur = end;
        cx.b.meet();
        cx.cells = cells;
        Ok(Val { t, v })
    }

    // ------------------------------------------------------------------ conditions
    /// One value at a time: goes to `yes` or `no`. The second part of "and"/"or" is looked at only if it matters.
    pub(super) fn branch(&mut self, n: &N, cx: &mut Cx, yes: B, no: B) -> R<()> {
        match n.op {
            "and" | "or" => {
                let mid = cx.b.block();
                if n.op == "and" {
                    self.branch(&n.kids[0], cx, mid, no)?
                } else {
                    self.branch(&n.kids[0], cx, yes, mid)?
                }
                cx.b.cur = mid;
                cx.b.scope();
                cx.b.meet();
                let r = self.branch(&n.kids[1], cx, yes, no);
                cx.b.scope_end();
                r
            }
            "not" => self.branch(&n.kids[0], cx, no, yes),
            _ => {
                let c = self.cond(n, cx)?;
                cx.b.br(c, yes, no);
                Ok(())
            }
        }
    }
    fn test(cx: &mut Cx, op: &str, a: V, b: V) -> V {
        match op {
            "gt" => cx.b.bin(Op::Lt, b, a),
            "lt" => cx.b.bin(Op::Lt, a, b),
            "ge" => cx.b.bin(Op::Le, b, a),
            _ => cx.b.bin(Op::Le, a, b),
        }
    }
    fn flip(cx: &mut Cx, v: V) -> V {
        if Self::lanes(cx) {
            return cx.b.un(Op::Not, v);
        }
        let z = cx.b.cl(0);
        cx.b.bin(Op::Eq, v, z)
    }
    fn same(&mut self, n: &N, cx: &mut Cx) -> R<V> {
        let (a, b) = (self.ex(&n.kids[0], cx)?, self.ex(&n.kids[1], cx)?);
        if a.t != b.t {
            return e(format!("{} and {} can never be equal{}", type_name(a.t), type_name(b.t), self.quote(cx, n)));
        }
        if is_ref(a.t) {
            Self::texts_only_in_scripts(cx)?;
            let t = cx.b.cl(a.t);
            return Ok(self.rt(cx, "rt_equal", vec![a.v[0], b.v[0], t], &[Ty::L]));
        }
        if a.t == TRUTH && Self::lanes(cx) {
            let d = cx.b.bin(Op::Xor, a.v[0], b.v[0]);
            return Ok(cx.b.un(Op::Not, d));
        }
        let mut r = cx.b.bin(Op::Eq, a.v[0], b.v[0]);
        for c in 1..Self::parts(a.t) {
            let x = cx.b.bin(Op::Eq, a.v[c], b.v[c]);
            r = cx.b.bin(Op::And, r, x);
        }
        Ok(r)
    }
    pub(super) fn cond(&mut self, n: &N, cx: &mut Cx) -> R<V> {
        let k = &n.kids;
        let lanes = Self::lanes(cx);
        Ok(match n.op {
            "gt" | "lt" | "ge" | "le" => {
                let (a, b) = (self.ex(&k[0], cx)?, self.ex(&k[1], cx)?);
                if a.t == TEXT && b.t == TEXT {
                    let (c, z) = (self.rt(cx, "rt_compare", vec![a.v[0], b.v[0]], &[Ty::L]), cx.b.cl(0));
                    return Ok(Self::test(cx, n.op, c, z));
                }
                if a.t != NUM || b.t != NUM {
                    let i = if a.t != NUM { 0 } else { 1 };
                    self.num(&k[i], cx)?;
                }
                Self::test(cx, n.op, a.v[0], b.v[0])
            }
            "between" => {
                let (a, lo, hi) = (self.num(&k[0], cx)?, self.num(&k[1], cx)?, self.num(&k[2], cx)?);
                let (x, y) = (cx.b.bin(Op::Le, lo, a), cx.b.bin(Op::Le, a, hi));
                cx.b.bin(Op::And, x, y)
            }
            "eq" => self.same(n, cx)?,
            "ne" => {
                let r = self.same(n, cx)?;
                Self::flip(cx, r)
            }
            "near" => {
                let q = self.query(cx, k[0].id(), &k[1])?;
                self.is_near(cx, q)
            }
            "key" => {
                let c = k[0].text.to_lowercase();
                let code = match c.as_str() {
                    "space" | " " => 32,
                    "up" => 1,
                    "down" => 2,
                    "left" => 3,
                    "right" => 4,
                    s if s.len() == 1 => s.as_bytes()[0],
                    _ => return e(format!("unknown key \"{c}\"")),
                };
                let s = self.m.runtime("g_keys");
                let v = cx.b.load8(at(s, code as i64, mem::FIXED));
                if lanes {
                    Self::all_lanes(cx, v)
                } else {
                    let z = cx.b.cl(0);
                    cx.b.bin(Op::Ne, v, z)
                }
            }
            "istrue" => {
                let v = self.ex(&k[0], cx)?;
                if v.t != TRUTH {
                    return e(format!("only yes or no can be true, but this is {}{}", type_name(v.t), self.quote(cx, &k[0])));
                }
                v.v[0]
            }
            "contains" => {
                Self::texts_only_in_scripts(cx)?;
                let (v, x) = (self.ex(&k[0], cx)?, self.ex(&k[1], cx)?);
                let (p, z) = (self.place_in(cx, x, v, &k[1], &k[0])?, cx.b.cd(0.0));
                cx.b.bin(Op::Ne, p, z)
            }
            "hasentry" => {
                Self::texts_only_in_scripts(cx)?;
                let (t, key) = (self.table(&k[0], cx)?, self.ex(&k[1], cx)?);
                let key = self.key(cx, key, &k[1], t.t)?;
                let (p, z) = (self.rt(cx, "rt_look", vec![t.v[0], key], &[Ty::L]), cx.b.cl(0));
                cx.b.bin(Op::Ne, p, z)
            }
            "isempty" => {
                Self::texts_only_in_scripts(cx)?;
                let v = self.ex(&k[0], cx)?;
                if !is_ref(v.t) {
                    return e(format!("only a text, a list or a table can be empty{}", self.quote(cx, &k[0])));
                }
                let (n, z) = (cx.b.load(Ty::L, ptr(v.v[0], 0, if v.t == TEXT { mem::ITEM } else { mem::HEAD })), cx.b.cl(0));
                cx.b.bin(Op::Eq, n, z)
            }
            "isnumber" => {
                Self::texts_only_in_scripts(cx)?;
                let t = self.text(&k[0], cx)?;
                self.rt(cx, "rt_is_number", vec![t], &[Ty::L])
            }
            "moreinput" | "fileexists" => {
                if cx.at != At::Script {
                    return e("files and input can only be used when the program starts, and in what is called from there");
                }
                if n.op == "moreinput" {
                    return Ok(self.rt(cx, "rt_more_input", vec![], &[Ty::L]));
                }
                let t = self.text(&k[0], cx)?;
                self.rt(cx, "rt_file_exists", vec![t], &[Ty::L])
            }
            "not" if lanes => {
                let c = self.cond(&k[0], cx)?;
                cx.b.un(Op::Not, c)
            }
            "and" | "or" if lanes => {
                let (a, b) = (self.cond(&k[0], cx)?, self.cond(&k[1], cx)?);
                cx.b.bin(if n.op == "and" { Op::And } else { Op::Or }, a, b)
            }
            "and" | "or" | "not" => {
                let (yes, no) = (cx.b.block(), cx.b.block());
                self.branch(n, cx, yes, no)?;
                self.either(cx, yes, no, |_, cx| Ok(one(TRUTH, cx.b.cl(1))), |_, cx| Ok(one(TRUTH, cx.b.cl(0))))?.v[0]
            }
            o => return e(format!("\"{o}\" is not a condition")),
        })
    }
}
