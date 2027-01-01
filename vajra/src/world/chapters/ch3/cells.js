// Which parts of the temple can be seen from where. The place is a row of rooms with solid walls between them: from the stair nobody sees a ceiling of the halls, from the hearth nobody sees the avenue.
// Everything built belongs to one cell (Kit.tag says which); when the camera passes from one room into another, the cells that cannot be seen from there stop being drawn, stop casting shadows and stop
// giving light through the wall. This also holds while she is in chapter 2 or 4: from there the temple is its outside only. Sets err on the side of showing.
//   ave      the stair and the terrace         gate   the gate-tower and the south wall       court    the open floor and what stands on it
//   ws es    outside of the two halls          w e    inside of them                          front    the forge front with its roofs
//   mans     outside of the nave               man    inside of it                            tower    the great tower       forge   the room under it      rear   the walled court behind
//   beacon   the two fires before the forge door. They call her from the far end of the court, and they must not shine through the wall into the nave
import * as THREE from 'three';
import { MANDAPA, FORGE } from './plan.js';
import { merge } from './kit.js';

const OUT = ['gate', 'ws', 'es', 'front', 'mans', 'tower'], SEE = { // camera's place -> cells
  south: [...OUT, 'ave', 'court', 'beacon'], court: [...OUT, 'ave', 'court', 'w', 'e', 'beacon'], hall: [...OUT, 'ave', 'court', 'w', 'e', 'beacon'], nave: [...OUT, 'court', 'man', 'forge'], rear: [...OUT, 'rear'], air: [...OUT, 'ave', 'court', 'w', 'e', 'rear', 'beacon'],
};
// What hides what lies behind it: half width, top, front and back (measured). The stair up to the terrace and the stair up to the gate are solid, so their front edge is enough; the forge front has doors, so a line must
// stay under its roof from one end to the other. A box counts as hidden when all its corners are, and then it is not drawn: from the avenue that is the foot of the mountain and the floor of the court.
const HIDES = [[13.2, 7.4, -240, -240], [13.2, 11.9, -262, -262], [14.6, 19, -340, -357], [7.9, 28, -359, -375], [6.3, 34, -359, -375]];
const hidden = (ex, ey, ez, x, y, z, hx, hy = hx, hz = hx) => {
  for (const [w, top, z0, z1] of HIDES) {
    if (ez < z0 + 1 || z + hz > z1 - 1) continue; let out = true;
    for (let k = 0; k < (z0 === z1 ? 4 : 8) && out; k++) { const t = ((k & 4 ? z1 : z0) - ez) / (z + (k & 2 ? hz : -hz) - ez), px = ex + (x + (k & 1 ? hx : -hx) - ex) * t, py = ey + (y + hy - ey) * t; if (Math.abs(px) > w - 0.3 || Math.max(py, ey + (y - hy - ey) * t) > top - 0.3) out = false; }
    if (out) return true;
  } return false;
};
export class Cells {
  constructor(G, ctx) { this.G = G; this.ctx = ctx; this.h = new Map(); this.key = ''; this.on = new Set(); this.iron = new Map(); this.lod = []; this.t = -1; this.eye = new THREE.Vector3(1e9, 0, 0); this.boxes = new WeakMap(); this.off = new Set(); this.w = ''; }
  /** h: a placement, a mesh or a light. */
  add(h, tag) { if (!h || !tag) return h; let l = this.h.get(tag); if (!l) this.h.set(tag, (l = [])); l.push(h); return h; }
  /** Iron that never moves: chains, bars, rods. One mesh per cell at the end. */
  rodwork(geo, tag, pos) { const g = geo.clone(); if (pos) g.translate(...pos); let l = this.iron.get(tag); if (!l) this.iron.set(tag, (l = [])); l.push(g); }
  flush(K) { for (const [tag, l] of this.iron) { K.tag = tag; const m = K.mesh(merge(l), 'iron'); m.name = 'ch3 iron ' + tag; } this.iron.clear(); }
  /** The question is asked when the renderer walks the scene, after every camera, cutscenes included, has settled for the frame: a cut never shows a room before it is furnished. */
  start() { const o = (this.probe = new THREE.Object3D()); o.name = 'ch3 cells'; o.updateMatrixWorld = () => this.update(); this.G.world.add(o, 3); this.key = ''; this.look(); }
  stop() { this.probe?.removeFromParent(); this.probe = null; this.release(); }
  /** Lets go of everything: what it still pointed at after the chapter was left used to keep two chapters of geometry in memory. */
  dispose() { this.stop(); for (const o of this.lod) { o.hi.dispose(); o.lo.dispose(); } this.settle = this.four = this.own = null; this.lod.length = 0; this.h.clear(); this.on.clear(); this.iron.clear(); this.boxes = new WeakMap(); }
  /** The room the camera is in. */
  where(p) {
    const { x, y, z } = p; if (z > -264.5) return 'south'; if (y > 21 && !(z < -358 && z > -374 && Math.abs(x) < 6.7)) return 'air'; if (z > -338.3) return Math.abs(x) > 21.3 ? (Math.abs(x) < 35.6 && z < -283.4 ? 'hall' : 'air') : 'court';
    if (Math.abs(x) < 15.2 && z > -358.4 || Math.abs(x) < 7.2 && z > FORGE.z - 7) return 'nave'; return z > -400 ? 'rear' : 'air';
  }
  look() {
    const p = this.G.camera?.position; if (!p) return; const w = (this.w = this.where(p)), g = this.ctx.stage?.gates || {}, door = (g.mandapa?.k || 0) > 0, porch = (g.porch?.k || 0) > 0, near = w === 'nave' && p.z > MANDAPA.z0 - 9, key = `${w}${+door}${+porch}${+near}`; if (key === this.key) return; this.key = key;
    const S = new Set(SEE[w]); if (w === 'court' && door) { S.add('man'); S.add('forge'); } if (w === 'nave') { if (near && door) { S.add('w'); S.add('e'); } if (porch) S.add('rear'); } if (w === 'rear' && porch) S.add('man');
    this.eye.set(1e9, 0, 0); for (const [tag, list] of this.h) { const on = S.has(tag); if (on === this.on.has(tag) && !this.fresh) continue; on ? this.on.add(tag) : this.on.delete(tag); for (const h of list) this._show(h, on); }
  }
  _show(h, on) { if (h.isObject3D) h.visible = on; else if (h.setVisible) { h.setVisible(on); for (const l of h.lights) l.hide = !on; } else h.hide = !on; }
  /** After a commit or a rebuild: say it again to everybody. */
  refresh() { this.key = ''; this.fresh = true; this.look(); this.fresh = false; }
  update() {
    if (this.settle !== this.G.world?.kits?.chapters?.get(3)) { this.settle = this.G.world?.kits?.chapters?.get(3); this.refresh(); } else this.look(); // lamps of a placement are lit at the commit, after build()
    const t = this.G.time.t; if (Math.abs(t - this.t) < 0.15 && this.w === this.last) return; this.t = t; this.last = this.w; this.neighbours(); const c = this.G.camera.position; for (const o of this.lod) { const d = o.mesh.position.distanceTo(c), far = d > (o.far ? 15 : 16.5); if (far !== o.far) { o.far = far; o.mesh.geometry = far ? o.lo : o.hi; } }
  }
  /** The neighbours. In the forge, in the halls and behind the temple nothing of chapter 2 can be seen; in the forge nothing of chapter 4 either unless one looks out at the open porch; from the avenue, the court and the halls
   *  the forge front and the tower hide the foot of the mountain. As in ch2/horizon.js this writes the visibility list of the kit batches and the draw layer of loose meshes, never anybody's `visible`. */
  neighbours() {
    const W = this.G.world, K = W.kits?.chapters, c = this.G.camera.position, w = this.w; if (!K) return; const home = this.G.chapter === 3 && c.z > -383, two = K.get(2), four = K.get(4), inside = home && w === 'nave' && !((this.ctx.stage?.gates?.porch?.k || 0) > 0 && c.z + 353.5 > 0.3 * (c.x + 15)); // the porch looks west: only from beside it, south of its jamb, does a line lead through it to the mountain
    if (two) two.unseen = home && (w === 'nave' || w === 'hall' || w === 'rear'); if (four) four.unseen = inside; if (!home || w === 'rear' || w === 'air' || (w === 'nave' && !inside)) { this.release(); return; }
    const own = K.get(3); if (four === this.four && own === this.own && this.was === inside && this.eye.distanceToSquared(c) < 0.16) return; this.eye.copy(c); this.four = four; this.own = own; this.was = inside; const { x: ex, y: ey, z: ez } = c;
    if (inside) this.bare(); else for (const C of [four, own]) { if (!C) continue; const { x, y, z, r, vis, list } = C; for (let i = 0; i < C.n; i++) { const v = list[i].visible; vis[i] = !v ? 0 : v === 'shadow' ? 2 : hidden(ex, ey, ez, x[i], y[i], z[i], r[i]) ? (C === own ? 2 : 0) : 1; } this.wrote = true; } // ours go on casting
    W.chapters?.get?.(4)?.group?.traverse((o) => { if (!o.isMesh || o.isSkinnedMesh || o.isBatchedMesh || !o.__vjm) return; const s = this._box(o); if (inside || Math.max(s.h.x, s.h.y, s.h.z) < 0.0052 * s.c.distanceTo(c) /* nine pixels */ || hidden(ex, ey, ez, s.c.x, s.c.y, s.c.z, s.h.x, s.h.y, s.h.z)) { if (!this.off.has(o) && o.layers.isEnabled(0)) { o.layers.disable(0); this.off.add(o); } } else if (this.off.delete(o)) o.layers.enable(0); });
  }
  _box(o) { let s = this.boxes.get(o); if (s) return s; const b = new THREE.Box3(); if (o.isInstancedMesh) { o.computeBoundingBox(); b.copy(o.boundingBox); } else { if (!o.geometry.boundingBox) o.geometry.computeBoundingBox(); b.copy(o.geometry.boundingBox); } o.updateWorldMatrix(true, false); b.applyMatrix4(o.matrixWorld); s = { c: b.getCenter(new THREE.Vector3()), h: b.getSize(new THREE.Vector3()).multiplyScalar(0.5) }; if (!(s.h.x >= 0 && s.h.x < 1e4)) s.h.setScalar(1e4); this.boxes.set(o, s); return s; }
  release() {
    const K = this.G.world?.kits?.chapters; if (!this.probe) for (const n of [2, 4]) { const C = K?.get(n); if (C) C.unseen = false; } for (const o of this.off) o.layers.enable(0); this.off.clear(); this.eye.set(1e9, 0, 0);
    this.bare();
  }
  /** What the line of sight took away comes back: as soon as she steps under the roof, too, or the walls around her would still be missing. */
  bare() { if (!this.wrote) return; this.wrote = false; const K = this.G.world?.kits?.chapters; for (const C of [K?.get(4), K?.get(3)]) if (C) for (let i = 0; i < C.n; i++) { const v = C.list[i].visible; C.vis[i] = v === 'shadow' ? 2 : v ? 1 : 0; } }
  /** A loose mesh with a light version for the distance. */
  levels(mesh, hi, lo) { this.lod.push({ mesh, hi, lo, far: false }); }
}
