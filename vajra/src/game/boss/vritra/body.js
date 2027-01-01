// Vritra's body on the GPU: pieces bent along the spine in the vertex shader. The sculpted rings of assets/models/vritra_body.glb (rings.js), or, until they are here, a grid of tiles with a
// hide of its own (tex/). distant.js always uses the grid.
//
//   const B = new Body(G, spine)   await B.load()   scene.add(B.group)
//   B.update(alpha, camera)        upload the spine (once per rendered frame), choose tiles and levels of detail
//   B.wounds[i] {s, a, r, heat, open}   eight slots: metres behind the nape, angle round the body (0 spine, + his left), radius, 0..1 glow, 0..1 water running from it
//   B.glowAt(fn)  fn(s) -> light under the scales (rivers, thunder)      B.set({petrify, river, wet})     B.stats {tiles, triangles}
//
// Curve texture (361 x 5, RGBA32F, one texel every 0.5 m): 0 position xyz + radius, 1 frame quaternion, 2/3 the same a frame ago (motion vectors), 4 hide v coordinate, -, -, light.
// Cost: five draws in the G-buffer (near, middle and far pairs of rings, neck, tail), one shadow-only mesh. A vertex reads 10 texels, a pixel samples the hide three times plus the shared noise.
import * as THREE from 'three';
import { patch } from '../../../render/materials/patch.js';
import { SAMPLES, LEN, RING, DS, girth } from './spine.js';
import { loadRings, segments, RING_GLSL } from './rings.js';
import { RIM, RIM_GLSL, rim } from './rim.js';

export const TILE = 5.0265, NT = Math.ceil(LEN / TILE), PERIOD = Math.PI * 3.2; // two tiles to one repeat of the hide
const ROWS = 5, LODS = [{ rad: 176, seg: 44, mip: 1.6, far: 30 }, { rad: 80, seg: 18, mip: 3, far: 85 }, { rad: 32, seg: 7, mip: 4.5, far: 1e9 }], NW = 8;
const _p = new THREE.Vector3(), _f = new THREE.Frustum(), _m = new THREE.Matrix4(), _s = new THREE.Sphere(), _o = [0, 0, 0];

/** Angle x length grid. position = (angle, 0..1 along, skirt). Skirts close hairline gaps between levels of detail. */
export function tileGeometry(rad, seg, inst) {
  const g = new THREE.InstancedBufferGeometry(), W = rad + 1, H = seg + 3, pos = new Float32Array(W * H * 3), idx = []; let k = 0;
  for (let j = 0; j < H; j++) for (let i = 0; i <= rad; i++) { const z = Math.min(1, Math.max(0, (j - 1) / seg)); pos[k++] = (i / rad * 2 - 1) * Math.PI; pos[k++] = z + (j === 0 ? 0.004 : j === H - 1 ? -0.004 : 0); pos[k++] = j === 0 || j === H - 1 ? 1 : 0; }
  for (let j = 0; j < H - 1; j++) for (let i = 0; i < rad; i++) { const a = j * W + i, b = a + 1, c = a + W, d = c + 1; if ((i + j) & 1) idx.push(a, c, b, b, c, d); else idx.push(a, c, d, a, d, b); }
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setIndex(W * H > 65535 ? new THREE.BufferAttribute(new Uint32Array(idx), 1) : new THREE.BufferAttribute(new Uint16Array(idx), 1));
  g.setAttribute('aTile', new THREE.InstancedBufferAttribute(new Float32Array(inst * 4), 4).setUsage(THREE.DynamicDrawUsage)); g.instanceCount = 0; g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5); return g;
}

// ------------------------------------------------------------------------------------------------------------------------------------ GLSL
export const CURVE_GLSL = /* glsl */`
uniform highp sampler2D tCurve; uniform sampler2D tHide; uniform vec4 uWound[${NW}]; uniform vec4 uWoundB[${NW}]; uniform vec4 uSkin; uniform vec4 uHood; uniform vec4 uCurveCfg; // hood: open 0..1, -, -, -   cfg: samples - 1, 1 / DS, mip, use previous rows
attribute vec4 aTile; // first metre, length, random, wound slot or -1
vec3 scQ(vec4 q, vec3 v) { vec3 t = 2.0 * cross(q.xyz, v); return v + q.w * t + cross(q.xyz, t); }
float scS; float scA; float scR; float scH; float scL; vec2 scUv;
void scCurve(float s, int row, out vec4 pr, out vec4 q, out float slope) {
  float f = clamp(s * uCurveCfg.y, 0.0, uCurveCfg.x - 0.001); int i = int(f); float t = f - float(i);
  vec4 a = texelFetch(tCurve, ivec2(i, row), 0), b = texelFetch(tCurve, ivec2(i + 1, row), 0); pr = mix(a, b, t); slope = (b.w - a.w) * uCurveCfg.y; q = normalize(mix(texelFetch(tCurve, ivec2(i, row + 1), 0), texelFetch(tCurve, ivec2(i + 1, row + 1), 0), t));
}
/** Section of the body at s: wider than tall, belly flattened by its own weight; behind the head the ribs can spread into a hood, cupped towards his front. */
vec2 scSection(float a, float s, float r) { float c = cos(a), n = sin(a), flatk = smoothstep(-0.45, -1.0, c), k = uHood.x * smoothstep(2.5, 11.5, s) * smoothstep(28.0, 13.5, s), e = abs(n);
  vec2 p = vec2(n * 1.045, c * 0.965 + flatk * 0.10) * r; if (k > 0.001) { float rib = 0.10 * k * e * (0.5 + 0.5 * cos(s * 5.2)) * smoothstep(0.25, 0.8, e); p.x *= 1.0 + 1.30 * k; p.y *= mix(1.0, 0.40 + 0.25 * (1.0 - e), k); p.y += k * (0.30 - 1.35 * e * e * e) + rib; } return p; }
void serpent(vec3 g, out vec3 P, out vec3 N, out vec3 Q) {
  float s = aTile.x + g.y * aTile.y; scS = s; scA = g.x; vec4 pr, q; float slope; scCurve(s, 0, pr, q, slope);
  float f = clamp(s * uCurveCfg.y, 0.0, uCurveCfg.x - 0.001); int i = int(f); vec4 ex = mix(texelFetch(tCurve, ivec2(i, 4), 0), texelFetch(tCurve, ivec2(i + 1, 4), 0), f - float(i)); scL = ex.w;
  scUv = vec2(abs(g.x) * 0.31830989, -ex.x); 
#ifdef SC_SHADE
  float h = -0.16, // the shade he throws on himself starts below his scales
#else
  float h = textureLod(tHide, scUv, uCurveCfg.z).b * 0.5 - 0.05,
#endif
  k = pr.w / 3.2; scH = h; float w = 0.0;
  if (aTile.w >= 0.0) { vec4 W = uWound[int(aTile.w)]; float da = g.x - W.y; da -= 6.2831853 * floor(da / 6.2831853 + 0.5); vec2 wp = vec2(s - W.x, da * pr.w); float d = length(wp * vec2(1.25, 0.82)) / W.z; d += (textureLod(tHide, scUv * 1.7 + 0.31, 4.0).b - 0.3) * 1.1; w = 1.0 - smoothstep(0.62, 0.92, d); float rim = smoothstep(1.35, 0.95, d) * smoothstep(0.72, 0.95, d); float fi = abs(wp.x + 0.30 * sin(wp.y * 1.7 + W.x)) / (0.16 + 0.50 * max(0.0, 1.0 - wp.y * wp.y / (W.z * W.z * 0.95))); h = mix(h, -0.24 + h * 0.35 - 0.42 * smoothstep(1.5, 0.2, fi), w) + rim * 0.20; }
  float R = pr.w + h * k - g.z * 0.12 * k; vec2 c = scSection(g.x, s, R); scR = pr.w;
  vec2 d = scSection(g.x + 0.04, s, pr.w) - scSection(g.x - 0.04, s, pr.w), n = normalize(vec2(-d.y, d.x)); n *= dot(n, c) < 0.0 && uHood.x < 0.01 ? -1.0 : 1.0; if (uHood.x > 0.01) n *= dot(n, vec2(sin(g.x) * 0.4, cos(g.x))) < 0.0 && abs(sin(g.x)) < 0.9 ? -1.0 : 1.0;
  if (uHood.x > 0.001) slope = dot(scSection(g.x, s + 0.4, pr.w + slope * 0.4) - scSection(g.x, s - 0.4, pr.w - slope * 0.4), n) / 0.8;
  P = pr.xyz + scQ(q, vec3(c, 0.0)); N = scQ(q, normalize(vec3(n, -slope)));
  if (uCurveCfg.w > 0.5) { vec4 pr2, q2; scCurve(s, 2, pr2, q2, slope); vec2 c2 = scSection(g.x, s, pr2.w + h * k); Q = pr2.xyz + scQ(q2, vec3(c2, 0.0)); } else Q = P;
}`;

const FRAG_HEAD = /* glsl */`
varying vec4 vSerp; varying vec3 vSerp2; uniform vec4 uWound[${NW}]; uniform vec4 uWoundB[${NW}]; uniform vec4 uSkin; uniform vec3 uRiverCol; uniform vec4 uTurn;
float sHgt; vec3 sEm;
${RIM_GLSL}
float ridge(float n) { n = 1.0 - abs(n * 2.0 - 1.0); return n * n; }
/** Broken hide: scales gone, wet dark rock below, river light in the cracks. Everything in body space so nothing swims. */
void wound(int k, vec2 nq, vec3 Ng, vec3 T, vec3 B, inout vec3 alb, inout float rough, inout vec3 N, inout float ao) {
  vec4 W = uWound[k], X = uWoundB[k]; float da = vSerp.y - W.y; da -= 6.2831853 * floor(da / 6.2831853 + 0.5); vec2 p = vec2(vSerp.x - W.x, da * vSerp.w); float d = length(p * vec2(1.25, 0.82)) / W.z; if (d > 1.9) return;
  vec2 q = vec2(abs(vSerp.y) * 0.31830989, -vSerp2.x); vec4 n1 = texture2D(tNoise, p * 0.21 + float(k) * 0.37), n2 = texture2D(tNoise, p * 0.83 + n1.rg * 0.12); d += (textureLod(roughnessMap, q * 1.7 + 0.31, 4.0).b - 0.3) * 1.1 + (n2.r - 0.5) * 0.22;
  float m = 1.0 - smoothstep(0.78, 0.84, d), rim = smoothstep(1.35, 0.90, d) * (1.0 - m), fl = X.x, lit = X.y;
  // a tear that runs round the body, widest in the middle; finer cracks leave it and die out in the sound hide
  float wob = 0.30 * sin(p.y * 1.7 + W.x) + (n1.g - 0.45) * 0.55 + (n2.g - 0.45) * 0.16, half_ = 0.07 + 0.34 * max(0.0, 1.0 - p.y * p.y / (W.z * W.z * 0.95)), f = abs(p.x + wob), tear = smoothstep(half_, half_ * 0.45, f) * m, near_ = exp(-max(0.0, f - half_) * 2.6);
  float c1 = abs(n1.r - 0.5 + (n2.r - 0.5) * 0.25), c2 = abs(n2.g - 0.5), crack = max(smoothstep(0.030, 0.004, c1), 0.22 * smoothstep(0.030, 0.004, c2)) * smoothstep(1.75, 0.75, d);
  float run = texture2D(tNoise, vec2(p.x * 0.55 + n1.g * 0.1, p.y * 0.16 - uTime * (0.35 + 0.25 * fl))).r, swirl = texture2D(tNoise, vec2(p.x * 0.30 + uTime * 0.05, p.y * 0.22 - uTime * 0.11)).g;
  alb = mix(alb, alb * 1.30 + 0.04, rim * 0.55); rough = mix(rough, 0.9, rim * 0.6); alb *= 1.0 - 0.75 * crack * (1.0 - m);
  alb = mix(alb, mix(vec3(0.032, 0.035, 0.040), vec3(0.12, 0.105, 0.09), n2.r * n1.r * 1.8) * (1.0 - 0.8 * tear), m); rough = mix(rough, 0.14 + 0.34 * n2.g, m); ao = mix(ao, ao * (0.40 + 0.60 * smoothstep(0.0, 1.2, f)), m);
  N = normalize(mix(N, normalize(Ng + (n1.r - 0.5) * T * 1.3 + (n2.r - 0.5) * B * 1.5), m));
  float core = smoothstep(half_ * 1.05, 0.0, f); sEm += uRiverCol * lit * (tear * (0.30 + core * (0.8 + 7.0 * swirl * swirl)) + near_ * (0.24 * m + 0.06 * rim) + crack * near_ * (0.9 + 1.5 * lit)); sEm += uRiverCol * fl * m * (pow(run, 3.0) * 3.2 * (0.12 + near_) + 0.03);
}`;

export default class Body {
  constructor(G, spine) {
    this.G = G; this.spine = spine; this.group = new THREE.Group(); this.group.name = 'vritra-body'; this.group.position.set(RING.x, RING.y, RING.z);
    this.data = new Float32Array(SAMPLES * ROWS * 4); this.tex = new THREE.DataTexture(this.data, SAMPLES, ROWS, THREE.RGBAFormat, THREE.FloatType); this.tex.minFilter = this.tex.magFilter = THREE.NearestFilter; this.tex.name = 'vritra-curve';
    let v = 0; for (let i = 0; i < SAMPLES; i++) { const o = (SAMPLES * 4 + i) * 4; if (i) v += DS * 3.2 / Math.max(0.55, girth(i * DS)) / PERIOD; this.data[o] = v; } this.scaleAt = (s) => girth(s) / 3.2;
    const px = (r, g, b, a = 255) => { const t = new THREE.DataTexture(new Uint8Array([r, g, b, a]), 1, 1); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.needsUpdate = true; return t; };
    this.ph = { col: px(116, 106, 92), nrm: px(128, 128, 255), arm: px(230, 190, 70) }; this.ph.col.colorSpace = THREE.SRGBColorSpace;
    this.wounds = Array.from({ length: NW }, (_, i) => ({ s: 40 + i * 18, a: 0, r: 2.1, heat: 0, open: 0, on: false }));
    const vec = () => Array.from({ length: NW }, () => new THREE.Vector4()); this.u = { tCurve: { value: this.tex }, tHide: { value: this.ph.arm }, uWound: { value: vec() }, uWoundB: { value: vec() }, uSkin: { value: new THREE.Vector4(0, 0, 0, 0) }, uTurn: { value: new THREE.Vector4(1e6, 0, 0, 0) }, uHood: { value: new THREE.Vector4(0, 0, 0, 0) }, uRiverCol: { value: new THREE.Color(0.016, 0.062, 0.085) }, prev: { value: 0 }, ...RIM };
    this.meshes = LODS.map((l, i) => { const m = new THREE.Mesh(tileGeometry(l.rad, l.seg, NT), this._material(l)); m.name = 'vritra-lod' + i; m.frustumCulled = false; m.castShadow = false; m.receiveShadow = true; m.onBeforeRender = () => this._before(); this.group.add(m); return m; });
    const sh = this.shadow = new THREE.Mesh(tileGeometry(40, 10, NT), new THREE.MeshBasicMaterial({ colorWrite: false })); sh.name = 'vritra-shadow'; sh.frustumCulled = false; sh.castShadow = true; sh.layers.set(3); sh.customDepthMaterial = this._depth(); this.group.add(sh);
    this.stats = { tiles: 0, triangles: 0 }; this.glow = null; this.box = null; this.alpha = 0; this.sampled = 0; this.used = 0; this.lastFrame = -1; this.dead = false; this._fill();
  }
  _cfg(l) { return { value: new THREE.Vector4(SAMPLES - 1, 1 / DS, l.mip, 0) }; }
  _material(l) {
    const m = new THREE.MeshStandardMaterial({ map: this.ph.col, normalMap: this.ph.nrm, roughnessMap: this.ph.arm, metalnessMap: this.ph.arm, aoMap: this.ph.arm, roughness: 1, metalness: 0 }); m.name = 'vritra-hide'; const cfg = this._cfg(l), u = this.u;
    m.userData.cfg = cfg; return bendMaterial(m, { ...u, uCurveCfg: cfg }, { macro: 0.24, macroScale: 0.05, detail: l === LODS[0] ? 0.4 : 0, detailScale: PERIOD / 0.5, dust: 0.6, snow: 0.25, wet: 1, porosity: 0.7, instanceVar: 0, specular: 1.15 });
  }
  _depth() { return bendDepth({ ...this.u, uCurveCfg: { value: new THREE.Vector4(SAMPLES - 1, 1 / DS, 5, 0) } }); }
  /** One of our own KTX2 files, or null. */
  async texture(n, srgb) {
    const base = new URL('./tex/', import.meta.url).href;
    try { const t = await loadKtx(this.G, base + n + '.ktx2'); t.wrapS = THREE.ClampToEdgeWrapping; t.wrapT = THREE.RepeatWrapping; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.anisotropy = this.G.mat?.anisotropy || 8; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.name = n; t.needsUpdate = true; return t; } catch (e) { console.warn(`[vritra] ${n}: ${e.message}`); return null; }
  }
  /** The hide textures. Until they are here (or if they never come) he wears their average colour. */
  async load() {
    let R = null; try { R = await loadRings(this.G); } catch (e) { console.warn('[vritra] body model: ' + e.message); } if (R && !this.dead) { this._wear(R); return this; }
    const [col, nrm, arm] = await Promise.all([this.texture('vritra_body_col', true), this.texture('vritra_body_nrm'), this.texture('vritra_body_arm')]); this.maps = { col: col || this.ph.col, nrm: nrm || this.ph.nrm, arm: arm || this.ph.arm };
    for (const m of this.meshes) this.dress(m.material); this.u.tHide.value = this.maps.arm; return this;
  }
  /** The sculpted pieces take the place of the grid. Their geometry and maps belong to him, the textures to the asset store. */
  _wear(R) {
    for (const m of this.meshes) { m.removeFromParent(); m.geometry.dispose(); m.material.dispose(); } this.rings = R; this.segs = segments(); this.maps = null; this.u.tHide = { value: R.maps.arm };
    const m = new THREE.MeshStandardMaterial({ map: R.maps.col, normalMap: R.maps.nrm, roughnessMap: R.maps.arm, metalnessMap: R.maps.arm, aoMap: R.maps.arm, roughness: 1, metalness: 0, vertexColors: true }); m.name = 'vritra-rings'; this.skin = m; const cfg = this._cfg(LODS[0]); m.userData.cfg = cfg;
    bendMaterial(m, { ...this.u, uCurveCfg: cfg }, { macro: 0.20, macroScale: 0.05, detail: 0.35, detailScale: 22, dust: 0.45, snow: 0.06, wet: 1, porosity: 0.7, instanceVar: 0, specular: 1.1 }, 'vritra-rings', { head: CURVE_GLSL + RING_GLSL, call: 'ringVert(position, normal, uv, dfP, dfN, dfQ); vUvA = scUv; vSerp = vec4(scS, scA, scL, scR); vSerp2 = vec3(-scUv.y, aTile.z, aTile.w);', height: '(t.b - 0.045) * 0.9', fhead: FRAG_HEAD.replace('4.0).b - 0.3)', '4.0).b * 1.3 - 0.3)') });
    this.meshes = [R.pair[0], R.pair[1], R.pair[2], R.neck[0], R.tail[0]].map((g, i) => { const o = new THREE.Mesh(g, m); o.name = ['vritra-near', 'vritra-middle', 'vritra-far', 'vritra-neck', 'vritra-tail'][i]; o.frustumCulled = false; o.castShadow = false; o.receiveShadow = true; o.onBeforeRender = () => this._before(); this.group.add(o); return o; }); this._fill();
  }
  /** Brightness of the hide: the storm is dark and the maps are measured stone. */
  tint(k) { this.skin?.color.setScalar(k); }
  _pieces(cp, bias) {
    const D = this.data, M = this.meshes, cnt = this.cnt ||= [0, 0, 0]; let tris = 0, tiles = 0; cnt.fill(0); M[3].geometry.instanceCount = M[4].geometry.instanceCount = 0;
    for (let i = 0; i < this.segs.length; i++) {
      const g = this.segs[i], c = Math.min(SAMPLES - 1, Math.round((g.s0 + g.len / 2) / DS)) * 4, x = D[c] + RING.x, y = D[c + 1] + RING.y, z = D[c + 2] + RING.z; _s.center.set(x, y, z); _s.radius = 4.6 * g.k + g.len / 2 + 1.5; if (!_f.intersectsSphere(_s)) continue;
      const d = Math.max(0, Math.hypot(x - cp.x, y - cp.y, z - cp.z) - 4) / Math.sqrt(g.k) / bias; let w = -1; for (let k = 0; k < NW; k++) { const q = this.wounds[k]; if (q.on && q.s > g.s0 - 3.6 && q.s < g.s0 + g.len + 3.6) { w = k; break; } } let l = d < 24 ? 0 : d < 72 || (w >= 0 && d < 130) ? 1 : 2, geo, o = 0; tiles++;
      if (g.kind === 'pair') { geo = M[l].geometry; o = cnt[l]++ * 4; geo.instanceCount = cnt[l]; } else { const m = M[g.kind === 'neck' ? 3 : 4]; geo = m.geometry = this.rings[g.kind][l]; geo.instanceCount = 1; } const a = geo.attributes.aTile; a.array[o] = g.s0; a.array[o + 1] = g.len; a.array[o + 2] = (i * 0.618034) % 1; a.array[o + 3] = w; a.needsUpdate = true; tris += geo.index.count / 3;
    }
    for (let l = 0; l < 3; l++) M[l].geometry.instanceCount = cnt[l]; for (const m of M) m.visible = m.geometry.instanceCount > 0; this.stats.tiles = tiles; this.stats.triangles = tris; this.stats.lods = cnt.join('/');
  }
  dress(m) { const t = this.maps; if (!t) return; m.map = t.col; m.normalMap = t.nrm; m.roughnessMap = m.metalnessMap = m.aoMap = t.arm; }

  // ------------------------------------------------------------------------------------------------------------------------------------ frame
  /** Rows 2 and 3 are only right for the first image drawn after an update; repeated draws of a standing world must not smear. */
  _before() { const f = this.G.render?.frame ?? 0; if (f === this.lastFrame) return; this.lastFrame = f; rim(this.G); const on = this.sampled !== this.used && !this.G.render?.ctx?.cut ? 1 : 0; this.used = this.sampled; for (const m of this.meshes) m.material.userData.cfg.value.w = on; if (this.extra) for (const c of this.extra) c.value.w = on; }
  _fill() { this.tex.needsUpdate = true; const U = this.u; for (let i = 0; i < NW; i++) { const w = this.wounds[i]; U.uWound.value[i].set(w.s, w.a, w.on ? w.r : 0.001, 0); U.uWoundB.value[i].set(w.open, w.heat, 0, 0); } }
  glowAt(fn) { this.glow = fn; }
  update(alpha, camera) {
    const S = this.spine, D = this.data; S.sample(alpha, D, this.swell); this.sampled++; if (this.glow) { const o = SAMPLES * 16; for (let i = 0; i < SAMPLES; i += 1) D[o + i * 4 + 3] = this.glow(i * DS); } this._fill();
    // tiles
    const cam = camera || this.G.camera; _m.multiplyMatrices(cam.projectionMatrix, _m.copy(cam.matrixWorld).invert()); _f.setFromProjectionMatrix(_m); const cp = _p.setFromMatrixPosition(cam.matrixWorld), n = LODS.length, cnt = this.cnt ||= [0, 0, 0], bias = this.G.render?.q?.lodBias ?? 1; cnt.fill(0); let shn = 0, tris = 0;
    for (let i = 0; i < NT; i++) {
      const s0 = i * TILE, len = Math.min(TILE, LEN - s0), c = Math.min(SAMPLES - 1, Math.round((s0 + len / 2) / DS)) * 4, x = D[c] + RING.x, y = D[c + 1] + RING.y, z = D[c + 2] + RING.z; if (len <= 0.01) break; let w = -1; for (let k = 0; k < NW; k++) { const q = this.wounds[k]; if (q.on && q.s > s0 - 3.6 && q.s < s0 + len + 3.6) { w = k; break; } }
      if (S.buried?.(s0 + len / 2)) continue; const sh = this.shadow.geometry.attributes.aTile.array, so = shn * 4; sh[so] = s0; sh[so + 1] = len; sh[so + 2] = 0; sh[so + 3] = -1; shn++;
      if (this.rings) continue; _s.center.set(x, y, z); _s.radius = 6.2; if (!_f.intersectsSphere(_s)) continue; const d = Math.max(0, Math.hypot(x - cp.x, y - cp.y, z - cp.z) - 3); let l = 0; while (l < n - 1 && d > LODS[l].far * bias) l++;
      const a = this.meshes[l].geometry.attributes.aTile.array, o = cnt[l]++ * 4; a[o] = s0; a[o + 1] = len; a[o + 2] = (i * 0.618034) % 1; a[o + 3] = w;
    }
    this.shadow.geometry.instanceCount = shn; this.shadow.geometry.attributes.aTile.needsUpdate = true; if (this.rings) { this._pieces(cp, bias); return; }
    for (let l = 0; l < n; l++) { const g = this.meshes[l].geometry; g.instanceCount = cnt[l]; g.attributes.aTile.needsUpdate = true; this.meshes[l].visible = cnt[l] > 0; tris += cnt[l] * g.index.count / 3; }
    this.stats.tiles = cnt[0] + cnt[1] + cnt[2]; this.stats.triangles = tris; this.stats.lods = cnt.join('/');
  }
  set({ petrify, moss, wet } = {}) { const t = this.u.uTurn.value; if (petrify !== undefined) t.x = petrify; if (moss !== undefined) t.y = moss; if (wet !== undefined) this.u.uSkin.value.x = wet; }
  dispose() { this.group.removeFromParent(); this.dead = true; for (const m of [...this.meshes, this.shadow]) { m.geometry.dispose(); m.material.dispose(); } if (this.rings) for (const k of ['pair', 'neck', 'tail']) for (const g of this.rings[k]) g.dispose(); this.shadow.customDepthMaterial.dispose(); this.tex.dispose(); for (const k in this.ph) this.ph[k].dispose(); if (this.maps) for (const k in this.maps) this.maps[k].dispose(); }
}
/** G.assets only serves files under assets/: fetch ours and let its decoder do the rest. */
export async function loadKtx(G, url) { if (!G.assets?.ktx2) throw new Error('no KTX2 loader'); const r = await fetch(url); if (!r.ok) throw new Error('HTTP ' + r.status); const b = await r.arrayBuffer(), k = G.assets.ktx2; if (k._createTexture) { k.init?.(); return k._createTexture(b, {}); } return new Promise((ok, no) => k.parse(b, ok, no)); }

// ------------------------------------------------------------------------------------------------------------------------------------ materials
const swap = (src, a, b, what) => { if (!src.includes(a)) { console.warn('[vritra] patch.js changed, missing anchor: ' + what); return src; } return src.replace(a, () => b); };
/** Give a standard material a vertex function of its own and extra shading. o: {head (GLSL before main), call (sets vec3 dfP, dfN, dfQ: position, normal, last frame's position), fhead, hide, em} */
export function deformMaterial(m, uniforms, opts, key, o) {
  patch(m, opts); const base = m.onBeforeCompile, baseKey = m.customProgramCacheKey; m.customProgramCacheKey = () => baseKey() + key;
  m.onBeforeCompile = (s, r) => {
    base(s, r); Object.assign(s.uniforms, uniforms); let v = s.vertexShader, f = s.fragmentShader;
    v = swap(v, 'varying vec3 vRel;', (o.head || '') + '\nvarying vec4 vSerp; varying vec3 vSerp2;\nvarying vec3 vRel;', 'vertex head'); if (o.skin) v = swap(v, '#include <begin_vertex>', '#include <begin_vertex>\n  vSerp = vec4(position, 0.0); vSerp2 = vec3(0.0);', 'skinned'); else { v = swap(v, '#include <beginnormal_vertex>', 'vec3 dfP, dfN, dfQ; ' + o.call + ' vec3 objectNormal = dfN;', 'normal'); v = swap(v, 'vec4 prevLocal = vec4(transformed, 1.0);', 'transformed = dfP; vec4 prevLocal = vec4(dfQ, 1.0);', 'position'); }
    f = swap(f, 'vec3 sN, sNg, sV, sDif, sF0;', o.fhead + '\nvec3 sN, sNg, sV, sDif, sF0;', 'functions'); f = swap(f, 'rough *= t.g;', `rough *= t.g; sHgt = ${o.height || 't.b * 0.5 - 0.05'};`, 'height'); f = swap(f, '#ifdef USE_SKINNING\n  vec2 nq = vUvA * 2.0;', '#if 1\n  vec2 nq = ' + o.noise + ';', 'noise space'); f = swap(f, '// ---- weather', o.hide + '\n  // ---- weather', 'hide'); f = swap(f, 'vec3 em = emissive * uMK.w;', 'vec3 em = emissive * uMK.w + sEm;', 'emissive');
    s.vertexShader = v; s.fragmentShader = f;
  };
  return m;
}
/** A standard material that follows the spine. */
export const bendMaterial = (m, uniforms, opts, key = 'vritra', more) => deformMaterial(m, uniforms, opts, key, { head: CURVE_GLSL, call: 'serpent(position, dfP, dfN, dfQ); vUvA = scUv; vSerp = vec4(scS, scA, scL, scR); vSerp2 = vec3(-scUv.y, aTile.z, aTile.w);', fhead: FRAG_HEAD, hide: HIDE_GLSL, noise: 'vec2(vSerp.y * vSerp.w, vSerp.x)', ...more });
/** Turning to stone and river, from the tail forward: e is metres past the front. Shared by body and head. */
export const TURN_GLSL = /* glsl */`{ float st = smoothstep(-1.5, 1.5, e); if (st > 0.0) {
      float up = smoothstep(0.15, 0.8, Ng.y + (nHi.r - 0.5) * 0.9), g = luma(alb); vec3 rock = mix(vec3(g), alb, 0.35) * vec3(1.05, 1.0, 0.93) * 1.25 + 0.02; float mo = uTurn.y * up * smoothstep(0.30, 0.62, nLo.r + nHi.g * 0.3);
      rock = mix(rock, vec3(0.055, 0.085, 0.022) * (0.6 + nHi.r), mo); alb = mix(alb, rock, st); rough = mix(rough, mix(0.82, 0.95, mo), st);
      float w = uTurn.z * smoothstep(0.075, 0.02, sHgt) * (1.0 - mo); alb = mix(alb, vec3(0.03, 0.045, 0.05), w * st * 0.7); rough = mix(rough, 0.07, w * st); sEm *= 1.0 - st; sEm += uRiverCol * exp(-e * e * 0.9) * 0.9 * (0.3 + nHi.r); } }`;
const HIDE_GLSL = /* glsl */`
  sEm = vec3(0.0);
  { float along = texture2D(tNoise, vec2(vSerp.x * 0.0113, 0.31)).r, girdle = texture2D(tNoise, vec2(vSerp.x * 0.071, abs(vSerp.y) * 0.05)).g; // no two stretches of him weathered alike
    alb *= 0.80 + 0.44 * along; alb = mix(alb, alb * vec3(1.16, 1.02, 0.84), saturate(girdle * 1.6 - 0.55) * 0.6);
    float crackk = smoothstep(0.055, 0.005, sHgt); alb *= 1.0 - 0.35 * crackk;
    float belly = smoothstep(2.25, 2.6, abs(vSerp.y)); float jn = smoothstep(0.055, 0.0, sHgt), wander = texture2D(tNoise, vec2(vSerp.x * 0.19 - uTime * 0.11, vSerp.y * 0.43)).g; sEm += uRiverCol * vSerp.z * (jn * jn * (0.25 + 7.0 * wander * wander * wander) * (1.6 + 1.6 * belly) + 0.02 + 0.05 * belly * nLo.g); // light finds its way out between the scales
    if (vSerp2.z >= -0.5) { vec3 T0 = normalize(dFdx(vRel)), B0 = normalize(cross(Ng, T0)); wound(int(vSerp2.z + 0.5), nq, Ng, T0, B0, alb, rough, N, ao); }
    sEm += vjRim(N, Ng, V, ao);
    float e = vSerp.x - uTurn.x + (nLo.r - 0.5) * 9.0 + (nHi.g - 0.4) * 2.0; ${TURN_GLSL}
  }`;
/** Shadow caster for anything bent by CURVE_GLSL. */
export const bendDepth = (uniforms) => deformDepth(uniforms, '#define SC_SHADE\n' + CURVE_GLSL, 'serpent(position, dfP, dfN, dfQ);');
export function deformDepth(uniforms, head, call) {
  const m = new THREE.ShaderMaterial({ name: 'vritra-depth', colorWrite: false, polygonOffset: true, polygonOffsetFactor: 1.25, polygonOffsetUnits: 2, uniforms,
    vertexShader: `precision highp float;\n${head}\nvoid main() { vec3 dfP, dfN, dfQ; ${call} gl_Position = projectionMatrix * modelViewMatrix * vec4(dfP, 1.0); if (isOrthographic) gl_Position.z = max(gl_Position.z, -gl_Position.w); }`,
    fragmentShader: 'void main() { gl_FragColor = vec4(1.0); }' });
  const frozen = { map: null, alphaMap: null, alphaTest: 0, displacementMap: null, displacementScale: 1, displacementBias: 0, clippingPlanes: null }; for (const k in frozen) Object.defineProperty(m, k, { get: () => frozen[k], set() {}, configurable: true }); return m;
}
