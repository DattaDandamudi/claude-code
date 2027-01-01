// The one wind. Everything that leans, flutters or drifts reads the same air.
//
//   G.weather.windAt(pos, out?) -> Vector3 m/s        mean wind, the gust that is passing over that very spot, local blasts (Vayavya), and a little turbulence
//   G.weather.gustAt(pos)       -> 0..1               how hard it is gusting there
//   uWind, uGust (frame block)                        mean wind and gust at the camera, for vegetation, cloth, fog, clouds (written by weather.js into env.state.wind / gust)
//   WIND_FIELD (GLSL) + field.uniforms                the same field for shaders:  vec3 windField(vec3 p)   float gustField(vec2 xz)      needs nothing else
//
// Gusts are a pattern that travels: fronts some 40 m apart, broken up by eddies of 17 m, carried downwind a little faster than the mean wind. You see one coming across the plain in the grass before it reaches you.
// Sums of nested sines rather than a texture, so that the script and the shaders agree to the last digit and nobody needs a texture slot. Cost: 9 sines per call.
import * as THREE from 'three';

const NB = 4; // local blasts at once
export const WIND_FIELD = /* glsl */`
#ifndef VJ_WIND_FIELD
#define VJ_WIND_FIELD
uniform highp vec4 uWfA; // how far the pattern has travelled x z, slow time, gustiness 0..1
uniform highp vec4 uWfB; // mean wind x y z, its speed
uniform highp vec4 uWfG[${NB * 2}]; // blasts: origin xyz, reach | direction xz, strength m/s, width
vec2 gustParts(vec2 p) {
  vec2 q = p - uWfA.xy; float t = uWfA.z;
  float a = sin(q.x * 0.131 + 1.7 * sin(q.y * 0.083 + 0.4)) * sin(q.y * 0.117 + 1.3 * sin(q.x * 0.071 + 2.1));
  float b = sin(q.x * 0.41 + 1.1 * sin(q.y * 0.29 + t) + 1.0) * sin(q.y * 0.37 + 1.2 * sin(q.x * 0.23 - t * 0.8));
  return vec2(a, b);
}
/** 0 a lull, 1 the front of a gust. */
float gustField(vec2 p) { vec2 g = gustParts(p); float x = clamp(0.47 + 0.58 * g.x + 0.17 * g.y, 0.0, 1.0); return x * x * (3.0 - 2.0 * x); }
vec3 windField(vec3 p) {
  vec2 g = gustParts(p.xz); float x = clamp(0.47 + 0.58 * g.x + 0.17 * g.y, 0.0, 1.0); x = x * x * (3.0 - 2.0 * x);
  float k = mix(1.0, 0.42 + 1.35 * x, uWfA.w), a = uWfA.w * (0.22 * g.y + 0.10 * g.x), c = cos(a), s = sin(a);
  vec3 w = vec3(uWfB.x * c - uWfB.z * s, uWfB.y + 0.05 * uWfB.w * g.y * uWfA.w, uWfB.x * s + uWfB.z * c) * vec3(k, 1.0, k);
  for (int i = 0; i < ${NB}; i++) { vec4 o = uWfG[i * 2], d = uWfG[i * 2 + 1]; if (d.z == 0.0) continue; vec3 r = p - o.xyz; float f = dot(r.xz, d.xy), e = length(r.xz - d.xy * f); w.xz += d.xy * (d.z * exp(-f * f / (d.w * d.w)) * clamp(1.6 - 1.6 * e / o.w, 0.0, 1.0)); }
  return w;
}
#endif
`;

const S = Math.sin, _w = new THREE.Vector3();
export default class WindField {
  constructor(rng) {
    this.rng = rng || Math.random; const V4 = () => new THREE.Vector4();
    this.uniforms = { uWfA: { value: V4() }, uWfB: { value: V4() }, uWfG: { value: Array.from({ length: NB * 2 }, V4) } };
    this.x = 0; this.z = 0; this.t = 0;                                       // travel of the pattern, slow clock
    this.base = new THREE.Vector3(1.2, 0, -0.5); this.gusty = 0.2;            // what the mood wants
    this.mul = 1; this.add = new THREE.Vector3(); this.addG = 0;              // what the weather adds: hush before the rain, dust storm
    this.mean = new THREE.Vector3().copy(this.base); this.G = 0.2; this.speed = 1.3; this.blasts = Array.from({ length: NB }, () => ({ k: 0, t: 1, d: 1, o: new THREE.Vector3(), x: 0, z: 0, s: 0, v: 0, r: 8, w: 3 }));
  }
  /** One blast of wind: a front that leaves `pos` along `dir`. strength 1 = a gale that lifts leaves and grit. */
  gust({ pos, dir, strength = 1, dur = 1.2, radius = 9, speed = 13 } = {}) {
    let b = this.blasts[0]; for (const q of this.blasts) if (q.t / q.d > b.t / b.d) b = q; b.t = 0; b.d = Math.max(0.2, dur); if (pos) b.o.set(pos.x ?? pos[0], pos.y ?? pos[1], pos.z ?? pos[2]); let x = dir ? dir.x ?? dir[0] : this.mean.x, z = dir ? dir.z ?? dir[2] : this.mean.z; const l = Math.hypot(x, z) || 1;
    b.x = x / l; b.z = z / l; b.s = 11 * strength; b.v = speed; b.r = radius; b.w = 2.5 + speed * 0.12; return b;
  }
  update(dt) {
    this.t += dt * 0.31; const e = 1 - Math.exp(-dt * 1.4), turn = 0.05 * S(this.t * 0.17) + 0.03 * S(this.t * 0.41 + 2), c = Math.cos(turn), s = S(turn), m = this.mean;
    _w.copy(this.base).multiplyScalar(this.mul).add(this.add); const x = _w.x * c - _w.z * s, z = _w.x * s + _w.z * c; m.x += (x - m.x) * e; m.y += (_w.y - m.y) * e; m.z += (z - m.z) * e; this.G += (Math.min(1, this.gusty * (0.4 + 0.6 * this.mul) + this.addG) - this.G) * e;
    this.speed = Math.hypot(m.x, m.z); const v = 1.25 + 1.2 / Math.max(this.speed, 0.6); this.x += m.x * v * dt; this.z += m.z * v * dt; // in a light breeze the gusts still walk
    const U = this.uniforms; U.uWfA.value.set(this.x, this.z, this.t % 6283.185, this.G); U.uWfB.value.set(m.x, m.y, m.z, this.speed);
    for (let i = 0; i < NB; i++) { const b = this.blasts[i]; if (b.t < b.d) b.t += dt; const u = Math.min(1, b.t / b.d), k = u < 1 ? Math.min(1, u * 8) * (1 - u) * (1 - u * 0.3) : 0, f = b.v * b.t * (1 - 0.35 * u); b.k = b.s * k; b.at = f; U.uWfG.value[i * 2].set(b.o.x + b.x * f, b.o.y, b.o.z + b.z * f, b.r * (0.7 + 0.8 * u)); U.uWfG.value[i * 2 + 1].set(b.x, b.z, b.k, b.w * (1 + u)); }
  }
  /** Start from here at once: a cut to another place. */
  snap() { this.mean.copy(this.base).multiplyScalar(this.mul).add(this.add); this.G = Math.min(1, this.gusty + this.addG); this.speed = Math.hypot(this.mean.x, this.mean.z); }
  gustAt(px, pz) {
    const x = px - this.x, z = pz - this.z, t = this.t, a = S(x * 0.131 + 1.7 * S(z * 0.083 + 0.4)) * S(z * 0.117 + 1.3 * S(x * 0.071 + 2.1)), b = S(x * 0.41 + 1.1 * S(z * 0.29 + t) + 1) * S(z * 0.37 + 1.2 * S(x * 0.23 - t * 0.8));
    this._a = a; this._b = b; const g = Math.min(1, Math.max(0, 0.47 + 0.58 * a + 0.17 * b)); return g * g * (3 - 2 * g);
  }
  at(p, out = new THREE.Vector3()) {
    const px = p.x ?? p[0], py = p.y ?? p[1], pz = p.z ?? p[2], g = this.gustAt(px, pz), G = this.G, m = this.mean, k = 1 + (0.42 + 1.35 * g - 1) * G, a = G * (0.22 * this._b + 0.10 * this._a), c = Math.cos(a), s = S(a);
    out.set((m.x * c - m.z * s) * k, m.y + 0.05 * this.speed * this._b * G, (m.x * s + m.z * c) * k);
    for (let i = 0; i < NB; i++) { const b = this.blasts[i]; if (!b.k) continue; const o = this.uniforms.uWfG.value[i * 2], d = this.uniforms.uWfG.value[i * 2 + 1], rx = px - o.x, rz = pz - o.z, f = rx * b.x + rz * b.z, e = Math.hypot(rx - b.x * f, rz - b.z * f), q = b.k * Math.exp(-f * f / (d.w * d.w)) * Math.min(1, Math.max(0, 1.6 - 1.6 * e / o.w)); out.x += b.x * q; out.z += b.z * q; }
    void py; return out;
  }
}
