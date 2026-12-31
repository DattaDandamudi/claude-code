//! Types, meaning checks, and C++ with explicit 16-wide lanes.
//!
//! Timing model: every "for each" rule sees other things as they were when the tick began and may
//! change only the thing it runs for. Changes to shared numbers are summed as integers. So rules run
//! in parallel, in any order, on any number of threads, with one possible result.
use crate::{ops::*, program::*, syntax::*};
use std::collections::BTreeMap;
use std::fmt::Write as _;

#[derive(Clone, Copy, PartialEq, Debug)]
pub enum Ty { Num, Vec }
#[derive(Clone, Copy, PartialEq, Debug)]
enum At { Each(usize), World, Shape, Ground, Surface(usize), GroundColor, Light(usize), Sound }
struct Query { kind: usize, radius: f64, avg: Vec<usize>, near: Vec<usize>, push: bool }
struct Cx { at: At, point: String, params: Vec<(String, Ty)>, queries: Vec<Query>, uniforms: Vec<String>, used: BTreeMap<usize, bool>, adds: Vec<usize>, depth: usize }
impl Cx { fn new(at: At) -> Cx { Cx { at, point: "p".into(), params: vec![], queries: vec![], uniforms: vec![], used: BTreeMap::new(), adds: vec![], depth: 0 } } }

pub struct Gen<'a> { p: &'a Program, count: Vec<usize>, prop_ty: Vec<Option<Ty>>, glob_ty: Vec<Ty>, funcs: Vec<(Vec<String>, N)>, site: u32, tmp: usize, grids: BTreeMap<usize, (f64, Vec<usize>)>, moves: Vec<bool>, pub warnings: Vec<String>, pub memory: usize }
type R<T> = Result<T, String>;

fn e<T>(s: impl Into<String>) -> R<T> { Err(s.into()) }
fn f(v: f64) -> String { let s = format!("{:?}", v as f32); if s.contains('e') || s.contains('.') { format!("{s}f") } else { format!("{s}.0f") } }

/// What each settled number may be: sentence, slot, kind of quantity, least, most, whole numbers only.
const LIMITS: &[(&str, usize, &str, f64, f64, bool)] = &[("seed", 0, "number", 0.0, 4294967295.0, true), ("city", 0, "distance", 200.0, 8000.0, false), ("city", 1, "distance", 8.0, 900.0, false), ("fog", 0, "distance", 1.0, 1e6, false), ("fogdeep", 0, "distance", 1.0, 1e5, false),
    ("wet", 0, "share", 0.0, 1.0, false), ("clouds", 0, "share", 0.0, 1.0, false), ("bloom", 0, "number", 0.0, 10.0, false), ("exposure", 0, "number", 0.01, 100.0, false), ("water", 0, "distance", -1e4, 1e4, false), ("fit", 0, "file size", 0.0, 1e6, false), ("frametime", 0, "short time", 0.0, 1e6, false), ("lens", 0, "angle", 0.01745, 2.9671, false),
    ("count", 0, "number", 0.0, 1e7, true), ("reach", 1, "distance", 0.001, 1e4, false), ("shine", 2, "distance", 0.01, 1000.0, false), ("check", 0, "time", 0.0, 86400.0, false), ("near", 1, "distance", 0.001, 1e4, false), ("countnear", 1, "distance", 0.001, 1e4, false), ("avgnear", 2, "distance", 0.001, 1e4, false), ("nearest", 2, "distance", 0.001, 1e4, false), ("distnear", 1, "distance", 0.001, 1e4, false), ("pushnear", 1, "distance", 0.001, 1e4, false)];
fn quantity(op: &str) -> Option<&'static str> { Some(match op { "m" | "km" | "cm" => "distance", "sec" | "minute" => "time", "ms" => "short time", "deg" => "angle", "kmh" => "speed", "pct" => "share", "mb" => "file size", _ => return None }) }
fn limits(n: &N) -> R<()> {
    fn units(n: &N, out: &mut Vec<&'static str>) { if let Some(q) = quantity(n.op) { out.push(q); } else { for k in &n.kids { units(k, out); } } }
    for (_, i, want, lo, hi, whole) in LIMITS.iter().filter(|l| l.0 == n.op) {
        let k = &n.kids[*i]; let mut u = vec![]; units(k, &mut u); let v = constant(k).ok_or("this number cannot be worked out: it divides by zero")?; let must = matches!(*want, "angle" | "file size" | "short time");
        if let Some(b) = u.iter().find(|b| *b != want) { let a = |w: &str| if w.starts_with("a") { "an" } else { "a" }; return e(format!("{} {want} is needed here, not {} {b}", a(want), a(b))); } if u.is_empty() && must { return e(format!("say the unit: {}", match *want { "angle" => "degrees", "file size" => "megabytes", _ => "milliseconds" })); }
        if *whole && v.fract() != 0.0 { return e(format!("a whole number is needed here, not {v}")); }
        if !(v >= *lo && v <= *hi) { let s = if *want == "angle" { 180.0 / std::f64::consts::PI } else if *want == "share" { 100.0 } else { 1.0 }; let p = if *want == "share" { " percent" } else { "" }; return e(format!("{}{p} is outside what works here: {} to {}{p}", (v * s * 1000.0).round() / 1000.0, (lo * s * 100.0).round() / 100.0, (hi * s).round())); }
    } for k in &n.kids { limits(k)?; } Ok(())
}

impl<'a> Gen<'a> {
    pub fn new(p: &'a Program) -> Self {
        let np = p.names.count(Sym::Prop); let mut prop_ty = vec![None; np]; prop_ty[0] = Some(Ty::Vec); prop_ty[1] = Some(Ty::Vec); prop_ty[2] = Some(Ty::Num); prop_ty[3] = Some(Ty::Num);
        Gen { p, count: vec![0; p.names.count(Sym::Kind)], prop_ty, glob_ty: vec![], funcs: vec![], site: 0, tmp: 0, grids: BTreeMap::new(), moves: vec![false; p.names.count(Sym::Kind)], warnings: vec![], memory: 0 }
    }
    fn pname(&self, i: usize) -> String { if i < PROPS.len() { PROPS[i].into() } else { self.p.names.name(Sym::Prop, i, false) } }
    fn kname(&self, i: usize) -> String { self.p.names.name(Sym::Kind, i, false) }
    fn pty(&self, i: usize) -> R<Ty> { self.prop_ty[i].ok_or_else(|| format!("\"{}\" is used before it is introduced", self.pname(i))) }
    fn has(&self, k: usize, p: usize) -> R<()> { if self.p.kind_props[k].contains(&p) { Ok(()) } else { e(format!("a {} has no {}", self.kname(k), self.pname(p))) } }
    fn arr(&self, k: usize, p: usize, c: usize) -> String { if self.prop_ty[p] == Some(Ty::Vec) { format!("k{k}_{p}[{c}]") } else { format!("k{k}_{p}[0]") } }
    fn loadp(&self, k: usize, p: usize, at: &str, how: &str) -> R<(String, Ty)> {
        Ok(match self.pty(p)? { Ty::Num => (format!("{how}(k{k}_{p}[0]{at})"), Ty::Num), Ty::Vec => (format!("V3{{{how}(k{k}_{p}[0]{at}), {how}(k{k}_{p}[1]{at}), {how}(k{k}_{p}[2]{at})}}"), Ty::Vec) })
    }
    fn query(&mut self, cx: &mut Cx, k: usize, r: &N) -> R<usize> {
        let At::Each(_) = cx.at else { return e("looking around only works inside \"for each\"") }; let r = constant(r).unwrap(); if r <= 0.0 { return e("a distance must be more than zero"); }
        let g = self.grids.entry(k).or_insert((r, vec![])); g.0 = g.0.max(r);
        if let Some(i) = cx.queries.iter().position(|q| q.kind == k && q.radius == r) { return Ok(i); } cx.queries.push(Query { kind: k, radius: r, avg: vec![], near: vec![], push: false }); Ok(cx.queries.len() - 1)
    }
    fn uniform(&mut self, cx: &mut Cx, code: String, t: Ty) -> (String, Ty) {
        if !matches!(cx.at, At::Each(_)) { return (code, t); } if let Some(i) = cx.uniforms.iter().position(|u| *u == code) { return (format!("u{i}"), t); } cx.uniforms.push(code); (format!("u{}", cx.uniforms.len() - 1), t)
    }
    fn num(&mut self, n: &N, cx: &mut Cx) -> R<String> { let (c, t) = self.ex(n, cx)?; if t == Ty::Num { Ok(c) } else { e(format!("a single number is needed here, but this has three parts (x, y, z){}", self.quote(n))) } }
    fn vec(&mut self, n: &N, cx: &mut Cx) -> R<String> { let (c, t) = self.ex(n, cx)?; if t == Ty::Vec { Ok(c) } else { e(format!("three parts (x, y, z) are needed here, but this is a single number{}", self.quote(n))) } }
    fn quote(&self, n: &N) -> String { format!(": {}", meaning(n).chars().take(80).collect::<String>()) }
    fn pointy(&mut self, n: &N, cx: &mut Cx) -> R<String> { let (c, t) = self.ex(n, cx)?; Ok(if t == Ty::Vec { c } else { format!("V3{{{c}, F(0), F(0)}}") }) }

    fn ex(&mut self, n: &N, cx: &mut Cx) -> R<(String, Ty)> {
        use Ty::*;
        if let Some(v) = constant(n) { return Ok((format!("F({})", f(v)), Num)); }
        let k = &n.kids;
        Ok(match n.op {
            "vec" => (format!("V3{{{}, {}, {}}}", self.num(&k[0], cx)?, self.num(&k[1], cx)?, self.num(&k[2], cx)?), Vec),
            "plus" | "minus" => { let (a, ta) = self.ex(&k[0], cx)?; let (b, tb) = self.ex(&k[1], cx)?; if ta != tb { return e(format!("a single number and a triple (x, y, z) cannot be added or subtracted{}", self.quote(n))); } (format!("({a} {} {b})", if n.op == "plus" { "+" } else { "-" }), ta) }
            "times" | "over" => { let (a, ta) = self.ex(&k[0], cx)?; let (b, tb) = self.ex(&k[1], cx)?; (format!("({a} {} {b})", if n.op == "times" { "*" } else { "/" }), if ta == Vec || tb == Vec { Vec } else { Num }) }
            "mod" => { let (a, ta) = self.ex(&k[0], cx)?; let (b, tb) = self.ex(&k[1], cx)?; if ta == Num && tb == Vec { return e("the right side of \"modulo\" must be a single number here"); } (format!("vmod({a}, {b})"), ta) }
            "power" => (format!("vpow({}, {})", self.num(&k[0], cx)?, self.num(&k[1], cx)?), Num),
            "neg" => { let (a, t) = self.ex(&k[0], cx)?; (format!("(-{a})"), t) }
            "join" | "cut" | "common" => { let a = self.num(&k[0], cx)?; let b = self.num(&k[1], cx)?; (match n.op { "join" => format!("vmin({a}, {b})"), "cut" => format!("vmax({a}, -{b})"), _ => format!("vmax({a}, {b})") }, Num) }
            "moved" => { let v = self.vec(&k[1], cx)?; self.tmp += 1; let q = format!("p{}", self.tmp); let old = std::mem::replace(&mut cx.point, q.clone()); let a = self.num(&k[0], cx); cx.point = old.clone(); (format!("({{ V3 {q} = {old} - {v}; {}; }})", a?), Num) }
            "ball" | "box" | "cylinder" => { if cx.at != At::Shape { return e("shapes can only be used in \"the shape of …\""); } let p = cx.point.clone();
                (match n.op { "ball" => format!("(len({p}) - {})", self.num(&k[0], cx)?), "box" => { let (a, t) = self.ex(&k[0], cx)?; format!("sd_box({p}, {})", if t == Vec { a } else { format!("v3s({a})") }) } _ => format!("sd_cylinder({p}, {}, {})", self.num(&k[0], cx)?, self.num(&k[1], cx)?) }, Num) }
            "blend" => (format!("sd_blend({}, {}, {})", self.num(&k[0], cx)?, self.num(&k[1], cx)?, self.num(&k[2], cx)?), Num),
            "its" => { let p = k[0].id(); match cx.at {
                At::Each(kd) => { self.has(kd, p)?; let t = self.pty(p)?; cx.used.entry(p).or_insert(false); (format!("v{p}"), t) }
                At::Surface(kd) => { self.has(kd, p)?; self.loadp(kd, p, "", "at_ent")? } At::Light(kd) => { self.has(kd, p)?; self.loadp(kd, p, " + i", "load")? }
                _ => return e("\"its\" needs a thing: use it inside \"for each\" or in the look of a thing") } }
            "facing" => { let At::Each(_) = cx.at else { return e("\"its direction\" only works inside \"for each\"") }; cx.used.entry(2).or_insert(false); ("facing(v2)".into(), Vec) }
            "number" => (match cx.at { At::Each(_) => "tof(id)", At::Surface(_) => "tof(s.ent)", At::Light(_) => "tof(iota() + i)", _ => return e("\"its number\" needs a thing") }.into(), Num),
            "time" => (if cx.at == At::Sound { "t".into() } else { "F(g_time)".into() }, Num),
            "point" => match cx.at { At::Shape | At::Ground | At::GroundColor | At::Surface(_) => (cx.point.clone(), Vec), _ => return e("\"the point\" only works in shapes, colors and the ground") },
            "normal" => match cx.at { At::Surface(_) => ("s.n".into(), Vec), At::GroundColor => ("n".into(), Vec), _ => return e("\"the surface direction\" only works in colors") },
            "countnear" => { let q = self.query(cx, k[0].id(), &k[1])?; (format!("q{q}.cnt"), Num) }
            "distnear" => { let q = self.query(cx, k[0].id(), &k[1])?; (format!("vsqrt(q{q}.best)"), Num) }
            "pushnear" => { let q = self.query(cx, k[0].id(), &k[1])?; cx.queries[q].push = true; (format!("q{q}.push"), Vec) }
            "avgnear" | "nearest" => { let (p, kd) = (k[0].id(), k[1].id()); self.has(kd, p)?; let t = self.pty(p)?; let q = self.query(cx, kd, &k[2])?; let a = n.op == "avgnear"; let l = if a { &mut cx.queries[q].avg } else { &mut cx.queries[q].near }; if !l.contains(&p) { l.push(p); }
                let g = self.grids.get_mut(&kd).unwrap(); if !g.1.contains(&p) { g.1.push(p); } let At::Each(me) = cx.at else { unreachable!() }; let own = if self.p.kind_props[me].contains(&p) { cx.used.entry(p).or_insert(false); format!("s{p}") } else if t == Vec { "v3s(F(0))".into() } else { "F(0)".into() };
                (if a { format!("sel(q{q}.cnt > 0, q{q}.a{p} / vmax(q{q}.cnt, F(1)), {own})") } else { format!("sel(q{q}.cnt > 0, q{q}.n{p}, {own})") }, t) }
            "avgall" | "sumall" => { let (p, kd) = (k[0].id(), k[1].id()); self.has(kd, p)?; let t = self.pty(p)?; let g = |c: usize| format!("F(all_{}(k{kd}_{p}[{c}], k{kd}_alive, {}))", if n.op == "avgall" { "avg" } else { "sum" }, self.count[kd]); let c = if t == Vec { format!("V3{{{}, {}, {}}}", g(0), g(1), g(2)) } else { g(0) }; self.uniform(cx, c, t) }
            "countall" => { let kd = k[0].id(); let c = format!("F(all_count(k{kd}_alive, {}))", self.count[kd]); self.uniform(cx, c, Num) }
            "first" => { let (p, kd) = (k[0].id(), k[1].id()); self.has(kd, p)?; if self.count[kd] == 0 { return e(format!("there are no {}", self.p.names.name(Sym::Kind, kd, true))); } let (c, t) = self.loadp(kd, p, "[0]", "F")?; self.uniform(cx, c, t) }
            "groundat" => (format!("ground_height({})", self.vec(&k[0], cx)?), Num),
            "street" => { let h = if let At::Each(_) = cx.at { cx.used.entry(2).or_insert(false); "v2" } else { "F(0)" }; (format!("street_near({}, {h})", self.vec(&k[0], cx)?), Vec) }
            "x" | "y" | "z" => (format!("({}).{}", self.vec(&k[0], cx)?, n.op), Num),
            "sin" | "cos" | "abs" | "sqrt" | "floor" => { let (a, t) = self.ex(&k[0], cx)?; (format!("v{}({a})", n.op), t) }
            "frac" => { let (a, t) = self.ex(&k[0], cx)?; (format!("fract({a})"), t) }
            "len" => { let (a, _) = self.ex(&k[0], cx)?; (format!("len({a})"), Num) } "dir" => (format!("norm({})", self.vec(&k[0], cx)?), Vec), "angle" => (format!("angle_of({})", self.vec(&k[0], cx)?), Num),
            "min" | "max" => { let (a, ta) = self.ex(&k[0], cx)?; let (b, tb) = self.ex(&k[1], cx)?; if ta != tb { return e("both sides must be the same kind of value"); } (format!("v{}({a}, {b})", n.op), ta) }
            "dist" => { let (a, ta) = self.ex(&k[0], cx)?; let (b, tb) = self.ex(&k[1], cx)?; if ta != tb { return e("a distance needs two positions"); } (format!("len({a} - {b})"), Num) }
            "mix" => { let (a, ta) = self.ex(&k[0], cx)?; let (b, tb) = self.ex(&k[1], cx)?; if ta != tb { return e("both ends of a blend must be the same kind of value"); } (format!("lerp({a}, {b}, {})", self.num(&k[2], cx)?), ta) }
            "choose" => { let c = self.cond(&k[0], cx)?; let (a, ta) = self.ex(&k[1], cx)?; let (b, tb) = self.ex(&k[2], cx)?; if ta != tb { return e("both choices must be the same kind of value"); } (format!("sel({c}, {a}, {b})"), ta) }
            "noise" => (format!("noise({})", self.pointy(&k[0], cx)?), Num), "rough_noise" => (format!("fbm({})", self.pointy(&k[0], cx)?), Num),
            "random" => { self.site += 1; let s = self.site; let (a, b) = (self.num(&k[0], cx)?, self.num(&k[1], cx)?); let who = match cx.at { At::Each(_) => "id, g_ticks", At::Surface(_) => "s.ent, 0", At::Light(_) => "iota() + i, 0", At::World => "I(0), g_ticks", _ => "I(0), 0" }; (format!("lerp({a}, {b}, rnd({s}u, {who}))"), Num) }
            "param#" => { let (c, t) = cx.params[n.id()].clone(); (c, t) }
            "glob#" => { let g = n.id(); if g >= self.glob_ty.len() { return e("this number is used before it is introduced"); } (format!("F(g_globals[{g}])"), Num) }
            "call1" | "call2" => { let fi = k[0].id(); 
                if fi >= self.funcs.len() { return e("this calculation is used before it is introduced"); } if cx.depth > 24 { return e("calculations are nested too deeply"); }
                let mut ps = vec![]; let mut pre = String::new(); for a in &k[1..] { let (c, t) = self.ex(a, cx)?; self.tmp += 1; let v = format!("a{}", self.tmp); let _ = write!(pre, "{} {v} = {c}; ", if t == Vec { "V3" } else { "vf" }); ps.push((v, t)); }
                let body = self.funcs[fi].1.clone(); let old = std::mem::replace(&mut cx.params, ps); cx.depth += 1; let r = self.ex(&body, cx); cx.depth -= 1; cx.params = old; let (c, t) = r?; (format!("({{ {pre}{c}; }})"), t) }
            o => return e(format!("\"{o}\" cannot be used as a value")),
        })
    }
    fn cond(&mut self, n: &N, cx: &mut Cx) -> R<String> {
        let k = &n.kids; Ok(match n.op {
            "gt" | "lt" | "ge" | "le" => format!("({} {} {})", self.num(&k[0], cx)?, match n.op { "gt" => ">", "lt" => "<", "ge" => ">=", _ => "<=" }, self.num(&k[1], cx)?),
            "between" => { let a = self.num(&k[0], cx)?; format!("(({a} >= {}) & ({a} <= {}))", self.num(&k[1], cx)?, self.num(&k[2], cx)?) }
            "near" => { let q = self.query(cx, k[0].id(), &k[1])?; format!("(q{q}.cnt > 0)") }
            "key" => { let c = k[0].text.to_lowercase(); let code = match c.as_str() { "space" | " " => 32, "up" => 1, "down" => 2, "left" => 3, "right" => 4, s if s.len() == 1 => s.as_bytes()[0], _ => return e(format!("unknown key \"{c}\"")) }; format!("(F((float)g_keys[{code}]) > 0)") }
            "not" => format!("(~{})", self.cond(&k[0], cx)?), "and" => format!("({} & {})", self.cond(&k[0], cx)?, self.cond(&k[1], cx)?), "or" => format!("({} | {})", self.cond(&k[0], cx)?, self.cond(&k[1], cx)?),
            o => return e(format!("\"{o}\" is not a condition")),
        })
    }
    fn act(&mut self, n: &N, cx: &mut Cx, mask: &str, out: &mut String) -> R<()> {
        let k = &n.kids; let me = if let At::Each(kd) = cx.at { Some(kd) } else { None }; let m = if me.is_some() { format!("({mask} & live)") } else { mask.to_string() };
        match n.op {
            "seq" => for x in k { self.act(x, cx, mask, out)?; },
            "if" | "ifelse" => { let c = self.cond(&k[0], cx)?; self.tmp += 1; let v = format!("m{}", self.tmp); let _ = writeln!(out, "  vi {v} = {mask} & {c};"); if k.len() > 2 { let _ = writeln!(out, "  vi {v}e = {mask} & ~{v};"); } self.act(&k[1], cx, &v, out)?; if k.len() > 2 { self.act(&k[2], cx, &format!("{v}e"), out)?; } }
            "set" | "add" | "addps" | "move" => { let Some(kd) = me else { return e("\"its\" needs a thing: write this inside \"for each\"") }; let (p, v) = if n.op == "move" { (0, &k[0]) } else { (k[0].id(), &k[1]) }; self.has(kd, p)?;
                let t = self.pty(p)?; let c = if t == Ty::Vec { self.vec(v, cx)? } else { self.num(v, cx)? }; cx.used.insert(p, true); if p == 1 { self.moves[kd] = true; }
                let c = match n.op { "set" => c, "add" => format!("v{p} + {c}"), _ => format!("v{p} + {c} * F(TICK)") }; let _ = writeln!(out, "  v{p} = sel({m}, {c}, v{p});"); }
            "vanish" | "appear" => { if me.is_none() { return e("only a thing can appear or disappear"); } let _ = writeln!(out, "{}", if n.op == "vanish" { format!("  live = live & ~{m}; ALIVE = true;") } else { format!("  live = live | {mask}; ALIVE = true;") }); }
            "gset" => { if me.is_some() { return e("many things would write this shared number at once, and only one could win; use \"increases by\", or change it in a rule without \"for each\""); } let g = k[0].id(); let c = self.num(&k[1], cx)?; let _ = writeln!(out, "  g_globals[{g}] = sel({mask}, {c}, F(g_globals[{g}]))[0];"); }
            "gadd" => { let g = k[0].id(); let c = self.num(&k[1], cx)?; if me.is_some() { if !cx.adds.contains(&g) { cx.adds.push(g); } let _ = writeln!(out, "  add_fixed(acc{g}, sel({m}, {c}, F(0)));"); } else { let _ = writeln!(out, "  g_globals[{g}] = sel({mask}, F(g_globals[{g}]) + {c}, F(g_globals[{g}]))[0];"); } }
            o => return e(format!("\"{o}\" is not an action")),
        } Ok(())
    }
    /// One rule for all things of a kind: a function over 16 things at a time.
    fn each(&mut self, kd: usize, body: &N, name: &str, out: &mut String) -> R<()> {
        let mut cx = Cx::new(At::Each(kd)); let mut b = String::new(); self.act(body, &mut cx, "all", &mut b)?; let n = self.count[kd]; let alive = b.contains("ALIVE = true;"); let b = b.replace(" ALIVE = true;", "");
        for (i, q) in cx.queries.iter().enumerate() { self.scan(name, i, q, kd, out); }
        if !cx.queries.is_empty() { cx.used.entry(0).or_insert(false); }
        let us: Vec<String> = cx.uniforms.iter().map(|c| if c.starts_with("V3") { "V3".into() } else { let _ = c; "vf".to_string() }).collect();
        let args: String = us.iter().enumerate().map(|(i, t)| format!(", {t} u{i}")).collect(); let accs: String = cx.adds.iter().map(|g| format!(", i64& acc{g}")).collect();
        let _ = writeln!(out, "UT_INLINE void {name}_16(int lo{args}{accs}) {{\n  vi id = iota() + lo, all = I(-1), live = load(k{kd}_alive + lo) > 0; (void)id; (void)all;");
        for (p, _) in &cx.used { let (c, t) = self.loadp(kd, *p, " + lo", "load")?; let _ = writeln!(out, "  {} v{p} = {c}; const auto s{p} = v{p}; (void)s{p};", if t == Ty::Vec { "V3" } else { "vf" }); }
        for i in 0..cx.queries.len() { let _ = writeln!(out, "  {name}_q{i} q{i}; {name}_scan{i}(s0, id, bits(live), q{i});"); }
        out.push_str(&b);
        for (p, w) in &cx.used { if !*w { continue; } if self.prop_ty[*p] == Some(Ty::Vec) { for (c, x) in ["x", "y", "z"].iter().enumerate() { let _ = writeln!(out, "  store({} + lo, v{p}.{x});", self.arr(kd, *p, c)); } } else { let _ = writeln!(out, "  store({} + lo, v{p});", self.arr(kd, *p, 0)); } }
        if alive { let _ = writeln!(out, "  store(k{kd}_alive + lo, sel(live & (id < {n}), F(1), F(0)));"); }
        let _ = writeln!(out, "}}\nstatic void {name}() {{");
        for (i, c) in cx.uniforms.iter().enumerate() { let _ = writeln!(out, "  {} u{i} = {c};", us[i]); } for g in &cx.adds { let _ = writeln!(out, "  i64 tot{g} = 0;"); }
        let pass: String = (0..us.len()).map(|i| format!(", u{i}")).collect::<String>() + &cx.adds.iter().map(|g| format!(", acc{g}")).collect::<String>(); let grain = if cx.queries.is_empty() { 4096 } else { 512 };
        let _ = writeln!(out, "  parallel(({n} + {}) / {grain}, [&](int c) {{", grain - 1); for g in &cx.adds { let _ = writeln!(out, "    i64 acc{g} = 0;"); }
        let _ = writeln!(out, "    for (int lo = c * {grain}; lo < mn((c + 1) * {grain}, {n}); lo += 16) {name}_16(lo{pass});"); for g in &cx.adds { let _ = writeln!(out, "    __atomic_fetch_add(&tot{g}, acc{g}, __ATOMIC_RELAXED);"); }
        let _ = writeln!(out, "  }});"); for g in &cx.adds { let _ = writeln!(out, "  g_globals[{g}] += from_fixed(tot{g});"); } let _ = writeln!(out, "}}"); Ok(())
    }
    /// One pass over the neighbours collects everything a rule asked about them.
    fn scan(&self, name: &str, i: usize, q: &Query, me: usize, out: &mut String) {
        let kd = q.kind; let mut st = String::new(); let mut init = String::new(); let mut body = String::new(); let mut fin = String::new(); let g = format!("g{kd}");
        let col = |p: usize, c: usize| format!("load({g}_{p}[{c}] + j)");
        for p in &q.avg { let vecp = self.prop_ty[*p] == Some(Ty::Vec); let _ = write!(st, "{} a{p}; ", if vecp { "V3" } else { "vf" }); for (c, x) in (if vecp { vec!["x", "y", "z"] } else { vec![""] }).iter().enumerate() { let _ = write!(init, "vf a{p}{x} = F(0); "); let _ = write!(body, "a{p}{x} += sel(m, {}, F(0)); ", col(*p, c)); let d = if vecp { format!("o.a{p}.{x}") } else { format!("o.a{p}") }; let _ = write!(fin, "{d}[l] = hsum(a{p}{x}); "); } }
        for p in &q.near { let vecp = self.prop_ty[*p] == Some(Ty::Vec); let _ = write!(st, "{} n{p}; ", if vecp { "V3" } else { "vf" }); for (c, x) in (if vecp { vec!["x", "y", "z"] } else { vec![""] }).iter().enumerate() { let d = if vecp { format!("o.n{p}.{x}") } else { format!("o.n{p}") }; let _ = write!(fin, "{d}[l] = bi >= 0 ? {g}_{p}[{c}][bi] : 0; "); } }
        if q.push { st += "V3 push; "; init += "vf ux = F(0), uy = F(0), uz = F(0); "; body += "vf w = sel(m, 1 / vmax(d2, F(1e-4f)), F(0)); ux -= dx * w; uy -= dy * w; uz -= dz * w; "; fin += "o.push.x[l] = hsum(ux); o.push.y[l] = hsum(uy); o.push.z[l] = hsum(uz); "; }
        let selfcheck = if me == kd { format!("m &= loadi({g}_id + j) != id[l]; ") } else { String::new() }; let r = f(q.radius);
        let _ = writeln!(out, "struct {name}_q{i} {{ vf cnt, best; {st}}};\nstatic void {name}_scan{i}(V3 s0, vi id, u32 act, {name}_q{i}& o) {{\n  memset(&o, 0, sizeof o); o.best = F({r} * {r}); (void)id;\n  while (act) {{ int l = __builtin_ctz(act); act &= act - 1; float x = s0.x[l], y = s0.y[l], z = s0.z[l]; vf cnt = F(0), best = F({r} * {r}); vi bidx = I(-1); {init}\n    int x0 = {g}.cx(x - {r}), x1 = {g}.cx(x + {r}), z0 = {g}.cz(z - {r}), z1 = {g}.cz(z + {r});\n    for (int c = z0; c <= z1; c++) {{ int a = {g}.start[c * {g}.nx + x0], b = {g}.start[c * {g}.nx + x1 + 1];\n      for (int j = a; j < b; j += 16) {{ vf dx = load({g}_0[0] + j) - x, dy = load({g}_0[1] + j) - y, dz = load({g}_0[2] + j) - z; vf d2 = dx * dx + dy * dy + dz * dz; vi m = (iota() + j < b) & (d2 <= F({r} * {r})); {selfcheck}\n        cnt += sel(m, F(1), F(0)); vi nb = m & (d2 < best); best = sel(nb, d2, best); bidx = seli(nb, iota() + j, bidx); {body}}} }}\n    int bi = -1; float bd = {r} * {r} * 1.0001f; for (int k = 0; k < 16; k++) if (bidx[k] >= 0 && best[k] < bd) {{ bd = best[k]; bi = bidx[k]; }}\n    (void)bi; o.cnt[l] = hsum(cnt); o.best[l] = bi >= 0 ? bd : {r} * {r}; {fin}}}\n}}");
    }

    pub fn run(&mut self) -> Result<String, Vec<(usize, String)>> {
        let p = self.p; let mut errs = vec![]; let nk = p.names.count(Sym::Kind); let ng = p.names.count(Sym::Glob);
        let mut c: BTreeMap<&str, String> = [("title", "\"\"".to_string()), ("seed", "1".into()), ("clock", "14.0f".into()), ("bloom", "1.0f".into()), ("exposure", "1.0f".into()), ("lens", f(1.05)), ("city", "0, 0".into())].into_iter().collect(); for k in ["fog", "fogdeep", "wet", "clouds", "fit", "frametime"] { c.insert(k, "0.0f".into()); }
        let (mut fns, mut start, mut tick, mut surf, mut light, mut shape, mut checks, mut world) = (String::new(), String::new(), String::new(), vec![String::new(); nk], vec![String::new(); nk], vec![None; nk], vec![], String::new());
        let (mut ground, mut gcol, mut sound, mut cam, mut water) = (None, None, None, None, None); let mut reach = vec![0.0f64; nk]; let mut range = vec![0.0f64; nk]; let mut nr = 0;
        for s in &p.sents { if s.n.op == "count" { let k = s.n.kids[1].id(); self.count[k] += constant(&s.n.kids[0]).unwrap_or(0.0).clamp(0.0, 1e7) as usize; } }
        let mut rules: Vec<(usize, String)> = vec![];
        for (si, s) in p.sents.iter().enumerate() {
            let n = &s.n; let k = &n.kids; let mut one = |me: &mut Self| -> R<()> {
                limits(n)?;
                match n.op {
                    "title" => { c.insert("title", format!("\"{}\"", k[0].text.replace('\\', "\\\\").replace('\n', " "))); } "seed" => { c.insert("seed", format!("{}u", constant(&k[0]).unwrap() as u32)); } "clock" => { c.insert("clock", f(k[0].num)); }
                    "city" => { c.insert("city", format!("{}, {}", f(constant(&k[0]).unwrap()), f(constant(&k[1]).unwrap()))); }
                    "fog" | "fogdeep" | "wet" | "bloom" | "exposure" | "clouds" | "fit" | "frametime" | "lens" => { c.insert(n.op, f(constant(&k[0]).unwrap())); } "water" => water = Some(f(constant(&k[0]).unwrap())),
                    "kind" | "count" => {}
                    "prop" => { let (kd, pr) = (k[0].id(), k[1].id()); let mut cx = Cx::new(At::Each(kd)); let t = me.ex(&k[2], &mut cx)?.1; if let Some(o) = me.prop_ty[pr] { if o != t { return e(format!("\"{}\" was a different kind of value before", me.pname(pr))); } } me.prop_ty[pr] = Some(t);
                        nr += 1; let nm = format!("init{nr}"); let a = Node::new("set", vec![k[1].clone(), k[2].clone()]); let mut o = String::new(); me.site = 1000 + si as u32 * 64; me.each(kd, &a, &nm, &mut o)?; fns += &o; start += &format!("  {nm}();\n"); }
                    "global" => { let mut cx = Cx::new(At::World); let v = me.num(&k[1], &mut cx)?; me.glob_ty.push(Ty::Num); start += &format!("  g_globals[{}] = {v}[0];\n", k[0].id()); }
                    "func1" | "func2" => { let ps = k[1..k.len() - 1].iter().map(|x| x.text.clone()).collect(); me.funcs.push((ps, k[k.len() - 1].clone())); }
                    "reach" => reach[k[0].id()] = constant(&k[1]).unwrap(), "shape" => { let mut cx = Cx::new(At::Shape); let v = me.num(&k[1], &mut cx)?; shape[k[0].id()] = Some(v); }
                    "color" | "glow" | "rough" | "metal" => { let kd = k[0].id(); let mut cx = Cx::new(At::Surface(kd)); cx.point = "s.p".into(); let (v, t) = me.ex(&k[1], &mut cx)?; let v = match (n.op, t) { ("color" | "glow", Ty::Num) => format!("v3s({v})"), ("rough" | "metal", Ty::Vec) => return e("this must be a single number"), _ => v };
                        surf[kd] += &format!("    s.{} = {v};\n", match n.op { "color" => "albedo", "glow" => "emit", "rough" => "rough", _ => "metal" }); }
                    "shine" => { let kd = k[0].id(); let mut cx = Cx::new(At::Light(kd)); light[kd] = me.vec(&k[1], &mut cx)?; range[kd] = constant(&k[2]).unwrap(); }
                    "ground" => { let mut cx = Cx::new(At::Ground); ground = Some(me.num(&k[0], &mut cx)?); } "groundcolor" => { let mut cx = Cx::new(At::GroundColor); gcol = Some(me.vec(&k[0], &mut cx)?); }
                    "camera" => { let mut cx = Cx::new(At::World); let a = me.vec(&k[0], &mut cx)?; let b = me.vec(&k[1], &mut cx)?; cam = Some((a, b)); } "sound" => { let mut cx = Cx::new(At::Sound); sound = Some(me.num(&k[0], &mut cx)?); }
                    "start" | "each" => { nr += 1; let nm = format!("rule{nr}"); let mut o = String::new(); me.site = 1000 + si as u32 * 64; me.each(k[0].id(), &k[1], &nm, &mut o)?; fns += &format!("// line {}\n{o}", s.line); if n.op == "start" { start += &format!("  {nm}();\n"); } else { rules.push((k[0].id(), nm)); } }
                    "tick" => { nr += 1; let nm = format!("rule{nr}"); let mut cx = Cx::new(At::World); let mut b = String::new(); me.site = 1000 + si as u32 * 64; me.act(&k[0], &mut cx, "all", &mut b)?; world += &format!("static void {nm}() {{\n  vi all = I(-1); (void)all;\n{b}}}\n"); rules.push((usize::MAX, nm)); }
                    "check" | "always" => { let mut cx = Cx::new(At::World); let cnd = me.cond(&k[k.len() - 1], &mut cx)?; checks.push((if n.op == "check" { constant(&k[0]).unwrap() } else { -1.0 }, cnd, si)); }
                    o => return e(format!("internal: {o}")),
                } Ok(()) };
            if let Err(m) = one(self) { errs.push((si, m)); }
        }
        if !errs.is_empty() { return Err(errs); }
        // Omissions are the most common mistake in natural-language programs, so look for them.
        for k in 0..nk { let many = p.names.name(Sym::Kind, k, true); if self.count[k] == 0 { self.warnings.push(format!("there are no {many}: no sentence says how many exist")); } if shape[k].is_none() && light[k].is_empty() { self.warnings.push(format!("{many} are invisible: they have no shape and do not shine")); }
            if shape[k].is_some() && reach[k] == 0.0 { self.warnings.push(format!("no sentence says how big a {} can be; assuming 5 meters", self.kname(k))); reach[k] = 5.0; } }
        if cam.is_none() { self.warnings.push("no camera: using a default view".into()); }
        for r in &rules { tick += &format!("  {}();\n", r.1); }

        let mut o = String::from("// Generated by utter. Do not edit.\n#include \"game.hpp\"\n#include \"lib.hpp\"\n\n");
        for k in 0..nk { let n = (self.count[k] + 15) & !15; for pr in &p.kind_props[k] { let d = if self.prop_ty[*pr] == Some(Ty::Vec) { 3 } else { 1 }; let _ = writeln!(o, "alignas(64) static float k{k}_{pr}[{d}][{}];", n.max(16)); self.memory += d * n.max(16) * 4; } let _ = writeln!(o, "alignas(64) static float k{k}_alive[{}];", n.max(16)); self.memory += n.max(16) * 4; }
        for (k, (r, ps)) in &mut self.grids { if !ps.contains(&0) { ps.push(0); } let n = self.count[*k] + 32; for pr in ps.iter() { let d = if self.prop_ty[*pr] == Some(Ty::Vec) { 3 } else { 1 }; let _ = writeln!(o, "alignas(64) static float g{k}_{pr}[{d}][{n}];"); self.memory += d * n * 4; }
            let _ = writeln!(o, "alignas(64) static int g{k}_id[{n}]; static Grid g{k};"); let cols: String = ps.iter().flat_map(|pr| { let d = if self.prop_ty[*pr] == Some(Ty::Vec) { 3 } else { 1 }; (0..d).map(move |c| format!("{{k{k}_{pr}[{c}], g{k}_{pr}[{c}]}}, ")) }).collect();
            let _ = writeln!(o, "static void look{k}() {{ const Column cols[] = {{{cols}}}; g{k}.build({}, {}, k{k}_0[0], k{k}_0[2], k{k}_alive, g{k}_id, cols, {}); }}", f(*r), self.count[*k], cols.matches('{').count()); }
        let _ = writeln!(o, "float g_globals[{}];", ng.max(1));
        let _ = writeln!(o, "\nvf g_ground(V3 p) {{ (void)p; return {}; }}\nvoid g_ground_color(V3 p, V3 n, V3& c) {{ (void)p; (void)n; (void)c; {} }}", ground.clone().unwrap_or("F(0)".into()), gcol.map(|g| format!("c = {g};")).unwrap_or_default());
        o += "vf g_shape(int kind, V3 p) {\n  switch (kind) {\n"; for k in 0..nk { if let Some(s) = &shape[k] { let _ = writeln!(o, "    case {k}: return {s};"); } } o += "  }\n  (void)p; return F(1e9f);\n}\n";
        o += "void g_surface(int kind, Surf& s) {\n  switch (kind) {\n"; for k in 0..nk { let _ = writeln!(o, "    case {k}: {{\n{}    }} break;", surf[k]); } o += "  }\n}\nvoid g_light(int kind, int i, V3& color) {\n  switch (kind) {\n"; for k in 0..nk { if !light[k].is_empty() { let _ = writeln!(o, "    case {k}: color = {}; break;", light[k]); } } o += "  }\n  (void)i; (void)color;\n}\n\n";
        o += &fns; o += &world;
        let (a, b) = cam.unwrap_or(("V3{F(0), F(40), F(-120)}".into(), "V3{F(0), F(10), F(0)}".into())); let _ = writeln!(o, "void g_camera(f3& pos, f3& at) {{ pos = lane0({a}); at = lane0({b}); }}");
        o += "void g_start() {\n"; for k in 0..nk { let _ = writeln!(o, "  for (int i = 0; i < {}; i++) k{k}_alive[i] = 1; for (auto& x : k{k}_3[0]) x = 1;", self.count[k]); } o += &start; o += "}\nvoid g_tick() {\n"; for k in self.grids.keys() { let _ = writeln!(o, "  look{k}();"); } o += &tick;
        for k in 0..nk { if self.moves[k] { let _ = writeln!(o, "  integrate(k{k}_0, k{k}_1, {});", self.count[k]); } } o += "}\n";
        let w = |f: &dyn Fn(usize) -> String| -> String { (0..checks.len()).map(|i| f(i)).collect() };
        let _ = writeln!(o, "bool g_check(int k) {{\n  switch (k) {{\n{}  }}\n  (void)k; return true;\n}}", w(&|i| format!("    case {i}: return {}[0] != 0;\n", checks[i].1))); let _ = writeln!(o, "extern const char* const g_check_text[] = {{{}\"\"}};\nextern const float g_check_time[] = {{{}0}};", w(&|i| format!("CHECK_{}, ", checks[i].2)), w(&|i| format!("{}, ", f(checks[i].0))));
        let _ = writeln!(o, "vf g_sound(vf t) {{ (void)t; return {}; }}", sound.clone().unwrap_or("F(0)".into()));
        o += "u64 g_state_hash() {\n  u64 h = 0xcbf29ce484222325ull;\n"; for k in 0..nk { let n = self.count[k]; for pr in &p.kind_props[k] { let d = if self.prop_ty[*pr] == Some(Ty::Vec) { 3 } else { 1 }; for c in 0..d { let _ = writeln!(o, "  hash_floats(h, k{k}_{pr}[{c}], {n});"); } } let _ = writeln!(o, "  hash_floats(h, k{k}_alive, {n});"); } let _ = writeln!(o, "  hash_floats(h, g_globals, {ng}); return h;\n}}");
        o += "KindInfo g_kinds[] = {\n"; for k in 0..nk { let _ = writeln!(o, "  {{{}, {}, {}, {}, {}, k{k}_0[0], k{k}_0[1], k{k}_0[2], k{k}_2[0], k{k}_3[0], k{k}_alive}},", self.count[k], f(reach[k]), shape[k].is_some(), !light[k].is_empty(), f(range[k])); } o += "  {0, 0, false, false, 0, 0, 0, 0, 0, 0, 0}\n};\n";
        let _ = writeln!(o, "extern const GameInfo g_info = {{{}, {}, {}, {}, {}, {}, {}, {}, {}, {}, {}, {}, {}, {}, {}, {}, {nk}, {ng}, {}, {}, 0}};", c["title"], c["seed"], c["clock"], c["city"], c["fog"], c["fogdeep"], c["wet"], c["bloom"], c["exposure"], c["clouds"], water.is_some(), water.unwrap_or("0.0f".into()), ground.is_some(), c["lens"], c["frametime"], c["fit"], checks.len(), sound.is_some());
        Ok(o)
    }
}
