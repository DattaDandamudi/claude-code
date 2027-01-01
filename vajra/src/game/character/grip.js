// The weapon hand. The clips close an empty fist; this lays the fingers and thumb round the shaft that is really there, and braces the other palm on it while guarding.
//   const g = new Grip(root, animator, socket)     root.matrixWorld current, body in its bind pose (the solve happens once, here; it also seats the socket in the palm)
//   g.hold(w, dt)      after the clips are written, before world matrices: w 0..1 how much of the grip to wear        g.brace(w, dt)     after world matrices: left palm to the shaft
import * as THREE from 'three';
import { solve2 } from './ik.js';
const V = () => new THREE.Vector3(), FINGERS = ['DEF-f_index0', 'DEF-f_middle0', 'DEF-f_ring0', 'DEF-f_pinky0'];
const R = 0.0175, SKIN = 0.0085, PALM = 0.0125; // shaft radius at the grip, half a finger's thickness, how deep the knuckle joints lie behind the palm
const at = (o, v) => v.setFromMatrixPosition(o.matrixWorld), _a = V(), _b = V(), _c = V(), _d = V(), _q = new THREE.Quaternion(), _p = new THREE.Quaternion(), _n = V(), _t = V();
/** Turn a bone so that the world direction `from` becomes `to`. */
function aim(b, from, to) { _q.setFromUnitVectors(from, to); b.parent.getWorldQuaternion(_p); b.quaternion.premultiply(_p).premultiply(_q).premultiply(_p.invert()).normalize(); b.updateMatrixWorld(true); }

export default class Grip {
  constructor(root, an, socket) {
    this.w = 0; this.b = 0; this.pose = []; this.ok = false; const h = this.hand = an.bone('DEF-handR'), bone = (n) => an.bone(n); if (!h || !socket?.parent || !bone('DEF-f_middle01R')) return;
    const chains = [...FINGERS, 'DEF-thumb0'].map((n) => [1, 2, 3].map((i) => bone(n + i + 'R'))); if (chains.some((c) => c.some((b) => !b))) return; root.updateMatrixWorld(true); const keep = chains.flat().map((b) => b.quaternion.clone()), K = chains.slice(0, 4).map((c) => at(c[0], V()));
    // the palm's own axes: across (little finger to index), along (wrist to knuckles), out (towards the thumb side of a closing fist)
    const along = at(chains[1][0], V()).sub(at(h, _a)).normalize(), across = K[0].clone().sub(K[3]).normalize(), out = V().crossVectors(along, across).normalize(); if (out.dot(at(chains[4][1], _a).sub(at(h, _b))) < 0) out.negate();
    const axis = V().set(0, 1, 0).applyQuaternion(socket.getWorldQuaternion(_q)), mid = K[1].clone().add(K[2]).multiplyScalar(0.5), C = mid.addScaledVector(out, R + PALM).addScaledVector(along, -0.006); // the line the shaft runs along
    this.seat = socket.parent.worldToLocal(C.clone()); this.was = socket.position.clone(); socket.position.copy(this.seat); socket.updateMatrixWorld(true); const D = R + SKIN;
    chains.forEach((c, f) => { const thumb = f === 4, s = thumb ? -1 : 1, dir = V(), len = c.map((b, i) => (i < 2 ? at(c[i + 1], _a).distanceTo(at(b, _b)) : 0)); len[2] = len[1] * 0.85; const turn = V().crossVectors(along, out).normalize(); if (turn.dot(axis) < 0) axis.negate(); // turning about `turn` closes a finger: along -> out
      for (let i = 0; i < 3; i++) { const b = c[i]; at(b, _a); if (i < 2) dir.copy(at(c[i + 1], _b)).sub(_a).normalize(); _c.subVectors(C, _a); _c.addScaledVector(axis, -_c.dot(axis)); const d = Math.max(_c.length(), 1e-4); _c.divideScalar(d); let phi = d <= D ? Math.PI / 2 : Math.asin(D / d); /* tangent to the shaft */ if (i) phi += (Math.acos(THREE.MathUtils.clamp((d * d + len[i] * len[i] - D * D) / (2 * d * len[i]), -1, 1)) - phi) * 0.65; /* and mostly with its far end on it too: flesh gives */ _d.copy(_c).applyAxisAngle(axis, -s * phi); const lean = THREE.MathUtils.clamp(dir.dot(axis), -0.3, 0.3) * (thumb ? 0.9 : 0.5); _d.addScaledVector(axis, lean).normalize(); if (i === 2) dir.copy(this._last); this._last = _d.clone(); aim(b, dir, _d); } });
    chains.flat().forEach((b, i) => { this.pose.push({ b, q: b.quaternion.clone() }); b.quaternion.copy(keep[i]); }); h.updateMatrixWorld(true); this.ok = true;
    this.socket = socket; const L = this.L = { top: bone('DEF-upper_armL'), mid: bone('DEF-forearmL'), end: bone('DEF-handL') }, m1 = bone('DEF-f_middle01L'), i1 = bone('DEF-f_index01L'), p1 = bone('DEF-f_pinky01L'), t2 = bone('DEF-thumb02L'); this.two = !!(L.top && L.mid && L.end && m1 && i1 && p1 && t2);
    if (this.two) { const e = at(L.end, V()), k = at(m1, V()), al = k.clone().sub(e).normalize(), n = V().crossVectors(al, at(i1, V()).sub(at(p1, _b))).normalize(); if (n.dot(at(t2, V()).sub(e)) < 0) n.negate(); _q.copy(L.end.getWorldQuaternion(_p)).invert(); L.n = n.clone().applyQuaternion(_q); L.palm = e.clone().lerp(k, 0.72).addScaledVector(n, PALM).sub(e).applyQuaternion(_q); } // palm normal and middle, in the hand's own frame
  }
  hold(w, dt) { if (!this.ok) return; this.w += (w - this.w) * (1 - Math.exp(-dt * 16)); if (this.w < 0.003) return; for (const f of this.pose) f.b.quaternion.slerp(f.q, this.w); }
  /** Left palm against the shaft, `up` metres above the grip where the weapon is `r` thick. The hand keeps the angle the clip gave it. */
  brace(w, dt, up = 0.165, r = 0.02) {
    if (!this.ok || !this.two) return; this.b += (w - this.b) * (1 - Math.exp(-dt * 14)); if (this.b < 0.01) return; const L = this.L; this.socket.getWorldQuaternion(_p); _a.set(0, up, 0).applyQuaternion(_p).add(at(this.socket, _b)); L.end.getWorldQuaternion(this.q0 ||= new THREE.Quaternion());
    _n.copy(L.n).applyQuaternion(this.q0); _t.copy(_a).addScaledVector(_n, -(r + 0.003)).sub(_d.copy(L.palm).applyQuaternion(this.q0)); if (_t.distanceTo(at(L.end, _c)) > 0.45) return; (this.goal ||= V()).copy(_t); solve2(L.top, L.mid, L.end, this.goal, this.b, 1); L.end.parent.getWorldQuaternion(_p).invert(); L.end.quaternion.copy(_p).multiply(this.q0); L.end.updateMatrixWorld(true);
  }
}
