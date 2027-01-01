// Shaders of the photo path tracer. All are full-screen passes (fsMaterial), drawn in scissored tiles.
//   TRACE   one path per pixel. The first hit is the G-buffer the game just drew (so every material, blade of grass and eyelash is exactly itself); from there on rays walk the tree of bvh.js
//           target 0: radiance, view distance    target 1: the sun's direct part / (1 - a) (the sky pass reads it as tColor and takes cloud shadows off it), a: brightness of the surface for the error estimate
//   SPLAT   one finished sample into the running sums at picture size   GUIDE  surface colour, normal and distance for the denoiser
//   ATROUS  edge-stopping wavelet filter (Dammertz 2010, error-driven as in SVGF, Schied 2017), on light without surface colour
import { SAMPLING } from '../rt/trace.glsl.js';
import { GRID } from './gather.js';

export const TRACE_HEAD = `precision highp usampler2D;\nprecision highp sampler2DArray;\nprecision highp samplerCube;\n`;
const STACK = 32;

export const TRACE = SAMPLING + /* glsl */`
uniform highp usampler2D tNode, tTri; uniform highp sampler2D tMatT, tLamp, tCell; uniform highp sampler2DArray tTex; uniform highp samplerCube tCube; uniform highp sampler2D tOld;
uniform ivec4 uRun;   // sample number, bounces, 1 = reflections of the water only, 1 = there are textures
uniform vec4 uLim;    // brightest single contribution: first surface, later ones | pixel cone | layer size
uniform vec3 uEnvK;   // tint and strength of the ambient light
uniform vec4 uGridO;  // corner of the lamp grid, lamp count
const uint LEAF = 0x80000000u;
float gTol = 0.0; // a ray that leaves a drawn surface may start just inside the traced copy, which can be another level of detail: back faces nearer than this do not stop it
struct Hit { float t; int tri; vec2 bc; };
struct Surf { vec3 p, n, ng, alb, f0; float rough; int type; };

// ---- random numbers: a shifted additive sequence for the first choices of a path (blue noise over the picture), a hash for the rest
uint gSeed; int gDim = 0; ivec2 gPx;
float hashed() { gSeed = gSeed * 747796405u + 2891336453u; uint w = ((gSeed >> ((gSeed >> 28) + 4u)) ^ gSeed) * 277803737u; return float(((w >> 22) ^ w) >> 8) / 16777216.0; }
vec2 rnd2() {
  if (gDim >= 7) return vec2(hashed(), hashed()); int k = gDim++; vec2 b = texelFetch(tBlueNoise, (gPx + ivec2(k * 47, k * 83)) & 127, 0).rg;
  vec2 a = k == 0 ? vec2(0.41421356, 0.73205081) : k == 1 ? vec2(0.23606798, 0.64575131) : k == 2 ? vec2(0.31662479, 0.60555128) : k == 3 ? vec2(0.12310563, 0.35889894) : k == 4 ? vec2(0.79583152, 0.38516481) : k == 5 ? vec2(0.56776436, 0.08276253) : vec2(0.40312424, 0.55743852); // fractions of square roots of primes
  return fract(b + a * float(uRun.x));
}

// ---- the tree
ivec2 at(int i) { return ivec2(i & 2047, i >> 11); }
vec4 bytes(uint v) { return vec4(v & 255u, (v >> 8) & 255u, (v >> 16) & 255u, v >> 24); }
vec3 oct16(uint v) { vec2 e = vec2(float(int(v << 16) >> 16), float(int(v) >> 16)) / 32767.0; return octDecode(e); }
vec4 mat4x(int id, int k) { int i = id * 4 + k; return texelFetch(tMatT, ivec2(i & 255, i >> 8), 0); }
bool walk(vec3 ro, vec3 rd, float tMax, bool first, out Hit h) {
  h.t = tMax; h.tri = -1; h.bc = vec2(0.0); vec3 d = vec3(abs(rd.x) < 1e-7 ? 1e-7 : rd.x, abs(rd.y) < 1e-7 ? 1e-7 : rd.y, abs(rd.z) < 1e-7 ? 1e-7 : rd.z), inv = 1.0 / d; bvec3 neg = lessThan(inv, vec3(0.0)); uint stk[${STACK}]; float stT[${STACK}]; int sp = 0; uint cur = 0u;
  for (int s = 0; s < 400; s++) {
    bool pop = true;
    if ((cur & LEAF) != 0u) {
      int c = int((cur >> 20) & 7u), f = int(cur & 0xfffffu);
      for (int k = 0; k < 4; k++) { if (k >= c) break;
        int i = (f + k) * 4; uvec4 A = texelFetch(tTri, at(i), 0), B = texelFetch(tTri, at(i + 1), 0), C = texelFetch(tTri, at(i + 2), 0); vec3 v = uintBitsToFloat(A.xyz), a = uintBitsToFloat(B.xyz), b = uintBitsToFloat(C.xyz);
        vec3 p = cross(rd, b); float det = dot(a, p); if (abs(det) < 1e-14) continue; float id = 1.0 / det; vec3 o = ro - v, q = cross(o, a); vec2 w = vec2(dot(o, p), dot(rd, q)) * id; float t = dot(b, q) * id;
        if (w.x < 0.0 || w.y < 0.0 || w.x + w.y > 1.0 || t <= 0.0 || t >= h.t || (det < 0.0 && t < gTol)) continue;
        if ((A.w & 2048u) != 0u && uRun.w == 1) { uint u2 = texelFetch(tTri, at(i + 3), 0).w; vec4 m = mat4x(int(A.w & 2047u), 2); if (textureLod(tTex, vec3(unpackHalf2x16(B.w) * (1.0 - w.x - w.y) + unpackHalf2x16(C.w) * w.x + unpackHalf2x16(u2) * w.y, m.x), 0.5).a < m.y) continue; }
        h.t = t; h.tri = f + k; h.bc = w; if (first) return true; }
    } else {
      int k = int(cur) * 3; uvec4 a = texelFetch(tNode, at(k), 0), b = texelFetch(tNode, at(k + 1), 0), c = texelFetch(tNode, at(k + 2), 0);
      vec3 o = (uintBitsToFloat(a.xyz) - ro) * inv, e = uintBitsToFloat(uvec3(a.w & 255u, (a.w >> 8) & 255u, (a.w >> 16) & 255u) << 23) * inv;
      vec4 n0 = bytes(neg.x ? c.y : b.z) * e.x + o.x, f0 = bytes(neg.x ? b.z : c.y) * e.x + o.x, n1 = bytes(neg.y ? c.z : b.w) * e.y + o.y, f1 = bytes(neg.y ? b.w : c.z) * e.y + o.y, n2 = bytes(neg.z ? c.w : c.x) * e.z + o.z, f2 = bytes(neg.z ? c.x : c.w) * e.z + o.z;
      vec4 tn = max(max(n0, n1), max(n2, vec4(0.0))), tf = min(min(f0, f1), min(f2, vec4(h.t))); uvec4 m = uvec4(b.y & 255u, (b.y >> 8) & 255u, (b.y >> 16) & 255u, b.y >> 24); uint tb = (b.x >> 20) | ((a.w >> 24) << 12), cb = b.x & 0xfffffu;
      vec4 t = mix(vec4(1e30), tn, vec4(lessThanEqual(tn, tf * 1.0000004)) * vec4(notEqual(m, uvec4(0u)))); uvec4 lf = uvec4(LEAF) | ((m & 7u) << 20) | (uvec4(tb) + (m >> 3)), nd = uvec4(cb) + (m & 3u); bvec4 q = notEqual(m & 128u, uvec4(0u));
      uvec4 r = uvec4(q.x ? nd.x : lf.x, q.y ? nd.y : lf.y, q.z ? nd.z : lf.z, q.w ? nd.w : lf.w);
      if (t.x < t.y) { t.xy = t.yx; r.xy = r.yx; } if (t.z < t.w) { t.zw = t.wz; r.zw = r.wz; } if (t.x < t.z) { t.xz = t.zx; r.xz = r.zx; } if (t.y < t.w) { t.yw = t.wy; r.yw = r.wy; } if (t.y < t.z) { t.yz = t.zy; r.yz = r.zy; } // far to near
      if (t.x < 1e29 && sp < ${STACK}) { stk[sp] = r.x; stT[sp++] = t.x; } if (t.y < 1e29 && sp < ${STACK}) { stk[sp] = r.y; stT[sp++] = t.y; } if (t.z < 1e29 && sp < ${STACK}) { stk[sp] = r.z; stT[sp++] = t.z; }
      if (t.w < 1e29) { cur = r.w; pop = false; }
    }
    if (pop) { bool got = false; for (int k = 0; k < ${STACK}; k++) { if (sp == 0) break; sp--; if (stT[sp] < h.t) { cur = stk[sp]; got = true; break; } } if (!got) break; }
  }
  return h.tri >= 0;
}

/** What a ray found. w: width of the ray's cone there. */
void surface(vec3 ro, vec3 rd, Hit h, float w, out Surf s, out vec3 em, out bool lamp) {
  int i = h.tri * 4; uvec4 A = texelFetch(tTri, at(i), 0), B = texelFetch(tTri, at(i + 1), 0), C = texelFetch(tTri, at(i + 2), 0), D = texelFetch(tTri, at(i + 3), 0); vec3 a = uintBitsToFloat(B.xyz), b = uintBitsToFloat(C.xyz), g = cross(a, b); float ar = length(g), b0 = 1.0 - h.bc.x - h.bc.y; int id = int(A.w & 2047u);
  s.p = ro + rd * h.t; s.ng = g / max(ar, 1e-20); s.n = normalize(oct16(D.x) * b0 + oct16(D.y) * h.bc.x + oct16(D.z) * h.bc.y + s.ng * 1e-4); if (dot(s.ng, rd) > 0.0) { s.ng = -s.ng; s.n = -s.n; } float nr = dot(s.n, rd); if (nr > -0.02) s.n = normalize(s.n - rd * (nr + 0.02));
  vec4 m0 = mat4x(id, 0), m1 = mat4x(id, 1), m2 = mat4x(id, 2); lamp = mat4x(id, 3).x > 0.5; vec3 k = vec3((A.w >> 12) & 127u, (A.w >> 19) & 127u, A.w >> 26) / vec3(127.0, 127.0, 63.0), c = m0.rgb * k * k * 1.5; em = m1.rgb;
  if (uRun.w == 1 && (m2.x >= 0.0 || m2.w >= 0.0)) { vec2 u0 = unpackHalf2x16(B.w), u1 = unpackHalf2x16(C.w), u2 = unpackHalf2x16(D.w), uv = u0 * b0 + u1 * h.bc.x + u2 * h.bc.y, p = u1 - u0, q = u2 - u0; float lod = 0.5 * log2(max(abs(p.x * q.y - p.y * q.x), 1e-12) / max(ar, 1e-12)) + log2(max(w, 1e-6) * uLim.w / max(abs(dot(s.ng, rd)), 0.15));
    if (m2.x >= 0.0) c *= textureLod(tTex, vec3(uv, m2.x), max(lod, 0.0)).rgb; if (m2.w >= 0.0) em *= textureLod(tTex, vec3(uv, m2.w), max(lod, 0.0)).rgb; }
  c = clamp(c, 0.0, 0.95); s.rough = m0.a; s.type = int(m2.z + 0.5); s.alb = c * (1.0 - m1.a); s.f0 = mix(vec3(0.04), c, m1.a);
}

// ---- how a surface sends light on. The same lobes as materials/patch.js, so a path-traced photo keeps the look of the game
vec3 lobes(Surf s, vec3 V, vec3 L) { // times the cosine
  float nlr = dot(s.n, L), nl = saturate(nlr), ng = dot(s.ng, L), nv = clamp(dot(s.n, V), 0.02, 1.0), a = s.rough * s.rough; vec3 o = vec3(0.0);
  if (s.type == FLAG_SKIN) { const vec3 w = vec3(0.42, 0.16, 0.10); o = s.alb / PI * saturate((mix(vec3(nlr), vec3(ng), vec3(0.6, 0.3, 0.12)) + w) / ((1.0 + w) * (1.0 + w))); }
  else if (s.type == FLAG_FOLIAGE) { float bk = saturate(-ng), hz = pow(saturate(dot(V, -normalize(L + s.ng * 0.25))), 5.0); o = s.alb / PI * (saturate((nlr + 0.35) / 1.82) * 0.8 + bk * 0.34 + hz * 0.6); }
  else { if (nl <= 0.0) return o; nl *= saturate(ng * 5.0 + 0.35); float sg = a * 0.55, A = 1.0 / (PI + 0.904 * sg), c = dot(L, V) - nlr * nv, t = c <= 0.0 ? 1.0 : max(nl, nv); o = s.alb * max(A + sg * A * c / max(t, 0.05), 0.0) * nl; }
  if (nl > 0.0) { vec3 H = normalize(V + L); float al = max(a, 0.002); o += F_schlick(s.f0, saturate(dot(V, H))) * (min(D_ggx(al, saturate(dot(s.n, H))), 4000.0) * V_smith(al, nv, nl) * nl); }
  return o;
}
vec3 lift(Surf s, vec3 d, float e) { return s.p + s.ng * (dot(d, s.ng) < 0.0 && s.type == FLAG_FOLIAGE ? -e : e); }

/** One lamp for this point, chosen from its cell by how much it would give. Returns its light and the direction; W makes up for the choice. */
bool pickLamp(Surf s, out vec3 L, out float dist, out vec3 E) {
  E = vec3(0.0); if (uGridO.w < 0.5) return false; ivec3 c = ivec3(floor((s.p - uGridO.xyz) / ${GRID.cell.toFixed(1)})); if (any(lessThan(c, ivec3(0))) || any(greaterThanEqual(c, ivec3(${GRID.x}, ${GRID.y}, ${GRID.z})))) return false;
  ivec2 o = ivec2(c.x * ${GRID.k}, c.y * ${GRID.z} + c.z); int pick = -1; float sum = 0.0, best = 0.0; vec2 u0 = rnd2();
  for (int m = 0; m < 3; m++) { float u = fract(u0.x + float(m) * 0.38196601), last = 0.0; int id = -1; float pd = 0.0; for (int i = 0; i < ${GRID.k}; i++) { vec2 e = texelFetch(tCell, o + ivec2(i, 0), 0).rg; if (e.x < 0.0) break; if (u < e.y) { id = int(e.x); pd = e.y - last; break; } last = e.y; } if (id < 0) break;
    int k = id * 4; vec4 A = texelFetch(tLamp, ivec2(k & 255, k >> 8), 0), B = texelFetch(tLamp, ivec2((k + 1) & 255, k >> 8), 0); vec3 d = A.xyz - s.p; float d2 = dot(d, d), x = d2 / (A.w * A.w); if (x >= 1.0) continue; float f = 1.0 - x * x, nl = dot(s.n, d) * inversesqrt(d2), tg = luma(B.rgb) * f * f / max(d2, B.w * B.w) * (s.type == FLAG_DEFAULT ? saturate(nl + 0.04) + 0.01 : 0.35 + 0.65 * saturate(nl)), w = tg / pd;
    sum += w; if (hashed() * sum < w) { pick = id; best = tg; } }
  if (pick < 0 || best <= 0.0) return false; int k = pick * 4; vec4 A = texelFetch(tLamp, ivec2(k & 255, k >> 8), 0), B = texelFetch(tLamp, ivec2((k + 1) & 255, k >> 8), 0), C = texelFetch(tLamp, ivec2((k + 2) & 255, k >> 8), 0), D = texelFetch(tLamp, ivec2((k + 3) & 255, k >> 8), 0);
  vec2 u = rnd2(); float z = u.x * 2.0 - 1.0, r = sqrt(max(1.0 - z * z, 0.0)), ph = 6.2831853 * u.y; vec3 d = A.xyz + vec3(r * cos(ph), z, r * sin(ph)) * (B.w * sqrt(0.6)) - s.p; float d2 = dot(d, d), x = d2 / (A.w * A.w); if (x >= 1.0) return false; dist = sqrt(d2); L = d / dist; float f = 1.0 - x * x; E = B.rgb * (f * f / max(d2, B.w * B.w) * (sum / 3.0) / best);
  if (C.w > -1.5) E *= smoothstep(C.w, D.x, dot(-L, C.xyz)); dist = max(dist - max(B.w * 1.3, 0.05), 0.01); return luma(E) > 1e-7;
}
vec3 cap(vec3 c, float m) { float l = maxc(c); return l > m ? c * (m / l) : l >= 0.0 ? c : vec3(0.0); }

void main() {
  ivec2 px = ivec2(gl_FragCoord.xy); gPx = px; gSeed = uint(px.x) * 1973u + uint(px.y) * 9277u + uint(uRun.x) * 26699u + 7u; hashed(); fragColor = fragColor1 = vec4(0.0);
  float z = texelFetch(tLinDepth, px, 0).r; if (z >= uClip.y * 0.98) { fragColor.a = z; fragColor1.a = 1.0; if (uRun.z == 1) discard; return; }
  vec2 uv = (vec2(px) + 0.5) * uRes.zw; vec3 vp = viewPosFromLinear(uv, z), V; vec4 c = texelFetch(tColor, px, 0), nr = texelFetch(tNormalRough, px, 0), vel = texelFetch(tVelocity, px, 0), sf = texelFetch(tSpecF, px, 0); int flag = flagOf(vel);
  Surf s; s.p = (uInvView * vec4(vp, 1.0)).xyz; V = -normalize(mat3(uInvView) * vp); s.n = viewToWorldDir(octDecode(nr.xy)); s.ng = viewToWorldDir(rtGeoNormal(px, z, vp)); s.rough = max(nr.z, 0.045); s.type = flag == FLAG_SKIN ? FLAG_SKIN : flag == FLAG_FOLIAGE ? FLAG_FOLIAGE : FLAG_DEFAULT; if (dot(s.ng, s.n) < 0.0 && s.type == FLAG_DEFAULT) s.ng = s.n;
  float nv = clamp(dot(s.n, V), 0.02, 1.0), dist = length(vp), eps = 0.0012 + dist * 0.0011, width = dist * uLim.z, spread = uLim.z; vec3 thr = vec3(1.0), L = vec3(0.0), sun = vec3(0.0), ro, rd; bool sharp = true;
  { vec4 r = s.rough * vec4(-1.0, -0.0275, -0.572, 0.022) + vec4(1.0, 0.0425, 1.04, -0.04); float a = min(r.x * r.x, exp2(-9.28 * nv)) * r.x + r.y; vec2 ab = vec2(-1.04, 1.04) * a + r.zw; s.f0 = clamp((sf.rgb - ab.y * min(1.0, sf.g * 30.0)) / max(ab.x, 0.05), 0.0, 1.0); } // undo envBRDF: the G-buffer keeps the product
  float ao = vel.z, micro = 1.0; int first = 0;
  if (uRun.z == 1) { // the water's own light and refraction are in the image; what it mirrors is missing
    if (z > texelFetch(tOld, px, 0).r - 0.0002) discard; thr = sf.rgb * sf.a; if (luma(thr) < 1e-4) discard; mat3 b = rtBasis(s.n); vec3 h = b * rtVNDF(V * b, rtAlpha(s.rough), rnd2(), 0.9); rd = reflect(-V, h); rd.y = abs(rd.y) + 0.002; ro = s.p + vec3(0.0, 0.004, 0.0); first = 1; spread += s.rough * s.rough; L = vec3(0.0);
  } else {
    vec3 amb = c.rgb * c.a; L = max(c.rgb - amb, vec3(0.0)); if (flag == FLAG_EMISSIVE && c.a < 0.02) amb = vec3(0.0); s.alb = amb; // the G-buffer was drawn under a white sky of radiance 1 and no lamp: what is left is surface colour x occlusion, plus glow
    for (int i = 0; i < 3; i++) s.alb = amb / max(max(vec3(ao), ((ao * (2.0404 * s.alb - 0.3324) + (-4.7951 * s.alb + 0.6417)) * ao + (2.7552 * s.alb + 0.6903)) * ao), vec3(0.08)); s.alb = clamp(s.alb, 0.0, 0.95); micro = mix(1.0, ao, s.type == FLAG_FOLIAGE ? 0.8 : 0.45); // the small creases no ray can see
  }
  fragColor1.a = clamp(luma(s.alb) + 0.5 * luma(s.f0), 0.02, 0.9); if (flag == FLAG_EMISSIVE && maxc(s.alb) < 1e-3) { fragColor = vec4(L, z); return; }
  if (s.type == FLAG_SKIN) { vec2 u = vec2(hashed(), hashed()); mat3 b = rtBasis(s.ng); float r = 0.0035 * sqrt(u.x); s.p += b * vec3(r * cos(6.2831853 * u.y), r * sin(6.2831853 * u.y), 0.0); eps += 0.002; }
  gTol = s.type == FLAG_SKIN ? 0.004 : 0.03 + min(dist * 0.006, 0.22) + 300.0 * smoothstep(90.0, 160.0, dist); // far hills are traced on a wide grid: no hill may shade itself from below
  for (int b = 0; b <= uRun.y; b++) {
    if (b >= first) {
      if (b > 0) V = -rd;
      // ---- light that comes straight from a source: both kinds at the first surface, one picked at random further on
      bool day = uSunColor.g > 1e-5; int from = 0, to = 2; float half_ = 1.0; if (b > 0) { from = day && hashed() < 0.5 ? 0 : 1; to = from + 1; half_ = day ? 2.0 : 1.0; }
      for (int k = from; k < to; k++) {
        vec3 D, E; float far = 1e4; if (k == 0) { if (!day) continue; vec2 u = rnd2(); mat3 m = rtBasis(uSunDir); float r = uSunSoft * sqrt(u.x); D = normalize(uSunDir + m * vec3(r * cos(6.2831853 * u.y), r * sin(6.2831853 * u.y), 0.0)); E = uSunColor; if (D.y < 0.001) continue; } else if (!pickLamp(s, D, far, E)) continue;
        vec3 f = lobes(s, V, D) * E * half_; if (maxc(f * thr) < 1e-6 || (s.type == FLAG_DEFAULT && dot(D, s.ng) <= 0.0)) continue; Hit h; if (walk(lift(s, D, eps), D, far, true, h)) continue; f = cap(thr * f, b == 0 ? uLim.x : uLim.y); L += f; if (k == 0 && b == 0) sun = f;
      }
      if (b == uRun.y) break;
      // ---- where the path goes next
      vec2 ab; nv = clamp(dot(s.n, V), 0.02, 1.0); vec3 F = envBRDF(s.f0, s.rough, nv); float a = luma(F), d = luma(s.alb), ps = clamp(a / max(a + d, 1e-5), a < 0.004 ? 0.0 : 0.12, d < 0.004 ? 1.0 : 0.92); vec2 u = rnd2(), v = rnd2(); mat3 m = rtBasis(s.n); float al = rtAlpha(s.rough);
      if (v.x < ps) { vec3 e = V * m; e.z = max(e.z, 0.02); vec3 h = rtVNDF(normalize(e), al, u, 1.0); rd = m * reflect(-normalize(e), h); float nl = dot(s.n, rd); if (nl <= 0.0 || dot(rd, s.ng) <= 0.0) break; float nh = saturate(h.z); thr *= F_schlick(s.f0, saturate(dot(normalize(e), h))) * (min(D_ggx(al, nh), 1e6) * V_smith(al, nv, nl) * nl / max(rtPdf(al, nh, e.z), 1e-6) / ps); spread += al * 0.6; sharp = s.rough < 0.35; }
      else { rd = m * rtCosine(u); thr *= s.alb / max(1.0 - ps, 1e-3) * micro; if (s.type == FLAG_FOLIAGE && v.y < 0.3) rd = -rd; if (dot(rd, s.ng) * (s.type == FLAG_FOLIAGE && v.y < 0.3 ? -1.0 : 1.0) <= 0.0) break; spread = max(spread, 0.35); sharp = false; }
      micro = 1.0; if (b > 1) { float q = clamp(maxc(thr), 0.05, 1.0); if (hashed() > q) break; thr /= q; } if (!(maxc(thr) > 1e-4)) break; ro = lift(s, rd, eps);
    }
    Hit h; if (!walk(ro, rd, 8000.0, false, h)) { L += cap(thr * textureLod(tCube, rd, clamp(log2(spread * 90.0), 0.0, 5.0)).rgb * uEnvK, uLim.y * (b == 0 && sharp ? 4.0 : 1.0)); break; }
    gTol = 0.0; width += h.t * spread; vec3 em; bool lamp; surface(ro, rd, h, width, s, em, lamp); eps = 0.0015 + h.t * 2e-5; if (!lamp || sharp) L += cap(thr * em, uLim.y * (sharp ? 4.0 : 1.0));
  }
  if (!(luma(L) >= 0.0)) L = vec3(0.0); fragColor = vec4(min(L, vec3(30000.0)), z); fragColor1.rgb = min(sun / (1.0 - fragColor1.a), vec3(30000.0));
}`;

/** Put a traced image where the pipeline expects its lit scene. */
export const COPY = 'uniform sampler2D tSrc; uniform float uA; void main() { vec4 c = texelFetch(tSrc, ivec2(gl_FragCoord.xy), 0); fragColor = vec4(c.rgb, uA); }';
export const SPLAT = /* glsl */`
uniform highp sampler2D tSrc, tSun; uniform vec4 uSub; // sub-pixel offset of this sample in uv, sharpness of the pixel filter, brightest value that may enter
#ifdef LERP
uniform highp sampler2D tSum, tSq;
#endif
void main() {
  vec2 q = (vUv - uSub.xy) * uRes.xy; ivec2 i = clamp(ivec2(floor(q)), ivec2(0), ivec2(uRes.xy) - 1); vec2 d = ((vec2(i) + 0.5) * uRes.zw + uSub.xy - vUv) * uOutRes.xy; float w = exp(-dot(d, d) * uSub.z) + 1e-4;
  vec3 c = max(texelFetch(tSrc, i, 0).rgb, vec3(0.0)); float m = maxc(c); if (!(m < 1e9)) c = vec3(0.0); else if (m > uSub.w) c *= uSub.w / m; float l = luma(c);
  #ifdef DEMOD
  l /= max(texelFetch(tSun, i, 0).a, 0.02);
  #endif
  fragColor = vec4(c * w, w); fragColor1 = vec4(l * w, l * l * w, 0.0, 0.0);
  #ifdef LERP
  fragColor += texelFetch(tSum, ivec2(gl_FragCoord.xy), 0); fragColor1 += texelFetch(tSq, ivec2(gl_FragCoord.xy), 0);
  #endif
}`;
export const GUIDE = /* glsl */`
uniform highp sampler2D tSrc; uniform vec4 uSub;
void main() {
  vec2 q = (vUv - uSub.xy) * uRes.xy; ivec2 i = clamp(ivec2(floor(q)), ivec2(0), ivec2(uRes.xy) - 1); vec2 d = ((vec2(i) + 0.5) * uRes.zw + uSub.xy - vUv) * uOutRes.xy; float w = exp(-dot(d, d) * uSub.z) + 1e-4, z = texelFetch(tLinDepth, i, 0).r, ao = texelFetch(tVelocity, i, 0).z;
  if (z >= uClip.y * 0.98) { fragColor = vec4(vec3(1.0), 1.0) * w; fragColor1 = vec4(0.0, 0.0, 0.0, 12.0) * w; return; }
  vec4 c = texelFetch(tColor, i, 0), nr = texelFetch(tNormalRough, i, 0), sf = texelFetch(tSpecF, i, 0); vec3 a = c.rgb * c.a + sf.rgb * 0.5; if (c.a < 0.1) a = vec3(1.0);
  fragColor = vec4(clamp(a, 0.02, 1.0), 1.0) * w; fragColor1 = vec4(viewToWorldDir(octDecode(nr.xy)), log2(max(z, 0.05))) * w;
}`;
/** sums -> light without surface colour, and the variance of its mean */
export const DN_INIT = /* glsl */`
uniform highp sampler2D tSum, tSq, tG0;
float err(ivec2 p) { vec4 s = texelFetch(tSq, p, 0); float w = max(texelFetch(tSum, p, 0).a, 1e-4), m = s.x / w; return max(s.y / w - m * m, 0.0) * 0.7 / w; }
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy), hi = ivec2(uOutRes.xy) - 1; vec4 s = texelFetch(tSum, p, 0), g = texelFetch(tG0, p, 0); float v = 0.0; for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) v += err(clamp(p + ivec2(x, y), ivec2(0), hi)) * (x == 0 ? 2.0 : 1.0) * (y == 0 ? 2.0 : 1.0) / 16.0;
  fragColor = vec4(s.rgb / max(s.a, 1e-4) / max(g.rgb / max(g.a, 1e-4), vec3(0.02)), v);
}`;
export const ATROUS = /* glsl */`
uniform highp sampler2D tIn, tG0, tG1; uniform int uStep; uniform float uK;
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy), hi = ivec2(uOutRes.xy) - 1; vec4 c = texelFetch(tIn, p, 0), g = texelFetch(tG1, p, 0); float gw = max(texelFetch(tG0, p, 0).a, 1e-4), nl = length(g.xyz), lz = g.w / gw, lc = luma(c.rgb), sd = uK * sqrt(max(c.a, 0.0)) + 1e-5 + lc * 1e-3; vec3 n = nl > 1e-4 ? g.xyz / nl : vec3(0.0); float W = 1.0, V = c.a; vec3 S = c.rgb;
  float flat_ = nl / gw; // 1 where the normals of all samples agree, less across an edge or out of focus
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { if (x == 0 && y == 0) continue; ivec2 q = clamp(p + ivec2(x, y) * uStep, ivec2(0), hi); vec4 s = texelFetch(tIn, q, 0), h = texelFetch(tG1, q, 0); float hw = max(texelFetch(tG0, q, 0).a, 1e-4), hl = length(h.xyz), wn = nl > 1e-4 && hl > 1e-4 ? pow(saturate(dot(n, h.xyz / hl)), mix(4.0, 48.0, saturate(flat_ * 4.0 - 3.0))) : (nl > 1e-4) == (hl > 1e-4) ? 1.0 : 0.0;
    float dz = abs(h.w / hw - lz), w = (x == 0 || y == 0 ? 0.5 : 0.25) * wn * exp(-dz * (40.0 / float(uStep) + 6.0)) * exp(-abs(luma(s.rgb) - lc) / sd); S += s.rgb * w; W += w; V += s.a * w * w; }
  fragColor = vec4(S / W, V / (W * W));
}`;
export const DN_DONE = 'uniform highp sampler2D tIn, tG0; void main() { ivec2 p = ivec2(gl_FragCoord.xy); vec4 g = texelFetch(tG0, p, 0); fragColor = vec4(texelFetch(tIn, p, 0).rgb * max(g.rgb / max(g.a, 1e-4), vec3(0.02)), 1.0); }';
export const MEAN = 'uniform highp sampler2D tSum; void main() { vec4 s = texelFetch(tSum, ivec2(gl_FragCoord.xy), 0); fragColor = vec4(s.rgb / max(s.a, 1e-4), 1.0); }';
/** one colour map into one layer, straight alpha */
export const BLIT = 'uniform sampler2D tSrc; uniform float uBias; void main() { fragColor = textureLod(tSrc, vUv, uBias); }';
