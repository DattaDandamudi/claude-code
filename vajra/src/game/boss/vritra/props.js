// Things around Vritra, each of them one draw call and idle when unused:
//   Rocks     boulders that fall from the peaks, and loose stones drawn into his yawn      fall(x, z, {delay, r, from}) -> {land: s}   suck(n, mouthFn)   step(h)
//   Streams   water running from his opened wounds into the river mouths, and the seven rivers at the end      set(i, from, to, k, width)   update(dt)
//   Breath    a rolling bank of dust out of his mouth, or air drawn in      play(mode 1 | -1, k)   place(pos, dir, length)
//   Colliders a handful of capsule-like bodies in G.physics that follow the coils nearest to the player, so she can stand on them and is pushed by them
import * as THREE from 'three';
import { FRAME_GLSL, ENV } from '../../../render/glsl/common.js';

const { Vector3: V3, Quaternion: Q4, Matrix4: M4 } = THREE, _a = new V3(), _b = new V3(), _q = new Q4(), _m = new M4(), _s = new V3(), UP = new V3(0, 1, 0), ZERO = new M4().makeScale(0, 0, 0);
const hash = (i) => { const x = Math.sin(i * 127.1 + 11.7) * 43758.5453; return x - Math.floor(x); };

export class Rocks {
  constructor(G, max = 84) {
    this.G = G; this.max = max; const g = new THREE.IcosahedronGeometry(1, 3), p = g.attributes.position, n = p.count, K = [[1, .3, .2, .78], [-.7, .8, .1, .74], [.1, -.9, .5, .8], [-.3, .2, -1, .76], [.6, .5, -.7, .82], [-.8, -.4, .6, .8], [.2, 1, .4, .84]].map(([x, y, z, d]) => { const l = Math.hypot(x, y, z); return [x / l, y / l, z / l, d]; });
    for (let i = 0; i < n; i++) { _a.fromBufferAttribute(p, i); for (const k of K) { const d = _a.x * k[0] + _a.y * k[1] + _a.z * k[2] - k[3]; if (d > 0) _a.addScaledVector(_b.set(k[0], k[1], k[2]), -d * 0.94); } _a.multiplyScalar(1 + 0.07 * Math.sin(_a.x * 5.1 + 1) * Math.sin(_a.y * 4.3) + 0.03 * Math.sin(_a.z * 13 + _a.x * 9)); p.setXYZ(i, _a.x, _a.y * 0.86, _a.z); } g.computeVertexNormals();
    let m = null; try { m = G.mat?.get?.('gneiss_cliff', { triplanar: true, use: 'vritra-rock', macro: 0.2 }); } catch { /* library still growing */ } if (!m) { m = new THREE.MeshStandardMaterial({ color: 0x6b6258, roughness: 0.9 }); G.mat?.patch?.(m, {}); }
    this.mesh = new THREE.InstancedMesh(g, m, max); this.mesh.name = 'vritra-rocks'; this.mesh.frustumCulled = false; this.mesh.castShadow = this.mesh.receiveShadow = true; this.mesh.count = 0; this.mesh.visible = false; this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.list = []; this.onLand = null; this.seed = 1; G.scene?.add(this.mesh);
  }
  fall(x, z, { delay = 0, r = 1, from = 46, y = 60, g = 30 } = {}) { const t = Math.sqrt(2 * from / g); this.seed++; if (this.list.length < this.max) this.list.push({ kind: 0, x, z, y0: y, h: from, g, t: -delay, T: t, r, a: hash(this.seed) * 6.28, w: 2 + 4 * hash(this.seed + .5), ax: new V3(hash(this.seed + .1) - .5, hash(this.seed + .2) - .5, hash(this.seed + .3) - .5).normalize(), sx: 0.8 + 0.5 * hash(this.seed + .7), dead: 0, landed: false }); return { land: delay + t }; }
  /** Loose stones lift off the ring and go to the mouth. `to(out)` gives the mouth now. */
  suck(x, y, z, to) { if (this.list.length >= this.max) return; this.seed++; this.list.push({ kind: 1, p: new V3(x, y, z), v: new V3(0, 1.2 + 2 * hash(this.seed), 0), to, r: 0.05 + 0.17 * hash(this.seed + .4) ** 2, a: 0, w: 5 + 9 * hash(this.seed + .5), ax: new V3(hash(this.seed + .1) - .5, hash(this.seed + .2) - .5, hash(this.seed + .3) - .5).normalize(), sx: 1, t: 0, dead: 0 }); }
  step(h) {
    for (let i = this.list.length - 1; i >= 0; i--) {
      const s = this.list[i]; s.t += h; if (s.t > 0) s.a += s.w * h * (s.landed ? 0 : 1);
      if (s.kind === 0) { if (!s.landed && s.t >= s.T) { s.landed = true; s.w = 0; this.onLand?.(s); } if (s.landed) { s.dead += h; if (s.dead > 1.6) { this.list[i] = this.list[this.list.length - 1]; this.list.pop(); } } }
      else { s.to(_a); _b.subVectors(_a, s.p); const d = _b.length(); _b.multiplyScalar(1 / (d || 1)); s.v.addScaledVector(_b, (9 + 160 / (d + 3)) * h); s.v.multiplyScalar(1 - 0.8 * h); s.p.addScaledVector(s.v, h); if (d < 1.6 || s.t > 6) { this.list[i] = this.list[this.list.length - 1]; this.list.pop(); } }
    }
  }
  update() {
    const M = this.mesh; let n = 0; for (const s of this.list) { if (s.t < 0) continue; _q.setFromAxisAngle(s.ax, s.a); let k = s.r; if (s.kind === 0) { const f = Math.min(s.t, s.T), y = s.y0 + s.h - 0.5 * s.g * f * f + s.r * 0.25; if (s.landed) k *= 1 - Math.max(0, (s.dead - 1.0) / 0.6); _a.set(s.x, y - (s.landed ? s.dead * 0.12 : 0), s.z); } else _a.copy(s.p); _s.set(k * s.sx, k, k); M.setMatrixAt(n++, _m.compose(_a, _q, _s)); }
    M.count = n; M.visible = n > 0; if (n) M.instanceMatrix.needsUpdate = true;
  }
  clear() { this.list.length = 0; this.update(); }
  dispose() { this.mesh.removeFromParent(); this.mesh.geometry.dispose(); this.mesh.dispose(); }
}

const WATER_V = /* glsl */`precision highp float;
#define VJ_NO_ENVMAP
${FRAME_GLSL}
${ENV}
uniform mat4 projectionMatrix, viewMatrix; in vec3 position; in vec4 aA, aB; out vec3 vU; out vec3 vL; out vec3 vS; out float vZ; flat out vec4 vP;
void main() { float t = position.y; vec3 a = aA.xyz, b = aB.xyz, d = b - a; float drop = max(a.y - b.y, 0.5); vec3 p = mix(a, b, sqrt(t)); p.y = a.y - drop * t; // a parabola: thrown outward, then falling
  vec3 tang = normalize(vec3(d.x * 0.5 / sqrt(t + 0.04), -drop, d.z * 0.5 / sqrt(t + 0.04))), toCam = normalize(uCamPos - p), flat_ = normalize(vec3(d.z, 0.0, -d.x) + vec3(1e-4)), side = normalize(mix(flat_, normalize(cross(tang, toCam)), 0.35) * sign(dot(flat_, cross(tang, toCam)) + 1e-5)); side = dot(side, flat_) < 0.0 ? -side : side;
  float w = aB.w * (0.72 + 0.34 * t) * (1.0 + 0.06 * sin(t * 7.0 - uTime * 5.0 + aA.x)); p += side * position.x * w + normalize(vec3(d.x, 0.15, d.z)) * (1.0 - position.x * position.x) * w * 0.30;
  vU = vec3(position.x, t, drop); vP = vec4(aA.w, aA.x, aB.w, 0.0); vec3 L = max(envDiffuse(vec3(0.0, 1.0, 0.0)), 0.0) * 0.35 + max(envDiffuse(toCam), 0.0) * 0.45 + max(envDiffuse(-toCam), 0.0) * 0.2;
  for (int i = 0; i < int(uLightN.x + 0.5); i++) { vec3 e = uPointPos[i].xyz - p; float r2 = dot(e, e), q = clamp(1.0 - r2 / (uPointPos[i].w * uPointPos[i].w), 0.0, 1.0); L += uPointCol[i].rgb * q * q / (r2 + 0.8); } vL = L * 0.3183;
  float mu = max(dot(-toCam, uSunDir), 0.0); vS = uSunColor * 0.3183 * (0.45 + 2.2 * pow(mu, 8.0)); vec4 v = viewMatrix * vec4(p, 1.0); vZ = -v.z; gl_Position = projectionMatrix * v; }`;
/** Water falls in packets: what passes at height t now left the lip sqrt(2 h / g) seconds ago. Reading the noise by that birth time stretches the strands exactly as gravity does. */
const WATER_F = (fog) => /* glsl */`precision highp float;
${FRAME_GLSL}
${fog}
in vec3 vU, vL, vS; in float vZ; flat in vec4 vP; out vec4 fragColor;
float h1(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h1(i), h1(i + vec2(1, 0)), f.x), mix(h1(i + vec2(0, 1)), h1(i + vec2(1, 1)), f.x), f.y); }
void main() { float k = vP.x; if (k < 0.01) discard; float t = vU.y, born = uTime - sqrt(t * vU.z * 0.204), x = vU.x + (vn(vec2(born * 1.3, vP.y)) - 0.5) * 0.22 * t, X = x * vP.z;
  float broad = vn(vec2(X * 1.1 + vP.y, born * 2.1)), strand = vn(vec2(X * 5.5 - vP.y, born * 3.4)), fine = vn(vec2(X * 15.0, born * 7.5 + vP.y)), clump = vn(vec2(X * 3.1 + vP.y, born * 8.0)), body = broad * 0.34 + strand * 0.30 + fine * 0.14 + clump * 0.22 * (0.4 + 0.6 * t) + 0.08 * (1.0 - t); // it breaks into clots as it falls
  float foam = smoothstep(0.38, 0.74, body + 0.10 * t), edge = smoothstep(1.0, 0.62, abs(x) + (strand - 0.5) * 0.55 * (0.3 + t) + (fine - 0.5) * 0.18), hole = smoothstep(0.20, 0.50, body + 0.16 * k + 0.14 * (1.0 - t));
  float a = edge * mix(0.22, 0.90, foam) * hole * smoothstep(0.0, 0.25, k) * smoothstep(0.0, 0.07, t + (fine - 0.5) * 0.05) * smoothstep(1.0, 0.94, t); a *= smoothstep(0.3, 1.5, vZ); if (a < 0.01) discard;
  vec3 col = (vL + vS * (0.35 + 0.65 * foam)) * mix(vec3(0.16, 0.23, 0.25), vec3(0.74, 0.77, 0.78), foam);
#ifdef VJ_FOG_SAMPLE
  col = fogApply(col, vZ);
#endif
  fragColor = vec4(col, a); }`;

export class Streams {
  constructor(G, n = 14) {
    this.G = G; this.n = n; const g = new THREE.InstancedBufferGeometry(), P = [], I = [], W = 6, H = 22; for (let j = 0; j <= H; j++) for (let i = 0; i <= W; i++) P.push(i / W * 2 - 1, j / H, 0); for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const a = j * (W + 1) + i; I.push(a, a + 1, a + W + 1, a + 1, a + W + 2, a + W + 1); } g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I);
    this.A = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4); this.B = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4); this.A.setUsage(THREE.DynamicDrawUsage); this.B.setUsage(THREE.DynamicDrawUsage); g.setAttribute('aA', this.A); g.setAttribute('aB', this.B); g.instanceCount = n; this.to = new Float32Array(n);
    this.mesh = new THREE.Mesh(g, new THREE.RawShaderMaterial({ name: 'vritra-streams', glslVersion: THREE.GLSL3, vertexShader: WATER_V, fragmentShader: WATER_F(G.render?.fog?.glsl || ''), uniforms: { ...(G.render?.fog?.uniforms || {}) }, transparent: true, depthWrite: false, side: THREE.DoubleSide })); this.mesh.frustumCulled = false; this.mesh.layers.set(1); this.mesh.visible = false; this.mesh.name = 'vritra-streams'; G.scene?.add(this.mesh);
  }
  set(i, from, to, k, width = 0.7) { const a = this.A.array, b = this.B.array, o = i * 4; if (from) { a[o] = from.x; a[o + 1] = from.y; a[o + 2] = from.z; } if (to) { b[o] = to.x; b[o + 1] = to.y; b[o + 2] = to.z; } b[o + 3] = width; this.to[i] = k; }
  update(dt) { const a = this.A.array; let on = false; for (let i = 0; i < this.n; i++) { const o = i * 4 + 3; a[o] += (this.to[i] - a[o]) * Math.min(1, dt * 1.6); if (a[o] > 0.01) on = true; } this.mesh.visible = on; if (on) { this.A.needsUpdate = true; this.B.needsUpdate = true; } }
  dispose() { this.mesh.removeFromParent(); this.mesh.geometry.dispose(); this.mesh.material.dispose(); }
}

const BR_V = /* glsl */`precision highp float;
#define VJ_NO_ENVMAP
${FRAME_GLSL}
${ENV}
uniform mat4 projectionMatrix, viewMatrix; uniform vec4 uO, uD, uK; in vec3 position; in vec4 aR; out vec2 vC; out vec3 vL; flat out vec4 vA; out float vZ;
void main() { float dirn = uK.y, life = fract(aR.x + uK.x * (0.55 + 0.35 * aR.y)), t = dirn > 0.0 ? life : 1.0 - life, L = uD.w; vec3 D = uD.xyz, S = normalize(cross(D, vec3(0.0, 1.0, 0.0))), U = cross(S, D); float e = dirn > 0.0 ? pow(t, 0.72) : t * t * 0.6 + t * 0.4, r = (0.6 + uK.w * e) * sqrt(aR.w), an = aR.z * 6.2831853 + (dirn > 0.0 ? e * 1.5 : (1.0 - t) * 4.5);
  vec3 p = uO.xyz + D * e * L + (S * cos(an) + U * sin(an) * (dirn > 0.0 ? 0.65 : 0.8)) * r; p.y = max(p.y, uO.w + 0.35 + 0.5 * aR.w); if (dirn > 0.0) p.y += e * e * 1.6 * aR.y; vec3 f = normalize(uCamPos - p), x = normalize(cross(vec3(0.0, 1.0, 0.0), f)), y = cross(f, x); float sz = dirn > 0.0 ? mix(0.7, 3.6, e) * (0.7 + 0.6 * aR.y) : mix(0.25, 1.1, e), ro = aR.z * 20.0 + life * (aR.y - 0.5) * 3.0, c = cos(ro), s = sin(ro); vec2 q = position.xy; float thin = dirn < 0.0 && aR.y > 0.55 ? 1.0 : 0.0; if (thin > 0.5) { float a2 = an + 0.16; vec3 w = normalize(D + (S * (cos(a2) - cos(an)) + U * (sin(a2) - sin(an)) * 0.8) * 1.6 + (S * cos(an) + U * sin(an)) * uK.w / L * 0.8), sd = normalize(cross(w, f)); p += w * q.y * (0.25 + 1.1 * (1.0 - t)) + sd * q.x * 0.045; } else { q = mat2(c, s, -s, c) * q; p += (x * q.x + y * q.y) * sz; }
  float a = smoothstep(0.0, 0.08, life) * smoothstep(1.0, 0.55, life) * uK.z; vC = position.xy; vA = vec4(a * (dirn < 0.0 ? smoothstep(0.0, 0.25, 1.0 - t) * (thin > 0.5 ? 0.55 : 0.5) : 1.0), aR.yz, 1.0 - 2.0 * thin); vec3 E = max(envDiffuse(vec3(0.0, 1.0, 0.0)), 0.0) * 0.55 + max(envDiffuse(-D), 0.0) * 0.35; for (int i = 0; i < int(uLightN.x + 0.5); i++) { vec3 d = uPointPos[i].xyz - p; float r2 = dot(d, d), w = clamp(1.0 - r2 / (uPointPos[i].w * uPointPos[i].w), 0.0, 1.0); E += uPointCol[i].rgb * w * w / (r2 + 1.5); } vec3 ax = uO.xyz + D * e * L; vL = E * 0.3183 * (dirn > 0.0 ? 0.62 + 0.42 * clamp((p.y - ax.y) / max(r, 0.8), -1.0, 1.0) : 1.0); vec4 v = viewMatrix * vec4(p, 1.0); vZ = -v.z; gl_Position = projectionMatrix * v; }`; // the top of the cloud is lit, its belly is not
const BR_F = (fog) => /* glsl */`precision highp float;
${FRAME_GLSL}
${fog}
in vec2 vC; in vec3 vL; flat in vec4 vA; in float vZ; out vec4 fragColor;
float h1(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h1(i), h1(i + vec2(1, 0)), f.x), mix(h1(i + vec2(0, 1)), h1(i + vec2(1, 1)), f.x), f.y); }
void main() { float r = length(vC); if (r > 1.0 && vA.w > 0.0) discard; float a; if (vA.w > 0.0) { float n = vn(vC * 1.7 + vA.y * 37.0) * 0.5 + vn(vC * 4.1 + vA.z * 11.0) * 0.32 + vn(vC * 9.0 + vA.y * 5.0) * 0.18; a = smoothstep(1.0, 0.1, r + (n - 0.5) * 1.35) * vA.x * 0.33; } else a = (1.0 - vC.x * vC.x) * (1.0 - vC.y * vC.y) * vA.x * 0.30; a *= smoothstep(0.4, 2.2, vZ); if (a < 0.004) discard; vec3 tint = vA.w > 0.0 ? vec3(0.66, 0.54, 0.41) : vec3(0.8, 0.84, 0.88); vec3 col = tint * vL * (0.86 + 0.28 * vn(vC * 2.3 + vA.y * 19.0));
#ifdef VJ_FOG_SAMPLE
  col = fogApply(col, vZ);
#endif
  fragColor = vec4(col, a); }`;
export class Breath {
  constructor(G, n = 110) {
    this.G = G; const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); const R = new Float32Array(n * 4); for (let i = 0; i < n * 4; i++) R[i] = hash(i * 1.37 + 3); g.setAttribute('aR', new THREE.InstancedBufferAttribute(R, 4)); g.instanceCount = n;
    this.u = { uO: { value: new THREE.Vector4(0, 0, 0, 60) }, uD: { value: new THREE.Vector4(0, 0, 1, 20) }, uK: { value: new THREE.Vector4(0, 1, 0, 5) } }; this.mesh = new THREE.Mesh(g, new THREE.RawShaderMaterial({ name: 'vritra-breath', glslVersion: THREE.GLSL3, vertexShader: BR_V, fragmentShader: BR_F(G.render?.fog?.glsl || ''), uniforms: { ...this.u, ...(G.render?.fog?.uniforms || {}) }, transparent: true, depthWrite: false, side: THREE.DoubleSide })); this.mesh.frustumCulled = false; this.mesh.layers.set(1); this.mesh.visible = false; this.k = 0; this.to = 0; G.scene?.add(this.mesh);
  }
  play(mode, k = 1) { if (k > 0) { if (this.k < 0.02) this.u.uK.value.x = 0; this.u.uK.value.y = mode; } this.to = k; }
  place(p, d, length = 22, width = 6, floor = 60) { this.u.uO.value.set(p.x, p.y, p.z, floor); this.u.uD.value.set(d.x, d.y, d.z, length); this.u.uK.value.w = width; }
  update(dt) { this.k += (this.to - this.k) * Math.min(1, dt * 4); const K = this.u.uK.value; K.x += dt; K.z = this.k; this.mesh.visible = this.k > 0.01; }
  dispose() { this.mesh.removeFromParent(); this.mesh.geometry.dispose(); this.mesh.material.dispose(); }
}

/** Kinematic bodies for the stretches of him that are within reach. */
export class Colliders {
  constructor(G, n = 10) {
    this.G = G; this.on = []; this.len = 3.2; if (!G.physics?.addMoving) return; const g = new THREE.CylinderGeometry(1, 1, this.len, 12, 1, false); g.rotateX(Math.PI / 2); this.geo = g; for (let i = 0; i < n; i++) { const m = new M4().makeTranslation(0, -900 - i * 20, 0); this.on.push({ h: G.physics.addMoving(g, { surface: 'serpent', id: 'vritra.' + i, matrix: m }), slot: -1, m }); }
  }
  /** s-slots are fixed pieces of him (every 3 m), so a body she stands on stays the same body. */
  step(S, p, reach = 9) {
    if (!this.on.length) return; const want = this.want ||= []; want.length = 0; const P = S.p, st = 1.5; for (let k = 0; k * 3 + 1.5 < 176; k++) { const s = k * 3 + 1.5; S.at(s, this._c ||= [0, 0, 0]); const c = this._c, r = S.girth(s), d = Math.hypot(c[0] - p.x, c[2] - p.z) - r; if (d < reach && c[1] - r < p.y + 4 && c[1] + r > p.y - 4) want.push({ k, d }); }
    want.sort((a, b) => a.d - b.d); want.length = Math.min(want.length, this.on.length);
    for (const o of this.on) if (o.slot >= 0 && !want.some((w) => w.k === o.slot)) { o.slot = -1; o.h.set(o.m.makeTranslation(0, -900 - this.on.indexOf(o) * 20, 0)); }
    for (const w of want) { let o = this.on.find((q) => q.slot === w.k); const fresh = !o; if (!o) o = this.on.find((q) => q.slot < 0); if (!o) continue; o.slot = w.k; const s = w.k * 3 + 1.5, a = S.at(s - st, this._a ||= [0, 0, 0]), b = S.at(s + st, this._b ||= [0, 0, 0]), r = S.girth(s) * 0.97; _b.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize(); _q.setFromUnitVectors(_a.set(0, 0, 1), _b); _m.compose(_a.set((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2), _q, _s.set(r, r, 1)); if (fresh) { o.h.set(_m); } o.h.set(_m); }
  }
  clear() { for (const o of this.on) { o.slot = -1; o.h.set(o.m.makeTranslation(0, -900 - this.on.indexOf(o) * 20, 0)); } }
  dispose() { for (const o of this.on) o.h.remove(); this.on.length = 0; this.geo?.dispose(); }
}
