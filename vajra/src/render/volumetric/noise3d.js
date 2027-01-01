// The two-channel tiling 3D noise that the air is made of. Drawn on the CPU once (about 30 ms) so that it survives a lost context without anyone's help.
import * as THREE from 'three';
const N = 48;
/** One octave of periodic gradient noise added to `out`. */
function octave(out, per, amp, seed) {
  const P = per, G = new Float32Array(P * P * P * 3); let s = seed >>> 0; const R = () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  for (let i = 0; i < G.length; i += 3) { const z = R() * 2 - 1, a = R() * 6.28318, r = Math.sqrt(1 - z * z); G[i] = r * Math.cos(a); G[i + 1] = r * Math.sin(a); G[i + 2] = z; }
  const I0 = new Int32Array(N), I1 = new Int32Array(N), F = new Float32Array(N), U = new Float32Array(N); for (let i = 0; i < N; i++) { const p = (i + 0.5) / N * P, k = Math.floor(p), f = p - k; I0[i] = k % P; I1[i] = (k + 1) % P; F[i] = f; U[i] = f * f * f * (f * (f * 6 - 15) + 10); }
  const g = (x, y, z, a, b, c) => { const i = (z * P + y) * P * 3 + x * 3; return G[i] * a + G[i + 1] * b + G[i + 2] * c; };
  for (let z = 0, o = 0; z < N; z++) for (let y = 0; y < N; y++) { const z0 = I0[z], z1 = I1[z], y0 = I0[y], y1 = I1[y], fz = F[z], fy = F[y], uz = U[z], uy = U[y];
    for (let x = 0; x < N; x++, o++) { const x0 = I0[x], x1 = I1[x], f = F[x], u = U[x];
      const a = g(x0, y0, z0, f, fy, fz), b = g(x1, y0, z0, f - 1, fy, fz), c = g(x0, y1, z0, f, fy - 1, fz), d = g(x1, y1, z0, f - 1, fy - 1, fz), e = g(x0, y0, z1, f, fy, fz - 1), h = g(x1, y0, z1, f - 1, fy, fz - 1), i = g(x0, y1, z1, f, fy - 1, fz - 1), j = g(x1, y1, z1, f - 1, fy - 1, fz - 1);
      const p = a + (b - a) * u, q = c + (d - c) * u, r = e + (h - e) * u, t = i + (j - i) * u, v = p + (q - p) * uy, w = r + (t - r) * uy; out[o] += amp * (v + (w - v) * uz); } }
}
/** Gaussian-ish values to a uniform 0..1 distribution. */
function equalise(a) { let m = 0, s = 0; for (const v of a) m += v; m /= a.length; for (const v of a) s += (v - m) ** 2; s = Math.sqrt(s / a.length) || 1; const o = new Uint8Array(a.length); for (let i = 0; i < a.length; i++) { const x = (a[i] - m) / s, e = 1 / (1 + Math.exp(-1.702 * x)); o[i] = Math.max(0, Math.min(255, Math.round(e * 255))); } return o; }
export function makeNoise3D() {
  const A = new Float32Array(N ** 3), B = new Float32Array(N ** 3); octave(A, 4, 1, 11); octave(A, 8, 0.55, 23); octave(A, 16, 0.24, 37);
  octave(B, 4, 0.8, 91); octave(B, 8, 0.75, 53); octave(B, 16, 0.42, 71);
  const a = equalise(A), b = equalise(B), d = new Uint8Array(N ** 3 * 2); for (let i = 0; i < a.length; i++) { d[i * 2] = a[i]; d[i * 2 + 1] = b[i]; }
  const t = new THREE.Data3DTexture(d, N, N, N); t.format = THREE.RGFormat; t.type = THREE.UnsignedByteType; t.minFilter = t.magFilter = THREE.LinearFilter; t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping; t.unpackAlignment = 1; t.needsUpdate = true; t.name = 'air-noise'; return t;
}
