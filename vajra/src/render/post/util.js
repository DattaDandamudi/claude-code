// Small helpers shared by the post passes. Nothing here is needed outside render/passes and render/post.
import { PRESETS } from '../quality.js';
import * as THREE from 'three';

export const clamp = (x, a, b) => (x < a ? a : x > b ? b : x), lerp = (a, b, k) => a + (b - a) * k, smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
/** Frame-rate independent approach factor: value += (target - value) * ease(rate, dt). */
export const ease = (rate, dt) => 1 - Math.exp(-rate * dt);

/** Real seconds since the last frame for things that adapt (exposure, focus, treatments). The harness, photo mode and the pause menu render many frames of one frozen moment:
 *  then adaptation runs fast, so that a handful of frames settles. */
export class PostClock {
  constructor(G) { this.G = G; this.t = -1; this.frame = -1; this.dt = 1 / 60; }
  tick(ctx) { if (ctx.frame === this.frame) return this.dt; this.frame = ctx.frame; const t = this.G.time.t, still = t === this.t; this.t = t; this.still = still; this.dt = still && (this.G.harness || this.G.paused) ? 0.25 : ctx.dt; return this.dt; }
}
const clocks = new WeakMap();
export const postClock = (G) => { let c = clocks.get(G); if (!c) clocks.set(G, (c = new PostClock(G))); return c; };

/** Blend state for additive full-screen or sprite draws into an HDR target. Alpha is left alone. */
export function additive(m) { m.transparent = true; m.blending = THREE.CustomBlending; m.blendEquation = THREE.AddEquation; m.blendSrc = THREE.OneFactor; m.blendDst = THREE.OneFactor; m.blendSrcAlpha = THREE.ZeroFactor; m.blendDstAlpha = THREE.OneFactor; m.depthTest = m.depthWrite = false; return m; }
/** rgb = mix(target, source, source.a): the tent upsample of the bloom chain. */
export function alphaMix(m) { m.transparent = true; m.blending = THREE.CustomBlending; m.blendEquation = THREE.AddEquation; m.blendSrc = THREE.SrcAlphaFactor; m.blendDst = THREE.OneMinusSrcAlphaFactor; m.blendSrcAlpha = THREE.ZeroFactor; m.blendDstAlpha = THREE.OneFactor; return m; }

/** Compile materials ahead of their first use (a cutscene's first frame must not stall on the depth-of-field shaders). target decides the output colour space three keys programs by. */
export function warm(p, materials, target) {
  const r = p.renderer, S = new THREE.Scene(), old = r.getRenderTarget(); for (const m of materials) { const o = new THREE.Mesh(p.fsq.mesh.geometry, m); o.frustumCulled = false; S.add(o); }
  try { r.setRenderTarget(target || null); if (!p.gl.getExtension('KHR_parallel_shader_compile')) { r.compile(S, p.fsq.cam); return Promise.resolve(); } return r.compileAsync(S, p.fsq.cam).catch(() => {}); } catch (e) { return Promise.resolve(); } finally { r.setRenderTarget(old); }
}
/** A setting that may be missing. */
export const setting = (G, k, d) => { let v; try { v = G.settings?.get?.(k); } catch { /* no settings */ } return v === undefined || v === null ? d : typeof v === 'boolean' ? +v : v; };
/** Does the quality tier allow an effect? A settings default (dof: true, motionBlur: .5) replaces a preset's 0 in resolveQuality, so a tier that switched something off has to be asked itself. */
export const tier = (q, key) => PRESETS[q.name]?.[key] !== 0;
