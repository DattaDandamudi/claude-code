// G.render.debugView(name) or ?view=name. Any texture that a pass put on ctx can be shown too: debugView('reflection'), debugView('gi'), debugView('bloom') ...
import { fsMaterial } from '../fullscreen.js';
const T = (code) => `vec3 s(vec3 c) { return pow(clamp(c, 0.0, 1.0), vec3(0.4545)); } void main() { vec3 o = vec3(0.0); ${code} fragColor = vec4(o, 1.0); }`;
const EX = '* uExposure';
const VIEWS = {
  color: `vec3 c = texture(tColor, vUv).rgb ${EX}; o = s(c / (1.0 + c));`,
  ambient: `vec4 t = texture(tColor, vUv); vec3 c = t.rgb * t.a ${EX}; o = s(c / (1.0 + c));`,
  direct: `vec4 t = texture(tColor, vUv); vec3 c = t.rgb * (1.0 - t.a) ${EX}; o = s(c / (1.0 + c));`,
  ambfrac: 'o = texture(tColor, vUv).aaa;',
  normal: 'o = isSky(texture(tDepth, vUv).r) ? vec3(0.0) : viewToWorldDir(octDecode(texture(tNormalRough, vUv).xy)) * 0.5 + 0.5;',
  viewnormal: 'o = octDecode(texture(tNormalRough, vUv).xy) * 0.5 + 0.5;',
  rough: 'o = texture(tNormalRough, vUv).zzz;', metal: 'o = texture(tNormalRough, vUv).www;',
  velocity: 'vec2 v = texture(tVelocity, vUv).xy * uRes.xy; o = vec3(0.5 + v * 0.06, 0.5); o = mix(o, vec3(1.0), step(length(fract(gl_FragCoord.xy / 32.0) - 0.5), 0.04));',
  bakedao: 'o = texture(tVelocity, vUv).zzz;',
  flags: 'int f = flagOf(texture(tVelocity, vUv)); o = f == 0 ? vec3(0.25) : f == 1 ? vec3(1.0, 0.55, 0.45) : f == 2 ? vec3(0.2, 0.8, 0.25) : f == 3 ? vec3(0.2, 0.45, 1.0) : vec3(1.0, 0.9, 0.2);',
  specF: 'o = s(texture(tSpecF, vUv).rgb);', specocc: 'o = texture(tSpecF, vUv).aaa;',
  depth: 'float z = texture(tLinDepth, vUv).r; o = vec3(fract(z), log2(1.0 + z) / 12.0, z > uClip.y * 0.98 ? 1.0 : 0.0);',
  shadow: 'o = vec3(texture(tShadowBlk, vUv).r);',
  sunvis: 'float d = texture(tDepth, vUv).r; if (!isSky(d)) { vec3 n = viewToWorldDir(octDecode(texture(tNormalRough, vUv).xy)); o = vec3(dot(n, uSunDir) > 0.0 ? sunShadow(worldPosFromDepth(vUv, d), n, ign(gl_FragCoord.xy)) : 0.0); }',
  cascades: 'float d = texture(tDepth, vUv).r; if (!isSky(d)) { vec3 q; int c = shadowCascade(worldPosFromDepth(vUv, d), 0.0, q); vec3 k = c == 0 ? vec3(1, .3, .3) : c == 1 ? vec3(.3, 1, .3) : c == 2 ? vec3(.3, .4, 1) : c == 3 ? vec3(1, 1, .3) : vec3(.4); o = k * (0.35 + 0.65 * sunShadowFast(worldPosFromDepth(vUv, d))) * (0.8 + 0.2 * step(0.5, fract(q.x * 64.0)) * step(0.5, fract(q.y * 64.0))); }',
  hdr: `vec3 c = texture(tHdr, vUv).rgb ${EX}; o = s(c / (1.0 + c));`, reactive: 'o = texture(tHdr, vUv).aaa;',
  resolved: `vec3 c = texture(tHdrOut, vUv).rgb ${EX}; o = s(c / (1.0 + c));`, samples: 'o = vec3(texture(tHdrOut, vUv).a / 24.0);',
  reproject: 'float z = texture(tLinDepth, vUv).r; vec4 p = reprojectWorld(worldPosFromLinear(vUv, z)); float zp = texture(tDepthPrev, p.xy).r; o = p.w < 0.5 ? vec3(0, 0, 1) : vec3(abs(zp - p.z) / p.z * 20.0);',
  env: `float a = (vUv.x - 0.5) * 6.2831853, e = (vUv.y - 0.5) * 3.14159265; vec3 c = envSpecular(vec3(sin(a) * cos(e), sin(e), -cos(a) * cos(e)), 0.0) ${EX}; o = s(c / (1.0 + c));`,
  envrough: `float a = (fract(vUv.x * 3.0) - 0.5) * 6.2831853, e = (fract(vUv.y * 2.0) - 0.5) * 3.14159265; float r = (floor(vUv.x * 3.0) + 3.0 * (1.0 - floor(vUv.y * 2.0))) / 5.0; vec3 c = envSpecular(vec3(sin(a) * cos(e), sin(e), -cos(a) * cos(e)), r) ${EX}; o = s(c / (1.0 + c));`,
  envdiffuse: `float a = (vUv.x - 0.5) * 6.2831853, e = (vUv.y - 0.5) * 3.14159265; vec3 c = envDiffuse(vec3(sin(a) * cos(e), sin(e), -cos(a) * cos(e))) * 0.3183 ${EX}; o = s(c / (1.0 + c));`,
  noise: 'vec4 n = texture(tNoise, vUv * 2.0); o = vUv.y > 0.5 ? (vUv.x < 0.5 ? n.rrr : n.ggg) : (vUv.x < 0.5 ? n.bbb : n.aaa);', bluenoise: 'o = vec3(texelFetch(tBlueNoise, ivec2(gl_FragCoord.xy / 2.0) & 127, 0).rg, 0.5);',
};
export default function makeViews(p) {
  const cache = new Map(), any = fsMaterial({ name: 'view-any', uniforms: { tAny: { value: null } }, frag: `uniform sampler2D tAny; ${T(`vec4 t = texture(tAny, vUv); vec3 c = t.rgb; if (c.g == 0.0 && c.b == 0.0) c = c.rrr; o = s(c * uExposure / (1.0 + maxc(c) * uExposure));`)}` });
  return { names: VIEWS, draw(name, ctx) {
    if (VIEWS[name]) { let m = cache.get(name); if (!m) cache.set(name, m = fsMaterial({ name: 'view-' + name, frag: T(VIEWS[name]) })); ctx.fs(m, null); return; }
    const v = ctx[name] || p.rts.get(name)?.rt; any.uniforms.tAny.value = v?.isTexture ? v : v?.texture || null; ctx.fs(any, null);
  } };
}
