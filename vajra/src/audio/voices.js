// Voices: pick a take, place it, let it go. Limits, stealing, distance, occlusion, doppler, slow time.
import { db } from './graph.js';
const C = 343, MAX = 46, MAXHRTF = 12, AIR = 130;
const TRIM = { boss_vritra_thunder: 0.72, bell_large: 1.55, step_stone: 1.5, step_grass: 1.5, step_dust: 1.4, step_snow: 1.35, step_wood: 1.35, step_gravel: 1.3, step_water: 1.15, step_mud: 1.1 }; // over the bank's own level, found by measuring the mix
const NEAR = 0.8; // every placed sound, against the bank's level
let uid = 0;
export class Voices {
  constructor(A) { this.A = A; this.list = []; this.last = {}; this.bag = {}; this.recent = new Map(); this.counts = {}; this.missing = {}; this.stolen = 0; this.ray = 0; this.ears = { x: 0, y: 0, z: 0 }; this.time = 1; this.hrtf = 0; this.ear = 0.75; }
  /** Every browser brings its own set of ears: the same sound through the HRTF panner comes out up to 7 dB louder in one than in another. Measure it once with a noise and make it as loud as the plain panner. */
  async tune() {
    try {
      const C = window.OfflineAudioContext || window.webkitOfflineAudioContext, sr = 44100, n = 11025, at = [30, -60, 110, -150], run = async (model) => {
        const c = new C(2, n * at.length, sr), b = c.createBuffer(1, n, sr), d = b.getChannelData(0); let s = 7, p = 0; for (let i = 0; i < n; i++) { s = (s * 1664525 + 1013904223) >>> 0; p += 0.2 * (s / 2147483648 - 1 - p); d[i] = p * Math.min(1, (n - i) / 2000); }
        at.forEach((a, i) => { const q = c.createBufferSource(), o = c.createPanner(); q.buffer = b; o.panningModel = model; o.distanceModel = 'linear'; o.rolloffFactor = 0; const x = Math.sin(a * Math.PI / 180) * 4, z = -Math.cos(a * Math.PI / 180) * 4; if (o.positionX) { o.positionX.value = x; o.positionZ.value = z; } else o.setPosition(x, 0, z); q.connect(o).connect(c.destination); q.start(i * n / sr); });
        const r = await (c.startRendering() || new Promise((ok) => { c.oncomplete = (e) => ok(e.renderedBuffer); })); let e = 0; for (const k of [0, 1]) { const x = r.getChannelData(k); for (let i = 0; i < x.length; i++) e += x[i] * x[i]; } return e; };
      const a = await run('equalpower'), b = await run('HRTF'); if (a > 0 && b > 0) this.ear = Math.min(2, Math.max(0.3, Math.sqrt(a / b)));
    } catch { /* keep the guess */ } return this.ear;
  }
  get t() { return this.A.ctx.currentTime; }
  take(id, n) { if (n < 2) return 0; let b = this.bag[id]; if (!b || !b.length) { const last = b?.last ?? -1; b = []; for (let i = 0; i < n; i++) b.push(i); for (let i = n - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } if (b[n - 1] === last) [b[n - 1], b[0]] = [b[0], b[n - 1]]; this.bag[id] = b; } return b.last = b.pop(); } // a shuffled bag: every take once before any comes back, and never twice in a row
  atten(d, D) { const r = D.ref ?? 4, m = D.max ?? 40; if (d >= m) return 0; const g = r / (r + 0.95 * Math.max(0, d - r)), e = d / m; return g * (1 - e * e * e); }
  dist(p) { const e = this.ears, x = p.x - e.x, y = p.y - e.y, z = p.z - e.z; return Math.sqrt(x * x + y * y + z * z); }
  /** opts: pos (Vector3, followed when it is a live object and the sound loops or follow is set), gain, rate, bus, delay, follow, fade */
  start(id, o = {}, loop = false) {
    const A = this.A, D = A.banks.def(id); if (!D) { this.missing[id] = (this.missing[id] || 0) + 1; return null; } const bank = A.banks.b[D.b]; if (!bank?.buf) { A.banks.load(D.b); if (!loop) return null; }
    if (!A.ctx || !bank?.buf) return null; const now = this.t; let t0 = now + (o.delay || 0), pile = 1; const pos = D.sp === 0 ? null : o.pos || null, d = pos ? this.dist(pos) : 0, g3 = pos ? this.atten(d, D) : 1;
    if (!loop) { if (D.cool && !(t0 - (this.last[id] ?? -9) >= D.cool) && t0 >= (this.last[id] ?? -9)) return null; if (pos && g3 <= 0.002) return null;
      if (Math.abs(t0 - (this.last[id] ?? -9)) < 0.03) { if (!pos) return null; const k = this.heap = (this.heapId === id && now - this.heapT < 0.05 ? this.heap : 0) + 1; this.heapId = id; this.heapT = now; t0 += k * 0.022 + Math.random() * 0.014; pile = 0.62; } } // the same sound twice in one frame: one click for the interface, a ragged volley in the world, never a stack of copies
    const G0 = pile * (TRIM[id] || 1) * db(D.g) * (o.gain ?? 1) * (D.gv && !loop ? db((Math.random() * 2 - 1) * D.gv) : 1), hr = !!pos && !A.flat && this.hrtf < MAXHRTF && (D.pri ?? 5) >= 4, k = pos ? NEAR * (hr ? this.ear : 1) : 1, loud = G0 * g3, pri = (D.pri ?? 5) + Math.min(2, loud * 2); if (!this._room(id, D.lim ?? 4, pri)) return null; if (pile === 1) this.last[id] = t0; this.counts[id] = (this.counts[id] || 0) + 1;
    const ctx = A.ctx, src = ctx.createBufferSource(), env = ctx.createGain(), [a, len] = D.s[this.take(id, D.s.length)], at = a + bank.off; src.buffer = bank.buf; const base = (o.rate ?? 1) * (D.rv && !loop ? 1 + (Math.random() * 2 - 1) * D.rv : 1), v = { n: ++uid, id, D, src, env, pos, k, follow: !!(pos && (loop || o.follow || len > 1.2)), live: o.pos, base, rate: base, gain: G0 * k, pri, loop, t0, end: loop ? 1e9 : t0 + len / base, occ: 0, occT: 0, lp: null, pan: null, px: 0, d, dop: 1, ui: D.bus === 'ui' || o.bus === 'ui' || D.sp === 0 && !loop, dead: false };
    src.playbackRate.value = base * (v.ui ? 1 : this.time); let node = src;
    if (pos) { v.lp = ctx.createBiquadFilter(); v.lp.type = 'lowpass'; v.lp.Q.value = 0.4; if (D.occ !== 0 && this.ray > 0 && d > 1.5 && d < 70) { this.ray--; v.occ = v.occT = A.blocked(pos) ? 1 : 0; } v.lp.frequency.value = this._cut(v); node = node.connect(v.lp); }
    const g = v.gain * g3 * (1 - v.occ * 0.42); if (o.fade) { env.gain.setValueAtTime(0, t0); env.gain.linearRampToValueAtTime(g, t0 + o.fade); } else env.gain.value = g; v.cur = g; node.connect(env); const bus = A.graph.bus[o.bus || D.bus || 'sfx'] || A.graph.bus.sfx;
    if (pos && !A.flat) { const p = v.pan = ctx.createPanner(); p.panningModel = hr ? 'HRTF' : 'equalpower'; v.hr = hr; if (hr) this.hrtf++; p.distanceModel = 'linear'; p.rolloffFactor = 0; p.refDistance = 1; p.maxDistance = 1e4; this._place(v, 0); env.connect(p).connect(bus); } else env.connect(bus);
    const wet = (D.rvb ?? 0.5) * (o.wet ?? 1); if (wet > 0 && !v.ui) { const s = v.send = ctx.createGain(); s.gain.value = wet * (pos ? NEAR / k : 1) * (pos ? 0.55 + 0.9 * Math.min(1, d / 30) : 0.5); env.connect(s).connect(A.graph.rev.input); } // the far sound is mostly room
    if (loop) { src.loop = true; src.loopStart = at; src.loopEnd = at + len; src.start(t0, at + Math.random() * len); } else src.start(t0, Math.max(0, at), len);
    src.onended = () => this._free(v); this.list.push(v); return v;
  }
  _room(id, lim, pri) { let n = 0, old = null, low = null; for (const v of this.list) { if (v.dead) continue; if (v.id === id) { n++; if (!old || v.t0 < old.t0) old = v; } if (!v.loop && (!low || v.pri < low.pri || (v.pri === low.pri && v.t0 < low.t0))) low = v; } if (n >= lim) { if (!old || old.loop) return false; this.stop(old, 0.03); this.stolen++; } if (this.list.length >= MAX) { if (!low || low.pri > pri) return false; this.stop(low, 0.03); this.stolen++; } return true; }
  _cut(v) { const k = 19000 / (1 + Math.max(0, v.d - 6) / AIR * 4); return Math.max(260, v.occ > 0 ? k * (1 - v.occ) + 850 * v.occ : k); }
  _place(v, now) { const p = v.pan; if (!p) return; const q = v.pos, e = this.ears; let x = q.x, y = q.y, z = q.z; const near = v.d < 1.2 ? 1 : 0; if (near) { x = e.x + (x - e.x) * v.d; y = e.y + (y - e.y) * v.d; z = e.z - 0.6 + (z - e.z) * v.d; } if (p.positionX) { if (now) { p.positionX.setTargetAtTime(x, now, 0.02); p.positionY.setTargetAtTime(y, now, 0.02); p.positionZ.setTargetAtTime(z, now, 0.02); } else { p.positionX.value = x; p.positionY.value = y; p.positionZ.value = z; } } else p.setPosition(x, y, z); }
  _free(v) { if (v.dead) return; v.dead = true; if (v.hr) this.hrtf--; const i = this.list.indexOf(v); if (i >= 0) this.list.splice(i, 1); try { v.src.disconnect(); v.lp?.disconnect(); v.env.disconnect(); v.pan?.disconnect(); v.send?.disconnect(); } catch { /* already gone */ } v.onfree?.(); }
  stop(v, fade = 0.15) { if (!v || v.dead || v.stopping) return; v.stopping = true; const t = this.t, g = v.env.gain; try { g.cancelScheduledValues(t); g.setValueAtTime(v.cur, t); g.linearRampToValueAtTime(0, t + Math.max(0.005, fade)); v.src.stop(t + Math.max(0.005, fade) + 0.02); } catch { this._free(v); } }
  set(v, { gain, rate, pos } = {}) { if (!v || v.dead) return; if (gain !== undefined) v.gain = v.k * (TRIM[v.id] || 1) * db(v.D.g) * gain; if (rate !== undefined) v.base = rate; if (pos) v.pos = pos; v.dirty = true; }
  update(dt) {
    const now = this.t, L = this.list; this.ray = 3; const slow = this.time; if (!dt) return;
    for (let i = L.length - 1; i >= 0; i--) {
      const v = L[i]; if (v.stopping || v.dead) continue; if (!v.loop && now > v.end + 0.6 / (slow || 1) + 1) { this._free(v); continue; } let g = v.gain, rate = v.base * (v.ui ? 1 : slow);
      if (v.pos && (v.follow || v.loop)) {
        const d0 = v.d; v.d = this.dist(v.pos); g *= this.atten(v.d, v.D); if (v.D.dop) { const vr = (v.d - d0) / dt; v.dop += (Math.min(1.35, Math.max(0.72, C / (C + Math.max(-90, Math.min(90, vr)) * 1.35))) - v.dop) * Math.min(1, dt * 18); rate *= v.dop; }
        this._place(v, now);
      } else if (v.pos) g *= this.atten(v.d, v.D);
      if (v.lp) { if (v.D.occ !== 0 && this.ray > 0 && (v.n + this.A.frame) % 9 === 0 && v.d > 1.5 && v.d < 70) { this.ray--; v.occT = this.A.blocked(v.pos) ? 1 : 0; } const k = v.occ; v.occ += (v.occT - v.occ) * Math.min(1, dt * 7); const f = this._cut(v); if (Math.abs(k - v.occ) > 0.004 || v.follow) v.lp.frequency.setTargetAtTime(f, now, 0.04); g *= 1 - v.occ * 0.42; }
      if (Math.abs(g - v.cur) > 0.002 * (v.cur + 0.01) && now > v.t0) { v.cur = g; v.env.gain.setTargetAtTime(g, now, v.loop ? 0.06 : 0.03); }
      if (Math.abs(rate - v.rate) > 0.002) { v.rate = rate; v.src.playbackRate.setTargetAtTime(rate, now, 0.03); }
    }
  }
}
