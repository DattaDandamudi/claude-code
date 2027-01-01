// GLSL for ray tracing in a fragment shader. Pass `head: SAMPLING` for the sampling part, `head: SAMPLING + TRACE + SHADE` for everything, together with RTScene.uniforms.
// TRACE    bool rtTrace(ro, rd, tMax, maxSteps, out RtHit h)   nearest hit (static 4-wide BVH + analytic capsules). maxSteps bounds the walk; h.steps tells what it cost
//          bool rtAny(ro, rd, tMax, maxSteps, bool caps)       anything in the way?      void rtSurface(ro, rd, h, out RtSurf s)   position, normals and averaged material of a hit
// SHADE    vec3 rtRadiance(ro, rd, RtSurf s, float t, float noise)   what the hit sends back: last frame's image when the point is on screen, else proxy albedo under sun, sky and lamps
//          vec3 rtSky(rd, rough)                               the environment for a miss
// SAMPLING rtBasis, rtCosine, rtVNDF (bounded spherical caps), rtReflMask, rtGeoNormal
// Back faces: a ray that starts inside a proxy (the carved surface lies deeper than the low-poly hull) must be let out, so back faces count only beyond uRtCfg.z metres.
export const MAX_CAPS = 16, MAX_GROUPS = 6, MAX_WATER = 4, MAX_STATIC_STACK = 28;

export const SAMPLING = /* glsl */`
#ifndef VJ_RT_SAMPLING
#define VJ_RT_SAMPLING
mat3 rtBasis(vec3 n) { float s = n.z >= 0.0 ? 1.0 : -1.0, a = -1.0 / (s + n.z), b = n.x * n.y * a; return mat3(vec3(1.0 + s * n.x * n.x * a, s * b, -s * n.x), vec3(b, s + n.y * n.y * a, -n.y), n); }
vec3 rtCosine(vec2 u) { float r = sqrt(u.x), p = 6.2831853 * u.y; return vec3(r * cos(p), r * sin(p), sqrt(max(1.0 - u.x, 0.0))); }
/** Visible GGX normals (Dupuy & Benyoub 2023). ve: view direction in tangent space. trim < 1 cuts the noisy tail of the lobe. */
vec3 rtVNDF(vec3 ve, float a, vec2 u, float trim) {
  vec3 v = normalize(vec3(a * ve.xy, ve.z)); float p = 6.2831853 * u.x, z = 1.0 - u.y * trim * (1.0 + v.z), s = sqrt(clamp(1.0 - z * z, 0.0, 1.0));
  vec3 h = vec3(s * cos(p), s * sin(p), z) + v; return normalize(vec3(a * h.xy, max(h.z, 1e-5)));
}
float rtD(float a, float nh) { float a2 = a * a, d = (nh * a2 - nh) * nh + 1.0; return a2 / (3.14159265 * d * d); }
/** Density of the reflected direction for rtVNDF, up to the constant 1 / trim. */
float rtPdf(float a, float nh, float nv) { float a2 = a * a; return rtD(a, nh) / (2.0 * (nv + sqrt(a2 + (1.0 - a2) * nv * nv))); }
float rtAlpha(float rough) { return max(rough * rough, 0.0035); }
/** Where reflection rays are worth it: 0..1. Smooth, and bright enough (Fresnel) to notice: water, wet stone, bronze, gold. */
float rtReflMask(vec4 nr, vec4 sf, int flag, float maxRough, float z) { // far stone is haze and sky glow anyway: only water and polish reflect beyond 120 m
  if (flag == FLAG_SKIN || flag == FLAG_FOLIAGE || flag == FLAG_EMISSIVE) return 0.0;
  float r = nr.z, lim = flag == FLAG_WET ? maxRough + 0.1 : maxRough, f = luma(sf.rgb) * (0.35 + 0.65 * sf.a), lo = mix(0.008, 0.045, smoothstep(0.08, 0.40, r));
  return (1.0 - smoothstep(lim * 0.8, lim, r)) * smoothstep(lo, lo * 1.8, f) * max(1.0 - smoothstep(70.0, 120.0, z), 1.0 - smoothstep(0.10, 0.16, r));
}
/** Geometric normal (view space, towards the camera) from the depth buffer: the flatter side of each axis, so silhouettes do not bend it. px: full-resolution pixel. */
vec3 rtGeoNormal(ivec2 px, float z, vec3 vp) {
  ivec2 hi = ivec2(uRes.xy) - 1; float l = texelFetch(tLinDepth, max(px - ivec2(1, 0), ivec2(0)), 0).r, r = texelFetch(tLinDepth, min(px + ivec2(1, 0), hi), 0).r, d = texelFetch(tLinDepth, max(px - ivec2(0, 1), ivec2(0)), 0).r, u = texelFetch(tLinDepth, min(px + ivec2(0, 1), hi), 0).r;
  vec2 uv = (vec2(px) + 0.5) * uRes.zw; bool bx = abs(l - z) < abs(r - z), by = abs(d - z) < abs(u - z);
  vec3 a = viewPosFromLinear(uv + vec2(bx ? -uRes.z : uRes.z, 0.0), bx ? l : r) - vp, b = viewPosFromLinear(uv + vec2(0.0, by ? -uRes.w : uRes.w), by ? d : u) - vp; if (bx) a = -a; if (by) b = -b;
  vec3 n = cross(a, b); float q = dot(n, n); if (q < 1e-20) return normalize(-vp); n *= inversesqrt(q); return dot(n, vp) > 0.0 ? -n : n;
}
#endif
`;

export const TRACE = /* glsl */`
#ifndef VJ_RT_TRACE
#define VJ_RT_TRACE
uniform highp usampler2D tRtNode; uniform highp usampler2D tRtTri; uniform highp sampler2D tRtMat;
uniform vec4 uRtCfg;                       // 1 when a tree is resident, live capsule count, back-face tolerance m, normal offset m
uniform vec4 uRtCap[${MAX_CAPS * 2}];      // a.xyz radius | b.xyz packed roughness
uniform vec4 uRtCapCol[${MAX_CAPS}];       // albedo, emissive scale
uniform vec4 uRtGrp[${MAX_GROUPS}];        // bounding sphere of each character
uniform vec4 uRtGrpN[${MAX_GROUPS}];       // first, end
uniform vec4 uRtWat[${MAX_WATER}];         // still water as flat sheets: x0, z0, x1, z1
uniform vec4 uRtWatY;                      // their heights, -1e9 when unused
const uint RT_LEAF = 0x80000000u, RT_NONE = 0xffffffffu;
#ifndef RT_TOL
#define RT_TOL uRtCfg.z
#endif
#define RT_STACK ${MAX_STATIC_STACK}
struct RtHit { float t; int tri; int cap; bool back; vec2 bc; int steps; };
struct RtSurf { vec3 p; vec3 n; vec3 ng; vec3 alb; float rough; vec3 emi; float metal; float sky; bool cap; };
ivec2 rtAt(int i) { return ivec2(i & 2047, i >> 11); }
vec4 rtB(uint v) { return vec4(v & 255u, (v >> 8) & 255u, (v >> 16) & 255u, v >> 24); }
vec3 rtOct(uint v) { return octDecode(vec2(v & 255u, (v >> 8) & 255u) / 127.5 - 1.0); }

float rtCapsule(vec3 ro, vec3 rd, vec3 pa, vec3 pb, float r) { // after Inigo Quilez (MIT). -1: missed or started inside
  vec3 ba = pb - pa, oa = ro - pa; float baba = dot(ba, ba), bard = dot(ba, rd), baoa = dot(ba, oa), rdoa = dot(rd, oa), oaoa = dot(oa, oa), a = baba - bard * bard, b = baba * rdoa - baoa * bard, c = baba * oaoa - baoa * baoa - r * r * baba, h = b * b - a * c;
  if (h < 0.0) return -1.0; float t = a > 1e-6 ? (-b - sqrt(h)) / a : -1e9, y = baoa + t * bard; if (a > 1e-6 && y > 0.0 && y < baba) return t;
  vec3 oc = y <= 0.0 || (a <= 1e-6 && bard > 0.0) ? oa : ro - pb; b = dot(rd, oc); c = dot(oc, oc) - r * r; h = b * b - c; return h > 0.0 ? -b - sqrt(h) : -1.0;
}
/** Nearest capsule. A character whose own skin the ray starts on (closer than 7 cm to a capsule) is skipped: the capsules are thicker than the body here and there. */
int rtCaps(vec3 ro, vec3 rd, inout float best) {
  int hit = -1; if (uRtCfg.y < 0.5) return hit;
  for (int g = 0; g < ${MAX_GROUPS}; g++) {
    vec2 r = uRtGrpN[g].xy; if (r.y <= r.x) break; vec4 s = uRtGrp[g]; vec3 oc = ro - s.xyz; float b = dot(oc, rd), c = dot(oc, oc) - s.w * s.w; if (c > 0.0 && (b > 0.0 || b * b < c)) continue;
    int i0 = int(r.x), i1 = int(r.y);
    if (c < 0.0) { bool own = false; for (int i = i0; i < i1; i++) { vec4 A = uRtCap[i * 2]; vec3 ba = uRtCap[i * 2 + 1].xyz - A.xyz, pa = ro - A.xyz; float h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-6), 0.0, 1.0); if (length(pa - ba * h) < A.w + 0.07) { own = true; break; } } if (own) continue; }
    for (int i = i0; i < i1; i++) { vec4 A = uRtCap[i * 2]; float t = rtCapsule(ro, rd, A.xyz, uRtCap[i * 2 + 1].xyz, A.w); if (t > 0.0 && t < best) { best = t; hit = i; } }
  }
  return hit;
}
void rtNode(int n, vec3 ro, vec3 inv, bvec3 neg, float best, out vec4 t, out uvec4 ref) {
  int k = n * 3; uvec4 a = texelFetch(tRtNode, rtAt(k), 0), b = texelFetch(tRtNode, rtAt(k + 1), 0), c = texelFetch(tRtNode, rtAt(k + 2), 0);
  vec3 o = (uintBitsToFloat(a.xyz) - ro) * inv, s = uintBitsToFloat(uvec3(a.w & 255u, (a.w >> 8) & 255u, (a.w >> 16) & 255u) << 23) * inv;
  vec4 n0 = rtB(neg.x ? c.y : b.z) * s.x + o.x, f0 = rtB(neg.x ? b.z : c.y) * s.x + o.x, n1 = rtB(neg.y ? c.z : b.w) * s.y + o.y, f1 = rtB(neg.y ? b.w : c.z) * s.y + o.y, n2 = rtB(neg.z ? c.w : c.x) * s.z + o.z, f2 = rtB(neg.z ? c.x : c.w) * s.z + o.z;
  vec4 tn = max(max(n0, n1), max(n2, vec4(0.0))), tf = min(min(f0, f1), min(f2, vec4(best)));
  uvec4 m = uvec4(b.y & 255u, (b.y >> 8) & 255u, (b.y >> 16) & 255u, b.y >> 24); uint tb = (b.x >> 20) | ((a.w >> 24) << 12), cb = b.x & 0xfffffu;
  t = mix(vec4(1e30), tn, vec4(lessThanEqual(tn, tf * 1.0000004)) * vec4(notEqual(m, uvec4(0u))));
  uvec4 leaf = uvec4(RT_LEAF) | ((m & 7u) << 20) | (uvec4(tb) + (m >> 3)); uvec4 inner = uvec4(cb) + (m & 3u); bvec4 q = notEqual(m & 128u, uvec4(0u));
  ref = uvec4(q.x ? inner.x : leaf.x, q.y ? inner.y : leaf.y, q.z ? inner.z : leaf.z, q.w ? inner.w : leaf.w);
}
/** One triangle. Returns true when it is hit before best. */
bool rtTri(int i, vec3 ro, vec3 rd, inout float best, out vec2 bc, out bool back) {
  int k = i * 3; vec3 v = uintBitsToFloat(texelFetch(tRtTri, rtAt(k), 0).xyz), a = uintBitsToFloat(texelFetch(tRtTri, rtAt(k + 1), 0).xyz), b = uintBitsToFloat(texelFetch(tRtTri, rtAt(k + 2), 0).xyz);
  vec3 p = cross(rd, b); float det = dot(a, p); back = det < 0.0; bc = vec2(0.0); if (abs(det) < 1e-14) return false; float inv = 1.0 / det; vec3 s = ro - v, q = cross(s, a); vec2 w = vec2(dot(s, p), dot(rd, q)) * inv; float t = dot(b, q) * inv;
  if (w.x < 0.0 || w.y < 0.0 || w.x + w.y > 1.0 || t <= (back ? RT_TOL : 0.0) || t >= best) return false; best = t; bc = w; return true;
}
/** A ray that goes down through a pool must see the surface, not the dry bed below it. */
bool rtWater(vec3 ro, vec3 rd, inout float best) {
  if (rd.y > -1e-4) return false; bool hit = false; for (int i = 0; i < ${MAX_WATER}; i++) { float y = uRtWatY[i]; if (y < -1e8) break; float t = (y - ro.y) / rd.y; if (t <= 0.03 || t >= best) continue; vec2 p = ro.xz + rd.xz * t; vec4 r = uRtWat[i]; if (p.x > r.x && p.y > r.y && p.x < r.z && p.y < r.w) { best = t; hit = true; } } return hit;
}
vec3 rtSafe(vec3 d) { return vec3(abs(d.x) < 1e-7 ? 1e-7 : d.x, abs(d.y) < 1e-7 ? 1e-7 : d.y, abs(d.z) < 1e-7 ? 1e-7 : d.z); }

bool rtTrace(vec3 ro, vec3 rd, float tMax, int maxSteps, out RtHit h) {
  h.t = tMax; h.tri = -1; h.back = false; h.bc = vec2(0.0); h.steps = 0; h.cap = rtCaps(ro, rd, h.t); if (uRtCfg.x < 0.5) return h.cap >= 0;
  vec3 inv = 1.0 / rtSafe(rd); bvec3 neg = lessThan(inv, vec3(0.0)); uint stk[RT_STACK]; float stT[RT_STACK]; int sp = 0; uint cur = 0u;
  for (int s = 0; s < maxSteps; s++) {
    h.steps++; bool pop = true;
    if ((cur & RT_LEAF) != 0u) {
      int c = int((cur >> 20) & 7u), f = int(cur & 0xfffffu); vec2 bc; bool back;
      for (int k = 0; k < 4; k++) { if (k >= c) break; if (rtTri(f + k, ro, rd, h.t, bc, back)) { h.tri = f + k; h.bc = bc; h.back = back; h.cap = -1; } }
    } else {
      vec4 t; uvec4 c; rtNode(int(cur), ro, inv, neg, h.t, t, c);
      if (t.x < t.y) { t.xy = t.yx; c.xy = c.yx; } if (t.z < t.w) { t.zw = t.wz; c.zw = c.wz; } if (t.x < t.z) { t.xz = t.zx; c.xz = c.zx; } if (t.y < t.w) { t.yw = t.wy; c.yw = c.wy; } if (t.y < t.z) { t.yz = t.zy; c.yz = c.zy; }
      if (t.x < 1e29 && sp < RT_STACK) { stk[sp] = c.x; stT[sp++] = t.x; } if (t.y < 1e29 && sp < RT_STACK) { stk[sp] = c.y; stT[sp++] = t.y; } if (t.z < 1e29 && sp < RT_STACK) { stk[sp] = c.z; stT[sp++] = t.z; }
      if (t.w < 1e29) { cur = c.w; pop = false; }
    }
    if (pop) { cur = RT_NONE; for (int k = 0; k < RT_STACK; k++) { if (sp == 0) break; sp--; if (stT[sp] < h.t) { cur = stk[sp]; break; } } if (cur == RT_NONE) break; }
  }
  if (rtWater(ro, rd, h.t)) { h.tri = -2; h.cap = -1; return true; }
  return h.tri >= 0 || h.cap >= 0;
}
int rtAnySteps = 0;
bool rtAny(vec3 ro, vec3 rd, float tMax, int maxSteps, bool caps) {
  float best = tMax; rtAnySteps = 0; if (caps && rtCaps(ro, rd, best) >= 0) return true; if (uRtCfg.x < 0.5) return false;
  vec3 inv = 1.0 / rtSafe(rd); bvec3 neg = lessThan(inv, vec3(0.0)); uint stk[RT_STACK]; int sp = 0; uint cur = 0u;
  for (int s = 0; s < maxSteps; s++) {
    rtAnySteps++; bool pop = true;
    if ((cur & RT_LEAF) != 0u) { int c = int((cur >> 20) & 7u), f = int(cur & 0xfffffu); vec2 bc; bool back; for (int k = 0; k < 4; k++) { if (k >= c) break; if (rtTri(f + k, ro, rd, best, bc, back)) return true; } }
    else {
      vec4 t; uvec4 c; rtNode(int(cur), ro, inv, neg, tMax, t, c); bvec4 q = lessThan(t, vec4(1e29)); cur = RT_NONE; // leaves first would be nicer, any order is correct
      if (q.x) cur = c.x; if (q.y) { if (cur != RT_NONE && sp < RT_STACK) stk[sp++] = cur; cur = c.y; } if (q.z) { if (cur != RT_NONE && sp < RT_STACK) stk[sp++] = cur; cur = c.z; } if (q.w) { if (cur != RT_NONE && sp < RT_STACK) stk[sp++] = cur; cur = c.w; }
      pop = cur == RT_NONE;
    }
    if (pop) { if (sp == 0) break; cur = stk[--sp]; }
  }
  return false;
}
void rtSurface(vec3 ro, vec3 rd, RtHit h, out RtSurf s) {
  s.p = ro + rd * h.t; s.emi = vec3(0.0); s.metal = 0.0; s.sky = 1.0; s.cap = h.cap >= 0;
  if (h.cap >= 0) { vec4 A = uRtCap[h.cap * 2], B = uRtCap[h.cap * 2 + 1], C = uRtCapCol[h.cap]; vec3 ba = B.xyz - A.xyz, pa = s.p - A.xyz; s.n = s.ng = normalize(pa - ba * clamp(dot(pa, ba) / max(dot(ba, ba), 1e-6), 0.0, 1.0)); s.alb = C.rgb; s.rough = B.w; s.emi = C.rgb * C.w; return; }
  if (h.tri == -2) { vec2 w = s.p.xz * 1.7; s.ng = vec3(0.0, 1.0, 0.0); s.n = normalize(vec3(0.03 * sin(w.x + w.y * 0.7 + float(uFrame) * 0.02), 1.0, 0.03 * sin(w.y * 1.3 - w.x * 0.4))); s.alb = vec3(0.012, 0.026, 0.028); s.rough = 0.08; float f = 1.0 - saturate(-dot(rd, s.n)); f *= f * f * f * f; s.emi = envSpecular(reflect(rd, s.n), 0.08) * (0.02 + 0.98 * f); return; }
  int k = h.tri * 3; uvec4 a = texelFetch(tRtTri, rtAt(k), 0), b = texelFetch(tRtTri, rtAt(k + 1), 0), c = texelFetch(tRtTri, rtAt(k + 2), 0); int id = int(a.w & 0xffffu); ivec2 m = ivec2((id & 127) * 2, id >> 7);
  vec4 m0 = texelFetch(tRtMat, m, 0), m1 = texelFetch(tRtMat, m + ivec2(1, 0), 0); s.alb = m0.rgb; s.rough = m0.a; s.emi = m1.rgb; s.metal = m1.a; s.sky = float(c.w & 255u) / 255.0;
  s.ng = normalize(cross(uintBitsToFloat(b.xyz), uintBitsToFloat(c.xyz))); s.n = normalize(rtOct(a.w >> 16) * (1.0 - h.bc.x - h.bc.y) + rtOct(b.w & 0xffffu) * h.bc.x + rtOct(b.w >> 16) * h.bc.y); if (h.back) { s.n = -s.n; s.ng = -s.ng; }
}
#endif
`;

/** defines: RT_SUN_RAY (second any-hit ray towards the sun where no cascade reaches), RT_PROBES (light arriving at hits comes from the probe grids of probes.js), RT_AMB_RAY (or from one short visibility ray), RT_SCREEN (use last frame's image). */
/** Lookup in the two camera-centred probe grids of rt/probes.js. Needs COMMON. uPbBand[row]: origin cell the row was last traced for, w 1 when it holds data. */
export const PB = { x: 32, y: 16, z: 32, rows: 64 };
export const PROBE = /* glsl */`
#ifndef VJ_RT_PROBE
#define VJ_RT_PROBE
uniform highp sampler2D tPbR, tPbG, tPbB, tPbD; uniform vec4 uPbO[2], uPbBand[64]; // grid origin (cells) and spacing
const ivec3 PB_N = ivec3(32, 16, 32);
vec2 pbTile(ivec3 m, int k) { return vec2(float(m.x + m.y * 32), float(m.z + k * 32)); }
bool pbHas(ivec3 c, int row) { vec4 b = uPbBand[row]; ivec3 d = c - ivec3(b.xyz); return b.w > 0.5 && all(greaterThanEqual(d, ivec3(0))) && all(lessThan(d, PB_N)); }
vec4 pbRnd = vec4(0.5); // noise for PB_RAYS
/** Blend of the eight probes around p, by distance and by what each of them can see. Depth moments of 4 x 4 directions cannot tell a probe just above a roof from one just below it: with PB_RAYS
 *  (needs TRACE) one short ray decides, sent to one of the doubtful probes picked by weight. w: weight gathered, V: weight times the share of probes that see the point. */
void pbGather(int k, vec3 p, vec3 n, vec3 v, float w0, inout vec4 R, inout vec4 G, inout vec4 B, inout float W, inout float V) {
  float s = uPbO[k].w; vec3 x = p + n * min(0.28 * s, 0.6) + v * min(0.12 * s, 0.3), q = x / s - 0.5; ivec3 b = ivec3(floor(q)); vec3 f = q - vec3(b); vec4 r = vec4(0.0), g = r, bl = r; float w = 0.0, all = 1e-9;
  #ifdef PB_RAYS
  float S = 0.0, u = pbRnd.x; ivec2 pick = ivec2(-1); vec3 to = vec3(0.0);
  #endif
  for (int i = 0; i < 8; i++) {
    ivec3 o = ivec3(i & 1, (i >> 1) & 1, i >> 2), c = b + o, m = ivec3(c.x & 31, c.y & 15, c.z & 31); int row = m.z + k * 32; if (!pbHas(c, row)) continue; ivec2 a = ivec2(m.x + m.y * 32, row); vec4 h = texelFetch(tPbR, a, 0); if (h.x < 0.0) continue; // buried in stone
    vec3 P = (vec3(c) + 0.5) * s, d = x - P; float L = length(d), fr = dot(P - p, n) / s; vec3 tr = mix(1.0 - f, f, vec3(o)); float e = max(tr.x * tr.y * tr.z, 1e-3) * mix(1e-3, 1.0, smoothstep(-0.05, 0.35, fr)); all += e; // what stands behind the surface knows nothing about its light
    vec2 uv = clamp((octEncode(d / max(L, 1e-4)) * 0.5 + 0.5) * 4.0, 0.5, 3.5), mo = textureLod(tPbD, (vec2(a) * 4.0 + uv) / vec2(2048.0, 256.0), 0.0).xy; float va = max(mo.y - mo.x * mo.x, 0.005 * s * s), ex = L - mo.x - 0.1, ch = 1.0; if (ex > 0.0) { ch = va / (va + ex * ex); ch *= ch * ch; }
    #ifdef PB_RAYS
    if (e > 2e-3 && ch > 0.02 && ex > -sqrt(va)) { S += e; float t = e / S; if (u < t) { u /= t; pick = a; to = P; } else u = (u - t) / max(1.0 - t, 1e-4); e *= 1e-4; }
    #else
    if (e * ch < 0.02) ch *= e * ch * e * ch / 0.0004;
    #endif
    e = max(e * ch, 1e-12); r += h * e; g += texelFetch(tPbG, a, 0) * e; bl += texelFetch(tPbB, a, 0) * e; w += e;
  }
  #ifdef PB_RAYS
  if (pick.x >= 0) { vec3 o = p + n * 0.04 + v * 0.02, d = to + (pbRnd.yzw - 0.5) * s * 0.4 - o; float L = length(d); if (!rtAny(o, d / L, L, 28, false)) { r += texelFetch(tPbR, pick, 0) * S; g += texelFetch(tPbG, pick, 0) * S; bl += texelFetch(tPbB, pick, 0) * S; w += S; } }
  #endif
  if (w > 0.0) { R += r * (w0 / w); G += g * (w0 / w); B += bl * (w0 / w); W += w0; V += w0 * w / all; }
}
float pbEdge(int k, vec3 p) { vec3 q = p / uPbO[k].w - 0.5 - uPbO[k].xyz, e = min(q, vec3(PB_N) - 1.0 - q); return smoothstep(0.0, 2.0, min(e.x, min(e.y, e.z))); }
/** One channel: L1 radiance (x mean, yzw mean times direction) to cosine-weighted mean radiance. Linear is exact for a half-open sky, and must not overshoot or white rooms feed themselves;
 *  light from one side only goes over to Geomerics' nonlinear fit, which cannot turn negative. */
float pbEval(vec4 s, vec3 n) {
  float r0 = max(s.x, 0.0), l = length(s.yzw); if (r0 < 1e-7) return 0.0; float k = min(l / r0, 0.98), c = l > 1e-9 ? dot(s.yzw / l, n) : 0.0, lin = r0 * (1.0 + 2.0 * k * c); if (k <= 0.5) return max(lin, 0.0);
  float q = saturate(0.5 * (1.0 + c)), p = 1.0 + 2.0 * k, a = (1.0 - k) / (1.0 + k); return mix(max(lin, 0.0), r0 * (a + (1.0 - a) * (p + 1.0) * pow(q, p)), k * 2.0 - 1.0);
}
bool pbSample(vec3 p, vec3 n, vec3 v, out vec4 R, out vec4 G, out vec4 B, out float W) {
  R = G = B = vec4(0.0); W = 0.0; float V = 0.0, a = pbEdge(0, p); if (a > 0.0) pbGather(0, p, n, v, a, R, G, B, W, V); if (W < 0.99) { float b = pbEdge(1, p) * (1.0 - W); if (b > 0.0) pbGather(1, p, n, v, b, R, G, B, W, V); } if (W < 1e-3) return false; R /= W; G /= W; B /= W; return true;
}
/** Irradiance at a surface; w: how much of it is known. */
vec3 rtProbeIrradiance(vec3 p, vec3 n, vec3 v, out float w) { vec4 R, G, B; if (!pbSample(p, n, v, R, G, B, w)) return vec3(0.0); return vec3(pbEval(R, n), pbEval(G, n), pbEval(B, n)) * PI; }
#endif
`;

export const SHADE = /* glsl */`
#ifndef VJ_RT_SHADE
#define VJ_RT_SHADE
uniform float uRtSunSteps, uRtScreen; // uRtScreen: 1 while RT_IMAGE holds last frame
#ifndef RT_IMAGE
#define RT_IMAGE tHdrPrev
#endif
#ifdef RT_PROBES
${PROBE}
#endif
vec2 rtSeed = vec2(0.5); // set it before shading when RT_AMB_RAY is on
/** Ambient irradiance at a hit. RT_AMB_RAY asks one short cosine ray whether that part of the sky is open, so rooms seen in reflections are as dark as rooms seen directly. */
vec3 rtAmbient(vec3 p, vec3 n, vec3 ng, vec3 alb) {
  vec3 E = envDiffuse(n); float sky = 1.0, w = 0.0;
  #ifdef RT_PROBES
  vec3 P = rtProbeIrradiance(p, n, ng, w); if (w > 0.99) return P; // light already bounced there, so this adds one bounce more every time round
  #endif
  #ifdef RT_AMB_RAY
  vec3 d = rtBasis(n) * rtCosine(rtSeed); if (dot(d, ng) > 0.01 && rtAny(p + ng * 0.05, d, 18.0, 40, false)) sky = 0.0;
  #endif
  E *= sky + (1.0 - sky) * (0.06 + 0.25 * alb);
  #ifdef RT_PROBES
  E = mix(E, P, w);
  #endif
  return E;
}
vec3 rtSky(vec3 rd, float rough) { return min(envSpecular(rd, rough), vec3(400.0)); }
float rtSunVis(vec3 p, vec3 n) {
  vec3 q; int c = shadowCascade(p, 0.0, q); if (c >= 0) return sunShadowFast(p + n * 0.05);
  #ifdef RT_SUN_RAY
  return rtAny(p + n * 0.04, uSunDir, 160.0, int(uRtSunSteps), true) ? 0.0 : 1.0;
  #else
  return 1.0;
  #endif
}
/** The image of last frame at a world point, if that very point was visible. a: 1 valid. ng: surface normal facing the ray. */
vec4 rtOnScreen(vec3 p, vec3 rd, bool moving) {
  #ifdef RT_SCREEN
  if (uRtScreen < 0.5) return vec4(0.0); vec4 v = uView * vec4(p, 1.0); float z = -v.z; if (z < uClip.x * 2.0) return vec4(0.0); vec2 uv = projectView(v.xyz).xy; if (any(lessThan(uv, vec2(0.004))) || any(greaterThan(uv, vec2(0.996)))) return vec4(0.0);
  ivec2 px = ivec2(uv * uRes.xy); float zb = texelFetch(tLinDepth, px, 0).r; if (abs(zb - z) > (moving ? 0.35 : 0.06 + z * 0.02)) return vec4(0.0);
  vec3 n = viewToWorldDir(octDecode(texelFetch(tNormalRough, px, 0).xy)); if (dot(n, rd) > 0.15) return vec4(0.0);
  vec2 h = uv - texelFetch(tVelocity, px, 0).xy; if (any(lessThan(h, vec2(0.0))) || any(greaterThan(h, vec2(1.0)))) return vec4(0.0); vec2 e = min(uv, 1.0 - uv); return vec4(textureLod(RT_IMAGE, h, 0.0).rgb, smoothstep(0.004, 0.05, min(e.x, e.y)));
  #else
  return vec4(0.0);
  #endif
}
vec3 rtProxyLight(vec3 rd, RtSurf s) {
  float nl = dot(s.n, uSunDir); vec3 E = rtAmbient(s.p, s.n, s.ng, s.alb), A = E;
  if (nl > 0.0 && uSunColor.g > 0.0) E += uSunColor * (nl * rtSunVis(s.p, s.ng));
  int np = int(uLightN.x); for (int i = 0; i < np; i++) { vec4 l = uPointPos[i]; vec3 d = l.xyz - s.p; float d2 = dot(d, d), x = d2 / (l.w * l.w); if (x >= 1.0) continue; float f = 1.0 - x * x; E += uPointCol[i].rgb * (max(dot(s.n, d) * inversesqrt(d2), 0.0) * f * f / max(d2, uPointCol[i].w)); }
  vec3 c = s.alb * (0.31830989 * (1.0 - s.metal)) * E + s.emi; if (s.metal > 0.01) c += s.metal * s.alb * envSpecular(reflect(rd, s.n), max(s.rough, 0.3)) * min(luma(A) / max(luma(envDiffuse(s.n)), 1e-5), 1.5); return c;
}
vec3 rtRadiance(vec3 rd, RtSurf s) { vec4 o = rtOnScreen(s.p, rd, s.cap); return o.a >= 0.999 ? o.rgb : mix(rtProxyLight(rd, s), o.rgb, o.a); }
#endif
`;
