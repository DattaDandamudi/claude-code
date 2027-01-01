// Grains: the small hard things (sparks, embers, drops, chips, grit, leaves, ash, motes, fireflies), simulated and drawn on the GPU. G.fx.grains.
//
//   spawn(kind, x,y,z, vx,vy,vz, life, size, r,g,b, floorY, delay=0)     kind: index from KIND. size: radius in metres. rgb: albedo, or gain of the glow. Nothing is allocated.
//
// State lives in four RGBA32F textures, 256 texels wide: position+age, velocity+rest, life size seed kind, colour+floor. New grains are scattered into it as points, once per frame.
// The step is one draw over the live rows: gravity, drag against moving air (wind, curl noise, up to eight force fields), collision with last frame's depth buffer, with the floor under the burst as
// fallback where the screen knows nothing. Slots are two rings, short lives and long ones, so the draw call only covers the live span. One draw per ring, premultiplied, unsorted: grains are a few pixels wide.
// Cost on 'high': up to 61 k texels x 8 reads to step (11 where something is hit), 4 reads per vertex to draw, no texture read per pixel. Larger soft things (dust, smoke, steam, fireballs) are puffs: library/puffs.js
import * as THREE from 'three';
import { fxMaterial, spriteGeometry, fxMesh, HEAD, U } from './library/glsl.js';
import { FRAME_GLSL, COMMON } from '../render/glsl/common.js';

// mode 0 streak that glows | 1 glowing point | 2 soft speck that is lit | 3 drop | 4 flake, leaf, petal | 5 chip
// g gravity  d drag 1/s  c curl m/s  cs curl scale 1/m  w share of the wind  b bounce  f what friction leaves of the sliding speed  hit 0 bounce 1 vanish 2 stick
// st exposure of the streak in s, or the shape of a flake (0 leaf 1 petal 2 ash)   fi, fo fade-in and fade-out share of life   tw twinkle   T0 T1 temperature, 0 = plain colour   o opacity   sp spin
const D = { mode: 2, g: 9.81, d: 0.5, c: 0, cs: 1, w: 0, b: 0.3, f: 0.6, hit: 0, st: 0, fi: 0.02, fo: 0.3, tw: 0, T0: 0, T1: 0, o: 1, sp: 0, end: 1 };
const KINDS = {
  spark: { mode: 0, d: 1.1, b: 0.42, f: 0.75, st: 0.020, fo: 0.45, T0: 2500, T1: 1250, end: 0.5 },          // burning metal: white-gold to dull red, skips over stone
  ember: { mode: 1, g: -0.55, d: 1.5, c: 1.1, cs: 1.3, w: 0.85, b: 0, tw: 0.55, T0: 1750, T1: 1050, fo: 0.5, end: 0.6 },
  grit: { mode: 2, d: 1.6, b: 0.12, f: 0.3, hit: 2, o: 0.9, fo: 0.35 },
  chip: { mode: 5, d: 0.25, b: 0.34, f: 0.62, fo: 0.15, sp: 9 },
  drop: { mode: 3, d: 0.45, hit: 1, st: 0.016, o: 0.5, fo: 0.2 },
  mote: { mode: 2, g: 0.02, d: 2.5, c: 0.16, cs: 0.9, w: 0.5, b: 0, o: 0.55, fi: 0.25, fo: 0.4 },
  firefly: { mode: 1, g: 0, d: 1.6, c: 0.75, cs: 0.45, w: 0.1, b: 0, tw: 2, fi: 0.2, fo: 0.3 },
  arc: { mode: 0, g: 3, d: 2.4, c: 7, cs: 4, b: 0.5, st: 0.012, fo: 0.5, tw: 0.8 },
  leaf: { mode: 4, g: 1.7, d: 1.7, c: 1.0, cs: 0.6, w: 0.8, b: 0, f: 0.2, hit: 2, st: 0, fi: 0.06, fo: 0.15, sp: 2.4 },
  petal: { mode: 4, g: 1.1, d: 1.9, c: 0.8, cs: 0.7, w: 0.9, b: 0, f: 0.2, hit: 2, st: 1, fi: 0.05, fo: 0.15, sp: 1.8 },
  ash: { mode: 4, g: 0.55, d: 1.8, c: 0.7, cs: 0.9, w: 0.9, b: 0, f: 0.1, hit: 2, st: 2, fi: 0.08, fo: 0.25, sp: 2.2 },
  molten: { mode: 0, d: 0.08, b: 0.06, f: 0.2, hit: 2, st: 0.014, fo: 0.3, T0: 2050, T1: 1150, end: 0.9 },
  foam: { mode: 2, g: 0.4, d: 2.2, c: 0.5, cs: 2, w: 0.3, b: 0, o: 0.85, fo: 0.5 },
  light: { mode: 1, g: -0.35, d: 1.4, c: 0.45, cs: 1.2, w: 0.2, b: 0, tw: 0.25, fi: 0.15, fo: 0.55 },      // prana, river light: no temperature, only colour
  salt: { mode: 5, d: 0.25, b: 0.38, f: 0.6, fo: 0.2, sp: 12 },
  glint: { mode: 0, g: 0, d: 5, st: 0.026, b: 0, fo: 0.6 },                                               // a struck edge: straight, over in a blink
  drip: { mode: 3, d: 0.05, hit: 1, st: 0.010, o: 0.55, fo: 0.05 },
  plasma: { mode: 1, g: 0, d: 3, c: 2.2, cs: 2.5, tw: 0.7, fi: 0.05, fo: 0.5, end: 0.4 },
};
export const KIND = Object.fromEntries(Object.keys(KINDS).map((k, i) => [k, i]));
const NK = Object.keys(KINDS).length, W = 256, STRIDE = 17, MAXQ = 12288, NF = 8;
const table = (f) => { const a = new Float32Array(NK * 4); Object.values(KINDS).forEach((k, i) => a.set(f({ ...D, ...k }), i * 4)); return a; };

const SPAWN_VS = HEAD + `in vec4 position, aV, aS, aC; in float aSlot; uniform vec2 uSize; flat out vec4 v0, v1, v2, v3;
void main() { v0 = position; v1 = aV; v2 = aS; v3 = aC; float y = floor((aSlot + 0.5) / ${W}.0); gl_Position = vec4((vec2(aSlot - y * ${W}.0, y) + 0.5) / uSize * 2.0 - 1.0, 0.0, 1.0); gl_PointSize = 1.0; }`;
const OUT4 = 'layout(location = 0) out highp vec4 o0; layout(location = 1) out highp vec4 o1; layout(location = 2) out highp vec4 o2; layout(location = 3) out highp vec4 o3;\n';
const SPAWN_FS = HEAD + OUT4 + 'flat in vec4 v0, v1, v2, v3; void main() { o0 = v0; o1 = v1; o2 = v2; o3 = v3; }';
export const FIELD_GLSL = /* glsl */`
uniform vec4 uF[${NF * 2}]; uniform int uNF; // xyz centre, w reach | x swirl, y pull, z lift (all m/s), w grip
/** Moving air of whirlwinds, inhalations and gales at p. w: how firmly it grips. */
vec4 fieldAir(vec3 p) { vec4 a = vec4(0.0); for (int i = 0; i < uNF; i++) { vec4 f = uF[i * 2], g = uF[i * 2 + 1]; vec3 d = f.xyz - p; vec2 h = d.xz; float r = length(h), R = f.w, w = 1.0 - smoothstep(R * 0.55, R, r); w *= 1.0 - smoothstep(R * 0.8, R * 1.6, abs(d.y)); if (w <= 0.0) continue;
  vec2 n = h / max(r, 0.05); float core = r / (r + 0.18 * R); a.xyz += w * (vec3(n.y, 0.0, -n.x) * g.x * core + (g.z == 0.0 ? normalize(d + 1e-5) : vec3(n.x, 0.0, n.y)) * g.y * core + vec3(0.0, g.z, 0.0)); a.w = max(a.w, w * g.w); } return a; }
`;
const CURL = /* glsl */`
/** Divergence-free by construction: each component depends only on the other two axes. Two octaves. */
vec3 curlAir(vec3 q, float t) { vec3 a = vec3(sin(q.y + t) + cos(q.z * 1.3 - t * 0.7), sin(q.z * 1.1 + t * 0.8) + cos(q.x * 1.2 + t), sin(q.x + 2.1 - t * 0.9) + cos(q.y * 1.25 + t * 0.6)); q = q.yzx * 2.37 + 4.1; t *= 1.7; return 0.5 * a + 0.3 * vec3(sin(q.y - t) + cos(q.z + t), sin(q.z + t * 0.9) + cos(q.x - t), sin(q.x + t) + cos(q.y - t * 1.1)); }
`;
const STEP_FS = HEAD + FRAME_GLSL + OUT4 + `
uniform highp sampler2D t0, t1, t2, t3, tPrevZ; uniform vec4 uKA[${NK}], uKB[${NK}]; uniform float uH, uNow, uSee;
${COMMON}${FIELD_GLSL}${CURL}
vec3 prevWorld(vec2 uv, float z) { vec4 f = uPrevInvViewProj * vec4(uv * 2.0 - 1.0, 1.0, 1.0); return uPrevCamPos + (f.xyz / f.w - uPrevCamPos) * (z / uClip.y); }
void main() {
  ivec2 c = ivec2(gl_FragCoord.xy); vec4 a = texelFetch(t0, c, 0), b = texelFetch(t1, c, 0), s = texelFetch(t2, c, 0), q = texelFetch(t3, c, 0); o2 = s; o3 = q;
  float age = a.w + uH; if (age < 0.0 || a.w >= s.x) { o0 = vec4(a.xyz, age); o1 = b; return; }
  int k = int(s.w + 0.5); vec4 A = uKA[k], B = uKB[k]; vec3 p = a.xyz, v = b.xyz; float rest = b.w; // A: gravity drag curl scale   B: wind bounce friction hit
  if (rest < 0.5) {
    vec3 air = uWind * B.x * (0.6 + 0.4 * sin(uNow * 0.9 + p.x * 0.21 + p.z * 0.17)); if (A.z > 0.0) air += curlAir(p * A.w + s.z * 1.7, uNow * 0.9) * A.z; vec4 f = fieldAir(p); air += f.xyz; float drag = max(A.y, f.w);
    v += (air - v) * (1.0 - exp(-drag * uH)); v.y -= A.x * uH * (1.0 - 0.7 * clamp(f.w * 0.3, 0.0, 1.0)); vec3 n = vec3(0.0, 1.0, 0.0), np = p + v * uH; bool hit = false; float free = 0.0;
    if (uSee > 0.5) { // what last frame's camera saw
      vec4 h = uPrevViewProj * vec4(np, 1.0); vec2 uv = h.xy / h.w * 0.5 + 0.5; if (h.w > 0.1 && all(greaterThan(uv, vec2(0.002))) && all(lessThan(uv, vec2(0.998)))) {
        uv -= uJitter.zw; ivec2 t = ivec2(uv * uRes.xy); float z = texelFetch(tPrevZ, t, 0).r, d = h.w - z; free = d < 0.06 ? 1.0 : 0.0;
        if (d > -s.y && d < 0.25 + length(v) * uH * 2.0) { vec2 px = uRes.zw * 2.0; vec3 P = prevWorld(uv, z), X = prevWorld(uv + vec2(px.x, 0.0), texelFetch(tPrevZ, t + ivec2(2, 0), 0).r) - P, Y = prevWorld(uv + vec2(0.0, px.y), texelFetch(tPrevZ, t + ivec2(0, 2), 0).r) - P; vec3 m = cross(X, Y); float l = length(m);
          if (l > 1e-9 && max(length(X), length(Y)) < 0.2 + 0.04 * z) { m /= l; if (dot(m, uPrevCamPos - P) < 0.0) m = -m; if (dot(v, m) < 0.0) { n = m; hit = true; np = P + m * s.y * 0.6; } } } } }
    if (!hit && free < 0.5 && np.y < q.w + s.y * 0.5 && np.y > q.w - 1.0 && v.y < 0.0) { hit = true; np.y = q.w + s.y * 0.5; n = vec3(0.0, 1.0, 0.0); }
    if (hit) { float vn = dot(v, n); vec3 vt = v - n * vn; if (B.w > 0.5 && B.w < 1.5) { age = max(age, s.x); } else { v = vt * B.z - n * vn * B.y; if (B.w > 1.5 || (length(v) < 0.35 && n.y > 0.5)) { v = vec3(0.0); rest = 1.0; } } }
    p = np;
  }
  o0 = vec4(p, age); o1 = vec4(v, rest);
}`;
const DRAW_VS = /* glsl */`
in vec3 position; uniform highp sampler2D t0, t1, t2, t3; uniform vec4 uKC[${NK}], uKD[${NK}]; uniform ivec3 uRing; uniform float uNow; // base, tail, capacity
out vec2 vUv; flat out vec3 vL, vM; flat out vec4 vS;
float h1(float n) { return fract(sin(n * 91.345) * 47453.545); }
mat3 spin(vec3 k, float a) { float c = cos(a), s = sin(a), t = 1.0 - c; return mat3(t * k.x * k.x + c, t * k.x * k.y + s * k.z, t * k.x * k.z - s * k.y, t * k.x * k.y - s * k.z, t * k.y * k.y + c, t * k.y * k.z + s * k.x, t * k.x * k.z + s * k.y, t * k.y * k.z - s * k.x, t * k.z * k.z + c); }
void main() {
  gl_Position = vec4(0.0, 0.0, 2.0, 1.0); vUv = position.xy; vL = vM = vec3(0.0); vS = vec4(0.0); int i = uRing.x + (uRing.y + gl_InstanceID) % uRing.z; ivec2 c = ivec2(i % ${W}, i / ${W});
  vec4 a = texelFetch(t0, c, 0), s = texelFetch(t2, c, 0); if (a.w < 0.0 || a.w >= s.x) return; vec3 p = a.xyz, e = uCamPos - p; float z = -(uView * vec4(p, 1.0)).z, dist = length(e); if (z < 0.12 || dist > 130.0) return;
  vec4 b = texelFetch(t1, c, 0), q = texelFetch(t3, c, 0); int k = int(s.w + 0.5); vec4 C = uKC[k], K = uKD[k]; // C: mode, stretch or shape, fade in, fade out    K: T0, T1, twinkle, opacity (spin and end size packed in the fraction)
  float u = a.w / s.x, mode = C.x, seed = s.z, fade = smoothstep(0.0, max(C.z, 1e-3), u) * (1.0 - smoothstep(1.0 - C.w, 1.0, u)), op = fract(K.w) * 1.0101, end = floor(K.w) * 0.1, size = s.y * mix(1.0, end, u); vec3 V = e / dist; float pix = z * uClip.w * 2.0 * uRes.w; // metres per pixel at that depth
  float near = smoothstep(0.12, 0.45, z); fade *= near; vec3 w, col = q.rgb; float tw = 1.0;
  if (K.z > 1.5) { float t = a.w * (0.9 + 0.5 * h1(seed)) + seed * 6.0; tw = pow(0.5 + 0.5 * sin(t * 1.7), 5.0) * (0.75 + 0.25 * sin(t * 9.0)); } else if (K.z > 0.0) { float t = a.w * 17.0 + seed * 40.0; tw = 1.0 - K.z * (0.5 + 0.5 * sin(t) * sin(t * 1.73 + 1.0)); }
  if (mode < 0.5 || (mode > 2.5 && mode < 3.5)) { // streaks: as long as the thing flew while the shutter was open
    vec3 d = b.xyz * C.y; float l = length(d); d = l > 1e-4 ? d / l : vec3(0.0, 1.0, 0.0); l = min(l, 0.9); float hw = max(size, pix * 0.62), cover = clamp(size / hw, 0.12, 1.0); vec3 side = cross(d, V); side /= max(length(side), 1e-3); float hl = l * 0.5 + hw;
    w = p - d * l * 0.5 + side * position.x * hw * 1.6 + d * position.y * hl * 1.15; vS = vec4(hl / hw, mode, fade * cover, seed);
    if (mode < 0.5) { float T = mix(K.x, K.y, pow(u, 0.65)); col *= K.x > 0.0 ? hot(T) * 30.0 : vec3(1.0); vL = col * glare() * fade * tw * cover / sqrt(0.35 + 0.65 * max(1.0, l / (hw * 6.0))); }
    else { vec3 rd = -V, lo = lightIso(p, rd, sunShadowFast(p)); vL = (envDiffuse(vec3(0.0, 1.0, 0.0)) * IPI * 0.55 + lo * 1.5) * col; vS.z *= op; }
  } else if (mode < 1.5) { float hw = max(size, pix * 0.7); float T = mix(K.x, K.y, pow(u, 0.8)); col *= K.x > 0.0 ? hot(T) * 30.0 : vec3(1.0); float cover = clamp(size * size / (hw * hw), 0.06, 1.0); vec3 R = normalize(cross(vec3(0.0, 1.0, 0.0), V)), Up = cross(V, R); hw *= 5.0; w = p + (R * position.x + Up * position.y) * hw + V * min(size * 2.0, 0.05); vL = col * glare() * fade * tw * cover; vS = vec4(5.0, mode, fade * cover, seed); }
  else if (mode < 2.5) { float hw = max(size, pix * 0.6); vec3 R = normalize(cross(vec3(0.0, 1.0, 0.0), V)), Up = cross(V, R); w = p + (R * position.x + Up * position.y) * hw * 1.3; vL = lightIso(p, -V, sunShadowFast(p)) * col * 1.25; vS = vec4(1.3, mode, fade * op * clamp(size * size / (hw * hw), 0.05, 1.0), seed); }
  else { vec3 ax = normalize(vec3(h1(seed), h1(seed + 3.1), h1(seed + 7.7)) - 0.5 + 1e-3); float flake = mode < 4.5 ? 1.0 : 0.0, sp = (flake > 0.5 ? 2.2 : 11.0) * (0.6 + 0.8 * h1(seed + 1.3)); float tt = b.w > 0.5 ? 0.0 : a.w; mat3 M = spin(ax, seed * 40.0 + tt * sp);
    if (b.w > 0.5) { float y = seed * 31.0; M = mat3(cos(y), 0.0, sin(y), 0.0, 0.1, 1.0, sin(y), 0.0, -cos(y)); M[2] = vec3(0.0, 1.0, 0.0); } // come to rest: lie flat
    float sh = sunShadowFast(p), hw = max(size, pix * 0.55); vec3 n = M[2];
    if (flake > 0.5) { float as = C.y < 0.5 ? 0.42 : C.y < 1.5 ? 0.62 : 0.8; w = p + M * vec3(position.x * as, position.y, (position.y * position.y + position.x * position.x * 0.5) * 0.28 - 0.1) * hw; vec3 nf = dot(n, V) < 0.0 ? -n : n; vL = lightFlat(p, nf, sh, C.y > 1.5 ? 0.1 : 0.55) * col; vS = vec4(C.y, mode, fade, seed); }
    else { vec3 R = normalize(cross(vec3(0.0, 1.0, 0.0), V)), Up = cross(V, R); float r = seed * 20.0 + tt * sp; vec2 o = mat2(cos(r), sin(r), -sin(r), cos(r)) * position.xy; w = p + (R * o.x + Up * o.y) * hw; vec3 n1 = normalize(M[0] + V * 0.9 + vec3(0.0, 0.3, 0.0)), n2 = normalize(M[1] + V * 0.9); vL = lightFlat(p, n1, sh, 0.0) * col; vM = lightFlat(p, n2, sh, 0.0) * col; vS = vec4(0.0, mode, fade, seed); } }
  vec4 cp = uProjJ * (uView * vec4(w, 1.0)); vec4 fog = fogAt(cp.xy / cp.w * 0.5 + 0.5, z); vL *= fog.a; vM *= fog.a; if (mode > 1.5) { vL += fog.rgb; vM += fog.rgb; } gl_Position = cp;
}`;
const DRAW_FS = /* glsl */`
in vec2 vUv; flat in vec3 vL, vM; flat in vec4 vS;
float h1(float n) { return fract(sin(n * 91.345) * 47453.545); }
void main() { float m = vS.y, a; vec3 c = vL;
  if (m < 0.5 || (m > 2.5 && m < 3.5)) { float y = abs(vUv.y) * 1.15 * vS.x - (vS.x - 1.0), r2 = vUv.x * vUv.x * 2.56 + sq(max(y, 0.0)); if (r2 > 2.4) discard; float g = exp(-r2 * 2.2), tail = m < 0.5 ? mix(1.0, smoothstep(-1.1, 0.6, vUv.y), 0.85) : 1.0; a = g * vS.z * tail; if (m < 0.5) { outColor = vec4(c * g * tail, a * 0.6); return; } float hi = exp(-dot(vUv - vec2(-0.3, 0.45), vUv - vec2(-0.3, 0.45)) * 9.0); outColor = vec4(c * (a * 1.2 + hi * vS.z * 1.6), a * 0.75); return; }
  if (m < 1.5) { float r = length(vUv) * vS.x, g = exp(-r * r * 1.6), k = max(1.0 - r / vS.x, 0.0), halo = 0.035 * k * k / (0.3 + r * r * 0.35); outColor = vec4(c * (g + halo), g * vS.z * 0.6); return; }
  if (m < 2.5) { float r2 = dot(vUv, vUv) * 1.7; a = exp(-r2 * 1.8) * smoothstep(1.7, 1.0, r2) * vS.z; outColor = vec4(c * a, a); return; }
  if (m < 4.5) { float y = vUv.y, x = abs(vUv.x), wd; if (vS.x < 0.5) { wd = pow(max(1.0 - y * y, 0.0), 0.7) * (1.0 - 0.35 * y); } else if (vS.x < 1.5) { wd = sqrt(max(1.0 - y * y, 0.0)) * (0.75 + 0.3 * y) * (y > 0.8 ? 1.0 - 1.5 * (y - 0.8) * (1.0 - x * 4.0) : 1.0); } else { float an = atan(vUv.x, vUv.y); wd = 2.0; y = length(vUv) / (0.62 + 0.2 * sin(an * 3.0 + vS.w * 30.0) + 0.16 * sin(an * 7.0 + vS.w * 70.0)); x = y > 1.0 ? 3.0 : 0.0; }
    a = smoothstep(0.0, 0.12, wd - x) * vS.z; if (a < 0.02) discard; float rib = vS.x < 0.5 ? 0.8 + 0.35 * smoothstep(0.0, 0.1, x) : 0.85 + 0.3 * abs(vUv.y); outColor = vec4(c * rib * a, a); return; }
  float e = 1e3; for (int i = 0; i < 5; i++) { float f = float(i) * 1.2566 + h1(vS.w + float(i)) * 0.9, r = 0.52 + 0.4 * h1(vS.w * 3.0 + float(i) * 1.7); e = min(e, r - dot(vUv, vec2(cos(f), sin(f)))); } a = smoothstep(0.0, 0.09, e) * vS.z; if (a < 0.02) discard; float cut = vUv.x * cos(vS.w * 50.0) + vUv.y * sin(vS.w * 50.0) + 0.15; c = mix(vL, vM, smoothstep(-0.04, 0.04, cut)) * (0.9 + 0.25 * smoothstep(0.12, 0.0, abs(cut))); outColor = vec4(c * a, a);
}`;

export default class Grains {
  constructor(p, G, k = 1) {
    this.p = p; this.G = G; this.rows = Math.max(16, Math.min(256, Math.round(240 * k / 16) * 16)); this.long = Math.max(4, Math.round(this.rows * 0.2)); this.ok = !!p.gl.getExtension('EXT_color_buffer_float'); this.now = 0; this.sim = 0; this.acc = 0; this.nf = 0; this.fields = new Float32Array(NF * 8); this.stats = { live: 0, spawned: 0, lost: 0, steps: 0 };
    const mk = (base, cap) => ({ base, cap, head: 0, tail: 0, n: 0, end: new Float32Array(cap) }); this.rings = [mk(0, (this.rows - this.long) * W), mk((this.rows - this.long) * W, this.long * W)];
    this.q = new Float32Array(MAXQ * STRIDE); this.qt = new Float64Array(MAXQ); this.qn = 0; this.seed = 1; if (!this.ok) { console.warn('[fx] float targets missing: no grains'); return; }
    const o = { size: [W, this.rows], type: THREE.FloatType, filter: THREE.NearestFilter, count: 4 }; this.rt = [p.createRT('fxgrains0', o), p.createRT('fxgrains1', o)]; this.i = 0; this.fresh = true;
    const V = (value) => ({ value }), F4 = (n) => V(new Float32Array(n * 4)); this.tex = { t0: V(null), t1: V(null), t2: V(null), t3: V(null) };
    // spawning
    const g = (this.sg = new THREE.BufferGeometry()), b = (this.sb = new THREE.InterleavedBuffer(this.q, STRIDE)); b.setUsage(THREE.DynamicDrawUsage); let at = 0; for (const [n, c] of [['position', 4], ['aV', 4], ['aS', 4], ['aC', 4], ['aSlot', 1]]) { g.setAttribute(n, new THREE.InterleavedBufferAttribute(b, c, at)); at += c; }
    const raw = (name, vs, fs, uniforms) => { const m = new THREE.RawShaderMaterial({ name, glslVersion: THREE.GLSL3, vertexShader: vs, fragmentShader: fs, uniforms, depthTest: false, depthWrite: false, blending: THREE.NoBlending }); m.toneMapped = false; return m; };
    this.pts = new THREE.Points(g, raw('fx-spawn', SPAWN_VS, SPAWN_FS, { uSize: V(new THREE.Vector2(W, this.rows)) })); this.pts.frustumCulled = false; this.pts.matrixAutoUpdate = false; this.ss = new THREE.Scene(); this.ss.matrixWorldAutoUpdate = false; this.ss.add(this.pts);
    // stepping
    this.us = { ...this.tex, tPrevZ: V(null), uKA: V(table((k) => [k.g, k.d, k.c, k.cs])), uKB: V(table((k) => [k.w, k.b, k.f, k.hit])), uF: V(this.fields), uNF: V(0), uH: V(0), uNow: V(0), uSee: V(0) };
    this.ms = raw('fx-step', HEAD + 'in vec3 position; void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }', STEP_FS, this.us);
    // drawing
    this.ud = { ...this.tex, uKC: V(table((k) => [k.mode, k.st, k.fi, k.fo])), uKD: V(table((k) => [k.T0, k.T1, k.tw, Math.round(k.end * 10) + k.o * 0.99])), uNow: this.us.uNow };
    this.meshes = this.rings.map((r, i) => { const m = fxMaterial({ name: 'fx-grains' + i, vert: DRAW_VS, frag: DRAW_FS, uniforms: { ...this.ud, uRing: V(new THREE.Vector3()) } }); m.uniforms.uRing.value = new Int32Array([r.base, 0, r.cap]); const o = fxMesh(spriteGeometry(4), m, 60); o.visible = false; return o; });
  }
  spawn(k, x, y, z, vx, vy, vz, life, size, r, g, b, floor, delay = 0) {
    if (!this.ok || k === undefined) return; const R = this.rings[life + delay > 4 ? 1 : 0], n = this.qn; if (n >= MAXQ) { this.stats.lost++; return; } if (R.n >= R.cap) { R.tail = (R.tail + 1) % R.cap; R.n--; this.stats.lost++; }
    const s = R.head; R.head = (s + 1) % R.cap; R.n++; R.end[s] = this.now + life + delay + 0.05; const q = this.q, o = n * STRIDE, e = (this.seed = (this.seed * 16807) % 2147483647) / 2147483647;
    q[o] = x; q[o + 1] = y; q[o + 2] = z; q[o + 3] = -delay; q[o + 4] = vx; q[o + 5] = vy; q[o + 6] = vz; q[o + 7] = 0; q[o + 8] = life; q[o + 9] = size; q[o + 10] = e; q[o + 11] = k; q[o + 12] = r; q[o + 13] = g; q[o + 14] = b; q[o + 15] = floor; q[o + 16] = R.base + s; this.qt[n] = this.now; this.qn++; this.stats.spawned++;
  }
  update(dt) { this.now += dt; for (const R of this.rings) while (R.n > 0 && R.end[R.tail] < this.now) { R.tail = (R.tail + 1) % R.cap; R.n--; } }
  clear() { for (const R of this.rings) R.head = R.tail = R.n = 0; this.qn = 0; this.fresh = true; }
  /** Stage 'pre': bring the state up to now. While nothing lives this does nothing at all. */
  step(ctx) {
    if (!this.ok) return; const r = ctx.renderer, live = this.rings[0].n + this.rings[1].n; this.stats.live = live; this.us.uNF.value = this.nf; U.uFxT.value = this.now % 3600;
    if (this.fresh) { this.fresh = false; for (const t of this.rt) { r.setRenderTarget(t); r.clear(true, false, false); } }
    const span = this.now - this.sim; if (live || this.qn) {
      const harness = this.G.harness, n = span <= 0 ? 0 : Math.min(harness ? 360 : 4, Math.ceil(span / 0.0251)), h = n ? Math.min(span, harness ? 9 : 0.1) / n : 0; this.stats.steps = n;
      if (this.qn) { const b = this.sb; b.clearUpdateRanges(); b.addUpdateRange(0, this.qn * STRIDE); b.needsUpdate = true; }
      this.us.tPrevZ.value = ctx.depthPrev; this.us.uSee.value = ctx.hdrPrev && !ctx.cut && !ctx.resized ? 1 : 0; this.us.uH.value = h; let from = 0; const t0 = this.sim;
      for (let i = 0; i < Math.max(1, n); i++) {
        let to = from; const te = i >= n - 1 ? 1e30 : t0 + h * (i + 1); while (to < this.qn && this.qt[to] <= te) to++;
        if (to > from) { this.sg.setDrawRange(from, to - from); r.setRenderTarget(this.rt[this.i]); r.render(this.ss, this.p.fsq.cam); from = to; } if (!n) break;
        const a = this.rt[this.i], b = this.rt[this.i ^ 1]; for (let k = 0; k < 4; k++) this.tex['t' + k].value = a.textures[k]; this.us.uNow.value = (t0 + h * i) % 3600;
        for (const R of this.rings) { if (!R.n) continue; const y0 = (R.tail / W) | 0, y1 = ((R.tail + R.n - 1) / W) | 0, rows = R.cap / W, all = y1 >= rows; b.scissorTest = true; b.scissor.set(0, R.base / W + (all ? 0 : y0), W, all ? rows : y1 - y0 + 1); ctx.fs(this.ms, b); } b.scissorTest = false; this.i ^= 1; // dead rows are left alone: nothing draws them
      }
    }
    this.sim = this.now; this.qn = 0; const t = this.rt[this.i]; for (let k = 0; k < 4; k++) this.tex['t' + k].value = t.textures[k];
    for (let k = 0; k < 2; k++) { const R = this.rings[k], m = this.meshes[k]; m.visible = R.n > 0; m.geometry.instanceCount = R.n; m.material.uniforms.uRing.value[1] = R.tail; }
  }
  restored() { this.clear(); }
}
