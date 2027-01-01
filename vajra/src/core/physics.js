// G.physics: static collision world, character capsules, rays and sweeps.
//
//   addStatic(geometry, matrix, {surface='stone', id, chapter}) -> handle {remove(), enable(bool)}     chapter defaults to the one its position lies in
//   build({sync?}) -> Promise     bakes everything added since the last call into a BVH per chapter. Synchronous when small or under the harness.
//   removeStatic(id)  setEnabled(id, bool)  removeChapter(n)      take effect at once, no rebuild (doors, breakables)
//   addMoving(geometry, {surface,id,matrix}) -> {set(matrix), remove()}     lifts, floats: call set() once per fixedUpdate; bodies standing on it ride along
//   moveCapsule(body, h) -> body      call once per fixedUpdate, after adding gravity to body.vel.y (we do not add gravity)
//     in/out: pos (feet), vel, onGround     in: radius, height, [stepHeight .35] [slopeLimit 50 deg in radians] [fly: no ground, collide only]
//     out: normal, surface, groundId, justLanded, landSpeed, airTime, hitWall, wallNormal, hitCeiling, sliding (too steep), waiting (collision still streaming)
//          stepOffset: how far pos.y jumped on steps, easing to 0. Draw the character at pos.y - stepOffset for smooth stairs.
//   raycast(origin, dir, max=1000, out?) -> {point, normal, distance, surface, id} | null       both sides of a triangle count; normal faces the ray
//   sphereCast(origin, radius, dir, max, out?) -> same (point = contact, center = sphere centre at contact)
//   overlapCapsule(pos, radius, height, out?) -> {point, normal, depth, surface, id} | null      deepest contact with static geometry
//   ground(x, z, yHint?, out?) -> {y, normal, surface, id} | null     highest surface at or below yHint + 1 (or the very top without a hint)
//   blocked(a, b) -> bool        line of sight test, no allocation
// Pass `out` in hot paths and nothing is allocated; without it you get a fresh object that is yours to keep. `dir` need not be unit length.
// Terrain joins in through G.world.terrain {heightAt, normalAt?, surfaceAt?, holeAt?} or setTerrain(provider); the stepwell opening is a hole.
//
// How the character works: the feet follow a height function, the body floats above it. The height under the feet is the walkable surface at the
// centre, or a nearby edge minus a 51 degree cone, whichever is higher. On ramps that is exact, across seams and small gaps it is continuous, and steps up to
// stepHeight become short ramps. The capsule proper starts stepHeight above the feet and is pushed out of walls deepest contact first, so
// neighbouring instances never catch it.
import { Vector3, Matrix4, BufferGeometry, BufferAttribute } from 'three';
import { buildBVH, buildBVHAsync } from './workers/bvh.js';

const SYNC_TRIS = 8000, EPS = 1e-9, NONE = -1;
const v1 = new Vector3(), m1 = new Matrix4(), stack = new Int32Array(256);
const hit = { t: 0, x: 0, y: 0, z: 0, nx: 0, ny: 1, nz: 0, tag: NONE }; // result of the last internal query
const A = new Float64Array(16); // query arguments, for the same reason: numbers passed to a function that is not inlined get boxed
const S = new Float64Array(4); // scratch: closest point on the triangle x,y,z and the height on the capsule axis (typed, so writes never box a number)

class Island { // a baked set of triangles with its tree
  constructor(chapter, r) { this.chapter = chapter; this.tris = r.tris; this.tag = r.tag; this.nodes = r.nodes; this.f = new Float32Array(r.nodes); this.u = new Uint32Array(r.nodes); this.w = new Uint16Array(r.nodes); }
  get count() { return this.tag.length; }
  get bytes() { return this.tris.byteLength + this.tag.byteLength + this.nodes.byteLength; }
}

/** Squared distance from the vertical segment (px, y0..y1, pz) to a triangle; leaves the closest point and the axis height in S. */
function segTri(px, y0, y1, pz, T, o, nx, ny, nz) {
  const ax = T[o], ay = T[o + 1], az = T[o + 2], bx = T[o + 3], by = T[o + 4], bz = T[o + 5], cx = T[o + 6], cy = T[o + 7], cz = T[o + 8];
  let best = Infinity;
  // face: where the axis pierces the plane, or the nearer end projected onto it
  if (ny > 1e-7 || ny < -1e-7) {
    let y = ay - ((px - ax) * nx + (pz - az) * nz) / ny; y = y < y0 ? y0 : y > y1 ? y1 : y;
    const s = (px - ax) * nx + (y - ay) * ny + (pz - az) * nz, qx = px - nx * s, qy = y - ny * s, qz = pz - nz * s;
    if (inside(qx, qy, qz, T, o, nx, ny, nz)) { best = s * s; S[0] = qx; S[1] = qy; S[2] = qz; S[3] = y; }
  } else {
    const s = (px - ax) * nx + (pz - az) * nz; let y = (ay + by + cy) / 3; y = y < y0 ? y0 : y > y1 ? y1 : y;
    if (s * s < best && inside(px - nx * s, y, pz - nz * s, T, o, nx, ny, nz)) { best = s * s; S[0] = px - nx * s; S[1] = y; S[2] = pz - nz * s; S[3] = y; }
  }
  if (best > 1e-14) for (let e = 0; e < 3; e++) {
    const i = o + e * 3, j = e === 2 ? o : i + 3, ex = T[i], ey = T[i + 1], ez = T[i + 2], dx = T[j] - ex, dy = T[j + 1] - ey, dz = T[j + 2] - ez, hh = dx * dx + dz * dz, wx = px - ex, wz = pz - ez;
    let t = hh > 1e-12 ? (wx * dx + wz * dz) / hh : dy !== 0 ? ((y0 + y1) * 0.5 - ey) / dy : 0; t = t < 0 ? 0 : t > 1 ? 1 : t;
    let q = ey + dy * t;
    if (q < y0 || q > y1) { const Y = q < y0 ? y0 : y1, L = hh + dy * dy; if (L > 1e-14) { t = (wx * dx + (Y - ey) * dy + wz * dz) / L; t = t < 0 ? 0 : t > 1 ? 1 : t; q = ey + dy * t; } }
    const y = q < y0 ? y0 : q > y1 ? y1 : q, gx = ex + dx * t, gz = ez + dz * t, d = (px - gx) * (px - gx) + (y - q) * (y - q) + (pz - gz) * (pz - gz);
    if (d < best - 1e-12) { best = d; S[0] = gx; S[1] = q; S[2] = gz; S[3] = y; }
  }
  return best;
}
/** Is a point of the triangle's plane inside the triangle? */
function inside(x, y, z, T, o, nx, ny, nz) {
  for (let e = 0; e < 3; e++) {
    const i = o + e * 3, j = e === 2 ? o : i + 3, ex = T[j] - T[i], ey = T[j + 1] - T[i + 1], ez = T[j + 2] - T[i + 2], px = x - T[i], py = y - T[i + 1], pz = z - T[i + 2];
    if ((ey * pz - ez * py) * nx + (ez * px - ex * pz) * ny + (ex * py - ey * px) * nz < -1e-7) return false;
  }
  return true;
}
/** Ray against triangle, both sides. Returns distance or -1. */
function rayTri(ox, oy, oz, dx, dy, dz, T, o) {
  const ax = T[o], ay = T[o + 1], az = T[o + 2], e1x = T[o + 3] - ax, e1y = T[o + 4] - ay, e1z = T[o + 5] - az, e2x = T[o + 6] - ax, e2y = T[o + 7] - ay, e2z = T[o + 8] - az;
  const px = dy * e2z - dz * e2y, py = dz * e2x - dx * e2z, pz = dx * e2y - dy * e2x, det = e1x * px + e1y * py + e1z * pz; if (det > -1e-12 && det < 1e-12) return -1;
  const inv = 1 / det, sx = ox - ax, sy = oy - ay, sz = oz - az, u = (sx * px + sy * py + sz * pz) * inv; if (u < -1e-6 || u > 1.000001) return -1;
  const qx = sy * e1z - sz * e1y, qy = sz * e1x - sx * e1z, qz = sx * e1y - sy * e1x, v = (dx * qx + dy * qy + dz * qz) * inv; if (v < -1e-6 || u + v > 1.000001) return -1;
  return (e2x * qx + e2y * qy + e2z * qz) * inv;
}
/** Moving sphere against triangle. Returns distance or -1 and leaves the contact point in S. A sphere that starts inside only hits when moving further in. */
function sweepTri(ox, oy, oz, dx, dy, dz, r, T, o, max) {
  const ax = T[o], ay = T[o + 1], az = T[o + 2]; let nx = (T[o + 4] - ay) * (T[o + 8] - az) - (T[o + 5] - az) * (T[o + 7] - ay), ny = (T[o + 5] - az) * (T[o + 6] - ax) - (T[o + 3] - ax) * (T[o + 8] - az), nz = (T[o + 3] - ax) * (T[o + 7] - ay) - (T[o + 4] - ay) * (T[o + 6] - ax);
  const l = Math.hypot(nx, ny, nz); if (l < 1e-12) return -1; nx /= l; ny /= l; nz /= l;
  const d2 = segTri(ox, oy, oy, oz, T, o, nx, ny, nz); if (d2 < r * r) return (ox - S[0]) * dx + (oy - S[1]) * dy + (oz - S[2]) * dz < 0 ? 0 : -1;
  let s = (ox - ax) * nx + (oy - ay) * ny + (oz - az) * nz; const wind = s; if (s < 0) { s = -s; nx = -nx; ny = -ny; nz = -nz; }
  const vn = dx * nx + dy * ny + dz * nz;
  if (s >= r) { if (vn >= -1e-9) return -1; const t = (r - s) / vn; if (t > max) return -1; const x = ox + dx * t - nx * r, y = oy + dy * t - ny * r, z = oz + dz * t - nz * r, k = wind < 0 ? -1 : 1; if (inside(x, y, z, T, o, nx * k, ny * k, nz * k)) { S[0] = x; S[1] = y; S[2] = z; return t; } }
  let best = max + 1e-9, bx = 0, by = 0, bz = 0;
  for (let e = 0; e < 3; e++) {
    const i = o + e * 3, j = e === 2 ? o : i + 3, px = T[i], py = T[i + 1], pz = T[i + 2], ex = T[j] - px, ey = T[j + 1] - py, ez = T[j + 2] - pz, wx = ox - px, wy = oy - py, wz = oz - pz;
    // vertex
    const vb = wx * dx + wy * dy + wz * dz, vc = wx * wx + wy * wy + wz * wz - r * r, vd = vb * vb - vc; if (vb < 0 && vd > 0) { const t = -vb - Math.sqrt(vd); if (t >= 0 && t < best) { best = t; bx = px; by = py; bz = pz; } }
    // edge as an infinite cylinder, kept when the contact lies between its ends
    const ee = ex * ex + ey * ey + ez * ez, ed = ex * dx + ey * dy + ez * dz, ew = ex * wx + ey * wy + ez * wz, A = ee - ed * ed; if (A < 1e-10 * ee) continue;
    const bq = ee * vb - ew * ed, C = ee * (vc + r * r) - ew * ew - r * r * ee, D = bq * bq - A * C; if (D < 0) continue;
    const t = (-bq - Math.sqrt(D)) / A; if (t < 0 || t >= best) continue; const u = (ew + t * ed) / ee; if (u > 0 && u < 1) { best = t; bx = px + ex * u; by = py + ey * u; bz = pz + ez * u; }
  }
  if (best > max) return -1; S[0] = bx; S[1] = by; S[2] = bz; return best;
}

export default class Physics {
  static id = 'physics';
  constructor(G) {
    this.G = G; this.entries = []; this.free = []; /* slots of chapters that are gone */ this.on = new Uint8Array(1024); this.pending = []; this.islands = []; this.movers = []; this.building = new Map(); this.ready = Promise.resolve(); this.buildMs = 0;
    this.cap = 512; this.cT = new Float64Array(this.cap * 9); this.cN = new Float64Array(this.cap * 3); this.cI = new Uint32Array(this.cap); this.cn = 0; // candidate triangles near the body being moved
    this.stats = { moves: 0, casts: 0, maxCandidates: 0 }; this._terrain = null; const B = G?.layout?.ZONES?.baori; this._pit = B ? { x: B.x, z: B.z, h: B.half } : null;
  }

  // ---- building -------------------------------------------------------------------------------------------------------------------------------------
  addStatic(geometry, matrix, { surface, id = null, chapter } = {}) {
    if (!geometry?.attributes?.position) { console.warn('[physics] addStatic without geometry', id); return { remove() {}, enable() {} }; }
    const M = matrix ? (matrix.elements || matrix) : m1.identity().elements, e = { geometry, m: Float64Array.from(M), surface: surface || geometry.userData?.surface || 'stone', id, chapter: chapter || this.G?.layout?.chapterAt?.(M[14]) || 1 };
    const i = this._entry(e); this.pending.push(i);
    return { index: i, remove: () => { if (this.entries[i] === e) this.on[i] = 0; }, enable: (b) => { if (this.entries[i] === e) this.on[i] = b ? 1 : 0; } }; // a slot may belong to somebody else by then
  }
  _entry(e) { let i = this.building.size ? undefined : this.free.pop(); /* not while a worker still bakes old numbers in */ if (i === undefined) i = this.entries.push(e) - 1; else this.entries[i] = e; if (i >= this.on.length) { const n = new Uint8Array(this.on.length * 2); n.set(this.on); this.on = n; } this.on[i] = 1; return i; }
  _each(id, fn) { let n = 0; for (let i = 0; i < this.entries.length; i++) if (this.entries[i] && this.entries[i].id === id) { fn(i); n++; } return n; }
  removeStatic(id) { if (id && typeof id === 'object' && id.remove) { id.remove(); return 1; } for (let i = this.movers.length - 1; i >= 0; i--) if (this.movers[i].id === id) this.movers.splice(i, 1); return this._each(id, (i) => { this.on[i] = 0; }); }
  setEnabled(id, b) { return this._each(id, (i) => { this.on[i] = b ? 1 : 0; }); }
  removeChapter(ch) { this.islands = this.islands.filter((s) => s.chapter !== ch); for (let i = 0; i < this.entries.length; i++) if (this.entries[i]?.chapter === ch && !this.entries[i].mover) { this.on[i] = 0; this.entries[i] = null; this.free.push(i); } this.pending = this.pending.filter((i) => this.entries[i]); }

  build({ sync } = {}) {
    if (!this.pending.length) return this.ready;
    const by = new Map(); for (const i of this.pending) { const e = this.entries[i]; if (!e || !this.on[i]) continue; let l = by.get(e.chapter); if (!l) by.set(e.chapter, (l = [])); l.push(i); } this.pending = [];
    for (const [ch, list] of by) {
      // many small additions to one chapter: fold them into a single tree again
      const old = this.islands.filter((s) => s.chapter === ch); let merge = null; if (old.length >= 5) { merge = old; const seen = new Set(list); for (let i = 0; i < this.entries.length; i++) if (this.entries[i]?.chapter === ch && !this.entries[i].mover && this.on[i] && !seen.has(i)) list.push(i); }
      let n = 0; for (const i of list) { const g = this.entries[i].geometry; n += Math.floor((g.index ? g.index.count : g.attributes.position.count) / 3); }
      const swap = (r) => { if (merge) this.islands = this.islands.filter((s) => !merge.includes(s)); if (r.tag.length) this.islands.push(new Island(ch, r)); };
      if (sync ?? (this.G?.harness || n <= SYNC_TRIS)) { const t0 = performance.now(), b = this._bake(list, n); swap(buildBVH(b.tris, b.tag)); this.buildMs = performance.now() - t0; continue; }
      this.building.set(ch, (this.building.get(ch) || 0) + 1);
      this.ready = this.ready.then(async () => { const t0 = performance.now(); try { const b = await this._bakeSliced(list, n); swap(await buildBVHAsync(b.tris, b.tag)); } catch (e) { console.error('[physics] build', e); } const k = this.building.get(ch) - 1; if (k > 0) this.building.set(ch, k); else this.building.delete(ch); this.buildMs = performance.now() - t0; this.G?.events?.emit('physics:built', { chapter: ch }); });
    }
    return this.ready;
  }
  _bake(list, n) { const o = { tris: new Float32Array(n * 9), tag: new Uint32Array(n), n: 0 }; for (const i of list) this._bakeOne(i, o); return trim(o); }
  async _bakeSliced(list, n) { const o = { tris: new Float32Array(n * 9), tag: new Uint32Array(n), n: 0 }; let t = performance.now(); for (const i of list) { this._bakeOne(i, o); if (performance.now() - t > 5) { await new Promise((r) => setTimeout(r)); t = performance.now(); } } return trim(o); }
  _bakeOne(i, o) {
    const { geometry: g, m } = this.entries[i], P = g.attributes.position, I = g.index, cnt = I ? I.count : P.count, T = o.tris, flip = m[0] * (m[5] * m[10] - m[6] * m[9]) - m[4] * (m[1] * m[10] - m[2] * m[9]) + m[8] * (m[1] * m[6] - m[2] * m[5]) < 0;
    for (let k = 0; k + 2 < cnt; k += 3) {
      const d = o.n * 9; let ok = true;
      for (let c = 0; c < 3; c++) { const s = flip ? (3 - c) % 3 : c, v = I ? I.getX(k + s) : k + s, x = P.getX(v), y = P.getY(v), z = P.getZ(v), q = d + c * 3; T[q] = m[0] * x + m[4] * y + m[8] * z + m[12]; T[q + 1] = m[1] * x + m[5] * y + m[9] * z + m[13]; T[q + 2] = m[2] * x + m[6] * y + m[10] * z + m[14]; if (!(T[q] + T[q + 1] + T[q + 2] > -1e9)) ok = false; }
      if (!ok) continue; const ux = T[d + 3] - T[d], uy = T[d + 4] - T[d + 1], uz = T[d + 5] - T[d + 2], wx = T[d + 6] - T[d], wy = T[d + 7] - T[d + 1], wz = T[d + 8] - T[d + 2];
      if (Math.hypot(uy * wz - uz * wy, uz * wx - ux * wz, ux * wy - uy * wx) < 1e-8) continue; // slivers and NaN never enter the tree
      o.tag[o.n++] = i;
    }
  }
  addMoving(geometry, { surface = 'stone', id = null, matrix } = {}) {
    const i = this._entry({ geometry, m: Float64Array.from(m1.identity().elements), surface, id, chapter: 0, mover: true }), n = Math.floor((geometry.index ? geometry.index.count : geometry.attributes.position.count) / 3);
    const mv = { id, index: i, tris: new Float32Array(n * 9), tag: new Uint32Array(n), n: 0, box: new Float64Array(6), matrix: new Matrix4(), delta: new Matrix4(), rev: 0, remove: () => { const k = this.movers.indexOf(mv); if (k >= 0) this.movers.splice(k, 1); this.on[i] = 0; },
      set: (M) => { mv.delta.copy(mv.matrix).invert().premultiply(M); mv.matrix.copy(M); mv.rev++; this.entries[i].m.set(M.elements); mv.n = 0; this._bakeOne(i, mv); const b = mv.box; b[0] = b[1] = b[2] = Infinity; b[3] = b[4] = b[5] = -Infinity; for (let k = 0; k < mv.n * 9; k++) { const a = k % 3, v = mv.tris[k]; if (v < b[a]) b[a] = v; if (v > b[a + 3]) b[a + 3] = v; } return mv; } };
    mv.set(matrix || m1.identity()); mv.delta.identity(); this.entries[i].moverRef = mv; this.movers.push(mv); return mv;
  }
  /** The chapter's collision as a three-mesh-bvh MeshBVH (first island), for systems that want that API. Pass the class in: MeshBVH from 'three-mesh-bvh'. */
  toMeshBVH(MeshBVH, chapter) { const s = this.islands.find((i) => i.chapter === chapter); if (!s) return null; const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(s.tris, 3)); const index = new Uint32Array(s.count * 3); for (let i = 0; i < index.length; i++) index[i] = i; g.setIndex(new BufferAttribute(index, 1)); return MeshBVH.deserialize({ roots: [s.nodes], index, indirectBuffer: null }, g, { setIndex: false }); }

  // ---- terrain ----------------------------------------------------------------------------------------------------------------------------------------
  setTerrain(t) { this._terrain = t; }
  get terrain() { return this._terrain || this.G?.world?.terrain || null; }
  _h(x, z) { const t = this.terrain; if (!t) return -Infinity; if (t.holeAt ? t.holeAt(x, z) : this._pit && Math.abs(x - this._pit.x) < this._pit.h && Math.abs(z - this._pit.z) < this._pit.h) return -Infinity; const y = t.heightAt(x, z); return typeof y === 'number' && y > -1e6 ? y : -Infinity; }
  _hn(x, z, out) { const t = this.terrain, e = 0.15; const n = t.normalAt?.(x, z, out); if (n && n.y > 0) { if (n !== out) { out.x = n.x; out.y = n.y; out.z = n.z; } return out; } const a = t.heightAt(x - e, z) - t.heightAt(x + e, z), b = t.heightAt(x, z - e) - t.heightAt(x, z + e), l = 1 / Math.hypot(a, 2 * e, b); out.x = a * l; out.y = 2 * e * l; out.z = b * l; return out; }

  // ---- candidate gathering ------------------------------------------------------------------------------------------------------------------------------
  _gather() { // A: box min xyz, max xyz
    this.cn = 0; const x0 = A[0], y0 = A[1], z0 = A[2], x1 = A[3], y1 = A[4], z1 = A[5];
    for (let s = 0; s < this.islands.length; s++) {
      const I = this.islands[s], f = I.f, u = I.u, w = I.w; let sp = 0; stack[sp++] = 0;
      while (sp) {
        const n = stack[--sp]; if (f[n] > x1 || f[n + 3] < x0 || f[n + 1] > y1 || f[n + 4] < y0 || f[n + 2] > z1 || f[n + 5] < z0) continue;
        if (w[n * 2 + 15] === 0xffff) { const a = u[n + 6], b = a + w[n * 2 + 14]; for (let i = a; i < b; i++) this._cand(I.tris, i, I.tag[i]); } else { stack[sp++] = u[n + 6]; stack[sp++] = n + 8; }
      }
    }
    for (let s = 0; s < this.movers.length; s++) { const m = this.movers[s], b = m.box; if (b[0] > x1 || b[3] < x0 || b[1] > y1 || b[4] < y0 || b[2] > z1 || b[5] < z0) continue; for (let i = 0; i < m.n; i++) this._cand(m.tris, i, m.tag[i]); }
    if (this.cn > this.stats.maxCandidates) this.stats.maxCandidates = this.cn;
  }
  _cand(T, i, tag) {
    if (!this.on[tag]) return; const x0 = A[0], y0 = A[1], z0 = A[2], x1 = A[3], y1 = A[4], z1 = A[5], o = i * 9, ax = T[o], ay = T[o + 1], az = T[o + 2], bx = T[o + 3], by = T[o + 4], bz = T[o + 5], cx = T[o + 6], cy = T[o + 7], cz = T[o + 8];
    if ((ax < x0 && bx < x0 && cx < x0) || (ax > x1 && bx > x1 && cx > x1) || (az < z0 && bz < z0 && cz < z0) || (az > z1 && bz > z1 && cz > z1) || (ay < y0 && by < y0 && cy < y0) || (ay > y1 && by > y1 && cy > y1)) return;
    if (this.cn === this.cap) this._grow();
    const c = this.cn++, C = this.cT, d = c * 9; C[d] = ax; C[d + 1] = ay; C[d + 2] = az; C[d + 3] = bx; C[d + 4] = by; C[d + 5] = bz; C[d + 6] = cx; C[d + 7] = cy; C[d + 8] = cz; this.cI[c] = tag;
    const ux = bx - ax, uy = by - ay, uz = bz - az, wx = cx - ax, wy = cy - ay, wz = cz - az, nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx, l = 1 / Math.sqrt(nx * nx + ny * ny + nz * nz), N = this.cN, k = c * 3; N[k] = nx * l; N[k + 1] = ny * l; N[k + 2] = nz * l;
  }
  _grow() { this.cap *= 2; const t = new Float64Array(this.cap * 9), n = new Float64Array(this.cap * 3), i = new Uint32Array(this.cap); t.set(this.cT); n.set(this.cN); i.set(this.cI); this.cT = t; this.cN = n; this.cI = i; }

  // ---- characters -----------------------------------------------------------------------------------------------------------------------------------------
  moveCapsule(b, h = 1 / 60) {
    this.stats.moves++; const pos = b.pos, vel = b.vel;
    if (!b.normal) b.normal = new Vector3(0, 1, 0); if (!b.wallNormal) b.wallNormal = new Vector3();
    if (!b._last) b._last = new Vector3().copy(pos);
    if (!(Math.abs(pos.x) + Math.abs(pos.y) + Math.abs(pos.z) < 1e7)) pos.copy(b._last); if (!(Math.abs(vel.x) + Math.abs(vel.y) + Math.abs(vel.z) < 1e5)) vel.set(0, 0, 0); // a NaN from a caller must not stick
    const r = b.radius || 0.35, H = Math.max(b.height || 1.7, r * 2), fly = !!b.fly, limit = b.slopeLimit ?? 0.8727, cosL = Math.cos(limit) - 1e-3, k = Math.tan(limit) * 1.05, step = fly ? 0 : Math.min(b.stepHeight ?? 0.35, H - r * 2);
    const was = !!b.onGround && !fly; let grounded = was && vel.y <= 0.01, dead = 0; const ox = pos.x, oy = pos.y, oz = pos.z;
    b.hitWall = b.hitCeiling = b.sliding = b.justLanded = b.waiting = false;
    b.stepOffset = (b.stepOffset || 0) * Math.exp(-h * 14); if (Math.abs(b.stepOffset) < 1e-4) b.stepOffset = 0;
    const mv = was && b._ground >= 0 ? this.entries[b._ground]?.moverRef : null; if (mv && mv.rev !== b._rev && this.on[b._ground]) { pos.applyMatrix4(mv.delta); b._rev = mv.rev; }
    if (this.building.size && !grounded && this.building.has(this.G?.layout?.chapterAt?.(pos.z) ?? 1)) { b.waiting = true; if (vel.y < 0) vel.y = 0; } // the floor may not exist yet: do not fall through it

    const dist = Math.hypot(vel.x, vel.y, vel.z) * h, n = Math.min(24, Math.max(1, Math.ceil(dist / (r * 0.45)))), sh = h / n, reach = dist + r + 0.12;
    A[0] = pos.x - reach; A[1] = pos.y - dist - step - 0.1; A[2] = pos.z - reach; A[3] = pos.x + reach; A[4] = pos.y + dist + H + step + 0.1; A[5] = pos.z + reach; this._gather();
    const P = this._p || (this._p = { x: 0, y: 0, z: 0 }), g = this._g || (this._g = { y: 0, nx: 0, ny: 1, nz: 0, tag: NONE, edge: false, steep: -Infinity, sx: 0, sy: 1, sz: 0, stag: NONE }); P.x = pos.x; P.y = pos.y; P.z = pos.z;

    for (let s = 0; s < n; s++) {
      const x0 = P.x, y0 = P.y, z0 = P.z; P.x += vel.x * sh; P.z += vel.z * sh; if (!grounded) P.y += vel.y * sh;
      A[0] = x0; A[1] = y0; A[2] = z0; A[3] = sh; A[10] = fly ? 0 : grounded ? step : Math.min(step, 0.12); A[11] = r; A[12] = cosL; A[13] = k; A[14] = H;
      if (this._resolve(b, P, grounded)) { P.x = x0; P.z = z0; }
      if (this._crossed(P)) { P.x = x0; P.y = y0; P.z = z0; dead++; } // last resort: never let the axis pass through a surface
      if (fly) { const ty = this._h(P.x, P.z); if (P.y < ty) { P.y = ty; if (vel.y < 0) vel.y = 0; } continue; }
      for (let pass = 0; pass < 2; pass++) {
        A[8] = Math.max(y0, grounded ? y0 : P.y); A[9] = P.y - (grounded ? step + 0.02 : 0); const found = this._probe(P, g);
        if (g.steep > P.y + 1e-3 && (!found || g.steep > g.y + 1e-3)) { // standing in the face of something too steep
          const hn = Math.hypot(g.sx, g.sz), lift = g.steep - Math.max(P.y, found ? g.y : -Infinity);
          if (grounded || found) { const push = Math.min(r, (lift * g.sy) / hn + 1e-4), ux = g.sx / hn, uz = g.sz / hn; P.x += ux * push; P.z += uz * push; const vn = vel.x * ux + vel.z * uz; if (vn < 0) { vel.x -= ux * vn; vel.z -= uz * vn; } b.hitWall = true; b.wallNormal.set(ux, 0, uz); }
          else { // take away the run at the face first (it must not turn into climbing), then let the fall slide along it
            const ux = g.sx / hn, uz = g.sz / hn, into = -(vel.x * ux + vel.z * uz), tan = hn / g.sy; let rest = lift; if (into > 0) { const back = Math.min(lift / tan, into * sh + 1e-4); P.x += ux * back; P.z += uz * back; rest -= back * tan; vel.x += ux * into; vel.z += uz * into; }
            const dn = Math.max(0, rest) * g.sy; P.x += g.sx * dn; P.y += g.sy * dn; P.z += g.sz * dn; const vn = vel.x * g.sx + vel.y * g.sy + vel.z * g.sz; if (vn < 0) { vel.x -= g.sx * vn; vel.y -= g.sy * vn; vel.z -= g.sz * vn; } b.sliding = true; }
          if (!grounded) break; continue;
        }
        if (!found) { grounded = false; break; }
        const dy = g.y - P.y;
        if (!grounded) {
          if (dy < -1e-3) break; const vn = vel.x * g.nx + vel.y * g.ny + vel.z * g.nz; P.y = g.y; if (vn > 0.01) break; // rising faster than the slope: a jump, not a landing
          grounded = true; if (!was) { b.justLanded = true; b.landSpeed = Math.max(0, -vel.y); } vel.y = 0;
        } else {
          const slope = -(g.nx * (P.x - x0) + g.nz * (P.z - z0)) / g.ny, jump = g.y - y0 - slope; if (was && pass === 0 && (g.edge || Math.abs(jump) > 0.02)) b.stepOffset = Math.max(-0.5, Math.min(0.5, b.stepOffset + (g.edge ? g.y - P.y : jump)));
          P.y = g.y; vel.y = 0;
        }
        b.normal.set(g.nx, g.ny, g.nz); b._ground = g.tag; this._surface(b, g.tag, P.x, P.z);
        if (dy < 1e-3) break; A[10] = step; // raised: the head or shoulders may now touch something
        if (this._resolve(b, P, true)) { P.x = x0; P.y = y0; P.z = z0; break; }
      }
    }
    if (dead === n && dist > 1e-4) { vel.x *= 0.5; vel.z *= 0.5; }
    // Wedged between two steep faces: gravity cannot move us, so let the player stand and jump out.
    if (!grounded && !fly && !b.waiting && Math.abs(P.y - oy) < 1e-3 && Math.abs(vel.y) < 2) { b._stuck = (b._stuck || 0) + 1; if (b._stuck > 10) { grounded = true; vel.y = 0; b.normal.set(0, 1, 0); } } else b._stuck = grounded ? 0 : Math.max(0, (b._stuck || 0) - 1);
    if (grounded) { b.airTime = 0; const gm = b._ground >= 0 ? this.entries[b._ground]?.moverRef : null; if (gm) b._rev = gm.rev; b.groundId = b._ground >= 0 ? this.entries[b._ground]?.id ?? null : null; } else { b.airTime = (b.airTime || 0) + h; b._ground = NONE; b.groundId = null; if (!b.sliding) b.normal.set(0, 1, 0); }
    b.onGround = grounded; pos.x = P.x; pos.y = P.y; pos.z = P.z; b._last.copy(pos); return b;
  }
  _surface(b, tag, x, z) { b.surface = tag >= 0 ? this.entries[tag].surface : this.terrain?.surfaceAt?.(x, z) ?? 'dust'; }

  /** Push the capsule out of everything, deepest contact first. Returns true when a low ceiling makes the place impossible. */
  _resolve(b, P, grounded) { // A[0..3]: where this sub-step began and its duration; A[10..14] as for _probe, height
    const x0 = A[0], y0 = A[1], z0 = A[2], h = A[3], up = A[10], r = A[11], cosL = A[12], H = A[14], T = this.cT, N = this.cN, vel = b.vel, r2 = (r - 1e-4) * (r - 1e-4); let px = 0, pz = 0;
    for (let it = 0; it < 8; it++) {
      const s0 = P.y + up + r, s1 = Math.max(s0, P.y + H - r), lo = s0 - r, hi = s1 + r; let best = 1e-4, bi = -1, nx = 0, ny = 0, nz = 0, face = false, py = 0;
      for (let i = 0; i < this.cn; i++) {
        const o = i * 9, q = i * 3, ax = T[o], ay = T[o + 1], az = T[o + 2], bx = T[o + 3], by = T[o + 4], bz = T[o + 5], cx = T[o + 6], cy = T[o + 7], cz = T[o + 8], X0 = P.x - r, X1 = P.x + r, Z0 = P.z - r, Z1 = P.z + r;
        if ((ax < X0 && bx < X0 && cx < X0) || (ax > X1 && bx > X1 && cx > X1) || (az < Z0 && bz < Z0 && cz < Z0) || (az > Z1 && bz > Z1 && cz > Z1) || (ay < lo && by < lo && cy < lo) || (ay > hi && by > hi && cy > hi)) continue;
        const Nx = N[q], Ny = N[q + 1], Nz = N[q + 2]; let d2 = grounded ? segTri(P.x, s0 - r, s1, P.z, T, o, Nx, Ny, Nz) : 0; // on the ground the body is a cylinder down to step height, so it stands clear of a block it cannot step on
        if (!grounded || S[1] < s0 - r) d2 = segTri(P.x, s0, s1, P.z, T, o, Nx, Ny, Nz); if (d2 >= r2) continue;
        const d = Math.sqrt(d2); let x, y, z, depth = r - d;
        if (d > 1e-5) { x = (P.x - S[0]) / d; y = (S[3] - S[1]) / d; z = (P.z - S[2]) / d; } else { const side = (x0 - ax) * Nx + (y0 + (s0 - P.y) - ay) * Ny + (z0 - az) * Nz < 0 ? -1 : 1; x = Nx * side; y = Ny * side; z = Nz * side; depth = r; } // the axis itself is in the surface: leave on the side we came from
        const f = Math.abs(x * Nx + y * Ny + z * Nz) > 0.999; if (grounded && y > cosL && f) continue; // walkable ground belongs to the probe
        if (depth > best) { best = depth; bi = i; nx = x; ny = y; nz = z; face = f; py = S[3] - S[1]; }
      }
      if (bi < 0) return false;
      if (grounded) {
        const hn = Math.hypot(nx, nz); if (ny < -0.2) b.hitCeiling = true;
        if (hn < 0.12) { if (ny < 0) return true; P.y += best; continue; } // flat ceiling: refuse. Flat top under the shoulders: ride up.
        const ux = nx / hn, uz = nz / hn, push = face ? best / hn : Math.sqrt(Math.max(0, r * r - py * py)) - (r - best) * hn; const c = px * ux + pz * uz, sn = -pz * ux + px * uz; // against the previous contact in an acute corner: slide along that one, clear both at once
        if (c < -0.05 && Math.abs(sn) > 0.15) { const m = Math.min(r, (push + 1e-5) / Math.abs(sn)) * Math.sign(sn); P.x -= pz * m; P.z += px * m; } else { P.x += ux * (push + 1e-5); P.z += uz * (push + 1e-5); }
        const vn = vel.x * ux + vel.z * uz; if (vn < 0) { vel.x -= ux * vn; vel.z -= uz * vn; if (vel.x * px + vel.z * pz < -1e-6) vel.x = vel.z = 0; } px = ux; pz = uz; b.hitWall = true; b.wallNormal.set(ux, 0, uz);
      } else {
        if (ny > 0.02 && ny < cosL) { const hn = Math.hypot(nx, nz), into = -(vel.x * nx + vel.z * nz) / hn; if (into > 0) { vel.x += (nx / hn) * into; vel.z += (nz / hn) * into; const back = Math.min(best / hn, into * h + 1e-4); P.x += (nx / hn) * back; P.z += (nz / hn) * back; b.hitWall = true; b.wallNormal.set(nx, ny, nz); if (back * hn >= best - 1e-6) continue; best -= back * hn; } } // as above: no climbing by running
        P.x += nx * best; P.y += ny * best; P.z += nz * best; const vn = vel.x * nx + vel.y * ny + vel.z * nz; if (vn < 0) { vel.x -= nx * vn; vel.y -= ny * vn; vel.z -= nz * vn; }
        if (ny < -0.5) b.hitCeiling = true; else if (ny < 0.7) { b.hitWall = true; b.wallNormal.set(nx, ny, nz); }
      }
    }
    return false;
  }
  _crossed(P) {
    const m = A[14] * 0.5, ax = A[0], ay = A[1] + m, az = A[2], bx = P.x, by = P.y + m, bz = P.z, dx = bx - ax, dy = by - ay, dz = bz - az; if (dx * dx + dy * dy + dz * dz < 1e-10) return false;
    for (let i = 0; i < this.cn; i++) { const q = i * 3, N = this.cN, T = this.cT, o = i * 9, s = (ax - T[o]) * N[q] + (ay - T[o + 1]) * N[q + 1] + (az - T[o + 2]) * N[q + 2], e = (bx - T[o]) * N[q] + (by - T[o + 1]) * N[q + 1] + (bz - T[o + 2]) * N[q + 2]; if (s * e >= 0) continue; const t = rayTri(ax, ay, az, dx, dy, dz, T, o); if (t > 0 && t < 1) return true; }
    return false;
  }

  /** Height of the walkable world under (x,z). Considers surfaces no higher than yRef+up and no lower than yMin. */
  _probe(P, g) { // A[8..15]: yRef, yMin, up, radius, cos limit, cone slope
    const x = P.x, z = P.z, yRef = A[8], yMin = A[9], up = A[10], r = A[11], cosL = A[12], k = A[13], T = this.cT, N = this.cN, top = yRef + up + 1e-4, R = Math.max(up / k * 1.01, r * 0.5), hold = r * 0.5; let centre = -Infinity, cone = -Infinity, ledge = -Infinity, ci = -1, ki = -1, li = -1; g.steep = -Infinity; g.stag = NONE;
    for (let i = 0; i < this.cn; i++) {
      const o = i * 9, q = i * 3, ax = T[o] - x, ay = T[o + 1], az = T[o + 2] - z, bx = T[o + 3] - x, by = T[o + 4], bz = T[o + 5] - z, cx = T[o + 6] - x, cy = T[o + 7], cz = T[o + 8] - z;
      if ((ax < -R && bx < -R && cx < -R) || (ax > R && bx > R && cx > R) || (az < -R && bz < -R && cz < -R) || (az > R && bz > R && cz > R)) continue;
      const ny = N[q + 1], walk = ny >= cosL || ny <= -cosL;
      const s1 = ax * bz - az * bx, s2 = bx * cz - bz * cx, s3 = cx * az - cz * ax; // is the centre column inside the triangle's shadow?
      if ((ny > 1e-4 || ny < -1e-4) && ((s1 >= -1e-9 && s2 >= -1e-9 && s3 >= -1e-9) || (s1 <= 1e-9 && s2 <= 1e-9 && s3 <= 1e-9))) {
        const y = ay + (ax * N[q] + az * N[q + 2]) / ny;
        if (y <= top) { if (walk) { if (y > centre) { centre = y; ci = i; } } else if (ny > 0 && y > g.steep && y >= yMin) { g.steep = y; g.sx = N[q]; g.sy = ny; g.sz = N[q + 2]; g.stag = this.cI[i]; } }
      }
      if (!walk) continue;
      for (let e = 0; e < 3; e++) { // highest value of y - k*distance along each edge, within R
        const px = e === 0 ? ax : e === 1 ? bx : cx, py = e === 0 ? ay : e === 1 ? by : cy, pz = e === 0 ? az : e === 1 ? bz : cz, qx = e === 0 ? bx : e === 1 ? cx : ax, qy = e === 0 ? by : e === 1 ? cy : ay, qz = e === 0 ? bz : e === 1 ? cz : az;
        const dx = qx - px, dz = qz - pz, L = Math.sqrt(dx * dx + dz * dz); if (L < 1e-7) continue; const f = -(px * dx + pz * dz) / L, m = Math.abs(px * dz - pz * dx) / L; if (m > R) continue;
        const half = Math.sqrt(R * R - m * m), a = Math.max(0, f - half), c = Math.min(L, f + half); if (a > c) continue; const gr = (qy - py) / L, u = Math.abs(gr) < k * 0.999 ? f + (m * gr) / Math.sqrt(k * k - gr * gr) : gr > 0 ? c : a, s = u < a ? a : u > c ? c : u;
        const y = py + gr * s; if (y > top) continue; const d = Math.hypot(m, s - f), v = y - k * d; if (v > cone) { cone = v; ki = i; } if (d < hold && y > ledge && y >= yMin) { ledge = y; li = i; }
      }
    }
    const ty = this._h(x, z); let terr = false;
    if (ty <= top + 0.4 && ty > centre) { const n = this._hn(x, z, v1); if (n.y >= cosL) { centre = ty; ci = -1; terr = true; g.nx = n.x; g.ny = n.y; g.nz = n.z; } else if (ty > g.steep) { g.steep = ty; g.sx = n.x; g.sy = n.y; g.sz = n.z; g.stag = NONE; } }
    if (centre >= yMin) {
      if (cone > centre + 1e-5) { g.y = cone; g.edge = true; if (ci >= 0) this._n(g, ci); else if (!terr) this._n(g, ki); g.tag = this.cI[ki]; return true; }
      g.y = centre; g.edge = false; if (terr) g.tag = NONE; else { this._n(g, ci); g.tag = this.cI[ci]; } return true;
    }
    if (li >= 0) { g.y = ledge; g.edge = false; this._n(g, li); g.tag = this.cI[li]; return true; } // nothing under the centre: hold on a ledge until half the radius is over it
    return false;
  }
  _n(g, i) { const q = i * 3, s = this.cN[q + 1] < 0 ? -1 : 1; g.nx = this.cN[q] * s; g.ny = this.cN[q + 1] * s; g.nz = this.cN[q + 2] * s; }

  // ---- rays and sweeps ------------------------------------------------------------------------------------------------------------------------------------
  /** Nearest hit into `hit`; r > 0 sweeps a sphere. any: stop at the first. */
  _cast(any, terrain = true) { // A: origin xyz, unit direction xyz, max, radius
    const ox = A[0], oy = A[1], oz = A[2], dx = A[3], dy = A[4], dz = A[5], max = A[6], r = A[7];
    this.stats.casts++; hit.t = max; hit.tag = -2; const ix = dx ? 1 / dx : 1e30, iy = dy ? 1 / dy : 1e30, iz = dz ? 1 / dz : 1e30;
    for (let s = 0; s < this.islands.length; s++) {
      const I = this.islands[s], f = I.f, u = I.u, w = I.w; let sp = 0; stack[sp++] = 0;
      while (sp) {
        const n = stack[--sp]; if (slab(f, n, ox, oy, oz, ix, iy, iz, r) > hit.t) continue;
        if (w[n * 2 + 15] === 0xffff) { const a = u[n + 6], b = a + w[n * 2 + 14]; for (let i = a; i < b; i++) if (this.on[I.tag[i]] && this._leaf(I.tris, i, I.tag[i]) && any) return true; }
        else { const a = n + 8, b = u[n + 6], ta = slab(f, a, ox, oy, oz, ix, iy, iz, r), tb = slab(f, b, ox, oy, oz, ix, iy, iz, r); if (ta <= tb) { if (tb <= hit.t) stack[sp++] = b; if (ta <= hit.t) stack[sp++] = a; } else { if (ta <= hit.t) stack[sp++] = a; if (tb <= hit.t) stack[sp++] = b; } }
      }
    }
    for (let s = 0; s < this.movers.length; s++) { const m = this.movers[s]; if (this.on[m.index]) for (let i = 0; i < m.n; i++) if (this._leaf(m.tris, i, m.tag[i]) && any) return true; }
    const th = !terrain ? -1 : this._castTerrain(); if (th >= 0) { hit.t = th; hit.tag = NONE; hit.x = ox + dx * th; hit.z = oz + dz * th; const n = this._hn(hit.x, hit.z, v1); hit.nx = n.x; hit.ny = n.y; hit.nz = n.z; hit.y = r ? oy + dy * th - r : this._h(hit.x, hit.z); }
    return hit.tag !== -2;
  }
  _leaf(T, i, tag) {
    const o = i * 9, ox = A[0], oy = A[1], oz = A[2], dx = A[3], dy = A[4], dz = A[5], r = A[7];
    if (r === 0) {
      const t = rayTri(ox, oy, oz, dx, dy, dz, T, o); if (t < 0 || t >= hit.t) return false; let nx = (T[o + 4] - T[o + 1]) * (T[o + 8] - T[o + 2]) - (T[o + 5] - T[o + 2]) * (T[o + 7] - T[o + 1]), ny = (T[o + 5] - T[o + 2]) * (T[o + 6] - T[o]) - (T[o + 3] - T[o]) * (T[o + 8] - T[o + 2]), nz = (T[o + 3] - T[o]) * (T[o + 7] - T[o + 1]) - (T[o + 4] - T[o + 1]) * (T[o + 6] - T[o]);
      const l = (nx * dx + ny * dy + nz * dz > 0 ? -1 : 1) / Math.hypot(nx, ny, nz); hit.t = t; hit.tag = tag; hit.x = ox + dx * t; hit.y = oy + dy * t; hit.z = oz + dz * t; hit.nx = nx * l; hit.ny = ny * l; hit.nz = nz * l; return true;
    }
    const t = sweepTri(ox, oy, oz, dx, dy, dz, r, T, o, hit.t); if (t < 0 || t >= hit.t) return false; hit.t = t; hit.tag = tag; hit.x = S[0]; hit.y = S[1]; hit.z = S[2];
    const nx = ox + dx * t - S[0], ny = oy + dy * t - S[1], nz = oz + dz * t - S[2], l = Math.hypot(nx, ny, nz) || 1; hit.nx = nx / l; hit.ny = ny / l; hit.nz = nz / l; return true;
  }
  _castTerrain() {
    if (!this.terrain) return -1; const ox = A[0], oy = A[1], oz = A[2], dx = A[3], dy = A[4], dz = A[5], r = A[7]; let max = hit.t; let t = 0, prev = 0, d = oy - r - this._h(ox, oz); if (d < -0.02) return -1; // started underneath: let it leave
    if (max > 4000) max = 4000; const hs2 = Math.hypot(dx, dz);
    for (let i = 0; i < 400 && t < max; i++) {
      if (d === Infinity) d = 4; prev = t; t = Math.min(max, t + Math.max(0.12, hs2 < 0.05 && dy < 0 ? d * 0.98 : d * 0.55)); d = oy + dy * t - r - this._h(ox + dx * t, oz + dz * t);
      if (d <= 0) { let a = prev, b = t; for (let j = 0; j < 14; j++) { const m = (a + b) * 0.5; if (oy + dy * m - r - this._h(ox + dx * m, oz + dz * m) > 0) a = m; else b = m; } return b; }
      if (t >= max) break; if (dy >= 0 && oy + dy * t > 420) return -1; // above every peak and climbing
    }
    return -1;
  }
  _out(out) { if (!out) out = { point: new Vector3(), normal: new Vector3(), distance: 0, surface: '', id: null }; if (!out.point) out.point = new Vector3(); if (!out.normal) out.normal = new Vector3(); out.point.x = hit.x; out.point.y = hit.y; out.point.z = hit.z; out.normal.x = hit.nx; out.normal.y = hit.ny; out.normal.z = hit.nz; out.distance = hit.t; const e = hit.tag >= 0 ? this.entries[hit.tag] : null; out.surface = e ? e.surface : this.terrain?.surfaceAt?.(hit.x, hit.z) ?? 'dust'; out.id = e ? e.id : 'terrain'; return out; }
  raycast(o, d, max = 1000, out) { const l = Math.hypot(d.x, d.y, d.z); if (!(l > EPS)) return null; args(o, d.x / l, d.y / l, d.z / l, max, 0); return this._cast(false) ? this._out(out) : null; }
  sphereCast(o, radius, d, max = 1000, out) {
    if (typeof radius === 'object') { const t = radius; radius = typeof d === 'number' && typeof max === 'number' && out === undefined ? max : 0.2; max = d; d = t; } // also accept (origin, dir, max, radius)
    const l = Math.hypot(d.x, d.y, d.z); if (!(l > EPS)) return null; const x = d.x / l, y = d.y / l, z = d.z / l; args(o, x, y, z, max, Math.max(1e-4, radius)); if (!this._cast(false)) return null;
    out = this._out(out); if (!out.center) out.center = new Vector3(); out.center.set(o.x + x * hit.t, o.y + y * hit.t, o.z + z * hit.t); return out;
  }
  blocked(a, b) { const x = b.x - a.x, y = b.y - a.y, z = b.z - a.z, l = Math.hypot(x, y, z); if (l <= 0.02) return false; args(a, x / l, y / l, z / l, l - 0.01, 0); return this._cast(true); }
  ground(x, z, yHint, out) {
    const top = yHint === undefined || yHint === null ? 2000 : yHint + 1; A[0] = x; A[1] = top; A[2] = z; A[3] = 0; A[4] = -1; A[5] = 0; A[6] = 4000; A[7] = 0; const found = this._cast(false, false); const ty = this._h(x, z);
    if (!found && ty === -Infinity) return null; if (!out) out = { y: 0, normal: new Vector3(), surface: '', id: null }; if (!out.normal) out.normal = new Vector3();
    if (!found || (ty > hit.y && (ty <= top || yHint === undefined))) { const n = this._hn(x, z, v1); out.y = ty; out.normal.set(n.x, n.y, n.z); out.surface = this.terrain.surfaceAt?.(x, z) ?? 'dust'; out.id = 'terrain'; return out; }
    out.y = hit.y; out.normal.set(hit.nx, hit.ny, hit.nz); const e = this.entries[hit.tag]; out.surface = e.surface; out.id = e.id; return out;
  }
  overlapCapsule(pos, radius, height, out) {
    const r = radius, y0 = pos.y + r, y1 = Math.max(y0, pos.y + height - r); let best = 0, bi = -1, bx = 0, by = 0, bz = 0, nx = 0, ny = 1, nz = 0; A[0] = pos.x - r; A[1] = pos.y; A[2] = pos.z - r; A[3] = pos.x + r; A[4] = pos.y + height; A[5] = pos.z + r; this._gather();
    for (let i = 0; i < this.cn; i++) { const q = i * 3, N = this.cN, d = Math.sqrt(segTri(pos.x, y0, y1, pos.z, this.cT, i * 9, N[q], N[q + 1], N[q + 2])); if (r - d > best) { best = r - d; bi = i; bx = S[0]; by = S[1]; bz = S[2]; if (d > 1e-6) { nx = (pos.x - S[0]) / d; ny = (S[3] - S[1]) / d; nz = (pos.z - S[2]) / d; } else { nx = N[q]; ny = N[q + 1]; nz = N[q + 2]; } } }
    if (bi < 0) return null; hit.x = bx; hit.y = by; hit.z = bz; hit.nx = nx; hit.ny = ny; hit.nz = nz; hit.t = 0; hit.tag = this.cI[bi]; out = this._out(out); out.depth = best; return out;
  }

  get triangles() { let n = 0; for (const s of this.islands) n += s.count; return n; }
  get bytes() { let n = 0; for (const s of this.islands) n += s.bytes; return n; }
  debugState() { return { islands: this.islands.length, tris: this.triangles, statics: this.entries.length - this.free.length, slots: this.entries.length, movers: this.movers.length, kb: Math.round(this.bytes / 1024), buildMs: Math.round(this.buildMs), building: this.building.size, maxCandidates: this.stats.maxCandidates }; }
}

function args(o, x, y, z, max, r) { A[0] = o.x; A[1] = o.y; A[2] = o.z; A[3] = x; A[4] = y; A[5] = z; A[6] = max; A[7] = r; }
function trim(o) { return o.n * 9 === o.tris.length ? o : { tris: o.tris.slice(0, o.n * 9), tag: o.tag.slice(0, o.n) }; }
/** Entry distance of a ray into node n's box grown by r, Infinity on a miss. */
function slab(f, n, ox, oy, oz, ix, iy, iz, r) {
  const x0 = (f[n] - r - ox) * ix, x1 = (f[n + 3] + r - ox) * ix, y0 = (f[n + 1] - r - oy) * iy, y1 = (f[n + 4] + r - oy) * iy, z0 = (f[n + 2] - r - oz) * iz, z1 = (f[n + 5] + r - oz) * iz;
  const a = Math.max(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1)), b = Math.min(Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1)); return b >= Math.max(0, a) - 1e-6 ? Math.max(0, a) : Infinity;
}
