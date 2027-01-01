// Buses and the mix. Everything is built on the context it is given, so the same graph runs live or inside an OfflineAudioContext (tools, tests).
//   source -> voice strip -> bus.sfx | voice | ambience -> world (muffle filter, pause) -+-> sum -> range compressor -> limiter -> master -> out
//                         -> bus.ui ----------------------------------------------------+
//                         -> bus.music -> music duck -----------------------------------+
//   stingers             -> sting (level of the music slider, ducked by speech only) ----+
//   voices also send to `rev`, a pair of convolvers that cross-fade when the place changes
const V = { master: 0.9, music: 0.75, sfx: 0.9, ambience: 0.8, voice: 1, ui: 0.7 };
export const db = (d) => 10 ** (d / 20);
export const RANGE = { // how far quiet and loud may drift apart. makeup undoes the compressor's own gain so that speech keeps its place
  wide: { threshold: -12, ratio: 1.6, knee: 12, attack: 0.008, release: 0.22, gain: 0.5 }, normal: { threshold: -18, ratio: 2, knee: 12, attack: 0.008, release: 0.24, gain: 2.2 }, night: { threshold: -38, ratio: 6, knee: 18, attack: 0.004, release: 0.32, gain: 10 } };
export class Graph {
  constructor(ctx, out = ctx.destination) {
    this.ctx = ctx; const g = (v = 1) => { const n = ctx.createGain(); n.gain.value = v; return n; }; this.level = { ...V };
    this.master = g(0); this.fader = g(1); this.limiter = ctx.createDynamicsCompressor(); this.comp = ctx.createDynamicsCompressor(); this.trim = g(1); this.sum = g(1);
    Object.entries({ threshold: -3, knee: 2, ratio: 20, attack: 0.0015, release: 0.09 }).forEach(([k, v]) => { this.limiter[k].value = v; });
    this.mono = g(1); this.sum.connect(this.comp).connect(this.trim).connect(this.limiter).connect(this.master).connect(this.fader).connect(this.mono).connect(out);
    this.world = g(1); this.muffle = ctx.createBiquadFilter(); this.muffle.type = 'lowpass'; this.muffle.frequency.value = 20000; this.muffle.Q.value = 0.5; this.muffle.connect(this.world).connect(this.sum);
    this.bus = {}; for (const k of ['sfx', 'voice', 'ambience', 'music', 'ui']) this.bus[k] = g(V[k]);
    this.worldDuck = g(1); this.bus.sfx.connect(this.worldDuck).connect(this.muffle); this.ambDuck = g(1); this.bus.ambience.connect(this.ambDuck).connect(this.muffle); this.bus.voice.connect(this.world);
    this.musicLp = ctx.createBiquadFilter(); this.musicLp.type = 'lowpass'; this.musicLp.frequency.value = 20000; this.musicLp.Q.value = 0.3; this.musicDuck = g(1); this.bus.music.connect(this.musicDuck).connect(this.musicLp).connect(this.sum); this.bus.ui.connect(this.sum); this.sting = g(V.music); this.stingDuck = g(1); this.sting.connect(this.stingDuck).connect(this.musicLp);
    this.rev = { input: g(1), slots: [], cur: -1, zone: '' }; for (let i = 0; i < 2; i++) { const c = ctx.createConvolver(), w = g(0); c.normalize = false; this.rev.input.connect(c); c.connect(w).connect(this.bus.sfx); this.rev.slots.push({ c, w, zone: '' }); }
    this.ducks = new Map(); this.duckNow = { music: 1, amb: 1, sfx: 1, sting: 1 }; this.meter = ctx.createAnalyser(); this.meter.fftSize = 2048; this.fader.connect(this.meter); this._m = new Float32Array(2048); this.range('wide');
    this.master.gain.value = V.master;
  }
  volume(k, v) { this.level[k] = v; const t = this.ctx.currentTime, x = v * v * (k === 'master' ? 1 : 1.2) || 0, p = (k === 'master' ? this.master : this.bus[k])?.gain; if (p) p.setTargetAtTime(x, t, 0.03); if (k === 'music') this.sting.gain.setTargetAtTime(x, t, 0.03); } // squared: the slider feels even to the ear
  range(name) { const r = RANGE[name] || RANGE.wide, t = this.ctx.currentTime; for (const k of ['threshold', 'ratio', 'knee', 'attack', 'release']) this.comp[k].setTargetAtTime(r[k], t, 0.05); const makeup = -r.threshold * (1 - 1 / r.ratio) * 0.6; this.trim.gain.setTargetAtTime(db(r.gain - makeup), t, 0.05); }
  setMono(on) { this.mono.channelCount = on ? 1 : 2; this.mono.channelCountMode = on ? 'explicit' : 'max'; }
  zone(name, ir, fade = 1.2) { // ir: AudioBuffer or null for a dry place
    const R = this.rev; if (R.zone === name) return; R.zone = name; const t = this.ctx.currentTime, old = R.slots[R.cur], nx = (R.cur + 1) % 2, s = R.slots[nx]; if (old) old.w.gain.setTargetAtTime(0, t, fade / 3);
    R.cur = nx; try { s.c.buffer = ir; } catch { /* some engines refuse to replace a buffer: use a new node */ const c = this.ctx.createConvolver(); c.normalize = false; c.buffer = ir; R.input.disconnect(s.c); s.c.disconnect(); R.input.connect(c); c.connect(s.w); s.c = c; } s.w.gain.cancelScheduledValues(t); s.w.gain.setValueAtTime(0, t); s.w.gain.setTargetAtTime(1, t, fade / 3); }
  /** Push the music (and a little of the world) down for a while. key: one entry per reason. */
  duck(key, { music = -6, amb = 0, sfx = 0, hold = 0.5, attack = 0.06, release = 0.6 } = {}) { const t = this.ctx.currentTime, d = this.ducks.get(key) || {}; d.music = music; d.amb = amb; d.sfx = sfx; d.end = Math.max(d.end || 0, t + hold); d.attack = attack; d.release = release; this.ducks.set(key, d); this.tick(); }
  unduck(key) { const d = this.ducks.get(key); if (d) d.end = Math.min(d.end, this.ctx.currentTime); }
  tick() {
    const t = this.ctx.currentTime; let m = 0, a = 0, s = 0, st = 0, at = 1, rl = 0.25; for (const [k, d] of this.ducks) { if (d.end <= t) { rl = Math.max(rl, d.release); this.ducks.delete(k); continue; } m = Math.min(m, d.music); a = Math.min(a, d.amb); s = Math.min(s, d.sfx); at = Math.min(at, d.attack); if (k === 'vo' || k === 'line') st = Math.min(st, d.music * 0.7); }
    const set = (p, k, v) => { v = db(v); if (Math.abs(v - this.duckNow[k]) < 1e-3) return; const down = v < this.duckNow[k]; this.duckNow[k] = v; p.cancelScheduledValues(t); p.setTargetAtTime(v, t, (down ? at : rl) / 3 * (down ? 1 : 1.6)); };
    set(this.musicDuck.gain, 'music', m); set(this.ambDuck.gain, 'amb', a); set(this.worldDuck.gain, 'sfx', s); set(this.stingDuck.gain, 'sting', st);
  }
  rms() { this.meter.getFloatTimeDomainData(this._m); let s = 0, p = 0; for (const v of this._m) { s += v * v; const a = Math.abs(v); if (a > p) p = a; } return { rms: Math.sqrt(s / this._m.length), peak: p }; }
}
