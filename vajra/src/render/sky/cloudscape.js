// What the clouds are doing: shape parameters per mood, their tweens, wind, the turning of the storm, lightning inside it, and the GLSL that turns all this into density and light.
//   LOOKS[name]          one entry per mood in world/moods.js, picked up from the event mood:change {name, seconds}. Unknown moods fall back to look() from env.state.cloudCover
//   LOOKS[name].at       where the coverage map starts when the mood is cut to (not tweened): chapter 3 opens with a gap in front of Krittika
//   env.state.clouds     optional {any LOOKS key} override, tweens like the rest when set through mood extras: env.set({clouds:{cover:.2}})
//   Events in:           mood:change; lightning {pos|from,to, intensity=1, dur=.35, color}; world:rain {k}
//   flash({pos,intensity,dur,color})   light the clouds from inside
// Lengths in metres, altitude is world y. The storm deck is built at the scale of the game's mountains (base about 400 m, wrapped round the horns of Trikakud), fair-weather cloud at its natural height.
import * as THREE from 'three';
import { PEAKS } from '../../world/layout.js';

const D = { // defaults, and the meaning of every key
  cover: 0.1,          // share of the sky the volumetric layer fills
  type: 0.5,           // 0 stratus sheet, .3 stratocumulus, .6 cumulus, 1 cumulonimbus
  base: 1500, top: 3600, scale: 5200, weather: 30000,   // layer bottom and top, size of one noise tile, size of the coverage map
  sigma: 0.030,        // extinction per metre at density 1
  erode: 0.42, torn: 0.3, // how much detail noise eats, and how much of that is wisps instead of billows
  vortex: 0, wall: 0, eye: 150, deck: 60000, open: 0,   // storm: twist, how far the wall cloud hangs down round the peak, eye radius, deck radius, how far the deck draws back in the east
  spin: 0,             // turns per 1000 s
  drift: 2,            // wind multiplier for cloud altitude
  under: 0,            // degrees by which the light is lowered for clouds: afterglow reaches them from beneath
  glow: 1, amb: 1, cool: 0.2, // sunlight and skylight on cloud; how much bluer than the whole sky's average the light in their shadows is (they see the zenith, not the sunset)
  cirrus: 0.2, veil: 0.2, ripple: 0, // ice cloud: fibres, haze sheet, mackerel
  shadow: 0, shafts: 0, // cloud shadow on the land, crepuscular rays: 0..1
  dim: 1,              // sky light that reaches the air below (aerial perspective under an overcast)
  far: 10,             // aerial perspective: how many real metres one game metre of distance stands for
  bow: 0,              // rainbow, times rain
  horizon: 0,          // storm at night: strength of the dim light that comes in under the deck from the east and models its underside
  flash: 0,            // own sheet lightning per minute when nobody else sends any
};
export const LOOKS = {
  ch1_dusk: { cover: 0.16, type: 0.55, base: 1900, top: 3300, scale: 4200, cirrus: 0.45, veil: 0.12, under: 0, shadow: 0, shafts: 0.35, far: 11, glow: 1.0 },
  ch1_ritual: { cover: 0.14, type: 0.5, base: 1900, top: 3100, scale: 4200, cirrus: 0.55, veil: 0.12, ripple: 0.3, under: 2.5, shafts: 0.3, far: 11, glow: 1, cool: 0.6 },
  ch2_bluehour: { cover: 0, type: 0.3, base: 2200, top: 3000, cirrus: 0.34, veil: 0.05, ripple: 0.0, under: 5.6, far: 9, glow: 1 },
  ch2_depths: { cover: 0, type: 0.3, base: 2200, top: 3000, cirrus: 0.30, veil: 0.05, ripple: 0, under: 6.5, far: 9, glow: 1 },
  ch3_night: { at: [-283, -2449], cover: 0.42, type: 0.26, base: 2400, top: 3500, scale: 3400, weather: 15000, sigma: 0.0060, erode: 0.52, amb: 0.7, torn: 0.7, cirrus: 0.18, veil: 0.15, shadow: 0.45, drift: 5, far: 20 },
  ch3_forge: { cover: 0.60, type: 0.22, base: 2400, top: 3500, scale: 3800, weather: 15000, sigma: 0.0060, erode: 0.46, torn: 0.7, cirrus: 0.18, veil: 0.15, shadow: 0.3, drift: 4, far: 20 },
  ch4_climb: { cover: 0.74, type: 0.7, base: 470, top: 1500, scale: 2300, weather: 9000, sigma: 0.013, erode: 0.55, torn: 0.8, vortex: 0.75, wall: 150, eye: 120, deck: 11000, spin: 3.2, drift: 0.5, cirrus: 0.1, veil: 0.2, dim: 0.30, far: 7, flash: 5, horizon: 0.5, amb: 2.2 },
  ch4_storm: { cover: 0.93, type: 0.8, base: 440, top: 1700, scale: 2300, weather: 9000, sigma: 0.016, erode: 0.52, torn: 0.75, vortex: 1, wall: 190, eye: 110, deck: 10000, spin: 5.2, drift: 0.35, cirrus: 0, veil: 0, dim: 0.34, far: 8, flash: 16, horizon: 0.9, amb: 1.8 },
  ch4_yawn: { cover: 1.0, type: 0.85, base: 400, top: 1800, scale: 2300, weather: 9000, sigma: 0.021, erode: 0.46, torn: 0.7, vortex: 1.15, wall: 210, eye: 190, deck: 8500, spin: -7.5, drift: 0.2, cirrus: 0, veil: 0, dim: 0.35, far: 7, flash: 7, horizon: 1.4, amb: 3.0, cool: 0 },
  ch4_sandhya: { cover: 0.80, type: 0.7, base: 560, top: 1700, scale: 2500, weather: 9000, sigma: 0.022, erode: 0.58, torn: 0.75, vortex: 0.7, wall: 110, eye: 420, deck: 9000, open: 0.62, spin: 2.2, drift: 0.35, under: 6, glow: 0.85, amb: 1.2, cool: 1, cirrus: 0.45, veil: 0.1, shafts: 0.6, dim: 0.8, far: 8 },
  ch4_release: { cover: 0.46, type: 0.68, base: 900, top: 3300, scale: 4000, weather: 17000, sigma: 0.030, erode: 0.46, torn: 0.5, drift: 2.5, cirrus: 0.15, veil: 0.05, shadow: 0.7, shafts: 1, far: 9, bow: 1 },
  credits: { cover: 0.36, type: 0.62, base: 1300, top: 3000, scale: 4200, weather: 17000, sigma: 0.030, erode: 0.46, torn: 0.25, drift: 2.5, cirrus: 0.3, veil: 0.12, shadow: 0.7, shafts: 0.4, far: 9, bow: 0.25 },
};
for (const k in LOOKS) LOOKS[k] = { ...D, ...LOOKS[k] };
/** Something sensible for a lighting state nobody named. */
export function look(s) { const c = s.cloudCover ?? 0.3, storm = Math.min(1, Math.max(0, (Math.hypot(...(s.wind || [0, 0, 0])) - 4) / 4)) * (s.haze > 0.6 ? 1 : 0); return { ...D, cover: c * 0.8 + storm * 0.3, type: 0.45 + storm * 0.4, cirrus: 0.35 * (1 - storm), dim: 1 - 0.6 * storm, under: s.sunDir[1] < 0.06 ? 3 : 0, shadow: s.sunDir[1] > 0.1 ? 0.6 : 0 }; }

/** Uniforms, shells, skylight: all that the flat ice layer needs */
export const CLOUD_HEAD = /* glsl */`
uniform highp sampler3D tCBase, tCDetail; uniform sampler2D tCWeather;
uniform vec4 uC0, uC1, uC2, uC3, uC4, uC5; uniform vec3 uCDir, uCSun, uCBounce, uCTint; uniform vec4 uFlashP[2]; uniform vec3 uFlashC[2]; uniform sampler2D tSkyAmb;
vec3 gAmbT, gAmbB; /* skylight from above and below: call cloudAmbient() first */ void cloudAmbient() { vec3 E = texelFetch(tSkyAmb, ivec2(0), 0).rgb * uC5.w * uCTint; gAmbT = E; gAmbB = E * vec3(0.30, 0.29, 0.28) + uCBounce; }
// uC0 cover type base top | uC1 sigma 1/scale 1/detail erosion | uC2 vortex wall eye deck | uC3 drift.xy angle 1/weather | uC4 axis.xz torn open | uC5 cirrus veil ripple ambient gain
#define CR 6360000.0
float altAt(float y, float t, float mu) { return y + t * mu + t * t * (1.0 - mu * mu) / (2.0 * CR); }
/** Distance to the shell at altitude H from altitude y below it, written so 32 bits are enough */
float toAlt(float y, float mu, float H) { float b = (CR + y) * mu, c = (y - H) * (2.0 * CR + y + H); return -c / (b + sqrt(max(b * b - c, 0.0))); }
`;
const CLOUD_MARCH = /* glsl */`
float rmap(float v, float a, float b) { return (v - a) / (b - a); }
/** Horizontal position in the frame of the air mass: drift, and for the storm rotation about the peak plus a fixed spiral twist */
vec2 airFrame(vec2 p, out float r) {
  vec2 q = p - uC4.xy; r = length(q); float a = uC3.z + uC2.x * 2.3 * log(1.0 + r / 260.0), s = sin(a), c = cos(a); return vec2(c * q.x - s * q.y, s * q.x + c * q.y) + uC3.xy;
}
float gV, gE; /* what cloudShape found: the field before it is clipped, and the fade at bottom and top */
/** Large shapes. Returns density 0..1 before erosion, h: height in the layer 0..1 */
float cloudShape(vec3 p, float alt, float lod, out float h, out vec3 q) {
  float r; vec2 a = airFrame(p.xz, r); q = vec3(a.x, alt, a.y); vec4 w = textureLod(tCWeather, (a + (1.0 - uC2.x) * vec2(0.42, 0.26) * (alt - uC0.z)) * uC3.w, 0.0);
  float vx = saturate(uC2.x), base = uC0.z, cov = uC0.x;
  if (vx > 0.001) { // bands of the mesocyclone, the wall cloud round the horn, the eye, the ragged rim
    float th = atan(p.z - uC4.y, p.x - uC4.x), arm = 0.5 + 0.5 * sin(3.0 * (th + uC3.z + uC2.x * 2.3 * log(1.0 + r / 260.0)) + w.a * 3.0); base += vx * ((arm - 0.5) * 150.0 * smoothstep(120.0, 900.0, r) - uC2.y * exp(-sq(r / 520.0)) * (0.6 + 0.8 * w.g));
    cov = mix(cov, cov * (0.86 + 0.24 * arm), vx); cov *= mix(1.0, smoothstep(uC2.z * 0.55, uC2.z * 1.25, r + (w.a - 0.5) * 60.0), vx * smoothstep(0.35, 1.0, uC4.w + 0.55)); float e = (p.x - uC4.x) / max(r, 1.0), deck = uC2.w * (1.0 - uC4.w * smoothstep(-0.35, 0.75, e)); cov *= 1.0 - smoothstep(deck * 0.62, deck, r * (0.86 + 0.32 * w.r)); }
  else cov *= 1.0 - smoothstep(uC2.w * 0.7, uC2.w, r);
  h = (alt - base) / max(uC0.w * mix(1.0, 0.82 + 0.36 * w.g, 0.7) - base, 1.0); if (h <= 0.0 || h >= 1.0 || cov <= 0.001) return 0.0;
  // a cell of the coverage map is a hill c(x, z); cloud is where the hill rises above a curve f(h), pushed in and out by billows. Flat bottoms, domes, and for storms a spreading top come out of f alone
  float c = mix((w.r - 1.0 + cov) / max(cov * 0.78, 0.30), max(w.r, 0.55) * 1.1, saturate(cov * 2.6 - 1.55)); float ty = saturate(uC0.y + (w.g - 0.5) * 0.3); if (c < -0.25) return 0.0;
  vec3 qn = q * uC1.y; qn.x += h * 0.06 * ty; vec4 n = textureLod(tCBase, qn * vec3(1.0, 1.15, 1.0), lod); float m = (n.r - 0.42) * mix(0.55, 0.85, ty) + (n.g - 0.5) * 0.55 + (n.b - 0.5) * 0.28 + (n.a - 0.5) * 0.14;
  float fs = 0.10 + abs(h - 0.30) * 1.5, fc = 0.04 + 0.92 * pow(h, 0.9), fb = 0.05 + 0.80 * h - 0.34 * smoothstep(0.66, 0.90, h), f = ty < 0.5 ? mix(fs, fc, ty * 2.0) : mix(fc, fb, ty * 2.0 - 1.0); f = mix(f, 0.10 + 0.45 * h, vx * 0.8);
  float lo = h - vx * (0.13 - 0.34 * m); gV = (c + 0.05 - f + m * mix(1.15, 0.95, ty) * smoothstep(-0.35, 0.25, c)) * mix(2.2, 3.6, ty); gE = smoothstep(0.0, mix(0.07, 0.06, vx), lo) * (1.0 - smoothstep(0.90, 1.0, h)); return saturate(gV) * gE;
}
float cloudDensity(vec3 p, float alt, float lod, out float h) {
  vec3 q; float d = cloudShape(p, alt, lod, h, q); if (d <= 0.0) return 0.0;
  vec3 k = q * uC1.z; k.xz += (textureLod(tCWeather, q.xz * uC1.z * 0.21, 0.0).ba - 0.5) * 0.55 * (1.0 - 0.6 * h); vec4 n = textureLod(tCDetail, k, lod); float f = n.r * 0.6 + n.g * 0.28 + n.b * 0.12, wisp = mix(f, 1.0 - f, saturate((1.0 - uC4.z) * 1.15 + h * 2.2 * (1.0 - uC4.z) - 0.1));
  d = saturate(min(gV, 1.6) - wisp * uC1.w * 1.5) * saturate(rmap(gE, wisp * uC1.w * 0.8, 1.0)); return d * (0.55 + 0.75 * h);
}
/** Coarse optical depth from p towards the light */
float cloudLight(vec3 p, float alt, vec3 L, int n, float lod, float thick) { float od = 0.0, h, seg = thick * 0.045, t = 0.0; vec3 q; for (int i = 0; i < n; i++) { float m = t + seg * 0.5; if (cloudShape(p + L * m, alt + L.y * m, lod + float(i) * 0.5, h, q) > 0.0) od += saturate(gV - uC1.w * 0.6) * gE * seg; t += seg; seg *= 1.9; } return od; }
struct Cloud { vec3 L; float T; float z; };
Cloud cloudMarch(vec3 ro, vec3 rd, float steps, float jit, int ls, float maxT) {
  Cloud o; o.L = vec3(0.0); o.T = 1.0; o.z = -1.0; if (uC0.x < 0.004) return o; float lo = uC0.z - uC2.x * (uC2.y * 1.4 + 45.0), hi = uC0.w * 1.12; if (rd.y < -0.004 && ro.y < lo) return o;
  float t0 = ro.y < lo ? toAlt(ro.y, max(rd.y, 0.0005), lo) : 0.0, t1 = ro.y < hi ? toAlt(ro.y, max(rd.y, 0.0005), hi) : 0.0; if (ro.y >= hi) return o; if (rd.y < 0.0 && ro.y > lo) t1 = min(t1, (ro.y - lo) / max(-rd.y, 1e-3)); float thick = hi - lo;
  t1 = min(min(t1, t0 + thick * 9.0 + t0 * 0.6), maxT); if (t0 > min(maxT, uC2.w * 1.5) || t1 <= t0) return o;
  float c = dot(rd, uCDir), sg = uC1.x, dt = min(thick, 1000.0) / (steps * 0.62), gr = 0.95 / steps, t = t0 + max(dt, t0 * gr) * jit, zs = 0.0, ws = 0.0, lodk = 1.0 / max(uC0.w - uC0.z, 1.0); vec3 fl0 = uFlashC[0], fl1 = uFlashC[1]; bool fl = maxc(fl0) + maxc(fl1) > 1e-4;
  float p0 = mix(hgPhase(c, -0.22), hgPhase(c, 0.78), 0.55) + 0.10 * hgPhase(c, 0.965), p1 = mix(hgPhase(c, -0.14), hgPhase(c, 0.45), 0.55), p2 = 0.0795775;
  float fine = 0.0, cap = steps * 1.9; // stride through clear air, step back and walk through cloud
  for (float i = 0.0; i < cap; i += 1.0) { if (t > t1) break;
    vec3 p = ro + rd * t, q; float alt = altAt(ro.y, t, rd.y), h, big = max(dt, t * gr), st = fine > 0.0 ? big * 0.40 : big, lod = clamp(log2(max(st * 0.5, t * 0.0024) * uC1.y * 128.0), 0.0, 4.0), d;
    if (fine <= 0.0) { d = cloudShape(p, alt, lod, h, q); if (d > 0.0) { t = max(t0, t - big * 0.7); fine = 4.0; continue; } t += big; continue; }
    d = cloudDensity(p, alt, lod, h); fine = d > 0.0 ? 4.0 : fine - 1.0;
    if (d > 0.002) {
      float od = cloudLight(p, alt, uCDir, ls, lod + 0.5, thick) * sg, e = d * sg, Ts = exp(-e * st);
      // three octaves of scattering: each sees a thinner cloud and a rounder phase function. Beer-powder keeps lit edges from going chalky
      float pw = 1.0 - 0.72 * exp(-d * sg * thick * 0.10 - od * 0.35) * saturate(0.75 - 0.5 * c);
      vec3 s = uCSun * (exp(-od) * p0 + 0.52 * exp(-od * 0.34) * p1 + 0.30 * exp(-od * 0.10) * p2) * pw * 1.35;
      float up = exp(-(1.0 - h) * thick * sg * 0.11 * uC0.x), dn = exp(-h * thick * sg * 0.045 * uC0.x); s += (gAmbT * up * (0.30 + 0.70 * h) + gAmbB * dn * (1.0 - 0.6 * h)) * 0.0795775 * 3.2 * (0.55 + 0.45 * exp(-d * 2.5));
      s *= mix(1.0, 1.30 - 1.0 * smoothstep(uC0.z - 130.0, uC0.z + 190.0, alt), saturate(uC2.x)); // under a storm the hanging parts catch what light there is, the recesses none
      if (fl) { vec3 a = uFlashP[0].xyz - p, b = uFlashP[1].xyz - p; float r0 = uFlashP[0].w, r1 = uFlashP[1].w, da = length(a), db = length(b); s += fl0 * exp(-da / (r0 * 2.4)) / (1.0 + sq(da / (r0 * 0.5))) + fl1 * exp(-db / (r1 * 2.4)) / (1.0 + sq(db / (r1 * 0.5))); }
      float w = o.T * (1.0 - Ts); o.L += w * s; zs += w * t; ws += w; o.T *= Ts; if (o.T < 0.012) { o.T = 0.0; break; }
    }
    t += st;
  }
  if (ws > 0.0) o.z = zs / ws; o.T = saturate((o.T - 0.012) / 0.988); return o;
}
`;
export const CLOUD_LIB = CLOUD_HEAD + CLOUD_MARCH;
/** Ice cloud: one flat layer, full resolution, no march. Returns premultiplied light and transmittance. */
export const CIRRUS_LIB = /* glsl */`
uniform sampler2D tCirrus; uniform vec4 uCi; uniform vec3 uCiSun, uCiDir; // uCi: fibres, veil, ripples, 1/size
/** px: angular size of a pixel. Needs cloudAmbient() */
vec4 cirrus(vec3 ro, vec3 rd, float px) {
  if (rd.y < 0.012 || uCi.x + uCi.y + uCi.z < 0.01) return vec4(0.0, 0.0, 0.0, 1.0); float t = toAlt(ro.y, rd.y, 9000.0); vec2 p = (ro.xz + rd.xz * t) + uC3.xy * 0.8; p = mat2(0.94, -0.34, 0.34, 0.94) * p;
  float lod = clamp(log2(t * px / sqrt(rd.y) * uCi.w * 1024.0), 0.0, 9.0); vec4 a = textureLod(tCirrus, p * uCi.w, lod), b = textureLod(tCirrus, p.yx * uCi.w * vec2(0.61, 0.57) + 0.37, max(lod - 0.7, 0.0)); vec3 w = textureLod(tCWeather, p * uCi.w * 0.33, 0.0).bra;
  float cv = 1.0 - uCi.x, m = smoothstep(cv - 0.22, cv + 0.38, w.x), m2 = smoothstep(cv - 0.05, cv + 0.45, w.y), hair = textureLod(tCirrus, p * uCi.w * vec2(2.7, 3.1), lod + 1.55).r;
  float d = 1.35 * m * a.r * (0.35 + 1.1 * a.g) * (0.62 + 0.75 * hair) + 0.7 * m2 * b.r + uCi.y * 0.5 * a.g * (0.25 + 0.75 * w.x) * (0.8 + 0.4 * hair) + uCi.z * 1.2 * a.b * smoothstep(0.5, 0.85, w.y) * smoothstep(0.35, 0.7, a.g); d *= smoothstep(0.012, 0.09, rd.y);
  float mu = max(rd.y, 0.10), od = d * 0.36 / mu * 0.55, T = exp(-od), c = dot(rd, uCiDir), ph = mix(hgPhase(c, 0.12), hgPhase(c, 0.72), 0.42) + 0.05 * hgPhase(c, 0.96);
  return vec4((uCiSun * ph * 1.6 + gAmbT * 0.0795775 * 2.4) * (1.0 - T), T);
}
`;

const V3 = () => new THREE.Vector3(), V4 = () => new THREE.Vector4(), KEYS = Object.keys(D), ss = (t) => t * t * (3 - 2 * t), step = (a, b, x) => ss(Math.min(1, Math.max(0, (x - a) / (b - a))));
export default class Cloudscape {
  constructor(p, G, atmo) {
    this.p = p; this.G = G; this.atmo = atmo; this.c = { ...D }; this.from = null; this.to = null; this.t = 1; this.d = 1; this.named = null; this.wx = 0; this.wz = 0; this.ang = 0; this.dAng = 0; this.mx = 0; this.mz = 0; this.flashNow = 0; this.rain = 0; this.rainTo = 0; this.stamp = 0; this.last = -1;
    this.fl = [0, 1].map(() => ({ t: 1, d: 1, i: 0, col: [1, 1, 1], pos: V3(), r: 260, seed: 0 })); this.next = 0; this.idle = 1e9; this.wait = 3; this.rng = G.rng?.fork ? G.rng.fork(77) : Math.random;
    const u = (v) => ({ value: v }); this.U = { tCBase: u(null), tCDetail: u(null), tCWeather: u(null), uC0: u(V4()), uC1: u(V4()), uC2: u(V4()), uC3: u(V4()), uC4: u(V4()), uC5: u(V4()), uCDir: u(V3().set(0, 1, 0)), uCSun: u(V3()), uCBounce: u(V3()), uCTint: u(V3().set(1, 1, 1)), tSkyAmb: atmo.U.tSkyAmb, uFlashP: u([V4(), V4()]), uFlashC: u([V3(), V3()]) };
    this.I = { tCirrus: u(null), uCi: u(V4()), uCiSun: u(V3()), uCiDir: u(V3().set(0, 1, 0)) }; const E = G.events; if (!E) return;
    E.on('mood:change', (e) => this.mood(e.name, e.seconds || 0, e.rain)); E.on('lightning', (e) => { this.idle = 0; this.flash(e || {}); }); E.on('world:rain', (e) => { this.rainTo = e?.k ?? 0; });
  }
  mood(name, seconds = 0, rain) { const L = LOOKS[name]; this.named = L ? name : null; if (rain !== undefined) this.rainTo = rain; if (L) this.go(L, seconds); if (seconds <= 0) { this.rain = this.rainTo; const a = L?.at || [0, 0]; this.wx = a[0]; this.wz = a[1]; this.ang = 0; } }
  go(look, seconds) { if (seconds <= 0) { Object.assign(this.c, look); this.t = 1; this.stamp++; this.p.env.invalidate(); } else { this.from = { ...this.c }; this.to = look; this.t = 0; this.d = seconds; } }
  flash({ pos, from, to, intensity = 1, dur = 0.38, color } = {}) {
    if (this.G.settings?.get?.('accessibility.flashLimit')) { intensity *= 0.3; dur = Math.max(dur, 1.2); } const f = this.fl[this.next ^= 1], P = pos || from || to, c = this.c, r = this.rng;
    if (P) { const a = Array.isArray(P) ? P : [P.x, P.y, P.z]; f.pos.set(a[0], Math.max(a[1], c.base + (c.top - c.base) * 0.18), a[2]); } else { const a = r() * 6.283, d = 250 + r() * 2200; f.pos.set(PEAKS[1].x + Math.cos(a) * d, c.base + (c.top - c.base) * (0.15 + 0.4 * r()), PEAKS[1].z + 30 + Math.sin(a) * d); }
    f.soft = !!this.G.settings?.get?.('accessibility.flashLimit'); f.t = 0; f.d = dur; f.i = intensity; f.seed = r() * 100; f.r = 190 + r() * 170; const k = color ? (Array.isArray(color) ? color : [color.r, color.g, color.b]) : [0.72, 0.80, 1.0]; f.col[0] = k[0]; f.col[1] = k[1]; f.col[2] = k[2];
  }
  /** Return stroke, a gap, one or two weaker strokes, afterglow. With the flash limit on: one slow swell and no flicker. */
  env(f) { if (f.t >= 1) return 0; if (f.soft) return Math.sin(Math.PI * Math.sqrt(f.t)) ** 2; const t = f.t, s = f.seed; const h = (k) => { const x = Math.sin(s * 12.9898 + k * 78.233) * 43758.5453; return x - Math.floor(x); }; let v = Math.exp(-t * 9); for (let k = 1; k < 4; k++) { const a = 0.12 + 0.62 * h(k); if (t > a) v = Math.max(v, (0.35 + 0.6 * h(k + 9)) * Math.exp(-(t - a) * 15)); } return v * (1 - t * t); }
  /** Once per rendered frame, before anything samples the clouds. */
  update(dt, noise) {
    const s = this.p.env.state, c = this.c; let moved = false;
    if (!this.named && this.G.time) { const L = look(s), k = `${s.cloudCover},${s.sunDir[1].toFixed(2)},${s.haze}`; if (k !== this.auto) { this.auto = k; this.go(L, this.p.env.tw.size ? 0.5 : 0); } }
    if (this.t < 1) { this.t = Math.min(1, this.t + dt / this.d); const e = ss(this.t); for (const k of KEYS) c[k] = this.from[k] + (this.to[k] - this.from[k]) * e; moved = true; } const over = s.clouds; if (over) for (const k in over) if (k in D && c[k] !== over[k]) { c[k] = over[k]; moved = true; }
    this.rain += (this.rainTo - this.rain) * (1 - Math.exp(-dt * 0.5)); this.mx = -s.wind[0] * dt * 3.2 * c.drift; this.mz = -s.wind[2] * dt * 3.2 * c.drift; { const ca = Math.cos(this.ang), sa = Math.sin(this.ang); this.wx += ca * this.mx - sa * this.mz; this.wz += sa * this.mx + ca * this.mz; } this.dAng = c.spin * 0.0062832 * dt; this.ang = (this.ang + this.dAng) % 6.2831853;
    // lightning
    this.idle += dt; if (c.flash > 0 && this.idle > 7) { this.wait -= dt; if (this.wait <= 0) { this.wait = -Math.log(1 - 0.98 * this.rng()) * 60 / c.flash; const i = 0.35 + 0.65 * this.rng(); this.flash({ intensity: i, dur: 0.3 + 0.35 * this.rng() }); const k = i * (this.G.settings?.get?.('accessibility.flashLimit') ? 0.012 : 0.04); this.p.env.flash([0.72 * k, 0.8 * k, k], 0.3); } }
    const U = this.U; for (let i = 0; i < 2; i++) { const f = this.fl[i]; if (f.t < 1) f.t = Math.min(1, f.t + dt / f.d); const e = this.env(f) * f.i * 5.5; U.uFlashP.value[i].set(f.pos.x, f.pos.y, f.pos.z, f.r); U.uFlashC.value[i].set(f.col[0] * e, f.col[1] * e, f.col[2] * e); } this.flashNow = Math.max(this.env(this.fl[0]) * this.fl[0].i, this.env(this.fl[1]) * this.fl[1].i);
    U.tCBase.value = noise.base.texture; U.tCDetail.value = noise.detail.texture; U.tCWeather.value = noise.weather.texture; this.I.tCirrus.value = noise.cirrus.texture;
    U.uC0.value.set(c.cover, c.type, c.base, c.top); U.uC1.value.set(c.sigma, 1 / c.scale, 7.3 / c.scale, c.erode); U.uC2.value.set(c.vortex, c.wall, c.eye, c.deck); U.uC3.value.set(this.wx, this.wz, this.ang, 1 / c.weather); U.uC4.value.set(PEAKS[1].x, PEAKS[1].z + 25, c.torn, c.open); U.uC5.value.set(c.cirrus, c.veil, c.ripple, c.amb); U.uCTint.value.set(1 - 0.42 * c.cool, 1 - 0.12 * c.cool, 1 + 0.5 * c.cool);
    this.light(s, c); this.I.uCi.value.set(c.cirrus, c.veil, c.ripple, 1 / 26000); if (moved && (this.stamp++ & 15) === 0) this.p.env.invalidate();
    // under a broken or closed deck the hemisphere of light arrives slowly changing: refresh the image-based light now and then
    this.since = (this.since || 0) + dt; if (this.since > 20 && c.cover > 0.3) { this.since = 0; this.p.env.invalidate(); }
  }
  /** The light the clouds see: sun or moon, whichever matters, at the altitude of the layer, lowered by `under` degrees when the afterglow comes from beneath. */
  light(s, c) {
    const A = this.atmo, U = this.U, I = this.I, S = 8.5 * s.skyIntensity, tint = A.U.uMieTint.value, sd = s.sunDir, el = Math.asin(Math.max(-1, Math.min(1, sd[1]))), low = (dir, deg, out) => { const e = Math.asin(dir[1]) - deg * Math.PI / 180, h = Math.hypot(dir[0], dir[2]) || 1, k = Math.cos(e) / h; out.set(dir[0] * k, Math.sin(e), dir[2] * k); };
    const hKm = (c.base + c.top) / 2000, lift = c.under * Math.PI / 180, T = A.T(Math.sin(el + lift * 0.45), hKm, this._a ||= [0, 0, 0]), Tc = A.T(Math.sin(el + lift * 0.85), 9, this._b ||= [0, 0, 0]), dusk = step(-0.16, -0.02, sd[1]);
    // three candidates: sun, moon, and under a storm deck the strip of sky in the east. The strongest wins and dips to nothing as another takes over, so the change of direction is never seen
    const mk = s.moonIntensity * step(-0.02, 0.08, s.moonDir[1]), m = s.moonColor, n = s.nightGlow, nl = Math.max(n[0], n[1], n[2], 1e-5), hz = c.horizon * nl * 9 * Math.min(1, c.vortex), P = [Math.max(T[0], T[1]) * S * dusk, mk * 1.1 * (1 - 0.85 * Math.min(1, c.vortex) * step(0.6, 0.9, c.cover)), hz]; let w = 0; for (let i = 1; i < 3; i++) if (P[i] > P[w]) w = i;
    const o = Math.max(P[(w + 1) % 3], P[(w + 2) % 3]), g = c.glow * step(0, 0.4, (P[w] - o) / (P[w] + 1e-6)), K0 = s.sunColor, kl = Math.max(K0[0], K0[1], K0[2], 1e-4), tl = Math.max(T[0] * tint.x, 1e-4); this.moonKey = w !== 0;
    if (w === 0) { const mix = 0.55 * dusk, f = (i, t) => (t * (1 - mix) + K0[i] / kl * tl * mix) * S * g * dusk; U.uCSun.value.set(f(0, T[0] * tint.x), f(1, T[1] * tint.y), f(2, T[2] * tint.z)); low(sd, c.under, U.uCDir.value); } // half way to the hand-picked key colour
    else if (w === 1) { U.uCSun.value.set(m[0] * mk * 1.1 * g, m[1] * mk * 1.1 * g, m[2] * mk * 1.1 * g); low(s.moonDir, 0, U.uCDir.value); }
    else { const k = hz * g / nl; U.uCSun.value.set(n[0] * k, n[1] * k, n[2] * k); U.uCDir.value.set(0.96, -0.24, -0.12).normalize(); }
    const cs = Math.max(Tc[0], Tc[1]) * S * dusk, cm = mk * 1.1 > cs; if (cm) { I.uCiSun.value.set(m[0] * mk, m[1] * mk, m[2] * mk); low(s.moonDir, 0, I.uCiDir.value); } else { I.uCiSun.value.set(Tc[0] * S * dusk * c.glow, Tc[1] * S * dusk * c.glow, Tc[2] * S * dusk * c.glow); low(sd, c.under, I.uCiDir.value); }
    // skylight comes from the clear-sky table (atmosphere.js, tSkyAmb); this is the sunlit ground shining up
    const K = this.p.env.sun, b = K.intensity * Math.max(0, K.dir.y) * 0.22 * c.amb; U.uCBounce.value.set(K.color.r * b, K.color.g * b * 0.86, K.color.b * b * 0.66);
  }
}
