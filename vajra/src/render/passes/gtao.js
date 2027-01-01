// Ground-truth ambient occlusion with bent normals (Jimenez 2016, after Intel's XeGTAO). Trace at q.aoScale (half resolution on low..high), accumulated over ~12 frames in the
// same pass, then a full-resolution joint-bilateral upsample that also turns the bent cone into specular occlusion.
// Sets ctx.ao: r ambient visibility, g specular visibility (ctx.aoHasSpec). Fetches per frame at half resolution: 2 slices x 2 sides x 4 steps = 16 depth reads + 10.
import * as THREE from 'three';
import { fsMaterial } from '../fullscreen.js';
import { geo, scaleOf, HIST_GLSL } from './denoise.js';

const TRACE = /* glsl */`${HIST_GLSL}
uniform highp sampler2D tGz; uniform sampler2D tGn; uniform sampler2D tHist; uniform vec4 uTr; uniform vec4 uAO; uniform float uFresh; // radius m, slices, steps, max radius in texels
ivec2 rep(ivec2 t) { return min(ivec2((vec2(t) + 0.5) * uTr.zw), ivec2(uRes.xy) - 1); }
vec3 posAt(ivec2 t) { return viewPosFromLinear((vec2(rep(t)) + 0.5) * uRes.zw, texelFetch(tGz, t, 0).r); }
float acosF(float x) { float a = abs(x), r = (-0.156583 * a + 1.5707963) * sqrt(max(1.0 - a, 0.0)); return x >= 0.0 ? r : PI - r; }
void main() {
  ivec2 t = ivec2(gl_FragCoord.xy), hi = ivec2(uTr.xy) - 1; vec4 g = texelFetch(tGn, t, 0); fragColor = vec4(1.0, 0.0, 0.0, 0.0); if (g.w > 8.0) return;
  vec3 p = posAt(t), v = -normalize(p), n = octDecode(g.xy); float z = -p.z, vis = 1.0; vec3 bent = n; float rpx = min(uAO.x / (z * 2.0 * uClip.w) * uTr.y, uAO.w); p += n * (0.0012 * z) + v * (0.0006 * z);
  float fade = 1.0 - smoothstep(120.0, 200.0, z);
  if (rpx > 1.2 && fade > 0.0) {
    vec2 u = blue2(vec2(t), 1); float S = uAO.y, J = uAO.z, rr = min(uAO.x, uAO.w / uTr.y * z * 2.0 * uClip.w); vis = 0.0; bent = vec3(0.0);
    for (float s = 0.0; s < S; s += 1.0) {
      float ph = (s + u.x) / S * PI; vec2 om = vec2(cos(ph), sin(ph)); vec3 dv = vec3(om, 0.0), od = dv - dot(dv, v) * v, ax = normalize(cross(dv, v)), pn = n - ax * dot(n, ax); float pl = length(pn), sg = sign(dot(od, pn)), cn = saturate(dot(pn, v) / max(pl, 1e-5)), nn = sg * acosF(cn);
      float l0 = cos(nn + 1.5707963), l1 = cos(nn - 1.5707963), h0 = l0, h1 = l1;
      for (float j = 0.0; j < J; j += 1.0) {
        float k = (j + fract(u.y + s * 0.618 + j * 0.382)) / J; k *= k; vec2 o = om * max(k * rpx, j + 1.0);
        for (int side = 0; side < 2; side++) {
          vec2 q = gl_FragCoord.xy + (side == 0 ? o : -o); if (any(lessThan(q, vec2(0.0))) || any(greaterThanEqual(q, uTr.xy))) continue; vec3 d = posAt(ivec2(q)) - p; float L = length(d), w = saturate((rr - length(vec3(d.xy, d.z * 1.4))) / (rr * 0.62)), c = dot(d / max(L, 1e-5), v); // z stretched: thin things in front occlude less
          if (side == 0) h0 = max(h0, mix(l0, c, w)); else h1 = max(h1, mix(l1, c, w));
        }
      }
      float a0 = -acosF(h1), a1 = acosF(h0); a0 = nn + clamp(a0 - nn, -1.5707963, 1.5707963); a1 = nn + clamp(a1 - nn, -1.5707963, 1.5707963); float sn = sin(nn);
      vis += pl * 0.25 * ((cn + 2.0 * a0 * sn - cos(2.0 * a0 - nn)) + (cn + 2.0 * a1 * sn - cos(2.0 * a1 - nn)));
      float ba = 0.5 * (a0 + a1); bent += pl * (v * cos(ba) + normalize(od) * sin(ba)); // middle of the open arc
    }
    vis = clamp(vis / S, 0.03, 1.0); bent = dot(bent, bent) > 1e-6 ? normalize(bent) : n; vis = mix(1.0, vis, fade);
  }
  vec3 bw = viewToWorldDir(bent); vec4 cur = vec4(vis, octEncode(bw), 1.0); vec2 uv = (vec2(rep(t)) + 0.5) * uRes.zw, h;
  if (uFresh < 0.5 && histUv(uv, z, texelFetch(tVelocity, rep(t), 0), 1.0, h)) {
    vec4 a = textureLod(tHist, h, 0.0); float px = length(uv - h) * uRes.x, N = min(a.w, mix(12.0, 6.0, saturate(px / 12.0))); if (N > 0.5) { float k = 1.0 / (N + 1.0); cur.x = mix(a.x, vis, k); cur.yz = octEncode(normalize(mix(octDecode(a.yz), bw, k))); cur.w = N + 1.0; } }
  fragColor = cur;
}`;
const UP = /* glsl */`
uniform highp sampler2D tGz; uniform sampler2D tGn; uniform sampler2D tRaw; uniform vec4 uTr; uniform float uPower;
void main() {
  ivec2 x = ivec2(gl_FragCoord.xy); if (isSky(texelFetch(tDepth, x, 0).r)) { fragColor = vec4(1.0); return; } vec4 nr = texelFetch(tNormalRough, x, 0); float z = texelFetch(tLinDepth, x, 0).r; vec3 n = octDecode(nr.xy), vp = viewPosFromLinear(vUv, z); vec2 tp = gl_FragCoord.xy / uTr.zw; ivec2 c = ivec2(tp), hi = ivec2(uTr.xy) - 1;
  float s = 0.0, w = 1e-5, b0 = 0.0; vec3 bent = viewToWorldDir(n) * 1e-3; float nz = 1e9;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) { ivec2 q = clamp(c + ivec2(i, j), ivec2(0), hi); vec4 g = texelFetch(tGn, q, 0); if (g.w > 8.0) continue; float zq = texelFetch(tGz, q, 0).r; vec4 r = texelFetch(tRaw, q, 0); vec2 fq = (floor((vec2(q) + 0.5) * uTr.zw) + 0.5) * uRes.zw; vec3 pq = viewPosFromLinear(fq, zq);
    vec2 d = vec2(q) + 0.5 - tp; float e = abs(dot(pq - vp, n)) / (0.012 * z + 0.004), dz = abs(zq - z); if (dz < nz) { nz = dz; b0 = r.x; } float k = exp(-dot(d, d) * 0.55 - e * e * 0.7) * (0.08 + 0.92 * pow(saturate(dot(octDecode(g.xy), n)), 6.0)); s += r.x * k; w += k; bent += octDecode(r.yz) * k; }
  float ao = w > 1e-3 ? s / w : b0; ao = pow(saturate(ao), uPower);
  // specular visibility: overlap of the unoccluded cone with the reflection lobe
  vec3 V = -normalize(vp), R = viewToWorldDir(reflect(-V, n)); float cv = sqrt(max(1.0 - ao, 0.0)), cs = exp2(-3.32193 * nr.z * nr.z), r1 = acos(clamp(cv, 0.0, 1.0)), r2 = max(acos(clamp(cs, 0.0, 1.0)), 0.06), d = acos(clamp(dot(normalize(bent), R), -1.0, 1.0));
  float ov = 1.0 - saturate((d - abs(r1 - r2)) / max(r1 + r2 - abs(r1 - r2), 1e-4)); ov = ov * ov * (3.0 - 2.0 * ov); float so = saturate(ov * (1.0 - max(cv, cs)) / max(1.0 - cs, 1e-3)); so = mix(so, 1.0, smoothstep(0.7, 0.98, ao) * 0.85); // a cone is a poor model of a nearly open hemisphere at grazing angles
  fragColor = vec4(ao, so, 0.0, 1.0);
}`;
export default class GTAOPass {
  static id = 'gtao'; static stage = 'lighting'; static order = 100;
  constructor(p) {
    this.p = p; this.i = 0; this.fresh = true; this.tr = new THREE.Vector4(); const g = { tGz: { value: null }, tGn: { value: null }, uTr: { value: this.tr } };
    this.u = { ...g, tHist: { value: null }, uAO: { value: new THREE.Vector4() }, uFresh: { value: 1 } }; this.uu = { ...g, tRaw: { value: null }, uPower: { value: 1.15 } }; this.mT = fsMaterial({ name: 'gtao', frag: TRACE, uniforms: this.u }); this.mU = fsMaterial({ name: 'gtao-up', frag: UP, uniforms: this.uu });
  }
  enabled(q) { return q.ao > 0; }
  render(ctx) {
    const p = this.p, q = ctx.q, sc = q.aoScale || 0.5; if (!this.rt || this.sc !== sc) { if (this.rt) { p.releaseRT('gtao0'); p.releaseRT('gtao1'); } this.sc = sc; this.rt = [p.createRT('gtao0', { scale: sc }), p.createRT('gtao1', { scale: sc })]; this.out ||= p.createRT('aoOut', { type: THREE.UnsignedByteType, format: THREE.RGFormat }); this.fresh = true; }
    if (ctx.cut || ctx.resized || ctx.frame - (this.last ?? -9) > 1) this.fresh = true; this.last = ctx.frame;
    const g = geo(ctx, p, sc), u = this.u, a = this.rt[this.i], b = this.rt[this.i ^= 1]; scaleOf(b, ctx, this.tr); u.tGz.value = this.uu.tGz.value = g.z; u.tGn.value = this.uu.tGn.value = g.nr; u.tHist.value = a.texture; u.uFresh.value = this.fresh ? 1 : 0; this.fresh = false;
    const wide = q.rt >= 2 && p.get('rtgi')?.__on && p.get('rtscene')?.live; u.uAO.value.set(q.aoRadius || (wide ? 0.55 : 1.3), sc >= 1 || q.ao >= 2 ? 3 : 2, 4, Math.round(b.height * 0.14)); this.uu.uPower.value = q.aoPower || 1.2; // the traced irradiance already knows the large shapes: only creases are left to do
    ctx.fs(this.mT, b); this.uu.tRaw.value = b.texture; ctx.fs(this.mU, this.out); ctx.ao = this.out.texture; ctx.aoHasSpec = true;
  }
}
