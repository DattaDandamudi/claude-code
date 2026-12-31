//! From sentences to the intermediate form: types, checks of meaning, and code.
//!
//! The same sentences are compiled in two ways. Rules "for each" thing, shapes, colors, light and sound work on
//! 16 things or points at once in single precision; everything else works on one value at a time in double
//! precision.
//!
//! Timing model: every "for each" rule sees other things as they were when the tick began and may change only the
//! thing it runs for. Changes to shared numbers are summed as whole numbers. So rules run in parallel, in any
//! order, on any number of threads, with one possible result.
use crate::ir::{at, mem, ptr, Build, Func, Mem, Op, Ty, B, NONE, V};
use crate::link::{Module, Patch};
use crate::{ops::*, program::*, say, say::Say, syntax::*};
use std::collections::{BTreeMap, BTreeSet, HashMap};

mod acts;
mod game;
mod values;

/// The type of a value, in the runtime's numbering: lists and tables carry their parts in the higher digits.
pub type T = i64;
pub const NUM: T = 1;
pub const VEC: T = 2;
pub const TRUTH: T = 3;
pub const TEXT: T = 4;
const LIST: T = 5;
const TABLE: T = 6;
fn list_of(t: T) -> T {
    LIST | t << 4
}
fn table_of(k: T, v: T) -> T {
    TABLE | k << 4 | v << 8
}
fn is_ref(t: T) -> bool {
    t & 15 >= TEXT
}
fn is_box(t: T) -> bool {
    t & 15 >= LIST
}
pub fn type_name(t: T) -> &'static str {
    match t & 15 {
        NUM => "a number",
        VEC => "three parts (x, y, z)",
        TRUTH => "yes or no",
        TEXT => "a text",
        LIST => match t >> 4 {
            NUM => "a list of numbers",
            VEC => "a list of positions",
            TRUTH => "a list of truths",
            TEXT => "a list of texts",
            _ => "a list of lists",
        },
        _ => "a table",
    }
}
type R<T> = Result<T, Say>;
fn e<T>(s: impl Into<Say>) -> R<T> {
    Err(s.into())
}

/// Where a sentence part runs, which decides what it may use.
#[derive(Clone, Copy, PartialEq, Debug)]
enum At {
    Each(usize),
    /// "every tick" without "for each"
    Rule,
    /// when the program starts, and procedures called from there
    Script,
    /// camera and checks: may look but not change
    View,
    Shape,
    Ground,
    Surface(usize),
    GroundColor,
    Light(usize),
    Sound,
}
#[derive(Clone, Copy, PartialEq, Debug)]
struct Val {
    t: T,
    v: [V; 3],
}
fn one(t: T, v: V) -> Val {
    Val { t, v: [v, NONE, NONE] }
}
#[derive(Clone, Copy, Debug)]
enum Home {
    /// numbers, positions, truths: cells of the current state
    Cells(usize),
    /// a text: the address where its address is kept
    Text(V),
    /// a list or table, which never moves
    Box(V),
    /// a text passed in: may only be read
    Lent(V),
}
#[derive(Clone, Copy, Debug)]
struct Var {
    t: T,
    home: Home,
    input: bool,
    /// place in the list of all names
    name: usize,
}
/// One question about the neighbours; numbers are a property and one of its parts.
#[derive(Clone, Copy, PartialEq)]
enum Found {
    Count,
    Best,
    Sum(usize, usize),
    Nearest(usize, usize),
    Push(usize),
}
struct Query {
    sym: u32,
    me: usize,
    kind: usize,
    radius: f64,
    cols: Vec<Found>,
    out: V,
    /// is the nearest one asked for?
    best: bool,
}
struct Round {
    /// states at "leave the loop" and "go to the next round"
    stops: Vec<(B, Vec<V>)>,
    nexts: Vec<(B, Vec<V>)>,
    /// for lanes: cells saying which lanes did so
    stopped: usize,
    skipped: usize,
    /// how many texts and lists the function owned before the loop
    owned: usize,
}
type Key = (usize, Vec<T>, bool);
/// Everything about the function being built.
struct Cx {
    b: Build,
    at: At,
    /// Current values of everything that can change; joined where paths meet. A cell not yet here has its first
    /// value from `base`.
    cells: Vec<V>,
    base: Vec<V>,
    /// where values needed by all of the code are made: block 0, or the start of a round of 16 things
    entry: B,
    vars: Vec<Option<Var>>,
    /// first cell of each property used, and whether it changes
    props: BTreeMap<usize, (usize, bool)>,
    live: usize,
    mask: V,
    /// numbers of the 16 things, and of the first of them
    id: V,
    lo: V,
    first: V,
    point: Val,
    normal: Option<Val>,
    time: V,
    /// changes with every round of a loop, so that random numbers do too
    salt: V,
    queries: Vec<Query>,
    uniforms: Vec<(N, u32)>,
    /// shared numbers that things add to, and where this chunk's total is
    adds: Vec<(usize, V)>,
    vanishes: bool,
    owned: Vec<(V, T)>,
    rounds: Vec<Round>,
    ret: Option<T>,
    ret_cells: usize,
    answered: usize,
    in_calc: bool,
    recursive: bool,
    inlined: Vec<usize>,
    inst: Option<Key>,
    /// the end of memory for temporary values when the current statement began
    mark: V,
    /// the same when the whole calculation began
    start: V,
    /// did this statement make temporary values, and did any since the loop began?
    temps: bool,
    made: bool,
    /// Whoever asks for the next value will keep it. A calculation that made a list then hands over the list itself:
    /// this one.
    keeps: bool,
    handed: V,
}
struct Inst {
    sym: u32,
    ret: Option<T>,
    open: bool,
    recursive: bool,
}
/// A calculation or procedure as written.
struct Unit {
    inputs: Vec<String>,
    body: N,
    kind: UnitKind,
    file: usize,
    line: usize,
    lib: bool,
}
#[derive(Clone, Copy, PartialEq)]
enum UnitKind {
    Formula,
    Calc,
    Proc,
}
pub struct Lowered {
    pub funcs: Vec<Func>,
    pub module: Module,
    pub warnings: Vec<Say>,
    /// megabytes the program may have
    pub fit: Option<f64>,
}
pub struct Low<'a> {
    p: &'a Program,
    files: &'a [String],
    m: Module,
    funcs: Vec<Func>,
    count: Vec<usize>,
    prop_ty: Vec<Option<T>>,
    glob_ty: Vec<Option<T>>,
    glob_at: Vec<u32>,
    cols: HashMap<(usize, usize, usize), u32>,
    alive: Vec<u32>,
    grids: BTreeMap<usize, (f64, BTreeSet<usize>)>,
    grid_at: HashMap<usize, u32>,
    grid_cols: HashMap<(usize, usize, usize), u32>,
    grid_ids: HashMap<usize, u32>,
    units: Vec<Option<Unit>>,
    effects: Vec<acts::Effects>,
    insts: BTreeMap<Key, Inst>,
    /// averages and the like that pictures need, worked out after every tick
    frame: Vec<(N, u32)>,
    moves: Vec<bool>,
    /// where the mistake just reported is, if not in the current sentence
    trouble: Option<(usize, usize)>,
    site: u32,
    seed: u32,
    line: usize,
    file: usize,
    may_read: bool,
    may_write: bool,
    lang: &'a Lang,
    called: Vec<String>,
    words: [u32; 2],
    ticks: u32,
    empty_text: u32,
    pub warnings: Vec<Say>,
}
/// What each settled number may be: sentence, slot, kind of quantity, least, most, whole numbers only.
type Limit = (&'static str, usize, &'static str, f64, f64, bool);
const LIMITS: &[Limit] = &[
    ("seed", 0, "a number", 0.0, 4294967295.0, true),
    ("city", 0, "a distance", 200.0, 8000.0, false),
    ("city", 1, "a distance", 8.0, 900.0, false),
    ("fog", 0, "a distance", 1.0, 1e6, false),
    ("fogdeep", 0, "a distance", 1.0, 1e5, false),
    ("wet", 0, "a share", 0.0, 1.0, false),
    ("clouds", 0, "a share", 0.0, 1.0, false),
    ("bloom", 0, "a number", 0.0, 10.0, false),
    ("exposure", 0, "a number", 0.01, 100.0, false),
    ("water", 0, "a distance", -1e4, 1e4, false),
    ("fit", 0, "a file size", 0.0, 1e6, false),
    ("frametime", 0, "a short time", 0.0, 1e6, false),
    ("lens", 0, "an angle", 0.01745, 2.9671, false),
    ("count", 0, "a number", 0.0, 1e7, true),
    ("reach", 1, "a distance", 0.001, 1e4, false),
    ("shine", 2, "a distance", 0.01, 1000.0, false),
    ("check", 0, "a time", 0.0, 86400.0, false),
    ("near", 1, "a distance", 0.001, 1e4, false),
    ("countnear", 1, "a distance", 0.001, 1e4, false),
    ("avgnear", 2, "a distance", 0.001, 1e4, false),
    ("nearest", 2, "a distance", 0.001, 1e4, false),
    ("distnear", 1, "a distance", 0.001, 1e4, false),
    ("pushnear", 1, "a distance", 0.001, 1e4, false),
];
fn quantity(op: &str) -> Option<&'static str> {
    Some(match op {
        "m" | "km" | "cm" => "a distance",
        "sec" | "minute" => "a time",
        "ms" => "a short time",
        "deg" => "an angle",
        "kmh" => "a speed",
        "pct" => "a share",
        "mb" => "a file size",
        _ => return None,
    })
}
fn units(n: &N, out: &mut Vec<&'static str>) {
    match quantity(n.op) {
        Some(q) => out.push(q),
        None => n.kids.iter().for_each(|k| units(k, out)),
    }
}
fn limits(n: &N) -> R<()> {
    for (_, i, want, lo, hi, whole) in LIMITS.iter().filter(|l| l.0 == n.op) {
        let k = &n.kids[*i];
        let mut u = vec![];
        units(k, &mut u);
        let v = constant(k).ok_or("this number cannot be worked out: it divides by zero")?;
        if let Some(b) = u.iter().find(|b| *b != want) {
            return e(say!("{} is needed here, not {}", *want, *b));
        }
        if u.is_empty() && matches!(*want, "an angle" | "a file size" | "a short time") {
            let unit = match *want {
                "an angle" => "degrees",
                "a file size" => "megabytes",
                _ => "milliseconds",
            };
            return e(say!("say the unit: {}", unit));
        }
        if *whole && v.fract() != 0.0 {
            return e(say!("a whole number is needed here, not {}", v));
        }
        if !(v >= *lo && v <= *hi) {
            let (s, p) = match *want {
                "an angle" => (180.0 / std::f64::consts::PI, ""),
                "a share" => (100.0, "%"),
                _ => (1.0, ""),
            };
            return e(say!(
                "{}{} is outside what works here: {} to {}{}",
                (v * s * 1000.0).round() / 1000.0,
                p.to_string(),
                (lo * s * 100.0).round() / 100.0,
                (hi * s).round(),
                p.to_string()
            ));
        }
    }
    n.kids.iter().try_for_each(limits)
}
/// The variable at the bottom of "item 2 of item 3 of x".
fn root(n: &N) -> &N {
    match n.op {
        "item" | "entry" => root(&n.kids[1]),
        "last" => root(&n.kids[0]),
        _ => n,
    }
}
/// Does any part of `n` satisfy `f`?
fn within(n: &N, f: &mut impl FnMut(&N) -> bool) -> bool {
    f(n) || n.kids.iter().any(|k| within(k, f))
}

impl<'a> Low<'a> {
    pub fn new(p: &'a Program, files: &'a [String], l: &'a Lang) -> Self {
        let mut m = Module::default();
        let words = ["yes", "no"].map(|w| text_blob(&mut m, l.msgs.get(w).map_or(w, |s| s)));
        let empty_text = text_blob(&mut m, "");
        let ticks = m.runtime("g_ticks");
        let mut prop_ty = vec![None; p.names.count(Sym::Prop)];
        prop_ty[..4].copy_from_slice(&[Some(VEC), Some(VEC), Some(NUM), Some(NUM)]);
        let nk = p.names.count(Sym::Kind);
        Low {
            p,
            files,
            m,
            funcs: vec![],
            count: vec![0; nk],
            prop_ty,
            glob_ty: vec![None; p.names.count(Sym::Glob)],
            glob_at: vec![0; p.names.count(Sym::Glob)],
            cols: HashMap::new(),
            alive: vec![],
            grids: BTreeMap::new(),
            grid_at: HashMap::new(),
            grid_cols: HashMap::new(),
            grid_ids: HashMap::new(),
            units: (0..p.names.count(Sym::Func)).map(|_| None).collect(),
            effects: vec![],
            insts: BTreeMap::new(),
            frame: vec![],
            moves: vec![false; nk],
            trouble: None,
            site: 0,
            seed: 1,
            line: 0,
            file: 0,
            may_read: false,
            may_write: false,
            lang: l,
            called: vec![],
            words,
            ticks,
            empty_text,
            warnings: vec![],
        }
    }

    // ------------------------------------------------------------------ names and places
    fn pname(&self, i: usize) -> String {
        if i < PROPS.len() {
            self.lang.props[PROPS[i]].clone()
        } else {
            self.p.names.name(Sym::Prop, i, false)
        }
    }
    fn kname(&self, i: usize) -> String {
        self.p.names.name(Sym::Kind, i, false)
    }
    fn pty(&self, i: usize) -> R<T> {
        self.prop_ty[i].ok_or_else(|| say!("\"{}\" is used before it is introduced", self.pname(i)))
    }
    fn has(&self, k: usize, p: usize) -> R<()> {
        if self.p.kind_props[k].contains(&p) {
            return Ok(());
        }
        e(say!("a {} has no {}", self.kname(k), self.pname(p)))
    }
    fn parts(t: T) -> usize {
        if t == VEC {
            3
        } else {
            1
        }
    }
    /// Memory of one property of a kind, one column per part.
    fn col(&mut self, k: usize, p: usize, c: usize) -> u32 {
        let n = ((self.count[k] + 15) & !15).max(16) * 4;
        // The three parts of a position lie at equal distances; the runtime relies on it.
        if !self.cols.contains_key(&(k, p, 0)) {
            let parts = self.prop_ty[p].map_or(1, Self::parts);
            let s: Vec<u32> = (0..parts).map(|_| self.m.room(n, 64)).collect();
            s.iter().enumerate().for_each(|(i, s)| _ = self.cols.insert((k, p, i), *s));
        }
        self.cols[&(k, p, c)]
    }
    fn grid_col(&mut self, k: usize, p: usize, c: usize) -> u32 {
        let n = (self.count[k] + 32) * 4;
        *self.grid_cols.entry((k, p, c)).or_insert_with(|| self.m.room(n, 64))
    }
    fn grid(&mut self, k: usize) -> u32 {
        *self.grid_at.entry(k).or_insert_with(|| self.m.room(128, 64))
    }
    fn grid_id(&mut self, k: usize) -> u32 {
        let n = (self.count[k] + 32) * 4;
        *self.grid_ids.entry(k).or_insert_with(|| self.m.room(n, 64))
    }
    fn place(&mut self) -> u32 {
        let s = format!("{}:{}\0", self.files.get(self.file).map_or("", |f| f), self.line);
        self.m.constant(s.as_bytes())
    }
    fn here(&mut self, cx: &mut Cx) -> V {
        let s = self.place();
        cx.b.addr(s, 0)
    }
    /// The words of a part of the program, for messages.
    fn quote(&self, cx: &Cx, n: &N) -> String {
        let scope: Vec<String> = cx.vars.iter().map(|v| v.map_or("?".into(), |v| self.called[v.name].clone())).collect();
        let w = Writer { l: self.lang, names: &self.p.names, parens: false, quoted: false, blocks: false };
        let t = w.any(n, &scope);
        let colon = match &self.lang.code[..] {
            "fr" => " : ",
            "ja" | "zh" => "：",
            _ => ": ",
        };
        colon.to_string() + t.trim_end_matches(['.', '。', '।'])
    }

    // ------------------------------------------------------------------ building functions
    fn cx(&mut self, name: &str, sym: u32, params: &[Ty], ret: &[Ty], at: At) -> Cx {
        let mut b = Build::new(name, sym, params, ret);
        // Block 0 holds what every path needs, added as it turns out to be needed; code begins in block 1.
        let first = b.block();
        b.cur = first;
        let lanes = !matches!(at, At::Rule | At::Script | At::View);
        let mask = if lanes { b.cm(true) } else { NONE };
        let mark = if lanes {
            NONE
        } else {
            let s = self.arena();
            b.outside(0, |b| b.load(Ty::L, at_sym(s)))
        };
        Cx {
            b,
            at,
            cells: vec![],
            base: vec![],
            entry: 0,
            vars: vec![],
            props: BTreeMap::new(),
            live: usize::MAX,
            mask,
            id: NONE,
            lo: NONE,
            first: NONE,
            point: one(VEC, NONE),
            normal: None,
            time: NONE,
            salt: NONE,
            queries: vec![],
            uniforms: vec![],
            adds: vec![],
            vanishes: false,
            owned: vec![],
            rounds: vec![],
            ret: None,
            ret_cells: 0,
            answered: usize::MAX,
            in_calc: false,
            keeps: false,
            handed: NONE,
            recursive: false,
            inlined: vec![],
            inst: None,
            mark,
            start: mark,
            temps: false,
            made: false,
        }
    }
    /// Closes a function: frees what its variables own and fills in block 0.
    fn finish(&mut self, mut cx: Cx) {
        if cx.b.open() {
            self.free_from(&mut cx, 0);
            cx.b.ret(vec![]);
        }
        cx.entry = 0;
        self.enter(&mut cx, |me, cx| {
            if cx.recursive {
                let low = me.m.runtime("g_stack_low");
                let (sp, low) = (cx.b.sp(), cx.b.load(Ty::L, at(low, 0, mem::FIXED)));
                let deep = cx.b.bin(Op::Below, sp, low);
                let bad = cx.b.block();
                cx.b.br(deep, bad, 1);
                cx.b.cur = bad;
                let w = me.here(cx);
                let f = me.m.runtime("rt_fail_deep");
                cx.b.call_end(f, vec![w]);
            } else {
                cx.b.jmp(1, vec![]);
            }
        });
        crate::ir::optimize(&mut cx.b.f);
        self.funcs.push(cx.b.f);
    }
    /// Adds code to the entry, whose values are known everywhere.
    fn enter<X>(&mut self, cx: &mut Cx, f: impl FnOnce(&mut Self, &mut Cx) -> X) -> X {
        let was = cx.b.go_outside(cx.entry);
        let x = f(self, cx);
        cx.b.come_back(was);
        x
    }
    fn rt(&mut self, cx: &mut Cx, name: &str, args: Vec<V>, ret: &[Ty]) -> V {
        let s = self.m.runtime(if name == "rt_empty_own" { "rt_empty" } else { name });
        // What each runtime function can change.
        let writes = match name {
            "rt_equal" | "rt_compare" | "rt_find" | "rt_is_number" | "rt_place" | "rt_has" | "rt_file_exists" | "rt_say_num"
            | "rt_say" | "rt_look" | "rt_sum" | "rt_most" | "rt_count" | "rt_average" | "rt_sin" | "rt_cos" | "rt_exp"
            | "rt_log" | "rt_pow" | "rt_atan2" | "rt_clock" | "rt_more_input" | "rt_write_file" | "rt_parse" | "rt_code" => 0,
            "rt_random" => mem::ARENA,
            "rt_temp" => {
                cx.temps = true;
                mem::ARENA | mem::ITEM
            }
            "rt_noise" | "rt_rough" | "rt_lane_pow" | "rt_lane_atan2" | "rt_ground" | "rt_street" | "rt_lane_item" => mem::STACK,
            "rt_own" | "rt_empty_own" => mem::ARENA,
            "rt_adopt" => mem::ALL,
            "rt_append" => mem::STACK | mem::GLOB | mem::ITEM | mem::HEAD | mem::ARENA,
            "rt_assign" | "rt_refill" | "rt_keep" | "rt_free" | "rt_clear" | "rt_grow" | "rt_reserve" | "rt_insert"
            | "rt_remove" | "rt_drop" | "rt_entry" | "rt_parallel" | "rt_grid" | "rt_integrate" | "rt_fill" => mem::ALL,
            _ => {
                cx.temps = true;
                mem::ARENA
            }
        };
        cx.b.call(s, args, ret, writes)[0]
    }
    fn lanes(cx: &Cx) -> bool {
        cx.mask != NONE
    }
    fn k(cx: &mut Cx, v: f64) -> V {
        if Self::lanes(cx) {
            cx.b.cf(v as f32)
        } else {
            cx.b.cd(v)
        }
    }

    // ------------------------------------------------------------------ joining paths
    /// Continues in a new block reached from `ends`; cells that differ get a value there.
    fn join(&mut self, cx: &mut Cx, mut ends: Vec<(B, Vec<V>)>) {
        let end = cx.b.block();
        let n = ends.iter().map(|x| x.1.len()).max().unwrap_or(0);
        for x in &mut ends {
            let from = x.1.len();
            x.1.extend(&cx.base[from..n]);
        }
        let Some(first) = ends.first().map(|x| x.1.clone()) else {
            cx.b.cur = end;
            cx.b.dead(); // nothing gets here
            return;
        };
        let differ: Vec<usize> = (0..n).filter(|i| ends.iter().any(|x| x.1[*i] != first[*i])).collect();
        cx.cells = first.clone();
        let mut pass = vec![];
        for i in differ {
            // A name that only one path knows is known to none afterwards.
            cx.cells[i] = if ends.iter().any(|x| x.1[i] == NONE) {
                NONE
            } else {
                let t = cx.b.ty(first[i]);
                pass.push(i);
                cx.b.param(end, t)
            };
        }
        for (b, cells) in &ends {
            cx.b.cur = *b;
            cx.b.jmp(end, pass.iter().map(|i| cells[*i]).collect());
        }
        cx.b.cur = end;
        cx.b.meet();
    }
    fn arm(
        &mut self,
        cx: &mut Cx,
        start: B,
        cells: &[V],
        ends: &mut Vec<(B, Vec<V>)>,
        f: impl FnOnce(&mut Self, &mut Cx) -> R<()>,
    ) -> R<()> {
        cx.b.cur = start;
        cx.cells = cells.to_vec();
        cx.b.scope();
        cx.b.meet();
        let r = f(self, cx);
        cx.b.scope_end();
        if cx.b.open() {
            ends.push((cx.b.cur, cx.cells.clone()));
        }
        r
    }
    /// Stops the program with a message if `bad` holds.
    fn guard(&mut self, cx: &mut Cx, bad: V, f: impl FnOnce(&mut Self, &mut Cx)) {
        if cx.b.is_past(bad) {
            return;
        }
        let (stop, go) = (cx.b.block(), cx.b.block());
        cx.b.br(bad, stop, go);
        cx.b.cur = stop;
        f(self, cx);
        cx.b.cur = go;
        cx.b.past(bad);
    }

    // ------------------------------------------------------------------ arithmetic
    fn map(cx: &mut Cx, a: Val, f: impl Fn(&mut Cx, V) -> V) -> Val {
        let mut v = [NONE; 3];
        (0..Self::parts(a.t)).for_each(|i| v[i] = f(cx, a.v[i]));
        Val { t: a.t, v }
    }
    /// Part by part; a single number goes with each part of a triple.
    fn zip(cx: &mut Cx, a: Val, b: Val, f: impl Fn(&mut Cx, V, V) -> V) -> Val {
        let t = if a.t == VEC || b.t == VEC { VEC } else { a.t };
        let mut v = [NONE; 3];
        (0..Self::parts(t))
            .for_each(|i| v[i] = f(cx, if a.t == VEC { a.v[i] } else { a.v[0] }, if b.t == VEC { b.v[i] } else { b.v[0] }));
        Val { t, v }
    }
    fn op2(cx: &mut Cx, op: Op, a: Val, b: Val) -> Val {
        Self::zip(cx, a, b, |cx, x, y| Self::num2(cx, op, x, y))
    }
    /// Whole numbers known to be exact stay whole numbers: places in lists are then found without conversion.
    fn whole(cx: &Cx, v: V) -> Option<(V, f64)> {
        let x = &cx.b.f.vals[v as usize];
        if x.op == Op::Cvt && x.ty == Ty::D && cx.b.ty(x.a[0]) == Ty::L {
            return Some((x.a[0], Self::size(cx, x.a[0], 0)));
        }
        None
    }
    /// An upper bound for the size of a whole number, from how it was made.
    fn size(cx: &Cx, v: V, depth: usize) -> f64 {
        let x = &cx.b.f.vals[v as usize];
        let k = |i: usize| Self::size(cx, x.a[i], depth + 1);
        match x.op {
            _ if depth > 12 => 1e30,
            Op::Const => (x.imm as f64).abs(),
            Op::Add | Op::Sub => k(0) + k(1),
            Op::Mul => k(0) * k(1),
            Op::Shl => k(0) * (1u64 << x.imm.min(62)) as f64,
            Op::Param => 4503599627370496.0, // loop counters are kept below 2^52
            Op::Load => 1e12,                // lengths
            _ => 1e30,
        }
    }
    fn num2(cx: &mut Cx, op: Op, a: V, b: V) -> V {
        if !Self::lanes(cx) && matches!(op, Op::Add | Op::Sub | Op::Mul) {
            let get = |cx: &mut Cx, v: V| match cx.b.number(v) {
                Some(k) if k.fract() == 0.0 && k.abs() < 1e9 => Some((cx.b.cl(k as i64), k.abs())),
                Some(_) => None,
                None => Self::whole(cx, v),
            };
            if Self::whole(cx, a).is_some() || Self::whole(cx, b).is_some() {
                if let (Some((x, m)), Some((y, n))) = (get(cx, a), get(cx, b)) {
                    // Below 2^53 both ways of counting agree in every bit; a product of zero and a negative number would not.
                    let bound = if op == Op::Mul { m * n } else { m + n };
                    let safe = op != Op::Mul || cx.b.number(b).or(cx.b.number(a)).is_some_and(|k| k > 0.0);
                    if bound <= 9007199254740992.0 && safe {
                        let l = cx.b.bin(op, x, y);
                        return cx.b.cvt(l, Ty::D);
                    }
                }
            }
        }
        cx.b.bin(op, a, b)
    }
    fn dot(cx: &mut Cx, a: Val, b: Val) -> V {
        let p = Self::op2(cx, Op::Mul, a, b);
        let s = cx.b.bin(Op::Add, p.v[0], p.v[1]);
        cx.b.bin(Op::Add, s, p.v[2])
    }
    fn sqrt(cx: &mut Cx, a: V) -> V {
        if Self::lanes(cx) {
            let z = cx.b.cf(0.0);
            let a = cx.b.bin(Op::Max, a, z);
            return cx.b.un(Op::Sqrt, a);
        }
        cx.b.un(Op::Sqrt, a)
    }
    fn length(cx: &mut Cx, a: Val) -> V {
        if a.t == NUM {
            return cx.b.un(Op::Abs, a.v[0]);
        }
        let d = Self::dot(cx, a, a);
        Self::sqrt(cx, d)
    }
    fn direction(cx: &mut Cx, a: Val) -> Val {
        let l = Self::length(cx, a);
        let (tiny, one_, zero) = (Self::k(cx, 1e-12), Self::k(cx, 1.0), Self::k(cx, 0.0));
        let some = cx.b.bin(Op::Lt, tiny, l);
        let d = cx.b.bin(Op::Max, l, tiny);
        let r = cx.b.bin(Op::Div, one_, d);
        let r = cx.b.sel(some, r, zero);
        Self::map(cx, a, |cx, x| cx.b.bin(Op::Mul, x, r))
    }
    fn floor(cx: &mut Cx, a: V) -> V {
        if !Self::lanes(cx) && Self::whole(cx, a).is_some() {
            return a;
        }
        cx.b.un(Op::Floor, a)
    }
    fn modulo(cx: &mut Cx, a: V, b: V) -> V {
        let q = cx.b.bin(Op::Div, a, b);
        let q = cx.b.un(Op::Floor, q);
        let m = cx.b.bin(Op::Mul, b, q);
        cx.b.bin(Op::Sub, a, m)
    }
    fn poly(cx: &mut Cx, x: V, c: &[f64]) -> V {
        let mut r = cx.b.cf(c[c.len() - 1] as f32);
        for k in c.iter().rev().skip(1) {
            let k = cx.b.cf(*k as f32);
            let m = cx.b.bin(Op::Mul, x, r);
            r = cx.b.bin(Op::Add, k, m);
        }
        r
    }
    fn mul(cx: &mut Cx, a: V, k: f64) -> V {
        let k = Self::k(cx, k);
        cx.b.bin(Op::Mul, a, k)
    }
    fn add(cx: &mut Cx, a: V, k: f64) -> V {
        let k = Self::k(cx, k);
        cx.b.bin(Op::Add, a, k)
    }
    /// The same polynomials as runtime/base.hpp, so light computed there and shapes computed here agree.
    fn sin(&mut self, cx: &mut Cx, x: V) -> V {
        if !Self::lanes(cx) {
            return self.rt(cx, "rt_sin", vec![x], &[Ty::D]);
        }
        let k = Self::mul(cx, x, 0.318309886183791);
        let k = Self::add(cx, k, 0.5);
        let k = cx.b.un(Op::Floor, k);
        let mut r = x;
        for c in [3.140625, 0.0009670257568359375, 6.277114152908325e-7] {
            let m = Self::mul(cx, k, c);
            r = cx.b.bin(Op::Sub, r, m);
        }
        let s = cx.b.bin(Op::Mul, r, r);
        let p = Self::poly(cx, s, &[-0.166666597127914, 0.00833307858556509, -0.000198106907191686, 2.6083159809786593e-6]);
        let q = cx.b.bin(Op::Mul, r, s);
        let q = cx.b.bin(Op::Mul, q, p);
        let p = cx.b.bin(Op::Add, r, q);
        let odd = cx.b.cvt(k, Ty::I);
        let odd = cx.b.shift(Op::Shl, odd, 31);
        let p = cx.b.bits_as(p, Ty::I);
        let p = cx.b.bin(Op::Xor, p, odd);
        cx.b.bits_as(p, Ty::F)
    }
    fn cos(&mut self, cx: &mut Cx, x: V) -> V {
        if !Self::lanes(cx) {
            return self.rt(cx, "rt_cos", vec![x], &[Ty::D]);
        }
        let x = Self::add(cx, x, 1.5707963267949);
        self.sin(cx, x)
    }
    fn exp2(cx: &mut Cx, x: V) -> V {
        let (lo, hi) = (cx.b.cf(-126.0), cx.b.cf(126.0));
        let x = cx.b.bin(Op::Max, x, lo);
        let x = cx.b.bin(Op::Min, x, hi);
        let f = cx.b.un(Op::Floor, x);
        let r = cx.b.bin(Op::Sub, x, f);
        let p = Self::poly(
            cx,
            r,
            &[
                1.0,
                0.693147180559945,
                0.240226506959101,
                0.0555041086648216,
                0.00961812910762848,
                0.00133335581464284,
                0.000154035303933816,
            ],
        );
        let i = cx.b.cvt(f, Ty::I);
        let k = cx.b.ci(127);
        let i = cx.b.bin(Op::Add, i, k);
        let i = cx.b.shift(Op::Shl, i, 23);
        let s = cx.b.bits_as(i, Ty::F);
        cx.b.bin(Op::Mul, p, s)
    }
    fn log2(cx: &mut Cx, x: V) -> V {
        let tiny = cx.b.cf(1e-37);
        let x = cx.b.bin(Op::Max, x, tiny);
        let b = cx.b.bits_as(x, Ty::I);
        let k = cx.b.ci(0x3f3504f3);
        let i = cx.b.bin(Op::Sub, b, k);
        let i = cx.b.shift(Op::Sar, i, 23);
        let up = cx.b.shift(Op::Shl, i, 23);
        let m = cx.b.bin(Op::Sub, b, up);
        let m = cx.b.bits_as(m, Ty::F);
        let one_ = cx.b.cf(1.0);
        let (n, d) = (cx.b.bin(Op::Sub, m, one_), cx.b.bin(Op::Add, m, one_));
        let t = cx.b.bin(Op::Div, n, d);
        let s = cx.b.bin(Op::Mul, t, t);
        let p = Self::poly(cx, s, &[2.88539008177793, 0.961796693925976, 0.577078016355585, 0.412198583111132, 0.4]);
        let p = cx.b.bin(Op::Mul, t, p);
        let i = cx.b.cvt(i, Ty::F);
        cx.b.bin(Op::Add, i, p)
    }
    /// Passes lanes to a runtime function through memory and reads the answer back.
    fn lane_call(&mut self, cx: &mut Cx, name: &str, args: &[V], out: usize) -> [V; 3] {
        let (a, r) = (cx.b.slot(args.len() * 64), cx.b.slot(out * 64));
        args.iter().enumerate().for_each(|(i, v)| cx.b.store(ptr(a, i as i64 * 64, mem::STACK), *v));
        self.rt(cx, name, vec![a, r], &[]);
        let mut v = [NONE; 3];
        (0..out).for_each(|i| v[i] = cx.b.load(Ty::F, ptr(r, i as i64 * 64, mem::STACK)));
        v
    }
    fn power(&mut self, cx: &mut Cx, a: V, b: V) -> V {
        let kb = if Self::lanes(cx) { None } else { cx.b.number(b) };
        if kb == Some(2.0) {
            return Self::num2(cx, Op::Mul, a, a);
        }
        if !Self::lanes(cx) {
            return self.rt(cx, "rt_pow", vec![a, b], &[Ty::D]);
        }
        let l = Self::log2(cx, a);
        let p = cx.b.bin(Op::Mul, b, l);
        let p = Self::exp2(cx, p);
        let zero = cx.b.cf(0.0);
        let none = cx.b.bin(Op::Le, a, zero);
        cx.b.sel(none, zero, p)
    }
    fn atan2(&mut self, cx: &mut Cx, y: V, x: V) -> V {
        if !Self::lanes(cx) {
            return self.rt(cx, "rt_atan2", vec![y, x], &[Ty::D]);
        }
        let (ax, ay) = (cx.b.un(Op::Abs, x), cx.b.un(Op::Abs, y));
        let (lo, hi) = (cx.b.bin(Op::Min, ax, ay), cx.b.bin(Op::Max, ax, ay));
        let tiny = cx.b.cf(1e-30);
        let hi = cx.b.bin(Op::Max, hi, tiny);
        let a = cx.b.bin(Op::Div, lo, hi);
        let s = cx.b.bin(Op::Mul, a, a);
        let p = Self::poly(
            cx,
            s,
            &[0.99999934, -0.33329856, 0.19946536, -0.13908534, 0.09642004, -0.05590983, 0.02186123, -0.00405406],
        );
        let r = cx.b.bin(Op::Mul, a, p);
        let (half, pi, zero) = (cx.b.cf(1.5707964), cx.b.cf(std::f32::consts::PI), cx.b.cf(0.0));
        let steep = cx.b.bin(Op::Lt, ax, ay);
        let q = cx.b.bin(Op::Sub, half, r);
        let r = cx.b.sel(steep, q, r);
        let back = cx.b.bin(Op::Lt, x, zero);
        let q = cx.b.bin(Op::Sub, pi, r);
        let r = cx.b.sel(back, q, r);
        let below = cx.b.bin(Op::Lt, y, zero);
        let q = cx.b.un(Op::Neg, r);
        cx.b.sel(below, q, r)
    }
    fn mix_bits(cx: &mut Cx, mut h: V) -> V {
        for (s, k) in [(16, 0x7feb352du32), (15, 0x846ca68b), (16, 1)] {
            let t = cx.b.shift(Op::Shr, h, s);
            h = cx.b.bin(Op::Xor, h, t);
            let k = cx.b.ci(k as i32);
            h = cx.b.bin(Op::Mul, h, k);
        }
        h
    }
    /// A random number from 0 to 1 that depends only on the seed, the place in the program, who asks, and the tick.
    fn random(&mut self, cx: &mut Cx, site: u32, who: V, when: V) -> V {
        let k = cx.b.ci(0x9e3779b1u32 as i32);
        let h = cx.b.bin(Op::Mul, who, k);
        let k = cx.b.ci(site.wrapping_mul(0x85ebca77).wrapping_add(self.seed) as i32);
        let h = cx.b.bin(Op::Add, h, k);
        let h = Self::mix_bits(cx, h);
        let k = cx.b.ci(0xc2b2ae3du32 as i32);
        let w = cx.b.bin(Op::Mul, when, k);
        let k = cx.b.ci(0x27d4eb2f);
        let w = cx.b.bin(Op::Add, w, k);
        let h = cx.b.bin(Op::Xor, h, w);
        let h = Self::mix_bits(cx, h);
        let h = cx.b.shift(Op::Shr, h, 8);
        let f = cx.b.cvt(h, Ty::F);
        let k = cx.b.cf(1.0 / 16777216.0);
        cx.b.bin(Op::Mul, f, k)
    }
}
fn at_sym(s: u32) -> Mem {
    at(s, 0, mem::ARENA)
}
/// A text that never changes, in the runtime's layout.
fn text_blob(m: &mut Module, s: &str) -> u32 {
    let mut b = vec![];
    for n in [s.len(), s.chars().count(), 0] {
        b.extend((n as i64).to_le_bytes());
    }
    b.extend(s.as_bytes());
    b.push(0);
    b.resize(b.len().div_ceil(8) * 8, 0);
    m.constant(&b)
}
