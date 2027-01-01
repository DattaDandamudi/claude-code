// Small vocabulary for building out of the kits: pieces, runs of wall, floors, piles. Nothing here knows about the temple.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { makeRng } from '../../../core/rng.js';

const full = (id) => (id.includes('/') ? id : 'kit_temple/' + id), LAMP = { color: { kelvin: 2100 } }, FAIR = [[/^(plinth|beam)/, 0.56], [/^floor/, 0.55], [/^ceiling/, 0.85], [/^(wall|roof|parapet|stair_grand|bracket|pillar_(?!yali))/, 0.74]], FLOORS = ['floor_3a', 'floor_3a', 'floor_3b', 'floor_3a', 'floor_3c'];
export class Kit {
  /** cells, tag: which part of the temple this belongs to, see cells.js */
  constructor(G, seed, cells = null, tag = '') { this.G = G; this.W = G.world; this.T = G.world.terrain; this.r = makeRng(seed); this.cells = cells; this.tag = tag; }
  /** Stone is never one colour: +-k in value, a little in hue. soot darkens. */
  stone(k = 0.1, soot = 0) { const r = this.r, v = (1 + (r() * 2 - 1) * k) * (1 - soot), h = (r() * 2 - 1) * 0.03; return [v * (1 + h), v, v * (1 - h)]; }
  p(id, x, y, z, rotY = 0, o = {}) { if (o.lamps === true) o = { ...o, lamps: LAMP }; const d = !o.detail && FAIR.find(([q]) => q.test(id)); if (d) o = { ...o, detail: d[1] }; /* masonry by the hundred: on to the next level a little sooner than a spire or a statue (see lodgen.js) */ const h = this.W.place(full(id), { pos: [x, y, z], rotY, tint: this.stone(), ...o }); this.cells?.add(h, this.tag); return h; }
  /** Everything placed in fn belongs to another cell. */
  as(tag, fn) { const t = this.tag; this.tag = tag; try { return fn(); } finally { this.tag = t; } }
  light(o) { const l = this.W.light(o); this.cells?.add(l, this.tag); return l; }
  /** Iron that never moves, drawn with the rest of its cell. */
  iron(geo, pos) { if (this.cells) this.cells.rodwork(geo, this.tag, pos); else this.mesh(geo, 'iron', { pos }); }
  /** Modules side by side from a to b ([x, z]), fronts towards face [x, z]. len: natural length of the piece. */
  run(ids, a, b, y, face, { len = 3, n, out = 0, sy = 1, sz = 1, skip, each, ...o } = {}) {
    const dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz), N = n || Math.max(1, Math.round(L / len)), list = [].concat(ids), rot = Math.atan2(face[0], face[1]), all = [];
    for (let i = 0; i < N; i++) { const u = (i + 0.5) / N, x = a[0] + dx * u + face[0] * out, z = a[1] + dz * u + face[1] * out; if (skip?.(i, x, z)) { all.push(null); continue; } const id = list[i % list.length]; if (!id) { all.push(null); continue; } const h = this.p(id, x, y, z, rot, { scale: [L / N / len, sy, sz], ...o }); each?.(h, i, x, z); all.push(h); }
    return all;
  }
  /** Flagstones over a rectangle, top at y. */
  floor(x0, x1, z0, z1, top, { size = 3, skip, sink = 0.012, soot = 0, ...o } = {}) {
    if (x0 > x1) [x0, x1] = [x1, x0]; if (z0 > z1) [z0, z1] = [z1, z0]; const nx = Math.max(1, Math.round((x1 - x0) / size)), nz = Math.max(1, Math.round((z1 - z0) / size)), sx = (x1 - x0) / nx, sz = (z1 - z0) / nz;
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) { const x = x0 + (i + 0.5) * sx, z = z0 + (j + 0.5) * sz; if (skip?.(x, z)) continue; const q = this.r.int(0, 3), odd = q % 2; this.p(this.r.pick(FLOORS), x, top - 0.3 - this.r() * sink, z, q * Math.PI / 2, { scale: [(odd ? sz : sx) / 3, 1, (odd ? sx : sz) / 3], tint: this.stone(0.13, soot), ...o }); }
  }
  /** A solid podium: moulded courses stacked from the ground up, the top course whole. */
  block(x0, x1, z0, z1, top, bottom, o = {}) {
    if (x0 > x1) [x0, x1] = [x1, x0]; if (z0 > z1) [z0, z1] = [z1, z0]; const w = x1 - x0, d = z1 - z0, x = (x0 + x1) / 2, z = (z0 + z1) / 2, turn = d > w * 1.3; for (let y = top; y > bottom + 0.02;) { const h = Math.min(1.5, y - bottom), hh = h < 0.5 ? 0.5 : h; y -= h; const A = turn ? d : w, B = turn ? w : d, n = Math.max(1, Math.round(A / 3)); for (let i = 0; i < n; i++) { const u = (i + 0.5) / n * A - A / 2; this.p('plinth_3', turn ? x : x + u, y - (hh - h), turn ? z + u : z, turn ? Math.PI / 2 : 0, { scale: [A / n / 3, hh / 1.5, B / 1.2], ...o }); } }
  }
  /** Broken masonry: big pieces in the middle, crumbs around. Solid only where it should stop a foot. */
  rubble(x, z, y, n = 5, r = 1.4, { s = 1, collide = true } = {}) {
    const R = this.r; for (let i = 0; i < n; i++) { const u = i / n, a = R() * 6.283, d = r * (0.15 + 0.95 * u) * (0.7 + R() * 0.5), k = s * (0.95 - 0.55 * u) * (0.8 + R() * 0.45); this.p(R.pick(['rubble_a', 'rubble_b', 'rubble_c', 'rubble_b']), x + Math.cos(a) * d, y - 0.03, z + Math.sin(a) * d, R() * 6.283, { scale: k, collide: collide && k > 0.55 }); if (R.chance(0.5)) this.p('nature/rocks_small_' + R.pick(['a', 'b']), x + Math.cos(a + 1) * (d + 0.5), y - 0.02, z + Math.sin(a + 1) * (d + 0.5), R() * 6.283, { scale: 0.5 + R() * 0.5, tint: [0.42, 0.45, 0.5] }); }
  }
  /** Weeds and dead wood in the corners where nobody sweeps. */
  weeds(x, z, y, n = 4, r = 1, ids = ['nature/grass_dry_a', 'nature/grass_dry_b', 'nature/shrub_dry_b', 'nature/grass_dry_a']) { const R = this.r; for (let i = 0; i < n; i++) { const a = R() * 6.283, d = r * Math.sqrt(R()); this.p(R.pick(ids), x + Math.cos(a) * d, y - 0.02, z + Math.sin(a) * d, R() * 6.283, { scale: 0.6 + R() * 0.7, tint: [0.75, 0.72, 0.7] }); } }
  /** Clay lamps set down by hand, a few still burning. */
  lamps(x, z, y, n = 5, r = 0.5, lit = 0.7) { const R = this.r; for (let i = 0; i < n; i++) { const a = i / n * 6.283 + R() * 0.8, d = r * (0.35 + 0.65 * R()); this.p('diya', x + Math.cos(a) * d, y, z + Math.sin(a) * d, R() * 6.283, { scale: 1.5 + R() * 0.5, tint: [1, 1, 1], lamps: R() < lit }); } }
  /** A loose mesh with a library material and, if asked, a box that stops the player. */
  mesh(geo, mat, { pos, rot, solid = false, surface = 'metal', shadow = true, id } = {}) {
    const G = this.G, m = new THREE.Mesh(geo, typeof mat === 'string' ? G.mat?.get?.(mat) || new THREE.MeshStandardMaterial({ name: mat }) : mat); if (pos) m.position.set(...pos); if (rot) m.rotation.set(...rot); m.castShadow = shadow; m.receiveShadow = true; this.W.add(m); this.cells?.add(m, this.tag); if (solid) this.solid(m, { surface, id }); return m;
  }
  /** Collision from the box of a mesh, or from a box given as [x0,x1,y0,y1,z0,z1]. */
  solid(b, { surface = 'stone', id } = {}) {
    const P = this.G.physics; if (!P?.addStatic) return null; let g, m = new THREE.Matrix4(); if (Array.isArray(b)) { g = new THREE.BoxGeometry(b[1] - b[0], b[3] - b[2], b[5] - b[4]); m.makeTranslation((b[0] + b[1]) / 2, (b[2] + b[3]) / 2, (b[4] + b[5]) / 2); } else { b.geometry.computeBoundingBox(); const q = b.geometry.boundingBox, c = q.getCenter(new THREE.Vector3()), s = q.getSize(new THREE.Vector3()); g = new THREE.BoxGeometry(Math.max(0.05, s.x), Math.max(0.05, s.y), Math.max(0.05, s.z)); g.translate(c.x, c.y, c.z); b.updateWorldMatrix(true, false); m.copy(b.matrixWorld); }
    return P.addStatic(g, m, { surface, id, chapter: 3 });
  }
}

/** UVs in metres from the dominant axis, the way the kits are laid out. */
export function boxUV(g, k = 0.5) { const q = g.index ? g.toNonIndexed() : g; q.computeVertexNormals(); const P = q.attributes.position, N = q.attributes.normal, uv = new Float32Array(P.count * 2); for (let i = 0; i < P.count; i++) { const x = Math.abs(N.getX(i)), y = Math.abs(N.getY(i)), z = Math.abs(N.getZ(i)); const [u, v] = y > x && y > z ? [P.getX(i), P.getZ(i)] : x > z ? [P.getZ(i), P.getY(i)] : [P.getX(i), P.getY(i)]; uv[i * 2] = u * k; uv[i * 2 + 1] = v * k; } q.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); return q; }
export const merge = (list) => { const L = list.map((g) => { const q = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(q.attributes)) if (!['position', 'normal', 'uv'].includes(k)) q.deleteAttribute(k); return q; }); return mergeGeometries(L); };
/** Thin iron between two points: bars, chains seen from afar, pull rods. */
export function rod(a, b, r = 0.03, seg = 6) { const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A), L = d.length(), g = new THREE.CylinderGeometry(r, r, L, seg, 1); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize())); g.translate((A.x + B.x) / 2, (A.y + B.y) / 2, (A.z + B.z) / 2); return g; }
/** A real chain: alternating links along a line that may sag. */
export function chain(a, b, { link = 0.16, r = 0.02, sag = 0 } = {}) {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), L = A.distanceTo(B) * (1 + sag * 0.5), n = Math.max(2, Math.round(L / (link * 0.78))), out = [], p = new THREE.Vector3(), q = new THREE.Vector3(), at = (u, o) => o.lerpVectors(A, B, u).setY(THREE.MathUtils.lerp(A.y, B.y, u) - sag * 4 * u * (1 - u)), Q = new THREE.Quaternion(), T = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0);
  const base = new THREE.TorusGeometry(link * 0.3, r, 5, 10).scale(0.8, 1.5, 1); for (let i = 0; i < n; i++) { at(i / n, p); at((i + 1) / n, q); const d = q.clone().sub(p).normalize(); Q.setFromUnitVectors(Y, d); T.setFromAxisAngle(Y, i % 2 * Math.PI / 2); const g = base.clone().applyQuaternion(T).applyQuaternion(Q); g.translate((p.x + q.x) / 2, (p.y + q.y) / 2, (p.z + q.z) / 2); out.push(g); } return merge(out);
}
