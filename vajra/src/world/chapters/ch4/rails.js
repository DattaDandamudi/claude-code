// Where she can go. Walls, cliffs and boulders say it to the eye and stop most of it; this keeps her from hopping off the mountain. Only the player is held, and only from the outside: same manner as the ring of an encounter.
// A gap in the parapet of the crest is a real gap: there the wind can take her, and the mountain gives her back a few steps earlier.
// How wide the way is beside the middle of the stair is measured, not written down: every 0.4 m a column is walked outwards until the ground drops further than she can step back up, or something stands there. Beside
// every landing and every flight's head there were holes between the masonry and the fallen stones, a metre deep and more, that nobody got out of again. Now every place she can reach has a way straight back to the steps.
import { ENDS, FLIGHTS, HALF, LEG, WALK, at } from './plan.js';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const GAPS = [[4, 8.3, 11.3, 1]]; // leg, s0, s1, side: nothing holds her there
const DS = 0.4, DU = 0.12, RISE = 0.4; // between columns, along a column, the step she can take
/** Height of the masonry in the middle of a leg. */
const deck = (i, s) => { let y = null; for (const [l, a, run, y0, y1] of FLIGHTS) if (l === i) { if (y === null) y = y0; if (s >= a) y = y0 + (y1 - y0) * Math.min(1, (s - a) / run); } return y ?? LEG[i].y0; };
export class Rails {
  constructor(G) { this.G = G; this.inside = false; this.fallT = 0; this.edge = LEG.map(() => null); const V = G.THREE.Vector3; this._v = { p: new V(), g: { y: 0, normal: new V() }, o: { point: new V(), normal: new V() } }; }
  /** One leg, a few columns at a time; null until all of it is known, and the written width holds so long. */
  *_survey(i) {
    const F = LEG[i], [a, b] = ENDS[i], n = Math.ceil((b - a) / DS) + 1, W = [new Float32Array(n), new Float32Array(n)]; for (let k = 0; k < n; k++) { for (const e of [0, 1]) W[e][k] = this._reach(F, i, a + k * DS, e ? 1 : -1); yield; }
    this.edge[i] = W.map((w) => { const q = w.map((v, k) => Math.min(v, w[k - 1] ?? v, w[k + 1] ?? v)); for (let k = 1; k < n; k++) q[k] = Math.min(q[k], q[k - 1] + DS); for (let k = n - 2; k >= 0; k--) q[k] = Math.min(q[k], q[k + 1] + DS); return q; }); // a margin, and no corner sharper than she can slide along
  }
  _reach(F, i, s, e) {
    const P = this.G.physics, { p, g, o } = this._v; let y = null, top = deck(i, s) + 0.6, far = 0; for (let u = 0; u <= HALF[i]; u += DU) { const q = at(F, s, u * e); if (!P.ground(q[0], q[1], top - 1, g)) break; if (y !== null && y - g.y > RISE) break; p.set(q[0], g.y + 0.37, q[1]); const hit = P.overlapCapsule(p, 0.3, 1.25, o); if (hit && hit.depth > 0.05) { if (u > 1.5) break; continue; } far = u; y = g.y; top = y + RISE; } return far;
  }
  _measure() { if (!this.run) { const z = this.G.player.pos.z, i = LEG.map((F, k) => k).filter((k) => !this.edge[k]).sort((a, b) => Math.abs(LEG[a].o[1] - z) - Math.abs(LEG[b].o[1] - z))[0]; if (i === undefined) { this.done = true; return; } this.run = this._survey(i); } for (let k = 0; k < 3; k++) if (this.run.next().done) { this.run = null; return; } }
  /** Nearest allowed point to x, z. Returns the squared distance. */
  nearest(x, z, out) {
    let bd = 1e9; const try_ = (px, pz) => { const d = (px - x) ** 2 + (pz - z) ** 2; if (d < bd) { bd = d; out[0] = px; out[1] = pz; } };
    const [cx, cz, cr] = WALK.ring, [x0, x1, zc] = WALK.court; try_(clamp(x, x0, x1), Math.max(z, zc)); { const dx = x - cx, dz = z - cz, l = Math.hypot(dx, dz); l <= cr ? try_(x, z) : try_(cx + dx / l * cr, cz + dz / l * cr); } if (bd === 0) return 0;
    for (let i = 0; i < LEG.length; i++) if (this.edge[i]) { const F = LEG[i], [a, b] = ENDS[i], dx = x - F.o[0], dz = z - F.o[1], s = dx * F.d[0] + dz * F.d[1], u = dx * F.r[0] + dz * F.r[1], t = clamp(s, a, b), W = this.edge[i][u < 0 ? 0 : 1], f = (t - a) / DS, k = Math.min(W.length - 2, f | 0), w = W[k] + (W[k + 1] - W[k]) * (f - k); if (t === s && Math.abs(u) <= w) { try_(x, z); return 0; } const q = at(F, t, clamp(u, -w, w)); try_(q[0], q[1]); }
    for (const [i, s0, s1, w] of WALK.legs) { if (this.edge[i]) continue; const F = LEG[i]; this._box(F, s0, s1, w, x, z, try_); if (bd === 0) return 0; } for (const [F, s0, s1, w] of WALK.boxes) { this._box(F, s0, s1, w, x, z, try_); if (bd === 0) return 0; } return bd;
  }
  _box(F, s0, s1, w, x, z, f) { const dx = x - F.o[0], dz = z - F.o[1], s = dx * F.d[0] + dz * F.d[1], u = dx * F.r[0] + dz * F.r[1], q = at(F, clamp(s, s0, s1), clamp(u, -w, w)); if (s >= s0 && s <= s1 && Math.abs(u) <= w) f(x, z); else f(q[0], q[1]); }
  _gap(x, z) { for (const [i, a, b, side] of GAPS) { const F = LEG[i], dx = x - F.o[0], dz = z - F.o[1], s = dx * F.d[0] + dz * F.d[1], u = (dx * F.r[0] + dz * F.r[1]) * side; if (s > a && s < b && u > 3 && u < 16) return true; } return false; }
  fixed(h) {
    const P = this.G.player, p = P?.pos; if (!p || P.alive === false || this.G.cine?.playing || this.G.chapter !== 4) return; if (!this.done) this._measure(); const q = (this.q ||= [0, 0]), d = this.nearest(p.x, p.z, q);
    if (d === 0) { this.inside = true; this.fallT = 0; return; } const l = Math.sqrt(d);
    if (this._gap(p.x, p.z)) { if ((this.fallT += h) > 1.1 || l > 7) { this.fallT = 0; this._back(P); } return; }
    if (!this.inside || d > 16) { this.inside = false; return; } const nx = (p.x - q[0]) / l, nz = (p.z - q[1]) / l, v = P.vel; p.x = q[0]; p.z = q[1]; if (v) { const o = v.x * nx + v.z * nz; if (o > 0) { v.x -= nx * o; v.z -= nz * o; } }
  }
  _back(P) { if (P._rescue) P._rescue(); else P.teleport?.(new this.G.THREE.Vector3(...at(4, 6, 0)).setY(0), P.yaw); this.G.events?.emit('ch4:blown', {}); }
}
