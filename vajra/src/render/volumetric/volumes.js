// G.render.fog: everything placed in the air by hand or by things that move, and its journey into the froxel volume.
//
//   addBox({ pos, size:[x,y,z], rotY=0, density, color=[1,1,1], falloff=.35, noise=1, scale=1, rise=0, chapter, fade=0 }) -> handle
//   addSphere({ pos, radius, density, color, falloff=.8, noise=1, scale=1, rise=0, chapter, fade })              pos: [x,y,z] | Vector3 | Object3D (followed)
//   addPlume({ pos, height=3, radius=.16, density=1.2, color, rise=.5, chapter })     a thread of smoke; drawn by passes/localfog.js where quality allows, else a soft column in the volume
//   addHeat({ pos, size:[x,y,z], strength=1, chapter })                                shimmer over slag and fire (localfog.js) with a little lit haze
//       density: extinction per metre (0.02 thin haze, 0.1 mist, 0.5 smoke). falloff: soft share of the half size, 0..1. noise: 0 even, 1 patchy, 2+ torn. scale: size of the features. rise: m/s upwards.
//       handle: set({...}), remove(fadeSeconds=1), k (current presence 0..1)
//   puff({ pos, vel=[0,0,0], radius=.5, density=.2, life=2, grow=1, color, chapter })  one breath of dust that spreads, drifts with the wind and thins out
//   track(target, { radius=.5, strength=1 }) -> stop()       target {pos, vel?, alive?} | Object3D: leaves a dust wake when it runs and parts the mist. The player, enemies and boss are tracked by themselves
//   set({ mist, dust, haze, ... }, seconds)                  bend the mood's air, see volumetric/air.js        air: the values in force
//   clear(chapter?)      glsl, uniforms: fogSample / fogApply / fogAdditive for transparent shaders (volumetric/glsl.js)
//   stats
// Lights: the renderer's own real lights are walked per froxel (volumetrics.js). Every other burning lamp of G.world.lights is splatted here, so four hundred diyas each have their own halo in the mist.
import * as THREE from 'three';
import { FOG_SAMPLE, FOG_K } from './glsl.js';
import { Air } from './air.js';

const S = 24, MAX = 4096, W = 64; // floats per instance, instances, wake breaths
const T_LIGHT = 0, T_SPHERE = 1, T_BOX = 2;
const _v = new THREE.Vector3(), _w = new THREE.Vector3(), WHITE = [1, 1, 1];
const vec = (o, v) => (v.isVector3 ? o.copy(v) : Array.isArray(v) ? o.fromArray(v) : o.set(v.x, v.y, v.z));

export class FogVolumes {
  constructor(p, G) {
    this.p = p; this.G = G; this.air = null; this.airCtl = new Air(G); this.list = []; this.plumes = []; this.heats = []; this.auto = []; this.tracks = new Map(); this.rise = 0; this.glsl = FOG_SAMPLE;
    const V4 = () => ({ value: new THREE.Vector4() }); this.uniforms = { tFog: { value: null }, uFogGrid: V4(), uFogSlice: V4(), uFogAtl: V4(), uFogPx: V4() }; this.uniforms.uFogGrid.value.set(2, 2, 2, 1); this.uniforms.uFogSlice.value.set(4, 0.05, 20, 160);
    this.wake = Array.from({ length: W }, () => ({ pos: new THREE.Vector3(), vel: new THREE.Vector3(), r0: 0, r: 0, d: 0, t: 1, life: 1, grow: 1, col: [1, 1, 1], on: false })); this.wi = 0;
    this.data = new Float32Array(MAX * S); this.n = 0; this.cap = MAX; this.buf = new THREE.InstancedInterleavedBuffer(this.data, S); this.buf.setUsage(THREE.DynamicDrawUsage);
    const g = this.geo = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]); ['aRect', 'aInfo', 'aA', 'aB', 'aC', 'aD'].forEach((n, i) => g.setAttribute(n, new THREE.InterleavedBufferAttribute(this.buf, 4, i * 4))); g.instanceCount = 0;
    this.stats = { volumes: 0, wakes: 0, lamps: 0, instances: 0, plumes: 0 }; this.seen = new Map();
    const E = G.events; E.on('chapter:enter', ({ id }) => { for (const v of this.all()) if (v.chapter !== undefined && Math.abs(v.chapter - id) > 1) v.remove(0); });
    E.on('player:land', (e) => { const P = G.player?.pos; if (P && (e?.speed ?? 5) > 3) this.ring(P, Math.min(1, (e?.speed ?? 5) / 14)); }); for (const n of ['player:dodge', 'player:roll']) E.on(n, () => { const P = G.player; if (P?.pos) this.breath(P.pos, P.vel, 0.7, 1.4); });
    E.on('enemy:death', (e) => { const q = e?.pos || e?.e?.pos; if (q) for (let i = 0; i < 3; i++) this.puff({ pos: [q.x + (i - 1) * 0.3, q.y + 0.4 + i * 0.35, q.z], radius: 0.45, density: 0.35, life: 2.6, grow: 1.3, color: [0.8, 0.66, 0.5] }); });
  }
  *all() { yield* this.list; yield* this.plumes; yield* this.heats; }
  _add(arr, o, d) {
    const v = { ...d, ...o, chapter: o.chapter ?? this.G.world?.building ?? undefined, obj: o.pos?.isObject3D ? o.pos : null, pos: new THREE.Vector3(), k: o.fade ? 0 : 1, to: 1, rate: o.fade ? 1 / o.fade : 1e3, seed: (arr.length * 0.61803) % 1 };
    if (v.obj) v.pos.setFromMatrixPosition(v.obj.matrixWorld); else vec(v.pos, o.pos || WHITE); arr.push(v);
    v.set = (p) => { for (const k in p) if (k === 'pos') { if (p.pos.isObject3D) v.obj = p.pos; else { v.obj = null; vec(v.pos, p.pos); } } else v[k] = p[k]; return v; };
    v.remove = (sec = 1) => { v.to = 0; v.gone = true; v.rate = 1 / Math.max(sec, 1e-3); if (sec <= 0) { const i = arr.indexOf(v); if (i >= 0) arr.splice(i, 1); } }; return v;
  }
  addSphere(o) { return this._add(this.list, o, { type: T_SPHERE, radius: 2, density: 0.05, color: WHITE, falloff: 0.8, noise: 1, scale: 1, rise: 0 }); }
  addBox(o) { return this._add(this.list, o, { type: T_BOX, size: [4, 2, 4], rotY: 0, density: 0.05, color: WHITE, falloff: 0.35, noise: 1, scale: 1, rise: 0 }); }
  addPlume(o) { return this._add(this.plumes, o, { height: 3, radius: 0.16, density: 1.2, color: [0.92, 0.95, 1], rise: 0.5 }); }
  addHeat(o) { return this._add(this.heats, o, { size: [3, 2, 3], strength: 1 }); }
  clear(ch) { for (const v of [...this.all()]) if (ch === undefined || v.chapter === ch) v.remove(0); }
  set(o, sec = 0) { this.airCtl.set(o, sec); }
  puff(o) { const w = this.wake[(this.wi = (this.wi + 1) % W)]; vec(w.pos, o.pos); if (o.vel) vec(w.vel, o.vel); else w.vel.set(0, 0, 0); w.r0 = o.radius ?? 0.5; w.d = o.density ?? 0.2; w.t = 0; w.life = o.life ?? 2; w.grow = o.grow ?? 1; const c = o.color || WHITE; w.col[0] = c[0]; w.col[1] = c[1]; w.col[2] = c[2]; w.on = true; return w; }
  /** Dust kicked up by feet, only where there is dust to kick. */
  breath(p, v, r, k) { const a = this.air, dry = Math.max(0, 1 - 2.5 * (this.G.render?.env?.state?.wetness || 0)), d = 1.5 * k * dry * Math.min(1.5, 0.12 + (a?.dust || 0) * 120); if (d < 0.01) return; const R = this.G.time.t * 7.3; _w.set((v?.x || 0) * 0.22 + Math.sin(R) * 0.25, 0.35, (v?.z || 0) * 0.22 + Math.cos(R * 1.3) * 0.25); this.puff({ pos: _v.set(p.x + Math.sin(R * 2.1) * 0.12, p.y + 0.12, p.z + Math.cos(R * 1.7) * 0.12), vel: _w, radius: r * 0.55, density: d, life: 2.3, grow: 0.95, color: DUST }); }
  ring(p, k) { for (let i = 0; i < 5; i++) { const a = i * 1.2566; _w.set(Math.cos(a) * 1.8, 0.25, Math.sin(a) * 1.8); this.breath({ x: p.x + Math.cos(a) * 0.35, y: p.y, z: p.z + Math.sin(a) * 0.35 }, { x: _w.x * 4, z: _w.z * 4 }, 0.8, 1.2 * k); } }
  track(t, o = {}) { const e = { t, radius: o.radius ?? 0.5, strength: o.strength ?? 1, last: new THREE.Vector3(1e9, 0, 0), pos: new THREE.Vector3(), vel: new THREE.Vector3(), way: 0, fixed: true, seen: 0 }; this.tracks.set(t, e); return () => this.tracks.delete(t); }
  _auto(t, r, k) { if (!t || !t.pos) return; let e = this.tracks.get(t); if (!e) { this.track(t, { radius: r, strength: k }); e = this.tracks.get(t); e.fixed = false; } e.seen = this.tick; }
  _follow(dt) {
    const G = this.G; this.tick = (this.tick || 0) + 1; this._auto(G.player, 0.45, 1); const L = G.enemies?.list || G.enemies?.active || G.enemies?.all; if (L && L[Symbol.iterator]) for (const e of L) if (e && e.alive !== false) this._auto(e, (e.radius || 0.4) * 1.1, 1); const B = G.boss?.current || G.boss?.active; if (B?.pos) this._auto(B, B.radius || 1.2, 2.2);
    for (const [t, e] of this.tracks) { if (!e.fixed && e.seen !== this.tick) { this.tracks.delete(t); continue; } if (t.isObject3D) e.pos.setFromMatrixPosition(t.matrixWorld); else if (t.pos) vec(e.pos, t.pos); else continue;
      const far = e.last.distanceToSquared(e.pos); if (far > 9 || dt <= 0) { if (far > 9) { e.last.copy(e.pos); e.vel.set(0, 0, 0); } continue; } _v.subVectors(e.pos, e.last).multiplyScalar(1 / dt); e.vel.lerp(_v, 1 - Math.exp(-dt * 12)); e.last.copy(e.pos); const sp = Math.hypot(e.vel.x, e.vel.z);
      if (sp > 2.2 && Math.abs(e.vel.y) < 2.5) { e.way += sp * dt; if (e.way > 0.85) { e.way = 0; this.breath(e.pos, e.vel, e.radius * 1.5, e.strength * Math.min(1.4, sp / 5)); } } }
  }
  /** Smoke over the lamps nearest to the camera, when the mood asks for incense. */
  _incense(cam, dt) {
    const L = this.G.world?.lights?.list, want = this.air.incense; this._it = (this._it ?? 0) - dt; if (this._it > 0) return; this._it = 0.5; const pick = []; if (L && want > 0.02) for (const l of L) { if (!l.flame || l.k < 0.3 || l.obj) continue; const big = l.type === 'fire', d = l.pos.distanceTo(cam); if (d > 30) continue; if (!big && (l.id * 37) % 5) continue; pick.push([d - (big ? 12 : 0), l]); }
    pick.sort((a, b) => a[0] - b[0]); const n = Math.min(4, pick.length); for (const v of this.auto) v.keep = false;
    for (let i = 0; i < n; i++) { const l = pick[i][1]; let v = this.auto.find((q) => q.lamp === l); if (!v) { const big = l.type === 'fire'; v = this.addPlume({ pos: [l.pos.x, l.pos.y + (big ? l.size * 0.9 : 0.1), l.pos.z], height: big ? 6 : 2.6, radius: big ? 0.35 : 0.07, density: (big ? 0.7 : 1.5) * want, color: big ? [0.62, 0.6, 0.6] : [0.88, 0.93, 1], fade: 2, chapter: l.chapter }); v.lamp = l; this.auto.push(v); } v.keep = true; }
    this.auto = this.auto.filter((v) => { if (v.keep) return true; v.remove(2); return false; });
  }

  /** Per rendered frame, before the volume is filled. dt: game seconds. */
  update(ctx, dt, grid, caps) {
    this.air = this.airCtl.update(dt); this.rise += dt; const wind = ctx.env.state.wind, cam = ctx.cameraPos; this._follow(dt); this._incense(cam, dt); this.n = 0; this.cap = Math.min(MAX, caps.instances); const st = this.stats; st.volumes = st.wakes = st.lamps = 0;
    const m = this.m = ctx.viewMatrix.elements, P = ctx.projMatrix.elements; this.tx = 1 / P[0]; this.ty = 1 / P[5]; this.grid = grid;
    for (const arr of [this.list, this.plumes, this.heats]) for (let i = arr.length - 1; i >= 0; i--) { const v = arr[i]; if (v.k !== v.to) { const s = v.rate * Math.max(dt, 0); v.k = v.to > v.k ? Math.min(1, v.k + s) : Math.max(0, v.k - s); } if (v.gone && v.k <= 0) { arr.splice(i, 1); continue; } if (v.obj) v.pos.setFromMatrixPosition(v.obj.matrixWorld); }
    for (const v of this.list) { const c = v.color, d = v.density * v.k; if (Math.abs(d) < 1e-5) continue; st.volumes++; if (v.type === T_BOX) { const s = v.size; this.put(T_BOX, v.pos, 0.5 * Math.hypot(s[0], s[1], s[2]), v.rotY, c, d, s[0] / 2, s[1] / 2, s[2] / 2, v.falloff, v.noise, v.scale, v.rise * this.rise, v.seed); } else this.put(T_SPHERE, v.pos, v.radius, v.radius, c, d, 0, 0, 0, v.falloff, v.noise, v.scale, v.rise * this.rise, v.seed); }
    if (!caps.plumes) for (const v of this.plumes) { const d = v.density * v.k * 0.25, h = v.height; _v.set(v.pos.x, v.pos.y + h * 0.5, v.pos.z); this.put(T_BOX, _v, h * 0.6, 0, v.color, d, v.radius * 2.5, h * 0.5, v.radius * 2.5, 1, 1.5, 2.5, v.rise * this.rise, v.seed); }
    for (const v of this.heats) { const s = v.size; _v.set(v.pos.x, v.pos.y + s[1] * 0.5, v.pos.z); this.put(T_BOX, _v, 0.5 * Math.hypot(s[0], s[1], s[2]), 0, HAZE, 0.05 * v.strength * v.k, s[0] / 2, s[1] / 2, s[2] / 2, 0.9, 1.6, 1.8, 1.1 * this.rise, v.seed); }
    for (const w of this.wake) { if (!w.on) continue; w.t += dt; const u = w.t / w.life; if (u >= 1) { w.on = false; continue; } const drag = Math.exp(-dt * 1.8); w.vel.multiplyScalar(drag); w.pos.x += (w.vel.x + wind[0] * 0.25 * u) * dt; w.pos.y += (w.vel.y + 0.12) * dt; w.pos.z += (w.vel.z + wind[2] * 0.25 * u) * dt; w.r = w.r0 + w.grow * Math.sqrt(u); const f = Math.pow(1 - u, 1.6) * Math.min(1, w.t * 8), g = w.r0 / w.r; st.wakes++; this.put(T_SPHERE, w.pos, w.r, w.r, w.col, w.d * f * Math.pow(g, 1.4), 0, 0, 0, 1, 1.2, 2.2, w.t * 0.3, (w.r0 * 7.7) % 1); }
    if (this.air.mist > 0.002) for (const e of this.tracks.values()) { const sp = Math.hypot(e.vel.x, e.vel.z), d = -Math.min(0.9, 0.25 + sp * 0.12) * this.air.mist; _v.copy(e.pos); _v.y += 0.5; this.put(T_SPHERE, _v, e.radius * 2.6, e.radius * 2.6, WHITE, d, 0, 0, 0, 1, 0, 1, 0, 0); } // bodies part the mist
    this.lamps(cam, m, caps); st.instances = this.n; st.plumes = this.plumes.length; if (this.n) { this.buf.clearUpdateRanges(); this.buf.addUpdateRange(0, this.n * S); this.buf.needsUpdate = true; } this.geo.instanceCount = this.n; return this.n;
  }
  /** Lamps without a real light. Those that have one are marked by the pass first (l.__vol = frame). */
  lamps(cam, m, caps) {
    const L = this.G.world?.lights, F = this.p.frame, gain = this.air.lamp; if (!L?.list) return; const hid = L.hidden; let n = 0;
    for (const l of L.list) { if (n >= caps.lamps) break; if (l.k <= 0 || l.intensity <= 0 || l.type === 'spot' || hid?.has(l.chapter) || l.__vol === F) continue; const p = l.pos, x = p.x, y = p.y + l.lift, z = p.z, d = -(m[2] * x + m[6] * y + m[10] * z + m[14]), I = l.intensity * l.k * l.f, R = Math.min(l.radius, 1.2 + 2.1 * Math.sqrt(I)); if (d < -R || d > this.grid.far + R) continue;
      _v.set(x, y, z); const c = l.color; if (this.put(T_LIGHT, _v, R, R, c, I * gain, l.source * l.source, 0, 0, 0, 0, 0, 0, 0)) n++; }
    this.stats.lamps = n;
  }
  /** One instance per slice the bounding sphere touches, each a rectangle in that slice's atlas tile. */
  put(type, c, R, w, col, d, cx, cy, cz, fall, noise, scale, off, seed) {
    const m = this.m, g = this.grid, x = m[0] * c.x + m[4] * c.y + m[8] * c.z + m[12], y = m[1] * c.x + m[5] * c.y + m[9] * c.z + m[13], z = -(m[2] * c.x + m[6] * c.y + m[10] * c.z + m[14]); if (z + R <= 0.02 || z - R >= g.far) return 0;
    const s0 = Math.max(0, Math.floor(g.slice(Math.max(0, z - R)))), s1 = Math.min(g.n - 1, Math.floor(g.slice(z + R))), D = this.data; let k = 0;
    for (let s = s0; s <= s1 && this.n < this.cap; s++) {
      const a = Math.max(g.z(s), 0.05), b = g.z(s + 1), dz = z < a ? a - z : z > b ? z - b : 0, r2 = R * R - dz * dz; if (r2 <= 0) continue; const r = Math.sqrt(r2), za = Math.max(a, z - R), zb = Math.min(b, z + R);
      const X0 = x - r, X1 = x + r, Y0 = y - r, Y1 = y + r, tx = this.tx, ty = this.ty; let l = X0 / ((X0 < 0 ? za : zb) * tx), h = X1 / ((X1 > 0 ? za : zb) * tx), t = Y0 / ((Y0 < 0 ? za : zb) * ty), u = Y1 / ((Y1 > 0 ? za : zb) * ty);
      l = Math.max(0, Math.floor((l * 0.5 + 0.5) * g.w - 0.5)); h = Math.min(g.w, Math.ceil((h * 0.5 + 0.5) * g.w + 0.5)); t = Math.max(0, Math.floor((t * 0.5 + 0.5) * g.h - 0.5)); u = Math.min(g.h, Math.ceil((u * 0.5 + 0.5) * g.h + 0.5)); if (h <= l || u <= t) continue;
      const o = this.n++ * S, tcx = (s % g.cols) * g.w, tcy = Math.floor(s / g.cols) * g.h; D[o] = (tcx + l) * g.ax; D[o + 1] = (tcy + t) * g.ay; D[o + 2] = (tcx + h) * g.ax; D[o + 3] = (tcy + u) * g.ay; D[o + 4] = type; D[o + 5] = off; D[o + 6] = seed; D[o + 7] = scale;
      D[o + 8] = c.x; D[o + 9] = c.y; D[o + 10] = c.z; D[o + 11] = w; D[o + 12] = col[0] * d; D[o + 13] = col[1] * d; D[o + 14] = col[2] * d; D[o + 15] = type === T_LIGHT ? cx : d; D[o + 16] = cx; D[o + 17] = cy; D[o + 18] = cz; D[o + 19] = 0; D[o + 20] = fall; D[o + 21] = noise; D[o + 22] = 0; D[o + 23] = 0; k++;
    }
    return k;
  }
  dispose() { this.geo.dispose(); }
}
const DUST = [0.95, 0.80, 0.62], HAZE = [0.9, 0.82, 0.75];

/** Atlas layout and slice distribution. */
export class Grid {
  constructor() { this.w = this.h = this.n = 0; }
  /** a: metres over which slices stay nearly even before they grow with distance. */
  set(w, h, n, far, a = 4) {
    let cols = 1, best = 1e9; for (let c = 1; c <= n; c++) { if (n % c) continue; const e = Math.abs(Math.log((c * w) / ((n / c) * h))); if (e < best && c * w <= 4096 && (n / c) * h <= 4096) { best = e; cols = c; } }
    const same = this.w === w && this.h === h && this.n === n && this.far === far; this.w = w; this.h = h; this.n = n; this.far = far; this.cols = cols; this.rows = n / cols; this.a = a; this.b = Math.log(1 + far / a) / n; this.W = w * cols; this.H = h * this.rows; this.ax = 1 / this.W; this.ay = 1 / this.H; return !same;
  }
  z(s) { return this.a * (Math.exp(this.b * s) - 1); }
  slice(z) { return Math.log(1 + Math.max(z, 0) / this.a) / this.b; }
  write(u, rw, rh, on) { u.uFogGrid.value.set(this.w, this.h, this.n, this.cols); u.uFogSlice.value.set(this.a, this.b, 1 / this.b, this.far); u.uFogAtl.value.set(this.ax, this.ay, 1 / this.cols, 1 / this.rows); u.uFogPx.value.set(1 / rw, 1 / rh, on ? 1 : 0, 0); }
}
export { FOG_K };
