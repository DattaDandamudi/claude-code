// Chunks: pieces big enough to see tumble and cast a shadow. Rigid bodies on a plane, in the G-buffer, with real materials. G.fx.debris
//   spawn(kind, x,y,z, vx,vy,vz, size, life, floorY, nx,ny,nz)    kind: clay stone bronze salt wood slag scale
// One query of the ground per burst (the recipe does it), one plane per chunk. They come to rest on a face, lie, and sink away when nobody needs them any more.
import * as THREE from 'three';
const MAT = {
  clay: { color: 0x8a5a3c, roughness: 0.92, metalness: 0, wall: 0.24, shape: 1 }, stone: { color: 0x7d766b, roughness: 0.9, metalness: 0, shape: 0 }, bronze: { color: 0x9a6a36, roughness: 0.38, metalness: 1, wall: 0.16, shape: 1 }, salt: { color: 0xd9d2c6, roughness: 0.55, metalness: 0, shape: 0 },
  wood: { color: 0x5a4029, roughness: 0.85, metalness: 0, shape: 2 }, slag: { color: 0x2a2624, roughness: 0.6, metalness: 0, shape: 0, hot: 1 }, scale: { color: 0x2c3a36, roughness: 0.22, metalness: 0.15, wall: 0.10, shape: 1 },
};
const PER = 56, _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _d = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _a = new THREE.Vector3(), _n = new THREE.Vector3(), _u = new THREE.Vector3();
/** A broken lump: an icosphere cut by random planes; shards are curved and thin. */
function lump(k, seed) {
  let s = seed; const r = () => (s = (s * 16807) % 2147483647) / 2147483647, g0 = k.shape === 2 ? new THREE.BoxGeometry(0.35, 0.3, 2, 1, 1, 3) : new THREE.IcosahedronGeometry(1, 2), g = g0.index ? g0.toNonIndexed() : g0, p = g.attributes.position; const P = Array.from({ length: 9 }, () => [new THREE.Vector3(r() - 0.5, r() - 0.5, r() - 0.5).normalize(), 0.45 + 0.35 * r()]), v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); if (k.shape === 2) { v.x += 0.1 * Math.sin(v.z * 3 + v.y * 9); v.y += 0.08 * Math.sin(v.z * 5 + 1); } else for (const [n, d] of P) { const e = v.dot(n) - d; if (e > 0) v.addScaledVector(n, -e); } if (k.wall) { v.x *= 1.15; v.y = v.y * k.wall + 0.22 * (v.x * v.x + 0.6 * v.z * v.z) - 0.12; } p.setXYZ(i, v.x, v.y, v.z); } g.deleteAttribute('uv'); const uv = new Float32Array(p.count * 2); for (let i = 0; i < p.count; i++) { uv[i * 2] = p.getX(i); uv[i * 2 + 1] = p.getZ(i); } g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.computeVertexNormals(); return g;
}
export class Debris {
  constructor(G, k = 1) { this.G = G; this.per = Math.max(12, Math.round(PER * k)); this.sets = {}; this.s = 5; this.live = 0; }
  r() { return (this.s = (this.s * 16807) % 2147483647) / 2147483647; }
  build(root) {
    for (const [id, k] of Object.entries(MAT)) { const m = new THREE.MeshStandardMaterial({ color: k.color, roughness: k.roughness, metalness: k.metalness, flatShading: false }); m.name = 'fx-debris-' + id; if (k.hot) { m.emissive = new THREE.Color(1, 0.22, 0.03); m.emissiveIntensity = 2.2; } this.G.mat?.patch?.(m); const o = new THREE.InstancedMesh(lump(k, id.length * 977 + 31), m, this.per); o.count = 0; o.frustumCulled = false; o.castShadow = true; o.receiveShadow = true; o.raycast = () => {}; o.name = m.name; o.visible = false; o.userData.noRT = true; root.add(o); this.sets[id] = { o, n: 0, b: Array.from({ length: this.per }, () => ({ p: new THREE.Vector3(), v: new THREE.Vector3(), q: new THREE.Quaternion(), w: new THREE.Vector3(), n: new THREE.Vector3(0, 1, 0), t: 0, life: 0, s: 1, y: 0, rest: false, thin: k.wall ? 0.3 : 0.6 })) }; }
  }
  spawn(kind, x, y, z, vx, vy, vz, size, life, floor, nx = 0, ny = 1, nz = 0) {
    const S = this.sets[kind] || this.sets.stone; if (!S) return; let b; if (S.n < this.per) b = S.b[S.n++]; else { b = S.b[0]; for (const c of S.b) if (c.t / c.life > b.t / b.life) b = c; } b.p.set(x, y, z); b.v.set(vx, vy, vz); b.q.set(this.r() - 0.5, this.r() - 0.5, this.r() - 0.5, this.r() - 0.5).normalize(); const w = 9 * Math.min(2, 0.06 / size + 0.4); b.w.set(this.r() - 0.5, this.r() - 0.5, this.r() - 0.5).multiplyScalar(w * 2); b.n.set(nx, ny, nz); b.t = 0; b.life = life; b.s = size; b.y = floor; b.fx = x; b.fz = z; b.rest = false;
  }
  update(dt) {
    let live = 0; for (const id in this.sets) {
      const S = this.sets[id]; if (!S.n) { if (S.o.visible) { S.o.visible = false; S.o.count = 0; } continue; } let h = dt; while (h > 1e-6) { const d = Math.min(h, 1 / 60); h -= d; for (let i = 0; i < S.n; i++) this.step(S.b[i], d); }
      for (let i = 0; i < S.n; i++) if (S.b[i].t >= S.b[i].life) { const a = S.b[i]; S.n--; S.b[i] = S.b[S.n]; S.b[S.n] = a; i--; }
      for (let i = 0; i < S.n; i++) { const b = S.b[i], e = Math.max(0, 1 - (b.life - b.t) / 1.2); _p.copy(b.p).addScaledVector(b.n, -e * b.s * 1.4); _m.compose(_p, b.q, _s.setScalar(b.s)); S.o.setMatrixAt(i, _m); } S.o.count = S.n; S.o.visible = S.n > 0; S.o.instanceMatrix.needsUpdate = true; live += S.n;
    } this.live = live;
  }
  step(b, dt) {
    b.t += dt; if (b.rest) return; b.v.y -= 9.81 * dt; b.v.multiplyScalar(1 - 0.05 * dt); b.p.addScaledVector(b.v, dt); const w = b.w.length(); if (w > 1e-3) { _d.setFromAxisAngle(_a.copy(b.w).multiplyScalar(1 / w), w * dt); b.q.premultiply(_d).normalize(); }
    const h = (b.p.x - b.fx) * b.n.x + (b.p.y - b.y) * b.n.y + (b.p.z - b.fz) * b.n.z, r = b.s * (b.thin + 0.25 * Math.min(1, w / 6)); if (h > r || h < -1.2) return; b.p.addScaledVector(b.n, r - h); const vn = b.v.dot(b.n); if (vn < 0) { _n.copy(b.v).addScaledVector(b.n, -vn); b.v.copy(_n).multiplyScalar(0.68).addScaledVector(b.n, -vn * (0.34 - 0.1 * this.r())); _a.crossVectors(b.n, _n).multiplyScalar(0.7 / b.s); b.w.lerp(_a, 0.55).multiplyScalar(0.82); if (-vn < 0.55) { b.v.addScaledVector(b.n, -b.v.dot(b.n)); _u.set(0, 1, 0).applyQuaternion(b.q); if (_u.dot(b.n) < 0) _u.negate(); _d.setFromUnitVectors(_u, b.n); _q.identity().slerp(_d, Math.min(1, dt * 14)); b.q.premultiply(_q); b.w.multiplyScalar(0.7); if (b.v.lengthSq() < 0.03 && _u.dot(b.n) > 0.985) b.rest = true; } }
  }
  clear() { for (const id in this.sets) { const S = this.sets[id]; S.n = 0; S.o.count = 0; S.o.visible = false; } }
}
