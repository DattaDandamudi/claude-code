//! Actions, loops, calculations and procedures.
use super::values::chain;
use super::*;

/// Something that can be given a new value.
enum Place {
    /// a variable that lives in registers
    Cells(usize, T),
    /// numbers, a position or yes/no in memory
    Here(Mem, T),
    /// where the address of a text is kept
    Text(Mem),
    Box(V, T),
    Thing(Vec<Mem>, T),
    /// a shared number changed by many things at once
    Shared(usize),
}
/// Which input of an action is the thing it changes.
fn target(op: &str) -> Option<usize> {
    Some(match op {
        "gset" | "gadd" | "gsub" | "empty" => 0,
        "append" | "remove" | "drop" => 1,
        "insert" => 2,
        _ => return None,
    })
}
/// What calling a calculation or procedure can change.
#[derive(Clone, Default, PartialEq)]
pub(super) struct Effects {
    pub shared: bool,
    pub inputs: Vec<bool>,
}
pub(super) fn effects(n: &N, inputs: usize, known: &[Effects], out: &mut Effects) {
    let mut hit = |n: &N| match root(n).op {
        "param#" if root(n).id() < inputs => out.inputs[root(n).id()] = true,
        "glob#" | "propof" => out.shared = true,
        _ => {}
    };
    if let Some(i) = target(n.op) {
        hit(&n.kids[i]);
    }
    if n.op == "do" {
        let f = &known[n.kids[0].id()];
        n.kids[1..].iter().zip(&f.inputs).filter(|x| *x.1).for_each(|x| hit(x.0));
        out.shared |= f.shared;
    }
    n.kids.iter().for_each(|k| effects(k, inputs, known, out));
}

impl Low<'_> {
    // ------------------------------------------------------------------ cells
    pub(super) fn cell(cx: &mut Cx, base: V) -> usize {
        cx.base.push(base);
        cx.base.len() - 1
    }
    pub(super) fn get(cx: &Cx, i: usize) -> V {
        cx.cells.get(i).copied().unwrap_or(cx.base[i])
    }
    pub(super) fn put(cx: &mut Cx, i: usize, v: V) {
        for k in cx.cells.len()..=i {
            cx.cells.push(cx.base[k]);
        }
        cx.cells[i] = v;
    }
    /// The lanes that take part right now.
    pub(super) fn now(cx: &mut Cx) -> V {
        let mut m = cx.mask;
        let out: Vec<usize> = cx
            .rounds
            .last()
            .map(|r| vec![r.stopped, r.skipped])
            .unwrap_or_default()
            .into_iter()
            .chain((cx.answered != usize::MAX).then_some(cx.answered))
            .collect();
        for c in out {
            let v = Self::get(cx, c);
            let v = cx.b.un(Op::Not, v);
            m = cx.b.bin(Op::And, m, v);
        }
        m
    }
    fn now_alive(cx: &mut Cx) -> V {
        let m = Self::now(cx);
        let l = Self::get(cx, cx.live);
        cx.b.bin(Op::And, m, l)
    }

    // ------------------------------------------------------------------ variables
    fn call_it(&mut self, name: &str) -> usize {
        self.called.push(name.into());
        self.called.len() - 1
    }
    fn declare(&mut self, cx: &mut Cx, v: Val, name: &str) {
        let home = match v.t & 15 {
            NUM | VEC | TRUTH => {
                let first = cx.base.len();
                for i in 0..Self::parts(v.t) {
                    Self::cell(cx, NONE);
                    Self::put(cx, first + i, v.v[i]);
                }
                Home::Cells(first)
            }
            _ => {
                let p = self.own(cx, v);
                self.keep(cx, p, v.t)
            }
        };
        let name = self.call_it(name);
        cx.vars.push(Some(Var { t: v.t, home, input: false, name }));
    }
    /// A lasting copy of a text, list or table; the value itself if a calculation just handed it over.
    pub(super) fn own(&mut self, cx: &mut Cx, v: Val) -> V {
        if std::mem::replace(&mut cx.handed, NONE) == v.v[0] {
            return v.v[0];
        }
        let t = cx.b.cl(v.t);
        self.rt(cx, "rt_own", vec![v.v[0], t], &[Ty::L])
    }
    /// A value that will be kept with `own` or put into a list or table.
    pub(super) fn value_to_keep(&mut self, n: &N, cx: &mut Cx) -> R<Val> {
        cx.keeps = n.op == "call";
        let v = self.ex(n, cx);
        cx.keeps = false;
        v
    }
    /// Does this calculation hand over the list or table it made, so that nobody has to copy it? It does if each of its
    /// answers is a variable of its own.
    fn hands_over(&self, f: usize, t: Option<T>) -> bool {
        let u = self.units[f].as_ref().unwrap();
        let mine = |n: &N| n.op != "answer" || n.kids[0].op == "param#" && n.kids[0].id() >= u.inputs.len();
        t.is_some_and(is_box) && u.kind == UnitKind::Calc && !within(&u.body, &mut |n| !mine(n))
    }
    /// The function now owns `p` and will free it.
    fn keep(&mut self, cx: &mut Cx, p: V, t: T) -> Home {
        if t == TEXT {
            let s = cx.b.slot(8);
            cx.b.store(ptr(s, 0, mem::STACK), p);
            cx.owned.push((s, t));
            return Home::Text(s);
        }
        cx.owned.push((p, t));
        Home::Box(p)
    }
    pub(super) fn free_from(&mut self, cx: &mut Cx, from: usize) {
        if !cx.b.open() {
            return;
        }
        for (v, t) in cx.owned[from..].to_vec() {
            let p = if t == TEXT { cx.b.load(Ty::L, ptr(v, 0, mem::STACK)) } else { v };
            let t = cx.b.cl(t);
            self.rt(cx, "rt_free", vec![p, t], &[]);
        }
    }
    pub(super) fn arena(&mut self) -> u32 {
        self.m.runtime("g_arena")
    }
    /// Gives back the memory of temporary texts and lists.
    pub(super) fn wind(&mut self, cx: &mut Cx) {
        if !cx.b.open() {
            return;
        }
        let s = self.arena();
        cx.b.store(at(s, 0, mem::ARENA), cx.mark);
    }
    /// The same for everything since the calculation began.
    fn wind_all(&mut self, cx: &mut Cx) {
        if cx.temps || cx.made || cx.mark != cx.start {
            let mark = std::mem::replace(&mut cx.mark, cx.start);
            self.wind(cx);
            cx.mark = mark;
        }
    }
    /// Statements in order, with the names they introduce known until the end.
    pub(super) fn act(&mut self, n: &N, cx: &mut Cx) -> R<()> {
        let one_;
        let kids = if n.op == "seq" {
            &n.kids
        } else {
            one_ = vec![n.clone()];
            &one_
        };
        let (vars, owned) = (cx.vars.len(), cx.owned.len());
        let outer = std::mem::take(&mut cx.temps);
        for x in kids {
            if x.num > 0.0 {
                self.line = x.id();
            }
            if !cx.b.open() {
                return e("this can never happen: what comes before it always leaves");
            }
            self.one_act(x, cx)?;
            if cx.temps {
                self.wind(cx);
                cx.temps = false;
                cx.made = true;
            }
        }
        cx.temps = outer;
        self.free_from(cx, owned);
        cx.owned.truncate(owned);
        cx.vars.truncate(vars);
        Ok(())
    }

    // ------------------------------------------------------------------ places
    fn place_of(&mut self, n: &N, cx: &mut Cx, make: bool) -> R<Place> {
        let by_type = |cx: &mut Cx, m: Mem, t: T| match t & 15 {
            TEXT => Place::Text(m),
            LIST | TABLE => Place::Box(cx.b.load(Ty::L, m), t),
            _ => Place::Here(m, t),
        };
        let k = &n.kids;
        Ok(match n.op {
            "param#" => {
                let v = cx.vars.get(n.id()).copied().flatten().ok_or("this name has no value yet")?;
                if v.input && is_box(v.t) && cx.in_calc {
                    return e("a calculation may not change what it was given; make a copy first (\"let … be …\"), or write a procedure");
                }
                match v.home {
                    Home::Cells(c) => Place::Cells(c, v.t),
                    Home::Text(p) => Place::Text(ptr(p, 0, mem::STACK)),
                    Home::Box(p) => Place::Box(p, v.t),
                    Home::Lent(_) => {
                        return e("this name stands for an item that belongs to the list; change \"item … of\" the list instead")
                    }
                }
            }
            "glob#" => {
                let g = n.id();
                let t = self.glob_ty[g].ok_or("this number is used before it is introduced")?;
                if cx.in_calc {
                    return e("a calculation may not change shared values, so that it always gives the same answer; write a procedure for this");
                }
                if Self::lanes(cx) {
                    return Ok(Place::Shared(g));
                }
                let s = self.glob_at[g];
                match t & 15 {
                    LIST | TABLE => Place::Box(cx.b.addr(s, 0), t),
                    _ => by_type(cx, at(s, 0, mem::GLOB), t),
                }
            }
            "item" | "last" => {
                Self::only_scripts(cx, "changing a list")?;
                let i = if n.op == "item" { Some(self.num(&k[0], cx)?) } else { None };
                let Place::Box(p, t) = self.place_of(&k[k.len() - 1], cx, make)? else {
                    return e(say!("a list is needed here{}", self.quote(cx, n)));
                };
                if t & 15 != LIST {
                    return e(say!("a list is needed here, but this is {}{}", type_name(t), self.quote(cx, &k[k.len() - 1])));
                }
                let l = one(t, p);
                let m = match i {
                    Some(i) => self.item(cx, l, i),
                    None => self.last(cx, l),
                };
                by_type(cx, m, t >> 4)
            }
            "entry" => {
                Self::only_scripts(cx, "changing a table")?;
                let key = self.ex(&k[0], cx)?;
                let Place::Box(p, t) = self.place_of(&k[1], cx, make)? else {
                    return e(say!("a table is needed here{}", self.quote(cx, n)));
                };
                if t & 15 != TABLE {
                    return e(say!("a table is needed here, but this is {}{}", type_name(t), self.quote(cx, &k[1])));
                }
                let (key, m, w) = (self.key(cx, key, &k[0], t)?, cx.b.cl(make as i64), self.here(cx));
                let p = self.rt(cx, "rt_entry", vec![p, key, m, w], &[Ty::L]);
                by_type(cx, ptr(p, 0, mem::ITEM), t >> 8)
            }
            "propof" => {
                if cx.in_calc {
                    return e("a calculation may not change things; write a procedure for this");
                }
                Self::only_scripts(cx, "changing a thing chosen by its number")?;
                if k[0].id() == 1 {
                    self.moves[k[1].id()] = true;
                }
                let i = self.num(&k[2], cx)?;
                let (t, m) = self.thing(cx, k[1].id(), k[0].id(), i)?;
                Place::Thing(m, t)
            }
            _ => return e(say!("only something with a name can be changed{}", self.quote(cx, n))),
        })
    }
    fn value_at(&mut self, cx: &mut Cx, p: &Place) -> Val {
        match p {
            Place::Cells(c, t) => Self::read_cells(cx, *c, *t),
            Place::Here(m, t) => Self::load_item(cx, *m, *t),
            Place::Text(m) => one(TEXT, cx.b.load(Ty::L, *m)),
            Place::Box(p, t) => one(*t, *p),
            Place::Thing(m, t) => {
                let mut v = [NONE; 3];
                m.iter().enumerate().for_each(|(c, m)| {
                    let s = cx.b.load(Ty::S, *m);
                    v[c] = cx.b.cvt(s, Ty::D);
                });
                Val { t: *t, v }
            }
            Place::Shared(_) => unreachable!(),
        }
    }
    fn change(&mut self, cx: &mut Cx, p: Place, v: Val, n: &N) -> R<()> {
        let t = match &p {
            Place::Cells(_, t) | Place::Here(_, t) | Place::Box(_, t) | Place::Thing(_, t) => *t,
            Place::Text(_) => TEXT,
            Place::Shared(_) => return e("many things would write this shared number at once, and only one could win; use \"increases by\", or change it in a rule without \"for each\""),
        };
        if t != v.t {
            return e(say!("this holds {}, so it cannot become {}{}", type_name(t), type_name(v.t), self.quote(cx, n)));
        }
        match p {
            Place::Cells(c, _) => {
                for i in 0..Self::parts(t) {
                    let mut x = v.v[i];
                    if Self::lanes(cx) {
                        let (m, old) = (Self::now(cx), Self::get(cx, c + i));
                        x = cx.b.sel(m, x, old);
                    }
                    Self::put(cx, c + i, x);
                }
            }
            Place::Here(m, _) => self.store_item(cx, m, v),
            Place::Thing(m, _) => m.iter().enumerate().for_each(|(c, m)| {
                let s = cx.b.cvt(v.v[c], Ty::S);
                cx.b.store(*m, s);
            }),
            Place::Text(m) => {
                let (s, t) = (Self::address(cx, m), cx.b.cl(TEXT));
                self.rt(cx, "rt_assign", vec![s, v.v[0], t], &[]);
            }
            Place::Box(p, t) => {
                let t = cx.b.cl(t);
                let handed = std::mem::replace(&mut cx.handed, NONE) == v.v[0];
                self.rt(cx, if handed { "rt_adopt" } else { "rt_refill" }, vec![p, v.v[0], t], &[]);
            }
            Place::Shared(_) => {}
        }
        Ok(())
    }
    fn address(cx: &mut Cx, m: Mem) -> V {
        let mut a = if m.sym != NONE { cx.b.addr(m.sym, m.disp) } else { NONE };
        if m.base != NONE {
            let d = cx.b.cl(m.disp);
            a = if a == NONE { cx.b.bin(Op::Add, m.base, d) } else { cx.b.bin(Op::Add, m.base, a) };
        }
        if m.index != NONE {
            let i = cx.b.shift(Op::Shl, m.index, m.scale.trailing_zeros() as i64);
            a = cx.b.bin(Op::Add, a, i);
        }
        a
    }
    /// Puts a lasting copy of a value into fresh memory of a list or table.
    fn settle(&mut self, cx: &mut Cx, m: Mem, v: Val) {
        let v = if is_ref(v.t) { one(v.t, self.own(cx, v)) } else { v };
        self.store_item(cx, m, v);
    }

    // ------------------------------------------------------------------ actions
    fn one_act(&mut self, n: &N, cx: &mut Cx) -> R<()> {
        let k = &n.kids;
        let lanes = Self::lanes(cx);
        let kind = if let At::Each(kd) = cx.at { Some(kd) } else { None };
        if n.op == "do" {
            return self.perform(n, cx);
        }
        match n.op {
            "seq" => return self.act(n, cx),
            "if" | "ifelse" if lanes => {
                let c = self.cond(&k[0], cx)?;
                let (old, m) = (cx.mask, Self::now(cx));
                let not = cx.b.un(Op::Not, c);
                let other = cx.b.bin(Op::And, m, not);
                cx.mask = cx.b.bin(Op::And, m, c);
                let r = self.act(&k[1], cx);
                cx.mask = other;
                if r.is_ok() && k.len() > 2 {
                    self.act(&k[2], cx)?;
                }
                cx.mask = old;
                r?;
            }
            "if" | "ifelse" => {
                let (yes, no) = (cx.b.block(), cx.b.block());
                self.branch(&k[0], cx, yes, no)?;
                let cells = cx.cells.clone();
                let mut ends = vec![];
                self.arm(cx, yes, &cells, &mut ends, |me, cx| me.act(&k[1], cx))?;
                self.arm(cx, no, &cells, &mut ends, |me, cx| if k.len() > 2 { me.act(&k[2], cx) } else { Ok(()) })?;
                self.join(cx, ends);
            }
            "set" | "add" | "sub" | "addps" | "move" => {
                let Some(kd) = kind else { return e("\"its\" needs a thing: write this inside \"for each\"") };
                if cx.in_calc {
                    return e("a calculation may not change things");
                }
                let (p, v) = if n.op == "move" { (0, &k[0]) } else { (k[0].id(), &k[1]) };
                self.has(kd, p)?;
                let t = self.pty(p)?;
                let v = if t == VEC { self.vec(v, cx)? } else { one(NUM, self.num(v, cx)?) };
                let (c, _) = self.prop(cx, kd, p)?;
                cx.props.get_mut(&p).unwrap().1 = true;
                if p == 1 {
                    self.moves[kd] = true;
                }
                let m = Self::now_alive(cx);
                for i in 0..Self::parts(t) {
                    let old = Self::get(cx, c + i);
                    let x = match n.op {
                        "set" => v.v[i],
                        "add" => cx.b.bin(Op::Add, old, v.v[i]),
                        "sub" => cx.b.bin(Op::Sub, old, v.v[i]),
                        _ => {
                            let d = Self::mul(cx, v.v[i], (1.0f32 / 60.0) as f64);
                            cx.b.bin(Op::Add, old, d)
                        }
                    };
                    let x = cx.b.sel(m, x, old);
                    Self::put(cx, c + i, x);
                }
            }
            "vanish" | "appear" => {
                if kind.is_none() {
                    return e("only a thing can appear or disappear");
                }
                cx.vanishes = true;
                let l = Self::get(cx, cx.live);
                let x = if n.op == "vanish" {
                    let m = Self::now_alive(cx);
                    let m = cx.b.un(Op::Not, m);
                    cx.b.bin(Op::And, l, m)
                } else {
                    let m = Self::now(cx);
                    cx.b.bin(Op::Or, l, m)
                };
                Self::put(cx, cx.live, x);
            }
            "let" => {
                let v = self.value_to_keep(&k[1], cx)?;
                if lanes && is_ref(v.t) {
                    Self::texts_only_in_scripts(cx)?;
                }
                self.declare(cx, v, &k[0].text);
            }
            "gset" => {
                // "x becomes x followed by ..." adds to the end instead of copying everything.
                let mut parts = vec![];
                chain(&k[1], "followed", &mut parts);
                if !lanes
                    && parts.len() > 1
                    && meaning(parts[0]) == meaning(&k[0])
                    && !parts[1..].iter().any(|p| within(p, &mut |x| meaning(x) == meaning(root(&k[0]))))
                {
                    let more = parts[1..].iter().map(|p| self.ex(p, cx)).collect::<R<Vec<_>>>()?;
                    let to = self.place_of(&k[0], cx, false)?;
                    if let Place::Text(m) = to {
                        let s = Self::address(cx, m);
                        for v in more {
                            let v = self.show(cx, v);
                            self.rt(cx, "rt_append", vec![s, v], &[]);
                        }
                        return Ok(());
                    }
                }
                let v = self.value_to_keep(&k[1], cx)?;
                let p = self.place_of(&k[0], cx, true)?;
                self.change(cx, p, v, &k[1])?;
            }
            "gadd" | "gsub" => {
                let v = self.ex(&k[1], cx)?;
                let p = self.place_of(&k[0], cx, true)?;
                if let Place::Shared(g) = p {
                    if self.glob_ty[g] != Some(NUM) || v.t != NUM {
                        self.num(&k[1], cx)?;
                        return e("things can only add to shared numbers");
                    }
                    let (m, z) = (Self::now_alive(cx), cx.b.cf(0.0));
                    let x = if n.op == "gsub" { cx.b.un(Op::Neg, v.v[0]) } else { v.v[0] };
                    let x = cx.b.sel(m, x, z);
                    let x = cx.b.fix_sum(x);
                    let s = match cx.adds.iter().find(|a| a.0 == g) {
                        Some(a) => a.1,
                        None => {
                            let s = cx.b.slot(8);
                            cx.adds.push((g, s));
                            s
                        }
                    };
                    let old = cx.b.load(Ty::L, ptr(s, 0, mem::STACK));
                    let x = cx.b.bin(Op::Add, old, x);
                    cx.b.store(ptr(s, 0, mem::STACK), x);
                    return Ok(());
                }
                let old = self.value_at(cx, &p);
                if old.t > VEC || old.t != v.t {
                    return e(say!(
                        "this holds {}, so {} cannot be added to it{}",
                        type_name(old.t),
                        type_name(v.t),
                        self.quote(cx, &k[1])
                    ));
                }
                let x = Self::op2(cx, if n.op == "gadd" { Op::Add } else { Op::Sub }, old, v);
                self.change(cx, p, x, &k[1])?;
            }
            "while" | "repeat" | "foreach" | "countup" | "countstep" | "countdown" if lanes => return self.lane_loop(n, cx),
            "while" | "repeat" | "foreach" | "countup" | "countstep" | "countdown" => return self.a_loop(n, cx),
            "stop" | "next" => {
                let Some(r) = cx.rounds.last() else { return e("there is no loop here to leave or to go on with") };
                if lanes {
                    let c = if n.op == "stop" { r.stopped } else { r.skipped };
                    let (m, old) = (Self::now(cx), Self::get(cx, c));
                    let x = cx.b.bin(Op::Or, old, m);
                    Self::put(cx, c, x);
                    return Ok(());
                }
                self.free_from(cx, cx.rounds.last().unwrap().owned);
                let end = (cx.b.cur, cx.cells.clone());
                let r = cx.rounds.last_mut().unwrap();
                if n.op == "stop" { &mut r.stops } else { &mut r.nexts }.push(end);
                // The jump itself is written when the loop is complete; until then this block is closed.
                cx.b.hold();
            }
            "answer" => {
                if !cx.in_calc {
                    return e("only a calculation has an answer (\"to find the … of …:\")");
                }
                let v = self.ex(&k[0], cx)?;
                if let Some(t) = cx.ret.filter(|t| *t != v.t) {
                    return e(say!(
                        "this calculation answers with {} elsewhere, but this is {}{}",
                        type_name(t),
                        type_name(v.t),
                        self.quote(cx, &k[0])
                    ));
                }
                cx.ret = Some(v.t);
                if lanes {
                    let m = Self::now(cx);
                    for i in 0..Self::parts(v.t) {
                        let old = Self::get(cx, cx.ret_cells + i);
                        let mut x = v.v[i];
                        if v.t == TRUTH {
                            let (y, z) = (cx.b.cf(1.0), cx.b.cf(0.0));
                            x = cx.b.sel(x, y, z);
                        }
                        let x = cx.b.sel(m, x, old);
                        Self::put(cx, cx.ret_cells + i, x);
                    }
                    let old = Self::get(cx, cx.answered);
                    let x = cx.b.bin(Op::Or, old, m);
                    Self::put(cx, cx.answered, x);
                    return Ok(());
                }
                if cx.b.f.ret.is_empty() {
                    cx.b.f.ret = Self::machine(v.t);
                    let key = cx.inst.clone().unwrap();
                    self.insts.get_mut(&key).unwrap().ret = Some(v.t);
                }
                let mut r = v.v[..Self::parts(v.t)].to_vec();
                let f = cx.inst.as_ref().map(|i| i.0).filter(|f| self.hands_over(*f, cx.ret));
                if f.is_some() {
                    if let Some(i) = cx.owned.iter().position(|o| o.0 == r[0]) {
                        let mine = cx.owned.remove(i);
                        self.free_from(cx, 0);
                        cx.owned.insert(i, mine);
                    } else {
                        r = vec![self.own(cx, v)];
                        self.free_from(cx, 0);
                    }
                    self.wind_all(cx);
                } else if is_ref(v.t) {
                    let t = cx.b.cl(v.t);
                    let yes = cx.b.cl(1);
                    r = vec![self.rt(cx, "rt_temp", vec![r[0], t, cx.start, yes], &[Ty::L])];
                    self.free_from(cx, 0);
                } else {
                    self.free_from(cx, 0);
                    self.wind_all(cx);
                }
                cx.temps = false;
                cx.b.ret(r);
            }
            "finish" => {
                if cx.in_calc || lanes || cx.at == At::View {
                    return e("a calculation ends with \"the answer is …\"");
                }
                self.free_from(cx, 0);
                self.wind_all(cx);
                cx.b.ret(vec![]);
            }
            "say" => {
                Self::texts_only_in_scripts(cx)?;
                let v = self.ex(&k[0], cx)?;
                if v.t == NUM {
                    self.rt(cx, "rt_say_num", vec![v.v[0]], &[]);
                } else {
                    let t = self.show(cx, v);
                    self.rt(cx, "rt_say", vec![t], &[]);
                }
            }
            "append" => {
                // "add 3 to the score"
                if matches!(self.type_of(&k[1], cx), Some(NUM | VEC)) {
                    return self.act(
                        &Node { op: "gadd", kids: vec![k[1].clone(), k[0].clone()], num: n.num, text: String::new() }.into(),
                        cx,
                    );
                }
                Self::only_scripts(cx, "changing a list")?;
                let v = self.value_to_keep(&k[0], cx)?;
                let (l, _) = self.list_place(&k[1], cx, v.t, &k[0])?;
                if is_ref(v.t) || v.t == VEC {
                    let p = self.rt(cx, "rt_grow", vec![l], &[Ty::L]);
                    self.settle(cx, ptr(p, 0, mem::ITEM), v);
                    return Ok(());
                }
                // Usually there is room; only then is no call needed.
                let (len, cap) = (Self::head(cx, l, 0), Self::head(cx, l, 8));
                let full = cx.b.bin(Op::Eq, len, cap);
                let (grow, go) = (cx.b.block(), cx.b.block());
                cx.b.br(full, grow, go);
                cx.b.cur = grow;
                self.rt(cx, "rt_reserve", vec![l], &[]);
                cx.b.jmp(go, vec![]);
                cx.b.cur = go;
                cx.b.meet();
                let data = Self::head(cx, l, 16);
                cx.b.store(ptr(data, 0, mem::ITEM).idx(len, 8), v.v[0]);
                let one_ = cx.b.cl(1);
                let len = cx.b.bin(Op::Add, len, one_);
                cx.b.store(ptr(l, 0, mem::HEAD), len);
            }
            "insert" => {
                Self::only_scripts(cx, "changing a list")?;
                let (v, i) = (self.value_to_keep(&k[0], cx)?, self.num(&k[1], cx)?);
                let (l, _) = self.list_place(&k[2], cx, v.t, &k[0])?;
                let w = self.here(cx);
                let p = self.rt(cx, "rt_insert", vec![l, i, w], &[Ty::L]);
                self.settle(cx, ptr(p, 0, mem::ITEM), v);
            }
            "remove" => {
                Self::only_scripts(cx, "changing a list")?;
                let i = self.num(&k[0], cx)?;
                let Place::Box(l, t) = self.place_of(&k[1], cx, false)? else {
                    return e(say!("a list is needed here{}", self.quote(cx, &k[1])));
                };
                if t & 15 != LIST {
                    return e("a table has entries, not items: say \"remove the entry …\"");
                }
                let w = self.here(cx);
                self.rt(cx, "rt_remove", vec![l, i, w], &[]);
            }
            "drop" => {
                Self::only_scripts(cx, "changing a table")?;
                let key = self.ex(&k[0], cx)?;
                let Place::Box(l, t) = self.place_of(&k[1], cx, false)? else {
                    return e(say!("a table is needed here{}", self.quote(cx, &k[1])));
                };
                if t & 15 != TABLE {
                    return e("a list has items, not entries: say \"remove item …\"");
                }
                let key = self.key(cx, key, &k[0], t)?;
                self.rt(cx, "rt_drop", vec![l, key], &[]);
            }
            "empty" => {
                Self::only_scripts(cx, "changing a list")?;
                match self.place_of(&k[0], cx, false)? {
                    Place::Box(p, t) => {
                        let t = cx.b.cl(t);
                        self.rt(cx, "rt_clear", vec![p, t], &[]);
                    }
                    p @ Place::Text(_) => {
                        let v = one(TEXT, cx.b.addr(self.empty_text, 0));
                        self.change(cx, p, v, n)?;
                    }
                    _ => return e(say!("only a text, a list or a table can be emptied{}", self.quote(cx, &k[0]))),
                }
            }
            "write" | "appendfile" => {
                if cx.at != At::Script || cx.in_calc {
                    return e("files can only be written when the program starts, and in procedures called from there");
                }
                if !self.may_write {
                    return e(
                        "this program writes files, so it must say so: write \"this program may write files\" near the top",
                    );
                }
                let v = self.ex(&k[0], cx)?;
                let (t, f) = (self.show(cx, v), self.text(&k[1], cx)?);
                let (a, w) = (cx.b.cl((n.op == "appendfile") as i64), self.here(cx));
                self.rt(cx, "rt_write_file", vec![f, t, a, w], &[]);
            }
            "halt" | "quit" => {
                Self::only_scripts(cx, "ending the program")?;
                if n.op == "quit" {
                    let f = self.m.runtime("rt_quit");
                    cx.b.call_end(f, vec![]);
                } else {
                    let v = self.ex(&k[0], cx)?;
                    let (t, w) = (self.show(cx, v), self.here(cx));
                    let f = self.m.runtime("rt_stop");
                    cx.b.call_end(f, vec![t, w]);
                }
                cx.temps = false;
            }
            "assert" => {
                Self::only_scripts(cx, "\"make sure that\"")?;
                let (yes, no) = (cx.b.block(), cx.b.block());
                self.branch(&k[0], cx, yes, no)?;
                cx.b.cur = no;
                let w = self.here(cx);
                let f = self.m.runtime("rt_fail_check");
                let what = self.m.constant(format!("{}\0", self.quote(cx, &k[0])).as_bytes());
                let what = cx.b.addr(what, 0);
                cx.b.call_end(f, vec![w, what]);
                cx.b.cur = yes;
                cx.b.meet();
            }
            o => return e(say!("internal: {} is not an action", o.to_string())),
        }
        Ok(())
    }
    fn list_place(&mut self, n: &N, cx: &mut Cx, item: T, what: &N) -> R<(V, T)> {
        let Place::Box(l, t) = self.place_of(n, cx, true)? else {
            return e(say!("a list is needed here{}", self.quote(cx, n)));
        };
        if t & 15 != LIST {
            return e(say!("a list is needed here, but this is {}{}", type_name(t), self.quote(cx, n)));
        }
        if t >> 4 != item {
            return e(say!("this is {}, so {} cannot be added to it{}", type_name(t), type_name(item), self.quote(cx, what)));
        }
        Ok((l, t))
    }

    // ------------------------------------------------------------------ loops
    /// The cells a loop body may change; they get a new value every round.
    fn changed(&mut self, n: &N, cx: &mut Cx, out: &mut BTreeSet<usize>) -> R<()> {
        let mut add = |c: usize, t: T| (0..Self::parts(t)).for_each(|i| _ = out.insert(c + i));
        if let Some(i) = target(n.op) {
            let r = root(&n.kids[i]);
            if let ("param#", Some(Some(Var { t, home: Home::Cells(c), .. }))) = (r.op, cx.vars.get(r.id())) {
                add(*c, *t);
            }
        }
        if let At::Each(kd) = cx.at {
            match n.op {
                "set" | "add" | "sub" | "addps" => {
                    let (c, t) = self.prop(cx, kd, n.kids[0].id())?;
                    add(c, t);
                }
                "move" => {
                    let (c, t) = self.prop(cx, kd, 0)?;
                    add(c, t);
                }
                "vanish" | "appear" => add(cx.live, NUM),
                _ => {}
            }
        }
        if n.op == "answer" && Self::lanes(cx) {
            add(cx.ret_cells, VEC);
            add(cx.answered, NUM);
        }
        n.kids.iter().try_for_each(|k| self.changed(k, cx, out))
    }
    fn begin_loop(&mut self, cx: &mut Cx, cells: &BTreeSet<usize>, more: &[V]) -> (B, Vec<V>, usize) {
        let start: Vec<V> = cells.iter().map(|c| Self::get(cx, *c)).chain(more.iter().copied()).collect();
        let (h, p, id) = cx.b.loop_begin(&start);
        cells.iter().zip(&p).for_each(|(c, p)| Self::put(cx, *c, *p));
        (h, p[cells.len()..].to_vec(), id)
    }
    fn a_loop(&mut self, n: &N, cx: &mut Cx) -> R<()> {
        let k = &n.kids;
        let body = k.last().unwrap();
        let mut cells = BTreeSet::new();
        self.changed(n, cx, &mut cells)?;
        let (vars, owned) = (cx.vars.len(), cx.owned.len());
        // What the loop counts, worked out once.
        let mut from = NONE;
        let mut last = NONE;
        let mut step = 1;
        let mut by = NONE;
        let mut list = one(NUM, NONE);
        let mut safe = false;
        let mark = cx.mark;
        match n.op {
            "repeat" => {
                let v = self.num(&k[0], cx)?;
                from = cx.b.cl(1);
                last = self.limit(cx, v);
            }
            "countup" | "countstep" | "countdown" => {
                let (a, b) = (self.num(&k[1], cx)?, self.num(&k[2], cx)?);
                from = self.whole_number(cx, a);
                if n.op == "countdown" {
                    step = -1;
                    let up = cx.b.un(Op::Neg, b);
                    let l = self.limit(cx, up);
                    let z = cx.b.cl(0);
                    last = cx.b.bin(Op::Sub, z, l);
                } else {
                    last = self.limit(cx, b);
                }
                if n.op == "countstep" {
                    let s = self.num(&k[3], cx)?;
                    by = self.whole_number(cx, s);
                    let one_ = cx.b.cl(1);
                    let bad = cx.b.bin(Op::Lt, by, one_);
                    self.guard(cx, bad, |me, cx| {
                        let w = me.here(cx);
                        let f = me.m.runtime("rt_fail_step");
                        cx.b.call_end(f, vec![s, w]);
                    });
                }
            }
            "foreach" => {
                let outer = std::mem::take(&mut cx.temps);
                list = self.ex(&k[1], cx)?;
                if list.t == TEXT {
                    let none = cx.b.addr(self.empty_text, 0);
                    list = one(list_of(TEXT), self.rt(cx, "rt_split", vec![list.v[0], none], &[Ty::L]));
                    safe = true;
                } else if list.t & 15 == TABLE {
                    list = one(list_of(list.t >> 4 & 15), self.rt(cx, "rt_keys", vec![list.v[0]], &[Ty::L]));
                    safe = true;
                } else if list.t & 15 != LIST {
                    return e(say!(
                        "a list, a table or a text is needed here, but this is {}{}",
                        type_name(list.t),
                        self.quote(cx, &k[1])
                    ));
                } else if self.touches(body, &k[1], cx)
                    || matches!(k[1].op, "item" | "last" | "entry" | "entryor") && self.risky(body, cx)
                {
                    // The rounds are for the items there are now, whatever the body does to the list.
                    let (t, no) = (cx.b.cl(list.t), cx.b.cl(0));
                    list.v[0] = self.rt(cx, "rt_temp", vec![list.v[0], t, cx.mark, no], &[Ty::L]);
                    safe = true;
                }
                if cx.temps {
                    // The list itself is temporary: what the body throws away must lie behind it.
                    let s = self.arena();
                    cx.mark = cx.b.load(Ty::L, at(s, 0, mem::ARENA));
                }
                cx.temps |= outer;
                from = cx.b.cl(0);
            }
            _ => {}
        }
        cx.rounds.push(Round { stops: vec![], nexts: vec![], stopped: 0, skipped: 0, owned });
        let (made, temps) = (std::mem::take(&mut cx.made), std::mem::take(&mut cx.temps));
        // The test stands before the loop and again at the end of each round.
        let more: Vec<V> = (from != NONE).then_some(from).into_iter().collect();
        let test = |me: &mut Self, cx: &mut Cx, i: V| -> R<(B, B)> {
            let (go, end) = (cx.b.block(), cx.b.block());
            if n.op == "while" {
                me.branch(&k[0], cx, go, end)?;
                return Ok((go, end));
            }
            let c = match n.op {
                "foreach" => {
                    let len = Self::head(cx, list.v[0], 0);
                    cx.b.bin(Op::Lt, i, len)
                }
                "countdown" => cx.b.bin(Op::Le, last, i),
                _ => cx.b.bin(Op::Le, i, last),
            };
            cx.b.br(c, go, end);
            Ok((go, end))
        };
        let mut leave = vec![];
        cx.b.scope();
        let (go, end) = test(self, cx, from)?;
        if cx.b.goes(cx.b.cur, go) {
            cx.b.cur = end;
            cx.b.dead(); // there is always a first round
        } else {
            leave.push((end, cx.cells.clone()));
        }
        cx.b.cur = go;
        let (h, p, id) = self.begin_loop(cx, &cells, &more);
        cx.b.f.loops[id].turned = true;
        let i = p.first().copied().unwrap_or(NONE);
        if cx.temps {
            self.wind(cx);
            cx.made = true;
            cx.temps = false;
        }
        let inner = cx.mark;
        match n.op {
            "foreach" => {
                let it = list.t >> 4;
                let data = Self::head(cx, list.v[0], 16);
                let m = if it == VEC {
                    let three = cx.b.cl(3);
                    let j = cx.b.bin(Op::Mul, i, three);
                    ptr(data, 0, mem::ITEM).idx(j, 8)
                } else {
                    ptr(data, 0, mem::ITEM).idx(i, 8)
                };
                let mut v = Self::load_item(cx, m, it);
                if !is_ref(it) {
                    self.declare(cx, v, &k[0].text);
                } else {
                    if !safe && self.risky(body, cx) {
                        let (t, no) = (cx.b.cl(it), cx.b.cl(0));
                        v.v[0] = self.rt(cx, "rt_temp", vec![v.v[0], t, cx.mark, no], &[Ty::L]);
                        let s = self.arena();
                        cx.mark = cx.b.load(Ty::L, at(s, 0, mem::ARENA));
                        cx.temps = false;
                        cx.made = true;
                    }
                    let name = self.call_it(&k[0].text);
                    cx.vars.push(Some(Var { t: it, home: Home::Lent(v.v[0]), input: false, name }));
                }
            }
            "countup" | "countstep" | "countdown" => {
                let d = cx.b.cvt(i, Ty::D);
                self.declare(cx, one(NUM, d), &k[0].text);
            }
            _ => {}
        }
        let r = self.act(body, cx);
        cx.mark = inner;
        r?;
        if cx.b.open() {
            let c = (cx.b.cur, cx.cells.clone());
            cx.rounds.last_mut().unwrap().nexts.push(c);
        }
        let round = cx.rounds.pop().unwrap();
        for (b, _) in round.nexts.iter().chain(&round.stops) {
            cx.b.release(*b);
        }
        let again = !round.nexts.is_empty();
        self.join(cx, round.nexts);
        if again {
            if cx.made {
                self.wind(cx);
            }
            let mut next = NONE;
            if i != NONE {
                let s = if by != NONE { by } else { cx.b.cl(step) };
                next = cx.b.bin(Op::Add, i, s);
            }
            let (go, end) = test(self, cx, next)?;
            leave.push((end, cx.cells.clone()));
            let mut a: Vec<V> = cells.iter().map(|c| Self::get(cx, *c)).collect();
            a.extend((next != NONE).then_some(next));
            cx.b.cur = go;
            cx.b.jmp(h, a);
        }
        cx.b.loop_end(id);
        cx.b.scope_end();
        leave.extend(round.stops);
        self.join(cx, leave);
        cx.vars.truncate(vars);
        cx.owned.truncate(owned);
        cx.mark = mark;
        cx.temps = temps || cx.made;
        cx.made |= made;
        Ok(())
    }
    /// The largest whole number that is not above `v`.
    fn limit(&mut self, cx: &mut Cx, v: V) -> V {
        if let Some((l, _)) = Self::whole(cx, v) {
            return l;
        }
        if let Some(k) = cx.b.number(v) {
            return cx.b.cl(k.floor().clamp(-4503599627370496.0, 4503599627370496.0) as i64);
        }
        let v = cx.b.un(Op::Floor, v);
        let top = cx.b.cd(4503599627370496.0);
        let v = cx.b.bin(Op::Min, v, top);
        cx.b.cvt(v, Ty::L)
    }
    /// `v` as a counter; anything but a whole number stops the program with a message.
    fn whole_number(&mut self, cx: &mut Cx, v: V) -> V {
        if let Some((l, _)) = Self::whole(cx, v) {
            return l;
        }
        if let Some(k) = cx.b.number(v).filter(|k| k.fract() == 0.0 && k.abs() <= 4503599627370496.0) {
            return cx.b.cl(k as i64);
        }
        let l = cx.b.cvt(v, Ty::L);
        let back = cx.b.cvt(l, Ty::D);
        let bad = cx.b.bin(Op::Ne, back, v);
        self.guard(cx, bad, |me, cx| {
            let w = me.here(cx);
            let f = me.m.runtime("rt_fail_whole");
            cx.b.call_end(f, vec![v, w]);
        });
        l
    }
    /// Could running this change one of the names in `what`? What a procedure was given may be a shared list,
    /// or the same list twice, under another name.
    fn touches(&self, n: &N, what: &N, cx: &Cx) -> bool {
        let given = |x: &N| {
            x.op == "glob#" || x.op == "param#" && cx.vars.get(x.id()).copied().flatten().is_some_and(|v| v.input && is_ref(v.t))
        };
        let shared = within(what, &mut |y| given(y));
        let names = |x: &N| {
            let x = root(x);
            shared && given(x) || matches!(x.op, "param#" | "glob#") && within(what, &mut |y| y.op == x.op && y.id() == x.id())
        };
        within(n, &mut |x| match target(x.op) {
            Some(i) => names(&x.kids[i]),
            None => {
                x.op == "do" && {
                    let f = &self.effects[x.kids[0].id()];
                    f.shared && shared || f.inputs.iter().zip(&x.kids[1..]).any(|(changed, x)| *changed && names(x))
                }
            }
        })
    }
    /// Could running this free or move the item of a list that a loop is looking at?
    fn risky(&self, n: &N, cx: &Cx) -> bool {
        within(n, &mut |x| match target(x.op) {
            Some(i) => self.type_of(root(&x.kids[i]), cx).is_none_or(is_ref),
            None => {
                x.op == "do" && {
                    let f = &self.effects[x.kids[0].id()];
                    f.shared || f.inputs.contains(&true)
                }
            }
        })
    }
    /// The type of something with a name, without making any code.
    fn type_of(&self, n: &N, cx: &Cx) -> Option<T> {
        match n.op {
            "param#" => cx.vars.get(n.id()).copied().flatten().map(|v| v.t),
            "glob#" => self.glob_ty[n.id()],
            "item" => self.type_of(&n.kids[1], cx).map(|t| t >> 4),
            "last" => self.type_of(&n.kids[0], cx).map(|t| t >> 4),
            "entry" => self.type_of(&n.kids[1], cx).map(|t| t >> 8),
            _ => Some(NUM),
        }
    }
    fn lane_loop(&mut self, n: &N, cx: &mut Cx) -> R<()> {
        let k = &n.kids;
        if n.op == "foreach" {
            Self::texts_only_in_scripts(cx)?;
        }
        let mut cells = BTreeSet::new();
        self.changed(n, cx, &mut cells)?;
        let (vars, old, salt) = (cx.vars.len(), cx.mask, cx.salt);
        let mut last = NONE;
        let mut step = cx.b.cf(1.0);
        let mut x = usize::MAX;
        match n.op {
            "repeat" => {
                let v = self.num(&k[0], cx)?;
                last = cx.b.un(Op::Floor, v);
                x = Self::cell(cx, NONE);
                let one_ = cx.b.cf(1.0);
                Self::put(cx, x, one_);
                cells.insert(x);
            }
            "countup" | "countstep" | "countdown" => {
                let a = self.num(&k[1], cx)?;
                last = self.num(&k[2], cx)?;
                if n.op == "countstep" {
                    step = self.num(&k[3], cx)?;
                    // A step of zero or less would never end.
                    let one_ = cx.b.cf(1.0);
                    step = cx.b.bin(Op::Max, step, one_);
                }
                self.declare(cx, one(NUM, a), &k[0].text);
                let Some(Some(Var { home: Home::Cells(c), .. })) = cx.vars.last() else { unreachable!() };
                x = *c;
                cells.insert(x);
            }
            _ => {}
        }
        cx.mask = Self::now(cx);
        let no = cx.b.cm(false);
        let (stopped, skipped) = (Self::cell(cx, no), Self::cell(cx, no));
        Self::put(cx, stopped, no);
        Self::put(cx, skipped, no);
        cells.insert(stopped);
        cx.rounds.push(Round { stops: vec![], nexts: vec![], stopped, skipped, owned: 0 });
        let zero = cx.b.ci(0);
        let (h, p, id) = self.begin_loop(cx, &cells, &[if salt == NONE { zero } else { salt }]);
        cx.salt = p[0];
        let (go, end) = (cx.b.block(), cx.b.block());
        let c = match n.op {
            "while" => self.cond(&k[0], cx)?,
            _ => {
                let i = Self::get(cx, x);
                if n.op == "countdown" {
                    cx.b.bin(Op::Le, last, i)
                } else {
                    cx.b.bin(Op::Le, i, last)
                }
            }
        };
        let m = Self::now(cx);
        let m = cx.b.bin(Op::And, m, c);
        let (bits, z) = (cx.b.bits(m), cx.b.cl(0));
        let any = cx.b.bin(Op::Ne, bits, z);
        cx.b.br(any, go, end);
        let leave = cx.cells.clone();
        cx.b.cur = go;
        cx.b.scope();
        cx.b.meet();
        let around = std::mem::replace(&mut cx.mask, m);
        // A lane whose condition once failed stays out.
        let out = cx.b.un(Op::Not, m);
        let was = Self::get(cx, stopped);
        let s = cx.b.bin(Op::Or, was, out);
        let r = self.act(k.last().unwrap(), cx);
        let more = Self::get(cx, stopped);
        let s = cx.b.bin(Op::Or, more, s);
        Self::put(cx, stopped, s);
        Self::put(cx, skipped, no);
        cx.mask = around;
        cx.b.scope_end();
        r?;
        if x != usize::MAX {
            let i = Self::get(cx, x);
            let i = cx.b.bin(if n.op == "countdown" { Op::Sub } else { Op::Add }, i, step);
            Self::put(cx, x, i);
        }
        let mut a: Vec<V> = cells.iter().map(|c| Self::get(cx, *c)).collect();
        let k1 = cx.b.ci(0x2545f491);
        a.push(cx.b.bin(Op::Add, cx.salt, k1));
        cx.b.jmp(h, a);
        cx.b.loop_end(id);
        cx.b.cur = end;
        cx.b.meet();
        cx.cells = leave;
        cx.rounds.pop();
        cx.vars.truncate(vars);
        cx.mask = old;
        cx.salt = salt;
        Ok(())
    }

    // ------------------------------------------------------------------ calculations and procedures
    fn machine(t: T) -> Vec<Ty> {
        match t {
            NUM => vec![Ty::D],
            VEC => vec![Ty::D; 3],
            _ => vec![Ty::L],
        }
    }
    pub(super) fn call(&mut self, n: &N, cx: &mut Cx) -> R<Val> {
        let f = n.kids[0].id();
        let Some((kind, body, file)) = self.units[f].as_ref().map(|u| (u.kind, u.body.clone(), u.file)) else {
            return e("this calculation is used before it is introduced");
        };
        if kind == UnitKind::Proc {
            return e(say!(
                "\"{}\" does something but has no answer, so it is not a value",
                self.p.names.name(Sym::Func, f, false)
            ));
        }
        if kind == UnitKind::Calc && !Self::lanes(cx) {
            return self.call_unit(f, &n.kids[1..], cx).map(|v| v.unwrap());
        }
        if cx.inlined.contains(&f) && kind == UnitKind::Formula {
            return e("a calculation that uses itself needs steps: write \"to find the … of …:\" and below it the simplest case first (\"if …, the answer is …\")");
        }
        if cx.inlined.contains(&f) {
            return e("a calculation can only use itself in rules without \"for each\"");
        }
        if cx.inlined.len() > 24 {
            return e("calculations are nested too deeply");
        }
        let args = n.kids[1..].iter().map(|a| self.ex(a, cx)).collect::<R<Vec<_>>>()?;
        let mut vars = vec![];
        let names = self.units[f].as_ref().unwrap().inputs.clone();
        for (a, name) in args.into_iter().zip(names) {
            let name = self.call_it(&name);
            let home = if is_ref(a.t) {
                Home::Lent(a.v[0])
            } else {
                let c = cx.base.len();
                for i in 0..Self::parts(a.t) {
                    Self::cell(cx, NONE);
                    Self::put(cx, c + i, a.v[i]);
                }
                Home::Cells(c)
            };
            vars.push(Some(Var { t: a.t, home, input: true, name }));
        }
        let old = (std::mem::replace(&mut cx.vars, vars), std::mem::replace(&mut self.file, file), self.line);
        cx.inlined.push(f);
        let r = if kind == UnitKind::Formula { self.ex(&body, cx) } else { self.inline_calc(&body, cx) };
        cx.inlined.pop();
        cx.vars = old.0;
        self.file = old.1;
        self.line = old.2;
        r
    }
    /// A calculation with steps, for 16 lanes at once: each lane keeps the first answer it reaches.
    fn inline_calc(&mut self, body: &N, cx: &mut Cx) -> R<Val> {
        let (zero, no) = (cx.b.cf(0.0), cx.b.cm(false));
        let now = Self::now(cx);
        let mask = std::mem::replace(&mut cx.mask, now);
        let old =
            (std::mem::take(&mut cx.rounds), cx.ret.take(), cx.ret_cells, cx.answered, std::mem::replace(&mut cx.in_calc, true));
        cx.ret_cells = cx.base.len();
        for _ in 0..3 {
            let c = Self::cell(cx, zero);
            Self::put(cx, c, zero);
        }
        cx.answered = Self::cell(cx, no);
        Self::put(cx, cx.answered, no);
        let r = self.act(body, cx);
        let mut v = Self::read_cells(cx, cx.ret_cells, cx.ret.unwrap_or(NUM));
        let t = cx.ret;
        (cx.rounds, cx.ret, cx.ret_cells, cx.answered, cx.in_calc) = old;
        cx.mask = mask;
        r?;
        if t.is_none() {
            return e("this calculation never gives an answer");
        }
        if t == Some(TRUTH) {
            v.v[0] = cx.b.bin(Op::Ne, v.v[0], zero);
        }
        Ok(v)
    }
    fn perform(&mut self, n: &N, cx: &mut Cx) -> R<()> {
        let f = n.kids[0].id();
        let name = self.p.names.name(Sym::Func, f, false);
        match self.units[f].as_ref().map(|u| u.kind) {
            Some(UnitKind::Proc) => {}
            Some(_) => return e(say!("\"{}\" is a calculation: use its answer in a sentence", name.to_string())),
            None => return e("this procedure is used before it is introduced"),
        }
        Self::only_scripts(cx, "a procedure")?;
        if cx.in_calc && self.effects[f].shared {
            return e(say!("a calculation may not change shared values, but \"{}\" does", name.to_string()));
        }
        self.call_unit(f, &n.kids[1..], cx).map(|_| ())
    }
    fn call_unit(&mut self, f: usize, args: &[N], cx: &mut Cx) -> R<Option<Val>> {
        let keeps = std::mem::take(&mut cx.keeps);
        let fx = self.effects[f].clone();
        let mut given: Vec<V> = vec![];
        let mut types = vec![];
        let mut after: Vec<(V, T)> = vec![];
        for (i, a) in args.iter().enumerate() {
            let named =
                matches!(root(a).op, "param#" | "glob#") && matches!(a.op, "param#" | "glob#" | "item" | "last" | "entry");
            let nested = named && !matches!(a.op, "param#" | "glob#");
            let shared = root(a).op == "glob#"
                || root(a).op == "param#" && cx.vars.get(root(a).id()).copied().flatten().is_some_and(|v| v.input);
            let boxed = named && fx.inputs[i] && self.type_of(a, cx).is_some_and(is_box);
            let mut v = if boxed { one(NUM, NONE) } else { self.ex(a, cx)? };
            if boxed || is_box(v.t) && fx.inputs[i] {
                if !named {
                    // A list made on the spot: the procedure may change it, and then it is gone.
                    let t = cx.b.cl(v.t);
                    v.v[0] = self.rt(cx, "rt_own", vec![v.v[0], t], &[Ty::L]);
                    after.push((v.v[0], v.t));
                } else {
                    let Place::Box(p, t) = self.place_of(a, cx, false)? else { unreachable!() };
                    if nested && fx.shared && shared {
                        return e("this procedure changes shared lists, so it cannot be given a part of one to change");
                    }
                    v = one(t, p);
                }
            } else if is_ref(v.t) && named && shared && (nested || v.t == TEXT) && (fx.shared || fx.inputs.contains(&true)) {
                // What it is given could change under its feet.
                let t = cx.b.cl(v.t);
                v.v[0] = self.rt(cx, "rt_own", vec![v.v[0], t], &[Ty::L]);
                after.push((v.v[0], v.t));
            }
            given.extend(&v.v[..Self::parts(v.t)]);
            types.push(v.t);
        }
        let key = (f, types, cx.at == At::Script);
        self.instance(&key, cx.at)?;
        let (sym, ret, calc) =
            (self.insts[&key].sym, self.insts[&key].ret, self.units[f].as_ref().unwrap().kind == UnitKind::Calc);
        if calc && ret.is_none() {
            return e("this calculation uses itself before any answer is known; give the simplest case first (\"if …: the answer is …\")");
        }
        let tys = ret.map(Self::machine).unwrap_or_default();
        let mut r = cx.b.call(sym, given, &tys, mem::ALL);
        let hands_over = self.hands_over(f, ret);
        if hands_over && !keeps {
            let (t, start, yes) = (cx.b.cl(ret.unwrap()), cx.start, cx.b.cl(1));
            let mine = r[0];
            r = vec![self.rt(cx, "rt_temp", vec![mine, t, start, yes], &[Ty::L])];
            self.rt(cx, "rt_free", vec![mine, t], &[]);
        }
        for (p, t) in after {
            let t = cx.b.cl(t);
            self.rt(cx, "rt_free", vec![p, t], &[]);
        }
        if hands_over && keeps {
            cx.handed = r[0];
        }
        Ok(ret.map(|t| {
            cx.temps |= is_ref(t) && !(hands_over && keeps);
            let mut v = [NONE; 3];
            r.iter().zip(v.iter_mut()).for_each(|(r, v)| *v = *r);
            Val { t, v }
        }))
    }
    /// Compiles a calculation or procedure for one combination of input types.
    fn instance(&mut self, key: &Key, at_: At) -> R<()> {
        if let Some(i) = self.insts.get_mut(key) {
            i.recursive |= i.open;
            return Ok(());
        }
        let (f, types, _) = key;
        let u = self.units[*f].as_ref().unwrap();
        let (body, kind, file, home) = (u.body.clone(), u.kind, u.file, u.line);
        let sym = self.m.code();
        self.insts.insert(key.clone(), Inst { sym, ret: None, open: true, recursive: false });
        let old = (std::mem::replace(&mut self.file, file), std::mem::replace(&mut self.line, home));
        let params: Vec<Ty> = types.iter().flat_map(|t| Self::machine(*t)).collect();
        let name = self.p.names.name(Sym::Func, *f, false);
        let mut cx = self.cx(&name, sym, &params, &[], if at_ == At::Script { At::Script } else { At::Rule });
        cx.in_calc = kind == UnitKind::Calc;
        cx.inst = Some(key.clone());
        let mut p = cx.b.f.params.clone().into_iter();
        for (i, t) in types.iter().enumerate() {
            let mut v = Val { t: *t, v: [NONE; 3] };
            (0..Self::parts(*t)).for_each(|c| v.v[c] = p.next().unwrap());
            let home = match *t & 15 {
                LIST | TABLE => Home::Box(v.v[0]),
                TEXT if !self.effects[*f].inputs[i] => Home::Lent(v.v[0]),
                TEXT => {
                    let ty = cx.b.cl(TEXT);
                    let p = self.rt(&mut cx, "rt_own", vec![v.v[0], ty], &[Ty::L]);
                    self.keep(&mut cx, p, TEXT)
                }
                _ => {
                    let c = cx.base.len();
                    for i in 0..Self::parts(*t) {
                        Self::cell(&mut cx, NONE);
                        Self::put(&mut cx, c + i, v.v[i]);
                    }
                    Home::Cells(c)
                }
            };
            let name = self.units[*f].as_ref().unwrap().inputs[i].clone();
            let name = self.call_it(&name);
            cx.vars.push(Some(Var { t: *t, home, input: true, name }));
        }
        let r = self.act(&body, &mut cx);
        let (line, file) = (self.line, self.file);
        if let Err(m) = r {
            self.insts.remove(key);
            self.trouble.get_or_insert((file, line));
            return Err(m);
        }
        self.line = home;
        if kind == UnitKind::Calc && cx.b.open() {
            if cx.ret.is_none() {
                self.trouble.get_or_insert((file, home));
                return e("this calculation never gives an answer (\"the answer is …\")");
            }
            let w = self.here(&mut cx);
            let f = self.m.runtime("rt_fail_answer");
            cx.b.call_end(f, vec![w]);
        }
        let i = self.insts.get_mut(key).unwrap();
        i.open = false;
        cx.recursive = i.recursive;
        self.finish(cx);
        (self.file, self.line) = old;
        Ok(())
    }
}
