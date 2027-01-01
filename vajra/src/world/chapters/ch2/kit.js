// Small vocabulary for dressing the well out of the kits. Nothing here knows the story.
import * as THREE from 'three';
import { makeRng } from '../../../core/rng.js';

const full = (id) => (id.includes('/') ? id : 'kit_baori/' + id);
export const RED = [1.28, 0.86, 0.66]; // the temple's granite pieces, brought over to the colour of the well's sandstone
export class Kit {
  constructor(G, seed) { this.G = G; this.W = G.world; this.T = G.world.terrain; this.r = makeRng(seed); }
  /** Stone is never one colour: +-k in value, a little in hue. */
  stone(k = 0.06, base = [1, 1, 1]) { const r = this.r, v = 1 + (r() * 2 - 1) * k, h = (r() * 2 - 1) * 0.02; return [base[0] * v * (1 + h), base[1] * v, base[2] * v * (1 - h)]; }
  p(id, x, y, z, rotY = 0, o = {}) { return this.W.place(full(id), { pos: [x, y, z], rotY, tint: this.stone(), ...o }); }
  /** Broken masonry: big pieces in the middle, crumbs around. Solid only where it should stop a foot. */
  rubble(x, z, y, n = 5, r = 1.4, { s = 1, collide = true, tint = RED, flat = 1 } = {}) {
    const R = this.r; for (let i = 0; i < n; i++) { const u = i / n, a = R() * 6.283, d = r * (0.12 + 0.9 * u) * (0.7 + R() * 0.5), k = s * (0.95 - 0.6 * u) * (0.8 + R() * 0.45); this.p(R.pick(['kit_temple/rubble_a', 'kit_temple/rubble_b', 'kit_temple/rubble_c', 'kit_temple/rubble_b']), x + Math.cos(a) * d, y - 0.03, z + Math.sin(a) * d, R() * 6.283, { scale: [k, k * flat, k], collide: collide && k > 0.55, tint: this.stone(0.12, tint) }); if (R.chance(0.55)) this.crumbs(x + Math.cos(a + 1) * (d + 0.45), z + Math.sin(a + 1) * (d + 0.45), y, 0.5 + R() * 0.5); }
  }
  crumbs(x, z, y, s = 0.6, tint = [0.85, 0.52, 0.38]) { const R = this.r; return this.p('nature/rocks_small_' + R.pick(['a', 'b']), x, y - 0.02, z, R() * 6.283, { scale: s, tint: this.stone(0.15, tint), collide: false }); }
  weeds(x, z, y, n = 4, r = 1, ids = ['nature/grass_dry_a', 'nature/grass_dry_b', 'nature/grass_dry_a'], tint = [0.8, 0.76, 0.68], s = 1) { const R = this.r; for (let i = 0; i < n; i++) { const a = R() * 6.283, d = r * Math.sqrt(R()); this.p(R.pick(ids), x + Math.cos(a) * d, y - 0.02, z + Math.sin(a) * d, R() * 6.283, { scale: s * (0.55 + R() * 0.7), tint, collide: false }); } }
  /** Collision from a box [x0,x1,y0,y1,z0,z1]. */
  solid(b, { surface = 'stone', id, rotY = 0 } = {}) { const P = this.G.physics; if (!P?.addStatic) return null; const g = new THREE.BoxGeometry(b[1] - b[0], b[3] - b[2], b[5] - b[4]), m = new THREE.Matrix4().makeRotationY(rotY).setPosition((b[0] + b[1]) / 2, (b[2] + b[3]) / 2, (b[4] + b[5]) / 2); return P.addStatic(g, m, { surface, id, chapter: 2 }); }
  mesh(geo, mat, { pos, rot, shadow = true, rt, scale } = {}) { const G = this.G, m = new THREE.Mesh(geo, typeof mat === 'string' ? G.mat?.get?.(mat) || new THREE.MeshStandardMaterial({ name: mat }) : mat); if (pos) m.position.set(...pos); if (rot) m.rotation.set(...rot); if (scale) typeof scale === 'number' ? m.scale.setScalar(scale) : m.scale.set(...scale); m.castShadow = shadow; m.receiveShadow = true; if (rt) m.userData.rt = true; this.W.add(m); return m; }
}
