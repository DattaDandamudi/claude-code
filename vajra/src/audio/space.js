// The places she hears: generated impulse responses, and which one applies where.
// Each response is written sample by sample once: early reflections from the real size of the room, then noise whose treble dies before its bass.
import { TEMPLE, ZONES, chapterAt } from '../world/layout.js';
//        seconds   early: [ms, gain]...   low and high decay (s)   level: how loud a held note between 200 and 2000 Hz comes back, in dB against the dry sound   cut: nothing comes back below (Hz)
//        predelay   width   ring: notes the room holds on to   hold: how loud those come back, dB
// (Until wave 3 the level was the energy of the whole response. Its low notes came back 13 to 40 dB louder than they went in: a roar in the well stood 19 dB over full scale in front of the limiter.)
const P = {
  open: { len: 0.9, early: [[23, 0.22], [41, 0.16], [67, 0.1]], lo: 0.5, hi: 0.28, level: -13, cut: 160, pre: 0.012 },                                     // scrub and mud walls at a distance
  rim: { len: 1.6, early: [[31, 0.25], [58, 0.2], [143, 0.16]], lo: 1.3, hi: 0.7, level: -9.5, cut: 140, pre: 0.02 },                                       // stone pavilions round an opening
  well: { len: 3.6, early: [[18, 0.5], [35, 0.42], [52, 0.36], [88, 0.3], [123, 0.25], [158, 0.2]], lo: 3.4, hi: 1.5, level: -3, cut: 95, pre: 0.016, ring: [87, 131], hold: 0 },   // 24 m of cut stone with water for a floor
  hall: { len: 2.8, early: [[11, 0.5], [19, 0.45], [29, 0.4], [43, 0.32], [61, 0.25]], lo: 2.6, hi: 1.3, level: -5, cut: 110, pre: 0.01, ring: [110, 147], hold: -3 },       // pillared granite
  forge: { len: 2.2, early: [[13, 0.5], [27, 0.4], [39, 0.3]], lo: 2.2, hi: 0.6, level: -6, cut: 90, pre: 0.012, ring: [69, 103], hold: -3 },                                 // hot air swallows the treble
  summit: { len: 2.9, early: [[212, 0.3], [487, 0.2], [905, 0.12], [1360, 0.07]], lo: 2.2, hi: 0.5, level: -8, cut: 75, pre: 0.09 },                              // nothing near; three peaks answer late
  coil: { len: 1.9, early: [[9, 0.55], [14, 0.5], [23, 0.45], [37, 0.3]], lo: 1.9, hi: 0.35, level: -2, cut: 65, pre: 0.006, ring: [62, 93], hold: 1 },              // inside a living wall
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
    { const a = Math.exp(-2 * Math.PI * p.cut / sr); let x1 = 0, y1 = 0, x2 = 0, y2 = 0; for (let i = 0; i < n; i++) { if (i % (STEP * 4) === 0) yield; const x = d[i]; y1 = a * (y1 + x - x1); x1 = x; y2 = a * (y2 + y1 - x2); x2 = y1; d[i] = y2; } }
    const NOTES = 24; for (let q = 0; q < NOTES; q++) { const w = 2 * Math.cos(2 * Math.PI * 200 * 10 ** ((q + 0.5) / NOTES) / sr); let s1 = 0, s2 = 0; for (let i = 0; i < n; i++) { const s0 = d[i] + w * s1 - s2; s2 = s1; s1 = s0; } e += (s1 * s1 + s2 * s2 - w * s1 * s2) / NOTES; if (q % 4 === 3) yield; } // what a held note gets back, over the decade from 200 Hz
    const k = 10 ** (p.level / 20) / Math.sqrt(e); for (let i = 0; i < n; i++) d[i] *= k;
    if (p.ring) for (const f of p.ring) { const r = 6.9 / (p.lo * sr), k2 = Math.exp(-r), ph = c * 0.7 + f, om = 2 * Math.PI * f / sr; let g = 10 ** (p.hold / 20) * 2 * r; for (let i = pre; i < n; i++) { if (i % STEP === 0) yield; d[i] += Math.sin(om * i + ph) * g * Math.min(1, (i - pre) / (sr * 0.02)); g *= k2; } }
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
