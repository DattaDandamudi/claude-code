// Feet on the ground: two-bone leg IK with pelvis drop and foot tilt, for slopes, stairs and rubble. Runs after the Animator has written the pose.
//   const ik = new FootIK(G, root, animator)     ik.update(dt, {weight 0..1, speed})     needs root.matrixWorld up to date; leaves all world matrices up to date
//   ik.contact[0|1]  0..1 how planted each foot is      ik.reset()     solve2(...) is exported for arms and other limbs
import * as THREE from 'three';
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _t = new THREE.Vector3(), _n = new THREE.Vector3(), _x = new THREE.Vector3(), _y = new THREE.Vector3(), _q = new THREE.Quaternion(), _p = new THREE.Quaternion(), _r = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0);
const pos = (o, v) => v.setFromMatrixPosition(o.matrixWorld), clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const _hit = { y: 0, normal: new THREE.Vector3(), surface: '', id: null };

/** Turn a bone by a world-space rotation and refresh the matrices below it. */
export function turnWorld(bone, q) { bone.parent.getWorldQuaternion(_p); bone.quaternion.premultiply(_p).premultiply(q); _p.invert(); bone.quaternion.premultiply(_p).normalize(); bone.updateMatrixWorld(true); }
/** Two-bone solve: bring `end` to `target` (world) by bending `mid` in its present plane. k blends. */
export function solve2(top, mid, end, target, k = 1) {
  pos(top, _a); pos(mid, _b); pos(end, _c); _t.copy(_c).lerp(target, k); const ab = _a.distanceTo(_b), bc = _b.distanceTo(_c), at = clamp(_a.distanceTo(_t), Math.abs(ab - bc) + 1e-3, (ab + bc) * 0.9995), ac = _a.distanceTo(_c); if (ab < 1e-4 || bc < 1e-4 || ac < 1e-4) return;
  _x.subVectors(_b, _a); _y.subVectors(_c, _a); _n.crossVectors(_x, _y); if (_n.lengthSq() < 1e-8) { _n.set(1, 0, 0).applyQuaternion(top.getWorldQuaternion(_q)); } _n.normalize(); // hinge axis
  const ang = (o1, o2, o) => Math.acos(clamp((o1 * o1 + o2 * o2 - o * o) / (2 * o1 * o2), -1, 1)), k0 = ang(ab, bc, ac), k1 = ang(ab, bc, at); _q.setFromAxisAngle(_n, k0 - k1); turnWorld(mid, _q); // knee: opening angle
  pos(end, _c); _x.subVectors(_c, _a).normalize(); _y.subVectors(_t, _a).normalize(); _q.setFromUnitVectors(_x, _y); turnWorld(top, _q);
}

export default class FootIK {
  constructor(G, root, an) {
    this.G = G; this.root = root; this.an = an; this.hips = an.bone('DEF-hips'); this.legs = ['L', 'R'].map((s) => ({ thigh: an.bone('DEF-thigh' + s), shin: an.bone('DEF-shin' + s), foot: an.bone('DEF-foot' + s), toe: an.bone('DEF-toe' + s), off: 0, n: new THREE.Vector3(0, 1, 0), has: true })); this.ok = !!this.hips && this.legs.every((l) => l.thigh && l.shin && l.foot); this.pelvis = 0; this.w = 0; this.contact = [1, 1]; this.ankle = 0.08 * an.hipScale;
    if (this.ok) { root.updateMatrixWorld(true); pos(this.legs[0].foot, _a); this.ankle = clamp(_a.y - root.matrixWorld.elements[13], 0.04, 0.16); }
  }
  reset() { this.pelvis = 0; for (const l of this.legs) { l.off = 0; l.n.set(0, 1, 0); } }
  update(dt, { weight = 1, speed = 0 } = {}) {
    if (!this.ok) return; this.w += (weight - this.w) * (1 - Math.exp(-dt * 10)); const P = this.G.physics, y0 = this.root.matrixWorld.elements[13], W = this.w; if (W < 0.01 || !P?.ground) return; let lo = 9, hi = -9; const run = clamp(speed / 5, 0, 1);
    for (let i = 0; i < 2; i++) { // where is the floor under each foot?
      const l = this.legs[i]; pos(l.foot, _a); l.y = _a.y; if (l.toe) { pos(l.toe, _b); _a.lerp(_b, 0.55); } const g = P.ground(_a.x, _a.z, y0 - 0.52, _hit); let off = 0; if (g && Math.abs(g.y - y0) < 0.5) { off = g.y - y0; _n.set(g.normal.x, g.normal.y, g.normal.z); if (_n.y < 0.6) _n.copy(UP); l.has = true; } else { _n.copy(UP); l.has = false; }
      const lift = l.y - y0 - this.ankle; this.contact[i] = clamp(1 - lift / 0.1, 0, 1); l.off += (off - l.off) * (1 - Math.exp(-dt * (off > l.off ? 26 : 16))); l.n.lerp(_n, 1 - Math.exp(-dt * 14)).normalize(); lo = Math.min(lo, l.off); hi = Math.max(hi, l.off);
    }
    let drop = clamp(lo, -0.38, 0.12); if (drop < 0) drop *= 1 - run * 0.45; else drop *= 1 - run; this.pelvis += (drop - this.pelvis) * (1 - Math.exp(-dt * 13)); const d = this.pelvis * W;
    if (Math.abs(d) > 1e-4) { this.hips.parent.getWorldQuaternion(_q).invert(); _a.set(0, d / (this.hips.parent.matrixWorld.getMaxScaleOnAxis() || 1), 0).applyQuaternion(_q); this.hips.position.add(_a); this.hips.updateMatrixWorld(true); }
    for (let i = 0; i < 2; i++) {
      const l = this.legs[i], swing = 1 - this.contact[i], off = l.off * W * (l.off < 0 ? 1 - swing * run * 0.5 : 1); if (Math.abs(off - d) > 0.002) { pos(l.foot, _t); const keep = _c.set(_t.x, l.y + off, _t.z); const tgt = this._tgt || (this._tgt = new THREE.Vector3()); tgt.copy(keep); l.foot.getWorldQuaternion(_r); const fr = this._fr || (this._fr = new THREE.Quaternion()); fr.copy(_r); solve2(l.thigh, l.shin, l.foot, tgt, 1); l.foot.getWorldQuaternion(_r); turnWorld(l.foot, _q.copy(fr).multiply(_r.invert())); }
      const k = W * this.contact[i]; if (l.n.y < 0.9995 && k > 0.02) { _q.setFromUnitVectors(UP, l.n); _r.identity().slerp(_q, k * 0.9); turnWorld(l.foot, _q.copy(_r)); }
    }
  }
  debugState() { return { w: +this.w.toFixed(2), pelvis: +this.pelvis.toFixed(3), off: this.legs.map((l) => +l.off.toFixed(3)) }; }
}
