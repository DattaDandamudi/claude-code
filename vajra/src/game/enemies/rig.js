// Poses any body built on the shared humanoid skeleton from 40 numbers: hips, spine, head, two hands, two feet. Two-bone IK for limbs, everything expressed in the body's own
// axes (x left, y up, z forward), so it does not care how the bones of a given file are oriented. Used when a clip is missing, for crawling, and for reactions no clip covers.
//   const rig = new Rig(root)   rig.ok   rig.apply(P)     P: see F below; distances are fractions of leg length, angles radians
import { Vector3, Quaternion, Matrix4 } from 'three';

/** Offsets into a pose. x of hands and feet points outwards from the body, so the same numbers read the same on both sides. */
export const F = { h: 0, hr: 3, s: 6, n: 9, R: 12, Re: 15, Rw: 18, L: 21, Le: 24, Lw: 27, fR: 30, fL: 34, k: 38 };
export const NP = 40;
const SEG = ['hips', 'spine001', 'spine002', 'spine003', 'neck', 'head', 'shoulderR', 'upper_armR', 'forearmR', 'handR', 'shoulderL', 'upper_armL', 'forearmL', 'handL', 'thighR', 'shinR', 'footR', 'toeR', 'thighL', 'shinL', 'footL', 'toeL'];
const HIPS = 0, SP1 = 1, SP2 = 2, SP3 = 3, NECK = 4, HEAD = 5, SHR = 6, ARR = 7, SHL = 10, ARL = 11, THR = 14, THL = 18;
const key = (s) => s.replace(/^DEF[-_]?/i, '').replace(/[^a-z0-9]/gi, '').toLowerCase();
const X = new Vector3(1, 0, 0), Y = new Vector3(0, 1, 0), Z = new Vector3(0, 0, 1);
const v = Array.from({ length: 12 }, () => new Vector3()), q = Array.from({ length: 8 }, () => new Quaternion()), m = new Matrix4(), qi = new Quaternion(), qa = new Quaternion(), qb = new Quaternion();
const ax = new Vector3(), ay = new Vector3(), az = new Vector3();

/** Orientation whose x runs along dir and whose y leans to pole. */
function frame(dir, pole, out) { ax.copy(dir).normalize(); ay.copy(pole).addScaledVector(ax, -pole.dot(ax)); if (ay.lengthSq() < 1e-8) ay.set(ax.y, ax.z, ax.x).addScaledVector(ax, -(ax.y * ax.x + ax.z * ax.y + ax.x * ax.z)); ay.normalize(); az.crossVectors(ax, ay); return out.setFromRotationMatrix(m.makeBasis(ax, ay, az)); }
export function euler(x, y, z, out) { qa.setFromAxisAngle(Y, y); qb.setFromAxisAngle(X, x); out.copy(qa).multiply(qb); return out.multiply(qa.setFromAxisAngle(Z, z)); }

export class Rig {
  constructor(root) {
    const map = new Map(); root.traverse((o) => { if (o.isBone || /^DEF/i.test(o.name)) { const k = key(o.name); if (!map.has(k)) map.set(k, o); } }); const pick = SEG.map((n) => map.get(key(n)) || null);
    this.bones = pick; this.map = map; this.ok = !!(pick[HIPS] && pick[THR] && pick[THL] && pick[ARR] && pick[ARL] && pick[HEAD]); if (!this.ok) return;
    root.updateMatrixWorld(true); const inv = new Matrix4().copy(root.matrixWorld).invert(), M = new Matrix4(), s = new Vector3(), n = SEG.length;
    this.par = pick.map((b) => { let p = b?.parent; while (p && !pick.includes(p) && p !== root) p = p.parent; return p ? pick.indexOf(p) : -1; });
    this.P = Array.from({ length: n }, () => new Vector3()); this.Q = Array.from({ length: n }, () => new Quaternion()); this.local = pick.map((b) => (b ? b.quaternion.clone() : null));
    pick.forEach((b, i) => { if (b) M.multiplyMatrices(inv, b.matrixWorld).decompose(this.P[i], this.Q[i], s); });
    // bones that sit between two of ours (or between the root and the hips) keep their rest rotation: remember the fixed turn from our parent to the bone's true parent
    this.up = pick.map((b, i) => { if (!b) return null; const t = new Quaternion(); if (b.parent === root) return t; M.multiplyMatrices(inv, b.parent.matrixWorld).decompose(s, t, new Vector3()); const p = this.par[i]; return p >= 0 ? this.Q[p].clone().invert().multiply(t) : t; });
    this.hipMat = new Matrix4().multiplyMatrices(inv, pick[HIPS].parent.matrixWorld).invert(); this.hipRest = pick[HIPS].position.clone();
    const D = (a, b) => this.P[a].distanceTo(this.P[b]); this.leg = [D(THR, THR + 1), D(THR + 1, THR + 2), D(THL, THL + 1), D(THL + 1, THL + 2)]; this.arm = [D(ARR, ARR + 1), D(ARR + 1, ARR + 2), D(ARL, ARL + 1), D(ARL + 1, ARL + 2)];
    this.unit = this.P[THR].y - this.P[THR + 2].y; this.reach = this.arm[0] + this.arm[1]; this.ankle = this.P[THR + 2].y; this.hipY = this.P[HIPS].y;
    this.W = Array.from({ length: n }, () => new Quaternion()); this.J = Array.from({ length: n }, () => new Vector3()); this.delta = Array.from({ length: n }, () => new Quaternion());
    const rest = (i, j, pole) => frame(v[0].copy(this.P[j]).sub(this.P[i]), pole, new Quaternion()).invert();
    this.restI = { ur: rest(ARR, ARR + 1, Z.clone().negate()), fr: rest(ARR + 1, ARR + 2, Z.clone().negate()), ul: rest(ARL, ARL + 1, Z.clone().negate()), fl: rest(ARL + 1, ARL + 2, Z.clone().negate()), tr: rest(THR, THR + 1, Z), sr: rest(THR + 1, THR + 2, Z), tl: rest(THL, THL + 1, Z), sl: rest(THL + 1, THL + 2, Z) };
    this.fingers = []; for (const [k, b] of map) { const f = /^(f(index|middle|ring|pinky)|thumb)0?(\d)([lr])$/.exec(k); if (f) this.fingers.push({ b, rest: b.quaternion.clone(), thumb: f[1] === 'thumb', j: +f[3], right: f[4] === 'r' }); }
  }
  /** Close the hands: k 0 open .. 1 fist. Once, not per frame. */
  grip(right, left) { for (const f of this.fingers) { const k = f.right ? right : left; f.b.quaternion.copy(f.rest).multiply(qa.setFromAxisAngle(X, (f.thumb ? 0.35 : f.j === 1 ? 1.15 : 1.35) * k)); } }
  /** Back to the bind pose (a clip that leaves some bones alone expects it). */
  reset() { for (let i = 0; i < this.bones.length; i++) if (this.bones[i]) this.bones[i].quaternion.copy(this.local[i]); this.bones[HIPS].position.copy(this.hipRest); }

  _put(i, d) { // absolute turn d (body axes) for bone i, position from its parent
    const b = this.bones[i]; this.delta[i].copy(d); if (!b) { if (this.par[i] >= 0) this.J[i].copy(this.J[this.par[i]]); return; } const W = this.W[i].copy(d).multiply(this.Q[i]), p = this.par[i];
    if (p >= 0) { qi.copy(this.W[p]).multiply(this.up[i]); this.J[i].copy(this.P[i]).sub(this.P[p]).applyQuaternion(this.delta[p]).add(this.J[p]); } else qi.copy(this.up[i]);
    b.quaternion.copy(qi.invert()).multiply(W);
  }
  _limb(root, i, a, b, target, pole, r0, r1, end) { // i: upper bone; two-bone IK towards target; writes both and returns the reached end point
    const S = this.J[i], d = v[1].copy(target).sub(S), L = Math.max(0.02, Math.min(d.length(), (a + b) * 0.998)); d.normalize(); const pp = v[2].copy(pole).addScaledVector(d, -pole.dot(d)); if (pp.lengthSq() < 1e-6) pp.set(d.y, d.z, d.x).addScaledVector(d, -(d.y * d.x + d.z * d.y + d.x * d.z)); pp.normalize();
    const c = Math.max(-1, Math.min(1, (a * a + L * L - b * b) / (2 * a * L))), sn = Math.sqrt(1 - c * c); const e = v[3].copy(S).addScaledVector(d, a * c).addScaledVector(pp, a * sn), t = v[4].copy(S).addScaledVector(d, L);
    this._put(i, frame(v[5].copy(e).sub(S), pp, q[0]).multiply(r0)); this._put(i + 1, frame(v[5].copy(t).sub(e), pp, q[0]).multiply(r1)); end.copy(t);
  }
  /** P: pose numbers (radians, leg/arm fractions). Feet: x out, y up, z forward from the root on the ground, plus pitch; footYaw adds a turn to each. */
  apply(P, footYaw0 = 0, footYaw1 = 0) {
    if (!this.ok) return; const U = this.unit, { J, delta } = this;
    // hips
    const hp = this.bones[HIPS]; J[HIPS].copy(this.P[HIPS]); J[HIPS].x += P[0] * U; J[HIPS].y += P[1] * U; J[HIPS].z += P[2] * U; euler(P[3], P[4], P[5], q[1]); this._put(HIPS, q[1]); hp.position.copy(J[HIPS]).applyMatrix4(this.hipMat);
    if (this.par[HIPS] < 0) J[HIPS].copy(J[HIPS]); // spine: three joints share the bend, each a third further
    for (let i = 0; i < 3; i++) { const k = (i + 1) / 3; euler(P[6] * k, P[7] * k, P[8] * k, q[2]); q[3].copy(q[1]).multiply(q[2]); this._put(SP1 + i, q[3]); }
    q[4].copy(delta[SP3]); for (let i = 0; i < 2; i++) { const k = i ? 1 : 0.45; euler(P[9] * k, P[10] * k, P[11] * k, q[2]); q[3].copy(q[4]).multiply(q[2]); this._put(NECK + i, q[3]); }
    // arms: targets live in the chest's axes
    for (let s = 0; s < 2; s++) {
      const o = s ? F.L : F.R, sg = s ? 1 : -1, A = s ? ARL : ARR, sh = s ? SHL : SHR, a = this.arm[s * 2], b = this.arm[s * 2 + 1], T = v[6].set(P[o] * sg, P[o + 1], P[o + 2]).multiplyScalar(a + b).applyQuaternion(q[4]), pole = v[7].set(P[o + 3] * sg, P[o + 4], P[o + 5]).applyQuaternion(q[4]);
      const lift = Math.max(0, P[o + 1]) * 0.45, fw = P[o + 2] * 0.25; euler(0, -sg * fw, sg * lift, q[2]); q[3].copy(q[4]).multiply(q[2]); this._put(sh, q[3]); // the collarbone follows a raised or reaching arm
      if (!this.bones[sh]) { delta[sh].copy(q[4]); J[sh].copy(J[SP3]); } J[A].copy(this.P[A]).sub(this.P[this.par[A]]).applyQuaternion(delta[this.par[A]]).add(J[this.par[A]]); T.add(J[A]);
      this._limb(sh, A, a, b, T, pole, s ? this.restI.ul : this.restI.ur, s ? this.restI.fl : this.restI.fr, v[8]);
      euler(P[o + 7], sg * P[o + 6], P[o + 8] * sg, q[2]); q[3].copy(delta[A + 1]).multiply(q[2]); this._put(A + 2, q[3]);
    }
    // legs: targets on the ground under the root
    for (let s = 0; s < 2; s++) {
      const o = s ? F.fL : F.fR, sg = s ? 1 : -1, H = s ? THL : THR, T = v[6].set(P[o] * U * sg, this.ankle + P[o + 1] * U, P[o + 2] * U), yaw = s ? footYaw1 : footYaw0, pole = v[7].set(sg * P[F.k + s], 0.15, 1).applyQuaternion(q[5].setFromAxisAngle(Y, P[4] * 0.6 + yaw * 0.4)); if (P[3] > 0.9) pole.set(sg * P[F.k + s], -1, 0.2); // face down: knees to the ground
      J[H].copy(this.P[H]).sub(this.P[HIPS]).applyQuaternion(delta[HIPS]).add(J[HIPS]); this._limb(HIPS, H, this.leg[s * 2], this.leg[s * 2 + 1], T, pole, s ? this.restI.tl : this.restI.tr, s ? this.restI.sl : this.restI.sr, v[8]);
      euler(P[o + 3], yaw + sg * 0.12, 0, q[3]); this._put(H + 2, q[3]); euler(Math.min(0, P[o + 3] * 0.2), yaw + sg * 0.12, 0, q[3]); if (this.bones[H + 3]) this._put(H + 3, q[3]);
    }
  }
  /** Turn bones on top of whatever a clip wrote: used for flinches and looking. d in body axes. */
  add(i, d) { const b = this.bones[i]; if (!b) return; // local' = parentWorld^-1 * d * parentWorld * local, with the rest pose standing in for the parent's turn: right enough for small angles
    qi.copy(this.par[i] >= 0 ? this.Q[this.par[i]] : q[0].identity()).multiply(this.up[i]); qa.copy(qi).invert().multiply(d).multiply(qi); b.quaternion.premultiply(qa); }
}
export const BONE = { HIPS, SP1, SP2, SP3, NECK, HEAD, HANDR: 9, HANDL: 13 };
