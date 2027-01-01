// Two levels of detail for a body that moves. Near: the fine mesh, everywhere. In the middle: the fine mesh for the eye, the light one for the shadow maps, which draw it up to five times.
// Far: the light one alone. Both levels hang on the same skeleton and wear the same material, so nothing can drift apart.
//   const L = new Levels([[fine, light], ...], height)     fine, light: Object3D (a mesh, or a group of them)     L.update(G, pos?)   each frame after the body moved     L.level 0 | 1 | 2
//   Levels.named(root, height)   pairs every X_LOD0 with its X_LOD1 under root; null when there are none
import * as THREE from 'three';
import { LAYER } from '../../render/quality.js';
const _p = new THREE.Vector3(), meshes = (o) => { const r = []; o.traverse((c) => { if (c.isMesh) r.push(c); }); return r; };
/** share of the picture's height at which the shadow, then the picture, change over */
const SHADOW = 0.75, EYE = 0.16;
export class Levels {
  constructor(pairs, height = 1.7) {
    this.pairs = pairs.map(([hi, lo]) => ({ hi: meshes(hi), lo: meshes(lo) })); this.height = height; this.level = -1; this.at = pairs[0]?.[0] || null;
    for (const [, lo] of pairs) { if (lo.scale.x === 0) { lo.scale.setScalar(1); lo.updateMatrix(); } lo.visible = true; } for (const p of this.pairs) for (const m of p.lo) { m.frustumCulled = false; m.userData.rtCapsules = false; } this.set(0);
  }
  static named(root, height) { const by = {}; root.traverse((o) => { const m = /^(.+)_LOD([01])$/.exec(o.name || ''); if (m) (by[m[1]] ||= [])[+m[2]] = o; }); const pairs = Object.values(by).filter((p) => p[0] && p[1]); return pairs.length ? new Levels(pairs, height) : null; }
  set(n) { if (n === this.level) return; this.level = n; for (const p of this.pairs) { for (const m of p.hi) { m.visible = n < 2; m.castShadow = n === 0; } for (const m of p.lo) { m.visible = n > 0; m.castShadow = n > 0; m.layers.set(n === 2 ? LAYER.OPAQUE : LAYER.SHADOW_ONLY); } } }
  /** pos: where the body stands, when its bones and not its node carry it there (bosses). */
  update(G, pos = null) {
    const c = G.camera; if (!c || !this.at) return; if (pos) _p.copy(pos); else _p.setFromMatrixPosition(this.at.matrixWorld); const d = Math.max(0.1, _p.distanceTo(c.position)), k = this.height / (2 * d * Math.tan((c.fov || 50) * Math.PI / 360)) * (G.render?.q?.lodBias || 1), n = this.level, h = 1.12;
    this.set(k < EYE * (n === 2 ? h : 1) ? 2 : k < SHADOW * (n > 0 ? h : 1) ? 1 : 0);
  }
}
export default Levels;
