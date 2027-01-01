// Where she can go. Walls, cliffs and boulders say it to the eye and stop most of it; this keeps her from hopping off the mountain. Only the player is held, and only from the outside: same manner as the ring of an encounter.
// A gap in the parapet of the crest is a real gap: there the wind can take her, and the mountain gives her back a few steps earlier.
import { LEG, WALK, at } from './plan.js';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const GAPS = [[4, 8.3, 11.3, 1]]; // leg, s0, s1, side: nothing holds her there
export class Rails {
  constructor(G) { this.G = G; this.inside = false; this.fallT = 0; }
  /** Nearest allowed point to x, z. Returns the squared distance. */
  nearest(x, z, out) {
    let bd = 1e9; const try_ = (px, pz) => { const d = (px - x) ** 2 + (pz - z) ** 2; if (d < bd) { bd = d; out[0] = px; out[1] = pz; } };
    const [cx, cz, cr] = WALK.ring, [x0, x1, zc] = WALK.court; try_(clamp(x, x0, x1), Math.max(z, zc)); { const dx = x - cx, dz = z - cz, l = Math.hypot(dx, dz); l <= cr ? try_(x, z) : try_(cx + dx / l * cr, cz + dz / l * cr); } if (bd === 0) return 0;
    for (const [i, s0, s1, w] of WALK.legs) { const F = LEG[i]; this._box(F, s0, s1, w, x, z, try_); if (bd === 0) return 0; } for (const [F, s0, s1, w] of WALK.boxes) { this._box(F, s0, s1, w, x, z, try_); if (bd === 0) return 0; } return bd;
  }
  _box(F, s0, s1, w, x, z, f) { const dx = x - F.o[0], dz = z - F.o[1], s = dx * F.d[0] + dz * F.d[1], u = dx * F.r[0] + dz * F.r[1], q = at(F, clamp(s, s0, s1), clamp(u, -w, w)); if (s >= s0 && s <= s1 && Math.abs(u) <= w) f(x, z); else f(q[0], q[1]); }
  _gap(x, z) { for (const [i, a, b, side] of GAPS) { const F = LEG[i], dx = x - F.o[0], dz = z - F.o[1], s = dx * F.d[0] + dz * F.d[1], u = (dx * F.r[0] + dz * F.r[1]) * side; if (s > a && s < b && u > 3 && u < 16) return true; } return false; }
  fixed(h) {
    const P = this.G.player, p = P?.pos; if (!p || P.alive === false || this.G.cine?.playing || this.G.chapter !== 4) return; const q = (this.q ||= [0, 0]), d = this.nearest(p.x, p.z, q);
    if (d === 0) { this.inside = true; this.fallT = 0; return; } const l = Math.sqrt(d);
    if (this._gap(p.x, p.z)) { if ((this.fallT += h) > 1.1 || l > 7) { this.fallT = 0; this._back(P); } return; }
    if (!this.inside || d > 16) { this.inside = false; return; } const nx = (p.x - q[0]) / l, nz = (p.z - q[1]) / l, v = P.vel; p.x = q[0]; p.z = q[1]; if (v) { const o = v.x * nx + v.z * nz; if (o > 0) { v.x -= nx * o; v.z -= nz * o; } }
  }
  _back(P) { if (P._rescue) P._rescue(); else P.teleport?.(new this.G.THREE.Vector3(...at(4, 6, 0)).setY(0), P.yaw); this.G.events?.emit('ch4:blown', {}); }
}
