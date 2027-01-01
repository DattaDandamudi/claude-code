// Lightning: fractal paths built in three dimensions, drawn as mitred ribbons (bright core, violet sheath), flickering in strokes. G.fx.bolts
//
//   add(from, to, {width, dur, branches, sky, jag, color, strength, strokes, wander, hold, glow})  -> bolt { set(from, to), stop() }
//     from, to: Vector3 | () => Vector3 (then the arc follows).   wander: seconds between redraws of the path, for arcs that crawl; 0 keeps the channel, which is what a real return stroke does.
// A real flash is a channel that is filled several times within a few tenths of a second; its branches light only in the first stroke. That is the envelope here.
import * as THREE from 'three';
import { fxMaterial, spriteGeometry, interleaved, upload, fxMesh } from './library/glsl.js';

const MAXB = 28, SEG = 288, STRIDE = 20, MAXS = 3600;
const VS = /* glsl */`
in vec3 position; in vec4 iA, iB, iTa, iTb, iC; out vec2 vUv; flat out vec3 vC; out float vK; flat out float vG;
void main() {
  float e = position.y * 0.5 + 0.5; vec3 p = mix(iA.xyz, iB.xyz, e), t = mix(iTa.xyz, iTb.xyz, e), V = uCamPos - p; float z = max(-(uView * vec4(p, 1.0)).z, 0.05), pix = z * uClip.w * 2.0 * uRes.w, w = mix(iA.w, iB.w, e), hw = max(w, pix * 0.75); vec3 s = cross(t, V); s /= max(length(s), 1e-4);
  hw = max(w * (iTb.w > 0.5 ? 1.0 : 0.62), pix * 0.75); vG = iTb.w; float fat = vG > 0.5 ? 1.0 : 3.2; p += s * position.x * hw * fat; vec4 cp = uProjJ * (uView * vec4(p, 1.0)); gl_Position = cp; vUv = vec2(position.x * fat, e); vK = mix(iTa.w, iC.w, e) * clamp(w / hw, 0.25, 1.0); vC = iC.rgb * fogAt(cp.xy / cp.w * 0.5 + 0.5, z).a * glare();
}`;
const FS = /* glsl */`
in vec2 vUv; flat in vec3 vC; in float vK; flat in float vG;
void main() { float d = abs(vUv.x); if (vG > 0.5) { float g = 1.0 - d; outColor = vec4(vC * vK * g * g * g * 0.5, 0.0); return; } float core = exp(-d * d * 9.0), sheath = exp(-d * 1.9) * smoothstep(3.2, 1.4, d); outColor = vec4((mix(vC, vec3(dot(vC, vec3(0.34))), 0.72) * core * 3.6 + vC * sheath * 0.20) * vK, core * min(vK, 1.0) * 0.8); }`;
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _d = new THREE.Vector3(), _u = new THREE.Vector3(), _v = new THREE.Vector3(), _e = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
const val = (p, out) => { const q = typeof p === 'function' ? p() : p?.isObject3D ? p.getWorldPosition(out) : p; if (q && q !== out) out.copy(q); return out; };

export default class Lightning {
  constructor(G) {
    this.G = G; this.calm = false; this.list = []; this.pool = Array.from({ length: MAXB }, () => ({ on: false, p: new Float32Array(SEG * 8), n: 0, a: new THREE.Vector3(), b: new THREE.Vector3(), ra: null, rb: null, c: new Float32Array(3), stop() { this.hold = false; this.t = Math.max(this.t, this.dur * 0.55); }, set(a, b) { this.ra = a; this.rb = b; } }));
    this.data = new Float32Array(MAXS * STRIDE); this.g = spriteGeometry(4); this.ib = interleaved(this.g, this.data, STRIDE, [['iA', 4], ['iB', 4], ['iTa', 4], ['iTb', 4], ['iC', 4]]); this.pts = new Float32Array(129 * 3); this.s = 7;
  }
  build(root) { this.mesh = fxMesh(this.g, fxMaterial({ name: 'fx-lightning', vert: VS, frag: FS }), 72); this.mesh.visible = false; root.add(this.mesh); }
  r() { return (this.s = (this.s * 16807) % 2147483647) / 2147483647; }
  add(from, to, o = {}) {
    const f = this.pool.find((b) => !b.on) || this.list[0]; if (!f) return null; if (f.on) this.list.splice(this.list.indexOf(f), 1);
    f.on = true; f.ra = typeof from === 'function' || from?.isObject3D ? from : null; f.rb = typeof to === 'function' || to?.isObject3D ? to : null; val(from, f.a); val(to, f.b); f.t = 0; f.dur = o.dur ?? 0.25; f.w = o.width ?? 0.03; f.br = o.branches ?? (o.sky ? 5 : 2); f.sky = !!o.sky; f.jag = o.jag ?? (o.sky ? 0.125 : 0.15); f.k = o.strength ?? 1; f.glow = o.glow ?? 1; f.hold = !!o.hold; f.wander = o.wander ?? 0; f.next = f.wander; f.delay = o.delay ?? 0; const c = o.color; f.c[0] = c ? c[0] : 0.5; f.c[1] = c ? c[1] : 0.66; f.c[2] = c ? c[2] : 1.15;
    const n = o.strokes ?? (f.sky ? 3 : 1 + (f.dur > 0.2 ? 1 : 0)); f.ns = n; f.s0 = this.r(); this.path(f); this.list.push(f); return f;
  }
  /** Midpoint displacement in the plane across the path, then branches that leave at 20 to 40 degrees and thin out. */
  path(f) {
    f.n = 0; const L = f.a.distanceTo(f.b); if (L < 0.02) return; const lv = L > 12 ? 7 : L > 1.0 ? 5 : L > 0.25 ? 4 : 3; this.walk(f, f.a, f.b, lv, f.jag, f.w, 1, 1); const n0 = f.n; f.main = n0; if (!f.br || f.calm) return; const p = f.p;
    for (let i = 0; i < f.br && f.n < SEG - 20; i++) {
      const k = Math.floor((0.12 + 0.75 * (i + this.r()) / f.br) * n0), o = k * 8; _a.set(p[o], p[o + 1], p[o + 2]); _d.subVectors(f.b, f.a).normalize(); _u.set(this.r() - 0.5, this.r() - 0.5, this.r() - 0.5).normalize(); _d.addScaledVector(_u, 0.75).normalize(); const l = L * (0.12 + 0.2 * this.r()) * (1 - 0.5 * k / n0); _b.copy(_a).addScaledVector(_d, l); const s = f.n; this.walk(f, _a, _b, lv > 4 ? 4 : 3, f.jag * 1.15, f.w * 0.5, 0.55, 0);
      if (f.sky && f.n < SEG - 10) { const q = (s + Math.floor((f.n - s) * 0.5)) * 8; _e.set(p[q], p[q + 1], p[q + 2]); _u.set(this.r() - 0.5, this.r() - 0.6, this.r() - 0.5).normalize(); _d.addScaledVector(_u, 0.8).normalize(); _b.copy(_e).addScaledVector(_d, l * 0.45); this.walk(f, _e, _b, 3, f.jag * 1.2, f.w * 0.3, 0.35, 0); }
    }
  }
  walk(f, a, b, lv, jag, w, k, end) {
    const N = 1 << lv, q = this.pts, L = a.distanceTo(b); q[0] = a.x; q[1] = a.y; q[2] = a.z; q[N * 3] = b.x; q[N * 3 + 1] = b.y; q[N * 3 + 2] = b.z; let amp = L * jag;
    for (let s = N >> 1; s >= 1; s >>= 1, amp *= 0.66) for (let i = s; i < N; i += s * 2) { const o = i * 3, m = (i - s) * 3, p = (i + s) * 3; for (let c = 0; c < 3; c++) q[o + c] = (q[m + c] + q[p + c]) / 2 + (this.r() - 0.5) * amp; }
    for (let i = 0; i < N && f.n < SEG; i++) { const o = f.n++ * 8, p = f.p; p[o] = q[i * 3]; p[o + 1] = q[i * 3 + 1]; p[o + 2] = q[i * 3 + 2]; p[o + 3] = w * (end ? 1 : 1 - 0.8 * i / N); p[o + 4] = q[i * 3 + 3]; p[o + 5] = q[i * 3 + 4]; p[o + 6] = q[i * 3 + 5]; p[o + 7] = k * (end ? 1 : 1 - i / N); }
  }
  /** Brightness of the channel: n strokes, each a hard attack and a fast decay, over a faint continuing current. */
  env(f) { const u = f.t / f.dur; if (f.calm) return Math.sin(Math.PI * Math.min(1, u)) * 0.45; if (f.hold) return 0.65 + 0.35 * Math.sin(f.t * 47 + f.s0 * 9) * Math.sin(f.t * 31); let e = 0.12 * (1 - u); const n = f.ns; for (let i = 0; i < n; i++) { const s = i === 0 ? 0 : (i + 0.35 * ((f.s0 * (i * 7.3 + 3)) % 1)) / (n + 0.3), d = u - s; if (d >= 0) e = Math.max(e, (i ? 0.55 + 0.4 * ((f.s0 * (i * 13.7)) % 1) : 1) * Math.exp(-d * (n > 1 ? 9 : 4.2))); } return e * Math.min(1, (1 - u) * 6); }
  update(dt) { for (let i = this.list.length - 1; i >= 0; i--) { const f = this.list[i]; if (f.delay > 0) { f.delay -= dt; continue; } f.t += dt; if (f.hold && f.t > 1e3) f.t -= 1e3; if (!f.hold && f.t >= f.dur) { f.on = false; this.list.splice(i, 1); } } }
  /** Just before drawing: follow moving ends, redraw crawling arcs, write the ribbons. */
  fill() {
    const d = this.data; let n = 0; for (const f of this.list) {
      if (f.delay > 0) continue; if (f.ra || f.rb) { _a.copy(f.a); _b.copy(f.b); if (f.ra) val(f.ra, f.a); if (f.rb) val(f.rb, f.b); if (_a.distanceToSquared(f.a) + _b.distanceToSquared(f.b) > 1e-6) { const p = f.p, L2 = _d.subVectors(_b, _a).lengthSq() || 1, ax = _a.x, ay = _a.y, az = _a.z, dx = _d.x, dy = _d.y, dz = _d.z; _u.subVectors(f.a, _a); _v.subVectors(f.b, _b); for (let i = 0; i < f.n; i++) for (let e = 0; e < 8; e += 4) { const o = i * 8 + e, k = Math.min(1, Math.max(0, ((p[o] - ax) * dx + (p[o + 1] - ay) * dy + (p[o + 2] - az) * dz) / L2)); p[o] += _u.x + (_v.x - _u.x) * k; p[o + 1] += _u.y + (_v.y - _u.y) * k; p[o + 2] += _u.z + (_v.z - _u.z) * k; } } }
      if (f.wander > 0 && f.t >= f.next) { f.next = f.t + f.wander * (0.6 + 0.8 * this.r()); this.path(f); } else if (f.hold && f.t < f.next - f.wander * 2) f.next = f.t;
      const e = this.env(f) * f.k; if (e < 0.004) continue; const p = f.p, br = f.ns > 1 ? Math.exp(-f.t / f.dur * 7) : 1, cr = f.c[0], cg = f.c[1], cb = f.c[2], I = 26 * e;
      for (let i = 0; i < f.n && n < MAXS; i++) {
        const o = i * 8, main = i < f.main, k = p[o + 7] * (main ? 1 : br); if (k < 0.01) continue; const q = n++ * STRIDE, ax = p[o], ay = p[o + 1], az = p[o + 2], bx = p[o + 4], by = p[o + 5], bz = p[o + 6]; let dx = bx - ax, dy = by - ay, dz = bz - az, l = 1 / (Math.hypot(dx, dy, dz) || 1); dx *= l; dy *= l; dz *= l; d[q] = ax; d[q + 1] = ay; d[q + 2] = az; d[q + 3] = p[o + 3]; d[q + 4] = bx; d[q + 5] = by; d[q + 6] = bz;
        const P = i > 0 && p[o - 4] === ax && p[o - 3] === ay, N = i + 1 < f.n && p[o + 8] === bx && p[o + 9] === by; d[q + 7] = N ? p[o + 11] : p[o + 3] * (main ? 1 : 0.2); let tx = dx, ty = dy, tz = dz; if (P) { const u = o - 8, m = 1 / (Math.hypot(p[u + 4] - p[u], p[u + 5] - p[u + 1], p[u + 6] - p[u + 2]) || 1); tx += (p[u + 4] - p[u]) * m; ty += (p[u + 5] - p[u + 1]) * m; tz += (p[u + 6] - p[u + 2]) * m; } d[q + 8] = tx; d[q + 9] = ty; d[q + 10] = tz; d[q + 11] = k;
        tx = dx; ty = dy; tz = dz; if (N) { const u = o + 8, m = 1 / (Math.hypot(p[u + 4] - p[u], p[u + 5] - p[u + 1], p[u + 6] - p[u + 2]) || 1); tx += (p[u + 4] - p[u]) * m; ty += (p[u + 5] - p[u + 1]) * m; tz += (p[u + 6] - p[u + 2]) * m; } d[q + 12] = tx; d[q + 13] = ty; d[q + 14] = tz; d[q + 15] = 0; d[q + 16] = cr * I; d[q + 17] = cg * I; d[q + 18] = cb * I; d[q + 19] = main ? k : (N ? p[o + 15] * br : 0);
      }
      // the lit air around it: a few wide, straight pieces
      if (f.glow > 0) { const M = Math.min(8, f.main), L = Math.hypot(f.b.x - f.a.x, f.b.y - f.a.y, f.b.z - f.a.z), W = Math.min(Math.max(f.w * 16, 0.12) * f.glow, L * 0.2); for (let i = 0; i < M && n < MAXS; i++) { const i0 = Math.floor(i * f.main / M) * 8, i1 = Math.floor((i + 1) * f.main / M) * 8 - 8, q = n++ * STRIDE, s0 = Math.sin(Math.PI * i / M), s1 = Math.sin(Math.PI * (i + 1) / M); d[q] = p[i0]; d[q + 1] = p[i0 + 1]; d[q + 2] = p[i0 + 2]; d[q + 4] = p[i1 + 4]; d[q + 5] = p[i1 + 5]; d[q + 6] = p[i1 + 6]; d[q + 3] = W * (0.3 + 0.7 * s0); d[q + 7] = W * (0.3 + 0.7 * s1); const dx = f.b.x - f.a.x, dy = f.b.y - f.a.y, dz = f.b.z - f.a.z; d[q + 8] = d[q + 12] = dx; d[q + 9] = d[q + 13] = dy; d[q + 10] = d[q + 14] = dz; d[q + 11] = 0.05 * s0; d[q + 15] = 1; d[q + 16] = cr * I * 0.48; d[q + 17] = cg * I * 0.46; d[q + 18] = cb * I * 0.6; d[q + 19] = 0.05 * Math.max(0, s1); } }
    }
    this.g.instanceCount = n; this.mesh.visible = n > 0; if (n) upload(this.ib, n);
  }
  clear() { for (const f of this.list) f.on = false; this.list.length = 0; }
}
