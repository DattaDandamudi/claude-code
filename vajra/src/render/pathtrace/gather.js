// What the rays of the photo path tracer can hit: a frozen, world-space copy of the scene around the camera.
//   ground      rings of triangles on the height field, half-metre cells next to the camera, mountains at the rim
//   kits        the very level of detail the instancer draws for this camera (so a surface never shadows itself with another version of itself), coarser ones behind the camera
//   the rest    every visible opaque mesh: characters with their skin and face in the present pose, instanced meshes, chapter set pieces
//   textures    each material's colour map blitted on the GPU into one layer of an array (the CPU copies of compressed maps are gone by now); alpha kept for leaves and hair
//   lamps       every burning flame and every other light, sorted into a grid of cells, each with a small table to pick from
// gather() is a generator that yields often. Nothing here keeps a reference to the live scene once it is done.
import * as THREE from 'three';
import { MAX_TRIS } from './bvh.js';

const GROUND = { dust: [0.38, 0.29, 0.19], mud: [0.24, 0.18, 0.12], gravel: [0.30, 0.27, 0.23], rock: [0.27, 0.24, 0.21], grass: [0.26, 0.23, 0.11], snow: [0.78, 0.82, 0.88], stone: [0.38, 0.20, 0.13] };
const LAMP_LIGHT = /slag|ember|ghee|wick/; // these glow because a lamp stands there: the lamp already lights the room
export const GRID = { x: 24, y: 8, z: 24, cell: 5, k: 12 };

const _m = new THREE.Matrix4(), _m2 = new THREE.Matrix4(), _v = new THREE.Vector3(), _s = new THREE.Sphere(), _f = new THREE.Frustum();
const half = THREE.DataUtils.toHalfFloat, hw = (a, b) => (half(a) | (half(b) << 16)) >>> 0;
const sn = (v) => Math.round(Math.max(-1, Math.min(1, v)) * 32767) & 0xffff;
const oct = (x, y, z) => { const s = Math.abs(x) + Math.abs(y) + Math.abs(z) || 1; let a = x / s, b = y / s; if (z < 0) { const t = a; a = (1 - Math.abs(b)) * (t < 0 ? -1 : 1); b = (1 - Math.abs(t)) * (b < 0 ? -1 : 1); } return (sn(a) | (sn(b) << 16)) >>> 0; };
/** Colour factor 0..1.5 in 20 bits, finer in the darks. */
const pack = (r, g, b) => { const q = (v, m) => Math.round(Math.sqrt(Math.min(1, Math.max(0, v) / 1.5)) * m); return ((q(r, 127) << 12) | (q(g, 127) << 19) | (q(b, 63) << 26)) >>> 0; };

class Soup {
  constructor(cap) { this.cap = Math.min(cap, MAX_TRIS); this.n = 0; this.size = 0; this.need(1 << 16); }
  need(k) { const want = Math.min(this.cap, this.n + k); if (want <= this.size) return; const s = Math.min(this.cap, Math.max(want, this.size * 2)), g = (T, w, a) => { const b = new T(s * w); if (a) b.set(a); return b; }; this.V = g(Float32Array, 9, this.V); this.N = g(Uint32Array, 3, this.N); this.A = g(Uint32Array, 4, this.A); this.size = s; }
}

/** One mesh into the soup. geo: {pos, nor|null (any scale), uv|null, idx|null, col|null, n}, M: 16 numbers, mat: our material record. */
function* addMesh(S, geo, M, mat, tint, start = 0, count = Infinity) {
  const { pos, nor, uv, idx, col } = geo, total = Math.min(idx ? idx.length : geo.n, start + count), a = M[0], b = M[1], c = M[2], d = M[4], e = M[5], f = M[6], g = M[8], h = M[9], i = M[10], x = M[12], y = M[13], z = M[14];
  const A = e * i - f * h, B = f * g - d * i, C = d * h - e * g, D = c * h - b * i, E = a * i - c * g, F = b * g - a * h, G = b * f - c * e, H = c * d - a * f, I = a * e - b * d, flip = a * A + d * D + g * G < 0, sg = flip ? -1 : 1; // cofactors: the normal matrix
  S.need(Math.ceil((total - start) / 3)); const P = new Float64Array(9), Q = new Float64Array(9), U = new Float64Array(6), tri = mat.tri, um = mat.uv, word = mat.index | (mat.cutout ? 2048 : 0), pr = mat.grime;
  for (let t = start; t + 2 < total; t += 3) {
    if (S.n >= S.cap) return false; let cr = tint[0], cg = tint[1], cb = tint[2], cav = 0;
    for (let j = 0; j < 3; j++) { const w = t + (flip && j ? 3 - j : j), v = idx ? idx[w] : w, X = pos[v * 3], Y = pos[v * 3 + 1], Z = pos[v * 3 + 2]; P[j * 3] = a * X + d * Y + g * Z + x; P[j * 3 + 1] = b * X + e * Y + h * Z + y; P[j * 3 + 2] = c * X + f * Y + i * Z + z;
      if (nor) { const k = v * geo.ns, u = nor[k], s = nor[k + 1], o = nor[k + 2]; Q[j * 3] = (A * u + D * s + G * o) * sg; Q[j * 3 + 1] = (B * u + E * s + H * o) * sg; Q[j * 3 + 2] = (C * u + F * s + I * o) * sg; }
      if (uv && !tri) { const p = uv[v * 2], q = uv[v * 2 + 1]; U[j * 2] = um ? um[0] * p + um[3] * q + um[6] : p; U[j * 2 + 1] = um ? um[1] * p + um[4] * q + um[7] : q; } if (col && pr) cav += col[v * 4 + 2]; }
    const ux = P[3] - P[0], uy = P[4] - P[1], uz = P[5] - P[2], vx = P[6] - P[0], vy = P[7] - P[1], vz = P[8] - P[2]; let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz); if (!(l > 1e-12)) continue; nx /= l; ny /= l; nz /= l;
    if (tri) { const ax = Math.abs(nx), ay = Math.abs(ny), az = Math.abs(nz); for (let j = 0; j < 3; j++) { const X = P[j * 3] * tri, Y = P[j * 3 + 1] * tri, Z = P[j * 3 + 2] * tri; if (ay >= ax && ay >= az) { U[j * 2] = X; U[j * 2 + 1] = Z; } else if (ax >= az) { U[j * 2] = Z; U[j * 2 + 1] = Y; } else { U[j * 2] = X; U[j * 2 + 1] = Y; } } }
    const n = S.n++, o = n * 9; for (let j = 0; j < 9; j++) S.V[o + j] = P[j];
    for (let j = 0; j < 3; j++) { let u = nx, v = ny, w = nz; if (nor) { const L = Math.hypot(Q[j * 3], Q[j * 3 + 1], Q[j * 3 + 2]) || 1, q = Q[j * 3] / L, r = Q[j * 3 + 1] / L, s = Q[j * 3 + 2] / L; if (q * nx + r * ny + s * nz > 0.2) { u = q; v = r; w = s; } } S.N[n * 3 + j] = oct(u, v, w); }
    if (pr) { const k = 1 - cav / 765 * pr; cr *= k; cg *= k; cb *= k; } S.A[n * 4] = (word | pack(cr, cg, cb)) >>> 0;
    if (uv || tri) { const fu = Math.floor(Math.min(U[0], U[2], U[4])), fv = Math.floor(Math.min(U[1], U[3], U[5])); for (let j = 0; j < 3; j++) S.A[n * 4 + 1 + j] = hw(U[j * 2] - fu, U[j * 2 + 1] - fv); } else S.A[n * 4 + 1] = S.A[n * 4 + 2] = S.A[n * 4 + 3] = 0;
    if ((n & 4095) === 0) yield;
  }
  return true;
}

/** Plain arrays from a BufferGeometry, whatever its component types. Skinned and morphed meshes come out in the present pose (object space). */
function plain(o) {
  const g = o.geometry, P = g.attributes.position, T = g.attributes.uv, N = g.attributes.normal, n = P.count, posed = o.isSkinnedMesh || (o.morphTargetInfluences?.some((k) => k > 1e-3) && g.morphAttributes.position);
  const pos = new Float32Array(n * 3), uv = T ? new Float32Array(n * 2) : null, idx = g.index ? g.index.array : null; let nor = null;
  if (posed) { for (let i = 0; i < n; i++) { o.getVertexPosition(i, _v); pos[i * 3] = _v.x; pos[i * 3 + 1] = _v.y; pos[i * 3 + 2] = _v.z; } } else for (let i = 0; i < n; i++) { pos[i * 3] = P.getX(i); pos[i * 3 + 1] = P.getY(i); pos[i * 3 + 2] = P.getZ(i); }
  if (T) for (let i = 0; i < n; i++) { uv[i * 2] = T.getX(i); uv[i * 2 + 1] = T.getY(i); }
  if (!posed && N) { nor = new Float32Array(n * 3); for (let i = 0; i < n; i++) { nor[i * 3] = N.getX(i); nor[i * 3 + 1] = N.getY(i); nor[i * 3 + 2] = N.getZ(i); } }
  else if (posed && idx) { nor = new Float32Array(n * 3); for (let t = 0; t + 2 < idx.length; t += 3) { const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3, ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2], vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2], x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx; for (const k of [a, b, c]) { nor[k] += x; nor[k + 1] += y; nor[k + 2] += z; } } }
  return { pos, nor, ns: 3, uv, idx, col: null, n };
}

/** Everything a hit needs to know about a surface, and the list of textures to copy. */
class Materials {
  constructor(G, rt) { this.G = G; this.rt = rt; this.list = []; this.map = new Map(); this.layers = []; this.layerOf = new Map(); }
  layer(tex, kind) { if (!tex?.isTexture) return -1; const k = tex.uuid + kind; let i = this.layerOf.get(k); if (i === undefined) { i = this.layers.length; this.layers.push({ tex, kind }); this.layerOf.set(k, i); } return i; }
  get(m, o) {
    let r = this.map.get(m); if (r) return r; const u = m?.userData || {}, vj = u.vj || {}, name = (u.name || m?.name || '').replace(/^M_/, ''), arr = (c, d) => (c?.isColor ? [c.r, c.g, c.b] : Array.isArray(c) ? c.slice(0, 3) : d);
    let avg = null; try { avg = this.rt?.material?.(o || { userData: {} }, m) || null; } catch { /* no ray-tracing scene */ }
    const map = m?.map || null; if (map?.matrixAutoUpdate) map.updateMatrix(); const e = map?.matrix.elements, id = !e || (e[0] === 1 && e[4] === 1 && !e[1] && !e[3] && !e[6] && !e[7]);
    const surface = vj.surface || u.surfaceType || '', em = arr(m?.emissive, [0, 0, 0]).map((v) => v * (m.emissiveIntensity ?? 1) * (vj.emissiveScale ?? 1)), basic = m?.isMeshBasicMaterial; if (basic) { const c = arr(m.color, [1, 1, 1]); em[0] = c[0]; em[1] = c[1]; em[2] = c[2]; }
    r = { index: this.list.length, name, cutout: !!(m?.alphaTest > 0 && map), alphaTest: m?.alphaTest || 0, tri: vj.triplanar ? (vj.triplanar === true ? 0.5 : +vj.triplanar) : 0, uv: id ? null : e.slice(), grime: vj.kit || name ? 0.45 : 0,
      color: map ? arr(m.color, [1, 1, 1]) : basic ? [0, 0, 0] : avg?.c || arr(m?.color, [0.4, 0.35, 0.3]), rough: avg?.rough ?? m?.roughness ?? 0.8, metal: avg?.metal ?? m?.metalness ?? 0, em, layer: -1, emLayer: -1, type: surface === 'skin' ? 1 : surface === 'foliage' || /leaf|grass|fern|shrub|flower|sapling/.test(name) ? 2 : 0, lamp: LAMP_LIGHT.test(name) ? 1 : 0 };
    if (this.list.length >= 2046) r.index = 0; else { r.layer = this.layer(map, 'col'); if (em[0] + em[1] + em[2] > 1e-4) r.emLayer = this.layer(m.emissiveMap, 'col'); this.list.push(r); } this.map.set(m, r); return r;
  }
  flat(name, color, rough) { const r = { index: this.list.length, name, cutout: false, alphaTest: 0, tri: 0, uv: null, grime: 0, color, rough, metal: 0, em: [0, 0, 0], layer: -1, emLayer: -1, type: 0, lamp: 0 }; this.list.push(r); return r; }
  /** 4 texels each: colour, roughness | emission, metalness | layer, alpha test, type, emission layer | lamp, 0, 0, 0 */
  table() { const W = 256, h = Math.max(1, Math.ceil(this.list.length * 4 / W)), d = new Float32Array(W * h * 4); this.list.forEach((m, i) => d.set([...m.color, Math.max(0.05, m.rough), ...m.em, m.metal, m.layer, m.alphaTest, m.type, m.emLayer, m.lamp, 0, 0, 0], i * 16)); const t = new THREE.DataTexture(d, W, h, THREE.RGBAFormat, THREE.FloatType); t.internalFormat = 'RGBA32F'; t.minFilter = t.magFilter = THREE.NearestFilter; t.needsUpdate = true; return t; }
}

function* ground(S, T, mats, cx, cz) {
  const rings = [[0.5, 30], [2, 124], [8, 496], [64, 4032]], mat = mats.flat('ground', [1, 1, 1], 0.92), V = S; let inner = 0, x0 = 0, z0 = 0;
  const put = (ax, ay, az, bx, by, bz, qx, qy, qz, c) => { if (V.n >= V.cap) return; const n = V.n++; V.V.set([ax, ay, az, bx, by, bz, qx, qy, qz], n * 9); const ux = bx - ax, uy = by - ay, uz = bz - az, vx = qx - ax, vy = qy - ay, vz = qz - az, x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx, l = Math.hypot(x, y, z) || 1, N = oct(x / l, y / l, z / l); V.N[n * 3] = V.N[n * 3 + 1] = V.N[n * 3 + 2] = N; V.A[n * 4] = (mat.index | pack(c[0], c[1], c[2])) >>> 0; V.A[n * 4 + 1] = V.A[n * 4 + 2] = V.A[n * 4 + 3] = 0; };
  for (const [cell, R] of rings) {
    const gx = Math.round(cx / cell) * cell - R, gz = Math.round(cz / cell) * cell - R, n = Math.round(2 * R / cell); S.need(n * n * 2); const H = new Float32Array((n + 1) * (n + 1));
    const ix0 = x0 - inner + cell * 1.01, ix1 = x0 + inner - cell * 1.01, iz0 = z0 - inner + cell * 1.01, iz1 = z0 + inner - cell * 1.01; // one cell of overlap under the finer ring, a little lower, so no light leaks through the seam
    for (let j = 0; j <= n; j++) { for (let i = 0; i <= n; i++) { const x = gx + i * cell, z = gz + j * cell; H[j * (n + 1) + i] = T.heightAt(x, z) - (inner && x > x0 - inner - 0.01 && x < x0 + inner + 0.01 && z > z0 - inner - 0.01 && z < z0 + inner + 0.01 ? cell * 0.12 : 0); } if ((j & 7) === 0) yield; }
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) { const x = gx + i * cell, z = gz + j * cell, mx = x + cell / 2, mz = z + cell / 2; if (inner && x > ix0 - cell && x + cell < ix1 + cell && z > iz0 - cell && z + cell < iz1 + cell) continue; if (T.holeAt?.(mx, mz)) continue; const k = j * (n + 1) + i, a = H[k], b = H[k + 1], c = H[k + n + 1], d = H[k + n + 2]; const col = GROUND[T.surfaceAt?.(mx, mz) || 'dust'] || GROUND.dust;
        put(x, a, z, x + cell, d, z + cell, x + cell, b, z, col); put(x, a, z, x, c, z + cell, x + cell, d, z + cell, col); } // the same diagonal as the game's mesh
      if ((j & 7) === 0) yield; }
    inner = R; x0 = gx + R; z0 = gz + R;
  }
}

/** How much of the near picture a ball of radius r can keep the sun or moon from: 0 for things not between the two, up to 1. Rocks and roofs behind the camera throw the largest shadows. */
function shades(G, cam) {
  const d = G.render.env?.sun?.dir, l = Array.isArray(d) ? d : d ? [d.x, d.y, d.z] : null, e = cam.matrixWorld.elements; if (!l) return () => 0; const n = Math.hypot(...l) || 1, [X, Y, Z] = l.map((v) => v / n);
  return (x, y, z, r) => { let best = 0; for (const a of [1, 4, 10, 25]) { const dx = x - e[12] + e[8] * a, dy = y - e[13] + e[9] * a, dz = z - e[14] + e[10] * a, t = dx * X + dy * Y + dz * Z; if (t < -r || t > 300) continue; const q = Math.sqrt(Math.max(0, dx * dx + dy * dy + dz * dz - t * t)), w = a * 0.6 + 1; if (q < r + w) best = Math.max(best, Math.min(1, r / w)); } return best; };
}

/** kits: the level the camera draws for everything that looks large; what is small on the picture gives way first, a level at a time and then altogether, until the total fits. */
function choose(I, cam, budget, shade) {
  const L = [], e = cam.matrixWorld.elements, cx = e[12], cy = e[13], cz = e[14]; _f.setFromProjectionMatrix(_m.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
  for (const C of I.chapters.values()) { if (C.group?.visible === false) continue;
    for (let i = 0; i < C.n; i++) { const h = C.list[i]; if (!h || h.removed || h.visible === false || (C.vis && !C.vis[i])) continue; const x = C.x[i], y = C.y[i], z = C.z[i], r = C.r[i], far = Math.hypot(x - cx, y - cy, z - cz), d = Math.max(0.3, far - r * 0.7), w = r / d; if (d > 420 || w < 0.003) continue;
      const nl = C.lods[i], seen = _f.intersectsSphere(_s.set(_v.set(x, y, z), r)), l = seen && C.lod[i] !== 255 ? C.lod[i] : d < 4 ? 0 : d < 14 ? 1 : 2; L.push({ h, l: Math.min(nl - 1, l), nl, w: seen ? w * 3 : Math.max(d < 12 ? w : w * 0.4, 0.5 * shade(x, y, z, r)), tr: h.piece.lods.map((q) => q.tris) }); } }
  const level = (q, s) => { const k = q.w / s; return k > 0.16 ? q.l : k > 0.06 ? Math.min(q.nl - 1, q.l + 1) : k > 0.018 ? q.nl - 1 : -1; }, sum = (s) => { let t = 0; for (const q of L) { const l = level(q, s); if (l >= 0) t += q.tr[l]; } return t; };
  let s = 0.15, total = sum(s); while (total > budget && s < 200) { s *= 1.12; total = sum(s); } let drop = 0; for (const q of L) { q.l = level(q, s); if (q.l < 0) drop++; } return { L: L.filter((q) => q.l >= 0).sort((a, b) => b.w - a.w), total, dropped: drop, coarse: +s.toFixed(2) };
}

/** opts: {budget, hide: Set of objects left out}. Returns { soup, mats, lights, grid, stats }. */
export function* gather(G, cam, { budget = 900000, hide = null, spans = null } = {}, progress = () => {}) {
  const p = G.render, W = G.world, e = cam.matrixWorld.elements, c = [e[12], e[13], e[14]], rt = p.get?.('rtscene'), mats = new Materials(G, rt), S = new Soup(budget + 400000), ONE = [1, 1, 1], stats = {}; mats.flat('none', [0.35, 0.3, 0.25], 0.9);
  // the living first: they matter most and must never be cut by the budget
  const skip = new Set([W?.kits?.group, W?.terrain?.group, W?.terrain?.mesh, W?.terrain?.farMesh].filter(Boolean)), meshes = [];
  const walk = (o) => { if (!o.visible || skip.has(o) || hide?.has(o)) return; if (o.isMesh && (o.layers.mask & 1) && !o.userData.noPT && !o.isBatchedMesh && !(o.geometry?.isInstancedBufferGeometry && !o.isInstancedMesh)) { const m = Array.isArray(o.material) ? o.material[0] : o.material; if (m && !m.transparent && m.colorWrite !== false && (m.isMeshStandardMaterial || m.isMeshBasicMaterial) && !/^grass/.test(o.name)) meshes.push(o); } for (const k of o.children) walk(k); }; walk(G.scene);
  // what matters first: people and things that look large, then the rest until this share of the budget is used. Neighbouring chapters may already stand around, out of sight
  _f.setFromProjectionMatrix(_m.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)); const rank = [], shade = shades(G, cam), share = budget * 0.4; let used = 0, cut = 0;
  for (const o of meshes) { const g = o.geometry; if (!g?.attributes?.position) continue; if (o.isInstancedMesh) { rank.push([o, 0.5, 0]); continue; } if (!g.boundingSphere) g.computeBoundingSphere(); _s.copy(g.boundingSphere).applyMatrix4(o.matrixWorld); const d = Math.max(0.3, Math.hypot(_s.center.x - c[0], _s.center.y - c[1], _s.center.z - c[2]) - _s.radius * 0.7), seen = _f.intersectsSphere(_s), dark = shade(_s.center.x, _s.center.y, _s.center.z, _s.radius), w = Math.max(_s.radius / d, dark * 1.2); if (d > 20 && w < (seen ? 0.005 : 0.03)) continue; rank.push([o, (o.isSkinnedMesh && d < 40 ? 100 : 1) * (seen ? w * 4 : w), (g.index ? g.index.count : g.attributes.position.count) / 3]); }
  rank.sort((a, b) => b[1] - a[1]);
  for (const [o, w, tris] of rank) {
    if (w < 50 && used + tris > (w > 1 ? share : share * 0.55)) { cut++; continue; } used += tris; if (spans) spans.push([S.n, o.name || o.parent?.name, 0, 1]); const geo = plain(o), M = o.matrixWorld.elements, n0 = S.n, br = o.isInstancedMesh ? (o.geometry.boundingSphere || (o.geometry.computeBoundingSphere(), o.geometry.boundingSphere)).radius : 0; yield;
    const parts = Array.isArray(o.material) && o.geometry.groups.length ? o.geometry.groups.map((g) => [o.material[g.materialIndex], g.start, g.count]) : [[Array.isArray(o.material) ? o.material[0] : o.material, 0, Infinity]];
    for (const [m, s, k] of parts) { if (!m) continue; const r = mats.get(m, o); if (o.isInstancedMesh) for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, _m2); const I = _m2.premultiply(o.matrixWorld).elements.slice(); const d = Math.hypot(I[12] - c[0], I[13] - c[1], I[14] - c[2]); if (d > 120 || br * Math.hypot(I[0], I[1], I[2]) / d < 0.006 || S.n - n0 > budget * 0.12) continue; yield* addMesh(S, geo, I, r, ONE, s, k); } else yield* addMesh(S, geo, M, r, ONE, s, k); }
    if (S.n - n0 > 8000) (stats.big ||= []).push(`${o.name || o.parent?.name}:${S.n - n0}`);
  }
  stats.meshes = S.n; stats.cut = cut; progress(0.15);
  if (W?.terrain?.heightAt) yield* ground(S, W.terrain, mats, c[0], c[2]); stats.ground = S.n - stats.meshes; progress(0.3);
  const I = W?.kits; if (I?.chapters) {
    const { L, total, dropped, coarse } = choose(I, cam, Math.max(60000, budget - S.n), shade); stats.kits = total; stats.dropped = dropped; stats.coarse = coarse; let k = 0; const own = new Map();
    for (const q of L) { const t = q.h.opts?.tint, tint = Array.isArray(t) ? t : t !== undefined && t !== null ? new THREE.Color(t).toArray() : ONE;
      if (spans) spans.push([S.n, q.h.id, q.l, q.nl]);
      for (const part of q.h.piece.lods[q.l].parts) { let b = part.baked || own.get(part); if (!b) { b = I.source?.(part, q.h.piece); if (!b) continue; own.set(part, b); yield; } /* the instancer lets go of its copies after a chapter is built: bake again, for as long as this takes */ yield* addMesh(S, { ...b, ns: 4 }, q.h.matrix.elements, mats.get(I._mats?.get(part.material) || part.material), tint); } if ((++k & 31) === 0) { progress(0.3 + 0.7 * k / L.length); yield; } }
  }
  const lights = lamps(G, cam); stats.tris = S.n; stats.mats = mats.list.length; stats.layers = mats.layers.length; stats.lights = lights.n; progress(1);
  return { soup: S, mats, lights, stats };
}

/** Lights and the grid. Light: 4 texels  pos, radius | colour (candela), source radius | spot direction, cos outer | cos inner, kind, 0, 0. Cell: k entries of (light index, running share). */
function lamps(G, cam) {
  const L = [], W = G.world?.lights, mine = new Set([...(W?.real || []), ...(W?.spots || [])]); const add = (pos, radius, col, src, dir, co = -2, ci = -1) => { const I = Math.max(col[0], col[1], col[2]); if (I > 1e-4 && radius > 0.05) L.push({ pos, radius, col, src: Math.max(0.01, src), dir: dir || [0, 0, 0], co, ci, I }); };
  for (const l of W?.list || []) { if (l.removed || l.k <= 0 || W.hidden?.has(l.chapter)) continue; const k = l.intensity * l.k * (l.f ?? 1), d = l.type === 'spot' && l.dir; add([l.pos.x, l.pos.y + (l.lift || 0), l.pos.z], l.radius, l.color.map((v) => v * k), l.source || 0.05, d ? [d.x, d.y, d.z] : null, d ? Math.cos(l.angle) : -2, d ? Math.max(Math.cos(l.angle) + 1e-3, Math.cos(l.angle * (1 - l.penumbra))) : -1); }
  G.scene.traverseVisible((o) => { if (!(o.isPointLight || o.isSpotLight) || mine.has(o) || !(o.intensity > 0)) return; _v.setFromMatrixPosition(o.matrixWorld); let d = null, co = -2, ci = -1; if (o.isSpotLight) { o.target.updateWorldMatrix(true, false); const t = new THREE.Vector3().setFromMatrixPosition(o.target.matrixWorld).sub(_v).normalize(); d = [t.x, t.y, t.z]; co = Math.cos(o.angle); ci = Math.max(co + 1e-3, Math.cos(o.angle * (1 - o.penumbra))); } add([_v.x, _v.y, _v.z], o.distance || 30, [o.color.r * o.intensity, o.color.g * o.intensity, o.color.b * o.intensity], o.userData.sourceRadius || 0.06, d, co, ci); });
  const g = GRID, e = cam.matrixWorld.elements, f = [-e[8], -e[9], -e[10]], org = [0, 1, 2].map((j) => Math.floor((e[12 + j] + f[j] * [26, 6, 26][j]) / g.cell - [g.x, g.y, g.z][j] / 2) * g.cell), W4 = 256, h = Math.max(1, Math.ceil(L.length * 4 / W4)), d = new Float32Array(W4 * h * 4);
  L.forEach((l, i) => d.set([...l.pos, l.radius, ...l.col, l.src, ...l.dir, l.co, l.ci, 0, 0, 0], i * 16));
  const cells = new Float32Array(g.x * g.k * g.y * g.z * 2).fill(-1), hd = g.cell * 0.866, best = [];
  for (let y = 0; y < g.y; y++) for (let z = 0; z < g.z; z++) for (let x = 0; x < g.x; x++) { const q = [org[0] + (x + 0.5) * g.cell, org[1] + (y + 0.5) * g.cell, org[2] + (z + 0.5) * g.cell]; best.length = 0;
    for (let i = 0; i < L.length; i++) { const l = L[i], r = Math.hypot(l.pos[0] - q[0], l.pos[1] - q[1], l.pos[2] - q[2]); if (r - hd > l.radius) continue; const m = Math.max(r - hd * 0.5, 0.8), t = Math.min(1, (m / l.radius) ** 2), w = l.I * (1 - t * t) ** 2 / (m * m); if (w > 1e-5) best.push([w, i]); }
    best.sort((a, b) => b[0] - a[0]); const n = Math.min(g.k, best.length); let sum = 0, acc = 0; for (let i = 0; i < n; i++) sum += best[i][0]; for (let i = 0; i < n; i++) { const o = ((y * g.z + z) * g.x * g.k + x * g.k + i) * 2; acc += best[i][0] / sum; cells[o] = best[i][1]; cells[o + 1] = i === n - 1 ? 1 : acc; } }
  const mk = (a, w, hh, fmt, int) => { const t = new THREE.DataTexture(a, w, hh, fmt, THREE.FloatType); t.internalFormat = int; t.minFilter = t.magFilter = THREE.NearestFilter; t.needsUpdate = true; return t; };
  return { n: L.length, table: mk(d, W4, h, THREE.RGBAFormat, 'RGBA32F'), cells: mk(cells, g.x * g.k, g.y * g.z, THREE.RGFormat, 'RG32F'), org };
}
