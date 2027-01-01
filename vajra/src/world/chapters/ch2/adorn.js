// What the people who still fill the lamps hang up: marigold strung between the pillars, mango leaf gone brown, lengths of dyed cotton over the balustrades. Colour that is not stone and not fire.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { GATE, CZ, FLOOR, POOL } from './plan.js';

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _e = new THREE.Euler(), _c = new THREE.Color();
/** One flower head, 1 m across: a ball of ruffles. */
function head(detail, r) { const g = new THREE.IcosahedronGeometry(0.5, detail), P = g.attributes.position; const k = new Map(); for (let i = 0; i < P.count; i++) { const id = [P.getX(i), P.getY(i), P.getZ(i)].map((v) => Math.round(v * 50)).join(); let f = k.get(id); if (!f) k.set(id, (f = 0.84 + r() * 0.3)); P.setXYZ(i, P.getX(i) * f, P.getY(i) * f * 0.72, P.getZ(i) * f); } g.computeVertexNormals(); return g; }
export class Strings {
  constructor(K, name, { detail = 1 } = {}) { this.K = K; this.name = name; this.detail = detail; this.h = []; this.leaf = []; }
  _flower(x, y, z, d, old) { this.h.push([x, y, z, d, old]); }
  /** A hanging chain from a to b. sag metres, d flower size. */
  swag(a, b, sag, d = 0.05, { old = 0.25, drop = 0, every = 0, leaves = false } = {}) {
    const R = this.K.r, L = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), n = Math.max(3, Math.round((L + 2.6 * sag * sag / L) / (d * 0.72))), at = (u) => [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u - sag * 4 * u * (1 - u), a[2] + (b[2] - a[2]) * u], tone = R(); void tone;
    for (let i = 0; i <= n; i++) { const p = at(i / n); this._flower(p[0], p[1], p[2], d * (0.85 + R() * 0.3), R() < old ? 1 : 0); }
    if (every) for (let k = 1, m = Math.round(L / every); k < m; k++) { const p = at(k / m), len = drop * (0.75 + 0.5 * R()); this.fall(p[0], p[1] - d * 0.5, p[2], len, d * 0.9, old); }
    if (leaves) for (let k = 0, m = Math.round(L / 0.085); k < m; k++) { const p = at((k + 0.5) / m); this.leaf.push([p[0], p[1] - d * 0.3, p[2], Math.atan2(b[0] - a[0], b[2] - a[2]) + Math.PI / 2 + (R() - 0.5) * 0.9, 0.75 + R() * 0.5, (R() - 0.5) * 0.5, R()]); }
    return this;
  }
  /** One strand straight down, a bigger head at its foot. */
  fall(x, y, z, len, d = 0.045, old = 0.3) { const R = this.K.r, n = Math.max(2, Math.round(len / (d * 0.72))); for (let i = 0; i < n; i++) this._flower(x + (R() - 0.5) * 0.004, y - i * d * 0.72, z + (R() - 0.5) * 0.004, d * (0.85 + R() * 0.28) * (i === n - 1 ? 1.5 : 1), R() < old ? 1 : 0); return this; }
  build() {
    const K = this.K, G = K.G, R = K.r, M = (o) => G.mat?.patch?.(new THREE.MeshStandardMaterial({ roughness: 0.85, name: 'ch2-' + this.name + o.n, side: o.side || THREE.FrontSide }), { kit: false, macro: 0, detail: 0, wet: 0.3, dust: 0, instanceVar: 0.1, ...o.p }) || new THREE.MeshStandardMaterial();
    const put = (I) => { I.name = 'ch2-' + this.name; I.castShadow = false; I.receiveShadow = true; I.userData.rt = false; I.userData.noRT = true; I.computeBoundingSphere(); K.W.add(I); return I; }, out = [];
    if (this.h.length) { const I = new THREE.InstancedMesh(head(this.detail, R), M({ n: '-flowers', p: { surface: 'foliage', translucency: [1, 0.5, 0.1], translucencyAmount: 0.35 } }), this.h.length); this.h.forEach(([x, y, z, d, old], i) => { I.setMatrixAt(i, _m.compose(_p.set(x, y, z), _q.setFromEuler(_e.set(R() * 0.7, R() * 6.28, R() * 0.7)), _s.setScalar(d))); const v = 0.7 + R() * 0.45; old ? _c.setRGB(0.30 * v, 0.105 * v, 0.028 * v) : R() < 0.72 ? _c.setRGB(0.86 * v, 0.27 * v, 0.012 * v) : _c.setRGB(0.88 * v, 0.44 * v, 0.03 * v); I.setColorAt(i, _c); }); out.push(put(I)); }
    if (this.leaf.length) { // mango leaf, folded along its rib and hung by the stalk
      const N = 4, P = [], X = [], U = []; for (let j = 0; j <= N; j++) { const t = j / N, w = 0.021 * Math.pow(Math.sin(Math.PI * Math.pow(t, 0.72)), 0.8) + (j === N ? 0 : 0.002), y = -t * 0.155, z = 0.012 * Math.sin(t * 2.6); P.push(-w, y, z + w * 0.55, 0, y, z, w, y, z + w * 0.55); U.push(0, t, 0.5, t, 1, t); } for (let j = 0; j < N; j++) { const k = j * 3; X.push(k, k + 3, k + 1, k + 1, k + 3, k + 4, k + 1, k + 4, k + 2, k + 2, k + 4, k + 5); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(X); g.computeVertexNormals();
      const I = new THREE.InstancedMesh(g, M({ n: '-leaves', side: THREE.DoubleSide, p: { surface: 'foliage', translucency: [0.8, 0.8, 0.3], translucencyAmount: 0.4 } }), this.leaf.length); this.leaf.forEach(([x, y, z, a, s, tilt, v], i) => { I.setMatrixAt(i, _m.compose(_p.set(x, y, z), _q.setFromEuler(_e.set(tilt * 0.4, a, tilt, 'YXZ')), _s.setScalar(s))); const k = 0.7 + v * 0.5; v < 0.45 ? _c.setRGB(0.13 * k, 0.115 * k, 0.035 * k) : _c.setRGB(0.19 * k, 0.105 * k, 0.045 * k); I.setColorAt(i, _c); }); out.push(put(I));
    }
    return out;
  }
}
const DYE = { madder: [0.34, 0.050, 0.034], indigo: [0.030, 0.042, 0.090], turmeric: [0.40, 0.20, 0.045], bone: [0.34, 0.285, 0.21] }; // many summers old
/** A length of cotton thrown over a rail: w wide, its front hangs `len`, a hand's breadth behind. Worn thin at the foot. */
export function cloths(K, name, list) {
  const R = K.r, by = {}; for (const { x, y, z, w, len, dye, half, out = 0, rot = 0 } of list) {
    // over the rail: up its back, across the top, then down in folds that open towards the hem
    const nu = 10, nv = 14, P = [], U = [], I = [], a = R() * 9, f = 2.2 + R() * 1.4; for (let j = 0; j <= nv; j++) { const t = j / nv; for (let i = 0; i <= nu; i++) { const u = i / nu * 2 - 1, s = Math.max(0, (j - 2) / (nv - 2)), nar = 1 - 0.10 * Math.sin(s * 2.6) - 0.05 * s, fold = (0.006 + 0.055 * s) * (1 + Math.sin(u * f * 2.4 + a + s * 1.3)) * 0.8 + 0.018 * s * Math.sin(u * 9 + a * 2); P.push(u * w / 2 * nar, j === 0 ? -0.24 - 0.05 * Math.sin(u * 2 + a) : 0.008 - s * len * (1 + 0.025 * Math.sin(u * 3 + a)) - (j === nv ? 0.05 * R() : 0), j === 0 ? -half - 0.03 : j === 1 ? -half - 0.006 : half + 0.01 + (j === 2 ? 0 : fold + out * Math.min(1, s * 2.6))); U.push(u * w / 2, t * (len + 0.4)); } }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const k = j * (nu + 1) + i; I.push(k, k + nu + 1, k + 1, k + 1, k + nu + 1, k + nu + 2); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); g.computeVertexNormals(); g.rotateY(rot); g.translate(x, y, z); (by[dye] ||= []).push(g); }
  for (const d in by) { const c = DYE[d], m = K.G.mat?.get?.('cloth_cotton', { use: 'ch2cloth-' + d, color: new THREE.Color().setRGB(...c).multiplyScalar(1.25), side: THREE.DoubleSide, vUp: true, kit: false }) || new THREE.MeshStandardMaterial({ side: THREE.DoubleSide }), o = K.mesh(mergeGeometries(by[d]), m, { shadow: true }); o.name = 'ch2-' + name + '-' + d; o.geometry.computeBoundingSphere(); }
}
/** What has fallen from the strings: petals, and here and there a whole head. spots [[x, z, radius, petals, heads, y | (x, z) => y]] */
function fallen(K, spots) {
  const R = K.r, N = 3, P = [], X = []; for (let j = 0; j <= N; j++) { const t = j / N, w = 0.5 * Math.sin(Math.PI * (0.12 + 0.8 * t)), y = 0.22 * t * t; P.push(-w, y + 0.12 * w, t - 0.5, w, y + 0.12 * w, t - 0.5); } for (let j = 0; j < N; j++) { const k = j * 2; X.push(k, k + 2, k + 1, k + 1, k + 2, k + 3); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Array(P.length / 3 * 2).fill(0), 2)); g.setIndex(X); g.computeVertexNormals(); let n = 0; for (const s of spots) n += s[3];
  const m = K.G.mat?.patch?.(new THREE.MeshStandardMaterial({ name: 'ch2-petals', roughness: 0.8, side: THREE.DoubleSide }), { kit: false, macro: 0, detail: 0, wet: 0.3, dust: 0, surface: 'foliage', translucency: [1, 0.5, 0.1], translucencyAmount: 0.3 }) || new THREE.MeshStandardMaterial(), I = new THREE.InstancedMesh(g, m, n), h = new Strings(K, 'heads', { detail: 0 }); let i = 0;
  for (const [x, z, r, np, nh, y] of spots) { const at = (q) => { const a = R() * 6.283, d = r * Math.pow(R(), q); return [x + Math.cos(a) * d, z + Math.sin(a) * d]; }, Y = (a, b) => (typeof y === 'function' ? y(a, b) : y);
    for (let k = 0; k < np; k++) { const [a, b] = at(0.7), v = 0.65 + R() * 0.5, s = 0.022 + R() * 0.014; I.setMatrixAt(i, _m.compose(_p.set(a, Y(a, b) + 0.005, b), _q.setFromEuler(_e.set((R() - 0.5) * 0.5, R() * 6.28, (R() - 0.5) * 0.5, 'YXZ')), _s.set(s * 0.8, s, s * 1.15))); const t = R(); t < 0.3 ? _c.setRGB(0.32 * v, 0.12 * v, 0.03 * v) : t < 0.75 ? _c.setRGB(0.84 * v, 0.27 * v, 0.014 * v) : _c.setRGB(0.88 * v, 0.46 * v, 0.03 * v); I.setColorAt(i++, _c); }
    for (let k = 0; k < nh; k++) { const [a, b] = at(0.6), d = 0.05 + R() * 0.014; h._flower(a, Y(a, b) + d * 0.3, b, d, R() < 0.45 ? 1 : 0); } }
  I.name = 'ch2-petals'; I.castShadow = false; I.receiveShadow = true; I.userData.rt = false; I.userData.noRT = true; I.computeBoundingSphere(); K.W.add(I); h.build();
}
/** Front of the pavilion: pillars every 24/7 m, a balustrade between them at 1 m, the oriels a metre further out. */
const BAY = 24 / 7, FRONT = { y: 0.922, z: -201.25, half: 0.085, out: 0 }, ORIEL = { y: 0.861, z: -200.3, half: 0.065, out: 0.11 }; // the rails: top over the floor, middle, half their depth
export function adorn(K, ctx) {
  // the gate: one string across the opening with strands hanging from it, one over each pillar
  const z = GATE.z - 1.3 + 0.4, g = new Strings(K, 'gate'); g.swag([-1.5, 4.5, z], [1.5, 4.5, z], 0.3, 0.056, { drop: 0.34, every: 0.3, leaves: true }); for (const s of [-1, 1]) { g.swag([s * 1.5, 4.5, z], [s * 2.92, 4.52, z], 0.2, 0.056, { drop: 0.42, every: 0.34, leaves: true }); g.fall(s * 1.5, 4.48, z + 0.02, 1.25, 0.056); g.fall(s * 2.92, 4.5, z + 0.02, 0.85, 0.056); } g.build();
  // the terrace: a string from post to post along the parapet, the last colour before the water
  const t = new Strings(K, 'terrace', { detail: 0 }); for (let i = -4; i < 4; i++) { const old = K.r() < 0.3 ? 0.9 : 0.25; if (K.r() < 0.12) { t.fall(i * 3 + 0.1, -3.05, -200.9, 0.9, 0.08, 0.8); continue; } t.swag([i * 3 + 0.04, -3.02, -200.9], [i * 3 + 2.96, -3.02, -200.9], 0.34 + K.r() * 0.1, 0.085, { old }); } t.build();
  // the gallery: over the five open bays, seen from inside against the well and from the well against her fire
  const h = new Strings(K, 'gallery', { detail: 0 }); for (const i of [-3, -1, 0, 1, 3]) h.swag([(i - 0.5) * BAY + 0.16, -9.22, -200.98], [(i + 0.5) * BAY - 0.16, -9.22, -200.98], 0.3, 0.062, { old: 0.5, every: 0.62, drop: 0.3 }); h.build();
  // cotton, dyed in the three colours the country has
  cloths(K, 'cloth', [[-3, -8, 1, 'madder', 0.84, 1.7], [0, -8, 1, 'indigo', 0.84, 1.35], [2, -8, 0, 'bone', 1.7, 1.2], [-2, -12, 1, 'turmeric', 0.84, 1.5], [3, -12, 0, 'madder', 1.5, 1.2], [0, -16, 1, 'madder', 0.84, 1.6], [-3, -16, 0, 'indigo', 1.8, 1.3], [2, -20, 1, 'bone', 0.84, 1.25], [1, -20, 0, 'turmeric', 1.3, 1.1]].map(([b, y, oriel, dye, w, len]) => { const q = oriel ? ORIEL : FRONT, j = K.r() - 0.5; return { x: b * BAY + (oriel ? 0 : j * 0.8), y: y + q.y, z: q.z, half: q.half, out: q.out, w, len, dye }; }));
  // the way in, the first lamps, the steps of the pool, the serpent's feet: where hands let go of them
  const F = FLOOR + 0.012, L1 = -3.985, edge = (x, z) => { const q = Math.max(Math.abs(x), Math.abs(z - CZ)) - POOL.half; return q < 0 ? -40 : q < 0.52 ? FLOOR + 0.502 : q < 0.84 ? FLOOR + 0.282 : F; };
  fallen(K, [[0, -151.9, 1.5, 70, 9, ctx.top], [0.3, -148.6, 2.2, 40, 3, ctx.top], [-0.4, -153.9, 1.3, 26, 2, ctx.top], [-6.9, -153.9, 0.9, 22, 3, ctx.top], [-5.9, -157.5, 1.0, 20, 2, L1], [-24.6, -158.0, 1.2, 26, 3, L1], [0, -208.0, 2.2, 46, 6, -11.975], [0.4, -176.2, 2.0, 46, 5, edge], [-7.2, -176.6, 1.4, 30, 3, edge], [8.1, -185.5, 1.3, 26, 2, edge], [-8.2, -190.6, 1.4, 26, 3, edge], [3.0, -193.6, 1.7, 34, 4, edge], [14.1, -171.5, 1.0, 24, 3, F], [0.6, -171.6, 2.6, 34, 2, F], [0, -211.6, 2.4, 40, 4, -3.975], [0, -217.2, 1.6, 30, 3, ctx.top]]);
  // the arcade at the bottom: the carriers' pots, still standing in line for water
  for (const [id, x, z, r, k = 1] of [['pots_a', -9.7, -204.2, 0.3], ['pots_b', -6.6, -204.25, 2.9, 0.92], ['water_trough_dry', -3.1, -204.3, 0.04], ['pots_a', 2.7, -204.25, 3.5, 0.95], ['pots_b', 6.2, -204.2, 0.5], ['firewood', 9.9, -204.1, 0.2, 0.9]]) K.p('kit_ashram/' + id, x, FLOOR + 0.02, z, r, { scale: k, tint: [0.96, 0.9, 0.86] });
  K.rubble(-11.2, -202.0, FLOOR + 0.02, 3, 0.5, { s: 0.35, collide: false }); K.weeds(11.3, -204.4, FLOOR + 0.02, 3, 0.35, ['nature/fern_a']);
}

