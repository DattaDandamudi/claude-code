// What the rim of the well hides is not drawn. From inside, the line of sight over the edge climbs: whatever of the neighbours (and of our own forecourt) stays under that line is out.
// The same for the temple's courts: from the well and its rim they lie behind the edge of their terrace.
// From outside, one sees the depths only through the opening: pieces whose line of sight meets the ground before the edge are out. Ten times a second, by bounding sphere and always on the safe side;
// What is not drawn goes on casting: the low red sun comes in over the western rim, and would reach the walls through whatever is missing there.
// Writes the visibility list of the kit batches and the draw layer of loose meshes, never anybody's `visible`.
import * as THREE from 'three';
import { CX, CZ } from './plan.js';
import { LAYER } from '../../../render/quality.js';

const HALF = 30, SAFE = 0.8, TERRACE = { z: -268 - CZ, y: 11.7, half: 42 }; // the temple's terrace: natural ground, twelve metres over the rim from hill to hill
const show = (o) => { o.layers.enable(0); o.layers.disable(LAYER.SHADOW_ONLY); };
export class Horizon {
  constructor(G) { this.G = G; this.t = 0; this.loose = new WeakMap(); this.known = new WeakSet(); this.idle = 0; this.off = new Set(); this.eye = new THREE.Vector3(1e9, 0, 0); this.stats = { kits: 0, loose: 0 }; }
  /** Can a sphere be seen from (ex, ey, ez)? Coordinates relative to the middle of the well. */
  sees(ex, ey, ez, x, y, z, r) {
    const dx = x - ex, dz = z - ez, D = Math.hypot(dx, dz); r += SAFE;
    if (z + r < TERRACE.z && ez > TERRACE.z + 4 && ey < TERRACE.y) { // behind the front edge of the terrace and under the line of sight over it
      const a = ez - TERRACE.z, n = -dz - r, k = a / n; if (y + r < ey + (TERRACE.y - ey) / k && Math.abs(ex + (dx - r) * k) < TERRACE.half && Math.abs(ex + (dx + r) * k) < TERRACE.half) return false;
    }
    if (ey < -0.3) { // inside, below the rim
      if (Math.max(Math.abs(ex), Math.abs(ez)) >= HALF || Math.max(Math.abs(x), Math.abs(z)) - r < HALF + 1.5) return true; if (D < r + 0.1) return true;
      const tx = dx > 0 ? (HALF - ex) / dx : dx < 0 ? (-HALF - ex) / dx : 9, tz = dz > 0 ? (HALF - ez) / dz : dz < 0 ? (-HALF - ez) / dz : 9, e = Math.max(0.4, Math.min(tx, tz) * D); return y + r > ey - ey / e * Math.max(e, D - r); // the edge is e metres away
    }
    if (y + r >= 0 || Math.max(Math.abs(x), Math.abs(z)) - r > HALF) return true; const h = Math.max(0.3, ey), t = h / (h - y), m = r * t * Math.hypot(D, h - y) / (h - y); return Math.max(Math.abs(ex + dx * t), Math.abs(ez + dz * t)) < HALF + m;
  }
  _sphere(o) { let s = this.loose.get(o); if (s) return s; const g = o.geometry; s = new THREE.Sphere(); if (o.isInstancedMesh) { o.computeBoundingSphere(); s.copy(o.boundingSphere); } else { if (!g.boundingSphere) g.computeBoundingSphere(); s.copy(g.boundingSphere); } o.updateWorldMatrix(true, false); s.applyMatrix4(o.matrixWorld); if (!(s.radius > 0 && s.radius < 1e4)) s.radius = 1e4; this.loose.set(o, s); return s; }
  update(dt) {
    const G = this.G, c = G.camera?.position, K = G.world?.kits; if (!c || !K) return; const moved = this.eye.distanceToSquared(c); if ((this.t -= dt) > 0 && moved < 1) return; this.t = 0.1; let fresh = false; for (const C of K.chapters.values()) if (!this.known.has(C)) { this.known.add(C); fresh = true; } /* a chapter that streams in starts with everything shown, and its own culling switches rooms on behind our back */ if (moved < 0.0004 && !fresh && ++this.idle < 5) return; this.idle = 0; this.eye.copy(c);
    const ex = c.x - CX, ey = c.y, ez = c.z - CZ; let nk = 0, nl = 0;
    for (const [, C] of K.chapters) { const { x, y, z, r, vis, list, cast } = C; for (let i = 0; i < C.n; i++) { const v = list[i].visible, on = v && v !== 'shadow' && this.sees(ex, ey, ez, x[i] - CX, y[i], z[i] - CZ, r[i]); vis[i] = on ? 1 : v && cast[i] ? 2 : 0; nk += on ? 0 : 1; } }
    // __vjm: only what the pipeline has sorted into its layers already
    for (const n of [1, 3, 4]) { const g = G.world.chapters?.get?.(n)?.group; if (!g) continue; for (const top of g.children) top.traverse((o) => { if (!o.isMesh || o.isSkinnedMesh || !o.__vjm) return; const s = this._sphere(o), on = this.sees(ex, ey, ez, s.center.x - CX, s.center.y, s.center.z - CZ, s.radius); if (on) { if (this.off.delete(o)) show(o); } else { nl++; if (!this.off.has(o) && o.layers.isEnabled(0)) { o.layers.disable(0); if (o.castShadow) o.layers.enable(LAYER.SHADOW_ONLY); this.off.add(o); } } }); }
    this.stats.kits = nk; this.stats.loose = nl;
  }
  leave() { for (const o of this.off) show(o); this.off.clear(); this.eye.set(1e9, 0, 0); for (const C of this.G.world?.kits?.chapters.values() || []) for (let i = 0; i < C.n; i++) C.vis[i] = C.list[i].visible === 'shadow' ? 2 : C.list[i].visible ? 1 : 0; this.known = new WeakSet(); }
}
