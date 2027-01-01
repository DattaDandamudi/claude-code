// Plays the recipes: once (burst) or as long as something burns (attach). Everything a burst needs is read into one scratch context; nothing is allocated while the game runs.
import * as THREE from 'three';
import { R, ALIAS, GROUND, DUSTY } from './recipes.js';
import { KIND } from '../particles.js';
import { BOOK } from './glsl.js';

const V3 = () => new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), _d = V3(), _a = V3(), _b = V3(), _p = V3(), _e = V3(), _t = V3(), TAU = Math.PI * 2, HEAT = 52;
/** What the distances in a recipe were written for; a caller's length stretches it. */
const REF = { agni_cone: 8, kiln_breath: 7.5, vritra_breath: 17, vayu_gale: 9, inhale_stream: 1 }, RAD = { dust_whirl: 1.5, pool_boil: 1, varuna_wave: 4.5, stomp_ring: 3.5, rain_splash: 2.5, waterfall_mist: 1 };
const STONE = new Set(['rock', 'stone', 'gravel']);
export const resolve = (id) => (R[id] ? id : ALIAS[id] || null);
const v3 = (q, out) => (!q ? null : q.isVector3 ? out.copy(q) : Array.isArray(q) ? out.set(q[0], q[1], q[2]) : q.isObject3D ? out.setFromMatrixPosition(q.matrixWorld) : q.x !== undefined ? out.set(q.x, q.y, q.z) : null);
const ang = (a) => (a > 3.2 ? a * Math.PI / 180 : a);

class Ctx { constructor() { this.p = V3(); this.q = V3(); this.n = V3().copy(UP); this.d = V3(); this.v = V3(); this.g = V3().copy(UP); this.to = V3(); this.hasD = false; this.hasTo = false; this.s = 1; this.floor = 0; this.air = 9; this.ground = GROUND.dust; this.stone = GROUND.rock; this.dusty = 1; this.tint = [1, 1, 1]; this.len = 1; this.rad = 1; this.cone = 0; this.k = 1; this.h = 1.7; this.w = 0.28; this.form = null; this.loop = false; this.body = null; this.lod = 1; this.surface = 'dust'; } }

export class Runner {
  constructor(fx) { this.fx = fx; this.G = fx.G; this.c = new Ctx(); this.list = []; this.s = 99; this.g = { y: 0, normal: V3(), surface: null }; this.flash = []; this.recent = Array.from({ length: 24 }, () => ({ id: '', t: -9, x: 0, y: 0, z: 0 })); this.ri = 0; }
  r() { return (this.s = (this.s * 16807) % 2147483647) / 2147483647; }
  rr(a) { return typeof a === 'number' ? a : a[0] + (a[1] - a[0]) * this.r(); }

  // ---- reading the caller
  ground(c) {
    const P = this.G.physics, g = this.g; g.surface = null; g.y = undefined; let o = null; try { o = P?.ground?.(c.p.x, c.p.z, c.p.y + 0.6, g); } catch (e) { o = null; } if (o === undefined) o = g.y !== undefined ? g : null; if (o && Number.isFinite(o.y) && o.y > c.p.y - 30) { c.floor = o.y; if (o.normal) c.g.copy(o.normal); else c.g.copy(UP); c.surface = o.surface || 'dust'; } else { c.floor = this.G.fx.gallery ? 0 : c.p.y; c.g.copy(UP); c.surface = 'dust'; } c.air = Math.max(0, c.p.y - c.floor);
  }
  look(c, surface) { const wet = this.G.render?.ubo?.data ? Math.max(0, Math.min(1, this.G.render.env?.state?.wetness ?? 0)) : 0, k = c.surface; c.ground = GROUND[k] || GROUND.dust; c.dusty = (DUSTY[k] ?? 0.7) * (1 - 0.85 * wet); c.stone = surface && STONE.has(surface) ? GROUND[surface] : STONE.has(k) ? GROUND[k] : GROUND.stone; }
  read(c, id, o) {
    v3(o.pos, c.p); c.n.copy(UP); if (o.normal) v3(o.normal, c.n); if (c.n.lengthSq() < 0.01) c.n.copy(UP); c.n.normalize(); c.hasD = false; const d = typeof o.dir === 'function' ? o.dir() : o.dir; if (d) { v3(d, c.d); if (c.d.lengthSq() > 1e-6) { c.d.normalize(); c.hasD = true; } } if (!c.hasD) c.d.copy(c.n);
    c.v.set(0, 0, 0); if (o.vel) v3(o.vel, c.v); c.s = o.scale ?? 1; c.k = o.count ?? 1; c.len = (o.length ?? o.range ?? REF[id] ?? 1) / (REF[id] ?? 1); if (id === 'inhale_stream') { c.len = o.length ?? 12; if (!c.hasD && this.G.player?.pos) { c.d.copy(this.G.player.pos).sub(c.p).setY(0.2).normalize(); c.hasD = true; } } c.rad = (o.radius ?? RAD[id] ?? 1); c.cone = o.angle ? ang(o.angle) * 0.5 : 0; c.form = o.form || null; c.perfect = !!o.perfect; c.h = o.height ?? 1.7 * c.s; c.w = o.radius && o.height ? o.radius : 0.28 * c.s; c.H = o.height;
    const t = o.color; if (t) { const m = Math.max(t[0] ?? t.r ?? 1, t[1] ?? t.g ?? 1, t[2] ?? t.b ?? 1, 1e-3); c.tint[0] = (t[0] ?? t.r) / m; c.tint[1] = (t[1] ?? t.g) / m; c.tint[2] = (t[2] ?? t.b) / m; } else { c.tint[0] = 1; c.tint[1] = 0.8; c.tint[2] = 0.5; } c.hasTo = false; c.q.copy(c.p); c.body = null; c.loop = false; this.ground(c); this.look(c, o.surface);
  }
  lod(p, s) { const e = this.G.camera.matrixWorld.elements, d = Math.hypot(p.x - e[12], p.y - e[13], p.z - e[14]), far = 26 * Math.max(1, s); return d > 130 * Math.max(1, s) ? 0 : d > far ? Math.max(0.15, far / d) : 1; }

  // ---- once
  burst(id, o = {}) {
    const key = resolve(id), fx = this.fx; if (!key) { if (!fx.unknown.has(id)) { fx.unknown.add(id); console.warn(`[fx] no effect called "${id}"`); } return null; } const c = this.c; this.read(c, key, o); const t = this.G.time.t;
    for (const q of this.recent) if (q.id === key && t - q.t < 0.07 && t >= q.t && Math.hypot(q.x - c.p.x, q.y - c.p.y, q.z - c.p.z) < 0.12) return null; const q = this.recent[this.ri = (this.ri + 1) % this.recent.length]; q.id = key; q.t = t; q.x = c.p.x; q.y = c.p.y; q.z = c.p.z;
    c.lod = this.lod(c.p, c.s); fx.stats.bursts++; if (c.lod > 0) { const spec = R[key]; let any = false; for (const e of spec) if (e.only !== 'attach' && (e.n || (!e.rate && e.e !== 'fire' && e.e !== 'plume' && e.e !== 'lamp'))) { any = true; this.exec(e, c, e.n ? this.rr(e.n) : 1); } if (!any) return this.attach(id, c.p.clone(), { ...o, life: o.dur ?? 1.5 }); } return null;
  }

  // ---- as long as it lasts
  attach(id, at, o = {}) {
    const key = resolve(id); if (!key) return this.burst(id, { ...o, pos: [0, 0, 0] }); const spec = R[key], c = new Ctx(), G = this.G, obj = at?.isObject3D ? at : null, stat = at?.isVector3 || Array.isArray(at) ? v3(at, V3()) : null;
    const E = { id: key, spec, c, o, obj, fn: typeof at === 'function' ? at : null, stat, acc: new Float32Array(spec.length), t: 0, k: 0, off: 0, life: o.life ?? Infinity, kids: [], lamps: [], dead: false, first: true }; spec.forEach((e, i) => (E.acc[i] = this.r()));
    this.where(E, c.p); const p0 = c.p.clone(); this.read(c, key, { ...o, pos: p0 }); c.loop = true; if (obj) c.body = this.skin(obj); c.q.copy(c.p); E.pos = c.p;
    for (const e of spec) {
      if (e.only === 'burst') continue; const follow = () => c.p; if (e.e === 'fire') E.kids.push(G.fx.fires.add({ at: follow, height: (c.H ?? e.H * c.s), radius: o.radius ?? (e.r === undefined ? undefined : e.r * c.s), cards: e.cards, diya: e.diya, y: (e.up || 0) * c.s, color: o.tint, heat: o.heat }));
      else if (e.e === 'lamp' && o.light !== false && G.world?.light) { try { const q = G.world.light({ type: 'point', pos: c.p, color: e.c === 'tint' ? c.tint.slice() : e.c, intensity: e.I * Math.min(4, c.s), radius: e.R * Math.sqrt(Math.max(0.5, c.s)), flicker: e.flicker || 0, fade: 0.25, glow: 0, size: 0.3, priority: 1.5 }); E.lamps.push([q, e]); } catch (err) { /* no lights yet */ } }
      else if (e.e === 'plume') { const f = G.render?.fog?.addPlume; if (f) { const q = G.render.fog.addPlume({ pos: c.p, height: o.height ?? e.h, radius: e.r, density: e.den, color: [0.85, 0.88, 0.95], rise: 0.35, fade: 1.5 }); E.kids.push({ plume: q, stop: (s) => q.remove(s) }); } }
      else if (e.e === 'haze' && !e.t) { const h = G.render?.get?.('heat')?.haze?.({ pos: c.p.clone(), radius: e.r * c.s, height: e.h * c.s, strength: e.str * HEAT, life: 0 }); if (h) E.kids.push({ haze: h, stop: (s) => h.stop?.(s) }); }
      else if (e.e === 'field') E.kids.push(this.field(e, c, 1e9, follow)); else if (e.e === 'decal') this.exec(e, c, 1); else if (e.n && !e.rate) this.exec(e, c, this.rr(e.n));
    }
    const self = this; E.handle = { id: key, get pos() { return E.pos; }, get on() { return !E.dead; }, stop(f = 0.4) { self.stop(E, f); }, set(q) { if (q.pos !== undefined) { E.fn = typeof q.pos === 'function' ? q.pos : null; E.obj = q.pos?.isObject3D ? q.pos : null; if (!E.fn && !E.obj) E.stat = v3(q.pos, E.stat || V3()); } if (q.scale) c.s = q.scale; if (q.k !== undefined) E.gain = q.k; if (q.dir) o.dir = q.dir; if (q.height !== undefined) for (const k of E.kids) k.set?.({ height: q.height }); return E.handle; } }; E.handle.remove = E.handle.stop; this.list.push(E); return E.handle;
  }
  stop(E, f = 0.4) { if (E.off) return; E.off = Math.max(0.05, f); E.off0 = E.off; for (const k of E.kids) k.stop?.(f); for (const [l] of E.lamps) l.douse?.(f); }
  where(E, out) { let p = null; try { p = E.fn ? E.fn() : E.obj || E.stat; } catch (e) { p = null; } if (E.obj) { E.obj.updateWorldMatrix(true, false); } if (p) v3(p, out); return out; }
  skin(obj) { const L = []; let n = 0; obj.traverse((m) => { if (m.isMesh && m.visible && m.geometry?.attributes?.position && !m.userData.fx && !m.isInstancedMesh && m.geometry.attributes.position.count > 20) { n += m.geometry.attributes.position.count; L.push({ m, n }); } }); return n ? { L, n } : null; }
  /** A random point on the skin of the body the effect clings to, or in a capsule where there is none. */
  onBody(c, out) { const B = c.body; if (B) { const k = this.r() * B.n, e = B.L.find((q) => k < q.n) || B.L[0], a = e.m.geometry.attributes.position; if (e.m.visible) { const i = (this.r() * a.count) | 0; try { e.m.getVertexPosition(i, out); out.applyMatrix4(e.m.matrixWorld); if (out.distanceToSquared(c.p) < 40 * Math.max(1, c.s)) return out; } catch (err) { c.body = null; } } } const y = this.r(), a = this.r() * TAU, r = c.w * (0.55 + 0.45 * Math.sin(Math.PI * Math.min(1, 0.15 + y * 0.9))); return out.set(c.p.x + Math.cos(a) * r, c.p.y + y * c.h, c.p.z + Math.sin(a) * r); }

  update(dt) {
    for (let i = this.list.length - 1; i >= 0; i--) {
      const E = this.list[i], c = E.c, o = E.o; E.t += dt; if (E.t > E.life && !E.off) this.stop(E, 0.3); if (E.off) { E.off -= dt; if (E.off <= 0) { E.dead = true; for (const [l] of E.lamps) l.remove?.(); this.list.splice(i, 1); continue; } }
      c.q.copy(c.p); this.where(E, c.p); if (E.first) { c.q.copy(c.p); E.first = false; } if (dt > 0) { c.v.copy(c.p).sub(c.q).multiplyScalar(1 / dt); if (c.v.lengthSq() > 2500) { c.v.set(0, 0, 0); c.q.copy(c.p); } } const d = typeof o.dir === 'function' ? o.dir() : o.dir; if (d) { v3(d, c.d); if (c.d.lengthSq() > 1e-6) { c.d.normalize(); c.hasD = true; } } if (o.to) { const t = typeof o.to === 'function' ? o.to() : o.to; c.hasTo = !!v3(t, c.to); }
      if ((E.gt = (E.gt ?? 0) - dt) <= 0) { E.gt = 0.25; this.ground(c); this.look(c, o.surface); c.lod = this.lod(c.p, c.s); } const g = (E.gain ?? 1) * (E.off ? E.off / E.off0 : Math.min(1, E.t * 5 + 0.3));
      for (const [l, e] of E.lamps) { l.pos.copy(c.p); l.pos.y += (e.up || 0) * c.s; if (e.fwd) l.pos.addScaledVector(c.d, e.fwd * (o.length ? c.len : 1)); } for (const k of E.kids) { if (k.plume) k.plume.pos.copy(c.p); else if (k.haze?.pos?.isVector3) k.haze.pos.copy(c.p); }
      if (!c.lod || dt <= 0) continue; for (let j = 0; j < E.spec.length; j++) { const e = E.spec[j]; if (!e.rate || e.only === 'burst') continue; E.acc[j] += (o.rate ? e.rate * o.rate / 2 : e.rate) * dt * g; let n = Math.floor(E.acc[j]); if (n > 0) { E.acc[j] -= n; if (n > 400) n = 400; this.exec(e, c, n, dt); } }
    }
    // the flashes
    for (const f of this.flash) { if (f.I <= 0) continue; f.t += dt; let k = f.t < f.hold ? 1 : Math.exp(-(f.t - f.hold) / f.dec * 2.6); if (this.fx.calm) k = f.t < f.hold + f.dec ? 0.35 * Math.sin(Math.PI * Math.min(1, f.t / (f.hold + f.dec * 1.5))) : 0; if (!f.seen) { f.seen = true; f.I *= this.taken(f) ? 0.25 : 1; } f.L.intensity = f.I * k; if (k < 0.01 && f.t > f.hold) { f.I = 0; f.L.intensity = 0; } }
  }
  /** Somebody else already lights this spot (a spell, a strike): keep ours low. */
  taken(f) { for (const l of this.G.world?.lights?.list || []) if (l !== f.L && !l.fx && l.type === 'point' && l.on && l.intensity > f.I * 0.4 && l.pos.distanceToSquared(f.L.pos) < 9) return true; return false; }
  light(p, I, Rr, col, dec, hold = 0) {
    const W = this.G.world; if (!W?.light) return; let f = this.flash.find((q) => q.I <= 0); if (!f && this.flash.length < 6) { try { f = { L: W.light({ type: 'point', pos: p, color: [1, 1, 1], intensity: 0, radius: 8, flicker: 0, glow: 0, priority: 2 }), I: 0, c: [1, 1, 1] }; f.L.fx = true; f.L.color = f.c; f.L.k = 1; this.flash.push(f); } catch (e) { return; } } if (!f) { f = this.flash[0]; for (const q of this.flash) if (q.L.intensity < f.L.intensity) f = q; if (f.L.intensity > I) return; }
    if (f.L.removed) { this.flash.splice(this.flash.indexOf(f), 1); return; } f.L.pos.copy(p); f.L.radius = Rr; f.c[0] = col[0]; f.c[1] = col[1]; f.c[2] = col[2]; const top = 40 / Math.pow(Math.max(0.5, this.G.render?.env?.exposureEstimate ?? 1), 0.8); f.I = I / (1 + I / top); f.t = 0; /* a flash may burn out the ground beside it, never the whole yard */ f.dec = Math.max(0.03, dec); f.hold = hold; f.seen = false; f.L.intensity = 0;
  }
  field(e, c, life, at) { const R = e.span ? c.rad * 1.35 * (e.R / 1.5) : e.R * Math.min(3, c.s); return this.fx.fields.add({ pos: at || c.p.clone(), reach: R, swirl: (e.swirl || 0) * (e.span ? Math.sqrt(Math.max(0.6, c.rad / 1.5)) : 1), pull: e.pull || 0, lift: e.lift || 0, grip: e.grip ?? 3, life, y: e.lift ? R * 0.5 : 0 }); }

  /** A unit vector inside a cone around _a, into out. */
  around(axis, cone, out) { const ct = 1 - Math.pow(this.r(), 1.45) * (1 - Math.cos(cone)), st = Math.sqrt(Math.max(0, 1 - ct * ct)), ph = this.r() * TAU; _t.set(Math.abs(axis.y) < 0.9 ? 0 : 1, Math.abs(axis.y) < 0.9 ? 1 : 0, 0); _b.crossVectors(axis, _t).normalize(); _t.crossVectors(axis, _b); const x = Math.cos(ph) * st, y = Math.sin(ph) * st; return out.set(axis.x * ct + _b.x * x + _t.x * y, axis.y * ct + _b.y * x + _t.y * y, axis.z * ct + _b.z * x + _t.z * y); }
  aim(e, c, i, n) {
    const cone = e.ang && c.cone ? c.cone * 0.8 : e.cone || 0; switch (e.dir) {
      case 'u': return this.around(UP, cone, _d); case 's': { const z = 1 - 2 * this.r(), q = Math.sqrt(1 - z * z), a = this.r() * TAU; return _d.set(Math.cos(a) * q, z, Math.sin(a) * q); } case 'd': return this.around(c.d, cone, _d); case 'b': return this.around(c.hasD ? _a.copy(c.d).negate() : c.n, cone, _d);
      case 'r': { _a.copy(c.n); if (c.hasD) { const k = c.d.dot(c.n); _a.copy(c.d); if (k < 0) _a.addScaledVector(c.n, -2 * k); _a.addScaledVector(c.n, 0.35).normalize(); if (_a.lengthSq() < 0.1) _a.copy(c.n); } return this.around(_a, cone, _d); }
      case 'o': { const a = e.ringed ? (i + this.r() * 0.7) / Math.max(1, n) * TAU : this.r() * TAU, el = this.rr(e.el || 0), g = c.loop || c.air < 0.6 ? c.g : UP; _d.set(Math.cos(a) * Math.cos(el), 0, Math.sin(a) * Math.cos(el)); if (g.y < 0.99 && g.y > 0.3) _d.y -= (_d.x * g.x + _d.z * g.z) / g.y; _d.y += Math.sin(el); return _d; }
      default: return this.around(c.n, cone, _d);
    }
  }
  exec(e, c, count, dt = 0) {
    const fx = this.fx, s = c.s; if (e.if && !(e.if === 'vajra' ? c.form === 'vajra' : e.if === 'perfect' ? c.perfect : true)) return; if (e.unless === 'inside' && !(fx.ambient.want.leaves > 0)) return; const ss = Math.sqrt(Math.max(0.05, s));
    switch (e.e) {
      case 'puff': case 'pt': case 'chunk': case 'bolt': break;
      case 'light': if (e.only === 'attach') return; _p.copy(c.p); if (e.up) _p.y += e.up * s; if (e.fwd) _p.addScaledVector(c.d, e.fwd * c.len); else _p.addScaledVector(c.n, 0.15); this.light(_p, e.I * Math.min(6, s), e.R * Math.min(2.2, ss), e.c === 'tint' ? c.tint : e.c, e.t, e.hold); return;
      case 'decal': if (c.air > 1.2 * Math.max(1, s) && c.n.y > 0.5) return; if (c.n.y > 0.5) { _p.set(c.p.x, c.floor, c.p.z); fx.mark(e.id, _p, c.g, e.size * s, null); } else fx.mark(e.id, c.p, c.n, e.size * s, null); return;
      case 'ring': fx.ring(c.p, e.r * s, e.t, e.str * HEAT * 0.6); return;
      case 'haze': if (e.only === 'attach') return; { const h = this.G.render?.get?.('heat'); if (h?.haze && e.t && !fx.calmMotion) h.haze({ pos: c.p.clone().addScaledVector(c.d, c.hasD ? 1.4 * s : 0), radius: e.r * s, height: e.h * s, strength: e.str * HEAT, life: e.t }); } return;
      case 'wave': fx.waves.add({ pos: _p.set(c.p.x, c.floor + 0.02, c.p.z), radius: c.rad > 1.01 ? c.rad : 5 * s, dur: 0.5 + 0.09 * (c.rad > 1.01 ? c.rad : 5 * s), height: 0.75 * Math.min(3, ss) }); return;
      case 'field': this.field(e, c, e.t); return;
      case 'water': for (const w of this.G.world?.waters || []) { try { w.handle?.splash?.(c.p.x, c.p.z, 0.25 * s); } catch (err) { /* other water */ } } return; default: return;
    }
    const big = e.e === 'chunk' || e.e === 'bolt', area = e.span && RAD_SCALE(c) || 1; let dust = 1; const cs = e.c; let col = cs; if (cs === 'ground') { col = c.ground; dust = c.dusty; } else if (cs === 'stone') col = c.stone; else if (cs === 'tint') col = c.tint; const gain = cs === 'tint' ? 11 : 1;
    let n = count * (dt > 0 ? 1 : Math.pow(Math.max(0.1, s), e.e === 'puff' ? 0.35 : 0.8)) * c.k * area * dust * (big ? 1 : c.lod) * (e.e === 'puff' ? Math.min(1, 0.45 + 0.55 * fx.q) : fx.q); n = Math.floor(n + this.r()); if (n <= 0) return; if (n > 1400) n = 1400;
    const at = e.at ? (e.span ? e.at * c.rad : e.at * (e.e === 'puff' || s > 1 ? s : 1)) : 0, kl = REF_OK(e, c), floor = e.floor ? c.floor : -1e9;
    for (let i = 0; i < n; i++) {
      const d = this.aim(e, c, i, n), lag = dt > 0 ? this.r() : 0; if (e.body) this.onBody(c, _p); else { _p.copy(c.p); if (lag) _p.lerp(c.q, lag); if (e.feet) _p.y = c.floor + 0.05; if (e.dir === 'o' && at) { const h = Math.hypot(d.x, d.z) || 1, q = at * (e.ringed ? 0.8 + 0.4 * this.r() : Math.sqrt(this.r())); _p.x += d.x / h * q; _p.z += d.z / h * q; } else if (at) { const a = this.r() * TAU, q = at * Math.sqrt(this.r()); _p.x += Math.cos(a) * q; _p.z += Math.sin(a) * q; if (e.dir === 's') _p.y += (this.r() - 0.5) * at; } if (e.tall) _p.y += this.r() * e.tall * s - (e.tall < 0.8 ? e.tall * s * 0.5 : 0); if (e.up) _p.y += e.up * s; }
      if (e.e === 'bolt') { const l = this.rr(e.len) * Math.min(2.5, s); if (e.arc) { _e.copy(_p); this.onBody(c, _e); if (_e.distanceTo(_p) > l * 1.5) _e.sub(_p).setLength(l).add(_p); } else { const z = 1 - 2 * this.r(), q = Math.sqrt(1 - z * z), a = this.r() * TAU; _e.set(Math.cos(a) * q, z, Math.sin(a) * q); if (_e.dot(c.n) < -0.1 && !c.loop) _e.addScaledVector(c.n, -2 * _e.dot(c.n)); _e.multiplyScalar(l).add(_p); } fx.bolts.add(_p, _e, this.bo(e, c)); continue; }
      let sp = this.rr(e.sp || 0) * (kl !== 1 ? kl : e.dir === 's' && e.at && s < 1 ? s : ss), life = this.rr(e.life) * (e.e === 'chunk' ? 1 : Math.min(2, Math.max(0.6, Math.pow(s, 0.3)))), vx, vy, vz;
      if (e.dir === 'in') { const L = (e.reach || 1) * (e.span ? c.len : 1) * (0.35 + 0.65 * this.r()); if (e.span) this.around(c.d, e.cone || 0.4, d); else { const z = 1 - 2 * this.r(), q = Math.sqrt(1 - z * z), a = this.r() * TAU; d.set(Math.cos(a) * q, z, Math.sin(a) * q); } _p.copy(c.p).addScaledVector(d, L); if (e.span && _p.y < c.floor + 0.15) _p.y = c.floor + 0.15 + this.r() * 0.5; d.copy(c.p).sub(_p); const l = d.length() || 1; d.multiplyScalar(1 / l); life = l / Math.max(0.1, sp); }
      if (e.to && c.hasTo) { d.copy(c.to).sub(_p); const l = d.length() || 1; d.multiplyScalar(1 / l); d.x += (this.r() - 0.5) * 0.25; d.y += (this.r() - 0.3) * 0.25; d.z += (this.r() - 0.5) * 0.25; life = Math.min(4, 0.9 + l * 0.18); sp = l * 1.5 / (1 - Math.exp(-1.5 * life)); }
      const iv = c.loop ? 0.25 : 1; vx = d.x * sp + c.v.x * iv; vy = d.y * sp + c.v.y * iv; vz = d.z * sp + c.v.z * iv; const delay = e.delay ? (e.e === 'puff' && n > 3 ? e.delay[0] + (e.delay[1] - e.delay[0]) * (i + this.r()) / n : this.rr(e.delay)) : 0, rs = e.e === 'puff' ? (e.span ? Math.min(2.2, Math.max(0.6, Math.pow(c.rad / (c.len > 2 ? c.rad : 1.5), 0.5))) : s) : Math.min(2.2, Math.pow(Math.max(0.2, s), 0.4));
      if (e.e === 'puff') { const r0 = this.rr(e.r) * rs, f = e.f, o = fx.puffs.spawn(BOOK[e.b], _p.x, _p.y + (e.b === 'splash' ? r0 * 0.9 : 0), _p.z, vx, vy, vz, life, r0, r0 * (e.g || 2), col[0] * gain, col[1] * gain, col[2] * gain, e.a * (cs === 'ground' ? 0.6 + 0.4 * dust : 1), e.drag ?? 2, e.lift || 0, e.wind ?? 0.5, e.curl || 0, e.heat || 0, floor, delay, e.fin ?? 0.05, f ? f[0] + this.r() * 3 : -1, f ? f[1] : 62, e.flat ? (e.st ? 1 + e.st : 1) : e.st ? 1 + e.st : 0, e.flat ? 0 : e.spin ?? 0.5); if (o < 0) return; }
      else if (e.e === 'pt') fx.grains.spawn(KIND[e.k], _p.x, _p.y, _p.z, vx, vy, vz, life, this.rr(e.r) * rs, col[0] * gain, col[1] * gain, col[2] * gain, c.floor, delay + (dt > 0 ? 0 : 0));
      else { const r = this.rr(e.r) * Math.min(3, Math.pow(s, 0.8)); fx.debris.spawn(e.k, _p.x, _p.y, _p.z, vx, vy, vz, r, life, c.floor, c.g.x, c.g.y, c.g.z); }
    }
  }
  /** One options object for all bolts of the library. */
  bo(e, c) { const b = (this._bo ||= { width: 0, dur: 0, branches: 0, color: null, glow: 0.7, strokes: 1, delay: 0 }); b.width = e.w * Math.min(2, c.s); b.dur = e.t * (0.7 + 0.6 * this.r()); b.branches = e.br ?? 1; b.delay = c.loop ? 0 : this.r() * 0.05; return b; }
  clear() { for (const E of this.list) { for (const k of E.kids) k.stop?.(0); for (const [l] of E.lamps) l.remove?.(); E.dead = true; } this.list.length = 0; for (const f of this.flash) { f.I = 0; f.L.intensity = 0; } }
}
const RAD_SCALE = (c) => Math.min(5, Math.max(0.5, (c.rad / 1.5) ** 1.2));
const REF_OK = (e, c) => (c.len !== 1 && c.len < 6 && (e.dir === 'd' || e.ang) ? Math.min(2.5, Math.max(0.5, c.len)) : 1);
