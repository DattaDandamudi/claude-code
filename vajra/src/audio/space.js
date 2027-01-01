// The places she hears: generated impulse responses, and which one applies where.
// Each response is written sample by sample once: early reflections from the real size of the room, then noise whose treble dies before its bass.
import { TEMPLE, ZONES, chapterAt } from '../world/layout.js';
//        seconds   early: [ms, gain]...   low and high decay (s)   level: energy in dB against the dry sound   predelay   width   ring: resonant notes of the room
const P = {
  open: { len: 0.9, early: [[23, 0.22], [41, 0.16], [67, 0.1]], lo: 0.5, hi: 0.28, level: -16, pre: 0.012 },                                     // scrub and mud walls at a distance
  rim: { len: 1.6, early: [[31, 0.25], [58, 0.2], [143, 0.16]], lo: 1.3, hi: 0.7, level: -13.5, pre: 0.02 },                                       // stone pavilions round an opening
  well: { len: 3.6, early: [[18, 0.5], [35, 0.42], [52, 0.36], [88, 0.3], [123, 0.25], [158, 0.2]], lo: 3.4, hi: 1.5, level: -5, pre: 0.016, ring: [58, 87, 131] },   // 24 m of cut stone with water for a floor
  hall: { len: 2.8, early: [[11, 0.5], [19, 0.45], [29, 0.4], [43, 0.32], [61, 0.25]], lo: 2.6, hi: 1.3, level: -7, pre: 0.01, ring: [73, 110] },       // pillared granite
  forge: { len: 2.2, early: [[13, 0.5], [27, 0.4], [39, 0.3]], lo: 2.2, hi: 0.6, level: -8.5, pre: 0.012, ring: [46, 69] },                                 // hot air swallows the treble
  summit: { len: 2.9, early: [[212, 0.3], [487, 0.2], [905, 0.12], [1360, 0.07]], lo: 2.2, hi: 0.5, level: -11.5, pre: 0.09 },                              // nothing near; three peaks answer late
  coil: { len: 1.9, early: [[9, 0.55], [14, 0.5], [23, 0.45], [37, 0.3]], lo: 1.9, hi: 0.35, level: -4.5, pre: 0.006, ring: [41, 62, 93] },              // inside a living wall
};
export const SPACES = Object.keys(P);
const cache = new WeakMap();
function* make(ctx, name) {
  const p = P[name], STEP = 4096;
  const sr = ctx.sampleRate, n = Math.ceil(p.len * sr), b = ctx.createBuffer(2, n, sr), pre = Math.floor(p.pre * sr); let seed = 7 + name.length * 131 + name.charCodeAt(0); const R = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2147483648 - 1; };
  for (let c = 0; c < 2; c++) {
    const d = b.getChannelData(c); let lo = 0, hi = 0, w = 0, e = 0; const kl = Math.exp(-6.9 / (p.lo * sr)), kh = Math.exp(-6.9 / (p.hi * sr)), a = 1 - Math.exp(-2 * Math.PI * 900 / sr), h = 1 - Math.exp(-2 * Math.PI * 7500 / sr); let gl = 1, gh = 1;
    for (let i = pre; i < n; i++) { if (i % STEP === 0) yield; const x = R(); w += h * (x - w); lo += a * (w - lo); hi = w - lo; const t = (i - pre) / sr, in_ = t < 0.03 ? t / 0.03 : 1, out = Math.min(1, (n - i) / (sr * 0.2)); d[i] = (lo * 2.6 * gl + hi * gh) * in_ * out * 0.055; gl *= kl; gh *= kh; }
    for (const [ms, g] of p.early) { const i = Math.floor((ms * (c ? 1.07 : 0.97)) * sr / 1000), q = Math.ceil(sr * 0.0012); for (let j = 0; j < q * 3 && i + j < n; j++) d[i + j] += (R() * 0.5 + 0.5 * Math.cos(j / q * 2.2)) * Math.exp(-j / q) * g * 0.5; }
    if (p.ring) for (const f of p.ring) { const k = Math.exp(-6.9 / (p.lo * sr)); let g = 0.012; const ph = c * 0.7 + f, om = 2 * Math.PI * f / sr; for (let i = pre; i < n; i++) { if (i % STEP === 0) yield; d[i] += Math.sin(om * i + ph) * g * Math.min(1, (i - pre) / (sr * 0.02)); g *= k; } }
    for (let i = 0; i < n; i++) e += d[i] * d[i]; yield; const k = 10 ** (p.level / 20) / Math.sqrt(e); for (let i = 0; i < n; i++) d[i] *= k;
  }
  return b;
}
/** The response of a place. With a budget (ms) the work is spread over calls and the answer is null until it is done: generating one costs 20 to 100 ms, too much for one frame. */
export function impulse(ctx, name, budget = Infinity) {
  let m = cache.get(ctx); if (!m) cache.set(ctx, m = {}); if (m[name]?.length) return m[name]; if (!P[name]) return null; const g = m[name] ||= make(ctx, name), t = performance.now();
  for (;;) { const r = g.next(); if (r.done) return m[name] = r.value; if (performance.now() - t > budget) return null; }
}
const box = (b, p, m = 0.8) => !!b && p.x > b.x0 - m && p.x < b.x1 + m && p.z < b.z0 + m && p.z > b.z1 - m;
/** Which space holds this position. */
export function spaceAt(pos, inside = false) {
  if (inside) return 'coil'; const c = chapterAt(pos.z); if (c === 1) return 'open';
  if (c === 2) { const B = ZONES.baori; return Math.abs(pos.z - B.z) < B.half + 2 && Math.abs(pos.x - B.x) < B.half + 2 && pos.y < B.y - 2.5 ? 'well' : 'rim'; }
  if (c === 3) { const T = TEMPLE, f = T.forge; if (Math.abs(pos.x - f.x) < f.half + 1 && Math.abs(pos.z - f.z) < f.half + 1) return 'forge'; return box(T.hallWest, pos) || box(T.hallEast, pos) || box(T.mahamandapa, pos) ? 'hall' : 'rim'; }
  return pos.y > 50 ? 'summit' : 'open';
}
