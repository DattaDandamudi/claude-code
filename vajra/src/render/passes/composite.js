// Lighting composite: G-buffer colour + ambient occlusion + indirect specular + optional ray-traced terms -> hdr. Last pass of stage 'lighting'.
// Reads, when an earlier pass has set them this frame (all render-size or smaller textures, linear filtered):
//   ctx.ao          r: ambient visibility 0..1 (g optional: specular visibility; set ctx.aoHasSpec = true)
//   ctx.reflection  rgb: incoming radiance along the reflection, a: confidence 0..1. The rest falls back to envSpecular
//   ctx.gi          rgb: irradiance that REPLACES the sky irradiance envDiffuse(n) (same units), a: confidence
//   ctx.rtShadow    r: extra visibility multiplier for direct light 0..1 (contact or traced shadow)
// Sky pixels are left black with a = 0 for the atmosphere stage. hdr.a is the TAA reactive mask from here on.
import { fsMaterial } from '../fullscreen.js';
const FRAG = /* glsl */`
void main() {
  float d = texture(tDepth, vUv).r; vec4 c = texture(tColor, vUv);
  if (isSky(d)) { fragColor = vec4(0.0); return; }
  vec4 nr = texture(tNormalRough, vUv), sf = texture(tSpecF, vUv), vel = texture(tVelocity, vUv); int flag = flagOf(vel);
  vec3 nv = octDecode(nr.xy), N = viewToWorldDir(nv), ray = viewRay(vUv); float z = linearDepth(d); vec3 V = -normalize(ray); float NoV = saturate(dot(N, V)), rough = nr.z;
  vec3 amb = c.rgb * c.a, dir = c.rgb - amb; float ao = 1.0, sao = 1.0;
  #ifdef HAS_AO
  vec4 a = texture(tAO, vUv); ao = flag == FLAG_EMISSIVE ? 1.0 : a.r;
  #ifdef AO_SPEC
  sao = a.g;
  #else
  sao = specOcclusion(NoV, ao, rough * rough);
  #endif
  #endif
  #ifdef HAS_RTSHADOW
  if (flag != FLAG_EMISSIVE) dir *= texture(tRtShadow, vUv).r;
  #endif
  #ifdef HAS_GI
  vec4 g = texture(tGI, vUv); vec3 e0 = max(envDiffuse(N), vec3(1e-4)); amb *= mix(vec3(1.0), min(g.rgb / e0, vec3(24.0)), g.a);
  #endif
  // interreflection keeps creases from going grey-black; albedo is not stored, so assume mid-tone stone
  float aom = max(ao, ((ao * 0.28 - 0.80) * ao + 1.52) * ao);
  vec3 R = reflect(-V, N); R = normalize(mix(R, N, rough * rough * 0.6)); // off-specular lean of rough lobes
  vec3 L = envSpecular(R, rough);
  #ifdef HAS_REFLECTION
  vec4 rf = texture(tReflection, vUv); L = mix(L, rf.rgb, saturate(rf.a)); sao = mix(sao, 1.0, saturate(rf.a) * (1.0 - rough));
  #endif
  vec3 col = dir + amb * aom + L * sf.rgb * sf.a * sao;
  #ifdef FALLBACK_FOG
  { float h = max(uCamPos.y - uFogBase, 0.0), dy = -ray.y * z / max(uFogHeight, 1.0), dist = length(ray) * z; float t = uFogDensity * dist * exp(-h / max(uFogHeight, 1.0)) * (abs(dy) > 1e-3 ? (exp(min(dy, 8.0)) - 1.0) / dy : 1.0);
    vec3 rd = -V; vec3 fog = envSpecular(normalize(vec3(rd.x, max(rd.y, 0.03), rd.z)), 0.6) * (0.5 + 0.5 * uFogColor / max(luma(uFogColor), 0.05)) + uSunColor * hgPhase(dot(rd, uSunDir), 0.62) * 0.35; col = mix(fog, col, exp(-min(t, 12.0))); }
  #endif
  fragColor = vec4(max(col, vec3(0.0)), 0.0);
}`;
export default class CompositePass {
  static id = 'composite'; static stage = 'lighting'; static order = 1000;
  constructor(p) { this.p = p; this.cache = new Map(); }
  render(ctx) {
    const k = (ctx.ao ? 1 : 0) | (ctx.ao && ctx.aoHasSpec ? 2 : 0) | (ctx.reflection ? 4 : 0) | (ctx.gi ? 8 : 0) | (ctx.rtShadow ? 16 : 0) | (this.p.provides.fog ? 0 : 32); let m = this.cache.get(k);
    if (!m) this.cache.set(k, m = fsMaterial({ name: 'composite', frag: FRAG, defines: { HAS_AO: !!(k & 1), AO_SPEC: !!(k & 2), HAS_REFLECTION: !!(k & 4), HAS_GI: !!(k & 8), HAS_RTSHADOW: !!(k & 16), FALLBACK_FOG: !!(k & 32) } }));
    ctx.fs(m, ctx.hdrTarget); ctx.swap();
  }
}
