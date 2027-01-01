// A light walking map of one arena, sampled from the physics world: which half-metre cells can be stood on, how high they are, how far each is from trouble.
//   new NavGrid(G, {x,z,r,y}, cell=0.5)   seed(x,y,z)   step(budget) -> done     flood fill outward from the seeds, a few hundred cells per tick
//   walkable(x,z,rad)  height(x,z)|NaN  clear(x,z) metres to the nearest wall or drop  line(ax,az,bx,bz,rad) straight walk possible
//   flow(gx,gz,rad)  distance field to one goal, shared by every agent of that size; dir(x,z,rad,out) -> true when there is a way   clip(ax,az,bx,bz,rad,out) last standable point towards b
//   near(x,z,rad,out) closest standable point   pick(rng,x,z,r0,r1,rad,out) a random one in a ring
// Works on terraces and stairs: a cell belongs to the first storey the flood reaches it on. Drops are simply not linked, which is all the ledge awareness the agents need.
import { Vector3 } from 'three';
const DX = [1, 1, 0, -1, -1, -1, 0, 1], DZ = [0, 1, 1, 1, 0, -1, -1, -1], COST = [10, 14, 10, 14, 10, 14, 10, 14];
const UNKNOWN = 0, OPEN = 1, SHUT = 2, FAR = 65535, CLEAR_MAX = 8;
const g0 = { y: 0, normal: new Vector3() }, g1 = { y: 0, normal: new Vector3() }, hit = { point: new Vector3(), normal: new Vector3() }, p = new Vector3(), ra = new Vector3(), rb = new Vector3();

const hypot = (x, y, z = 0) => Math.sqrt(x * x + y * y + z * z); // Math.hypot is not inlined and leaves garbage
export class NavGrid {
  constructor(G, { x, z, r, y = null }, cell = 0.5) {
    this.G = G; this.cx = x; this.cz = z; this.r = r; this.cell = cell; const n = this.n = Math.min(121, Math.ceil((2 * r) / cell) + 3); this.x0 = x - ((n - 1) * cell) / 2; this.z0 = z - ((n - 1) * cell) / 2; const N = n * n;
    this.H = new Float32Array(N).fill(NaN); this.S = new Uint8Array(N); this.L = new Uint8Array(N); this.C = new Uint8Array(N); this.queue = new Int32Array(N); this.qh = 0; this.qt = 0; this.done = false; this.open = 0; this.t = 0;
    this.fields = [0, 1].map(() => ({ D: new Uint16Array(N).fill(FAR), goal: -1, stamp: -1 })); this.heap = Array.from({ length: 32 }, () => new Int32Array(N)); this.hn = new Int32Array(32); this.mask = null;
    if (y !== null) this.seed(x, y, z);
  }
  idx(x, z) { const i = Math.round((x - this.x0) / this.cell), j = Math.round((z - this.z0) / this.cell); return i < 0 || j < 0 || i >= this.n || j >= this.n ? -1 : j * this.n + i; }
  px(i) { return this.x0 + (i % this.n) * this.cell; }
  pz(i) { return this.z0 + ((i / this.n) | 0) * this.cell; }
  covers(x, z, m = 0) { return hypot(x - this.cx, z - this.cz) < this.r - m; }

  // ---- building
  /** Start (or restart) the flood where someone is known to stand. */
  seed(x, y, z) {
    const i = this.idx(x, z); if (i < 0 || this.S[i] === OPEN) return false; const g = this.G.physics?.ground(this.px(i), this.pz(i), y + 0.2, g0); if (!g || Math.abs(g.y - y) > 1.6 || !this._fits(i, g.y)) return false;
    this._open(i, g.y); this.done = false; return true;
  }
  _open(i, y) { this.S[i] = OPEN; this.H[i] = y; this.queue[this.qt++] = i; this.open++; }
  _fits(i, y) { p.set(this.px(i), y + 0.42, this.pz(i)); return !this.G.physics.overlapCapsule(p, 0.24, 1.2, hit); }
  step(budget = 220) {
    if (this.done) return true; const P = this.G.physics, n = this.n, c = this.cell; if (!P) return false;
    while (budget-- > 0 && this.qh < this.qt) {
      const i = this.queue[this.qh++], x = this.px(i), z = this.pz(i), y = this.H[i], ci = i % n, cj = (i / n) | 0;
      for (let d = 0; d < 8; d++) {
        const a = ci + DX[d], b = cj + DZ[d]; if (a < 0 || b < 0 || a >= n || b >= n) continue; const k = b * n + a, X = x + DX[d] * c, Z = z + DZ[d] * c, len = d & 1 ? c * 1.4142 : c;
        if (this.S[k] === SHUT || (this.L[i] >> d) & 1) continue; if ((X - this.cx) ** 2 + (Z - this.cz) ** 2 > this.r * this.r) { continue; }
        let Y = this.H[k]; if (this.S[k] !== OPEN) { const g = P.ground(X, Z, y - 0.2, g0); if (!g || g.y < y - 1.3 * len - 0.1) continue; if (g.normal.y < 0.62) continue; Y = g.y; } // a drop here may still be a floor seen from below
        if (Math.abs(Y - y) > Math.max(0.37, 1.2 * len)) continue;
        const m = P.ground(x + DX[d] * c * 0.5, z + DZ[d] * c * 0.5, Math.max(y, Y) - 0.5, g1), lim = Math.max(0.36, 0.62 * len); if (!m || Math.abs(m.y - y) > lim || Math.abs(m.y - Y) > lim) continue; // a kerb or a slot in the floor
        ra.set(x, y + 0.6, z); rb.set(X, Y + 0.6, Z); if (P.blocked(ra, rb)) continue; // walls thinner than a body touch neither cell
        if (this.S[k] !== OPEN) { if (!this._fits(k, Y)) { this.S[k] = SHUT; continue; } this._open(k, Y); }
        this.L[i] |= 1 << d; this.L[k] |= 1 << ((d + 4) & 7);
      }
    }
    if (this.qh >= this.qt) { this.done = true; this._clearance(); }
    return this.done;
  }
  _clearance() { // chamfer distance to the nearest cell that is not open or not linked, in half cells, capped
    const { n, S, C, L } = this, N = n * n; for (let i = 0; i < N; i++) C[i] = S[i] !== OPEN ? 0 : (L[i] & 0x55) === 0x55 ? CLEAR_MAX : 1;
    for (let i = 0; i < N; i++) if (C[i]) { const x = i % n; let v = C[i]; if (x) v = Math.min(v, C[i - 1] + 1); if (i >= n) v = Math.min(v, C[i - n] + 1); C[i] = v; }
    for (let i = N - 1; i >= 0; i--) if (C[i]) { const x = i % n; let v = C[i]; if (x < n - 1) v = Math.min(v, C[i + 1] + 1); if (i < N - n) v = Math.min(v, C[i + n] + 1); C[i] = v; }
  }

  // ---- queries
  _need(rad) { return rad > 0.5 ? 2 : 1; }
  clear(x, z) { const i = this.idx(x, z); return i < 0 ? 0 : this.C[i] * this.cell; }
  walkable(x, z, rad = 0.35) { const i = this.idx(x, z); return i >= 0 && this.C[i] >= this._need(rad); }
  height(x, z) {
    const fx = (x - this.x0) / this.cell, fz = (z - this.z0) / this.cell, i = Math.floor(fx), j = Math.floor(fz), n = this.n; if (i < 0 || j < 0 || i >= n - 1 || j >= n - 1) return NaN; const u = fx - i, v = fz - j, k = j * n + i, H = this.H;
    const h = (H[k] * (1 - u) + H[k + 1] * u) * (1 - v) + (H[k + n] * (1 - u) + H[k + n + 1] * u) * v; if (h === h) return h; const q = this.idx(x, z); return q < 0 ? NaN : H[q];
  }
  /** Can a body of this size walk the straight line? Follows links, so it never crosses a drop or a kerb. */
  line(ax, az, bx, bz, rad = 0.35) { return this._walk(ax, az, bx, bz, rad) >= 1; }
  _walk(ax, az, bx, bz, rad) {
    let i = this.idx(ax, az); const need = this._need(rad); if (i < 0 || this.S[i] !== OPEN) return 0; const L = hypot(bx - ax, bz - az), k = Math.max(1, Math.ceil(L / (this.cell * 0.5)));
    for (let s = 1; s <= k; s++) { const t = s / k, j = this.idx(ax + (bx - ax) * t, az + (bz - az) * t); if (j === i) continue; if (j < 0 || (this.C[j] < need && s > 2)) return (s - 1) / k; const n = this.n, dx = (j % n) - (i % n), dz = ((j / n) | 0) - ((i / n) | 0); if (!this._linked(i, dx, dz)) return (s - 1) / k; i = j; }
    return 1;
  }
  _linked(i, dx, dz) { for (let d = 0; d < 8; d++) if (DX[d] === dx && DZ[d] === dz) return (this.L[i] >> d) & 1; return 0; }
  clip(ax, az, bx, bz, rad, out) { const t = this._walk(ax, az, bx, bz, rad); out.x = ax + (bx - ax) * t; out.z = az + (bz - az) * t; return t; }
  near(x, z, rad, out) {
    const need = this._need(rad), n = this.n, ci = Math.round((x - this.x0) / this.cell), cj = Math.round((z - this.z0) / this.cell); let best = Infinity, bi = -1;
    for (let R = 0; R < n; R++) { if (best < (R * this.cell) ** 2) break; for (let a = -R; a <= R; a++) for (let e = 0; e < (R ? 4 : 1); e++) { const i = ci + (e < 2 ? a : e === 2 ? -R : R), j = cj + (e === 0 ? -R : e === 1 ? R : a); if (i < 0 || j < 0 || i >= n || j >= n) continue; const k = j * n + i; if (this.C[k] < need) continue; const d = (this.px(k) - x) ** 2 + (this.pz(k) - z) ** 2; if (d < best) { best = d; bi = k; } } }
    if (bi < 0) return false; out.x = this.px(bi); out.y = this.H[bi]; out.z = this.pz(bi); return true;
  }
  pick(rng, x, z, r0, r1, rad, out) { for (let t = 0; t < 24; t++) { const a = rng() * 6.2832, d = r0 + (r1 - r0) * rng(), X = x + Math.cos(a) * d, Z = z + Math.sin(a) * d; if (this.walkable(X, Z, rad)) { const i = this.idx(X, Z); out.x = X; out.y = this.H[i]; out.z = Z; return true; } } return false; }

  // ---- one goal, many walkers: a distance field, walls repel a little
  flow(gx, gz, rad = 0.35) {
    if (!this.done) return null; const need = this._need(rad), f = this.fields[need - 1]; let g = this.idx(gx, gz); if (g < 0 || this.C[g] === 0) { if (!this.near(gx, gz, 0.3, p)) return null; g = this.idx(p.x, p.z); } if (f.goal === g) return f; f.goal = g;
    const { D } = f, { n, L, C, heap, hn } = this; D.fill(FAR); hn.fill(0); D[g] = 0; heap[0][hn[0]++] = g; let live = 1; // Dial's buckets: costs are small integers
    for (let d = 0; live > 0; d++) { const b = d & 31; while (hn[b] > 0) { const i = heap[b][--hn[b]]; live--; if (D[i] !== d) continue; for (let e = 0; e < 8; e++) { if (!((L[i] >> e) & 1)) continue; const k = i + DX[e] + DZ[e] * n; if (C[k] < need && D[i] > 40) continue; const nd = d + COST[e] + (C[k] < need + 1 ? 6 : 0); if (nd < D[k]) { D[k] = nd; const q = nd & 31; if (hn[q] < heap[q].length) { heap[q][hn[q]++] = k; live++; } } } } }
    return f;
  }
  /** Downhill direction at x,z in the field for this body size. out {x,z}; returns the remaining distance in metres, or -1 when there is no way. */
  dir(x, z, rad, out) {
    const f = this.fields[this._need(rad) - 1]; let i = this.idx(x, z); if (i < 0) return -1; if (f.D[i] === FAR) { let b = FAR; for (let e = 0; e < 8; e++) { const k = i + DX[e] + DZ[e] * this.n; if (k >= 0 && k < f.D.length && f.D[k] < b) { b = f.D[k]; i = k; } } if (b === FAR) return -1; }
    const n = this.n, d = f.D[i]; let gx = 0, gz = 0; for (let e = 0; e < 8; e++) { if (!((this.L[i] >> e) & 1)) continue; const v = f.D[i + DX[e] + DZ[e] * n]; if (v === FAR || v >= d) continue; const w = (d - v) / COST[e]; gx += DX[e] * w * w; gz += DZ[e] * w * w; }
    const l = hypot(gx, gz); if (l < 1e-6) { out.x = out.z = 0; return d * this.cell * 0.1; } out.x = gx / l; out.z = gz / l; return d * this.cell * 0.1;
  }
  ascii(marks = []) { let s = ''; for (let j = 0; j < this.n; j++) { for (let i = 0; i < this.n; i++) { const k = j * this.n + i, m = marks.find((q) => this.idx(q.x, q.z) === k); s += m ? m.c || '@' : this.S[k] === OPEN ? (this.C[k] < 2 ? ',' : '.') : this.S[k] === SHUT ? '#' : ' '; } s += '\n'; } return s; }
}
