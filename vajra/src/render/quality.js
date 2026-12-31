// Quality presets, settings resolution and the dynamic-resolution controller.
// q (the resolved object) is what passes get in enabled(q) and ctx.q. Read the field that is yours; add new ones here, never branch on q.name.
export const LAYER = { OPAQUE: 0, TRANSPARENT: 1, WATER: 2, SHADOW_ONLY: 3, LIGHT: 30 };

const HIGH = {
  name: 'high', renderScale: 0.75, outputCap: 2160, minScale: 0.5, targetMs: 16.4, dynamicRes: true,
  // shadows
  shadowSize: 4096, shadowCascades: 4, shadowDistance: 220, shadowCasterRange: 220, shadowTaps: 12, shadowStagger: true, heroShadow: true,
  // lights and environment
  points: 12, spots: 2, envSize: 128, envInterval: 0,
  // screen space and ray tracing. rt: 0 off | 1 reflections | 2 + shadows/AO | 3 + one-bounce GI
  rt: 1, rtScale: 0.5, ao: 1, aoScale: 0.5, ssr: 1, ssrScale: 0.5, contactShadows: 1,
  // atmosphere
  clouds: 1, cloudSteps: 48, cloudScale: 0.5, volumetric: 1, volumeRes: [160, 90, 64], godrays: 1,
  // post
  taa: 1, sharpen: 0.35, bloom: 1, dof: 1, motionBlur: 1, flares: 1, grain: 1, autoExposure: 1, lensDirt: 1,
  // world
  water: 2, grassDensity: 0.7, grassDistance: 60, particles: 1, lodBias: 1, drawDistance: 1, textureSize: 2048, anisotropy: 8, decals: 1, cloth: 1,
};
const P = (o) => ({ ...HIGH, ...o });
export const PRESETS = {
  low: P({ name: 'low', renderScale: 0.6, outputCap: 1080, minScale: 0.45, targetMs: 32, shadowSize: 2048, shadowCascades: 3, shadowDistance: 90, shadowTaps: 5, points: 6, spots: 1, envSize: 64, rt: 0, ao: 1, aoScale: 0.5, ssr: 0, contactShadows: 0,
    clouds: 1, cloudSteps: 16, cloudScale: 0.25, volumetric: 1, volumeRes: [80, 45, 32], godrays: 0, sharpen: 0.45, dof: 0, motionBlur: 0, flares: 0, lensDirt: 0, water: 1, grassDensity: 0.25, grassDistance: 28, particles: 0.4, lodBias: 0.55, textureSize: 1024, anisotropy: 2, heroShadow: false }),
  medium: P({ name: 'medium', renderScale: 0.67, outputCap: 1440, shadowSize: 2048, shadowDistance: 150, shadowTaps: 8, points: 8, envSize: 64, rt: 0, volumeRes: [128, 72, 48], cloudSteps: 32, cloudScale: 0.33, dof: 0, grassDensity: 0.45, grassDistance: 42, particles: 0.7, lodBias: 0.8, anisotropy: 4 }),
  high: HIGH,
  ultra: P({ name: 'ultra', renderScale: 0.85, shadowTaps: 16, shadowDistance: 260, shadowStagger: false, points: 16, rt: 2, aoScale: 1, ssrScale: 0.75, rtScale: 0.75, volumeRes: [192, 108, 96], cloudSteps: 72, grassDensity: 1, grassDistance: 85, particles: 1.25, lodBias: 1.3, anisotropy: 16 }),
  cinematic: P({ name: 'cinematic', renderScale: 1, minScale: 0.7, targetMs: 33, shadowTaps: 24, shadowDistance: 300, shadowStagger: false, points: 16, rt: 3, aoScale: 1, ssrScale: 1, rtScale: 1, volumeRes: [240, 135, 128], cloudSteps: 110, cloudScale: 0.67, grassDensity: 1.3, grassDistance: 110, particles: 1.5, lodBias: 1.6, anisotropy: 16, textureSize: 4096 }),
};
/** settings keys that override a preset field one to one when set to something other than 'auto'/undefined */
const OVERRIDES = ['rt', 'renderScale', 'outputCap', 'dynamicRes', 'targetMs', 'shadowSize', 'motionBlur', 'dof', 'bloom', 'grain', 'sharpen', 'flares', 'clouds', 'volumetric', 'ssr', 'ao', 'taa', 'grassDensity', 'particles', 'textureSize', 'water', 'anisotropy'];

export function resolveQuality(G) {
  const g = (k) => { try { return G.settings?.get?.(k); } catch { return undefined; } }, url = G.params;
  let name = url.get('q') || g('quality') || 'auto'; if (!PRESETS[name]) name = guess(G);
  const q = { ...PRESETS[name] };
  for (const k of OVERRIDES) { const v = g(k); if (v === undefined || v === null || v === 'auto' || v === '') continue; q[k] = typeof v === 'boolean' ? (typeof q[k] === 'number' ? +v : v) : typeof v === 'string' && v !== '' && !isNaN(+v) ? +v : v; }
  for (const [p, k] of [['rs', 'renderScale'], ['rt', 'rt'], ['cap', 'outputCap'], ['taps', 'shadowTaps']]) if (url.has(p)) q[k] = +url.get(p);
  if (url.has('drs')) q.dynamicRes = url.get('drs') !== '0'; else if (G.harness) q.dynamicRes = false;
  const mv = g('motionBlurAmount'); if (mv !== undefined && mv !== null) q.motionBlurAmount = +mv;
  return q;
}
/** First run: a rough guess from the GPU name and screen. The controller corrects the rest. */
function guess(G) {
  try {
    const gl = G.render?.renderer?.getContext(), e = gl?.getExtension('WEBGL_debug_renderer_info'), n = (e ? gl.getParameter(e.UNMASKED_RENDERER_WEBGL) : gl?.getParameter(gl.RENDERER) || '').toLowerCase();
    if (matchMedia('(pointer:coarse)').matches || /swiftshader|llvmpipe|mali|adreno|powervr/.test(n)) return 'low';
    if (/rtx (30[789]0|40[6789]0|50\d0)|rx (6[89]\d0|7[789]\d0|90\d0)|m[1-9] (max|ultra)/.test(n)) return 'ultra';
    if (/rtx|rx [67]\d{3}|gtx 1(0[78]0|66)|m[1-9] pro|m[3-9]\b|arc a7|arc b/.test(n)) return 'high';
    if (/intel|uhd|iris|vega|gtx|apple/.test(n)) return 'medium';
  } catch { /* fall through */ }
  return 'medium';
}

/** Holds a frame time by stepping the render scale along a short ladder. GPU timer queries when the browser has them, else rAF intervals (which can only see "too slow"). */
export class DynamicRes {
  constructor(renderer) { this.renderer = renderer; this.scale = 1; this.ms = 0; this.gpu = false; this.q = []; this.free = []; this.cool = 2000; this.slow = 0; this.good = 0; this.bad = 0; this.init(); }
  init() { const gl = this.renderer.getContext(); this.gl = gl; this.ext = gl.getExtension('EXT_disjoint_timer_query_webgl2'); this.q.length = 0; this.free.length = 0; this.active = null; }
  begin(on) { if (!on || !this.ext || this.active || this.q.length > 5) return; const q = this.free.pop() || this.gl.createQuery(); if (!q) return; this.gl.beginQuery(this.ext.TIME_ELAPSED_EXT, q); this.active = q; }
  end() { if (!this.active) return; this.gl.endQuery(this.ext.TIME_ELAPSED_EXT); this.q.push(this.active); this.active = null; }
  /** @returns true when the scale changed and targets must be resized. */
  tick(rafMs, cfg) {
    const gl = this.gl; let ms = 0;
    if (this.q.length && this.ext) { const q = this.q[0]; if (gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)) { this.q.shift(); if (!gl.getParameter(this.ext.GPU_DISJOINT_EXT)) { ms = gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6; this.gpu = true; } this.free.push(q); } }
    this.slow = rafMs >= 200 && rafMs < 3000 ? this.slow + 1 : 0; // one long frame is a hitch, three in a row is a slow machine
    if (!this.gpu && rafMs > 0 && (rafMs < 200 || this.slow > 2)) ms = Math.min(rafMs, 200);
    if (ms > 0) this.ms = this.ms ? this.ms + (ms - this.ms) * 0.08 : ms;
    if (!cfg.dynamicRes) { if (this.scale !== 1) { this.scale = 1; return true; } return false; }
    this.cool -= Math.min(rafMs || 16, 400); if (this.cool > 0 || !this.ms) return false;
    const budget = cfg.targetMs * (this.gpu ? 0.94 : 1.12), lo = cfg.minScale / cfg.renderScale; this.bad = this.ms > budget ? this.bad + (this.ms > budget * 3 ? 7 : 1) : 0; this.good = this.ms < budget * (this.gpu ? 0.74 : 0.86) ? this.good + 1 : 0;
    let s = this.scale; if (this.bad > 20) s = Math.max(lo, s * (this.ms > budget * 1.35 ? 0.8 : 0.9)); else if (this.good > 150) s = Math.min(1, s * 1.08);
    if (Math.abs(s - this.scale) < 0.02) return false; this.scale = s; this.cool = 1200; this.good = this.bad = 0; this.ms = 0; return true;
  }
}
