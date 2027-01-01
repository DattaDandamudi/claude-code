// Sound. Buses, banks, voices in space, rooms, beds, adaptive music, spoken lines, captions. WebAudio only.
//
// API    play(id, {pos, gain, rate, bus, delay, follow}) -> voice | null     has(id)     loop(id, {pos, gain, rate, fade}) -> {stop(fade), set({gain, rate, pos}), playing}
//        music.state(name, {intensity, now, fade})   music.intensity(k)   music.stinger(id)     vo(key, {pos, alive(), onstart(dur)}) -> Promise<{played, dur}>   voStop(fade)
//        duck(key, {music, amb, sfx, hold, release})   (dB)     unlock()     debugState()     counts of every sound started: voices.counts
// pos is a Vector3; loops and long sounds follow it when the object changes. No pos: played in the head. gain is linear, 1 = as mixed in assets/audio/manifest.json.
// Nothing sounds before the first gesture; loops and music asked for earlier begin then. A refused or interrupted context is tried again at every gesture.
// emits  'caption' {key, text, pos, dur} (only with accessibility.captions on)     'music:change' {id, at}     'audio:ready' {}
// Events it listens to: events.js. Sounds and their mix: pipeline/sfx (recipes), assets/audio/manifest.json (b bank, g dB, s cue points, ref/max distance, lim voices, cool s, pri).
import { Graph, db } from './graph.js';
import { Banks } from './bank.js';
import { impulse } from './space.js';
import { Voices } from './voices.js'; import { VoBank } from './vobank.js';
import { Music } from './music.js';
import { Beds } from './beds.js';
import { Captions } from './captions.js';
import { wire } from './events.js';
const GEST = ['pointerdown', 'pointerup', 'mousedown', 'touchend', 'keydown', 'gamepadconnected'], CORE = ['core', 'foes', 'world'], DUP = 0.14;
export default class Audio_ {
  static id = 'audio';
  constructor(G) {
    this.G = G; this.ctx = null; this.graph = null; this.banks = new Banks(); this.recs = new VoBank(); this.voices = new Voices(this); this.music = new Music(this); this.beds = new Beds(this); this.captions = new Captions(this); this.me = { x: 0, y: 0, z: 0 }; this.frame = 0; this.loops = new Set(); this.kept = {}; this.direct = new Map(); this.autos = new Map(); this.boss = ''; this.inside = false; this.fighting = false; this._k = 0; this._heat = 0; this._go = 0; this.hot = 0; this.later = []; this._talk = new WeakMap(); this._foeT = 1; this._br = 0; this.worldOn = false; this.state_ = ''; this.hidden = false; this.lines = new Map(); this.voNow = null; this.flat = false; this.errors = 0;
  }
  async init() {
    const G = this.G; try { await this.banks.open(); } catch (e) { console.warn('[audio]', e.message); } wire(this); this.music.open(); this.banks.load('core'); this.voices.tune();
    const S = G.settings; if (S?.on) { S.on('audio.*', () => this._settings()); S.on('accessibility.captions', (v) => { this.captions.on = !!v; }); }
    this._g = () => this.unlock(); for (const t of GEST) window.addEventListener(t, this._g, { passive: true, capture: true });
    document.addEventListener('visibilitychange', () => this._focus()); window.addEventListener('blur', () => this._focus()); window.addEventListener('focus', () => this._focus()); window.addEventListener('pagehide', () => this._focus(true));
    if (!this.offline && !G.harness && globalThis.navigator?.userActivation?.hasBeenActive) this.unlock(); // she pressed a key while the page was still loading: that counts
  }
  start() { for (const b of CORE) this.banks.load(b); const c = this.G.chapter || 0; if (c) this.chapter(c); }
  /** Called by every gesture until the context runs. Safe to call at any time. */
  unlock() {
    if (this.ctx?.state === 'running') return true;
    try { if (!this.ctx) { const C = window.AudioContext || window.webkitAudioContext; if (!C) return false; this.attach(new C({ latencyHint: 'interactive' })); this.ctx.onstatechange = () => { if (this.ctx.state === 'running') this._focus(); }; } if (this.hidden) this._focus(); if (!this.hidden) this.ctx.resume?.()?.catch?.(() => {}); } catch (e) { this.errors++; console.warn('[audio] no context', e.message); return false; }
    return this.ctx.state === 'running';
  }
  /** Use this context (a live one, or an OfflineAudioContext in tests). */
  attach(ctx) { this.ctx = ctx; this.graph = new Graph(ctx); this._settings(); if (this.music.want) { const w = this.music.want; this.music.state(w.name, w.o); } this.G.events.emit('audio:ready', {}); }
  _settings() {
    const S = this.G.settings, g = (k, d) => { const v = S?.get?.('audio.' + k); return v === undefined ? d : v; }; this.captions.on = !!S?.get?.('accessibility.captions'); if (!this.graph) return; const L = this.graph.level; for (const k of ['master', 'music', 'sfx', 'ambience', 'voice', 'ui']) this.graph.volume(k, g(k, L[k])); this.graph.range(g('range', 'wide')); const mono = !!g('mono', false); this.graph.setMono(mono); this.flat = mono; this._focus();
  }
  _focus(gone) { const S = this.G.settings, mute = S?.get?.('audio.muteOnBlur') !== false, off = !!gone || document.hidden || (mute && !document.hasFocus?.() && !this.G.harness); if (!this.ctx || !this.graph || this.offline) { this.hidden = !!gone || document.hidden; return; }
    if (off === this.hidden && !(this.ctx.state !== 'running' && !off)) return; this.hidden = off; const t = this.ctx.currentTime, f = this.graph.fader.gain; f.cancelScheduledValues(t); f.setTargetAtTime(off ? 0 : 1, t, off ? 0.05 : 0.12); clearTimeout(this._sus); if (off) this._sus = setTimeout(() => { if (this.hidden) this.ctx.suspend?.().catch?.(() => {}); }, 400); else this.ctx.resume?.()?.catch?.(() => {}); }
  // ---- what the game calls
  has(id) { return !!this.banks.def(id); }
  now() { return this.ctx ? this.ctx.currentTime : performance.now() / 1000; }
  play(id, o) { const a = this.autos.get(id), t = this.now(); if (a !== undefined && t - a < DUP) { this.autos.delete(id); this.direct.set(id, t); return null; } this.direct.set(id, t); return this._play(id, o); }
  /** The same, for the event map: silent when game code has just played this sound itself. */
  auto(id, o) { const d = this.direct.get(id), t = this.now(); if (d !== undefined && t - d < DUP) return null; this.autos.set(id, t); return this._play(id, o); }
  _play(id, o = {}) { if (!this.ctx || this.hidden) { this.captions.sound(id, o?.pos); return null; } const v = this.voices.start(id, o || {}); if (v) { this.captions.sound(id, o?.pos); if (v.pri >= 9 && /^thunder_near/.test(id)) this.graph.duck('thunder', { music: -4, hold: 0.5, release: 0.8 }); } return v; }
  loop(id, o = {}) { const A = this, h = { id, o: { ...o }, v: null, dead: false, get playing() { return !!h.v && !h.v.dead; }, stop(f = 0.2) { if (h.dead) return; h.dead = true; A.loops.delete(h); if (h.v) A.voices.stop(h.v, f); h.extra?.stop(f); }, set(c) { Object.assign(h.o, c); if (h.v && !h.v.dead) A.voices.set(h.v, c); } }; if (!this.has(id)) { this.voices.missing[id] = (this.voices.missing[id] || 0) + 1; h.dead = true; return h; } this.loops.add(h); if (id === 'vajra_fly' && this.G.vajra?.form === 'vajra') h.extra = this.loop('vajra_hum', { ...o, gain: (o.gain ?? 1) * 0.8 }); this._tryLoop(h); return h; }
  _tryLoop(h) { if (h.v && !h.v.dead) return; h.v = null; if (!this.ctx) return; const D = this.banks.def(h.id); if (h.o.pos && this.voices.dist(h.o.pos) > (D.max ?? 40) * 1.02) return; h.v = this.voices.start(h.id, { ...h.o, fade: h.o.fade ?? 0.05 }, true); }
  /** One named loop at a time: keep('rudra', 'rudra_loop', {...}) starts or replaces it, keep('rudra', null, fade) ends it. */
  keep(name, id, o) { this.kept[name]?.stop(typeof o === 'number' ? o : 0.3); delete this.kept[name]; if (id) this.kept[name] = this.loop(id, o); }
  duck(key, o) { this.graph?.duck(key, o); }
  // ---- voice
  /** Speak a line. Resolves when it ends, or at once with played:false when there is no recording or no context. */
  async vo(key, o = {}) {
    if (this.lines.get(key) && this.now() - this.lines.get(key).t < 0.25) return this.lines.get(key).p; const p = this._vo(key, o); this.lines.set(key, { t: this.now(), p }); return p; }
  line(key) { const t = this.now(); setTimeout(() => { const l = this.lines.get(key); if (!l || l.t < t - 0.25) this.vo(key); }, 60); } // dialogue code normally calls vo() itself; this is the safety net
  async _vo(key, o) {
    const no = { played: false, dur: 0 }; if (!this.ctx || !key) return no; const lang = this.G.settings?.voiceLanguage || 'en', get = async (l) => { const a = await this.recs.get(l, key); this.recs.warm(l, this.G.chapter || 1); return new Promise((ok, bad) => { const q = this.ctx.decodeAudioData(a, ok, bad); q?.then?.(ok, bad); }); };
    this.voMiss ||= new Set(); let b = null; for (const l of lang === 'en' ? ['en'] : [lang, 'en']) { if (this.voMiss.has(l + key)) continue; try { b = await get(l); break; } catch { this.voMiss.add(l + key); } } if (!b || (o.alive && !o.alive())) return no; this.voStop(0.12); // skipped or over before the recording came: nobody is speaking any more
    const ctx = this.ctx, s = ctx.createBufferSource(), g = ctx.createGain(); s.buffer = b; g.gain.value = o.gain ?? 1; let end = g, up = 1; if (o.pos && !this.flat && ctx.createStereoPanner) { const e = this.voices.ears, m = this.G.camera?.matrixWorld?.elements, x = o.pos.x - e.x, y = o.pos.y - e.y, z = o.pos.z - e.z, l = Math.hypot(x, y, z) || 1, pan = m ? (m[0] * x + m[1] * y + m[2] * z) / l * 0.45 * Math.min(1, l / 2) : 0; if (Number.isFinite(pan)) { end = ctx.createStereoPanner(); end.pan.value = pan; if (b.numberOfChannels === 1) { up = 1.3; g.gain.value *= up; } /* a panner gives each ear 3 dB less than no panner */ g.connect(end); } } s.connect(g); end.connect(this.graph.bus.voice); // leans towards the speaker, never fades with distance
    if ((o.wet ?? 0.18) > 0) { const w = ctx.createGain(); w.gain.value = (o.wet ?? 0.18) / up; g.connect(w).connect(this.graph.rev.input); } const me = this.voNow = { s, g, key }; this.graph.duck('vo', { music: -9, amb: -6, sfx: -5, hold: b.duration, attack: 0.15, release: 0.9 });
    return new Promise((ok) => { s.onended = () => { if (this.voNow === me) { this.voNow = null; this.graph.unduck('vo'); } ok({ played: true, dur: b.duration }); }; if (this.G.paused) s.playbackRate.value = 0; /* dialogue.js lets it turn again */ s.start(); o.onstart?.(b.duration); });
  }
  voStop(f = 0.15) { const v = this.voNow; if (!v) return; this.voNow = null; const t = this.ctx.currentTime; v.g.gain.setTargetAtTime(0, t, f / 3); try { v.s.stop(t + f * 1.5); } catch { /* not started */ } }
  // ---- helpers for the event map
  blocked(p) { const ph = this.G.physics; if (!ph?.blocked) return false; try { return !!ph.blocked(this.voices.ears, p); } catch { return false; } }
  slide(hz, s) { if (!this.ctx) return; const f = this.graph.muffle.frequency, t = this.ctx.currentTime; f.cancelScheduledValues(t); f.setTargetAtTime(hz, t, s / 3); }   // the world heard through something
  jump() { this.beds.scan = 0; }
  thunder({ pos, delay, gain = 1 }) { const d = pos ? this.voices.dist(pos) : 600, id = d < 420 ? 'thunder_near' : d < 1300 ? 'thunder_mid' : 'thunder_far'; this.auto(id, { pos: pos || null, gain: Math.min(1.2, gain), delay: delay ?? Math.min(6, d / 343) }); }
  fight(on) { this.fighting = on; this._heat = on ? 0.3 : 0; if (on) this.music.state('combat', { intensity: 0.3 }); else if (!this.boss) this.music.state('explore', { intensity: 0 }); }
  sting(id, o) { if (!this.music.sting[id] || !this.ctx) return false; this.music.stinger(id, o); return true; }
  heat(k) { this._heat = Math.min(1, this._heat + k); }
  idle(boss) { this.keep('idle', null, 1.2); this.keep('idle2', null, 1.2); if (!boss) return; const P = this.G.boss?.active?.pos || this.G.boss?.active?.origin || null; if (this.has(`${boss}_idle`)) this.keep('idle', `${boss}_idle`, { pos: P, fade: 1 }); if (boss === 'vritra') { this.keep('idle', 'vritra_breath', { pos: P, fade: 2 }); this.keep('idle2', 'vritra_scales', { pos: P, fade: 2, gain: 0.55 }); } }
  need(boss) { if (this.banks.man?.banks[boss]) this.banks.load(boss); }
  chapter(n) { const B = this.banks.man?.banks || {}; for (const b in B) { const on = B[b].on; if (!on) continue; if (on.includes(n)) this.banks.load(b); else if (!on.includes(n - 1)) this.banks.drop(b); } if (n === 4 || n === 1) this.banks.load('storm'); setTimeout(() => this.recs.warm(this.G.settings?.voiceLanguage || 'en', this.G.chapter || n), 2500); this._rooms = { 1: ['open'], 2: ['rim', 'well'], 3: ['rim', 'hall', 'forge'], 4: ['open', 'summit', 'coil'] }[n] || []; this.worldOn = true; this.fighting = false; setTimeout(() => this.music.warm(['st_checkpoint', 'st_perfect_recall', 'st_death', 'st_discovery', 'st_card' + n, 'st_victory']), 1500); if (this.cine) return; /* a scene that moves to another place keeps its own music, or its silence */ this.music.state(/^(?:title|menu)$/.test(this.state_) ? 'title' : /^credit/.test(this.state_ || '') ? 'credits' : 'explore', { intensity: 0 }); }
  gameState(s) { const was = this.state_; this.state_ = s; if (s === 'title' || s === 'menu') { this.worldOn = true; this.music.state('title'); } else if (/^credit/.test(s || '')) { this.music.state('credits'); } else if (/^play/.test(s || '') && /^(?:title|credits)$/.test(this.music.want?.name || '')) this.music.state('explore', { intensity: 0 }); }
  onChapter(id) { this.beds.mood = { 1: 'ch1_dusk', 2: 'ch2_bluehour', 3: 'ch3_night', 4: 'ch4_climb' }[id] || this.beds.mood; this.chapter(id); }
  update(dt) {
    const G = this.G, real = Math.min(0.1, this.offline ? dt : G.realDt || dt || 0.016); this.frame++; if (!this.ctx || !this.graph) return; const g = this.graph, now = this.ctx.currentTime;
    const cam = G.camera, P = G.player?.pos, e = this.voices.ears; if (cam) { const m = cam.matrixWorld.elements; if (P) { const k = 0.45; e.x = m[12] + (P.x - m[12]) * k; e.y = m[13] + (P.y + 1.5 - m[13]) * k; e.z = m[14] + (P.z - m[14]) * k; this.me = P; } else { e.x = m[12]; e.y = m[13]; e.z = m[14]; this.me = e; } this._ears(e, -m[8], -m[9], -m[10], m[4], m[5], m[6], now); } // she hears from between the camera and her head, facing where we look
    const T = G.time || {}, sl = T._slow > 0 ? T._slowScale ?? 1 : 1, want = sl < 0.98 ? Math.max(0.55, sl ** 0.32) : 1; this.voices.time += (want - this.voices.time) * Math.min(1, real * (want < this.voices.time ? 16 : 7));
    const pause = !!G.paused; if (pause !== this._paused) { this._paused = pause; g.world.gain.setTargetAtTime(pause ? 0 : 1, now, 0.07); g.musicLp.frequency.setTargetAtTime(pause ? 750 : 20000, now, 0.12); }
    if (this._rooms?.length && !this.offline && impulse(this.ctx, this._rooms[0], 0.6)) this._rooms.shift(); if (!pause) { this._later(real); this._hunt(real); this._bodies(real); for (const h of this.loops) this._tryLoop(h); this.beds.update(real); this.voices.update(real); } else { this.voices.update(0); for (const d of g.ducks.values()) d.end += real; /* what holds the music down waits as well */ } g.tick(); this.music.update(real);
  }
  _ears(e, fx, fy, fz, ux, uy, uz, t) { const L = this.ctx.listener; if (L.positionX) { const s = (p, v) => { if (Math.abs(p.value - v) > 1e-4) p.setTargetAtTime(v, t, 0.015); }; if (!this._e0) { this._e0 = true; L.positionX.value = e.x; L.positionY.value = e.y; L.positionZ.value = e.z; } s(L.positionX, e.x); s(L.positionY, e.y); s(L.positionZ, e.z); s(L.forwardX, fx); s(L.forwardY, fy); s(L.forwardZ, fz); s(L.upX, ux); s(L.upY, uy); s(L.upZ, uz); } else { L.setPosition(e.x, e.y, e.z); L.setOrientation(fx, fy, fz, ux, uy, uz); } }
  /** Something to do in a few seconds of game sound: waits while the game is paused. */
  after(sec, fn) { this.later.push({ t: sec, fn }); }
  _later(dt) { for (let i = this.later.length - 1; i >= 0; i--) if ((this.later[i].t -= dt) <= 0) this.later.splice(i, 1)[0].fn(); }
  /** The bodies between the blows: what stands near her breathes and rattles, so that one behind her is heard before it strikes. And her own breath, after a long run. */
  _bodies(dt) {
    const P = this.G.player, L = this.G.enemies?.list; if (this.cine) return; this._foeT -= dt; if (L && this._foeT <= 0) { this._foeT = 0.15; for (const q of L) { if (q.alive === false || !q.pos || q.under || /^(asleep|pending|burrow|attack|dying)$/.test(q.state || '')) continue; let t = this._talk.get(q); const hot = q.fighting; if (t === undefined) t = 1 + Math.random() * 4; t -= 0.15; if (t > 0) { this._talk.set(q, t); continue; } this._talk.set(q, (hot ? 2.6 : 5) + Math.random() * (hot ? 4 : 8)); if (this.voices.dist(q.pos) > 22) continue;
      const a = Math.random(), id = q.type === 'brute' ? (hot && a < 0.45 ? 'brute_growl' : 'brute_breath') : q.type === 'spitter' ? 'spitter_hiss' : a < 0.55 ? 'husk_rasp' : 'husk_rattle'; this.voices.start(id, { pos: q.pos, follow: true, gain: q.type === 'spitter' ? 0.4 : hot ? 1 : 0.75 }); this._foeT = 0.7; break; } }
    const x = P?.exertion || 0; if (x > 0.5 && P.hp > 0 && !this.voNow) { this._br -= dt; if (this._br <= 0) { this._br = 1.9 - x * 0.9; this.voices.start('foley_breath', { pos: P.pos, gain: 0.5 + x * 0.9 }); this._spent = true; } } else if (this._spent && x < 0.4) { this._spent = false; if (!this.voNow) this.voices.start('breath_out', { pos: P.pos, gain: 0.8 }); }
  }
  /** How hot is the fight: foes that are close and awake, her own wounds, blows falling. Drives the layers of the score. */
  _hunt(dt) { this._heat *= Math.exp(-dt / 14); const P = this.G.player; if (!this.fighting) { const v = this.cine || !P?.pos || P.hp <= 0 ? 0 : P.speed ?? 0, go = v > 4.5 ? 1 : v > 0.8 ? 0.62 : 0; this._go += (go - this._go) * Math.min(1, dt / (go > this._go ? 4 : 9)); this.music.intensity(0.45 * this._go); return; } const L = this.G.enemies?.list || this.G.enemies?.active || []; let near = 0; if (P?.pos) for (const q of L) { const p = q?.pos; if (p && !q.dead && q.alive !== false && q.state !== 'asleep') { const d = Math.hypot(p.x - P.pos.x, p.z - P.pos.z); if (d < 18) near += 1 - d / 24; } } const hp = P?.hp !== undefined && P?.maxHp ? 1 - P.hp / P.maxHp : 0; this.music.intensity(0.22 + this._heat + Math.min(0.45, near * 0.11) + hp * 0.25 + (this.boss ? 0.25 : 0));
    if (hp > 0.72 && P.hp > 0) { this._hb = (this._hb || 0) - dt; if (this._hb <= 0) { this._hb = 0.95 - (hp - 0.72) * 1.1; this.voices.start('heartbeat', { gain: 0.5 + (hp - 0.72) * 1.8 }); } } }
  debugState() { const b = {}; for (const k in this.banks.b) b[k] = this.banks.b[k].buf ? 'ok' : '...'; return { ear: +this.voices.ear.toFixed(3), ctx: this.ctx?.state || 'none', t: +this.now().toFixed(2), voices: this.voices.list.length, hrtf: this.voices.hrtf, stolen: this.voices.stolen, missing: this.voices.missing, banks: b, mb: +(this.banks.bytes / 1048576).toFixed(1), failed: this.banks.failed, space: this.beds.space, mood: this.beds.mood, beds: Object.fromEntries(Object.entries(this.beds.on).map(([k, v]) => [k, +v.g.toFixed(2)])), fires: this.beds.emit.size, music: this.music.info(), ducks: this.graph ? [...this.graph.ducks.keys()] : [], level: this.graph?.rms() }; }
}
