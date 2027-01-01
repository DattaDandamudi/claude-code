// The cutscene camera: one shot at a time, keyed on splines, written into G.camOverride. Runs on game time, so it stops with the game and is the same every time.
//
//   rig.shot({
//     pos, look      a key or a list of keys: [x,y,z] | Vector3 | Object3D | (out) => Vector3. Lists become a Catmull-Rom curve. Keys that are functions are read every frame, so a shot can ride on a moving head.
//     sec            time from the first key to the last. Afterwards the move runs out softly instead of stopping: a line may take longer in another language
//     ease           'soft' (default: in motion at both ends) | 'inout' | 'in' | 'out' | 'linear'
//     fov, roll      number or list (degrees)
//     blend          seconds to travel here from the camera before (0 = cut)
//     lag            seconds by which the look follows its target (an operator, not a robot)
//     hand           0..1 how much the tripod breathes (default .35)
//     focus, stop    what is sharp (key as above, or metres) and the aperture, f-number of the DoF pass. Default: what the camera looks at, f/2.8.      shake  how much of the earth's shaking reaches the lens (default .5)
//     see            points that must not be hidden behind a wall; with the lens itself they are tested when the shot starts, and the whole path steps aside if something has come to stand there
//     free           no such test, and no lifting off the ground
//     holds          reduced motion only: at how many places of the path the picture rests (default: one per 5 s)
//   })
//   rig.rack(target, {stop, sec})   pull focus inside a shot        rig.u  0..1 along the shot        rig.done
import * as THREE from 'three';

const V3 = THREE.Vector3, clamp = (x, a, b) => (x < a ? a : x > b ? b : x), smooth = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); }, UP = new V3(0, 1, 0), D2R = Math.PI / 180;
const _p = new V3(), _l = new V3(), _a = new V3(), _b = new V3(), _c = new V3(), _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _r = new THREE.Quaternion();
/** f(u) and the slope at the end, which the run-out continues. */
const EASE = {
  linear: [(u) => u, 1], soft: [(u) => 0.72 * smooth(u) + 0.28 * u, 0.28], inout: [smooth, 0], in: [(u) => u * u * (1.6 - 0.6 * u), 1.4], out: [(u) => 1 - Math.pow(1 - u, 2.2), 0.1],
};
const list = (v) => (v === undefined || v === null ? null : Array.isArray(v) && typeof v[0] !== 'number' ? v : [v]);
export function read(k, out) { // any key -> out
  if (typeof k === 'function') { const r = k(out); if (r && r !== out) read(r, out); return out; }
  if (Array.isArray(k)) return out.set(k[0], k[1], k[2]); if (k.isObject3D) return out.setFromMatrixPosition(k.matrixWorld); if (k.isVector3) return out.copy(k); if (k.pos) return read(k.pos, out); return out;
}
const num = (v, u) => { if (!Array.isArray(v)) return v; const n = v.length - 1; if (n < 1) return v[0]; const x = clamp(u, 0, 1) * n, i = Math.min(n - 1, Math.floor(x)), f = x - i; return v[i] + (v[i + 1] - v[i]) * f; };
/** Catmull-Rom through the keys, spaced by the distance between them so that the speed stays even; a little beyond either end on the tangent. */
function spline(keys, u, out, P) {
  const n = keys.length; for (let i = 0; i < n; i++) read(keys[i], P[i]); if (n === 1) return out.copy(P[0]); if (n === 2) return out.copy(P[0]).lerp(P[1], u);
  let L = 0; for (let i = 1; i < n; i++) L += (P[i].w = Math.sqrt(P[i].distanceTo(P[i - 1])) + 0.05); let x = clamp(u, 0, 1) * L, i = 1; while (i < n - 1 && x > P[i].w) x -= P[i++].w; const t = x / P[i].w, a = P[i - 1], b = P[i], d0 = i > 1 ? P[i - 2] : null, d1 = i < n - 1 ? P[i + 1] : null;
  const w = b.w, tan = (o, p0, p1, p2, w0, w1) => { if (!p0) return o.subVectors(p2, p1); if (!p2) return o.subVectors(p1, p0); return o.subVectors(p2, p0).multiplyScalar(w / (w0 + w1)); };
  tan(_a, d0, a, b, a.w, w); tan(_b, a, b, d1, w, d1?.w); const t2 = t * t, t3 = t2 * t; out.set(0, 0, 0).addScaledVector(a, 2 * t3 - 3 * t2 + 1).addScaledVector(_a, t3 - 2 * t2 + t).addScaledVector(b, 3 * t2 - 2 * t3).addScaledVector(_b, t3 - t2); if (u > 1) out.addScaledVector(_b, ((u - 1) * L) / w); return out;
}
const buf = () => Array.from({ length: 12 }, () => new V3());

export class Rig {
  constructor(G) { this.G = G; this.s = null; this.t = 0; this.u = 0; this.time = 0; this.P = buf(); this.L = buf(); this.off = new V3(); this.look = new V3(); this.pos = new V3(); this.quat = new THREE.Quaternion(); this.fov = 45; this.ov = { pos: this.pos, quat: this.quat, fov: 45, shake: 0.5, cine: true }; this.from = { pos: new V3(), quat: new THREE.Quaternion(), fov: 45 }; this.bt = 1; this.bT = 1; this.fp = new V3(); this.lens = { target: this.fp, fStop: 2.8, speed: 50, near: true }; this.still = false; this.log = []; this.cutN = 0; }
  begin(still) { this.still = !!still; this.s = null; this.time = 0; this.log.length = 0; this.cutN = 0; }
  shot(o) {
    const s = (this.s = { sec: 4, ease: 'soft', fov: 45, roll: 0, blend: 0, lag: 0, hand: 0.35, stop: 2.8, shake: 0.5, ...o }); s.P = list(o.pos); s.L = list(o.look) || [[0, 1, 0]]; this.t = 0; this.u = 0; this.fresh = true; this.off.set(0, 0, 0); s.holds = o.holds || Math.max(1, Math.round(s.sec / 5)); this.hold = -1;
    if (s.blend > 0 && !this.still) { const c = this.G.camera; this.from.pos.copy(c.position); this.from.quat.copy(c.quaternion); this.from.fov = c.fov; this.bt = 0; this.bT = s.blend; } else { this.bt = this.bT = 1; this.cut(); }
    this.rack(o.focus ?? null, { stop: s.stop, sec: 0 }); this._fit(s); return this;
  }
  cut() { this.cutN++; this.G.render?.requestCut?.(); }
  /** What is sharp. sec = how long the hand on the lens takes. */
  rack(target, { stop, sec = 0.8 } = {}) { const s = this.s; if (!s) return; this.f0 = this.fd; s.focus = target; if (stop) s.stop = stop; this.ft = 0; this.fT = sec; if (!sec) this.f0 = null; }
  get done() { return !this.s || this.t >= this.s.sec; }
  // ---------------------------------------------------------------- what stands in the way
  _ground(p, gap = 0.28) { const T = this.G.world?.terrain; if (!T?.heightAt || T.holeAt?.(p.x, p.z)) return p; const y = T.heightAt(p.x, p.z); if (Number.isFinite(y) && p.y < y + gap && p.y > y - 3.5) p.y = y + gap; return p; }
  _bad(s, off) {
    const X = this.G.physics; let n = 0; const S = list(s.see); for (const u of [0, 0.25, 0.5, 0.75, 1]) { spline(s.P, u, _p, this.P).add(off); this._ground(_p); _c.copy(_p); _c.y -= 0.22; if (X.overlapCapsule?.(_c, 0.22, 0.44)) n += 3; if (S) for (const k of S) { read(k, _l); _b.subVectors(_p, _l); const d = _b.length(); if (d > 0.6) { _l.addScaledVector(_b, 0.35 / d); if (X.blocked?.(_p, _l)) n++; } } } return n;
  }
  _fit(s) {
    if (s.free || !this.G.physics?.overlapCapsule) return; let best = this._bad(s, _q0); if (!best) return; const first = best, o = new V3(); for (const [x, y, z] of TRY) { o.set(x, y, z); const n = this._bad(s, o); if (n < best) { best = n; this.off.copy(o); if (!n) break; } } this.log.push(`shot ${this.cutN}: blocked ${first} -> ${best}, moved ${this.off.toArray()}`);
  }
  // ---------------------------------------------------------------- every frame
  update(dt) {
    const s = this.s; if (!s) return; this.t += dt; this.time += dt; const [f, end] = EASE[s.ease] || EASE.soft, x = this.t / s.sec; let u = x < 1 ? f(x) : 1; if (x >= 1 && end) { const T = 1.6; u = 1 + (end * T * (1 - Math.exp(-(this.t - s.sec) / T))) / s.sec; }
    if (this.still) { const i = Math.min(s.holds - 1, Math.floor(clamp(x, 0, 0.9999) * s.holds)); if (i !== this.hold) { if (this.hold >= 0) { this.cut(); this.fresh = true; this.onHold?.(); } this.hold = i; } u = f((i + 0.5) / s.holds); }
    this.u = Math.min(1, u); spline(s.P, u, _p, this.P).add(this.off); if (!s.free) this._ground(_p); spline(s.L, u, _l, this.L);
    if (s.lag && !this.fresh && !this.still) this.look.lerp(_l, 1 - Math.exp(-dt / s.lag)); else this.look.copy(_l);
    const h = this.still ? 0 : s.hand, t = this.time; if (h) { _p.x += 0.018 * h * (Math.sin(t * 0.83) + 0.6 * Math.sin(t * 1.71 + 1.3)); _p.y += 0.014 * h * (Math.sin(t * 1.07 + 2.1) + 0.5 * Math.sin(t * 2.03)); _p.z += 0.018 * h * (Math.sin(t * 0.71 + 4.0) + 0.6 * Math.sin(t * 1.43)); }
    _m.lookAt(_p, this.look, UP); _q.setFromRotationMatrix(_m); const roll = this.still ? 0 : num(s.roll, u); if (roll) _q.multiply(_r.setFromAxisAngle(_c.set(0, 0, 1), roll * D2R)); if (h) { const d = 0.0032 * h; _q.multiply(_r.set(d * (Math.sin(t * 0.91) + 0.5 * Math.sin(t * 2.3 + 1)), d * (Math.sin(t * 0.67 + 2) + 0.5 * Math.sin(t * 1.9)), d * 0.6 * Math.sin(t * 0.5 + 3), 1).normalize()); }
    let fov = num(s.fov, u); if (this.bt < 1) { this.bt = Math.min(1, this.bt + dt / this.bT); const k = smooth(this.bt), e = k * k * (3 - 2 * k) * 0.5 + k * 0.5; _p.lerpVectors(this.from.pos, _p, e); _q.copy(_r.copy(this.from.quat).slerp(_q, e)); fov = this.from.fov + (fov - this.from.fov) * e; }
    this.pos.copy(_p); this.quat.copy(_q); this.fov = fov; const o = this.ov; o.fov = fov; o.shake = this.still ? 0 : s.shake; this.G.camOverride = o; this._focus(dt, s); this.fresh = false;
  }
  /** Measured along the lens axis would be right; to the point itself is what an assistant with a tape does. */
  _focus(dt, s) {
    let d; if (typeof s.focus === 'number') d = s.focus; else if (s.focus) d = read(s.focus, _a).distanceTo(this.pos); else d = this.look.distanceTo(this.pos); d = Math.max(0.25, d); if (this.f0 !== null && this.f0 !== undefined && this.ft < this.fT) { this.ft += dt; const k = smooth(this.ft / this.fT); d = 1 / (1 / this.f0 + (1 / d - 1 / this.f0) * k); } this.fd = d;
    const D = this.G.render?.get?.('dof'); if (!D?.focus) return; this.fp.set(0, 0, -d).applyQuaternion(this.quat).add(this.pos); this.lens.fStop = s.stop; this.lens.speed = this.fresh ? 100 : 30; D.focus(this.lens);
  }
  /** Give the camera back: sec = blend, 0 = cut. */
  end(sec) { const G = this.G; this.s = null; G.render?.get?.('dof')?.release?.(); if (G.camOverride === this.ov) G.camOverride = null; G.cam?.release?.(sec); if (!(sec > 0)) { G.cam?.cut?.(); G.render?.requestCut?.(); } }
}
const _q0 = new V3(), TRY = []; for (const r of [0.4, 0.8, 1.3, 2]) for (const [x, y, z] of [[0, 1, 0], [1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0.7, 0.5, 0], [-0.7, 0.5, 0], [0, 0.5, 0.7], [0, 0.5, -0.7]]) TRY.push([x * r, y * r, z * r]);
