// Textures the clouds are carved from, drawn on the GPU once at load (and again after a context loss). Nothing to download.
//   base     3D, 128^3 on high (96^3 medium, 64^3 low), tiles. r: Perlin-Worley (connected billows), g b a: inverted cellular noise at rising frequency
//   detail   3D, 32^3, tiles. rgb: cellular noise, three octaves, for eating into the edges
//   weather  2D, 256^2, tiles. r: where clouds are (rank-equalised, so "cover" means cover), g: height variation, b: patches of high cloud, a: fine break-up
//   cirrus   2D, 1024^2, tiles. r: ice fibres combed along a curling wind, g: the same field smoothed (veil), b: mackerel ripples
import * as THREE from 'three';
import { fsMaterial } from '../fullscreen.js';

const LIB = /* glsl */`
uvec3 pcg3(uvec3 v) { v = v * 1664525u + 1013904223u; v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; v ^= v >> 16u; v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; return v; }
vec3 rnd3(ivec3 c, int per, uint seed) { c = ((c % per) + per) % per; return vec3(pcg3(uvec3(c) + seed * uvec3(7919u, 104729u, 1299709u)) >> 8u) / 16777216.0; }
float grad3(vec3 p, int per, uint seed) {
  ivec3 i = ivec3(floor(p)); vec3 f = fract(p), u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  #define G(o) dot(normalize(rnd3(i + o, per, seed) * 2.0 - 1.0), f - vec3(o))
  return mix(mix(mix(G(ivec3(0)), G(ivec3(1, 0, 0)), u.x), mix(G(ivec3(0, 1, 0)), G(ivec3(1, 1, 0)), u.x), u.y), mix(mix(G(ivec3(0, 0, 1)), G(ivec3(1, 0, 1)), u.x), mix(G(ivec3(0, 1, 1)), G(ivec3(1, 1, 1)), u.x), u.y), u.z);
}
/** 1 - distance to the nearest feature point, so billows are bright and round */
float cell3(vec3 p, int per, uint seed) { ivec3 i = ivec3(floor(p)); vec3 f = fract(p); float d = 1.0; for (int z = -1; z <= 1; z++) for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { ivec3 g = ivec3(x, y, z); vec3 r = vec3(g) + rnd3(i + g, per, seed) - f; d = min(d, dot(r, r)); } return 1.0 - sqrt(d); }
/** same over the 8 nearest cells with calmer jitter: a third of the cost, for octaves nobody can study */
float cell3f(vec3 p, int per, uint seed) { p -= 0.5; ivec3 i = ivec3(floor(p)); vec3 f = fract(p); float d = 1.0; for (int k = 0; k < 8; k++) { ivec3 g = ivec3(k & 1, (k >> 1) & 1, k >> 2); vec3 r = vec3(g) + (rnd3(i + g, per, seed) - 0.5) * 0.8 - f; d = min(d, dot(r, r)); } return 1.0 - sqrt(d); }
float rmp(float v, float a, float b, float c, float d) { return c + (v - a) / (b - a) * (d - c); }
`;
const LIB2 = /* glsl */`
float gn2(vec2 p, int per, uint s) { return grad3(vec3(p, 0.5), per, s); }
float fb2(vec2 uv, int per, int n, uint s) { float a = 0.5, r = 0.0; for (int i = 0; i < n; i++) { r += a * gn2(uv * float(per), per, s + uint(i)); per *= 2; a *= 0.5; } return r; }
`;

export default class CloudNoise {
  constructor(p, size) { this.p = p; this.ready = false; this.make(size); this.next = 0; }
  make(size) {
    this.size = size; const N3 = (n, name) => { const rt = new THREE.WebGL3DRenderTarget(n, n, n, { depthBuffer: false, type: THREE.UnsignedByteType, format: THREE.RGBAFormat, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false }); const t = rt.texture; t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping; t.name = name; return rt; };
    const N2 = (n, name) => { const rt = new THREE.WebGLRenderTarget(n, n, { depthBuffer: false, type: THREE.UnsignedByteType, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: true, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, anisotropy: 8 }); rt.texture.name = name; return rt; };
    this.base = N3(size, 'cloud-base'); this.detail = N3(32, 'cloud-detail'); this.weather = N2(256, 'cloud-weather'); this.cirrus = N2(1024, 'cirrus');
    this.uZ = { value: 0 };
    this.mBase = fsMaterial({ name: 'cloud-gen-base', uniforms: { uZ: this.uZ }, head: LIB, frag: /* glsl */`uniform float uZ; void main() { vec3 p = vec3(vUv, uZ);
      float pn = grad3(p * 4.0, 4, 1u) + 0.5 * grad3(p * 8.0, 8, 2u) + 0.25 * grad3(p * 16.0, 16, 3u); pn = saturate(pn * 0.62 + 0.5);
      float w1 = cell3(p * 5.0, 5, 4u), w2 = cell3(p * 10.0, 10, 5u), w3 = cell3f(p * 20.0, 20, 6u), w4 = cell3f(p * 40.0, 40, 7u);
      float f1 = w1 * 0.625 + w2 * 0.25 + w3 * 0.125, f2 = w2 * 0.625 + w3 * 0.25 + w4 * 0.125, f3 = w3 * 0.7 + w4 * 0.3;
      float pw = saturate(rmp(mix(1.0, pn, 0.55), 0.0, 1.0, saturate(f1 * 1.15 - 0.1), 1.0));
      fragColor = vec4(saturate(rmp(pw, 0.45, 1.0, 0.0, 1.0)), saturate(f1 * 1.25 - 0.18), saturate(f2 * 1.25 - 0.18), saturate(f3 * 1.25 - 0.18)); }` });
    this.mDetail = fsMaterial({ name: 'cloud-gen-detail', uniforms: { uZ: this.uZ }, head: LIB, frag: /* glsl */`uniform float uZ; void main() { vec3 p = vec3(vUv, uZ); float a = cell3(p * 4.0, 4, 11u), b = cell3(p * 8.0, 8, 12u), c = cell3f(p * 16.0, 16, 13u); fragColor = vec4(saturate(vec3(a, b, c) * 1.3 - 0.2), saturate(grad3(p * 6.0, 6, 14u) * 0.8 + 0.5)); }` });
    this.mWeather = fsMaterial({ name: 'cloud-gen-weather', head: LIB + LIB2, frag: /* glsl */`
      float rank(float x) { return 0.5 + 0.5 * tanh(x * 3.4); } // fbm is bell shaped; this spreads it evenly over 0..1
      void main() { vec2 w = vUv + 0.035 * vec2(fb2(vUv, 6, 3, 31u), fb2(vUv, 6, 3, 41u)); float a = fb2(w, 7, 5, 21u), c = 1.0 - sqrt(max(0.0, 1.0 - cell3(vec3(w * 9.0, 0.3), 9, 24u)));
      fragColor = vec4(rank(a * 1.5 + (c - 0.42) * 0.35), rank(fb2(w, 5, 4, 26u) * 1.6), rank(fb2(vUv + 0.3 * vec2(w.y - vUv.y, w.x - vUv.x), 4, 4, 28u) * 1.7), rank(fb2(vUv, 24, 4, 29u) * 1.6)); }` });
    // fall streaks: seeds of ice smeared down a gently curving wind (line integral convolution), which is how the real thing gets its hair. First the wind and the seeds, then the smearing
    this.mCi0 = fsMaterial({ name: 'cloud-gen-cirrus0', head: LIB + LIB2, frag: /* glsl */`void main() { vec2 p = vUv; float e = 0.004, a = fb2(p, 3, 2, 51u); vec2 g = vec2(fb2(p + vec2(e, 0), 3, 2, 51u) - a, fb2(p + vec2(0, e), 3, 2, 51u) - a) / e, f = normalize(vec2(1.0, 0.10) + 0.17 * vec2(g.y, -g.x));
      float s = gn2(p * 150.0, 150, 61u) + 0.7 * gn2(p * 70.0, 70, 62u), m = fb2(p, 7, 4, 66u); fragColor = vec4(f * 0.5 + 0.5, smoothstep(-0.10, 0.75, s + 0.9 * m), saturate(m * 1.1 + 0.45)); }` });
    this.mCirrus = fsMaterial({ name: 'cloud-gen-cirrus', head: LIB + LIB2, uniforms: { tSrc: { value: null } }, frag: /* glsl */`uniform sampler2D tSrc;
      void main() { vec2 p = vUv; float s = 0.0, w = 0.0; vec4 c = textureLod(tSrc, p, 0.0); const float N = 80.0; for (float i = 0.0; i < N; i += 1.0) { vec4 q = textureLod(tSrc, p, 0.0); float k = i / N, a = exp(-2.0 * k) * (1.0 - k); s += q.b * a; w += a; p -= (q.rg * 2.0 - 1.0) * (0.0013 + 0.0036 * k); }
        s /= w; float rip = 0.5 + 0.5 * sin((vUv.x + 2.0 * vUv.y) * 6.2831853 * 29.0 + 6.0 * gn2(vUv * 9.0, 9, 71u)); rip = smoothstep(0.25, 0.95, rip * (0.65 + 0.7 * gn2(vUv * 50.0, 50, 72u) + 0.35));
        fragColor = vec4(saturate((s - 0.12) * 2.2), c.a, saturate(rip * smoothstep(0.0, 0.3, fb2(vUv, 5, 3, 73u))), 1.0); }` });
  }
  /** Draw up to `layers` slices; true when everything exists. */
  step(layers = 1e9) {
    if (this.ready) return true; const fs = this.p.fsq, S = this.size; if (this.next === 0) { fs.draw(this.mWeather, this.weather); { const o = { depthBuffer: false, type: THREE.UnsignedByteType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping }, t = new THREE.WebGLRenderTarget(1024, 1024, o); fs.draw(this.mCi0, t); this.mCirrus.uniforms.tSrc.value = t.texture; fs.draw(this.mCirrus, this.cirrus); t.dispose(); } for (let z = 0; z < 32; z++) this.slice(this.mDetail, this.detail, z, 32); }
    for (let n = 0; n < layers && this.next < S; n++) this.slice(this.mBase, this.base, this.next++, S);
    if (this.next >= S) { this.ready = true; for (const m of [this.mBase, this.mDetail, this.mWeather, this.mCi0, this.mCirrus]) m.dispose(); } return this.ready;
  }
  slice(m, rt, z, n) { this.uZ.value = (z + 0.5) / n; rt.texture.generateMipmaps = z === n - 1; this.p.fsq.draw(m, { rt, face: z, level: 0 }); }
  redo() { this.ready = false; this.next = 0; }
  bytes() { return this.size ** 3 * 4 * 1.15 + 32 ** 3 * 4 * 1.15 + 256 * 256 * 4 * 1.33 + 1024 * 1024 * 4 * 1.33; }
  dispose() { this.base.dispose(); this.detail.dispose(); this.weather.dispose(); this.cirrus.dispose(); }
}
