// Last pass: sharpen, bloom, exposure, grade, tone map, vignette, grain, dither, sRGB -> canvas. Optional inputs set on ctx by post passes, every frame:
//   ctx.hdrOut     HDR image at output size (after motion blur, DoF ...)
//   ctx.bloom      HDR texture, any size; ctx.bloomStrength (default 1) scales it. Added.
//   ctx.exposure   number (linear multiplier) or 1x1 texture whose r is the multiplier. Default: env.exposureEstimate from the lighting state
//   ctx.grade      { exposure, contrast, saturation, tint[3], lift[3], gamma[3], gain[3], vignette, lut (Data3DTexture, display-referred sRGB), lutStrength, tonemap: 'agx'|'aces' }
//                  falls back to env.state.grade. Any field may be missing.
//   ctx.overlay    optional rgba texture blended over the graded image (premultiplied, display-linear): flares, rain on the lens
import * as THREE from 'three';
import { fsMaterial } from '../fullscreen.js';
const FRAG = /* glsl */`
uniform float uExp, uBloomK, uSharp, uContrast, uSat, uVig, uGrain, uAces, uLutK; uniform vec3 uTintC, uLift, uGamma, uGain;
#ifdef HAS_LUT
uniform highp sampler3D tLut;
#endif
#ifdef HAS_OVERLAY
uniform sampler2D tOverlay;
#endif
// AgX (Troy Sobotka), polynomial fit by Benjamin Wrensch, Rec.2020 working space as in three.js (MIT)
vec3 agx(vec3 c) {
  const mat3 A = mat3(0.6274, 0.0691, 0.0164, 0.3293, 0.9195, 0.0880, 0.0433, 0.0113, 0.8956), B = mat3(1.6605, -0.1246, -0.0182, -0.5876, 1.1329, -0.1006, -0.0728, -0.0083, 1.1187);
  const mat3 I = mat3(0.856627153315983, 0.137318972929847, 0.11189821299995, 0.0951212405381588, 0.761241990602591, 0.0767994186031903, 0.0482516061458583, 0.101439036467562, 0.811302368396859);
  const mat3 O = mat3(1.1271005818144368, -0.1413297634984383, -0.14132976349843826, -0.11060664309660323, 1.157823702216272, -0.11060664309660294, -0.016493938717834573, -0.016493938717834257, 1.2519364065950405);
  c = I * (A * c); c = saturate((log2(max(c, vec3(1e-10))) + 12.47393) / 16.5); vec3 x2 = c * c, x4 = x2 * x2; c = 15.5 * x4 * x2 - 40.14 * x4 * c + 31.96 * x4 - 6.868 * x2 * c + 0.4298 * x2 + 0.1191 * c - 0.00232;
  // look: a little film density and colour back
  c = max(c, vec3(0.0)); c = pow(c, vec3(1.14)); float l = luma(c); c = l + (c - l) * 1.22;
  return saturate(B * pow(max(O * c, vec3(0.0)), vec3(2.2)));
}
vec3 aces(vec3 c) { // Stephen Hill's fit of the RRT + ODT (MIT)
  const mat3 I = mat3(0.59719, 0.07600, 0.02840, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777), O = mat3(1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602);
  c = I * (c * 1.25); c = (c * (c + 0.0245786) - 0.000090537) / (c * (0.983729 * c + 0.4329510) + 0.238081); return saturate(O * c); }
vec3 toSrgb(vec3 c) { return mix(c * 12.92, 1.055 * pow(max(c, vec3(1e-5)), vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), c)); }
vec3 tap(vec2 uv) { return max(texture(tHdrOut, uv).rgb, vec3(0.0)); }
void main() {
  vec2 px = uOutRes.zw; vec3 c = tap(vUv);
  if (uSharp > 0.0) { // contrast-adaptive sharpening on tone-compressed values
    float k = uExp; vec3 a = tap(vUv - vec2(px.x, 0.0)), b = tap(vUv + vec2(px.x, 0.0)), d = tap(vUv - vec2(0.0, px.y)), e = tap(vUv + vec2(0.0, px.y));
    #define TC(v) ((v) / (1.0 + maxc(v) * k))
    vec3 s = TC(c), ta = TC(a), tb = TC(b), td = TC(d), te = TC(e); float lo = min(luma(s), min(min(luma(ta), luma(tb)), min(luma(td), luma(te)))), hi = max(luma(s), max(max(luma(ta), luma(tb)), max(luma(td), luma(te))));
    float amp = sqrt(saturate(min(lo, 1.0 / k - hi) / max(hi, 1e-4))), w = -amp * uSharp * 0.2; vec3 r = max((s + (ta + tb + td + te) * w) / (1.0 + 4.0 * w), vec3(0.0)); c = r / max(1.0 - maxc(r) * k, 1e-3); }
  #ifdef HAS_BLOOM
  c += texture(tBloom, vUv).rgb * uBloomK;
  #endif
  float ex = uExp;
  #ifdef HAS_EXPOSURE_TEX
  ex = texture(tExposure, vec2(0.5)).r * uExp;
  #endif
  c *= ex * uTintC; vec2 q = (vUv - 0.5) * vec2(uOutRes.x * uOutRes.w, 1.0); c *= mix(1.0, sq(1.0 / (1.0 + dot(q, q) * 0.9)), uVig);
  c = max(c * uGain + uLift * 0.18, vec3(0.0)); c = 0.18 * pow(c / 0.18 + 1e-6, vec3(uContrast) / uGamma); float l = luma(c); c = max(l + (c - l) * uSat, vec3(0.0));
  c = uAces > 0.5 ? aces(c) : agx(c);
  #ifdef HAS_OVERLAY
  { vec4 o = texture(tOverlay, vUv); c = c * (1.0 - o.a) + o.rgb; }
  #endif
  c = toSrgb(c);
  #ifdef HAS_LUT
  { float n = float(textureSize(tLut, 0).x); c = mix(c, texture(tLut, c * (n - 1.0) / n + 0.5 / n).rgb, uLutK); }
  #endif
  vec2 bn = blue2(gl_FragCoord.xy, 3); float t = bn.x + bn.y - 1.0; // triangular
  float g = luma(c); c += t * uGrain * 0.03 * sqrt(max(g, 0.0)) * (1.0 - g); c += t / 255.0; fragColor = vec4(c, 1.0);
}`;
const V3 = (x) => new THREE.Vector3(x, x, x);
export default class OutputPass {
  static id = 'output'; static stage = 'post'; static order = 1000;
  constructor(p) { this.p = p; this.cache = new Map(); this.u = { uExp: { value: 1 }, uBloomK: { value: 1 }, uSharp: { value: 0.3 }, uContrast: { value: 1 }, uSat: { value: 1 }, uVig: { value: 0.25 }, uGrain: { value: 0 }, uAces: { value: 0 }, uLutK: { value: 1 }, uTintC: { value: V3(1) }, uLift: { value: V3(0) }, uGamma: { value: V3(1) }, uGain: { value: V3(1) }, tLut: { value: null }, tOverlay: { value: null } }; }
  render(ctx) {
    const u = this.u, g = ctx.grade || this.p.env.state.grade || this.none || (this.none = {}), exT = ctx.exposure?.isTexture, k = (ctx.bloom ? 1 : 0) | (exT ? 2 : 0) | (g.lut ? 4 : 0) | (ctx.overlay ? 8 : 0); let m = this.cache.get(k);
    if (!m) this.cache.set(k, m = fsMaterial({ name: 'output', frag: FRAG, uniforms: u, defines: { HAS_BLOOM: !!(k & 1), HAS_EXPOSURE_TEX: !!(k & 2), HAS_LUT: !!(k & 4), HAS_OVERLAY: !!(k & 8) } }));
    const v = (x, a, d) => { if (a) x.fromArray(a); else x.setScalar(d); };
    u.uExp.value = (exT ? 1 : typeof ctx.exposure === 'number' ? ctx.exposure : this.p.env.exposureEstimate) * (g.exposure ?? 1); u.uBloomK.value = ctx.bloomStrength ?? 1; u.uSharp.value = ctx.q.sharpen; u.uContrast.value = g.contrast ?? 1; u.uSat.value = g.saturation ?? 1; u.uVig.value = g.vignette ?? 0.3; u.uGrain.value = ctx.grainDone ? 0 : +ctx.q.grain * (g.grain ?? 1);
    u.uAces.value = g.tonemap === 'aces' ? 1 : 0; u.uLutK.value = g.lutStrength ?? 1; u.tLut.value = g.lut || null; u.tOverlay.value = ctx.overlay || null; v(u.uTintC.value, g.tint, 1); v(u.uLift.value, g.lift, 0); v(u.uGamma.value, g.gamma, 1); v(u.uGain.value, g.gain, 1);
    ctx.fs(m, null);
  }
}
