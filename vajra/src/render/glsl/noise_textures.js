// Two small tiling textures drawn on the GPU at boot (and again after a context loss).
// noise: r = 5-octave fbm, g = ridged fbm, b = cellular, a = fine grain.   detail: rg = tangent normal of a chiselled/grainy height, b = height, a = pitting mask.
import * as THREE from 'three';
import { fsMaterial } from '../fullscreen.js';
const H = /* glsl */`
float h2(vec2 p, float per) { p = mod(p, per); vec3 q = fract(vec3(p.xyx) * 0.1031 + 0.137 * per / 64.0); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
vec2 h22(vec2 p, float per) { p = mod(p, per); vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973)); q += dot(q, q.yzx + 33.33); return fract((q.xx + q.yz) * q.zy); }
float gn(vec2 p, float per) { vec2 i = floor(p), f = fract(p), u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  #define GG(o) dot(h22(i + o, per) * 2.0 - 1.0, f - o)
  return mix(mix(GG(vec2(0)), GG(vec2(1, 0)), u.x), mix(GG(vec2(0, 1)), GG(vec2(1, 1)), u.x), u.y); }
float fb(vec2 uv, float per, int n) { float a = 0.5, s = 0.0; for (int i = 0; i < n; i++) { s += a * gn(uv * per + float(i) * 7.0, per); per *= 2.0; a *= 0.5; } return s; }
float rd(vec2 uv, float per, int n) { float a = 0.5, s = 0.0; for (int i = 0; i < n; i++) { s += a * (1.0 - abs(gn(uv * per, per)) * 2.2); per *= 2.0; a *= 0.5; } return s; }
float wl(vec2 uv, float per) { vec2 p = uv * per, i = floor(p), f = fract(p); float d = 9.0; for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 g = vec2(x, y), r = g + h22(i + g, per) - f; d = min(d, dot(r, r)); } return sqrt(d); }
`;
export function makeNoiseTextures(fs) {
  const mk = (name) => { const rt = new THREE.WebGLRenderTarget(512, 512, { depthBuffer: false, type: THREE.UnsignedByteType, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: true, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, anisotropy: 4 }); rt.texture.name = name; return rt; };
  const noise = mk('noise'), detail = mk('detail');
  const mN = fsMaterial({ name: 'gen-noise', frag: H + `void main() { fragColor = vec4(saturate(fb(vUv, 4.0, 6) * 0.95 + 0.5), saturate(rd(vUv, 4.0, 6) * 0.9 - 0.12), saturate(wl(vUv, 12.0)), saturate(gn(vUv * 170.0, 170.0) * 0.9 + gn(vUv * 90.0, 90.0) * 0.5 + 0.5)); }` });
  const mD = fsMaterial({ name: 'gen-detail', frag: H + `
float ht(vec2 uv) { float pits = smoothstep(0.42, 0.1, wl(uv + 0.01 * fb(uv, 16.0, 2), 34.0)); return fb(uv, 20.0, 5) * 0.9 + 0.22 * rd(uv, 9.0, 4) - pits * 0.34 + 0.12 * gn(uv * 210.0, 210.0); }
void main() { float e = 1.0 / 512.0, h = ht(vUv), x = ht(vUv + vec2(e, 0)) - ht(vUv - vec2(e, 0)), y = ht(vUv + vec2(0, e)) - ht(vUv - vec2(0, e));
  vec3 n = normalize(vec3(-x * 5.0, -y * 5.0, 1.0)); fragColor = vec4(n.xy * 0.5 + 0.5, saturate(h * 0.6 + 0.5), smoothstep(0.42, 0.1, wl(vUv + 0.01 * fb(vUv, 16.0, 2), 34.0))); }` });
  const draw = () => { fs.draw(mN, noise); fs.draw(mD, detail); };
  draw();
  return { noise, detail, draw };
}
