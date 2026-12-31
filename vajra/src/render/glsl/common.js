// Shared GLSL (ES 3.00) for every pass and material. Import the chunks you need:
//   import { FRAME_GLSL, COMMON, NOISE, BLUE, SHADOW, ENV, PHASE, BRDF, WIND } from '../glsl/common.js';
// fsMaterial() in render/fullscreen.js prepends FRAME_GLSL + COMMON + PHASE and declares the samplers you mention, so most passes import nothing.
import { FRAME_GLSL } from './frame.js';
export { FRAME_GLSL };

export const COMMON = /* glsl */`
#ifndef VJ_COMMON
#define VJ_COMMON
#ifndef PI
#define PI 3.141592653589793
#endif
#ifndef saturate
#define saturate(a) clamp(a, 0.0, 1.0)
#endif
#define FLAG_DEFAULT 0
#define FLAG_SKIN 1
#define FLAG_FOLIAGE 2
#define FLAG_WET 3
#define FLAG_EMISSIVE 4
float sq(float x) { return x * x; }
float luma(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
float maxc(vec3 c) { return max(c.r, max(c.g, c.b)); }
vec3 rgb2ycocg(vec3 c) { return vec3(dot(c, vec3(0.25, 0.5, 0.25)), dot(c, vec3(0.5, 0.0, -0.5)), dot(c, vec3(-0.25, 0.5, -0.25))); }
vec3 ycocg2rgb(vec3 c) { float t = c.x - c.z; return vec3(t + c.y, c.x + c.z, t - c.y); }
/** Octahedral normals, signed -1..1 so they can live in a half-float target. G-buffer normals are VIEW space. */
vec2 octEncode(vec3 n) { n /= abs(n.x) + abs(n.y) + abs(n.z); return n.z >= 0.0 ? n.xy : (1.0 - abs(n.yx)) * vec2(n.x >= 0.0 ? 1.0 : -1.0, n.y >= 0.0 ? 1.0 : -1.0); }
vec3 octDecode(vec2 e) { vec3 n = vec3(e, 1.0 - abs(e.x) - abs(e.y)); float t = max(-n.z, 0.0); n.x += n.x >= 0.0 ? -t : t; n.y += n.y >= 0.0 ? -t : t; return normalize(n); }
int flagOf(vec4 velocity) { return int(velocity.w + 0.5); }
vec3 viewToWorldDir(vec3 v) { return mat3(uInvView) * v; }
vec3 worldToViewDir(vec3 v) { return mat3(uView) * v; }
/** Hardware depth 0..1 -> positive view distance in metres (along -Z of the camera) and back. */
float linearDepth(float d) { return uClip.x * uClip.y / (uClip.y - d * (uClip.y - uClip.x)); }
float deviceDepth(float z) { return (uClip.y - uClip.x * uClip.y / max(z, uClip.x)) / (uClip.y - uClip.x); }
bool isSky(float d) { return d >= 0.9999999; }
/** Position reconstruction from the uv of a pixel (vUv). Jitter is handled here, do not add it yourself. */
vec3 viewPosFromLinear(vec2 uv, float z) { return vec3(((uv + uJitter.xy) * 2.0 - 1.0) * uClip.zw * z, -z); }
vec3 viewPosFromDepth(vec2 uv, float d) { return viewPosFromLinear(uv, linearDepth(d)); }
vec3 worldPosFromLinear(vec2 uv, float z) { return (uInvView * vec4(viewPosFromLinear(uv, z), 1.0)).xyz; }
vec3 worldPosFromDepth(vec2 uv, float d) { return worldPosFromLinear(uv, linearDepth(d)); }
/** World ray through a pixel, unnormalised with view depth 1: worldPos = uCamPos + viewRay(uv) * linearDepth. */
vec3 viewRay(vec2 uv) { return mat3(uInvView) * vec3(((uv + uJitter.xy) * 2.0 - 1.0) * uClip.zw, -1.0); }
/** View position -> pixel uv (jittered, so it lands on the texel that holds it) and device depth in z. */
vec3 projectView(vec3 vp) { vec4 c = uProjJ * vec4(vp, 1.0); return c.xyz / c.w * 0.5 + 0.5; }
/** World position -> where it was last frame: xy = uv in last frame's textures (render-size ones, jitter included), z = its linear depth then, w = 1 if on screen. */
vec4 reprojectWorld(vec3 wp) {
  vec4 c = uPrevViewProj * vec4(wp, 1.0); vec2 uv = c.xy / c.w * 0.5 + 0.5;
  float on = c.w > 0.0 && all(greaterThan(uv, vec2(0.0))) && all(lessThan(uv, vec2(1.0))) ? 1.0 : 0.0;
  return vec4(uv - uJitter.zw, c.w, on);
}
/** Same for a surface using the velocity buffer. For history that is accumulated without caring about sub-pixel jitter. */
vec2 historyUv(vec2 uv, vec4 velocity) { return uv - velocity.xy; }
/** Interleaved gradient noise, animated so TAA integrates it. */
float ign(vec2 px) { px += 5.588238 * mod(uFrame, 64.0); return fract(52.9829189 * fract(dot(px, vec2(0.06711056, 0.00583715)))); }
#endif
`;

/** Hash, value, gradient, cellular noise. Hashes after Dave Hoskins (MIT). */
export const NOISE = /* glsl */`
#ifndef VJ_NOISE
#define VJ_NOISE
float hash11(float p) { p = fract(p * 0.1031); p *= p + 33.33; p *= p + p; return fract(p); }
float hash12(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float hash13(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
vec2 hash22(vec2 p) { vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973)); q += dot(q, q.yzx + 33.33); return fract((q.xx + q.yz) * q.zy); }
vec3 hash33(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx); }
float vnoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash12(i), hash12(i + vec2(1, 0)), f.x), mix(hash12(i + vec2(0, 1)), hash12(i + vec2(1, 1)), f.x), f.y); }
float vnoise(vec3 p) {
  vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash13(i), hash13(i + vec3(1, 0, 0)), f.x), mix(hash13(i + vec3(0, 1, 0)), hash13(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(hash13(i + vec3(0, 0, 1)), hash13(i + vec3(1, 0, 1)), f.x), mix(hash13(i + vec3(0, 1, 1)), hash13(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
/** Gradient (Perlin) noise, -1..1. */
float pnoise(vec3 p) {
  vec3 i = floor(p), f = fract(p), u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  #define VJ_G(o) dot(hash33(i + o) * 2.0 - 1.0, f - o)
  return mix(mix(mix(VJ_G(vec3(0)), VJ_G(vec3(1, 0, 0)), u.x), mix(VJ_G(vec3(0, 1, 0)), VJ_G(vec3(1, 1, 0)), u.x), u.y),
             mix(mix(VJ_G(vec3(0, 0, 1)), VJ_G(vec3(1, 0, 1)), u.x), mix(VJ_G(vec3(0, 1, 1)), VJ_G(vec3(1, 1, 1)), u.x), u.y), u.z);
}
/** Cellular noise: distance to the nearest feature point, 0..~1. */
float worley(vec2 p) { vec2 i = floor(p), f = fract(p); float d = 1.0; for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 g = vec2(x, y), r = g + hash22(i + g) - f; d = min(d, dot(r, r)); } return sqrt(d); }
float worley(vec3 p) { vec3 i = floor(p), f = fract(p); float d = 1.0; for (int z = -1; z <= 1; z++) for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec3 g = vec3(x, y, z), r = g + hash33(i + g) - f; d = min(d, dot(r, r)); } return sqrt(d); }
float fbm(vec2 p) { float a = 0.5, s = 0.0; for (int i = 0; i < 5; i++) { s += a * vnoise(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p; a *= 0.5; } return s; }
float fbm(vec3 p) { float a = 0.5, s = 0.0; for (int i = 0; i < 5; i++) { s += a * vnoise(p); p = p * 2.02 + 17.3; a *= 0.5; } return s; }
#endif
`;

/** Needs sampler2D tBlueNoise (auto-declared by fsMaterial). blue2(px, k): two decorrelated blue-noise values per pixel, animated over frames; k picks another pair. */
export const BLUE = /* glsl */`
#ifndef VJ_BLUE
#define VJ_BLUE
vec2 blueStatic(vec2 px, int k) { return texelFetch(tBlueNoise, (ivec2(px) + ivec2(k * 47, k * 83)) & 127, 0).rg; }
vec2 blue2(vec2 px, int k) { return fract(blueStatic(px, k) + mod(uFrame, 64.0) * vec2(0.61803399, 0.75487767)); }
vec2 blue2(vec2 px) { return blue2(px, 0); }
#endif
`;

export const PHASE = /* glsl */`
#ifndef VJ_PHASE
#define VJ_PHASE
/** Phase functions, normalised over the sphere. c = dot(ray direction, direction TO the light). */
float hgPhase(float c, float g) { float g2 = g * g, d = max(1.0 + g2 - 2.0 * g * c, 1e-4); return (1.0 - g2) / (12.566370614 * d * sqrt(d)); }
float hgDual(float c, float gf, float gb, float k) { return mix(hgPhase(c, gb), hgPhase(c, gf), k); }
float rayleighPhase(float c) { return 0.0596831 * (1.0 + c * c); }
float miePhaseCS(float c, float g) { float g2 = g * g, d = max(1.0 + g2 - 2.0 * g * c, 1e-4); return 0.1193662 * (1.0 - g2) * (1.0 + c * c) / ((2.0 + g2) * d * sqrt(d)); }
#endif
`;

/** Needs samplerCube tEnv. envSpecular: prefiltered sky radiance; envDiffuse: irradiance E(n), so Lambert reflects albedo / PI * E. World-space directions. */
export const ENV = /* glsl */`
#ifndef VJ_ENV
#define VJ_ENV
vec3 envDiffuse(vec3 n) {
  vec3 e = uSH[0].rgb + uSH[1].rgb * n.y + uSH[2].rgb * n.z + uSH[3].rgb * n.x + uSH[4].rgb * (n.x * n.y) + uSH[5].rgb * (n.y * n.z)
    + uSH[6].rgb * (3.0 * n.z * n.z - 1.0) + uSH[7].rgb * (n.x * n.z) + uSH[8].rgb * (n.x * n.x - n.y * n.y);
  return max(e, vec3(0.0));
}
#ifndef VJ_NO_ENVMAP
vec3 envSpecular(vec3 dir, float rough) { return textureLod(tEnv, dir, rough * 5.0).rgb; }
#endif
#endif
`;

/** Needs sampler2DShadow tShadow (4-cascade atlas), sampler2D tShadowBlk (quarter-size nearest-blocker depth), sampler2DShadow tHero.
 *  sunShadow(wp, n, noise): soft, contact hardening. sunShadowFast(wp): one tap, for ray marching. heroShadow(wp, n, noise): the hero spot. All 0 = shadowed, 1 = lit. */
export const SHADOW = /* glsl */`
#ifndef VJ_SHADOW
#define VJ_SHADOW
int shadowCascade(vec3 wp, float dither, out vec3 q) {
  int n = int(uShadowCfg.z); float lim = 0.494 - 0.06 * dither;
  for (int i = 0; i < n; i++) {
    if (uShadowInfo[i].w < 0.5) continue;
    q = (uShadowMat[i] * vec4(wp, 1.0)).xyz; vec2 m = abs(q.xy - 0.5);
    if (max(m.x, m.y) < lim && q.z < 1.0) return i;
  }
  return -1;
}
vec2 shadowAtlas(int c, vec2 p) { return clamp(p, 0.0015, 0.9985) * 0.5 + vec2(float(c & 1), float(c >> 1)) * 0.5; }
float sunShadowFast(vec3 wp) {
  vec3 q; int c = shadowCascade(wp, 0.0, q); if (c < 0) return 1.0;
  return mix(1.0, textureLod(tShadow, vec3(shadowAtlas(c, q.xy), q.z - uShadowInfo[c].x * 2.0 / uShadowInfo[c].y), 0.0), uShadowCfg.w);
}
float sunShadow(vec3 wp, vec3 n, float noise, out int c) {
  vec3 q; c = shadowCascade(wp, noise, q); if (c < 0) return 1.0;
  float texel = uShadowInfo[c].x, D = uShadowInfo[c].y, L = texel * 0.5 / uShadowCfg.y;
  float ndl = dot(n, uSunDir), s = sqrt(max(1.0 - ndl * ndl, 0.0));
  q = (uShadowMat[c] * vec4(wp + n * texel * (0.6 + 1.6 * s), 1.0)).xyz;
  vec3 mn = (uShadowMat[c] * vec4(n, 0.0)).xyz; // receiver plane slope in cascade space
  vec2 grad = -mn.xy * (L * L) / (min(mn.z * D * D, -1e-3)); // depth change per unit of local xy
  float gm = length(grad), gmax = 9.0 * L / D; if (gm > gmax) { grad *= gmax / gm; gm = gmax; }
  float bias = texel * 0.75 / D, softMax = min(0.45, 24.0 * uSunSoft) / L;
  float phi = noise * 6.2831853; vec2 v = vec2(cos(phi), sin(phi)); const mat2 GA = mat2(-0.7373688, 0.6754903, -0.6754903, -0.7373688);
  // blocker search on the prefiltered quarter-size map
  float zb = 0.0, nb = 0.0; float sb = bias + gm * texel / L * 6.0;
  for (int i = 0; i < 7; i++) {
    vec2 o = i == 0 ? vec2(0.0) : v * sqrt(float(i) / 6.0) * softMax; v = GA * v;
    float z = textureLod(tShadowBlk, shadowAtlas(c, q.xy + o), 0.0).r; if (z < q.z + dot(grad, o) - sb) { zb += z; nb += 1.0; }
  }
  if (nb < 0.5) { // nothing coarse in reach: a tight test still catches contact
    return mix(1.0, textureLod(tShadow, vec3(shadowAtlas(c, q.xy), q.z - bias), 0.0), uShadowCfg.w);
  }
  float rl = clamp((q.z - zb / nb) * D * uSunSoft / L, 1.35 * texel / L, softMax);
  float taps = uShadowCfg.x, sum = 0.0;
  for (float i = 0.0; i < taps; i += 1.0) { vec2 o = v * sqrt((i + 0.5) / taps) * rl; v = GA * v; sum += textureLod(tShadow, vec3(shadowAtlas(c, q.xy + o), q.z + dot(grad, o) - bias), 0.0); }
  return mix(1.0, sum / taps, uShadowCfg.w);
}
float sunShadow(vec3 wp, vec3 n, float noise) { int c; return sunShadow(wp, n, noise, c); }
float heroShadow(vec3 wp, vec3 n, float noise) {
  if (uHeroCfg.x < 0.5) return 1.0;
  vec4 h = uHeroMat * vec4(wp + n * 0.02, 1.0); if (h.w <= 0.0) return 1.0; vec3 q = h.xyz / h.w; if (any(greaterThan(abs(q.xy - 0.5), vec2(0.5))) || q.z > 1.0) return 1.0;
  float phi = noise * 6.2831853, sum = 0.0; vec2 v = vec2(cos(phi), sin(phi)); const mat2 GA = mat2(-0.7373688, 0.6754903, -0.6754903, -0.7373688);
  for (int i = 0; i < 6; i++) { sum += textureLod(tHero, vec3(q.xy + v * sqrt((float(i) + 0.5) / 6.0) * 2.6 * uHeroCfg.y, q.z - 0.0004), 0.0); v = GA * v; }
  return sum / 6.0;
}
#endif
`;

/** GGX, matching what materials/patch.js uses for direct light. */
export const BRDF = /* glsl */`
#ifndef VJ_BRDF
#define VJ_BRDF
float D_ggx(float a, float nh) { float a2 = a * a, d = (nh * a2 - nh) * nh + 1.0; return a2 / (PI * d * d + 1e-7); }
float V_smith(float a, float nv, float nl) { return 0.5 / max(mix(2.0 * nl * nv, nl + nv, a), 1e-4); }
vec3 F_schlick(vec3 f0, float vh) { float f = exp2((-5.55473 * vh - 6.98316) * vh); return f0 * (1.0 - f) + min(1.0, 50.0 * f0.g) * f; }
/** Split-sum environment BRDF without a table (Karis/Lazarov fit): multiply prefiltered radiance by this. */
vec3 envBRDF(vec3 f0, float rough, float nv) {
  vec4 r = rough * vec4(-1.0, -0.0275, -0.572, 0.022) + vec4(1.0, 0.0425, 1.04, -0.04);
  float a = min(r.x * r.x, exp2(-9.28 * nv)) * r.x + r.y; vec2 ab = vec2(-1.04, 1.04) * a + r.zw;
  return f0 * ab.x + ab.y * min(1.0, 50.0 * f0.g);
}
float specOcclusion(float nv, float ao, float rough) { return saturate(pow(nv + ao, exp2(-16.0 * rough - 1.0)) - 1.0 + ao); }
#endif
`;

/** Shared vegetation and cloth sway so shadows, velocity and colour agree. h: 0 at the root, 1 at the tip. sway: amplitude m, frequency, flutter m, stiffness exponent. */
export const WIND = /* glsl */`
#ifndef VJ_WIND
#define VJ_WIND
vec3 windOffset(vec3 wp, vec3 root, float h, float t, vec4 sway) {
  float s = length(uWind), k = pow(clamp(h, 0.0, 1.0), max(sway.w, 0.5)); vec3 d = s > 1e-3 ? uWind / s : vec3(1.0, 0.0, 0.0);
  float ph = dot(root.xz, vec2(0.31, 0.27)), gust = 0.55 + 0.45 * sin(t * 0.7 + dot(root.xz, d.xz) * -0.12 + 1.7 * sin(t * 0.23 + ph)) + 0.35 * uGust;
  float a = min(s, 8.0) * 0.25 * gust; vec3 side = vec3(-d.z, 0.0, d.x);
  vec3 o = d * a * (0.6 + 0.4 * sin(t * sway.y + ph)) + side * a * 0.35 * sin(t * sway.y * 0.8 + ph * 1.7);
  vec3 f = vec3(sin(t * 5.1 + wp.x * 3.1 + wp.y * 2.3), sin(t * 6.3 + wp.z * 2.7 + wp.x), sin(t * 5.7 + wp.y * 3.7 + wp.z)) * sway.z * min(a + 0.15, 1.5);
  o = o * sway.x * k; o.y -= dot(o.xz, o.xz) * 0.35; return o + f * k;
}
#endif
`;
