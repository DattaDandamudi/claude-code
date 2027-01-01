// Secondary motion for hanging things: braid, scarf ends, skirt panels, straps. Position-based chains in world space with drag against moving air, shape memory and collision capsules.
//
//   const s = new Springs(G, root, animator, {params?, capsules?, only?: RegExp})      finds chains by itself: runs of bones that are not 'DEF-*' and not sockets, hanging from the body
//   s.update(dt)      after the body's bones and world matrices are final. Writes local rotations of the chain bones.     s.reset() after a teleport: the next update finds them already hanging     s.kick(x, y, z) an impulse in m/s
//   s.debugState()
// Substeps are 1/120 s whatever the frame rate; no allocation per frame.
import * as THREE from 'three';

/** stiff: pull back to the modelled shape per 1/120 s at the root .. tip   drag: how much the air carries it   damp: kept per 1/120 s   grav  radius (m)  bend: largest angle from the rest direction at each joint (rad)  flutter   hit: which body parts it touches (1 trunk and head, 2 shoulders and arms, 4 pelvis, 8 legs)   heavy: how much of the head's rise and fall it simply shares, so that it does not stand up over her head when she drops or crouches */
export const KINDS = [
  [/braid|plait|hair/i, { stiff: [0.011, 0.0006], drag: 0.2, damp: 0.972, grav: 1.25, radius: 0.019, bend: 0.62, flutter: 0.08, hit: 3, heavy: 0.85 }],
  [/scarf|uttariya|ribbon|sash|streamer/i, { stiff: [0.014, 0.0015], drag: 1.9, damp: 0.98, grav: 0.85, radius: 0.016, bend: 0.85, flutter: 0.8, hit: 7 }],
  [/skirt|antariya|dhoti|cloth|panel|loin/i, { stiff: [0.022, 0.007], drag: 0.7, damp: 0.965, grav: 1, radius: 0.022, bend: 0.8, flutter: 0.4, hit: 8 }],
  [/ear|bell|tassel|strap|bead|charm/i, { stiff: [0.05, 0.03], drag: 0.4, damp: 0.985, grav: 1, radius: 0.008, bend: 0.9, flutter: 0.05, hit: 0 }],
  [/./, { stiff: [0.2, 0.06], drag: 1, damp: 0.97, grav: 0.8, radius: 0.02, bend: 0.6, flutter: 0.2, hit: 15 }],
];
const CAPS = [['DEF-hips', 'DEF-spine002', 0.122, 1], ['DEF-spine002', 'DEF-spine003', 0.125, 1], ['DEF-spine003', 'DEF-neck', 0.1, 1], ['DEF-neck', 'DEF-head', 0.052, 1], ['DEF-head', null, 0.095, 1, [0, 0.085, 0.012]], // from, to, radius, part, offset
  ...['L', 'R'].flatMap((s) => [['DEF-spine003', `DEF-upper_arm${s}`, 0.062, 2], [`DEF-upper_arm${s}`, `DEF-forearm${s}`, 0.045, 2], [`DEF-hips`, `DEF-thigh${s}`, 0.11, 4], [`DEF-thigh${s}`, `DEF-shin${s}`, 0.084, 8], [`DEF-shin${s}`, `DEF-foot${s}`, 0.056, 8]])];
const _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), Q = new Float64Array(4), R = new Float64Array(4), V = new Float64Array(3), T = new Float64Array(4), D = new Float64Array(3), J = new Float64Array(4); // arrays and offsets, not numbers, go into the helpers: numbers would be boxed on the heap
const TENSION = 0.9, DEEP = 0.01, SETTLE = 150; // DEEP (m per step): what a body part pushes beyond this moves the chain but throws nothing. SETTLE: steps a chain hangs itself out before it is seen in a new place
const clean = (n) => n.replace(/[[\].:/]/g, '');
function mul(o, A, i, B, j) { const ax = A[i], ay = A[i + 1], az = A[i + 2], aw = A[i + 3], bx = B[j], by = B[j + 1], bz = B[j + 2], bw = B[j + 3]; o[0] = aw * bx + ax * bw + ay * bz - az * by; o[1] = aw * by - ax * bz + ay * bw + az * bx; o[2] = aw * bz + ax * by - ay * bx + az * bw; o[3] = aw * bw - ax * bx - ay * by - az * bz; }
function rot(o, q, A, i) { const x = A[i], y = A[i + 1], z = A[i + 2], tx = 2 * (q[1] * z - q[2] * y), ty = 2 * (q[2] * x - q[0] * z), tz = 2 * (q[0] * y - q[1] * x); o[0] = x + q[3] * tx + q[1] * tz - q[2] * ty; o[1] = y + q[3] * ty + q[2] * tx - q[0] * tz; o[2] = z + q[3] * tz + q[0] * ty - q[1] * tx; }

class Chain {
  constructor(bones, kind) {
    this.bones = bones; this.k = kind; this.parent = bones[0].parent; const n = (this.n = bones.length); this.rest = new Float64Array(n * 4); this.axis = new Float64Array(n * 3); this.len = new Float64Array(n); this.stiff = new Float64Array(n); this.phase = Math.random() * 20;
    this.p = new Float64Array((n + 1) * 3); this.v = new Float64Array((n + 1) * 3); this.a0 = new Float64Array(3); this.a1 = new Float64Array(3); this.q1 = new Float64Array(4); this.fresh = true; let mean = 0;
    for (let i = 0; i < n; i++) { bones[i].quaternion.toArray(this.rest, i * 4); const c = bones[i + 1]; if (c) { const l = c.position.length() || 0.05; this.len[i] = l; this.axis[i * 3] = c.position.x / l; this.axis[i * 3 + 1] = c.position.y / l; this.axis[i * 3 + 2] = c.position.z / l; mean += l; } this.stiff[i] = kind.stiff[0] + (kind.stiff[1] - kind.stiff[0]) * (n > 1 ? i / (n - 1) : 0); }
    const e = n - 1; this.len[e] = n > 1 ? mean / (n - 1) : 0.08; if (n > 1) for (let j = 0; j < 3; j++) this.axis[e * 3 + j] = this.axis[(e - 1) * 3 + j]; else this.axis[1] = 1; this.hit = kind.hit ?? 15; this.cb = Math.cos(kind.bend); this.sb = Math.sin(kind.bend);
  }
}

export default class Springs {
  constructor(G, root, animator, { params, capsules = CAPS, only } = {}) {
    this.G = G; this.root = root; this.chains = []; this.caps = []; this.t = 0; this.kickV = new Float64Array(3); this.on = true; const starts = [], soft = (o) => o && !o.isMesh && o !== root && o.name && !/^DEF|socket|^root$|^(Rig|Armature|rig)|eye|jaw|weapon/i.test(o.name) && (o.isBone || /_\d+$/.test(o.name)) && (!only || only.test(o.name));
    root.traverse((o) => { if (soft(o) && !soft(o.parent)) starts.push(o); }); for (const s of starts) { const list = [s]; let b = s; for (;;) { const c = b.children.filter(soft); if (!c.length) break; if (c.length > 1) for (const x of c.slice(1)) starts.push(x); b = c[0]; list.push(b); } const kind = (params && params(s.name)) || KINDS.find(([r]) => r.test(s.name))[1]; this.chains.push(new Chain(list, kind)); }
    this.scale = animator?.hipScale || 1; for (const [a, b, r, part, off] of capsules) { const A = animator?.bone(a), B = b ? animator?.bone(b) : null; if (A && (B || off)) this.caps.push({ A, B, off, r, part: part || 1 }); } this.c = new Float64Array(this.caps.length * 8); // ax ay az, bx by bz (minus a), radius, 1/len^2
  }
  get active() { return this.chains.length > 0; }
  reset() { for (const c of this.chains) c.fresh = true; }
  kick(x, y, z) { this.kickV[0] += x; this.kickV[1] += y; this.kickV[2] += z; }
  _capsules(k) { const C = this.c; for (let i = 0; i < this.caps.length; i++) { const c = this.caps[i], o = i * 8, e = c.A.matrixWorld.elements; let bx, by, bz; C[o] = e[12]; C[o + 1] = e[13]; C[o + 2] = e[14]; if (c.B) { const f = c.B.matrixWorld.elements; bx = f[12]; by = f[13]; bz = f[14]; } else { const q = c.off; bx = e[12] + (e[0] * q[0] + e[4] * q[1] + e[8] * q[2]); by = e[13] + (e[1] * q[0] + e[5] * q[1] + e[9] * q[2]); bz = e[14] + (e[2] * q[0] + e[6] * q[1] + e[10] * q[2]); } bx -= e[12]; by -= e[13]; bz -= e[14]; C[o + 3] = bx; C[o + 4] = by; C[o + 5] = bz; C[o + 6] = c.r * k; C[o + 7] = 1 / Math.max(1e-6, bx * bx + by * by + bz * bz); } }

  update(dt) {
    if (!this.on || !this.chains.length || !(dt > 0)) return; dt = Math.min(dt, 0.1); this.t += dt; const n0 = Math.min(8, Math.max(1, Math.ceil(dt * 119))), h0 = dt / n0, swing = Math.cos(Math.min(1.5, Math.max(0.6, dt * 20))), E = this.G.render?.env?.state, w = E?.wind, gust = E?.gust || 0, t = this.t, g = 0.75 + 0.35 * Math.sin(t * 0.7) + gust * (0.5 * Math.sin(t * 1.9 + 1) + 0.35 * Math.sin(t * 4.3)), wx = (w ? w[0] : 1) * g, wy = (w ? w[1] : 0) * g + 0.1 * Math.sin(t * 1.3), wz = (w ? w[2] : -0.5) * g;
    this.root.matrixWorld.decompose(_p, _q, _s); const world = _s.x; this._capsules(this.scale * world); const kv = this.kickV;
    for (const c of this.chains) {
      c.parent.matrixWorld.decompose(_p, _q, _s); const qx = _q.x, qy = _q.y, qz = _q.z, qw = _q.w, e = c.parent.matrixWorld.elements, b0 = c.bones[0].position, ax = e[0] * b0.x + e[4] * b0.y + e[8] * b0.z + e[12], ay = e[1] * b0.x + e[5] * b0.y + e[9] * b0.z + e[13], az = e[2] * b0.x + e[6] * b0.y + e[10] * b0.z + e[14], P = c.p, W = c.v, ws = _s.x;
      const jump = Math.abs(ax - c.a1[0]) + Math.abs(ay - c.a1[1]) + Math.abs(az - c.a1[2]), B1 = c.q1, cut = c.fresh || !(jump < 2.5) || !(Math.abs(qx * B1[0] + qy * B1[1] + qz * B1[2] + qw * B1[3]) > swing); B1[0] = qx; B1[1] = qy; B1[2] = qz; B1[3] = qw; // a cut: she stands elsewhere, or faces another way from one frame to the next
      if (cut) { this._rest(c, ax, ay, az, qx, qy, qz, qw, ws); c.fresh = false; } const n = cut ? SETTLE : n0, h = cut ? 1 / 120 : h0;
      c.a0[0] = c.a1[0]; c.a0[1] = c.a1[1]; c.a0[2] = c.a1[2]; c.a1[0] = ax; c.a1[1] = ay; c.a1[2] = az; const K = c.k, air = Math.pow(K.damp, h * 120), gr = -9.81 * K.grav, lift = ((ay - c.a0[1]) / n) * (K.heavy || 0), carry = 1 - Math.exp(-K.drag * h), rad = K.radius * this.scale * world, hs = h * 120;
      if (!cut && (kv[0] || kv[1] || kv[2])) for (let i = 1; i <= c.n; i++) { const u = i / c.n; W[i * 3] += kv[0] * u; W[i * 3 + 1] += kv[1] * u; W[i * 3 + 2] += kv[2] * u; }
      for (let s = 1; s <= n; s++) {
        const u = s / n, damp = cut && s < n - 30 ? 0.9 : air; P[0] = c.a0[0] + (ax - c.a0[0]) * u; P[1] = c.a0[1] + (ay - c.a0[1]) * u; P[2] = c.a0[2] + (az - c.a0[2]) * u; Q[0] = qx; Q[1] = qy; Q[2] = qz; Q[3] = qw;
        for (let i = 0; i < c.n; i++) {
          const o = i * 3, m = o + 3, L = c.len[i] * ws, r4 = i * 4; mul(R, Q, 0, c.rest, r4); rot(D, R, c.axis, o); const rx = D[0], ry = D[1], rz = D[2]; // where the modelled shape would point
          let vx = W[m], vy = W[m + 1], vz = W[m + 2]; const ox = P[m], oy = P[m + 1] + lift, oz = P[m + 2], fl = K.flutter * (0.35 + 0.65 * (i / c.n)); const ph = t * 7.3 + c.phase - i * 0.85, sp = Math.sqrt((wx - vx) * (wx - vx) + (wz - vz) * (wz - vz)); // flutter grows with the air speed past the cloth
          vx += (wx + rz * Math.sin(ph) * sp * fl * 0.5 - vx) * carry; vy += (wy + Math.sin(ph * 1.31 + 2) * sp * fl * 0.35 - vy) * carry; vz += (wz - rx * Math.sin(ph) * sp * fl * 0.5 - vz) * carry; vx *= damp; vy = vy * damp + gr * h; vz *= damp;
          let x = ox + vx * h, y = oy + vy * h, z = oz + vz * h; const k = 1 - Math.pow(1 - c.stiff[i], hs); x += (P[o] + rx * L - x) * k; y += (P[o + 1] + ry * L - y) * k; z += (P[o + 2] + rz * L - z) * k;
          let cx = 0, cy = 0, cz = 0, hx = 0, hy = 0, hz = 0; for (let pass = 0; pass < 2; pass++) {
            const C = this.c, caps = this.caps; for (let j = 0; j < C.length; j += 8) { if (!(caps[j >> 3].part & c.hit)) continue; const px = x - C[j], py = y - C[j + 1], pz = z - C[j + 2]; let q = (px * C[j + 3] + py * C[j + 4] + pz * C[j + 5]) * C[j + 7]; q = q < 0 ? 0 : q > 1 ? 1 : q; let dx = px - C[j + 3] * q, dy = py - C[j + 4] * q, dz = pz - C[j + 5] * q; const rr = C[j + 6] + rad, d2 = dx * dx + dy * dy + dz * dz; if (d2 >= rr * rr) continue; let d = Math.sqrt(d2); if (d < 0.35 * rr) { dx += rx * 0.02; dy += 0.001; dz += rz * 0.02; d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1; } const f = (rr - Math.sqrt(d2)) / d; x += dx * f; y += dy * f; z += dz * f; hx += dx * f; hy += dy * f; hz += dz * f; }
            let dx = x - P[o], dy = y - P[o + 1], dz = z - P[o + 2], l = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-6; dx /= l; dy /= l; dz /= l; const cs = dx * rx + dy * ry + dz * rz; if (cs < c.cb) { const s1 = Math.sqrt(Math.max(1e-9, 1 - cs * cs)), a = c.sb / s1, b = c.cb - cs * a; dx = dx * a + rx * b; dy = dy * a + ry * b; dz = dz * a + rz * b; } const x1 = P[o] + dx * L, y1 = P[o + 1] + dy * L, z1 = P[o + 2] + dz * L; cx += x1 - x; cy += y1 - y; cz += z1 - z; x = x1; y = y1; z = z1; if (pass) { V[0] = dx; V[1] = dy; V[2] = dz; }
          }
          const push = Math.sqrt(hx * hx + hy * hy + hz * hz), soft = push > DEEP ? DEEP / push : 1; if (i) { const f = TENSION / h * soft; W[o] -= cx * f; W[o + 1] -= cy * f; W[o + 2] -= cz * f; } // the pull goes both ways: without this every link whips the next
          const lim = 28; vx = (x - ox - hx * (1 - soft)) / h; vy = (y - oy - hy * (1 - soft)) / h; vz = (z - oz - hz * (1 - soft)) / h; const sv = Math.sqrt(vx * vx + vy * vy + vz * vz); if (sv > lim) { const f = lim / sv; vx *= f; vy *= f; vz *= f; } W[m] = vx; W[m + 1] = vy; W[m + 2] = vz; P[m] = x; P[m + 1] = y; P[m + 2] = z;
          arc(T, D, V); mul(T, T, 0, R, 0); if (s === n) { J[0] = -Q[0]; J[1] = -Q[1]; J[2] = -Q[2]; J[3] = Q[3]; mul(R, J, 0, T, 0); c.bones[i].quaternion.fromArray(R); } Q[0] = T[0]; Q[1] = T[1]; Q[2] = T[2]; Q[3] = T[3];
        }
      }
      if (!(P[c.n * 3] === P[c.n * 3])) c.fresh = true; // never let a NaN live
    }
    kv[0] = kv[1] = kv[2] = 0;
  }
  _rest(c, x, y, z, qx, qy, qz, qw, ws) { const P = c.p; P[0] = c.a1[0] = x; P[1] = c.a1[1] = y; P[2] = c.a1[2] = z; Q[0] = qx; Q[1] = qy; Q[2] = qz; Q[3] = qw; for (let i = 0; i < c.n; i++) { const o = i * 3, r = i * 4; mul(Q, Q, 0, c.rest, r); rot(V, Q, c.axis, o); for (let j = 0; j < 3; j++) P[o + 3 + j] = P[o + j] + V[j] * c.len[i] * ws; c.bones[i].quaternion.fromArray(c.rest, r); } c.v.fill(0); }
  debugState() { return { chains: this.chains.length, joints: this.chains.reduce((a, c) => a + c.n, 0), caps: this.caps.length }; }
}
function arc(o, A, B) { const ax = A[0], ay = A[1], az = A[2], bx = B[0], by = B[1], bz = B[2], d = ax * bx + ay * by + az * bz; if (d < -0.9999) { o[0] = 1; o[1] = o[2] = o[3] = 0; return; } const s = Math.sqrt((1 + d) * 2), i = 1 / s; o[0] = (ay * bz - az * by) * i; o[1] = (az * bx - ax * bz) * i; o[2] = (ax * by - ay * bx) * i; o[3] = s * 0.5; }
