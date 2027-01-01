// The look of the film: everything that turns exposed scene light into display colour, baked every time it changes into a 32 x 32 x 32 table (a 1024 x 32 strip) that the final pass reads twice.
// So the chain below may be as long as it likes: it runs for 32768 pixels, and only on frames where a mood, a treatment or a setting moves.
//   in   linear Rec.709, exposed (0.18 = mid grey), encoded log2(1 + 512 x) / 15, good to 64
//   mood grade: gain, lift, gamma, contrast around 0.18, saturation (same meaning as in passes/output.js)
//   tone curve: AgX (or ACES when grade.tonemap says so), with the hue drift of a layered emulsion put back
//   print: dye density (strong colour is dense, so deep rather than bright), inter-layer coupling, silver retention, split toning in the mood's own hues, paper black that never reaches zero
//   eyes and screens: daltonisation in LMS, brightness, contrast with a soft toe and shoulder; optional 3D LUT of the mood; sRGB encoding
import * as THREE from 'three';
import { fsMaterial } from '../fullscreen.js';
import { daltonise } from './cvd.js';

export const LUT_N = 32;
/** GLSL for the reader: vec3 filmLut(vec3 exposedLinear) -> display sRGB. */
export const FILM_READ = /* glsl */`uniform sampler2D tFilm;
vec3 filmLut(vec3 c) { float m = maxc(c); c *= 64.0 / max(64.0, m); c = log2(1.0 + 512.0 * max(c, vec3(0.0))) / 15.0; float b = c.b * 31.0, s = floor(min(b, 30.999)); vec2 p = vec2((c.r * 31.0 + 0.5) / 1024.0, (c.g * 31.0 + 0.5) / 32.0);
  return mix(textureLod(tFilm, vec2(p.x + s / 32.0, p.y), 0.0).rgb, textureLod(tFilm, vec2(p.x + (s + 1.0) / 32.0, p.y), 0.0).rgb, b - s); }`;
const BAKE = /* glsl */`
uniform vec3 uLift, uGamma, uGain, uShadow, uHigh; uniform vec4 uTone, uPrint, uUser; uniform mat3 uEyes; uniform float uLutK;
// uTone: contrast, saturation, aces, warmth   uPrint: density, silver, split amount, paper black   uUser: brightness, contrast
#ifdef HAS_LUT
uniform highp sampler3D tLut;
#endif
// AgX (Troy Sobotka), polynomial fit by Benjamin Wrensch, Rec.2020 working space as in three.js (MIT)
vec3 agx(vec3 c) {
  const mat3 A = mat3(0.6274, 0.0691, 0.0164, 0.3293, 0.9195, 0.0880, 0.0433, 0.0113, 0.8956), B = mat3(1.6605, -0.1246, -0.0182, -0.5876, 1.1329, -0.1006, -0.0728, -0.0083, 1.1187);
  const mat3 I = mat3(0.856627153315983, 0.137318972929847, 0.11189821299995, 0.0951212405381588, 0.761241990602591, 0.0767994186031903, 0.0482516061458583, 0.101439036467562, 0.811302368396859);
  const mat3 O = mat3(1.1271005818144368, -0.1413297634984383, -0.14132976349843826, -0.11060664309660323, 1.157823702216272, -0.11060664309660294, -0.016493938717834573, -0.016493938717834257, 1.2519364065950405);
  c = I * (A * c); c = saturate((log2(max(c, vec3(1e-10))) + 12.47393) / 16.5); vec3 x2 = c * c, x4 = x2 * x2; c = 15.5 * x4 * x2 - 40.14 * x4 * c + 31.96 * x4 - 6.868 * x2 * c + 0.4298 * x2 + 0.1191 * c - 0.00232;
  c = max(c, vec3(0.0)); c = pow(c, vec3(1.14)); float l = luma(c); c = l + (c - l) * 1.22;
  return saturate(B * pow(max(O * c, vec3(0.0)), vec3(2.2)));
}
vec3 aces(vec3 c) { // Stephen Hill's fit of the RRT + ODT (MIT)
  const mat3 I = mat3(0.59719, 0.07600, 0.02840, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777), O = mat3(1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602);
  c = I * (c * 1.25); c = (c * (c + 0.0245786) - 0.000090537) / (c * (0.983729 * c + 0.4329510) + 0.238081); return saturate(O * c); }
vec3 toSrgb(vec3 c) { return mix(c * 12.92, 1.055 * pow(max(c, vec3(1e-5)), vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), c)); }
vec3 soft(vec3 c, float k) { return mix(0.5 * pow(2.0 * c, vec3(k)), 1.0 - 0.5 * pow(max(2.0 - 2.0 * c, vec3(0.0)), vec3(k)), step(0.5, c)); } // contrast that bends instead of clipping
void main() {
  vec2 t = gl_FragCoord.xy - 0.5; float b = floor(t.x / 32.0); vec3 c = (exp2(vec3(t.x - b * 32.0, t.y, b) / 31.0 * 15.0) - 1.0) / 512.0;
  c *= mix(vec3(1.0), vec3(1.14, 1.0, 0.82), uTone.w) ; c = max(c * uGain + uLift * 0.18, vec3(0.0)); c = 0.18 * pow(c / 0.18 + 1e-6, 1.0 / uGamma); float l = luma(c) + 1e-6, q = uTone.x - 1.0; c *= pow(max(c, vec3(1e-6)) / 0.18, vec3(q * 0.35)) * pow(l / 0.18, q * 0.65); l = luma(c); // contrast mostly on brightness, so a hard grade does not redden every flame
  c = max(l + (c - l) * uTone.y, vec3(0.0));
  vec3 sc = c; c = uTone.z > 0.5 ? aces(c) : agx(c);
  { // film answers layer by layer: as an orange gets brighter its green layer catches up, so flame and brass turn gold instead of salmon. The curve keeps its own maximum and minimum, the middle channel moves
    vec3 p = sc / (sc + 0.55); float a = maxc(p), b = min(p.r, min(p.g, p.b)), A = maxc(c), B = min(c.r, min(c.g, c.b)), w = sc.g >= sc.b ? saturate((sc.r - sc.b) / max(maxc(sc), 1e-6)) : 0.0;
    c = mix(c, B + (A - B) * (p - b) / max(a - b, 1e-6), 0.85 * (0.3 + 0.7 * w)); }
  // --- print stock, in display-linear light
  float mx = maxc(c), mn = min(c.r, min(c.g, c.b)), s = (mx - mn) / (mx + 1e-4); c *= 1.0 - uPrint.x * 0.34 * s * s * smoothstep(0.0, 0.5, mx); // dyes subtract: the stronger the colour, the darker
  vec3 D = log(c + 0.006); const mat3 COUPLE = mat3(0.060, -0.028, -0.008, -0.036, 0.064, -0.044, -0.024, -0.036, 0.052); c = max(exp(D + COUPLE * D * uPrint.x) - 0.006, vec3(0.0)); // rows sum to zero: greys stay grey
  l = luma(c); { float e = sqrt(l), o = e < 0.5 ? 2.0 * e * e : 1.0 - 2.0 * (1.0 - e) * (1.0 - e); c = mix(c, mix(c, vec3(l), 0.55) * (o * o / max(l, 1e-4)) , uPrint.y * 0.7); } // silver left in the print: contrast up, colour down
  l = sqrt(luma(c)); float ws = (1.0 - l) * (1.0 - l) * smoothstep(0.0, 0.06, l), wh = l * l * (1.0 - 0.6 * smoothstep(0.75, 1.0, l)); c *= mix(vec3(1.0), uShadow, ws * uPrint.z) * mix(vec3(1.0), uHigh, wh * uPrint.z);
  c = c * (1.0 - uPrint.w) + uShadow * uPrint.w;
  { vec3 e = max(uEyes * c, vec3(0.0)); e *= mix(1.0, luma(c) / max(luma(e), 1e-4), 0.7); c = saturate(e); } c = toSrgb(c); // the correction moves colour, not exposure
  c = pow(c, vec3(1.0 / uUser.x)); c = soft(c, uUser.y);
  #ifdef HAS_LUT
  { float n = float(textureSize(tLut, 0).x); c = mix(c, texture(tLut, c * (n - 1.0) / n + 0.5 / n).rgb, uLutK); }
  #endif
  fragColor = vec4(c, 1.0);
}`;
/** Scale a tint so that it does not change brightness. */
export const even = (a) => { const l = 0.2126 * a[0] + 0.7152 * a[1] + 0.0722 * a[2]; return [a[0] / l, a[1] / l, a[2] / l]; };
export class Film {
  constructor(p) {
    this.p = p; this.rt = p.createRT('film', { size: [LUT_N * LUT_N, LUT_N] }); this.key = new Float64Array(36); this.old = new Float64Array(36).fill(NaN); this.lut = undefined; this.bakes = 0; const v = (x) => ({ value: x }), V = () => new THREE.Vector3(1, 1, 1);
    this.u = { uLift: v(V()), uGamma: v(V()), uGain: v(V()), uShadow: v(V()), uHigh: v(V()), uTone: v(new THREE.Vector4()), uPrint: v(new THREE.Vector4()), uUser: v(new THREE.Vector4(1, 1, 0, 0)), uEyes: v(new THREE.Matrix3()), uLutK: v(1), tLut: v(null) };
    this.mats = [fsMaterial({ name: 'film-bake', frag: BAKE, uniforms: this.u }), null]; this.eyes = null;
  }
  get texture() { return this.rt.texture; }
  invalidate() { this.old.fill(NaN); }
  /** f: {lift,gamma,gain[3], contrast,saturation,aces,warm, density,silver,split,black, shadow[3],high[3], brightness,userContrast, eyes,eyesK, lut,lutStrength}. Draws only when something changed. */
  bake(f, ctx) {
    const k = this.key, u = this.u; let i = 0; for (const a of [f.lift, f.gamma, f.gain, f.shadow, f.high]) { k[i++] = a[0]; k[i++] = a[1]; k[i++] = a[2]; }
    k[i++] = f.contrast; k[i++] = f.saturation; k[i++] = f.aces; k[i++] = f.warm; k[i++] = f.density; k[i++] = f.silver; k[i++] = f.split; k[i++] = f.black; k[i++] = f.brightness; k[i++] = f.userContrast; k[i++] = f.eyesK; k[i++] = { none: 0, protan: 1, deutan: 2, tritan: 3 }[f.eyes] || 0; k[i++] = f.lut ? f.lutStrength : 0;
    let same = this.lut === (f.lut || null); for (let j = 0; same && j < i; j++) if (!(Math.abs(k[j] - this.old[j]) < 1e-4)) same = false; if (same) return false; this.old.set(k); this.lut = f.lut || null; this.bakes++;
    u.uLift.value.fromArray(f.lift); u.uGamma.value.fromArray(f.gamma); u.uGain.value.fromArray(f.gain); u.uShadow.value.fromArray(f.shadow); u.uHigh.value.fromArray(f.high); u.uTone.value.set(f.contrast, f.saturation, f.aces, f.warm); u.uPrint.value.set(f.density, f.silver, f.split, f.black); u.uUser.value.set(f.brightness, f.userContrast, 0, 0);
    const e = `${f.eyes}${f.eyesK}`; if (e !== this.eyes) { this.eyes = e; u.uEyes.value.set(...daltonise(f.eyes, f.eyesK)); } u.tLut.value = f.lut || null; u.uLutK.value = f.lutStrength ?? 1;
    if (f.lut && !this.mats[1]) this.mats[1] = fsMaterial({ name: 'film-bake-lut', frag: BAKE, uniforms: u, defines: { HAS_LUT: true } }); ctx.fs(this.mats[f.lut ? 1 : 0], this.rt); return true;
  }
}
