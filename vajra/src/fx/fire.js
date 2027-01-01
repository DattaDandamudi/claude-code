// Standing flames: simulated flame sheets on upright cards that turn to the camera, several deep per fire so that it has thickness and parallax. G.fx.fires
//
//   add({at: Vector3|()=>Vector3|Object3D, height, radius, cards, heat, color, lean, diya}) -> handle { set({height, heat, k}), stop(fadeSeconds), pos }
//     height: metres to the mean tip. heat 1 = wood fire. color: gain over the black-body ramp (mythic fires only). diya: one small teardrop of an oil wick, computed instead of looked up.
// Colour comes from the heat of the gas (soot at 1400 to 2100 K), radiance from flameGain(): as bright as the film curve can take without bleaching it.
// Cost: a card pixel reads 4 textures and the depth, additive, full resolution. 96 cards at most.
import * as THREE from 'three';
import { fxMaterial, fxMesh, spriteGeometry, interleaved, upload, FLIP } from './library/glsl.js';

const MAX = 96, ST = 16, UP = new THREE.Vector3(0, 1, 0), _v = new THREE.Vector3();
const VS = /* glsl */`
in vec3 position; in vec4 iP, iS, iC, iL; out vec2 vUv; flat out vec4 vC, vS; out vec3 vW; out float vFog;
void main() {
  vec3 o = iP.xyz, V = uCamPos - o; vec3 R = normalize(vec3(V.z, 0.0, -V.x) + 1e-4); float h = position.y * 0.5 + 0.5; vec3 N = normalize(vec3(V.x, 0.0, V.z) + 1e-4), T = normalize(mix(vec3(0.0, 1.0, 0.0), cross(normalize(V), R), 0.45 * abs(normalize(V).y)));
  vec3 w = o + R * (position.x * iS.x * sign(iP.w)) + T * (h * iS.y - iS.y * 0.045) + iL.xyz * (h * h * iS.y) + N * iL.w; vec2 uv = vec2(position.x, -position.y) * 0.5 + 0.5; vUv = uv; vW = w; vC = iC; vS = vec4(iS.zw, abs(iP.w), iS.y);
  vec4 cp = uProjJ * (uView * vec4(w, 1.0)); gl_Position = cp; vFog = fogAt(cp.xy / max(cp.w, 0.05) * 0.5 + 0.5, max(cp.w, 0.1)).a;
}`;
const FS = /* glsl */`
in vec2 vUv; flat in vec4 vC, vS; in vec3 vW; in float vFog;
void main() {
  float e; vec3 blue = vec3(0.0); float z = textureLod(tLinDepth, gl_FragCoord.xy * uRes.zw, 0.0).r, soft = clamp((z - 1.0 / gl_FragCoord.w) / max(vS.w * 0.12, 0.01) + 0.15, 0.0, 1.0);
  if (vS.y < -0.5) { // oil wick: a teardrop, dark at the root, blue where the vapour first burns
    float y = 1.0 - vUv.y, t = uFxT * 5.0 + vS.z * 40.0, sway = (sin(t) * 0.5 + sin(t * 1.9 + 1.0) * 0.3 + sin(t * 3.7) * 0.2) * 0.05 * y * y, x = (vUv.x - 0.5 - sway) * 2.0, s = clamp((y - 0.06) / (0.80 + 0.05 * sin(t * 1.3)), 0.0, 1.0), wd = 0.46 * pow(s, 0.45) * pow(1.0 - s, 0.72) * 1.9; float d = abs(x) / max(wd, 1e-3);
    e = smoothstep(1.0, 0.35, d) * smoothstep(0.0, 0.16, s); e *= 0.55 + 0.45 * smoothstep(0.02, 0.4, s); blue = vec3(0.05, 0.16, 0.9) * smoothstep(1.25, 0.9, d) * smoothstep(0.35, 0.0, s) * step(0.001, s) * 0.10;
  } else { vec2 a, b; float k; bookUv(vUv, vS.y, 3.0, a, b, k); e = mix(texture(tBookB, a).a, texture(tBookB, b).a, k); float y = 1.0 - vUv.y, x = abs(vUv.x * 2.0 - 1.0); e *= smoothstep(0.02, 0.2, y) * mix(smoothstep(0.62, 0.12, x), 1.0, smoothstep(0.02, 0.34, y)); blue = vec3(0.04, 0.12, 0.7) * smoothstep(0.02, 0.2, e) * smoothstep(0.22, 0.04, y) * 0.05; }
  if (e < 0.004) discard; float k2 = vC.a * soft * vFog; float q = vS.y < -0.5 ? e : e * (0.30 + 0.70 * e) * mix(1.0, 0.72, smoothstep(0.35, 1.0, 1.0 - vUv.y)); vec3 c = (flameRamp(q * vS.x) * vC.rgb + blue) * k2 * flameGain(); outColor = vec4(c * (vS.y < -0.5 ? 1.7 : 1.0), min(1.0, e * 1.7) * k2 * 0.78);
}`;

export default class Fires {
  constructor(G, max = MAX) { this.G = G; this.max = Math.min(MAX, max); this.list = []; this.data = new Float32Array(MAX * ST); this.g = spriteGeometry(4); this.ib = interleaved(this.g, this.data, ST, [['iP', 4], ['iS', 4], ['iC', 4], ['iL', 4]]); this.s = 11; this.ord = []; }
  build(root) { const g = this.g, p = []; for (let r = 0; r <= 4; r++) p.push(-1, r / 2 - 1, 0, 1, r / 2 - 1, 0); const ix = []; for (let r = 0; r < 4; r++) ix.push(r * 2, r * 2 + 1, r * 2 + 3, r * 2, r * 2 + 3, r * 2 + 2); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(ix); this.mesh = fxMesh(g, fxMaterial({ name: 'fx-fire', vert: VS, frag: FS, libF: FLIP }), 46); this.mesh.visible = false; root.add(this.mesh); }
  r() { return (this.s = (this.s * 16807) % 2147483647) / 2147483647; }
  add(o = {}) {
    const H = o.height ?? 0.6, R = o.radius ?? H * 0.3, n = o.diya ? 1 : Math.max(1, Math.min(7, o.cards ?? (R > 0.5 ? 7 : R > 0.2 ? 5 : 3))), f = { at: o.at, pos: new THREE.Vector3(), H, R, n, heat: o.heat ?? 1, c: o.color || null, diya: !!o.diya, k: 0, want: 1, rate: 4, t: this.r() * 60, dead: false, lean: new THREE.Vector3(), rel: new Float32Array(n * 6), y: o.y ?? 0, still: o.still || 0 };
    for (let i = 0; i < n; i++) { const a = i * 2.399 + this.r(), q = i === 0 ? 0 : R * Math.sqrt((i + 0.2) / n) * 0.75, j = i * 6; f.rel[j] = Math.cos(a) * q; f.rel[j + 1] = Math.sin(a) * q; f.rel[j + 2] = (i === 0 ? 1 : 0.62 + 0.33 * this.r()) * (1 - 0.25 * q / Math.max(R, 0.01)); f.rel[j + 3] = this.r() * 64; f.rel[j + 4] = this.r() > 0.5 ? 1 : -1; f.rel[j + 5] = 0.85 + 0.3 * this.r(); }
    f.set = (q) => { if (q.height !== undefined) f.H = q.height; if (q.heat !== undefined) f.heat = q.heat; if (q.radius !== undefined) f.R = q.radius; if (q.k !== undefined) f.want = q.k; if (q.at) f.at = q.at; return f; }; f.stop = (s = 0.5) => { f.want = 0; f.dead = true; f.rate = 1 / Math.max(s, 0.02); }; this.list.push(f); return f;
  }
  update(dt, wind) {
    for (let i = this.list.length - 1; i >= 0; i--) { const f = this.list[i]; f.t += dt; f.k += Math.max(-dt * f.rate, Math.min(dt * f.rate, f.want - f.k)); if (f.dead && f.k <= 0) { this.list.splice(i, 1); continue; } const g = 0.10 * (1 - f.still) / Math.max(0.25, Math.sqrt(f.H)), a = 1 - Math.exp(-dt * 3); _v.copy(wind).multiplyScalar(g); if (_v.length() > 0.75) _v.setLength(0.75); f.lean.lerp(_v, a); }
  }
  /** Just before drawing: nearest fires first, they get the cards. */
  fill(cam) {
    const e = cam.matrixWorld.elements, L = this.ord; L.length = 0; for (const f of this.list) { const p = typeof f.at === 'function' ? f.at() : f.at?.isObject3D ? f.at.getWorldPosition(_v) : f.at; if (p) f.pos.copy(p); f.d = Math.hypot(f.pos.x - e[12], f.pos.y - e[13], f.pos.z - e[14]); if (f.k > 0.01 && f.d < 90 + f.H * 40) L.push(f); } L.sort(this._c ||= (a, b) => a.d - b.d); const d = this.data; let n = 0;
    for (const f of L) { const far = f.d / Math.max(f.H, 0.1), m = far > 60 ? Math.min(2, f.n) : far > 25 ? Math.min(3, f.n) : f.n, big = f.n / m; for (let i = 0; i < m && n < this.max; i++) { const j = i * 6, q = n++ * ST, r = f.rel, H = f.H * r[j + 2] * 1.35 * (0.35 + 0.65 * f.k), sway = 0.05 * Math.sin(f.t * 1.7 + i * 2); d[q] = f.pos.x + r[j]; d[q + 1] = f.pos.y + f.y; d[q + 2] = f.pos.z + r[j + 1]; d[q + 3] = r[j + 4] * (0.05 + r[j + 3] / 70); d[q + 4] = f.diya ? H * 0.42 : Math.max(H * 0.5, f.R * 1.15) * r[j + 5]; d[q + 5] = H; d[q + 6] = f.heat; d[q + 7] = f.diya ? -1 : (r[j + 3] + f.t * 30 * r[j + 5] / Math.max(0.55, Math.sqrt(f.H))) % 64; const c = f.c; d[q + 8] = c ? c[0] : 1; d[q + 9] = c ? c[1] : 1; d[q + 10] = c ? c[2] : 1; d[q + 11] = f.k * (f.diya ? 1 : Math.min(1, 0.85 * big / Math.sqrt(Math.max(1, m * 0.6)))); d[q + 12] = f.lean.x + sway * 0.5; d[q + 13] = 0; d[q + 14] = f.lean.z + sway * 0.4; d[q + 15] = 0; } }
    this.g.instanceCount = n; this.mesh.visible = n > 0; if (n) upload(this.ib, n);
  }
  clear() { this.list.length = 0; }
}
