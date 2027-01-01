// Where the ground is and where cold air collects, as a small map that travels with the camera: r = ground level (smoothed), g = level the mist settles to, b = how much of it lies here (0..1).
// Read from the terrain and the layout on the CPU, a few rows per frame, then swapped in whole.
import * as THREE from 'three';
const N = 64, CELL = 3, ROWS = 6; // 192 m square; the two outermost cells fade out
const ss = (a, b, v) => { v = (v - a) / (b - a); v = v < 0 ? 0 : v > 1 ? 1 : v; return v * v * (3 - 2 * v); };
export class GroundMap {
  constructor(G) {
    this.G = G; const mk = () => { const t = new THREE.DataTexture(new Uint16Array(N * N * 4), N, N, THREE.RGBAFormat, THREE.HalfFloatType); t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; t.name = 'fog-ground'; return t; };
    this.tex = [mk(), mk()]; this.i = 0; this.h = new Float32Array(N * N); this.t = new Float32Array(N * N); this.org = [1e9, 1e9]; this.next = null; this.row = 0; this.out = {}; this.live = false; this.stamp = 0;
    this.uniforms = { tGround: { value: this.tex[0] }, uGround: { value: new THREE.Vector4(0, 0, 1 / (N * CELL), 0) } };
    G.events.on('world:built', () => { this.stale = true; }); G.events.on('world:regrow', () => { this.stale = true; });
  }
  update(cam, cut) {
    const T = this.G.world?.terrain; if (!T?.heightAt) { this.uniforms.uGround.value.w = 0; return; }
    const cx = Math.round(cam.x / CELL) * CELL, cz = Math.round(cam.z / CELL) * CELL, off = Math.max(Math.abs(cx - this.org[0]), Math.abs(cz - this.org[1]));
    if (!this.next && (!this.live || this.stale || off > 15)) { this.next = [cx, cz]; this.row = 0; this.stale = false; }
    if (!this.next) return; if (Math.max(Math.abs(cx - this.next[0]), Math.abs(cz - this.next[1])) > 60) { this.next = [cx, cz]; this.row = 0; }
    const far = !this.live || off > 60, end = cut || far ? N : Math.min(N, this.row + ROWS), x0 = this.next[0] - N * CELL / 2, z0 = this.next[1] - N * CELL / 2;
    for (; this.row < end; this.row++) for (let x = 0; x < N; x++) this.h[this.row * N + x] = T.heightAt(x0 + (x + 0.5) * CELL, z0 + (this.row + 0.5) * CELL);
    if (this.row >= N) this.finish(T, x0, z0);
  }
  /** Separable box blur, edges clamped. */
  blur(src, r) { const o = new Float32Array(N * N), t = this.t, k = 1 / (2 * r + 1), c = (v) => (v < 0 ? 0 : v > N - 1 ? N - 1 : v);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { let s = 0; for (let i = -r; i <= r; i++) s += src[y * N + c(x + i)]; t[y * N + x] = s * k; } for (let x = 0; x < N; x++) for (let y = 0; y < N; y++) { let s = 0; for (let i = -r; i <= r; i++) s += t[c(y + i) * N + x]; o[y * N + x] = s * k; } return o; }
  finish(T, x0, z0) {
    const L = this.G.layout, B = L?.ZONES?.baori, P = L?.PATHS?.riverbed, H = this.h, wide = this.blur(H, 5), near = this.blur(H, 1), tex = this.tex[(this.i ^= 1)], d = tex.image.data, F = THREE.DataUtils.toHalfFloat;
    for (let j = 0, k = 0; j < N; j++) for (let i = 0; i < N; i++, k++) {
      const x = x0 + (i + 0.5) * CELL, z = z0 + (j + 0.5) * CELL; let g = near[k], lvl = near[k] - 0.2, b = ss(0.7, 3.5, wide[k] - near[k]) * 0.55; // natural hollows
      if (P) { let bd = 1e9, by = 0; for (let s = 0; s < P.length - 1; s++) { const p = P[s], q = P[s + 1], ax = q[0] - p[0], az = q[2] - p[2], t = Math.min(1, Math.max(0, ((x - p[0]) * ax + (z - p[2]) * az) / (ax * ax + az * az))), e = Math.hypot(x - p[0] - ax * t, z - p[2] - az * t) - (p[3] + (q[3] - p[3]) * t); if (e < bd) { bd = e; by = p[1] + (q[1] - p[1]) * t; } }
        const w = ss(9, -3, bd); if (w > b) { b = w; lvl = by - 0.15; } }
      if (B) { const e = Math.max(Math.abs(x - B.x), Math.abs(z - B.z)); if (e < B.half + CELL) { g = H[k]; lvl = B.y - B.depth; b = 1; } } // the well holds all of it
      const m = Math.min(i, j, N - 1 - i, N - 1 - j); b *= ss(0, 5, m); d[k * 4] = F(g); d[k * 4 + 1] = F(lvl); d[k * 4 + 2] = F(b); d[k * 4 + 3] = F(1);
    }
    tex.needsUpdate = true; this.uniforms.tGround.value = tex; this.uniforms.uGround.value.set(x0, z0, 1 / (N * CELL), 1); this.org = this.next; this.next = null; this.live = true;
  }
  dispose() { for (const t of this.tex) t.dispose(); }
}
export const GROUND = /* glsl */`
uniform highp sampler2D tGround; uniform vec4 uGround;
/** x: ground level, y: mist level, z: how much mist lies here. */
vec3 groundAt(vec2 xz) { return uGround.w < 0.5 ? vec3(0.0) : textureLod(tGround, (xz - uGround.xy) * uGround.z, 0.0).xyz; }
`;
