// Water. Stage 'water': the G-buffer is complete, nothing is lit by reflections yet. Everything here writes the same four targets as the stone around it (flag 3), so ray traced and
// screen-space reflections, fog, exposure and TAA treat a pool like any other smooth surface. The bodies themselves (geometry, levels, floating things) live in world/water.js = this.water = G.water.
//
// One frame:
//   waves      256^2 tile of slopes, 32 real waves with their real speeds (dispersion), mip-mapped with second moments: far water turns rough instead of glittering
//   ripples    wave equation in a window over the nearest body: 512^2 at 120 steps a second when q.particles >= 0.9, else 256^2 at 60; fed by feet, drips, falling bosses (water.ripple(...))
//   caustics   256^2: a sheet of light bent by the wave tile and added up where it lands, folds included
//   decals     a box around each still body, multiplied onto the G-buffer: wet band above the line, light lost with depth, caustics on the floor, light thrown back up onto the walls
//   copyScene  then the surfaces: refraction, Beer-Lambert, silt, foam, glints of sun, moon and the nearest lamps
//   later      'water-under' (stage transparent): murk while the eye is below the line
// Reads per water pixel on 'high': still water 2 wave + 1 ripple + 3 scene + up to 3 foam, streams 4 wave and up to 11 foam, both plus the sun's shadow taps and a 24 lamp loop without reads. q.water 1 (low, and the phone path):
// no ripple window, no caustics, one shadow tap, 8 lamps instead of 24, reflections from whatever the pipeline has (the sky cube at worst).
import * as THREE from 'three';
import { fsMaterial } from '../fullscreen.js';
import { FRAME_GLSL, COMMON, NOISE, BRDF, ENV, SHADOW } from '../glsl/common.js';
import Water, { NWAVE, waveTable } from '../../world/water.js';

const TILE = 4, LAMPS = 24, V4 = () => new THREE.Vector4(), LAYER_WATER = 2;

/** Everything a shader needs to know the surface: shared by the surfaces and the decals. */
const WAVES = /* glsl */`
uniform sampler2D tWave, tRip, tFoam; uniform vec4 uWin; // ripple window: min x, min z, 1/size, on
uniform vec4 uWave;   // rms slope of the big tile, of the small one, rain, chop from the ripple window
const mat2 WR = mat2(0.7986, 0.6018, -0.6018, 0.7986);
/** xy slope, z variance of what the pixel is too coarse to see */
vec3 waveSlope(vec2 p, float ka, float kb) {
  vec4 a = texture(tWave, p * ${(1 / TILE).toFixed(4)}), b = texture(tWave, (WR * p) * ${(2.63 / TILE).toFixed(4)} + 0.37);
  return vec3(a.xy * ka + (b.xy * WR) * kb, max(a.z - dot(a.xy, a.xy), 0.0) * ka * ka + max(b.z - dot(b.xy, b.xy), 0.0) * kb * kb);
}
float winMask(vec2 w) { vec2 m = smoothstep(vec2(0.5), vec2(0.47), abs(w - 0.5)); return m.x * m.y * uWin.w; }
float rh12(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
vec2 rainRings(vec2 p, float t) {
  vec2 o = vec2(0.0);
  for (int k = 0; k < 3; k++) { p = p * 1.31 + 7.7; vec2 i = floor(p), f = fract(p) - 0.5; float h = rh12(i + float(k) * 19.0), tt = fract(t * (0.8 + 0.5 * h) + h * 7.0);
    if (fract(h * 57.0 + floor(t * (0.8 + 0.5 * h) + h * 7.0) * 0.618) > uRainRipple) continue;
    vec2 c = f - (vec2(fract(h * 91.7), fract(h * 47.3)) - 0.5) * 0.5; float r = length(c), d = (r - tt * 0.5) * 26.0; o += c / max(r, 1e-3) * sin(d) * exp(-d * d * 0.18) * (1.0 - tt) * (1.0 - tt); }
  return o;
}
`;

const VERT = /* glsl */`
precision highp float; precision highp int; precision highp sampler2D;
${FRAME_GLSL}
in vec3 position; in vec3 normal;
#ifdef FLOW
in vec4 aFlow; in vec4 aSide; out vec4 vFlow; out vec4 vSide;
#endif
uniform vec4 uBody;  // level, level last frame, depth, F0
uniform vec4 uWin; uniform sampler2D tRip, tFoam; uniform float uFlowV;
out vec3 vP; out vec3 vN; out vec3 vCur; out vec3 vPrev; out float vZ;
void main() {
  vec3 P = position, Q; 
  #ifdef FLOW
  vFlow = aFlow; vSide = aSide; if (aFlow.w > 0.05) { vec2 q = vec2(aFlow.x, aFlow.y - uTime * uFlowV); float b = textureLod(tFoam, vec2(q.x * 0.06, q.y * 0.05), 3.0).b + textureLod(tFoam, vec2(q.x * 0.17, q.y * 0.11), 3.0).b - 1.0; P += normal * b * 0.34 * smoothstep(0.1, 0.9, aFlow.w); } Q = P;
  #else
  P.y += uBody.x; Q = vec3(P.x, position.y + uBody.y, P.z);
  #ifdef RIPPLES
  { vec2 w = (P.xz - uWin.xy) * uWin.z; vec2 m = step(abs(w - 0.5), vec2(0.495)); float h = textureLod(tRip, w, 0.0).w * m.x * m.y * uWin.w; P.y += h; Q.y += h; }
  #endif
  #endif
  vP = P; vN = normal; vec4 v = uView * vec4(P, 1.0), c = uViewProj * vec4(P, 1.0), p = uPrevViewProj * vec4(Q, 1.0); vZ = -v.z; vCur = c.xyw; vPrev = p.xyw;
  #ifdef FLOW
  { float d = length(v.xyz); v.xyz *= 1.0 - min(0.013 * max(d - 25.0, 0.0), 2.6) / max(d, 1.0); } // same pixel, nearer depth: far terrain is drawn coarser than the bed the water was fitted to
  #endif
  gl_Position = uProjJ * v;
}`;

const HEAD = `precision highp float; precision highp int; precision highp sampler2D;\n`;
const SURF = /* glsl */`
${FRAME_GLSL}
in vec3 vP; in vec3 vN; in vec3 vCur; in vec3 vPrev; in float vZ;
#ifdef FLOW
in vec4 vFlow; in vec4 vSide;  // across m, along m in travel-time space, speed, steepness | metres to the bank, metres along, -, -
uniform vec4 uFront;            // filled up to (m), whole length, foam, white water
uniform float uFlowV;           // metres per second the texture runs at; vFlow.y is stretched so that it moves with the local speed
#endif
layout(location = 0) out highp vec4 oColor; layout(location = 1) out highp vec4 oNormalRough; layout(location = 2) out highp vec4 oVelocity; layout(location = 3) out highp vec4 oSpecF;
uniform sampler2D tSceneColor; uniform highp sampler2D tSceneDepth; uniform highp sampler2DShadow tShadow; uniform highp sampler2D tShadowBlk; uniform highp sampler2DShadow tHero;
uniform vec4 uBody, uLook;      // uBody.w: F0. uLook: refraction, contact foam, roughness of the calm film, clarity of the ambient term
uniform vec3 uAbsorb, uSilt; uniform vec4 uLampP[${LAMPS}]; uniform vec4 uLampC[${LAMPS}]; uniform int uLampN;
${COMMON}${NOISE}${BRDF}#define VJ_NO_ENVMAP\n${ENV}${SHADOW}${WAVES}
void main() {
  vec3 V = uCamPos - vP; float dist = length(V); V /= dist; vec2 px = gl_FragCoord.xy, uv = px * uRes.zw; ivec2 ip = ivec2(px);
  vec3 Ng = vec3(0.0, 1.0, 0.0), N; float foam = 0.0, steep = 0.0, cover = 1.0, relief = 1.0; vec3 s;
  #ifdef FLOW
  Ng = normalize(vN); steep = vFlow.w;
  float wob = (texture(tFoam, vSide.yx * 0.021).b - 0.5) * 7.0 + (texture(tFoam, vSide.yx * 0.13).b - 0.5) * 1.6, tip = uFront.x - vSide.y + wob; if (tip < 0.0 && uFront.x < uFront.y) discard;
  float sp = vFlow.z, adv = uTime * uFlowV; vec2 q = vec2(vFlow.x, vFlow.y - adv); vec3 B = normalize(cross(vec3(0.0, 1.0, 0.0) + Ng * 1e-3, vec3(vSide.z, 0.0, vSide.w))), T = cross(B, Ng);
  float ka = uWave.x * (0.55 + 0.25 * min(sp, 6.0)), kb = uWave.y * (0.55 + 0.28 * min(sp, 6.0)); s = waveSlope(vec2(q.x, q.y * 0.6), ka, kb); vec3 st = waveSlope(vP.xz * 0.6, uWave.x * 0.6, 0.0); // what the flow carries, and what stands still over stones
  N = Ng - B * s.x - T * s.y * 0.55; N.xz -= st.xy; s.z += st.z;
  #else
  s = waveSlope(vP.xz, uWave.x, uWave.y); N = vec3(-s.x, 1.0, -s.y);
  #endif
  #ifdef RIPPLES
  if (steep < 0.5) { vec2 w = (vP.xz - uWin.xy) * uWin.z; float m = winMask(w); if (m > 0.0) { vec4 r = texture(tRip, w); N.xz -= r.xy * m * uWave.w; s.z += dot(fwidth(r.xy), fwidth(r.xy)) * 0.08 * m; } }
  #endif
  if (uRainRipple > 0.001 && dist < 60.0 && steep < 0.5) { float k = uWave.z * saturate(1.0 - dist / 60.0); N.xz += rainRings(vP.xz * 4.0, uTime) * k; s.z += 0.004 * uRainRipple * (1.0 - k); }
  bool under = dot(Ng, V) < 0.0; N = normalize(N); 
  #ifdef FLOW
  if (steep > 0.3) under = false; if (dot(Ng, V) < 0.0 && steep > 0.3) N = -N;
  #endif
  if (under) N = -N; float nv0 = dot(N, V); if (nv0 < 0.03) N = normalize(N + V * (0.03 - nv0)); float NoV = max(dot(N, V), 0.02);
  float a2 = uLook.z * uLook.z * uLook.z * uLook.z + s.z * 1.1, rough = clamp(sqrt(sqrt(a2)), 0.02, 0.62);

  // ---- what lies behind it
  float z0 = texelFetch(tSceneDepth, ip, 0).r, kray = dist / vZ, thick = max(z0 - vZ, 0.0) * kray, dpt = thick * max(abs(V.y), 0.06);
  vec3 nv = mat3(uView) * (N - (under ? -Ng : Ng)); vec2 off = nv.xy * vec2(uProj[0][0], uProj[1][1]) * 0.5 * uLook.x * min(thick, 3.0) / max(vZ, 0.2); off = clamp(off, vec2(-0.12), vec2(0.12));
  vec2 uv2 = clamp(uv + off, uRes.zw, 1.0 - uRes.zw); float z2 = texelFetch(tSceneDepth, ivec2(uv2 * uRes.xy), 0).r; if (z2 < vZ + 0.01) { uv2 = uv; z2 = z0; }
  vec4 bg = textureLod(tSceneColor, uv2, 0.0); float path = max(z2 - vZ, 0.0) * kray; if (z2 > uClip.y * 0.98) { bg = under ? bg : vec4(0.0); path = max(path, 40.0); }
  vec3 trans = exp(-uAbsorb * path); if (under) trans = vec3(1.0); float veil = 1.0 - exp(-dot(uAbsorb, vec3(0.5)) * path); if (under) veil = 0.0;

  // ---- light
  vec3 L = uSunDir; float ndl = max(dot(Ng, L), 0.0), sh = 0.0;
  #ifdef CHEAP
  if (ndl > 0.0) sh = sunShadowFast(vP);
  #else
  if (ndl > 0.0) sh = sunShadow(vP, Ng, ign(px));
  #endif
  vec3 sunE = uSunColor * sh, amb = envDiffuse(Ng), F0 = vec3(uBody.w), spec = vec3(0.0), lampE = vec3(0.0); float al = max(rough * rough, 0.0009);
  { float a = min(al + 0.011, 1.0), nl = max(dot(N, L), 0.0); if (nl > 0.0 && sh > 0.0 && !under) { vec3 H = normalize(V + L); spec += F_schlick(F0, saturate(dot(V, H))) * (D_ggx(a, saturate(dot(N, H))) * V_smith(a, NoV, nl) * nl) * sunE; } }
  for (int i = 0; i < uLampN; i++) {
    vec3 d = uLampP[i].xyz - vP; float d2 = dot(d, d), w = uLampP[i].w, x = d2 / (w * w); if (x >= 1.0) continue; float di = sqrt(d2); vec3 l = d / di; float f = 1.0 - x * x; vec3 E = uLampC[i].rgb * (f * f / max(d2, 0.01)); lampE += E * max(dot(Ng, l), 0.0);
    float nl = dot(N, l); if (nl <= 0.0 || under) continue; vec3 H = normalize(V + l); float a = min(al + uLampC[i].w / di, 1.0); spec += F_schlick(F0, saturate(dot(V, H))) * (D_ggx(a, saturate(dot(N, H))) * V_smith(a, NoV, nl) * nl) * E; }
  spec = min(spec, vec3(400.0));
  vec3 dirE = sunE * ndl + lampE, scat = uSilt * 0.31830989 * veil; vec3 sA = scat * amb * uLook.w, sD = scat * dirE;

  // ---- foam
  float film = smoothstep(0.0, 0.03, dpt);
  #ifdef FLOW
  { // amount wanted, then a lacy height cut at that amount: against stones and banks, in streaks the current draws out, everywhere once it runs fast
    float run = smoothstep(0.3, 2.2, sp), hug = exp(-max(vSide.x, 0.0) * 1.5) * 0.42 + exp(-dpt * 3.2) * 0.62, rush = smoothstep(2.4, 8.0, sp) * 0.5, lane = texture(tFoam, vec2(q.x * 0.045, q.y * 0.012)).b; lane = smoothstep(0.55, 0.95, lane) * 0.5;
    foam = (hug + lane) * run * uFront.z + rush * uFront.z + smoothstep(0.14, 0.72, steep) * uFront.w; if (uFront.x < uFront.y) foam += smoothstep(7.0, 0.0, tip) * 0.9; foam = saturate(foam);
    vec2 fq = vec2(q.x, q.y * mix(0.7, 0.35, steep)); fq += (texture(tFoam, fq * 0.07).b - 0.5) * 0.8; float f1 = texture(tFoam, fq * 0.27).r, f2 = texture(tFoam, fq * vec2(0.71, 0.53) + 0.31).r, fv = saturate((f1 * 0.6 + f2 * 0.45) * 1.35), c = smoothstep(0.98 - foam, 1.3 - foam * 0.5, fv) * (0.3 + 0.7 * smoothstep(0.0, 0.7, foam)) * smoothstep(0.0, 0.12, foam);
    if (steep > 0.05) { // a fall: glass at the lip, strands, then torn white
      vec2 w = vec2(q.x + (texture(tFoam, vec2(q.x * 0.09, q.y * 0.06)).b - 0.5) * 0.7, q.y); float g1 = texture(tFoam, vec2(w.x * 0.29, w.y * 0.13)).g, g2 = texture(tFoam, vec2(w.x * 0.47 + 0.4, w.y * 0.21 + 0.2)).g, torn = texture(tFoam, vec2(w.x * 0.33, w.y * 0.16)).r, body = g1 * 0.45 + g2 * 0.35 + torn * 0.42;
      float side = smoothstep(0.0, 0.45, vSide.x + (g1 - 0.5) * 0.35), k = smoothstep(0.2, 0.9, steep); cover = smoothstep(0.10, 0.62, body + 0.26 - (1.0 - side) * 0.7 - 0.16 * k); cover = mix(1.0, cover, smoothstep(0.05, 0.5, steep)); if (cover < 0.06 + 0.72 * ign(px)) discard;
      float d = mix(c, smoothstep(0.15, 0.85, body), k); c = mix(c, 0.25 + 0.75 * d, k); N = normalize(N + B * dFdx(body) * 2.5 * sign(dot(dFdx(vP), B)) * k); relief = mix(1.0, 0.52 + 0.62 * smoothstep(0.1, 0.9, body), k); }
    foam = saturate(c); }
  #else
  { float edge = exp(-dpt * 16.0) * uLook.y; if (edge > 0.02) { float fv = texture(tFoam, vP.xz * 0.9).r; foam = smoothstep(1.0 - edge * 0.5, 1.3 - edge * 0.5, fv) * 0.7; } }
  #endif
  vec3 sF = envBRDF(F0, rough, NoV); sF = mix(sF, sqrt(sF), saturate((uBody.w - 0.02) * 26.0)); /* the black pool mirrors a little more than water does */ if (under) { vec3 r = refract(-V, N, 1.333); sF = dot(r, r) < 0.5 ? vec3(0.0) : sF; if (dot(r, r) < 0.5) { bg.rgb = uSilt * 0.31830989 * (amb + dirE) * 0.6; bg.a = 0.5; } }
  sF *= film; spec *= film;
  vec3 thru = bg.rgb * trans * (1.0 - sF); float ab = luma(thru) * bg.a + luma(sA) * (1.0 - sF.g); vec3 col = thru + (sA + sD) * (1.0 - sF) + spec;
  if (foam > 0.0) { float wrapS = mix(saturate(dot(N, L) * 0.6 + 0.4), 0.55 + 0.45 * abs(dot(N, L)), steep); vec3 fc = mix(vec3(0.62, 0.72, 0.74), vec3(0.84, 0.86, 0.86), saturate(relief)) * 0.3183 * relief, fD = (sunE * wrapS + lampE * 0.85) * fc, fA = amb * fc; ab = mix(ab, luma(fA), foam); col = mix(col, fD + fA, foam); sF *= 1.0 - 0.85 * foam; rough = mix(rough, 0.7, foam); }
  oColor = vec4(min(col, vec3(20000.0)), saturate(ab / max(luma(col), 1e-6)));
  oNormalRough = vec4(octEncode(normalize(mat3(uView) * N)), rough, 0.0); oVelocity = vec4((vCur.xy / vCur.z - vPrev.xy / vPrev.z) * 0.5, 1.0, 3.0); oSpecF = vec4(sF, 1.0);
}`;

/** Molten stone: a dark skin that splits over the glow, carried along. Flag 4, so nothing shades or reflects on top of it except its own sheen. */
const SLAG = /* glsl */`
${FRAME_GLSL}
in vec3 vP; in vec3 vN; in vec3 vCur; in vec3 vPrev; in float vZ;
#ifdef FLOW
in vec4 vFlow; in vec4 vSide;
#endif
layout(location = 0) out highp vec4 oColor; layout(location = 1) out highp vec4 oNormalRough; layout(location = 2) out highp vec4 oVelocity; layout(location = 3) out highp vec4 oSpecF;
uniform sampler2D tFoam; uniform highp sampler2D tSceneDepth; uniform vec4 uBody, uHeat; // uHeat: gain, crust 0..1, speed, scale
${COMMON}${BRDF}#define VJ_NO_ENVMAP\n${ENV}
/** Glow of a grey body, 0 black, 0.3 dull red, 0.6 orange, 1 white-yellow. Linear rgb */
vec3 glow(float t) { t = clamp(t, 0.0, 1.1); float u = t * t; return vec3(1.0, 0.035 + 0.50 * u * t, 0.001 + 0.20 * u * u * t) * (2.6 * u * t + 1.2 * u * u * u); }
void main() {
  vec3 V = uCamPos - vP; float dist = length(V); V /= dist; float edge = 1.0; vec2 p;
  #ifdef FLOW
  p = vec2(vFlow.x, vFlow.y - uTime * uHeat.z); edge = smoothstep(0.0, 0.5, vSide.x);
  #else
  p = vP.xz + vec2(0.7, 0.3) * uTime * uHeat.z;
  #endif
  p *= uHeat.w; float sl = uTime * 0.012; vec2 w = vec2(texture(tFoam, p * 0.13 + sl).b, texture(tFoam, p * 0.13 + 0.5 - sl).b) - 0.5; vec2 q = p + w * 1.5;
  float big = texture(tFoam, q * 0.16).a, small = texture(tFoam, q * 0.43 + 0.3).a, soft = texture(tFoam, p * 0.085 + 0.1 + sl * 0.7).b, grain = texture(tFoam, q * 0.9).b; // plates, the plates they break into, where it is still open
  float open = smoothstep(0.52, 0.92, soft + (1.0 - uHeat.y) * 0.45), wd = mix(0.07, 0.24, open), c1 = 1.0 - smoothstep(0.0, wd, big + (grain - 0.5) * 0.05), c2 = (1.0 - smoothstep(0.0, wd * 0.7, small + (grain - 0.5) * 0.06)) * (0.25 + 0.75 * open); 
  float crack = max(c1, c2 * 0.85), crust = (1.0 - crack) * mix(1.0, 0.45, open * open), halo = exp(-big * 5.0) * 0.18 + exp(-small * 6.0) * 0.10 * open; 
  float t = max(crack * (0.62 + 0.38 * open), halo * 0.8 + 0.045 + 0.44 * open * open * (0.5 + 0.5 * grain)); t *= (0.93 + 0.07 * sin(uTime * 1.3 + soft * 30.0)) * mix(0.72, 1.0, edge);
  float h = crust * (0.55 + 0.45 * grain) * smoothstep(0.0, 0.3, big); vec3 dx = dFdx(vP), dy = dFdy(vP); float hx = dFdx(h), hy = dFdy(h); vec3 Ng = normalize(vN), g = cross(Ng, dy) * hx + cross(dx, Ng) * hy; float det = dot(dx, cross(dy, Ng)); vec3 N = normalize(Ng - sign(det) * g * 0.07 / max(abs(det), 1e-7));
  float z0 = texelFetch(tSceneDepth, ivec2(gl_FragCoord.xy), 0).r, contact = exp(-max(z0 - vZ, 0.0) * dist / vZ * 14.0); t *= 1.0 - 0.5 * contact;
  vec3 em = glow(t) * uHeat.x, alb = mix(vec3(0.02), vec3(0.045, 0.036, 0.032), crust) * 0.31830989 * envDiffuse(N); float rough = mix(0.34, 0.82, crust); vec3 sF = envBRDF(vec3(0.045), rough, max(dot(N, V), 0.03));
  oColor = vec4(em + alb, 0.0); oNormalRough = vec4(octEncode(normalize(mat3(uView) * N)), rough, 0.0); oVelocity = vec4((vCur.xy / vCur.z - vPrev.xy / vPrev.z) * 0.5, 1.0, 4.0); oSpecF = vec4(sF, 0.6);
}`;

/** The strip of a river lifted half a metre and widened: what lies within reach below it is bank or bed. */
const WETV = /* glsl */`precision highp float; precision highp int;
${FRAME_GLSL}
in vec3 position; in vec4 aFlow, aSide; in float aLevel; out float vLevel; out vec2 vRun;
void main() { vec3 P = vec3(position.x, aLevel + 0.55, position.z); if (aSide.x < 0.02) P.xz += vec2(-aSide.w, aSide.z) * sign(aFlow.x) * 1.8; vLevel = aLevel; vRun = vec2(aSide.y, aFlow.w); gl_Position = uProjJ * (uView * vec4(P, 1.0)); }`;
/** Box around a still body. Factors for the G-buffer under it: colour, roughness. */
const DECAL = /* glsl */`
${FRAME_GLSL}
layout(location = 0) out highp vec4 oColor; layout(location = 1) out highp vec4 oNormalRough; layout(location = 2) out highp vec4 oVelocity; layout(location = 3) out highp vec4 oSpecF;
uniform highp sampler2D tLinDepth; uniform sampler2D tCaus; uniform highp sampler2DShadow tShadow; uniform highp sampler2D tShadowBlk; uniform highp sampler2DShadow tHero;
uniform vec4 uBody, uRect, uWet; uniform vec3 uAbsorb; // uRect: x0 z0 x1 z1 | uWet: band height, strength, caustics, circle radius (0 = rectangle)
${COMMON}#define VJ_NO_ENVMAP\n${ENV}${SHADOW}${WAVES}
/** 1 inside the outline, soft over a hand's breadth */
#ifdef RIBBON
in float vLevel; in vec2 vRun; uniform vec4 uFront;
float inside(vec2 p, float soft) { return 1.0; }
#else
float inside(vec2 p, float soft) { vec2 c = (uRect.xy + uRect.zw) * 0.5, h = (uRect.zw - uRect.xy) * 0.5, d = abs(p - c) - h; float e = uWet.w > 0.0 ? length(p - c) - uWet.w : max(d.x, d.y); return smoothstep(soft, -soft, e); }
#endif
float caustic(vec2 p, float d) {
  float lod = abs(log2(max(d, 0.05) / 1.1)) * 0.8, c = textureLod(tCaus, p * ${(1 / TILE).toFixed(4)}, lod).r * 0.55 + textureLod(tCaus, (WR * p) * ${(1.63 / TILE).toFixed(4)} + 0.4, lod).r * 0.45;
  #ifdef RIPPLES
  vec2 w = (p - uWin.xy) * uWin.z; float m = winMask(w); if (m > 0.0) c *= mix(1.0, 1.0 / clamp(1.0 + texture(tRip, w).z * min(d, 2.5) * 0.22, 0.28, 4.0), m);
  #endif
  return c;
}
/** Facet under the pixel from the nearer neighbour on each axis: no halo along silhouettes */
vec3 at(ivec2 i) { return viewRay((vec2(i) + 0.5) * uRes.zw) * texelFetch(tLinDepth, i, 0).r; }
vec3 facet(ivec2 i, vec3 p) { vec3 a = at(i + ivec2(1, 0)) - p, b = p - at(i - ivec2(1, 0)), c = at(i + ivec2(0, 1)) - p, d = p - at(i - ivec2(0, 1)); return normalize(cross(dot(a, a) < dot(b, b) ? a : b, dot(c, c) < dot(d, d) ? c : d)); }
void main() {
  ivec2 ip = ivec2(gl_FragCoord.xy); float z = texelFetch(tLinDepth, ip, 0).r; oVelocity = oSpecF = oNormalRough = oColor = vec4(1.0); if (z > uClip.y * 0.9) discard;
  vec3 ray = viewRay(gl_FragCoord.xy * uRes.zw), P = uCamPos + ray * z;
  #ifdef RIBBON
  float lv = vLevel; if (vRun.x > uFront.x - 2.0 || vRun.y > 0.5) discard;
  #else
  float lv = uBody.x;
  #endif
  float y = P.y - lv; if (inside(P.xz, 0.01) < 0.5 && y < -0.02) discard; if (y < -uBody.z - 3.0 || y > uWet.x * 2.0 + 7.0) discard;
  vec3 Ng = facet(ip, ray * z); if (dot(Ng, ray) > 0.0) Ng = -Ng; 
  // wet band: dark and smooth up to where the water last lapped, ragged by the grain of the stone
  float near = inside(P.xz, 1.6), nz = texture(tFoam, vec2(P.x + P.z, P.y) * 0.17).b, top = uWet.x * (0.35 + 1.3 * nz), wet = y > 0.0 ? smoothstep(top, top * 0.45, y) * near * uWet.y : uWet.y, k = mix(1.0, 0.52, wet), kr = mix(1.0, 0.38, wet * (1.0 - 0.35 * nz)); vec3 K = vec3(k);
  #ifdef CAUSTICS
  vec3 E0 = envDiffuse(Ng) * 0.6 + 1e-5, add = vec3(0.0), sub = vec3(0.0); float sl = max(uSunDir.y, 0.02), ndl = max(dot(Ng, uSunDir), 0.0), sh = ndl > 0.0 ? sunShadowFast(P + Ng * 0.03) : 0.0; vec3 Es = uSunColor * ndl * sh; E0 += Es;
  int np = min(int(uLightN.x), 16);
  if (y < 0.0) { // below the line: the sun, bent, arrives in folds and loses its red on the way down
    float d = -y; vec3 R = refract(-uSunDir, vec3(0.0, 1.0, 0.0), 0.75); vec2 q = P.xz - R.xz / R.y * d; float c = mix(1.0, caustic(q, d), uWet.z * smoothstep(0.0, 0.25, d)); sub = Es * (1.0 - exp(-uAbsorb * d * 1.2) * c);
    for (int i = 0; i < np; i++) { vec3 l = uPointPos[i].xyz - P; float d2 = dot(l, l), w = uPointPos[i].w, x = d2 / (w * w); if (x >= 1.0) continue; l *= inversesqrt(d2); float f = 1.0 - x * x; vec3 E = uPointCol[i].rgb * (f * f / max(d2, uPointCol[i].w)) * max(dot(Ng, l), 0.0); E0 += E;
      vec2 ql = P.xz + l.xz / max(l.y, 0.25) * d * 0.7; sub += E * (1.0 - exp(-uAbsorb * d * 1.2) * mix(1.0, caustic(ql, d), uWet.z * 0.7)); }
    sub += envDiffuse(Ng) * 0.6 * (1.0 - exp(-uAbsorb * d)); K *= max(1.0 - sub / E0, vec3(0.0));
  }
  #ifndef RIBBON
  else { // above it: the surface is a mirror with a grain. Sun and lamps come back up from their images below
    vec2 q = P.xz + uSunDir.xz / sl * y; float in0 = inside(q, 0.15), n0 = dot(Ng, vec3(uSunDir.x, -uSunDir.y, uSunDir.z)); float path = y / sl;
    if (in0 > 0.0 && n0 > 0.0 && path < 14.0) { float F = 0.02 + 0.98 * pow(1.0 - sl, 5.0), s2 = sunShadowFast(vec3(q.x, lv + 0.05, q.y)); add += uSunColor * (F * 1.6 * n0 * in0 * s2 * smoothstep(14.0, 4.0, path)) * mix(1.0, caustic(q, path * 0.6), uWet.z); }
    for (int i = 0; i < np; i++) { vec3 l = uPointPos[i].xyz - P; float d2 = dot(l, l), w = uPointPos[i].w, x = d2 / (w * w); if (x < 1.0) { float f = 1.0 - x * x; E0 += uPointCol[i].rgb * (f * f / max(d2, uPointCol[i].w)) * max(dot(Ng, l * inversesqrt(d2)), 0.0); }
      float hl = uPointPos[i].y - lv; if (hl < 0.0) continue; l.y = -hl - y; d2 = dot(l, l); x = d2 / (w * w); if (x >= 1.0) continue; l *= inversesqrt(d2); float n1 = dot(Ng, l); if (n1 <= 0.0) continue; vec2 ql = P.xz + l.xz / -l.y * y; float in1 = inside(ql, 0.1); if (in1 <= 0.0) continue;
      float f = 1.0 - x * x, F = 0.02 + 0.98 * pow(1.0 + l.y, 5.0); add += uPointCol[i].rgb * (f * f / d2 * F * 1.6 * n1 * in1) * mix(1.0, caustic(ql, y * 0.8), uWet.z); }
    K *= 1.0 + min(add / E0, vec3(6.0)); }
  #endif
  #else
  if (y < 0.0) K *= exp(uAbsorb * y * 1.1);
  #endif
  oColor = vec4(K, 1.0); oNormalRough = vec4(1.0, 1.0, kr, 1.0);
}`;

export default class WaterPass {
  static id = 'water'; static stage = 'water'; static order = 0;
  constructor(p, G) {
    this.p = p; this.G = G; const u = (v) => ({ value: v }); this.water = new Water(G, this); G.water = this.water;
    this.scene = new THREE.Scene(); this.scene.matrixWorldAutoUpdate = false; this.cam = new THREE.PerspectiveCamera(); this.cam.matrixAutoUpdate = this.cam.matrixWorldAutoUpdate = false; this.decals = new THREE.Scene(); this.decals.matrixWorldAutoUpdate = false;
    const px = new THREE.DataTexture(new Float32Array([0, 0, 0, 0]), 1, 1, THREE.RGBAFormat, THREE.FloatType); px.needsUpdate = true; this.px = px;
    this.S = { tWave: u(px), tRip: u(px), tFoam: u(px), tCaus: u(px), uWin: u(V4()), tSceneColor: u(null), tSceneDepth: u(null), tLinDepth: u(null), tShadow: u(null), tShadowBlk: u(null), tHero: u(null),
      uLampP: u(Array.from({ length: LAMPS }, V4)), uLampC: u(Array.from({ length: LAMPS }, V4)), uLampN: u(0) };
    this.waves = waveTable(); this.uW = u(this.waves.map(() => V4())); this.mats = new Map(); this.sim = { on: false, acc: 0, cur: 0, x: 0, z: 0, size: 16, body: null, calm: 0 }; this.hits = []; this.uHit = u(Array.from({ length: 12 }, V4)); this.foamDone = false; this.box = new THREE.BoxGeometry(1, 1, 1);
    p.addPass(WaterUnder); this.stats = { bodies: 0, drawn: 0, steps: 0 };
  }
  enabled(q) { return q.water > 0 && !this.G.params.has('nowater'); }
  quality() { for (const b of this.water.bodies) if (b.mesh) b.mesh.material = this.material(b); this.sim.on = false; }
  restored() { this.foamDone = false; this.sim.on = false; }
  get cheap() { return this.p.q.water < 2; }

  // ---- targets and small materials, made when the first body shows up
  build() {
    if (this.rt) return; const p = this.p, R = THREE.RepeatWrapping, rt = this.rt = { wave: p.createRT('waterWave', { size: [256, 256], mips: 'auto', wrap: R }), foam: p.createRT('waterFoam', { size: [512, 512], mips: 'auto', wrap: R, type: THREE.UnsignedByteType }) };
    rt.wave.texture.anisotropy = rt.foam.texture.anisotropy = 8; this.S.tWave.value = rt.wave.texture; this.S.tFoam.value = rt.foam.texture;
    this.mWave = fsMaterial({ name: 'water-waves', uniforms: { uW: this.uW }, frag: /* glsl */`uniform vec4 uW[${NWAVE}];
void main() { vec2 p = vUv * 6.283185307; vec2 s = vec2(0.0); float h = 0.0; for (int i = 0; i < ${NWAVE}; i++) { vec4 w = uW[i]; float a = dot(w.xy, p) - w.z, c = cos(a) * w.w; s += normalize(w.xy) * c; h += sin(a) * w.w / length(w.xy); } fragColor = vec4(s, dot(s, s), h); }` });
    this.mFoam = fsMaterial({ name: 'water-foam', frag: /* glsl */`
// r lacy foam, as a height to be cut by the amount wanted; g strands for falling water, drawn out along v; b soft noise, uniform-ish; a distance to the nearest crack. All tile.
vec2 h22(vec2 p, float n) { p = mod(p, n); vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973) + n * 0.0137); q += dot(q, q.yzx + 33.33); return fract((q.xx + q.yz) * q.zy); }
vec2 wor(vec2 p, float n) { vec2 i = floor(p), f = fract(p); float a = 9.0, b = 9.0; for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 g = vec2(x, y), o = h22(i + g, n) * 0.9 + 0.05, r = g + o - f; float d = dot(r, r); if (d < a) { b = a; a = d; } else b = min(b, d); } return sqrt(vec2(a, b)); }
float vn(vec2 p, vec2 n) { vec2 i = floor(p), f = fract(p); f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0); vec2 e = vec2(1.0, 0.0); float a = h22(mod(i, n), 977.0).x, b = h22(mod(i + e, n), 977.0).x, c = h22(mod(i + e.yx, n), 977.0).x, d = h22(mod(i + 1.0, n), 977.0).x; return mix(mix(a, b, f.x), mix(c, d, f.x), f.y); }
float fb(vec2 p, float n) { float s = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { s += a * vn(p * n, vec2(n)); n *= 2.0; a *= 0.5; } return s / 0.97; }
void main() {
  vec2 u = vUv, w = vec2(fb(u + 0.13, 4.0), fb(u + 0.57, 4.0)) - 0.5; vec2 a = wor((u + w * 0.10) * 7.0, 7.0), b = wor((u + w * 0.06 + 0.3) * 17.0, 17.0), c = wor((u + w * 0.03) * 43.0, 43.0); float n = fb(u, 5.0);
  float lace = (1.0 - smoothstep(0.0, 0.38, a.y - a.x)) * 0.55 + (1.0 - smoothstep(0.0, 0.42, b.y - b.x)) * 0.42 + (1.0 - smoothstep(0.05, 0.55, c.x)) * 0.22; lace *= 0.45 + 0.95 * smoothstep(0.25, 0.75, n);
  float st = vn(u * vec2(24.0, 3.0), vec2(24.0, 3.0)) * 0.42 + vn(u * vec2(61.0, 5.0) + w.x * 1.5, vec2(61.0, 5.0)) * 0.33 + vn(u * vec2(131.0, 11.0), vec2(131.0, 11.0)) * 0.25;
  vec2 k = wor((u + w * 0.16) * 5.0, 5.0); fragColor = vec4(saturate(lace), smoothstep(0.18, 0.82, st), smoothstep(0.22, 0.78, n), saturate((k.y - k.x) * 1.3)); }` });
  }
  buildSim() {
    const SIMN = this.p.q.particles >= 0.9 ? 512 : 256; if (this.rt.rip && this.N === SIMN) return; this.N = SIMN; this.sim.on = false; const p = this.p, sz = [SIMN, SIMN], rt = this.rt; for (const k of ['waterSimA', 'waterSimB', 'waterRip']) p.releaseRT(k); for (const m of [this.mStep, this.mSlope]) m?.dispose(); rt.a = p.createRT('waterSimA', { size: sz, format: THREE.RGFormat }); rt.b = p.createRT('waterSimB', { size: sz, format: THREE.RGFormat }); rt.rip = p.createRT('waterRip', { size: sz });
    this.uSim = { tSim: { value: null }, uShift: { value: new THREE.Vector4() }, uEdge: { value: V4() }, uK: { value: V4() }, uHit: this.uHit, uHitN: { value: 0 }, uWin2: { value: V4() } };
    const head = `uniform sampler2D tSim; uniform vec4 uShift, uEdge, uK, uWin2, uHit[12]; uniform int uHitN; // uEdge: shore in window uv, uK: (c dt/dx)^2, damping, open water, dx\nvec2 at(vec2 u) { return textureLod(tSim, clamp(u, uEdge.xy, uEdge.zw), 0.0).rg; }\n`;
    this.mStep = fsMaterial({ name: 'water-step', uniforms: this.uSim, frag: head + /* glsl */`
void main() {
  vec2 u = vUv + uShift.xy, e = vec2(1.0 / ${SIMN}.0, 0.0); vec2 c = at(u); if (any(greaterThan(abs(u - 0.5), vec2(0.5)))) c = vec2(0.0); // c.x now, c.y one step ago
  float n = (at(u + e).x + at(u - e).x + at(u + e.yx).x + at(u - e.yx).x) * 0.1666667 + (at(u + e.xx).x + at(u - e.xx).x + at(u + vec2(e.x, -e.x)).x + at(u + vec2(-e.x, e.x)).x) * 0.0833333;
  float h = c.x + (c.x - c.y) * uK.y + (n - c.x) * uK.x; h *= 0.9994 - 0.06 * min(h * h, 1.0); h = mix(h, n, 0.006); // the last term eats the shortest waves first, like water does
  vec2 m = min(vUv, 1.0 - vUv); h *= mix(1.0, smoothstep(0.0, 0.08, min(m.x, m.y)), uK.z); vec2 P = uWin2.xy + vUv * uWin2.z;
  for (int i = 0; i < uHitN; i++) { vec2 d = P - uHit[i].xy; float q = dot(d, d) / (uHit[i].z * uHit[i].z); if (q < 7.0) h -= uHit[i].w * (1.0 - q) * exp(-q); }
  fragColor = vec4(clamp(h, -1.5, 1.5), c.x, 0.0, 1.0); }` });
    this.mSlope = fsMaterial({ name: 'water-slope', uniforms: this.uSim, frag: head + /* glsl */`
float H(vec2 o) { vec2 h = at(vUv + o * (1.0 / ${SIMN}.0)); return mix(h.y, h.x, uShift.z); }
void main() { float a = H(vec2(-1, -1)), b = H(vec2(0, -1)), c = H(vec2(1, -1)), d = H(vec2(-1, 0)), m = H(vec2(0.0)), f = H(vec2(1, 0)), g = H(vec2(-1, 1)), h = H(vec2(0, 1)), i = H(vec2(1, 1));
  vec2 s = vec2(c + 2.0 * f + i - a - 2.0 * d - g, g + 2.0 * h + i - a - 2.0 * b - c) / (8.0 * uK.w); float l = (a + c + g + i + 2.0 * (b + d + f + h) - 12.0 * m) / (4.0 * uK.w * uK.w); fragColor = vec4(s, l, m * 0.5 + (b + d + f + h) * 0.125); }` });
  }
  buildCaustics() {
    if (this.rt.caus) return; const N = 128, rt = this.p.createRT('waterCaus', { size: [256, 256], format: THREE.RedFormat, mips: 'auto', wrap: THREE.RepeatWrapping }); this.rt.caus = rt; this.S.tCaus.value = rt.texture; const g = new THREE.PlaneGeometry(1.3, 1.3, N, N);
    const m = new THREE.RawShaderMaterial({ name: 'water-caustics', glslVersion: THREE.GLSL3, uniforms: { tWave: this.S.tWave }, depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, side: THREE.DoubleSide,
      vertexShader: `precision highp float; uniform highp sampler2D tWave; in vec3 position; out vec2 vO; void main() { vec2 p = position.xy + 0.5; vO = p; p -= textureLod(tWave, p, 0.0).xy * 0.021; gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }`,
      fragmentShader: `precision highp float; in vec2 vO; out highp vec4 o; void main() { vec2 a = dFdx(vO) * 256.0, b = dFdy(vO) * 256.0; o = vec4(min(abs(a.x * b.y - a.y * b.x), 9.0), 0.0, 0.0, 1.0); }` });
    m.toneMapped = false; const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; this.causScene = new THREE.Scene(); this.causScene.add(mesh);
  }

  // ---- bodies: world/water.js calls these
  material(b) {
    const flow = !!b.flow, slag = b.kind === 'slag', rip = !this.cheap && !slag, key = (slag ? 'slag' : 'w') + (flow ? 'F' : '') + (rip ? 'R' : '') + (this.cheap ? 'C' : ''); const u = (v) => ({ value: v });
    b.uniforms ||= { uBody: u(V4()), uLook: u(V4()), uWave: u(V4()), uAbsorb: u(new THREE.Vector3()), uSilt: u(new THREE.Vector3()), uRect: u(V4()), uWet: u(V4()), uFront: u(V4()), uHeat: u(V4()), uFlowV: u(1) };
    const defs = (flow ? '#define FLOW\n' : '') + (rip ? '#define RIPPLES\n' : '') + (this.cheap ? '#define CHEAP\n' : ''), m = new THREE.RawShaderMaterial({ name: 'water-' + key, glslVersion: THREE.GLSL3, uniforms: { ...this.S, ...b.uniforms }, vertexShader: defs + VERT, fragmentShader: HEAD + defs + (slag ? SLAG : SURF), side: slag ? THREE.FrontSide : THREE.DoubleSide, blending: THREE.NoBlending }); m.toneMapped = false; b.material?.dispose(); b.material = m; return m;
  }
  attach(b) {
    this.build(); const mesh = new THREE.Mesh(b.geometry, this.material(b)); mesh.name = 'water-' + b.kind; mesh.matrixAutoUpdate = false; mesh.frustumCulled = false; b.mesh = mesh; this.scene.add(mesh); // culled in render() against the body's own sphere
    if (b.still && b.kind !== 'slag') { const d = (b.decal = new THREE.Mesh(this.box, null)); d.frustumCulled = false; d.matrixAutoUpdate = false; this.decals.add(d); }
    if (b.kind === 'river') { const d = (b.decal = new THREE.Mesh(b.geometry, null)); d.frustumCulled = false; d.matrixAutoUpdate = false; this.decals.add(d); }
  }
  detach(b) { for (const o of [b.mesh, b.decal]) if (o) { o.parent?.remove(o); } b.geometry?.dispose(); b.material?.dispose(); b.decalMat?.dispose(); b.mesh = b.decal = null; if (this.sim.body === b) { this.sim.body = null; this.sim.on = false; } }
  decalMaterial(b) {
    const key = this.cheap ? 'c' : 'h', F = b.flow; if (b.decalMat && b.decalKey === key) return b.decalMat; b.decalMat?.dispose(); b.decalKey = key; const defs = (this.cheap ? '' : '#define CAUSTICS\n#define RIPPLES\n') + (F ? '#define RIBBON\n' : '');
    const m = (b.decalMat = new THREE.RawShaderMaterial({ name: 'water-decal', glslVersion: THREE.GLSL3, uniforms: { ...this.S, ...b.uniforms }, vertexShader: F ? WETV : `precision highp float; precision highp int;\n${FRAME_GLSL}uniform vec4 uBox[2]; in vec3 position; void main() { gl_Position = uProjJ * (uView * vec4(mix(uBox[0].xyz, uBox[1].xyz, position + 0.5), 1.0)); }`, fragmentShader: HEAD + defs + DECAL,
      side: F ? THREE.DoubleSide : THREE.BackSide, depthTest: true, depthWrite: false, depthFunc: F ? THREE.LessDepth : THREE.GreaterDepth, transparent: false, blending: THREE.CustomBlending, blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcColorFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.SrcAlphaFactor }));
    m.toneMapped = false; m.uniforms.uBox = { value: [V4(), V4()] }; return m;
  }
  /** Push the surface at a world position: strength in metres (a step 0.02, a falling giant 0.5), radius in metres. */
  hit(x, z, radius, strength) { if (this.hits.length < 64) this.hits.push(x, z, radius, strength); }

  // ---- per frame
  lamps(b) {
    const P = this.S.uLampP.value, C = this.S.uLampC.value, max = this.cheap ? 8 : LAMPS, c = this.p.camPos, L = (this._L ||= []); let n = 0; const add = (A, o, q, least, own) => { /* position and reach at o, colour at q; numbers stay in typed arrays, so nothing is allocated per lamp */ const x = A[o], y = A[o + 1], z = A[o + 2], X = x - c.x, Y = y - c.y, Z = z - c.z, lum = Math.max(A[q], A[q + 1], A[q + 2]); if (!(lum > 0)) return; const k = L[n] || (L[n] = new Float64Array(9)); k[0] = x; k[1] = y; k[2] = z; k[3] = Math.max(least, A[o + 3]); k[4] = A[q]; k[5] = A[q + 1]; k[6] = A[q + 2]; k[7] = own ? Math.min(0.3, Math.sqrt(A[q + 3])) * 0.4 : 0.02; k[8] = lum / (4 + X * X + Y * Y + Z * Z); n++; };
    const G = this.G, glow = G.world?.lights?.glow; if (glow?.n) for (let i = 0, D = glow.data; i < glow.n; i++) add(D, i * 8, i * 8 + 4, 12, false);
    const g0 = n, U = this.p.ubo, D = U.data, op = U.at.uPointPos, oc = U.at.uPointCol, np = Math.min(16, D[U.at.uLightN]); // then the real ones no flame stands for: astras, the vajra, a fire without a glow
    for (let j = 0; j < np; j++) { const o = op + j * 4, q = oc + j * 4, x = D[o], y = D[o + 1], z = D[o + 2]; let dup = false; for (let i = 0; i < g0 && !dup; i++) dup = Math.abs(L[i][0] - x) + Math.abs(L[i][2] - z) < 0.8 && Math.abs(L[i][1] - y) < 1.2; if (!dup) add(D, o, q, -1e9, true); }
    const all = n; n = Math.min(n, max); for (let i = 0; i < n; i++) { let m = i; for (let j = i + 1; j < all; j++) if (L[j][8] > L[m][8]) m = j; const k = L[m]; L[m] = L[i]; L[i] = k; P[i].set(k[0], k[1], k[2], k[3]); C[i].set(k[4], k[5], k[6], k[7]); } this.S.uLampN.value = n;
  }
  simulate(ctx, b, dt) {
    const s = this.sim, rt = this.rt, U = this.uSim, W = this.S.uWin.value; if (!b) { s.on = false; s.body = null; W.w = 0; this.hits.length = 0; return; }
    const sx = b.max[0] - b.min[0], sz = b.max[1] - b.min[1], SIMN = this.N, fits = b.still && Math.max(sx, sz) <= 20, size = fits ? Math.max(8, Math.max(sx, sz) * 1.04) : 16, dx = size / SIMN; let x, z; if (fits) { x = (b.min[0] + b.max[0]) / 2 - size / 2; z = (b.min[1] + b.max[1]) / 2 - size / 2; } else { const f = this.water.focus; x = Math.floor((f.x - size / 2) / dx) * dx; z = Math.floor((f.z - size / 2) / dx) * dx; }
    if (!s.on || s.body !== b || s.size !== size || Math.abs(x - s.x) + Math.abs(z - s.z) > size) { const r = this.p.renderer; for (const t of [rt.a, rt.b, rt.rip]) { r.setRenderTarget(t); r.setClearColor(0, 0); r.clear(true, false, false); } s.on = true; s.acc = 0; s.calm = 0; s.x = x; s.z = z; }
    s.body = b; s.size = size; W.set(x, z, 1 / size, 1); U.uWin2.value.set(x, z, size, 0); const E = U.uEdge.value, h = 0.5 / SIMN; if (fits) E.set(Math.max(h, (b.min[0] - x) / size + h), Math.max(h, (b.min[1] - z) / size + h), Math.min(1 - h, (b.max[0] - x) / size - h), Math.min(1 - h, (b.max[1] - z) / size - h)); else E.set(h, h, 1 - h, 1 - h);
    const sub = SIMN > 300 ? 2 : 1, step = 1 / (60 * sub), cs = Math.min(0.5, (1.55 * step / dx) ** 2), rain = this.p.env?.state?.rainRipple || 0; U.uK.value.set(cs, Math.pow(b.damp ?? 0.9965, 1 / sub), fits ? 0 : 1, dx); s.acc = Math.min(s.acc + dt, 4 / 60); let n = 0; U.uShift.value.set((x - s.x) / size, (z - s.z) / size, 1, 0); s.x = x; s.z = z;
    while (s.acc >= step && n < 4 * sub) { s.acc -= step; n++; if (rain > 0.02) for (let i = 0, k = rain * 5 / sub + Math.random(); i < (k | 0); i++) this.hits.push(x + Math.random() * size, z + Math.random() * size, 0.05, 0.004 + 0.006 * Math.random()); const H = this.hits, k = Math.min(12, H.length >> 2); for (let i = 0; i < k; i++) this.uHit.value[i].set(H[i * 4], H[i * 4 + 1], Math.max(H[i * 4 + 2], dx * 1.6), H[i * 4 + 3]); H.copyWithin(0, k * 4); H.length -= k * 4; U.uHitN.value = k;
      const src = s.cur ? rt.b : rt.a, dst = s.cur ? rt.a : rt.b; U.tSim.value = src.texture; ctx.fs(this.mStep, dst); s.cur ^= 1; U.uShift.value.x = U.uShift.value.y = 0; }
    U.tSim.value = (s.cur ? rt.b : rt.a).texture; U.uShift.value.z = Math.min(1, s.acc / step); ctx.fs(this.mSlope, rt.rip); this.S.tRip.value = rt.rip.texture; this.stats.steps = n;
  }
  render(ctx) {
    const W = this.water, r = this.p.renderer, S = this.S, t = this.G.time?.t || 0, raw = Math.max(0, t - (this.pt ?? t)), dt = Math.min(0.1, raw); this.pt = t; W.update(raw, t); /* levels, fronts and releases keep the game clock even when frames are long */ if (!W.bodies.length) { this.hits.length = 0; return; } this.build();
    // who is in the picture
    const m = this.p.m, c = this.p.camPos, L = (this.list ||= []); L.length = 0; this._f ||= new THREE.Frustum(); this._f.setFromProjectionMatrix(m.vp); for (const b of W.bodies) { const on = b.mesh && b.visible && this._f.intersectsSphere(b.sphere); if (b.mesh) b.mesh.visible = on; if (b.decal) b.decal.visible = on; if (on) L.push(b); } this.stats.bodies = W.bodies.length; this.stats.drawn = L.length; if (!L.length) { this.simulate(ctx, null, 0); r.setRenderTarget(ctx.gbuffer); return; }
    if (!this.foamDone) { ctx.fs(this.mFoam, this.rt.foam); this.foamDone = true; }
    { const A = this.uW.value, w = this.waves; for (let i = 0; i < NWAVE; i++) A[i].set(w[i].nx, w[i].nz, (w[i].w * t + w[i].p) % (2 * Math.PI), w[i].s); ctx.fs(this.mWave, this.rt.wave); }
    const still = L.some((b) => b.decal); if (!this.cheap) { this.buildSim(); this.simulate(ctx, W.simBody(), dt); if (still) { this.buildCaustics(); r.setRenderTarget(this.rt.caus); r.setClearColor(0, 0); r.clear(true, false, false); r.render(this.causScene, this.cam); } } else { this.hits.length = 0; S.uWin.value.w = 0; }
    S.tShadow.value = ctx.shadow.map; S.tShadowBlk.value = ctx.shadow.blockers; S.tHero.value = ctx.shadow.heroMap; S.tLinDepth.value = ctx.linDepth; this.lamps();
    for (const b of L) this.uniforms(b);
    r.setRenderTarget(ctx.gbuffer); if (still) { for (const b of L) if (b.decal) { b.decal.material = this.decalMaterial(b); if (b.flow) continue; const B = b.decalMat.uniforms.uBox.value, up = (b.wet ?? 0.25) * 2 + (this.cheap ? 0.3 : 6), e = this.cheap ? 0.8 : 7; B[0].set(b.min[0] - e, b.level - b.depth - 0.5, b.min[1] - e, 0); B[1].set(b.max[0] + e, b.level + up, b.max[1] + e, 0); } r.render(this.decals, this.cam); }
    ctx.copyScene(); S.tSceneColor.value = ctx.sceneColor; S.tSceneDepth.value = ctx.sceneDepth; r.setRenderTarget(ctx.gbuffer); r.render(this.scene, this.cam);
  }
  uniforms(b) {
    const U = b.uniforms, a = b.absorb, s = b.silt, k = 1 + b.agitate * 9; U.uBody.value.set(b.level, b.prevLevel, b.depth, b.f0); U.uLook.value.set(b.refract, b.edgeFoam, b.rough, b.still ? 0.8 : 1); U.uWave.value.set(b.wave[0] * k, b.wave[1] * k, 0.3, 1); U.uAbsorb.value.set(a[0], a[1], a[2]); U.uSilt.value.set(s[0], s[1], s[2]);
    U.uRect.value.set(b.min[0], b.min[1], b.max[0], b.max[1]); U.uWet.value.set(b.wet, b.wetK, b.caustics, b.radius || 0); U.uFront.value.set(b.front, b.length, b.foam, b.white); U.uHeat.value.set(b.heat, b.crust, b.speed, b.scale); U.uFlowV.value = b.speed;
  }
  debugState() { return { ...this.stats, sim: this.sim.on ? this.sim.body?.kind : null, lamps: this.S.uLampN.value, levels: this.water.bodies.slice(0, 6).map((b) => b.kind + ' ' + b.level.toFixed(2)) }; }
}

/** Murk and a bright underside while the camera is below a still surface. Costs nothing above it. */
class WaterUnder {
  static id = 'water-under'; static stage = 'transparent'; static order = 950;
  constructor(p, G) { this.p = p; this.G = G; this.U = { uBody: { value: V4() }, uAbsorb: { value: new THREE.Vector3() }, uSilt: { value: new THREE.Vector3() } }; }
  enabled(q) { const W = this.p.get('water')?.water; this.body = null; if (!(q.water > 0) || !W) return false; const c = this.G.camera.position; this.body = W.below(c.x, c.y - 0.12, c.z); return !!this.body; }
  render(ctx) {
    const b = this.body, U = this.U; U.uBody.value.set(this.p.get('water').water.belowY, 0, b.depth, 0); U.uAbsorb.value.fromArray(b.absorb); U.uSilt.value.fromArray(b.silt);
    this.m ||= fsMaterial({ name: 'water-under', uniforms: U, frag: /* glsl */`uniform vec4 uBody; uniform vec3 uAbsorb, uSilt;
void main() { vec4 h = texture(tHdr, vUv); vec3 ray = viewRay(vUv); float l = length(ray), z = linearDepth(texture(tDepth, vUv).r); vec3 d = ray / l, o = uCamPos + ray * uClip.x; float y = o.y - uBody.x;
  float wob = 0.004 * (sin(vUv.x * 31.0 + uTime * 1.7) + sin(vUv.x * 17.0 - uTime * 1.1)), in0 = smoothstep(0.004, -0.004, y + wob); if (in0 <= 0.0) { fragColor = h; return; }
  float s = z * l; if (d.y > 0.0) s = min(s, -min(y, 0.0) / d.y); vec3 T = exp(-uAbsorb * s * 1.2), E = envDiffuse(vec3(0.0, 1.0, 0.0)) + uSunColor * max(uSunDir.y, 0.0), S = uSilt * 0.3183 * E * exp(uAbsorb * min(y, 0.0)) * (1.0 - T) * (0.7 + 0.6 * saturate(d.y));
  float line = exp(-abs(y + wob) * 260.0) * 0.5; fragColor = vec4(mix(h.rgb, h.rgb * T + S, in0) * (1.0 - line), h.a); }` });
    ctx.depthTo(ctx.hdrRT, false); ctx.fs(this.m, ctx.hdrTarget); ctx.swap(); ctx.depthTo(ctx.hdrRT, true); // the depth buffer hangs on the image during this stage
  }
}
