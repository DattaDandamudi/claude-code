// What he leaves behind: a hill of stone along the seven gates, his head laid down on the paving beside the stair, eyes shut. In the normal flow the fight leaves it standing (game/boss/vritra.js);
// this one is for a game continued after the victory and for the pictures behind the credits, when that fight never happened in this session. Same body, same head, same final pose, nothing that moves.
//   await load()      update()      dispose()      for the walk round him: closed tubes and one box to bump into
import * as THREE from 'three';
import Spine, { RING, LEN, SAMPLES, girth } from '../../../game/boss/vritra/spine.js';
import Body from '../../../game/boss/vritra/body.js';
import Head from '../../../game/boss/vritra/head.js';

const V3 = THREE.Vector3, UP = new V3(0, 1, 0), NAPE = new V3(RING.x + 9.3, RING.y + 2.6, RING.z + 13), FACES = new V3(RING.x + 2.5, RING.y + 0.9, RING.z + 28.5); // she starts at x 0, z +20, his snout ends some six metres from there
/** Where he lies for good. The south, where the stair comes up, stays free: his tail ends before it and his head lies beside it. */
export function lay(S) {
  const d = FACES.clone().sub(NAPE).normalize(), q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(d, new V3(), UP)), u = UP.clone().applyQuaternion(q), l = Math.hypot(d.x, d.z), a = Math.atan2(NAPE.z - RING.z, NAPE.x - RING.x);
  S.dir = 1; S.loop.k = S.tail.k = S.wave.amp = S.sway = 0; S.theta = a - 1.3 * S.dir; /* the neck lies on the paving for twenty metres before it climbs to the gate */ S.speed = 0; S.rest = 1; S.neck = 38; S.soft = 0.5; S.ground = 0; S.head.pos = NAPE.toArray(); S.head.dir = d.toArray(); S.face = [d.x / l, 0, d.z / l]; S.headUp = u.toArray(); S.reset(); for (let i = 0; i < 240; i++) S.step(1 / 60); S.q?.set?.(S.p); return { pos: NAPE, dir: d, q };
}
/** For the walk round him: closed tubes and one box to bump into. Gone again with setEnabled('ch4.hill', false). */
export function bump(G, S, { dir, q }) {
  const P = G.physics, n = [0, 0, 0]; if (!P?.addStatic) return; const line = (s0, s1, r) => { const p = []; for (let s = s0; s <= s1; s += 5) { S.at(s, n); p.push(new V3(...n)); } P.addStatic(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(p), p.length * 2, r, 9), new THREE.Matrix4(), { surface: 'stone', id: 'ch4.hill', chapter: 4 }); for (const e of [p[0], p[p.length - 1]]) P.addStatic(new THREE.SphereGeometry(r, 10, 7), new THREE.Matrix4().makeTranslation(e.x, e.y, e.z), { surface: 'stone', id: 'ch4.hill', chapter: 4 }); /* a tube is hollow: closed at both ends, or she slips into him */ };
  line(1, 31, 1.95); line(31, 111, girth(70) * 0.96); line(111, 146, girth(126) * 0.95); line(146, Math.min(171, LEN), girth(158) * 0.9); const c = NAPE.clone().addScaledVector(dir, 4); P.addStatic(new THREE.BoxGeometry(3.0, 3.2, 8.4), new THREE.Matrix4().compose(c, q, new V3(1, 1, 1)), { surface: 'stone', id: 'ch4.hill', chapter: 4 }); P.build?.();
}

export class Hill {
  constructor(G) { this.G = G; this.ready = false; this.dead = false; }
  async load() {
    const G = this.G, T = G.world?.terrain, S = (this.spine = new Spine({ floorAt: T?.heightAt ? (x, z) => T.heightAt(x, z) : null })); this.body = new Body(G, S); this.head = new Head(G, this.body); this.group = new THREE.Group(); this.group.name = 'ch4 hill'; this.group.add(this.body.group, this.head.group); this.group.visible = false;
    try { await Promise.all([this.body.load(), this.head.load()]); } catch (e) { console.warn('[ch4] hill', e.message); this.dispose(); return this; } if (this.dead) return this;
    const L = lay(S);
    const t = this.body.u.uTurn.value; t.set(-40, 1, 1, 0); this.body.tint?.(1.38); this.head.tint?.(1.38); Object.assign(this.head.pose, { jaw: 0.05, lidL: 1, lidR: 1, brow: 0.2, eyes: 0, throat: 0, skin: 0, breath: 0 }); this.q = L.q; G.world.add(this.group); this.group.visible = true; this.ready = true; bump(G, S, L); this.update(); this.warm = G.render?.warm?.(this.group)?.catch?.(() => {}); return this;
  }
  update() { if (!this.ready) return; const c = this.G.camera; this.head.place(NAPE, this.q); this.body.update(1, c); this.head.join(this.body.data, SAMPLES * 4, c); }
  dispose() { this.ready = false; this.dead = true; this.G.physics?.setEnabled?.('ch4.hill', false); this.group?.removeFromParent(); const { body, head } = this, end = () => { body?.dispose?.(); head?.dispose?.(); }; if (this.warm?.then) this.warm.then(end); else end(); /* never while it compiles */ this.body = this.head = null; }
}
