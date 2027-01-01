// Bloom: light scattered inside the lens, not a glow filter. Order 50 of stage 'post'.
//   ctx.bloom = half-size HDR texture, already weighted, to be ADDED to the image (bloomStrength 1). ctx.bloomLoss = the share of light the image itself gives up for it,
//   so the sum keeps its energy and nothing gets brighter by being bright. Dust on the front element and a trace of film halation are in the same texture; flare.js draws into it afterwards.
// Chain: 13-tap downsample (Jimenez 2014) whose first level weights its groups by 1/(1 + luma) a little, which stops single-pixel sparks from flickering but lets diyas glow;
//   then tent upsamples that blend each level into the next. Level weights follow the ANGLE a level spans, so 720p and 4K bloom alike, and lean to the small radii: no haze over the frame.
//   A soft knee keeps six sevenths of what darker-than-white surfaces would scatter at home.
// Works in exposed units. Cost at 1440p: 7 levels, about 16 M reads down and 11 M up, all at half size or less.
import { fsMaterial } from '../fullscreen.js';
import { alphaMix, clamp } from '../post/util.js';
import { dustTexture } from '../post/dust.js';

const DOWN = /* glsl */`
uniform sampler2D tSrc; uniform vec4 uPx; uniform float uEx;
#ifdef FIRST
float expo; vec3 S(float x, float y) { vec3 c = max(textureLod(tSrc, vUv + vec2(x, y) * uPx.xy, 0.0).rgb, vec3(0.0)) * expo; float m = maxc(c); if (!(m < 1e7)) return vec3(0.0); // NaN, Inf
  float l = luma(c); return c * (160.0 / max(160.0, m)) * mix(0.15, 1.0, smoothstep(0.25, 1.6, l)); } // the same knee is in grade.js, which takes away exactly the light that leaves
vec4 G(vec3 a, vec3 b, vec3 c, vec3 d, float w) { vec3 s = (a + b + c + d) * 0.25; w /= 1.0 + 0.08 * luma(s); return vec4(s * w, w); }
#else
vec3 S(float x, float y) { return textureLod(tSrc, vUv + vec2(x, y) * uPx.xy, 0.0).rgb; }
#define G(a, b, c, d, w) vec4((a + b + c + d) * 0.25 * w, w)
#endif
void main() {
  #ifdef FIRST
  #ifdef EXPOSURE_TEX
  expo = texelFetch(tExposure, ivec2(0), 0).r;
  #else
  expo = uEx;
  #endif
  #endif
  vec3 a = S(-2.0, 2.0), b = S(0.0, 2.0), c = S(2.0, 2.0), d = S(-2.0, 0.0), e = S(0.0, 0.0), f = S(2.0, 0.0), g = S(-2.0, -2.0), h = S(0.0, -2.0), i = S(2.0, -2.0), j = S(-1.0, 1.0), k = S(1.0, 1.0), l = S(-1.0, -1.0), m = S(1.0, -1.0);
  vec4 s = G(j, k, l, m, 0.5) + G(a, b, d, e, 0.125) + G(b, c, e, f, 0.125) + G(d, e, g, h, 0.125) + G(e, f, h, i, 0.125); fragColor = vec4(s.rgb / s.a, 1.0);
}`;
const TENT = /* glsl */`uniform sampler2D tSrc; uniform vec4 uPx;
vec3 tent(sampler2D t, vec2 uv, vec2 p) { vec3 c = textureLod(t, uv, 0.0).rgb * 4.0;
  c += (textureLod(t, uv + vec2(p.x, 0.0), 0.0).rgb + textureLod(t, uv - vec2(p.x, 0.0), 0.0).rgb + textureLod(t, uv + vec2(0.0, p.y), 0.0).rgb + textureLod(t, uv - vec2(0.0, p.y), 0.0).rgb) * 2.0;
  return (c + textureLod(t, uv + p, 0.0).rgb + textureLod(t, uv - p, 0.0).rgb + textureLod(t, uv + vec2(p.x, -p.y), 0.0).rgb + textureLod(t, uv + vec2(-p.x, p.y), 0.0).rgb) / 16.0; }
`;
const UP = TENT + /* glsl */`uniform float uS; void main() { fragColor = vec4(tent(tSrc, vUv, uPx.xy), uS); }`;
const LAST = TENT + /* glsl */`uniform sampler2D tTop, tMid, tDust; uniform float uS, uK, uEx, uDirt, uHal; uniform vec2 uDirtUv;
void main() {
  vec3 b = mix(textureLod(tTop, vUv, 0.0).rgb, tent(tSrc, vUv, uPx.xy), uS) * uK;
  vec3 m = textureLod(tMid, vUv, 0.0).rgb; b += m * vec3(1.0, 0.26, 0.07) * uHal; // halation: red light that went through the film and came back
  #ifdef DUST
  float d = textureLod(tDust, (vUv - 0.5) * uDirtUv + 0.5, 0.0).r; b += m * (luma(m) / (luma(m) + 1.5)) * d * uDirt;
  #endif
  float ex = uEx;
  #ifdef EXPOSURE_TEX
  ex = texelFetch(tExposure, ivec2(0), 0).r;
  #endif
  fragColor = vec4(b / max(ex, 1e-4), 1.0);
}`;
export const BLOOM = { amount: 0.10, halation: 0.004, dust: 0.05, slope: 0.30, smallest: 11 };
export default class BloomPass {
  static id = 'bloom'; static stage = 'post'; static order = 50;
  constructor(p, G) { this.p = p; this.G = G; this.n = 0; this.cache = new Map(); const v = (x) => ({ value: x }); this.px = v(new Float32Array(4)); this.src = v(null); this.u = { tSrc: this.src, uPx: this.px, uS: v(0.5), uEx: v(1), uK: v(0), uDirt: v(0), uHal: v(0), tTop: v(null), tMid: v(null), tDust: v(null), uDirtUv: v([1, 1]) }; this.dust = dustTexture(p); this.restored(); }
  enabled(q) { return q.bloom > 0; }
  restored() { this.dust.draw(); }
  mat(kind, tex) { const k = kind + tex; let m = this.cache.get(k); if (!m) { m = fsMaterial({ name: 'bloom-' + kind, frag: kind === 'up' ? UP : kind === 'last' || kind === 'dust' ? LAST : DOWN, uniforms: this.u, defines: { FIRST: kind === 'first', DUST: kind === 'dust', EXPOSURE_TEX: tex } }); if (kind === 'up') alphaMix(m); this.cache.set(k, m); } return m; }
  resize(w, h, W, H) {
    const n = clamp(Math.round(Math.log2(H / 2 / BLOOM.smallest)) + 1, 4, 8); if (n === this.n) return; for (let i = 0; i < this.n; i++) this.p.releaseRT('bloom' + i); this.n = n; this.L = this.p.createChain('bloom', n, { size: 'out', scale: 0.5 }); this.out ??= this.p.createRT('glow', { size: 'out', scale: 0.5 });
    // blend factors that give level i the share (height / 720)^slope of the total
    const wt = this.L.map((_, i) => Math.pow(H / 2 ** (i + 1) / 720, BLOOM.slope)); this.s = wt.map((x, i) => { const rest = wt.slice(i + 1).reduce((a, b) => a + b, 0); return rest / (rest + x); });
  }
  from(t) { this.src.value = t.texture || t; const a = this.px.value, W = t.texture ? t.width : this.p.size.W, H = t.texture ? t.height : this.p.size.H; a[0] = 1 / W; a[1] = 1 / H; a[2] = W; a[3] = H; }
  render(ctx) {
    const L = this.L, n = this.n, u = this.u, tex = !!ctx.exposure?.isTexture, q = ctx.q, k = BLOOM.amount * q.bloom; u.uEx.value = tex ? 1 : typeof ctx.exposure === 'number' ? ctx.exposure : ctx.exposureEstimate;
    this.from(ctx.hdrOut); ctx.fs(this.mat('first', tex), L[0]); for (let i = 1; i < n; i++) { this.from(L[i - 1]); ctx.fs(this.mat('down', false), L[i]); }
    const mid = L[Math.max(1, n - 4)]; // about a fortieth of the picture height
    for (let i = n - 2; i >= 1; i--) { this.from(L[i + 1]); u.uS.value = this.s[i]; ctx.fs(this.mat('up', false), L[i]); }
    const dust = q.lensDirt && this.dust.ready; this.from(L[1]); u.uS.value = this.s[0]; u.tTop.value = L[0].texture; u.tMid.value = mid.texture; u.tDust.value = this.dust.texture; u.uK.value = k; u.uHal.value = BLOOM.halation * q.bloom; u.uDirt.value = dust ? BLOOM.dust * q.bloom : 0;
    const A = ctx.outRes.x / ctx.outRes.y / (16 / 9); u.uDirtUv.value = A > 1 ? [1, 1 / A] : [A, 1]; ctx.fs(this.mat(dust ? 'dust' : 'last', tex), this.out);
    ctx.bloom = this.out.texture; ctx.bloomStrength = 1; ctx.bloomLoss = k; ctx.glowRT = this.out;
  }
  dispose() { this.dust.dispose(); }
}
