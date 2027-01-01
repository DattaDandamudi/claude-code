// Screen-space reflections: one GGX-distributed ray per trace texel marched through a pyramid of nearest depths (Hi-Z), in uv + 1/z space where a ray is a straight line.
// Radiance comes from last frame's resolved image, moved by the velocity of the surface that was hit. Rays that leave the screen, pass behind something or see a back face are
// reported with confidence < 1: rtreflect continues them in the BVH; without ray tracing the composite falls back to the sky cube.
// Output for rtreflect and the resolver: rays {r0: radiance rgb, confidence; r1: world direction (oct), distance, pdf (0 = no ray)}.
import * as THREE from 'three';
import { fsMaterial } from '../fullscreen.js';
import { SAMPLING } from '../rt/trace.glsl.js';
import { ReflResolve, TRACE_PX, subPixel, scaleOf, sync, FAR_T } from './denoise.js';

/** Shared by ssr and rtreflect: which pixel, is it worth a ray, and the ray itself. */
export const RAYGEN = /* glsl */`
uniform float uMaxRough;
bool rayGen(ivec2 t, out ivec2 f, out float z, out vec3 vp, out vec3 gn, out vec3 rd, out float pdf, out float rough) {
  f = fullPx(t); pdf = 0.0; if (isSky(texelFetch(tDepth, f, 0).r)) return false; vec4 nr = texelFetch(tNormalRough, f, 0); rough = nr.z; z = texelFetch(tLinDepth, f, 0).r;
  if (rtReflMask(nr, texelFetch(tSpecF, f, 0), flagOf(texelFetch(tVelocity, f, 0)), uMaxRough, z) <= 0.0) return false;
  vp = viewPosFromLinear(pxUv(f), z); vec3 v = -normalize(vp), n = octDecode(nr.xy); gn = rtGeoNormal(f, z, vp); if (dot(gn, n) < 0.3) gn = n; float nv = dot(n, v); if (nv < 0.02) { n = normalize(n + v * (0.02 - nv)); }
  float a = rtAlpha(rough); mat3 B = rtBasis(n); vec2 u = blue2(vec2(t), 3); vec3 ve = v * B, h = rtVNDF(ve, a, u, mix(1.0, 0.78, smoothstep(0.05, 0.3, rough))); vec3 l = reflect(-ve, h);
  if (l.z <= 0.0) { h = vec3(0.0, 0.0, 1.0); l = reflect(-ve, h); } rd = B * l; float g = dot(rd, gn); if (g < 0.02) rd = normalize(rd + gn * (0.04 - 1.6 * g)); // a normal map may bend the ray into the ground: bounce it back out
  pdf = rtPdf(a, h.z, max(ve.z, 0.02)); return true;
}
`;
const HIZ = (first) => /* glsl */`${first ? '' : 'uniform highp sampler2D tSrc;'} uniform vec4 uSz; uniform int uLevel; // dst w, h, src w, h
void main() { vec2 s = uSz.zw / uSz.xy; ivec2 lo = ivec2(floor(floor(gl_FragCoord.xy) * s + 1e-3)), hi = ivec2(ceil((floor(gl_FragCoord.xy) + 1.0) * s - 1e-3)) - 1; hi = min(hi, ivec2(uSz.zw) - 1); float k = 0.0;
  for (int y = lo.y; y <= hi.y; y++) for (int x = lo.x; x <= hi.x; x++) k = max(k, ${first ? '1.0 / max(texelFetch(tLinDepth, ivec2(x, y), 0).r, 1e-3)' : 'texelFetch(tSrc, ivec2(x, y), uLevel).r'}); fragColor = vec4(k); }`;
const FRAG = /* glsl */`${SAMPLING}${TRACE_PX}${RAYGEN}
uniform highp sampler2D tHzA; uniform highp sampler2D tHzB; uniform vec4 uHz; // base w, h, levels, max steps
float hz(ivec2 c, int l) { return (l & 1) == 0 ? texelFetch(tHzA, c, l).r : texelFetch(tHzB, c, l).r; }
/** Returns confidence. uv: hit, t: metres along the ray. */
float march(vec3 vp, vec3 vd, vec3 gn, float noise, out vec2 uv, out float t) {
  float z0 = -vp.z; vec3 o = vp + gn * (0.004 + 0.0025 * z0) + vd * 0.01; float tm = 400.0; if (vd.z > 0.0) tm = min(tm, (-uClip.x * 1.5 - o.z) / vd.z); if (tm < 0.02) return 0.0; // stop short of the near plane: rays towards the camera must not wrap around
  vec3 e = o + vd * tm, a = vec3(projectView(o).xy, -1.0 / o.z), b = vec3(projectView(e).xy, -1.0 / e.z), d = b - a; float len = length(d.xy * uRes.xy); if (len < 1.0) return 0.0;
  vec2 inv = 1.0 / vec2(abs(d.x) < 1e-9 ? 1e-9 : d.x, abs(d.y) < 1e-9 ? 1e-9 : d.y), tx = max((0.0 - a.xy) * inv, (1.0 - a.xy) * inv); float tEnd = min(1.0, min(tx.x, tx.y)); // where it leaves the screen
  vec2 st = vec2(d.x > 0.0 ? 1.0 : 0.0, d.y > 0.0 ? 1.0 : 0.0), nud = (st * 2.0 - 1.0) * 0.0025 / uHz.xy; int l = 0, L = int(uHz.z) - 1; float s = 0.0; vec3 p = a; bool hit = false;
  { vec2 r = uHz.xy, tb = ((floor(p.xy * r) + st) / r + nud - a.xy) * inv; s = min(tb.x, tb.y); p = a + d * s; }
  int N = int(uHz.w); for (int i = 0; i < N; i++) {
    if (s >= tEnd) break; vec2 r = vec2(ivec2(uHz.xy) >> l); ivec2 c = ivec2(p.xy * r); float k = hz(c, l); vec2 tb = ((vec2(c) + st) / r + nud - a.xy) * inv; float tn = min(tb.x, tb.y), tz = d.z < 0.0 ? (k - a.z) / d.z : 1e9; bool above = p.z > k;
    if (above && tz > tn) { s = tn; p = a + d * s; l = min(l + 1, L); } else { if (above) { s = max(s, tz); p = a + d * s; } if (l == 0) { hit = true; break; } l--; }
  }
  if (!hit || s >= tEnd) return 0.0; uv = p.xy; ivec2 px = clamp(ivec2(uv * uRes.xy), ivec2(0), ivec2(uRes.xy) - 1); if (isSky(texelFetch(tDepth, px, 0).r)) return 0.0;
  float zb = texelFetch(tLinDepth, px, 0).r, zr = 1.0 / p.z, dz = zr - zb, th = 0.10 + 0.035 * zb; if (dz < -th || dz > th) return 0.0;
  vec3 hp = viewPosFromLinear(uv, zb), n = octDecode(texelFetch(tNormalRough, px, 0).xy); t = dot(hp - vp, vd); if (t < 0.02) return 0.0; if (dot(n, vd) > 0.12) return 0.0; // a back side we cannot see
  vec2 m = min(uv, 1.0 - uv); return smoothstep(0.0, 0.06, min(m.x, m.y * uRes.y * uRes.z * 1.6)) * (1.0 - smoothstep(0.6, 1.0, abs(dz) / th));
}
void main() {
  fragColor = vec4(0.0); fragColor1 = vec4(0.0); ivec2 f; float z, pdf, rough; vec3 vp, gn, rd; if (!rayGen(ivec2(gl_FragCoord.xy), f, z, vp, gn, rd, pdf, rough)) return;
  vec2 uv; float t = ${FAR_T.toFixed(1)}, c = march(vp, rd, gn, 0.0, uv, t); vec3 col = vec3(0.0);
  if (c > 0.0) {
    #ifdef HAS_PREV
    vec2 h = uv - texelFetch(tVelocity, ivec2(uv * uRes.xy), 0).xy; if (any(lessThan(h, vec2(0.0))) || any(greaterThan(h, vec2(1.0)))) c = 0.0; else col = textureLod(tHdrPrev, h, 0.0).rgb;
    #else
    col = textureLod(tColor, uv, 0.0).rgb;
    #endif
    col = min(col, vec3(60.0 / uExposure)); if (any(isnan(col))) col = vec3(0.0);
  } else t = ${FAR_T.toFixed(1)};
  fragColor = vec4(col, c); fragColor1 = vec4(octEncode(viewToWorldDir(rd)), t, min(pdf, 60000.0));
}`;
export default class SSRPass {
  static id = 'ssr'; static stage = 'lighting'; static order = 400;
  constructor(p, G) {
    this.p = p; this.G = G; this.lv = 0; const N = THREE.NearestFilter; this.u = { uTr: { value: new THREE.Vector4() }, uSub: { value: new THREE.Vector2() }, uMaxRough: { value: 0.45 }, tHzA: { value: null }, tHzB: { value: null }, uHz: { value: new THREE.Vector4() } };
    this.mats = {}; this.uz = { tSrc: { value: null }, uSz: { value: new THREE.Vector4() }, uLevel: { value: 0 } }; this.mZ0 = fsMaterial({ name: 'hiz0', frag: HIZ(true), uniforms: this.uz }); this.mZ = fsMaterial({ name: 'hiz', frag: HIZ(false), uniforms: this.uz });
    const hz = (n) => { const r = p.createRT(n, { scale: 0.5, type: THREE.FloatType, format: THREE.RedFormat, filter: N, mips: true }); r.texture.minFilter = THREE.NearestMipmapNearestFilter; r.texture.magFilter = N; return r; }; this.hz = [hz('hizA'), hz('hizB')]; this.resolve = new ReflResolve(p, 'refl');
  }
  enabled(q) { return q.ssr > 0 && q.reflections !== 0; }
  build(ctx) {
    const [A, B] = this.hz, w = A.width, h = A.height, n = Math.min(7, Math.floor(Math.log2(Math.min(w, h))) - 1), u = this.uz; u.uSz.value.set(w, h, ctx.res.x, ctx.res.y); ctx.fs(this.mZ0, { rt: A, level: 0 });
    for (let l = 1; l < n; l++) { const src = this.hz[(l - 1) & 1], dst = this.hz[l & 1]; u.tSrc.value = src.texture; u.uLevel.value = l - 1; u.uSz.value.set(Math.max(1, w >> l), Math.max(1, h >> l), Math.max(1, w >> (l - 1)), Math.max(1, h >> (l - 1))); this.T ||= { rt: null, level: 0 }; this.T.rt = dst; this.T.level = l; ctx.fs(this.mZ, this.T); } this.lv = n;
  }
  render(ctx) {
    const p = this.p, q = ctx.q, sc = q.ssrScale || 0.5; if (!this.rt || this.sc !== sc) { if (this.rt) p.releaseRT('ssr'); this.sc = sc; this.rt = p.createRT('ssr', { scale: sc, count: 2, filter: THREE.NearestFilter }); }
    this.build(ctx); const u = this.u, sub = subPixel(ctx.frame); scaleOf(this.rt, ctx, u.uTr.value); u.uSub.value.set(sub[0], sub[1]); u.uMaxRough.value = q.reflRough ?? 0.45; u.tHzA.value = this.hz[0].texture; u.tHzB.value = this.hz[1].texture; u.uHz.value.set(this.hz[0].width, this.hz[0].height, this.lv, q.ssrSteps || (q.ssrScale >= 0.75 ? 72 : 48));
    const k = ctx.hdrPrev ? 1 : 0, m = (this.mats[k] ||= fsMaterial({ name: 'ssr', outputs: 2, uniforms: u, defines: { HAS_PREV: !!k }, frag: FRAG })); ctx.fs(m, this.rt); ctx.reflRays = { r0: this.rt.textures[0], r1: this.rt.textures[1], rt: this.rt, sub, frame: ctx.frame };
    const rs = p.get('rtscene'); const rr = p.get('rtreflect'); if (!(rr?.__on && rs?.live && (rr.ok || sync(p)))) this.resolve.run(ctx, ctx.reflRays.r0, ctx.reflRays.r1, this.rt, sub, u.uMaxRough.value); rs?.count?.('_ssr', ctx.reflRays.r1, 3, this.rt.width, this.rt.height);
  }
}
