// The clearing: a place somebody ran for forty years and left an hour ago. Fire in the middle, the tree to the west with the sun behind it, huts round about, a dead garden to the north-east.
import * as THREE from 'three';
import { PI, FIRE, BAN, SEAT, FIELD, ARENA, GATE, RING, inTree, ctx } from './plan.js';
import { bank, drift, merge, rope } from './kit.js';

const face = (x, z, tx = FIRE.x, tz = FIRE.z) => Math.atan2(tx - x, tz - z), from = (x, z, yaw, lx, lz) => { const c = Math.cos(yaw), s = Math.sin(yaw); return [x + lx * c + lz * s, z - lx * s + lz * c]; };
export const earth = (G, o = {}) => G.mat?.get?.('dust_ground', { triplanar: true, use: 'ch1earth', color: [0.86, 0.82, 0.80], ...o }) || new THREE.MeshStandardMaterial({ color: 0x9a7a55 });

export function ashram(K) {
  const G = K.G, heaps = []; const heap = (x, z, l, w, h, yaw) => heaps.push(drift(K, x, z, l, w, h, yaw, heaps.length + 3));
  // ---------------------------------------------------------------- the tree and the man who sat under it
  K.p('banyan', BAN.x, BAN.z, BAN.yaw, { tint: [1, 1, 1] });
  const T = (id, lx, lz, yaw = 0, o) => { const [x, z] = inTree(lx, lz); return K.p(id, x, z, BAN.yaw + yaw, o); };
  ctx.seat = T('dadhichi_seat', 0, 6.35, 0, { tint: [1, 0.98, 0.94] }); 
  ctx.stand = T('bone_stand', 2.7, 10.5, -0.12, { tint: [1, 1, 1], lamps: true }); T('manuscripts', 1.9, 8.55, -0.9); T('baskets', -4.6, 8.6, 0.6, { scale: 0.85 }); T('pots_a', -2.9, 7.85, 2.0, { scale: 0.62 });
  for (const [x, z, r, k, id] of [[-7.6, 7.2, 1.1, 1, 'a'], [8.3, -1.6, 2.4, 1.1, 'a'], [6.9, 7.6, -0.7, 0.8, 'b'], [-9.8, 0.6, 0.2, 1, 'b']]) T('banyan_root_' + id, x, z, r, { scale: k, sink: 0.08 });
  { const [x, z] = inTree(0, 8.35); K.lamps(x, z, 7, 1.15, { lit: 0.55 }); const [a, b] = inTree(-1.25, 5.4); K.lamps(a, b, 2, 0.2, { y: 0.54, lit: 1 }); }
  for (const [lx, lz, l, w, h, a] of [[-3.5, 4.6, 5, 2.2, 0.28, 0.4], [4.2, 5.4, 4.4, 2, 0.24, -0.5], [-5.5, -1, 6, 3, 0.35, 1.5], [6, -4, 6, 2.6, 0.3, 0.9]]) { const [x, z] = inTree(lx, lz); heap(x, z, l, w, h, BAN.yaw + a); }
  // ---------------------------------------------------------------- the fire and the places round it
  angan(K); ctx.kunda = K.p('yajna_kunda', FIRE.x, FIRE.z, 0.06, { tint: [1, 1, 1] }); K.p('firewood', 3.9, -0.9, 1.3); K.p('pots_a', -2.4, 2.5, 0.8, { scale: 0.7 }); K.lamps(0.1, 2.35, 5, 0.9, { lit: 0.4 });
  const mats = [], mat = (x, z, yaw) => { const g = new THREE.BoxGeometry(0.72, 0.025, 1.0, 6, 1, 8), P = g.attributes.position; for (let i = 0; i < P.count; i++) P.setY(i, P.getY(i) + 0.02 * Math.sin(P.getX(i) * 7 + x) * Math.cos(P.getZ(i) * 5 + z) + (Math.abs(P.getZ(i)) > 0.44 ? 0.02 : 0)); g.computeVertexNormals(); const u = g.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, P.getX(i), P.getZ(i)); g.rotateY(yaw); g.translate(x, K.y(x, z) + 0.03, z); mats.push(g); }; // kusha mats, one for each pupil there used to be
  for (const [a, r] of [[0.75, 3.35], [1.45, 3.5], [2.35, 3.3], [-2.5, 3.4], [-0.62, 3.5]]) mat(Math.sin(a) * r, Math.cos(a) * r, a + (K.r() - 0.5) * 0.3); K.mesh(merge(mats), G.mat?.get?.('thatch', { use: 'ch1mat', color: [0.95, 0.9, 0.75] }), { shadow: false, name: 'kusha mats' });
  { const x = 6.1, z = 7.0, yaw = face(x, z); ctx.frame = { x, z, yaw, h: K.p('bell_tree_frame', x, z, yaw) }; K.lamps(...from(x, z, yaw, 0.9, 0.5), 3, 0.35, { lit: 0.7 }); K.stones(x, z, 5, 1.6); }
  // ---------------------------------------------------------------- huts
  const hut = (id, x, z, yaw, { lit = 1, s = 1, sink = 0.05, leans = [] } = {}) => { const h = K.p(id, x, z, yaw, { scale: s, sink, lamps: !!lit }), d = id === 'hut_b' ? [2.6, 3.7] : [3.5, 3.6]; for (const [lx, lz, l, a] of [[-d[0], 0, 6.4, PI / 2], [d[0], 0.6, 5.4, PI / 2], [0.4, -d[1], 5.6, 0]]) { const [px, pz] = from(x, z, yaw, lx * s, lz * s); heap(px, pz, l * s, 1.9, 0.34, yaw + a); K.tufts(px, pz, 5, 1.3, { s: [0.5, 1] }); } for (const q of leans) { const [px, pz] = from(x, z, yaw, q[1], q[2]); K.p(q[0], px, pz, yaw + (q[3] || 0), q[4]); } return h; };
  hut('hut_a', 15.6, 15.2, -2.34, { leans: [['pots_b', 2.4, 4.3, 0.7], ['baskets', -2.7, 4.5, 2.2], ['firewood', -4.3, 0.6, 1.6], ['cot', 5.0, 1.6, 1.45]] });
  hut('hut_b', -27.5, 15.5, 2.03, { leans: [['pots_a', 1.9, 4.6, 0.3], ['firewood', -3.3, 1.4, 1.5]] });
  hut('hut_a', 33.2, -4.2, -1.42, { lit: 0, s: 0.94, leans: [['pots_b', -2.3, 4.5, 2], ['baskets', 2.9, 4.2, 0.4]] });
  hut('hut_b', -28.5, -29.5, 1.25, { lit: 1, s: 1.04, leans: [['pots_b', -1.9, 4.8, 0.2], ['cot', 3.6, 1.2, 1.7]] });
  K.p('lean_to', 19.6, -32.2, -0.62, { lamps: true }); K.p('cart', 10.6, -32.4, 2.0, { tint: [0.95, 0.92, 0.88] }); K.p('pots_b', 16.6, -31.0, 0.4); K.p('baskets', 21.8, -29.9, 1.1); K.p('firewood', 24.2, -32.0, 0.7); K.p('pots_a', 13.3, -33.8, 2.9, { scale: 0.9 }); heap(19.9, -34.4, 6, 2, 0.4, -0.6); heap(10.4, -33.6, 5, 1.6, 0.24, 0.5);
  // ---------------------------------------------------------------- water, or where it was
  K.p('well', -21.4, 11.4, 2.3); K.p('water_trough_dry', -17.6, 13.0, 0.35); K.p('pots_a', -19.4, 14.3, 1.2, { scale: 0.8 }); K.stones(-20.5, 12.5, 12, 3, [0.3, 0.8]); heap(-23.2, 10.2, 4, 1.8, 0.3, 0.8);
  garden(K, heap); hedge(K, heap); gate(K, heap);
  // ---------------------------------------------------------------- the ways people walked, edged with stones
  const edge = (pts, half, gap = 1.25) => { for (let i = 1; i < pts.length; i++) { const [ax, az] = pts[i - 1], [bx, bz] = pts[i], L = Math.hypot(bx - ax, bz - az), n = Math.round(L / gap), nx = (bz - az) / L, nz = -(bx - ax) / L; for (let k = 0; k < n; k++) for (const s of [-1, 1]) { if (K.r() < 0.16) continue; const u = (k + 0.5 + (K.r() - 0.5) * 0.4) / n, x = ax + (bx - ax) * u + nx * s * (half + (K.r() - 0.5) * 0.25), z = az + (bz - az) * u + nz * s * (half + (K.r() - 0.5) * 0.25); K.p('nature/rocks_small_' + (K.r() < 0.5 ? 'a' : 'b'), x, z, K.r() * 6.28, { scale: 0.42 + K.r() * 0.3, sink: 0.03, collide: false, tint: [1.75, 1.66, 1.5] }); } } };
  edge([[0.3, 30], [-0.4, 20], [0.2, 9]], 1.9); edge([[-1.5, -29], [-0.6, -36.5]], 1.9);
  // where she sat since the pyre burned down
  K.p('nature/log_a', 0.9, 36.4, 1.48, { sink: 0.06 }); K.p('baskets', 3.6, 35.9, 2.4, { scale: 0.55 }); K.tufts(2, 37.6, 9, 2.4);
  for (const [x, z, n, r] of [[-6, 30, 7, 3], [8, 27, 7, 3], [-13, 24, 8, 3], [22, 22, 9, 3], [27, 8, 7, 2.5], [-33, 4, 9, 3], [-31, -12, 9, 3.4], [-12, -30, 9, 3.4], [30, -24, 9, 3], [6, 19, 5, 2]]) { K.tufts(x, z, n, r, { s: [0.6, 1.3] }); K.stones(x + 1, z - 1, 3, 2); if (K.r() < 0.6) K.p('nature/shrub_dry_' + (K.r() < 0.5 ? 'a' : 'b'), x - 1, z + 1, K.r() * 6, { scale: 0.7 + K.r() * 0.5, collide: false }); }
  K.mesh(merge(heaps), earth(G), { shadow: false, name: 'drifts' }); litter(K);
}

/** The floor round the fire: clay and lime, smoothed by hand every morning for forty years. Not this morning. */
function angan(K) {
  const G = K.G, A = 72, R = 9, rad = (a) => 6.0 + 0.5 * Math.sin(a * 2 + 1) + 0.35 * Math.sin(a * 5 + 2) + 0.14 * Math.sin(a * 13), pos = [0, K.y(0, 0) + 0.035, 0], col = [1, 0, 0.9, 1], idx = []; for (let r = 1; r <= R; r++) for (let a = 0; a < A; a++) { const q = a / A * 6.2832, k = r / R, d = rad(q) * (r === R ? 1.03 : k * 1.0), x = Math.sin(q) * d, z = Math.cos(q) * d, e = r === R; pos.push(x, K.y(x, z) + (e ? -0.05 : 0.032 + 0.008 * Math.sin(x * 2.3) * Math.cos(z * 1.9)), z); col.push(e ? 0.6 : 1, r === R - 1 ? 0.9 : 0, Math.min(1, Math.max(0, 1.5 - d * 0.42) + (k > 0.8 ? 0.35 : 0)), 1); const o = (r - 1) * A + a + 1, o2 = (r - 1) * A + (a + 1) % A + 1; if (r === 1) idx.push(0, o, o2); else idx.push(o - A, o, o2 - A, o2 - A, o, o2); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4)); const uv = []; for (let i = 0; i < pos.length; i += 3) uv.push(pos[i], pos[i + 2]); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); K.mesh(g, G.mat?.get?.('plaster_lime', { triplanar: true, use: 'ch1floor', color: [0.62, 0.50, 0.38], macro: 0.6, dirtColor: [0.10, 0.085, 0.075] }), { shadow: false, name: 'angan' });
}

/** Furrows, stubble, a pot on a stick in a dead man's shawl. The floor stays clear: this is where they get up. */
function garden(K, heap) {
  const G = K.G, rows = []; for (let i = -6; i <= 6; i++) { const x = FIELD.x + i * 1.34, h = Math.sqrt(Math.max(0, FIELD.r ** 2 - (i * 1.34) ** 2)); if (h < 2) continue; rows.push(drift(K, x, FIELD.z + (K.r() - 0.5) * 0.8, h * 1.9, 0.95, 0.15, PI / 2 + (K.r() - 0.5) * 0.02, i + 20)); for (let z = -h * 0.9; z < h * 0.9; z += 0.62) if (K.r() < 0.62) { const s = 0.34 + K.r() * 0.36; K.p('nature/grass_dry_' + (K.r() < 0.5 ? 'a' : 'b'), x + (K.r() - 0.5) * 0.2, FIELD.z + z, K.r() * 6.28, { scale: [s, s * (0.7 + K.r() * 0.9), s], sink: -0.05, collide: false, castShadow: false, tint: [1, 0.86, 0.62] }); } }
  K.mesh(merge(rows), earth(G), { shadow: false, name: 'furrows' });
  // the fence, where the goats used to lean on it
  const R = ARENA.r + 1.1, N = 23; for (let i = 0; i < N; i++) { const a = (i + 0.5) / N * PI * 2, x = ARENA.x + Math.sin(a) * R, z = ARENA.z + Math.cos(a) * R; if (x < ARENA.x + 2 && z > ARENA.z - 11.5) continue; const gone = [3, 9].includes(i), fall = i === 6 || i === 12; if (gone) { K.stones(x, z, 4, 1); continue; } K.p('fence_3', x, z, a, { tilt: fall ? [K.r() < 0.5 ? 0.55 : -0.5, 0.05] : [(K.r() - 0.5) * 0.14, (K.r() - 0.5) * 0.06], sink: fall ? 0.15 : 0.03, scale: [1.04, 0.92 + K.r() * 0.14, 1] }); if (K.r() < 0.7) K.tufts(x, z, 4, 1, { s: [0.6, 1.2] }); }
  const sx = 28.3, sz = -17.6, y = K.y(sx, sz), pole = merge([rope([sx, y - 0.2, sz], [sx + 0.05, y + 2.05, sz], 0.035), rope([sx - 0.08, y + 1.52, sz - 0.78], [sx + 0.1, y + 1.62, sz + 0.8], 0.026)]); K.mesh(pole, G.mat?.get?.('wood_old', { use: 'ch1wood' }), { name: 'scarecrow' }); K.box(sx, y, sz, 0.3, 2, 0.3, 0, { surface: 'wood' });
  const head = new THREE.SphereGeometry(0.17, 20, 14); head.scale(1, 0.92, 1); const neck = new THREE.CylinderGeometry(0.085, 0.07, 0.09, 16, 1, true); neck.translate(0, -0.17, 0); K.mesh(merge([head, neck]), G.mat?.get?.('terracotta', { use: 'ch1wood', color: [0.75, 0.66, 0.62] }), { pos: [sx + 0.05, y + 2.08, sz] });
  const c = new THREE.PlaneGeometry(1.5, 1.05, 18, 12), P = c.attributes.position; for (let i = 0; i < P.count; i++) { const u = P.getX(i), v = (0.525 - P.getY(i)) / 1.05, drape = Math.sin(u * 9) * 0.05 * v + Math.sin(u * 17 + 1) * 0.02 * v; P.setXYZ(i, 0.05 + drape + (v < 0.25 ? 0.03 : 0.09 * v), 0.06 - v * (1.0 + 0.16 * Math.sin(u * 5)) - Math.abs(u) * 0.06, u * (1 - 0.18 * v)); } c.computeVertexNormals(); const u = c.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, u.getX(i) * 1.5, u.getY(i)); K.mesh(c, G.mat?.get?.('cloth_cotton', { use: 'ch1cloth', color: [0.62, 0.34, 0.12], side: THREE.DoubleSide, cloth: true }), { pos: [sx, y + 1.58, sz] });
}

/** Thorn on an earth bund, all the way round. Every village on the plain has one; it keeps the jackals out and, now, her in. */
function hedge(K, heap) {
  const G = K.G, a0 = 0.145, pts = []; for (let i = 0; i <= 40; i++) { const a = PI + a0 + (PI * 2 - a0 * 2) * i / 40, q = RING + 0.9 + 0.8 * Math.sin(a * 5) * 0.5; pts.push([Math.sin(a) * q, Math.cos(a) * q, 0.42 + 0.16 * Math.sin(a * 7)]); } const g = bank(K, pts, { soft: true, step: 0.9, seed: 5 }); K.mesh(g, earth(G), { name: 'bund' });
  const wall = new THREE.CylinderGeometry(RING + 0.7, RING + 0.7, 1.9, 72, 1, true, PI + a0, PI * 2 - a0 * 2); wall.translate(0, 0.9, 0); K.solid(wall, { surface: 'wood', id: 'ch1.hedge' });
  const n = 300; for (let i = 0; i < n; i++) { const a = PI + a0 + (PI * 2 - a0 * 2) * (i + K.r() * 0.8) / n, q = RING + 0.55 + K.r() * 1.3, x = Math.sin(a) * q, z = Math.cos(a) * q, s = 0.85 + K.r() * 0.75, west = Math.abs(a - PI * 1.5) < 0.35 ? 0.75 : 1; K.p(K.r() < 0.72 ? 'nature/shrub_dry_a' : 'nature/shrub_dry_b', x, z, K.r() * 6.28, { y: 0.16, scale: [s * 1.25, s * west, s * 1.25], collide: false, castShadow: i % 2 === 0, tint: [1, 0.94, 0.86] }); if (i % 5 === 0) K.p('nature/dead_branch_a', x * 0.985, z * 0.985, a + 1.57 + (K.r() - 0.5), { y: 0.3, scale: 0.9 + K.r() * 0.4, collide: false }); if (i % 4 === 1) K.tufts(Math.sin(a) * (RING - 1.2), Math.cos(a) * (RING - 1.2), 3, 1.1, { s: [0.6, 1.3] }); if (i % 7 === 3) K.stones(Math.sin(a) * (RING - 1.0), Math.cos(a) * (RING - 1.0), 3, 1); if (i % 14 === 4) K.p('fence_3', Math.sin(a) * (RING + 0.1), Math.cos(a) * (RING + 0.1), a + PI, { sink: -0.1, tilt: [(K.r() - 0.5) * 0.3, 0], collide: false }); }
  for (const [x, z, k, id, r] of [[35, 24, 1.3, 'a', 1], [20, 41.5, 1.5, 'b', 2], [-21, 43, 1.2, 'a', 4], [-44, 27, 1.35, 'b', 0.6], [45, -4, 1.45, 'a', 3], [33, -33, 1.2, 'b', 5], [-13, -45.5, 1.25, 'a', 2.2], [-46, -16, 1.1, 'a', 2.9], [26, -45, 1.5, 'b', 1.1], [5, 47, 1.7, 'a', 0.3]]) K.p('nature/dead_tree_' + id, x, z, r, { scale: k, sink: 0.1, tilt: [(K.r() - 0.5) * 0.12, (K.r() - 0.5) * 0.12] });
}

function gate(K, heap) {
  ctx.gate = K.p('gate_bamboo', GATE.x, GATE.z, 0, { tint: [1, 0.97, 0.92] }); for (const s of [-1, 1]) { K.p('fence_3', s * 3.75, GATE.z - 0.15, s * 0.12, { tilt: [0.04, 0] }); K.p('nature/shrub_dry_a', s * 5.5, GATE.z + 0.2, s, { scale: 1.25, collide: false, y: 0.2 }); K.p('nature/shrub_dry_b', s * 5.0, GATE.z - 1.4, s * 2, { scale: 1.1, collide: false }); heap(s * 4.2, GATE.z + 0.4, 4.4, 1.4, 0.3, s * 0.1); K.box(s * 5.6, -0.2, GATE.z, 2.6, 2, 1, 0, { surface: 'wood' }); }
  K.p('pots_a', -2.5, GATE.z + 1.2, 0.5, { scale: 0.7 }); K.lamps(2.3, GATE.z + 1.1, 4, 0.4, { lit: 0 }); K.p('nature/boulder_d', 3.3, GATE.z + 2.0, 0.4, { scale: 0.7, sink: 0.25 });
}

/** What the tree has let go of: a few thousand dry leaves, thick where the wind leaves them. */
function litter(K) {
  const G = K.G, R = K.r, pos = [], col = [], uv = [], nor = [], idx = [], N = 2600, q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), up = new THREE.Vector3(), shape = [[0, 0, -0.5], [0.24, 0.05, -0.18], [0.2, 0.07, 0.2], [0, 0.015, 0.55], [-0.2, 0.07, 0.2], [-0.24, 0.05, -0.18]];
  for (let i = 0; i < N; i++) {
    const near = R() < 0.72, a = R() * 6.283, d = near ? 3.5 + 12 * R() ** 0.8 : 15 + 14 * R(); let x = BAN.x + Math.cos(a) * d + (near ? 0 : 6), z = BAN.z + Math.sin(a) * d; if (Math.hypot(x, z) < 2.1 || Math.hypot(x, z) > RING - 1) continue; const s = 0.09 + R() * 0.09, y = K.y(x, z) + 0.012 + R() * 0.015, t = R(), c = t < 0.5 ? [0.30, 0.17, 0.06] : t < 0.8 ? [0.42, 0.27, 0.09] : [0.20, 0.10, 0.045], b = 0.7 + R() * 0.6, o = pos.length / 3; q.setFromEuler(e.set((R() - 0.5) * 0.7, R() * 6.283, (R() - 0.5) * 0.7)); up.set(0, 1, 0).applyQuaternion(q);
    for (const p of shape) { v.set(p[0] * s * 1.3, p[1] * s * (0.5 + R() * 1.6), p[2] * s * 1.5).applyQuaternion(q); pos.push(x + v.x, Math.max(y - 0.01, y + v.y), z + v.z); nor.push(up.x, up.y, up.z); col.push(c[0] * b, c[1] * b, c[2] * b); uv.push(p[0], p[2]); } idx.push(o, o + 1, o + 5, o + 1, o + 2, o + 5, o + 2, o + 4, o + 5, o + 2, o + 3, o + 4);
  }
  const g = new THREE.BufferGeometry(); for (const [k, a, n] of [['position', pos, 3], ['normal', nor, 3], ['color', col, 3], ['uv', uv, 2]]) g.setAttribute(k, new THREE.Float32BufferAttribute(a, n)); g.setIndex(idx); g.computeBoundingSphere(); const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, side: THREE.DoubleSide }); m.name = 'ch1 litter'; G.mat?.patch?.(m, { surface: 'foliage', translucency: [1, 0.6, 0.25], translucencyAmount: 0.3, macro: 0, detail: 0, dust: 0.3 }); K.mesh(g, m, { shadow: false, name: 'litter', rt: false });
}
