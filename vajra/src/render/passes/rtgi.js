// One-bounce diffuse light, traced. One cosine-distributed ray per texel at half the RT scale (a quarter of the pixels at rtScale 1), and what it finds: last frame's image when the
// point is on screen (which carries earlier bounces, so light keeps travelling), a shaded proxy when it is not, the sky when nothing is there. Filtered by SVGF in denoise.js.
// Light at the places rays hit comes from the probe grids (rt/probes.js), so the second and later bounces are there too. q.rt 2: 50 m and 64 steps, q.rt 3: 80 m and 88 steps.
// Sets ctx.gi: irradiance that replaces the sky irradiance envDiffuse(n), so rooms go dark, red walls colour the floor and nothing is counted twice.
import * as THREE from 'three';
import { fsMaterial } from '../fullscreen.js';
import { SAMPLING, TRACE, SHADE } from '../rt/trace.glsl.js';
import { geo, scaleOf, ready, SVGF } from './denoise.js';

/** Last frame's surfaces before fog and glow were laid over them. The finished image will not do as a light source: haze between the camera and a wall would be counted as light from that wall. */
class RTKeep {
  static id = 'rtkeep'; static stage = 'lighting'; static order = 1001;
  constructor(p) { this.p = p; this.frame = -9; this.m = fsMaterial({ name: 'rt-keep', frag: 'void main() { fragColor = vec4(min(textureLod(tHdr, vUv, 0.0).rgb, vec3(6000.0)), 1.0); }' }); }
  enabled(q) { return q.rt >= 2 && q.gi !== 0; }
  valid(ctx) { return this.rt && this.frame === ctx.frame - 1 && !ctx.cut && !ctx.resized; }
  render(ctx) { this.rt ||= this.p.createRT('rtLit', { scale: 0.5 }); ctx.fs(this.m, this.rt); this.frame = ctx.frame; }
}
const FRAG = /* glsl */`uniform sampler2D tLit;${SAMPLING}${TRACE}${SHADE}
uniform highp sampler2D tGz; uniform sampler2D tGn; uniform vec4 uTr; uniform vec4 uGi; // distance, steps
void main() {
  ivec2 t = ivec2(gl_FragCoord.xy), f = min(ivec2((vec2(t) + 0.5) * uTr.zw), ivec2(uRes.xy) - 1); vec4 g = texelFetch(tGn, t, 0); fragColor = vec4(0.0); fragColor1 = vec4(0.0); if (g.w > 8.0 || g.w == 4.0) return;
  float z = texelFetch(tGz, t, 0).r; vec3 vp = viewPosFromLinear((vec2(f) + 0.5) * uRes.zw, z), n = viewToWorldDir(octDecode(g.xy)), gn = viewToWorldDir(rtGeoNormal(f, z, vp)), wp = (uInvView * vec4(vp, 1.0)).xyz; if (dot(gn, n) < 0.3) gn = n;
  vec2 u = blue2(vec2(t), 7); vec3 rd = rtBasis(n) * rtCosine(u); float k = dot(rd, gn); if (k < 0.01) rd = normalize(rd + gn * (0.02 - 1.7 * k));
  vec3 ro = wp + gn * (uRtCfg.w * 1.5 + 0.003 * z); RtHit h; bool hit = rtTrace(ro, rd, uGi.x, int(uGi.y), h); vec3 c = rtSky(rd, 0.55); float T = uGi.x;
  // a back face means the ray started in a recess that the proxy does not have: lit like the start
  if (hit) { RtSurf s; rtSurface(ro, rd, h, s); rtSeed = blue2(vec2(t), 9); s.emi = min(s.emi, vec3(3.0 / uExposure)); vec3 r = h.back ? s.alb * 0.3183 * rtAmbient(ro, n, gn, s.alb) : rtRadiance(rd, s); T = h.t; c = mix(r, c, smoothstep(uGi.x * 0.75, uGi.x, h.t)); }
  float l = maxc(c) * uExposure; c *= min(1.0, 6.0 / max(l, 1e-6)); if (any(isnan(c)) || any(isinf(c))) c = vec3(0.0);
  fragColor = vec4(c, T); fragColor1 = vec4(1.0, float(h.steps) / 255.0, 0.0, 0.0);
}`;
export default class RTGIPass {
  static id = 'rtgi'; static stage = 'lighting'; static order = 300;
  constructor(p, G) { this.p = p; this.G = G; this.mats = new Map(); this.u = { tGz: { value: null }, tGn: { value: null }, uTr: { value: new THREE.Vector4() }, uGi: { value: new THREE.Vector4() } }; this.svgf = new SVGF(p, 'gi'); this.keep = p.addPass(RTKeep); this.u.tLit = { value: null }; this.u.uRtScreen = { value: 0 }; }
  enabled(q) { return q.rt >= 2 && q.gi !== 0; }
  render(ctx) {
    const p = this.p, q = ctx.q, S = p.get('rtscene'); if (!S?.live) { S?.clearCount('gi'); return; } const sc = q.giScale || Math.max(0.25, 0.5 * (q.rtScale || 0.5));
    if (!this.rt || this.sc !== sc) { if (this.rt) p.releaseRT('rtgi'); this.sc = sc; this.rt = p.createRT('rtgi', { scale: sc, count: 2, filter: THREE.NearestFilter }); this.rt.textures[1].type = THREE.UnsignedByteType; }
    const g = geo(ctx, p, sc), u = this.u, prev = !!this.keep?.valid(ctx), pr = !!p.get('rtprobe')?.__on, k = pr ? 1 : 0; u.uRtScreen.value = prev ? 1 : 0; scaleOf(this.rt, ctx, u.uTr.value); u.tLit.value = prev ? this.keep.rt.texture : null; u.tGz.value = g.z; u.tGn.value = g.nr; u.uGi.value.set(q.rt >= 3 ? 80 : 50, q.rt >= 3 ? 88 : 64, 0, 0);
    let m = this.mats.get(k); if (!m) this.mats.set(k, (m = fsMaterial({ name: 'rtgi', outputs: 2, uniforms: { ...S.uniforms, ...u }, defines: { RT_SCREEN: true, RT_IMAGE: 'tLit', RT_PROBES: pr, RT_SUN_RAY: true, RT_AMB_RAY: !pr }, frag: FRAG }))); this.ok = ready(p, m, this.rt); if (!this.ok) return; ctx.fs(m, this.rt); ctx.gi = this.svgf.run(ctx, this.rt.textures[0], g, sc);
    S.count('gi', this.rt.textures[1], 0, this.rt.width, this.rt.height); S.count('_giSteps', this.rt.textures[1], 1, 255, 1, 'sum');
  }
}
