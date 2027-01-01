// Dust on the lens: drawn once on the GPU, no download. Mostly nothing; a few hundred specks far out of focus (soft discs with a slightly brighter rim), some fibres, one faint wipe mark.
// It is only ever seen when a strong light fills that part of the lens. R8, 768 x 432.
import * as THREE from 'three';
import { fsMaterial } from '../fullscreen.js';
const FRAG = /* glsl */`
float disc(vec2 p, float r, float soft) { float d = length(p) / r; return (1.0 - smoothstep(1.0 - soft, 1.0 + soft * 0.4, d)) * (0.72 + 0.28 * smoothstep(0.45, 0.95, d)); }
float layer(vec2 p, float n, float keep, float rmin, float rmax, float seed) { // one chance of a speck per cell, neighbours included
  vec2 g = p * n, c = floor(g); float o = 0.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 i = c + vec2(x, y), h = hash22(i + seed), k = hash22(i * 1.7 + seed + 31.0); if (k.x > keep) continue; vec2 q = g - i - h; float a = k.y * 6.283; q = mat2(cos(a), -sin(a), sin(a), cos(a)) * q; q.x *= 1.0 + 0.5 * h.y; q += 0.12 * (vec2(vnoise(q * 3.0 + h * 9.0), vnoise(q * 3.0 + h * 9.0 + 4.0)) - 0.5) * rmax; o += disc(q, mix(rmin, rmax, h.x * h.x), 0.22) * mix(0.25, 1.0, k.x / keep); }
  return o; }
float fibre(vec2 p, vec2 a, vec2 b, float bend, float w) { vec2 d = b - a; float l = length(d); d /= l; vec2 q = p - a; float t = clamp(dot(q, d) / l, 0.0, 1.0), e = dot(q, vec2(-d.y, d.x)) - bend * sin(t * 3.14159) - bend * 0.35 * sin(t * 9.0); float s = max(abs(e), abs(dot(q, d) - t * l)); return smoothstep(w, w * 0.25, s) * smoothstep(0.0, 0.1, t) * smoothstep(1.0, 0.85, t); }
void main() {
  vec2 p = vec2(vUv.x * 16.0 / 9.0, vUv.y); float o = 0.0;
  o += 0.55 * layer(p, 5.0, 0.55, 0.05, 0.30, 3.0); o += 0.50 * layer(p + 3.1, 11.0, 0.5, 0.05, 0.28, 17.0); o += 0.55 * layer(p + 7.7, 26.0, 0.42, 0.06, 0.26, 41.0); o += 0.35 * layer(p + 1.3, 64.0, 0.4, 0.08, 0.3, 77.0);
  for (int i = 0; i < 6; i++) { vec2 h = hash22(vec2(float(i) * 3.7, 9.1)), k = hash22(vec2(float(i) * 5.3, 2.4)); vec2 a = h * vec2(16.0 / 9.0, 1.0); float r = k.x * 6.283; o += 0.35 * fibre(p, a, a + vec2(cos(r), sin(r)) * mix(0.03, 0.09, k.y), (k.y - 0.4) * 0.05, 0.0022); }
  float w = fbm(vec2(dot(p, vec2(0.83, 0.55)) * 2.2, dot(p, vec2(-0.55, 0.83)) * 34.0)) * fbm(p * 2.3 + 5.0); o += 0.28 * smoothstep(0.22, 0.42, w); // a cloth went over it once
  o *= 0.55 + 0.75 * smoothstep(0.15, 0.75, length(vUv - 0.5) * 1.3); fragColor = vec4(saturate(o));
}`;
export function dustTexture(p) {
  const rt = new THREE.WebGLRenderTarget(768, 432, { type: THREE.UnsignedByteType, format: THREE.RedFormat, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter }), mat = fsMaterial({ name: 'lens-dust', frag: FRAG }); rt.texture.name = 'lens-dust';
  return { texture: rt.texture, ready: false, draw() { p.fsq.draw(mat, rt, null); this.ready = true; }, dispose() { rt.dispose(); mat.dispose(); } };
}
