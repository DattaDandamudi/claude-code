// Shadows the cascades cannot give. Two parts, one half-resolution trace:
//   contact   (q.contactShadows, high and up) a 9-step march through the depth buffer towards the key light, 0.35 m long: pebbles, toes, grass roots, carved edges
//   traced    (q.rt >= 2) one any-hit ray per texel to a random point of the sun or moon disc, so the penumbra opens with the distance to the caster. Within 70 m, fading into the cascades
// Rays start only where the cascades still say "lit", so the two never darken twice. Sets ctx.rtShadow (r: multiplier for direct light; lamp light is separated out and kept).
import * as THREE from 'three';
import { fsMaterial } from '../fullscreen.js';
import { SAMPLING, TRACE } from '../rt/trace.glsl.js';
import { geo, scaleOf, sync, ready, HIST_GLSL } from './denoise.js';

const RANGE = 70;
const FRAG = /* glsl */`${HIST_GLSL}
#ifdef TRACED
${SAMPLING}${TRACE}
#endif
uniform highp sampler2D tGz; uniform sampler2D tGn; uniform sampler2D tHist; uniform vec4 uTr, uS; uniform float uFresh; // range, max steps, contact on, ray length
ivec2 rep(ivec2 t) { return min(ivec2((vec2(t) + 0.5) * uTr.zw), ivec2(uRes.xy) - 1); }
float contact(vec3 vp, vec3 n, float noise) {
  float z = -vp.z; vec3 l = worldToViewDir(uSunDir), o = vp + n * (0.004 + 0.0015 * z); float len = 0.35 + 0.012 * z; if (l.z > 0.0) len = min(len, (z - uClip.x * 2.0) / l.z); float th = 0.06 + 0.012 * z, s = 0.0;
  for (int i = 0; i < 9; i++) { float k = (float(i) + noise) / 9.0; vec3 p = o + l * (len * k * k + 0.004 * z * 0.25); vec2 uv = projectView(p).xy; if (any(lessThan(uv, vec2(0.0))) || any(greaterThan(uv, vec2(1.0)))) break; float d = -p.z - texelFetch(tLinDepth, ivec2(uv * uRes.xy), 0).r; if (d > 0.002 * z && d < th) { s = 1.0 - k * k * k; break; } }
  return 1.0 - s;
}
void main() {
  ivec2 t = ivec2(gl_FragCoord.xy), f = rep(t); vec4 g = texelFetch(tGn, t, 0); fragColor = vec4(1.0, 0.0, 0.0, 0.0); fragColor1 = vec4(0.0); if (g.w > 8.0 || g.w == 4.0) return; float z = texelFetch(tGz, t, 0).r; if (z > uS.x) return;
  vec2 uv = (vec2(f) + 0.5) * uRes.zw; vec3 vp = viewPosFromLinear(uv, z), nv = octDecode(g.xy), n = viewToWorldDir(nv), wp = (uInvView * vec4(vp, 1.0)).xyz; float nl = dot(n, uSunDir), vis = 1.0, w = 0.0; vec2 u = blue2(vec2(t), 5);
  if (nl > 0.02 && uSunColor.g > 0.0 && sunShadowFast(wp + n * 0.03) > 0.02) {
    w = 1.0; if (uS.z > 0.5) vis = contact(vp, nv, u.x);
    #ifdef TRACED
    if (vis > 0.5 && uRtCfg.x > 0.5) { float r = sqrt(u.x) * uSunSoft, a = 6.2831853 * u.y; vec3 L = normalize(rtBasis(uSunDir) * vec3(r * cos(a), r * sin(a), 1.0)), gn = viewToWorldDir(rtGeoNormal(f, z, vp)); if (dot(gn, L) < 0.0) gn = n; // grazing light needs a wider berth: proxies are coarser than the surface
      bool hit = rtAny(wp + gn * (0.02 + 0.0015 * z) + L * (0.05 + 0.10 * (1.0 - nl)), L, uS.w, int(uS.y), true); fragColor1 = vec4(1.0, float(rtAnySteps) / 255.0, 0.0, 0.0); if (hit) vis *= smoothstep(uS.x * 0.7, uS.x, z); }
    #endif
  }
  vec2 h; vec4 o = vec4(vis, w, 0.0, 1.0); vec4 vel = texelFetch(tVelocity, f, 0);
  if (uFresh < 0.5 && histUv(uv, z, vel, 1.0, h)) { vec4 a = textureLod(tHist, h, 0.0); float px = length(vel.xy) * uRes.x, N = min(a.w, mix(14.0, 5.0, saturate(px / 10.0))), k = 1.0 / (N + 1.0); if (N > 0.5) { float kv = w > 0.5 ? 1.0 / (min(N, a.y * N + 0.01) + 1.0) : 0.0; o = vec4(mix(a.x, vis, max(kv, w > 0.5 ? k : 0.0)), mix(a.y, w, k), 0.0, N + 1.0); } }
  fragColor = o;
}`;
const UP = /* glsl */`
uniform highp sampler2D tGz; uniform sampler2D tGn; uniform sampler2D tRaw; uniform vec4 uTr; uniform float uRad, uRange;
void main() {
  ivec2 x = ivec2(gl_FragCoord.xy); fragColor = vec4(1.0); float d = texelFetch(tDepth, x, 0).r; if (isSky(d)) return; float z = texelFetch(tLinDepth, x, 0).r; if (z > uRange) return; vec4 nr = texelFetch(tNormalRough, x, 0); vec3 n = octDecode(nr.xy), N = viewToWorldDir(n); float nl = dot(N, uSunDir); vec4 vel = texelFetch(tVelocity, x, 0); if (nl <= 0.0 && flagOf(vel) != FLAG_SKIN) return;
  vec3 vp = viewPosFromLinear(vUv, z); vec2 tp = gl_FragCoord.xy / uTr.zw; ivec2 c = ivec2(tp), hi = ivec2(uTr.xy) - 1; float s = 0.0, w = 0.0, m = 0.0, m2 = 0.0, k0 = 0.0; int R = 2;
  if (uRad > 0.5) { // contact shadows only: most of the picture has none (four bilinear reads see the 4x4 texels around), and what there is is small and wants no wide filter
    vec2 b = tp / uTr.xy, e = 0.75 / uTr.xy; R = 1; if (min(min(textureLod(tRaw, b - e, 0.0).r, textureLod(tRaw, b + e, 0.0).r), min(textureLod(tRaw, b + vec2(e.x, -e.y), 0.0).r, textureLod(tRaw, b + vec2(-e.x, e.y), 0.0).r)) > 0.985) return; }
  for (int j = -R; j <= R; j++) for (int i = -R; i <= R; i++) { if (abs(i) + abs(j) > 3) continue; ivec2 q = clamp(c + ivec2(i, j), ivec2(0), hi); vec4 g = texelFetch(tGn, q, 0); if (g.w > 8.0) continue; float zq = texelFetch(tGz, q, 0).r; vec4 r = texelFetch(tRaw, q, 0); if (r.w < 0.5) continue; vec3 pq = viewPosFromLinear((floor((vec2(q) + 0.5) * uTr.zw) + 0.5) * uRes.zw, zq);
    vec2 o = vec2(q) + 0.5 - tp; float e = abs(dot(pq - vp, n)) / (0.01 * z + 0.004), k = exp(-dot(o, o) * uRad - e * e * 0.7) * (0.05 + r.y); s += r.x * k; w += k; }
  if (w < 1e-4) return; float v = s / w;
  // how much of the direct light is the sun's? Albedo comes back out of the ambient term, lamps and glow keep their share
  vec4 col = texelFetch(tColor, x, 0); vec3 amb = col.rgb * col.a, dir = col.rgb - amb, alb = amb / max(envDiffuse(N) * max(vel.z, 0.05), vec3(1e-5)); float sun = luma(min(alb, vec3(0.32)) * uSunColor) * max(nl, 0.05) * 1.1, fr = saturate(sun / max(luma(dir), 1e-6)); if (uLightN.x + uLightN.y < 0.5) fr = 1.0;
  fragColor = vec4(1.0 - fr * (1.0 - v));
}`;
export default class RTShadowPass {
  static id = 'rtshadow'; static stage = 'lighting'; static order = 200;
  constructor(p, G) { this.p = p; this.G = G; this.i = 0; this.fresh = true; this.tr = new THREE.Vector4(); const g = { tGz: { value: null }, tGn: { value: null }, uTr: { value: this.tr } }; this.u = { ...g, tHist: { value: null }, uS: { value: new THREE.Vector4() }, uFresh: { value: 1 } }; this.uu = { ...g, tRaw: { value: null }, uRad: { value: 0.35 }, uRange: { value: RANGE } }; this.mats = {}; this.mU = fsMaterial({ name: 'rtshadow-up', frag: UP, uniforms: this.uu }); }
  enabled(q, ctx) { return (q.contactShadows > 0 && q.shadowSize > 0) || q.rt >= 2; }
  render(ctx) {
    const p = this.p, q = ctx.q; if (ctx.sun.intensity <= 0) return; const S = p.get('rtscene'), T = (v) => (this.mats[+v] ||= fsMaterial({ name: 'rtshadow', outputs: 2, uniforms: v ? { ...S.uniforms, ...this.u } : this.u, defines: { TRACED: v }, frag: FRAG })), traced = q.rt >= 2 && !!S?.live && (this.rt ? ready(p, T(true), this.rt[0]) : sync(p)); if (!traced && !(q.contactShadows > 0)) return; if (!traced) S?.clearCount('shadow');
    const sc = traced ? Math.max(0.5, Math.min(0.5, q.rtScale || 0.5)) : 0.5; if (!this.rt) { this.rt = [0, 1].map((i) => { const r = p.createRT('rtshadow' + i, { scale: sc, count: 2 }); r.textures[1].type = THREE.UnsignedByteType; return r; }); this.out = p.createRT('rtShadowOut', { type: THREE.UnsignedByteType, format: THREE.RedFormat }); this.fresh = true; }
    if (ctx.cut || ctx.resized || ctx.frame - (this.last ?? -9) > 1) this.fresh = true; this.last = ctx.frame; const g = geo(ctx, p, sc), u = this.u, a = this.rt[this.i], b = this.rt[this.i ^= 1]; scaleOf(b, ctx, this.tr); u.tGz.value = this.uu.tGz.value = g.z; u.tGn.value = this.uu.tGn.value = g.nr; u.tHist.value = a.textures[0]; u.uFresh.value = this.fresh ? 1 : 0; this.fresh = false; u.uS.value.set(RANGE, q.rt >= 3 ? 96 : 64, q.contactShadows > 0 ? 1 : 0, 140); this.uu.uRad.value = traced ? 0.3 : 0.6;
    ctx.fs(T(traced), b); this.uu.tRaw.value = b.textures[0]; ctx.fs(this.mU, this.out); ctx.rtShadow = this.out.texture;
    if (traced) { S.count('shadow', b.textures[1], 0, b.width, b.height); S.count('_shadowSteps', b.textures[1], 1, 255, 1, 'sum'); }
  }
}
