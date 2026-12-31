// Lighting state, mood tweens and image-based lighting.
//   G.render.env.set({ sunDir:[x,y,z], sunColor:[1,.7,.4], sunIntensity:6, ... }, seconds)   tween to a mood (any subset of keys; unknown numeric/array keys tween too)
//   G.render.env.state                  current values (read only)
//   G.render.env.flash([r,g,b], seconds)  lightning: adds to the ambient at once, without rebuilding the cube
//   G.render.env.setSkyRenderer(fn)     fn({ fs, target, face, basis, size, ctx }) draws HDR sky radiance into one cube face:
//                                       world dir = normalize(basis * vec3(ndc.xy, 1)), basis is a Matrix3; call info.fs(material, info.target). null restores the basic sky.
//   G.render.env.invalidate()           sky changed: rebuild cube + SH over the next frames.   refreshNow(): all at once (loading, harness, camera cut)
// Directions point TO the body. Intensities are irradiance at normal incidence (Lambert reflects albedo / PI * E), sky radiance is in the same units.
import * as THREE from 'three';
import { fsMaterial } from './fullscreen.js';
import { SKY } from './glsl/sky.js';

const norm = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const dirFrom = (azimuthDeg, elevationDeg) => { const a = azimuthDeg * Math.PI / 180, e = elevationDeg * Math.PI / 180; return [Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e)]; }; // azimuth clockwise from north (-Z)
/** Black-body colour, linear sRGB, max channel 1. */
export function kelvin(k) {
  const t = k / 100, c = new THREE.Color(); const cl = (v) => Math.min(255, Math.max(0, v)) / 255;
  c.setRGB(t <= 66 ? 1 : cl(329.698727446 * Math.pow(t - 60, -0.1332047592)), t <= 66 ? cl(99.4708025861 * Math.log(t) - 161.1195681661) : cl(288.1221695283 * Math.pow(t - 60, -0.0755148492)),
    t >= 66 ? 1 : t <= 19 ? 0 : cl(138.5177312231 * Math.log(t - 10) - 305.0447927307), THREE.SRGBColorSpace);
  return [c.r, c.g, c.b];
}
export const DEFAULTS = {
  sunDir: dirFrom(262, 7), sunColor: [1.0, 0.62, 0.30], sunIntensity: 6.5, sunSoftness: 0.012,
  moonDir: dirFrom(120, 30), moonColor: [0.62, 0.76, 1.0], moonIntensity: 0,
  skyIntensity: 1, starIntensity: 0, nightGlow: [0.0012, 0.0017, 0.0032],
  ambientTint: [1, 1, 1], ambientIntensity: 1,
  fogDensity: 0.0035, fogColor: [0.85, 0.72, 0.60], fogHeight: 45, fogBase: 0, haze: 0.45, cloudCover: 0.3,
  exposureBias: 0, wetness: 0, rainRipple: 0, snow: 0, dust: 0, wind: [1.2, 0, -0.5], gust: 0,
};
const DIRS = new Set(['sunDir', 'moonDir']);
const SKYKEYS = new Set(['sunDir', 'sunColor', 'sunIntensity', 'moonDir', 'moonColor', 'moonIntensity', 'skyIntensity', 'nightGlow', 'haze', 'cloudCover', 'ambientTint', 'ambientIntensity']);
const smooth = (e0, e1, x) => { const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };
const _col = new THREE.Color();
function parse(k, v) {
  if (v == null) return v;
  if (v.isColor) return [v.r, v.g, v.b]; if (v.isVector3) return DIRS.has(k) ? norm([v.x, v.y, v.z]) : [v.x, v.y, v.z];
  if (typeof v === 'string') { _col.set(v); return [_col.r, _col.g, _col.b]; }
  if (Array.isArray(v) && v.every((x) => typeof x === 'number')) return DIRS.has(k) ? norm(v) : v.slice();
  if (typeof v === 'object' && v.kelvin) return kelvin(v.kelvin);
  if (typeof v === 'object' && v.azimuth !== undefined) return dirFrom(v.azimuth, v.elevation);
  if (typeof v === 'number' && /Color$/.test(k)) { _col.setHex(v); return [_col.r, _col.g, _col.b]; }
  return v;
}
// Cube face bases: dir = basis * (s, t, 1), s,t = ndc of the face viewport.
const FACES = [[[0, 0, -1], [0, -1, 0], [1, 0, 0]], [[0, 0, 1], [0, -1, 0], [-1, 0, 0]], [[1, 0, 0], [0, 0, 1], [0, 1, 0]], [[1, 0, 0], [0, 0, -1], [0, -1, 0]], [[1, 0, 0], [0, -1, 0], [0, 0, 1]], [[-1, 0, 0], [0, -1, 0], [0, 0, -1]]]
  .map(([a, b, c]) => new THREE.Matrix3().set(a[0], b[0], c[0], a[1], b[1], c[1], a[2], b[2], c[2]));
const LEVELS = 6; // roughness = level / 5

const GRADE = { exposure: 1, contrast: 1, saturation: 1, vignette: 0.3, grain: 1, lutStrength: 1, tint: [1, 1, 1], lift: [0, 0, 0], gamma: [1, 1, 1], gain: [1, 1, 1] };
export default class Env {
  constructor(pipeline) {
    this.p = pipeline; this.state = {}; for (const k in DEFAULTS) this.state[k] = parse(k, DEFAULTS[k]);
    this.tw = new Map(); this.dirty = true; this.urgent = true; this.step = -1; this.skyFn = null; this.interval = 0; this._since = 0; this.version = 0;
    this.sh = new Float32Array(36); this.shTarget = new Float32Array(36); this._flash = [0, 0, 0]; this._flashT = 0; this._flashD = 1;
    this.sun = { dir: new THREE.Vector3(0, 1, 0), color: new THREE.Color(1, 1, 1), intensity: 1, isMoon: false };
    this.skyE = 1; this.exposureEstimate = 1; this.tex = null; this._reading = false; this._pix = new Float32Array(36); this._ndir = [0, 0, 0];
  }
  init(size) {
    const o = { type: THREE.HalfFloatType, format: THREE.RGBAFormat, depthBuffer: false, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter };
    this.size = size; this.src = new THREE.WebGLCubeRenderTarget(size, { ...o, generateMipmaps: true }); this.src.texture.name = 'env-src';
    this.dst = new THREE.WebGLCubeRenderTarget(size, { ...o, generateMipmaps: false }); this.levels = Math.log2(size) + 1; this.dst.texture.mipmaps = Array.from({ length: this.levels }, () => ({})); this.dst.texture.name = 'env';
    this.shRT = new THREE.WebGLRenderTarget(9, 1, { type: THREE.FloatType, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }); this.tex = this.dst.texture;
    const basis = { value: new THREE.Matrix3() };
    this.mSky = fsMaterial({ name: 'env-basicsky', head: SKY, frag: 'uniform mat3 uBasis; void main() { fragColor = vec4(min(skyRadiance(normalize(uBasis * vec3(vUv * 2.0 - 1.0, 1.0))), vec3(2000.0)), 1.0); }', uniforms: { uBasis: basis } });
    this.uPre = { uBasis: basis, tSrc: { value: this.src.texture }, uRough: { value: 0 }, uTint: { value: new THREE.Color() }, uSize: { value: size } };
    this.mPre = fsMaterial({ name: 'env-prefilter', uniforms: this.uPre, frag: /* glsl */`uniform mat3 uBasis; uniform samplerCube tSrc; uniform float uRough, uSize; uniform vec3 uTint;
void main() {
  vec3 N = normalize(uBasis * vec3(vUv * 2.0 - 1.0, 1.0)); if (uRough < 0.01) { fragColor = vec4(textureLod(tSrc, N, 0.0).rgb * uTint, 1.0); return; }
  vec3 up = abs(N.y) < 0.99 ? vec3(0, 1, 0) : vec3(1, 0, 0), T = normalize(cross(up, N)), B = cross(N, T); float a = uRough * uRough, a2 = a * a; vec4 s = vec4(0.0); const float C = 40.0;
  for (float i = 0.0; i < C; i += 1.0) {
    float u = (i + 0.5) / C, ph = i * 2.39996323, c2 = (1.0 - u) / (1.0 + (a2 - 1.0) * u), ct = sqrt(c2), st = sqrt(1.0 - c2);
    vec3 H = T * (cos(ph) * st) + B * (sin(ph) * st) + N * ct, L = 2.0 * ct * H - N; float nl = dot(N, L); if (nl <= 0.0) continue;
    float d = (c2 * (a2 - 1.0) + 1.0), D = a2 / (PI * d * d), lod = 0.5 * log2(1.0 / (C * (D * 0.25 + 1e-4)) / (4.0 * PI / (6.0 * uSize * uSize))) + 0.8;
    s += vec4(min(textureLod(tSrc, L, max(lod, 0.0)).rgb, vec3(400.0)), 1.0) * nl; }
  fragColor = vec4(s.rgb / max(s.a, 1e-3) * uTint, 1.0); }` });
    this.mSH = fsMaterial({ name: 'env-sh', uniforms: { tSrc: this.uPre.tSrc, uTint: this.uPre.uTint, uLod: { value: Math.max(0, Math.log2(size) - 3) } }, frag: /* glsl */`uniform samplerCube tSrc; uniform float uLod; uniform vec3 uTint;
void main() { int k = int(gl_FragCoord.x); vec3 s = vec3(0.0); float w = 0.0;
  for (int f = 0; f < 6; f++) for (int y = 0; y < 8; y++) for (int x = 0; x < 8; x++) {
    vec2 u = (vec2(x, y) + 0.5) / 4.0 - 1.0; vec3 d = f == 0 ? vec3(1, u) : f == 1 ? vec3(-1, u) : f == 2 ? vec3(u.x, 1, u.y) : f == 3 ? vec3(u.x, -1, u.y) : f == 4 ? vec3(u, 1) : vec3(u, -1);
    float r2 = dot(d, d), dw = 1.0 / (r2 * sqrt(r2)); d /= sqrt(r2);
    float Y = k == 0 ? 0.282095 : k == 1 ? 0.488603 * d.y : k == 2 ? 0.488603 * d.z : k == 3 ? 0.488603 * d.x : k == 4 ? 1.092548 * d.x * d.y : k == 5 ? 1.092548 * d.y * d.z : k == 6 ? 0.315392 * (3.0 * d.z * d.z - 1.0) : k == 7 ? 1.092548 * d.x * d.z : 0.546274 * (d.x * d.x - d.y * d.y);
    s += textureLod(tSrc, d, uLod).rgb * Y * dw; w += dw; }
  fragColor = vec4(s * uTint * 12.566370614 / w, 1.0); }` });
    this.info = { fs: (m, t) => this.p.fs(m, t), target: { rt: this.src, face: 0, level: 0 }, face: 0, basis: basis.value, size, ctx: null };
    this.basis = basis;
  }
  /** Context was lost: textures are empty again. */
  rebuild() { this.dirty = this.urgent = true; this.step = -1; }
  setSkyRenderer(fn) { this.skyFn = fn || null; this.dirty = true; this.urgent = true; }
  invalidate() { this.dirty = true; }
  flash(color = [1, 1.15, 1.5], seconds = 0.25) { this._flash = parse('c', color); this._flashT = this._flashD = Math.max(0.02, seconds); }

  set(state, seconds = 0) {
    for (const k in state) {
      if (k === 'grade' || k === 'gradeLut') { this._grade(k === 'gradeLut' ? { ...(this.state.grade || {}), lut: state[k] } : state[k], seconds); continue; }
      const to = parse(k, state[k]); if (to === undefined) continue; const from = this.state[k];
      const tweenable = seconds > 0 && from != null && to != null && ((typeof to === 'number' && typeof from === 'number') || (Array.isArray(to) && Array.isArray(from) && to.length === from.length));
      if (tweenable) this.tw.set(k, { from: Array.isArray(from) ? from.slice() : from, to, t: 0, d: seconds });
      else { this.tw.delete(k); this.state[k] = to; if (SKYKEYS.has(k)) this.dirty = true; }
    }
    if (seconds <= 0) this.urgent = this.dirty;
    this.derive();
  }
  /** Colour grade, see passes/output.js for the fields. seconds > 0 blends numbers and triples from here (a LUT switches at once); with 0 the object is adopted
   *  as it is, so its owner (world/moods.js) may keep animating it in place. null = neutral. */
  _grade(g, sec) {
    const fill = (o) => { for (const k in GRADE) if (o[k] === undefined) o[k] = Array.isArray(GRADE[k]) ? GRADE[k].slice() : GRADE[k]; return o; }, copy = (o) => { const r = {}; for (const k in o) r[k] = Array.isArray(o[k]) ? o[k].slice() : o[k]; return r; };
    if (sec <= 0) { this.state.grade = fill(g || {}); this._g = null; return; }
    const from = fill(copy(this.state.grade || {})), to = fill(copy(g || {})), cur = copy(from); cur.lut = to.lut; cur.tonemap = to.tonemap; this.state.grade = cur; this._g = { from, to, t: 0, d: sec };
  }
  tick(dt) {
    const G = this._g; if (G) { G.t += dt; const u = Math.min(1, G.t / G.d), e = u * u * (3 - 2 * u), c = this.state.grade; for (const k in GRADE) { const a = G.from[k], b = G.to[k]; if (typeof b === 'number') c[k] = a + (b - a) * e; else for (let i = 0; i < 3; i++) c[k][i] = a[i] + (b[i] - a[i]) * e; } if (u >= 1) this._g = null; }
    if (this._flashT > 0) this._flashT = Math.max(0, this._flashT - dt);
    this._since += dt; if (this.interval > 0 && this._since > this.interval) this.dirty = true;
    if (!this.tw.size) return;
    for (const [k, w] of this.tw) {
      w.t += dt; const u = Math.min(1, w.t / w.d), e = u * u * (3 - 2 * u), s = this.state;
      if (typeof w.to === 'number') s[k] = w.from + (w.to - w.from) * e;
      else { const a = s[k]; for (let i = 0; i < a.length; i++) a[i] = w.from[i] + (w.to[i] - w.from[i]) * e; if (DIRS.has(k)) { const l = Math.hypot(a[0], a[1], a[2]) || 1; a[0] /= l; a[1] /= l; a[2] /= l; } }
      if (SKYKEYS.has(k)) this.dirty = true; if (u >= 1) this.tw.delete(k);
    }
    this.derive();
  }
  /** Pick the key light (sun or moon) and dip its intensity while they trade places. */
  derive() {
    const s = this.state, a = s.sunIntensity * smooth(-0.018, 0.03, s.sunDir[1]), b = s.moonIntensity * smooth(-0.01, 0.06, s.moonDir[1]), m = b > a, k = m ? b : a, o = m ? a : b;
    const d = m ? s.moonDir : s.sunDir, c = m ? s.moonColor : s.sunColor, K = this.sun; K.isMoon = m; K.dir.set(d[0], d[1], d[2]); if (K.dir.y < 0.012) { K.dir.y = 0.012; K.dir.normalize(); }
    K.color.setRGB(c[0], c[1], c[2]); K.intensity = k > 0 ? k * smooth(0, 0.35, (k - o) / k) : 0;
    const sh = this.shTarget, E = Math.max(1e-5, 0.2126 * sh[0] + 0.7152 * sh[1] + 0.0722 * sh[2]); this.skyE = E;
    const key = K.intensity * (0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]), Et = E + key * (0.16 + 0.55 * Math.max(0, K.dir.y));
    this.exposureEstimate = Math.min(60, Math.max(0.05, (Math.PI / Et) * Math.pow(Math.min(1.6, Et / 3), 0.16) * Math.pow(2, s.exposureBias)));
  }
  /** Write the per-frame block. */
  upload(u) {
    const s = this.state, K = this.sun, i = K.intensity; u.v3('uSunDir', K.dir); u.f('uIsMoon', K.isMoon ? 1 : 0);
    u.f('uSunColor', K.color.r * i, 0); u.f('uSunColor', K.color.g * i, 1); u.f('uSunColor', K.color.b * i, 2); u.f('uSunSoft', s.sunSoftness * (K.isMoon ? 1.3 : 1));
    u.a3('uFogColor', s.fogColor); u.f('uFogDensity', s.fogDensity); u.f('uHaze', s.haze); u.f('uCloudCover', s.cloudCover); u.f('uFogHeight', s.fogHeight); u.f('uFogBase', s.fogBase);
    u.a3('uWind', s.wind); u.f('uGust', s.gust); u.f('uWetness', s.wetness); u.f('uRainRipple', s.rainRipple); u.f('uSnow', s.snow); u.f('uDust', s.dust);
    u.v4('uSkyA', s.sunDir[0], s.sunDir[1], s.sunDir[2], 8.5 * s.skyIntensity); u.v4('uSkyB', s.moonDir[0], s.moonDir[1], s.moonDir[2], s.moonIntensity * 0.22 * s.skyIntensity);
    u.v4('uSkyC', s.nightGlow[0], s.nightGlow[1], s.nightGlow[2], s.starIntensity); const d = 260 * smooth(-0.02, 0.05, s.sunDir[1]) * s.sunIntensity; u.v4('uSkyD', s.sunColor[0] * d, s.sunColor[1] * d, s.sunColor[2] * d, s.skyIntensity);
    const f = this._flashT > 0 ? this._flashT / this._flashD : 0, o = u.at.uSH, D = u.data;
    for (let k = 0; k < 36; k++) D[o + k] = this.sh[k];
    if (f > 0) for (let c = 0; c < 3; c++) { D[o + c] += this._flash[c] * f; D[o + 4 + c] += this._flash[c] * f * 0.5; }
    u.f('uExposure', this.exposureEstimate);
  }
  _face(i, last) { this.basis.value.copy(FACES[i]); this.info.face = i; this.info.target.face = i; this.info.ctx = this.p.ctx; this.src.texture.generateMipmaps = last;
    let ok = false; if (this.skyFn) try { this.skyFn(this.info); ok = true; } catch (e) { console.error('[env] sky renderer failed, using the basic sky', e); this.skyFn = null; }
    if (!ok) this.p.fs(this.mSky, this.info.target); }
  _level(l) { this.uPre.uRough.value = Math.min(1, l / (LEVELS - 1)); for (let i = 0; i < 6; i++) { this.basis.value.copy(FACES[i]); this._t = this._t || { rt: this.dst, face: 0, level: 0 }; this._t.face = i; this._t.level = l; this.p.fs(this.mPre, this._t); } }
  _apply(px) { const A = [3.14159, 2.0944, 2.0944, 2.0944, 0.7854, 0.7854, 0.7854, 0.7854, 0.7854], Y = [0.282095, 0.488603, 0.488603, 0.488603, 1.092548, 1.092548, 0.315392, 1.092548, 0.546274], W = [1, 0.94, 0.94, 0.94, 0.8, 0.8, 0.8, 0.8, 0.8];
    for (let k = 0; k < 9; k++) for (let c = 0; c < 3; c++) this.shTarget[k * 4 + c] = px[k * 4 + c] * A[k] * Y[k] * W[k]; this.version++; this.derive(); }
  _sh(sync) {
    const r = this.p.renderer; this.p.fs(this.mSH, this.shRT);
    if (sync) { r.readRenderTargetPixels(this.shRT, 0, 0, 9, 1, this._pix); this._apply(this._pix); this.sh.set(this.shTarget); }
    else if (!this._reading) { this._reading = true; r.readRenderTargetPixelsAsync(this.shRT, 0, 0, 9, 1, this._pix).then(() => { this._apply(this._pix); }).catch(() => {}).finally(() => { this._reading = false; }); }
  }
  _tint() { const s = this.state, t = s.ambientTint, k = s.ambientIntensity; this.uPre.uTint.value.setRGB(t[0] * k, t[1] * k, t[2] * k); }
  refreshNow() { this._tint(); for (let i = 0; i < 6; i++) this._face(i, i === 5); for (let l = 0; l < this.levels; l++) this._level(l); this._sh(true); this.dirty = this.urgent = false; this.step = -1; this._since = 0; this.p.uploadFrame(); }
  /** Once per rendered frame: spread the rebuild (6 faces, then one roughness level per frame, then SH). */
  update(dt) {
    if (this.urgent) { this.refreshNow(); return; }
    const k = 1 - Math.exp(-dt * 7); for (let i = 0; i < 36; i++) this.sh[i] += (this.shTarget[i] - this.sh[i]) * k;
    if (this.step < 0) { if (!this.dirty) return; this.dirty = false; this.step = 0; this._since = 0; this._tint(); }
    const s = this.step++; if (s < 6) this._face(s, s === 5); else if (s === 6) { this._sh(false); this._level(0); } else if (s < 6 + this.levels) this._level(s - 6); else this.step = -1;
  }
  dispose() { this.src?.dispose(); this.dst?.dispose(); this.shRT?.dispose(); }
}
