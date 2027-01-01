// Depth of field: a real lens, used like a cinematographer would. Order 20 of stage 'post'. Off in play; in cutscenes and photo mode it is on by itself; while aiming only the far distance goes very slightly soft.
// Aperture and focal length are physical: blur follows from the f-stop, the camera's fov and the distances, on a 24 mm high sensor (times LENS.format: 2.1 is the separation of a large-format camera with the same field of view).
// Focus: on what the caller names; else the lock target or Arani when she is in frame; else the meter reads the depth in the middle of the picture. Focus pulls are smooth in dioptres and snap on a cut.
// API (G.render.get('dof')):
//   .focus({target: Vector3 | Object3D | {pos} | metres, fStop=2, near=true, speed=5, height=0})   until .release(seconds=.4)         cinematics call this per shot; target null = autofocus
//   .mode = 'auto' | 'off' | 'on'      .fStop for photo mode      .point(u, v) touch to focus (uv, origin bottom left; .point() ends it)
//       .distance  metres now in focus (CPU side; 0 while the meter decides)
// Steps: half-size colour + signed circle of confusion -> near-field tile dilation -> one gather of 8 n samples per ring (3 rings, 4 from ultra up) giving far and near layers -> small fill blur -> composite
//   with circles recomputed at full size. Highlights become discs with a faint rim and turn to cat's eyes near the corners.
// The low tier has it in photo mode only; medium keeps it for cutscenes, where there is time for it.
// Cost at 1440p: 0.9 M x (8 + 49 + 2 x 9) + 3.7 M x 7 reads, only while active.
import * as THREE from 'three';
import { fsMaterial } from '../fullscreen.js';
import { clamp, ease, postClock, warm } from '../post/util.js';
export const LENS = { sensor: 0.024, format: 2.1, maxRadius: 0.019, cine: 2.2, photo: 2.8 };
const COC = /* glsl */`uniform sampler2D tFocus; uniform vec4 uLens; // x: K = radius in half-size pixels at infinity x focus distance, y: largest radius, z: near field on, w: strength
float coc(float z, float F) { float r = uLens.x / F * (1.0 - F / max(z, 0.05)); r = sign(r) * max(abs(r) - 0.35, 0.0); return clamp(r, -uLens.y * uLens.z, uLens.y) * uLens.w; }
float focusAt() { return texelFetch(tFocus, ivec2(0), 0).r; }
`;
const FOCUS = /* glsl */`uniform sampler2D tOld; uniform vec3 uWant; uniform vec2 uAt; void main() { // x: wanted distance or 0 = measure, y: rate, z: snap
  float want = uWant.x; if (want <= 0.0) { float s = 0.0, w = 0.0; for (int y = -3; y <= 3; y++) for (int x = -3; x <= 3; x++) { vec2 o = vec2(x, y) * 0.018 * vec2(uOutRes.y * uOutRes.z, 1.0); float z = max(texelFetch(tLinDepth, ivec2(clamp(uAt + o, vec2(0.0), vec2(0.9999)) * uRes.xy), 0).r, 0.3), k = exp(-0.12 * float(x * x + y * y)) / (0.6 + sqrt(z)); s += k / z; w += k; } want = w / max(s, 1e-5); }
  want = clamp(want, 0.3, 2000.0); float old = texelFetch(tOld, ivec2(0), 0).r; fragColor = vec4(uWant.z > 0.5 || !(old > 0.0) ? want : 1.0 / mix(1.0 / old, 1.0 / want, uWant.y)); }`;
const SETUP = COC + /* glsl */`void main() { float F = focusAt(); vec3 s = vec3(0.0); float w = 0.0, cm = 0.0, cn = 0.0;
  for (int i = 0; i < 4; i++) { vec2 uv = vUv + (vec2(i & 1, i >> 1) - 0.5) * uOutRes.zw * 1.0; float c = coc(texelFetch(tLinDepth, ivec2(clamp(uv, vec2(0.0), vec2(0.99999)) * uRes.xy), 0).r, F), k = clamp(abs(c), 0.05, 1.0); vec3 t = max(textureLod(tHdrOut, uv, 0.0).rgb, vec3(0.0)); s += t * k; w += k; cm += c * 0.25; cn = min(cn, c); }
  fragColor = vec4(min(s / w, vec3(6e3)), cn < -0.5 ? cn : cm); }`;
const TILE = /* glsl */`uniform sampler2D tHalf; void main() { float m = 0.0; for (int y = 0; y < 4; y++) for (int x = 0; x < 4; x++) m = max(m, -textureLod(tHalf, vUv + (vec2(x, y) - 1.5) * 2.0 * uHpx.xy, 0.0).a); fragColor = vec4(m); }`.replace('void main', 'uniform vec4 uHpx; void main');
const DILATE = /* glsl */`uniform sampler2D tTile; void main() { ivec2 o = ivec2(gl_FragCoord.xy), e = textureSize(tTile, 0) - 1; float m = 0.0; for (int y = -3; y <= 3; y++) for (int x = -3; x <= 3; x++) { float c = texelFetch(tTile, clamp(o + ivec2(x, y), ivec2(0), e), 0).r; if (c > 0.0 && (max(abs(float(x)), abs(float(y))) - 1.0) * 8.0 <= c) m = max(m, c); } fragColor = vec4(m); }`;
const GATHER = COC + /* glsl */`uniform sampler2D tHalf, tNearR; uniform vec4 uHpx; uniform int uRings;
void main() {
  vec4 c0 = textureLod(tHalf, vUv, 0.0); float nr = textureLod(tNearR, vUv, 0.0).r, fr = max(c0.a, 0.0), R = max(fr, nr); fragColor = vec4(c0.rgb, 0.0); fragColor1 = vec4(c0.rgb, 0.0); if (R < 0.5) return;
  float rings = float(uRings), total = 1.0 + 4.0 * rings * (rings + 1.0), lod = clamp(log2(R / rings) - 0.4, 0.0, 3.0), phi = blueStatic(gl_FragCoord.xy, 2).x * 6.2831853; // spatial dither only: this runs after TAA, it must not boil
  vec3 F = c0.rgb * (fr > 0.0 ? 1.0 : 0.02); float fw = fr > 0.0 ? 1.0 : 0.02; vec3 N = vec3(0.0); float nw = 0.0, na = 0.0; if (c0.a < -0.5) { float k = 1.0 / max(c0.a * c0.a, 1.0); N = c0.rgb * k; nw = k; }
  float asp = uOutRes.x * uOutRes.w; vec2 eye = (vUv - 0.5) * vec2(asp, 1.0) * 0.62; float cut = dot(eye, eye);
  for (int r = 1; r <= uRings; r++) { int n = r * 8; float q = (float(r) + 0.0) / rings; for (int i = 0; i < n; i++) { float a = phi + (float(i) + 0.5 * float(r & 1)) * 6.2831853 / float(n); vec2 u = vec2(cos(a), sin(a)) * q; float d = q * R;
    if (cut > 0.03) { vec2 e = u + eye * 1.15; if (dot(e, e) > 1.0 + 0.06) continue; }
    vec4 s = textureLod(tHalf, vUv + u * R * uHpx.xy, lod); float sf = min(s.a, fr * 1.6 + 0.5), rim = 0.85 + 0.3 * q;
    float f = saturate(sf - d + 1.0) * step(0.0, s.a) * rim; F += s.rgb * f; fw += f;
    float ns = -s.a, k = saturate(ns - d + 1.0) * step(0.5, ns) / max(ns * ns, 1.0); N += s.rgb * k * rim; nw += k * rim; } }
  na = saturate(nw * R * R / total * 1.9); fragColor = vec4(F / fw, fr); fragColor1 = vec4(nw > 1e-5 ? N / nw : c0.rgb, na);
}`;
const FILL = /* glsl */`uniform sampler2D tFar, tNear; uniform vec4 uHpx; void main() { vec4 a = vec4(0.0), b = vec4(0.0); vec4 f0 = textureLod(tFar, vUv, 0.0); float s = clamp(f0.a * 0.16, 0.5, 1.6), w = 0.0, v = 0.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { float k = exp(-0.55 * float(x * x + y * y)); vec2 uv = vUv + vec2(x, y) * uHpx.xy * s; vec4 f = textureLod(tFar, uv, 0.0), n = textureLod(tNear, uv, 0.0); float g = k * saturate(f.a * 2.0 + 0.02); a.rgb += f.rgb * g; w += g; b += vec4(n.rgb * (n.a + 0.001), n.a) * k; v += k * (n.a + 0.001); }
  fragColor = vec4(a.rgb / w, f0.a); fragColor1 = vec4(b.rgb / v, b.a / 4.49); }`; // 4.49: sum of the nine weights
const COMBINE = COC + /* glsl */`uniform sampler2D tFar, tNear; void main() { vec4 c = textureLod(tHdrOut, vUv, 0.0); float F = focusAt(); vec2 p = vUv * uRes.xy - 0.5; ivec2 i = ivec2(floor(p)), m = ivec2(uRes.xy) - 1; vec2 f = p - vec2(i); float r = 0.0;
  for (int k = 0; k < 4; k++) { ivec2 o = ivec2(k & 1, k >> 1); r += max(coc(texelFetch(tLinDepth, clamp(i + o, ivec2(0), m), 0).r, F), 0.0) * (o.x == 1 ? f.x : 1.0 - f.x) * (o.y == 1 ? f.y : 1.0 - f.y); }
  vec4 a = textureLod(tFar, vUv, 0.0), n = textureLod(tNear, vUv, 0.0); vec3 o = mix(c.rgb, a.rgb, smoothstep(0.25, 1.1, r)); fragColor = vec4(mix(o, n.rgb, smoothstep(0.0, 1.0, n.a)), c.a); }`;
const _v = new THREE.Vector3(), _f = new THREE.Vector3();
export default class DofPass {
  static id = 'dof'; static stage = 'post'; static order = 20;
  constructor(p, G) {
    this.p = p; this.G = G; this.clock = postClock(G); this.mode = 'auto'; this.fStop = LENS.photo; this.amount = 0; this.shot = null; this.cine = false; this.state = ''; this.snap = true; this.distance = 0; this.stop = 2; this.i = 0; this.rate = 5; const v = (x) => ({ value: x });
    this.u = { tFocus: v(null), tOld: v(null), uWant: v(new THREE.Vector3()), uAt: v(new THREE.Vector2(0.5, 0.5)), uLens: v(new THREE.Vector4()), tHalf: v(null), tTile: v(null), tNearR: v(null), tFar: v(null), tNear: v(null), uHpx: v(new THREE.Vector4()), uRings: v(3) }; const M = (name, frag, outputs = 1) => fsMaterial({ name: 'dof-' + name, frag, uniforms: this.u, outputs });
    this.m = { focus: M('focus', FOCUS), setup: M('setup', SETUP), tile: M('tile', TILE), dilate: M('dilate', DILATE), gather: M('gather', GATHER, 2), fill: M('fill', FILL, 2), combine: M('combine', COMBINE) };
    G.events.on('cine:start', () => { this.cine = true; this.snap = true; }); G.events.on('cine:end', () => { this.cine = false; this.shot = null; }); G.events.on('game:state', (e) => { this.state = e?.state || ''; if (this.state === 'photo') this.snap = true; });
  }
  focus(o = {}) { this.shot = { fStop: LENS.cine, near: true, speed: 5, height: 0, ...o }; if (this.amount < 0.01) this.snap = true; return this; }
  release() { this.shot = null; }
  point(u, v) { this.pointed = u !== undefined; this.u.uAt.value.set(u ?? 0.5, v ?? 0.5); }
  /** What the lens should do now: {stop, near, target, k} or null. */
  want() {
    const G = this.G; if (this.mode === 'off') return null; if (this.shot) return { stop: this.shot.fStop, near: this.shot.near, target: this.shot.target, height: this.shot.height, speed: this.shot.speed, k: 1 };
    const st = this.state || G.state?.current; if (st === 'photo' || this.mode === 'on') return { stop: this.fStop, near: true, target: undefined, k: 1, speed: 8 }; if (this.cine || st === 'cinematic') return { stop: LENS.cine, near: true, target: undefined, k: 1, speed: 4 };
    if (G.vajra?.state === 'aim') return { aim: true, k: 1, speed: 6, target: G.vajra.aim?.point }; return null;
  }
  /** Distance along the view axis to a target, 0 when it has none or is out of frame. */
  along(t, h = 0, framed = false) {
    if (t === undefined || t === null) return 0; if (typeof t === 'number') return t; const c = this.G.camera; if (t.isObject3D) _v.setFromMatrixPosition(t.matrixWorld); else { const q = t.pos || t; if (q.x !== undefined) _v.set(q.x, q.y, q.z); else if (q.length) _v.fromArray(q); else return 0; } _v.y += h;
    if (framed) { _f.copy(_v).project(c); if (Math.abs(_f.x) > 0.85 || Math.abs(_f.y) > 0.95 || _f.z > 1) return 0; } _v.applyMatrix4(c.matrixWorldInverse); return -_v.z > 0.2 ? -_v.z : 0;
  }
  enabled(q, ctx) {
    if (q.dof && !this.warmed && ctx.frame > 40) { this.warmed = true; warm(this.p, Object.values(this.m), this.p.hdr[0]); } const w = q.dof && (q.name !== 'low' || this.mode === 'on' || (this.state || this.G.state?.current) === 'photo') ? this.want() : null, dt = this.clock.still ? 0.25 : 1 / 60; this.w = w || this.w; this.amount += ((w ? w.k : 0) - this.amount) * (this.snap && w ? 1 : ease(w ? 9 : 6, dt)); if (!w && this.amount < 0.01) { this.amount = 0; this.w = null; } return this.amount > 0.01 && !!this.w;
  }
  targets(ctx) {
    const p = this.p; if (!this.half) { const o = { size: 'out', scale: 0.5 }; this.half = p.createRT('dofHalf', { ...o, mips: 'auto' }); this.g = p.createRT('dofGather', { ...o, count: 2 }); this.fl = p.createRT('dofFill', { ...o, count: 2 }); const t = { size: 'out', scale: 1 / 16, type: THREE.HalfFloatType, format: THREE.RedFormat }; this.tile = p.createRT('dofTile', t); this.near = p.createRT('dofNear', t);
      const F = { size: [1, 1], type: THREE.FloatType, format: THREE.RedFormat, filter: THREE.NearestFilter }; this.fo = [p.createRT('dofFocus0', F), p.createRT('dofFocus1', F)]; this.snap = true; }
  }
  render(ctx) {
    const G = this.G, w = this.w, u = this.u, m = this.m, cam = G.camera; this.targets(ctx); const dt = this.clock.dt; let d = 0;
    if (w.target !== undefined && w.target !== null) d = this.along(w.target, w.height); else if (w.target === undefined && !this.pointed) { const L = G.player?.lockTarget, P = G.player; if (L) d = this.along(L, (L.height || 1.7) * 0.6, true); if (!d && P?.pos) d = this.along(P.head || P.pos, P.head ? 0 : 1.5, true); if (d > 40) d = 0; }
    this.distance = d; u.uWant.value.set(d, ease(w.speed || 5, dt), this.snap || ctx.cut ? 1 : 0); this.snap = false; u.tOld.value = this.fo[this.i].texture; this.i ^= 1; ctx.fs(m.focus, this.fo[this.i]); u.tFocus.value = this.fo[this.i].texture;
    const H = ctx.outRes.y, f = LENS.sensor * 0.5 / Math.tan(cam.fov * Math.PI / 360), hh = this.half.height; // blur diameter on the sensor at infinity: f^2 / (N F) for F >> f
    const aim = !!w.aim, K = aim ? 0.0011 * hh * 8 : 0.5 * f * f / w.stop / LENS.sensor * LENS.format * hh; u.uLens.value.set(K, aim ? 0.0013 * hh : LENS.maxRadius * hh, aim ? 0 : w.near === false ? 0 : 1, this.amount); u.uHpx.value.set(1 / this.half.width, 1 / hh, this.half.width, hh); u.uRings.value = ctx.q.renderScale >= 0.85 ? 4 : 3;
    ctx.fs(m.setup, this.half); u.tHalf.value = this.half.texture; ctx.fs(m.tile, this.tile); u.tTile.value = this.tile.texture; ctx.fs(m.dilate, this.near); u.tNearR.value = this.near.texture; ctx.fs(m.gather, this.g); u.tFar.value = this.g.textures[0]; u.tNear.value = this.g.textures[1]; ctx.fs(m.fill, this.fl); u.tFar.value = this.fl.textures[0]; u.tNear.value = this.fl.textures[1]; ctx.fs(m.combine, ctx.outTarget); ctx.swapOut(); ctx.dofOn = !aim;
  }
  restored() { this.snap = true; }
  debugState() { return { amount: +this.amount.toFixed(2), distance: +this.distance.toFixed(2) }; }
}
