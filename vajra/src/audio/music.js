// Adaptive music. Reads assets/audio/music/music.json (made by pipeline/music) and keeps every stem of a cue on one clock.
//   json   {cues: {<id>: {len, bars, beatsPerBar, matra, loop, pre?, gain?, stems: {<name>: {file, len?, pre?, lufs?, on?: [from, full]}}, next?}}, stingers: the same shape}   cues and stingers may be arrays of objects with an `id`
//          pre: seconds of wrapped sound in front of a loop (0.25 when absent)   on: the intensity at which a stem begins and reaches full level
//   state(name, {intensity, now})   name: a cue id, or 'explore' | 'combat' | 'boss' | 'title' | 'silence' and so on, looked up for the chapter. Changes land on the next bar.
const ON = { bed: [-1, 0], full: [-1, 0], drone: [-1, 0], lead: [-1, 0], pulse: [0.12, 0.3], drums: [-1, 0.1], orch: [0.15, 0.4], perc: [0.2, 0.45], high: [0.55, 0.8], choir: [0.6, 0.85] }, KEEP = 3, LOOK = 0.08;
export class Music {
  constructor(A, base = 'assets/audio/music/') { this.A = A; this.base = base; this.cues = {}; this.sting = {}; this.buf = new Map(); this.cur = null; this.want = null; this.k = 0; this.kT = 0; this.log = []; this.ok = false; this.old = []; }
  async open() {
    try { const r = await fetch(this.base + 'music.json'); if (!r.ok) return false; const j = await r.json(), list = (o) => (Array.isArray(o) ? Object.fromEntries(o.map((c) => [c.id, c])) : o || {}); this.cues = list(j.cues || j.tracks || j); this.sting = list(j.stingers); this.pre = j.pre;
      for (const id in this.cues) { const c = this.cues[id]; if (!c || typeof c !== 'object') { delete this.cues[id]; continue; } c.id = id; c.len ||= c.length || c.duration || (c.bars && c.beatsPerBar && c.matra ? c.bars * c.beatsPerBar * c.matra : 0); if (!c.stems && (c.file || c.f || c.url)) c.stems = { full: { file: c.file || c.f || c.url } }; if (!c.stems) { delete this.cues[id]; continue; } c.bar = c.bar || (c.bars ? c.len / c.bars : (c.beatsPerBar || 4) * (c.matra || 60 / (c.bpm || 90))); if (c.loop === undefined) c.loop = true; }
      this.ok = Object.keys(this.cues).length > 0; if (this.want) { const w = this.want; this.want = null; this.state(w.name, w.o); } return this.ok; } catch { return false; }
  }
  find(name) {
    if (!name || name === 'silence' || name === 'none') return null; const ch = this.A.G.chapter || 1, c = this.cues, boss = this.A.G.boss?.active?.id || this.A.boss || ''; if (c[name]) return c[name]; if (name === 'boss' && boss) for (let p = this.A.phase || 1; p > 0; p--) if (c[`${boss}_p${p}`]) return c[`${boss}_p${p}`]; // the phase's own music, or that of the phase before
    const alt = { explore: ['ambient', 'calm'], combat: ['battle', 'fight'], boss: [`boss_${boss}`, `${boss}_p${this.A.phase || 1}`, `${boss}_p1`, boss, 'combat'], title: ['menu', 'theme'], credits: ['release', 'title'], release: ['ending', 'credits'], tension: ['explore'], victory: ['release', 'explore'] }[name] || [];
    for (const n of [name, ...alt]) for (const k of [`ch${ch}_${n}`, n, `${n}_ch${ch}`, boss && `${boss}_${n}`]) if (k && c[k]) return c[k]; for (const k in c) if (k.startsWith(`ch${ch}_`) && k.includes(name)) return c[k]; const kinds = { combat: ['combat', 'boss'], boss: ['boss', 'combat'], explore: ['explore'] }[name]; if (kinds) for (const kd of kinds) for (const k in c) if (c[k].kind === kd && c[k].chapter === ch) return c[k]; return null;
  }
  state(name, o = {}) {
    if (o.intensity !== undefined) this.kT = Math.min(1, Math.max(0, o.intensity)); if (!this.ok || !this.A.ctx) { this.want = { name, o }; return null; } const c = this.find(name); this.want = { name, o }; if (c && this.cur?.c === c) { this.next = null; return c.id; } if (!c && name !== 'silence' && name !== 'none') return null;
    this.next = { c, o, t: this.A.ctx.currentTime }; if (c) this._load(c); return c ? c.id : 'silence';
  }
  intensity(k) { this.kT = Math.min(1, Math.max(0, k)); }
  /** A single phrase over the music, on the beat. */
  async stinger(id, { gain = 1, beat = true, late = 0.6 } = {}) { const s = this.sting[id] || this.sting['st_' + id] || this.cues[id]; if (!s || !this.A.ctx || this.A.hidden) return false; const asked = this.A.ctx.currentTime; const st = s.stems ? Object.values(s.stems)[0] : s, b = await this._get(st); if (!b || !this.A.ctx || this.A.ctx.currentTime - asked > late + 1) return false; const ctx = this.A.ctx, n = ctx.createBufferSource(), g = ctx.createGain(); g.gain.value = gain * (s.gain ?? 1); n.buffer = b; n.connect(g).connect(this.A.graph.bus.music); const now = ctx.currentTime, t = beat ? Math.min(this._beat(), now + late) : now; n.start(t); return true; }
  warm(ids) { for (const id of ids) { const s = this.sting[id]; if (s?.stems) this._get(Object.values(s.stems)[0], s, 'full'); } }
  _file(s, c, name) { const f = s.file || s.f || s.url || s.src || (typeof s === 'string' ? s : `${c.id}.${name}.mp3`); return f.includes('assets/') ? f : this.base + f.replace(/^\.?\//, ''); }
  _get(s, c, name) { const f = this._file(s, c, name); let e = this.buf.get(f); if (e) { e.used = performance.now(); return e.p; } const C = window.OfflineAudioContext || window.webkitOfflineAudioContext; e = { used: performance.now(), buf: null }; this.buf.set(f, e); return e.p = fetch(f).then((r) => { if (!r.ok) throw new Error(f + ' ' + r.status); return r.arrayBuffer(); }).then((a) => new Promise((ok, no) => { const p = new C(1, 1, 44100).decodeAudioData(a, ok, no); p?.then?.(ok, no); })).then((b) => e.buf = b).catch((err) => { console.warn('[audio] music', err.message || err); return null; }); }
  _load(c) { c.p ||= Promise.all(Object.entries(c.stems).map(([k, s]) => this._get(s, c, k))).then(() => { c.ready = true; }); c.used = performance.now(); return c.p; }
  _evict() { const keep = new Set([this.cur?.c, this.next?.c, ...this.old.map((x) => x.c)].filter(Boolean)), L = Object.values(this.cues).filter((c) => c.ready && !keep.has(c)).sort((a, b) => b.used - a.used); for (const c of L.slice(Math.max(0, KEEP - keep.size))) { for (const [k, s] of Object.entries(c.stems)) this.buf.delete(this._file(s, c, k)); c.ready = false; c.p = null; } }
  _beat() { const t = this.A.ctx.currentTime + LOOK, p = this.cur; if (!p) return t; const m = p.c.matra || p.c.bar / (p.c.beatsPerBar || 4); return p.t0 + Math.ceil((t - p.t0) / m) * m; }
  _bar(max = 6) { const t = this.A.ctx.currentTime + LOOK, p = this.cur; if (!p) return t; const b = p.c.bar; let x = p.t0 + Math.ceil((t - p.t0) / b) * b; if (x - t > max) x = this._beat(); return x; }
  _play(c, t, fade) {
    const A = this.A, ctx = A.ctx, out = ctx.createGain(); out.gain.setValueAtTime(0, t); out.gain.linearRampToValueAtTime((c.gain ?? 1) * (/combat|boss/.test(c.kind || c.id) ? 0.7 : 1), t + fade); out.connect(A.graph.bus.music); const p = { c, t0: t, out, stems: [] };
    for (const [name, s] of Object.entries(c.stems)) { const b = this.buf.get(this._file(s, c, name))?.buf; if (!b) continue; const n = ctx.createBufferSource(), g = ctx.createGain(), on = s.on || ON[name] || [-1, 0]; n.buffer = b; const pre = c.loop ? s.pre ?? c.pre ?? this.pre ?? 0.25 : 0; let len = s.len || s.n && s.n / 48000 || c.len; if (pre + len > b.duration + 0.01) len = b.duration - pre; if (c.loop) { n.loop = true; n.loopStart = pre; n.loopEnd = pre + len; } const q = this._w(on, this.k); g.gain.value = q; n.connect(g).connect(out); n.start(t, pre); p.stems.push({ name, n, g, on, w: q }); }
    if (!c.loop) { const last = p.stems[0]?.n; if (last) last.onended = () => { if (this.cur === p) { this.cur = null; if (c.next) this.state(c.next); } }; } return p;
  }
  _w([a, b], k) { if (b <= a || a < 0) return 1; const x = Math.min(1, Math.max(0, (k - a) / (b - a))); return x * x * (3 - 2 * x); }
  _end(p, t, fade) { p.out.gain.cancelScheduledValues(t); p.out.gain.setTargetAtTime(0, t, fade / 3); for (const s of p.stems) { s.n.onended = null; s.n.stop(t + fade * 2.2); } this.old.push(p); p.gone = t + fade * 2.2; }
  update(dt) {
    const A = this.A; if (!A.ctx) return; const now = A.ctx.currentTime; this.k += (this.kT - this.k) * Math.min(1, dt * (this.kT > this.k ? 1.6 : 0.35)); // rises fast, lets go slowly
    if (this.cur) for (const s of this.cur.stems) { const w = this._w(s.on, this.k); if (Math.abs(w - s.w) > 0.01) { s.w = w; s.g.gain.setTargetAtTime(w, now, 0.25); } }
    for (let i = this.old.length - 1; i >= 0; i--) if (now > this.old[i].gone) { this.old[i].out.disconnect(); this.old.splice(i, 1); }
    const N = this.next; if (!N || (N.c && !N.c.ready)) return; const t = N.o.now ? now + LOOK : this._bar(N.o.wait ?? 6); if (t - now > LOOK * 2.5) return; const fade = N.o.fade ?? (this.cur ? Math.min(1.2, this.cur.c.bar * 0.3) : 1.2); if (this.cur) this._end(this.cur, t, N.c ? fade * 1.6 : N.o.fade ?? 3);
    this.cur = N.c ? this._play(N.c, t, this.cur && N.c.loop ? 0.12 : N.o.fade ?? 0.6) : null; this.next = null; this.log.push({ t: +t.toFixed(3), id: N.c?.id || 'silence' }); if (this.log.length > 40) this.log.shift(); A.G.events.emit('music:change', { id: N.c?.id || null, at: t }); this._evict();
  }
  info() { return { ok: this.ok, cues: Object.keys(this.cues).length, cur: this.cur?.c.id || null, next: this.next?.c?.id || null, k: +this.k.toFixed(2), stems: this.cur?.stems.map((s) => `${s.name}:${s.w.toFixed(2)}`) }; }
}
