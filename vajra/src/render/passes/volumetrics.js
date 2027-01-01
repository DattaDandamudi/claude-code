// Volumetric fog and light: a camera-aligned froxel volume, lit, filtered over time, integrated front to back and laid over opaque and sky pixels.
//   G.render.fog   place volumes, dust, smoke; fog for transparent shaders: see render/volumetric/volumes.js.   The mood's air: render/volumetric/air.js
//   ctx.fogVolume  the integrated atlas of this frame (sample it with fogSample from render/volumetric/glsl.js, uniforms G.render.fog.uniforms)
//
// The volume is a 2D atlas of slices (WebGL2 has no compute): one draw fills all of it, z is filtered by hand with two taps. Slices are nearly even close by and stretch with distance.
//   1 splat      instanced rectangles, additive, two targets: extra medium (boxes, spheres, dust wakes) and light of small lamps (closed-form line integral). Cost only where they are
//   2 inject     per froxel: height haze + dust + mist + splats, wind-blown 3D noise; key light through the shadow cascades and the mountains' horizon map, sky from SH through a sky-visibility map, real lights, hero spot with its shadow
//   3 temporal   reprojected by world position into last frame's volume, clipped to the 7-froxel neighbourhood
//   4 integrate  energy-conserving, front to back, as a two-level prefix scan (groups of 8 slices, then the groups): 2 draws and about 9 reads per froxel instead of one draw per slice
//   5 apply      volume + analytic haze from its far plane to the horizon, blended over hdr. hdr.a is left alone
// Texture reads per froxel on 'high' (160x90x64 = 0.92 M): inject 13 (+2 with cloud shadows), temporal 9, integrate 9. Apply: 6 per pixel, about 12 more beyond the far plane.
import * as THREE from 'three';
import { fsMaterial } from '../fullscreen.js';
import { FRAME_GLSL, COMMON, PHASE, BLUE } from '../glsl/common.js';
import { FOG_GRID, FOG_SAMPLE, FROXEL, MEDIUM, LAMP, FOG_K } from '../volumetric/glsl.js';
import { FogVolumes, Grid } from '../volumetric/volumes.js';
import { GroundMap, GROUND } from '../volumetric/ground.js';
import { SkyVis, SKYVIS } from '../volumetric/skyvis.js';
import { makeNoise3D } from '../volumetric/noise3d.js';

const MAXL = 16;
/** The mood's fog colour belongs to the dust of the near ground. Haze scatters light as it is: with distance it takes the colour of the sky and the sun behind it, so the land goes cool and its ridges part. */
const HAZE_TINT = 'vec3 hazeTint(float d) { return mix(uWarm, vec3(0.97), 0.92 * (1.0 - exp(-d / 110.0))); }\n';
const SPLAT_VS = `precision highp float;
in vec3 position; in vec4 aRect, aInfo, aA, aB, aC, aD; flat out vec4 vI, vA, vB, vC, vD;
void main() { vI = aInfo; vA = aA; vB = aB; vC = aC; vD = aD; gl_Position = vec4(mix(aRect.xy, aRect.zw, position.xy) * 2.0 - 1.0, 0.0, 1.0); }`;
const SPLAT_FS = `precision highp float; precision highp int; precision highp sampler2D; precision highp sampler3D;
flat in vec4 vI, vA, vB, vC, vD; layout(location = 0) out highp vec4 oMedium; layout(location = 1) out highp vec4 oLight;
${FRAME_GLSL}uniform highp sampler2D tBlueNoise;\n${COMMON}${PHASE}${BLUE}${FROXEL}${MEDIUM}${LAMP}
uniform vec3 uPhase;
void main() {
  ivec3 f = froxelAt(ivec2(gl_FragCoord.xy)); vec4 j = fxJitter(f); vec2 uv = (vec2(f.xy) + j.xy) / uFogGrid.xy; vec3 ray = fxRay(uv); float len = length(ray), z0 = sliceZ(float(f.z)), z1 = sliceZ(float(f.z) + 1.0);
  oMedium = vec4(0.0); oLight = vec4(0.0);
  if (vI.x < 0.5) { float px = z1 * uClip.w / uFogGrid.y; oLight.rgb = min(lampFog(ray / len, z0 * len, z1 * len, vA, vB, px * px, uPhase) * FOG_K, vec3(6e4)); return; }
  vec3 p = uCamPos + ray * mix(z0, z1, j.z), d = p - vA.xyz; float k;
  if (vI.x < 1.5) { float r = length(d) / vA.w; k = smoothstep(1.0, 1.0 - vD.x * 0.999, r); }
  else { float c = cos(vA.w), s = sin(vA.w); d = vec3(c * d.x - s * d.z, d.y, s * d.x + c * d.z); vec3 q = 1.0 - abs(d) / vC.xyz, e = smoothstep(vec3(0.0), vec3(max(vD.x, 1e-3)), q); k = e.x * e.y * e.z; }
  if (k <= 0.0) discard;
  if (vD.y > 0.0) { float n = airNoise(p + vec3(vI.z * 17.0, -vI.y, vI.z * 5.0), vI.w); k = saturate(k - (1.0 - n) * (1.0 - k) * min(vD.y, 1.0)) * patchy(n, vD.y); }
  oMedium = vB * k * FOG_K;
}`;

const INJECT = FROXEL + MEDIUM + LAMP + GROUND + SKYVIS + /* glsl */`
uniform sampler2D tSplatM, tSplatL; uniform vec4 uVL[${MAXL * 2}]; uniform vec4 uLay, uTorn, uGain; uniform vec3 uPhase, uWarm; uniform int uVLn; uniform float uSplat;
${HAZE_TINT}TERRAIN_SUN
void main() {
  ivec2 tx = ivec2(gl_FragCoord.xy); ivec3 f = froxelAt(tx); vec4 j = fxJitter(f); vec2 uv = (vec2(f.xy) + j.xy) / uFogGrid.xy;
  vec3 ray = fxRay(uv); float len = length(ray), z0 = sliceZ(float(f.z)), z1 = sliceZ(float(f.z) + 1.0), z = mix(z0, z1, j.z); vec3 rd = ray / len, p = uCamPos + ray * z;
  // ---- what is here
  vec3 g = groundAt(p.xz); float fade = 1.0 - smoothstep(0.45, 0.95, z / uFogSlice.w), fadeD = 1.0 - smoothstep(0.1, 0.55, z / uFogSlice.w), open = skyVis(p, j.wzxy); // near layers end inside the volume, the haze goes on behind it
  float n = airNoise(p, 1.0), hz = uFogDensity * exp(-max(p.y - uFogBase, 0.0) / uFogHeight) * mix(1.0, patchy(n, uTorn.x), fade);
  float dust = uLay.x * exp(-max(p.y - g.x, 0.0) * uLay.y) * patchy(n, uTorn.y * mix(0.4, 1.0, open)) * fadeD * mix(uTorn.w, 1.0, open);
  float top = (p.y - g.y) * uLay.w + (n - 0.5) * 1.1, mist = uLay.z * g.z * exp(-max(top, 0.0) * max(top, 0.0)) * patchy(n, uTorn.z) * fade; // a lid that rolls, thin above
  float st = hz + dust + mist; vec3 ss = dust * uWarm + hz * hazeTint(z * len) + vec3(mist * 0.98), lamp = vec3(0.0);
  if (uSplat > 0.5) { vec4 m = texelFetch(tSplatM, tx, 0) / FOG_K; st = max(st + m.a, st * 0.12); ss = max(ss + m.rgb, ss * 0.12); lamp = texelFetch(tSplatL, tx, 0).rgb / FOG_K; }
  // ---- what lights it
  float c = dot(rd, uSunDir), sun = sunShadowFast(p);
  #ifdef HAS_TERRAIN_SUN
  if (sun > 0.0) sun *= terrainSun(p);
  #endif
  #ifdef HAS_CLOUD_SHADOW
  sun *= cloudShadow(p);
  #endif
  vec3 L = uSunColor * (sun * mix(uGain.w, uGain.x, open) * hgDual(c, uPhase.x, uPhase.y, uPhase.z));
  float ga = uPhase.x * uPhase.z + uPhase.y * (1.0 - uPhase.z); // the sky, through the same phase function: band 0 whole, band 1 scaled by the mean cosine
  vec3 sky = max(uSH[0].rgb * 0.31831 + (uSH[1].rgb * rd.y + uSH[2].rgb * rd.z + uSH[3].rgb * rd.x) * (0.477465 * ga), vec3(0.0)); L += sky * (uGain.y * mix(uSkyCfg.y, 1.0, open));
  float px = z1 * uClip.w / uFogGrid.y, soft = px * px;
  for (int i = 0; i < uVLn; i++) lamp += lampFog(rd, z0 * len, z1 * len, uVL[i * 2], uVL[i * 2 + 1], soft, uPhase);
  int ns = int(uLightN.y);
  for (int i = 0; i < ns; i++) { vec4 l = uSpotPos[i]; vec3 d = l.xyz - p; float d2 = dot(d, d), x = d2 / (l.w * l.w); if (x >= 1.0) continue; d *= inversesqrt(d2); float cs = smoothstep(uSpotDir[i].w, uSpotCol[i].w, dot(-d, uSpotDir[i].xyz)); if (cs <= 0.0) continue; x = 1.0 - x * x;
    if (uHeroCfg.x == float(i + 1)) { vec4 h = uHeroMat * vec4(p, 1.0); vec3 q = h.xyz / h.w; if (h.w > 0.0 && all(lessThan(abs(q.xy - 0.5), vec2(0.5))) && q.z < 1.0) cs *= textureLod(tHero, vec3(q.xy, q.z - 0.0004), 0.0); }
    lamp += uSpotCol[i].rgb * (cs * x * x / (d2 + soft + 0.01) * hgDual(dot(rd, d), uPhase.x, uPhase.y, uPhase.z)); }
  L += lamp * uGain.z;
  fragColor = vec4(min(ss * L * FOG_K, vec3(6e4)), st * FOG_K);
}`;

const TEMPORAL = FROXEL + /* glsl */`
uniform highp sampler2D tNow, tHist; uniform float uAlpha;
void main() {
  ivec2 tx = ivec2(gl_FragCoord.xy); ivec3 f = froxelAt(tx), hi = ivec3(uFogGrid.xyz) - 1; vec4 c = texelFetch(tNow, tx, 0);
  vec4 m1 = c, m2 = c * c; for (int i = 0; i < 6; i++) { ivec3 o = ivec3(i == 0 ? 1 : i == 1 ? -1 : 0, i == 2 ? 1 : i == 3 ? -1 : 0, i == 4 ? 1 : i == 5 ? -1 : 0); vec4 s = texelFetch(tNow, froxelTexel(clamp(f + o, ivec3(0), hi)), 0); m1 += s; m2 += s * s; }
  m1 /= 7.0; m2 /= 7.0;
  if (uAlpha > 0.999) { fragColor = mix(m1, c, 0.3); return; }
  vec2 uv = (vec2(f.xy) + 0.5) / uFogGrid.xy; float z = sliceZ(float(f.z) + 0.5); vec4 q = uPrevViewProj * vec4(uCamPos + fxRay(uv) * z, 1.0); vec2 pv = q.xy / q.w * 0.5 + 0.5; vec2 e = 0.75 / uFogGrid.xy;
  if (q.w <= 0.0 || any(lessThan(pv, -e)) || any(greaterThan(pv, 1.0 + e)) || q.w > uFogSlice.w) { fragColor = mix(m1, c, 0.15); return; }
  vec4 h = volAt(tHist, pv, q.w), sd = sqrt(max(m2 - m1 * m1, vec4(0.0))), r = sd * 1.5 + m1 * 0.06, hc = clamp(h, min(m1 - r, c), max(m1 + r, c));
  // disagreement beyond the box means the light or the medium really changed: follow it faster
  vec4 dv = abs(h - hc) / (abs(h) + abs(hc) + 1e-6); float a = mix(uAlpha, max(uAlpha, 0.3), saturate(max(max(dv.r, dv.g), max(dv.b, dv.a)) * 3.0 - 0.1));
  fragColor = mix(hc, c, a);
}`;

const STEP = /* glsl */`
/** One slice in front of what follows: s in-scattered per metre, extinction in a (both x FOG_K), d metres. Hillaire's analytic integral, so thick slices neither gain nor lose light. */
void march(inout vec4 acc, vec4 s, float d) { float e = s.a / FOG_K, t = exp(-e * d); acc.rgb += acc.a * s.rgb * (e > 1e-6 ? (1.0 - t) / e : d); acc.a *= t; }
float rayLen(ivec2 f) { return length(vec3(((vec2(f) + 0.5) / uFogGrid.xy * 2.0 - 1.0) * uClip.zw, 1.0)); }
`;
const GROUPS = FOG_GRID + STEP + /* glsl */`
uniform highp sampler2D tNow;
void main() { ivec3 f = froxelAt(ivec2(gl_FragCoord.xy)); float len = rayLen(f.xy); vec4 a = vec4(0.0, 0.0, 0.0, 1.0); int g = f.z - (f.z & 7); float z0 = sliceZ(float(g));
  for (int k = g; k <= f.z; k++) { float z1 = sliceZ(float(k + 1)); march(a, texelFetch(tNow, froxelTexel(ivec3(f.xy, k)), 0), (z1 - z0) * len); z0 = z1; } fragColor = a; }`;
const SCAN = FOG_GRID + /* glsl */`
uniform highp sampler2D tNow;
void main() { ivec3 f = froxelAt(ivec2(gl_FragCoord.xy)); vec4 a = vec4(0.0, 0.0, 0.0, 1.0); int g = f.z >> 3;
  for (int i = 0; i <= g; i++) { vec4 s = texelFetch(tNow, froxelTexel(ivec3(f.xy, i < g ? i * 8 + 7 : f.z)), 0); a.rgb += a.a * s.rgb; a.a *= s.a; } fragColor = a; }`;

const APPLY = FOG_SAMPLE + /* glsl */`
uniform vec3 uPhase, uWarm; uniform vec4 uGain; uniform float uJit;
#define SKY_HAZE 0.3
#define HAZE_END 160.0
${HAZE_TINT}TERRAIN_SUN
float farSun(vec3 p) { float s = 1.0;
  #ifdef HAS_TERRAIN_SUN
  s *= terrainSun(p);
  #endif
  #ifdef HAS_CLOUD_SHADOW
  s *= cloudShadow(p);
  #endif
  return s; }
float below(float y) { y -= uFogBase; return y < 0.0 ? y : uFogHeight * (1.0 - exp(-y / uFogHeight)); } // integral of the height profile
void main() {
  float z = texture(tLinDepth, vUv).r; bool sky = z > uClip.y * 0.98; vec2 b = blue2(gl_FragCoord.xy, 5) - 0.5, b2 = blue2(gl_FragCoord.xy, 29) - 0.5;
  // a dithered lookup hides the froxel grid; temporal AA turns it into a wide smooth filter
  float zz = min(z, uFogSlice.w); zz = max(sliceZ(zSlice(zz) + b2.x * uJit), 0.0); vec4 v = fogSample(vUv + uJitter.xy + b * uJit / uFogGrid.xy, min(zz, z));
  if (z > uFogSlice.w) {
    vec3 ray = viewRay(vUv); float len = length(ray), z1 = sky ? 2600.0 : z;
    if (sky) { // the sky model already holds the air up to space: behind it only dust, mist and a share of the height haze may add to it, or every blue evening turns to milk
      float y = ray.y * uFogSlice.w, h = uFogDensity * uFogSlice.w * len * (abs(y) > 0.05 ? (below(uCamPos.y + y) - below(uCamPos.y)) / y : exp(-max(uCamPos.y - uFogBase, 0.0) / uFogHeight)), o = max(-log(max(v.a, 1e-5)), 1e-5);
      float t = exp(-max(o - h * (1.0 - SKY_HAZE), o * 0.08)); v.rgb *= (1.0 - t) / max(1.0 - v.a, 1e-5); v.a = t; }
    float y0 = uCamPos.y + ray.y * uFogSlice.w, y1 = uCamPos.y + ray.y * z1, dy = y1 - y0; vec3 rd = ray / len;
    float far = z1 - uFogSlice.w; // the sky pass has put air in front of the land too (aerial perspective): the near haze thins out into it over a few hundred metres instead of being counted twice
    float od = uFogDensity * (SKY_HAZE * far + (sky ? 0.0 : (1.0 - SKY_HAZE) * HAZE_END * (1.0 - exp(-far / HAZE_END)))) * len * (abs(dy) > 0.05 ? (below(y1) - below(y0)) / dy : exp(-max(y0 - uFogBase, 0.0) / uFogHeight)), T = exp(-od);
    float s = 1.0; // shafts in the distance: three looks at the mountains' and the clouds' shadows along the rest of the way
    #if defined(HAS_TERRAIN_SUN) || defined(HAS_CLOUD_SHADOW)
    { vec3 a = uCamPos + ray * uFogSlice.w, e = ray * (min(z1, 1500.0) - uFogSlice.w); s = (farSun(a + e * (0.12 + 0.1 * b.x)) + farSun(a + e * (0.4 + 0.2 * b.y)) + farSun(a + e * (0.75 + 0.2 * b2.y))) / 3.0; }
    #endif
    vec3 L = envSpecular(normalize(vec3(rd.x, max(rd.y, 0.035), rd.z)), 0.45) * uGain.y + uSunColor * (0.5 * s * uGain.x * hgDual(dot(rd, uSunDir), uPhase.x, uPhase.y, uPhase.z));
    v.rgb += v.a * (1.0 - T) * L * hazeTint(z1 * len); v.a *= T;
  }
  fragColor = v;
}`;

export default class VolumetricsPass {
  static id = 'volumetrics'; static stage = 'atmosphere'; static order = 200; static provides = ['fog'];
  constructor(p, G) {
    this.p = p; this.G = G; this.fog = p.fog = new FogVolumes(p, G); this.grid = new Grid(); this.ground = new GroundMap(G); this.sky = new SkyVis(p, G); this.noise = makeNoise3D(); this.age = 0; this.i = 0; this.adv = [new THREE.Vector3(), new THREE.Vector3()]; this.pt = null; this.on = true;
    const v3 = () => ({ value: new THREE.Vector3() }), v4 = () => ({ value: new THREE.Vector4() }), V = { ...this.fog.uniforms }; this.uVL = { value: Array.from({ length: MAXL * 2 }, () => new THREE.Vector4()) };
    const M = (this.M = { ...V, tN3: { value: this.noise }, uAdvA: { value: this.adv[0] }, uAdvB: { value: this.adv[1] }, uPhase: v3(), uWarm: v3(), uGain: v4(), uLay: v4(), uTorn: v4(), uVL: this.uVL, uVLn: { value: 0 }, uSplat: { value: 0 }, tSplatM: { value: null }, tSplatL: { value: null }, ...this.ground.uniforms, ...this.sky.uniforms, tNow: { value: null }, tHist: { value: null }, uAlpha: { value: 1 }, uJit: { value: 0.9 } });
    this.cache = new Map(); this.mTemporal = fsMaterial({ name: 'fog-temporal', frag: TEMPORAL, uniforms: M }); this.mGroups = fsMaterial({ name: 'fog-groups', frag: GROUPS, uniforms: M }); this.mScan = fsMaterial({ name: 'fog-scan', frag: SCAN, uniforms: M });
    const s = (this.mSplat = new THREE.RawShaderMaterial({ name: 'fog-splat', glslVersion: THREE.GLSL3, vertexShader: SPLAT_VS, fragmentShader: SPLAT_FS, uniforms: { ...M, tBlueNoise: { value: p.blueNoise } }, depthTest: false, depthWrite: false, transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor, side: THREE.DoubleSide })); s.toneMapped = false;
    this.mesh = new THREE.Mesh(this.fog.geo, s); this.mesh.frustumCulled = false; this.mesh.matrixAutoUpdate = this.mesh.matrixWorldAutoUpdate = false; this.scene = new THREE.Scene(); this.scene.matrixWorldAutoUpdate = false; this.scene.add(this.mesh); this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); this.cam.matrixAutoUpdate = this.cam.matrixWorldAutoUpdate = false;
  }
  enabled(q) { const on = q.volumetric > 0 && this.on; if (!on) this.fog.uniforms.uFogPx.value.z = 0; return on; } // transparent shaders read z: no volume, no stale fog on them
  /** The volumetric setting (1 low, 2 normal, 3 best) works on top of the preset's own resolution. */
  tier(q) {
    const l = q.volumetric | 0, r = q.volumeRes || [160, 90, 64], k = l <= 1 ? [Math.min(r[0], 96), Math.min(r[1], 54), Math.min(r[2], 40)] : l >= 3 ? [Math.max(r[0], 192), Math.max(r[1], 108), Math.max(r[2], 96)] : r, size = this.p.size;
    const h = k[1], w = Math.round(Math.min(k[0] * 1.6, Math.max(k[0] * 0.5, h * (size.W || 16) / (size.H || 9))) / 4) * 4, vox = k[0] * k[1] * k[2]; this.caps = { lights: vox < 2e5 ? 4 : vox < 6e5 ? 8 : vox < 1.5e6 ? 12 : 16, lamps: vox < 2e5 ? 90 : vox < 6e5 ? 250 : 600, instances: vox < 2e5 ? 700 : vox < 6e5 ? 1800 : 4096, terrain: l >= 2, plumes: false };
    return [w, h, Math.round(k[2] / 8) * 8, vox < 2e5 ? 120 : vox < 1.5e6 ? 160 : 200];
  }
  targets(q) {
    const t = this.tier(q); if (!this.grid.set(...t) && this.A) return; const g = this.grid, N = THREE.NearestFilter, o = { size: [g.W, g.H], type: THREE.HalfFloatType }, P = this.p; for (const n of ['fogA', 'fogH0', 'fogH1', 'fogAcc', 'fogSplat']) P.releaseRT(n);
    this.A = P.createRT('fogA', { ...o, filter: N }); this.H = [P.createRT('fogH0', o), P.createRT('fogH1', o)]; this.Acc = P.createRT('fogAcc', o); this.Sp = P.createRT('fogSplat', { ...o, filter: N, count: 2 }); this.M.tSplatM.value = this.Sp.textures[0]; this.M.tSplatL.value = this.Sp.textures[1]; this.age = 0;
  }
  quality() { this.want = true; }
  resize() { this.want = true; }
  restored() { this.age = 0; this.sky.dirty = true; }
  /** Shaders that want the long shadows: the world's mountain horizon map and the cloud pass's shadow map join in when they exist. */
  variant(name, src, rich, extra) {
    const T = rich ? this.G.world?.terrain?.sun : null, c = rich ? this.p.get('clouds') : null, C = c?.__on && c.shadowGLSL && c.S ? c : null, k = name + (T ? 1 : 0) + (C ? 1 : 0); let m = this.cache.get(k);
    if (!m) { m = fsMaterial({ name, frag: src.replace('TERRAIN_SUN', () => (T ? T.glsl : '') + (C ? C.shadowGLSL : '')), uniforms: { ...this.M, ...(T ? T.uniforms : {}), ...(C ? C.S : {}) }, defines: { HAS_TERRAIN_SUN: !!T, HAS_CLOUD_SHADOW: !!C } }); extra?.(m); this.cache.set(k, m); } return m;
  }
  /** Real lights the renderer chose this frame, read back from its uniform block; the world's lamp handles behind them are marked so they are not splatted too. */
  pickLights() {
    const U = this.p.ubo, D = U.data, a = U.at.uPointPos, b = U.at.uPointCol, n = D[U.at.uLightN], real = this.G.world?.lights?.real, F = this.p.frame, out = this.uVL.value; let k = 0;
    for (let i = 0; i < n && k < this.caps.lights; i++) { const x = D[a + i * 4], y = D[a + i * 4 + 1], z = D[a + i * 4 + 2]; let s = null; if (real) for (const l of real) if (l.visible && Math.abs(l.position.x - x) < 1e-3 && Math.abs(l.position.y - y) < 1e-3 && Math.abs(l.position.z - z) < 1e-3) { s = l.userData.slot; break; }
      if (s?.cluster) continue; if (s) s.__vol = F; out[k * 2].set(x, y, z, D[a + i * 4 + 3]); out[k * 2 + 1].set(D[b + i * 4], D[b + i * 4 + 1], D[b + i * 4 + 2], D[b + i * 4 + 3]); k++; }
    this.M.uVLn.value = k;
  }
  render(ctx) {
    if (this.want || !this.A) { this.want = false; this.targets(ctx.q); } const p = this.p, r = p.renderer, G = this.G, M = this.M, g = this.grid, s = ctx.env.state, t = G.time.t; let dt = this.pt === null ? 0 : t - this.pt; if (dt < 0 || dt > 0.5) dt = 0; this.pt = t; ctx.fogDt = dt;
    if (ctx.cut) this.age = 0; const c = this.sky.update(ctx); if (c && this.sky.draws === 1) this.age = 0; this.ground.update(ctx.cameraPos, ctx.cut);
    // wind carries the noise; the finer octave runs a little ahead and rises, so the pattern churns and never just slides
    const w = s.wind, A = this.adv[0], B = this.adv[1], ka = dt / 41, kb = dt / 9.7, wr = (v) => v - Math.floor(v); A.set(wr(A.x - w[0] * 0.55 * ka), wr(A.y - 0.06 * ka), wr(A.z - w[2] * 0.55 * ka)); B.set(wr(B.x - (w[0] * 0.75 + 0.08) * kb), wr(B.y - 0.16 * kb), wr(B.z - (w[2] * 0.75 - 0.06) * kb));
    this.pickLights(); g.write(this.fog.uniforms, ctx.res.x, ctx.res.y, true); this.caps.plumes = !!p.get('localfog')?.__on; const n = this.fog.update(ctx, dt, g, this.caps), a = this.fog.air, f = s.fogColor, m = Math.max(f[0], f[1], f[2], 1e-3);
    M.uPhase.value.set(a.fwd, a.back, a.mix); M.uGain.value.set(a.sun, a.sky, a.lamp, a.shaft); M.uLay.value.set(a.dust, 1 / a.dustH, a.mist, 1 / Math.max(a.mistH, 0.1)); M.uTorn.value.set(a.haze, a.dustTorn, a.mistTorn, a.indoor); M.uWarm.value.set(0.97 * (1 + (f[0] / m - 1) * a.warm), 0.97 * (1 + (f[1] / m - 1) * a.warm), 0.97 * (1 + (f[2] / m - 1) * a.warm)); M.uSplat.value = n ? 1 : 0;
    if (n) { r.setRenderTarget(this.Sp); r.clear(true, false, false); r.render(this.scene, this.cam); }
    const T = this.caps.terrain; ctx.fs(this.variant('fog-inject', INJECT, T), this.A);
    const H = this.H[this.i], O = this.H[(this.i ^= 1)]; M.tNow.value = this.A.texture; M.tHist.value = H.texture; M.uAlpha.value = Math.max(1 / (this.age + 1), Math.min(0.14, 0.065 * Math.max(1, ctx.dt * 60))); this.age++; ctx.fs(this.mTemporal, O);
    M.tNow.value = O.texture; ctx.fs(this.mGroups, this.A); M.tNow.value = this.A.texture; ctx.fs(this.mScan, this.Acc); this.lit = O;
    this.fog.uniforms.tFog.value = ctx.fogVolume = this.Acc.texture; ctx.fogLit = O.texture;
    const o = this.variant('fog-apply', APPLY, T, over); o.blendDst = this.only ? THREE.ZeroFactor : THREE.SrcAlphaFactor; ctx.fs(o, ctx.hdrRT); // only = true: debug, the air without the scene
  }
  debugState() { return { grid: [this.grid.w, this.grid.h, this.grid.n], ...this.fog.stats }; }
  dispose() { this.noise.dispose(); this.ground.dispose(); this.sky.dispose(); this.fog.dispose(); }
}
/** result = fog + scene x transmittance; destination alpha untouched. */
export const over = (m) => { m.blending = THREE.CustomBlending; m.blendEquation = m.blendEquationAlpha = THREE.AddEquation; m.blendSrc = THREE.OneFactor; m.blendDst = THREE.SrcAlphaFactor; m.blendSrcAlpha = THREE.ZeroFactor; m.blendDstAlpha = THREE.OneFactor; m.transparent = true; };
