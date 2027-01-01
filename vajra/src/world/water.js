// Bodies of water: shape, level, flow, what floats on them and what stirs them. Shading, ripples and caustics: render/passes/water.js, which makes the one instance (G.water). Seven rivers: rivers.js.
//
//   const pool = G.world.water({ kind: 'pool', rect: [x0, z0, x1, z1], level: -24.6, depth: 3, look: 'black' })       returns the body itself
//   kind   'pool'   still: rect | pos + size [w, d] | pos + radius | polygon [[x, z], ...]      'river'  path [[x, y, z, halfWidth], ...] upstream to downstream, y = surface
//          'fall'   pos (lip), dir [x, z], width, height (drop), speed: a free-falling sheet     'slag'   molten stone, any of the shapes above
//   look   'black' (stepwell) | 'river' (snow melt) | 'clear' | 'silt' | { absorb: [r,g,b] 1/m, silt: [r,g,b] albedo of what hangs in it }
//   more   depth, wave [rms slope of 4 m waves, of 1.5 m waves], foam 0..1, white 0..1 (falls), edgeFoam, wet (height of the dark band, m), caustics 0..1, rough, refract, f0 (0.02 is water, 0.034 the black pool), speed, front, ripples: false
//          slag: heat (gain), crust 0..1, scale, speed
//   body.rise(level, seconds) -> Promise     body.setLevel(y)     body.fill(metres | 1 = all, seconds) -> Promise: the front of a river runs down its bed      body.remove()
//   body.agitate 0..1: choppiness, decays by itself (rise() raises it)     body.contains(x, z)     body.level is always the height shown, ray tracing reads it too
//   G.water.ripple({x, z}, strength = 0.02, radius = 0.18)    a push on the surface. A foot 0.02, a body 0.15, a giant 0.5 (strength in metres of water)
//   G.water.stir(target, radius = 0.25) -> handle             target: Object3D or {x,y,z}; leaves a wake wherever it touches a surface. handle.remove()
//   G.water.drip({ pos: [x, z] | body, rate = 1.2, strength }) -> handle    drops falling in
//   G.water.levelAt(x, z) -> y | null    G.water.surface(x, z, out) -> out {y, nx, nz, body}    G.water.below(x, y, z) -> body | null
//   G.water.float(object, { draft = 0, tilt = 1, drift = 1, radius = 0.15, body }) -> handle        keeps an object on the surface: bobs, tilts, drifts, stays inside. handle.remove()
//   G.water.lotus({ body, n = 9, pads = 5, seed, rect, color, chapter }) -> handle                  flowers and pads, two draw calls
//   G.water.diyas({ body, n = 12, seed, rect, chapter, lit = true }) -> handle                      leaf boats with a flame each (G.world.light type 'diya')
// Feet (player:step, enemy:step, boss:step), landings, thrown vajra and the falling asura of chapter 2 stir the nearest surface without being asked.
import * as THREE from 'three';
import { sevenRivers } from './rivers.js';

export const NWAVE = 32;
const TILE = 4, clamp = (v, a, b) => Math.min(b, Math.max(a, v)), smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }, CW = 1.55;
export const rng = (seed) => { let a = (seed * 2654435761) >>> 0 || 1; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };

/** 32 waves that fit the 4 m tile, each at its own real speed, slopes summing to rms 1. Equal slope per octave down to about 20 cm, then less. */
export function waveTable() {
  const r = rng(11), W = []; let sum = 0; const seen = new Set();
  for (let i = 0; i < NWAVE; i++) { let nx, nz, k; do { const u = (i + r()) / NWAVE, m = 1.1 * Math.pow(24, u), a = r() * Math.PI * 2; nx = Math.round(Math.cos(a) * m); nz = Math.round(Math.sin(a) * m); k = nx + ',' + nz; } while ((!nx && !nz) || seen.has(k)); seen.add(k);
    const K = (2 * Math.PI / TILE) * Math.hypot(nx, nz), w = Math.sqrt(9.81 * K + 7.3e-5 * K * K * K), s = (0.75 + 0.5 * r()) / (1 + (K / 26) ** 2); sum += s * s / 2; W.push({ nx, nz, w, p: r() * 6.283, s, K }); }
  const k = 1 / Math.sqrt(sum); for (const w of W) w.s *= k; return W;
}
const LOOKS = {
  black: { absorb: [1.55, 0.98, 0.9], silt: [0.007, 0.012, 0.011], wave: [0.0020, 0.0016], f0: 0.034, rough: 0.02 }, clear: { absorb: [0.42, 0.10, 0.07], silt: [0.03, 0.07, 0.075], wave: [0.02, 0.02] },
  river: { absorb: [0.92, 0.46, 0.43], silt: [0.075, 0.108, 0.094], wave: [0.085, 0.075] }, silt: { absorb: [1.1, 1.25, 1.8], silt: [0.34, 0.27, 0.18], wave: [0.03, 0.03] },
};
const KIND = { pool: { depth: 3, still: true }, river: { depth: 1.2, flow: true, look: 'river', speed: 1.8, foam: 0.8, white: 1 }, fall: { depth: 0.3, flow: true, look: 'river', speed: 4, foam: 0.5, white: 1.15 }, slag: { depth: 0.3, speed: 0.12, look: 'black' } };
const _o = {}, _q = new THREE.Quaternion(), _e = new THREE.Euler(), _m = new THREE.Matrix4(), _p = new THREE.Vector3(), _s = new THREE.Vector3();

export default class Water {
  constructor(G, pass) { this.G = G; this.pass = pass; this.bodies = []; this.focus = { x: 0, y: 0, z: 0 }; this.stirs = []; this.floats = []; this.groups = []; this.drips = []; this.rings = []; this.waves = waveTable(); this.t = 0; this.listen(); }

  // ---- bodies
  /** Called by G.world.water() (or directly). The object passed in becomes the body. Returns a handle for world.js */
  add(w) {
    const K = KIND[w.kind] || KIND.pool, L = typeof w.look === 'object' ? { ...LOOKS[K.look || 'black'], ...w.look } : LOOKS[w.look || K.look || 'black'] || LOOKS.black; w.kind = KIND[w.kind] ? w.kind : 'pool'; w.raw = true;
    const d = (k, v) => { if (w[k] === undefined || w[k] === null) w[k] = v; }; for (const k in K) if (k !== 'look' && k !== 'still' && k !== 'flow') d(k, K[k]); d('absorb', L.absorb); d('silt', L.silt); if (!Array.isArray(w.wave)) w.wave = typeof w.wave === 'number' ? [w.wave, w.wave] : L.wave;
    d('f0', L.f0 || 0.02); d('rough', L.rough || 0.03); d('refract', 1); d('edgeFoam', w.kind === 'pool' ? 0.25 : 0.8); d('wet', w.kind === 'pool' ? 0.22 : 0.3); d('wetK', 1); d('caustics', 0.85); d('foam', 0.6); d('white', 1); d('heat', 7); d('crust', 0.8); d('scale', 1); d('speed', 0); w.agitate = w.agitate || 0; w.visible = w.visible !== false; w.seed = w.seed || 1;
    if (w.kind === 'fall' && !w.path) w.path = jet(w); w.flow = !!w.path && w.path.length > 1; w.still = !w.flow;
    if (w.flow) { this.ribbon(w); } else { this.sheet(w); if (w.kind === 'slag') w.path = []; /* ray tracing takes anything without a path for still water */ }
    w.prevLevel = w.level; w.tw = null; w.contains = (x, z) => this.contains(w, x, z); w.setLevel = (y) => { w.tw = null; w.level = w.prevLevel = y; this.place(w); };
    w.rise = (to, sec = 8) => new Promise((ok) => { w.tw?.ok?.(); w.tw = null; if (!(sec > 0)) { w.level = to; this.place(w); return ok(w); } w.tw = { a: w.level, b: to, t: 0, d: sec, ok: () => ok(w) }; });
    w.fill = (to = 1, sec = 10) => new Promise((ok) => { const T = to <= 1 ? to * (w.length + 12) : to; w.fw?.ok?.(); w.fw = null; if (!(sec > 0)) { w.front = T; return ok(w); } w.fw = { a: w.front, b: T, t: 0, d: sec, ok: () => ok(w) }; });
    w.remove ||= () => this.drop(w); this.bodies.push(w); this.pass.attach(w); return { remove: () => this.drop(w) };
  }
  drop(w) { const i = this.bodies.indexOf(w); if (i < 0) return; this.bodies.splice(i, 1); this.pass.detach(w); for (const L of [this.floats, this.groups, this.drips]) for (const h of L.slice()) if (h.body === w) h.remove(); w.tw?.ok?.(); w.fw?.ok?.(); }
  contains(w, x, z, pad = 0) {
    if (x < w.min[0] - pad || z < w.min[1] - pad || x > w.max[0] + pad || z > w.max[1] + pad) return false; if (w.radius) return Math.hypot(x - w.cx, z - w.cz) <= w.radius + pad;
    if (w.polygon && !w.flow) { let c = false; const P = w.polygon; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const a = P[i], b = P[j]; if ((a[1] > z) !== (b[1] > z) && x < (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return c; }
    return w.flow ? !!this.station(w, x, z) : true;
  }
  /** Nearest point of a river's centre line: {i, t, d, y} when within the banks. */
  station(w, x, z) {
    const S = w.samples; let best = 1e9, bi = -1, bt = 0; for (let i = 0; i < S.length - 1; i++) { const a = S[i]; if (Math.abs(a.x - x) > 60 || Math.abs(a.z - z) > 60) continue; const b = S[i + 1], dx = b.x - a.x, dz = b.z - a.z, t = clamp(((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz || 1), 0, 1), d = (a.x + dx * t - x) ** 2 + (a.z + dz * t - z) ** 2; if (d < best) { best = d; bi = i; bt = t; } }
    if (bi < 0) return null; const a = S[bi], b = S[bi + 1], W = a.w + (b.w - a.w) * bt; if (best > W * W) return null; const R = (this._st ||= {}); R.i = bi; R.t = bt; R.d = Math.sqrt(best); R.y = a.y + (b.y - a.y) * bt; R.v = a.v + (b.v - a.v) * bt; R.sp = a.sp; R.tx = (b.x - a.x); R.tz = (b.z - a.z); const l = Math.hypot(R.tx, R.tz) || 1; R.tx /= l; R.tz /= l; return R;
  }
  sheet(w) {
    const p = w.pos || w.center, px = p ? (p.x ?? p[0]) : 0, pz = p ? (p.z ?? p[p.length - 1]) : 0; w.level ??= w.y ?? (p ? (p.y ?? (p.length > 2 ? p[1] : 0)) : 0); let g;
    if (w.radius) { w.cx = px; w.cz = pz; w.rect = [px - w.radius, pz - w.radius, px + w.radius, pz + w.radius]; const inner = w.inner || 0; g = new THREE.RingGeometry(inner || 1e-3, w.radius, 72, 14); g.rotateX(-Math.PI / 2); g.translate(px, 0, pz); }
    else if (w.polygon) { const P = w.polygon.map((q) => new THREE.Vector2(q.x ?? q[0], q.z ?? q.y ?? q[1])), T = THREE.ShapeUtils.triangulateShape(P, []), up = THREE.ShapeUtils.area(P) > 0; w.polygon = P.map((q) => [q.x, q.y]); g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P.flatMap((q) => [q.x, 0, q.y]), 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(P.flatMap(() => [0, 1, 0]), 3)); g.setIndex(T.flatMap((t) => (up ? [t[0], t[2], t[1]] : t))); w.rect = [Math.min(...P.map((q) => q.x)), Math.min(...P.map((q) => q.y)), Math.max(...P.map((q) => q.x)), Math.max(...P.map((q) => q.y))]; }
    else { if (!w.rect) { const s = w.size || [14, 14], sx = s.x ?? s[0] ?? s, sz = s.y ?? s[1] ?? sx; w.rect = [px - sx / 2, pz - sz / 2, px + sx / 2, pz + sz / 2]; } const [a, b, c, d] = w.rect, n = (l) => clamp(Math.round(l / 0.16), 8, 112); g = new THREE.PlaneGeometry(c - a, d - b, n(c - a), n(d - b)); g.rotateX(-Math.PI / 2); g.translate((a + c) / 2, 0, (b + d) / 2); }
    w.min = [w.rect[0], w.rect[1]]; w.max = [w.rect[2], w.rect[3]]; for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k); w.geometry = g; w.front = w.length = 0; w.sphere = new THREE.Sphere(new THREE.Vector3((w.min[0] + w.max[0]) / 2, w.level, (w.min[1] + w.max[1]) / 2), Math.hypot(w.max[0] - w.min[0], w.max[1] - w.min[1]) / 2 + 0.6);
  }
  /** A river: one strip of cross-sections. y of the path is the surface. */
  ribbon(w) {
    const P = w.path.map((q) => (q.x !== undefined ? { ...q, w: q.w ?? w.width ?? 3 } : { x: q[0], y: q[1], z: q[2], w: q[3] ?? w.width ?? 3, sp: q[4] })), n = P.length, C = w.segments || 12, ground = w.ground; let v = 0, s = 0;
    for (let i = 0; i < n; i++) { const a = P[Math.max(0, i - 1)], b = P[Math.min(n - 1, i + 1)], q = P[i]; let tx = b.x - a.x, tz = b.z - a.z; const h = Math.hypot(tx, tz) || 1e-6, ty = b.y - a.y; q.slope = -ty / h; const L = Math.hypot(h, ty); if (h > 1e-4) { tx /= h; tz /= h; } else { const o = P[Math.max(0, i - 1)]; tx = o.tx ?? 0; tz = o.tz ?? 1; } q.tx = tx; q.tz = tz; q.nh = h / L; q.ny = -ty / L;
      q.sp ??= w.speed * clamp(0.75 + 2.2 * Math.sqrt(Math.max(0, q.slope)), 0.5, 4.5); if (i) { const c = P[i - 1], d = Math.hypot(q.x - c.x, q.y - c.y, q.z - c.z); v += d; s += d * w.speed / (0.5 * (q.sp + c.sp)); } q.v = v; q.s = s; q.steep = q.steep ?? smooth(0.45, 1.6, q.slope); }
    const pos = new Float32Array(n * (C + 1) * 3), nor = new Float32Array(pos.length), fl = new Float32Array(n * (C + 1) * 4), sd = new Float32Array(n * (C + 1) * 4), lv = new Float32Array(n * (C + 1)), idx = []; let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9, y0 = 1e9, y1 = -1e9;
    for (let i = 0, k = 0; i < n; i++) { const q = P[i]; for (let j = 0; j <= C; j++, k++) { const f = j / C * 2 - 1, u = Math.sign(f) * Math.pow(Math.abs(f), 0.85) * q.w, x = q.x - q.tz * u, z = q.z + q.tx * u, e = Math.abs(u) / q.w; let y = q.y; 
      if (q.steep < 0.6) { const dip = smooth(0.8, 1, e); if (dip > 0) { const g = ground ? ground(x, z) - 0.12 : y - 0.5; if (g < y) y += (g - y) * dip * (1 - q.steep); } } else y -= e * e * 0.25 * Math.min(1, q.w * 0.4); // a fall is a little round
      pos.set([x, y, z], k * 3); lv[k] = q.y; nor.set([q.tx * q.ny, q.nh, q.tz * q.ny], k * 3); fl.set([u, q.s, q.sp * (1 - 0.45 * e * e), q.steep], k * 4); sd.set([q.w - Math.abs(u), q.v, q.tx, q.tz], k * 4); x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); y0 = Math.min(y0, y); y1 = Math.max(y1, y); if (i && j) idx.push(k - C - 2, k - C - 1, k - 1, k - C - 1, k, k - 1); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('aFlow', new THREE.BufferAttribute(fl, 4)); g.setAttribute('aSide', new THREE.BufferAttribute(sd, 4)); g.setAttribute('aLevel', new THREE.BufferAttribute(lv, 1)); g.setIndex(idx);
    w.samples = P; w.length = v; w.front = w.front === undefined ? v + 12 : w.front <= 1 ? w.front * (v + 12) : w.front; w.min = [x0, z0]; w.max = [x1, z1]; w.level = w.level ?? 0; w.geometry = g; w.sphere = new THREE.Sphere(new THREE.Vector3((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), Math.hypot(x1 - x0, y1 - y0, z1 - z0) / 2 + 1);
  }
  place(w) { if (w.still) w.sphere.center.y = w.level; }

  // ---- questions
  levelAt(x, z) { const s = this.surface(x, z, _o); return s ? s.y : null; }
  /** Height and tilt of the surface at a place, gentle waves and the rings of the last splashes included. null where there is none. */
  surface(x, z, out = {}, body = null) {
    let b = body; if (!b) { let hi = -1e9; for (const w of this.bodies) { if (w.kind === 'slag' || w.kind === 'fall' || !w.visible || w.level < hi && w.still) continue; if (this.contains(w, x, z)) { hi = w.level; b = w; if (w.still) break; } } } if (!b) return null;
    let y = b.level, nx = 0, nz = 0; if (b.flow) { const s = this.station(b, x, z); if (!s || s.v > b.front) return null; y = s.y; } const a = (b.wave[0] * (1 + b.agitate * 9)) * (b.flow ? 1 + b.speed * 0.3 : 1);
    for (let i = 0; i < 9; i++) { const w = this.waves[i], ph = (w.nx * x + w.nz * z) * (Math.PI * 2 / TILE) - (w.w * this.t + w.p), k = w.s * a; y += Math.sin(ph) * k / w.K; const c = Math.cos(ph) * k, l = Math.hypot(w.nx, w.nz); nx -= c * w.nx / l; nz -= c * w.nz / l; }
    for (const R of this.rings) { const dx = x - R.x, dz = z - R.z, r = Math.hypot(dx, dz), age = this.t - R.t, u = r - CW * age, wl = R.r * 2.4; if (Math.abs(u) > wl * 2 || age < 0) continue; const A = R.a * Math.exp(-age * 0.9) / (1 + r / (R.r * 2)) * Math.exp(-(u * u) / (wl * wl)), ph = u / wl * 3.1; y += A * Math.cos(ph); const g = -A * Math.sin(ph) * 3.1 / wl / Math.max(r, 0.05); nx -= g * dx; nz -= g * dz; }
    out.y = y; out.nx = clamp(nx, -0.5, 0.5); out.nz = clamp(nz, -0.5, 0.5); out.body = b; return out;
  }
  below(x, y, z) {
    for (const w of this.bodies) { if (w.kind === 'slag' || w.kind === 'fall' || !w.visible) continue; if (w.still) { if (y < w.level && y > w.level - w.depth - 2 && this.contains(w, x, z)) { this.belowY = w.level; return w; } continue; }
      if (x < w.min[0] || x > w.max[0] || z < w.min[1] || z > w.max[1]) continue; const s = this.station(w, x, z); if (s && s.v < w.front && y < s.y && y > s.y - 4 && !(s.sp > 6)) { this.belowY = s.y; return w; } }
    return null; }
  /** Where the ripple window should be: the nearest body the focus stands by. */
  simBody() { const f = this.focus; let best = null, bd = 32; for (const w of this.bodies) { if (w.kind === 'slag' || w.kind === 'fall' || w.ripples === false || !w.visible) continue; if (w.flow) { const s = this.station(w, f.x, f.z); if (s && Math.abs(s.y - f.y) < 3 && bd > 6) { bd = 6; best = w; } continue; } const dx = Math.max(w.min[0] - f.x, 0, f.x - w.max[0]), dz = Math.max(w.min[1] - f.z, 0, f.z - w.max[1]), d = Math.hypot(dx, dz, (w.level - f.y) * 0.5); if (d < bd) { bd = d; best = w; } } return best; }

  // ---- stirring
  ripple(pos, strength = 0.02, radius = 0.18) { const x = pos.x ?? pos[0], z = pos.z ?? pos[pos.length - 1]; this.pass.hit(x, z, radius, strength); if (strength > 0.006) { if (this.rings.length > 11) this.rings.shift(); this.rings.push({ x, z, r: radius, a: strength, t: this.t }); } return this; }
  stir(target, radius = 0.25) { const h = { target, radius, x: NaN, y: 0, z: 0, remove: () => { const i = this.stirs.indexOf(h); if (i >= 0) this.stirs.splice(i, 1); } }; this.stirs.push(h); return h; }
  drip(o = {}) { const h = { rate: 1.2, strength: 0.012, radius: 0.07, next: 0, ...o, remove: () => { const i = this.drips.indexOf(h); if (i >= 0) this.drips.splice(i, 1); } }; this.drips.push(h); return h; }
  /** A foot, a body, a throw: whatever happened at p, if it happened at a surface. */
  touch(p, strength, radius, reach = 0.5) { if (!p) return false; const s = this.surface(p.x, p.z, _o); if (!s || p.y > s.y + 0.25 || p.y < s.y - reach - 1.2) return false; this.ripple(p, strength, radius); return true; }
  listen() {
    const E = this.G.events; if (!E?.on) return; const on = (n, f) => E.on(n, (d) => { if (this.bodies.length) try { f(d || {}); } catch (e) { console.warn('[water] ' + n, e.message); } });
    on('player:step', (d) => this.touch(d.pos, 0.010 + 0.004 * (d.speed || 1), 0.16)); on('player:land', (d) => this.touch(d.pos, 0.03 + 0.008 * (d.speed || 2), 0.34)); on('enemy:step', (d) => this.touch(d.pos, 0.014, 0.2)); on('boss:step', (d) => this.touch(d.pos, 0.07, 0.55));
    on('enemy:death', (d) => this.touch(d.pos, 0.08, 0.5)); on('vajra:stick', (d) => this.touch(d.pos, 0.06, 0.3)); on('vajra:bounce', (d) => this.touch(d.pos, 0.05, 0.3)); on('boss:phase', () => { for (const w of this.bodies) if (w.still) w.agitate = Math.max(w.agitate, 0.12); });
    on('boss:outro', (d) => { if (d.stage !== 'pool') return; const p = d.pos || this.focus; this.splash(p, 1); }); on('astra:front', (d) => { if (d.id === 'varuna' && d.from) { const r = d.r1 || 0; this.touch({ x: d.from.x + (d.dir?.x || 0) * r, y: d.from.y, z: d.from.z + (d.dir?.z || 0) * r }, 0.05, 0.5); } });
  }
  /** Something heavy goes in: k 1 = the asura. Three pushes, chop, and the effects that belong to it. */
  splash(p, k = 1) {
    const x = p.x ?? p[0], z = p.z ?? p[2], s = this.surface(x, z, _o); if (!s) return; const b = s.body, y = s.y, R = 1.1 * Math.sqrt(k); this.ripple({ x, z }, 0.42 * k, R); this.later(0.28, () => this.ripple({ x, z }, -0.22 * k, R * 0.8)); this.later(0.7, () => this.ripple({ x, z }, 0.16 * k, R * 0.6)); for (let i = 0; i < 7; i++) this.later(0.5 + i * 0.13, () => { const a = i * 2.4; this.ripple({ x: x + Math.cos(a) * R * 1.8, z: z + Math.sin(a) * R * 1.8 }, 0.03 * k, 0.16); }); b.agitate = Math.max(b.agitate, 0.5 * k); this.G.events?.emit?.('water:splash', { pos: new THREE.Vector3(x, y, z), k, body: b });
  }
  later(sec, fn) { (this._later ||= []).push({ t: this.t + sec, fn }); }

  // ---- floating things
  float(object, o = {}) {
    const h = { object, draft: 0, tilt: 1, drift: 1, radius: 0.15, yaw: object.rotation?.y || 0, vx: 0, vz: 0, spin: 0, x: object.position.x, z: object.position.z, seed: Math.random() * 100, body: null, ...o, remove: () => { const i = this.floats.indexOf(h); if (i >= 0) this.floats.splice(i, 1); } }; this.floats.push(h); this.bob(h, 0); return h;
  }
  /** One floating thing: y, tilt, a slow walk, pushed by rings, kept off the edge. Writes h.y h.nx h.nz h.yaw */
  bob(h, dt) {
    const s = this.surface(h.x, h.z, _o, h.body && !h.body.flow ? h.body : null); if (!s) { h.y = h.y ?? 0; h.nx = h.nz = 0; return; } const b = (h.body ||= s.body), t = this.t * 0.11 + h.seed; h.y = s.y - h.draft; h.nx = s.nx; h.nz = s.nz;
    if (dt > 0 && h.drift > 0) { const w = this.G.render?.env?.state?.wind, k = h.drift; h.vx += (Math.sin(t) * 0.02 + Math.sin(t * 2.7 + 4) * 0.012 + (w ? w[0] * 0.004 : 0) + s.nx * 0.7) * k * dt; h.vz += (Math.cos(t * 1.1) * 0.02 + Math.sin(t * 2.3) * 0.012 + (w ? w[2] * 0.004 : 0) + s.nz * 0.7) * k * dt;
      if (b.flow) { const q = this.station(b, h.x, h.z); if (q) { h.vx += (q.tx * b.speed * 0.8 - h.vx) * Math.min(1, dt * 1.5); h.vz += (q.tz * b.speed * 0.8 - h.vz) * Math.min(1, dt * 1.5); } } const f = Math.exp(-dt * (b.flow ? 0 : 0.35)); h.vx *= f; h.vz *= f; let x = h.x + h.vx * dt, z = h.z + h.vz * dt;
      if (b.still) { const r = h.radius + 0.05; if (b.radius) { const d = Math.hypot(x - b.cx, z - b.cz), m = b.radius - r; if (d > m) { x = b.cx + (x - b.cx) / d * m; z = b.cz + (z - b.cz) / d * m; h.vx *= -0.2; h.vz *= -0.2; } } else { const cx = clamp(x, b.min[0] + r, b.max[0] - r), cz = clamp(z, b.min[1] + r, b.max[1] - r); if (cx !== x) h.vx *= -0.3; if (cz !== z) h.vz *= -0.3; x = cx; z = cz; } }
      h.x = x; h.z = z; h.yaw += (h.vx * 0.4 + 0.012 * Math.sin(t * 1.9)) * dt; }
  }
  scatter(o, r, w) { const b = w.body, R = o.rect || [b.min[0], b.min[1], b.max[0], b.max[1]]; for (let i = 0; i < 60; i++) { const x = R[0] + r() * (R[2] - R[0]), z = R[1] + r() * (R[3] - R[1]); if (this.contains(b, x, z, -w.radius) && !w.taken.some((q) => Math.hypot(q[0] - x, q[1] - z) < q[2] + w.radius)) { w.taken.push([x, z, w.radius]); return [x, z]; } } return null; }
  /** Put an object into the world the way the world likes it. */
  place3d(o, chapter) { const W = this.G.world; if (W?.add) W.add(o, chapter); else this.G.scene.add(o); }
  group(h) { h.remove = () => { const i = this.groups.indexOf(h); if (i >= 0) this.groups.splice(i, 1); for (const m of h.meshes) { m.parent?.remove(m); m.dispose?.(); } for (const l of h.lights || []) l?.remove?.(); }; this.groups.push(h); for (const m of h.meshes) this.place3d(m, h.chapter); this.stepGroup(h, 0, true); return h; }
  stepGroup(h, dt, force) {
    const c = this.G.camera?.position, b = h.body; if (!force && c && Math.hypot(c.x - (b.min[0] + b.max[0]) / 2, c.z - (b.min[1] + b.max[1]) / 2) > 90) return; for (const it of h.items) { this.bob(it, dt); _e.set(it.nz * it.tilt, it.yaw, -it.nx * it.tilt, 'YXZ'); _q.setFromEuler(_e); _m.compose(_p.set(it.x, it.y, it.z), _q, _s.setScalar(it.scale)); it.mesh.setMatrixAt(it.i, _m); it.mesh.instanceMatrix.needsUpdate = true; if (it.light?.pos) it.light.pos.set(it.x, it.y + it.lift * it.scale, it.z); }
  }
  lotus(o = {}) {
    const b = o.body || this.bodies.find((w) => w.still && w.kind !== 'slag'); if (!b) return null; const r = rng(o.seed || 7), n = o.n ?? 9, pads = Math.round((o.pads ?? 5) * n), A = lotusGeometry(), M = (this._mat ||= leafMaterial()), F = new THREE.InstancedMesh(A.flower, M, n), L = new THREE.InstancedMesh(A.pad, M, pads), W = { body: b, taken: [], radius: 0.3 }; F.name = 'lotus'; L.name = 'lotus-pads'; for (const m of [F, L]) { m.castShadow = m.receiveShadow = true; m.frustumCulled = false; }
    const items = [], C = []; for (let i = 0; i < Math.max(1, Math.ceil(n / 3)); i++) { const q = this.scatter(o, r, { ...W, radius: 0.9 }); if (q) C.push(q); } const near = (rad) => { for (let k = 0; k < 24; k++) { const c = C[(r() * C.length) | 0] || [(b.min[0] + b.max[0]) / 2, (b.min[1] + b.max[1]) / 2], a = r() * 6.283, d = Math.sqrt(r()) * 1.5, x = c[0] + Math.cos(a) * d, z = c[1] + Math.sin(a) * d; if (this.contains(b, x, z, -rad) && !W.taken.some((q) => Math.hypot(q[0] - x, q[1] - z) < (q[2] + rad) * 0.86)) { W.taken.push([x, z, rad]); return [x, z]; } } return null; };
    let nf = 0, np = 0; for (let i = 0; i < n; i++) { const s = 0.75 + r() * 0.45, q = near(0.2 * s); if (q) items.push({ mesh: F, i: nf++, x: q[0], z: q[1], scale: s, radius: 0.2 * s, yaw: r() * 6.28, draft: 0.012, tilt: 0.8, drift: 0.25, vx: 0, vz: 0, seed: r() * 90, body: b }); } for (let i = 0; i < pads; i++) { const s = 0.55 + r() * 0.75, q = near(0.26 * s); if (q) items.push({ mesh: L, i: np++, x: q[0], z: q[1], scale: s, radius: 0.26 * s, yaw: r() * 6.28, draft: -0.004, tilt: 1, drift: 0.2, vx: 0, vz: 0, seed: r() * 90, body: b }); } F.count = nf; L.count = np;
    return this.group({ body: b, items, meshes: [F, L], chapter: o.chapter ?? b.chapter });
  }
  diyas(o = {}) {
    const b = o.body || this.bodies.find((w) => w.still && w.kind !== 'slag'); if (!b) return null; const r = rng(o.seed || 3), n = o.n ?? 12, mesh = new THREE.InstancedMesh(boatGeometry(), (this._mat ||= leafMaterial()), n), W = { body: b, taken: [], radius: 0.16 }, items = [], lights = []; mesh.name = 'floating-diyas'; mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false;
    for (let i = 0; i < n; i++) { const q = this.scatter(o, r, W); if (!q) break; const it = { mesh, i, x: q[0], z: q[1], scale: 0.9 + r() * 0.3, radius: 0.13, yaw: r() * 6.28, draft: 0.006, tilt: 1, drift: 0.9, vx: 0, vz: 0, seed: r() * 90, body: b, lift: 0.085 }; if (o.lit !== false) { it.light = this.G.world?.light?.({ type: 'diya', pos: new THREE.Vector3(q[0], b.level + 0.085, q[1]), intensity: 0.8, chapter: o.chapter ?? b.chapter, ...(o.light || {}) }) || null; if (it.light) lights.push(it.light); } items.push(it); } mesh.count = items.length;
    return this.group({ body: b, items, meshes: [mesh], lights, chapter: o.chapter ?? b.chapter });
  }

  /** The seven rivers of the finale, see rivers.js */
  rivers(o) { return (this._rivers ||= sevenRivers(this.G, o).then((R) => { const rm = R.remove; R.remove = () => { this._rivers = null; rm(); }; return R; })); }

  // ---- per frame, from the pass
  update(dt, t) {
    if (this.G.world?.waters) for (const w of this.G.world.waters) if (!w.raw) w.handle = this.add(w); // bodies announced before the renderer was up
    this.t = t; const c = this.G.camera.position, P = this.G.player?.pos, f = this.focus; if (P && Math.hypot(P.x - c.x, P.z - c.z) < 25) { f.x = P.x; f.y = P.y; f.z = P.z; } else { f.x = c.x; f.y = c.y - 1.5; f.z = c.z; }
    for (const w of this.bodies) {
      w.prevLevel = w.level; const T = w.tw; if (T) { T.t += dt; const u = Math.min(1, T.t / T.d), e = u * u * (3 - 2 * u), v = Math.abs(T.b - T.a) / T.d; w.level = T.a + (T.b - T.a) * e; w.agitate = Math.max(w.agitate, Math.min(0.35, v * 0.9) * Math.sin(Math.PI * Math.min(1, u * 1.05))); this.place(w); if (dt > 0 && Math.random() < dt * 9 * Math.min(1, v * 3)) this.ripple({ x: w.min[0] + Math.random() * (w.max[0] - w.min[0]), z: w.min[1] + Math.random() * (w.max[1] - w.min[1]) }, 0.014, 0.16); if (u >= 1) { w.tw = null; T.ok(); } }
      const F = w.fw; if (F) { F.t += dt; const u = Math.min(1, F.t / F.d); w.front = F.a + (F.b - F.a) * u; if (u >= 1) { w.fw = null; F.ok(); } } if (w.agitate > 0) w.agitate = Math.max(0, w.agitate - dt * (0.03 + w.agitate * 0.35)); const ch = w.chapter === undefined ? null : this.G.world?.chapterGroup?.(w.chapter); w.visible = w.hidden ? false : ch ? ch.visible !== false : true; }
    if (!(dt > 0)) return; if (this.rivs) for (const R of this.rivs) if (R.q) { R.t += dt; R.step(R.t); } for (let i = this.rings.length - 1; i >= 0; i--) if (t - this.rings[i].t > 5 || t < this.rings[i].t) this.rings.splice(i, 1); const Q = this._later; if (Q?.length) for (let i = Q.length - 1; i >= 0; i--) if (t >= Q[i].t) Q.splice(i, 1)[0].fn();
    for (const h of this.drips) { h.next -= dt; if (h.next > 0) continue; h.next = -Math.log(1 - Math.random() * 0.999) / h.rate; const b = h.body || (h.pos ? null : this.bodies[0]), x = h.pos ? (h.pos.x ?? h.pos[0]) : b.min[0] + Math.random() * (b.max[0] - b.min[0]), z = h.pos ? (h.pos.z ?? h.pos[h.pos.length - 1]) : b.min[1] + Math.random() * (b.max[1] - b.min[1]); if (!b || this.contains(b, x, z)) { this.pass.hit(x, z, h.radius, h.strength * (0.6 + 0.8 * Math.random())); h.on?.(x, z); } }
    for (const h of this.stirs) { const o = h.target, p = o.isObject3D ? _p.setFromMatrixPosition(o.matrixWorld) : o, d = Math.hypot(p.x - h.x, p.y - h.y, p.z - h.z); if (!(d >= 0) || d > 4) { h.x = p.x; h.y = p.y; h.z = p.z; h.acc = 0; continue; } const v = d / dt; h.acc = (h.acc || 0) + d; if (h.acc > h.radius * 0.45 && v > 0.05) { h.acc = 0; const s = this.surface(p.x, p.z, _o); if (s && Math.abs(p.y - s.y) < h.radius * 1.4 + 0.1) this.pass.hit(p.x, p.z, h.radius, Math.min(0.035, h.radius * 0.022 * (0.35 + Math.min(v, 4)))); } h.x = p.x; h.y = p.y; h.z = p.z; }
    for (const h of this.floats) { this.bob(h, dt); const o = h.object; if (!o) continue; o.position.set(h.x, h.y, h.z); if (o.rotation) o.rotation.set(h.nz * h.tilt, h.yaw, -h.nx * h.tilt, 'YXZ'); } for (const h of this.groups) this.stepGroup(h, dt);
  }
}

/** Path of a free fall from a lip: pos, dir, width (full), height, speed. */
function jet(w) { const p = w.pos, x = p.x ?? p[0], y = p.y ?? p[1], z = p.z ?? p[2], d = w.dir || [0, 1], dx = d.x ?? d[0], dz = d.z ?? d[d.length - 1], l = Math.hypot(dx, dz) || 1, v = w.speed || 3, W = (w.width || 2) / 2, H = w.height || 3, T = Math.sqrt(2 * H / 9.81), n = Math.max(8, Math.ceil(T * 14)), P = [];
  P.push({ x: x - dx / l * 0.8, y: y + 0.02, z: z - dz / l * 0.8, w: W, sp: v, steep: 0.1 }); for (let i = 0; i <= n; i++) { const t = (i / n) * T, h = 4.905 * t * t, s = v * t; P.push({ x: x + dx / l * s, y: y - h, z: z + dz / l * s, w: W * (1 + 0.16 * (i / n)), sp: Math.hypot(v, 9.81 * t), steep: Math.min(w.steep ?? 1, 0.25 + i / n * 2.2) }); } return P; } // steep below 1 keeps a short spout glassy; at 1 it is torn white

// ---- lotus, leaf, boat -------------------------------------------------------------------------------------------------------------------------------------------------
function leafMaterial() { const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0, side: THREE.DoubleSide }); m.name = 'lotus'; return m; }
function build(f) { const P = [], C = [], I = [], tri = (...a) => I.push(...a), v = (x, y, z, c) => { P.push(x, y, z); C.push(c[0], c[1], c[2]); return P.length / 3 - 1; }; f(v, tri); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(P.length / 3 * 2), 2)); g.setIndex(I); g.computeVertexNormals(); return g; }
const mix3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
/** One petal: a boat-shaped patch that leaves the centre at angle a, opens by `open` (0 upright .. 1 flat). */
function petal(v, tri, a, len, wid, open, y0, r0, c0, c1, cup = 0.5) {
  const U = 7, W = 4, ca = Math.cos(a), sa = Math.sin(a), id = []; for (let i = 0; i <= U; i++) { const t = i / U, w = wid * Math.sin(Math.PI * Math.pow(t, 0.72) * 0.96 + 0.06) * (1 - 0.25 * t), th = (1 - open) * 1.35 + (t * t) * (0.9 - open * 0.45); const r = r0 + len * (t * Math.cos(th * 0.85)), y = y0 + len * Math.sin(th) * t * 0.95; id[i] = []; for (let j = 0; j <= W; j++) { const s = j / W * 2 - 1, q = s * w, cu = s * s * w * cup, x = r - cu * Math.sin(th) * 0.6, yy = y + cu * Math.cos(th * 0.5); id[i][j] = v(x * ca - q * sa, yy, x * sa + q * ca, mix3(c0, c1, Math.pow(t, 1.3) * (0.75 + 0.25 * Math.abs(s)))); } } for (let i = 0; i < U; i++) for (let j = 0; j < W; j++) tri(id[i][j], id[i][j + 1], id[i + 1][j], id[i][j + 1], id[i + 1][j + 1], id[i + 1][j]);
}
let _lotus = null; function lotusGeometry() {
  if (_lotus) return _lotus; const pale = [0.86, 0.72, 0.68], pink = [0.72, 0.16, 0.27], gold = [0.78, 0.46, 0.06], green = [0.09, 0.20, 0.05], g2 = [0.055, 0.13, 0.04], r = rng(5);
  const flower = build((v, tri) => { const ring = (n, len, wid, open, y, r0, off, cup) => { for (let i = 0; i < n; i++) petal(v, tri, (i + off) / n * Math.PI * 2 + (r() - 0.5) * 0.12, len * (0.94 + r() * 0.12), wid, open + (r() - 0.5) * 0.07, y, r0, pale, pink, cup); }; ring(8, 0.165, 0.044, 0.80, 0.012, 0.028, 0, 0.45); ring(8, 0.155, 0.045, 0.55, 0.018, 0.024, 0.5, 0.55); ring(7, 0.135, 0.042, 0.32, 0.024, 0.018, 0.2, 0.6); ring(5, 0.105, 0.036, 0.14, 0.028, 0.012, 0.7, 0.65);
    const n = 12, c = v(0, 0.066, 0, gold), R = []; for (let i = 0; i < n; i++) { const a = i / n * 6.2832; R.push([v(Math.cos(a) * 0.021, 0.064, Math.sin(a) * 0.021, gold), v(Math.cos(a) * 0.010, 0.020, Math.sin(a) * 0.010, green)]); } for (let i = 0; i < n; i++) { const a = R[i], b = R[(i + 1) % n]; tri(c, b[0], a[0], a[0], b[0], a[1], b[0], b[1], a[1]); } for (let i = 0; i < 26; i++) { const a = i * 2.4, q = 0.024 + 0.010 * r(), h = 0.055 + 0.02 * r(); const A = v(Math.cos(a) * 0.016, 0.03, Math.sin(a) * 0.016, gold), B = v(Math.cos(a + 0.09) * 0.016, 0.03, Math.sin(a + 0.09) * 0.016, gold), D = v(Math.cos(a) * q * 1.3, h, Math.sin(a) * q * 1.3, [0.9, 0.62, 0.16]); tri(A, D, B); } });
  const pad = build((v, tri) => { const n = 36, K = 5, notch = 0.16, c = v(0, 0.002, 0, [0.16, 0.30, 0.10]), R = []; for (let i = 0; i <= n; i++) { const a = notch + i / n * (Math.PI * 2 - 2 * notch), L = []; for (let k = 1; k <= K; k++) { const t = k / K, rr = 0.26 * t * (1 + 0.025 * Math.sin(a * 5) * t), vein = Math.pow(Math.abs(Math.cos(a * 8)), 10) * (1 - 0.4 * t); L.push(v(Math.cos(a) * rr, 0.002 + 0.016 * Math.pow(t, 9) + 0.0035 * Math.sin(a * 7) * t * t, Math.sin(a) * rr, mix3(mix3(green, g2, t * t), [0.20, 0.30, 0.11], vein * 0.6))); } R.push(L); } for (let i = 0; i < n; i++) { const a = R[i], b = R[i + 1]; tri(c, b[0], a[0]); for (let k = 0; k < K - 1; k++) tri(a[k], b[k], a[k + 1], b[k], b[k + 1], a[k + 1]); } });
  return (_lotus = { flower, pad });
}
let _boat = null; /** A cup of pinned leaves with marigolds and a clay lamp. */
function boatGeometry() {
  if (_boat) return _boat; const g1 = [0.10, 0.17, 0.045], g2 = [0.17, 0.22, 0.06], clay = [0.30, 0.13, 0.07], oil = [0.20, 0.10, 0.02], mari = [0.85, 0.33, 0.02], wick = [0.03, 0.025, 0.02], r = rng(9);
  return (_boat = build((v, tri) => { const N = 20, bowl = (prof, col, sq = 0) => { let prev = null; prof.forEach(([R, y], k) => { const row = []; for (let i = 0; i < N; i++) { const a = i / N * 6.2832, q = R * (1 + sq * 0.10 * Math.cos(a * 4)); row.push(v(Math.cos(a) * q, y + sq * 0.006 * Math.cos(a * 4) * (k > 2 ? 1 : 0), Math.sin(a) * q, Array.isArray(col[0]) ? col[Math.min(k, col.length - 1)] : col)); } if (prev) for (let i = 0; i < N; i++) { const j = (i + 1) % N; tri(prev[i], row[i], prev[j], prev[j], row[i], row[j]); } prev = row; }); };
    bowl([[0.001, 0.0], [0.05, 0.001], [0.09, 0.012], [0.118, 0.038], [0.112, 0.039], [0.085, 0.016], [0.001, 0.008]], [g1, g1, g2, g2, g2, g1, g1], 1); bowl([[0.022, 0.010], [0.030, 0.020], [0.043, 0.042], [0.040, 0.043], [0.030, 0.034]], clay); bowl([[0.032, 0.037], [0.001, 0.0375]], oil); bowl([[0.003, 0.036], [0.003, 0.056], [0.001, 0.058]], wick);
    for (let i = 0; i < 7; i++) { const a = i / 7 * 6.28 + 0.3, x = Math.cos(a) * 0.075, z = Math.sin(a) * 0.075, c = v(x, 0.036, z, mari), R = []; for (let k = 0; k < 9; k++) { const b = k / 9 * 6.283, q = 0.019 * (0.85 + 0.3 * r()); R.push(v(x + Math.cos(b) * q, 0.022 + 0.006 * r(), z + Math.sin(b) * q, mix3(mari, [0.9, 0.5, 0.03], r()))); } for (let k = 0; k < 9; k++) tri(c, R[(k + 1) % 9], R[k]); } }));
}
