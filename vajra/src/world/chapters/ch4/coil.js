// Vritra, near enough to touch. Beside the terrace of the fight his body comes out of one rock and goes into another; when she arrives it begins to slide, and when the fight is done the last of it runs by.
// The same body the fight uses (game/boss/vritra/body.js: sculpted rings, hide, shade, motion vectors), laid on a fixed line through the mountain. What is not in the gap lies straight down inside the rock.
//   slide(speed, seconds)   still()   leave()  the tail goes by, then it is gone      reset(present)      gone: metres of him that have passed      near: where he can be touched
import * as THREE from 'three';
import { TERRACE, at } from './plan.js';
import Body from '../../../game/boss/vritra/body.js';
import { RING, SAMPLES, DS, LEN, girth } from '../../../game/boss/vritra/spine.js';

const V3 = THREE.Vector3, clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
/** s along the terrace, u to its right, height of the axis over the terrace floor. */
const LINE = [[-25, 27.5, -19], [-21, 24.8, -8.5], [-16, 20.8, -1.2], [-10.5, 16.6, 1.2], [-4.8, 13.75, 2.0], [0.4, 12.75, 2.4], [5.6, 13.7, 3.2], [11, 16.6, 3.8], [16.2, 21.2, 2.2], [20.5, 25.5, -5], [24, 28.5, -14]];

/** A line with even stations; beyond its ends it goes straight down. */
class Track {
  constructor(pts, step = 0.25) {
    const c = new THREE.CatmullRomCurve3(pts, false, 'centripetal'); c.arcLengthDivisions = 600; this.L = c.getLength(); this.n = Math.round(this.L / step); this.step = this.L / this.n; this.p = c.getSpacedPoints(this.n); this.t = this.p.map((_, i) => this.p[Math.min(this.n, i + 1)].clone().sub(this.p[Math.max(0, i - 1)]).normalize());
  }
  at(q, out) { if (q <= 0) return out.copy(this.p[0]).setY(this.p[0].y + q); if (q >= this.L) return out.copy(this.p[this.n]).setY(this.p[this.n].y - (q - this.L)); const f = q / this.step, i = Math.min(this.n - 1, f | 0); return out.lerpVectors(this.p[i], this.p[i + 1], f - i); }
}
class Lying { // stands in for the spine of the fight: writes position, girth and frame of 361 stations
  constructor(track) { this.track = track; this.gone = 0; this.breath = 0; this.fresh = true; this.a = new V3(); this.b = new V3(); this.t = new V3(); this.x = new V3(); this.u = new V3(); this.m = new THREE.Matrix4(); this.q = new THREE.Quaternion(); this.pq = new THREE.Quaternion(); }
  /** Deep in the rock: throws no shadow and is never seen. */
  buried(s) { const q = this.gone - s; return q < -6 || q > this.track.L + 6; }
  sample(alpha, D) {
    const W = SAMPLES * 4, T = this.track; if (!this.fresh) D.copyWithin(W * 2, 0, W * 2); this.pq.identity();
    for (let i = 0; i < SAMPLES; i++) {
      const s = i * DS, q = this.gone - s, o = i * 4; T.at(q, this.a); T.at(q + 0.6, this.b); this.t.copy(this.a); T.at(q - 0.6, this.a); this.t.subVectors(this.a, this.b).normalize(); T.at(q, this.a); // the body runs from nape to tail: backwards along the line
      this.u.set(0, 1, 0); if (Math.abs(this.t.y) > 0.92) this.u.set(0.78, 0, -0.62); this.u.addScaledVector(this.t, -this.u.dot(this.t)).normalize(); this.x.crossVectors(this.u, this.t); this.m.makeBasis(this.x, this.u, this.t); this.q.setFromRotationMatrix(this.m); if (this.q.dot(this.pq) < 0) this.q.set(-this.q.x, -this.q.y, -this.q.z, -this.q.w); this.pq.copy(this.q);
      const k = 1 + 0.022 * Math.sin(this.breath - s * 0.055); D[o] = this.a.x - RING.x; D[o + 1] = this.a.y - RING.y; D[o + 2] = this.a.z - RING.z; D[o + 3] = girth(s) * k; D[W + o] = this.q.x; D[W + o + 1] = this.q.y; D[W + o + 2] = this.q.z; D[W + o + 3] = this.q.w;
    }
    if (this.fresh) { D.copyWithin(W * 2, 0, W * 2); this.fresh = false; }
  }
}
export class CloseCoil {
  constructor(G) {
    this.G = G; const pts = LINE.map(([s, u, y]) => { const [x, z] = at(TERRACE, s, u); return new V3(x, TERRACE.y + y, z); }); this.track = new Track(pts); this.spine = new Lying(this.track); this.speed = 0; this.want = 0; this.acc = 1; this.present = false; this.leaving = false; this.sfxT = 0; this.grindT = 0;
    { const [x, z] = at(TERRACE, 0.4, 9.4); this.near = new V3(x, TERRACE.y + 1.2, z); } { const [x, z] = at(TERRACE, -9, 15.6); this.out = new V3(x, TERRACE.y - 1.2, z); } { const [x, z] = at(TERRACE, 9.5, 15.4); this.into = new V3(x, TERRACE.y + 0.8, z); } this.start = this.track.L + 14;
  }
  async load() { const G = this.G; try { this.body = new Body(G, this.spine); await this.body.load(); this.body.tint?.(0.58); } catch (e) { console.warn('[ch4] coil', e.message); this.body = null; return; } const g = this.body.group; g.name = 'ch4 coil'; g.visible = false; G.world.add(g);
    // something to lean on, and for the vajra to ring against
    const P = G.physics; if (P?.addStatic) { const c = new THREE.CatmullRomCurve3(this.track.p.filter((_, i) => i % 8 === 0 && i * this.track.step > 12 && i * this.track.step < this.track.L - 12)), t = new THREE.TubeGeometry(c, 16, 3.15, 9); P.addStatic(t, new THREE.Matrix4(), { surface: 'scale', id: 'ch4.coil', chapter: 4 }); } this.reset(false); }
  reset(present = true) { this.spine.gone = this.start; this.spine.fresh = true; this.speed = this.want = 0; this.leaving = false; this._show(present); }
  _show(on) { this.present = on; if (this.body) this.body.group.visible = on; this.G.physics?.setEnabled?.('ch4.coil', on); this._sound(on ? this.speed : 0); }
  slide(speed = 2, sec = 2) { this.want = speed; this.acc = Math.abs(speed - this.speed) / Math.max(0.05, sec); if (speed > 0.3) this.G.events?.emit('shake', { amp: 0.16, freq: 9, dur: 1.2, pos: this.near }); }
  still(sec = 3) { this.slide(0, sec); }
  leave() { if (this.present) { this.leaving = true; this.slide(9, 2.5); } }
  /** Metres of body still to come past the gap. */
  get left() { return LEN + this.track.L * 0.5 - this.spine.gone; }
  _sound(v) { const A = this.G.audio; if (v > 0.15 && !this.loop) try { this.loop = A?.loop?.('vritra_scales', { pos: this.near.clone(), gain: 0.01 }); } catch { /* not in the bank */ } this.loop?.set?.({ gain: Math.min(1, v * 0.35) }); if (v <= 0.05 && this.loop) { this.loop.stop?.(0.8); this.loop = null; } }
  update(dt) {
    if (!this.present || !this.body) return; if (dt > 0) {
      this.speed += clamp(this.want - this.speed, -this.acc * dt, this.acc * dt); this.spine.gone += this.speed * dt; this.spine.breath += dt * 1.1; this._sound(this.speed); if (!this.leaving && this.left < 74) this.want = Math.min(this.want, 0.25); // there is always more of him, until it is time
      if ((this.grindT -= dt * this.speed) < 0 && this.speed > 0.6) { this.grindT = 2.6; const fx = this.G.fx; this.gi = !this.gi; fx?.burst?.('vritra_grind', { pos: this.gi ? this.out : this.into, scale: 0.55 }); fx?.burst?.('dust_slide', { pos: this.near, scale: 1 }); }
      if (this.left < -4) { this._show(false); this.leaving = false; this.G.events?.emit('ch4:coil', { gone: true }); return; }
    }
    this.body.update(1, this.G.camera);
  }
  hush() { this._sound(0); }
  dispose() { this._sound(0); this.body?.dispose?.(); this.body = null; }
}
