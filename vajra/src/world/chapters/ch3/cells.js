// Which parts of the temple can be seen from where. The place is a row of rooms with solid walls between them: from the stair nobody sees a ceiling of the halls, from the hearth nobody sees the avenue.
// Everything built belongs to one cell (Kit.tag says which); when the camera passes from one room into another, the cells that cannot be seen from there stop being drawn, stop casting shadows and stop
// giving light through the wall. This also holds while she is in chapter 2 or 4: from there the temple is its outside only. Sets err on the side of showing.
//   ave      the stair and the terrace         gate   the gate-tower and the south wall       court    the open floor and what stands on it
//   ws es    outside of the two halls          w e    inside of them                          front    the forge front with its roofs
//   mans     outside of the nave               man    inside of it                            tower    the great tower       forge   the room under it      rear   the walled court behind
import * as THREE from 'three';
import { MANDAPA, FORGE } from './plan.js';
import { merge } from './kit.js';

const OUT = ['gate', 'ws', 'es', 'front', 'mans', 'tower'], SEE = { // camera's place -> cells
  south: [...OUT, 'ave', 'court'], court: [...OUT, 'ave', 'court', 'w', 'e'], hall: [...OUT, 'ave', 'court', 'w', 'e'], nave: [...OUT, 'court', 'man', 'forge'], rear: [...OUT, 'rear'], air: [...OUT, 'ave', 'court', 'w', 'e', 'rear'],
};
export class Cells {
  constructor(G, ctx) { this.G = G; this.ctx = ctx; this.h = new Map(); this.key = ''; this.on = new Set(); this.iron = new Map(); this.lod = []; this.t = -1; }
  /** h: a placement, a mesh or a light. */
  add(h, tag) { if (!h || !tag) return h; let l = this.h.get(tag); if (!l) this.h.set(tag, (l = [])); l.push(h); return h; }
  /** Iron that never moves: chains, bars, rods. One mesh per cell at the end. */
  rodwork(geo, tag, pos) { const g = geo.clone(); if (pos) g.translate(...pos); let l = this.iron.get(tag); if (!l) this.iron.set(tag, (l = [])); l.push(g); }
  flush(K) { for (const [tag, l] of this.iron) { K.tag = tag; const m = K.mesh(merge(l), 'iron'); m.name = 'ch3 iron ' + tag; } this.iron.clear(); }
  /** The question is asked when the renderer walks the scene, after every camera, cutscenes included, has settled for the frame: a cut never shows a room before it is furnished. */
  start() { const o = (this.probe = new THREE.Object3D()); o.name = 'ch3 cells'; o.updateMatrixWorld = () => this.update(); this.G.world.add(o, 3); this.key = ''; this.look(); }
  stop() { this.probe?.removeFromParent(); this.probe = null; }
  dispose() { this.stop(); for (const o of this.lod) { o.hi.dispose(); o.lo.dispose(); } }
  /** The room the camera is in. */
  where(p) {
    const { x, y, z } = p; if (z > -264.5) return 'south'; if (y > 21 && !(z < -358 && z > -376 && Math.abs(x) < 6.7)) return 'air'; if (z > -338.3) return Math.abs(x) > 21.3 ? (Math.abs(x) < 35.6 && z < -283.4 ? 'hall' : 'air') : 'court';
    if (Math.abs(x) < 15.2 && z > -358.4 || Math.abs(x) < 7.2 && z > FORGE.z - 9.5) return 'nave'; return z > -400 ? 'rear' : 'air';
  }
  look() {
    const p = this.G.camera?.position; if (!p) return; const w = this.where(p), g = this.ctx.stage?.gates || {}, door = (g.mandapa?.k || 0) > 0, porch = (g.porch?.k || 0) > 0, near = w === 'nave' && p.z > MANDAPA.z0 - 9, key = `${w}${+door}${+porch}${+near}`; if (key === this.key) return; this.key = key;
    const S = new Set(SEE[w]); if (w === 'court' && door) { S.add('man'); S.add('forge'); } if (w === 'nave') { if (near && door) { S.add('w'); S.add('e'); } if (porch) S.add('rear'); } if (w === 'rear' && porch) S.add('man');
    for (const [tag, list] of this.h) { const on = S.has(tag); if (on === this.on.has(tag) && !this.fresh) continue; on ? this.on.add(tag) : this.on.delete(tag); for (const h of list) this._show(h, on); }
  }
  _show(h, on) { if (h.isObject3D) h.visible = on; else if (h.setVisible) { h.setVisible(on); for (const l of h.lights) l.hide = !on; } else h.hide = !on; }
  /** After a commit or a rebuild: say it again to everybody. */
  refresh() { this.key = ''; this.fresh = true; this.look(); this.fresh = false; }
  update() {
    if (this.settle !== this.G.world?.kits?.chapters?.get(3)) { this.settle = this.G.world?.kits?.chapters?.get(3); this.refresh(); } else this.look(); // lamps of a placement are lit at the commit, after build()
    const t = this.G.time.t; if (Math.abs(t - this.t) < 0.15) return; this.t = t; const c = this.G.camera.position; for (const o of this.lod) { const d = o.mesh.position.distanceTo(c), far = d > (o.far ? 15 : 16.5); if (far !== o.far) { o.far = far; o.mesh.geometry = far ? o.lo : o.hi; } }
  }
  /** A loose mesh with a light version for the distance. */
  levels(mesh, hi, lo) { this.lod.push({ mesh, hi, lo, far: false }); }
}
