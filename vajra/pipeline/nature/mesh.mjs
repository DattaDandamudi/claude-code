// Plain mesh tools. A mesh is {pos:Float32Array, nrm, uv, idx:Uint32Array, col?:Float32Array(4)} in metres, Y up.
import { core, ext, mo, THREE, bvhLib, S } from './deps.mjs'; import path from 'node:path';
const io = new core.NodeIO().registerExtensions(ext.ALL_EXTENSIONS);
const cache = new Map();
/** Every primitive of a Poly Haven glTF with its node transform applied, keyed `node|material`. */
export async function load(name) {
  if (cache.has(name)) return cache.get(name);
  const { NodeIO } = core; const fs = await import('node:fs'); const dir = path.join(S, 'src', name), j = JSON.parse(fs.readFileSync(path.join(dir, name + '.gltf')));
  const buf = j.buffers.map((b) => { const f = fs.readFileSync(path.join(dir, b.uri)); return f.buffer.slice(f.byteOffset, f.byteOffset + f.byteLength); });
  const T = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array }, N = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };
  const acc = (i) => { const a = j.accessors[i], v = j.bufferViews[a.bufferView], n = N[a.type], A = T[a.componentType], out = new A(a.count * n), off = (v.byteOffset || 0) + (a.byteOffset || 0), st = v.byteStride || n * A.BYTES_PER_ELEMENT;
    if (st === n * A.BYTES_PER_ELEMENT) out.set(new A(buf[v.buffer], off, a.count * n)); else for (let k = 0; k < a.count; k++) out.set(new A(buf[v.buffer], off + k * st, n), k * n); return out; };
  const out = {}; for (const nd of j.nodes) { if (nd.mesh === undefined) continue; const m = new THREE.Matrix4().compose(new THREE.Vector3(...(nd.translation || [0, 0, 0])), new THREE.Quaternion(...(nd.rotation || [0, 0, 0, 1])), new THREE.Vector3(...(nd.scale || [1, 1, 1])));
    for (const p of j.meshes[nd.mesh].primitives) out[`${nd.name}|${j.materials[p.material].name}`] = xform({ pos: acc(p.attributes.POSITION), nrm: acc(p.attributes.NORMAL), uv: acc(p.attributes.TEXCOORD_0), idx: Uint32Array.from(acc(p.indices)) }, m); }
  cache.set(name, out); return out;
}
export const clone = (m) => ({ pos: m.pos.slice(), nrm: m.nrm.slice(), uv: m.uv.slice(), idx: m.idx.slice(), col: m.col?.slice() });
export const tris = (m) => m.idx.length / 3; export const verts = (m) => m.pos.length / 3;
export function xform(m, M) {
  const v = new THREE.Vector3(), N = new THREE.Matrix3().getNormalMatrix(M), p = m.pos.slice(), n = m.nrm.slice(), flip = M.determinant() < 0; for (let i = 0; i < p.length; i += 3) { v.set(p[i], p[i + 1], p[i + 2]).applyMatrix4(M).toArray(p, i); v.set(n[i], n[i + 1], n[i + 2]).applyMatrix3(N).normalize().toArray(n, i); }
  const idx = m.idx.slice(); if (flip) for (let i = 0; i < idx.length; i += 3) { const t = idx[i]; idx[i] = idx[i + 1]; idx[i + 1] = t; } return { pos: p, nrm: n, uv: m.uv.slice(), idx, col: m.col?.slice() };
}
export const trs = (t = [0, 0, 0], r = [0, 0, 0], s = 1) => new THREE.Matrix4().compose(new THREE.Vector3(...t), new THREE.Quaternion().setFromEuler(new THREE.Euler(r[0], r[1], r[2], 'YXZ')), Array.isArray(s) ? new THREE.Vector3(...s) : new THREE.Vector3(s, s, s));
export function merge(list) {
  let nv = 0, ni = 0; for (const m of list) { nv += verts(m); ni += m.idx.length; } const o = { pos: new Float32Array(nv * 3), nrm: new Float32Array(nv * 3), uv: new Float32Array(nv * 2), idx: new Uint32Array(ni) }; if (list.some((m) => m.col)) o.col = new Float32Array(nv * 4).fill(1);
  let v = 0, i = 0; for (const m of list) { o.pos.set(m.pos, v * 3); o.nrm.set(m.nrm, v * 3); o.uv.set(m.uv, v * 2); if (m.col) o.col.set(m.col, v * 4); for (let k = 0; k < m.idx.length; k++) o.idx[i + k] = m.idx[k] + v; v += verts(m); i += m.idx.length; } return o;
}
export function box(m) { const a = [1e9, 1e9, 1e9], b = [-1e9, -1e9, -1e9]; for (let i = 0; i < m.pos.length; i++) { const k = i % 3; if (m.pos[i] < a[k]) a[k] = m.pos[i]; if (m.pos[i] > b[k]) b[k] = m.pos[i]; } return { min: a, max: b, size: b.map((x, i) => x - a[i]) }; }
/** Drop unused vertices. */
export function compact(m) { const map = new Int32Array(verts(m)).fill(-1); let n = 0; const idx = new Uint32Array(m.idx.length); for (let i = 0; i < idx.length; i++) { const v = m.idx[i]; if (map[v] < 0) map[v] = n++; idx[i] = map[v]; }
  const g = (a, s) => { if (!a) return; const o = new Float32Array(n * s); for (let v = 0; v < map.length; v++) if (map[v] >= 0) for (let k = 0; k < s; k++) o[map[v] * s + k] = a[v * s + k]; return o; }; return { pos: g(m.pos, 3), nrm: g(m.nrm, 3), uv: g(m.uv, 2), col: g(m.col, 4), idx }; }
/** Vertex -> id of its position. eps in metres. */
export function weldIds(m, eps = 1e-5) { const H = new Map(), id = new Uint32Array(verts(m)); let n = 0; for (let i = 0; i < id.length; i++) { const k = `${Math.round(m.pos[i * 3] / eps)},${Math.round(m.pos[i * 3 + 1] / eps)},${Math.round(m.pos[i * 3 + 2] / eps)}`; let q = H.get(k); if (q === undefined) H.set(k, (q = n++)); id[i] = q; } id.count = n; return id; }
/** Merge vertices identical in position and uv (scan exports split them by normal). */
export function weldFull(m) { const H = new Map(), map = new Uint32Array(verts(m)), keep = []; for (let i = 0; i < map.length; i++) { const k = `${Math.round(m.pos[i * 3] * 1e5)},${Math.round(m.pos[i * 3 + 1] * 1e5)},${Math.round(m.pos[i * 3 + 2] * 1e5)},${Math.round(m.uv[i * 2] * 16384)},${Math.round(m.uv[i * 2 + 1] * 16384)}`; let q = H.get(k); if (q === undefined) { q = keep.length; H.set(k, q); keep.push(i); } map[i] = q; }
  const g = (a, s) => { if (!a) return; const o = new Float32Array(keep.length * s); keep.forEach((v, n) => { for (let k = 0; k < s; k++) o[n * s + k] = a[v * s + k]; }); return o; }; const idx = []; for (let i = 0; i < m.idx.length; i += 3) { const a = map[m.idx[i]], b = map[m.idx[i + 1]], c = map[m.idx[i + 2]]; if (a !== b && b !== c && a !== c) idx.push(a, b, c); }
  return { pos: g(m.pos, 3), nrm: g(m.nrm, 3), uv: g(m.uv, 2), col: g(m.col, 4), idx: Uint32Array.from(idx) }; }
/** Angle-weighted smooth normals across uv seams. Faces meeting at more than `crease` degrees keep an edge. */
export function smoothNormals(m) {
  const id = weldIds(m), N = new Float64Array(id.count * 3), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), e = new THREE.Vector3(), f = new THREE.Vector3(), n = new THREE.Vector3(); const P = [a, b, c];
  for (let i = 0; i < m.idx.length; i += 3) { for (let k = 0; k < 3; k++) P[k].fromArray(m.pos, m.idx[i + k] * 3); n.crossVectors(e.subVectors(b, a), f.subVectors(c, a)); if (n.lengthSq() < 1e-20) continue; n.normalize();
    for (let k = 0; k < 3; k++) { e.subVectors(P[(k + 1) % 3], P[k]).normalize(); f.subVectors(P[(k + 2) % 3], P[k]).normalize(); const w = Math.acos(Math.max(-1, Math.min(1, e.dot(f)))), q = id[m.idx[i + k]] * 3; N[q] += n.x * w; N[q + 1] += n.y * w; N[q + 2] += n.z * w; } }
  const o = new Float32Array(m.pos.length); for (let i = 0; i < id.length; i++) { const q = id[i] * 3; n.set(N[q], N[q + 1], N[q + 2]); if (n.lengthSq() < 1e-12) n.set(m.nrm[i * 3], m.nrm[i * 3 + 1], m.nrm[i * 3 + 2]); n.normalize().toArray(o, i * 3); } m.nrm = o; return m;
}
/** Meshopt simplification that respects uv seams. uvW: how strongly uv error counts, per metre of model size. */
export function simplify(m, target, { uvW = 0.6, nW = 0.25, err = 1, flags = [], colW = 0 } = {}) {
  if (tris(m) <= target) return clone(m); const n = verts(m), S = 5 + (m.col ? 1 : 0), A = new Float32Array(n * S), ext = mo.MeshoptSimplifier.getScale(m.pos, 3);
  for (let i = 0; i < n; i++) { A.set(m.nrm.subarray(i * 3, i * 3 + 3), i * S); A[i * S + 3] = m.uv[i * 2]; A[i * S + 4] = m.uv[i * 2 + 1]; if (m.col) A[i * S + 5] = m.col[i * 4 + 3]; }
  const w = [nW, nW, nW, uvW, uvW]; if (m.col) w.push(colW); const [idx] = mo.MeshoptSimplifier.simplifyWithAttributes(m.idx, m.pos, 3, A, S, w, null, Math.floor(target) * 3, err, flags); return compact({ ...m, idx: Uint32Array.from(idx) });
}
/** Position-only simplification for colliders. */
export function shell(m, target) { const id = weldIds(m, 1e-4), p = new Float32Array(id.count * 3); for (let i = 0; i < id.length; i++) p.set(m.pos.subarray(i * 3, i * 3 + 3), id[i] * 3); const t = []; for (let i = 0; i < m.idx.length; i += 3) { const a = id[m.idx[i]], b = id[m.idx[i + 1]], c = id[m.idx[i + 2]]; if (a !== b && b !== c && a !== c) t.push(a, b, c); }
  const [idx] = mo.MeshoptSimplifier.simplify(Uint32Array.from(t), p, 3, target * 3, 1, ['Prune']); const o = compact({ pos: p, nrm: p, uv: new Float32Array(p.length / 3 * 2), idx: Uint32Array.from(idx) }); return { pos: o.pos, idx: o.idx }; }
/** Connected pieces, as arrays of triangle numbers. */
export function components(m, eps = 1e-5) { const id = weldIds(m, eps), P = new Uint32Array(id.count).map((_, i) => i), f = (x) => { while (P[x] !== x) { P[x] = P[P[x]]; x = P[x]; } return x; }; for (let i = 0; i < m.idx.length; i += 3) { const a = f(id[m.idx[i]]), b = f(id[m.idx[i + 1]]); P[a] = b; P[f(id[m.idx[i + 2]])] = f(b); }
  const G = new Map(); for (let t = 0; t < m.idx.length / 3; t++) { const r = f(id[m.idx[t * 3]]); let g = G.get(r); if (!g) G.set(r, (g = [])); g.push(t); } return [...G.values()]; }
export function subset(m, T) { const idx = new Uint32Array(T.length * 3); T.forEach((t, i) => { idx[i * 3] = m.idx[t * 3]; idx[i * 3 + 1] = m.idx[t * 3 + 1]; idx[i * 3 + 2] = m.idx[t * 3 + 2]; }); if (T.length * 40 > verts(m)) return compact({ ...m, idx });
  const map = new Map(), keep = []; for (let i = 0; i < idx.length; i++) { let q = map.get(idx[i]); if (q === undefined) { map.set(idx[i], (q = keep.length)); keep.push(idx[i]); } idx[i] = q; } const g = (a, s) => { if (!a) return; const o = new Float32Array(keep.length * s); keep.forEach((v, n) => { for (let k = 0; k < s; k++) o[n * s + k] = a[v * s + k]; }); return o; }; return { pos: g(m.pos, 3), nrm: g(m.nrm, 3), uv: g(m.uv, 2), col: g(m.col, 4), idx }; }
export const rng = (s = 1) => () => { s |= 0; s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
/** Keep a fraction of the leaves or blades and enlarge the survivors so the mass stays. target: triangles. grow: exponent of the compensation. */
export function thin(m, target, { seed = 1, grow = 0.5, max = 2.2, axis = 'uniform' } = {}) {
  if (tris(m) <= target) return clone(m); const C = components(m), R = rng(seed), order = C.map((c, i) => [R(), i]).sort((a, b) => a[0] - b[0]), out = []; let n = 0; const k = target / tris(m), f = Math.min(max, Math.pow(1 / k, grow));
  for (const [, i] of order) { if (n + C[i].length > target * 1.02) continue; n += C[i].length; const q = subset(m, C[i]); widen(q, f, axis); out.push(q); if (n >= target) break; } return merge(out);
}
/** Scale a leaf about its root (its vertex nearest the plant) or a blade across its length. */
export function widen(q, f, axis) {
  const n = verts(q), c = [0, 0, 0]; for (let i = 0; i < n * 3; i++) c[i % 3] += q.pos[i] / n;
  if (axis === 'uniform') { let r = 0, b = 1e9; for (let i = 0; i < n; i++) { const d = Math.hypot(q.pos[i * 3], q.pos[i * 3 + 2]) + q.pos[i * 3 + 1]; if (d < b) { b = d; r = i; } } const p = [q.pos[r * 3], q.pos[r * 3 + 1], q.pos[r * 3 + 2]]; for (let i = 0; i < n * 3; i++) q.pos[i] = p[i % 3] + (q.pos[i] - p[i % 3]) * f; return; }
  const D = new THREE.Matrix3(), a = new THREE.Vector3(0, 1, 0), v = new THREE.Vector3(); let xx = 0, xy = 0, xz = 0, yy = 0, yz = 0, zz = 0; for (let i = 0; i < n; i++) { const x = q.pos[i * 3] - c[0], y = q.pos[i * 3 + 1] - c[1], z = q.pos[i * 3 + 2] - c[2]; xx += x * x; xy += x * y; xz += x * z; yy += y * y; yz += y * z; zz += z * z; } D.set(xx, xy, xz, xy, yy, yz, xz, yz, zz); for (let k = 0; k < 24; k++) { a.applyMatrix3(D); if (a.lengthSq() < 1e-30) return; a.normalize(); }
  // local centre line: move each vertex away from the line through its row's middle, sideways only
  const bin = new Map(), key = (t) => Math.round(t * 400); const T = []; for (let i = 0; i < n; i++) { v.fromArray(q.pos, i * 3); T[i] = v.dot(a); } const ord = [...T.keys()].sort((x, y) => T[x] - T[y]); void bin; void key;
  const P = q.pos.slice(), r = Math.max(2, Math.ceil(n * 0.12)); ord.forEach((i, o) => { let mx = 0, my = 0, mz = 0, w = 0; for (let k = Math.max(0, o - r); k <= Math.min(n - 1, o + r); k++) { const j = ord[k], u = 1; mx += P[j * 3] * u; my += P[j * 3 + 1] * u; mz += P[j * 3 + 2] * u; w += u; } v.set(P[i * 3] - mx / w, P[i * 3 + 1] - my / w, P[i * 3 + 2] - mz / w); v.addScaledVector(a, -v.dot(a)); for (let k = 0; k < 3; k++) q.pos[i * 3 + k] = P[i * 3 + k] + v.getComponent(k) * (f - 1); });
}
/** Boundary loops as directed edges [a,b] of welded triangles used once, with original vertex numbers. */
export function boundary(m) { const id = weldIds(m), E = new Map(); for (let i = 0; i < m.idx.length; i += 3) for (let k = 0; k < 3; k++) { const a = m.idx[i + k], b = m.idx[i + (k + 1) % 3], x = id[a], y = id[b], r = y * 4294967296 + x; if (E.has(r)) E.delete(r); else E.set(x * 4294967296 + y, [a, b]); } return [...E.values()]; }
/** three BVH over one or more meshes. */
export function tracer(list) { const m = list.length > 1 ? merge(list) : list[0], g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(m.pos, 3)); g.setIndex(new THREE.BufferAttribute(m.idx.slice(), 1)); return new bvhLib.MeshBVH(g, { maxLeafTris: 6 }); }
/** Hemisphere visibility per vertex, ground plane at y=0 included. */
export function vertexAO(m, bvh, { rays = 40, dist = 1.5, ground = true, both = false } = {}) {
  const n = verts(m), out = new Float32Array(n), D = []; for (let i = 0; i < rays; i++) { const u = (i + 0.5) / rays, ph = i * 2.399963, r = Math.sqrt(u); D.push([Math.cos(ph) * r, Math.sin(ph) * r, Math.sqrt(1 - u)]); }
  const N = new THREE.Vector3(), T = new THREE.Vector3(), B = new THREE.Vector3(), ray = new THREE.Ray(), id = weldIds(m, 1e-4), done = new Map();
  for (let i = 0; i < n; i++) { if (done.has(id[i])) { out[i] = done.get(id[i]); continue; } N.fromArray(m.nrm, i * 3); let best = 0; for (const s of both ? [1, -1] : [1]) { const NN = N.clone().multiplyScalar(s); T.set(Math.abs(NN.y) < 0.9 ? 0 : 1, Math.abs(NN.y) < 0.9 ? 1 : 0, 0).cross(NN).normalize(); B.crossVectors(NN, T); let v = 0;
      for (const d of D) { ray.direction.set(0, 0, 0).addScaledVector(T, d[0]).addScaledVector(B, d[1]).addScaledVector(NN, d[2]).normalize(); ray.origin.fromArray(m.pos, i * 3).addScaledVector(NN, dist * 0.004 + 1e-3); let t = dist; if (ground && ray.direction.y < 0 && ray.origin.y > 0) t = Math.min(t, -ray.origin.y / ray.direction.y); else if (ground && ray.origin.y <= 0) t = Math.min(t, 0.02); const h = bvh.raycastFirst(ray, 2, 0, t); if (h && h.distance < t) t = h.distance; v += Math.min(1, t / dist) ** 0.5; } best = Math.max(best, v / rays); }
    out[i] = best; done.set(id[i], best); } return out;
}
