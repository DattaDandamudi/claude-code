// The prologue's pictures: palm-leaf drawings, cut with a hot stylus. Every line starts as an ember, runs along its curve and cools to ink. No image files: all of it is drawn here, once, from curves.
//
//   const L = new Leaf(seed);      design space 1760 x 1230, the picture shows 1600 x 900 of it
//   L.line(points, {t, d, w, layer, close, taper, smooth, col})     a stroke that takes d seconds from t. points [[x,y],...]
//   L.fill(points, {t, d, col, k, layer, smooth})      a wash of colour that soaks in under the strokes that come later. col 'leaf' covers what was drawn before (something stands in front)
//   L.layer(name, (t) => ({k, x, y, s}))      strokes of this name fade, move or grow together
//   L.glow(x, y, r, (t) => k, rgb)     firelight behind the lines
//   L.draw(g, w, h, t, {x, y, z, k})       t may only go forward. x,y centre of the view, z zoom, k brightness

export const W = 1760, H = 1230;
const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x), sm = (x) => { x = clamp(x); return x * x * (3 - 2 * x); }, mix = (a, b, k) => a + (b - a) * k;
export const rand = (s) => () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
const HOT = [[255, 244, 206], [255, 176, 74], [236, 84, 20], [120, 30, 10], [40, 20, 11]], COOL = 1.15; // colours of a cut line by age, seconds until it is ink
const heat = (a) => { const x = clamp(a / COOL) * 4, i = Math.min(3, Math.floor(x)), f = x - i, p = HOT[i], q = HOT[i + 1]; return `rgb(${mix(p[0], q[0], f) | 0},${mix(p[1], q[1], f) | 0},${mix(p[2], q[2], f) | 0})`; };

/** Evenly spaced points of a Catmull-Rom curve. */
export function curve(P, step = 5, close = false, smooth = true) {
  const o = [], n = P.length; if (!smooth || n < 3) { for (let i = 0; i < n - (close ? 0 : 1); i++) { const a = P[i], b = P[(i + 1) % n], m = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / step)); for (let j = 0; j < m; j++) o.push([mix(a[0], b[0], j / m), mix(a[1], b[1], j / m)]); } o.push(close ? P[0] : P[n - 1]); return o; }
  const at = (i) => (close ? P[(i + n) % n] : P[clamp(i, 0, n - 1)]); for (let i = 0; i < (close ? n : n - 1); i++) { const a = at(i - 1), b = at(i), c = at(i + 1), d = at(i + 2), m = Math.max(2, Math.round(Math.hypot(c[0] - b[0], c[1] - b[1]) / step)); for (let j = 0; j < m; j++) { const t = j / m, u = t * t, v = u * t, f = (k) => 0.5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * u + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * v); o.push([f(0), f(1)]); } } o.push([...at(close ? 0 : n - 1)]); return o;
}

let LEAF = null; // the empty manuscript, shared by all pictures
function leaf() {
  if (LEAF) return LEAF; const c = (LEAF = canvas(W, H)), g = c.getContext('2d'), r = rand(7), N = 7, h = H / N; g.fillStyle = '#2a180c'; g.fillRect(0, 0, W, H);
  for (let i = 0; i < N; i++) { // leaves lie one under the other, threaded on two cords
    const y = i * h + 1, hh = h - 2, tone = 0.9 + 0.16 * r(), G = g.createLinearGradient(0, y, 0, y + hh), C = (k) => `rgb(${204 * k * tone | 0},${164 * k * tone | 0},${104 * k * tone | 0})`; G.addColorStop(0, C(0.72)); G.addColorStop(0.1, C(0.98)); G.addColorStop(0.46, C(1.03)); G.addColorStop(0.5, C(0.9)); G.addColorStop(0.54, C(1)); G.addColorStop(0.92, C(0.94)); G.addColorStop(1, C(0.62)); g.fillStyle = G; g.beginPath(); g.moveTo(-5, y + 2 * r()); for (let x = 0; x <= W; x += 40) g.lineTo(x, y + 2.5 * r()); g.lineTo(W + 5, y + hh); for (let x = W; x >= 0; x -= 40) g.lineTo(x, y + hh - 2.5 * r()); g.fill();
    for (let k = 0; k < 150; k++) { const yy = y + 2 + r() * (hh - 4), x = r() * W - 200, l = 120 + r() * 900, d = r() < 0.55; g.strokeStyle = d ? `rgba(70,40,14,${0.05 + 0.13 * r()})` : `rgba(255,222,160,${0.04 + 0.1 * r()})`; g.lineWidth = 0.5 + r() * 1.3; g.beginPath(); g.moveTo(x, yy); g.quadraticCurveTo(x + l / 2, yy + 3 * (r() - 0.5), x + l, yy + 2 * (r() - 0.5)); g.stroke(); }
    for (let k = 0; k < 26; k++) { const x = r() * W, yy = y + r() * hh, q = 2 + r() * r() * 34, S = g.createRadialGradient(x, yy, 0, x, yy, q); S.addColorStop(0, `rgba(60,30,8,${0.1 + 0.16 * r()})`); S.addColorStop(1, 'rgba(60,30,8,0)'); g.fillStyle = S; g.fillRect(x - q, yy - q, 2 * q, 2 * q); }
    for (const x of [W * 0.2, W * 0.8]) { g.fillStyle = 'rgba(48,26,10,.2)'; g.beginPath(); g.arc(x, y + hh / 2, 13, 0, 7); g.fill(); g.fillStyle = '#2c180c'; g.beginPath(); g.arc(x, y + hh / 2, 6, 0, 7); g.fill(); g.strokeStyle = 'rgba(255,225,165,.35)'; g.lineWidth = 1.4; g.beginPath(); g.arc(x, y + hh / 2 + 1, 8.6, 0.3, 2.8); g.stroke(); }
  }
  for (const x of [W * 0.2, W * 0.8]) for (let i = 1; i < N; i++) { const a = i * h - h / 2 + 2, b = i * h + h / 2 - 2; for (const [w, c, o] of [[7, 'rgba(40,18,8,.4)', 2.5], [5, '#6e2214', 0], [1.3, 'rgba(226,128,78,.6)', -1]]) { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); g.moveTo(x + o, a); g.quadraticCurveTo(x + o + 9 * (r() - 0.5), (a + b) / 2, x + o, b); g.stroke(); } for (let y = a + 4; y < b; y += 7) { g.strokeStyle = 'rgba(38,10,6,.55)'; g.lineWidth = 1.2; g.beginPath(); g.moveTo(x - 2.5, y); g.lineTo(x + 2.5, y + 4); g.stroke(); } } return c;
}
let VIG = null; function vignette() { if (VIG) return VIG; const c = (VIG = canvas(400, 225)), g = c.getContext('2d'), R = g.createRadialGradient(200, 130, 20, 200, 120, 245); R.addColorStop(0, 'rgb(255,236,206)'); R.addColorStop(0.45, 'rgb(214,160,106)'); R.addColorStop(0.75, 'rgb(104,58,32)'); R.addColorStop(1, 'rgb(24,12,10)'); g.fillStyle = R; g.fillRect(0, 0, 400, 225); return c; }

export class Leaf {
  constructor(seed = 1) { this.r = rand(seed * 977); this.S = []; this.L = { main: { f: null, c: null } }; this.order = ['main']; this.glows = []; this.i = 0; this.t = -1; this.live = []; this.end = 0; }
  layer(n, f) { if (!this.L[n]) { this.L[n] = { f, c: null }; this.order.push(n); } else this.L[n].f = f; return this; }
  line(P, { t = 0, d = 1, w = 3, layer = 'main', close = false, taper = 0.75, smooth = true, col = null, wob = 0.7 } = {}) {
    const C = curve(P, 5, close, smooth), n = C.length, r = this.r, a = r() * 9, b = 0.03 + 0.03 * r(), X = new Float32Array(n), Y = new Float32Array(n), R = new Float32Array(n); for (let i = 0; i < n; i++) { const u = n > 1 ? i / (n - 1) : 0.5, e = close ? 1 : Math.min(1, Math.min(u, 1 - u) * (n * 0.07) + (1 - taper)); X[i] = C[i][0] + wob * Math.sin(a + i * b * 3); Y[i] = C[i][1] + wob * Math.sin(a * 2 + i * b * 2.3); R[i] = 0.5 * w * clamp(e, 0.15, 1) * (0.86 + 0.2 * Math.sin(a + i * b) + 0.06 * r()); }
    this.S.push({ k: 0, X, Y, R, n, t, d, layer, col }); this.end = Math.max(this.end, t + d); return this;
  }
  fill(P, { t = 0, d = 0.8, col = '#7a1f12', k = 0.5, layer = 'main', smooth = true } = {}) { this.S.push({ k: 1, C: curve(P, 8, true, smooth), t, d, col, a: k, layer }); return this; }
  dot(x, y, rad, { t = 0, d = 0.25, layer = 'main', col = null } = {}) { this.S.push({ k: 2, x, y, r: rad, t, d, layer, col }); return this; }
  glow(x, y, r, f, rgb = [255, 120, 36]) { this.glows.push({ x, y, r, f, rgb }); return this; }

  _poly(g, s, i0, i1) { // the stroke between two of its points, as an outline with its own width everywhere
    const { X, Y, R, n } = s; i1 = Math.min(i1, n - 1); if (i1 <= i0) return false; g.beginPath(); for (let p = 0; p < 2; p++) for (let q = 0; q <= i1 - i0; q++) { const i = p ? i1 - q : i0 + q, a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1); let dx = X[b] - X[a], dy = Y[b] - Y[a]; const l = Math.hypot(dx, dy) || 1, m = (p ? -1 : 1) * R[i]; dx /= l; dy /= l; g.lineTo(X[i] - dy * m, Y[i] + dx * m); } g.closePath(); return true;
  }
  _path(g, C) { g.beginPath(); for (const q of C) g.lineTo(q[0], q[1]); g.closePath(); }
  _leafy(g, s, a) { g.save(); this._path(g, s.C); g.clip(); g.globalAlpha = a; g.drawImage(leaf(), 0, 0); g.restore(); }
  /** Cold: cut into the leaf, with the light catching the lower lip of the groove. */
  _bake(s) {
    const L = this.L[s.layer]; if (!L.c) { L.c = canvas(W, H); L.g = L.c.getContext('2d'); } const g = L.g; if (s.k === 1) { if (s.col === 'leaf') this._leafy(g, s, 1); else { g.save(); if (L === this.L.main) g.globalCompositeOperation = 'source-over'; g.globalAlpha = s.a; g.fillStyle = s.col; this._path(g, s.C); g.fill(); g.restore(); } return; }
    if (s.k === 2) { g.fillStyle = s.col || '#28140b'; g.beginPath(); g.arc(s.x, s.y, s.r, 0, 7); g.fill(); return; }
    g.save(); g.translate(0.9, 1.5); g.fillStyle = 'rgba(255,226,166,.30)'; this._poly(g, s, 0, s.n - 1); g.fill(); g.restore(); g.fillStyle = s.col || '#26130a'; this._poly(g, s, 0, s.n - 1); g.fill();
  }
  _hot(g, s, t) {
    const age = t - s.t; if (s.k === 1) { const a = sm(age / s.d); if (s.col === 'leaf') return this._leafy(g, s, a); const A = g.globalAlpha; g.globalAlpha = A * s.a * a; g.fillStyle = s.col; this._path(g, s.C); g.fill(); g.globalAlpha = A; return; }
    if (s.k === 2) { g.fillStyle = s.col || heat(age); g.beginPath(); g.arc(s.x, s.y, s.r * sm(age / s.d), 0, 7); g.fill(); return; }
    const n = s.n - 1, v = n / s.d, e = Math.min(n, age * v), M = 10; for (let i = 0; i < e; i += M) { const j = Math.min(e, i + M), a = age - (i + M * 0.5) / v; if (!this._poly(g, s, i, Math.ceil(j))) continue; g.fillStyle = s.col && a > COOL ? s.col : heat(a); g.fill(); }
    if (e < n || age - s.d < 0.5) { const i = Math.min(n, Math.round(e)), k = e < n ? 1 : 1 - (age - s.d) / 0.5; this.tips.push(s.X[i], s.Y[i], k, s.layer); }
  }
  draw(g, w, h, t, { x = W / 2, y = H / 2, z = 1, k = 1 } = {}) {
    if (!this.sorted) { this.sorted = true; this.S.sort((a, b) => a.t - b.t); } x = clamp(x, 800 / z, W - 800 / z); y = clamp(y, 450 / z, H - 450 / z); const q = (w / 1600) * z; this.tips = []; g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; g.fillStyle = '#05060a'; g.fillRect(0, 0, w, h); g.setTransform(q, 0, 0, q, w / 2 - x * q, h / 2 - y * q); g.imageSmoothingQuality = 'high'; g.drawImage(leaf(), 0, 0);
    while (this.i < this.S.length && this.S[this.i].t <= t) this.live.push(this.S[this.i++]); // in the order in which they were cut
    while (this.live.length) { const s = this.live[0]; if (t < s.t + s.d + (s.k ? 0.05 : COOL)) break; this._bake(this.live.shift()); }
    for (const G of this.glows) { const a = G.f(t); if (a > 0.01) { const R = g.createRadialGradient(G.x, G.y, 0, G.x, G.y, G.r), c = G.rgb.join(','); R.addColorStop(0, `rgba(${c},${0.55 * a})`); R.addColorStop(0.4, `rgba(${c},${0.24 * a})`); R.addColorStop(1, `rgba(${c},0)`); g.globalCompositeOperation = 'lighter'; g.fillStyle = R; g.fillRect(G.x - G.r, G.y - G.r, 2 * G.r, 2 * G.r); g.globalCompositeOperation = 'source-over'; } }
    for (const n of this.order) { const L = this.L[n], f = L.f?.(t) || null, a = f?.k ?? 1; if (a <= 0.003) continue; g.save(); g.globalAlpha = a; if (f) { const cx = f.cx ?? W / 2, cy = f.cy ?? H / 2; g.translate((f.x || 0) + cx, (f.y || 0) + cy); g.scale(f.s ?? 1, f.s ?? 1); g.translate(-cx, -cy); } if (L.c) g.drawImage(L.c, 0, 0); for (const s of this.live) if (s.layer === n) this._hot(g, s, t); g.restore(); }
    g.globalCompositeOperation = 'lighter'; for (let i = 0; i < this.tips.length; i += 4) { const X = this.tips[i], Y = this.tips[i + 1], a = this.tips[i + 2], f = this.L[this.tips[i + 3]].f?.(t), r = 30; if (f && (f.k ?? 1) < 0.3) continue; const px = X + (f?.x || 0), py = Y + (f?.y || 0), R = g.createRadialGradient(px, py, 0, px, py, r); R.addColorStop(0, `rgba(255,214,140,${0.85 * a})`); R.addColorStop(0.18, `rgba(255,120,30,${0.5 * a})`); R.addColorStop(1, 'rgba(255,70,10,0)'); g.fillStyle = R; g.fillRect(px - r, py - r, 2 * r, 2 * r); }
    g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'multiply'; g.globalAlpha = 1; g.drawImage(vignette(), -w * 0.06, -h * 0.06, w * 1.12, h * 1.12); const fl = 0.10 + 0.07 * Math.sin(t * 7.3) * Math.sin(t * 2.9 + 1) + 0.05 * Math.sin(t * 13.7); g.globalCompositeOperation = 'source-over'; g.fillStyle = `rgba(5,4,6,${clamp(fl + (1 - k), 0, 1)})`; g.fillRect(0, 0, w, h); g.restore();
  }
}

/** Sparks that climb past the lens: n of them, on a closed loop, so nothing has to be stored. */
export function embers(g, w, h, t, n = 34, k = 1) {
  g.save(); g.globalCompositeOperation = 'lighter'; for (let i = 0; i < n; i++) { const a = (i * 0.61803) % 1, b = (i * 0.41421) % 1, v = 0.05 + 0.07 * b, u = (t * v + a) % 1, x = w * ((b * 1.7 + 0.03 * Math.sin(t * (0.6 + a) + i) + 0.04 * u) % 1), y = h * (1.04 - 1.1 * u), r = (1 + 2.2 * a * b) * (h / 720), e = k * Math.sin(Math.PI * u) * (0.55 + 0.45 * Math.sin(t * (3 + 5 * a) + i)); if (e <= 0.02) continue; g.fillStyle = `rgba(255,${110 + 70 * a | 0},40,${0.9 * e})`; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); g.fillStyle = `rgba(255,90,20,${0.14 * e})`; g.beginPath(); g.arc(x, y, r * 5, 0, 7); g.fill(); } g.restore();
}
