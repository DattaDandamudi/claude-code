// Temporal anti-aliasing with upscaling. Input: jittered hdr at render size; output: resolved hdr at output size, which is also next frame's history (ctx.hdrPrev).
//  - samples are weighted by their distance to the OUTPUT pixel, so sub-pixel jitter builds real detail when renderScale < 1
//  - history: Catmull-Rom, reprojected with the velocity of the nearest surface in a 3x3 cross, clipped to the neighbourhood variance box in YCoCg
//  - history.a counts accumulated samples: fresh pixels converge as a running mean, stable ones settle at a long tail
//  - disocclusion from last frame's linear depth; hdr.a (reactive mask, written by blending in the transparent stage) shortens history under particles
import * as THREE from 'three';
import { fsMaterial } from '../fullscreen.js';
const FRAG = /* glsl */`
uniform sampler2D tHist; uniform float uReset, uMaxN;
vec3 tm(vec3 c) { return c / (1.0 + maxc(c) * uExposure); }
vec3 itm(vec3 c) { return c / max(1.0 - maxc(c) * uExposure, 1e-4); }
vec4 hist(vec2 uv) { // 5-tap Catmull-Rom, limited to the range of its taps so that lamps and sun glints never ring
  vec2 p = uv * uOutRes.xy, c = floor(p - 0.5) + 0.5, f = p - c, f2 = f * f, f3 = f2 * f; vec2 w0 = f2 - 0.5 * (f3 + f), w1 = 1.5 * f3 - 2.5 * f2 + 1.0, w3 = 0.5 * (f3 - f2), w2 = 1.0 - w0 - w1 - w3, w12 = w1 + w2;
  vec2 a = (c - 1.0) * uOutRes.zw, b = (c + w2 / w12) * uOutRes.zw, d = (c + 2.0) * uOutRes.zw;
  vec4 m = textureLod(tHist, b, 0.0), t = textureLod(tHist, vec2(b.x, a.y), 0.0), l = textureLod(tHist, vec2(a.x, b.y), 0.0), r = textureLod(tHist, vec2(d.x, b.y), 0.0), u = textureLod(tHist, vec2(b.x, d.y), 0.0);
  vec4 s = m * (w12.x * w12.y) + t * (w12.x * w0.y) + l * (w0.x * w12.y) + r * (w3.x * w12.y) + u * (w12.x * w3.y); s /= (w12.x * w12.y) + (w12.x * w0.y) + (w0.x * w12.y) + (w3.x * w12.y) + (w12.x * w3.y);
  return clamp(s, min(m, min(min(t, l), min(r, u))), max(m, max(max(t, l), max(r, u))));
}
void main() {
  vec2 pin = vUv * uRes.xy, sp = pin - uJitter.xy * uRes.xy; ivec2 c = ivec2(floor(sp)), hi = ivec2(uRes.xy) - 1; // the input texel whose sample lies closest to this output pixel
  float up = uOutRes.x * uRes.z;
  vec3 m1 = vec3(0.0), m2 = vec3(0.0), sum = vec3(0.0), sh = vec3(0.0); float ws = 0.0, wh = 1e-6, wm = 0.0, react = 0.0, zn = 1e9, zf = 0.0; ivec2 cn = c;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    ivec2 q = clamp(c + ivec2(x, y), ivec2(0), hi); vec4 s = texelFetch(tHdr, q, 0); vec3 k = rgb2ycocg(tm(max(s.rgb, vec3(0.0)))); vec2 d = (vec2(c + ivec2(x, y)) + 0.5 - sp); 
    float r2 = dot(d, d), w = exp(-r2 * 2.6), wo = exp(-r2 * up * up * 2.0); sum += k * w; ws += w; sh += k * wo; wh += wo; wm = max(wm, wo); m1 += k; m2 += k * k; react = max(react, s.a);
    if (x == 0 || y == 0) { float z = texelFetch(tLinDepth, q, 0).r; if (z < zn) { zn = z; cn = q; } zf = max(zf, z); }
  }
  vec3 cur = sum / ws; m1 /= 9.0; m2 /= 9.0; vec3 sd = sqrt(max(m2 - m1 * m1, vec3(0.0)));
  vec4 vel = texelFetch(tVelocity, cn, 0); vec2 huv = vUv - vel.xy; float N = 0.0; vec3 o = cur;
  bool ok = uReset < 0.5 && huv.x > 0.0 && huv.y > 0.0 && huv.x < 1.0 && huv.y < 1.0;
  if (ok) {
    vec4 h = hist(huv); vec3 hc = rgb2ycocg(tm(max(h.rgb, vec3(0.0)))); N = clamp(h.a, 0.0, uMaxN);
    float px = length(vel.xy * uOutRes.xy);
    // disocclusion: something nearer stood here last frame
    vec3 wp = worldPosFromLinear((vec2(cn) + 0.5) * uRes.zw, zn); float ze = -(uPrevView * vec4(wp, 1.0)).z; vec2 pp = (huv - uJitter.zw) * uRes.xy - 0.5; ivec2 ip = ivec2(floor(pp)); float zp = 0.0;
    for (int i = 0; i < 4; i++) zp = max(zp, texelFetch(tDepthPrev, clamp(ip + ivec2(i & 1, i >> 1), ivec2(0), hi), 0).r);
    float dis = saturate((ze - zp) / (ze * 0.04 + 0.05) - 0.5); if (zn > uClip.y * 0.9) dis *= 0.5; if (uReset > 0.25) dis = 0.0;
    // variance box: roomy when still, tight in fast motion or when uncovered. At a walk a line thinner than a pixel, a far stair tread, is missing from most frames: a box closed at once would cut it into dashes
    float g = mix(1.7, 0.95, saturate(px * 0.14 + dis + react)); vec3 e = sd * g + 0.0015 * m1.x; vec3 lo = min(m1 - e, cur), hh = max(m1 + e, cur), cc = 0.5 * (lo + hh), he = 0.5 * (hh - lo) + 1e-5, v = hc - cc, a = abs(v / he); float ma = max(a.x, max(a.y, a.z));
    vec3 hcl = ma > 1.0 ? cc + v / ma : hc; float cut = saturate((ma - 1.0) * 0.6);
    N *= 1.0 - 0.85 * dis; N = mix(N, min(N, 4.0), cut * saturate(px * 0.4)); N = mix(N, min(N, 5.0), react); N = min(N, mix(uMaxN, 9.0, saturate(px / 24.0)));
    // luminance-stable blending: little weight for a sample that disagrees with a calm history
    float al = wm / (N + wm); float dl = abs(cur.x - hcl.x) / max(max(cur.x, hcl.x), 0.08); al *= mix(1.0, 1.0 - 0.55 * dl, saturate(1.0 - px)); al = clamp(al, 0.012 * wm, 1.0);
    o = mix(hcl, mix(cur, sh / wh, saturate(N * 0.25) * smoothstep(0.02, 0.15, wm)), al); N += wm; // wide kernel while few samples exist, sharp one once the jitter fills the gaps
  } else N = wm;
  vec3 rgb = itm(max(ycocg2rgb(o), vec3(0.0))); if (any(isnan(rgb)) || any(isinf(rgb))) { rgb = vec3(0.0); N = 0.0; }
  fragColor = vec4(rgb, N);
}`;
export default class TAAPass {
  static id = 'taa'; static stage = 'taa'; static order = 0;
  constructor(p) { this.p = p; this.i = 0; this.fresh = true; this.u = { tHist: { value: null }, uReset: { value: 1 }, uMaxN: { value: 24 } }; this.mat = fsMaterial({ name: 'taa', frag: FRAG, uniforms: this.u }); const mk = (n) => p.createRT(n, { size: 'out', scale: 1 }); this.rt = [mk('taa0'), mk('taa1')]; }
  enabled(q) { return !!q.taa; }
  resize(w, h, W, H) { if (W !== this.W || H !== this.H) this.fresh = true; this.W = W; this.H = H; }
  render(ctx) {
    const a = this.rt[this.i], b = this.rt[this.i ^= 1]; this.u.tHist.value = a.texture; this.u.uReset.value = this.fresh || ctx.cut ? 1 : ctx.resized ? 0.3 : 0; this.u.uMaxN.value = Math.min(40, 14 * Math.max(1, (ctx.outRes.x / ctx.res.x) ** 2)); this.fresh = false;
    ctx.fs(this.mat, b); ctx.hdrOut = b.texture; ctx.hdrResolved = b.texture;
  }
}
