// What draws his outline: the break in the storm behind him, and every flash while it lasts. A wet scaled hide throws that light off its edges; here it is a fresnel edge in the emissive term, so it holds
// at any distance, in front of rock of his own colour, and dies where he has turned to stone. One set of uniforms for the body, the head and the far coil; no texture reads.
//   rim(G)         once per rendered frame (repeated calls are free)        setRim(k, color?)  how strong, 1 = the mood's own; null colour = the key light's
import * as THREE from 'three';
import { OUT } from '../../outline.js';

const V3 = THREE.Vector3;
export const RIM = { uRimDir: { value: new V3(-0.5, 0.45, -0.74) }, uRimCol: { value: new V3() }, uRimFlDir: { value: new V3(0, 1, 0) }, uRimFl: { value: new V3() } };
export const RIM_GLSL = /* glsl */`uniform vec3 uRimDir, uRimCol, uRimFlDir, uRimFl;
vec3 vjRim(vec3 N, vec3 Ng, vec3 V, float ao) { float f = 1.0 - saturate(mix(dot(N, V), dot(Ng, V), 0.55)); f = f * f * f * (0.35 + 0.65 * f) * smoothstep(-0.18, 0.06, dot(Ng, V)); /* past the edge of a fold the smoothed normal looks away from us: nothing there */ return (uRimCol * smoothstep(-0.35, 0.65, dot(N, uRimDir)) + uRimFl * smoothstep(-0.25, 0.7, dot(N, uRimFlDir))) * f * mix(0.25, 1.0, ao); }`;
/** How much of it each light asks for, in parts of white on the screen. */
const MOOD = { ch4_climb: [0.62, [0.62, 0.76, 1.0]], ch4_storm: [0.80, [0.62, 0.78, 1.0]], ch4_yawn: [0.55, [1.0, 0.42, 0.34]], ch4_sandhya: [0.34, [1.0, 0.62, 0.36]], ch4_release: [0.10, [1.0, 0.86, 0.62]], credits: [0, [1, 1, 1]] };
const now = { k: 0, c: [0.62, 0.78, 1.0], frame: -1, gain: 1, t: 0 };
export function setRim(k) { now.gain = k; }
export function rim(G) {
  const R = G.render, f = R?.frame ?? 0; if (f === now.frame) return; now.frame = f; const env = R?.env, W = G.weather, t = G.time?.t ?? 0, dt = Math.min(0.1, Math.max(0, t - now.t)); now.t = t; const m = MOOD[W?.mood] || [0.3, [0.7, 0.8, 1.0]], e = dt > 0 && !R?.ctx?.cut ? 1 - Math.exp(-dt * 0.8) : 1;
  now.k += (m[0] - now.k) * e; for (let i = 0; i < 3; i++) now.c[i] += (m[1][i] - now.c[i]) * e; const X = 1 / Math.max(0.05, env?.exposureEstimate ?? 1), K = env?.sun; if (K?.dir) { const d = RIM.uRimDir.value.copy(K.dir); if (W?.swapped) d.set(env.state.moonDir[0], env.state.moonDir[1], env.state.moonDir[2]); d.y = Math.max(d.y, 0.25); d.normalize(); }
  const k = now.k * now.gain * X; RIM.uRimCol.value.set(now.c[0] * k, now.c[1] * k, now.c[2] * k); const F = W?.flash, p = F && W._pulse ? Math.min(1.4, W._pulse()) * 1.5 * now.gain * X : 0; RIM.uRimFl.value.set(0.80 * p, 0.90 * p, 1.1 * p); if (F?.dir) RIM.uRimFlDir.value.copy(F.dir);
  const O = OUT.value; if (O.w > 0) { /* who asked for outlines gets the whole edge, from both sides and at all times, in the colour every enemy has */ RIM.uRimCol.value.set(O.x, O.y, O.z).multiplyScalar(1.5); RIM.uRimFl.value.copy(RIM.uRimCol.value); RIM.uRimFlDir.value.copy(RIM.uRimDir.value).negate(); }
}
