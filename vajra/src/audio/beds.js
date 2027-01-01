// What the world does when nobody is looking: beds by mood and place, fires that are really there, birds, drops and gusts that never repeat on a grid.
import { spaceAt, impulse } from './space.js';
const B = { // mood -> bed levels
  ch1_dusk: { dust: 0.9, insects: 0.75 }, ch1_ritual: { dust: 0.45, insects: 0.5, night: 0.35 }, ch2_bluehour: { night: 0.9, dust: 0.4, insects: 0.2 }, ch2_depths: { night: 0.6, dust: 0.2 }, ch3_night: { night: 0.85, dust: 0.25 }, ch3_forge: { night: 0.5 },
  ch4_climb: { height: 1 }, ch4_storm: { storm: 0.95, height: 0.3 }, ch4_yawn: { storm: 0.5, hall: 0.5 }, ch4_sandhya: { height: 0.4, dust: 0.3 }, ch4_release: { falls: 0.45, river: 0.5, morning: 0.6, dust: 0.1 }, credits: { river: 0.8, morning: 1 } };
const IN = { well: { well: 1, night: 0.25, dust: 0.1, insects: 0.1 }, hall: { hall: 1, night: 0.2, dust: 0.1 }, forge: { forge: 1, hall: 0.5, night: 0 }, coil: { coil: 1, storm: 0.15, height: 0.1, hall: 0 } };      // inside a place: its own bed, and what is left of outdoors
const LIFE = { // mood -> [id, mean seconds, gain, min distance, max distance, height]
  ch1_dusk: [['koel', 34, 0.7, 45, 110, 8], ['peacock', 75, 0.5, 70, 150, 4], ['kite', 48, 0.6, 50, 120, 45], ['gust', 15, 0.5, 8, 22, 1], ['leaf_rustle', 11, 0.7, 5, 14, 2]], ch1_ritual: [['leaf_rustle', 20, 0.5, 6, 14, 2], ['owl', 55, 0.5, 40, 90, 8]],
  ch2_bluehour: [['owl', 32, 0.8, 30, 80, 7], ['gust', 20, 0.4, 8, 22, 1], ['leaf_rustle', 22, 0.5, 6, 14, 1]], ch3_night: [['owl', 46, 0.6, 35, 90, 9], ['gust', 24, 0.35, 10, 26, 3]], ch4_climb: [['gust', 5.5, 1, 6, 20, 2], ['debris_small', 21, 0.5, 7, 24, 5]], ch4_storm: [['gust', 4.5, 1, 8, 24, 3]], ch4_yawn: [['gust', 8, 0.7, 8, 24, 3]],
  ch4_sandhya: [['gust', 12, 0.5, 10, 24, 2]], ch4_release: [['koel', 16, 0.8, 30, 90, 8], ['peacock', 30, 0.7, 50, 120, 4], ['drip', 1.2, 0.5, 3, 10, 1]], credits: [['koel', 14, 0.8, 30, 90, 8], ['peacock', 26, 0.7, 50, 120, 4], ['leaf_rustle', 14, 0.5, 5, 14, 2]] };
const PLACE = { well: [['drip', 1.7, 0.9, 4, 16, 3], ['drip', 5, 1, 2, 7, 2]], hall: [['drip', 9, 0.6, 6, 16, 5], ['gust', 30, 0.3, 12, 25, 4]], forge: [['slag', 3.2, 0.8, 7, 16, -1]], coil: [['slag', 6, 0.5, 6, 14, 0]] };
export class Beds {
  constructor(A) { this.A = A; this.on = {}; this.mood = 'ch1_dusk'; this.rain = 0; this.green = 0; this.space = ''; this.emit = new Map(); this.next = new Map(); this.t = 0; this.scan = 0; this.hold = false; this.tmp = []; }
  want() {
    const p = this.space, m = { ...(B[this.mood] || B.ch1_dusk) }, i = IN[p]; if (i) { for (const k in m) m[k] *= i[k] ?? 0.2; for (const k in i) m[k] = Math.max(m[k] || 0, B[this.mood]?.[k] ? m[k] : i[k]); for (const k of ['well', 'hall', 'forge', 'coil']) if (i[k]) m[k] = i[k]; }
    if (this.green > 0.05 && !i) { m.morning = Math.max(m.morning || 0, this.green * 0.7); m.river = Math.max(m.river || 0, this.green * 0.6); if (m.dust) m.dust *= 1 - this.green * 0.8; } const r = this.rain, roof = i ? 0.35 : 1; if (r > 0.02) { m.rain = Math.min(1, r * 1.6) * (1 - Math.max(0, r - 0.55) * 1.4) * roof; if (r > 0.45) m.downpour = Math.min(1, (r - 0.45) * 1.8) * roof; for (const k of ['insects', 'night']) if (m[k]) m[k] *= 1 - r * 0.8; } return m;
  }
  update(dt) {
    const A = this.A, G = A.G; if (!A.ctx) return; this.t += dt; if ((this.scan -= dt) <= 0) { this.scan = 0.4; this._scan(); }
    const live = !this.hold && A.worldOn; for (const k in this.on) { const b = this.on[k]; b.g += (b.to - b.g) * Math.min(1, dt / 1.1); if (b.h) b.h.set({ gain: b.g }); if (b.to === 0 && b.g < 0.004) { b.h?.stop(0.2); b.idle = (b.idle || 0) + dt; if (b.idle > 12) { A.banks.drop('amb_' + k); delete this.on[k]; } else b.h = null; } else b.idle = 0; }
    if (!live) return; this._life(LIFE[this.mood], IN[this.space] ? 0.25 : 1); this._life(PLACE[this.space], 1);
  }
  _scan() {
    const A = this.A, G = A.G, e = A.voices.ears, want = A.worldOn && !this.hold ? this.want() : {}; for (const k in want) if (!this.on[k] && want[k] > 0.01) this.on[k] = { g: 0, to: 0, h: null }; for (const k in this.on) { const b = this.on[k]; b.to = want[k] || 0; if (b.to > 0 && !b.h && A.banks.def('amb_' + k)) b.h = A.loop('amb_' + k, { gain: b.g }); }
    const s = spaceAt(A.me, A.inside); if (s !== this.space) { const ir = impulse(A.ctx, s, A.offline ? Infinity : 1); if (ir) { this.space = s; A.graph.zone(s, ir, 1.2); } }
    // the nearest real fires, lamps and slag carry a loop each
    const L = G.world?.lights?.list, C = { fire: ['fire_loop', 3, 42], diya: ['diya_loop', 4, 13], slag: ['slag_loop', 2, 45] }; if (!L || !A.worldOn) return;
    for (const type in C) { const [id, n, far] = C[type], T = this.tmp; T.length = 0; for (const h of L) if (h.type === type && h.on !== false && h.pos) { const d = Math.hypot(h.pos.x - e.x, h.pos.y - e.y, h.pos.z - e.z); if (d < far) { h._ad = d; T.push(h); } } T.sort((a, b) => a._ad - b._ad); T.length = Math.min(T.length, n); for (const [h, v] of this.emit) if (v.type === type && !T.includes(h)) { v.h.stop(0.5); this.emit.delete(h); } for (const h of T) if (!this.emit.has(h)) { const hd = A.loop(id, { pos: h.pos, gain: type === 'fire' ? Math.min(1.2, 0.55 + (h.size || 1) * 0.25) : 1, fade: 0.5, rate: 0.92 + Math.random() * 0.16 }); this.emit.set(h, { h: hd, type }); } }
  }
  _life(list, k) { if (!list) return; const A = this.A, e = A.voices.ears; for (const it of list) { const [id, mean, g, a, b, y] = it; let t = this.next.get(it); if (t === undefined) { this.next.set(it, this.t + Math.random() * mean); continue; } if (this.t < t) continue; this.next.set(it, this.t + mean * (0.35 + 1.3 * Math.random())); if (Math.random() > k) continue; const th = Math.random() * 6.283, d = a + (b - a) * Math.random(), p = { x: e.x + Math.cos(th) * d, y: A.me.y + y * (0.6 + 0.8 * Math.random()), z: e.z + Math.sin(th) * d }; A.voices.start(id, { pos: p, gain: g, bus: 'ambience' }); } }
  clear() { for (const k in this.on) this.on[k].h?.stop(0.4); this.on = {}; for (const v of this.emit.values()) v.h.stop(0.3); this.emit.clear(); this.next.clear(); }
}
