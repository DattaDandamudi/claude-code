// Turns any MeshStandard / MeshPhysical material into a G-buffer material that follows docs/ARCHITECTURE.md ("Render pipeline", "Materials").
//
//   import { patch } from './patch.js';     patch(material, opts) -> the same material
//
// opts (all optional; numbers are strengths, 1 = as designed)
//   surface      'default' | 'skin' | 'hair' | 'eye' | 'cloth' | 'foliage'   (shorthand: skin:true, cloth:true, foliage:true)
//                hair: strands run along V of the UV map, root at v = 0 (glTF); needs tangents. Lit by its own fibre model, never by the mirror passes. skin: the blue channel of the arm map is thickness, 0 thin .. 1 solid
//   kit          COLOR_0 is data: r baked AO, g convex edge wear, b cavity/dirt. Sets vertexColors=false. Safe on geometry without colours.
//   ao, edgeWear, dirt, dirtColor[3]     response to that data (also: ao scales the R channel of the arm map)
//   triplanar    world-space scale in repeats per metre (true = 0.5). Ignores UVs. World space, so not for moving objects.
//   antiTile     true: de-tiles colour, normal and arm by offset blending (2x fetches). For ground and cliffs.
//   macro, macroScale        large-scale tone and roughness drift (default 0.3 at 0.05/m; 0 on skinned surfaces)
//   detail, detailScale      micro normal inside 14 m (default 0.35, repeats per UV unit 3)   detailMap: your own rg normal + b height texture
//   wet, snow, dust, puddles weather response (default 1,1,1,0)   shelter 0..1: 1 = roofed, ignores weather   porosity 0..1 how much it darkens when wet
//   instanceVar  brightness jitter per instance (default 0.06)
//   emissiveScale            also settable later: setParam(material, 'emissiveScale', v)
//   scatter[3], scatterAmount   skin        sheen[3], sheenRoughness   cloth        translucency[3], translucencyAmount   foliage and thin cloth
//   sway {amp, freq, flutter, stiff, height}   wind, moves vertices in colour, shadow and velocity. height: metres from the pivot to the tip, negative when it hangs down
//   specular     scales dielectric F0 (1 = 0.04)       flag  overrides the material flag in the velocity buffer
// Rules: one program serves all uniform-only options; only surface, kit, triplanar, antiTile, sway and transparency make new shader permutations.
// Do not share one material between InstancedMesh, SkinnedMesh and plain meshes: three re-hashes the program at every switch. Clone and patch again instead
// (clone() keeps opts in userData.vj, the pipeline re-patches clones on sight).
import * as THREE from 'three';
import { FRAME_GLSL, COMMON, NOISE, ENV, SHADOW, BRDF, WIND } from '../glsl/common.js';

/** Textures and frame facts shared by every patched material. Filled by the pipeline. */
export const shared = {
  uniforms: { tShadow: { value: null }, tShadowBlk: { value: null }, tHero: { value: null }, tNoise: { value: null }, tDetail: { value: null }, tEnv: { value: null },
    tSkyVis: { value: null }, uSkyMat: { value: new THREE.Matrix4() }, uSkyCfg: { value: new THREE.Vector4(0, 0.05, 0, 0) } }, // what stands under a roof: drawn by volumetric/skyvis.js, read by the wetness and snow below and by the fog
  gl: null, frame: 0, gbuffer: false, _set: true,
};
const LOC_COLOR = 12, LOC_PREV = 13; // fixed attribute slots. Slots 13-15 are never backed by buffers: constant values carry the previous model matrix.

/** Constant attribute values are context state: call after context creation or restore. */
export function initAttribDefaults(gl) { shared.gl = gl; gl.vertexAttrib4f(LOC_COLOR, 1, 0, 0, 1); for (let i = 0; i < 3; i++) gl.vertexAttrib4f(LOC_PREV + i, 0, 0, 0, 0); shared._set = false; }

// ------------------------------------------------------------------------------------------------ velocity bookkeeping
function track(renderer, scene, camera, geometry, object) {
  const S = shared, gl = S.gl; if (!S.gbuffer || !gl) return;
  let v = object.__vj; if (!v) v = object.__vj = { f: -9, cur: new Float64Array(16), prev: new Float64Array(16), moved: false };
  if (v.f !== S.frame) {
    const e = object.matrixWorld.elements, c = v.cur; let same = true; for (let i = 0; i < 15; i++) if (e[i] !== c[i]) { same = false; break; }
    v.moved = false;
    if (!same) { if (v.f === S.frame - 1) { v.prev.set(c); v.moved = !(object.isSkinnedMesh && object.bindMode !== 'detached'); } c.set(e); }
    v.f = S.frame;
  }
  if (v.moved) { const p = v.prev; gl.vertexAttrib4f(LOC_PREV, p[0], p[4], p[8], p[12]); gl.vertexAttrib4f(LOC_PREV + 1, p[1], p[5], p[9], p[13]); gl.vertexAttrib4f(LOC_PREV + 2, p[2], p[6], p[10], p[14]); S._set = true; }
  else if (S._set) { gl.vertexAttrib4f(LOC_PREV, 0, 0, 0, 0); S._set = false; }
}
/** Give a skeleton a double-height bone texture: this frame's matrices on top, last frame's below. One sampler, no extra uniforms. */
export function adoptSkeleton(sk) {
  if (sk.__vj) return; sk.__vj = true; let n = Math.max(4, Math.ceil(Math.sqrt(sk.bones.length * 4) / 4) * 4); const half = n * n * 4, m = new Float32Array(half * 2);
  m.set(sk.boneMatrices.subarray(0, Math.min(sk.boneMatrices.length, half))); sk.boneTexture?.dispose(); sk.boneMatrices = m;
  const t = sk.boneTexture = new THREE.DataTexture(m, n, n * 2, THREE.RGBAFormat, THREE.FloatType); t.needsUpdate = true;
  const base = THREE.Skeleton.prototype.update; let last = -9;
  sk.update = function () { if (last === shared.frame) return; const cont = last === shared.frame - 1; last = shared.frame; if (cont) m.copyWithin(half, 0, half); base.call(sk); if (!cont) m.copyWithin(half, 0, half); };
}

// ------------------------------------------------------------------------------------------------ GLSL
const VERT_COMMON = /* glsl */`
${FRAME_GLSL}
#include <batching_pars_vertex>
#include <morphtarget_pars_vertex>
#include <skinning_pars_vertex>
#ifdef VJ_SWAY
uniform vec4 uSway; uniform float uSwayH;
${WIND}
#endif
#ifdef VJ_PREV_BONES
mat4 vjPrevBone(float i) { ivec2 s = textureSize(boneTexture, 0); int j = int(i) * 4, x = j % s.x, y = j / s.x + (s.y > s.x ? s.y / 2 : 0);
  return mat4(texelFetch(boneTexture, ivec2(x, y), 0), texelFetch(boneTexture, ivec2(x + 1, y), 0), texelFetch(boneTexture, ivec2(x + 2, y), 0), texelFetch(boneTexture, ivec2(x + 3, y), 0)); }
#endif
`;
const VERT = /* glsl */`
precision highp float;
#include <color_pars_vertex>
${VERT_COMMON}
layout(location = ${LOC_PREV}) in vec4 aPrev0; layout(location = ${LOC_PREV + 1}) in vec4 aPrev1; layout(location = ${LOC_PREV + 2}) in vec4 aPrev2;
#ifdef VJ_KIT
layout(location = ${LOC_COLOR}) in vec4 color;
#endif
#if defined(USE_MAP)
uniform mat3 mapTransform;
#elif defined(USE_NORMALMAP)
uniform mat3 normalMapTransform;
#elif defined(USE_ROUGHNESSMAP)
uniform mat3 roughnessMapTransform;
#elif defined(USE_EMISSIVEMAP)
uniform mat3 emissiveMapTransform;
#endif
varying vec3 vRel; varying vec3 vNw; varying vec2 vUvA; varying vec3 vCurC; varying vec3 vPrevC; varying vec4 vData;
#ifdef USE_TANGENT
varying vec4 vTanW;
#endif
void main() {
  #if defined(USE_MAP)
  vUvA = (mapTransform * vec3(MAP_UV, 1.0)).xy;
  #elif defined(USE_NORMALMAP)
  vUvA = (normalMapTransform * vec3(NORMALMAP_UV, 1.0)).xy;
  #elif defined(USE_ROUGHNESSMAP)
  vUvA = (roughnessMapTransform * vec3(ROUGHNESSMAP_UV, 1.0)).xy;
  #elif defined(USE_EMISSIVEMAP)
  vUvA = (emissiveMapTransform * vec3(EMISSIVEMAP_UV, 1.0)).xy;
  #else
  vUvA = uv;
  #endif
  #include <color_vertex>
  #include <morphinstance_vertex>
  #include <batching_vertex>
  #include <beginnormal_vertex>
  #include <morphnormal_vertex>
  #include <skinbase_vertex>
  #include <skinnormal_vertex>
  #include <defaultnormal_vertex>
  #include <begin_vertex>
  #include <morphtarget_vertex>
  vec4 prevLocal = vec4(transformed, 1.0);
  #ifdef USE_SKINNING
  { vec4 b = bindMatrix * prevLocal, s = vec4(0.0);
    if (skinWeight.x > 0.0) s += vjPrevBone(skinIndex.x) * b * skinWeight.x; if (skinWeight.y > 0.0) s += vjPrevBone(skinIndex.y) * b * skinWeight.y;
    if (skinWeight.z > 0.0) s += vjPrevBone(skinIndex.z) * b * skinWeight.z; if (skinWeight.w > 0.0) s += vjPrevBone(skinIndex.w) * b * skinWeight.w;
    prevLocal = vec4((bindMatrixInverse * s).xyz, 1.0); }
  #endif
  #include <skinning_vertex>
  vec4 local = vec4(transformed, 1.0); vec4 root = vec4(0.0, 0.0, 0.0, 1.0);
  #ifdef USE_BATCHING
  local = batchingMatrix * local; prevLocal = batchingMatrix * prevLocal; root = batchingMatrix * root;
  #endif
  #ifdef USE_INSTANCING
  local = instanceMatrix * local; prevLocal = instanceMatrix * prevLocal; root = instanceMatrix * root;
  #endif
  vec4 mvPosition = modelViewMatrix * local;
  vec3 world = (modelMatrix * local).xyz, prevWorld;
  if (dot(aPrev0.xyz, aPrev0.xyz) > 0.0) prevWorld = vec3(dot(aPrev0, prevLocal), dot(aPrev1, prevLocal), dot(aPrev2, prevLocal)); else prevWorld = (modelMatrix * prevLocal).xyz;
  #ifdef VJ_SWAY
  { vec3 rw = (modelMatrix * root).xyz; float h = position.y / uSwayH; vec3 o = windOffset(world, rw, h, uTime, uSway), q = windOffset(prevWorld, rw, h, uPrevTime, uSway);
    mvPosition.xyz += mat3(viewMatrix) * o; world += o; prevWorld += q; }
  #endif
  gl_Position = projectionMatrix * mvPosition;
  mat3 toWorld = transpose(mat3(viewMatrix));
  vRel = toWorld * mvPosition.xyz; vNw = toWorld * transformedNormal;
  #ifdef USE_TANGENT
  vTanW = vec4(toWorld * transformedTangent, tangent.w);
  #endif
  vec4 c = uViewProj * vec4(world, 1.0); vCurC = c.xyw; c = uPrevViewProj * vec4(prevWorld, 1.0); vPrevC = c.xyw;
  vData = vec4(1.0, 0.0, 0.0, 0.5);
  #ifdef VJ_KIT
  vData.rgb = color.rgb;
  #endif
  #if defined(USE_INSTANCING) || defined(USE_BATCHING)
  vData.w = fract(sin(dot((modelMatrix * root).xyz, vec3(12.9898, 78.233, 37.719))) * 43758.5453);
  #endif
}`;

const FRAG = /* glsl */`
precision highp float; precision highp int; precision highp sampler2DShadow;
${FRAME_GLSL}
layout(location = 1) out highp vec4 gNormalRough; layout(location = 2) out highp vec4 gVelocity; layout(location = 3) out highp vec4 gSpecF;
uniform vec3 diffuse; uniform vec3 emissive; uniform float roughness; uniform float metalness; uniform float opacity;
uniform vec4 uMK;  // ao, edge wear, dirt, emissive scale
uniform vec4 uMW;  // wet, snow, dust, puddles
uniform vec4 uMT;  // macro, macro scale, detail, detail scale
uniform vec4 uMS;  // specular, instance variation, shelter, porosity
uniform vec4 uMX;  // skin: scatter rgb + amount | cloth: sheen rgb + roughness | foliage: translucency rgb + amount
uniform vec4 uMY;  // cloth translucency rgb + amount
uniform vec3 uDirt; uniform float uFlag; uniform float uTri;
varying vec3 vRel; varying vec3 vNw; varying vec2 vUvA; varying vec3 vCurC; varying vec3 vPrevC; varying vec4 vData;
#ifdef USE_TANGENT
varying vec4 vTanW;
#endif
uniform highp sampler2DShadow tShadow; uniform highp sampler2D tShadowBlk; uniform highp sampler2DShadow tHero; uniform sampler2D tNoise; uniform sampler2D tDetail;
uniform highp sampler2DShadow tSkyVis; uniform mat4 uSkyMat; uniform vec4 uSkyCfg;
#ifdef VJ_UNSTRETCH
uniform sampler2D tUsCol, tUsNrm; uniform vec4 uUs; // colour scale, repeats per metre
#endif
#ifdef VJ_FORWARD
uniform samplerCube tEnv;
#else
#define VJ_NO_ENVMAP
#endif
#include <color_pars_fragment>
#include <map_pars_fragment>
#ifdef USE_NORMALMAP
uniform sampler2D normalMap; uniform vec2 normalScale;
#endif
#ifdef USE_ROUGHNESSMAP
uniform sampler2D roughnessMap;
#endif
#if defined(USE_METALNESSMAP) && !defined(VJ_ARM)
uniform sampler2D metalnessMap;
#endif
#if defined(USE_AOMAP) && !defined(VJ_ARM)
uniform sampler2D aoMap;
#endif
#ifdef USE_EMISSIVEMAP
uniform sampler2D emissiveMap;
#endif
#ifdef USE_ALPHATEST
uniform float alphaTest;
#endif
${COMMON}${ENV}${SHADOW}${BRDF}
float vjh12(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }

/** 1 under the open sky, 0 with a roof at least two metres overhead. One tap of the fog's top-down depth map, its edge frayed by rag (-.5...5), gone beyond 42 m where the map ends. */
float vjOpenSky(vec3 p, vec3 n, float dist, vec2 rag) { float k = uSkyCfg.x * smoothstep(42.0, 32.0, dist); if (k <= 0.0) return 1.0; p += n * 0.3; p.y += 2.1; p.xz += rag * 0.9; vec3 q = (uSkyMat * vec4(p, 1.0)).xyz; if (any(greaterThan(abs(q.xy - 0.5), vec2(0.495))) || q.z <= 0.0) return 1.0;
  return mix(1.0, textureLod(tSkyVis, vec3(q.xy, min(q.z, 0.9999)), 0.0), k); }

// Rendering below output size: pick the mip of the OUTPUT resolution, TAA integrates the extra detail
#define VJ_LOD (uRes.x * uOutRes.z * 0.78)
// ---- texture access: plain UV, biplanar (triplanar with the weakest axis dropped), optional offset de-tiling
#ifdef VJ_ANTITILE
float vjTileK; vec2 vjTA, vjTB;
void vjTileSetup(vec2 uv) { float k = texture2D(tNoise, uv * 0.013).r * 8.0, i = floor(k); vjTileK = smoothstep(0.2, 0.8, fract(k)); vjTA = sin(vec2(3.0, 7.0) * i); vjTB = sin(vec2(3.0, 7.0) * (i + 1.0)); }
vec4 vjTex(sampler2D s, vec2 uv, vec2 dx, vec2 dy) { return mix(textureGrad(s, uv + vjTA, dx, dy), textureGrad(s, uv + vjTB, dx, dy), vjTileK); }
#else
#define vjTex(s, uv, dx, dy) textureGrad(s, uv, dx, dy)
#endif
#ifdef VJ_TRIPLANAR
ivec3 bA, bB; vec2 bUA, bUB, bAx, bAy, bBx, bBy, bW;
void vjBiSetup(vec3 p, vec3 n) {
  vec3 dx = dFdx(vRel) * (uTri * VJ_LOD), dy = dFdy(vRel) * (uTri * VJ_LOD); p *= uTri; n = abs(n);
  bA = n.x > n.y && n.x > n.z ? ivec3(0, 2, 1) : n.y > n.z ? ivec3(1, 0, 2) : ivec3(2, 0, 1);
  ivec3 mi = n.x < n.y && n.x < n.z ? ivec3(0, 2, 1) : n.y < n.z ? ivec3(1, 0, 2) : ivec3(2, 0, 1);
  int me = 3 - mi.x - bA.x; bB = me == 0 ? ivec3(0, 2, 1) : me == 1 ? ivec3(1, 0, 2) : ivec3(2, 0, 1);
  bUA = vec2(p[bA.y], p[bA.z]); bAx = vec2(dx[bA.y], dx[bA.z]); bAy = vec2(dy[bA.y], dy[bA.z]);
  bUB = vec2(p[bB.y], p[bB.z]) + 0.37; bBx = vec2(dx[bB.y], dx[bB.z]); bBy = vec2(dy[bB.y], dy[bB.z]);
  bW = clamp((vec2(n[bA.x], n[bB.x]) - 0.5773) / 0.4227, 0.0, 1.0); bW = bW * bW + vec2(1e-4, 0.0); bW /= bW.x + bW.y;
}
vec4 vjSample(sampler2D s) { vec4 a = vjTex(s, bUA, bAx, bAy); return bW.y < 0.02 ? a : a * bW.x + vjTex(s, bUB, bBx, bBy) * bW.y; }
vec3 vjNormalTri(sampler2D s, vec3 n, float k) {
  vec3 a = vjTex(s, bUA, bAx, bAy).xyz * 2.0 - 1.0; vec3 o = n; o[bA.y] += a.x * k * bW.x; o[bA.z] += a.y * k * bW.x;
  if (bW.y >= 0.02) { a = vjTex(s, bUB, bBx, bBy).xyz * 2.0 - 1.0; o[bB.y] += a.x * k * bW.y; o[bB.z] += a.y * k * bW.y; } return normalize(o); }
#elif defined(VJ_ANTITILE)
vec2 vjDx, vjDy;
#define vjSample(s) vjTex(s, vUvA, vjDx, vjDy)
#else
#define vjSample(s) texture(s, vUvA, log2(VJ_LOD))
#endif

// ---- shading
vec3 sN, sNg, sV, sDif, sF0; float sA, sNV, sRough;
#ifdef VJ_SKIN
float sThin, sPore; // how much light comes through from behind, and how much of the gloss the pores leave
#endif
#ifdef VJ_EYE
vec3 eyF; float eyI; // where the eye looks, and how much of this pixel is iris seen through the cornea
#endif
#ifdef VJ_HAIR
vec3 sT, sTint; float sStr, sOcc, sSkull; // strand direction towards the root, its colour, its own chance 0..1, light left between its neighbours, and how much of this pixel is the scalp in the parting
float vjHg(float b, float x) { return exp(-0.5 * x * x / (b * b)) / (2.5066283 * b); }
#endif
vec3 vjSpec(vec3 L, float a, float nl) { vec3 H = normalize(sV + L); float nh = saturate(dot(sN, H)), vh = saturate(dot(sV, H)); return F_schlick(sF0, vh) * (D_ggx(a, nh) * V_smith(a, sNV, nl)); }
/** E: irradiance at normal incidence, already shadowed by sh for the front side. */
void vjLight(vec3 L, vec3 E, vec3 sh, inout vec3 od, inout vec3 os) {
  float nlr = dot(sN, L), nl = saturate(nlr), ng = dot(sNg, L);
  #if defined(VJ_SKIN)
    // wrapped, normal-softened per channel (red scatters furthest), tinted in the terminator; two specular lobes broken up by the pores; down on the skin catches grazing light; ears and nostrils glow from behind
    vec3 w = uMX.rgb * uMX.w * 0.34, nrgb = vec3(mix(nlr, ng, 0.72 * uMX.w), mix(nlr, ng, 0.38 * uMX.w), mix(nlr, ng, 0.15 * uMX.w));
    vec3 d = saturate((nrgb + w) / ((1.0 + w) * (1.0 + w))); od += sDif * RECIPROCAL_PI_VJ * E * d * pow(sh, vec3(0.86, 1.0, 1.06));
    od += E * sh * (pow(1.0 - sNV, 3.5) * saturate(nlr * 0.6 + 0.4) * 0.016);
    if (sThin > 0.01) od += sDif * vec3(1.0, 0.20, 0.07) * E * sh * (sThin * saturate(0.25 - ng) * (0.35 + 0.65 * pow(saturate(dot(sV, -L)), 3.0)) * 0.17); // less than half of what the front would give: lamps cast no shadow, so the whole head stands between, and at 0.55 the ear was a red lamp
    if (nl > 0.0) os += (vjSpec(L, sq(max(sRough * 0.8, 0.12)), nl) * 0.22 + vjSpec(L, sq(min(sRough * 1.32, 1.0)), nl) * 0.78) * E * sh * nl * sPore;
  #elif defined(VJ_EYE)
    // the iris is a shallow bowl behind a lens: light gathers on the side away from its source. The white is soft and lets red through. Over both lies water: one sharp glint
    float ni = saturate(dot(normalize(2.0 * eyF * dot(eyF, sN) - sN + eyF * 0.35), L)), fr = saturate(dot(eyF, L)); vec3 wh = saturate((vec3(nlr) + vec3(0.42, 0.2, 0.14)) / vec3(1.42, 1.2, 1.14));
    od += sDif * RECIPROCAL_PI_VJ * E * sh * mix(wh * 0.74, vec3(ni * (0.55 + 1.5 * sq(ni)) * smoothstep(-0.05, 0.25, fr)), eyI);
    if (nl > 0.0) os += (vjSpec(L, 0.0121, nl) * 0.85 + vjSpec(L, 0.07, nl) * 0.15) * E * sh * nl;
  #elif defined(VJ_HAIR)
    // one fibre, three paths of light (Marschner's model in Karis' closed form): off the surface (white, towards the root), through (only when lit from behind), and back out after a turn inside (tinted, towards the tip), then what the rest of the head of hair scatters
    float sl = clamp(dot(sT, L), -0.999, 0.999), sv = clamp(dot(sT, sV), -0.999, 0.999), ctd = cos(0.5 * abs(asin(sv) - asin(sl)));
    vec3 lp = L - sl * sT, vp = sV - sv * sT; float cp = dot(lp, vp) * inversesqrt(dot(lp, lp) * dot(vp, vp) + 1e-4), chp = sqrt(saturate(0.5 + 0.5 * cp)), vl = dot(sV, L), sft = 0.045 + (sStr - 0.5) * 0.2, r2 = sRough * sRough + 0.015, x = sl + sv;
    float fr = 1.0 - sqrt(saturate(0.5 + 0.5 * vl)); fr = 0.046 + 0.954 * sq(sq(fr)) * fr;
    vec3 R = vec3((vjHg(r2 * 1.1 * max(chp, 0.25), x + 2.0 * sft) * 0.8 + vjHg(0.34, x + 2.0 * sft) * 0.2) * chp * fr * 0.38 * smoothstep(-0.15, 0.45, ng)); // a narrow streak of oil with a faint wide skirt, gone before the light only grazes the head
    float a1 = 1.0 / (1.19 / ctd + 0.36 * ctd), h1 = chp * (1.0 + a1 * (0.6 - 0.8 * cp)), f1 = 1.0 - ctd * sqrt(saturate(1.0 - h1 * h1)); f1 = 0.046 + 0.954 * sq(sq(f1)) * f1;
    R += vjHg(r2 * 0.6 + 0.02, x - sft) * sq(1.0 - f1) * pow(sTint, vec3(0.5 * sqrt(saturate(1.0 - sq(h1 * a1))) / ctd)) * exp(-3.65 * cp - 3.98) * uMX.w;
    float f2 = 1.0 - ctd * 0.5; f2 = 0.046 + 0.954 * sq(sq(f2)) * f2; R += vjHg(r2 * 2.0, x - 4.0 * sft) * sq(1.0 - f2) * f2 * pow(sTint, vec3(0.8 / ctd)) * exp(17.0 * cp - 16.78);
    os += R * E * sh * (min(1.0, uMX.w * 2.0) * sOcc * (0.2 + 1.9 * sStr * sStr) * saturate(ng * 1.45 + 0.62) * (1.0 - sSkull)); // lamps cast no shadow: one behind her head must not shine through it
    od += mix(sqrt(sTint) * uMX.rgb * (sOcc * saturate((nlr + 0.6) / 2.56)), sTint * (sOcc * saturate((ng + 0.15) / 1.15)), sSkull) * E * 0.31830989 * sh;
  #elif defined(VJ_FOLIAGE)
    float bk = saturate(-ng), hz = pow(saturate(dot(sV, -normalize(L + sNg * 0.25))), 5.0);
    od += sDif * RECIPROCAL_PI_VJ * E * sh * (saturate((nlr + 0.35) / 1.82)); od += sDif * uMX.rgb * uMX.w * RECIPROCAL_PI_VJ * E * sh * (bk * 0.65 + hz * 1.6);
    if (nl > 0.0) os += vjSpec(L, sA, nl) * E * sh * nl;
  #elif defined(VJ_CLOTH)
    float wr = saturate((nlr + 0.25) / 1.5625); od += sDif * RECIPROCAL_PI_VJ * E * sh * (wr + uMY.rgb * uMY.w * (saturate(-ng) * 0.7 + 0.8 * pow(saturate(dot(sV, -L)), 6.0)));
    if (nl > 0.0) { vec3 H = normalize(sV + L); float nh = saturate(dot(sN, H)), ia = 1.0 / max(uMX.w * uMX.w, 0.02), D = (2.0 + ia) * pow(max(1.0 - nh * nh, 1e-4), ia * 0.5) * 0.1591549;
      os += (uMX.rgb * D / (4.0 * (nl + sNV - nl * sNV) + 1e-3) + vjSpec(L, sA, nl) * 0.5) * E * sh * nl; }
  #else
    if (nl <= 0.0) return; nl *= saturate(ng * 5.0 + 0.35);
    float sg = sA * 0.55, A = 1.0 / (PI + 0.904 * sg), s = dot(L, sV) - nlr * sNV, t = s <= 0.0 ? 1.0 : max(nl, sNV); // Fujii's Oren-Nayar: dusty stone is flatter than Lambert
    od += sDif * (A + sg * A * s / max(t, 0.05)) * E * sh * nl; os += vjSpec(L, sA, nl) * E * sh * nl;
  #endif
}
/** Rain rings: xy = normal tilt. */
vec2 vjRipple(vec2 p, float t) {
  vec2 o = vec2(0.0);
  for (int k = 0; k < 3; k++) { p = p * 1.31 + 7.7; vec2 i = floor(p), f = fract(p) - 0.5; float h = vjh12(i + float(k) * 19.0), tt = fract(t * (0.8 + 0.5 * h) + h * 7.0);
    if (fract(h * 57.0 + floor(t * (0.8 + 0.5 * h) + h * 7.0) * 0.618) > uRainRipple) continue;
    vec2 c = f - (vec2(fract(h * 91.7), fract(h * 47.3)) - 0.5) * 0.5; float r = length(c), d = (r - tt * 0.5) * 26.0; o += c / max(r, 1e-3) * sin(d) * exp(-d * d * 0.18) * (1.0 - tt) * (1.0 - tt); }
  return o;
}

void main() {
  vec3 P = cameraPosition + vRel; float dist = length(vRel); vec3 V = -vRel / dist;
  #ifdef FLAT_SHADED
  vec3 Ng = normalize(cross(dFdx(vRel), dFdy(vRel)));
  #else
  vec3 Ng = normalize(vNw);
  #ifdef DOUBLE_SIDED
  if (!gl_FrontFacing) Ng = -Ng;
  #endif
  #endif
  #ifdef VJ_TRIPLANAR
  vjBiSetup(P, Ng);
  #ifdef VJ_ANTITILE
  vjTileSetup(bUA);
  #endif
  #elif defined(VJ_ANTITILE)
  vjDx = dFdx(vUvA) * VJ_LOD; vjDy = dFdy(vUvA) * VJ_LOD; vjTileSetup(vUvA);
  #endif
  vec4 diffuseColor = vec4(diffuse, opacity);
  #ifdef USE_MAP
  #ifdef VJ_EYE
  { // polar map, pupil in the middle. uMX: iris radius in the map, map units per metre on the iris, pupil size, depth of the iris behind the cornea (m)
    vec2 c = vUvA - 0.5; float q = length(c); eyI = 1.0 - smoothstep(uMX.x * 0.94, uMX.x * 1.03, q); vec3 a = dFdx(vRel), b = dFdy(vRel), p = cross(b, Ng), r = cross(Ng, a); vec2 s0 = dFdx(vUvA), t0 = dFdy(vUvA); vec3 gu = p * s0.x + r * t0.x, gv = p * s0.y + r * t0.y; float k = inversesqrt(max(max(dot(gu, gu), dot(gv, gv)), 1e-30)); gu *= k; gv *= k;
    float th = 1.75 * pow(2.0 * q, 1.613); vec3 ra = gu * c.x + gv * c.y; ra /= max(length(ra), 1e-5); eyF = normalize(Ng * cos(th) - ra * sin(th) * step(1e-4, q)); vec3 eu = normalize(gu - eyF * dot(gu, eyF) + 1e-6), ev = cross(eyF, eu); if (dot(ev, gv) < 0.0) ev = -ev;
    vec3 rf = refract(-V, Ng, 0.749); rf *= uMX.w * saturate(1.0 - sq(q / uMX.x)) / max(dot(-eyF, rf), 0.25); vec2 i = c + vec2(dot(rf, eu), dot(rf, ev)) * uMX.y; float ri = min(length(i) / uMX.x, 1.0); i *= pow(max(ri, 1e-3), uMX.z - 1.0) * (ri >= 1.0 ? uMX.x / max(length(i), 1e-4) : 1.0);
    diffuseColor *= textureGrad(map, 0.5 + mix(c, i, eyI), s0 * VJ_LOD, t0 * VJ_LOD); }
  #else
  diffuseColor *= vjSample(map);
  #endif
  #endif
  #ifdef VJ_UNSTRETCH
  // a rock scanned from the front carries smeared texels on its flanks. Where one texel is drawn out to more than twice its width the rock of the mountain is laid over it, in metres, from the side it faces (one axis per pixel, by dither)
  vec3 usN = vec3(0.0); float usK; { vec3 a = dFdx(vRel), b = dFdy(vRel), p = cross(b, Ng), q = cross(Ng, a); vec2 s = dFdx(vUvA), t = dFdy(vUvA); vec3 gu = p * s.x + q * t.x, gv = p * s.y + q * t.y; float tr = dot(gu, gu) + dot(gv, gv), d = length(cross(gu, gv)), e = sqrt(max(tr * tr - 4.0 * d * d, 0.0)); usK = 1.0 - smoothstep(0.12, 0.30, (tr - e) / max(tr + e, 1e-20));
    if (usK > 0.0) { vec3 w = Ng * Ng; w *= w; w /= w.x + w.y + w.z; float r = ign(gl_FragCoord.xy); ivec2 ax = r < w.x ? ivec2(2, 1) : r < w.x + w.y ? ivec2(0, 2) : ivec2(0, 1); vec2 u = vec2(P[ax.x], P[ax.y]) * uUs.w, du = vec2(a[ax.x], a[ax.y]) * (uUs.w * VJ_LOD), dv = vec2(b[ax.x], b[ax.y]) * (uUs.w * VJ_LOD);
      diffuseColor.rgb = mix(diffuseColor.rgb, textureGrad(tUsCol, u, du, dv).rgb * uUs.rgb, usK); vec2 n = textureGrad(tUsNrm, u, du, dv).xy * 2.0 - 1.0; usN[ax.x] = n.x; usN[ax.y] = n.y; } }
  #endif
  #include <color_fragment>
  #ifdef USE_ALPHATEST
  { float aa = saturate((diffuseColor.a - alphaTest) / max(fwidth(diffuseColor.a), 1e-4) + 0.5);
  #ifdef VJ_HAIR
  aa = smoothstep(alphaTest - 0.34, alphaTest + 0.3, diffuseColor.a); // strands thin out into the skin instead of ending on a cut edge; the dither moves every frame and TAA averages it
  #endif
  if (aa < 0.02 + 0.96 * ign(gl_FragCoord.xy)) discard; }
  #endif
  float rough = roughness, metal = metalness, ao = 1.0;
  #ifdef VJ_SKIN
  sThin = 0.0; sPore = 1.0;
  #endif
  #ifdef USE_ROUGHNESSMAP
  { vec4 t = vjSample(roughnessMap); rough *= t.g;
    #ifdef VJ_SKIN
    sThin = saturate(1.0 - t.b * 2.4);
    #endif
    #ifdef VJ_ARM
    metal *= t.b; ao = mix(1.0, t.r, min(uMK.x, 1.0));
    #endif
  }
  #endif
  #if defined(USE_METALNESSMAP) && !defined(VJ_ARM)
  metal *= vjSample(metalnessMap).b;
  #endif
  #if defined(USE_AOMAP) && !defined(VJ_ARM)
  ao = mix(1.0, vjSample(aoMap).r, min(uMK.x, 1.0));
  #endif

  // ---- normal
  vec3 N = Ng; float cavity = 0.0, height = 0.5;
  #if defined(VJ_TRIPLANAR) && defined(USE_NORMALMAP)
  N = vjNormalTri(normalMap, Ng, normalScale.x);
  { float df = uMT.z * saturate(1.0 - dist / 14.0); if (df > 0.01) { vec4 dt = texture2D(tDetail, bUA * uMT.w); vec2 t = (dt.rg * 2.0 - 1.0) * df; N[bA.y] += t.x; N[bA.z] += t.y; N = normalize(N); height = dt.b; rough = saturate(rough + (dt.a - 0.12) * 0.22 * df); } }
  #else
  {
    #ifdef USE_TANGENT
    float fd = gl_FrontFacing ? 1.0 : -1.0; vec3 T = normalize(vTanW.xyz) * fd, B = normalize(cross(Ng, T)) * (vTanW.w * fd);
    #else
    vec3 q0 = dFdx(vRel), q1 = dFdy(vRel); vec2 s0 = dFdx(vUvA), s1 = dFdy(vUvA); vec3 q1p = cross(q1, Ng), q0p = cross(Ng, q0);
    vec3 T = q1p * s0.x + q0p * s1.x, B = q1p * s0.y + q0p * s1.y; float det = max(dot(T, T), dot(B, B)), sc = det == 0.0 ? 0.0 : inversesqrt(det); T *= sc; B *= sc;
    #endif
    vec3 tn = vec3(0.0, 0.0, 1.0);
    #ifdef USE_NORMALMAP
    tn = vjSample(normalMap).xyz * 2.0 - 1.0; tn.z = sqrt(max(1.0 - dot(tn.xy, tn.xy), 0.0)); tn.xy *= normalScale;
    #endif
    float df = uMT.z * saturate(1.0 - dist / 14.0);
    if (df > 0.01) { vec4 dt = texture2D(tDetail, vUvA * uMT.w); tn.xy += (dt.rg * 2.0 - 1.0) * df; height = dt.b; rough = saturate(rough + (dt.a - 0.12) * 0.22 * df);
      #ifdef VJ_SKIN
      sPore = mix(1.0, dt.b, min(df * 2.0, 1.0));
      #endif
    }
    N = normalize(T * tn.x + B * tn.y + Ng * tn.z);
    #ifdef VJ_HAIR
    sT = normalize(B - N * dot(B, N) * 0.5);
    #ifdef USE_TANGENT
    sT *= fd;
    #endif
    #endif
  }
  #endif

  #ifdef VJ_UNSTRETCH
  N = normalize(mix(N, normalize(Ng + usN), usK)); rough = mix(rough, 0.86, usK);
  #endif

  // ---- noise that breaks repetition and drives wear and weather
  #ifdef USE_SKINNING
  vec2 nq = vUvA * 2.0;
  #else
  vec2 nq = abs(Ng.y) > 0.62 ? P.xz : vec2(P.x + P.z, P.y);
  #endif
  vec4 nLo = texture2D(tNoise, nq * uMT.y), nHi = texture2D(tNoise, nq * uMT.y * 7.3 + nLo.rg * 0.05);
  float mac = (nLo.r - 0.5) * 1.3 + (nHi.r - 0.5) * 0.7, inst = (vData.w - 0.5) * 2.0;
  vec3 alb = diffuseColor.rgb;
  #ifndef VJ_SKIN
  alb *= max(vec3(1.0) + uMT.x * mac * vec3(1.0, 1.06, 1.16) * 1.1 + inst * uMS.y, vec3(0.05)); rough = saturate(rough + uMT.x * (nHi.g - 0.35) * 0.22);
  #endif

  // ---- kit data: baked AO, chipped edges, dirt in the cavities
  float edge = 0.0;
  #ifdef VJ_KIT
  ao *= mix(1.0, vData.r, min(uMK.x, 1.0)); cavity = saturate(vData.b * (0.65 + 0.7 * nHi.r));
  edge = smoothstep(0.28, 0.72, vData.g + (nHi.g - 0.45) * 0.55) * uMK.y;
  alb = mix(alb, mix(alb * 1.32 + 0.025, alb * 1.12, metal), saturate(edge * 0.75)); rough = saturate(mix(rough, mix(rough + 0.04, rough * 0.55, metal), saturate(edge)));
  float dirtK = saturate(cavity * uMK.z); alb = mix(alb, alb * uDirt, dirtK * 0.85); rough = mix(rough, 0.95, dirtK * 0.55); metal *= 1.0 - dirtK * 0.75;
  #endif

  // ---- weather
  float open = 1.0 - uMS.z, flag = uFlag; vec3 f0d = vec3(0.04 * uMS.x);
  { float d = uDust * uMW.z * open; if (d > 0.001) { float k = saturate(d * (smoothstep(0.15, 0.95, N.y) * (0.45 + 0.9 * nHi.r) + cavity * 0.6 + 0.12)); alb = mix(alb, vec3(0.36, 0.265, 0.17) * (0.8 + 0.4 * nLo.r), k * 0.85); rough = mix(rough, 0.96, k); metal *= 1.0 - k; } }
  float wet = uWetness * uMW.x * open;
  #if !defined(USE_SKINNING) && !defined(VJ_FOLIAGE)
  float dryK = max(uWetness - 0.2, 0.0) + uSnow; if (dryK > 0.001) { float sk = vjOpenSky(P, Ng, dist, vec2(nHi.r, nHi.g) - 0.5); wet = mix(min(wet, 0.2 * open), wet, sk); open *= sk; } // rain and snow stay outside; the damp of a cellar (up to 0.2) does not
  #endif
  if (wet > 0.001) {
    float up = smoothstep(-0.3, 0.6, Ng.y), streak = texture2D(tNoise, vec2(nq.x * 0.9, nq.y * 0.09)).r, w = saturate(wet * mix(0.35 + 0.95 * smoothstep(0.4, 0.62, streak), 1.0, up) * (0.4 + 0.6 * ao));
    alb = pow(alb, vec3(1.0 + 0.22 * w * uMS.w)) * mix(1.0, 0.5, w * uMS.w * (1.0 - metal)); rough = mix(rough, max(0.14, rough * 0.4), w * 0.9);
    float pud = uMW.w * wet * smoothstep(0.93, 0.985, Ng.y) * smoothstep(0.56, 0.47, nLo.r * 0.7 + nHi.r * 0.2 + height * 0.1 - cavity * 0.12 + (1.0 - wet) * 0.18);
    N = normalize(mix(N, Ng, max(pud, w * 0.25)));
    if (uRainRipple > 0.001 && Ng.y > 0.55 && dist < 40.0) { vec2 r = vjRipple(P.xz * 5.0, uTime) * (0.10 * pud + 0.07 * w) * saturate(1.0 - dist / 40.0); N = normalize(N + vec3(r.x, 0.0, r.y)); }
    alb *= mix(1.0, 0.62, pud); rough = mix(rough, 0.035, pud); metal *= 1.0 - pud; f0d = mix(f0d, vec3(0.022), pud); ao = mix(ao, 1.0, pud * 0.5); if (pud > 0.5) flag = 3.0;
  }
  { float s = uSnow * uMW.y * open; if (s > 0.001) { float k = smoothstep(0.42, 0.58, N.y * 0.55 + Ng.y * 0.3 + (nHi.r - 0.5) * 0.9 + cavity * 0.35 + ao * 0.1 - (1.0 - s) * 0.95); alb = mix(alb, vec3(0.80, 0.84, 0.90), k); rough = mix(rough, 0.62, k); metal *= 1.0 - k; N = normalize(mix(N, Ng, 0.65 * k)); } }

  // ---- shading set-up: specular anti-aliasing from normal variance
  { vec3 dx = dFdx(N), dy = dFdy(N); float v = 0.25 * (dot(dx, dx) + dot(dy, dy)); rough = clamp(rough, 0.045, 1.0);
    #ifdef VJ_HAIR
    rough = max(rough, 0.25); v *= 0.12; // her highlight runs across the strands: how round they are does not widen it, and rain never makes a mirror of it
    #endif
    float a2 = saturate(rough * rough + min(2.0 * v, 0.16)); rough = sqrt(a2); }
  sN = N; sNg = Ng; sV = V; sNV = clamp(dot(N, V), 0.0, 1.0); if (sNV < 0.02) sNV = 0.02; sRough = rough; sA = rough * rough; alb = clamp(alb, 0.0, 0.95);
  sDif = alb * (1.0 - metal); sF0 = mix(f0d, alb, metal);
  #ifdef VJ_HAIR
  #if defined(USE_COLOR) || defined(USE_COLOR_ALPHA)
  ao *= min(vColor.r, 1.0); // painted per lock: dark between the roots and in the lower layers
  #endif
  { float s1 = texture2D(tNoise, vec2(vUvA.x, vUvA.y * 0.04)).a, s2 = texture2D(tNoise, vec2(vUvA.x * 2.7 + 0.3, vUvA.y * 0.09)).a; sStr = saturate(0.5 + (s1 - 0.5) * 1.5 + (s2 - 0.5)); /* wisps of half a millimetre and finer */ sOcc = mix(0.15, 1.0, smoothstep(0.3, 1.0, ao)); sTint = max(alb, vec3(0.004)); sSkull = smoothstep(0.035, 0.10, luma(diffuseColor.rgb)) * step(0.3, uMX.w);
    vec3 q = V - sT * dot(V, sT); N = normalize(mix(N, q / max(length(q), 1e-3), 0.35)); } // the side of the strand that faces us
  #endif
  vec3 od = vec3(0.0), os = vec3(0.0); float dither = ign(gl_FragCoord.xy);

  // ---- key light
  { float ng = dot(Ng, uSunDir); bool doSun = uSunColor.g > 0.0;
    #if !defined(VJ_SKIN) && !defined(VJ_FOLIAGE) && !defined(VJ_CLOTH) && !defined(VJ_HAIR) && !defined(VJ_EYE)
    doSun = doSun && ng > -0.05 && dot(N, uSunDir) > 0.0;
    #endif
    if (doSun) { vec3 sn = ng < 0.0 ? -Ng : Ng;
      #ifdef VJ_SKIN
      if (sThin < 0.05) sn = Ng;
      #endif
      #ifdef VJ_HAIR
      P += Ng * (0.012 * sSkull); // the parting is a groove finer than the shadow map: take the light that falls on the hair beside it
      #endif
      vjLight(uSunDir, uSunColor, vec3(sunShadow(P, sn, dither)), od, os); } }
  // ---- local lights (chosen by the pipeline, no shader rebuild when they change)
  int np = int(uLightN.x), nsp = int(uLightN.y);
  for (int i = 0; i < np; i++) { vec4 l = uPointPos[i]; vec3 d = l.xyz - P; float d2 = dot(d, d), x = d2 / (l.w * l.w); if (x >= 1.0) continue; float f = 1.0 - x * x; vjLight(d * inversesqrt(d2), uPointCol[i].rgb * (f * f / max(d2, uPointCol[i].w)), vec3(1.0), od, os); }
  for (int i = 0; i < nsp; i++) { vec4 l = uSpotPos[i]; vec3 d = l.xyz - P; float d2 = dot(d, d), x = d2 / (l.w * l.w); if (x >= 1.0) continue; d *= inversesqrt(d2); float cs = smoothstep(uSpotDir[i].w, uSpotCol[i].w, dot(-d, uSpotDir[i].xyz)); if (cs <= 0.0) continue;
    float f = 1.0 - x * x, sh = int(uHeroCfg.x) == i + 1 ? heroShadow(P, Ng, dither) : 1.0; vjLight(d, uSpotCol[i].rgb * (cs * f * f / max(d2, 0.01)), vec3(sh), od, os); }

  // ---- ambient: SH irradiance x baked AO with coloured multi-bounce
  vec3 E = envDiffuse(N);
  #if defined(VJ_SKIN)
  E = mix(E, envDiffuse(Ng), vec3(0.7, 0.45, 0.2));
  #elif defined(VJ_FOLIAGE)
  E += envDiffuse(-Ng) * uMX.rgb * uMX.w * 0.6;
  #elif defined(VJ_CLOTH)
  E += envDiffuse(-Ng) * uMY.rgb * uMY.w * 0.5 + E * uMX.rgb * pow(1.0 - sNV, 3.0);
  #endif
  vec3 aoc = max(vec3(ao), ((ao * (2.0404 * sDif - 0.3324) + (-4.7951 * sDif + 0.6417)) * ao + (2.7552 * sDif + 0.6903)) * ao);
  #ifdef VJ_HAIR
  vec3 amb; { float f = 1.0 - sNV; f = 0.046 + 0.954 * sq(sq(f)) * f * 0.5; vec3 hi = envDiffuse(normalize(reflect(-V, N) + sT * (0.3 - 0.9 * sStr))); amb = 0.31830989 * sOcc * (sqrt(sTint) * uMX.rgb * 0.8 * E + hi * f * (0.1 + 0.7 * sStr * sStr) * (1.15 - rough * 0.6) * min(1.0, uMX.w * 2.0)); amb = mix(amb, sTint * envDiffuse(Ng) * (0.31830989 * ao), sSkull); }
  #else
  vec3 amb = sDif * 0.31830989 * E * aoc;
  #endif
  vec3 em = emissive * uMK.w;
  #ifdef USE_EMISSIVEMAP
  em *= vjSample(emissiveMap).rgb;
  #endif
  float specOcc = specOcclusion(sNV, ao, sA) * saturate(1.0 + 1.4 * dot(reflect(-V, N), Ng)); // also fades reflections that point into the surface
  vec3 sF = envBRDF(sF0, rough, sNV);
  #ifdef VJ_SKIN
  sF *= sPore; amb += E * (0.31830989 * pow(1.0 - sNV, 3.5) * 0.05 * ao);
  #elif defined(VJ_EYE)
  amb *= mix(vec3(0.88, 0.8, 0.78), vec3(1.6), eyI); { vec3 w = normalize(V + vec3(0.0, 0.62, 0.0) + uSunDir * 0.5); amb += envDiffuse(vec3(0.0, 1.0, 0.0)) * (0.08 * smoothstep(0.9885, 0.9965, dot(normalize(V + w), Ng)) * (0.25 + 0.75 * eyI)); } /* a patch of open sky always stands in the cornea: the catch light */ rough = 0.05; specOcc = max(specOcc, 0.55); sF = envBRDF(vec3(0.04), 0.05, sNV) * 1.35; // the sky in her eye
  #elif defined(VJ_HAIR)
  sF = vec3(0.0); rough = 0.85;
  #endif
  if (luma(em) > 0.25 * luma(amb + od) + 0.02 && flag < 0.5) flag = 4.0;
  vec3 col = min(od + os + amb + em, vec3(30000.0));
  #ifdef VJ_FORWARD
  col += envSpecular(reflect(-V, N), rough) * sF * specOcc;
  gl_FragColor = vec4(col, diffuseColor.a);
  #else
  gl_FragColor = vec4(col, saturate(luma(amb) / max(luma(col), 1e-6)));
  #endif
  gNormalRough = vec4(octEncode(normalize(mat3(viewMatrix) * N)), rough, metal);
  gVelocity = vec4((vCurC.xy / vCurC.z - vPrevC.xy / vPrevC.z) * 0.5, ao, flag);
  gSpecF = vec4(sF, specOcc);
}`.replaceAll('RECIPROCAL_PI_VJ', '0.31830989');

const FRAG_BASIC = /* glsl */`
precision highp float;
${FRAME_GLSL}
layout(location = 1) out highp vec4 gNormalRough; layout(location = 2) out highp vec4 gVelocity; layout(location = 3) out highp vec4 gSpecF;
uniform vec3 diffuse; uniform float opacity; uniform vec4 uMK;
varying vec3 vRel; varying vec3 vNw; varying vec2 vUvA; varying vec3 vCurC; varying vec3 vPrevC; varying vec4 vData;
#include <color_pars_fragment>
#include <map_pars_fragment>
#ifdef USE_ALPHATEST
uniform float alphaTest;
#endif
${COMMON}
void main() {
  vec4 diffuseColor = vec4(diffuse, opacity);
  #ifdef USE_MAP
  diffuseColor *= texture2D(map, vUvA);
  #endif
  #include <color_fragment>
  #ifdef USE_ALPHATEST
  if (diffuseColor.a < alphaTest) discard;
  #endif
  vec3 N = normalize(vNw + vec3(0.0, 1e-5, 0.0)); if (!gl_FrontFacing) N = -N;
  gl_FragColor = vec4(diffuseColor.rgb * uMK.w,
  #ifdef VJ_FORWARD
  diffuseColor.a);
  #else
  0.0);
  #endif
  gNormalRough = vec4(octEncode(normalize(mat3(viewMatrix) * N)), 1.0, 0.0); gVelocity = vec4((vCurC.xy / vCurC.z - vPrevC.xy / vPrevC.z) * 0.5, 1.0, 4.0); gSpecF = vec4(0.0, 0.0, 0.0, 1.0);
}`;

// ------------------------------------------------------------------------------------------------ patch()
const n3 = (v, d) => (v == null ? d : v.isColor ? [v.r, v.g, v.b] : typeof v === 'number' || typeof v === 'string' ? new THREE.Color(v).toArray() : v);
const jsonSafe = (o) => { const r = {}; for (const k in o) { const v = o[k]; if (v == null || v.isTexture) continue; r[k] = v.isColor ? v.toArray() : v; } return r; };

export function patch(material, opts = {}, G = null) {
  if (Array.isArray(material)) { for (const m of material) patch(m, opts, G); return material; }
  if (!material || (!material.isMeshStandardMaterial && !material.isMeshBasicMaterial)) { console.warn('[patch] cannot patch', material?.type); return material; }
  const o = { ...opts }; if (material.__vj) Object.assign(o, { ...material.__vj.opts, ...opts });
  const skinnedDefault = o.skin || o.cloth || ['skin', 'cloth', 'hair', 'eye'].includes(o.surface);
  const surface = o.surface || (o.skin ? 'skin' : o.cloth ? 'cloth' : o.foliage ? 'foliage' : 'default');
  const basic = material.isMeshBasicMaterial === true, arm = !basic && !!material.roughnessMap && (material.roughnessMap === material.metalnessMap) && (!material.aoMap || material.aoMap === material.roughnessMap);
  const tri = o.triplanar === true ? 0.5 : +o.triplanar || 0, V4 = (a, b, c, d) => new THREE.Vector4(a, b, c, d);
  const aux = surface === 'skin' ? [...n3(o.scatter, [1, 0.38, 0.22]), o.scatterAmount ?? 0.8] : surface === 'hair' ? [...n3(o.scatter, [0.5, 0.42, 0.36]), o.translucencyAmount ?? 0.5] : surface === 'eye' ? [0.2018, 41, 0.66, 0.0021] : surface === 'cloth' ? [...n3(o.sheen, [0.05, 0.05, 0.05]), o.sheenRoughness ?? 0.4] : [...n3(o.translucency, [0.9, 1.0, 0.45]), o.translucencyAmount ?? 0.7];
  const u = {
    uMK: { value: V4(o.ao ?? 1, o.edgeWear ?? 1, o.dirt ?? 1, o.emissiveScale ?? 1) }, uMW: { value: V4(o.wet ?? 1, o.snow ?? (skinnedDefault ? 0 : 1), o.dust ?? (skinnedDefault ? 0.3 : 1), o.puddles ?? 0) },
    uMT: { value: V4(o.macro ?? (skinnedDefault || surface === 'foliage' ? 0 : 0.3), o.macroScale ?? 0.05, o.detail ?? (skinnedDefault || surface === 'foliage' ? 0 : 0.35), o.detailScale ?? 3) },
    uMS: { value: V4(o.specular ?? (surface === 'skin' ? 0.75 : 1), o.instanceVar ?? 0.06, o.shelter ?? 0, o.porosity ?? (surface === 'skin' ? 0.15 : 0.8)) },
    uMX: { value: V4(...aux) }, uMY: { value: V4(...n3(o.translucency, [1, 1, 1]), surface === 'cloth' ? o.translucencyAmount ?? 0.15 : 0) },
    uDirt: { value: new THREE.Color(...n3(o.dirtColor, [0.36, 0.30, 0.24])) }, uFlag: { value: o.flag ?? (surface === 'skin' || surface === 'eye' ? 1 : surface === 'foliage' ? 2 : 0) }, uTri: { value: tri },
    uSway: { value: V4(o.sway?.amp ?? 0.12, o.sway?.freq ?? 1.6, o.sway?.flutter ?? 0.012, o.sway?.stiff ?? 1.6) }, uSwayH: { value: o.sway?.height || 1 },
  };
  if (o.detailMap?.isTexture) u.tDetail = { value: o.detailMap };
  const rock = !basic && /^nature_cliff/.test(material.name) && G?.mat?.get?.('gneiss_cliff'); // see VJ_UNSTRETCH; the library swaps its maps when they arrive, so ask it every time
  if (rock) { const a = G.mat.average('gneiss_cliff').color, c = material.userData.rtColor || a; u.uUs = { value: V4(c[0] / a[0], c[1] / a[1], c[2] / a[2], 1 / (G.mat.info('gneiss_cliff')?.tile || 9)) }; u.tUsCol = { get value() { return rock.map; } }; u.tUsNrm = { get value() { return rock.normalMap; } }; }
  if (o.kit) material.vertexColors = false;
  if (material.transmission) material.transmission = 0;
  if (material.shadowSide === null) material.shadowSide = material.side === THREE.DoubleSide ? THREE.DoubleSide : material.side;
  material.envMap = null; material.fog = false; material.toneMapped = false; if (material.transparent && material.side === THREE.DoubleSide) material.forceSinglePass = true;
  const defs = [surface !== 'default' && !basic && `VJ_${surface.toUpperCase()}`, o.kit && 'VJ_KIT', arm && 'VJ_ARM', tri && 'VJ_TRIPLANAR', o.antiTile && 'VJ_ANTITILE', o.sway && 'VJ_SWAY', rock && 'VJ_UNSTRETCH'].filter(Boolean);
  const info = material.__vj = { opts: o, uniforms: u, basic, sway: !!o.sway };
  material.userData.vj = jsonSafe(o);
  // read at compile time: transparent may be toggled after patching
  const head = () => [...defs, material.transparent && 'VJ_FORWARD'].filter(Boolean).map((d) => `#define ${d}\n`).join('');
  material.customProgramCacheKey = () => 'vj:' + (basic ? 'b' : 's') + defs.join() + (material.transparent ? 'F' : '');
  material.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, shared.uniforms, u); const h = head() + '#define VJ_PREV_BONES\n#ifndef USE_SKINNING\n#undef VJ_PREV_BONES\n#endif\n';
    s.vertexShader = h + VERT; s.fragmentShader = h + (basic ? FRAG_BASIC : FRAG);
  };
  material.onBeforeRender = track; material.needsUpdate = true; info.patched = true;
  return material;
}
export default patch;
export const patchMaterial = patch;
export const isPatched = (m) => !!(m && m.__vj && m.onBeforeRender === track);
const PARAM = { ao: ['uMK', 'x'], edgeWear: ['uMK', 'y'], dirt: ['uMK', 'z'], emissiveScale: ['uMK', 'w'], wet: ['uMW', 'x'], snow: ['uMW', 'y'], dust: ['uMW', 'z'], puddles: ['uMW', 'w'], macro: ['uMT', 'x'], macroScale: ['uMT', 'y'], detail: ['uMT', 'z'], detailScale: ['uMT', 'w'], specular: ['uMS', 'x'], instanceVar: ['uMS', 'y'], shelter: ['uMS', 'z'], porosity: ['uMS', 'w'], flag: ['uFlag'] };
/** Change a numeric option at run time without a rebuild. */
export function setParam(material, name, v) { const p = PARAM[name], u = material.__vj?.uniforms; if (!p || !u) return; if (p[1]) u[p[0]].value[p[1]] = v; else u[p[0]].value = v; }

/** Lambert, Phong, Toon... from third-party GLBs become Standard once. */
const converted = new WeakMap();
export function toStandard(m) {
  let s = converted.get(m); if (s) return s;
  s = new THREE.MeshStandardMaterial({ name: m.name, color: m.color, map: m.map, normalMap: m.normalMap, emissive: m.emissive, emissiveMap: m.emissiveMap, alphaTest: m.alphaTest, transparent: m.transparent, opacity: m.opacity, side: m.side, vertexColors: m.vertexColors, roughness: 0.8, metalness: 0 });
  converted.set(m, s); return s;
}

// ------------------------------------------------------------------------------------------------ shadow caster materials
const DV = /* glsl */`
precision highp float;
${VERT_COMMON}
varying vec2 vUvA; uniform mat3 uUvT;
void main() {
  vUvA = (uUvT * vec3(uv, 1.0)).xy;
  #include <batching_vertex>
  #include <skinbase_vertex>
  #include <begin_vertex>
  #include <morphinstance_vertex>
  #include <morphtarget_vertex>
  #include <skinning_vertex>
  vec4 local = vec4(transformed, 1.0); vec4 root = vec4(0.0, 0.0, 0.0, 1.0);
  #ifdef USE_BATCHING
  local = batchingMatrix * local; root = batchingMatrix * root;
  #endif
  #ifdef USE_INSTANCING
  local = instanceMatrix * local; root = instanceMatrix * root;
  #endif
  vec4 mv = modelViewMatrix * local;
  #ifdef VJ_SWAY
  { vec3 w = (modelMatrix * local).xyz; mv.xyz += mat3(viewMatrix) * windOffset(w, (modelMatrix * root).xyz, position.y / uSwayH, uTime, uSway); }
  #endif
  gl_Position = projectionMatrix * mv;
  if (isOrthographic) gl_Position.z = max(gl_Position.z, -gl_Position.w); // pancake casters in front of the cascade
}`;
const DF = /* glsl */`
precision highp float; varying vec2 vUvA;
#ifdef VJ_CUT
uniform sampler2D uCutMap; uniform float uCut0;
#endif
void main() {
  #ifdef VJ_CUT
  if (texture2D(uCutMap, vUvA).a < uCut0) discard;
  #endif
  gl_FragColor = vec4(1.0);
}`;
const depthShared = new Map(), depthOwn = new WeakMap();
const frozen = { map: null, alphaMap: null, alphaTest: 0, displacementMap: null, displacementScale: 1, displacementBias: 0, clippingPlanes: null };
function makeDepth(sway, cut) {
  const m = new THREE.ShaderMaterial({ name: 'vj-depth', vertexShader: (sway ? '#define VJ_SWAY\n' : '') + DV, fragmentShader: (cut ? '#define VJ_CUT\n' : '') + DF, uniforms: { uUvT: { value: new THREE.Matrix3() } }, colorWrite: false, polygonOffset: true, polygonOffsetFactor: 1.25, polygonOffsetUnits: 2 });
  for (const k in frozen) Object.defineProperty(m, k, { get: () => frozen[k], set() {}, configurable: true }); // three copies these from the colour material on every draw; they would change our program
  return m;
}
/** The depth material for a caster. Opaque casters share a handful; cut-outs and swaying ones get their own. */
export function depthMaterialFor(material, object) {
  const kind = (object.isInstancedMesh ? 'i' : object.isBatchedMesh ? 'b' : object.isSkinnedMesh ? 's' : 'm') + (object.morphTargetInfluences?.length ? 'M' + object.morphTargetInfluences.length : '');
  const cut = material.alphaTest > 0 && !!material.map, sway = !!material.__vj?.sway;
  if (!cut && !sway) { let m = depthShared.get(kind); if (!m) depthShared.set(kind, m = makeDepth(false, false)); return m; }
  let set = depthOwn.get(material); if (!set) depthOwn.set(material, set = {}); let m = set[kind]; if (m) return m; m = set[kind] = makeDepth(sway, cut);
  if (cut) { m.uniforms.uCutMap = { value: material.map }; m.uniforms.uCut0 = { value: material.alphaTest * 0.9 }; material.map.updateMatrix(); m.uniforms.uUvT.value = material.map.matrix; }
  if (sway) { m.uniforms.uSway = material.__vj.uniforms.uSway; m.uniforms.uSwayH = material.__vj.uniforms.uSwayH; }
  return m;
}
