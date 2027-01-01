// The air itself: dust in the light shafts, pollen, falling leaves, ash, embers, fireflies. No state at all: every speck's path is a function of time, wrapped into a box that travels with the camera. G.fx.ambient
//   set({motes, pollen, leaves, petals, ash, embers, fireflies, snow}, seconds)   0..1 each, or set('mood name').   Follows mood:change by itself.
// One draw per kind that is switched on; 4 vertices each, one shadow tap and one noise-free path per vertex, no texture read per pixel for specks.
import * as THREE from 'three';
import { fxMaterial, fxMesh, spriteGeometry } from './glsl.js';

// box half size, count on high, fall m/s, wind share, curl amplitude m, curl frequency, size m, size spread, mode: 0 speck 1 leaf 2 glow 3 firefly, colour
const KIND = {
  motes: { box: 7, n: 2600, fall: 0.03, wind: 0.10, amp: 0.35, f: 0.35, size: 0.0022, sp: 0.9, mode: 0, c: [0.95, 0.86, 0.74] },
  pollen: { box: 10, n: 700, fall: 0.05, wind: 0.25, amp: 0.55, f: 0.28, size: 0.0036, sp: 0.7, mode: 0, c: [1.0, 0.92, 0.66] },
  leaves: { box: 15, n: 90, fall: 0.85, wind: 0.55, amp: 0.9, f: 0.55, size: 0.034, sp: 0.5, mode: 1, shape: 0, c: [0.20, 0.13, 0.045] },
  petals: { box: 11, n: 130, fall: 0.55, wind: 0.6, amp: 0.7, f: 0.6, size: 0.017, sp: 0.35, mode: 1, shape: 1, c: [0.62, 0.30, 0.34] },
  ash: { box: 11, n: 420, fall: 0.28, wind: 0.5, amp: 0.6, f: 0.5, size: 0.010, sp: 0.8, mode: 1, shape: 2, c: [0.11, 0.105, 0.10] },
  embers: { box: 12, n: 170, fall: -0.75, wind: 0.7, amp: 0.8, f: 0.8, size: 0.0042, sp: 0.7, mode: 2, c: [1, 1, 1] },
  fireflies: { box: 14, n: 90, fall: 0, wind: 0.0, amp: 1.5, f: 0.22, size: 0.005, sp: 0.2, mode: 3, c: [0.62, 1.0, 0.16] },
  snow: { box: 9, n: 1500, fall: 0.9, wind: 0.7, amp: 0.4, f: 0.7, size: 0.005, sp: 0.6, mode: 0, c: [0.95, 0.97, 1.0] },
};
/** What floats in the air of each mood. Little: it should be noticed only when it crosses a beam of light. */
const MOOD = {
  ch1_dusk: { motes: 0.8, pollen: 0.7, leaves: 0.65 }, ch1_ritual: { motes: 0.6, leaves: 0.3, ash: 0.15 }, ch2_bluehour: { motes: 0.35, fireflies: 0.55, leaves: 0.15 }, ch2_depths: { motes: 0.9, fireflies: 0.25 }, ch3_night: { motes: 0.5, fireflies: 0.35 }, ch3_forge: { motes: 0.5, ash: 0.55, embers: 0.5 },
  ch4_climb: { motes: 0.2, leaves: 0.4, ash: 0.2 }, ch4_storm: { ash: 0.2, leaves: 0.15 }, ch4_yawn: { ash: 0.7, motes: 0.4, leaves: 0.2 }, ch4_sandhya: { motes: 0.5, ash: 0.2 }, ch4_release: { motes: 0.25, pollen: 0.5, petals: 0.3 }, credits: { pollen: 0.8, motes: 0.4, petals: 0.25, leaves: 0.1 },
};
const VS = /* glsl */`
in vec3 position; uniform vec4 uA, uB, uD; uniform vec3 uCol, uDrift; out vec2 vUv; flat out vec4 vC; flat out vec2 vS; // uA: box, size, spread, mode   uB: amp, freq, shape, strength   uDrift: how far the air has come
uint h(uint x) { x ^= x >> 16u; x *= 0x45d9f3bu; x ^= x >> 16u; x *= 0x45d9f3bu; return x ^ (x >> 16u); } float r(uint i, uint k) { return float(h(i * 7u + k * 7919u + 17u) & 0xffffffu) / 16777215.0; }
mat3 spin(vec3 k, float a) { float c = cos(a), s = sin(a), t = 1.0 - c; return mat3(t * k.x * k.x + c, t * k.x * k.y + s * k.z, t * k.x * k.z - s * k.y, t * k.x * k.y - s * k.z, t * k.y * k.y + c, t * k.y * k.z + s * k.x, t * k.x * k.z + s * k.y, t * k.y * k.z - s * k.x, t * k.z * k.z + c); }
void main() {
  uint i = uint(gl_InstanceID); vec3 q = vec3(r(i, 1u), r(i, 2u), r(i, 3u)); float sd = r(i, 4u), L = uA.x * 2.0, t = uFxT * uB.y * 6.283, v = 0.6 + 0.8 * sd; vUv = position.xy;
  vec3 p = q * L + uDrift * v; p += uB.x * vec3(sin(t * v + sd * 40.0) + 0.4 * sin(t * 2.3 + q.y * 30.0), 0.35 * sin(t * 1.3 * v + q.x * 30.0), cos(t * 0.9 * v + sd * 70.0) + 0.4 * cos(t * 2.1 + q.z * 30.0)); vec3 c = uCamPos + mat3(uInvView) * vec3(0.0, 0.0, -uA.x * 0.72); p = c + mod(p - c + uA.x, L) - uA.x;
  vec3 e = uCamPos - p; float d = length(e), z = -(uView * vec4(p, 1.0)).z; gl_Position = vec4(0.0, 0.0, 2.0, 1.0); vC = vec4(0.0); vS = vec2(uA.w, uB.z); vec3 b = abs(p - c) / uA.x; float fade = (1.0 - smoothstep(0.75, 1.0, max(b.x, max(b.y, b.z)))) * smoothstep(0.25, 0.9, z) * uB.w; if (z < 0.2 || fade < 0.01) return;
  float s = uA.y * (1.0 - uA.z * 0.5 + uA.z * r(i, 5u) * r(i, 6u) * 1.6), pix = z * uClip.w * 2.0 * uRes.w, hw = max(s, pix * 0.6), cover = clamp(s * s / (hw * hw), 0.0, 1.0); vec3 V = e / d, R = normalize(cross(vec3(0.0, 1.0, 0.0), V)), U = cross(V, R), w;
  if (uA.w > 0.5 && uA.w < 1.5) { vec3 ax = normalize(vec3(sd, r(i, 8u), r(i, 9u)) - 0.5); mat3 M = spin(ax, uFxT * (1.1 + 2.2 * sd) + sd * 50.0); float as = uB.z < 0.5 ? 0.42 : uB.z < 1.5 ? 0.62 : 0.8; hw = max(s, pix * 0.6); w = p + M * vec3(position.x * as, position.y, (position.y * position.y + position.x * position.x * 0.5) * 0.28 - 0.1) * hw; vec3 n = M[2]; n = dot(n, V) < 0.0 ? -n : n; float a = r(i, 10u); vC = vec4(lightFlat(p, n, sunShadowFast(p), uB.z > 1.5 ? 0.1 : 0.55) * uCol * mix(vec3(1.0), vec3(0.75 + 0.5 * a, 1.25 - 0.5 * a, 1.0), 0.6), fade); vS.y = uB.z + sd * 0.3; }
  else if (uA.w < 0.5) { w = p + (R * position.x + U * position.y) * hw * 1.4; vec3 l = lightIso(p, -V, sunShadowFast(p)); vC = vec4(l * uCol, fade * cover * 0.8); }
  else if (uA.w < 2.5) { hw *= 5.0; w = p + (R * position.x + U * position.y) * hw; float f = 0.6 + 0.4 * sin(uFxT * 11.0 * v + sd * 90.0); vC = vec4(hot(1250.0 + 420.0 * r(i, 11u)) * 30.0 * glare() * f * cover * fade, fade * cover); }
  else { hw *= 5.0; w = p + (R * position.x + U * position.y) * hw; float u = fract(uFxT * (0.16 + 0.1 * sd) + sd * 9.0), f = smoothstep(0.0, 0.08, u) * smoothstep(0.34, 0.12, u); vC = vec4(uCol * 7.0 * glare() * f * cover * fade, fade * cover * f); }
  vec4 cp = uProjJ * (uView * vec4(w, 1.0)); vec4 fo = fogAt(cp.xy / cp.w * 0.5 + 0.5, z); vC.rgb = vC.rgb * fo.a + (uA.w < 1.5 ? fo.rgb : vec3(0.0)); gl_Position = cp;
}`;
const FS = /* glsl */`
in vec2 vUv; flat in vec4 vC; flat in vec2 vS;
void main() { float a; if (vS.x < 0.5) { float r = dot(vUv, vUv) * 1.96; a = exp(-r * 1.8) * vC.a; if (a < 0.003) discard; outColor = vec4(vC.rgb * a, a); return; }
  if (vS.x > 1.5) { float r = length(vUv) * 5.0, g = exp(-r * r * 1.6), k = max(1.0 - r / 5.0, 0.0); outColor = vec4(vC.rgb * (g + 0.035 * k * k / (0.3 + r * r * 0.35)), g * vC.a * 0.6); return; }
  float k = floor(vS.y), y = vUv.y, x = abs(vUv.x), wd; if (k < 0.5) wd = pow(max(1.0 - y * y, 0.0), 0.7) * (1.0 - 0.35 * y); else if (k < 1.5) wd = sqrt(max(1.0 - y * y, 0.0)) * (0.75 + 0.3 * y); else { float s = fract(vS.y) * 30.0, an = atan(vUv.x, vUv.y); y = length(vUv) / (0.62 + 0.2 * sin(an * 3.0 + s * 3.0) + 0.16 * sin(an * 7.0 + s * 7.0)); wd = 2.0; x = y > 1.0 ? 3.0 : 0.0; }
  a = smoothstep(0.0, 0.14, wd - x) * vC.a; if (a < 0.02) discard; outColor = vec4(vC.rgb * (k < 0.5 ? 0.8 + 0.35 * smoothstep(0.0, 0.1, x) : 1.0) * a, a); }`;

export class Ambient {
  constructor(G, q = 1) { this.G = G; this.q = q; this.k = {}; this.want = {}; this.rate = 1; this.L = {}; for (const id in KIND) { this.k[id] = 0; this.want[id] = 0; } }
  build(root) { this.root = root; for (const [id, k] of Object.entries(KIND)) { const m = fxMaterial({ name: 'fx-air-' + id, vert: VS, frag: FS, uniforms: { uA: { value: new THREE.Vector4(k.box, k.size, k.sp, k.mode) }, uB: { value: new THREE.Vector4(k.amp, k.f, k.shape || 0, 1) }, uCol: { value: new THREE.Vector3(...k.c) }, uDrift: { value: new THREE.Vector3() } } }), o = fxMesh(spriteGeometry(4), m, 55); o.visible = false; root.add(o); this.L[id] = o; } }
  set(o, sec = 0) { const w = typeof o === 'string' ? MOOD[o] || this.guess(o) : o; if (!w) return; for (const id in KIND) this.want[id] = w[id] || 0; this.rate = sec > 0 ? 1 / sec : 1e9; }
  guess(n) { const k = Object.keys(MOOD).find((m) => m.split('_')[0] === n.split('_')[0]); return k ? MOOD[k] : { motes: 0.4 }; }
  update(dt, wind) { for (const id in KIND) { const k = KIND[id], o = this.L[id]; this.k[id] += Math.max(-dt * this.rate, Math.min(dt * this.rate, this.want[id] - this.k[id])); const v = this.k[id], n = Math.round(k.n * this.q * Math.sqrt(Math.max(0, v))); if (!o) continue; o.visible = n > 0; if (!n) continue; o.geometry.instanceCount = n; const d = o.material.uniforms.uDrift.value, b = k.box * 2000; d.x = (d.x + wind.x * k.wind * dt) % b; d.y = (d.y - k.fall * dt + wind.y * k.wind * dt) % b; d.z = (d.z + wind.z * k.wind * dt) % b; o.material.uniforms.uB.value.w = Math.min(1, v * 1.6); } }
}
