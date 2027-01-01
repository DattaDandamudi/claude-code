// Vocabulary for earth, dust and dead things: kit pieces that find the ground by themselves, river banks, drifts, mud plates, fish bones.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { makeRng } from '../../../core/rng.js';

const V3 = THREE.Vector3, clamp = (v, a, b) => (v < a ? a : v > b ? b : v), lerp = (a, b, t) => a + (b - a) * t, smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const h2 = (x, y, s) => { let v = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s, 1274126177); v = Math.imul(v ^ (v >>> 13), 1274126177); return ((v ^ (v >>> 16)) >>> 0) / 4294967296; };
export const noise = (x, y, s = 1) => { const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g); return (h2(i, j, s) * (1 - u) + h2(i + 1, j, s) * u) * (1 - v) + (h2(i, j + 1, s) * (1 - u) + h2(i + 1, j + 1, s) * u) * v; };
const fbm = (x, y, s) => noise(x, y, s) * 0.55 + noise(x * 2.1, y * 2.1, s + 7) * 0.28 + noise(x * 4.3, y * 4.3, s + 13) * 0.17;
/** Library materials take a THREE.Color; an array would be read as white. */
export const rgb = (r, g, b) => new THREE.Color().setRGB(r, g, b);
const full = (id) => (id.includes('/') ? id : 'kit_ashram/' + id);

export class Kit {
  constructor(G, seed) { this.G = G; this.W = G.world; this.T = G.world.terrain; this.r = makeRng(seed); }
  y(x, z) { return this.T?.heightAt ? this.T.heightAt(x, z) : 0; }
  /** Nothing made by hand has one colour. */
  tone(k = 0.1, warm = 0) { const r = this.r, v = 1 + (r() * 2 - 1) * k, h = (r() * 2 - 1) * 0.03 + warm; return [v * (1 + h), v, v * (1 - h)]; }
  /** A piece on the ground. o.y lifts it, o.sink buries it, o.tilt [x, z] leans it, the rest goes to world.place. */
  p(id, x, z, rotY = 0, { y = 0, sink = 0, tilt, ...o } = {}) { const a = { pos: [x, this.y(x, z) + y - sink, z], tint: this.tone(), ...o }; if (tilt) a.rot = [tilt[0], rotY, tilt[1]]; else a.rotY = rotY; return this.W.place(full(id), a); }
  /** Lay it along the slope of the ground. */
  lay(id, x, z, rotY = 0, { scale = 1, sink = 0, k = 1, ...o } = {}) { const n = this.T?.normalAt ? this.T.normalAt(x, z, new V3()) : new V3(0, 1, 0), q = new THREE.Quaternion().setFromUnitVectors(new V3(0, 1, 0), n.lerp(new V3(0, 1, 0), 1 - k).normalize()).multiply(new THREE.Quaternion().setFromAxisAngle(new V3(0, 1, 0), rotY)), s = Array.isArray(scale) ? new V3(...scale) : new V3(scale, scale, scale); return this.W.place(full(id), { matrix: new THREE.Matrix4().compose(new V3(x, this.y(x, z) - sink, z), q, s), tint: this.tone(), ...o }); }
  ring(n, r, fn, { from = 0, to = Math.PI * 2, wob = 0 } = {}) { for (let i = 0; i < n; i++) { const a = from + (to - from) * (i + 0.5) / n + (this.r() - 0.5) * wob, q = r * (1 + (this.r() - 0.5) * wob * 0.4); fn(Math.sin(a) * q, Math.cos(a) * q, a, i); } }
  tufts(x, z, n = 5, r = 1, { ids = ['nature/grass_dry_a', 'nature/grass_dry_b'], s = [0.7, 1.4], tall = 1, tint } = {}) { const R = this.r; for (let i = 0; i < n; i++) { const a = R() * 6.283, d = r * Math.sqrt(R()), k = lerp(s[0], s[1], R()); this.p(R.pick(ids), x + Math.cos(a) * d, z + Math.sin(a) * d, R() * 6.283, { scale: [k, k * tall * (0.8 + 0.4 * R()), k], sink: 0.03, collide: false, castShadow: tall > 1.5, tint: tint || [1, 0.93, 0.78] }); } }
  stones(x, z, n = 5, r = 0.8, s = [0.3, 0.9]) { const R = this.r; for (let i = 0; i < n; i++) { const a = R() * 6.283, d = r * Math.sqrt(R()); this.p('nature/rocks_small_' + R.pick(['a', 'b']), x + Math.cos(a) * d, z + Math.sin(a) * d, R() * 6.283, { scale: lerp(s[0], s[1], R()), sink: 0.03, collide: false }); } }
  /** Clay lamps somebody set down, some of them still burning. */
  lamps(x, z, n, r, { y = 0, lit = 0.6, s = 1.6 } = {}) { const R = this.r; for (let i = 0; i < n; i++) { const a = (i / n) * 6.283 + R() * 0.9, d = r * (0.3 + 0.7 * R()); this.p('kit_temple/diya', x + Math.cos(a) * d, z + Math.sin(a) * d, R() * 6.283, { y, scale: s * (0.9 + 0.3 * R()), tint: [1, 1, 1], lamps: R() < lit, collide: false }); } }
  mesh(geo, mat, { pos, rotY = 0, shadow = true, name, rt = true } = {}) { const m = new THREE.Mesh(geo, mat); if (pos) m.position.set(...pos); m.rotation.y = rotY; m.castShadow = shadow; m.receiveShadow = true; if (name) m.name = name; if (!rt) m.userData.noRT = true; this.W.add(m); return m; }
  solid(geo, { surface = 'dirt', id, matrix } = {}) { return this.G.physics?.addStatic?.(geo, matrix || new THREE.Matrix4(), { surface, id, chapter: 1 }); }
  box(x, y, z, w, h, d, rotY = 0, o) { return this.solid(new THREE.BoxGeometry(w, h, d), { matrix: new THREE.Matrix4().makeRotationY(rotY).setPosition(x, y + h / 2, z), ...o }); }
}

/** Normals, and if the top looks down the winding is turned round. */
function upright(g, i, j, M) { g.computeVertexNormals(); if (g.attributes.normal.getY(i * M + j) >= 0) return g; const I = g.index.array; for (let k = 0; k < I.length; k += 3) { const t = I[k]; I[k] = I[k + 1]; I[k + 1] = t; } g.computeVertexNormals(); return g; }

const curve = (pts) => new THREE.CatmullRomCurve3(pts.map((p) => new V3(p[0], p[2], p[1])), false, 'centripetal');
/**
 * A cut bank. pts [x, z, height]; side +1: the steep face looks to the right of the walking direction, -1: to the left. Strata and rills are in the mesh, the crevices go into COLOR_0 as occlusion.
 * soft: an earth bund instead of a cut face.
 */
export function bank(K, pts, { side = 1, step = 0.46, seed = 1, soft = false, top = 2.6, rough = 1, back = 2.4 } = {}) {
  const c = curve(pts), L = c.getLength(), n = Math.max(4, Math.round(L / step)), P = c.getSpacedPoints(n), F = 23, M = soft ? 15 : F + 6, pos = [], col = [], idx = [], lip = [], t = new V3();
  for (let i = 0; i <= n; i++) {
    const p = P[i], a = P[Math.max(0, i - 1)], b = P[Math.min(n, i + 1)]; t.subVectors(b, a).setY(0).normalize(); const nx = -t.z * side, nz = t.x * side, s = i / n * L; // n points at the river
    const H0 = p.y * (0.62 + 0.72 * fbm(s * 0.11, 3, seed)) * (soft ? 1 : 1 - 0.55 * smooth(0.66, 0.8, noise(s * 0.085, 6, seed + 8))) + (soft ? 0 : 0.35 * (noise(s * 0.5, 1, seed + 2) - 0.5) * Math.min(1, p.y)), H = Math.max(soft ? 0.05 : Math.min(p.y, 1.6), H0), y0 = K.y(p.x + nx * 0.5, p.z + nz * 0.5), W = top * (0.6 + 0.9 * noise(s * 0.19, 9, seed));
    const rill = Math.abs(noise(s * 0.42, 5, seed + 3) - 0.5) * 2, gut = (1 - rill) ** 3, bay = (fbm(s * 0.13, 7, seed + 5) - 0.5) * 2.2 * Math.min(1, H / 2.5) * rough, dip = 0.9 * noise(s * 0.06, 4, seed) + 0.16 * noise(s * 0.7, 2, seed + 1), big = Math.min(1, H / 1.6);
    for (let j = 0; j < M; j++) {
      let u, v, ao = 1, edge = 0, dirt = 0; // u: metres towards the river, v: metres above the bed
      if (soft) { const k = j / (M - 1), q = k * 2 - 1, W2 = H * 3.6 + 0.9; u = -q * W2; const e = Math.max(0, 1 - q * q); v = H * e * e * (0.85 + 0.3 * noise(s * 0.9, k * 3, seed)) - 0.03 * (1 - e) - (Math.abs(q) > 0.98 ? 0.04 : 0); ao = 0.9 + 0.1 * e; dirt = 0.3; }
      else if (j === 0) { u = 1.1 + 0.6 * noise(s * 0.6, 2, seed); v = -0.35; ao = 0.7; dirt = 0.5; }
      else if (j <= F) { // floods laid it down in beds a hand or two thick: hard ones stand out, soft ones have been eaten away
        const k = (j - 1) / (F - 1), h = H * k, f = fbm(s * 0.8, h * 1.5, seed + 9), g = noise(s * 2.6, h * 2.9, seed + 12), lay = h * 2.5 + dip, li = Math.floor(lay), fr = lay - li, hard = h2(li, 0, seed + 20), bed = hard * (1 - Math.abs(fr * 2 - 1) ** 4), under = h2(li + 1, 0, seed + 20) > 0.6 && hard < 0.55 && fr > 0.55 ? 1 : 0, talus = Math.max(0, 1 - h / (0.55 + 0.5 * noise(s * 0.3, 8, seed)));
        u = -H * 0.20 * k + big * ((bed - 0.45) * 0.36 * rough * (1 - gut) + (f - 0.5) * 0.7 * rough + (g - 0.5) * 0.14 - gut * 0.85 * (0.3 + 0.7 * k)) + talus * talus * 0.85 - (k > 0.80 && k < 0.95 ? 0.15 * big : 0); v = h;
        ao = clamp(0.62 + 0.3 * k + (f - 0.5) * 0.5 + (bed - 0.45) * 0.45 - gut * 0.5 - under * 0.22, 0.2, 1); edge = k > 0.96 ? 0.7 : hard > 0.6 && fr > 0.7 ? 0.35 : 0; dirt = clamp((0.62 - hard) * 1.1 + gut * 0.5 + (k > 0.92 ? 0.4 : 0) - talus * 0.6, 0, 0.9);
      } else if (j < F + 4) { const k = (j - F - 0.4) / 3; u = -H * 0.20 - 0.1 - W * k; v = H * (1 + 0.03 * Math.sin(k * 5)) + 0.25 * (noise(s * 0.7, k * 4, seed + 4) - 0.35) * Math.min(1, H); ao = 1; dirt = 0.3; }
      else { const k = j - F - 3, D = H * back + 2; u = -H * 0.20 - W - D * (k === 1 ? 0.5 : 1); v = k === 1 ? H * 0.42 : -0.4; ao = 0.95; dirt = 0.3; }
      u += bay; const x = p.x + nx * u, z = p.z + nz * u, yg = j >= F + 4 || soft || j === 0 ? K.y(x, z) : j > F ? y0 : lerp(K.y(x, z), y0, clamp(v / 0.8, 0, 1)); pos.push(x, yg + v, z); col.push(ao, edge, dirt, 1); if (j === (soft ? 7 : F)) lip.push([x, yg + v, z, nx, nz, H]);
    }
    if (i < n) for (let j = 0; j < M - 1; j++) { const q = i * M + j, w = q + M; if (side > 0) idx.push(q, q + 1, w, w, q + 1, w + 1); else idx.push(q, w, q + 1, w, w + 1, q + 1); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4)); g.setIndex(idx); upright(g, lip.length >> 1, soft ? 7 : F + 2, M); const uv = new Float32Array(pos.length / 3 * 2); for (let i = 0; i < uv.length / 2; i++) { uv[i * 2] = pos[i * 3]; uv[i * 2 + 1] = pos[i * 3 + 2]; } g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.computeBoundingSphere(); g.userData = { lip }; return g;
}

/** What the body meets at the edge of a bank: an upright ribbon along the lip, a little higher than the earth, so that no slump or root ever becomes a way out. */
export function rail(lip, over = 0.75, least = 2.2) {
  const pos = [], idx = []; lip.forEach(([x, y, z, nx, nz, H], i) => { const X = x + nx * 0.06, Z = z + nz * 0.06, bed = y - H; pos.push(X, bed - 0.8, Z, X, bed + Math.max(H + over, least), Z); if (i) { const o = i * 2; idx.push(o - 2, o - 1, o, o, o - 1, o + 1); } }); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); return g;
}

/** Dust the wind has laid down against something: a long low heap with a feathered rim. Merge many into one mesh. */
export function drift(K, x, z, len, w, h, yaw = 0, seed = 1) {
  const A = 20, R = 6, pos = [x, K.y(x, z) + h * (0.9 + 0.2 * noise(x, z, seed)), z], col = [1, 0, 0.2, 1], idx = [], c = Math.cos(yaw), s = Math.sin(yaw);
  for (let r = 1; r <= R; r++) for (let a = 0; a < A; a++) { const k = r / R, q = a / A * 6.283, wob = 1 + 0.5 * (noise(Math.cos(q) * 1.6 + x, Math.sin(q) * 1.6 + z, seed) - 0.5) * 2, lx = Math.cos(q) * len * 0.5 * k * wob + (1 - k) * len * 0.07, lz = Math.sin(q) * w * 0.5 * k * wob, X = x + lx * c + lz * s, Z = z - lx * s + lz * c, e = 1 - k * k; pos.push(X, K.y(X, Z) + h * e * e * (0.85 + 0.35 * noise(X * 1.3, Z * 1.3, seed + 1)) - (r === R ? 0.07 : 0.004), Z); col.push(1, 0, 0.2, 1); const o = (r - 1) * A + a + 1, o2 = (r - 1) * A + (a + 1) % A + 1; if (r === 1) idx.push(0, o2, o); else { const i = o - A, i2 = o2 - A; idx.push(i, i2, o, o, i2, o2); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4)); const uv = new Float32Array(pos.length / 3 * 2); for (let i = 0; i < uv.length / 2; i++) { uv[i * 2] = pos[i * 3]; uv[i * 2 + 1] = pos[i * 3 + 2]; } g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(idx); upright(g, 0, 0, 1); return g;
}

/** Mud that dried, shrank and curled: one plate per cell, edges up, every plate its own tilt. keep(x, z) 0..1 says how dense and how much they curl. */
export function plates(K, x0, x1, z0, z1, { size = 0.62, seed = 1, keep = () => 1, curl = 0.07 } = {}) {
  const nx = Math.ceil((x1 - x0) / size), nz = Math.ceil((z1 - z0) / size), pos = [], col = [], uv = [], idx = [], site = (i, j) => [x0 + (i + 0.16 + 0.68 * h2(i, j, seed)) * size, z0 + (j + 0.16 + 0.68 * h2(i, j, seed + 1)) * size];
  const push = (x, y, z, a, e, d) => { pos.push(x, y, z); col.push(a, e, d, 1); uv.push(x, z); return pos.length / 3 - 1; };
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const [cx, cz] = site(i, j), k = keep(cx, cz); if (h2(i, j, seed + 2) > k * 1.5) continue; let poly = [[cx - size, cz - size], [cx + size, cz - size], [cx + size, cz + size], [cx - size, cz + size]]; // clip against the neighbours' bisectors
    for (let b = -2; b <= 2 && poly.length; b++) for (let a = -2; a <= 2; a++) { if (!a && !b) continue; const [qx, qz] = site(i + a, j + b), mx = (qx + cx) / 2, mz = (qz + cz) / 2, dx = qx - cx, dz = qz - cz, l = Math.hypot(dx, dz), gap = 0.012 + 0.03 * k * h2(i, j, seed + 5), d = (p) => ((p[0] - mx) * dx + (p[1] - mz) * dz) / l + gap, out = []; for (let q = 0; q < poly.length; q++) { const A = poly[q], B = poly[(q + 1) % poly.length], da = d(A), db = d(B); if (da <= 0) out.push(A); if ((da < 0) !== (db < 0)) { const t = da / (da - db); out.push([A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t]); } } poly = out; }
    if (poly.length < 3) continue; const R = []; for (let q = 0; q < poly.length; q++) { const A = poly[q], B = poly[(q + 1) % poly.length], l = Math.hypot(B[0] - A[0], B[1] - A[1]); if (l < 0.03) continue; R.push(A); const m = l > size * 0.62 ? 3 : l > size * 0.3 ? 2 : 1; for (let e = 1; e < m; e++) { const t = (e + (h2(q + e * 7, i, j) - 0.5) * 0.3) / m, n = (h2(q * 5 + e, j, i) - 0.72) * 0.075; R.push([lerp(A[0], B[0], t) + (B[1] - A[1]) / l * n, lerp(A[1], B[1], t) - (B[0] - A[0]) / l * n]); } } if (R.length < 3) continue;
    const y0 = K.y(cx, cz) + 0.012, lift = curl * k * (0.35 + 1.1 * h2(i, j, seed + 3)), tx = (h2(i, j, seed + 6) - 0.5) * 0.07 * k, tz = (h2(i, j, seed + 7) - 0.5) * 0.07 * k, yy = (x, z, u) => y0 + (K.y(x, z) - K.y(cx, cz)) + lift * u * u * (0.55 + 0.9 * noise(x * 3, z * 3, seed)) + (x - cx) * tx + (z - cz) * tz, n = R.length, c0 = push(cx, yy(cx, cz, 0), cz, 1, 0, 0.35), ring = (f, dy, a, e) => R.map((p) => { const x = cx + (p[0] - cx) * f, z = cz + (p[1] - cz) * f; return push(x, yy(x, z, f) + dy, z, a, e, 0.2); });
    const r1 = ring(0.66, 0, 1, 0), r2 = ring(0.965, 0, 1, 0.55), r3 = ring(1, -0.011, 0.6, 0), r4 = R.map((p) => push(cx + (p[0] - cx) * 0.97, K.y(p[0], p[1]) - 0.05, cz + (p[1] - cz) * 0.97, 0.2, 0, 0)); for (let q = 0; q < n; q++) { const w = (q + 1) % n; idx.push(c0, r1[w], r1[q], r1[q], r1[w], r2[q], r2[q], r1[w], r2[w], r3[q], r3[w], r4[q], r4[q], r3[w], r4[w]); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); if (pos.length) upright(g, 0, 0, 1); g.computeBoundingSphere(); return g;
}

const strip = (g) => { const q = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(q.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(k)) q.deleteAttribute(k); return q; };
export const merge = (L) => mergeGeometries(L.map(strip));
const tube = (pts, r, seg = 8, rad = 5) => { const c = new THREE.CatmullRomCurve3(pts.map((p) => new V3(...p))), g = new THREE.TubeGeometry(c, seg, 1, rad, false), P = g.attributes.position, v = new V3(), q = new V3(); for (let i = 0; i <= seg; i++) { c.getPointAt(i / seg, q); const R = typeof r === 'function' ? r(i / seg) : r; for (let j = 0; j <= rad; j++) { const k = i * (rad + 1) + j; v.fromBufferAttribute(P, k).sub(q).multiplyScalar(R).add(q); P.setXYZ(k, v.x, v.y, v.z); } } return g; };
/** A fish that lay down on its side twelve years ago, a metre long, head towards +X. */
export function fish(seed = 1, far = false) { // far: the same bones with fewer sides, for eight metres and more
  const L = [], n = 22, bend = (x) => 0.05 * Math.sin(x * 2.6 + seed), body = (k) => Math.sin(Math.min(1, k * 1.15 + 0.08) * 3.0) ** 0.8; L.push(tube([...Array(9)].map((_, i) => { const x = 0.33 - i * 0.1; return [x, 0.02 + 0.012 * Math.sin(i), bend(x)]; }), (k) => (far ? 0.014 : 0.011) - 0.006 * k, far ? 7 : 30, far ? 3 : 6));
  for (let i = 0; i < n; i++) { const k = i / n, x = 0.3 - k * 0.72, z = bend(x), w = 0.155 * body(1 - k) + 0.012; if (h2(i, seed, 3) < 0.1) continue; const v = new THREE.CylinderGeometry(0.0125 - 0.006 * k, 0.0125 - 0.006 * k, 0.016, 7); v.rotateZ(Math.PI / 2); v.translate(x, 0.02, z); if (!far) L.push(v); for (const s of [-1, 1]) { const l = w * (s > 0 ? 0.8 : 1) * (0.85 + 0.3 * h2(i, seed, 5)); L.push(tube([[x, 0.02, z], [x - l * 0.25, 0.045 * body(1 - k), z + s * l * 0.55], [x - l * 0.55, 0.006, z + s * l]], (q) => 0.0042 * (1 - q * 0.75), far ? 1 : 5, far ? 3 : 4)); } }
  const head = new THREE.SphereGeometry(0.1, far ? 8 : 16, far ? 5 : 10); head.scale(1.35, 0.34, 0.86); { const P = head.attributes.position; for (let i = 0; i < P.count; i++) { const x = P.getX(i), z = P.getZ(i), k = clamp((x + 0.02) / 0.15, 0, 1); P.setZ(i, z * (1 - 0.62 * k * k)); if (x < -0.08) P.setY(i, P.getY(i) * 0.4); const e = Math.hypot(x - 0.055, z - 0.03); if (e < 0.026 && P.getY(i) > 0) P.setY(i, -0.004); } head.computeVertexNormals(); } head.translate(0.42, 0.026, bend(0.4)); L.push(head); L.push(tube([[0.36, 0.014, bend(0.4) - 0.075], [0.46, 0.014, bend(0.4) - 0.062], [0.56, 0.02, bend(0.4) - 0.022]], (q) => 0.011 - 0.006 * q, far ? 2 : 6, far ? 3 : 5));
  const tx = -0.45, tz = bend(tx); for (let i = -4; i <= 4; i++) L.push(tube([[tx + 0.02, 0.018, tz + i * 0.004], [tx - 0.09, 0.016, tz + i * 0.02], [tx - 0.2 + Math.abs(4 - Math.abs(i)) * 0.018, 0.008, tz + i * 0.038]], (q) => 0.0038 * (1 - q * 0.6), far ? 1 : 4, far ? 3 : 4)); return merge(L);
}
/** A rope with a little weight in it. */
export const rope = (a, b, r = 0.014, sag = 0) => tube([a, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2 - sag, (a[2] + b[2]) / 2], b], r, sag ? 12 : 4, 6);
