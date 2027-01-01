// The spitter's body: a chain of bones laid along the path its throat has travelled, so it really slithers, with the front third raised on a curve that is keyed on the attack clock.
// Works with the sculpted model and the stand-in alike: it reads the chain s_00..s_NN from the bones, whichever end is the head. Same interface as Motion.
import { Vector3, Quaternion, Matrix4 } from 'three';
import { smooth, clamp, wrap } from './motion.js';
const hypot = (x, y, z = 0) => Math.sqrt(x * x + y * y + z * z); // Math.hypot is not inlined and leaves garbage
const { sin, cos, exp, abs, min, max } = Math, UP = new Vector3(0, 1, 0), Z = new Vector3(0, 0, 1);
const q0 = new Quaternion(), q1 = new Quaternion(), d = new Vector3(), up = new Vector3(), side = new Vector3(), m = new Matrix4(), v = new Vector3(), NT = 56, STEP = 0.075, NB = 16;
// raised front, in the plane of the facing: two control points and the head [forward, up] in metres for a 3 m body; then head pitch (down +), hood, jaw, S-curve of the ground part, roll of the raised part
const NK = 11, K = (a, b, h, pitch, hood, jaw, coil, roll = 0) => Float32Array.from([...a, ...b, ...h, pitch, hood, jaw, coil, roll]);
const flat = K([0.3, 0.02], [0.45, 0.2], [0.85, 0.24], 0.1, 0.1, 0, 0.5), idle = K([0.42, 0], [-0.12, 0.62], [0.36, 0.92], 0.12, 0.35, 0, 1), idle2 = K([0.42, 0], [-0.06, 0.66], [0.42, 0.9], 0.05, 0.3, 0.04, 1), rear = K([0.5, 0], [-0.5, 0.95], [-0.02, 1.38], 0.35, 1, 0.1, 1.2), rear2 = K([0.5, 0], [-0.62, 0.95], [-0.14, 1.36], 0.5, 1.12, 0.35, 1.3);
const spit = K([0.35, 0], [0.2, 0.75], [0.95, 0.98], -0.15, 0.9, 1, 1), spit2 = K([0.4, 0], [0.1, 0.65], [0.78, 0.86], 0, 0.6, 0.45, 1), bite0 = K([0.5, 0], [-0.55, 0.8], [-0.15, 1.02], 0.1, 0.9, 0.7, 1.4), bite1 = K([0.4, 0], [0.8, 0.5], [1.65, 0.62], 0.15, 0.4, 1, 0.5), bite2 = K([0.4, 0], [0.6, 0.35], [1.25, 0.4], 0.3, 0.3, 0.1, 0.8);
const hurt = K([0.4, 0], [-0.4, 0.55], [-0.25, 0.7], -0.5, 0.6, 0.8, 1), daze = K([0.4, 0], [0.1, 0.3], [0.62, 0.34], 0.6, 0.05, 0.25, 1.1), daze2 = K([0.4, 0], [0.05, 0.36], [0.55, 0.44], 0.7, 0.05, 0.3, 1.1), dead = K([0.38, 0], [0.62, 0.03], [0.95, 0.036], 0.12, 0, 0.4, 1.12, 1.35), sky = K([0.45, 0], [-0.2, 0.8], [0.2, 1.2], -0.9, 0.4, 0.8, 1), under = K([0.3, -0.1], [0.4, 0.3], [0.75, -0.3], 1.2, 0, 0, 0.3);
const C = (keys, loop) => ({ keys, loop, dur: keys[keys.length - 1][0] });
const SETS = {
  Idle: C([[0, idle], [1.6, idle2], [3.4, idle]], true), Slither: C([[0, flat], [1, flat]], true), Threat: C([[0, rear], [0.9, K([0.5, 0], [-0.4, 0.95], [0.1, 1.3], 0.2, 1, 0.3, 1.2)], [2, rear]], true), Stagger: C([[0, daze], [0.9, daze2], [1.8, daze]], true),
  Spit: C([[0, idle], [0.5, rear], [0.96, rear2], [1, rear2], [1.7, spit], [2, spit], [2.35, spit2], [3, idle]]), Bite: C([[0, idle], [0.5, bite0], [1, bite0], [1.6, bite1], [2, bite1], [2.4, bite2], [3, idle]]), Rise: C([[0, under], [0.25, under], [0.65, rear], [1, idle]]), Burrow: C([[0, rear], [0.35, K([0.4, 0], [0.4, 0.8], [0.9, 0.5], 1, 0.2, 0, 0.6)], [0.7, under], [1, under]]),
  Hurt: C([[0, idle], [0.25, hurt], [1, idle]]), Down: C([[0, hurt], [0.35, dead], [1, dead]]), GetUp: C([[0, dead], [1, idle]]), Death: C([[0, hurt], [0.35, sky], [0.6, sky], [1, dead]]),
};
const T = new Float32Array(NK), pd = new Vector3(), pu = new Vector3();
function at(c, u, out) { const k = c.keys; if (c.loop) u %= c.dur; let i = 1; if (u <= k[0][0]) { out.set(k[0][1]); return; } if (u >= c.dur) { out.set(k[k.length - 1][1]); return; } while (k[i][0] < u) i++; const a = k[i - 1], b = k[i], w = b[0] - a[0] < 0.75 && c.dur === 3 && a[0] === 1 ? 1 - (1 - (u - a[0]) / (b[0] - a[0])) ** 4 : smooth((u - a[0]) / (b[0] - a[0])); for (let j = 0; j < NK; j++) out[j] = a[1][j] + (b[1][j] - a[1][j]) * w; }

export class SerpentMotion {
  constructor(e, root, animator, set, seed) {
    this.e = e; this.root = root; this.seed = seed; this.t = seed * 10; this.P = Float32Array.from(idle); this.from = new Float32Array(NK); this.fade = 1; this.fadeT = 1; this.mode = 'gait'; this.name = null; this.u = 0; this.dur = 1; this.speed = 0; this.ly = 0; this.lp = 0; this.lookYaw = 0; this.lookPitch = 0; this.fl = { x: 0, z: 0, vx: 0, vz: 0 }; this.lod = 0; this.wait = 0; this.onStep = null; this.rig = { ok: false };
    const bones = []; root.traverse((o) => { const r = /^s_?(\d+)$/i.exec(o.name); if (r) bones[+r[1]] = o; }); this.jaw = null; this.hood = []; root.traverse((o) => { if (/^jaw/i.test(o.name) && !this.jaw) this.jaw = o; else if (/^hood/i.test(o.name) && o.isBone) this.hood.push({ b: o, rest: o.quaternion.clone(), s: /l$/i.test(o.name) ? -1 : 1 }); }); const B = (this.bones = bones.filter(Boolean)); this.ok = B.length > 4; if (!this.ok) return;
    root.updateMatrixWorld(true); const inv = new Matrix4().copy(root.matrixWorld).invert(), M = new Matrix4(), s = new Vector3(), n = B.length; this.rp = B.map(() => new Vector3()); this.rq = B.map(() => new Quaternion()); B.forEach((b, i) => M.multiplyMatrices(inv, b.matrixWorld).decompose(this.rp[i], this.rq[i], s));
    this.rootFirst = B[0].parent !== B[1]; const headLast = this.jaw ? this._under(this.jaw, B[n - 1]) || this.jaw.getWorldPosition(new Vector3()).distanceTo(B[n - 1].getWorldPosition(new Vector3())) < this.jaw.getWorldPosition(new Vector3()).distanceTo(B[0].getWorldPosition(new Vector3())) : true;
    this.order = B.map((_, i) => (headLast ? n - 1 - i : i)); // order[0] = skull ... order[n-1] = tail
    this.len = []; for (let i = 0; i < n - 1; i++) this.len.push(this.rp[this.order[i]].distanceTo(this.rp[this.order[i + 1]])); this.total = this.len.reduce((a, b) => a + b, 0) + this.len[0]; this.k = this.total / 3; this.p = B.map(() => new Vector3()); this.w = B.map(() => new Quaternion()); this.dv = B.map(() => new Vector3()); this.dw = B.map(() => new Vector3());
    // rest basis of each bone: along the chain towards the head, belly down
    this.rb = B.map((_, i) => { const r = this.order.indexOf(i), a = this.order[max(0, r - 1)], b = r ? i : this.order[1]; d.copy(this.rp[a]).sub(this.rp[b]).normalize(); if (!r) d.copy(this.rp[i]).sub(this.rp[this.order[1]]).normalize(); return this._basis(d, UP, new Quaternion()).invert(); });
    this.rootFixed = new Quaternion(); const h = this._top(); M.multiplyMatrices(inv, h.parent.matrixWorld).decompose(s, this.rootFixed, new Vector3()); this.rootMat = M.clone().invert(); this.parentOf = B.map((b) => B.indexOf(b.parent)); this.mid = B.map((b, i) => { if (this.parentOf[i] < 0) return null; return new Quaternion(); });
    this.seq = []; const walk = (o) => { const i = B.indexOf(o); if (i >= 0) this.seq.push(i); o.children.forEach(walk); }; walk(h); if (this.jaw) { this.jawRest = this.jaw.quaternion.clone(); const jq = new Quaternion(); M.multiplyMatrices(inv, this.jaw.matrixWorld).decompose(s, jq, new Vector3()); this.jawAxis = new Vector3(1, 0, 0).applyQuaternion(jq.invert()); const bend = new Vector3().subVectors(this.rp[this.order[0]], this.rp[this.order[1]]).normalize(); if (bend.z < 0) this.jawAxis.negate(); }
    this.trail = Array.from({ length: NT }, () => ({ x: 0, y: 0, z: 0 })); this.poly = Array.from({ length: NT + NB + 2 }, () => new Vector3()); this.travelled = 0; this.laid = false; this.headW = new Vector3(); this.headDir = new Vector3(0, 0, 1);
  }
  _top() { let b = this.bones[0]; while (this.bones.includes(b.parent)) b = b.parent; return b; }
  _under(a, b) { for (let p = a; p; p = p.parent) if (p === b) return true; return false; }
  has() { return false; }
  _basis(f, u, out) { side.crossVectors(u, f); if (side.lengthSq() < 1e-6) side.set(1, 0, 0); side.normalize(); up.crossVectors(f, side); return out.setFromRotationMatrix(m.makeBasis(side, up, f)); }
  // ---- the same controls as Motion
  gait(speed) { this.speed = speed; if (this.mode !== 'gait') this._begin('gait', null, 0.3); }
  loop(name, fade = 0.3) { name = name.replace(/^Spitter_/, ''); if (this.mode === 'loop' && this.name === name) return; this._begin('loop', name, fade); }
  shot(name, dur, fade = 0.12) { this._begin('shot', name.replace(/^Spitter_/, ''), fade); this.dur = dur || 1; }
  attack(name, fade = 0.12) { this._begin('attack', name, fade); }
  clock(u) { this.u = u; }
  _begin(mode, name, fade) { this.from.set(this.P); this.fade = 0; this.fadeT = fade; this.mode = mode; this.name = name; this.u = 0; }
  look(yaw, pitch) { this.lookYaw = clamp(yaw, -1.1, 1.1); this.lookPitch = clamp(pitch, -0.7, 0.7); }
  flinch(x, z, k = 1) { const l = hypot(x, z) || 1; this.fl.vx += (x / l) * k * 5; this.fl.vz += (z / l) * k * 5; }
  setLod(k) { this.lod = k; }
  tick(h) {
    this.t += h; if (this.fade < 1) this.fade = min(1, this.fade + h / this.fadeT); if (this.mode === 'loop') this.u += h; else if (this.mode === 'shot') this.u = min(1, this.u + h / this.dur); this.ly += (this.lookYaw - this.ly) * (1 - exp(-h * 8)); this.lp += (this.lookPitch - this.lp) * (1 - exp(-h * 8));
    const f = this.fl; f.vx += (-120 * f.x - 9 * f.vx) * h; f.vz += (-120 * f.z - 9 * f.vz) * h; f.x += f.vx * h; f.z += f.vz * h; this._lay();
  }
  /** Remember where the throat has been. */
  _lay() {
    const e = this.e, tr = this.trail, y = e.pos.y - (e.stepOffset || 0), s = STEP * this.k * (e.scale || 1); if (!this.laid || hypot(tr[0].x - e.pos.x, tr[0].z - e.pos.z) > 2) { this.laid = true; const sx = sin(e.yaw), cz = cos(e.yaw); for (let i = 0; i < NT; i++) { const a = i * s; tr[i].x = e.pos.x - sx * a; tr[i].z = e.pos.z - cz * a; tr[i].y = this._ground(tr[i].x, tr[i].z, y); } return; }
    let n = 0; while (n++ < 4) { const a = tr[0], b = tr[1], L = hypot(e.pos.x - b.x, e.pos.z - b.z); a.x = e.pos.x; a.z = e.pos.z; a.y = y; if (L < s * 2) break; const last = tr.pop(), k = s / L; last.x = b.x + (e.pos.x - b.x) * k; last.z = b.z + (e.pos.z - b.z) * k; last.y = this._ground(last.x, last.z, y); tr.unshift(last); const c = tr[0]; tr[0] = tr[1]; tr[1] = c; this.travelled += s; } // order: live head point, then fixed ones
  }
  _ground(x, z, base) { const g = this.e.groundAt?.(x, z); return g === g && g !== undefined && abs(g - base) < 2.5 ? g : base; }
  pose(dt) {
    if (!this.ok) return; this.wait += dt; if (this.lod > 0 && this.wait < (this.lod === 1 ? 0.03 : 0.07)) return; this.wait = 0; const e = this.e, P = this.P, sc = this.k * (e.scale || 1), n = this.bones.length, O = this.poly;
    if (this.mode === 'gait') { const w = smooth(this.speed / 1.6); at(SETS.Idle, this.t + this.seed * 3, T); for (let i = 0; i < NK; i++) T[i] += (flat[i] - T[i]) * w * 0.85; } else at(SETS[this.name] || SETS.Idle, this.mode === 'loop' ? this.u + this.seed : this.u, T); const fk = smooth(this.fade); for (let i = 0; i < NK; i++) P[i] = this.from[i] + (T[i] - this.from[i]) * fk;
    // the raised front, from the skull down to the ground: cubic curve in the plane the head looks along
    const yaw = e.yaw + this.ly * 0.8, fx = sin(yaw), fz = cos(yaw), bx = sin(e.yaw), bz = cos(e.yaw), by = e.pos.y - (e.stepOffset || 0) - (e.sink || 0), R = 0.09 * sc, sway = sin(this.t * 1.3 + this.seed * 5) * 0.035 * sc * (P[7] + 0.4); let N = 0;
    for (let i = 0; i <= NB; i++) { const t = 1 - i / NB, a = 3 * t * (1 - t) * (1 - t), b = 3 * t * t * (1 - t), c = t * t * t, f = (a * P[0] + b * P[2] + c * P[4]) * sc + this.fl.z * 0.5 * t * t * sc, h = (a * P[1] + b * P[3] + c * P[5]) * sc, w = t * t, X = bx + (fx - bx) * w, Z = bz + (fz - bz) * w, s = (sway + this.fl.x * 0.5 * sc) * t * t; O[N++].set(e.pos.x + X * f + bz * s, by + R + h, e.pos.z + Z * f - bx * s); }
    // then back along the trail, thrown into curves that stay put while the body flows through them
    const amp = 0.17 * sc * P[9], tr = this.trail, st = STEP * sc; for (let i = 1; i < NT; i++) { const a = tr[i - 1], b = tr[i], L = hypot(a.x - b.x, a.z - b.z) || 1, nx = (a.z - b.z) / L, nz = -(a.x - b.x) / L, s = i * st, ph = ((this.travelled + tr0(tr, st) - s) / (0.5 * sc)) * 1.9 + this.seed * 6, w = amp * min(1, s / (0.5 * sc)) * sin(ph + this.t * 0.25); O[N++].set(b.x + nx * w, b.y + R * (1 - 0.55 * (i / NT)) - (e.sink || 0) * 0.9, b.z + nz * w); }
    // march joints down the line with the chain's own lengths, so nothing stretches
    let j = 0, px = O[0].x, py = O[0].y, pz = O[0].z; this.p[this.order[0]].set(px, py, pz); for (let i = 1; i < n; i++) { const L = this.len[i - 1] * (e.scale || 1), L2 = L * L; while (j < N - 2) { const o = O[j + 1]; if ((o.x - px) ** 2 + (o.y - py) ** 2 + (o.z - pz) ** 2 >= L2) break; j++; } const a = O[j], b = O[j + 1]; let lo = 0, hi = 1; for (let s = 0; s < 7; s++) { const t = (lo + hi) / 2, x = a.x + (b.x - a.x) * t - px, y = a.y + (b.y - a.y) * t - py, z = a.z + (b.z - a.z) * t - pz; if (x * x + y * y + z * z < L2) lo = t; else hi = t; } px = a.x + (b.x - a.x) * hi; py = a.y + (b.y - a.y) * hi; pz = a.z + (b.z - a.z) * hi; this.p[this.order[i]].set(px, py, pz); }
    // turn positions into bone rotations, parents first. World axes here; the holder object carries only position and scale
    const o0 = this.order[0], o1 = this.order[1]; this.headDir.set(fx * cos(P[6] + this.lp), -sin(P[6] - this.lp), fz * cos(P[6] + this.lp)).normalize();
    // the back is carried along the chain from the tail: a neck that leans back past the vertical must not turn over
    const D = this.dv, E2 = this.dw; for (let r = 0; r < n; r++) if (r === 0) D[0].copy(this.headDir); else D[r].copy(this.p[this.order[r - 1]]).sub(this.p[this.order[r]]).normalize();
    for (let k = 0; k < 2; k++) { for (let r = 1; r < n - 1; r++) E2[r].copy(D[r]).multiplyScalar(2).add(D[r - 1]).add(D[r + 1]).normalize(); for (let r = 1; r < n - 1; r++) D[r].copy(E2[r]); } // a bend is shared by three or four joints, never one
    pu.copy(UP); for (let r = n - 1; r >= 0; r--) {
      const i = this.order[r]; d.copy(D[r]); if (r < n - 1) pu.applyQuaternion(q0.setFromUnitVectors(pd, d)); if (r > n * 0.45) pu.multiplyScalar(0.5).addScaledVector(UP, 0.5); pu.addScaledVector(d, -pu.dot(d)).normalize(); pd.copy(d);
      const roll = P[10] * smooth(1 - r / (n * 0.6)); v.copy(pu); if (roll > 0.01 || roll < -0.01) v.applyQuaternion(q1.setFromAxisAngle(d, -roll)); this._basis(d, v, this.w[i]).multiply(this.rb[i]).multiply(this.rq[i]);
    }
    const top = this.seq[0], B = this.bones, hs = 1 / (e.scale || 1); for (let s = 0; s < this.seq.length; s++) { const i = this.seq[s], par = this.parentOf[i]; q0.copy(par >= 0 ? this.w[par] : this.rootFixed).invert(); B[i].quaternion.copy(q0).multiply(this.w[i]); }
    // position of the chain's root: exact when the root is the skull; otherwise carried back through the pose
    if (top === o0 || top === this.order[n - 1]) v.copy(this.p[top]).sub(e.pos).multiplyScalar(hs); else v.copy(this.p[top]).sub(e.pos).multiplyScalar(hs); v.y += (e.stepOffset || 0) * hs; B[top].position.copy(v.applyMatrix4(this.rootMat)); this.headW.copy(this.p[o0]).addScaledVector(this.headDir, this.len[0] * 0.8); void o1;
    if (this.jaw) this.jaw.quaternion.copy(this.jawRest).multiply(q1.setFromAxisAngle(this.jawAxis, P[8] * 0.78)); for (const h of this.hood) h.b.quaternion.copy(h.rest).multiply(q1.setFromAxisAngle(Z, h.s * (1 - clamp(P[7], 0, 1.25)) * 1.08)); // sculpted spread; folds flat against the neck at rest
  }
  hand(out) { return out.copy(this.headW); }
}
const tr0 = (t, s) => min(s, hypot(t[0].x - t[1].x, t[0].z - t[1].z)); void wrap;
export default SerpentMotion;
