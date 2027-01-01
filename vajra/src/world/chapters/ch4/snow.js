// The last of the snow, where wind leaves it: against the gates, at the foot of the pillars and the rock, in the corners of the last flights. Banks with a body, a steep lee side and a thin edge that runs out into the ground; one mesh, one draw.
// The first warm rain takes it: melt(k) with the greening.
import * as THREE from 'three';
import { TOP, LEDGE, LEG, at } from './plan.js';

const PI = Math.PI, NU = 12, NV = 8;
export class Snow {
  constructor(K) {
    this.P = []; this.I = []; this.K = K; this.n = 0; const R = K.r, [cx, cz] = [TOP.x, TOP.z], pol = (a, r) => [cx + Math.cos(a) * r, cz + Math.sin(a) * r], out = (a) => Math.atan2(Math.cos(a), Math.sin(a)); // out: yaw whose +z points away from the middle
    // the gates: banked against both cheeks and heaped behind
    for (const a of TOP.mouths) { const y = out(a), c = Math.cos(a), s = Math.sin(a); for (const e of [-1, 1]) { const r = TOP.mouthR + 0.6 + R() * 1.6, d = 4.7 + R() * 0.5; this.bank(cx + c * r - s * d * e, cz + s * r + c * d * e, y + PI / 2 * e, 6.2 + R() * 2.5, 2.9 + R() * 0.9, 0.55 + R() * 0.5); } if (R() < 0.8) this.bank(...pol(a, TOP.mouthR + 5.6), y, 7 + R() * 2, 3.6, 0.8 + R() * 0.5); }
    // the kerb of the ring between them: long low tongues
    for (let i = 0; i < 9; i++) { const a = -PI / 2 + (i - 4) * (PI * 2 / 9) + 0.2 * R(), m = Math.min(...TOP.mouths.map((q) => Math.abs(Math.atan2(Math.sin(a - q), Math.cos(a - q))))); if (m < 0.17 || Math.abs(Math.atan2(Math.sin(a - PI / 2), Math.cos(a - PI / 2))) < 0.3) continue; this.bank(...pol(a, 34.7 + R() * 0.8), out(a), 6 + R() * 5, 2.4 + R(), 0.28 + R() * 0.22); }
    // under the pillars and the rock behind them
    for (let i = 0; i < 20; i++) { const a = R() * 2 * PI, r = 43.2 + R() * 2.6; if (Math.abs(Math.atan2(Math.sin(a - PI / 2), Math.cos(a - PI / 2))) < 0.24 || K.y(...pol(a, r)) < TOP.y - 1.6) continue; this.bank(...pol(a, r), out(a) + (R() - 0.5) * 0.7, 4 + R() * 5, 2.4 + R() * 1.8, 0.45 + R() * 0.55); }
    for (let i = 0; i < 14; i++) { const a = PI + 0.1 + i * 0.235 + R() * 0.1, r = 50 + R() * 4; if (K.y(...pol(a, r)) < TOP.y - 7) continue; this.bank(...pol(a, r), out(a) + (R() - 0.5) * 0.4, 7 + R() * 5, 4 + R() * 2.5, 0.9 + R() * 0.9); }
    // up the last three legs, beyond the side stones
    for (const [l, s0, s1, u] of [[3, 8, 31, 5.4], [4, 1, 26, 5.1], [5, 2, 24, 5.9]]) for (let s = s0; s < s1; s += 3.4 + R() * 4) { const e = R() < 0.5 ? -1 : 1, F = LEG[l], [x, z] = at(l, s, e * (u + R() * 0.7)); this.bank(x, z, Math.atan2(F.r[0] * e, F.r[1] * e), 3.2 + R() * 3.2, 1.9 + R() * 1.2, 0.35 + R() * 0.4); }
    { const [x, z] = at(LEDGE, 1.2, -5.2); this.bank(x, z, LEDGE.face, 4.5, 2.4, 0.5); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.P, 3)); const uv = new Float32Array(this.P.length / 3 * 2); for (let i = 0; i < uv.length / 2; i++) { uv[i * 2] = this.P[i * 3]; uv[i * 2 + 1] = this.P[i * 3 + 2]; } g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(this.I); g.computeVertexNormals();
    this.m = K.mesh(g, K.G.mat?.get?.('snow', { use: 'ch4snow', kit: false, macro: 0.16 }) || new THREE.MeshStandardMaterial({ color: 0xc8d2e0, roughness: 0.8 }), { name: 'ch4 snow banks', shadow: false, rt: false }); this.P = this.I = null;
  }
  /** A bank of length L (local x), width W, height H at (x, z). yaw: where its back leans, +z; the wind has come from -z. */
  bank(x, z, yaw, L, W, H) {
    const { K, P, I } = this, c = Math.cos(yaw), s = Math.sin(yaw), o = P.length / 3, q = K.r() * 50, side = (K.r() - 0.5) * 0.5;
    for (let j = 0; j <= NV; j++) for (let i = 0; i <= NU; i++) {
      const u = i / NU * 2 - 1, v = j / NV * 2 - 1, w = 1 + 0.22 * Math.sin(u * 4.1 + q) + 0.12 * Math.sin(u * 9.7 + q * 1.7), lx = (u + side * v * 0.3) * L / 2, lz = v * W / 2 * w * (1 - 0.35 * u * u), px = x + lx * c + lz * s, pz = z - lx * s + lz * c;
      const e = Math.max(0, 1 - Math.abs(u) ** 2.4), f = v < 0.35 ? Math.cos((v - 0.35) / 1.35 * PI / 2) : Math.cos((v - 0.35) / 0.65 * PI / 2), h = H * e * Math.max(0, f) ** 1.25 * (1 + 0.16 * Math.sin(px * 1.9 + q) * Math.sin(pz * 1.6) + 0.07 * Math.sin(px * 5.1) * Math.sin(pz * 4.3 + q)), g = K.y(px, pz);
      P.push(px, g + h - 0.05 - 0.10 * (1 - Math.min(1, h / 0.08)), pz);
    }
    for (let j = 0; j < NV; j++) for (let i = 0; i < NU; i++) { const a = o + j * (NU + 1) + i, b = a + NU + 1; I.push(a, b, a + 1, a + 1, b, b + 1); } this.n++;
  }
  /** 0 as the winter left it, 1 gone: it settles and runs off. */
  melt(k) { if (!this.m || k === this.k) return; this.k = k; this.m.visible = k < 0.97; this.m.position.y = -1.7 * k; this.m.updateMatrixWorld(true); }
}
