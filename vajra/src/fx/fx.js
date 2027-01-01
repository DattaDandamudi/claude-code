// G.fx: everything that flies, burns, splashes, flashes or leaves a mark.
//
//   burst(id, {pos, dir, normal, scale=1, color, count=1, vel, surface, radius, length, angle})     once. Ids: library/recipes.js. The options object is read at once and may be reused by the caller.
//   attach(id, Object3D | ()=>Vector3 | Vector3, {scale, dir|()=>dir, to|()=>pos, length, angle, radius, height, rate, color, life})  -> handle { stop(fade=.4), set({pos, scale, dir, k}), on }
//   lightning(from, to, {width=.035, dur=.25, branches=2, sky, color, strokes, wander, hold, light=1})  -> bolt { set(from,to), stop() }   from, to may be functions. sky: also lights the clouds and the land
//   trail(Object3D | ()=>pos, {a, b, width, dur, color, intensity, kind: 'dust'|'lightning'|'water'|'light'})  -> handle { stop(fade) }
//   decal(id, {pos, normal, size=1, dir, life, k})     crack scorch lichtenberg spit wet dust slag salt (and scorch_lightning)
//   shockwave(pos, {radius|r, dur|speed, kind: 'dust'|'water'|'lightning'|'air', color, height})
//   field({pos, reach, swirl, pull, lift, grip, life})   moving air, felt by dust and grains       thunder(pos, intensity)      ring(pos, radius, life, strength)
//   set(moodName | {motes, pollen, leaves, petals, ash, embers, fireflies, snow}, seconds)      what floats in the air; follows mood:change by itself
//   grains.spawn(KIND.x, ...) and puffs.spawn(...) are open to anyone who needs something the recipes do not have.
//
// Parts: particles.js grains on the GPU | library/puffs.js smoke, dust, steam, fireballs | fire.js flames | lightning.js | trails.js | decals.js | library/debris.js chunks | library/wave.js | library/ambient.js
// Three passes: fx-sim (pre: step the grains, write all instance buffers), fx-decals (water stage, before the water), fx-puffs (end of atmosphere, half size). The rest are ordinary meshes on layer 1.
// Budget on 'high': grains 61 k slots, 1100 puffs, 96 flame cards, 28 bolts, 10 trails, 64 marks, 7 x 56 chunks. Idle cost: the ambient specks only.
import * as THREE from 'three';
import Grains, { KIND } from './particles.js';
import Lightning from './lightning.js';
import Trails from './trails.js';
import Decals from './decals.js';
import Fires from './fire.js';
import { Puffs, Fields } from './library/puffs.js';
import { Debris } from './library/debris.js';
import { Waves } from './library/wave.js';
import { Ambient } from './library/ambient.js';
import { Runner, resolve } from './library/run.js';
import { TRAILS, R, ALIAS } from './library/recipes.js';
import { U, BOOK, bindFog } from './library/glsl.js';

const V3 = () => new THREE.Vector3(), _a = V3(), _b = V3(), _c = V3(), UP = new THREE.Vector3(0, 1, 0);
const MOTION = { puff: 0.01135, billow: 0.01902, wisp: 0.01049, flame: 0.05351, fireball: 0.01733, splash: 0.02803 }; // pipeline/fx/books.py prints these
const BLUE = [0.5, 0.68, 1.15], UPG = 0.5;
let FX = null;

class FxSim { static id = 'fx-sim'; static stage = 'pre'; static order = 50; constructor(p) { this.p = p; } enabled() { return !!FX?.ready; } render(ctx) { FX.prepare(ctx); } restored() { FX?.grains.restored(); } }
class FxDecals { static id = 'fx-decals'; static stage = 'water'; static order = -100; enabled(q) { return !!FX?.ready && q.decals !== 0 && FX.decals.n > 0; } render(ctx) { FX.decals.render(ctx); } }
class FxPuffs { static id = 'fx-puffs'; static stage = 'atmosphere'; static order = 300; enabled() { return !!FX?.ready && (FX.puffs.n > 0 || FX.waves.n > 0); } render(ctx) { FX.waves.prepare(ctx); FX.puffs.render(ctx); } }

export default class Fx {
  static id = 'fx';
  constructor(G) { this.G = G; this.root = new THREE.Group(); this.root.name = 'fx'; this.root.matrixAutoUpdate = false; this.root.matrixWorldAutoUpdate = true; this.unknown = new Set(); this.ready = false; this.q = 1; this.calm = false; this.calmMotion = false; this.stats = { bursts: 0 }; this.wind = V3(); this.up = []; this.upT = 0; this.seenFlash = -9; this.KIND = KIND; this.BOOK = BOOK; this.ids = Object.keys(R); this.warned = new Set(); this._bo = { width: 0.01, dur: 0.2, branches: 1, color: BLUE, glow: 1, strokes: 1, jag: 0.2, delay: 0 }; }

  async init() {
    const G = this.G, p = G.render; FX = this; if (!p?.addPass) { console.warn('[fx] no renderer'); return; } bindFog(G); this.tier(); const q = this.q, root = this.root;
    this.grains = new Grains(p, G, Math.max(0.35, Math.min(1.1, q))); this.puffs = new Puffs(p, G, Math.round(1100 * Math.max(0.4, Math.min(1.3, q)))); this.puffs.air = new Float32Array(4); this.fields = new Fields(this.grains.fields); this.puffs.fields = this.fields;
    this.bolts = new Lightning(G); this.trails = new Trails(G); this.decals = new Decals(G, p, q < 0.5 ? 24 : 64); this.fires = new Fires(G, q < 0.5 ? 48 : 96); this.debris = new Debris(G, Math.min(1, 0.4 + 0.6 * q)); this.waves = new Waves(G); this.ambient = new Ambient(G, q); this.run = new Runner(this);
    for (const m of this.grains.meshes || []) root.add(m); this.puffs.build(); for (const m of [this.bolts, this.trails, this.fires, this.debris, this.waves, this.ambient]) m.build(root); G.scene.add(root);
    for (const k in BOOK) U.uMotion.value[BOOK[k]] = MOTION[k]; await this.textures(); this.shared(); for (const C of [FxSim, FxDecals, FxPuffs]) p.addPass(C); this.wire(); this.options(); this.ready = true;
    if (G.params?.get?.('fxgallery')) { try { const { Gallery } = await import('./library/gallery.js'); this.gallery = new Gallery(this); await this.gallery.init(); } catch (e) { console.warn('[fx] gallery', e); } }
  }
  async textures() {
    const A = this.G.assets, get = async (id) => { try { const t = await (A?.texture ? A.texture(id, { srgb: false, wrap: THREE.ClampToEdgeWrapping }) : null); if (!t || t.placeholder) return null; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.anisotropy = 1; return t; } catch (e) { console.warn('[fx] texture', id, e?.message || e); return null; } };
    const [a, b, m, d] = await Promise.all(['fx_book_a', 'fx_book_b', 'fx_book_m', 'fx_decals'].map(get)); U.tBookA.value = a; U.tBookB.value = b; U.tBookM.value = m; this.decals.tex.value = d; if (d) d.anisotropy = 4;
  }
  shared() { const c = this.G.render.ctx; if (!U.tNoise.value && c?.noiseTex) U.tNoise.value = c.noiseTex; }
  tier() { this.q = this.G.render?.q?.particles ?? this.G.quality?.particles ?? 1; }
  options() { const g = (k) => { try { return this.G.settings?.get?.(k); } catch { return undefined; } }; this.calm = !!g('accessibility.flashLimit'); this.calmMotion = !!g('accessibility.reducedMotion'); this.bolts.calm = this.calm; this.trails.calm = this.calmMotion; }
  start() { const m = this.G.world?.moods?.current; if (m) this.ambient.set(m, 0); else if (!this.gallery) this.ambient.set({ motes: 0.5 }, 0); this.G.render?.warm?.(this.root)?.catch?.(() => {}); }

  // ---------------------------------------------------------------- what others call
  burst(id, o) { if (!this.ready) return null; if (TRAILS[id]) return null; try { return this.run.burst(id, o); } catch (e) { this.oops(id, e); return null; } }
  attach(id, at, o = {}) { if (!this.ready) return NONE; try { if (TRAILS[id]) return this.trail(at, { ...TRAILS[id], ...o }); if (!resolve(id) && !this.unknown.has(id)) { this.unknown.add(id); console.warn(`[fx] no effect called "${id}"`); } return resolve(id) ? this.run.attach(id, at, o) || NONE : NONE; } catch (e) { this.oops(id, e); return NONE; } }
  trail(obj, o = {}) { if (!this.ready || !obj) return NONE; try { return this.trails.add(obj, o); } catch (e) { this.oops('trail', e); return NONE; } }
  lightning(from, to, o = {}) {
    if (!this.ready) return NONE; try {
      const b = this.bolts.add(from, to, { width: 0.035, ...o }); if (!b) return NONE; const w = o.width ?? 0.035, sky = !!o.sky, c = o.color || BLUE, L = (o.light ?? 1) * Math.min(1.5, 0.35 + w * 9); if (L > 0) { _a.lerpVectors(b.a, b.b, sky ? 0.985 : 0.6); _a.y += sky ? 0.8 : 0; this.run.light(_a, (sky ? 260 : 26) * L, sky ? 34 : 11, c, (o.dur ?? 0.25) * 0.9, 0.02); }
      const cam = this.G.camera.matrixWorld.elements, d = Math.hypot(b.b.x - cam[12], b.b.z - cam[14]), t = this.G.time.t, E = this.G.events; E.emit('fx:lightning', { from: b.a.clone(), to: b.b.clone(), life: o.dur ?? 0.25, strength: Math.min(1.4, 0.25 + w * (sky ? 9 : 14)) * (this.calm ? 0.3 : 1) });
      if (sky) { const k = Math.min(1.6, 0.5 + w * 7) * Math.min(1, 70 / Math.max(20, d)) * (this.calm ? 0.25 : 1); this.G.render?.env?.flash?.([0.085 * k, 0.11 * k, 0.17 * k], (o.dur ?? 0.3) * 0.9); if (Math.abs(t - this.seenFlash) > 0.05) { this.seenFlash = t; E.emit('lightning', { from: b.a.clone(), to: b.b.clone(), intensity: k, dur: o.dur ?? 0.35, fx: true }); } if (d > 40) this.thunder(b.b, k); if (o.ground !== false && o.strike !== false) this.burst('strike_ground', { pos: b.b, scale: Math.min(2, 0.6 + w * 5) }); }
      return b;
    } catch (e) { this.oops('lightning', e); return NONE; }
  }
  /** Sound is 343 m/s slow. Emits thunder {pos, distance, delay, intensity}. */
  thunder(pos, intensity = 1) { const e = this.G.camera.matrixWorld.elements, d = Math.hypot(pos.x - e[12], pos.y - e[13], pos.z - e[14]); this.G.events.emit('thunder', { pos: pos.clone ? pos.clone() : pos, distance: d, delay: d / 343, intensity }); }
  mark(id, pos, normal, size, dir) { return this.decals.add(id, { pos, normal, size, dir }); }
  decal(id, o = {}) { if (!this.ready) return null; const d = this.decals.add(id, o); if (!d && !this.unknown.has('decal ' + id)) { this.unknown.add('decal ' + id); console.warn(`[fx] no decal called "${id}"`); } return d; }
  ring(pos, radius, life = 0.35, strength = 0.6, flat = false) { if (this.calmMotion) return; const h = this.G.render?.get?.('heat'); try { h?.ring?.({ pos: pos.clone ? pos.clone() : pos, radius, life, strength, width: 0.22, flat }); } catch (e) { this.oops('ring', e); } }
  field(o) { return this.ready ? this.fields.add(o) : NONE; }
  set(o, sec = 0) { this.ambient?.set(o, sec); }
  shockwave(pos, o = {}) {
    if (!this.ready || !pos) return; try {
      const r = o.radius ?? o.r ?? 4, dur = o.dur ?? (o.speed ? r / o.speed : 0.35), v = r / Math.max(0.08, dur), kind = o.kind || 'dust', P = this.puffs, run = this.run, c = run.c; _c.set(pos.x, pos.y, pos.z); const scale = Math.min(2.5, Math.max(0.4, r / 4));
      if (kind === 'water') { this.waves.add({ pos: _c, radius: r, dur, height: o.height ?? 0.8 }); const n = Math.round(90 * this.q * scale); for (let i = 0; i < n; i++) { const a = run.r() * 6.283, s = v * (0.5 + 0.6 * run.r()); this.grains.spawn(KIND.drop, _c.x + Math.cos(a) * 0.6, _c.y + 0.3, _c.z + Math.sin(a) * 0.6, Math.cos(a) * s, 1.5 + 3.5 * run.r(), Math.sin(a) * s, 0.6 + 0.8 * run.r(), 0.0016 + 0.004 * run.r() * run.r(), 0.9, 1, 1.05, _c.y, run.r() * 0.2); } return; }
      if (kind === 'lightning') { const n = Math.round(Math.min(10, 5 + r)), b = this._bo; b.color = o.color || BLUE; for (let i = 0; i < n; i++) { const a = (i + run.r() * 0.7) / n * 6.283, q = r * (0.6 + 0.4 * run.r()); _a.copy(_c); _a.y += 0.12; _b.set(_c.x + Math.cos(a) * q, _c.y + 0.05, _c.z + Math.sin(a) * q); b.width = 0.012 * Math.min(2, 0.6 + r * 0.15); b.dur = Math.max(0.16, dur) * (0.8 + 0.5 * run.r()); b.branches = 2; b.jag = 0.26; b.delay = run.r() * 0.04; this.bolts.add(_a, _b, b); } run.light(_a.copy(_c).setY(_c.y + 0.6), 60 * scale, 8 + r * 2, b.color, Math.max(0.15, dur), 0.02); if (r > 2) this.ring(_c, r * 0.9, Math.max(0.2, dur), 0.5); return; }
      this.ring(_c, r, Math.max(0.18, dur), kind === 'air' ? 0.8 : 0.45, kind !== 'air'); if (kind === 'air') return; run.read(c, 'dust_land', { pos: _c }); if (c.air > 1.5) return; const n = Math.round((8 + 7 * scale) * (0.5 + 0.5 * this.q) * (0.35 + 0.65 * c.dusty)), g = c.ground; for (let i = 0; i < n; i++) { const a = (i + run.r() * 0.6) / n * 6.283, k = 3.2, s = r * k * 0.62 * (0.8 + 0.3 * run.r()), q = 0.15 * r, r0 = 0.10 + 0.05 * r * (0.7 + 0.5 * run.r()); P.spawn(BOOK.puff, _c.x + Math.cos(a) * q, c.floor + 0.08, _c.z + Math.sin(a) * q, Math.cos(a) * s, 0.25 * run.r() * v * 0.2, Math.sin(a) * s, 0.8 + 0.7 * run.r() + dur, r0, r0 * 3.4, g[0], g[1], g[2], 0.34 * (0.5 + 0.5 * c.dusty), k, 0, 0.4, 0.15, 0, c.floor, 0, 0.05); }
      const m = Math.round(36 * scale * this.q * c.dusty); for (let i = 0; i < m; i++) { const a = run.r() * 6.283, s = v * (0.25 + 0.5 * run.r()); this.grains.spawn(KIND.grit, _c.x + Math.cos(a) * 0.2 * r, c.floor + 0.04, _c.z + Math.sin(a) * 0.2 * r, Math.cos(a) * s, 0.8 + 2.4 * run.r(), Math.sin(a) * s, 0.4 + 0.6 * run.r(), 0.002 + 0.004 * run.r(), g[0], g[1], g[2], c.floor, 0); }
    } catch (e) { this.oops('shockwave', e); }
  }
  oops(w, e) { if (this.warned.has(w)) return; this.warned.add(w); console.warn(`[fx] ${w}:`, e?.stack || e); }

  // ---------------------------------------------------------------- what the game tells us by itself
  wire() {
    const G = this.G, on = (n, f) => G.events?.on?.(n, (...a) => { try { f(...a); } catch (e) { this.oops(n, e); } }), o = { pos: V3(), dir: V3(), normal: UP, scale: 1, surface: null };
    const at = (p, d, s, surf) => { o.pos.copy(p); if (d) o.dir.copy(d); else o.dir.set(0, 0, 0); o.scale = s; o.surface = surf || null; return o; };
    on('player:step', (e) => { const P = G.player, p = e.pos || P?.pos; if (!p) return; const v = P?.speed ?? P?.vel?.length?.() ?? 3; if (v < 1.2) return; if (e.surface === 'water') this.burst('wet_splash', at(p, null, Math.min(0.5, 0.15 + v * 0.045))); else this.burst('dust_step', at(p, null, Math.min(1.5, 0.45 + v * 0.14), e.surface)); });
    on('player:land', (e) => { const p = e.pos || G.player?.pos, v = e.speed ?? 5; if (!p || v < 2.5) return; if (e.surface === 'water') this.burst('wet_splash', at(p, null, Math.min(1.4, v * 0.1))); else this.burst('dust_land', at(p, null, Math.min(1.7, 0.3 + v * 0.085), e.surface)); });
    for (const n of ['player:dodge', 'player:roll']) on(n, (e) => { const p = G.player?.pos; if (!p) return; this.burst('dust_slide', at(p, e?.dir, 1.25)); });
    on('player:heal', () => { const P = G.player; if (P?.root) this.attach('heal_light', P.root, { life: 1.1 }); }); on('diya:lit', (e) => { const p = e.pos || e.handle?.pos; if (p) this.burst('diya_lit', at(p, null, 1)); });
    on('vajra:reforged', (e) => { const p = e.pos || G.vajra?.pos; if (p && G.time.t > 1) this.burst('rudra_arc', at(p, null, 1.1)); }); on('lightning', (e) => { if (!e?.fx) this.seenFlash = G.time.t; });
    on('mood:change', (e) => this.ambient.set(e.name, e.seconds || 0)); on('settings:changed', () => { this.options(); this.tier(); }); on('render:quality', () => this.tier()); on('player:teleport', () => this.clear(false)); on('chapter:leave', (e) => { if (!e.near) this.clear(false); });
  }
  /** The fires nearest to the camera get real flames instead of the lamp sprites. */
  upgrade(dt) {
    this.upT -= dt; const e = this.G.camera.matrixWorld.elements, L = this.G.world?.lights?.list; for (const u of this.up) if (u.fire) u.fire.set({ k: u.L.k > 0.02 ? Math.sqrt(u.L.k) * (0.85 + 0.15 * u.L.f) : 0 }); if (this.upT > 0 || !L) return; this.upT = UPG; const max = this.q < 0.5 ? 3 : 8, D = (l) => Math.hypot(l.pos.x - e[12], l.pos.y - e[13], l.pos.z - e[14]);
    for (let i = this.up.length - 1; i >= 0; i--) { const u = this.up[i]; if (u.L.removed || D(u.L) > 48 || !L.includes(u.L)) { u.h.stop(0.3); u.L.flame = true; this.up.splice(i, 1); } } if (this.up.length >= max) return;
    for (const l of L) { if (l.type !== 'fire' || !l.flame || l.size <= 0.12 || l.k <= 0 || this.up.length >= max || D(l) > 42) continue; const big = l.size > 0.9, h = this.attach(big ? 'yajna_fire' : 'torch_fire', () => l.pos, { scale: l.size / (big ? 1.5 : 0.65), height: l.size * 0.92, radius: l.size * (big ? 0.27 : 0.16), light: false }); l.flame = false; this.up.push({ L: l, h, fire: null }); }
  }

  // ---------------------------------------------------------------- frame
  update(dt) {
    if (!this.ready) return; const G = this.G, w = G.render?.env?.state?.wind, k = 1 + 0.35 * (G.render?.env?.state?.gust ?? 0) * Math.sin(G.time.t * 0.7) * Math.sin(G.time.t * 0.23 + 1); if (w) this.wind.set(w[0] ?? w.x ?? 0, w[1] ?? w.y ?? 0, w[2] ?? w.z ?? 0).multiplyScalar(k); this.tier();
    this.gallery?.update(dt); this.fields.update(dt); this.grains.nf = this.fields.n; this.upgrade(dt); this.run.update(dt); this.grains.update(dt); this.puffs.update(Math.min(dt, 0.1), this.wind.x, this.wind.y, this.wind.z, G.time.t); this.bolts.update(dt); this.trails.update(dt); this.fires.update(dt, this.wind); this.debris.update(Math.min(dt, 0.25)); this.decals.update(dt); this.waves.update(dt); this.ambient.update(dt, this.wind);
  }
  /** In the 'pre' stage: every animated thing has been placed by now. */
  prepare(ctx) { this.shared(); U.tLinDepth.value = ctx.linDepth; const M = this.G.render.get?.('exposure'); U.tMeter.value = M?.__on ? M.st?.[M.i]?.texture || null : null; U.uFxT.value = this.G.time.t % 3600; this.grains.step(ctx); this.bolts.fill(); this.trails.fill(); this.fires.fill(ctx.camera); }
  clear(all = true) { if (!this.ready) return; this.puffs.clear(); this.grains.clear(); this.bolts.clear(); this.debris.clear(); this.waves.clear(); if (all) { this.trails.clear(); this.decals.clear(); this.run.clear(); this.fires.clear(); for (const u of this.up) u.L.flame = true; this.up.length = 0; } }
  debugState() { if (!this.ready) return { ready: false }; return { grains: this.grains.stats.live, lost: this.grains.stats.lost, puffs: this.puffs.n, fires: this.fires.list.length, bolts: this.bolts.list.length, trails: this.trails.on.length, marks: this.decals.n, chunks: this.debris.live, loops: this.run.list.length, bursts: this.stats.bursts, unknown: [...this.unknown], books: !!U.tBookA.value }; }
}
const NONE = Object.freeze({ id: 'none', on: false, stop() {}, remove() {}, set() { return NONE; } });
export { ALIAS };
