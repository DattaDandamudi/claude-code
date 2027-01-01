// The serpent's spine: where every metre of Vritra is. Pure maths, no renderer, runs in node for the tests.
//
//   const S = new Spine({floorAt?})        180 m, 91 nodes 2 m apart; node 0 is the nape (where the head is carried), the last one the tip of the tail
//   S.reset()                              put him where the guides say, at rest
//   S.step(h)                              one simulation step (60 Hz)
//   S.sample(alpha, data)                  write 361 samples (every 0.5 m) for the GPU, `alpha` between the last two steps. See body.js for the layout
//   S.at(s, out) / S.velAt(s, out)         point and velocity at s metres behind the nape         S.frameAt(s, out) {t, up, side}      S.nearest(p, s0, s1) -> {s, d}
//   S.girth(s)                             radius there, breathing not included
//
// How he moves. Guides describe the curve he wants to lie on, always from the nape backwards, so its length is his length:
//   neck   from the rail to the head pose `head.pos / head.dir`, with slack taken up in an S that arches over the ring
//   rail   a garland slung over the seven river mouths, closed on itself; `theta` is where the neck leaves it, and turning theta makes the whole body slide along
//   loop   a hairpin of the body thrown into the ring (coil slam)         tail   the last 46 m taken off the rail (slams, sweeps, the ramp)
// Nodes chase their guide points as critically damped springs that also know the guide's velocity, then segment lengths are restored. Whatever the fight asks for,
// however suddenly, the body stays one continuous thing with weight: there is no state that can make it pop.
import { ZONES, SUMMIT } from '../../../world/layout.js';

export const LEN = 180, NODES = 91, SEG = LEN / (NODES - 1), SAMPLES = 361, DS = LEN / (SAMPLES - 1), TAIL = 46;
export const RING = { x: ZONES.summit.x, y: ZONES.summit.y, z: ZONES.summit.z, r: SUMMIT.ringOuter, mouthR: SUMMIT.mouthRadius, mouths: SUMMIT.mouthAngles };
const TAU = Math.PI * 2, clamp = (v, a, b) => (v < a ? a : v > b ? b : v), mix = (a, b, t) => a + (b - a) * t, ss = (a, b, v) => { v = clamp((v - a) / (b - a), 0, 1); return v * v * (3 - 2 * v); };
export const wrapPi = (a) => { a = (a + Math.PI) % TAU; if (a < 0) a += TAU; return a - Math.PI; };

/** Radius at s metres behind the nape: slender neck, deep chest, a long taper. */
export function girth(s) {
  const neck = mix(2.045, 2.14, ss(0, 5, s)), chest = mix(neck, 3.2, ss(9, 58, s)), x = clamp((s - 108) / (LEN - 108), 0, 1);
  return s <= 108 ? chest : 0.16 + (3.2 - 0.16) * Math.pow(1 - x, 0.92);
}
/** Tightest bend he can make at s: a little over his own girth. */
const bendR = (s) => Math.max(1.6, girth(s) * 1.75);
const GIRTH = new Float32Array(SAMPLES); for (let i = 0; i < SAMPLES; i++) GIRTH[i] = girth(i * DS);

// ---------------------------------------------------------------------------------------------------------------------------------- the rail
// Knots by angle: over every river mouth, and the sag between two of them. South (the wind stair, no mouth there) he lies on the ground and shuts the way out.
const KNOTS = []; {
  const M = RING.mouths, sag = [5.6, 7.4, 5.0, 6.2, 4.4, 6.8], top = [10.9, 11.5, 11.1, 12.0, 11.3, 11.6, 10.9];
  M.forEach((a, i) => { KNOTS.push({ a, y: top[i], r: 38.4 }); if (i < 6) KNOTS.push({ a: (a + M[i + 1]) / 2, y: sag[i], r: 36.6 }); });
  const g = (M[0] + TAU - M[6]); KNOTS.push({ a: M[6] + g * 0.30, y: 3.4, r: 38.6 }, { a: M[6] + g * 0.70, y: 3.2, r: 38.8 });
  for (const k of KNOTS) k.a = ((k.a % TAU) + TAU) % TAU; KNOTS.sort((p, q) => p.a - q.a);
}
/** Point on the rail at angle th (x = cos, z = sin about the ring centre). `ground` 0..1 lets the garland slip off the gates and lie on the rock behind them. */
export function railPoint(th, out, ground = 0) {
  let a = ((th % TAU) + TAU) % TAU, i = 0; const n = KNOTS.length; while (i < n && KNOTS[i].a <= a) i++;
  const k1 = KNOTS[i % n], k0 = KNOTS[(i + n - 1) % n]; let d = k1.a - k0.a; if (d <= 0) d += TAU; let u = a - k0.a; if (u < 0) u += TAU; u /= d; const e = 0.5 - 0.5 * Math.cos(Math.PI * u);
  let y = mix(k0.y, k1.y, e), r = mix(k0.r, k1.r, e); if (ground > 0) { y = mix(y, 2.2, ground); r = mix(r, 44.6, ground); }
  out[0] = RING.x + Math.cos(th) * r; out[1] = RING.y + y; out[2] = RING.z + Math.sin(th) * r; return out;
}

const SLIPPED = [0, 0, 0, 45.0, 0, 44.4, 0]; // by mouth: how far out he lies where he has slid off behind it
const MAXP = 520, _a = [0, 0, 0], _b = [0, 0, 0], _t = [0, 0, 0];
const HAIR_L = [-17, -11.5, -7.6, -6.4, -5.9, -4.2, 0, 4.2, 5.9, 6.4, 7.6, 11.5, 17], HAIR_D = [0, 1.2, 0.34, 0.62, 0.80, 0.955, 1, 0.955, 0.80, 0.62, 0.34, 1.2, 0]; // lateral metres; depth: fraction of the reach, the outermost two in metres

const BEND = new Float64Array(NODES); for (let i = 0; i < NODES; i++) { const R = bendR(i * SEG), f = 2 * Math.asin(Math.min(1, SEG / (2 * R))); BEND[i] = Math.min(2 * SEG * 0.999, 2 * R * Math.sin(f)); }

export default class Spine {
  constructor({ floorAt = null } = {}) {
    this.n = NODES; const F = () => new Float64Array(NODES * 3); this.p = F(); this.q = F(); this.v = F(); this.g = F(); this.gp = F(); this.g2 = F(); // now, last step, velocity, guide, last guide, tail guide
    this.floorAt = floorAt; this.girthOf = girth;
    // guides, set by the fight
    this.theta = Math.PI * 0.5; this.speed = 0; this.dir = 1; this.ground = 0; this.neck = 38;
    this.head = { pos: [RING.x, RING.y + 16, RING.z + 22], dir: [0, 0, -1], stiff: 9 };
    this.loop = { k: 0, th: 0, reach: 24, y: 0 }; // k 0..1 how far in, y height of the loop above the ring floor
    this.rest = 0; this.tail = { k: 0, tip: [0, 0, 0], arch: 6, base: 0, lie: 0, drag: 0 }; // k 0..1 blend, tip world, arch metres of hump, base: extra metres of rail before the tail leaves it
    this.wave = { amp: 0, len: 26, speed: 9, t: 0 }; // shudders running down the body
    this.poly = new Float64Array(MAXP * 3); this.acc = new Float64Array(MAXP); this.np = 0; this.first = true; this.neckLen = 0; this.jointS = 0;
    this.fr = new Float32Array(SAMPLES * 4); this.buf = new Float64Array(SAMPLES * 3); this.fresh = true;
  }
  girth(s) { return girth(s); }

  // -------------------------------------------------------------------------------------------------------------------------------- guide curve
  _add(x, y, z) { const i = this.np; if (i >= MAXP) return; const P = this.poly, o = i * 3; P[o] = x; P[o + 1] = y; P[o + 2] = z; if (i) { const dx = x - P[o - 3], dy = y - P[o - 2], dz = z - P[o - 1]; this.acc[i] = this.acc[i - 1] + Math.sqrt(dx * dx + dy * dy + dz * dz); } else this.acc[0] = 0; this.np = i + 1; }
  /** Cubic from A (tangent ta) to B (arriving along tb), its middle raised by `lift`; length returned, points added when emit. */
  _bez(A, ta, ka, B, tb, kb, lift, side, n, emit, from = 0) {
    const x0 = A[0], y0 = A[1], z0 = A[2], x3 = B[0], y3 = B[1], z3 = B[2], sx = -(z3 - z0), sz = x3 - x0, sl = Math.hypot(sx, sz) || 1, cx = sx / sl * side, cz = sz / sl * side;
    const x1 = x0 + ta[0] * ka + cx, y1 = y0 + ta[1] * ka + lift, z1 = z0 + ta[2] * ka + cz, x2 = x3 - tb[0] * kb - cx * 0.35, y2 = y3 - tb[1] * kb + lift * 0.72, z2 = z3 - tb[2] * kb - cz * 0.35;
    let L = 0, px = x0, py = y0, pz = z0; for (let i = from; i <= n; i++) { const t = i / n, u = 1 - t, a = u * u * u, b = 3 * u * u * t, c = 3 * u * t * t, d = t * t * t, x = a * x0 + b * x1 + c * x2 + d * x3, y = a * y0 + b * y1 + c * y2 + d * y3, z = a * z0 + b * z1 + c * z2 + d * z3; if (emit) this._add(x, y, z); L += Math.hypot(x - px, y - py, z - pz); px = x; py = y; pz = z; }
    return L;
  }
  _build() {
    const H = this.head, th0 = this.theta, sg = this.dir, gr = this.ground; this.np = 0;
    // neck: from the nape back to the rail. Tangents run from head to tail here.
    railPoint(th0, _a, gr); railPoint(th0 - sg * 0.02, _b, gr); let l = Math.hypot(_b[0] - _a[0], _b[1] - _a[1], _b[2] - _a[2]); _t[0] = (_b[0] - _a[0]) / l; _t[1] = (_b[1] - _a[1]) / l; _t[2] = (_b[2] - _a[2]) / l;
    const back = this._back ||= [0, 0, 0]; back[0] = -H.dir[0]; back[1] = -H.dir[1]; back[2] = -H.dir[2];
    const D = Math.hypot(H.pos[0] - _a[0], H.pos[1] - _a[1], H.pos[2] - _a[2]), kh = clamp(D * 0.42, 7, 20) * (this.soft ?? 1), kj = clamp(D * 0.45, 8, 22);
    let lo = -4, hi = 42, lift = 0; const side = (this.sway || 0); if (this._bez(H.pos, back, kh, _a, _t, kj, lo, side, 14, false) < this.neck) { for (let i = 0; i < 7; i++) { lift = (lo + hi) / 2; if (this._bez(H.pos, back, kh, _a, _t, kj, lift, side, 14, false) < this.neck) lo = lift; else hi = lift; } } else lift = lo;
    this.lift = this.lift === undefined ? lift : mix(this.lift, lift, 0.35); this._bez(H.pos, back, kh, _a, _t, kj, this.lift, side, 30, true); this.neckLen = this.acc[this.np - 1];
    // rail, with the hairpin spliced in where it belongs
    const L = this.loop, dth = 0.045; let th = th0, done = L.k <= 0.002; const lc = L.th, half = 17 / 37.5;
    while (this.np < MAXP - 20 && this.acc[this.np - 1] < LEN + 6) {
      const nx = th - sg * dth; if (!done) { const start = lc + sg * half; let gap = wrapPi(nx - start) * sg; if (gap <= 0 && gap > -0.6) { this._hair(lc, sg, gr); done = true; th = lc - sg * half; continue; } }
      th = nx; railPoint(th, _b, gr); this._add(_b[0], _b[1], _b[2]);
    }
  }
  _hair(lc, sg, gr) {
    const L = this.loop, k = L.k, cx = Math.cos(lc), cz = Math.sin(lc), n = HAIR_L.length, reach = L.reach;
    // control points: from where the rail would be to where the loop should lie, then a smooth curve through them
    const C = this._hc ||= new Float64Array(39), e = ss(0, 1, k);
    for (let i = 0; i < n; i++) {
      const lat = HAIR_L[n - 1 - i] * sg, f = HAIR_D[i], dep = i === 0 || i === n - 1 ? 0 : i === 1 || i === n - 2 ? f : f * reach; railPoint(lc + (17 - 34 * i / (n - 1)) / 37.5 * sg, _a, gr);
      const r = 37.6 - dep, bx = RING.x + cx * r - cz * lat, bz = RING.z + cz * r + cx * lat, w = ss(0.0, 0.45, dep / reach), by = mix(_a[1], RING.y + L.y, w); C[i * 3] = mix(_a[0], bx, e); C[i * 3 + 1] = mix(_a[1], by, Math.min(1, e * 1.15)); C[i * 3 + 2] = mix(_a[2], bz, e);
    }
    for (let i = 0; i < n - 1; i++) { const a = Math.max(0, i - 1) * 3, b = i * 3, c = (i + 1) * 3, d = Math.min(n - 1, i + 2) * 3; for (let j = 1; j <= 5; j++) { const t = j / 5, t2 = t * t, t3 = t2 * t, w0 = (-t3 + 2 * t2 - t) / 2, w1 = (3 * t3 - 5 * t2 + 2) / 2, w2 = (-3 * t3 + 4 * t2 + t) / 2, w3 = (t3 - t2) / 2; this._add(C[a] * w0 + C[b] * w1 + C[c] * w2 + C[d] * w3, C[a + 1] * w0 + C[b + 1] * w1 + C[c + 1] * w2 + C[d + 1] * w3, C[a + 2] * w0 + C[b + 2] * w1 + C[c + 2] * w2 + C[d + 2] * w3); } }
  }
  /** Resample poly by arc length into node targets G, nodes i0..NODES-1, starting s0 metres along. */
  _take(G, i0, s0) { const P = this.poly, A = this.acc, m = this.np; let j = 1; for (let i = i0; i < NODES; i++) { const s = s0 + (i - i0) * SEG; while (j < m - 1 && A[j] < s) j++; const a = (j - 1) * 3, d = A[j] - A[j - 1] || 1, t = clamp((s - A[j - 1]) / d, 0, 4), o = i * 3; for (let k = 0; k < 3; k++) G[o + k] = P[a + k] + (P[a + 3 + k] - P[a + k]) * t; } }
  _guides() {
    const T = this.tail, g = this.g; this._build(); this._take(g, 0, 0);
    if (T.k > 0.001) { // the tail leaves the rail at node iT and reaches for its tip
      const iT = Math.round((LEN - TAIL) / SEG), o = iT * 3, A = this._ta ||= [0, 0, 0], ta = this._tt ||= [0, 0, 0], tb = this._tu ||= [0, 0, 0]; for (let k = 0; k < 3; k++) { A[k] = g[o + k]; ta[k] = g[o + k] - g[o + k - 3]; } let l = Math.hypot(ta[0], ta[1], ta[2]) || 1; for (let k = 0; k < 3; k++) ta[k] /= l;
      const dx = T.tip[0] - A[0], dy = T.tip[1] - A[1], dz = T.tip[2] - A[2], D = Math.hypot(dx, dy, dz) || 1, flat = T.lie; tb[0] = dx / D; tb[1] = mix(dy / D, 0, flat); tb[2] = dz / D; l = Math.hypot(tb[0], tb[1], tb[2]) || 1; tb[0] /= l; tb[1] /= l; tb[2] /= l;
      if (flat > 0.01) { const w = 0.72 * flat * (T.drag || 0); for (let k = 0; k < 3; k++) ta[k] = mix(ta[k], tb[k] - (k === 1 ? 0.55 : 0), w); l = Math.hypot(ta[0], ta[1], ta[2]) || 1; for (let k = 0; k < 3; k++) ta[k] /= l; } // lying, he leaves the gate towards where he lies and not along the rail
      let lo = -3 - 9 * flat * (T.drag || 0), hi = 34, lift = T.arch; const ka = 9, kb = mix(12, 17, flat), keep = this.np; if (this._bez(A, ta, ka, T.tip, tb, kb, lo, 0, 12, false) < TAIL) for (let i = 0; i < 7; i++) { lift = (lo + hi) / 2; if (this._bez(A, ta, ka, T.tip, tb, kb, lift, 0, 12, false) < TAIL) lo = lift; else hi = lift; } else lift = lo;
      this.tlift = this.tlift === undefined || this._tk <= 0.001 ? lift : mix(this.tlift, lift, 0.3); this.np = 0; this._bez(A, ta, ka, T.tip, tb, kb, this.tlift, 0, 26, true); this._take(this.g2, iT, 0); this.np = keep; const w = ss(0, 1, T.k); for (let i = iT * 3; i < NODES * 3; i++) g[i] = mix(g[i], this.g2[i], w);
    }
    if (this.rest > 0.001) this._slump();
    if (this.rest > 0.001) for (let i = Math.round(158 / SEG); i < NODES; i++) { const o = i * 3, s = i * SEG, y = (this.floorAt ? this.floorAt(g[o], g[o + 2]) : RING.y) + girth(s) * 0.85; g[o + 1] = mix(g[o + 1], y, this.rest * ss(160, 175, s)); } // the tip laid down on the ground for good
    this._smooth(); this._tk = T.k; const W = this.wave; if (W.amp > 0.01) for (let i = 2; i < NODES; i++) { const s = i * SEG, a = W.amp * Math.sin((s / W.len) * TAU - W.t * W.speed) * ss(0, 24, s); g[i * 3 + 1] += Math.abs(a) * 0.7; g[i * 3] += Math.cos(this.theta - s / 38) * a * 0.6; g[i * 3 + 2] += Math.sin(this.theta - s / 38) * a * 0.6; }
  }

  /** At rest for good he is no garland any more: his own weight has pulled him down between the gates until he lies on the paving, over some of them he still hangs, behind two he has slipped off. */
  _slump() {
    const g = this.g, M = RING.mouths; for (let i = Math.round(40 / SEG); i < Math.round(160 / SEG); i++) {
      const o = i * 3, s = i * SEG, w = this.rest * ss(40, 58, s) * (1 - ss(150, 160, s)); if (w < 0.001) continue; const dx = g[o] - RING.x, dz = g[o + 2] - RING.z, a = Math.atan2(dz, dx); let m = 0, d = 9; for (let k = 0; k < M.length; k++) { const e = Math.abs(wrapPi(a - M[k])); if (e < d) { d = e; m = k; } }
      const off = SLIPPED[m], hang = off ? 0 : 1 - ss(0.07, 0.33, d), r = Math.hypot(dx, dz), R = r + (off ? (off - r) * (1 - ss(0.16, 0.44, d)) : (37.9 - r) * (1 - hang) + 1.6 * Math.sin(a * 5.3 + 1) * (1 - hang)), x = RING.x + Math.cos(a) * R, z = RING.z + Math.sin(a) * R, lie = (this.floorAt ? Math.max(this.floorAt(x, z), RING.y - 2.5) : RING.y) + girth(s) * 0.84;
      g[o] = mix(g[o], x, w); g[o + 2] = mix(g[o + 2], z, w); g[o + 1] = mix(g[o + 1], mix(lie, g[o + 1] - 0.5 * (m % 3), hang), w); }
  }
  _smooth() { const g = this.g, a = this.gs ||= new Float64Array(NODES * 3); for (let it = 0; it < 3; it++) { a.set(g); for (let i = 1; i < NODES - 1; i++) for (let o = i * 3, k = 0; k < 3; k++, o++) g[o] = a[o] * 0.4 + (a[o - 3] + a[o + 3]) * 0.3; } }

  // -------------------------------------------------------------------------------------------------------------------------------- dynamics
  reset() { this.lift = this.tlift = undefined; for (let i = 0; i < 12; i++) this._guides(); this.p.set(this.g); this.q.set(this.g); this.gp.set(this.g); this.v.fill(0); this.first = false; this.fresh = true; }
  step(h) {
    if (this.first) this.reset(); this.theta += this.dir * this.speed / 37.5 * h; this.wave.t += h; this.gp.set(this.g); this._guides(); this.q.set(this.p);
    const { p, v, g, gp, q } = this, H = this.head.stiff, inv = 1 / h;
    for (let i = 0; i < NODES; i++) {
      const s = i * SEG, w = i === 0 ? 40 : mix(H * 1.4, 5.2, ss(0, 46, s)) + (this.tail.k > 0.01 ? 7 * this.tail.k * ss(LEN - TAIL - 6, LEN - 20, s) : 0) + (this.loop.k > 0.01 ? 3 : 0), o = i * 3, k = 1 / (1 + 2 * w * h + w * w * h * h);
      for (let c = 0; c < 3; c++) { let gv = (g[o + c] - gp[o + c]) * inv; gv = clamp(gv, -70, 70); const x = g[o + c] - p[o + c]; v[o + c] = (v[o + c] + h * w * w * (x + h * gv) + 2 * w * h * gv) * k; v[o + c] = clamp(v[o + c], -80, 80); p[o + c] += v[o + c] * h; } // implicit damped spring: stable for any stiffness
    }
    p[0] = this.head.pos[0]; p[1] = this.head.pos[1]; p[2] = this.head.pos[2];
    // keep his length, keep him out of the floor
    for (let it = 0; it < 5; it++) {
      const fwd = (it & 1) === 0; for (let j = 0; j < NODES - 1; j++) { const i = fwd ? j : NODES - 2 - j, a = i * 3, b = a + 3; let dx = p[b] - p[a], dy = p[b + 1] - p[a + 1], dz = p[b + 2] - p[a + 2]; const d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-6, e = (d - SEG) / d, wa = i === 0 ? 0 : 0.5; dx *= e; dy *= e; dz *= e; p[a] += dx * wa; p[a + 1] += dy * wa; p[a + 2] += dz * wa; p[b] -= dx * (1 - wa); p[b + 1] -= dy * (1 - wa); p[b + 2] -= dz * (1 - wa); }
      if (it < 4) for (let j = 0; j < NODES - 2; j++) { const i = fwd ? j : NODES - 3 - j, m = BEND[i + 1], a = i * 3, b = a + 6; let dx = p[b] - p[a], dy = p[b + 1] - p[a + 1], dz = p[b + 2] - p[a + 2]; const d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-6; if (d >= m) continue; const e = (d - m) / d * 0.6, wa = i === 0 ? 0 : 0.25, c = a + 3; dx *= e; dy *= e; dz *= e; const wm = 0.5; // straighten: the ends move apart, the middle steps into the gap
        p[a] += dx * wa; p[a + 1] += dy * wa; p[a + 2] += dz * wa; p[b] -= dx * wa; p[b + 1] -= dy * wa; p[b + 2] -= dz * wa; const k = wm * Math.min(1, (m - d) / m * 6); p[c] += ((p[a] + p[b]) / 2 - p[c]) * k; p[c + 1] += ((p[a + 1] + p[b + 1]) / 2 - p[c + 1]) * k; p[c + 2] += ((p[a + 2] + p[b + 2]) / 2 - p[c + 2]) * k; }
      if (it >= 3) for (let i = 1; i < NODES; i++) { const o = i * 3, f = this._floor(p[o], p[o + 2]) + girth(i * SEG) * (i * SEG > LEN - TAIL ? 0.55 : 0.88); if (p[o + 1] < f) p[o + 1] = f; }
    }
    for (let i = 0; i < NODES * 3; i++) v[i] = mix(v[i], (p[i] - q[i]) * inv, 0.35); if (!Number.isFinite(p[30] + p[NODES * 3 - 1])) { this.first = true; }
  }
  _floor(x, z) { const d = Math.hypot(x - RING.x, z - RING.z); if (d < 41) return RING.y; return this.floorAt ? this.floorAt(x, z) - 1.2 : -1e9; }

  // -------------------------------------------------------------------------------------------------------------------------------- reading
  _cr(P, s, out) { const f = clamp(s / SEG, 0, NODES - 1.0001), i = f | 0, t = f - i, a = Math.max(0, i - 1) * 3, b = i * 3, c = b + 3, d = Math.min(NODES - 1, i + 2) * 3, t2 = t * t, t3 = t2 * t, w0 = (-t3 + 2 * t2 - t) / 2, w1 = (3 * t3 - 5 * t2 + 2) / 2, w2 = (-3 * t3 + 4 * t2 + t) / 2, w3 = (t3 - t2) / 2; for (let k = 0; k < 3; k++) out[k] = P[a + k] * w0 + P[b + k] * w1 + P[c + k] * w2 + P[d + k] * w3; return out; }
  at(s, out) { return this._cr(this.p, s, out); }
  velAt(s, out) { return this._cr(this.v, s, out); }
  /** Orthonormal frame from the last sampled state: t runs towards the tail, up is his back. */
  frameAt(s, out) { const i = clamp(Math.round(s / DS), 0, SAMPLES - 1) * 4, f = this.fr, x = f[i], y = f[i + 1], z = f[i + 2], w = f[i + 3]; const T = out.t ||= [0, 0, 0], U = out.up ||= [0, 0, 0], S = out.side ||= [0, 0, 0]; S[0] = 1 - 2 * (y * y + z * z); S[1] = 2 * (x * y + w * z); S[2] = 2 * (x * z - w * y); U[0] = 2 * (x * y - w * z); U[1] = 1 - 2 * (x * x + z * z); U[2] = 2 * (y * z + w * x); T[0] = 2 * (x * z + w * y); T[1] = 2 * (y * z - w * x); T[2] = 1 - 2 * (x * x + y * y); return out; }
  nearest(px, py, pz, s0 = 0, s1 = LEN, out = {}) {
    const p = this.p; let bd = 1e18, bs = s0; const i0 = Math.max(0, Math.floor(s0 / SEG)), i1 = Math.min(NODES - 2, Math.ceil(s1 / SEG));
    for (let i = i0; i <= i1; i++) { const a = i * 3, dx = p[a + 3] - p[a], dy = p[a + 4] - p[a + 1], dz = p[a + 5] - p[a + 2], t = clamp(((px - p[a]) * dx + (py - p[a + 1]) * dy + (pz - p[a + 2]) * dz) / (dx * dx + dy * dy + dz * dz || 1), 0, 1), x = p[a] + dx * t - px, y = p[a + 1] + dy * t - py, z = p[a + 2] + dz * t - pz, d = x * x + y * y + z * z; if (d < bd) { bd = d; bs = (i + t) * SEG; } }
    out.s = bs; out.d = Math.sqrt(bd); return out;
  }

  /** Fill the curve texture. rows: 0 position+radius, 1 quaternion, 2 and 3 the same one frame earlier, 4 extras (left alone). Positions relative to the ring centre. */
  sample(alpha, data, swell) {
    const W = SAMPLES * 4, B = this.buf, fr = this.fr, p = this.p, q = this.q; if (!this.fresh) { data.copyWithin(W * 2, 0, W * 2); }
    for (let i = 0; i < SAMPLES; i++) { const s = i * DS; this._cr(q, s, _a); this._cr(p, s, _b); const o = i * 3; B[o] = mix(_a[0], _b[0], alpha); B[o + 1] = mix(_a[1], _b[1], alpha); B[o + 2] = mix(_a[2], _b[2], alpha); }
    // two light smoothing passes take the last kinks out of the 2 m links
    for (let it = 0; it < 2; it++) { let ax = B[0], ay = B[1], az = B[2]; for (let i = 1; i < SAMPLES - 1; i++) { const o = i * 3, x = B[o], y = B[o + 1], z = B[o + 2]; B[o] = x * 0.5 + (ax + B[o + 3]) * 0.25; B[o + 1] = y * 0.5 + (ay + B[o + 4]) * 0.25; B[o + 2] = z * 0.5 + (az + B[o + 5]) * 0.25; ax = x; ay = y; az = z; } }
    // frames: carried from the tail to the head by minimal rotation, always easing back so that his spine is uppermost; where he stands upright his back is away from the ring
    let ux = 0, uy = 1, uz = 0, pqx = 0, pqy = 0, pqz = 0, pqw = 1; const up = this.headUp;
    for (let i = SAMPLES - 1; i >= 0; i--) {
      const o = i * 3, a = Math.max(0, i - 1) * 3, b = Math.min(SAMPLES - 1, i + 1) * 3; let tx = B[b] - B[a], ty = B[b + 1] - B[a + 1], tz = B[b + 2] - B[a + 2], l = Math.sqrt(tx * tx + ty * ty + tz * tz) || 1; tx /= l; ty /= l; tz /= l;
      let rx = 0, ry = 1, rz = 0; const st = ss(0.45, 0.95, Math.abs(ty)); if (st > 0) { let ox = B[o] - RING.x, oz = B[o + 2] - RING.z; const m = Math.hypot(ox, oz) || 1; const h = i * DS < 60 && this.face ? 1 : 0; ox = h ? -this.face[0] : ox / m; oz = h ? -this.face[2] : oz / m; rx = ox * st; rz = oz * st; ry = 1 - st; }
      if (up && i * DS < 16) { const w = 1 - i * DS / 16; rx = mix(rx, up[0], w); ry = mix(ry, up[1], w); rz = mix(rz, up[2], w); }
      const rl = rx * tx + ry * ty + rz * tz; rx -= tx * rl; ry -= ty * rl; rz -= tz * rl; const rm = Math.sqrt(rx * rx + ry * ry + rz * rz); const k = 0.10 * Math.min(1, rm * 2) + (up && i < 20 ? 0.12 : 0);
      ux = mix(ux, rm > 1e-4 ? rx / rm : ux, k); uy = mix(uy, rm > 1e-4 ? ry / rm : uy, k); uz = mix(uz, rm > 1e-4 ? rz / rm : uz, k); const d = ux * tx + uy * ty + uz * tz; ux -= tx * d; uy -= ty * d; uz -= tz * d; l = Math.sqrt(ux * ux + uy * uy + uz * uz) || 1; ux /= l; uy /= l; uz /= l;
      const sx = uy * tz - uz * ty, sy = uz * tx - ux * tz, sz = ux * ty - uy * tx; // side = up x t
      // rotation matrix [side up t] to quaternion
      const tr = sx + uy + tz; let qx, qy, qz, qw; if (tr > 0) { const S = Math.sqrt(tr + 1) * 2; qw = S / 4; qx = (uz - ty) / S; qy = (tx - sz) / S; qz = (sy - ux) / S; } else if (sx > uy && sx > tz) { const S = Math.sqrt(1 + sx - uy - tz) * 2; qw = (uz - ty) / S; qx = S / 4; qy = (ux + sy) / S; qz = (tx + sz) / S; } else if (uy > tz) { const S = Math.sqrt(1 + uy - sx - tz) * 2; qw = (tx - sz) / S; qx = (ux + sy) / S; qy = S / 4; qz = (ty + uz) / S; } else { const S = Math.sqrt(1 + tz - sx - uy) * 2; qw = (sy - ux) / S; qx = (tx + sz) / S; qy = (ty + uz) / S; qz = S / 4; }
      if (qx * pqx + qy * pqy + qz * pqz + qw * pqw < 0) { qx = -qx; qy = -qy; qz = -qz; qw = -qw; } pqx = qx; pqy = qy; pqz = qz; pqw = qw;
      const f = i * 4; fr[f] = qx; fr[f + 1] = qy; fr[f + 2] = qz; fr[f + 3] = qw; data[f] = B[o] - RING.x; data[f + 1] = B[o + 1] - RING.y; data[f + 2] = B[o + 2] - RING.z; data[f + 3] = GIRTH[i] * (swell ? swell(i * DS) : 1); data[W + f] = qx; data[W + f + 1] = qy; data[W + f + 2] = qz; data[W + f + 3] = qw;
    }
    if (this.fresh) { data.copyWithin(W * 2, 0, W * 2); this.fresh = false; }
  }
}
