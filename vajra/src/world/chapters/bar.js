// The way is shut: a wall of dust across a gap, the same one that closes an arena, for a road whose time has not come yet. It rises as she comes near, holds only her, and says the goal again.
// new Bar(G, {id, x, z, w, y, side}): a line along X at z, w metres wide. side 1 keeps her on +Z of it, -1 on -Z. set(on, now), enter(), leave(), update(dt).
import * as THREE from 'three';
import { dustMat } from '../../game/enemies/remains.js';

const H = 4.2, GAP = 0.45, DEEP = 3.5; // whoever is further beyond the line than DEEP was put there by the story, and is left alone
export class Bar {
  constructor(G, o) { this.G = G; this.id = 'bar-' + o.id; this.o = { x: 0, y: 0, w: 8, side: 1, ...o }; this.on = false; this.k = 0; this.told = -1e9; this.t = 0; this.mesh = null; }
  set(on, now = false) { this.on = !!on; if (now) this.k = on ? 1 : 0; }
  enter() { if (!this.G.systems.includes(this)) this.G.systems.push(this); }
  leave() { const i = this.G.systems.indexOf(this); if (i >= 0) this.G.systems.splice(i, 1); if (this.mesh) this.mesh.visible = false; }
  fixedUpdate() {
    if (!this.on) return; const G = this.G, P = G.player, p = P?.pos, o = this.o; if (!p || P.alive === false || G.cine?.playing || Math.abs(p.x - o.x) > o.w / 2) return; const d = (p.z - o.z) * o.side - GAP; if (d >= 0 || d < -DEEP) return;
    p.z = o.z + GAP * o.side; if (P.vel && P.vel.z * o.side < 0) P.vel.z = 0; if (this.t - this.told > 9) { this.told = this.t; G.quest?.remind?.(); G.audio?.play?.('gust', { pos: new THREE.Vector3(p.x, p.y + 1, o.z), gain: 0.5 }); }
  }
  update(dt) {
    this.t += dt; this.k += Math.max(-dt * 0.7, Math.min(dt * 0.7, (this.on ? 1 : 0) - this.k)); const p = this.G.player?.pos, o = this.o, near = !!p && this.k > 0.004 && Math.abs(p.z - o.z) < 18; if (!near) { if (this.mesh) this.mesh.visible = false; return; }
    if (!this.mesh) { const m = (this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1, 24, 1).translate(0, 0.5, 0), dustMat('vL.x * uK.y', 'vec3(0.0, 0.0, 1.0)'))); m.name = this.id; m.position.set(o.x, o.y - 0.5, o.z - 0.15 * o.side); m.scale.set(o.w, H, 1); m.layers.set(1); m.frustumCulled = false; m.renderOrder = 4; this.G.world.add(m, o.chapter); }
    const u = this.mesh.material.uniforms; u.uK.value.set(this.k * 1.7, o.w, H, 7); u.uP.value.set(p.x, p.y, p.z, 0.5); this.mesh.visible = true;
  }
}
