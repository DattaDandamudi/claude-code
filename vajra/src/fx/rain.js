// What falls and what flies: rain, splashes, drips from every edge, the dark spots of the first drops, water running off the stone, and the same machinery for snow grains and sand.
// Owned and driven by weather.js (G.weather.rain); nobody else needs to call it.
//
//   .k        how hard it rains here and now, 0..1 (few heavy drops below 0.3, a curtain at 1)      .spots  0..1 share of the ground already hit     .run  0..1 water running
//   .front    {on, x, z, at, soft}: the wall of rain. It rains where dot(p.xz, (x,z)) < at          .snow, .sand  0..1 grains carried along the ground
//   .shelter(pos) -> 0..1    1 = something is overhead (from the map below, a few frames old; 0 while nothing falls)       .edges  where roofs and ledges drip
//
// COVER  One depth map looking straight down (the shadow pass's own plumbing, people left out), redrawn when the camera has walked 9 m. Streaks end on it, splashes stand on it, roofs keep the floor dry,
//        and the script reads it back once to find edges to drip from. Exists only while something falls.
// DRAWN  'rain-wet'    stage water, before the water: spots and rivulets go into the G-buffer, so they are lit and reflect like the stone they are on.
//        'rain-haze'   stage atmosphere, after the fog: what hangs in the air (rain haze with its front, blown dust in billows, dust devils, ribbons of sand or snow over the ground). Before TAA, so silhouettes stay clean.
//        'rain-storm'  the same draw behind the fx puffs instead of in front of them, when the dust is thick. Never both.
//        'rain'        stage post, after motion blur, before bloom: far curtains of streaks in the full-screen draw that carries the picture over, then one instanced draw each for streaks, splashes, drips, grains.
//                      After TAA on purpose: a drop is in a different place every frame, and temporal filtering would average it away.
// COST on 'high' in full rain: 26 k streaks, 1.9 k splashes, 190 drips (0.11 M triangles, two to six pixels wide, no texture read per pixel but depth); 'rain' 10 reads per output pixel (4 depth, 2 noise, 3 streaks, 1 image);
//        'rain-haze' 4 reads per render pixel, +3 in dust, +9 on ground with ribbons, +3 inside the silhouette of a devil; 'rain-wet' 5 depth + 5 noise reads per ground pixel inside 70 m while there are spots or running water.
//        All of it is switched off when nothing falls or flies.
import * as THREE from 'three';
import { fsMaterial } from '../render/fullscreen.js';
import { fxMaterial, spriteGeometry, U } from './library/glsl.js';
import { shared } from '../render/materials/patch.js';
import { LAYER } from '../render/quality.js';

const V = (value) => ({ value }), V4 = (...a) => new THREE.Vector4(...a), ONE = new THREE.Vector2(1, 1), _m = new THREE.Matrix4(), _v = new THREE.Vector3();
const SIZE = 512, EXT = 34, UP = 70, DOWN = 50, READ = 256, WRAP = 2880, EDGES = 190;
const BIAS = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);

/** Uniform objects shared by everything here. */
export const W = {
  tCover: V(null), uCover: V(V4(0, 0, 1 / (2 * EXT), 0)),      // centre x z, 1 / width, 1 when there is a map
  uFront: V(V4(0, -1, 1e6, 6)),                                 // it rains where dot(p.xz, xy) < z; w: softness in metres
  uAhead: V(0),                                                 // what already falls ahead of the wall, as a share of what falls behind it
  uFallA: V(V4()), uFallB: V(V4()),                             // how far drops have come x y z, time | velocity of a mean drop x y z, shutter s
  uBody: V(Array.from({ length: 4 }, () => V4(0, -1e4, 0, 0.4))),
};
export const COVER = /* glsl */`
uniform highp sampler2D tCover; uniform vec4 uCover, uFront; uniform float uAhead;
float coverRaw(vec2 xz) { vec2 q = (xz - uCover.xy) * uCover.z + 0.5; if (uCover.w < 0.5 || any(greaterThan(abs(q - 0.5), vec2(0.497)))) return -1e5; return texelFetch(tCover, ivec2(vec2(q.x, 1.0 - q.y) * ${SIZE}.0), 0).r; }
/** Height of the highest thing at xz. Smooth over ground, hard at edges. */
float coverAt(vec2 xz) {
  vec2 q = vec2((xz.x - uCover.x) * uCover.z + 0.5, 0.5 - (xz.y - uCover.y) * uCover.z); if (uCover.w < 0.5 || any(greaterThan(abs(q - 0.5), vec2(0.494)))) return -1e5;
  vec2 p = q * ${SIZE}.0 - 0.5, f = fract(p); ivec2 i = ivec2(floor(p)); vec4 h = vec4(texelFetch(tCover, i, 0).r, texelFetch(tCover, i + ivec2(1, 0), 0).r, texelFetch(tCover, i + ivec2(0, 1), 0).r, texelFetch(tCover, i + ivec2(1, 1), 0).r);
  if (max(max(h.x, h.y), max(h.z, h.w)) - min(min(h.x, h.y), min(h.z, h.w)) > 0.3) return f.x < 0.5 ? (f.y < 0.5 ? h.x : h.z) : (f.y < 0.5 ? h.y : h.w); return mix(mix(h.x, h.y, f.x), mix(h.z, h.w, f.x), f.y);
}
/** 1 behind the wall of rain, uAhead in front of it. */
float inRain(vec2 xz) { return mix(1.0, uAhead, smoothstep(-uFront.w, uFront.w, dot(xz, uFront.xy) - uFront.z + 5.0 * sin(dot(xz, vec2(-uFront.y, uFront.x)) * 0.11) + 2.0 * sin(dot(xz, vec2(-uFront.y, uFront.x)) * 0.37 + 1.0))); }
`;
const RND = /* glsl */`
uint hu(uint x) { x ^= x >> 16u; x *= 0x45d9f3bu; x ^= x >> 16u; x *= 0x45d9f3bu; return x ^ (x >> 16u); } float rn(uint i, uint k) { return float(hu(i * 7u + k * 7919u + 17u) & 0xffffffu) / 16777215.0; }
/** A drop is a lens: it shows the sky from behind it, and the sun when that stands beyond. near: also the lamps. */
vec3 dropLight(vec3 p, vec3 rd, float near) { float c = max(dot(rd, uSunDir), 0.0), c2 = c * c; vec3 L = envDiffuse(vec3(0.0, 1.0, 0.0)) * (IPI * 0.62) + envDiffuse(rd) * (IPI * 0.30) + uSunColor * (sunShadowFast(p) * IPI * (0.16 + 0.55 * c2 * c2 + 2.6 * pow(c, 40.0))), l; if (near > 0.5) for (int i = 0; i < int(uLightN.x + 0.5); i++) L += ptLight(i, p, l) * (IPI * 0.5); return L; }
`;

// ------------------------------------------------------------------------------------------------------------------------------------------------------ falling streaks
const FALL_VS = /* glsl */`
in vec3 position; uniform vec4 uFallA, uFallB, uK; out vec2 vUv; out float vZ; flat out vec4 vC; flat out float vL; // uK: brightness, drop radius m, opacity, 0
void main() {
  gl_Position = vec4(0.0, 0.0, 2.0, 1.0); vUv = position.xy; vZ = 0.0; vC = vec4(0.0); vL = 1.0; uint i = uint(gl_InstanceID), g = i % 8u; float R = g < 2u ? 4.5 : g < 5u ? 12.0 : 30.0, L = R * 2.0;
  float v = floor(6.0 + 4.99 * rn(i, 4u)) * 0.125; vec3 q = vec3(rn(i, 1u), rn(i, 2u), rn(i, 3u)), vel = uFallB.xyz * v, c = uCamPos - uInvView[2].xyz * (R * 0.74), p = q * L + uFallA.xyz * v; p = c + mod(p - c + R, L) - R;
  float in0 = inRain(p.xz); if (in0 < rn(i, 5u)) return; float H = coverAt(p.xz); if (p.y < H) return;
  float z = -(uView * vec4(p, 1.0)).z; vec3 b = abs(p - c) / R; float fade = (1.0 - smoothstep(0.8, 1.0, max(b.x, max(b.y, b.z)))) * smoothstep(0.5, 1.6, z) * mix(0.42, 1.0, smoothstep(1.5, 6.0, z)); if (z < 0.5 || fade < 0.01) return;
  vec3 cam = (uCamPos - uPrevCamPos) / max(uDt, 0.004); cam *= min(1.0, 30.0 / max(length(cam), 1e-3)); vec3 rel = vel - cam, e = uCamPos - p; float sp = length(rel), d = length(e); vec3 a = rel / sp, s = cross(a, e / d); float sl = length(s); s /= max(sl, 1e-3);
  float len = sp * uFallB.w * (0.75 + 0.5 * rn(i, 6u)), pix = z * uClip.w * 2.0 * uOutRes.w, r = uK.y * (0.55 + 0.9 * rn(i, 7u)), hw = max(r, pix * 0.55), cover = r / hw;
  vec3 w = p - a * len * (0.5 - 0.5 * position.y) + s * position.x * hw * 1.7; vec4 cp = uProj * (uView * vec4(w, 1.0)); gl_Position = cp; vZ = cp.w; vL = max(len * sl / (hw * 2.0), 1.0);
  vec3 Lg = dropLight(p, -e / d, g < 5u ? 1.0 : 0.0) * uK.x; vec4 f = fogAt(cp.xy / cp.w * 0.5 + 0.5, z); vC = vec4(Lg * f.a + f.rgb, fade * min(cover, 1.0) * uK.z);
}`;
const DEPTH_FS = 'float seen(float soft) { float z = textureLod(tLinDepth, gl_FragCoord.xy * uOutRes.zw, 0.0).r; return clamp((z - vZ) / soft + 0.35, 0.0, 1.0); }\n';
const FALL_FS = /* glsl */`
in vec2 vUv; in float vZ; flat in vec4 vC; flat in float vL; ${DEPTH_FS}
void main() { float x = vUv.x * 1.7, y = vUv.y, a = exp(-x * x * 1.5) * smoothstep(-1.0, 0.1, y) * smoothstep(1.0, 0.9 - 0.6 / vL, y) * vC.a; if (a < 0.003) discard; a *= seen(0.1); outColor = vec4(vC.rgb * a, a * 0.55); }`;

// ------------------------------------------------------------------------------------------------------------------------------------------------------ splashes
const SPLASH_FN = /* glsl */`
float h1(float n) { return fract(sin(n * 91.345) * 47453.545); }
/** The crown a drop throws up: x -1..1, y 0..1 (up), u its life. Side walls that lean out, beads on parabolas, a glint at the foot. */
float crown(vec2 p, float u, float s) {
  float h = 3.2 * u * (1.0 - u), r = 0.16 + 0.42 * sqrt(u), k = clamp(p.y / max(h * 0.7, 1e-3), 0.0, 1.3), o = (1.0 - u), a = exp(-sq((abs(p.x) - mix(0.12, r, k)) * 10.0)) * smoothstep(1.3, 0.7, k) * 0.55 * o + exp(-sq(p.x / (r * 1.5)) * 2.0 - sq(p.y * 13.0)) * 0.55 * o;
  for (int i = 0; i < 6; i++) { float f = float(i), vx = (h1(s + f) - 0.5) * 1.7, vy = 1.6 + 1.7 * h1(s + f * 3.1), t = u * 0.95; vec2 q = vec2(vx * t, vy * t - 2.75 * t * t) - p; a += exp(-dot(q, q) * (420.0 + 500.0 * h1(s + f * 5.3))) * 1.3 * smoothstep(1.0, 0.7, u); } return a;
}
`;
const SPLASH_VS = /* glsl */`
in vec3 position; uniform vec4 uFallA, uS, uBody[4]; uniform highp vec3 uGround; out vec2 vUv; out float vZ; flat out vec4 vC, vD; // uS: density, size, dusty 0..1, splashes on the body
void main() {
  gl_Position = vec4(0.0, 0.0, 2.0, 1.0); vUv = vec2(position.x, position.y * 0.5 + 0.5); vZ = 0.0; vC = vD = vec4(0.0); uint i = uint(gl_InstanceID); float T = mix(0.30, 0.42, rn(i, 1u)), t = uFallA.w / T + rn(i, 2u), n = floor(t), u = t - n; uint j = i + uint(mod(n, 8191.0)) * 2053u;
  if (rn(j, 9u) > uS.x) return; vec3 p; float sz = uS.y * (0.6 + 0.8 * rn(j, 5u)), body = 0.0;
  if (gl_InstanceID < int(uS.w)) { vec4 B = uBody[0]; float a = rn(j, 3u) * 6.2832, r4 = rn(j, 4u), hd = r4 < 0.4 ? 1.0 : 0.0; p = vec3(B.x + cos(a) * mix(0.17, 0.07, hd), B.y + mix(1.42, 1.68, hd) * B.w, B.z + sin(a) * mix(0.17, 0.07, hd)); sz *= 0.38; body = 1.0; }
  else { float R = i % 5u < 2u ? 5.0 : 15.0, L = R * 2.0; vec2 c = uCamPos.xz - uInvView[2].xz * (R * 0.72), q = vec2(rn(j, 3u), rn(j, 4u)) * L; q = c + mod(q - c + R, L) - R; if (inRain(q) < rn(j, 6u)) return; p = vec3(q.x, coverAt(q), q.y); if (p.y < -9e4 || abs(p.y - uCamPos.y) > 30.0) return; vec2 b = abs(q - c) / R; if (R > 6.0 && length(q - uCamPos.xz) < 4.0) return; }
  vec4 cp = uProj * (uView * vec4(p, 1.0)); float z = cp.w; if (z < 0.25) return; vec2 s = cp.xy / z * 0.5 + 0.5; bool on = all(greaterThan(s, vec2(0.0))) && all(lessThan(s, vec2(1.0))); if (!on) return;
  float zs = textureLod(tLinDepth, s, 0.0).r, grz = 0.12 + z * 0.03; if (zs < z - grz || zs > z + grz * (body > 0.5 ? 0.7 : 1.6)) return; // the picture has the last word on where the surface is
  vec3 e = uCamPos - p; float d = length(e); e /= d; vec3 R = normalize(cross(vec3(0.0, 1.0, 0.0), e)), Up = normalize(mix(cross(e, R), vec3(0.0, 1.0, 0.0), 0.6)); float pix = z * uClip.w * 2.0 * uOutRes.w, hw = max(sz, pix * 1.3);
  vec3 w = p + R * position.x * hw + Up * (position.y * 0.5 + 0.46) * hw * 1.15 + e * 0.02; cp = uProj * (uView * vec4(w, 1.0)); gl_Position = cp; vZ = cp.w - 0.05 - z * 0.012;
  vec3 Lg = dropLight(p + vec3(0.0, 0.05, 0.0), -e, d < 9.0 ? 1.0 : 0.0) * 1.15; float dust = uS.z * (1.0 - body); vec3 L2 = lightIso(p + vec3(0.0, 0.05, 0.0), -e, sunShadowFast(p + vec3(0.0, 0.05, 0.0))) * uGround; vec4 f = fogAt(s, z); vC = vec4(Lg * f.a + f.rgb, min(1.0, sz / hw) * (1.0 - smoothstep(0.75, 1.0, d / 17.0))); vD = vec4(L2 * f.a + f.rgb, dust); vUv.x += float(i % 97u) * 4.0; vC.a = vC.a * 0.999 + floor(u * 63.0);
}`;
const SPLASH_FS = /* glsl */`
in vec2 vUv; in float vZ; flat in vec4 vC, vD; ${DEPTH_FS}${SPLASH_FN}
void main() { float s = floor(vUv.x / 4.0 + 0.5); vec2 p = vec2(vUv.x - s * 4.0, vUv.y); float u = (floor(vC.a) + 0.5) / 64.0, k = fract(vC.a), a = min(crown(p, u, s * 3.7), 1.0) * k * 0.62; vec3 c = vC.rgb * a; float al = a * 0.5;
  if (vD.a > 0.01) { float r = length(vec2(p.x, (p.y - 0.16) * 1.5)) / (0.25 + 0.75 * sqrt(u)), d = smoothstep(1.0, 0.1, r) * (1.0 - u) * 0.55 * vD.a * k; c = mix(c, c * 0.35, vD.a) + vD.rgb * d * (1.0 - al); al += d * (1.0 - al); } // it lands in dust: a little brown crater cloud, hardly any water
  float q = seen(0.04); if (al * q < 0.004) discard; outColor = vec4(c, al) * q; }`;

// ------------------------------------------------------------------------------------------------------------------------------------------------------ drips
const DRIP_VS = /* glsl */`
in vec3 position; in vec4 iE; uniform vec4 uFallA, uS, uP; out vec2 vUv; out float vZ; flat out vec4 vC; flat out vec2 vM; // iE: x, z, lip, floor   uP: rate 0..1
void main() {
  gl_Position = vec4(0.0, 0.0, 2.0, 1.0); vUv = position.xy; vZ = 0.0; vC = vec4(0.0); vM = vec2(0.0); uint i = uint(gl_InstanceID); float s = rn(i, 1u), T = mix(3.2, 0.42, uP.x * (0.35 + 0.65 * rn(i, 2u))), fall = sqrt(max(iE.z - iE.w, 0.1) / 4.9); T = max(T, 0.3); float n0 = uFallA.w / T + s, n = floor(n0); uint j = i + uint(mod(n, 8191.0)) * 2053u;
  float t = (n0 - n) * T, hang = min(0.55 * T, 0.5); if (rn(j, 3u) > 0.25 + 0.75 * uP.x || inRain(iE.xy) * uP.y + uP.z < rn(i, 4u)) return; float tf = t - hang; vec2 o = (vec2(rn(j, 5u), rn(j, 6u)) - 0.5) * 0.16;
  float life = fall + 0.25; if (tf > life) return; float y = tf < 0.0 ? iE.z : iE.z - 4.9 * tf * tf, hit = tf > fall ? (tf - fall) / 0.25 : -1.0; vec3 p = vec3(iE.x + o.x, hit >= 0.0 ? iE.w + 0.01 : y, iE.y + o.y), e = uCamPos - p; float z = -(uView * vec4(p, 1.0)).z, d = length(e); if (z < 0.25 || d > 34.0) return; e /= d; float pix = z * uClip.w * 2.0 * uOutRes.w; vec3 w;
  if (hit >= 0.0) { float hw = max(0.045, pix * 1.3); vec3 R = normalize(cross(vec3(0.0, 1.0, 0.0), e)); w = p + R * position.x * hw + vec3(0.0, 1.0, 0.0) * (position.y * 0.5 + 0.5) * hw; vM = vec2(hit, s * 90.0); }
  else { float hw = max(0.0032, pix * 0.6), len = tf < 0.0 ? 0.004 : max(9.8 * tf * uFallB_w(), 0.006); vec3 R = normalize(cross(vec3(0.0, 1.0, 0.0), e)); w = p + R * position.x * hw * 1.7 + vec3(0.0, 1.0, 0.0) * (position.y * 0.5 + 0.5) * max(len, hw * 2.0); vM = vec2(-1.0, s); vC.a = min(1.0, 0.0032 / hw); }
  vec4 cp = uProj * (uView * vec4(w, 1.0)); gl_Position = cp; vZ = cp.w - 0.03; vec4 f = fogAt(cp.xy / cp.w * 0.5 + 0.5, z); float al = hit >= 0.0 ? min(1.0, 0.045 / max(0.045, pix * 1.3)) : vC.a; vC = vec4(dropLight(p, -e, 1.0) * 1.9 * f.a + f.rgb, al * (1.0 - smoothstep(24.0, 34.0, d)));
}`.replace(/uFallB_w\(\)/g, '0.014');
const DRIP_FS = /* glsl */`
in vec2 vUv; in float vZ; flat in vec4 vC; flat in vec2 vM; ${DEPTH_FS}${SPLASH_FN}
void main() { float a; if (vM.x >= 0.0) a = min(crown(vec2(vUv.x, vUv.y * 0.5 + 0.5), vM.x, vM.y), 1.0) * 0.75; else { float x = vUv.x * 1.7; a = exp(-x * x * 1.6) * smoothstep(1.0, 0.1, vUv.y) * smoothstep(-1.0, -0.75, vUv.y) * 0.9; } a *= vC.a * seen(0.05); if (a < 0.004) discard; outColor = vec4(vC.rgb * a, a * 0.6); }`;

// ------------------------------------------------------------------------------------------------------------------------------------------------------ grains along the ground: spindrift, sand
const GRIT_VS = /* glsl */`
in vec3 position; uniform vec4 uD, uVel, uG; uniform vec3 uCol; out vec2 vUv; out float vZ; flat out vec4 vC; // uD: travel x y z, time   uVel: wind at the camera xyz, shutter   uG: amount, radius m, height of the layer m, glint
void main() {
  gl_Position = vec4(0.0, 0.0, 2.0, 1.0); vUv = position.xy; vZ = 0.0; vC = vec4(0.0); uint i = uint(gl_InstanceID), g = i % 4u; float R = g < 2u ? 6.0 : 18.0, L = R * 2.0, v = floor(5.0 + 5.99 * rn(i, 4u)) * 0.125; vec2 c = uCamPos.xz - uInvView[2].xz * (R * 0.72), q = vec2(rn(i, 1u), rn(i, 2u)) * L + uD.xz * v, x = c + mod(q - c + R, L) - R;
  float gs = gustField(x); if (gs * 1.35 + 0.12 < rn(i, 5u)) return; float H = coverAt(x), free = g == 1u ? 1.0 : 0.0; if (H < -9e4) H = uCamPos.y - 1.7; float a = uD.w * (2.0 + 3.0 * rn(i, 6u)) + rn(i, 7u) * 40.0, h = free > 0.5 ? mod(rn(i, 3u) * 7.0 - uD.w * 0.5 * v, 7.0) - 1.0 : -log(1.0 - 0.985 * rn(i, 3u)) * uG.z * (0.4 + 0.9 * gs) + 0.02;
  vec3 p = vec3(x.x, free > 0.5 ? uCamPos.y + h - 2.5 : H + h, x.y); p += vec3(sin(a), 0.5 * sin(a * 1.3 + 2.0), cos(a * 0.9)) * (0.03 + 0.05 * h); if (p.y < H) return; vec3 w0 = windField(p), vel = vec3(w0.x * v * 1.1, w0.y + 0.6 * cos(a * 1.3), w0.z * v * 1.1);
  float z = -(uView * vec4(p, 1.0)).z; vec2 b = abs(x - c) / R; float fade = (1.0 - smoothstep(0.8, 1.0, max(b.x, b.y))) * smoothstep(0.35, 1.3, z); if (z < 0.35 || fade < 0.01) return; vec3 cam = (uCamPos - uPrevCamPos) / max(uDt, 0.004); cam *= min(1.0, 30.0 / max(length(cam), 1e-3)); vec3 rel = vel - cam, e = uCamPos - p; float sp = max(length(rel), 0.01), d = length(e); e /= d; vec3 ax = rel / sp, s = cross(ax, e); s /= max(length(s), 1e-3);
  float len = sp * uVel.w, pix = z * uClip.w * 2.0 * uOutRes.w, r = uG.y * (0.5 + 1.1 * rn(i, 8u) * rn(i, 9u) * 2.0), hw = max(r, pix * 0.55); vec3 w = p - ax * len * (0.5 - 0.5 * position.y) + s * position.x * hw * 1.7; vec4 cp = uProj * (uView * vec4(w, 1.0)); gl_Position = cp; vZ = cp.w;
  float tw = pow(0.5 + 0.5 * sin(a * 3.7), 14.0) * uG.w; vec3 Lg = lightIso(p, -e, sunShadowFast(p)) * uCol * (1.0 + 5.0 * tw); vec4 f = fogAt(cp.xy / cp.w * 0.5 + 0.5, z); vC = vec4(Lg * f.a + f.rgb, fade * pow(min(1.0, r / hw), 0.6) * min(1.0, 4.5 * sqrt(r / max(len, r))) * uG.x);
}`;
const GRIT_FS = /* glsl */`
in vec2 vUv; in float vZ; flat in vec4 vC; ${DEPTH_FS}
void main() { float x = vUv.x * 1.7, a = exp(-x * x * 1.5) * (1.0 - vUv.y * vUv.y) * vC.a; if (a < 0.003) discard; a *= seen(0.08); outColor = vec4(vC.rgb * a, a); }`;

// ------------------------------------------------------------------------------------------------------------------------------------------------------ the curtain
const VEIL = /* glsl */`
uniform sampler2D tRain; uniform vec4 uFallA, uFallB, uV, uT, uMed, uStr, uStrT, uDv[4]; uniform vec3 uMedC; // uV: rain 0..1, haze, sheet contrast, streak brightness   uT: torn sheet travel x z, sheet height phase, how deep the edge of the front is (m). The shafts lean: higher up the front is further along
// uMed: dust in the air: extinction 1/m, scale height, base y, how billowed   uStr: ribbons over the ground: amount, layer height, 0, 0   uStrT: how far they have run (m), wind dir x z, 0
float H1(float u, float w) { return u <= 0.0 ? 0.0 : u < w ? u * u / (2.0 * w) : u - 0.5 * w; } // integral of a ramp 0..1 over w`;
// Everything that hangs in the air goes into the image before the antialiasing, so that silhouettes against it stay clean; what falls is drawn after it, sharp
const HAZE = COVER + VEIL + /* glsl */`
// Dust devils: axis foot xyz, height | radius, seed, strength, time. Two shells of a leaning, turning column, integrated where the ray passes its axis
vec3 devil(vec3 o, vec4 A, vec4 B, vec3 rd, vec2 h, float hl, float d) {
  vec2 e = A.xz - uCamPos.xz, sd = vec2(-h.y, h.x); float tx = dot(e, h); if (B.z <= 0.0 || tx < 1.0 || abs(dot(e, sd)) > A.w * 0.5 || tx / hl > d + 6.0) return o;
  float y = (uCamPos.y + rd.y * tx / hl - A.y) / A.w; if (y < -0.02 || y > 1.0) return o; y = max(y, 0.0); vec2 bend = B.x * vec2(sin(y * 4.1 + B.w * 0.9 + B.y), cos(y * 3.3 - B.w * 0.7 + B.y * 2.0)) * (0.25 + 1.7 * y); e += bend; tx = max(dot(e, h), 0.5); float t = tx / hl;
  float fat = texture(tNoise, vec2(y * 0.55 - B.w * 0.10, B.y)).r - 0.45, R = B.x * (0.34 + 1.25 * pow(y, 0.75) + 1.3 * exp(-y * 20.0)) * (1.0 + 1.3 * fat), u = -dot(e, sd) / R, a = abs(u); if (a >= 1.0) return o; float c = sqrt(1.0 - u * u), as = asin(u) * 0.159155, v = y * A.w, w = B.w * (1.05 - 0.45 * y);
  float n1 = texture(tNoise, vec2(as * 2.0 - w * 0.9 + v * 0.055 + B.y, v * 0.045 - B.w * 0.22)).r, n2 = texture(tNoise, vec2((0.5 - as) * 2.0 - w * 0.9 + v * 0.055 + B.y, v * 0.045 - B.w * 0.22 + 0.31)).r, n3 = texture(tNoise, vec2(as * 3.0 - w * 1.5 + v * 0.09, v * 0.19 - B.w * 0.5)).r;
  float wall = (smoothstep(0.24, 0.72, n1 * 0.55 + n3 * 0.45) + 0.8 * smoothstep(0.24, 0.72, n2 * 0.6 + n3 * 0.4)) * (0.55 + 0.45 * a), ends = smoothstep(1.0, 0.45, y + (n1 - 0.45) * 0.5) * (1.0 - 0.45 * smoothstep(0.02, 0.2, y)), tau = B.z * 1.5 * (wall + 0.18 * c) * smoothstep(1.0, 0.35, a + (n3 * 0.5 + n1 * 0.5 - 0.45) * 1.1) * ends * smoothstep(-R, R, d - t) * smoothstep(1.0, 4.0, t);
  float T = 1.0 - (1.0 - exp(-tau)) * exp(-uMed.x * min(t, 200.0) * 0.9), lit = 0.55 + 0.45 * dot(normalize(vec3(sd.x * u - h.x * c, 0.25, sd.y * u - h.y * c)), uSunDir), sh = sunShadowFast(vec3(uCamPos.x + e.x, A.y + v, uCamPos.z + e.y)); vec3 L = envDiffuse(vec3(0.0, 1.0, 0.0)) * 0.20 + envDiffuse(-rd) * 0.09 + uSunColor * sh * (0.20 * lit * lit + hgPhase(dot(rd, uSunDir), 0.55) * 0.8);
  return o * T + L * vec3(0.60, 0.465, 0.32) * (0.8 + 0.4 * n3) * (1.0 - T);
}
void main() {
  vec4 px = texelFetch(tHdr, ivec2(gl_FragCoord.xy), 0); vec3 bg = px.rgb; vec3 ray = mat3(uInvView) * vec3((vUv * 2.0 - 1.0) * uClip.zw, -1.0); float rl = length(ray); vec3 rd = ray / rl; float hl = max(length(rd.xz), 1e-3); vec2 h = rd.xz / hl; float d = min(texelFetch(tLinDepth, ivec2(gl_FragCoord.xy), 0).r * rl, 2400.0);
  // how much of this ray runs through rain: a half space with a deep ragged edge that walks towards us
  float D = min(d, 900.0), u0 = uFront.z - dot(uCamPos.xz, uFront.xy), du = -dot(rd.xz, uFront.xy) + (uFront.z < 9e5 ? 0.38 * rd.y : 0.0), az = atan(h.x, -h.y), rag = texture(tNoise, vec2(az * 0.9 + uT.z * 0.6, rd.y * 0.42 + az * 0.2 + uT.z)).r - 0.45, wd = uT.w; if (uFront.z < 9e5) u0 += rag * 120.0 * smoothstep(-5.0, -70.0, u0);
  float len = abs(du) < 1e-3 ? D * clamp(u0 / wd, 0.0, 1.0) : max((H1(u0 + du * D, wd) - H1(u0, wd)) / du, 0.0);
  float c = dot(rd, uSunDir), fw = hgPhase(c, 0.55) * 0.42 + 0.012; vec3 amb = mix(envDiffuse(normalize(vec3(rd.x, 0.35, rd.z))), uSH[0].rgb, 0.4) * 0.3, sun = uSunColor * fw;
  if (uStr.x > 0.01 && d < 90.0) { // ribbons of sand or snow that snake over the ground
    vec3 w = uCamPos + rd * d, nn = mat3(uInvView) * octDecode(texture(tNormalRough, vUv).xy); float Hc = coverAt(w.xz), up = Hc > -9e4 ? exp(-max(w.y - Hc, 0.0) * 5.0) * smoothstep(-0.9, -0.2, w.y - Hc) : 1.0; up *= smoothstep(0.55, 0.92, nn.y); vec2 sdw = vec2(-uStrT.z, uStrT.y); float al = dot(w.xz, uStrT.yz), ac = dot(w.xz, sdw); ac += 0.5 * sin(al * 0.21 - uStrT.x * 0.13) + 0.16 * sin(al * 0.83 - uStrT.x * 0.5); float a = texture(tNoise, vec2(al * 0.021 - uStrT.x * 0.021, ac * 0.13)).r, b = texture(tNoise, vec2(al * 0.06 - uStrT.x * 0.078, ac * 0.37 + 0.3)).r, g = texture(tNoise, vec2(al * 0.006 - uStrT.x * 0.0075, ac * 0.008)).r, r = smoothstep(0.46, 0.80, a * 0.62 + b * 0.38 + (g - 0.45) * 0.9) * up;
    float Ts = exp(-r * uStr.x * uStr.y * 1.1 / max(abs(rd.y), 0.11)); Ts = mix(1.0, max(Ts, 0.42), smoothstep(90.0, 45.0, d)); float lit = mix(sunShadowFast(w + vec3(0.0, 0.15, 0.0)), 0.8, smoothstep(25.0, 70.0, d) * 0.6); vec3 L = envDiffuse(vec3(0.0, 1.0, 0.0)) * 0.30 + uSunColor * lit * (hgPhase(c, 0.55) * 0.8 + 0.07); bg = bg * Ts + L * uMedC * (1.0 - Ts); }
  amb = mix(amb, dot(amb, vec3(0.30, 0.55, 0.15)) * vec3(0.74, 0.97, 1.28), 0.75); // water has no colour of its own: the curtain is slate where the sun is not behind it
  float sheet = smoothstep(0.28, 0.72, texture(tNoise, (uCamPos.xz + rd.xz * min(70.0, max(d, 4.0))) * 0.0031 - uT.xy).r);
  float ext = uV.y * mix(1.0, 0.35 + 1.3 * sheet, uV.z), T = exp(-ext * len), cap = mix(0.62, 0.90, smoothstep(40.0, 500.0, len)); T = 1.0 - (1.0 - T) * cap;
  vec3 o = bg * T + (amb * 0.80 + sun * 0.55) * (1.0 - T);
  if (uMed.x > 1e-5) { // blown dust: thicker near the ground, in billows that travel
    float dc = min(d, 400.0), q = clamp(rd.y / uMed.y, -2.0, 2.0), kq = q * dc, I = abs(kq) < 1e-3 ? dc : (1.0 - exp(-clamp(kq, -8.0, 30.0))) / q; I *= exp(-max(uCamPos.y - uMed.z, 0.0) / uMed.y); vec2 sdw = vec2(-uStrT.z, uStrT.y); float bl = 0.0; for (int i = 0; i < 3; i++) { float f = float(i), sc = 0.019 / (1.0 + f * 1.1); vec3 p = uCamPos + rd * min(8.0 * exp2(f * 1.7), dc); bl += texture(tNoise, vec2((dot(p.xz, uStrT.yz) - uStrT.x) * sc, p.y * sc * 1.6 + dot(p.xz, sdw) * sc * 1.1 - uT.z * 0.7 + f * 0.37)).r * 0.3333; } bl = smoothstep(0.30, 0.62, bl);
    float Td = exp(-uMed.x * I * mix(1.0, 0.28 + 1.6 * bl, uMed.w)); vec3 L = envDiffuse(vec3(0.0, 1.0, 0.0)) * 0.22 + envDiffuse(rd) * 0.10 + uSunColor * (hgPhase(c, 0.6) * 0.9 + 0.045); o = o * Td + L * uMedC * (mix(1.0, 0.62 + 0.62 * bl, uMed.w) * (1.0 - Td)); }
  for (int i = 0; i < 2; i++) o = devil(o, uDv[i * 2], uDv[i * 2 + 1], rd, h, hl, d);
  fragColor = vec4(o, px.a);
}`;
const SHEETS = COVER + VEIL + /* glsl */`
void main() {
  vec3 o = texture(tHdrOut, vUv).rgb; if (uV.x <= 0.0) { fragColor = vec4(o, 1.0); return; } vec3 ray = mat3(uInvView) * vec3((vUv * 2.0 - 1.0) * uClip.zw, -1.0); float rl = length(ray); vec3 rd = ray / rl; float hl = max(length(rd.xz), 1e-3); vec2 h = rd.xz / hl;
  // distance, averaged as haze would be: the depth buffer is coarser than the picture when resolution scaling is on
  ivec2 zn = textureSize(tLinDepth, 0); vec2 zp = vUv * vec2(zn) - 0.5, zf = fract(zp); ivec2 zi = ivec2(floor(zp)), zm = zn - 1; vec4 zz = vec4(texelFetch(tLinDepth, clamp(zi, ivec2(0), zm), 0).r, texelFetch(tLinDepth, clamp(zi + ivec2(1, 0), ivec2(0), zm), 0).r, texelFetch(tLinDepth, clamp(zi + ivec2(0, 1), ivec2(0), zm), 0).r, texelFetch(tLinDepth, clamp(zi + 1, ivec2(0), zm), 0).r);
  vec4 ze = exp(-min(zz * rl, 2400.0) * 0.005); float d = -200.0 * log(mix(mix(ze.x, ze.y, zf.x), mix(ze.z, ze.w, zf.x), zf.y));
  float D = min(d, 900.0), u0 = uFront.z - dot(uCamPos.xz, uFront.xy), du = -dot(rd.xz, uFront.xy) + (uFront.z < 9e5 ? 0.38 * rd.y : 0.0), az = atan(h.x, -h.y), rag = texture(tNoise, vec2(az * 0.9 + uT.z * 0.6, rd.y * 0.42 + az * 0.2 + uT.z)).r - 0.45, wd = uT.w; if (uFront.z < 9e5) u0 += rag * 120.0 * smoothstep(-5.0, -70.0, u0);
  float c = dot(rd, uSunDir), fw = hgPhase(c, 0.55) * 0.42 + 0.012; vec3 amb = mix(envDiffuse(normalize(vec3(rd.x, 0.35, rd.z))), uSH[0].rgb, 0.4) * 0.3, sun = uSunColor * fw;
  amb = mix(amb, dot(amb, vec3(0.30, 0.55, 0.15)) * vec3(0.74, 0.97, 1.28), 0.75); // water has no colour of its own: the curtain is slate where the sun is not behind it
  float sheet = smoothstep(0.28, 0.72, texture(tNoise, (uCamPos.xz + rd.xz * min(70.0, max(d, 4.0))) * 0.0031 - uT.xy).r);
  // three sheets of streaks on cylinders around the eye, beyond the reach of the single drops
  float up = smoothstep(0.92, 0.55, abs(rd.y)), tl = rd.y / hl, slant = dot(uFallB.xz, vec2(-h.y, h.x)) / uFallB.y, s = 0.0;
  for (int i = 0; i < 3; i++) { float f = float(i), R = 20.0 * exp2(f * 1.05), tw = 3.4 * exp2(f * 0.55), in1 = smoothstep(R * 0.8, R * 1.25, d) * clamp((u0 + du * R) / (wd * 0.5), 0.0, 1.0); if (in1 <= 0.0) continue; float n = floor(6.28319 * R / tw), y = tl * R + uCamPos.y; vec2 q = vec2(az * 0.159155 * n + y * slant / tw + f * 0.37, y / (tw * 2.0) - uFallA.y / (tw * 2.0) * (1.0 + 0.1 * f) + f * 0.61); vec2 gx = dFdx(q), gy = dFdy(q); if (abs(gx.x) > 0.5) gx.x = 0.0; if (abs(gy.x) > 0.5) gy.x = 0.0; vec4 r = textureGrad(tRain, q, gx * 0.8, gy * 0.8); s += (i == 0 ? r.r : i == 1 ? r.g : r.b) * in1 * (1.0 - 0.18 * f); }
  s *= up * uV.x * (0.30 + 1.15 * sheet); o += (amb * 1.35 + uSunColor * (0.03 + 1.6 * fw)) * (s * uV.w) - o * min(s * uV.w * 0.35, 0.5);
  fragColor = vec4(o, 1.0);
}`;

// ------------------------------------------------------------------------------------------------------------------------------------------------------ spots, film, rivulets
const WET = COVER + /* glsl */`
uniform vec4 uWet, uBody[4]; uniform sampler2D tDetail; // uWet: spots 0..1, wash 0..1, running 0..1, time
vec3 at(ivec2 p) { p = clamp(p, ivec2(0), ivec2(uRes.xy) - 1); return worldPosFromLinear((vec2(p) + 0.5) * uRes.zw, texelFetch(tLinDepth, p, 0).r); }
float spotLayer(vec2 p, float cell, float dens, float px, out float age) {
  vec2 q = p / cell, i = floor(q), f = q - i; vec3 h = hash33(vec3(i, cell * 91.0)); float born = hash12(i + cell * 57.0), a = dens - born; age = a; float flat_ = dens * 0.13; if (a <= 0.0 || px > cell * 0.45) return a <= 0.0 ? 0.0 : flat_;
  float r = mix(0.10, 0.27, h.z * h.z) * (0.45 + 0.55 * smoothstep(0.0, 0.05, a)); vec2 c = f - 0.5 - (h.xy - 0.5) * 0.44; float an = atan(c.y, c.x), d = length(c) + 0.018 * sin(an * 5.0 + h.x * 40.0) + 0.014 * sin(an * 9.0 + h.y * 50.0); float e = max(0.03, px / cell); float m = smoothstep(r + e, r - e, d);
  for (int k = 0; k < 3; k++) { float fk = float(k) * 2.3 + h.x * 6.0; vec2 s = c - vec2(cos(fk), sin(fk)) * (r + 0.07 + 0.07 * h.y); m = max(m, smoothstep(0.045 + e, 0.045 - e, length(s))); } return mix(m, flat_, smoothstep(0.25, 0.45, px / cell)); // satellites
}
void main() {
  ivec2 P = ivec2(gl_FragCoord.xy); float z = texelFetch(tLinDepth, P, 0).r; if (z > 70.0) discard; vec3 w = at(P); for (int i = 0; i < 4; i++) { vec4 B = uBody[i]; if (length(w.xz - B.xz) < B.w && w.y > B.y + 0.05 && w.y < B.y + 2.4) discard; }
  vec3 a = at(P + ivec2(1, 0)) - w, b = w - at(P - ivec2(1, 0)), c = at(P + ivec2(0, 1)) - w, e = w - at(P - ivec2(0, 1)), gx = dot(a, a) < dot(b, b) ? a : b, gy = dot(c, c) < dot(e, e) ? c : e; vec3 n = cross(gx, gy); float nl = length(n); if (nl < 1e-9) discard; n /= nl; vec3 V = normalize(uCamPos - w); if (dot(n, V) < 0.0) n = -n;
  float H = coverAt(w.xz), open = smoothstep(0.55, 0.12, H - w.y); if (n.y < 0.5) open = max(open, smoothstep(3.2, 0.2, H - w.y) * 0.8); if (open <= 0.0) discard; float in0 = inRain(w.xz), px = max(length(gx), length(gy));
  float far = smoothstep(70.0, 45.0, z), up = smoothstep(0.35, 0.7, n.y), dark = 0.0, film = 0.0, age, rough = 0.42; vec3 nn = n;
  if (uWet.x > 0.002) { float s = spotLayer(w.xz, 0.125, uWet.x, px, age); film = s * smoothstep(0.5, 0.0, age); s = max(s, spotLayer(w.xz * mat2(0.8, 0.6, -0.6, 0.8) + 3.1, 0.21, uWet.x * 0.9, px, age)); s = max(s, spotLayer(w.xz * mat2(0.6, -0.8, 0.8, 0.6) + 7.7, 0.074, uWet.x * uWet.x * 1.1, px, age)); dark = s * up; film *= up * 0.5; }
  float wash = uWet.y * in0 * (0.35 + 0.65 * up); dark = max(dark, wash); film = max(film, wash * 0.55);
  float run = uWet.z * in0 * open;
  if (run > 0.01) {
    if (n.y < 0.62) { // rivulets down a wall: each keeps its own winding way, heads of water run down it
      float u = abs(n.x) > abs(n.z) ? w.z : w.x, cell = 0.13, wob = (texture(tNoise, vec2(u * 0.35, w.y * 0.11)).r - 0.5) * 0.55, q = (u + wob) / cell, i = floor(q), h = hash11(i * 1.7 + floor(w.y * 0.13) * 0.0 + 3.0); float way = 0.5 + 0.28 * sin(w.y * (2.0 + 3.0 * h) + h * 20.0), dx = (q - i - way) * cell, wd = mix(0.008, 0.022, hash11(i + 9.0)), m = exp(-sq(dx / wd)) * step(h, 0.25 + 0.6 * run), y = w.y * 0.45 + uWet.w * (0.45 + 0.9 * h) + h * 9.0, pu = fract(y), bead = smoothstep(0.0, 0.06, pu) * exp(-pu * 3.2); m *= 0.35 + 0.9 * bead; m *= smoothstep(0.06, 0.02, px);
      vec3 tx = abs(n.x) > abs(n.z) ? vec3(0, 0, 1) : vec3(1, 0, 0); nn = normalize(n + tx * (dx / wd) * m * 0.9 + vec3(0.0, 0.25 * bead * m, 0.0)); film = max(film, min(m * 1.2, 0.9) * far); dark = max(dark, m * 0.55); rough = mix(rough, 0.07, min(1.0, m * 1.4));
    } else if (n.y < 0.992) { // a sheet over sloping ground and steps: two phases of a pattern that is carried downhill
      vec2 dir = n.xz / max(length(n.xz), 1e-3); float sp = 0.25 + 1.6 * length(n.xz), t = uWet.w * 0.9, p0 = fract(t), p1 = fract(t + 0.5), k = abs(p0 * 2.0 - 1.0); vec2 x0 = w.xz * 1.7 - dir * p0 * sp, x1 = w.xz * 1.7 + 0.37 - dir * p1 * sp; vec4 d0 = texture(tDetail, x0), d1 = texture(tDetail, x1); vec2 g = mix(d0.rg, d1.rg, k) * 2.0 - 1.0; float big = texture(tNoise, w.xz * 0.23).g, m = smoothstep(0.30, 0.75, big + 0.35 * run) * smoothstep(0.992, 0.965, n.y) * run * smoothstep(40.0, 15.0, z);
      nn = normalize(n + vec3(g.x, 0.0, g.y) * 0.22 * m); film = max(film, m * 0.62); dark = max(dark, m * 0.4); rough = mix(rough, 0.10, m);
    }
  }
  float al = clamp(film * open * far, 0.0, 0.92), dk = clamp(dark * open * far * 0.66 * (1.0 - 0.92 * uWetness), 0.0, 0.75); if (al + dk < 0.004) discard; float nv = max(dot(nn, V), 0.0), F = 0.02 + 0.98 * pow(1.0 - nv, 5.0) * (1.0 - rough);
  fragColor = vec4(vec3(0.0), dk); fragColor1 = vec4(vec3(octEncode(mat3(uView) * nn), rough) * al, al); fragColor2 = vec4(0.0); fragColor3 = vec4(vec3(F) * al, al);
}`;

// ------------------------------------------------------------------------------------------------------------------------------------------------------ cover map
class DownSlot { // quacks like a three light and its shadow, as in passes/shadow.js
  constructor() { const c = this.camera = new THREE.OrthographicCamera(-EXT, EXT, EXT, -EXT, 0, UP + DOWN); c.up.set(0, 0, -1); this.shadow = this; this.name = 'rain-slot'; this.isPointLight = false; this.autoUpdate = false; this.needsUpdate = false; this.map = null; this.mapSize = new THREE.Vector2(SIZE, SIZE); this.vp = V4(0, 0, 1, 1); this.frustum = new THREE.Frustum(); this.matrix = new THREE.Matrix4(); }
  getFrameExtents() { const m = this.map; m.scissorTest = false; m.viewport.set(0, 0, SIZE, SIZE); return ONE; }
  getViewportCount() { return 1; } getViewport() { return this.vp; } updateMatrices() {} getFrustum() { return this.frustum; }
  place(x, y, z) { const c = this.camera; c.position.set(x, y + UP, z); c.quaternion.setFromRotationMatrix(_m.lookAt(c.position, _v.set(x, y, z), c.up)); c.updateMatrixWorld(true); c.matrixWorldInverse.copy(c.matrixWorld).invert(); c.updateProjectionMatrix(); _m.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse); this.frustum.setFromProjectionMatrix(_m); this.matrix.multiplyMatrices(BIAS, _m); }
}
class Cover {
  constructor(p, G) { this.p = p; this.G = G; this.at = new THREE.Vector3(1e9, 0, 0); this.age = 1e9; this.dirty = true; this.draws = 0; this.edges = new Float32Array(EDGES * 4); this.n = 0; this.pix = new Float32Array(READ * READ * 4); this.read = null; this.busy = false; this.hid = []; for (const e of ['world:built', 'chapter:enter', 'gl:restored', 'baori:changed']) G.events.on(e, () => { this.dirty = true; }); }
  build() {
    const d = new THREE.DepthTexture(SIZE, SIZE, THREE.UnsignedIntType); d.minFilter = d.magFilter = THREE.NearestFilter; d.name = 'rain-cover-z'; this.rt = new THREE.WebGLRenderTarget(SIZE, SIZE, { format: THREE.RedFormat, type: THREE.UnsignedByteType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthTexture: d, depthBuffer: true }); this.rt.texture.name = 'rain-cover-c'; this.p.renderer.initRenderTarget(this.rt); this.slot = new DownSlot(); this.slot.map = this.rt;
    this.H = this.p.createRT('rainCover', { size: [SIZE, SIZE], type: THREE.FloatType, format: THREE.RedFormat, filter: THREE.NearestFilter }); this.E = this.p.createRT('rainEdges', { size: [READ, READ], type: THREE.FloatType, filter: THREE.NearestFilter }); W.tCover.value = this.H.texture;
    this.mH = fsMaterial({ name: 'rain-height', frag: 'uniform highp sampler2D tZ; uniform float uTop; void main() { fragColor = vec4(uTop - texelFetch(tZ, ivec2(gl_FragCoord.xy), 0).r * ' + (UP + DOWN).toFixed(1) + '); }', uniforms: { tZ: V(d), uTop: V(0) } });
    // r height here, g the drop beyond the edge, b the floor below, a how level it is behind the edge (an eave, not a slope)
    this.mE = fsMaterial({ name: 'rain-edges', frag: `uniform highp sampler2D tH; float h(ivec2 p) { return texelFetch(tH, clamp(p, ivec2(0), ivec2(${SIZE - 1})), 0).r; } void main() { ivec2 p = ivec2(gl_FragCoord.xy) * 2 + 1; float c = h(p), best = 0.0, fl = c, lv = 0.0; for (int i = 0; i < 4; i++) { ivec2 d = i == 0 ? ivec2(1, 0) : i == 1 ? ivec2(-1, 0) : i == 2 ? ivec2(0, 1) : ivec2(0, -1); float a = h(p + d * 2); if (c - a > best) { best = c - a; fl = h(p + d * 3); lv = abs(h(p - d * 2) - c); } } fragColor = vec4(c, best, min(fl, c - best), lv); }`, uniforms: { tH: V(this.H.texture) } });
  }
  render(ctx) {
    const S = this.p.get('shadow'); if (!S?.__on || !S.fire) { W.uCover.value.w = 0; return; } if (!this.slot) this.build(); const q = ctx.cameraPos, a = this.at, far = Math.max(Math.abs(q.x - a.x), Math.abs(q.z - a.z), Math.abs(q.y - a.y) * 0.5); this.age += ctx.dt; if (this.dirty) { this.dirty = false; this.age = 1e9; } if (far < 9 && this.age < 15) return;
    this.age = 0; const t = 2 * EXT / SIZE, x = Math.round(q.x / t) * t, z = Math.round(q.z / t) * t, y = Math.round(q.y); a.set(x, y, z); a.copy(q); this.slot.place(x, y, z); this.slot.needsUpdate = true;
    const hid = this.hid; hid.length = 0; this.G.scene.traverseVisible((o) => { if (o.isSkinnedMesh || o.userData.noCover) hid.push(o); }); for (const o of hid) o.visible = false; if (this.G.player?.root) { hid.push(this.G.player.root); this.G.player.root.visible = false; } try { S.fire([this.slot]); } finally { for (const o of hid) o.visible = true; } // people are not roofs
    this.mH.uniforms.uTop.value = y + UP; ctx.fs(this.mH, this.H); W.uCover.value.set(x, z, 1 / (2 * EXT), 1); this.draws++; this.scan(x, z);
  }
  /** Read the map back once, without waiting for it, and remember where water would drip. */
  scan(cx, cz) {
    if (this.busy) return; const r = this.p.renderer; this.p.fs(this.mE, this.E); this.busy = true; const px = this.pix;
    const done = () => { this.busy = false; this.read = { x: cx, z: cz }; const N = READ * READ, E = this.edges, t = 2 * EXT / READ; let n = 0, seen = 0, s = 1234567; for (let i = 0; i < N; i++) { const o = i * 4; if (!(px[o + 1] > 0.7) || px[o + 3] > 0.4 || px[o + 1] > 30) continue; seen++; s = (s * 16807) % 2147483647; let k = n; if (n < EDGES) n++; else { k = Math.floor(s / 2147483647 * seen); if (k >= EDGES) continue; } const u = i % READ, v = (i / READ) | 0; E[k * 4] = cx + (u + 0.5 - READ / 2) * t; E[k * 4 + 1] = cz - (v + 0.5 - READ / 2) * t; E[k * 4 + 2] = px[o]; E[k * 4 + 3] = px[o + 2]; } this.n = n; this.fresh = true; };
    if (this.G.harness) { r.readRenderTargetPixels(this.E, 0, 0, READ, READ, px); done(); } else r.readRenderTargetPixelsAsync(this.E, 0, 0, READ, READ, px).then(done).catch(() => { this.busy = false; });
  }
  /** Height of the highest thing at x, z as of the last map, or -Infinity. */
  height(x, z) { const R = this.read; if (!R) return -Infinity; const t = READ / (2 * EXT), u = Math.floor((x - R.x) * t + READ / 2), v = Math.floor((R.z - z) * t + READ / 2); return u < 0 || v < 0 || u >= READ || v >= READ ? -Infinity : this.pix[(v * READ + u) * 4]; }
}

// ------------------------------------------------------------------------------------------------------------------------------------------------------ passes
let RAIN = null;
class CoverPass { static id = 'rain-cover'; static stage = 'shadow'; static order = 60; enabled() { return !!RAIN?.ready && RAIN.falling; } render(ctx) { RAIN.cover.render(ctx); } }
class WetPass { static id = 'rain-wet'; static stage = 'water'; static order = -90; enabled(q) { return !!RAIN?.ready && q.decals !== 0 && RAIN.wetting; } render(ctx) { RAIN.drawWet(ctx); } }
class HazePass { static id = 'rain-haze'; static stage = 'atmosphere'; static order = 250; enabled() { return !!RAIN?.ready && RAIN.hazy && RAIN.air < 0.004; } render(ctx) { RAIN.drawHaze(ctx); } }
/** In a real dust storm the far smoke has to sink into it too, so the haze then comes after the fx puffs (300). */
class StormPass { static id = 'rain-storm'; static stage = 'atmosphere'; static order = 310; enabled() { return !!RAIN?.ready && RAIN.hazy && RAIN.air >= 0.004; } render(ctx) { RAIN.drawHaze(ctx); } }
class RainPass { static id = 'rain'; static stage = 'post'; static order = 35; enabled() { return !!RAIN?.ready && RAIN.flying; } render(ctx) { RAIN.draw(ctx); } }

export default class Rain {
  constructor(G, wind) { this.G = G; this.wind = wind; this.ready = false; this.k = 0; this.spots = 0; this.wash = 0; this.run = 0; this.dusty = 1; this.drip = 0; this.snow = 0; this.sand = 0; this.haze = 1; this.ahead = 0; this.air = 0; this.airH = 9; this.airBase = 0; this.ribbons = 0; this.airColor = [0.62, 0.45, 0.28]; this.gone = 0; this.devils = 0; this.front = { on: false, x: 0, z: -1, at: 1e6, soft: 7 }; this.T = 0; this.q = 1; this.ground = [0.42, 0.31, 0.20]; this.stone = [0.45, 0.42, 0.40]; this.still = false; this.fall = new THREE.Vector3(); this.off = [0, 0, 0]; this.gd = [0, 0, 0]; this.sheet = [0, 0]; this.stats = {}; }
  get falling() { return this.k > 0.003 || this.drip > 0.01 || this.spots > 0.003 || this.wash > 0.003 || this.run > 0.01 || this.snow > 0.01 || this.sand > 0.01; }
  get wetting() { return (this.spots > 0.003 || this.wash > 0.003 || this.run > 0.01) && W.uCover.value.w > 0; }
  get hazy() { return this.k > 0.02 || this.air > 1e-4 || this.ribbons > 0.01 || this.devils > 0; }
  get flying() { return this.k > 0.003 || this.drip > 0.01 || this.snow > 0.01 || this.sand > 0.01; }

  build() {
    const p = this.G.render; RAIN = this; this.cover = new Cover(p, this.G); const q = this.q = this.G.render.q?.particles ?? 1, un = { ...W };
    const mk = (name, vert, frag, uniforms, n, geo) => { const g = geo || spriteGeometry(4); g.instanceCount = 0; const m = fxMaterial({ name, vert, frag, uniforms: { ...un, ...uniforms }, depthTest: false, libV: COVER + RND + (uniforms.uWfA ? this.windGLSL : '') }); m.uniforms.tLinDepth = U.tLinDepth; const o = new THREE.Mesh(g, m); o.frustumCulled = false; o.matrixAutoUpdate = false; o.name = name; o.userData.max = n; return o; };
    this.uK = V(V4(1, 0.0016, 0.5, 0)); this.uS = V(V4(0, 0.05, 1, 0)); this.uGround = V(new THREE.Vector3(...this.ground)); this.uP = V(V4(0, 1, 0, 0)); const f = Math.max(0.3, Math.min(1.35, q));
    this.streaks = mk('rain-streaks', FALL_VS, FALL_FS, { uK: this.uK }, Math.round(26000 * f / 8) * 8); this.splash = mk('rain-splash', SPLASH_VS, SPLASH_FS, { uS: this.uS, uGround: this.uGround }, Math.round(1900 * f));
    const dg = spriteGeometry(4); this.ib = new THREE.InstancedBufferAttribute(this.cover.edges, 4); this.ib.setUsage(THREE.DynamicDrawUsage); dg.setAttribute('iE', this.ib); this.drips = mk('rain-drips', DRIP_VS, DRIP_FS, { uS: this.uS, uP: this.uP }, EDGES, dg);
    const grit = (name, n, col, g) => mk(name, GRIT_VS, GRIT_FS, { ...this.wind.uniforms, uD: V(V4()), uVel: V(V4(0, 0, 0, 0.011)), uG: V(V4(...g)), uCol: V(new THREE.Vector3(...col)) }, n);
    this.mSnow = grit('wind-snow', Math.round(5200 * f / 4) * 4, [0.92, 0.95, 1.0], [1, 0.0017, 0.42, 1]); this.mSand = grit('wind-sand', Math.round(6400 * f / 4) * 4, [0.62, 0.45, 0.28], [1, 0.0012, 0.30, 0.25]);
    this.scene = new THREE.Scene(); this.scene.matrixWorldAutoUpdate = false; this.scene.add(this.streaks, this.splash, this.drips, this.mSnow, this.mSand);
    this.uV = V(V4()); this.uT = V(V4()); this.uMed = V(V4()); this.uStr = V(V4()); this.uStrT = V(V4(0, 1, 0, 0)); this.uMedC = V(new THREE.Vector3()); this.uDv = V([V4(), V4(), V4(), V4()]); const un_ = { ...W, tRain: V(streakTexture()), uV: this.uV, uT: this.uT, uMed: this.uMed, uStr: this.uStr, uStrT: this.uStrT, uMedC: this.uMedC, uDv: this.uDv }; this.veil = fsMaterial({ name: 'rain-haze', frag: HAZE, uniforms: un_ }); this.sheets = fsMaterial({ name: 'rain-sheets', frag: SHEETS, uniforms: un_ });
    this.uWet = V(V4()); const m = this.wet = fsMaterial({ name: 'rain-wet', frag: WET, outputs: 4, uniforms: { ...W, uWet: this.uWet, tDetail: shared.uniforms.tDetail } }); m.blending = THREE.CustomBlending; m.transparent = true; m.blendEquation = THREE.AddEquation; m.blendSrc = THREE.OneFactor; m.blendDst = THREE.OneMinusSrcAlphaFactor; m.blendSrcAlpha = THREE.ZeroFactor; m.blendDstAlpha = THREE.OneFactor;
    for (const C of [CoverPass, WetPass, HazePass, StormPass, RainPass]) p.addPass(C); this.ready = true; p.warm?.(this.scene)?.catch?.(() => {});
  }
  /** 1 under a roof, 0 under the sky. */
  shelter(p) { if (!this.ready) return 0; const h = this.cover.height(p.x, p.z); return h > p.y + 1.2 ? 1 : 0; }

  update(dt) {
    this.T = (this.T + dt) % 4096; const w = this.wind, heavy = Math.max(0, 1 - this.k * 2.6), v = 8.2 + 1.2 * heavy, F = W.uFallB.value, e = 1 - Math.exp(-dt * 2), fx = w.mean.x * 0.42, fz = w.mean.z * 0.42; if (F.y === 0 || dt === 0) F.set(fx, -v, fz, 0.024); F.x += (fx - F.x) * e; F.z += (fz - F.z) * e; F.y += (-v - F.y) * e;
    const o = this.off; o[0] = (o[0] + F.x * dt) % WRAP; o[1] = (o[1] + F.y * dt) % WRAP; o[2] = (o[2] + F.z * dt) % WRAP; W.uFallA.value.set(o[0], o[1], o[2], this.T); this.sheet[0] += F.x * dt * 0.0031 * 1.6; this.sheet[1] += F.z * dt * 0.0031 * 1.6;
    const g = this.gd; g[0] = (g[0] + w.mean.x * 1.1 * dt) % WRAP; g[2] = (g[2] + w.mean.z * 1.1 * dt) % WRAP; const f = this.front; W.uFront.value.set(f.x, f.z, f.on ? f.at : 1e6, f.soft); W.uAhead.value = f.on ? this.ahead : 0;
    this.gone = (this.gone + w.speed * 1.15 * dt) % 20000; const sp = Math.max(w.speed, 1e-3), D = this.dir; if (D) { const q = 1 - Math.exp(-dt * 0.5); D.x += (w.mean.x / sp - D.x) * q; D.y += (w.mean.z / sp - D.y) * q; } else this.dir = new THREE.Vector2(w.mean.x / sp, w.mean.z / sp);
    if (!this.ready) return; const k = this.k, n = this.streaks.userData.max; this.streaks.geometry.instanceCount = k > 0.003 ? Math.max(24, Math.round(n * Math.pow(k, 1.45) * (this.still ? 0.4 : 1) / 8) * 8) : 0; this.uK.value.set(1.25, 0.00135 + 0.0009 * heavy, 0.52 + 0.3 * heavy, 0);
    const P = this.G.player, B = W.uBody.value, body = P?.pos && P.root?.visible !== false; B[0].set(body ? P.pos.x : 0, body ? P.pos.y : -1e4, body ? P.pos.z : 0, body ? 0.55 : 0); this.near(B);
    this.splash.geometry.instanceCount = k > 0.003 ? this.splash.userData.max : 0; this.uS.value.set(Math.min(1, 0.03 + Math.pow(k, 1.2) * 1.1), 0.040 + 0.026 * heavy, this.dusty, body ? Math.round(10 + 50 * k) : 0); B[0].w = body ? (P.height ?? 1.68) / 1.68 : 0; this.bodyR = 0.55;
    if (this.cover.fresh) { this.cover.fresh = false; this.ib.needsUpdate = true; } this.drips.geometry.instanceCount = this.drip > 0.01 ? this.cover.n : 0; this.uP.value.set(Math.min(1, this.drip), 1, k > 0.003 && f.on ? 0 : 1, 0);
    for (const [m, a] of [[this.mSnow, this.snow], [this.mSand, this.sand]]) { m.geometry.instanceCount = a > 0.01 ? Math.round(m.userData.max * Math.min(1, a) / 4) * 4 : 0; m.material.uniforms.uD.value.set(g[0], 0, g[2], this.T); m.material.uniforms.uG.value.x = Math.min(1, 0.4 + a); }
    this.uGround.value.fromArray(this.ground); this.uV.value.set(Math.min(1, k * 1.25) * (k > 0.25 ? 1 : 0) * Math.min(1, Math.max(0, (k - 0.25) * 5)), 0.0024 * Math.pow(k, 1.6) * this.haze, 0.75, 0.16); this.uT.value.set(this.sheet[0], this.sheet[1], this.T * 0.01, f.on ? 55 : 1); this.uWet.value.set(this.spots, this.wash, this.run, this.T);
    const dl = Math.hypot(this.dir.x, this.dir.y) || 1; this.uMed.value.set(this.air, this.airH, this.airBase, 0.85); this.uStr.value.set(this.ribbons, 0.22, 0, 0); this.uStrT.value.set(this.gone, this.dir.x / dl, this.dir.y / dl, 0); this.uMedC.value.fromArray(this.airColor);
  }
  devil(i, d, k) { const a = this.uDv.value[i * 2], b = this.uDv.value[i * 2 + 1]; if (!d) { b.z = 0; return; } a.set(d.p.x, d.p.y - 0.15, d.p.z, d.h); b.set(d.r, d.seed, k, d.t); }
  /** Spots belong to the ground, not to whoever walks over it: the four bodies nearest to the camera are left out. */
  near(B) { const L = this.G.combat?.list || this.G.enemies?.list; let n = 1; const c = this.G.camera.position; if (L?.forEach) L.forEach((d) => { const p = d?.pos; if (n > 3 || !p || d.team === 'prop' || d === this.G.player || d.id === 'player' || d.team === 'player') return; if (Math.hypot(p.x - c.x, p.z - c.z) > 25) return; B[n++].set(p.x, p.y, p.z, Math.max(0.5, (d.radius || 0.5) * 1.3)); }); for (; n < 4; n++) B[n].set(0, -1e4, 0, 0); }

  drawWet(ctx) { const B = W.uBody.value[0], w = B.w; if (w > 0) B.w = this.bodyR; ctx.fs(this.wet, ctx.gbuffer); B.w = w; }
  drawHaze(ctx) { U.tLinDepth.value = ctx.linDepth; ctx.fs(this.veil, ctx.hdrTarget); ctx.swap(); }
  draw(ctx) {
    if (!ctx.outTarget || !ctx.hdrOut) return; U.tLinDepth.value = ctx.linDepth; const r = ctx.renderer, t = ctx.outTarget; ctx.fs(this.sheets, t); r.setRenderTarget(t); const ac = r.autoClear, L = ctx.camera.layers, mask = L.mask; r.autoClear = false; L.enableAll(); r.render(this.scene, ctx.camera); L.mask = mask; r.autoClear = ac; ctx.swapOut();
  }
}

/** Streaks for the far curtains: three independent tiling patterns in r, g, b, drawn once by the script. */
function streakTexture() {
  const w = 256, h = 512, a = new Float32Array(w * h * 4); let s = 99173; const R = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let c = 0; c < 3; c++) for (let n = 0; n < 190; n++) { const x0 = R() * w, y0 = R() * h, L = 26 + R() * 70, wd = 0.55 + R() * 0.55, k = 0.25 + 0.75 * R() * R(); for (let j = 0; j < L; j++) { const y = Math.floor(y0 + j) % h, e = Math.sin(Math.PI * Math.min(1, (j + 1) / L)) * k; for (let i = -3; i <= 3; i++) { const x = ((Math.floor(x0) + i) % w + w) % w, d = (Math.floor(x0) + i + 0.5 - x0) / wd; a[(y * w + x) * 4 + c] += e * Math.exp(-d * d); } } }
  const b = new Uint8Array(w * h * 4); for (let i = 0; i < b.length; i++) b[i] = Math.min(255, a[i] * 255); const t = new THREE.DataTexture(b, w, h, THREE.RGBAFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; t.name = 'rain-streaks'; return t;
}
