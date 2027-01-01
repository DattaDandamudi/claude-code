// One atmosphere, one set of clouds, one star field for the sky pass, the clouds pass and the environment map, whichever is asked first.
import * as THREE from 'three';
import Atmosphere from './atmosphere.js';
import Cloudscape from './cloudscape.js';
import CloudNoise from './noise.js';

export function sharedSky(p, G) {
  if (p.__sky) return p.__sky; const want = () => (p.q.cloudSteps >= 48 ? 128 : p.q.cloudSteps >= 32 ? 96 : 64), n = want(), atmo = new Atmosphere(p), noise = new CloudNoise(p, n), scape = new Cloudscape(p, G, atmo);
  const K = p.__sky = { atmo, noise, scape, sky: null, clouds: null, frame: -1,
    /** Bring tables, noise and cloud state up to this frame. Safe to call from every user. */
    tick(ctx) { if (!noise.ready) { noise.step(G.harness || !p.frame ? 1e9 : 12); if (noise.ready) p.env.invalidate(); } atmo.update(ctx); if (K.frame !== p.frame) { const dt = K.frame < 0 || G.paused ? 0 : Math.max(0, G.time.t - K.time); K.frame = p.frame; K.time = G.time.t; scape.update(Math.min(dt, 0.25), noise); const U = atmo.U.uAir.value; U.x = scape.c.far * 0.001; U.y = scape.c.dim; } },
    resizeNoise() { const s = want(); if (s === noise.size) return; noise.dispose(); noise.make(s); noise.redo(); },
    bow() { return (K._bow ||= rainbow()); } };
  return K;
}

/** Brightness and colour of sunlit rain by angle from the antisolar point, 0..60 degrees: geometric optics of a water drop, first and second bow, blurred by the sun's half degree. */
export function rainbow() {
  const N = 1024, X = new Float32Array(N * 3), rad = 180 / Math.PI, ga = (l, m, a, b) => Math.exp(-0.5 * ((l - m) / (l < m ? a : b)) ** 2);
  for (let l = 396; l <= 700; l += 4) {
    const n = 1.3245 + 3045 / (l * l), x = 1.056 * ga(l, 599.8, 37.9, 31) + 0.362 * ga(l, 442, 16, 26.7) - 0.065 * ga(l, 501.1, 20.4, 26.2), y = 0.821 * ga(l, 568.8, 46.9, 40.5) + 0.286 * ga(l, 530.9, 16.3, 31.1), z = 1.217 * ga(l, 437, 11.8, 36) + 0.681 * ga(l, 459, 26, 13.8);
    for (let k = 0; k < 2600; k++) { const b = (k + 0.5) / 2600, i = Math.asin(b), r = Math.asin(b / n), rs = (Math.sin(i - r) / Math.sin(i + r)) ** 2, rp = (Math.tan(i - r) / Math.tan(i + r)) ** 2, R = (rs + rp) / 2, a1 = (4 * r - 2 * i) * rad, a2 = Math.abs(6 * r - 2 * i - Math.PI) * rad;
      const put = (a, w) => { const t = a / 60 * N | 0; if (t >= 0 && t < N) { w *= b / Math.max(0.02, Math.sin(a / rad)); X[t * 3] += x * w; X[t * 3 + 1] += y * w; X[t * 3 + 2] += z * w; } }; put(a1, (1 - R) ** 2 * R); put(a2, (1 - R) ** 2 * R * R); }
  }
  const out = new Float32Array(N * 4), H = Math.round(0.33 / 60 * N); let peak = 0;
  for (let t = 0; t < N; t++) { const s = [0, 0, 0]; let w = 0; for (let j = -H; j <= H; j++) { const q = Math.min(N - 1, Math.max(0, t + j)), k = Math.sqrt(1 - (j / (H + 1)) ** 2); w += k; for (let c = 0; c < 3; c++) s[c] += X[q * 3 + c] * k; }
    const [x, y, z] = s.map((v) => v / w); out[t * 4] = 3.2406 * x - 1.5372 * y - 0.4986 * z; out[t * 4 + 1] = -0.9689 * x + 1.8758 * y + 0.0415 * z; out[t * 4 + 2] = 0.0557 * x - 0.2040 * y + 1.0570 * z; if (t > 0.5 * N) peak = Math.max(peak, y); }
  for (let t = 0; t < N; t++) { const f = Math.min(1, t / N / 0.55), k = t / N * 60; for (let c = 0; c < 3; c++) out[t * 4 + c] = Math.max(0, out[t * 4 + c]) / peak * (k < 38 ? 0.25 + 0.75 * f * f : 1); out[t * 4 + 3] = 1; }
  const half = new Uint16Array(out.length); for (let i = 0; i < out.length; i++) half[i] = THREE.DataUtils.toHalfFloat(out[i]); const tex = new THREE.DataTexture(half, N, 1, THREE.RGBAFormat, THREE.HalfFloatType); tex.minFilter = tex.magFilter = THREE.LinearFilter; tex.needsUpdate = true; tex.name = 'rainbow'; return tex;
}
