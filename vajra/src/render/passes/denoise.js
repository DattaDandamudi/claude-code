// Shared by the tracing passes. Not a pass itself.
//   geo(ctx, p, scale)      {nr, z}: normals (view oct xy, roughness, material flag) and R32F view distance at trace resolution, made once per frame and scale
//   traceSize(p, scale)     [w, h] of a trace buffer        subPixel(frame)   which pixel of its block a trace texel stands for this frame
//   HIST_GLSL               bool histUv(px, z, vel, out uv): last frame's uv of a surface, false when something else stood there
//   ReflResolve             full-resolution reflection reconstruction: neighbouring rays reused through the BRDF, then temporal accumulation along the reflected image
//   SVGF                    variance-guided temporal + a-trous filter for irradiance (rtgi) with a fast history that keeps moving things from smearing
import * as THREE from 'three';
import { fsMaterial } from '../fullscreen.js';
import { SAMPLING } from '../rt/trace.glsl.js';

export const FAR_T = 9000;
const SUB = [[0.25, 0.25], [0.75, 0.75], [0.75, 0.25], [0.25, 0.75]];
export const subPixel = (frame) => SUB[frame & 3];
export const traceSize = (p, s) => [Math.max(8, Math.ceil(p.size.w * s)), Math.max(8, Math.ceil(p.size.h * s))];
export const scaleOf = (rt, ctx, v) => v.set(rt.width, rt.height, ctx.res.x / rt.width, ctx.res.y / rt.height);

/** Trace texel <-> full-resolution pixel. uTr: trace w, h, full pixels per texel x, y. uSub: position inside the block. */
export const TRACE_PX = /* glsl */`
uniform vec4 uTr; uniform vec2 uSub;
ivec2 fullPx(ivec2 t) { return min(ivec2((vec2(t) + uSub) * uTr.zw), ivec2(uRes.xy) - 1); }
vec2 pxUv(ivec2 p) { return (vec2(p) + 0.5) * uRes.zw; }
`;
export const HIST_GLSL = /* glsl */`
bool histUv(vec2 uv, float z, vec4 vel, float tol, out vec2 h) {
  h = uv - vel.xy; if (uCut > 0.5 || any(lessThan(h, vec2(0.0))) || any(greaterThan(h, vec2(1.0)))) return false;
  float ze = -(uPrevView * vec4(worldPosFromLinear(uv, z), 1.0)).z; ivec2 p = ivec2((h - uJitter.zw) * uRes.xy - 0.5), hi = ivec2(uRes.xy) - 1; float best = 1e9;
  for (int i = 0; i < 4; i++) best = min(best, abs(texelFetch(tDepthPrev, clamp(p + ivec2(i & 1, i >> 1), ivec2(0), hi), 0).r - ze));
  return best < tol * (0.05 + 0.03 * z) + 2.0 * length(vel.xy) * z;
}
`;

/** Screenshot runs build and compile everything on the spot, unless ?rtworker=1 asks for the way the game does it. */
export const sync = (p) => p.G.harness && !p.G.params.has('rtworker');
/** Traversal shaders take a while to compile, seconds on some Windows drivers. Start it in the background; false until the program is there, and the caller does without for now. */
export function ready(p, m, rt) {
  if (m.__ready) return true; if (sync(p)) return (m.__ready = true); if (m.__ready === undefined) { m.__ready = false; const r = p.renderer, old = r.getRenderTarget(), done = () => { m.__ready = true; }; const s = new THREE.Scene(), o = new THREE.Mesh(p.fsq.mesh.geometry, m); o.frustumCulled = false; s.add(o);
    try { r.setRenderTarget(rt); r.compileAsync(s, p.fsq.cam).then(done, done); } catch { done(); } r.setRenderTarget(old); } return m.__ready;
}
let mGeo = null;
/** Block-representative geometry at trace resolution (centre pixel of each block, fixed over time, so filters see a still picture). */
export function geo(ctx, p, scale) {
  const st = (p.__geo ||= new Map()); let g = st.get(scale);
  if (!g) { const n = `rtgeo${Math.round(scale * 1000)}`; const rt = p.createRT(n, { scale, count: 2, filter: THREE.NearestFilter }); rt.textures[1].type = THREE.FloatType; rt.textures[1].format = THREE.RedFormat; st.set(scale, (g = { rt, frame: -1, nr: rt.textures[0], z: rt.textures[1], tr: new THREE.Vector4() })); }
  if (g.frame !== ctx.frame) { g.frame = ctx.frame; mGeo ||= fsMaterial({ name: 'rt-geo', outputs: 2, uniforms: { uTr: { value: null } }, frag: /* glsl */`uniform vec4 uTr;
void main() { ivec2 q = min(ivec2(gl_FragCoord.xy * uTr.zw), ivec2(uRes.xy) - 1); vec4 n = texelFetch(tNormalRough, q, 0); float z = texelFetch(tLinDepth, q, 0).r; fragColor = vec4(n.xyz, texelFetch(tDepth, q, 0).r >= 0.9999999 ? 9.0 : texelFetch(tVelocity, q, 0).w); fragColor1 = vec4(z); }` });
    mGeo.uniforms.uTr.value = scaleOf(g.rt, ctx, g.tr); ctx.fs(mGeo, g.rt); }
  return g;
}

// ------------------------------------------------------------------------------------------------ reflections
const REFL = /* glsl */`${SAMPLING}${TRACE_PX}${HIST_GLSL}
uniform sampler2D tRay0; uniform highp sampler2D tRay1; uniform sampler2D tH0; uniform sampler2D tH1; uniform float uFresh, uMaxRough;
vec3 tm(vec3 c) { return c / (1.0 + maxc(c) * uExposure * 0.5); }
vec3 itm(vec3 c) { return c / max(1.0 - maxc(c) * uExposure * 0.5, 0.004); }
void main() {
  ivec2 x = ivec2(gl_FragCoord.xy); fragColor = vec4(0.0); fragColor1 = vec4(0.0); if (isSky(texelFetch(tDepth, x, 0).r)) return;
  vec4 nr = texelFetch(tNormalRough, x, 0), vel = texelFetch(tVelocity, x, 0); float z = texelFetch(tLinDepth, x, 0).r, mask = rtReflMask(nr, texelFetch(tSpecF, x, 0), flagOf(vel), uMaxRough, z); if (mask <= 0.0) return;
  vec3 ray = viewRay(vUv), P = uCamPos + ray * z, V = -normalize(ray), N = viewToWorldDir(octDecode(nr.xy)); float rough = nr.z, a = rtAlpha(rough), NoV = dot(N, V); if (NoV < 0.02) { N = normalize(N + V * (0.02 - NoV)); NoV = 0.02; }
  vec2 tp = gl_FragCoord.xy / uTr.zw; ivec2 c = ivec2(tp), hi = ivec2(uTr.xy) - 1; float sigma = mix(0.55, 2.2, smoothstep(0.03, 0.3, rough)), k = 0.5 / (sigma * sigma);
  vec4 sum = vec4(0.0); float ws = 0.0, T = 0.0, cs = 0.0, near = 0.0; vec3 m1 = vec3(0.0), m2 = vec3(0.0); float mn = 0.0; vec4 nearest = vec4(0.0); float nd = 1e9;
  int R = rough > 0.18 ? 2 : 1;
  for (int j = -R; j <= R; j++) for (int i = -R; i <= R; i++) {
    if (R == 2 && abs(i) + abs(j) > 3) continue; ivec2 q = c + ivec2(i, j); if (any(lessThan(q, ivec2(0))) || any(greaterThan(q, hi))) continue;
    vec4 r1 = texelFetch(tRay1, q, 0); if (r1.w <= 0.0) continue; vec4 r0 = texelFetch(tRay0, q, 0); ivec2 f = fullPx(q); float zq = texelFetch(tLinDepth, f, 0).r; vec3 Pq = worldPosFromLinear(pxUv(f), zq);
    float pl = abs(dot(Pq - P, N)); if (pl > 0.02 + 0.02 * z) continue;
    vec3 Lq = octDecode(r1.xy), L = r1.z > ${(FAR_T * 0.9).toFixed(1)} ? Lq : normalize(Pq + Lq * r1.z - P); float nl = dot(N, L), nh = saturate(dot(N, normalize(V + L)));
    vec2 d = (vec2(f) + 0.5 - gl_FragCoord.xy) / uTr.zw; float g = exp(-dot(d, d) * k), dd = dot(d, d); vec3 col = tm(r0.rgb);
    if (dd < nd) { nd = dd; nearest = vec4(col, r0.a); near = r1.z; } vec3 y = rgb2ycocg(col); m1 += y; m2 += y * y; mn += 1.0;
    if (nl <= 0.0) continue; float w = min(rtD(a, nh) / r1.w, 8.0) * g; sum += vec4(col, 1.0) * w * r0.a; cs += w * r0.a; ws += w; T += w * min(r1.z, 300.0);
  }
  vec4 cur; float hitT; if (ws > 1e-5) { cur = vec4(cs > 1e-5 ? sum.rgb / cs : nearest.rgb, cs / ws); hitT = T / ws; } else { cur = nearest; hitT = min(near, 300.0); }
  // ---- history: along the surface for rough lobes, along the mirrored image for sharp ones; whichever agrees better with what we see now
  vec2 h; float n = 0.0; vec4 o = cur; bool ok = uFresh < 0.5 && histUv(vUv, z, vel, 1.0, h);
  float got = mn > 0.0 ? mix(exp(-nd * 3.0), 1.0, smoothstep(0.08, 0.3, rough)) : 0.0;
  if (ok) {
    vec4 hs = textureLod(tH0, h, 0.0); n = textureLod(tH1, h, 0.0).r; vec3 hc = tm(hs.rgb), mean = mn > 0.0 ? m1 / mn : rgb2ycocg(hc), sd = mn > 0.0 ? sqrt(max(m2 / mn - mean * mean, vec3(0.0))) : vec3(0.0);
    if (rough < 0.35) { vec4 v = reprojectWorld(uCamPos - V * (z + hitT)); vec2 vu = v.xy + uJitter.zw; if (v.w > 0.5) { vec4 hv = textureLod(tH0, vu, 0.0); if (hv.a > 0.01) { vec3 a1 = tm(hv.rgb); float e1 = length(rgb2ycocg(a1) - mean), e0 = length(rgb2ycocg(hc) - mean); if (e1 <= e0 * mix(1.35, 0.8, smoothstep(0.1, 0.35, rough))) { hc = a1; hs.a = hv.a; n = min(n, textureLod(tH1, vu, 0.0).r + 1.0); } } } }
    if (hs.a <= 0.01 && cur.a > 0.01) n = 0.0;
    float px = length(vel.xy * uRes.xy); vec3 y = rgb2ycocg(hc), e = sd * mix(2.2, 1.2, saturate(px * 0.15)) + 0.02 * mean.x + 0.002, v = y - mean, q = abs(v / e); float ma = max(q.x, max(q.y, q.z)); if (ma > 1.0 && mn > 2.0) { y = mean + v / ma; n = mix(n, min(n, 6.0), saturate(ma - 1.5)); }
    float maxN = mix(18.0, 32.0, smoothstep(0.05, 0.3, rough)); maxN = mix(maxN, 10.0, saturate(px / 16.0)); n = min(n, maxN); float al = got / (n + got + 1e-4); al = max(al, got / (maxN + 1.0)); o = mix(vec4(ycocg2rgb(y), hs.a), cur, n > 0.0 ? al : 1.0);
  }
  n += got; vec3 rgb = itm(max(o.rgb, vec3(0.0))); if (any(isnan(rgb)) || any(isinf(rgb))) { rgb = vec3(0.0); n = 0.0; o.a = 0.0; }
  fragColor = vec4(rgb, saturate(o.a) * 1.0); fragColor1 = vec4(n, hitT, mask, 0.0);
}`;
/** Last step: fade by the roughness mask (history must not remember faded values). Where nothing was traced, rough stone and cloth indoors, the sky cube is dimmed by how much less light
 *  arrives there than under the open sky (ctx.gi), so a dark hall has no sky glow on its pillars. */
const REFL_OUT = /* glsl */`uniform sampler2D tR0; uniform sampler2D tR1;
void main() {
  ivec2 x = ivec2(gl_FragCoord.xy); vec4 c = texelFetch(tR0, x, 0); c.a *= texelFetch(tR1, x, 0).b; fragColor = c;
  #ifdef HAS_GI
  if (c.a > 0.995 || isSky(texelFetch(tDepth, x, 0).r)) return; vec4 g = texelFetch(tGI, x, 0); if (g.a <= 0.0) return;
  vec4 nr = texelFetch(tNormalRough, x, 0); float r = nr.z; vec3 N = viewToWorldDir(octDecode(nr.xy)), R = reflect(normalize(viewRay(vUv)), N); R = normalize(mix(R, N, r * r * 0.6)); float k = clamp(luma(g.rgb) / max(luma(envDiffuse(N)), 1e-5), 0.0, 1.6), conf = c.a + (1.0 - c.a) * g.a, so = 1.0;
  #ifdef HAS_AO
  float s = texelFetch(tAO, x, 0).g; so = s / max(mix(s, 1.0, conf * (1.0 - r)), 0.01); // composite relaxes specular occlusion for traced light: put it back for this part
  #endif
  fragColor = vec4((c.rgb * c.a + envSpecular(R, r) * k * so * (1.0 - c.a) * g.a) / max(conf, 1e-4), conf);
  #endif
}`;
export class ReflResolve {
  constructor(p, name) {
    this.p = p; this.name = name; this.i = 0; this.fresh = true; this.u = { tRay0: { value: null }, tRay1: { value: null }, tH0: { value: null }, tH1: { value: null }, uFresh: { value: 1 }, uTr: { value: new THREE.Vector4() }, uSub: { value: new THREE.Vector2() }, uMaxRough: { value: 0.45 } };
    this.mat = fsMaterial({ name: name + '-resolve', outputs: 2, uniforms: this.u, frag: REFL }); this.uo = { tR0: { value: null }, tR1: { value: null } }; this.mOut = {};
  }
  targets() { if (!this.rt) { const mk = (n) => this.p.createRT(n, { count: 2 }); this.rt = [mk(this.name + 'A'), mk(this.name + 'B')]; this.out = this.p.createRT(this.name + 'Out'); } return this.rt; }
  run(ctx, r0, r1, traceRT, sub, maxRough) {
    const rt = this.targets(), a = rt[this.i], b = rt[this.i ^= 1], u = this.u; if (ctx.resized || ctx.cut || ctx.frame - (this.last ?? -9) > 1) this.fresh = true; this.last = ctx.frame;
    u.tRay0.value = r0; u.tRay1.value = r1; u.tH0.value = a.textures[0]; u.tH1.value = a.textures[1]; u.uFresh.value = this.fresh ? 1 : 0; u.uMaxRough.value = maxRough; scaleOf(traceRT, ctx, u.uTr.value); u.uSub.value.set(sub[0], sub[1]); this.fresh = false; ctx.fs(this.mat, b);
    this.uo.tR0.value = b.textures[0]; this.uo.tR1.value = b.textures[1]; const gi = !!ctx.gi, ao = gi && !!ctx.ao && ctx.aoHasSpec, k = (gi ? 1 : 0) | (ao ? 2 : 0); ctx.fs((this.mOut[k] ||= fsMaterial({ name: this.name + '-out', uniforms: this.uo, defines: { HAS_GI: gi, HAS_AO: ao }, frag: REFL_OUT })), this.out); ctx.reflection = this.out.texture;
  }
}

// ------------------------------------------------------------------------------------------------ irradiance
const SV_LIB = /* glsl */`
uniform highp sampler2D tGz; uniform sampler2D tGn; uniform vec4 uTr;
vec2 repUv(ivec2 t) { return (vec2(min(ivec2((vec2(t) + 0.5) * uTr.zw), ivec2(uRes.xy) - 1)) + 0.5) * uRes.zw; }
/** Same-surface weight: distance to the tangent plane and angle between normals. */
float edge(vec3 p, vec3 n, float z, ivec2 q, out vec4 g) { g = texelFetch(tGn, q, 0); if (g.w > 3.5) return 0.0; vec3 d = viewPosFromLinear(repUv(q), texelFetch(tGz, q, 0).r) - p; float e = abs(dot(d, n)) / (0.015 * z + 0.01); return exp(-e * e) * pow(saturate(dot(octDecode(g.xy), n)), 16.0); }
`;
const SV_T = /* glsl */`${SV_LIB}${HIST_GLSL}
uniform sampler2D tRaw; uniform sampler2D tH0; uniform sampler2D tH1; uniform float uFresh, uMaxN;
void main() {
  ivec2 t = ivec2(gl_FragCoord.xy), hi = ivec2(uTr.xy) - 1; vec4 g = texelFetch(tGn, t, 0); fragColor = fragColor1 = vec4(0.0); if (g.w > 3.5) return; float z = texelFetch(tGz, t, 0).r; vec2 uv = repUv(t); vec3 p = viewPosFromLinear(uv, z), n = octDecode(g.xy);
  // 5x5 pre-blur of the raw rays with a sparse kernel: tames single hot rays before they enter history
  vec4 r0 = texelFetch(tRaw, t, 0); vec3 s = r0.rgb; float w = 1.0, l0 = luma(r0.rgb), m1 = l0, m2 = l0 * l0;
  for (int i = 0; i < 12; i++) { ivec2 o = i < 8 ? ivec2(i % 3, i / 3) - 1 : ivec2(i == 8 ? 2 : i == 9 ? -2 : 0, i == 10 ? 2 : i == 11 ? -2 : 0); if (i < 8 && o == ivec2(0)) o = ivec2(1, 1); ivec2 q = t + o; if (any(lessThan(q, ivec2(0))) || any(greaterThan(q, hi))) continue; vec4 gq; float k = edge(p, n, z, q, gq) * (i < 8 ? 0.8 : 0.45); if (k < 1e-3) continue; vec3 c = texelFetch(tRaw, q, 0).rgb; float l = luma(c); s += c * k; w += k; m1 += l * k; m2 += l * l * k; }
  s /= w; m1 /= w; m2 /= w; float l = luma(s), var = max(m2 - m1 * m1, 0.0) / max(w, 1.0), N = 0.0, m = m2, fast = l; vec3 o = s; ivec2 f = min(ivec2(uv * uRes.xy), ivec2(uRes.xy) - 1); vec4 vel = texelFetch(tVelocity, f, 0); vec2 h;
  if (uFresh < 0.5 && histUv(uv, z, vel, 1.0, h)) {
    vec3 nw = viewToWorldDir(n); vec2 hp = vec2(t) + (h - uv) * uTr.xy + 1e-3; ivec2 b = ivec2(floor(hp)); vec2 fr = hp - vec2(b); vec4 a0 = vec4(0.0), a1 = vec4(0.0); float ws = 0.0;
    for (int i = 0; i < 4; i++) { ivec2 q = b + ivec2(i & 1, i >> 1); if (any(lessThan(q, ivec2(0))) || any(greaterThan(q, hi))) continue; vec4 h1 = texelFetch(tH1, q, 0); float k = ((i & 1) == 1 ? fr.x : 1.0 - fr.x) * ((i >> 1) == 1 ? fr.y : 1.0 - fr.y); k *= step(0.6, dot(octDecode(h1.zw), nw)); if (k <= 0.0) continue; a0 += texelFetch(tH0, q, 0) * k; a1 += h1 * k; ws += k; }
    if (ws > 0.05) { a0 /= ws; a1 /= ws; N = a0.a;
      // things that move by themselves (characters, doors) keep a short memory
      vec4 st = reprojectWorld((uInvView * vec4(p, 1.0)).xyz); float own = length((uv - vel.xy) - (st.xy + uJitter.zw)) * uRes.x, px = length(vel.xy) * uRes.x; N = min(N, mix(uMaxN, 7.0, saturate(own * 0.8 - 0.4))); N = min(N, mix(uMaxN, 14.0, saturate(px / 30.0)));
      fast = mix(a1.y, l, 1.0 / (min(N, 5.0) + 1.0)); float la = luma(a0.rgb), sd = sqrt(var) * 1.2 + 0.10 * fast + 1e-5, lc = clamp(la, fast - sd, fast + sd); // the light changed: the quick average pulls the slow one along
      if (N > 5.0 && la > 1e-6) { float e = abs(lc - la) / max(la, lc); a0.rgb *= lc / la; N *= 1.0 - 0.6 * saturate(e * 1.5 - 0.1); }
      float k = 1.0 / (N + 1.0); o = mix(a0.rgb, s, k); m = mix(a1.x, m2, max(k, 0.08)); }
  }
  if (any(isnan(o))) { o = s; N = 0.0; } fragColor = vec4(o, N + 1.0); fragColor1 = vec4(min(m, 60000.0), fast, octEncode(viewToWorldDir(n)));
}`;
const SV_A = /* glsl */`${SV_LIB}
uniform sampler2D tIn; uniform sampler2D tMo; uniform float uStep;
void main() {
  ivec2 t = ivec2(gl_FragCoord.xy), hi = ivec2(uTr.xy) - 1; vec4 g = texelFetch(tGn, t, 0), c = texelFetch(tIn, t, 0); fragColor = vec4(0.0);
  #ifdef FIRST
  fragColor1 = vec4(0.0);
  #endif
  if (g.w > 3.5) return; float z = texelFetch(tGz, t, 0).r, l = luma(c.rgb), var, N = 0.0; vec3 p = viewPosFromLinear(repUv(t), z), n = octDecode(g.xy);
  #ifdef FIRST
  N = c.a; float m = texelFetch(tMo, t, 0).r; var = max(m - l * l, 0.0) / max(N, 1.0); if (N < 5.0) var = max(var, l * l * 0.6); // young history: trust nothing, blur wide
  #else
  var = 0.0; float vw = 0.0; for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) { float k = (i == 0 ? 2.0 : 1.0) * (j == 0 ? 2.0 : 1.0); var += texelFetch(tIn, clamp(t + ivec2(i, j), ivec2(0), hi), 0).a * k; vw += k; } var /= vw;
  #endif
  float sl = 3.0 * sqrt(var) + 0.03 * l + 1e-6, w = 1.0, vs = var; vec3 s = c.rgb;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) { if (i == 0 && j == 0) continue; ivec2 q = t + ivec2(i, j) * int(uStep); if (any(lessThan(q, ivec2(0))) || any(greaterThan(q, hi))) continue; vec4 gq; float k = edge(p, n, z, q, gq) * (i == 0 || j == 0 ? 0.6 : 0.36); if (k < 1e-3) continue; vec4 v = texelFetch(tIn, q, 0); k *= exp(-abs(luma(v.rgb) - l) / sl); s += v.rgb * k; w += k; 
    #ifndef FIRST
    vs += v.a * k * k;
    #else
    vs += var * k * k;
    #endif
  }
  fragColor = vec4(s / w, vs / (w * w));
  #ifdef FIRST
  fragColor1 = vec4(mix(c.rgb, s / w, 0.75), N);
  #endif
}`;
const SV_U = /* glsl */`${SV_LIB}
uniform sampler2D tIn;
#ifdef HAS_CONF
#define CONF_W ka += v4.a * k; kw += k; k *= v4.a;
#define CONF saturate(ka / max(kw, 1e-4))
#else
#define CONF_W
#define CONF 1.0
#endif
void main() {
  ivec2 x = ivec2(gl_FragCoord.xy); fragColor = vec4(0.0); if (isSky(texelFetch(tDepth, x, 0).r) || flagOf(texelFetch(tVelocity, x, 0)) == FLAG_EMISSIVE) return; float z = texelFetch(tLinDepth, x, 0).r; vec3 n = octDecode(texelFetch(tNormalRough, x, 0).xy), p = viewPosFromLinear(vUv, z); vec2 tp = gl_FragCoord.xy / uTr.zw; ivec2 c = ivec2(tp), hi = ivec2(uTr.xy) - 1; vec3 s = vec3(0.0), nn = vec3(0.0), fb = vec3(0.0); float w = 0.0, bz = 1e9, ka = 0.0, kw = 0.0;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) { ivec2 q = clamp(c + ivec2(i, j), ivec2(0), hi); vec4 g = texelFetch(tGn, q, 0); if (g.w > 3.5) continue; float zq = texelFetch(tGz, q, 0).r; vec3 nq = octDecode(g.xy); vec4 v4 = texelFetch(tIn, q, 0); vec3 v = v4.rgb; vec2 o = vec2(q) + 0.5 - tp; float e = abs(dot(viewPosFromLinear(repUv(q), zq) - p, n)) / (0.015 * z + 0.006), k = exp(-dot(o, o) * 0.9 - e * e) * (0.02 + pow(saturate(dot(nq, n)), 6.0)); if (abs(zq - z) < bz) { bz = abs(zq - z); fb = v; } CONF_W s += v * k; nn += nq * k; w += k; }
  if (bz > 1e8) return; vec3 L = w > 1e-3 ? s / w : fb, N = viewToWorldDir(n); float d = 1.0; if (w > 1e-3) { vec3 M = viewToWorldDir(normalize(nn + n * 1e-4)); d = clamp(luma(envDiffuse(N)) / max(luma(envDiffuse(M)), 1e-5), 0.6, 1.6); } // bump detail finer than the trace grid, borrowed from the sky's own gradient
  fragColor = vec4(L * PI * d, CONF);
}`;
/** Half-resolution irradiance / PI with confidence in alpha -> full resolution irradiance. */
export class GiUpsample {
  constructor(p, name) { this.p = p; this.name = name; this.u = { tIn: { value: null }, tGz: { value: null }, tGn: { value: null }, uTr: { value: new THREE.Vector4() } }; this.m = fsMaterial({ name: name + '-up', uniforms: this.u, defines: { HAS_CONF: true }, frag: SV_U }); }
  run(ctx, tex, g) { this.out ||= this.p.createRT(this.name + 'Out'); this.u.tIn.value = tex; this.u.tGz.value = g.z; this.u.tGn.value = g.nr; scaleOf(g.rt, ctx, this.u.uTr.value); ctx.fs(this.m, this.out); return this.out.texture; }
}
export class SVGF {
  constructor(p, name) {
    this.p = p; this.name = name; this.i = 0; this.fresh = true; this.tr = new THREE.Vector4(); const g = (this.g = { tGz: { value: null }, tGn: { value: null }, uTr: { value: this.tr } });
    this.ut = { ...g, tRaw: { value: null }, tH0: { value: null }, tH1: { value: null }, uFresh: { value: 1 }, uMaxN: { value: 32 } }; this.ua = { ...g, tIn: { value: null }, tMo: { value: null }, uStep: { value: 1 } }; this.uu = { ...g, tIn: { value: null } };
    this.mT = fsMaterial({ name: name + '-temporal', outputs: 2, uniforms: this.ut, frag: SV_T }); this.mA0 = fsMaterial({ name: name + '-atrous0', outputs: 2, uniforms: this.ua, defines: { FIRST: true }, frag: SV_A }); this.mA = fsMaterial({ name: name + '-atrous', uniforms: this.ua, frag: SV_A }); this.mU = fsMaterial({ name: name + '-up', uniforms: this.uu, frag: SV_U });
  }
  run(ctx, raw, g, sc, iterations = 4) {
    const p = this.p, n = this.name; if (this.sc !== sc) { if (this.sc) for (const k of ['T', 'P0', 'P1', 'X0', 'X1', 'M0', 'M1']) p.releaseRT(n + k); this.sc = sc; const N = { scale: sc, filter: THREE.NearestFilter }; this.T = [p.createRT(n + 'M0', { ...N, count: 2 }), p.createRT(n + 'M1', { ...N, count: 2 })]; this.P = [p.createRT(n + 'P0', { ...N, count: 2 }), p.createRT(n + 'P1', { ...N, count: 2 })]; this.X = [p.createRT(n + 'X0', N), p.createRT(n + 'X1', N)]; this.out ||= p.createRT(n + 'Out'); this.fresh = true; }
    if (ctx.cut || ctx.resized || ctx.frame - (this.last ?? -9) > 1) this.fresh = true; this.last = ctx.frame; const i = this.i ^= 1, cur = this.T[i], old = this.T[i ^ 1], h = this.P[i], ho = this.P[i ^ 1]; this.g.tGz.value = g.z; this.g.tGn.value = g.nr; scaleOf(cur, ctx, this.tr);
    this.ut.tRaw.value = raw; this.ut.tH0.value = ho.textures[1]; this.ut.tH1.value = old.textures[1]; this.ut.uFresh.value = this.fresh ? 1 : 0; this.fresh = false; ctx.fs(this.mT, cur);
    this.ua.tIn.value = cur.textures[0]; this.ua.tMo.value = cur.textures[1]; this.ua.uStep.value = 1; ctx.fs(this.mA0, h); let src = h.textures[0]; for (let k = 1; k < iterations; k++) { this.ua.tIn.value = src; this.ua.uStep.value = 1 << k; const d = this.X[k & 1]; ctx.fs(this.mA, d); src = d.texture; }
    this.uu.tIn.value = src; ctx.fs(this.mU, this.out); return this.out.texture;
  }
}
