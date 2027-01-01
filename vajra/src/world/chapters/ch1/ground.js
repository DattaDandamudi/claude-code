// The floor of the clearing. Forty years of feet, one cart and no rain: painted into the terrain's own masks (so the ground, the grass on it and the sound of steps agree), and what is too small for a mask as thin meshes:
// fallen leaves. Masks have one value per metre; the shader breaks the edges up.
//   paint(G)   once per session, before anything asks for the ground; a second call does nothing
import * as THREE from 'three';
import { FIRE, PYRE, BAN, SEAT, FIELD, ARENA, GATE, RING, WEST, EAST, POOL, ctx } from './plan.js';
import { noise } from './kit.js';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v), smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }, lerp = (a, b, t) => a + (b - a) * t;
/** Where people walked. half: metres from the middle to where the bare earth ends. */
export const WAYS = {
  south: { half: 1.25, pts: [[0.6, 47], [0.2, 40], [0.2, 34], [1.7, 27.6], [2.0, 20.5], [0.8, 13], [0.1, 5]] },
  gate: { half: 1.25, pts: [[0.4, -4], [1.4, -12], [0.4, -21], [-1.2, -29], [0, -38.6], [0.2, -47]] },
  seat: { half: 1.0, pts: [[-3.5, 0.2], [-8, -2.0], SEAT.at] }, field: { half: 1.1, pts: [[3.6, -2], [8.5, -5.5], [13, -9]] }, hut: { half: 0.85, pts: [[3, 3.4], [7.4, 8.2], [12.6, 12.0]] },
  well: { half: 0.85, pts: [[-3.4, 3], [-10.5, 6.6], [-18.4, 11.2], [-24.5, 14.2]] }, shed: { half: 0.8, pts: [[0.2, -24], [8, -28.6], [18.2, -30.4]] }, west: { half: 0.75, pts: [[-1, -28], [-12, -30.5], [-24.6, -28.6]] }, east: { half: 0.75, pts: [[9, 9.4], [20, 5], [29.6, -3.6]] },
  cart: { half: 1.0, pts: [[1.7, 39], [3.0, 33], [5.4, 28.2], [8.3, 24.2]] },
};
/** A thread of water used to cross the clearing after rain. Now it is where the gravel shows. */
const RILL = [[35, 13], [26, 19.5], [17.5, 20.2], [9, 17.2], [2, 15.6], [-5, 17.8], [-12, 23.6], [-20, 27.5], [-32, 26]];
/** Puddles that dried last. [x, z, rx, rz] */
const PANS = [[5.6, 32.6, 2.5, 1.7], [-17.2, 13.2, 3.1, 2.0], [13.5, 18.6, 2.6, 1.5]];
/** Distance from a polyline, and how far along it that is. */
function along(P, x, z, out) { let best = 1e9, s0 = 0; for (let i = 1; i < P.length; i++) { const [ax, az] = P[i - 1], dx = P[i][0] - ax, dz = P[i][1] - az, L = Math.hypot(dx, dz), t = clamp(((x - ax) * dx + (z - az) * dz) / (L * L), 0, 1), d = Math.hypot(x - ax - dx * t, z - az - dz * t); if (d < best) { best = d; out.s = s0 + t * L; } s0 += L; } out.d = best; return best; }
/** Places that stand level, [x, z, level out to, full relief from]: nothing with a floor may hover over a hollow. */
const LEVEL = [[0, 0, 6.4, 9.5], [0, 34, 1, 3], [15.6, 15.2, 5, 7.5], [-27.5, 15.5, 4.6, 7], [33.2, -4.2, 4.8, 7], [-28.5, -29.5, 4.8, 7], [-21.4, 11.4, 2, 4], [-17.6, 13, 1.6, 3], [9.2, 22.4, 1.8, 3.6], [19.6, -32.2, 3.6, 6], [0, -38.6, 2.6, 5], [6.1, 7, 1.2, 2.6], [PYRE.x, PYRE.z, 2.2, 4], [BAN.x, BAN.z, 9, 17]];
/** Forty metres of plain are never flat: swells a hand high and ten metres long, the ways worn hollow, the rill cut. With the sun seven degrees up this is what gives the ground light and shade. */
function relief(x, z, way, verge, rill) {
  let k = smooth(RING + 7, RING - 1, Math.hypot(x, z > 0 ? z * 0.82 : z)), h = 0.34 * (noise(x * 0.10 + 3, z * 0.082, 41) - 0.5) + 0.15 * (noise(x * 0.25, z * 0.21, 42) - 0.5) + 0.05 * (noise(x * 0.58, z * 0.58, 43) - 0.5); h = h * (1 - 0.45 * way) - 0.05 * way + 0.03 * verge - 0.13 * rill * (0.6 + 0.8 * noise(x * 0.3, z * 0.3, 44)); for (const [a, b, r0, r1] of LEVEL) k *= smooth(r0, r1, Math.hypot(x - a, z - b)); return h * k;
}
/** How long water stood here on the river bed: above 0.43 the mud came up in plates, round that it is only cracked. */
export function stood(x, z) {
  const q = (L) => { for (let i = 1; i < L.length; i++) if (z >= L[i][1]) { const a = L[i - 1], b = L[i], t = (z - a[1]) / (b[1] - a[1]); return a[0] + (b[0] - a[0]) * t; } return 0; }, o = Math.min(x - q(WEST), q(EAST) - x); if (o < 0.3) return 0;
  return Math.max(Math.hypot(x - POOL.x, z - POOL.z) < POOL.r ? 0.75 : 0, noise(x * 0.085, z * 0.085, 4) * 0.7 + noise(x * 0.23, z * 0.23, 9) * 0.3) * clamp((o - 0.3) / 1.6, 0, 1) * clamp((z + 131) / 6, 0, 1) * clamp((-50 - z) / 8, 0, 1);
}
/** The curve through the same points, for meshes that lie on a way. */
export const wayCurve = (pts) => new THREE.CatmullRomCurve3(pts.map(([x, z]) => new THREE.Vector3(x, 0, z)), false, 'centripetal');

export function paint(G) {
  const T = G.world?.terrain, C = T?.core, M = C?.masks; if (!M?.flow || !T.wear || T.ch1Painted) return; T.ch1Painted = true;
  const B = T.band, wayAt = (x, z, mid, fine, o) => { let way = 0, verge = 0; for (const w of Object.values(WAYS)) { const d = along(w.pts, x + (mid - 0.5) * 0.9, z + (fine - 0.5) * 0.7, o), h = w.half; way = Math.max(way, 1 - smooth(h * 0.55, h + 1.15, d)); verge = Math.max(verge, smooth(h + 0.4, h + 1.3, d) * (1 - smooth(h + 2.2, h + 5.5, d))); } o.way = way; o.verge = verge; return o; }, rillAt = (x, z, big, mid, fine, o) => (1 - smooth(0.3 + 0.5 * mid, 1.5 + 1.0 * big, along(RILL, x + (mid - 0.5) * 3.4, z + (big - 0.5) * 3.0, o) * (0.7 + 0.6 * fine))) * (1 - o.way * 0.75), N3 = (x, z) => [noise(x * 0.085 + 9, z * 0.085, 31), noise(x * 0.21, z * 0.21, 32), noise(x * 0.47, z * 0.47, 33)];
  if (B?.H) { const q = {}, R = RING + 8; for (let j = Math.ceil((-R - B.z0) / B.cell); j <= (R + 4 - B.z0) / B.cell && j < B.h; j++) for (let i = Math.max(0, Math.ceil((-R - B.x0) / B.cell)); i <= (R - B.x0) / B.cell && i < B.w; i++) { const x = B.x0 + i * B.cell, z = B.z0 + j * B.cell, [big, mid, fine] = N3(x, z); wayAt(x, z, mid, fine, q); const h = relief(x, z, q.way, q.verge, rillAt(x, z, big, mid, fine, q)); if (!h) continue; const k = j * B.w + i; B.H[k] += h; if (x % 1 === 0 && z % 1 === 0) C.H[(z - C.z0) * C.w + (x - C.x0)] = B.H[k]; } }
  const nm = T.tex?.normal?.image?.data, mk = T.tex?.mask?.image?.data, o = {}, E = RING + 9;
  for (let z = -E; z <= 52; z++) for (let x = -E; x <= E; x++) {
    const r = Math.hypot(x, z), i = (z - C.z0) * C.w + (x - C.x0); if (i < 0 || i >= T.wear.length) continue; const [big, mid, fine] = N3(x, z), inn = smooth(RING + 8, RING + 1, (z > 0 ? Math.hypot(x, z * 0.82) : r) + (big - 0.5) * 9); if (inn <= 0) continue; // the plain outside keeps what the erosion gave it
    wayAt(x, z, mid, fine, o); const { way, verge } = o;
    if (nm) { const H = C.H, gx = (H[i + 1] - H[i - 1]) * 0.5, gz = (H[i + C.w] - H[i - C.w]) * 0.5, l = 127 / Math.sqrt(1 + gx * gx + gz * gz); nm[i * 4] = 128.5 - gx * l; nm[i * 4 + 1] = 128.5 - gz * l; }
    const yard = 1 - smooth(6.6, 11.5, r + (big - 0.5) * 7 + (mid - 0.5) * 3), tree = 1 - smooth(6.5, 13.5, Math.hypot(x - BAN.x, z - BAN.z) + (mid - 0.5) * 5), fight = 1 - smooth(ARENA.r - 4, ARENA.r + 1, Math.hypot(x - ARENA.x, z - ARENA.z)), tilled = 1 - smooth(FIELD.r - 1, FIELD.r + 1.5, Math.hypot(x - FIELD.x, z - FIELD.z));
    let bare = smooth(0.50, 0.68, big * 0.55 + mid * 0.30 + fine * 0.15) * 0.66; bare = Math.max(bare, yard * 0.97, 1 - smooth(1.9, 3.3, Math.hypot(x - PYRE.x, z - PYRE.z)), tree * 0.80, fight * (0.52 + 0.34 * mid), tilled * 0.62, way); // what is left grows, or did
    const rill = rillAt(x, z, big, mid, fine, o); let pan = 0; for (const [px, pz, a, b] of PANS) pan = Math.max(pan, 1 - smooth(0.62, 1.12, Math.hypot((x - px) / a, (z - pz) / b) + (fine - 0.5) * 0.5)); pan *= 1 - smooth(0.3, 0.8, way);
    const put = (A, k, ch, v) => { const q = Math.round(lerp(A[i], clamp(v, 0, 1) * 255, inn)); A[i] = q; if (ch) ch[i * 4 + k] = q; };
    put(T.wear, 3, nm, Math.max(bare * (1 - pan * 0.9) * (1 - rill * 0.85), 0)); put(M.flow, 0, mk, Math.max(0.20 + 0.22 * verge * (1 - way) + 0.10 * mid, rill * 0.86)); put(M.deposit, 1, mk, 0.48 + 0.25 * fine); put(M.cavity, 2, mk, Math.max(0.40 + 0.20 * mid, pan * 0.80)); put(M.river, 3, mk, pan);
  }
  for (let z = -131; z <= -50; z++) for (let x = -36; x <= 28; x++) { const i = (z - C.z0) * C.w + (x - C.x0), s = smooth(0.34, 0.45, stood(x, z) + 0.05 * (noise(x * 0.6, z * 0.6, 45) - 0.5)); if (s <= 0) continue; for (const [A, k, v] of [[M.river, 3, 0.9], [M.cavity, 2, 0.82]]) { const q = Math.round(Math.max(A[i], lerp(A[i], v * 255, s))); A[i] = q; if (mk) mk[i * 4 + k] = q; } }
  for (const t of [T.tex?.normal, T.tex?.mask, T.tex?.core, T.tex?.band]) if (t) t.needsUpdate = true; G.world.vegetation?._em?.clear?.();
}

// ------------------------------------------------------------------ fallen leaves
const blank = () => ({ pos: [], col: [], uv: [], idx: [] });
/** One dry banyan leaf: a hand long, leathery, cupped along the rib and rolled at the tip. Rows from the stalk to the tip: [along, half width]. */
const ROWS = [[-0.5, 0.05], [-0.28, 0.24], [0.02, 0.30], [0.30, 0.20], [0.5, 0.0]];
function leaf(R, O, x, y, z, s, c, far) {
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler((R() - 0.5) * 0.8, R() * 6.283, (R() - 0.5) * 0.8)), cup = 0.10 + R() * 0.45, roll = (R() - 0.35) * 0.9, tw = (R() - 0.5) * 0.8, v = new THREE.Vector3(), flip = R() < 0.4 ? -1 : 1, o = O.pos.length / 3, L = far ? [ROWS[0], ROWS[2], ROWS[4]] : ROWS; let low = 1e9; const P = [];
  for (const [t, w] of L) for (const e of w === 0 ? [0] : [-1, 0, 1]) { const lift = Math.abs(e) * w * cup + roll * t * t * 0.5 + e * w * tw * t; v.set(e * w * (1 - cup * 0.35), lift * flip, t).multiplyScalar(s).applyQuaternion(q); low = Math.min(low, v.y); P.push([v.x, v.y, v.z, e]); }
  for (const [a, b, d, e] of P) { O.pos.push(x + a, y + b - low * 0.85 + 0.003, z + d); const k = e === 0 ? 0.78 : 1 + 0.12 * (R() - 0.5); O.col.push(c[0] * k, c[1] * k, c[2] * k); O.uv.push(0, 0); }
  const m = L.length - 1; for (let r = 0; r < m; r++) { const a = o + r * 3; if (r < m - 1) O.idx.push(a, a + 3, a + 1, a + 1, a + 3, a + 4, a + 1, a + 4, a + 2, a + 2, a + 4, a + 5); else O.idx.push(a, a + 3, a + 1, a + 1, a + 3, a + 2); }
}
/** Spots [x, z, size 0..1] go in, one mesh per 14 m square comes out, with a plainer one for the distance. */
export function leaves(K, spots) {
  const G = K.G, R = K.r, CELL = 14, cells = new Map(); for (const p of spots) { const k = Math.floor(p[0] / CELL) + ',' + Math.floor(p[1] / CELL); let c = cells.get(k); if (!c) cells.set(k, (c = [])); c.push(p); }
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72, side: THREE.DoubleSide }); m.name = 'ch1 litter'; G.mat?.patch?.(m, { surface: 'foliage', translucency: [1, 0.58, 0.22], translucencyAmount: 0.35, macro: 0, detail: 0, dust: 0.25 });
  for (const L of cells.values()) { let X = 0, Z = 0; const A = blank(), B = blank(); for (const [x, z, k] of L) { X += x; Z += z; const s = 0.085 + 0.075 * k, y = K.y(x, z), t = R(), b = 0.7 + R() * 0.6, c = (t < 0.45 ? [0.27, 0.145, 0.055] : t < 0.72 ? [0.38, 0.235, 0.085] : t < 0.93 ? [0.17, 0.088, 0.042] : [0.30, 0.27, 0.09]).map((v) => v * b); leaf(R, A, x, y, z, s, c, false); leaf(R, B, x, y, z, s, c, true); } X /= L.length; Z /= L.length;
    const mk = (O, name) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(O.pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(O.col, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(O.uv, 2)); g.setIndex(O.idx); g.computeVertexNormals(); g.computeBoundingSphere(); return K.mesh(g, m, { shadow: false, name, rt: false }); };
    ctx.near.push({ m: mk(A, 'litter'), far: mk(B, 'litter far'), x: X, z: Z, r: 17, end: 46 }); }
  falling(K, m);
}
/** A few are always on their way down. Each turns about its own long axis, slips sideways at every turn, lies still for a while and starts again from another twig. */
function falling(K, mat) {
  const R = K.r, N = 26, O = blank(); leaf(R, O, 0, 0, 0, 0.125, [0.36, 0.22, 0.08], false); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(O.pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(O.col, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(O.uv, 2)); g.setIndex(O.idx); g.computeVertexNormals();
  const im = new THREE.InstancedMesh(g, mat.clone(), N); K.G.mat?.patch?.(im.material, { surface: 'foliage', translucency: [1, 0.58, 0.22], translucencyAmount: 0.5, macro: 0, detail: 0 }); im.name = 'falling leaves'; im.frustumCulled = false; im.castShadow = false; im.receiveShadow = true; im.userData.noRT = true; im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); K.W.add(im);
  const M = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1), L = [...Array(N)].map(() => ({})), start = (l) => { const a = R() * 6.283, d = 3 + 13 * Math.sqrt(R()); l.x = BAN.x + Math.cos(a) * d; l.z = BAN.z + Math.sin(a) * d; l.y0 = K.y(l.x, l.z) + 0.02; l.h = 6 + 4.5 * R(); l.v = 0.75 + 0.5 * R(); l.w = 2.2 + 2 * R(); l.a = a * 3; l.t = 0; l.rest = 3 + 9 * R(); l.sc = 0.75 + 0.5 * R(); }; for (const l of L) { start(l); l.t = R() * (l.h / l.v + l.rest); }
  ctx.fall = (dt, cam) => { const on = !cam || Math.hypot(cam.x - BAN.x, cam.z - BAN.z) < 62; im.visible = on; if (!on) return; const w = K.G.render?.env?.state?.wind; for (let i = 0; i < L.length; i++) { const l = L[i]; l.t += dt; const T = l.h / l.v, f = Math.min(l.t, T); if (l.t > T + l.rest) { start(l); continue; } const y = l.h - f * l.v, s = Math.min(1, y * 1.6), drift = f * 0.22; p.set(l.x + Math.sin(f * l.w + l.a) * 0.32 + (w?.[0] ?? 1) * drift, l.y0, l.z + Math.cos(f * l.w * 0.7 + l.a) * 0.3 + (w?.[2] ?? 0) * drift); p.y = (y > 0.3 ? l.y0 : K.y(p.x, p.z) + 0.02) + y + 0.07 * Math.abs(Math.cos(f * l.w + l.a)) * s; q.setFromEuler(e.set(Math.sin(f * l.w + l.a) * 0.9 * s + f * l.w * 0.5 * s, l.a + f * 1.1, Math.cos(f * l.w * 0.9) * 0.6 * s)); im.setMatrixAt(i, M.compose(p, q, one.setScalar(l.sc * Math.min(1, l.t * 3, (T + l.rest - l.t) * 2)))); } im.instanceMatrix.needsUpdate = true; };
}
