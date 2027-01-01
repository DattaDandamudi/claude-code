// The final pass: everything between the finished HDR image and the canvas, in one draw. Order 990 of stage 'post'. When it has drawn it stands passes/output.js down for the frame;
// ?off=grade (or an error here) brings that simpler fallback back.
//   in      ctx.hdrOut, ctx.exposure (texture or number), ctx.bloom + ctx.bloomStrength + ctx.bloomLoss (share of light the image gives up for it), ctx.sharpen, ctx.heat, ctx.overlay, ctx.grade or env.state.grade
//   order   heat offset -> sharpen -> lateral chromatic aberration -> bloom, flare, dust -> exposure -> vignette -> screen treatments -> film table (post/film.js) -> overlay -> grain, dither
//   the look of each mood   post/looks.js      screen treatments   post/treat.js      colour-vision correction   post/cvd.js
// API (G.render.get('grade')):
//   .override({ev, contrast, saturation, warmth -1..1, vignette, grain, aberration, density, silver, look:'ch3_forge', lut, lutStrength} | null)   photo mode, cinematics. Multipliers, except ev and warmth
//   .look.go(name, seconds)   .treat.pose({...})   .film.invalidate()
// Settings: brightness contrast filmGrain chromaticAberration vignette sharpen, accessibility.colorVision + colorVisionStrength, flashLimit, reducedMotion.
// Cost per pixel at high: 5 reads sharpen, 2 aberration (only outside the middle), 1 bloom, 2 film table, 1 or 2 noise, 1 heat when something hot is on screen.
import * as THREE from 'three';
import { fsMaterial } from '../fullscreen.js';
import { Film, FILM_READ } from '../post/film.js';
import { Look } from '../post/looks.js';
import { Treat } from '../post/treat.js';
import { SHARPEN } from '../post/sharpen.js';
import { postClock, setting, warm } from '../post/util.js';

const FRAG = FILM_READ + SHARPEN + /* glsl */`
uniform vec4 uA, uB, uC, uEdge, uHurt, uFlash; uniform vec3 uTint;
// uA: exposure, bloom strength, bloom loss, sharpen   uB: aberration (uv at the corner), vignette, grain, grain scale   uC: edge dryness, 0, 0, film frame number
#ifdef HAS_OVERLAY
uniform sampler2D tOverlay;
#endif
#ifdef HAS_HEAT
uniform sampler2D tHeat;
#endif
void main() {
  vec2 uv = vUv, px = uOutRes.zw; float asp = uOutRes.x * uOutRes.w; vec2 q = (vUv - 0.5) * vec2(asp, 1.0); float r2 = dot(q, q) / (0.25 * asp * asp + 0.25); // 1 in the corners
  #ifdef HAS_HEAT
  { vec2 h = texture(tHeat, vUv).rg; uv = clamp(uv + h / vec2(asp, 1.0), px, 1.0 - px); }
  #endif
  float ex = uA.x;
  #ifdef HAS_EXPOSURE_TEX
  ex *= texelFetch(tExposure, ivec2(0), 0).r;
  #endif
  vec3 raw = max(textureLod(tHdrOut, uv, 0.0).rgb, vec3(0.0)), c = raw;
  #ifdef HAS_SHARPEN
  c = sharpen(tHdrOut, uv, px, ex, uA.w, raw);
  #endif
  float ca = uB.x * r2 * r2;
  if (ca * uOutRes.y > 0.12) { vec2 o = q * ca / vec2(asp, 1.0); c.r = max(c.r + textureLod(tHdrOut, uv - o, 0.0).r - raw.r, 0.0); c.b = max(c.b + textureLod(tHdrOut, uv + o, 0.0).b - raw.b, 0.0); }
  #ifdef HAS_BLOOM
  c = c * (1.0 - uA.z * mix(0.15, 1.0, smoothstep(0.25, 1.6, luma(c) * ex))) + textureLod(tBloom, uv, 0.0).rgb * uA.y;
  #endif
  c *= ex * uTint; float vg = 1.0 / (1.0 + r2 * 0.62 * uB.y); c *= vg * vg; // natural falloff, cos^4-like
  #ifdef TREAT
  { float e = smoothstep(0.10, 1.0, r2 + 0.10 * (textureLod(tNoise, vUv * vec2(asp, 1.0) * 0.55 + 0.13, 0.0).r - 0.5)); float l = luma(c);
    c = mix(c, vec3(l), uC.x * smoothstep(0.0, 0.75, r2)); c *= mix(vec3(1.0), uEdge.rgb, e * uEdge.w);
    if (uHurt.z > 0.0) { float side = dot(normalize(q + 1e-4), uHurt.xy) * 0.5 + 0.5, d = dot(q / vec2(asp, 1.0), uHurt.xy) * 2.0; float h = uHurt.z * smoothstep(0.22, 1.25, d * 0.75 + r2 * 0.55) * side; h *= 0.75 + 0.5 * textureLod(tNoise, vUv * vec2(asp, 1.0) * 0.9, 0.0).g;
      l = luma(c); c = mix(c, (c * vec3(0.5, 0.2, 0.2) + l * vec3(0.20, 0.0, 0.0)) * 0.8 + vec3(0.018, 0.0014, 0.0010), min(h, 0.92)); // the picture stays readable through it
      } }
  #endif
  c = c * (1.0 + uFlash.w * 1.6) + uFlash.rgb * uFlash.w * 0.22;
  if (!(c.r + c.g + c.b < 1e9)) c = vec3(0.0); // NaN or Inf from any pass before: one black pixel, never a white or flickering one
  c = filmLut(c);
  #ifdef HAS_OVERLAY
  { vec4 o = texture(tOverlay, vUv); c = sqrt(max(c * c * (1.0 - o.a) + o.rgb, vec3(0.0))); }
  #endif
  // grain: three emulsion layers that mostly agree, strongest in the lower mid-tones, gone in white and in paper black. Then one step of triangular dither against banding
  vec2 n = blue2(gl_FragCoord.xy, 3), fl = floor(fract(uC.w * vec2(0.7548777, 0.5698403)) * 128.0), g = blueStatic(floor(gl_FragCoord.xy / uB.w) + fl, 5), g2 = blueStatic(floor(gl_FragCoord.xy / (uB.w * 2.0)) + fl.yx, 7); // a new piece of film 24 times a second
  float l = luma(c), t = n.x + n.y - 1.0, a = uB.z * 0.050 * sqrt(l) * (1.0 - l) * (1.0 - l * 0.35) * smoothstep(0.0, 0.10, l);
  vec3 f = vec3(g.x + g.y - 1.0 + 0.55 * (g2.x - 0.5)); f += 0.35 * vec3(g.x - g.y, g2.y - g.x, g.y - g2.y); c += f * a + t / 255.0; fragColor = vec4(c, 1.0);
}`;
const ONE = [1, 1, 1], ZERO = [0, 0, 0];
export default class GradePass {
  static id = 'grade'; static stage = 'post'; static order = 990;
  constructor(p, G) {
    this.p = p; this.G = G; this.clock = postClock(G); this.film = new Film(p); this.look = new Look(); this.treat = new Treat(G); this.user = null; this.cache = new Map(); const v = (x) => ({ value: x }), V4 = () => new THREE.Vector4();
    this.u = { tFilm: v(this.film.texture), uA: v(V4()), uB: v(V4()), uC: v(V4()), uEdge: v(V4()), uHurt: v(V4()), uFlash: v(V4()), uTint: v(new THREE.Vector3(1, 1, 1)), tOverlay: v(null), tHeat: v(null) };
    this.f = { lift: [0, 0, 0], gamma: [1, 1, 1], gain: [1, 1, 1], shadow: [1, 1, 1], high: [1, 1, 1], contrast: 1, saturation: 1, aces: 0, warm: 0, density: 0, silver: 0, split: 0, black: 0, brightness: 1, userContrast: 1, eyes: 'none', eyesK: 1, lut: null, lutStrength: 1 };
    G.events.on('mood:change', (e) => this.look.go(e.name, e.seconds || 0)); const m = G.world?.moods?.current; if (m) this.look.go(m, 0);
  }
  override(o) { this.user = o || null; if (o?.look) this.look.go(o.look, 0); }
  restored() { this.film.invalidate(); }
  material(k) { let m = this.cache.get(k); if (!m) this.cache.set(k, (m = fsMaterial({ name: 'grade', frag: FRAG, uniforms: this.u, defines: { HAS_BLOOM: !!(k & 1), HAS_EXPOSURE_TEX: !!(k & 2), HAS_SHARPEN: !!(k & 4), HAS_OVERLAY: !!(k & 8), HAS_HEAT: !!(k & 16), TREAT: !!(k & 32) } }))); return m; }
  /** Compile the variants that appear in the middle of play, once the plain one has been used. */
  prewarm(k) { this.warmed = true; warm(this.p, [k | 32, k | 16, k | 48].filter((x) => x !== k).map((x) => this.material(x)), null); }
  render(ctx) {
    const G = this.G, u = this.u, f = this.f, dt = this.clock.tick(ctx), g = ctx.grade || this.p.env.state.grade || (this.none ??= {}), L = this.look.update(G.paused ? 0 : dt), T = this.treat.update(G.paused && !this.clock.still ? 0 : Math.min(dt, 0.1)), U = this.user || (this.no ??= {}), S = (k, d) => setting(G, k, d);
    // the table
    const gm = g.gamma || ONE, gn = g.gain || ONE, lf = g.lift || ZERO; for (let i = 0; i < 3; i++) { f.lift[i] = lf[i]; f.gamma[i] = gm[i]; f.gain[i] = gn[i]; f.shadow[i] = L.shadow[i] + ([1.03, 0.90, 1.24][i] - L.shadow[i]) * T.violet * 0.8; f.high[i] = L.high[i] + ([0.97, 1.0, 1.06][i] - L.high[i]) * T.violet * 0.6; }
    f.contrast = (g.contrast ?? 1) * T.contrast * (U.contrast ?? 1); f.saturation = (g.saturation ?? 1) * L.sat * T.saturation * (U.saturation ?? 1); f.aces = g.tonemap === 'aces' ? 1 : 0; f.warm = T.warm + (U.warmth || 0) * 0.8; f.density = L.density * (U.density ?? 1); f.silver = Math.min(1, L.silver + T.silver + (U.silver || 0)); f.split = Math.max(L.split, T.violet * 0.5); f.black = L.black;
    f.brightness = S('graphics.brightness', 1); f.userContrast = S('graphics.contrast', 1); f.eyes = S('accessibility.colorVision', 'none'); f.eyesK = S('accessibility.colorVisionStrength', 1); f.lut = U.lut || g.lut || null; f.lutStrength = U.lutStrength ?? g.lutStrength ?? 1; this.film.bake(f, ctx);
    // the pass
    const tex = !!ctx.exposure?.isTexture, H = ctx.outRes.y, sharp = ctx.sharpen > 0, t = g.tint || ONE; u.tFilm.value = this.film.texture;
    u.uA.value.set((tex ? 1 : typeof ctx.exposure === 'number' ? ctx.exposure : ctx.exposureEstimate) * (g.exposure ?? 1) * 2 ** ((U.ev || 0) + T.ev), ctx.bloomStrength ?? 1, ctx.bloom ? ctx.bloomLoss || 0 : 0, ctx.sharpen || 0); u.uTint.value.set(t[0], t[1], t[2]);
    const caS = S('graphics.chromaticAberration', 1) * (U.aberration ?? 1); u.uB.value.set((0.00135 + 0.0022 * T.ca) * caS, ((g.vignette ?? 0.3) * (U.vignette ?? 1) + T.vignette) * S('graphics.vignette', 1) * 0.95, ctx.grainDone ? 0 : S('graphics.filmGrain', +ctx.q.grain || 0) * L.grain * (g.grain ?? 1) * (U.grain ?? 1), H >= 2000 ? 2 : 1);
    u.uC.value.set(T.dry, 0, 0, Math.floor((G.time.real || 0) * 24) % 4096); u.uEdge.value.set(T.tint[0], T.tint[1], T.tint[2], T.edge); u.uHurt.value.set(this.treat.hx, this.treat.hy, this.treat.hurt > 0.003 ? this.treat.hurt : 0, 0); const F = this.treat.flash; u.uFlash.value.set(F[0], F[1], F[2], F[3]);
    u.tOverlay.value = ctx.overlay || null; u.tHeat.value = ctx.heat || null;
    const k = (ctx.bloom ? 1 : 0) | (tex ? 2 : 0) | (sharp ? 4 : 0) | (ctx.overlay ? 8 : 0) | (ctx.heat ? 16 : 0) | (T.active ? 32 : 0); ctx.fs(this.material(k), null); if (!this.warmed && ctx.frame > 4) this.prewarm(k & 7);
    const o = this.p.get('output'); if (o) o.__on = false; ctx.sharpen = 0; ctx.heat = null; ctx.bloomLoss = 0; ctx.dofOn = false;
  }
  debugState() { const T = this.treat, r = (x) => +x.toFixed(2); return { look: this.look.name, bakes: this.film.bakes, hurt: r(T.hurt), low: r(T.low), slow: r(T.slow), rudra: r(T.rudra) }; }
}
