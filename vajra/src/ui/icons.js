// The hand that draws the interface. Every line is an ink stroke: a spline with a width that swells and dries, turned into a filled outline.
//
//   brush(points, width, {n, end, wob, seed}) -> path data      width: number (tapered at both ends) | [w0, w1, ...] along the stroke | (t) => w        end 0..1 draws only the first part
//   svg(name, cls) -> '<svg>' string for an icon below          ICONS names: vajra asthi agni varuna vayu rudra lotus diya hand ...
//   h(tag, props, ...children)   put(el, ...children)   inkLine(seed) -> css url() of a long brush stroke, for underlines        Motif -> the mountain, the serpent and the seven rivers of the loading screen
// Nothing sacred is used as a control: no Om, no svastika, no deity. Flame, wave and wind stand for the three invocations.

/** Element helper: h('button', {class, onclick, html, 'aria-label'}, 'text', child, null, [more]) */
export function h(tag, props, ...kids) {
  const e = document.createElement(tag);
  for (const k in props || {}) { const v = props[k]; if (v === undefined || v === null || v === false) continue; if (k === 'class') e.className = v; else if (k === 'html') e.innerHTML = v; else if (k === 'style' && typeof v === 'object') Object.assign(e.style, v); else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else e.setAttribute(k, v === true ? '' : v); }
  for (const c of kids.flat(3)) if (c !== null && c !== undefined && c !== false) e.append(c);
  return e;
}
/** replaceChildren that leaves out what is not there. */
export const put = (el, ...kids) => { el.replaceChildren(...kids.flat(3).filter((c) => c !== null && c !== undefined && c !== false)); return el; };
const TAU = Math.PI * 2, r1 = (v) => Math.round(v * 10) / 10;
/** Small repeatable noise in -1..1. */
export const hash = (i, s = 0) => { const x = Math.sin(i * 127.1 + s * 311.7) * 43758.5453; return (x - Math.floor(x)) * 2 - 1; };
const noise = (x, s) => { const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f); return hash(i, s) * (1 - u) + hash(i + 1, s) * u; };

/** Catmull-Rom through the points, n samples. */
export function spline(p, n = 24) {
  const out = [], m = p.length - 1;
  for (let k = 0; k <= n; k++) {
    const u = (k / n) * m, i = Math.min(m - 1, Math.floor(u)), t = u - i, a = p[Math.max(0, i - 1)], b = p[i], c = p[i + 1], d = p[Math.min(m, i + 2)], q = [0, 0];
    for (let j = 0; j < 2; j++) q[j] = 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t * t * t);
    out.push(q);
  }
  return out;
}
const widthFn = (w) => (typeof w === 'function' ? w : Array.isArray(w) ? (t) => { const u = t * (w.length - 1), i = Math.min(w.length - 2, Math.floor(u)); return w[i] + (w[i + 1] - w[i]) * (u - i); } : (t) => w * Math.pow(Math.sin(Math.PI * Math.min(0.985, Math.max(0.015, t))), 0.55));
/** A stroke of ink as a closed outline. */
export function brush(pts, w = 3, { n = 0, end = 1, wob = 0.06, seed = 1 } = {}) {
  const f = widthFn(w), N = n || Math.max(10, pts.length * 7), s = spline(pts, N), L = [], R = [], last = Math.max(1, Math.ceil(N * Math.min(1, end)));
  if (end <= 0) return '';
  for (let i = 0; i <= last; i++) {
    const a = s[Math.max(0, i - 1)], b = s[Math.min(N, i + 1)], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1, t = i / N, tip = end < 1 ? Math.min(1, (last - i) / 3) : 1, h = (f(t) / 2) * tip, j = h * wob;
    L.push([s[i][0] - (dy / l) * (h + j * noise(i * 0.7, seed)), s[i][1] + (dx / l) * (h + j * noise(i * 0.7, seed))]); R.push([s[i][0] + (dy / l) * (h + j * noise(i * 0.7, seed + 9)), s[i][1] - (dx / l) * (h + j * noise(i * 0.7, seed + 9))]);
  }
  return poly(L.concat(R.reverse()));
}
/** Smooth closed outline through points (quadratics through midpoints). */
function poly(p) { let d = `M${r1((p[0][0] + p[p.length - 1][0]) / 2)} ${r1((p[0][1] + p[p.length - 1][1]) / 2)}`; for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length]; d += `Q${r1(a[0])} ${r1(a[1])} ${r1((a[0] + b[0]) / 2)} ${r1((a[1] + b[1]) / 2)}`; } return d + 'Z'; }
const B = (pts, w, o, cls) => `<path${cls ? ` class="${cls}"` : ''} d="${brush(pts, w, o)}"/>`;
const mir = (pts, x = 32) => pts.map(([a, b]) => [2 * x - a, b]), flip = (pts, y = 32) => pts.map(([a, b]) => [a, 2 * y - b]);
const arc = (cx, cy, r, a0, a1, n = 9, ry = r) => Array.from({ length: n }, (_, i) => { const a = ((a0 + ((a1 - a0) * i) / (n - 1)) * Math.PI) / 180; return [cx + r * Math.cos(a), cy + ry * Math.sin(a)]; });
const spiral = (cx, cy, r0, r1_, a0, turns, n = 14) => Array.from({ length: n }, (_, i) => { const t = i / (n - 1), a = a0 + t * turns * TAU, r = r0 + (r1_ - r0) * t; return [cx + r * Math.cos(a), cy + r * Math.sin(a)]; });

// ------------------------------------------------------------------------------------------------ icons, 64 x 64
function vajra(bone) {
  const prong = [[32, 23], [25.5, 19.5], [21.5, 13.5], [24, 7.5], [29.8, 2.6]], w = bone ? [2.6, 4.2, 4.4, 3, 0.6] : [2.4, 4.4, 4.8, 3.4, 0.5]; let o = '';
  for (const q of [prong, mir(prong), flip(prong), mir(flip(prong))]) o += B(q, w, { n: 20, seed: 3 });
  o += B([[32, 22], [32, 42]], [3.4, 4.2, 6.6, 4.2, 3.4], { n: 12 }); // haft
  for (const y of [23, 41]) o += B([[25.4, y], [32, y + (y < 32 ? 2 : -2)], [38.6, y]], [1, 3, 1], { n: 10 });
  if (bone) for (const y of [28, 31, 34, 37]) o += `<path class="cut" d="M28.6 ${y}L35.4 ${y - 2.2}"/>`; // copper wire
  else o += '<circle class="cut" cx="32" cy="32" r="1.5"/>' + B([[32, 15], [32, 5.5]], [2.2, 0.5], { n: 6 }) + B([[32, 49], [32, 58.5]], [2.2, 0.5], { n: 6 });
  return o;
}
const petal = (r0, r1_, w, a) => { const c = Math.cos(a), s = Math.sin(a), P = (x, y) => [32 + x * c - y * s, 32 + x * s + y * c]; return [[P(r0, 0), P(r0 + (r1_ - r0) * 0.45, -w), P(r1_, 0)], [P(r0, 0), P(r0 + (r1_ - r0) * 0.45, w), P(r1_, 0)]]; };
function lotus(n = 8, r0 = 13, r1_ = 27, w = 5, th = 1.5) { let o = ''; for (let i = 0; i < n; i++) { const [a, b] = petal(r0, r1_, w, (i / n) * TAU - Math.PI / 2); o += `<g class="pt" data-i="${i}">${B(a, th, { n: 10, wob: 0 })}${B(b, th, { n: 10, wob: 0 })}</g>`; } return o; }

export const ICONS = {
  vajra: () => vajra(false), asthi: () => vajra(true),
  agni: () => B([[32, 54], [20, 47], [17, 35], [25, 23], [27, 9]], [2, 5.5, 5, 3, 0.4], { n: 26 }) + B([[32, 54], [45, 48], [48, 36], [41, 26], [37, 17], [38, 8]], [2, 5.2, 4.6, 3, 2, 0.4], { n: 26, seed: 5 }) + B([[32, 47], [27, 41], [30, 33], [34, 27], [33, 20]], [1.2, 3.6, 3, 1.8, 0.4], { n: 18 }) + B([[32, 47], [38, 42], [37, 35]], [1.2, 2.8, 0.5], { n: 12 }),
  varuna: () => [0, 1, 2].map((i) => { const y = 21 + i * 12, x = i % 2 ? 3 : 0; return B([[8 + x, y + 5], [15 + x, y - 1], [22 + x, y + 2], [29 + x, y + 7], [36 + x, y + 3], [43 + x, y - 2], [50 + x, y + 2], [54 + x, y + 7]], [0.4, 3, 4.4, 2.6, 3.4, 4.6, 2.6, 0.4], { n: 34, seed: i }); }).join('') + B([[32, 4], [28.4, 10], [32, 14], [35.6, 10], [32, 4]], 1.9, { n: 18 }),
  vayu: () => B([[8, 27], [22, 28], [36, 26], ...spiral(40, 18, 8.5, 2, 1.2, -0.95, 9)], [0.5, 2.6, 4, 4, 3.6, 3, 2.4, 2, 1.4, 1, 0.6], { n: 46 }) + B([[6, 36], [20, 36.5], [34, 36], [46, 34], ...spiral(50, 27, 7.4, 2, 1.3, -0.9, 8)], [0.5, 3, 4.6, 4.4, 3.6, 2.8, 2, 1.2, 0.6], { n: 46, seed: 4 }) + B([[14, 45], [26, 45], [36, 45.5], ...spiral(38, 51.5, 6.4, 1.6, -1.3, 0.9, 8)], [0.5, 2.6, 3.6, 3.2, 2.6, 2, 1.4, 0.6], { n: 40, seed: 7 }),
  rudra: () => B([[39, 5], [30, 17], [22, 30], [33, 30]], [0.5, 4.6, 5.2, 3.4], { n: 24 }) + B([[33, 29], [43, 29.5], [34, 43], [24, 59]], [3.2, 4.8, 4.6, 0.4], { n: 24, seed: 2 }) + B(arc(32, 32, 27, 200, 262), [0.3, 2.2, 0.3]) + B(arc(32, 32, 27, 20, 82), [0.3, 2.2, 0.3]),
  lotus: () => lotus(8, 10, 27, 6, 1.9) + '<circle cx="32" cy="32" r="3.2"/>',
  diya: () => B([[9, 39], [18, 49], [32, 52.5], [46, 49], [55, 39]], [0.6, 5.5, 8, 5.5, 0.6], { n: 26 }) + B([[9, 39], [32, 42.5], [55, 39]], 2, { n: 18 }) + `<g class="fl">${B([[32, 39], [25.5, 31], [29, 22], [33, 10]], [1, 4.6, 3.4, 0.4], { n: 20 })}${B([[32, 39], [38.5, 32], [37, 24], [33, 10]], [1, 4.2, 2.8, 0.4], { n: 20 })}</g>`,
  hand: () => [[[21, 41], [16, 31], [13, 24]], [[26, 35], [23.5, 20], [23, 11]], [[32, 34], [32, 17], [32, 7]], [[38, 35], [40, 20], [41, 12]], [[43, 40], [50, 32], [54, 27]]].map((p, i) => B(p, i === 0 || i === 4 ? [4.6, 4.4, 3.2] : [5, 4.6, 3.4], { n: 12 })).join('') + B([[21, 40], [24, 51], [32, 56], [40, 51], [43, 40]], [3, 5.5, 7, 5.5, 3], { n: 22 }) + B([[24, 41], [32, 44.5], [40, 41]], 1.8, { n: 12 }),
  strike: () => B([[10, 48], [22, 36], [38, 20], [55, 9]], [0.4, 5, 7.5, 0.6], { n: 24 }) + B([[22, 54], [35, 45], [47, 31], [53, 20]], [0.3, 2.6, 2.6, 0.3], { n: 20 }),
  heavy: () => B([[46, 7], [38, 18], [33, 30], [32, 43]], [0.6, 5, 8.5, 5], { n: 22 }) + B([[8, 52], [20, 49], [32, 50], [44, 49], [56, 52]], [0.4, 3, 4.4, 3, 0.4], { n: 24 }) + B([[20, 43], [13, 36]], [3, 0.5], { n: 6 }) + B([[44, 43], [51, 36]], [3, 0.5], { n: 6 }),
  dodge: () => B([[54, 20], [42, 15], [26, 18], [14, 33], [11, 45]], [0.4, 3.6, 6.4, 5, 1.6], { n: 28 }) + B([[3, 35], [10.5, 47], [22, 39]], [0.6, 4.4, 0.6], { n: 16 }) + B([[56, 32], [44, 28], [33, 33], [27, 42]], [0.3, 2, 2.6, 0.4], { n: 18 }),
  jump: () => B([[32, 50], [31.4, 34], [32, 20], [32, 6]], [0.6, 4.6, 7, 0.6], { n: 24 }) + B([[14, 27], [23, 17], [32, 6]], [0.4, 4.8, 1.4], { n: 16 }) + B([[50, 27], [41, 17], [32, 6]], [0.4, 4.8, 1.4], { n: 16, seed: 4 }) + B([[11, 57], [32, 53], [53, 57]], [0.4, 3.6, 0.4], { n: 20 }),
  guard: () => B(arc(32, 34, 24, 200, 340), [0.6, 4, 7.4, 4, 0.6], { n: 30 }) + B(arc(32, 37, 15, 200, 340), [0.4, 2.2, 3, 2.2, 0.4], { n: 24 }) + B([[32, 30], [32, 54]], [4.6, 3.2, 0.6], { n: 12 }),
  aim: () => { const p = [[13, 10], [7, 21], [8, 32], [15, 39]], w = [0.5, 3.6, 4.4, 0.6]; return B(p, w) + B(mir(p), w) + B(flip(p).map(([x, y]) => [x + 2, y + 1]), w) + B(mir(flip(p).map(([x, y]) => [x + 2, y + 1])), w) + '<circle cx="32" cy="32" r="3.4"/>'; },
  recall: () => B(arc(32, 33, 21, -60, 190, 14), [0.5, 2.6, 4.4, 5.4, 4.4, 2], { n: 40 }) + B([[3, 32], [10.4, 42], [20, 33.6]], [0.6, 4.6, 0.6], { n: 14 }) + B([[43, 13], [52, 4]], [4.2, 0.5], { n: 8 }) + B([[40, 9.5], [44, 4]], [2.4, 0.4], { n: 6 }) + B([[46.5, 16], [53, 12.5]], [2.4, 0.4], { n: 6 }),
  pause: () => B([[24, 14], [23.4, 32], [24, 50]], [2.4, 5.4, 2], { n: 14 }) + B([[40, 14], [40.6, 32], [40, 50]], [2.4, 5.4, 2], { n: 14, seed: 4 }),
  sun: () => B(arc(32, 32, 11, 0, 360, 18), 2.4, { n: 40 }) + Array.from({ length: 12 }, (_, i) => { const a = (i / 12) * TAU, c = Math.cos(a), s = Math.sin(a), l = i % 2 ? 24 : 28; return B([[32 + 16 * c, 32 + 16 * s], [32 + l * c, 32 + l * s]], [3.4, 0.5], { n: 6 }); }).join(''),
  lock: () => B(arc(32, 27, 9, 180, 360), 3) + B([[18, 29], [46, 29]], 3.4) + B([[19, 29], [21, 50], [32, 54], [43, 50], [45, 29]], 3, { n: 28 }) + '<circle cx="32" cy="40" r="2.8"/>',
  phone: () => '<path fill="none" stroke="currentColor" stroke-width="2.4" d="M11 19.5Q11 16 14.5 16h35Q53 16 53 19.5v25Q53 48 49.5 48h-35Q11 48 11 44.5Z"/><circle cx="47.6" cy="32" r="1.7"/>' + B(arc(32, 32, 30, 212, 262), [0.4, 2.4, 0.4]) + B([[21, 1], [28.5, 2.2], [24, 8.6]], [0.5, 2.6, 0.5], { n: 10 }),
  broken: () => { const p = [[32, 23], [25.5, 19.5], [21.5, 13.5], [24, 7.5], [29.8, 2.6]], w = [2.4, 4.4, 4.8, 3.4, 0.5]; return `<g transform="rotate(-14 32 20) translate(-5 -3)">${B(p, w, { n: 20 })}${B(mir(p), w, { n: 20 })}${B([[32, 22], [32, 30]], [3.4, 5.6], { n: 6 })}</g><g transform="rotate(9 32 44) translate(5 3)">${B(flip(p), w, { n: 20 })}${B(mir(flip(p)), w, { n: 20 })}${B([[32, 34], [32, 42]], [5.6, 3.4], { n: 6 })}</g>`; },
};
const cache = new Map();
export function svg(name, cls = '') {
  let body = cache.get(name); if (body === undefined) cache.set(name, (body = ICONS[name]?.() ?? ''));
  return `<svg class="ic ic-${name}${cls ? ' ' + cls : ''}" viewBox="0 0 64 64" aria-hidden="true" focusable="false">${body}</svg>`;
}
/** A flower whose petals can fall: the lock-on mark. */
export const lotusMark = (n = 8) => `<svg class="ic" viewBox="0 0 64 64" aria-hidden="true">${lotus(n, 13.5, 30, 5.6, 1.9)}</svg>`;
/** The palm reticle: four prongs that close on what they will hit. */
export function reticleMark() {
  const p = [[19, 21], [14.5, 26], [14.5, 32], [20, 37]].map(([x, y]) => [x + 2, y - 1.5]), one = B([[22, 13], [14.5, 19], [13, 28]], [0.4, 2.6, 0.5], { n: 14, wob: 0 });
  return `<svg class="ic" viewBox="0 0 64 64" aria-hidden="true">${[0, 90, 180, 270].map((a) => `<g transform="rotate(${a} 32 32)"><g class="pr">${one}</g></g>`).join('')}<circle class="dot" cx="32" cy="32" r="1.9"/></svg>`;
}

// ------------------------------------------------------------------------------------------------ device glyphs, drawn inline
const shape = { '✕': 'M24 24L40 40M40 24L24 40', '○': 'M32 22.5a9.5 9.5 0 1 0 .01 0Z', '□': 'M23.5 23.5h17v17h-17Z', '△': 'M32 21.5L42 39H22Z' };
export function glyphSvg(kind, which) {
  if (kind === 'mouse') { const L = 'M20 27V21Q20 8 31 8V27Z', R = 'M44 27V21Q44 8 33 8V27Z'; return `<svg class="gs" viewBox="14 4 36 56" aria-hidden="true"><path class="o" d="M19 21Q19 7 32 7T45 21V43Q45 57 32 57T19 43Z"/><path class="o" d="M19 27.5H45M32 7V27.5"/>${which === 0 ? `<path class="on" d="${L}"/>` : which === 2 ? `<path class="on" d="${R}"/>` : which === 1 ? '<rect class="on" x="29" y="13" width="6" height="11" rx="3"/>' : which === 'move' ? '<path class="o" d="M32 34V50M24 42H40"/>' : `<path class="on" d="M19 ${which === 3 ? 38 : 30}v6h4v-6Z"/>`}</svg>`; }
  if (kind === 'dpad') { const arm = { 12: 'M26 26V12Q26 9 29 9H35Q38 9 38 12V26L32 32Z', 13: 'M26 38V52Q26 55 29 55H35Q38 55 38 52V38L32 32Z', 14: 'M26 26H12Q9 26 9 29V35Q9 38 12 38H26L32 32Z', 15: 'M38 26H52Q55 26 55 29V35Q55 38 52 38H38L32 32Z' }; return `<svg class="gs" viewBox="4 4 56 56" aria-hidden="true">${[12, 13, 14, 15].map((k) => `<path class="${k === which ? 'on' : 'o'}" d="${arm[k]}"/>`).join('')}</svg>`; }
  if (kind === 'shape') return `<svg class="gs" viewBox="8 8 48 48" aria-hidden="true"><circle class="o" cx="32" cy="32" r="21"/><path class="o b" d="${shape[which]}"/></svg>`;
  if (kind === 'stick') return `<svg class="gs" viewBox="6 6 52 52" aria-hidden="true"><circle class="o" cx="32" cy="32" r="23"/><circle class="on" cx="32" cy="32" r="12"/>${which === 'press' ? '<path class="o" d="M25 11.5l7 5.5 7-5.5"/>' : ''}</svg>`;
  if (kind === 'run') return '<svg class="gs" viewBox="6 2 52 56" aria-hidden="true"><circle class="o" cx="32" cy="37" r="18"/><path class="o" d="M32 41V31"/><circle class="on" cx="32" cy="17" r="11.5"/></svg>'; // the knob, pushed over the edge of its ring
  if (kind === 'drag') return '<svg class="gs" viewBox="2 12 60 40" aria-hidden="true"><circle class="on" cx="32" cy="32" r="10.5"/><path class="o" d="M14 23L6 32L14 41M50 23L58 32L50 41"/></svg>'; // a fingertip, and where it goes
  return '';
}

/** A long, dry brush stroke as a CSS image (for ::after underlines). */
export function inkLine(seed = 1, color = '#c8371f') {
  const pts = Array.from({ length: 11 }, (_, i) => [3 + i * 39.4, 8 + hash(i, seed) * 1.5]), d = brush(pts, (t) => (0.6 + 5.4 * Math.pow(Math.sin(Math.PI * Math.min(0.97, 0.04 + t * 0.9)), 0.6)) * (1 - t * 0.55), { n: 70, wob: 0.34, seed });
  const dry = Array.from({ length: 5 }, (_, i) => `<path d="${brush([[250 + i * 24, 6.2 + hash(i, 5) * 2.4], [292 + i * 21, 6.8 + hash(i, 6) * 2.4]], 0.8)}" fill="#000"/>`).join(''); // streaks where the brush runs dry
  const s = `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 400 16' preserveAspectRatio='none'><mask id='m'><rect width='400' height='16' fill='#fff'/>${dry}</mask><path mask='url(#m)' fill='${color}' d='${d}'/></svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(s)}")`;
}

// ------------------------------------------------------------------------------------------------ loading motif
/** Trikakud, the serpent asleep around it, and seven river beds that fill as the game arrives. set(k) draws them; cheap enough for every progress event. */
export class Motif {
  constructor() {
    const W = 640, H = 560, el = document.createElement('div'); el.className = 'motif'; this.el = el;
    let back = '', front = '', mount = '';
    const C = 320, bands = [{ y: 318, rx: 238, ry: 50, w: 38 }, { y: 272, rx: 186, ry: 38, w: 32 }, { y: 232, rx: 138, ry: 28, w: 26 }, { y: 197, rx: 96, ry: 19, w: 20 }];
    const ring = (b, a0, a1, n, k = 0) => arc(C, b.y, b.rx, a0, a1, n, b.ry).map(([x, y]) => [x, y + k]);
    // the far side of the coils
    for (const b of bands) { const o = ring(b, 180, 360, 22, -b.w / 2), i = ring(b, 180, 360, 22, b.w / 2); back += `<path class="ln s" d="${brush(o, 1.5, { n: 60 })}${brush(i, 1.5, { n: 60 })}"/>`; }
    // the mountain: three horns, with the folded strata that manuscript painters use for rock
    const ridge = [[70, 360], [104, 306], [133, 258], [160, 224], [182, 178], [203, 152], [219, 181], [236, 199], [252, 176], [275, 120], [296, 70], [318, 30], [338, 66], [362, 124], [385, 178], [402, 194], [421, 168], [443, 140], [466, 176], [489, 226], [514, 262], [538, 304], [548, 322]];
    mount += `<path class="bg" d="M${ridge.map((p) => p.map(r1).join(' ')).join('L')}Z"/><path class="ln m" d="${brush(ridge, (t) => 1.4 + 1.9 * Math.abs(Math.sin(t * 15)), { n: 130, wob: 0.3 })}"/>`;
    for (const [px, py, hw, n, lean] of [[203, 152, 8, 5, -2], [318, 30, 9, 9, 1], [443, 140, 8, 5, 2]]) for (let i = 1; i <= n; i++) { const y = py + i * (n > 6 ? 20 : 21), w = hw * i * 1.02; mount += `<path class="ln m f" style="opacity:${(0.62 - i * 0.05).toFixed(2)}" d="${brush([[px - w + lean * i, y + w * 1.12], [px - w * 0.42 + lean * i, y + w * 0.34], [px + lean * i * 0.6, y - 2], [px + w * 0.46 + lean * i, y + w * 0.3], [px + w + lean * i, y + w * 1.12]], [0.3, 1.4, 2, 1.4, 0.3], { n: 26, seed: i })}"/>`; }
    // the near side, over the rock
    const body = (b, a0, a1, first) => {
      const n = 30, o = ring(b, a0, a1, n, -b.w / 2), i = ring(b, a0, a1, n, b.w / 2); let s = `<path class="bg" d="M${o.concat([...i].reverse()).map((p) => p.map(r1).join(' ')).join('L')}Z"/><path class="ln s" d="${brush(o, [0.8, 2, 2.4, 2, 0.8], { n: 80 })}${brush(i, [0.8, 2.8, 3.4, 2.8, 0.8], { n: 80, seed: 4 })}"/>`;
      const step = first ? 2.5 : 3.1; for (let a = a0 + step * 1.5, k = 0; a < a1 - step; a += step, k++) { const c = Math.cos((a * Math.PI) / 180), sn = Math.sin((a * Math.PI) / 180), x = C + b.rx * c, y = b.y + b.ry * sn, h = b.w / 2, lean = -c * 7; for (const [u0, u1] of [[-0.78, -0.28], [-0.22, 0.28], [0.34, 0.8]]) { const d = (k % 2) * 0.14; s += `<path class="ln t" d="${brush([[x + lean * u0 - 3, y + h * (u0 + d)], [x + lean * u0 + 2.6, y + h * ((u0 + u1) / 2 + d)], [x + lean * u1 - 3, y + h * Math.min(0.92, u1 + d)]], 1.15, { n: 8, wob: 0 })}"/>`; } }
      return s;
    };
    for (let i = 3; i >= 1; i--) front += body(bands[i], 2, 178, false); front += body(bands[0], 2, 150, true);
    // his head, laid down. The eye is closed: he is not evil, he is tired.
    const hx = 92, hy = 330, H2 = (x, y) => [hx + x, hy + y], top = [H2(36, 0), H2(18, -9), H2(0, -13), H2(-20, -9), H2(-42, 2), H2(-58, 12), H2(-62, 20)], low = [H2(-62, 20), H2(-50, 27), H2(-26, 30), H2(0, 33), H2(24, 38), H2(44, 42)];
    front += `<path class="bg" d="M${spline(top, 20).concat(spline(low, 20)).map((p) => p.map(r1).join(' ')).join('L')}Z"/><path class="ln s" d="${brush(top, [1, 2.6, 3.4, 3, 2.6, 2.4, 1.6], { n: 34 })}${brush(low, [1.6, 2.6, 3, 2.6, 2, 0.8], { n: 30 })}"/>`;
    front += `<path class="ln s" d="${brush([H2(-61, 19), H2(-40, 19), H2(-16, 22), H2(2, 20)], [1, 1.8, 1.8, 0.4], { n: 18 })}${brush([H2(-20, 1), H2(-13, 6), H2(-4, 5), H2(2, 0)], [0.5, 2.6, 2.6, 0.5], { n: 16 })}${brush([H2(-22, -4), H2(-8, -7), H2(6, -3)], [0.3, 1.5, 0.3], { n: 12 })}${brush([H2(-52, 11), H2(-49, 14)], 1.8, { n: 5 })}${brush([H2(6, -12), H2(20, -24), H2(40, -30)], [3.6, 2.6, 0.4], { n: 14 })}${brush([H2(-4, -13), H2(6, -22), H2(20, -27)], [2.6, 1.8, 0.3], { n: 12 })}"/>`;
    // seven beds. Water fills them from the middle outwards.
    this.beds = []; let beds = '', water = '';
    for (let i = 0; i < 7; i++) {
      const u = i - 3, x0 = C + u * 40, a = ((90 - u * 11.5) * Math.PI) / 180, y0 = 318 + 50 * Math.sin(a) + 24, x1 = C + u * 79, pts = [], n = 8; for (let k = 0; k <= n; k++) { const t = k / n, e = t * t * (3 - 2 * t); pts.push([x0 + (x1 - x0) * e + Math.sin(t * 7.4 + i * 1.9) * (4 + 7 * t), y0 + (512 - Math.abs(u) * 9 - y0) * t]); }
      // each mouth curls into itself, as painters draw a wave
      const e = pts[n], o = pts[n - 1], dir = u < 0 ? 1 : -1; let hd = Math.atan2(e[1] - o[1], e[0] - o[0]), x = e[0], y = e[1]; for (let k = 1; k <= 13; k++) { hd += dir * (0.2 + k * 0.045); const st = 7.4 - k * 0.38; x += Math.cos(hd) * st; y += Math.sin(hd) * st; pts.push([x, y]); }
      this.beds.push(pts); const P = pts.slice(0, n + 1);
      for (let k = 0; k < 15; k++) { const s = spline(P, 60), q = s[2 + k * 4], z = s[Math.min(60, 4 + k * 4)]; beds += `<path class="ln d" d="M${q.map(r1).join(' ')}L${z.map(r1).join(' ')}"/>`; }
      water += '<path class="ln w"/><path class="ln w v"/>';
    }
    el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" aria-hidden="true">${back}${mount}${front}<g>${beds}</g><g>${water}</g></svg>`;
    this.w = [...el.querySelectorAll('.w')]; this.k = -1; this.set(0);
  }
  /** k 0..1: how much has really arrived. */
  set(k) {
    k = Math.min(1, Math.max(0, k)); if (Math.abs(k - this.k) < 0.0015 && k < 1) return; this.k = k; const order = [3, 2, 4, 1, 5, 0, 6];
    order.forEach((i, n) => { const e = Math.min(1, Math.max(0, k * 7 - n)), pts = this.beds[i]; this.w[i * 2].setAttribute('d', brush(pts, [1.2, 3.2, 4.4, 5, 4.6, 3.4, 2, 0.5], { n: 96, end: e, seed: i })); this.w[i * 2 + 1].setAttribute('d', e > 0.2 ? brush(pts.slice(1, 8).map(([x, y]) => [x + 7, y + 4]), [0.3, 1.4, 1.6, 0.4], { n: 30, end: Math.min(1, (e - 0.2) / 0.8), seed: i + 8 }) : ''); });
  }
}
