// Puffs: dust, smoke, steam, spray, fireballs. Simulated on the CPU (they are few), sorted back to front, drawn into a half-size buffer with simulated flipbooks that answer to light from six directions. G.fx.puffs
//
//   const i = puffs.spawn(book, x,y,z, vx,vy,vz, life, r0, r1, red,green,blue, alpha, {…})    see spawn() for the argument order; no allocation, returns false when full
//
// Lighting is done per sprite in the vertex shader: sky from the SH, key light with one shadow tap, all point lights, all sorted into right/top/back/left/down/front and weighted per pixel by the flipbook.
// Cost: a puff pixel reads 6 textures (2 motion, 2 x 2 flipbook) + depth + grain, at a quarter of the pixels. Composite: 9 reads per full pixel inside the rectangle that holds puffs.
import * as THREE from 'three';
import { fsMaterial } from '../../render/fullscreen.js';
import { fxMaterial, spriteGeometry, interleaved, upload, SIX, FLIP, U } from './glsl.js';

const S = 24; // floats per live puff
// 0 x y z, 3 vx vy vz, 6 age life, 8 r0 r1, 10 rot spin, 12 book f0 rate, 15 drag lift wind curl, 19 seed, 20 heat fadeIn, 22 floor, 23 flat
const IS = 24; // instance: pos+rot, r+book+frame+erode, colour+alpha, heat+soft+mirror+stretch, vel
const VS = /* glsl */`
in vec3 position; in vec4 iA, iB, iC, iD, iE;
out vec2 vUv; out vec3 vClip; flat out vec3 vR, vT, vB, vL, vD, vF; flat out vec4 vFog, vP, vQ;
void main() {
  vec3 c = iA.xyz, V = uCamPos - c; float dist = length(V); V /= max(dist, 1e-3); vec3 R = normalize(cross(vec3(0.0, 1.0, 0.0), V) + vec3(1e-5, 0.0, 0.0)), T = cross(V, R); float cr = cos(iA.w), sr = sin(iA.w);
  vec3 r = R * cr + T * sr, t = T * cr - R * sr; float st = iD.w; // stretch along the velocity as seen from here
  if (st > 0.0) { vec2 v = vec2(dot(iE.xyz, R), dot(iE.xyz, T)); float l = length(v); if (l > 0.05) { v /= l; t = R * v.x + T * v.y; r = cross(t, V); st = 1.0 + min(l * st, 2.5); } else st = 1.0; } else st = 1.0;
  r *= iD.z; vec2 p = position.xy; vec3 w = c + r * p.x * iB.x + t * p.y * iB.x * st; w += V * min(iB.x * 0.35, dist * 0.25); // pushed forward a little: the sprite is a volume, its front is nearer than its centre
  vec4 cp = uProjJ * (uView * vec4(w, 1.0)); gl_Position = cp; vClip = cp.xyw; vUv = vec2(p.x, -p.y) * 0.5 + 0.5;
  float sh = 0.5 * (sunShadowFast(c + uSunDir * iB.x * 0.5) + sunShadowFast(c + uSunDir * iB.x * 0.2 + T * iB.x * 0.45)); Six s = sixOf(c, r, t, V, -V, sh); vR = s.r * iC.rgb; vT = s.t * iC.rgb; vB = s.b * iC.rgb; vL = s.l * iC.rgb; vD = s.d * iC.rgb; vF = s.f * iC.rgb;
  float z = -(uView * vec4(c, 1.0)).z; vec4 h = uProj * (uView * vec4(c, 1.0)); vFog = fogAt(h.xy / max(h.w, 0.05) * 0.5 + 0.5, max(z, 0.1)); vP = vec4(iB.y, iB.z, iB.w, iC.a * smoothstep(0.15, 0.55 + iB.x * 0.35, dist)); vQ = vec4(iD.x, max(iB.x * 0.8, 0.06), iA.w * 3.7 + iB.y, iB.x);
}`;
const FS = /* glsl */`
in vec2 vUv; in vec3 vClip; flat in vec3 vR, vT, vB, vL, vD, vF; flat in vec4 vFog, vP, vQ;
void main() {
  vec2 uv = vClip.xy / vClip.z * 0.5 + 0.5; float z = textureLod(tLinDepth, uv, 0.0).r, soft = clamp((z - vClip.z) / vQ.y, 0.0, 1.0); if (soft <= 0.0) discard;
  vec2 ua, ub; float k; bookUv(vUv, vP.y, vP.x, ua, ub, k); vec4 A = mix(texture(tBookA, ua), texture(tBookA, ub), k); float a = A.a; vec4 B = mix(texture(tBookB, ua), texture(tBookB, ub), k); if (a + B.a < 0.004) discard;
  float n = texture(tNoise, vUv * (0.16 + 0.05 * vQ.w) + vQ.z).r; a = clamp((a * (0.66 + 0.68 * n) - vP.z) / (1.0 - vP.z), 0.0, 1.0); vec2 q = vUv * 2.0 - 1.0; a = 1.0 - exp(-a * a * (1.35 - 0.95 * smoothstep(0.15, 0.95, dot(q, q))) * 0.95 * vP.w); a *= soft * soft * (3.0 - 2.0 * soft);
  vec3 c = (vR * A.r + vT * A.g + vB * A.b + vL * B.r + vD * B.g + vF * B.b) * 3.1416; c = (c * vFog.a + vFog.rgb) * a;
  if (vQ.x > 0.0) { float wf = min(1.0, vP.w * 1.9) * soft; c += flameRamp(B.a * vQ.x) * (flameGain() * vFog.a * wf); a = max(a, min(1.0, B.a * 1.9) * wf); } /* burning soot hides what is behind it */ else if (vQ.x < 0.0) c += c * B.a * 1.6; // spray: bright beads
  outColor = vec4(c, a);
}`;
const COMP = `
uniform sampler2D tPuffs; uniform vec4 uHalf; uniform vec4 uRect; // half-size buffer: size, 1/size
void main() { if (any(lessThan(vUv, uRect.xy)) || any(greaterThan(vUv, uRect.zw))) discard; vec2 p = vUv * uHalf.xy - 0.5, f = fract(p); ivec2 i = ivec2(floor(p)), m = ivec2(uHalf.xy) - 1; float z = texture(tLinDepth, vUv).r; vec4 c = vec4(0.0); float w = 0.0;
  for (int y = 0; y < 2; y++) for (int x = 0; x < 2; x++) { ivec2 q = clamp(i + ivec2(x, y), ivec2(0), m); vec4 s = texelFetch(tPuffs, q, 0); float d = textureLod(tLinDepth, (vec2(q) + 0.5) * uHalf.zw, 0.0).r, b = (x == 1 ? f.x : 1.0 - f.x) * (y == 1 ? f.y : 1.0 - f.y) + 1e-3; b /= 1e-3 + abs(d - z) / z; c += s * b; w += b; }
  c /= w; if (c.a + maxc(c.rgb) < 1e-5) discard; fragColor = c; }`;

export class Puffs {
  constructor(p, G, cap = 1200) {
    this.p = p; this.G = G; this.max = cap; this.n = 0; this.a = new Float32Array(cap * S); this.c = new Float32Array(cap * 4); this.z = new Float32Array(cap); this.ix = new Uint16Array(cap); this.slots = 0; this.drawn = 0; this.fields = null; this.seed = 1;
    this.data = new Float32Array(cap * IS); this.g = spriteGeometry(8); this.ib = interleaved(this.g, this.data, IS, [['iA', 4], ['iB', 4], ['iC', 4], ['iD', 4], ['iE', 4]]);
  }
  build() {
    this.mat = fxMaterial({ name: 'fx-puffs', vert: VS, frag: FS, depthTest: false, libV: SIX, libF: FLIP }); this.mesh = new THREE.Mesh(this.g, this.mat); this.mesh.frustumCulled = false; this.mesh.matrixAutoUpdate = false; this.scene = new THREE.Scene(); this.scene.matrixWorldAutoUpdate = false; this.scene.add(this.mesh);
    this.uc = { tPuffs: { value: null }, uHalf: { value: new THREE.Vector4() }, uRect: { value: new THREE.Vector4(0, 0, 1, 1) } }; this.comp = fsMaterial({ name: 'fx-puffs-up', frag: COMP, uniforms: this.uc, blending: THREE.CustomBlending }); this.comp.blending = THREE.CustomBlending; this.comp.blendSrc = THREE.OneFactor; this.comp.blendDst = THREE.OneMinusSrcAlphaFactor; this.comp.blendEquation = THREE.AddEquation; this.comp.transparent = true;
  }
  rnd() { return (this.seed = (this.seed * 16807) % 2147483647) / 2147483647; }
  /** Returns the offset into .a, or -1 when the pool is full. */
  spawn(book, x, y, z, vx, vy, vz, life, r0, r1, cr, cg, cb, alpha, drag = 2, lift = 0, wind = 0.5, curl = 0.2, heat = 0, floor = -1e9, delay = 0, fin = 0.06, f0 = -1, f1 = 64, flat = 0, spin = 0.4) {
    if (this.n >= this.max) return -1; const i = this.n++, o = i * S, a = this.a, c = this.c; a[o] = x; a[o + 1] = y; a[o + 2] = z; a[o + 3] = vx; a[o + 4] = vy; a[o + 5] = vz; a[o + 6] = -delay; a[o + 7] = life; a[o + 8] = r0; a[o + 9] = r1; a[o + 10] = flat ? 0 : this.rnd() * 6.283; a[o + 11] = (this.rnd() - 0.5) * 2 * spin;
    const s = f0 < 0 ? this.rnd() * 10 : f0; a[o + 12] = book; a[o + 13] = s; a[o + 14] = (Math.min(f1, 63.5) - s) / life; a[o + 15] = drag; a[o + 16] = lift; a[o + 17] = wind; a[o + 18] = curl; a[o + 19] = this.rnd() * 100; a[o + 20] = heat; a[o + 21] = fin; a[o + 22] = floor; a[o + 23] = flat; c[i * 4] = cr; c[i * 4 + 1] = cg; c[i * 4 + 2] = cb; c[i * 4 + 3] = alpha; return o;
  }
  update(dt, wx, wy, wz, t) {
    const a = this.a, c = this.c, air = this.air, F = this.fields; let n = this.n;
    for (let i = 0; i < n; i++) {
      let o = i * S; a[o + 6] += dt; if (a[o + 6] >= a[o + 7]) { n--; if (i !== n) { a.copyWithin(o, n * S, n * S + S); c.copyWithin(i * 4, n * 4, n * 4 + 4); } i--; continue; } if (a[o + 6] < 0) continue;
      const s = a[o + 19], cu = a[o + 18], x = a[o], y = a[o + 1], z = a[o + 2]; let ax = wx * a[o + 17], ay = wy * a[o + 17], az = wz * a[o + 17], g = a[o + 15];
      if (cu > 0) { ax += cu * (Math.sin(y * 1.1 + t + s) + Math.cos(z * 1.4 - t * 0.7)); ay += cu * 0.6 * (Math.sin(z * 1.2 + t * 0.8 + s) + Math.cos(x * 1.1 + t)); az += cu * (Math.sin(x * 1.3 - t * 0.9 + s) + Math.cos(y * 1.2 + t * 0.6)); }
      if (F && F.n) { F.air(x, y, z, air); ax += air[0]; ay += air[1]; az += air[2]; if (air[3] > g) g = air[3]; }
      const k = 1 - Math.exp(-g * dt); a[o + 3] += (ax - a[o + 3]) * k; a[o + 4] += (ay + a[o + 16] / Math.max(g, 0.3) - a[o + 4]) * k; a[o + 5] += (az - a[o + 5]) * k; a[o] = x + a[o + 3] * dt; a[o + 1] = y + a[o + 4] * dt; a[o + 2] = z + a[o + 5] * dt; a[o + 10] += a[o + 11] * dt * (1 - 0.7 * a[o + 6] / a[o + 7]);
      const fl = a[o + 22]; if (fl > -1e8) { const u = a[o + 6] / a[o + 7], r = (a[o + 8] + (a[o + 9] - a[o + 8]) * (1 - (1 - u) * (1 - u))) * 0.42; if (a[o + 1] < fl + r) { a[o + 1] += (fl + r - a[o + 1]) * Math.min(1, dt * 9); if (a[o + 4] < 0) a[o + 4] *= Math.exp(-6 * dt); } }
    } this.n = n;
  }
  /** Sort by distance and fill the instance buffer. rect: what part of the screen holds puffs. */
  fill(cam, pv) {
    const n = this.n, a = this.a, c = this.c, ix = this.ix, z = this.z, d = this.data, ce = cam.matrixWorld.elements, cx = ce[12], cy = ce[13], cz = ce[14], fx = -ce[8], fy = -ce[9], fz = -ce[10]; let m = 0;
    for (let i = 0; i < n; i++) { const o = i * S; if (a[o + 6] < 0) continue; const x = a[o] - cx, y = a[o + 1] - cy, w = a[o + 2] - cz, f = x * fx + y * fy + w * fz, r = Math.max(a[o + 8], a[o + 9]); if (f < -r * 0.3 || f > 220) continue; z[i] = f; ix[m++] = i; }
    if (m > 1) { const s = ix.subarray(0, m); if (!this._cmp) this._cmp = (p, q) => this.z[q] - this.z[p]; if (m < 48) { for (let i = 1; i < m; i++) { const v = s[i], k = z[v]; let j = i - 1; while (j >= 0 && z[s[j]] < k) { s[j + 1] = s[j]; j--; } s[j + 1] = v; } } else s.sort(this._cmp); }
    let x0 = 1, y0 = 1, x1 = 0, y1 = 0; const e = pv.elements; for (let k = 0; k < m; k++) {
      const i = ix[k], o = i * S, q = k * IS, u = a[o + 6] / a[o + 7], g = 1 - (1 - u) * (1 - u), r = a[o + 8] + (a[o + 9] - a[o + 8]) * g, fin = a[o + 21], fi = fin > 0 ? Math.min(1, u / fin) : 1, fo = 1 - u, al = c[i * 4 + 3] * fi * Math.min(1, fo * 2.2) * (0.35 + 0.65 * fo), b = a[o + 12];
      d[q] = a[o]; d[q + 1] = a[o + 1]; d[q + 2] = a[o + 2]; d[q + 3] = a[o + 10]; d[q + 4] = r; d[q + 5] = b; d[q + 6] = a[o + 13] + a[o + 14] * a[o + 6]; d[q + 7] = b === 4 ? 0.02 : 0.04 + 0.32 * u * u; d[q + 8] = c[i * 4]; d[q + 9] = c[i * 4 + 1]; d[q + 10] = c[i * 4 + 2]; d[q + 11] = al; const ht = a[o + 20]; d[q + 12] = ht > 0 ? ht * (1 - 0.35 * u) : ht; d[q + 13] = 0; d[q + 14] = a[o + 19] % 2 > 1 ? 1 : -1; d[q + 15] = a[o + 23] > 1 ? a[o + 23] - 1 : 0; d[q + 16] = a[o + 3]; d[q + 17] = a[o + 4]; d[q + 18] = a[o + 5];
      const w = Math.max(0.05, e[3] * a[o] + e[7] * a[o + 1] + e[11] * a[o + 2] + e[15]), sx = (e[0] * a[o] + e[4] * a[o + 1] + e[8] * a[o + 2] + e[12]) / w * 0.5 + 0.5, sy = (e[1] * a[o] + e[5] * a[o + 1] + e[9] * a[o + 2] + e[13]) / w * 0.5 + 0.5, h = r * 2.6 * cam.projectionMatrix.elements[5] * 0.5 / Math.max(w - r, 0.05); if (w < r * 1.5) { x0 = y0 = 0; x1 = y1 = 1; } x0 = Math.min(x0, sx - h); x1 = Math.max(x1, sx + h); y0 = Math.min(y0, sy - h); y1 = Math.max(y1, sy + h);
    }
    this.uc.uRect.value.set(Math.max(0, x0), Math.max(0, y0), Math.min(1, x1), Math.min(1, y1)); this.drawn = m; this.g.instanceCount = m; if (m) upload(this.ib, m); return m;
  }
  render(ctx) {
    if (!this.mat || !U.tBookA.value) return; const r = ctx.renderer, p = this.p; this.vp ||= new THREE.Matrix4(); this.vp.multiplyMatrices(ctx.camera.projectionMatrix, ctx.camera.matrixWorldInverse); if (!this.fill(ctx.camera, this.vp)) return;
    this.rt ||= p.createRT('fxpuffs', { scale: 0.5 }); const t = this.rt, R = this.uc.uRect.value; if (R.x >= R.z || R.y >= R.w) return; r.setRenderTarget(t); const ac = r.autoClear; r.autoClear = false; this.cc ||= new THREE.Color(); r.getClearColor(this.cc); const ca = r.getClearAlpha(); r.setClearColor(0, 0); r.clear(true, false, false); r.setClearColor(this.cc, ca); U.tLinDepth.value = ctx.linDepth; r.render(this.scene, ctx.camera); r.autoClear = ac;
    this.uc.tPuffs.value = t.texture; this.uc.uHalf.value.set(t.width, t.height, 1 / t.width, 1 / t.height); ctx.fs(this.comp, ctx.hdrRT);
  }
  clear() { this.n = 0; }
}

/** Whirls, inhalations and gales: eight at most, felt by puffs and grains alike. */
export class Fields {
  constructor(data, N = 8) { this.data = data; this.N = N; this.n = 0; this.list = []; }
  /** {pos|()=>pos, reach, swirl, pull, lift, grip, life} -> handle with stop() */
  add(o) { const f = { at: o.pos, p: new THREE.Vector3(), reach: o.reach ?? 4, swirl: o.swirl ?? 0, pull: o.pull ?? 0, lift: o.lift ?? 0, grip: o.grip ?? 3, life: o.life ?? 1e9, k: 0, off: false, y: o.y ?? 0, stop() { this.off = true; } }; if (this.list.length >= this.N) this.list.shift(); this.list.push(f); return f; }
  update(dt) {
    const L = this.list, d = this.data; for (let i = L.length - 1; i >= 0; i--) { const f = L[i]; f.life -= dt; if (f.life <= 0) f.off = true; f.k = f.off ? f.k - dt * 3 : Math.min(1, f.k + dt * 4); if (f.k <= 0 && f.off) L.splice(i, 1); }
    this.n = L.length; for (let i = 0; i < L.length; i++) { const f = L[i], o = i * 8, p = typeof f.at === 'function' ? f.at() : f.at; if (p) f.p.copy(p); d[o] = f.p.x; d[o + 1] = f.p.y + f.y; d[o + 2] = f.p.z; d[o + 3] = f.reach; d[o + 4] = f.swirl * f.k; d[o + 5] = f.pull * f.k; d[o + 6] = f.lift * f.k; d[o + 7] = f.grip * f.k; }
  }
  air(x, y, z, a) {
    a[0] = a[1] = a[2] = a[3] = 0; const d = this.data; for (let i = 0; i < this.n; i++) {
      const o = i * 8, dx = d[o] - x, dy = d[o + 1] - y, dz = d[o + 2] - z, r = Math.hypot(dx, dz), R = d[o + 3]; let w = 1 - Math.min(1, Math.max(0, (r - R * 0.55) / (R * 0.45))); w *= 1 - Math.min(1, Math.max(0, (Math.abs(dy) - R * 0.8) / (R * 0.8))); if (w <= 0) continue;
      const q = 1 / Math.max(r, 0.05), nx = dx * q, nz = dz * q, core = r / (r + 0.18 * R), sw = d[o + 4] * core * w; let pu = d[o + 5] * core * w; a[0] += nz * sw; a[2] -= nx * sw; if (d[o + 6] === 0) { const l = 1 / Math.max(Math.hypot(r, dy), 0.05); a[0] += dx * l * pu; a[1] += dy * l * pu; a[2] += dz * l * pu; } else { a[0] += nx * pu; a[2] += nz * pu; a[1] += d[o + 6] * w; } a[3] = Math.max(a[3], w * d[o + 7]);
    }
  }
}
