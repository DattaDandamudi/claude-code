// Lens flare and light streaks. Order 60 of stage 'post', drawn into the bloom texture (half size), so the final pass pays nothing for them.
// SUN   a soft glare with faint uneven rays, and five dim ghosts from the lens elements. Its strength is measured, not assumed: one pixel averages what the finished image really shows inside the sun's disc,
//       so ridges, leaves, clouds and haze occlude it by themselves, and its colour is the colour of the disc that got through. No flare from the moon, lamps or fires: those are bloom's business.
// STREAK  anamorphic streaks exist for two things only: lightning and the reforged vajra. They are made from the bright pixels near registered segments, never from the whole frame.
//   const h = G.render.get('flare').streak({from: Vector3, to?: Vector3, radius=.6 m, strength=1, life=.25 s, color?: [r,g,b]}) -> {stop(), from, to, strength}      (life 0: until stop())
//   also fed by the event 'fx:lightning' {from, to, life?, strength?} (a streak at the end that strikes), and by G.vajra itself once its form is 'vajra'.
import * as THREE from 'three';
import { fsMaterial } from '../fullscreen.js';
import { FRAME_GLSL } from '../glsl/common.js';
import { additive, clamp, ease, postClock, setting, tier } from '../post/util.js';
const SEE = /* glsl */`uniform sampler2D tOld; uniform vec4 uSun; uniform float uRate, uEx; void main() { // uSun: uv, radius as a fraction of the height, 1 when in front
  vec3 s = vec3(0.0); float n = 0.0; if (uSun.w > 0.5) { for (int i = 0; i < 20; i++) { float a = float(i) * 2.39996323, r = sqrt((float(i) + 0.5) / 20.0) * uSun.z * 0.92; vec2 uv = uSun.xy + vec2(cos(a) * uOutRes.y * uOutRes.z, sin(a)) * r; vec3 c = max(textureLod(tHdrOut, uv, 0.0).rgb, vec3(0.0)); bool in_ = all(greaterThan(uv, vec2(0.0))) && all(lessThan(uv, vec2(1.0))); if (in_ && luma(c) < 1e7) s += c; } s /= 20.0; }
  float ex = uEx;
  #ifdef EXPOSURE_TEX
  ex = texelFetch(tExposure, ivec2(0), 0).r;
  #endif
  float l = luma(s), want = luma(uSkyD.rgb), v = smoothstep(0.02, 0.5, l / max(want, 1e-3)) * smoothstep(4.0, 30.0, l * ex); vec4 o = vec4(s / max(maxc(s), 1e-4), v); vec4 old = texelFetch(tOld, ivec2(0), 0); fragColor = uRate >= 1.0 || !(old.a >= 0.0) ? o : mix(old, o, vec4(vec3(uRate), uRate)); fragColor.rgb = v > 0.01 ? fragColor.rgb : old.rgb; }`;
// quads: x position along the line sun -> centre -> beyond (0 = on the sun, 1 = centre), y size (fraction of the height), z kind (0 disc, 1 ring, 2 glare), w brightness; colours are coatings, multiplied into the sun's own
const PARTS = [[0, 1.1, 2, 0.95, 1, 1, 1], [0.62, 0.030, 0, 0.110, 1.0, 0.72, 0.42], [0.80, 0.016, 0, 0.130, 0.55, 0.85, 0.62], [1.34, 0.075, 0, 0.060, 0.62, 0.52, 0.85], [1.62, 0.038, 1, 0.095, 1.0, 0.62, 0.36], [2.05, 0.190, 1, 0.034, 0.50, 0.70, 0.78]];
const PV = `precision highp float;\n${FRAME_GLSL}` + /* glsl */`in vec3 position; in vec4 aP; in vec3 aC; uniform sampler2D tSee; uniform vec4 uSun; uniform float uK, uEx; out vec2 vP; out vec3 vC; flat out float vKind;
#ifdef EXPOSURE_TEX
uniform highp sampler2D tExposure;
#endif
void main() { vec4 s = texelFetch(tSee, ivec2(0), 0); float v = s.a * uK; if (v < 0.004) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; } float ex = uEx;
  #ifdef EXPOSURE_TEX
  ex = texelFetch(tExposure, ivec2(0), 0).r;
  #endif
  vec2 c = mix(uSun.xy, vec2(0.5), aP.x), asp = vec2(uOutRes.y * uOutRes.z, 1.0), off = (uSun.xy - 0.5) * 2.0; vKind = aP.z; vP = position.xy; float edge = aP.z > 1.5 ? 1.0 : smoothstep(1.25, 0.55, length(off)); // ghosts leave before the sun does
  vC = s.rgb * aC * aP.w * v * edge / max(ex, 1e-4); gl_Position = vec4((c + position.xy * aP.y * asp * (aP.z > 1.5 ? 1.0 : 1.0 + 0.25 * length(off))) * 2.0 - 1.0, 0.0, 1.0); }`;
const PF = `precision highp float;\n` + /* glsl */`in vec2 vP; in vec3 vC; flat in float vKind; uniform float uT; out highp vec4 o;
float h(float n) { return fract(sin(n * 91.7) * 47453.5); } float vn(float x) { float i = floor(x), f = x - i; f = f * f * (3.0 - 2.0 * f); return mix(h(i), h(i + 1.0), f); }
void main() { float r = length(vP), a = atan(vP.y, vP.x); if (r > 1.0) discard; vec3 c;
  if (vKind > 1.5) { float x = a * 2.546479, ray = 0.55 * vn((a + 3.1416) * 9.0) * vn((a + 3.1416) * 23.0) + 0.35 * pow(abs(cos(a * 7.0 + 0.4)), 60.0); float core = exp(-r * 13.0), wide = exp(-r * 4.2) * 0.16; c = vec3(1.0, 0.94, 0.86) * (core + wide) * (1.0 - r) + vec3(1.0, 0.80, 0.60) * ray * exp(-r * 7.5) * 0.30 * (1.0 - r); }
  else { float blades = cos(3.14159 / 9.0) / cos(mod(a, 6.28318 / 9.0) - 3.14159 / 9.0), q = r / mix(1.0, blades, 0.55), e = 1.0 - smoothstep(0.86, 0.98, q); // nine rounded aperture blades
    c = vKind < 0.5 ? mix(vec3(0.75), vec3(1.0, 0.9, 1.1), smoothstep(0.3, 0.95, q)) * e : vec3(smoothstep(0.62, 0.80, q), smoothstep(0.66, 0.84, q), smoothstep(0.70, 0.88, q)) * e; }
  o = vec4(c * vC, 0.0); }`;
const PRE = /* glsl */`uniform vec4 uSeg[8]; uniform vec3 uSegP[8]; uniform int uN; uniform float uEx; void main() { float asp = uOutRes.x * uOutRes.w, m = 0.0; vec2 p = vUv * vec2(asp, 1.0);
  for (int i = 0; i < uN; i++) { vec4 s = uSeg[i]; vec2 ab = s.zw - s.xy, ap = p - s.xy; float t = clamp(dot(ap, ab) / max(dot(ab, ab), 1e-8), 0.0, 1.0), d = length(ap - ab * t); m = max(m, uSegP[i].y * (1.0 - smoothstep(uSegP[i].x * 0.5, uSegP[i].x, d))); }
  if (m <= 0.0) { fragColor = vec4(0.0); return; } float ex = uEx;
  #ifdef EXPOSURE_TEX
  ex = texelFetch(tExposure, ivec2(0), 0).r;
  #endif
  vec3 c = vec3(0.0); for (int y = 0; y < 2; y++) for (int x = 0; x < 4; x++) { vec3 k = max(textureLod(tHdrOut, vUv + (vec2(x, y) - vec2(1.5, 0.5)) * vec2(2.0, 2.0) * uOutRes.zw, 0.0).rgb, vec3(0.0)) * ex; float l = maxc(k); if (l < 1e7) c += k / max(l, 1e-4) * min(max(l - 1.5, 0.0) * 2.0, 40.0); } fragColor = vec4(c * 0.125 * m, 1.0); }`;
const SMEAR = /* glsl */`uniform sampler2D tSrc; uniform vec2 uStep; void main() { vec3 c = textureLod(tSrc, vUv, 0.0).rgb; float w = 1.0; for (int i = 1; i <= 4; i++) { float k = exp(-float(i) * uStep.y); vec2 o = vec2(float(i) * uStep.x, 0.0); c += (textureLod(tSrc, vUv + o, 0.0).rgb + textureLod(tSrc, vUv - o, 0.0).rgb) * k; w += 2.0 * k; } fragColor = vec4(c / w, 1.0); }`;
const LAY = /* glsl */`uniform sampler2D tSrc; uniform float uEx; uniform vec3 uCol; void main() { vec3 c = textureLod(tSrc, vUv, 0.0).rgb; float ex = uEx;
  #ifdef EXPOSURE_TEX
  ex = texelFetch(tExposure, ivec2(0), 0).r;
  #endif
  fragColor = vec4((luma(c) * uCol + c * 0.35) / max(ex, 1e-4), 0.0); }`;
const MAXS = 8, _a = new THREE.Vector4(), _b = new THREE.Vector4(), _v = new THREE.Vector3(), SUN_R = 0.40 * Math.PI / 180;
export default class FlarePass {
  static id = 'flare'; static stage = 'post'; static order = 60;
  constructor(p, G) {
    this.p = p; this.G = G; this.clock = postClock(G); this.list = []; this.i = 0; this.fresh = true; this.cam = new THREE.Camera(); this.strength = 1; const v = (x) => ({ value: x });
    this.u = { tOld: v(null), tSee: v(null), uSun: v(new THREE.Vector4()), uRate: v(1), uEx: v(1), uK: v(1), uT: v(0), tExposure: v(null), tSrc: v(null), uStep: v([0, 0]), uCol: v([0.34, 0.62, 1.15]), uN: v(0), uSeg: v(Array.from({ length: MAXS }, () => new THREE.Vector4())), uSegP: v(Array.from({ length: MAXS }, () => new THREE.Vector3())) };
    const F = { size: [1, 1], filter: THREE.NearestFilter }; this.see = [p.createRT('flareSee0', F), p.createRT('flareSee1', F)]; this.cache = new Map();
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.setAttribute('aP', new THREE.InstancedBufferAttribute(new Float32Array(PARTS.flatMap((q) => q.slice(0, 4))), 4)); g.setAttribute('aC', new THREE.InstancedBufferAttribute(new Float32Array(PARTS.flatMap((q) => q.slice(4))), 3)); g.instanceCount = PARTS.length;
    this.quads = new THREE.Mesh(g, null); this.quads.frustumCulled = false; this.scene = new THREE.Scene(); this.scene.matrixWorldAutoUpdate = false; this.scene.add(this.quads);
    G.events.on('fx:lightning', (e) => { const at = e?.to || e?.from; if (at) this.streak({ life: 0.22, radius: 0.7, strength: e.strength ?? 1, ...(e.life ? { life: e.life } : null), from: at }); }); // only where it strikes: a whole bolt smeared sideways is a curtain this.auto = null;
  }
  enabled(q) { return q.flares > 0 && tier(q, 'flares'); }
  streak(o) { const h = { from: (o.from.clone ? o.from : new THREE.Vector3(...o.from)).clone(), to: null, radius: o.radius ?? 0.6, strength: o.strength ?? 1, life: o.life ?? 0.25, t: 0, off: false, stop() { this.off = true; } }; h.to = o.to ? (o.to.clone ? o.to.clone() : new THREE.Vector3(...o.to)) : h.from.clone(); if (this.list.length >= 32) this.list.shift(); this.list.push(h); return h; }
  mat(kind, tex) { const k = kind + tex; let m = this.cache.get(k); if (m) return m; const d = { EXPOSURE_TEX: tex }, u = this.u;
    if (kind === 'quads') { m = new THREE.RawShaderMaterial({ name: 'flare-quads', glslVersion: THREE.GLSL3, uniforms: u, vertexShader: (tex ? '#define EXPOSURE_TEX\n' : '') + PV, fragmentShader: PF }); m.toneMapped = false; additive(m); }
    else { const { tExposure, ...own } = u; m = fsMaterial({ name: 'flare-' + kind, frag: { see: SEE, pre: PRE, smear: SMEAR, lay: LAY }[kind], uniforms: own, defines: d }); if (kind === 'lay') additive(m); } this.cache.set(k, m); return m; }
  glow(ctx) { if (ctx.glowRT && ctx.bloom) return ctx.glowRT; if (!this.own) this.own = this.p.createRT('flareOwn', { size: 'out', scale: 0.5 }); const r = ctx.renderer; r.setRenderTarget(this.own); r.clear(true, false, false); ctx.bloom = this.own.texture; ctx.bloomStrength = 1; ctx.bloomLoss = 0; return (ctx.glowRT = this.own); }
  render(ctx) {
    const u = this.u, tex = !!ctx.exposure?.isTexture, s = this.p.env.state, c = this.p.ctx, dt = this.clock.dt; u.uEx.value = tex ? 1 : typeof ctx.exposure === 'number' ? ctx.exposure : ctx.exposureEstimate; u.tExposure.value = tex ? ctx.exposure : null; u.uK.value = this.strength * ctx.q.flares; if (ctx.cut) this.fresh = true; if (!ctx.bloom) ctx.glowRT = null;
    // sun
    const d = s.sunDir; _a.set(d[0], d[1], d[2], 0).applyMatrix4(c.viewProj); const x = _a.x / _a.w, y = _a.y / _a.w, on = s.sunIntensity > 0 && d[1] > -0.02 && _a.w > 0 && Math.abs(x) < 1.1 && Math.abs(y) < 1.1;
    if (on) { u.uSun.value.set(x * 0.5 + 0.5, y * 0.5 + 0.5, SUN_R / (2 * Math.tan(this.G.camera.fov * Math.PI / 360)), 1); u.uRate.value = this.fresh ? 1 : ease(14, dt); u.tOld.value = this.see[this.i].texture; this.i ^= 1; ctx.fs(this.mat('see', tex), this.see[this.i]); u.tSee.value = this.see[this.i].texture; this.fresh = false; const rt = this.glow(ctx), r = ctx.renderer; this.quads.material = this.mat('quads', tex); r.setRenderTarget(rt); r.render(this.scene, this.cam); } else this.fresh = true;
    this.streaks(ctx, tex);
  }
  streaks(ctx, tex) {
    const G = this.G, u = this.u, L = this.list, V = G.vajra, vp = ctx.viewProj, asp = ctx.outRes.x / ctx.outRes.y, dt = G.time.dt || 0; let n = 0;
    for (let i = L.length - 1; i >= 0; i--) { const h = L[i]; h.t += dt; if (h.off || (h.life > 0 && h.t > h.life)) L.splice(i, 1); }
    const put = (a, b, r, k) => { if (n >= MAXS || k <= 0.01) return; _a.set(a.x, a.y, a.z, 1).applyMatrix4(vp); _b.set(b.x, b.y, b.z, 1).applyMatrix4(vp); if (_a.w < 0.2 && _b.w < 0.2) return; if (_a.w < 0.2) _a.lerp(_b, (0.2 - _a.w) / (_b.w - _a.w)); else if (_b.w < 0.2) _b.lerp(_a, (0.2 - _b.w) / (_a.w - _b.w));
      const P = r * ctx.projMatrix.elements[5] * 0.5; u.uSeg.value[n].set((_a.x / _a.w * 0.5 + 0.5) * asp, _a.y / _a.w * 0.5 + 0.5, (_b.x / _b.w * 0.5 + 0.5) * asp, _b.y / _b.w * 0.5 + 0.5); u.uSegP.value[n].set(clamp(P / Math.min(_a.w, _b.w), 0.02, 0.25), k, 0); n++; };
    if (V?.form === 'vajra' && V.pos && V.object?.visible !== false) { const st = V.state, k = st === 'flight' || st === 'recall' ? 0.9 : V.empowered > 0 || V.charge01 > 0.6 ? 0.6 : G.astra?.rudra ? 0.6 : 0.22; this.vk = (this.vk || 0) + (k - (this.vk || 0)) * ease(8, this.clock.dt); put(V.pos, V.pos, 0.55, this.vk); }
    for (let i = L.length - 1; i >= 0 && n < MAXS; i--) { const h = L[i]; put(h.from, h.to, h.radius, h.strength * (h.life > 0 ? Math.pow(1 - h.t / h.life, 0.7) : 1)); }
    u.uN.value = n; this.active = n; if (!n) return; if (setting(G, 'accessibility.flashLimit', 0)) for (let i = 0; i < n; i++) u.uSegP.value[i].y *= 0.35;
    if (!this.st) this.make(); const [a, b] = this.st, W = a.width, go = (src, dst, step, fall) => { u.tSrc.value = src.texture; u.uStep.value = [step / W, fall]; ctx.fs(this.mat('smear', false), dst); };
    ctx.fs(this.mat('pre', tex), a); const z = Math.max(W / 320, 0.25); go(a, b, 1.0 * z, 0.10); go(b, a, 3.6 * z, 0.16); go(a, b, 10.5 * z, 0.30); u.tSrc.value = b.texture; ctx.fs(this.mat('lay', tex), this.glow(ctx));
  }
  make() { const s = this.p.size, z = [Math.max(32, Math.ceil(s.W / 8)), Math.max(32, Math.ceil(s.H / 4))]; this.p.releaseRT('streak0'); this.p.releaseRT('streak1'); this.st = [this.p.createRT('streak0', { size: z }), this.p.createRT('streak1', { size: z })]; }
  resize() { if (this.st) this.make(); }
  restored() { this.fresh = true; }
  debugState() { return { streaks: this.active || 0 }; }
}
