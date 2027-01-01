// GLSL shared by the fog passes and by anyone who wants to fog a forward-shaded thing (particles, trails, water spray).
//
//   import { FOG_SAMPLE } from '../render/volumetric/glsl.js'   or   G.render.fog.glsl
//   material.uniforms = { ...mine, ...G.render.fog.uniforms }    (shared objects, updated in place every frame)
//   in the fragment shader, on layer 1:
//     color.rgb = fogApply(color.rgb, viewZ);        lit, alpha-blended surfaces. viewZ: metres in front of the camera (-mvPosition.z)
//     color.rgb = fogAdditive(color.rgb, viewZ);     additive glows, premultiplied emission: only dimmed, the air behind them already carries its own light
//     vec4 f = fogSample(uv, viewZ);                 rgb light scattered in between, a transmittance
// Self-contained: needs no frame block, works in ShaderMaterial and RawShaderMaterial (GLSL ES 3.00).
export const FOG_K = 64; // stored radiance and extinction are scaled so that a moonlit haze does not end up in half-float denormals

export const FOG_GRID = /* glsl */`
#ifndef VJ_FOG_GRID
#define VJ_FOG_GRID
#define FOG_K ${FOG_K.toFixed(1)}
uniform highp vec4 uFogGrid;  // froxels across, down, deep, atlas columns
uniform highp vec4 uFogSlice; // z(s) = x (exp(y s) - 1), z: 1 / y, w: far
uniform highp vec4 uFogAtl;   // 1 / atlas size in texels, 1 / columns, 1 / rows
uniform highp vec4 uFogPx;    // 1 / render size, 1 when there is a volume, 0
float sliceZ(float s) { return uFogSlice.x * (exp(uFogSlice.y * s) - 1.0); }
float zSlice(float z) { return log(1.0 + max(z, 0.0) / uFogSlice.x) * uFogSlice.z; }
ivec3 froxelAt(ivec2 p) { ivec2 g = ivec2(uFogGrid.xy), t = p / g; return ivec3(p - t * g, t.y * int(uFogGrid.w) + t.x); }
ivec2 froxelTexel(ivec3 f) { int c = int(uFogGrid.w); return f.xy + ivec2(f.z % c, f.z / c) * ivec2(uFogGrid.xy); }
/** One slice, bilinear inside its own tile. */
vec4 volTap(highp sampler2D s, vec2 uv, float k) { vec2 h = 0.5 / uFogGrid.xy; uv = clamp(uv, h, 1.0 - h); float c = uFogGrid.w, r = floor(k / c + 1e-3); return textureLod(s, (vec2(k - r * c, r) + uv) * uFogAtl.zw, 0.0); }
/** Per-slice data (scattering, extinction) at view depth z: values sit at slice centres. */
vec4 volAt(highp sampler2D s, vec2 uv, float z) { float c = clamp(zSlice(z) - 0.5, 0.0, uFogGrid.z - 1.0), k = min(floor(c), uFogGrid.z - 2.0); return mix(volTap(s, uv, k), volTap(s, uv, k + 1.0), c - k); }
#endif
`;

export const FOG_SAMPLE = FOG_GRID + /* glsl */`
#ifndef VJ_FOG_SAMPLE
#define VJ_FOG_SAMPLE
uniform highp sampler2D tFog;
/** Accumulated from the camera to view depth z. rgb: in-scattered radiance, a: transmittance. Two bilinear taps. */
vec4 fogSample(vec2 uv, float z) {
  float s = min(zSlice(z), uFogGrid.z), k = min(floor(s), uFogGrid.z - 1.0), f = s - k; vec4 b = volTap(tFog, uv, k), a = k < 0.5 ? vec4(0.0, 0.0, 0.0, 1.0) : volTap(tFog, uv, k - 1.0);
  vec4 v = mix(a, b, f); v.rgb *= 1.0 / FOG_K; return v;
}
vec3 fogApply(vec3 c, float z) { if (uFogPx.z < 0.5) return c; vec4 f = fogSample(gl_FragCoord.xy * uFogPx.xy, z); return c * f.a + f.rgb; }
vec3 fogAdditive(vec3 c, float z) { if (uFogPx.z < 0.5) return c; return c * fogSample(gl_FragCoord.xy * uFogPx.xy, z).a; }
#endif
`;

/** Everything a froxel needs to know about itself. Requires FRAME_GLSL, COMMON, BLUE. Froxel uvs ignore the TAA jitter: the volume has its own. */
export const FROXEL = FOG_GRID + /* glsl */`
#ifndef VJ_FROXEL
#define VJ_FROXEL
vec3 fxRay(vec2 uv) { return mat3(uInvView) * vec3((uv * 2.0 - 1.0) * uClip.zw, -1.0); }
/** xyz: this frame's sample offset inside the froxel (0..1), w: a spare random number. Blue noise per slice, golden-ratio steps over time. */
vec4 fxJitter(ivec3 f) { return vec4(blue2(vec2(f.xy), f.z), blue2(vec2(f.xy), f.z + 71)).yzxw; }
#endif
`;

/** Medium noise. tN3: r soft billows, g finer wisps, both equalised to a uniform 0..1 distribution, so any power curve has a known mean. */
export const MEDIUM = /* glsl */`
#ifndef VJ_MEDIUM
#define VJ_MEDIUM
uniform highp sampler3D tN3; uniform vec3 uAdvA, uAdvB; // wind travel of the two octaves, in noise periods
const vec2 N3S = vec2(1.0 / 41.0, 1.0 / 9.7); // one period in metres
/** 0..1, about uniform. k scales the features (1 = billows of 5 to 10 m with 1 m wisps). */
float airNoise(vec3 p, float k) { p *= k; float a = textureLod(tN3, p * N3S.x + uAdvA, 0.0).r, b = textureLod(tN3, p * N3S.y + uAdvB, 0.0).g; return clamp(a * 0.72 + b * 0.42 - 0.07, 0.0, 1.0); }
/** Turns the noise into a density multiplier of mean 1: c 0 = even, 1 = patchy, 2+ = torn. */
float patchy(float n, float c) { return pow(max(n, 1e-3), c) * (1.0 + c); }
#endif
`;

/** Light of a small source scattered towards the camera, integrated along the ray through [t0, t1] in closed form, so a lamp in mist never sparkles.
 *  ro + rd t: normalised view ray. L: position + reach. C: candela rgb + source radius squared. soft: extra radius squared for the footprint. Returns mean in-scattered radiance per unit scattering. */
export const LAMP = /* glsl */`
#ifndef VJ_LAMP
#define VJ_LAMP
vec3 lampFog(vec3 rd, float t0, float t1, vec4 L, vec4 C, float soft, vec3 phase) {
  vec3 d = L.xyz - uCamPos; float tm = dot(d, rd), h2 = max(dot(d, d) - tm * tm, 0.0), tc = clamp(tm, t0, t1) - tm, d2 = h2 + tc * tc, x = d2 / (L.w * L.w); if (x >= 1.0) return vec3(0.0);
  float w = 1.0 - x * x, h = sqrt(h2 + C.w + soft), a = (t0 - tm) / h, b = (t1 - tm) / h, q = 1.0 + a * b, at = atan(b - a, q), I = at / (h * max(t1 - t0, 1e-3));
  return C.rgb * (I * w * w * hgDual(-tc / sqrt(d2 + C.w + soft), phase.x, phase.y, phase.z));
}
#endif
`;
