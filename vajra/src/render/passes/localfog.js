// Fine smoke and heat: what is too thin for the froxel volume. Both only cost something while a plume or a hot place is on screen.
//   plumes   threads of incense and smoke over fires, G.render.fog.addPlume(). One instanced draw of bounding boxes at render resolution; each pixel marches only the stretch of its ray that
//            passes the thread. Lit from the froxel volume (its scattering divided by its density is exactly the light that air sends to the camera there), so shafts, lamps and shadows agree.
//   heat     shimmer, G.render.fog.addHeat(). Handed to passes/heat.js when that runs; without it a full-screen copy here bends the image behind hot air, the nearest slag and fire lights included.
// Runs after volumetrics, before the transparent stage. 12 steps of about 5 reads for covered pixels only; the shimmer is one full-screen copy with 1 read, plus 3 where the air is hot.
import * as THREE from 'three';
import { fsMaterial } from '../fullscreen.js';
import { FRAME_GLSL, COMMON, BLUE } from '../glsl/common.js';
import { FOG_SAMPLE, MEDIUM } from '../volumetric/glsl.js';

const MAXP = 8, MAXH = 6, _v = new THREE.Vector3();
const VS = `precision highp float; precision highp int;
in vec3 position; in vec4 aP, aQ, aC; flat out vec4 vP, vQ, vC; flat out vec2 vHw;
${FRAME_GLSL}
void main() { vP = aP; vQ = aQ; vC = aC; float r = aQ.x * 8.0; vHw = vec2(r * 1.6 + 0.12 + aP.w * 0.06, aP.w * aP.w * 0.022); vec2 w = uWind.xz * vHw.y; vec2 lo = min(w, vec2(0.0)) - vHw.x, hi = max(w, vec2(0.0)) + vHw.x; vec3 q = position + 0.5;
  gl_Position = uProjJ * uView * vec4(aP.xyz + vec3(mix(lo.x, hi.x, q.x), q.y * aP.w, mix(lo.y, hi.y, q.z)), 1.0); }`;
const FS = `precision highp float; precision highp int; precision highp sampler2D; precision highp sampler3D;
flat in vec4 vP, vQ, vC; flat in vec2 vHw; layout(location = 0) out highp vec4 fragColor;
${FRAME_GLSL}uniform highp sampler2D tBlueNoise, tLinDepth, tLitVol;\n${COMMON}${BLUE}${FOG_SAMPLE}${MEDIUM}
const float STEPS = 12.0;
float rad(float h) { return vQ.x * (1.0 + 6.5 * pow(h, 1.35)); }
vec2 axis(float y, float h) { float k = smoothstep(0.08, 0.8, h), t = vQ.z; // rises as a straight thread, then starts to wander
  return uWind.xz * (vHw.y * h * h) + k * (0.05 + 0.055 * vP.w) * vec2(sin(y * 2.3 - t * 2.3 + vQ.w * 40.0) + 0.5 * sin(y * 5.1 - t * 5.1 + vQ.w * 9.0), cos(y * 1.9 - t * 1.9 + vQ.w * 71.0) + 0.5 * sin(y * 4.3 - t * 4.3)) * 0.6; }
void main() {
  vec2 uv = gl_FragCoord.xy * uRes.zw; vec3 ray = viewRay(uv); float zs = texelFetch(tLinDepth, ivec2(gl_FragCoord.xy), 0).r; vec3 o = uCamPos - vP.xyz; float hs = max(dot(ray.xz, ray.xz), 1e-4);
  // depths where the ray passes the thread: closest approach to the axis at that height, refined twice. z is view depth
  float zc = max(-dot(o.xz, ray.xz) / hs, 0.0), r = rad(0.5); for (int i = 0; i < 2; i++) { float y = clamp(o.y + ray.y * zc, 0.0, vP.w), h = y / vP.w; zc = max(-dot(o.xz - axis(y, h), ray.xz) / hs, 0.0); r = rad(h); }
  float w = min((r * 2.4 + 0.03) / sqrt(hs), 6.0), a = max(zc - w, 0.05), b = min(zc + w, zs);
  if (abs(ray.y) > 1e-4) { float y0 = -o.y / ray.y, y1 = (vP.w - o.y) / ray.y; a = max(a, min(y0, y1)); b = min(b, max(y0, y1)); } else if (o.y < 0.0 || o.y > vP.w) discard;
  if (b <= a) discard;
  float len = length(ray), dz = (b - a) / STEPS, z = a + dz * blue2(gl_FragCoord.xy, 11).x; vec4 acc = vec4(0.0, 0.0, 0.0, 1.0); float zm = 0.0, wm = 0.0;
  for (float i = 0.0; i < STEPS; i += 1.0, z += dz) {
    vec3 q = o + ray * z; float h = q.y / vP.w; if (h <= 0.0 || h >= 1.0) continue; float R = rad(h), k = smoothstep(0.1, 0.65, h); vec2 d = q.xz - axis(q.y, h); if (dot(d, d) > R * R * 7.0) continue;
    vec3 np = vec3(q.x, q.y - vQ.z, q.z) + vQ.w * 13.0; vec4 n = vec4(textureLod(tN3, np * 0.42, 0.0).rg, textureLod(tN3, np.zxy * 0.42 + 0.37, 0.0).rg); d += (n.yw - 0.5) * R * 2.2 * k;
    float f = textureLod(tN3, np * vec3(1.3, 0.75, 1.3), 0.0).g, e = dot(d, d) / (R * R), den = exp(-e * 2.2) * vQ.y * 2.2 * pow(vQ.x / R, 1.05) * smoothstep(0.0, 0.03, h) * (1.0 - h) * mix(1.0, smoothstep(0.25, 0.8, f) * 2.2, k); if (den < 1e-3) continue;
    vec4 s = volAt(tLitVol, uv, z); vec3 L = s.rgb / max(s.a, 1e-4); float t = exp(-den * dz * len), sc = acc.a * (1.0 - t); acc.rgb += sc * L * vC.rgb * (0.75 + 0.25 * exp(-den * R)); acc.a *= t; zm += z * sc; wm += sc; }
  if (wm < 1e-4) discard; acc.a = mix(1.0, acc.a, vC.a); acc.rgb *= vC.a; vec4 fr = fogSample(uv, zm / wm); fragColor = vec4(acc.rgb * fr.a + fr.rgb * (1.0 - acc.a), acc.a); // the haze in front of the smoke stays in front
}`;
const HEAT = /* glsl */`
uniform vec4 uHeatP[${MAXH}], uHeatS[${MAXH}]; uniform int uHeatN; uniform highp sampler3D tN3; uniform float uT;
void main() {
  float z = texture(tLinDepth, vUv).r; vec3 ray = viewRay(vUv); vec2 off = vec2(0.0); float near = 1e9;
  for (int i = 0; i < uHeatN; i++) {
    vec3 c = uHeatP[i].xyz - uCamPos, s = uHeatS[i].xyz, iv = 1.0 / (ray + vec3(1e-5)), a = (c - s) * iv, b = (c + s) * iv, lo = min(a, b), hi = max(a, b); float t0 = max(max(lo.x, max(lo.y, lo.z)), 0.1), t1 = min(min(hi.x, min(hi.y, hi.z)), z); if (t1 <= t0) continue;
    vec3 m = ray * (0.5 * (t0 + t1)) - c, q = 1.0 - abs(m) / s; float k = smoothstep(0.0, 0.7, q.x) * smoothstep(0.0, 0.7, q.z) * smoothstep(0.0, 0.8, 0.5 - 0.5 * m.y / s.y) * uHeatP[i].w * saturate((t1 - t0) / (s.x + s.z)) * smoothstep(0.0, 1.5, z - t0);
    if (k < 0.01) continue; vec3 p = uHeatP[i].xyz + m; float t = uT * 1.7; vec2 n = vec2(textureLod(tN3, vec3(p.x, p.y - t, p.z) * vec3(0.9, 0.42, 0.9), 0.0).g, textureLod(tN3, vec3(p.z, p.y - t * 1.13, p.x) * vec3(0.8, 0.38, 0.8) + 0.31, 0.0).g) - 0.5;
    off += n * k * vec2(1.0, 0.6) * 0.016 / max(t0, 1.0) * min(z - t0, 4.0); near = min(near, t0); }
  vec2 uv = vUv + off / vec2(uClip.z, uClip.w) * 0.5; if (off != vec2(0.0) && textureLod(tLinDepth, uv, 0.0).r < near) uv = vUv; fragColor = textureLod(tHdr, uv, 0.0);
}`;
export default class LocalFogPass {
  static id = 'localfog'; static stage = 'atmosphere'; static order = 210;
  constructor(p, G) {
    this.p = p; this.G = G; const b = new THREE.BoxGeometry(1, 1, 1), g = (this.geo = new THREE.InstancedBufferGeometry()); g.setAttribute('position', b.attributes.position); g.setIndex(b.index); this.at = ['aP', 'aQ', 'aC'].map((n) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(MAXP * 4), 4); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(n, a); return a; }); g.instanceCount = 0;
    this.scene = new THREE.Scene(); this.scene.matrixWorldAutoUpdate = false; this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); this.cam.matrixAutoUpdate = this.cam.matrixWorldAutoUpdate = false; this.mesh = null; this.sort = []; this.hot = []; this.fwd = new Map(); this.fr = new THREE.Frustum(); this.sph = new THREE.Sphere(); this.stats = { plumes: 0, heat: 0 };
  }
  enabled(q) { return q.volumetric >= 2 && !!this.p.fog && this.p.fog.uniforms.tFog.value !== undefined && !!this.p.get('volumetrics')?.enabled(q); }
  build() {
    const F = this.p.fog.uniforms, M = this.p.get('volumetrics').M, U = (this.U = { ...F, tN3: M.tN3, uAdvA: M.uAdvA, uAdvB: M.uAdvB, tBlueNoise: { value: this.p.blueNoise }, tLinDepth: { value: null }, tLitVol: { value: null } });
    const m = (this.mat = new THREE.RawShaderMaterial({ name: 'smoke-plumes', glslVersion: THREE.GLSL3, vertexShader: VS, fragmentShader: FS, uniforms: U, depthTest: false, depthWrite: false, side: THREE.BackSide, transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.SrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor })); m.toneMapped = false;
    this.mesh = new THREE.Mesh(this.geo, m); this.mesh.frustumCulled = false; this.mesh.matrixAutoUpdate = this.mesh.matrixWorldAutoUpdate = false; this.scene.add(this.mesh);
    const v = () => ({ value: Array.from({ length: MAXH }, () => new THREE.Vector4()) }); this.H = { uHeatP: v(), uHeatS: v(), uHeatN: { value: 0 }, uT: { value: 0 }, tN3: M.tN3 }; this.mHeat = fsMaterial({ name: 'heat-shimmer', frag: HEAT, uniforms: this.H });
  }
  sees(x, y, z, r) { this.sph.center.set(x, y, z); this.sph.radius = r; return this.fr.intersectsSphere(this.sph); }
  render(ctx) {
    if (!this.mesh) this.build(); const p = this.p, F = p.fog, cam = ctx.cameraPos, t = this.G.time.t; this.fr.setFromProjectionMatrix(ctx.viewProj);
    // smoke, far to near
    const S = this.sort; S.length = 0; for (const v of F.plumes) { if (v.k < 0.01) continue; v.__d = v.pos.distanceTo(cam); if (v.__d < 60 && this.sees(v.pos.x, v.pos.y + v.height / 2, v.pos.z, v.height * 0.7)) S.push(v); } S.sort((a, b) => a.__d - b.__d); if (S.length > MAXP) S.length = MAXP; S.reverse(); const n = (this.stats.plumes = S.length), [A, B, C] = this.at.map((a) => a.array);
    for (let i = 0; i < n; i++) { const v = S[i], o = i * 4, c = v.color; A[o] = v.pos.x; A[o + 1] = v.pos.y; A[o + 2] = v.pos.z; A[o + 3] = v.height; B[o] = v.radius; B[o + 1] = v.density; B[o + 2] = (v.rise * t) % 997; B[o + 3] = v.seed; C[o] = c[0]; C[o + 1] = c[1]; C[o + 2] = c[2]; C[o + 3] = v.k * Math.min(1, (60 - v.__d) / 12); }
    if (n) { for (const a of this.at) a.needsUpdate = true; this.geo.instanceCount = n; this.U.tLinDepth.value = ctx.linDepth; this.U.tLitVol.value = ctx.fogLit; p.renderer.setRenderTarget(ctx.hdrRT); p.renderer.render(this.scene, this.cam); }
    // heat. Where the post chain has its own pass for bent light, it draws (and finds the fires itself): only the places asked for by hand are passed on
    const W = p.get('heat'); if (W?.__on && W.haze) { const M = this.fwd; for (const v of F.heats) { let h = M.get(v); if (!h) M.set(v, (h = W.haze({ pos: v.pos.toArray(), radius: Math.max(v.size[0], v.size[2]) / 2, height: v.size[1], strength: 0 }))); h.move(v.pos); h.strength = v.strength * v.k; } for (const [v, h] of M) if (!F.heats.includes(v)) { h.stop(0.3); M.delete(v); } this.stats.heat = M.size; return; }
    const H = this.hot; H.length = 0; const add = (x, y, z, sx, sy, sz, k) => { const d = Math.hypot(x - cam.x, y + sy - cam.y, z - cam.z); if (d > 34 || k < 0.02 || !this.sees(x, y + sy, z, Math.max(sx, sy, sz) * 1.5)) return; H.push({ x, y: y + sy, z, sx, sy, sz, k: k * Math.min(1, (34 - d) / 10), d }); };
    for (const v of F.heats) add(v.pos.x, v.pos.y, v.pos.z, v.size[0] / 2, v.size[1] / 2, v.size[2] / 2, v.k * v.strength); const L = this.G.world?.lights?.list; if (L) for (const l of L) if (l.k > 0.1 && !l.cell && (l.type === 'slag' || (l.type === 'fire' && l.size > 0.5)) && Math.abs(l.pos.x - cam.x) + Math.abs(l.pos.z - cam.z) < 48) { if (l.type === 'slag') add(l.pos.x, l.pos.y, l.pos.z, 2.2, 1.3, 2.2, 0.8 * l.k); else add(l.pos.x, l.pos.y + l.size * 0.5, l.pos.z, l.size * 0.6, l.size * 1.1, l.size * 0.6, l.k); }
    H.sort((a, b) => a.d - b.d); const m = (this.stats.heat = Math.min(H.length, MAXH)); if (m) { for (let i = 0; i < m; i++) { const h = H[i]; this.H.uHeatP.value[i].set(h.x, h.y, h.z, h.k); this.H.uHeatS.value[i].set(h.sx, h.sy, h.sz, 0); } this.H.uHeatN.value = m; this.H.uT.value = t % 600; ctx.fs(this.mHeat, ctx.hdrTarget); ctx.swap(); }
  }
  debugState() { return this.stats; }
  dispose() { this.geo.dispose(); this.mat?.dispose(); }
}
