// Finds ways through the game's real collision, for the bot. No baked mesh: the ground is probed as the search goes, so it is right for whatever stands there now, doors included.
//   new Nav(G, {cell})   find(from, to, {max, near}) -> {path:[{x,y,z,jump}], reached, left, nodes}      the best it could do when `reached` is false
//   route(from, to) -> next place to head for on a long walk (layout.js knows the way from the ashram to the summit), or `to` itself when it is near      walkable(a, b)
import { PATHS, TEMPLE, ZONES } from '../../src/world/layout.js';
const STEP = 0.5, DROP = 2.6, LEAP = 0.9, R = 0.3, TALL = 1.62, DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
const B = ZONES.baori, w = B.half + 4;
/** The long way north, as a string of places with an open floor. Round the stepwell on the side that is nearer. */
export const MAIN = (side = 1) => [[0, 0, 34], [0, 0, 8], ...PATHS.riverbed.map((p) => p.slice(0, 3)), [side * 12, 0, B.z + w], [side * w, 0, B.z + w - 2], [side * w, 0, B.z], [side * w, 0, B.z - w + 2], [side * 10, 0, B.z - w], ...PATHS.avenue.map((p) => p.slice(0, 3)), TEMPLE.gopuram, [0, 12, -286], [0, 12, -311], [0, 12, -334], [0, TEMPLE.mahamandapa.y, -348], [0, TEMPLE.forge.y, -360], ...PATHS.windstair.map((p) => p.slice(0, 3)), [0, 60, -535], [0, 60, -560]];

class Heap { constructor() { this.a = []; } get size() { return this.a.length; } push(n) { const a = this.a; let i = a.length; a.push(n); while (i) { const p = (i - 1) >> 1; if (a[p].f <= n.f) break; a[i] = a[p]; i = p; } a[i] = n; } pop() { const a = this.a, r = a[0], n = a.pop(); if (a.length) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= a.length) break; if (c + 1 < a.length && a[c + 1].f < a[c].f) c++; if (a[c].f >= n.f) break; a[i] = a[c]; i = c; } a[i] = n; } return r; } }

export class Nav {
  constructor(G, { cell = 0.6 } = {}) { this.G = G; this.cell = cell; this._g = null; this._o = null; this.p = new G.THREE.Vector3(); this.bad = []; /* places that looked open and were not: {x, z, r} */ this.stats = { searches: 0, nodes: 0, ms: 0 }; }
  /** The floor at a point. Joints between stones are narrower than her foot: a hole is asked about again a hand's breadth to each side. */
  ground(x, z, y) { let g = this._at(x, z, y); if (g === null || g < y - 0.5) for (let k = 0; k < 4; k++) { const q = this._at(x + (k < 2 ? 0.16 * (k * 2 - 1) : 0), z + (k > 1 ? 0.16 * (k * 2 - 5) : 0), y); if (q !== null && (g === null || q > g) && q <= y + STEP) g = q; } return g; }
  _at(x, z, y) { const g = (this._g = this.G.physics.ground(x, z, y, this._g || undefined)); return g && Number.isFinite(g.y) && g.normal.y > 0.62 ? g.y : null; }
  free(x, y, z, r = R) { this.p.set(x, y + 0.4, z); const o = this.G.physics.overlapCapsule(this.p, r, TALL - 0.4, this._o || undefined); if (o) this._o = o; return !o || o.depth < 0.02; }
  /** The floor one cell on, when she can get there on foot. */
  step(x0, y0, z0, x1, z1) {
    let y = y0; const n = 2; for (let i = 1; i <= n; i++) { const u = i / n, g = this.ground(x0 + (x1 - x0) * u, z0 + (z1 - z0) * u, y + 0.1); if (g === null || g - y > STEP || y - g > DROP) return null; y = g; } return this.free(x1, y, z1) ? y : null;
  }
  walkable(a, b) { const d = Math.hypot(b.x - a.x, b.z - a.z), n = Math.max(1, Math.ceil(d / 0.4)); let y = a.y, x = a.x, z = a.z; for (let i = 1; i <= n; i++) { const u = i / n, nx = a.x + (b.x - a.x) * u, nz = a.z + (b.z - a.z) * u, g = this.step(x, y, z, nx, nz); if (g === null || Math.abs(g - y) > 0.75 || this._bad(nx, nz)) return false; x = nx; z = nz; y = g; } return Math.abs(y - b.y) < 1; }
  _bad(x, z) { let n = 0; for (const b of this.bad) if ((x - b.x) ** 2 + (z - b.z) ** 2 < b.r * b.r) n++; return n; }
  find(from, to, { max = 14000, near = 0.9, tall = 2.2 } = {}) {
    const t0 = Date.now(), c = this.cell, open = new Heap(), seen = new Map(), key = (ix, iz, y) => ix * 73856093 + iz * 19349663 + Math.round(y / 1.2) * 83492791, h = (x, y, z) => Math.hypot(x - to.x, z - to.z) + Math.max(0, Math.abs(y - to.y) - 1) * 1.1; let count = 0;
    const gx = (i) => from.x + i * c, gz = (i) => from.z + i * c, start = { ix: 0, iz: 0, x: from.x, y: from.y, z: from.z, g: 0, f: h(from.x, from.y, from.z), up: null, jump: false }; let best = start, bh = start.f; open.push(start); seen.set(key(0, 0, from.y), start); let end = null;
    while (open.size && count < max) {
      const n = open.pop(); if (n.shut) continue; n.shut = true; count++; const hh = h(n.x, n.y, n.z); if (hh < bh) { bh = hh; best = n; } if (Math.hypot(n.x - to.x, n.z - to.z) < near && Math.abs(n.y - to.y) < tall) { end = n; break; }
      for (let k = 0; k < 8; k++) {
        const [dx, dz] = DIRS[k], ix = n.ix + dx, iz = n.iz + dz, x = gx(ix), z = gz(iz), L = k < 4 ? c : c * 1.414; let y = this.step(n.x, n.y, n.z, x, z), cost = L, jump = false, tx = ix, tz = iz, X = x, Z = z;
        if (y === null && k < 4) { // a ledge up to a metre, or a gap up to 3.6 m
          const g = this.ground(x, z, n.y + 0.2); if (g !== null && g - n.y > STEP && g - n.y < LEAP && this.free(x, g, z) && this.free(n.x, n.y + 0.9, n.z) && Math.abs((this.ground(x + dx * 0.32, z + dz * 0.32, g + 0.4) ?? -99) - g) < 0.35) { /* room for both feet */ y = g; cost = L + 4; jump = true; }
          else if (g === null || n.y - g > DROP) for (let m = 2; m <= 6; m++) { const jx = n.ix + dx * m, jz = n.iz + dz * m, q = this.ground(gx(jx), gz(jz), n.y); if (q !== null && Math.abs(q - n.y) < 0.9 && this.free(gx(jx), q, gz(jz))) { y = q; tx = jx; tz = jz; X = gx(jx); Z = gz(jz); cost = m * c + 8; jump = true; break; } }
        }
        if (y === null) continue; cost += this._bad(X, Z) * 9; /* every failure there makes the long way round look better */ if (n.y - y > 0.9) cost += 2 + (n.y - y) * 2; else cost += Math.abs(y - n.y) * 0.4; if (!this.free(X, y, Z, 0.5)) cost += L * 0.9; const g = n.g + cost, q = key(tx, tz, y), o = seen.get(q); if (o && (o.shut || o.g <= g)) continue;
        const e = { ix: tx, iz: tz, x: X, y, z: Z, g, f: g + h(X, y, Z) * 1.25, up: n, jump, shut: false }; seen.set(q, e); open.push(e);
      }
    }
    const path = []; for (let n = end || best; n; n = n.up) path.push({ x: n.x, y: n.y, z: n.z, jump: n.jump }); path.reverse(); if (end) path.push({ x: to.x, y: end.y, z: to.z, jump: false }); this.stats.searches++; this.stats.nodes += count; this.stats.ms += Date.now() - t0; return { path: this._pull(path), reached: !!end, left: end ? 0 : bh, nodes: count };
  }
  /** Straight where it can be straight, at most 7 m at a time. */
  _pull(P) { const out = [P[0]]; let i = 0; while (i < P.length - 1) { let j = i + 1; if (!P[j].jump) for (let k = Math.min(P.length - 1, i + 14); k > i + 1; k--) { let ok = true; for (let m = i + 1; m <= k; m++) if (P[m].jump) { ok = false; break; } if (ok && Math.hypot(P[k].x - P[i].x, P[k].z - P[i].z) < 7 && this.walkable(P[i], P[k])) { j = k; break; } } out.push(P[j]); i = j; } return out; }
  route(a, b) {
    const d = Math.hypot(b.x - a.x, b.z - a.z); if (d < 42 && Math.abs(a.y - b.y) < 26) return b; const side = Math.abs(a.x) > 6 ? Math.sign(a.x) : Math.sign(b.x) || 1, M = MAIN(side), near = (p, z) => { let bi = 0, bd = 1e9; M.forEach((m, i) => { const q = Math.hypot(m[0] - p.x, m[2] - p.z, (m[1] - p.y) * 0.5); if (q < bd) { bd = q; bi = i; } }); return bi; }; const i = near(a), j = near(b); if (i === j) return b;
    const s = Math.sign(j - i); let k = i; if (Math.hypot(M[i][0] - a.x, M[i][2] - a.z) < 6 || (M[i + s] && Math.hypot(M[i + s][0] - a.x, M[i + s][2] - a.z) < Math.hypot(M[i + s][0] - M[i][0], M[i + s][2] - M[i][2]))) k = i + s; if (k === j && Math.hypot(M[k][0] - a.x, M[k][2] - a.z) < 8) return b; return { x: M[k][0], y: M[k][1], z: M[k][2], via: true };
  }
}
