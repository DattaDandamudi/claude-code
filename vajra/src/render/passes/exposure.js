// Auto exposure. Order 10 of stage 'post': meters the anti-aliased image before motion blur, depth of field and bloom touch it.
//   ctx.exposure = 1x1 RGBA32F texture: r the linear multiplier everyone uses, g log2 of it before the flash limiter, b and a the limiter's memory.
// How it decides: the lighting state already knows roughly how bright the place is (env.exposureEstimate, which includes the mood's exposureBias). The meter only corrects that guess:
//   a 48 x 27 grid, weighted to the centre and away from the sky -> histogram -> mean of the 38th..94th percentile (black corners and lamp cores do not vote) -> partial adaptation
//   -> clamped to a window around the estimate. The key it aims for falls with exposureBias and the window is narrower at night, so night stays night.
// Eyes: closing (too bright) is quick, opening (too dark) slow. A camera cut snaps and gets six frames to settle.
//   this.comp         exposure compensation in EV, for photo mode and cinematics: G.render.get('exposure').comp = 0.5
//   this.hold = true  freeze at the present value
//   env.set({exposureUp, exposureDown, exposureAdapt})   per mood: widest correction up and down in EV, adaptation strength 0..1
// Photosensitivity (accessibility.flashLimit): the displayed mean and the displayed 80th percentile (a flash over a fifth of the screen or more) may rise at most 0.04 and 0.065 of white
//   above their own slow averages, in the same frame, so a lightning strike becomes a swell. WCAG 2.3.1 counts a flash from 0.10. Not covered: saturated red flashes, and flashes to black.
// Cost: 96 x 54 x 16 taps + one pixel with 1296 reads.
import * as THREE from 'three';
import { fsMaterial } from '../fullscreen.js';
import { postClock, clamp, ease, setting } from '../post/util.js';

const METER = /* glsl */`
uniform float uEst;
void main() {
  float lg = 0.0, lin = 0.0, sky = 0.0;
  for (int y = 0; y < 4; y++) for (int x = 0; x < 4; x++) {
    vec2 uv = vUv + ((vec2(x, y) + 0.5) * 0.25 - 0.5) / vec2(96.0, 54.0); float l = luma(max(textureLod(tHdrOut, uv, 0.0).rgb, vec3(0.0))) * uEst; l = l < 48.0 ? l : (l >= 48.0 ? 48.0 : 0.0); // NaN fails both
    lg += log2(l + 2e-4); lin += l; sky += step(uClip.y * 0.9, texelFetch(tLinDepth, ivec2(uv * uRes.xy), 0).r);
  }
  fragColor = vec4(lg, lin, sky, 16.0) / 16.0;
}`;
const SOLVE = /* glsl */`
uniform sampler2D tMeter, tState; uniform vec4 uKey, uRate, uSlow; uniform float uEst, uComp;
const int N = 40; const float LO = -12.0, SPAN = 18.0;
float disp(float x) { x = pow(x, 1.2); return x / (x + 0.6); } // relative luminance on the screen: a fit of the film tables of all moods, within 0.09 of the hardest
float D[N]; vec2 shown(float ex) { float acc = 0.0, m = 0.0, q = 0.0; bool hit = false; for (int i = 0; i < N; i++) { float d = disp(exp2((float(i) + 0.5) * SPAN / float(N) + LO) * ex); m += D[i] * d; acc += D[i]; if (!hit && acc >= 0.8 * 1296.0) { hit = true; q = d; } } return vec2(m / 1296.0, q); } // mean and 80th percentile
void main() {
  float H[N]; for (int i = 0; i < N; i++) H[i] = 0.0; for (int i = 0; i < N; i++) D[i] = 0.0; float W = 0.0;
  for (int y = 0; y < 27; y++) for (int x = 0; x < 48; x++) {
    vec2 uv = (vec2(x, y) + 0.5) / vec2(48.0, 27.0), q = uv - vec2(0.5, 0.46); vec4 m = textureLod(tMeter, uv, 0.0);
    float w = (0.22 + 0.78 * exp(-dot(q * q, vec2(6.0, 8.0)))) * mix(1.0, 0.35, m.b), b = clamp((m.r - LO) / SPAN, 0.0, 0.9999) * float(N - 1); int i = int(b); float f = b - float(i);
    H[i] += w * (1.0 - f); H[i + 1] += w * f; W += w; D[int(clamp((log2(m.g + 2e-4) - LO) / SPAN, 0.0, 0.9999) * float(N))] += 1.0;
  }
  float lo = 0.38 * W, hi = 0.94 * W, acc = 0.0, s = 0.0, n = 0.0;
  for (int i = 0; i < N; i++) { float k = max(min(acc + H[i], hi) - max(acc, lo), 0.0); s += k * (float(i) * SPAN / float(N - 1) + LO); n += k; acc += H[i]; }
  float ev = s / max(n, 1e-4), want = log2(uEst) + uComp + clamp((uKey.x - ev) * uKey.y, uKey.z, uKey.w);
  vec4 st = texelFetch(tState, ivec2(0), 0); float e = st.g; if (uRate.x > 1.5 || !(abs(e) < 30.0)) e = want; else e += (want - e) * (want > e ? uRate.x : uRate.y);
  // flash limiter: what the screen would show this frame against its own recent average
  float g = 1.0, ex = exp2(e) / uEst; vec2 now = shown(ex), cap;
  if (uRate.x > 1.5) st.ba = now; cap = st.ba + uSlow.yz;
  if (uSlow.x > 0.5 && any(greaterThan(now, cap))) { float lo2 = 0.0, hi2 = 1.0; for (int i = 0; i < 8; i++) { float k = 0.5 * (lo2 + hi2); if (any(greaterThan(shown(ex * k), cap))) hi2 = k; else lo2 = k; } g = lo2; } // the largest exposure that stays under both caps
  vec2 d2 = min(now, st.ba + 0.35) - st.ba, slow = st.ba + d2 * mix(vec2(min(uSlow.w * 10.0, 1.0)), vec2(uSlow.w), step(0.0, d2)); // rises slowly, falls fast: a strobe cannot talk the memory into allowing more
  fragColor = vec4(exp2(e) * g, e, slow);
}`;
export default class ExposurePass {
  static id = 'exposure'; static stage = 'post'; static order = 10;
  constructor(p, G) {
    this.p = p; this.G = G; this.clock = postClock(G); this.comp = 0; this.hold = false; this.fresh = true; this.i = 0; const F = { type: THREE.FloatType, filter: THREE.NearestFilter, size: [1, 1] };
    this.meter = p.createRT('meter', { size: [96, 54] }); this.st = [p.createRT('exposure0', F), p.createRT('exposure1', F)]; const est = { value: 1 };
    this.mMeter = fsMaterial({ name: 'exposure-meter', frag: METER, uniforms: { uEst: est } });
    this.u = { tMeter: { value: this.meter.texture }, tState: { value: null }, uKey: { value: new THREE.Vector4() }, uRate: { value: new THREE.Vector4() }, uSlow: { value: new THREE.Vector4() }, uEst: est, uComp: { value: 0 } }; this.mSolve = fsMaterial({ name: 'exposure-solve', frag: SOLVE, uniforms: this.u });
  }
  enabled(q) { return !!q.autoExposure; }
  render(ctx) {
    const u = this.u, s = this.p.env.state, dt = this.clock.tick(ctx), bias = s.exposureBias || 0, night = clamp(-bias / 1.3, 0, 1), snap = this.fresh || ctx.cut; u.uEst.value = ctx.exposureEstimate; u.uComp.value = this.comp;
    u.uKey.value.set(Math.log2(0.20) + bias * 0.9, s.exposureAdapt ?? 0.62, -(s.exposureDown ?? 2.2), s.exposureUp ?? 1.5 - 0.7 * night);
    if (snap) { u.uRate.value.set(2, 2, 0, 0); this.settle = 6; } else if (this.hold) u.uRate.value.set(0, 0, 0, 0); else if (this.settle > 0) { this.settle--; u.uRate.value.set(0.5, 0.5, 0, 0); } else u.uRate.value.set(ease(0.85, dt), ease(2.8, dt), 0, 0);
    u.uSlow.value.set(setting(this.G, 'accessibility.flashLimit', 0) ? 1 : 0, 0.04, 0.065, ease(0.4, Math.min(dt, 0.1))); this.fresh = false;
    ctx.fs(this.mMeter, this.meter); u.tState.value = this.st[this.i].texture; this.i ^= 1; ctx.fs(this.mSolve, this.st[this.i]); ctx.exposure = this.st[this.i].texture;
  }
  restored() { this.fresh = true; }
  /** Stalls the GPU: harness and tools only. */
  read() { const a = new Float32Array(4); this.p.renderer.readRenderTargetPixels(this.st[this.i], 0, 0, 1, 1, a); return { exposure: a[0], ev: Math.log2(a[0]), overEstimate: a[1] - Math.log2(this.p.env.exposureEstimate), mean: a[2], p80: a[3] }; }
  debugState() { return this.G.harness ? this.read() : {}; }
}
