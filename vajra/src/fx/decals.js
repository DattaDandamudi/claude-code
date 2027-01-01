// Marks on the ground and on walls: projected boxes drawn into the G-buffer after the opaque scene, so they are lit, shaded, reflected and fogged like the stone they sit on. G.fx.decals
//
//   add(kind, {pos, normal, size, rot, life, grow, k, color})   kind: crack scorch lichtenberg spit wet dust slag salt ring_wet
// Runs in stage 'water' before the water itself: linear depth is there, the G-buffer may be written. Shape comes from fx_decals (4 x 2 tiles: RG normal, B mask, A heat or height).
// Cost: one box per mark, 1 depth + 2 derivative taps + 1 texture + the lights per covered pixel. Nothing runs while there are none.
import * as THREE from 'three';
import { HEAD, U, LIGHT, interleaved, upload } from './library/glsl.js';
import { FRAME_GLSL, COMMON, PHASE, ENV, SHADOW } from '../render/glsl/common.js';

// tile, albedo rgb, opacity, roughness (<0 keeps the ground's own look: only darkens), bump, heat at birth, seconds of glow, life, fade, grow seconds
const K = {
  crack: { t: 0, s: 0.2, c: [0.030, 0.026, 0.022], a: 0.95, r: 0.95, b: 1.0, life: 45 }, scorch: { t: 1, s: 0.3, c: [0.012, 0.011, 0.010], a: 0.88, r: 0.88, b: 0.25, heat: 0.7, cool: 2.2, life: 60 }, lichtenberg: { t: 2, s: 0.35, c: [0.014, 0.012, 0.012], a: 0.85, r: 0.6, b: 0.5, heat: 1.4, cool: 1.1, life: 40 },
  spit: { t: 3, c: [0.052, 0.034, 0.020], a: 0.92, r: 0.22, b: 0.8, life: 22, grow: 0.12 }, wet: { t: 4, c: [0.02, 0.017, 0.014], a: 0.62, r: 0.16, b: 0.12, life: 16, fade: 9, grow: 0.25 }, dust: { t: 5, s: 0.4, c: [0.40, 0.31, 0.22], a: 0.5, r: 1, b: 0.45, life: 18, fade: 8, grow: 0.5 },
  slag: { t: 6, s: 0.5, c: [0.030, 0.026, 0.024], a: 1, r: 0.55, b: 1.2, heat: 1.45, cool: 11, life: 40 }, salt: { t: 7, s: 0.6, c: [0.74, 0.71, 0.66], a: 0.9, r: 0.7, b: 0.8, life: 40, grow: 0.3 },
};
K.scorch_lightning = K.lichtenberg; K.ring_wet = K.wet; K.water = K.wet; K.scorch_fire = K.scorch; K.cracks = K.crack; K.kiln = K.scorch;
const MAX = 64, ST = 28;
const VS = HEAD + FRAME_GLSL + `in vec3 position; in vec4 iX, iY, iZ, iP, iC, iM, iH; flat out vec3 vX, vY, vZ, vP; flat out float vO; flat out vec4 vC, vM, vH; out vec4 vClip;
void main() { vX = iX.xyz; vY = iY.xyz; vZ = iZ.xyz; vP = iP.xyz; vO = iP.w; vC = iC; vM = iM; vH = iH; vec3 w = iP.xyz + iX.xyz * (position.x * iX.w) + iY.xyz * (position.y * iX.w) + iZ.xyz * (position.z * iY.w); gl_Position = vClip = uProjJ * (uView * vec4(w, 1.0)); }`;
const FS = HEAD + FRAME_GLSL + `#define VJ_NO_ENVMAP
layout(location = 0) out highp vec4 o0; layout(location = 1) out highp vec4 o1; layout(location = 2) out highp vec4 o2; layout(location = 3) out highp vec4 o3;
uniform sampler2D tDecals, tNoise; uniform highp sampler2D tLinDepth, tShadowBlk; uniform highp sampler2DShadow tShadow, tHero;
flat in vec3 vX, vY, vZ, vP; flat in float vO; flat in vec4 vC, vM, vH; in vec4 vClip;
${COMMON}${PHASE}${ENV}${SHADOW}${LIGHT}
vec3 at(ivec2 p) { p = clamp(p, ivec2(0), ivec2(uRes.xy) - 1); return worldPosFromLinear((vec2(p) + 0.5) * uRes.zw + uJitter.xy, texelFetch(tLinDepth, p, 0).r); }
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy); vec3 w = at(p), d = w - vP; vec3 l = vec3(dot(d, vX), dot(d, vY), dot(d, vZ)); float S = vM.x, D = vM.y; if (any(greaterThan(abs(l), vec3(S, S, D)))) discard;
  vec3 a = at(p + ivec2(1, 0)) - w, b = w - at(p - ivec2(1, 0)), c = at(p + ivec2(0, 1)) - w, e = w - at(p - ivec2(0, 1)), gx = dot(a, a) < dot(b, b) ? a : b, gy = dot(c, c) < dot(e, e) ? c : e; vec3 n = normalize(cross(gx, gy)); if (dot(n, uCamPos - w) < 0.0) n = -n;
  float up = dot(n, vZ), ok = smoothstep(0.35, 0.65, up) * smoothstep(D, D * 0.6, abs(l.z)); if (ok <= 0.0) discard;
  vec2 uv = l.xy / S, t = uv * 0.5 + 0.5; float rim = length(uv); vec2 q = (vec2(mod(vM.z, 4.0), floor(vM.z / 4.0)) + clamp(t, 0.01, 0.99)) / vec2(4.0, 2.0); vec2 dx = vec2(length(gx), 0.0) * 0.5 / S / 4.0, dy = vec2(0.0, length(gy)) * 0.5 / S / 2.0; vec4 m = textureGrad(tDecals, q, dx, dy);
  float grow = vH.z, gr = texture(tNoise, w.xz * 0.9 + w.y).r, mask = m.b * smoothstep(grow, grow - 0.25, rim - 0.12 * gr); if (abs(vM.z - 4.0) < 0.5) { vec2 k = uv * 0.34 + vP.xz * 0.173; float f = texture(tNoise, k).r - 0.5, g = texture(tNoise, k * 3.7).r - 0.5; mask = smoothstep(0.0, 0.30, min(1.0, grow) * 0.78 - rim + f * 1.0 + g * 0.5) * smoothstep(1.0, 0.86, rim); } // water finds its own edge
  float al = clamp(mask * (0.75 + 0.5 * gr), 0.0, 1.0) * vC.a * ok * vH.w; if (al < 0.004) discard;
  vec2 b2 = (m.rg * 2.0 - 1.0) * vM.w; n = normalize(n + (vX * b2.x + vY * b2.y) * mask); vec3 V = normalize(uCamPos - w); float sh = sunShadowFast(w + n * 0.02); vec3 L = uSunColor * (sh * max(dot(n, uSunDir), 0.0) * IPI) + envDiffuse(n) * IPI * (1.0 - 0.45 * mask * vM.w), li; for (int i = 0; i < int(uLightN.x + 0.5); i++) { vec3 E = ptLight(i, w, li); L += E * IPI * max(dot(n, li), 0.0); }
  vec3 col = vC.rgb * (0.85 + 0.3 * gr) * L; float heat = vH.x * smoothstep(0.15, 0.9, m.a) * (0.6 + 0.8 * gr); if (heat > 0.01) col += hot(880.0 + 640.0 * min(heat, 1.3)) * min(heat, 1.6) * 30.0 * glare(); vec3 vn = mat3(uView) * n;
  o0 = vec4(col * al, al); o1 = vec4(vec3(octEncode(vn), vH.y) * al, al); o2 = vec4(0.0); float f0 = 0.04, fr = f0 + (1.0 - f0) * pow(1.0 - max(dot(n, V), 0.0), 5.0) * (1.0 - vH.y * 0.7); o3 = vec4(vec3(fr * vO) * al, al);
}`;
const _n = new THREE.Vector3(), _x = new THREE.Vector3(), _y = new THREE.Vector3();

export default class Decals {
  constructor(G, p, max = MAX) {
    this.G = G; this.max = Math.max(8, Math.min(MAX, max)); this.list = Array.from({ length: this.max }, () => ({ on: false, x: new Float32Array(3), y: new Float32Array(3), z: new Float32Array(3), p: new Float32Array(3), c: new Float32Array(4) })); this.head = 0; this.n = 0; this.data = new Float32Array(this.max * ST); this.s = 3;
    const g = (this.g = new THREE.InstancedBufferGeometry()), b = new THREE.BoxGeometry(2, 2, 2); g.setAttribute('position', b.attributes.position); g.setIndex(b.index); g.instanceCount = 0; this.ib = interleaved(g, this.data, ST, [['iX', 4], ['iY', 4], ['iZ', 4], ['iP', 4], ['iC', 4], ['iM', 4], ['iH', 4]]);
    this.tex = { value: null }; const m = (this.mat = new THREE.RawShaderMaterial({ name: 'fx-decals', glslVersion: THREE.GLSL3, vertexShader: VS, fragmentShader: FS, uniforms: { ...U, tDecals: this.tex }, side: THREE.BackSide, depthTest: false, depthWrite: false, transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor })); m.toneMapped = false; this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.matrixAutoUpdate = false; this.scene = new THREE.Scene(); this.scene.matrixWorldAutoUpdate = false; this.scene.add(this.mesh);
  }
  add(kind, o = {}) {
    const k = K[kind]; if (!k || !o.pos) return null; let d = null, old = this.list[0]; for (const e of this.list) { if (!e.on) { d = e; break; } if (e.born < old.born) old = e; } d ||= old; const s = (o.size ?? 1) * 0.5 * (0.9 + 0.2 * this.r()), r = o.rot ?? this.r() * 6.283; d.on = true; d.born = this.t || 0; d.k = k; _n.copy(o.normal || THREE.Object3D.DEFAULT_UP).normalize(); _x.set(Math.cos(r), 0, Math.sin(r)); if (o.dir) { _x.copy(o.dir); } _x.addScaledVector(_n, -_x.dot(_n)); if (_x.lengthSq() < 0.01) _x.set(0, 1, 0).addScaledVector(_n, -_n.y); _x.normalize(); _y.crossVectors(_n, _x);
    d.x[0] = _x.x; d.x[1] = _x.y; d.x[2] = _x.z; d.y[0] = _y.x; d.y[1] = _y.y; d.y[2] = _y.z; d.z[0] = _n.x; d.z[1] = _n.y; d.z[2] = _n.z; d.p[0] = o.pos.x; d.p[1] = o.pos.y; d.p[2] = o.pos.z; const c = o.color || k.c; d.c[0] = c[0]; d.c[1] = c[1]; d.c[2] = c[2]; d.c[3] = k.a * (o.k ?? 1); d.s = s; d.depth = Math.max(0.12, Math.min(0.6, s * 0.45)); d.life = o.life ?? k.life; d.fade = k.fade ?? Math.min(6, d.life * 0.3); d.grow = o.grow ?? k.grow ?? 0.05; d.heat = (k.heat || 0) * (o.heat ?? 1); return d;
  }
  r() { return (this.s = (this.s * 16807) % 2147483647) / 2147483647; }
  update(dt) { this.t = (this.t || 0) + dt; let n = 0; for (const d of this.list) { if (!d.on) continue; if (this.t - d.born > d.life) { d.on = false; continue; } n++; } this.n = n; }
  render(ctx) {
    if (!this.n || !this.tex.value) return; const D = this.data; let n = 0; for (const d of this.list) {
      if (!d.on) continue; const o = n++ * ST, t = this.t - d.born; D[o] = d.x[0]; D[o + 1] = d.x[1]; D[o + 2] = d.x[2]; D[o + 3] = d.s; D[o + 4] = d.y[0]; D[o + 5] = d.y[1]; D[o + 6] = d.y[2]; D[o + 7] = d.depth; D[o + 8] = d.z[0]; D[o + 9] = d.z[1]; D[o + 10] = d.z[2]; D[o + 11] = 0; D[o + 12] = d.p[0]; D[o + 13] = d.p[1]; D[o + 14] = d.p[2]; D[o + 15] = d.k.s ?? 1; D[o + 16] = d.c[0]; D[o + 17] = d.c[1]; D[o + 18] = d.c[2]; D[o + 19] = d.c[3]; D[o + 20] = d.s; D[o + 21] = d.depth; D[o + 22] = d.k.t; D[o + 23] = d.k.b; D[o + 24] = d.heat * Math.exp(-t / (d.k.cool || 1)); D[o + 25] = d.k.r; D[o + 26] = 0.25 + 1.25 * (1 - Math.exp(-t / Math.max(0.001, d.grow) * 2.5)); D[o + 27] = Math.min(1, (d.life - t) / d.fade);
    }
    this.g.instanceCount = n; upload(this.ib, n); U.tLinDepth.value = ctx.linDepth; const r = ctx.renderer; r.setRenderTarget(ctx.gbuffer); const ac = r.autoClear; r.autoClear = false; r.render(this.scene, ctx.camera); r.autoClear = ac;
  }
  clear() { for (const d of this.list) d.on = false; this.n = 0; }
}
