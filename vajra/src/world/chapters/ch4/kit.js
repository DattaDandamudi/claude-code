// Vocabulary of the mountain: kit pieces that find the ground by themselves, and dry masonry laid block by block where a landing has to stand out of the slope.
import * as THREE from 'three';
import { makeRng } from '../../../core/rng.js';
import { at, ctx } from './plan.js';

const V3 = THREE.Vector3, UP = new V3(0, 1, 0), full = (id) => (id.includes('/') ? id : id.startsWith('cliff_') ? 'nature_cliffs/' + id : 'kit_temple/' + id), lerp = (a, b, t) => a + (b - a) * t;
/** The stone they built with up here: cold grey, close-grained, cut by hand. */
export const STONE = { triplanar: true, color: [2.05, 2.12, 2.25], normalScale: 1.25, macro: 0.5, detail: 0.35, dust: 0.3, dirtColor: [0.40, 0.42, 0.46] };
export const rgb = (r, g, b) => new THREE.Color().setRGB(r, g, b);

// ---------------------------------------------------------------------------------------------------------------- one dressed block: a warped box with chamfers. Topology is worked out once.
const TOPO = (() => {
  const ids = new Map(), V = [], F = [], id = (a, s, c) => { const k = `${a},${s},${c}`; if (!ids.has(k)) { ids.set(k, V.length); V.push([a, s, c]); } return ids.get(k); }; // c: three corner signs
  const pos = ([a, s, c]) => [0, 1, 2].map((i) => c[i] * (i === a ? 1 : 0.8)), tri = (p, q, r) => { const A = pos(V[p]), B = pos(V[q]), C = pos(V[r]), n = [(B[1] - A[1]) * (C[2] - A[2]) - (B[2] - A[2]) * (C[1] - A[1]), (B[2] - A[2]) * (C[0] - A[0]) - (B[0] - A[0]) * (C[2] - A[2]), (B[0] - A[0]) * (C[1] - A[1]) - (B[1] - A[1]) * (C[0] - A[0])], m = [A[0] + B[0] + C[0], A[1] + B[1] + C[1], A[2] + B[2] + C[2]]; return n[0] * m[0] + n[1] * m[1] + n[2] * m[2] > 0 ? [p, q, r] : [p, r, q]; };
  const co = (a, s, b, sb, c, sc) => { const o = [0, 0, 0]; o[a] = s; o[b] = sb; o[c] = sc; return o; }, faces = [], rest = [];
  for (let a = 0; a < 3; a++) for (const s of [-1, 1]) { const b = (a + 1) % 3, c = (a + 2) % 3, q = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) => id(a, s, co(a, s, b, u, c, v))); faces.push({ a, s, q }); }
  for (let c = 0; c < 3; c++) { const a = (c + 1) % 3, b = (c + 2) % 3; for (const sa of [-1, 1]) for (const sb of [-1, 1]) { const q = [[a, sa, -1], [a, sa, 1], [b, sb, 1], [b, sb, -1]].map(([f, s, k]) => id(f, s, co(a, sa, b, sb, c, k))); rest.push(tri(q[0], q[1], q[2]), tri(q[0], q[2], q[3])); } }
  for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) { const c = [x, y, z]; rest.push(tri(id(0, x, c), id(1, y, c), id(2, z, c))); }
  return { V, faces: faces.map((f) => ({ ...f, tris: [tri(f.q[0], f.q[1], f.q[2]), tri(f.q[0], f.q[2], f.q[3])] })), rest };
})();

const SIDES = [[[1, 0, 0], [0, 1, 0], [0, 0, 1]], [[-1, 0, 0], [0, 0, 1], [0, 1, 0]], [[0, 1, 0], [0, 0, 1], [1, 0, 0]], [[0, 0, 1], [1, 0, 0], [0, 1, 0]], [[0, 0, -1], [0, 1, 0], [1, 0, 0]]];
/** Collects blocks, gives one mesh. Vertex colour is wear data for the kit materials: occlusion, worn edge, dirt. */
export class Masonry {
  constructor(r) { this.r = r; this.P = []; this.N = []; this.C = []; this.I = []; this.S = []; this.n = 0; }
  /** centre, half sizes along (right, up, back), right hand vector [x, z]. hero: the face people look at gets worn edges and a slightly dished middle. */
  block(x, y, z, hx, hy, hz, rx, rz, { bev = 0.035, jit = 0.03, ao = 1, dirt = 0.25, hero = 'y+', tilt = 0 } = {}) {
    this.S.push(x, y, z, hx, hy, hz, rx, rz); const r = this.r, J = {}, { P, N, C, I } = this, h = [hx, hy, hz], base = P.length / 3, b = Math.min(bev * (0.7 + r() * 0.8), hx * 0.5, hy * 0.5, hz * 0.5), tx = (r() - 0.5) * tilt, tz = (r() - 0.5) * tilt, ha = hero[0] === 'x' ? 0 : hero[0] === 'y' ? 1 : 2, hs = hero[1] === '-' ? -1 : 1;
    const put = (l, nl, c) => { const ly = l[1] + l[0] * tx + l[2] * tz; P.push(x + l[0] * rx - l[2] * rz, y + ly, z + l[0] * rz + l[2] * rx); N.push(nl[0] * rx - nl[2] * rz, nl[1], nl[0] * rz + nl[2] * rx); C.push(c[0], c[1], c[2], 1); }; // right = (rx, rz), back = (-rz, rx)
    for (const [a, s, c] of TOPO.V) { const k = c.join(), j = (J[k] ||= [(r() - 0.5) * jit * 2, (r() - 0.5) * jit, (r() - 0.5) * jit * 2]), l = [0, 1, 2].map((i) => c[i] * (i === a ? h[i] : h[i] - b) + j[i]), n = [0, 0, 0]; n[a] = s; const low = c[1] < 0 ? 0.72 : 1; put(l, n, [ao * low * (a === ha && s === hs ? 0.92 : 0.66), a === ha && s === hs ? 0.75 : 0.35, dirt * (c[1] < 0 ? 1.5 : 0.8)]); }
    for (const f of TOPO.faces) {
      if (f.a === 1 && f.s < 0) continue; // nobody sees the underside
      if (f.a !== ha || f.s !== hs) { for (const t of f.tris) I.push(base + t[0], base + t[1], base + t[2]); continue; }
      const q = f.tris[0][1] === f.q[1] ? f.q : [f.q[0], f.q[3], f.q[2], f.q[1]], o = P.length / 3, m = Math.min(0.10, b * 2.2), n = [0, 0, 0]; n[ha] = hs; // the four corners, counter-clockwise from outside
      for (const k of q) { const c = TOPO.V[k][2], j = J[c.join()], l = [0, 1, 2].map((i) => (i === ha ? hs * (h[i] - 0.006 - r() * 0.008) : c[i] * Math.max(0.02, h[i] - b - m)) + j[i]); put(l, n, [ao, 0.05, dirt * r()]); }
      for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; I.push(base + q[i], base + q[j], o + j, base + q[i], o + j, o + i); } I.push(o, o + 1, o + 2, o, o + 2, o + 3);
    }
    for (const t of TOPO.rest) I.push(base + t[0], base + t[1], base + t[2]); this.n++;
  }
  geometry() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.N, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.C, 4)); const uv = new Float32Array(this.P.length / 3 * 2); for (let i = 0; i < uv.length / 2; i++) { uv[i * 2] = this.P[i * 3] + this.P[i * 3 + 2]; uv[i * 2 + 1] = this.P[i * 3 + 1]; } g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(this.I); return g; }
  /** What stands in for the work once nobody is near enough to see a chamfer in it: a plain box for every block, ten triangles instead of fifty. */
  plain() {
    const { S } = this, n = S.length / 8, P = new Float32Array(n * 60), N = new Float32Array(n * 60), C = new Float32Array(n * 80), I = new Uint32Array(n * 30);
    for (let i = 0, v = 0, t = 0; i < n; i++) { const [x, y, z, hx, hy, hz, rx, rz] = S.slice(i * 8, i * 8 + 8); for (const [A, B, D] of SIDES) { // normal, then two edges whose cross product it is
      const nx = A[0] * rx - A[2] * rz, nz = A[0] * rz + A[2] * rx, top = A[1] > 0, b = v; for (const [p, q] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const a = (A[0] + B[0] * p + D[0] * q) * (hx - 0.006), h = (A[1] + B[1] * p + D[1] * q) * (hy - 0.006), d = (A[2] + B[2] * p + D[2] * q) * (hz - 0.006); P.set([x + a * rx - d * rz, y + h, z + a * rz + d * rx], v * 3); N.set([nx, A[1], nz], v * 3); C.set(top ? [0.95, 0.12, 0.14, 1] : [h < 0 ? 0.56 : 0.76, 0.35, h < 0 ? 0.32 : 0.2, 1], v * 4); v++; }
      I.set([b, b + 1, b + 2, b, b + 2, b + 3], t); t += 6; } }
    const g = new THREE.BufferGeometry(), uv = new Float32Array(n * 40); for (let i = 0; i < n * 20; i++) { uv[i * 2] = P[i * 3] + P[i * 3 + 2]; uv[i * 2 + 1] = P[i * 3 + 1]; } for (const [k, a, w] of [['position', P, 3], ['normal', N, 3], ['color', C, 4], ['uv', uv, 2]]) g.setAttribute(k, new THREE.BufferAttribute(a, w)); g.setIndex(new THREE.BufferAttribute(I, 1)); g.computeBoundingSphere(); return g;
  }
}

export class Kit {
  constructor(G, seed) { this.G = G; this.W = G.world; this.T = G.world.terrain; this.r = makeRng(seed); this.blocks = 0; }
  y(x, z) { return this.T?.heightAt ? this.T.heightAt(x, z) : 0; }
  /** Mountain stone: cold grey, never twice the same. */
  tone(k = 0.1, [a, b, c] = [1, 1, 1]) { const r = this.r, v = 1 + (r() * 2 - 1) * k, h = (r() * 2 - 1) * 0.03; return [a * v * (1 + h), b * v, c * v * (1 - h)]; }
  p(id, x, y, z, rotY = 0, o = {}) { return this.W.place(full(id), { pos: [x, y, z], tint: this.tone(), ...(o.rot ? {} : { rotY }), ...o }); }
  /** On the ground. sink buries it, tilt [x, z] leans it. */
  g(id, x, z, rotY = 0, { y = 0, sink = 0, tilt, ...o } = {}) { const a = { pos: [x, this.y(x, z) + y - sink, z], tint: this.tone(), ...o }; if (tilt) a.rot = [tilt[0], rotY, tilt[1]]; else a.rotY = rotY; return this.W.place(full(id), a); }
  /** Laid along the slope. */
  lay(id, x, z, rotY = 0, { scale = 1, sink = 0, k = 1, ...o } = {}) { const n = this.T?.normalAt ? this.T.normalAt(x, z, new V3()) : UP.clone(), q = new THREE.Quaternion().setFromUnitVectors(UP, n.lerp(UP, 1 - k).normalize()).multiply(new THREE.Quaternion().setFromAxisAngle(UP, rotY)), s = Array.isArray(scale) ? new V3(...scale) : new V3(scale, scale, scale); return this.W.place(full(id), { matrix: new THREE.Matrix4().compose(new V3(x, this.y(x, z) - sink, z), q, s), tint: this.tone(), ...o }); }

  // ---------------------------------------------------------------------------------------------------------- rock
  /** A piece of cliff. face: where its good side looks. It stands as deep as the lowest ground under it asks for. */
  cliff(id, x, z, face, { s = 1, sink = 0.5, tint = [0.50, 0.58, 0.68], tilt = [0, 0], top, ...o } = {}) {
    const k = Array.isArray(s) ? s : [s, s, s], c = Math.cos(face), n = Math.sin(face), w = 4.6 * k[0], d = 2.6 * k[2]; let y = 1e9; for (const [a, b] of [[-w, d], [0, d], [w, d], [-w, -d], [w, -d]]) y = Math.min(y, this.y(x + a * c + b * n, z - a * n + b * c)); const H = { cliff_a: 8.25, cliff_b: 7.36, cliff_c: 12.2, cliff_d: 6.6 }[id] * k[1]; y -= sink; if (top !== undefined) y = Math.min(y, top - H);
    return this.W.place(full(id), { pos: [x, y, z], rot: [tilt[0], face, tilt[1]], scale: k, tint: this.tone(0.1, tint), ...o });
  }
  /** Loose rock of hand, head and ox size, biggest first. */
  rocks(x, z, n = 5, r = 1.6, { s = 1, big = 0.5, y } = {}) {
    const R = this.r; for (let i = 0; i < n; i++) { const a = R() * 6.283, d = r * Math.sqrt(R()) * (0.3 + 0.7 * i / n), px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d, o = { tint: this.tone(0.12, [0.62, 0.62, 0.66]), ...(y !== undefined ? {} : {}) }; if (R() < big * (1 - i / n)) { const k = s * (0.35 + R() * 0.5); this.at(R.pick(['nature/boulder_b', 'nature/boulder_d', 'nature/boulder_a']), px, pz, R() * 6.283, y, { scale: k, sink: 0.25 * k, tilt: [R() * 0.3 - 0.15, R() * 0.3 - 0.15], ...o }); } else this.at('nature/rocks_small_' + R.pick(['a', 'b']), px, pz, R() * 6.283, y, { scale: s * (0.6 + R() * 0.9), sink: 0.03, collide: false, ...o }); }
  }
  /** On a built floor at y, or on the ground when y is undefined. */
  at(id, x, z, rotY, y, o = {}) { if (y === undefined) return this.g(id, x, z, rotY, o); const { sink = 0, tilt, ...q } = o; return this.p(id, x, y - sink, z, rotY, tilt ? { ...q, rot: [tilt[0], rotY, tilt[1]] } : q); }
  scree(x, z, s = 1, o = {}) { return this.lay('nature/scree_a', x, z, this.r() * 6.283, { scale: s, sink: 0.10 * s, collide: false, tint: this.tone(0.1, [0.62, 0.62, 0.66]), ...o }); }
  tufts(x, z, n = 4, r = 0.9, y) { const R = this.r; for (let i = 0; i < n; i++) { const a = R() * 6.283, d = r * Math.sqrt(R()); this.at('nature/' + R.pick(['grass_dry_a', 'grass_dry_b', 'grass_dry_a', 'shrub_dry_b']), x + Math.cos(a) * d, z + Math.sin(a) * d, R() * 6.283, y, { scale: 0.55 + R() * 0.6, sink: 0.02, collide: false, castShadow: false, tint: [0.72, 0.74, 0.78] }); } }
  cairn(x, z, s = 1, y) { const R = this.r; return this.at('kit_baori/cairn', x, z, R() * 6.283, y, { scale: [s * (0.9 + R() * 0.2), s * (0.9 + R() * 0.25), s * (0.9 + R() * 0.2)], sink: 0.04 }); }
  /** Clay lamps set down by hand, some of them still burning. */
  lamps(x, z, n = 4, r = 0.4, { y, lit = 0.6, s = 1.7, light = true } = {}) { const R = this.r; for (let i = 0; i < n; i++) { const a = i / n * 6.283 + R() * 0.9, d = r * (0.3 + 0.7 * R()); this.at('kit_temple/diya', x + Math.cos(a) * d, z + Math.sin(a) * d, R() * 6.283, y, { scale: s * (0.9 + 0.3 * R()), tint: [1, 1, 1], lamps: R() < lit && light, collide: false }); } }

  // ---------------------------------------------------------------------------------------------------------- built things
  mesh(geo, mat, { name, shadow = true, rt = true, pos } = {}) { const m = new THREE.Mesh(geo, mat); m.castShadow = shadow; m.receiveShadow = true; if (name) m.name = name; if (pos) m.position.set(...pos); if (!rt) m.userData.noRT = true; this.W.add(m); return m; }
  /** Masonry as a mesh. Near by it throws its own shadow, from further off that of plain boxes (see `shades`). */
  masonry(M, name) { const m = this.mesh(M.geometry(), this.stone, { name }), c = new THREE.Mesh(M.plain(), m.material); c.name = name + ' shade'; c.layers.set(3); c.castShadow = c.receiveShadow = true; c.userData.noRT = true; m.geometry.computeBoundingSphere(); this.W.add(c); (ctx.shades ||= []).push([m, c]); this.blocks += M.n; return m; }
  get stone() { return this.G.mat?.get?.('granite_dark', { use: 'ch4stone', ...STONE }) || new THREE.MeshStandardMaterial({ color: 0x7c776e }); }
  solid(geo, matrix, o = {}) { return this.G.physics?.addStatic?.(geo, matrix, { surface: 'stone', chapter: 4, ...o }); }
  /** A box in a frame: s0..s1 along, u0..u1 across, y0..y1. */
  box(F, s0, s1, u0, u1, y0, y1, o) { const [x, z] = at(F, (s0 + s1) / 2, (u0 + u1) / 2); return this.solid(new THREE.BoxGeometry(u1 - u0, y1 - y0, s1 - s0), new THREE.Matrix4().makeRotationY(F.yaw).setPosition(x, (y0 + y1) / 2, z), o); }
  /** One flight of the wind stair. */
  flight(F, s, run, y0, y1, wide = 1.2) { const [x, z] = at(F, s + run / 2, 0); return this.p('kit_baori/stair_wind_5', x, y0, z, F.yaw, { scale: [wide, (y1 - y0) / 3, run / 5.4], tint: this.tone(0.07) }); }
  /** Courses of stone down the line a-b, facing n, from top(t) to below the ground. */
  wall(M, a, b, n, top, { depth = 0.34, batter = 0.035, lip = 0.07, low } = {}) {
    const R = this.r, L = Math.hypot(b[0] - a[0], b[1] - a[1]), t = [(b[0] - a[0]) / L, (b[1] - a[1]) / L], topAt = typeof top === 'function' ? top : () => top, foot = low || ((x, z) => Math.min(this.y(x, z), this.y(x + n[0] * 0.5, z + n[1] * 0.5)) - 0.45); let y = 0, k = 0; const rx = n[1], rz = -n[0]; // right hand for somebody whose back is the outward face: back = (-rz, rx) = n
    let min = 1e9, max = -1e9; for (let i = 0; i <= 8; i++) { const x = a[0] + t[0] * L * i / 8, z = a[1] + t[1] * L * i / 8; min = Math.min(min, foot(x, z)); max = Math.max(max, topAt(i / 8 * L)); }
    for (y = max; y > min; k++) { const h = k ? R.range(0.34, 0.60) : 0.24; let s = -R.range(0, 0.3); while (s < L) { const w = k ? R.range(0.55, 1.45) : R.range(0.8, 1.7), e = Math.min(L, s + w), m = Math.max(0, s), c = (m + e) / 2, x = a[0] + t[0] * c, z = a[1] + t[1] * c, yy = y - (max - topAt(c)); s += w; if (e - m < 0.16 || yy < foot(x, z)) continue; const out = (k ? R.range(-0.05, 0.05) + batter * Math.min(k, 5) : lip) - depth; M.block(x + n[0] * out, yy - h / 2, z + n[1] * out, (e - m) / 2 - 0.006, h / 2 - 0.005, depth, rx, rz, { hero: 'z+', ao: k ? 0.9 - Math.min(0.25, k * 0.03) : 1, dirt: 0.2 + Math.min(0.5, k * 0.05), jit: 0.035, bev: 0.045 }); } y -= h; }
  }
  /** A built landing: flagstones on retaining walls. walls: which sides need one, of 'f' front (down the stair) 'b' back 'l' 'r'. */
  deck(F, s0, s1, u0, u1, top, { walls = 'flr', name = 'landing', worn = 0.02, skip } = {}) {
    const R = this.r, M = new Masonry(R), c = (s, u) => at(F, s, u), [rx, rz] = F.r; for (let s = s0; s < s1 - 0.05;) { let d = R.range(0.75, 1.25); if (s1 - s - d < 0.5) d = s1 - s; let u = u0 - R.range(0, 0.5); while (u < u1) { const w = R.range(0.7, 1.7), a = Math.max(u0, u), b = Math.min(u1, u + w); u += w; if (b - a < 0.2) continue; const [x, z] = c(s + d / 2, (a + b) / 2); if (skip?.(x, z, s + d / 2, (a + b) / 2)) continue; M.block(x, top - 0.14 - R() * worn, z, (b - a) / 2 - 0.008, 0.14, d / 2 - 0.008, rx, rz, { hero: 'y+', tilt: 0.012, jit: 0.02, dirt: 0.25 + 0.3 * R() }); } s += d; }
    const n = (v, k) => [v[0] * k, v[1] * k], T = top - 0.02; if (walls.includes('f')) this.wall(M, c(s0, u0), c(s0, u1), n(F.d, -1), T); if (walls.includes('b')) this.wall(M, c(s1, u0), c(s1, u1), n(F.d, 1), T); if (walls.includes('l')) this.wall(M, c(s0, u0), c(s1, u0), n(F.r, -1), T); if (walls.includes('r')) this.wall(M, c(s0, u1), c(s1, u1), n(F.r, 1), T);
    let low = 1e9; for (const s of [s0, (s0 + s1) / 2, s1]) for (const u of [u0, 0, u1]) low = Math.min(low, this.y(...c(s, u))); this.box(F, s0, s1, u0, u1, Math.min(low - 0.5, top - 0.6), top); return this.masonry(M, 'ch4 ' + name);
  }
  /** A low wall along a-b standing on y(t). gaps: [from, to] in metres, fallen out. */
  parapet(a, b, y, { h = 0.85, thick = 0.24, gaps = [], name = 'parapet' } = {}) {
    const R = this.r, M = new Masonry(R), L = Math.hypot(b[0] - a[0], b[1] - a[1]), t = [(b[0] - a[0]) / L, (b[1] - a[1]) / L], rx = t[0], rz = t[1], Y = typeof y === 'function' ? y : () => y; let s = 0; const ok = (c) => !gaps.some(([p, q]) => c > p && c < q);
    for (let k = 0, hh = 0; hh < h - 0.05; k++) { const ch = Math.min(R.range(0.26, 0.42), h - hh), top = hh + ch > h - 0.12; s = -R.range(0, 0.4); while (s < L) { const w = R.range(0.5, 1.25), m = Math.max(0, s), e = Math.min(L, s + w), c = (m + e) / 2; s += w; if (e - m < 0.18 || !ok(c) || (top && R() < 0.22)) continue; const near = gaps.some(([p, q]) => c > p - 0.9 * k && c < q + 0.9 * k); if (near && k) continue; M.block(a[0] + t[0] * c, Y(c) + hh + ch / 2 - 0.02, a[1] + t[1] * c, (e - m) / 2 - 0.006, ch / 2, thick + (top ? 0.05 : 0), rx, rz, { hero: top ? 'y+' : 'z+', jit: 0.04, bev: 0.05, dirt: 0.3, tilt: 0.03 }); } hh += ch; }
    let from = 0; for (const [p, q] of [...gaps, [L, L]]) { if (p - from > 0.4) { const c = (from + p) / 2; const x = a[0] + t[0] * c, z = a[1] + t[1] * c, y0 = Y(from), y1 = Y(p), pitch = Math.atan2(y1 - y0, p - from), q2 = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(new V3(t[0], 0, t[1]), UP, new V3(-t[1], 0, t[0]))).multiply(new THREE.Quaternion().setFromAxisAngle(new V3(0, 0, 1), pitch)); this.solid(new THREE.BoxGeometry(p - from, h, thick * 2), new THREE.Matrix4().compose(new V3(x, (y0 + y1) / 2 + h / 2, z), q2, new V3(1, 1, 1))); } from = q; }
    return this.masonry(M, 'ch4 ' + name);
  }
}
export { lerp };
/** Which of the two throws the shadow (from eleven metres on the plain one) and which is seen (from 42). The renderer hands out its depth material to what throws one at first sight, so the pair shares it. */
export function shades(cam) {
  for (const p of ctx.shades || []) {
    const [m, c] = p, s = m.geometry.boundingSphere, d = s.center.distanceTo(cam.position) - s.radius, near = d < 11, far = d > (p.far ? 40 : 42); if (far !== !!p.far) { p.far = far; m.layers.set(far ? 3 : 0); c.layers.set(far ? 0 : 3); }
    if (m.castShadow === near && c.castShadow !== near) continue; m.castShadow = near; c.castShadow = !near; const k = m.customDepthMaterial || c.customDepthMaterial; if (k) m.customDepthMaterial = c.customDepthMaterial = k;
  }
}
