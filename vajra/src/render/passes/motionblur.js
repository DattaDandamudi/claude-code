// Motion blur for the camera and for every object that writes velocity. Order 30 of stage 'post' (after depth of field, before bloom).
// Per pixel: speed in output pixels while the shutter is open -> the fastest velocity of each tile (McGuire et al. 2012) -> of its neighbourhood -> gather along it with the depth and speed tests
//   of Jimenez 2014, mirrored pairs, blue-noise start. Tiles that stand still cost two reads. Arani stays sharp when the camera swings round her because she stands still on screen.
// Shutter: 180 degrees of 48 Hz (1/96 s) whatever the frame rate, 1/64 s in cutscenes; times the motionBlur setting, and a little longer while time runs slow. No smear longer than 3.2 % of the height.
//   this.shutter   extra multiplier for cinematics (default 1)
// Cost at 1440p high: pack 2 M x 2, tiles 4 M, gather 3.7 M x 21 where something moves.
import * as THREE from 'three';
import { fsMaterial } from '../fullscreen.js';
import { clamp, tier } from '../post/util.js';
const PACK = /* glsl */`uniform vec3 uV; void main() { ivec2 i = ivec2(gl_FragCoord.xy); fragColor = vec4(min(length(texelFetch(tVelocity, i, 0).xy * uV.xy), uV.z), texelFetch(tLinDepth, i, 0).r, 0.0, 0.0); }`;
const TILE = /* glsl */`uniform vec3 uV; uniform int uK; 
#ifdef VERT
uniform sampler2D tRow; vec2 V(ivec2 i) { return texelFetch(tRow, i, 0).xy; }
#else
vec2 V(ivec2 i) { return texelFetch(tVelocity, i, 0).xy * uV.xy; }
#endif
void main() { ivec2 o = ivec2(gl_FragCoord.xy), m = ivec2(uRes.xy) - 1; vec2 b = vec2(0.0); float l = -1.0;
  for (int k = 0; k < uK; k++) {
    #ifdef VERT
    vec2 v = V(ivec2(o.x, min(o.y * uK + k, m.y)));
    #else
    vec2 v = V(ivec2(min(o.x * uK + k, m.x), o.y));
    #endif
    float d = dot(v, v); if (d > l) { l = d; b = v; } }
  #ifndef VERT
  l = sqrt(max(l, 1e-8)); b *= min(1.0, uV.z / l);
  #endif
  fragColor = vec4(b, 0.0, 0.0); }`;
const NEAR = /* glsl */`uniform sampler2D tTile; void main() { ivec2 o = ivec2(gl_FragCoord.xy), m = textureSize(tTile, 0) - 1; vec2 b = vec2(0.0); float l = -1.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 v = texelFetch(tTile, clamp(o + ivec2(x, y), ivec2(0), m), 0).xy; float d = dot(v, v); bool diag = x * y != 0; if (d > l && (!diag || dot(normalize(v + 1e-6), normalize(vec2(-x, -y))) > 0.5 || dot(normalize(v + 1e-6), normalize(vec2(x, y))) > 0.5)) { l = d; b = v; } } fragColor = vec4(b, 0.0, 0.0); }`;
const GATHER = /* glsl */`uniform sampler2D tPack, tNear; uniform vec3 uV; uniform int uK, uPairs;
vec2 P(vec2 uv) { return texelFetch(tPack, ivec2(clamp(uv, vec2(0.0), vec2(0.99999)) * uRes.xy), 0).xy; }
void main() {
  vec4 c0 = textureLod(tHdrOut, vUv, 0.0); vec2 n = blue2(gl_FragCoord.xy, 11); ivec2 tm = textureSize(tNear, 0) - 1; float K = float(uK);
  vec2 at = vUv * uRes.xy / K, j = (n - 0.5) * 0.5; vec2 v = texelFetch(tNear, clamp(ivec2(at + j), ivec2(0), tm), 0).xy; float L = length(v); // dithered tile lookup, so tile edges never show
  if (L < 0.75) { fragColor = c0; return; }
  vec2 p0 = P(vUv), step_ = v * uOutRes.zw * 0.5; float z0 = p0.y, zk = 1.0 / (0.035 * z0 + 0.06), N = float(uPairs); vec3 sum = vec3(0.0); float ws = 0.0; L *= 0.5; float s0 = p0.x * 0.5;
  for (int i = 0; i < uPairs; i++) {
    float t = (float(i) + 0.15 + 0.85 * n.x) / N, d = t * L; vec2 o = step_ * t; vec2 a = P(vUv + o), b = P(vUv - o);
    float fa = saturate(0.5 + (z0 - a.y) * zk), fb = saturate(0.5 + (z0 - b.y) * zk); // 1: the sample is in front
    float wa = fa * saturate(a.x * 0.5 - d + 1.0) + (1.0 - fa) * saturate(s0 - d + 1.0), wb = fb * saturate(b.x * 0.5 - d + 1.0) + (1.0 - fb) * saturate(s0 - d + 1.0);
    bool ma = a.y > b.y, mb = b.x > a.x; if (ma && mb) wa = wb; else if (!ma && !mb) wb = wa; // behind a moving edge, mirror what is known from the other side
    sum += max(textureLod(tHdrOut, vUv + o, 0.0).rgb, vec3(0.0)) * wa + max(textureLod(tHdrOut, vUv - o, 0.0).rgb, vec3(0.0)) * wb; ws += wa + wb;
  }
  sum /= 2.0 * N; ws /= 2.0 * N; fragColor = vec4(sum + c0.rgb * (1.0 - ws), c0.a);
}`;
export default class MotionBlurPass {
  static id = 'motionblur'; static stage = 'post'; static order = 30;
  constructor(p, G) {
    this.p = p; this.G = G; this.shutter = 1; const v = (x) => ({ value: x }); this.u = { uV: v(new THREE.Vector3()), uK: v(16), uPairs: v(5), tRow: v(null), tTile: v(null), tPack: v(null), tNear: v(null) }; const M = (name, frag, defines) => fsMaterial({ name: 'mb-' + name, frag, uniforms: this.u, defines });
    this.mPack = M('pack', PACK); this.mH = M('tile-h', TILE); this.mV = M('tile-v', TILE, { VERT: true }); this.mN = M('near', NEAR); this.mG = M('gather', GATHER);
  }
  enabled(q) { return q.motionBlur > 0 && tier(q, 'motionBlur'); }
  resize(w, h, W, H) {
    const p = this.p, max = Math.ceil(0.032 * H), K = Math.max(4, Math.ceil(max * h / H)), a = Math.ceil(w / K), b = Math.ceil(h / K); this.max = max; this.u.uK.value = K; const o = { type: THREE.HalfFloatType, format: THREE.RGFormat, filter: THREE.NearestFilter };
    for (const n of ['mbRow', 'mbTile', 'mbNear']) p.releaseRT(n); this.pack ??= p.createRT('mbPack', o); this.row = p.createRT('mbRow', { ...o, size: [a, h] }); this.tile = p.createRT('mbTile', { ...o, size: [a, b] }); this.near = p.createRT('mbNear', { ...o, size: [a, b] });
  }
  render(ctx) {
    const u = this.u, G = this.G, q = ctx.q, dt = clamp(ctx.dt, 1 / 240, 1 / 20), cine = G.cine?.playing || G.state?.current === 'cinematic', open = (cine ? 1 / 64 : 1 / 96) * this.shutter * (this.p.get('grade')?.treat?.shutter ?? 1), k = clamp(open / dt, 0, 1.4) * q.motionBlur * (q.motionBlurAmount ?? 1);
    const as = ctx.outRes.x / ctx.outRes.y, re = this.as !== undefined && as !== this.as; this.as = as; // a window of another shape moves every point on screen: that is no motion
    if (ctx.cut || re || k < 0.02) return; u.uV.value.set(ctx.outRes.x * k, ctx.outRes.y * k, this.max); u.uPairs.value = q.renderScale >= 0.85 ? 8 : 5;
    ctx.fs(this.mPack, this.pack); ctx.fs(this.mH, this.row); u.tRow.value = this.row.texture; ctx.fs(this.mV, this.tile); u.tTile.value = this.tile.texture; ctx.fs(this.mN, this.near); u.tPack.value = this.pack.texture; u.tNear.value = this.near.texture; ctx.fs(this.mG, ctx.outTarget); ctx.swapOut();
  }
}
