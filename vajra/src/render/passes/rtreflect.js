// Ray-traced reflections. Takes the rays of the ssr pass that found nothing on screen (or makes its own when ssr is off) and follows them through the BVH: off-screen architecture,
// the back of columns, characters behind the camera. A hit that happens to be visible takes last frame's image, anything else is shaded from its proxy (rt/trace.glsl.js, SHADE).
// One ray per trace texel (q.rtScale of the render size, half by default); with q.rt == 1 and rtScale <= 0.5 a checkerboard halves that again and the resolver fills in over two frames.
import * as THREE from 'three';
import { fsMaterial } from '../fullscreen.js';
import { SAMPLING, TRACE, SHADE } from '../rt/trace.glsl.js';
import { ReflResolve, TRACE_PX, subPixel, scaleOf, sync, ready, FAR_T } from './denoise.js';
import { RAYGEN } from './ssr.js';

const FRAG = /* glsl */`${SAMPLING}${TRACE_PX}${TRACE}${SHADE}
#ifdef OWN_RAYS
${RAYGEN}
#else
uniform sampler2D tRay0; uniform highp sampler2D tRay1;
#endif
uniform vec4 uR; // max distance, max steps, checkerboard, frame parity
void main() {
  ivec2 t = ivec2(gl_FragCoord.xy); fragColor = vec4(0.0); fragColor1 = vec4(0.0); fragColor2 = vec4(0.0); vec4 r0 = vec4(0.0), r1; vec3 vp, rd, gn; ivec2 f; float z, rough;
  #ifdef OWN_RAYS
  float pdf; if (!rayGen(t, f, z, vp, gn, rd, pdf, rough)) return; rd = viewToWorldDir(rd); r1 = vec4(octEncode(rd), ${FAR_T.toFixed(1)}, min(pdf, 60000.0));
  #else
  r1 = texelFetch(tRay1, t, 0); if (r1.w <= 0.0) return; r0 = texelFetch(tRay0, t, 0); if (r0.a > 0.98) { fragColor = r0; fragColor1 = r1; return; }
  #endif
  if (uR.z > 0.5 && ((t.x + t.y + int(uR.w)) & 1) == 1) { if (r0.a > 0.5) { fragColor = vec4(r0.rgb, 1.0); fragColor1 = r1; } return; } // the other half of the board: next frame
  #ifndef OWN_RAYS
  f = fullPx(t); z = texelFetch(tLinDepth, f, 0).r; rd = octDecode(r1.xy); rough = texelFetch(tNormalRough, f, 0).z; vp = viewPosFromLinear(pxUv(f), z); gn = rtGeoNormal(f, z, vp);
  #endif
  vec3 wp = (uInvView * vec4(vp, 1.0)).xyz, ro = wp + viewToWorldDir(gn) * (uRtCfg.w + 0.002 * z); RtHit h; float dist = uR.x; bool hit = rtTrace(ro, rd, dist, int(uR.y), h); vec3 env = rtSky(rd, max(rough * 0.6, 0.02)), c = env; float T = ${FAR_T.toFixed(1)};
  if (hit) { RtSurf s; rtSurface(ro, rd, h, s); rtSeed = blue2(vec2(t), 9); c = rtRadiance(rd, s); T = h.t; float fade = smoothstep(dist * 0.7, dist, h.t); c = mix(c, env, fade); }
  c = min(c, vec3(60.0 / uExposure)); if (any(isnan(c))) c = vec3(0.0); fragColor = vec4(mix(c, r0.rgb, r0.a), 1.0); fragColor1 = vec4(r1.xy, r0.a > 0.5 ? r1.z : T, r1.w); fragColor2 = vec4(1.0, float(h.steps) / 255.0, hit ? 1.0 : 0.0, 1.0);
}`;
export default class RTReflectPass {
  static id = 'rtreflect'; static stage = 'lighting'; static order = 500;
  constructor(p, G) { this.p = p; this.G = G; this.mats = new Map(); this.resolve = null; this.own = new ReflResolve(p, 'rtrefl'); this.u = { uTr: { value: new THREE.Vector4() }, uSub: { value: new THREE.Vector2() }, uMaxRough: { value: 0.45 }, tRay0: { value: null }, tRay1: { value: null }, uR: { value: new THREE.Vector4() }, uRtScreen: { value: 0 } }; }
  enabled(q) { return q.rt >= 1 && q.reflections !== 0; }
  render(ctx) {
    const p = this.p, q = ctx.q, S = p.get('rtscene'), R = ctx.reflRays?.frame === ctx.frame ? ctx.reflRays : null; if (!S?.live) { this.ok = false; S?.clearCount('reflect'); return; }
    const sc = R ? p.get('ssr').sc : q.rtScale || 0.5; if (!this.rt || this.sc !== sc) { if (this.rt) p.releaseRT('rtreflect'); this.sc = sc; this.rt = p.createRT('rtreflect', { scale: sc, count: 3, filter: THREE.NearestFilter }); this.rt.textures[2].type = THREE.UnsignedByteType; }
    const own = !R, pr = q.gi !== 0, k = (own ? 1 : 0) | (pr ? 2 : 0) | (q.rt >= 2 ? 4 : 0); let m = this.mats.get(k);
    if (!m) this.mats.set(k, (m = fsMaterial({ name: 'rtreflect', outputs: 3, uniforms: { ...S.uniforms, ...this.u }, defines: { OWN_RAYS: own, RT_SCREEN: true, RT_PROBES: pr, RT_SUN_RAY: !pr || q.rt >= 2, RT_AMB_RAY: !pr }, frag: FRAG })));
    const was = this.ok; this.ok = ready(p, m, this.rt); if (!this.ok || (R && !was && !sync(p))) return; this.u.uRtScreen.value = ctx.hdrPrev ? 1 : 0; // ssr looked at this.ok a moment ago and has done the resolve itself
    const u = this.u, sub = R ? R.sub : subPixel(ctx.frame); scaleOf(this.rt, ctx, u.uTr.value); u.uSub.value.set(sub[0], sub[1]); u.uMaxRough.value = q.reflRough ?? 0.45; u.tRay0.value = R?.r0 || null; u.tRay1.value = R?.r1 || null;
    const chk = q.rtChecker ?? (q.rt === 1 && sc <= 0.5); u.uR.value.set(q.rtDistance || 260, q.rtSteps || (q.rt >= 2 ? 128 : 88), chk ? 1 : 0, ctx.frame & 1); ctx.fs(m, this.rt);
    (R ? p.get('ssr').resolve : this.own).run(ctx, this.rt.textures[0], this.rt.textures[1], this.rt, sub, u.uMaxRough.value);
    ctx.rtSteps = this.rt.textures[2]; S.count('reflect', this.rt.textures[2], 0, this.rt.width, this.rt.height); S.count('_reflectSteps', this.rt.textures[2], 1, 255, 1, 'sum');
  }
}
