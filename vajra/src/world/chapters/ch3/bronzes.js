// Half-made bronzes. They are cast from the same model as the doorkeeper in the court, so the face really is the same one every time; each was abandoned at a different hour of the work.
import * as THREE from 'three';
import { HALL, bayZ } from './plan.js';
import { chain } from './kit.js';
import { thin, ready } from '../../lodgen.js';

/** The far level of the doorkeeper, in its rest pose, as plain triangles with the model's own bronze. null when the model is not there: then reliefs stand in. */
export async function loadBronze(G) {
  let m = null; try { m = G.assets?.model ? await G.assets.model('boss_yantra') : null; } catch { m = null; } if (!m || m.placeholder) return null; m.updateMatrixWorld(true); let sk = null; m.traverse((o) => { if (o.isSkinnedMesh && /LOD1/i.test(o.name + (o.parent?.name || '')) && (!sk || o.geometry.index.count > sk.geometry.index.count)) sk = o; }); if (!sk) return null;
  const g = sk.geometry, P = g.attributes.position, N = g.attributes.normal, U = g.attributes.uv, n = P.count, pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uv = new Float32Array(n * 2), v = new THREE.Vector3(), M = new THREE.Matrix3(); let hi = 0; // the file is in its rest pose and skinned vertices ignore their node, so they can be read as they are
  for (let i = 0; i < n; i++) { v.fromBufferAttribute(P, i).toArray(pos, i * 3); hi = Math.max(hi, v.y); v.fromBufferAttribute(N, i).normalize().toArray(nor, i * 3); if (U) { uv[i * 2] = U.getX(i); uv[i * 2 + 1] = U.getY(i); } }
  if (!(hi > 3 && hi < 9)) return null; const s = 5.33 / hi; for (let i = 0; i < pos.length; i++) pos[i] *= s; const src = [].concat(sk.material)[0], mat = new THREE.MeshStandardMaterial({ name: 'bronze_cast', map: src.map, normalMap: src.normalMap, roughnessMap: src.roughnessMap, metalnessMap: src.metalnessMap, aoMap: src.aoMap, roughness: 1.0, metalness: src.metalness ?? 1, color: 0xcfc4b4, side: THREE.DoubleSide }); G.mat?.patch?.(mat, { dust: 0.25 });
  await ready(); return { pos, nor, uv, idx: g.index.array, mat };
}
/** Keep the triangles whose corners all pass; the edge stays as torn as the mesh is, which is how an unfinished cast looks. */
function cut(B, keep, base) {
  const map = new Map(), p = [], n = [], u = [], I = []; const at = (i) => { let k = map.get(i); if (k === undefined) { k = p.length / 3; map.set(i, k); p.push(B.pos[i * 3], B.pos[i * 3 + 1] - base, B.pos[i * 3 + 2]); n.push(B.nor[i * 3], B.nor[i * 3 + 1], B.nor[i * 3 + 2]); u.push(B.uv[i * 2], B.uv[i * 2 + 1]); } return k; };
  for (let t = 0; t < B.idx.length; t += 3) { const a = B.idx[t], b = B.idx[t + 1], c = B.idx[t + 2]; if (![a, b, c].every((i) => keep(B.pos[i * 3], B.pos[i * 3 + 1], B.pos[i * 3 + 2]))) continue; I.push(at(a), at(b), at(c)); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2)); g.setIndex(I); g.computeBoundingSphere(); return g;
}
/** The same bronze with a fifth of its triangles, for anybody more than fifteen metres away. */
function light(g) {
  const n = g.attributes.position.count, N = g.attributes.normal.array, nor = new Int16Array(n * 4); for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) nor[i * 4 + c] = N[i * 3 + c] * 32767; let b; try { b = thin({ pos: g.attributes.position.array, nor, uv: g.attributes.uv.array, col: new Uint8Array(n * 4), idx: g.index.array, n }, 0.2, 0.03); } catch { return g; }
  const o = new THREE.BufferGeometry(), m = b.n, f = new Float32Array(m * 3); for (let i = 0; i < m; i++) for (let c = 0; c < 3; c++) f[i * 3 + c] = b.nor[i * 4 + c] / 32767; o.setAttribute('position', new THREE.BufferAttribute(b.pos, 3)); o.setAttribute('normal', new THREE.BufferAttribute(f, 3)); o.setAttribute('uv', new THREE.BufferAttribute(b.uv, 2)); o.setIndex(new THREE.BufferAttribute(b.idx, 1)); o.computeBoundingSphere(); return o;
}
const ragged = (x, z, k = 0.05) => k * (Math.sin(x * 23 + z * 11) + Math.sin(x * 9 - z * 31));
const SHAPES = {
  head: [(x, y, z) => y > 4.1 + ragged(x, z, 0.02) && Math.hypot(x, z + 0.02) < 0.56, 4.08], bust: [(x, y, z) => y > 3.15 + ragged(x, z) && Math.abs(x) < 1.0 + ragged(y, z, 0.04), 3.1], torso: [(x, y, z) => y > 2.05 + ragged(x, z) && Math.abs(x) < 0.95, 2.0],
  armless: [(x, y, z) => Math.abs(x) < 0.86 + ragged(y, z, 0.05), 0], legs: [(x, y, z) => y < 2.9 + ragged(x, z, 0.09), 0], faceless: [(x, y, z) => !(y > 4.3 && z > 0.02) && Math.abs(x + 0.1) < 0.9 + ragged(y, z, 0.05), 0],
};
export function bronzes(K, ctx, s, w) {
  const y = HALL.y, face = Math.atan2(-s, 0), X = (u) => s * u, B = ctx.cast, G = K.G; ctx.shapes ||= {}; const list = w === 0
    ? [[1, 31.9, 0, 'bust', 0.95, 0.9, 0], [2, 31.5, 0, 'armless', 0.62, 0.35, 0.1], [3, 31.3, 0.4, 'head', 1.25, 0, -0.25], [4, 31.7, 0, 'legs', 0.66, 0.3, 0.2], [5, 31.0, 0, 'torso', 0.8, 'hang', 0.25], [6, 31.9, -0.3, 'bust', 1.05, 0.9, -0.2]]
    : [[1, 31.7, 0, 'legs', 0.62, 0.35, 0], [2, 31.9, 0, 'bust', 0.9, 0.9, 0.15], [3, 31.0, 0.3, 'torso', 0.82, 'hang', -0.2], [4, 31.5, 0, 'faceless', 0.62, 0.35, 0], [5, 31.2, -0.4, 'head', 1.15, 0, 0.3], [6, 31.8, 0, 'head', 1.0, 0.9, 0]];
  for (const [k, u, dz, shape, scale, seat, yaw] of list) {
    const x = X(u), z = bayZ(k) + dz; let top = y;
    if (typeof seat === 'number' && seat > 0.6) { K.p('kit_statues/lotus_pedestal', x, y, z, 0, { scale: [1.15 * scale + 0.15, seat / 0.79, 1.15 * scale + 0.15] }); top = y + seat - 0.06; } else if (seat > 0) { K.p('floor_3c', x, y + seat - 0.3, z, 0, { scale: [0.72, 1, 0.72] }); top = y + seat; }
    if (!B) { K.p('kit_statues/dvarapala_relief', x, top, z, face + yaw, { scale: 0.6 * scale + 0.2, tint: [2.2, 1.4, 0.7] }); continue; }
    const g = (ctx.shapes[shape] ||= cut(B, ...SHAPES[shape])), hang = seat === 'hang', laid = shape === 'head' && seat === 0, pos = [x, hang ? y + 1.35 : laid ? y + 0.29 * scale : top, z], m = K.mesh(g, B.mat, { pos, rot: laid ? [-0.22, face + yaw, 1.28 * s] : [hang ? 0.1 : 0, face + yaw, hang ? 0.08 : 0] }); m.rotation.order = 'YXZ'; m.scale.setScalar(scale); m.updateMatrixWorld(true); K.cells?.levels(m, g, (ctx.shapes['far_' + shape] ||= light(g)));
    if (hang) { const a = 0.55 * scale, c = Math.cos(face + yaw), q = Math.sin(face + yaw); for (const e of [-1, 1]) K.iron(chain([x + c * a * e, y + 1.35 + 1.75 * scale, z - q * a * e], [x + c * a * e * 1.5, y + 5.1, z - q * a * e * 1.5], { link: 0.15, r: 0.016 })); K.rubble(x, z, y, 3, 0.6, { s: 0.35, collide: false }); }
    K.lamps(x - s * (laid ? 1.25 : 1.15), z + 0.5, y, 3, 0.3, 1); // somebody sits with each of them
    const h = hang ? 2.6 : laid ? 1.3 * scale : 1.4; K.solid([x - 0.55, x + 0.55, hang ? y + 1.2 : y, y + h + (seat > 0.6 ? 1 : 0), z - 0.55, z + 0.55], { surface: 'metal' });
  }
  // a wall of first attempts: small heads on a bench at the south end, all looking at the door she came in by
  if (B) { const g = ctx.shapes.head || (ctx.shapes.head = cut(B, ...SHAPES.head)), M = new THREE.InstancedMesh((ctx.shapes.far_head ||= light(g)), B.mat, 7), m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), e = new THREE.Euler(); M.castShadow = M.receiveShadow = true; const z = HALL.z0 - 0.25; K.p('beam_6', X(28.6), y, z, 0, { scale: [1, 1.35, 0.95] });
    for (let i = 0; i < 7; i++) { const k = 0.34 + K.r() * 0.16; p.set(X(26.3 + i * 0.78), y + 0.8, z); q.setFromEuler(e.set(-0.05, Math.PI + K.r.range(-0.35, 0.35), i === 4 ? 1.35 : 0)); if (i === 4) p.y += 0.16; M.setMatrixAt(i, m.compose(p, q, new THREE.Vector3(k, k, k))); } for (const q of [0.45, 2.6, 4.9]) K.p('diya', X(26.3 + q * 0.78), y + 0.8, z - 0.3, K.r() * 6, { scale: 1.6, tint: [1, 1, 1], lamps: true, collide: false }); M.instanceMatrix.needsUpdate = true; M.computeBoundingSphere(); M.userData.shared = true; K.W.add(M); K.cells?.add(M, K.tag); }
}
