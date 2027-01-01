// G.dialogue: who speaks, when, and what gives way. Voice and subtitle on one clock; with no recordings (or no sound allowed yet) the same lines run on reading time.
//
//   say(key, {pos, now, gap, pri}) -> Promise<{key, played, skipped, cut, dur}>     a story line. Lines queue in the order they were asked for. Never rejects.
//   bark(key | [keys], {cooldown=20, pos, pri, wait}) -> bool    a remark. Dropped while a story line speaks, or when it was said less than `cooldown` seconds ago. Lines of the demons
//        (vritra.* shushna.* yantra.* tvashtr.* indra.*) rank above remarks: they cut one off and wait up to 5 s for a story line to finish.
//   skip()  the line on screen, now      clear(why)  everything, queue included      speaking  current  queue  history [{key, speaker, text, chapter, t, bark}]  (the last 200, newest last)
//   text(key)  lineDur(key)  speaker(key)     hasVoice(key)
// Priorities: 3 story, 2 demon, 1 remark. Higher cuts lower with a short fade, except that a demon whose voice is sounding is heard out, and so is a remark with less than two and a half seconds to go: the story line waits for the end. Equal waits (story) or is dropped (remark).
// Clock: real time that stops while the game is paused. Slow motion does not stretch a voice, so it must not stretch its subtitle either.
// assets/audio/vo/vo.json gives the length and speaker of every recording; lines that are not in it are text only and nothing is fetched for them.
// A remark waits not quite half a second before it sounds, and is dropped without a trace if something more important comes in that time.
// A recording that arrives late moves the end of its line by as much; one that arrives after its line is over is not played.
// EMITS dialogue:line {speaker, name, key, vo, dur, text, bark, pos}   dialogue:voice {key, late}   dialogue:end {key, skipped}   dialogue:idle
// HEARS game:state (pause holds the voice too), cine:start (remarks stop), settings:changed (language)
import { wireCues } from '../ui/i18n/cues.js'; // Arani's remarks and Shushna's taunts in a fight
const WHO = { dad: 'dadhichi', dadhichi: 'dadhichi', ara: 'arani', arani: 'arani', tva: 'tvashtr', tvashtr: 'tvashtr', tvashta: 'tvashtr', vri: 'vritra', vritra: 'vritra', ind: 'indra', indra: 'indra', shu: 'shushna', shushna: 'shushna', yan: 'yantra', yantra: 'yantra', nar: 'narrator', narrator: 'narrator', sutra: 'narrator', rishi: 'narrator' };
const DEMON = /^(vritra|shushna|yantra|tvashtr|indra)\./, CPS = { en: 14.5, hi: 12.5 }, TAIL = 0.18, GAP = 0.26, clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

/** Any sensible shape of vo.json -> {en: Map(key -> {dur, speaker}), hi: Map} */
export function readVo(j) {
  const out = { en: new Map(), hi: new Map() }; if (!j || typeof j !== 'object') return out; const num = (v) => (typeof v === 'number' ? v : +(v?.dur ?? v?.duration ?? v?.d ?? v?.len ?? v?.sec) || 0), who = (v, p) => v?.speaker || v?.who || p?.speaker || p?.who || null;
  const put = (l, k, v, p) => { const d = num(v); if (d > 0 && out[l]) out[l].set(String(k).replace(/\.(mp3|ogg|m4a|opus)$/, ''), { dur: d, speaker: who(v, p), file: v?.file || null, env: v?.env || null }); };
  const lines = (o) => { for (const [k, v] of Array.isArray(o) ? o.map((x) => [x.key || x.id, x]) : Object.entries(o)) { if (!v) continue; if (typeof v === 'number' || num(v)) { put(v.lang || 'en', k, v); if (!v.lang && v.hi !== undefined) put('hi', k, v.hi, v); } else for (const l of ['en', 'hi']) { const q = v[l] ?? v.dur?.[l]; if (q !== undefined) put(l, k, q, v); } } };
  const flat = j.lines || j.keys || null; if (flat) lines(flat); for (const l of ['en', 'hi']) { const o = j[l] || j.langs?.[l] || j.languages?.[l]; if (o && typeof o === 'object') for (const [k, v] of Array.isArray(o) ? o.map((x) => [x.key || x.id, x]) : Object.entries(o.lines || o)) put(l, k, v); } if (!flat && !out.en.size && !out.hi.size) lines(j); return out;
}

export default class Dialogue {
  static id = 'dialogue';
  constructor(G) { this.G = G; this.cur = null; this.queue = []; this.history = []; this.said = new Map(); this.vo = readVo(null); this.dict = {}; this.gapT = 0; this.now = 0; this.last = new Map(); this.stats = { lines: 0, barks: 0, dropped: 0, cut: 0, skipped: 0 }; this.noText = new Set(); }
  async init() {
    const ev = this.G.events; ev.on('cine:start', () => { if (this.cur?.pri < 3) this._end('cut'); this.queue = this.queue.filter((q) => q.pri >= 3 || (q.done({ cut: true }), false)); });
    ev.on('game:state', (e) => { if (e.state === 'paused' || e.state === 'photo') this._hold(true); else if (e.prev === 'paused' || e.prev === 'photo') this._hold(false); if (e.state === 'menu') this.clear('menu'); }); ev.on('settings:changed', ({ key }) => { if (key === 'general.language') this._lang(); });
    wireCues(this.G); const fetchJson = async () => { try { const r = await fetch(new URL('../../assets/audio/vo/vo.json', import.meta.url).href); return r.ok ? await r.json() : null; } catch { return null; } }; this.ready = Promise.all([this._listed() ? fetchJson() : null, this._lang()]).then(([j]) => { if (j) this.vo = readVo(j); }).catch(() => {});
  }
  /** Ask for vo.json only when the build lists it: a missing file would be logged as an error by the browser. */
  _listed() { const f = this.G.assets?.files; return !f || !Object.keys(f).length || Object.keys(f).some((p) => p.endsWith('vo.json') || p.startsWith('audio/vo/')); }
  async _lang() { const l = this.lang; if (this.dict[l]) return; try { const m = await import(`../ui/i18n/${l}.js`), d = m.default || m[l] || m.strings || m; this.dict[l] = typeof d === 'object' ? d : {}; } catch { this.dict[l] = null; } }
  get lang() { return this.G.settings?.get?.('general.language') || 'en'; }
  get voiceLang() { return this.G.settings?.voiceLanguage || this.lang; }
  get speaking() { return !!this.cur; }
  get current() { return this.cur?.key || null; }

  // ---- what we know about a line
  text(key) {
    const find = (d) => { if (!d) return null; if (typeof d[key] === 'string') return d[key]; let o = d; for (const p of String(key).split('.')) { o = o?.[p]; if (o === undefined) return null; } return typeof o === 'string' ? o : o?.text || null; };
    return find(this.dict[this.lang]) ?? find(this.dict.en) ?? (this.G.ui?.hasKey?.(key) ? this.G.ui.t?.(key) : null) ?? null;
  }
  meta(key) { return this.vo[this.voiceLang]?.get(key) || this.vo.en.get(key) || null; }
  hasVoice(key) { return !!this.meta(key); }
  speaker(key) { const m = this.meta(key); if (m?.speaker) return WHO[String(m.speaker).toLowerCase()] || String(m.speaker).toLowerCase(); for (const p of String(key).split('.')) if (WHO[p]) return WHO[p]; return 'narrator'; }
  lineDur(key) { const m = this.meta(key), s = this.text(key) || '', r = clamp(0.95 + s.length / (CPS[this.lang] || 14), 1.5, 14); return m ? m.dur : s ? r : 2.4; }

  // ---- asking
  say(key, o = {}) {
    if (Array.isArray(key)) key = this._pick(key); if (o.now && this.cur) this._end('cut');
    return new Promise((ok) => { const q = { key, pri: o.pri ?? 3, pos: o.pos || null, gap: o.gap ?? GAP, bark: false, t: 0, owner: o.owner || null, done: (r) => ok({ key, played: false, skipped: false, cut: false, ...r }) }; if (this.cur && this.cur.pri < q.pri && !this._heardOut(this.cur)) this._end('cut'); this.queue.push(q); if (!this.cur && this.gapT <= 0) this._next(); });
  }
  bark(key, o = {}) {
    if (Array.isArray(key)) key = this._pick(key); const pri = o.pri ?? (DEMON.test(key) ? 2 : 1), cool = o.cooldown ?? (pri > 1 ? 2 : 20), last = this.last.get(key); if (last !== undefined && this.now - last < cool) { this.stats.dropped++; return false; }
    const q = { key, pri, pos: o.pos || null, gap: 0.1, bark: true, t: 0, wait: o.wait ?? (pri > 1 ? 5 : 0), done: () => {} }, busy = this.cur || this.queue.length || this.G.cine?.playing;
    if (!busy || (this.cur && this.cur.pri < pri && !this.queue.length && !this._heardOut(this.cur))) { if (this.cur) this._end('cut'); this.gapT = 0; this.queue.unshift(q); this._next(); this.stats.barks++; return true; }
    if (q.wait > 0 && !this.queue.some((x) => x.key === key)) { this.queue.push(q); return true; } this.stats.dropped++; return false;
  }
  /** Nobody is cut off in the middle of a word when he is nearly done: a demon is heard out, a remark too unless it is a long one that has hardly begun. */
  _heardOut(q) { return q.voiced && !(q.lead > 0) && (q.pri === 2 || (q.pri === 1 && q.dur - q.t < 2.5)); }
  _pick(list) { const fresh = list.filter((k) => !this.last.has(k)), pool = fresh.length ? fresh : [...list].sort((a, b) => (this.last.get(a) ?? 0) - (this.last.get(b) ?? 0)).slice(0, Math.max(1, list.length >> 1)); return pool[Math.floor((this.G.rng?.() ?? Math.random()) * pool.length)] ?? list[0]; }
  skip() { if (!this.cur) return false; this.stats.skipped++; this._end('skip'); this.gapT = 0.05; return true; }
  clear(why = 'clear') { const q = this.queue.splice(0), r = why === 'skip' ? { skipped: true } : { cut: true }; if (this.cur) this._end(why === 'skip' ? 'skip' : 'cut'); for (const x of q) x.done(r); this.gapT = 0; }

  // ---- speaking
  _next() {
    const i = this.queue.reduce((b, q, n) => (b < 0 || q.pri > this.queue[b].pri ? n : b), -1); if (i < 0) return; const q = this.queue.splice(i, 1)[0], G = this.G, m = this.meta(q.key), text = this.text(q.key), speaker = this.speaker(q.key);
    if (text === null && !m && !this.noText.has(q.key)) { this.noText.add(q.key); console.info(`[dialogue] no text or voice yet for "${q.key}"`); }
    q.t = 0; q.dur = this.lineDur(q.key); q.voiced = false; q.open = false; q.text = text; q.speaker = speaker; this.cur = q; this.last.set(q.key, this.now); this.stats.lines++; this.history.push({ key: q.key, speaker, text, chapter: G.chapter || 0, t: +(G.time?.t ?? 0).toFixed(1), bark: q.bark }); if (this.history.length > 200) this.history.shift();
    q.lead = q.pri === 1 && m && G.audio?.vo ? 0.45 : 0; q.say = () => { q.say = null;
    if (m && G.audio?.vo) { q.open = true; const t0 = this.now; const alive = () => this.cur === q, onstart = () => { q.voiced = true; const late = q.t; if (late > 0.08) { q.dur += late; G.events.emit('dialogue:voice', { key: q.key, late }); } };
      Promise.resolve(G.audio.vo(q.key, { pos: q.pos, alive, onstart })).then((r) => { q.open = false; q.voiced = !!r?.played; if (!q.voiced && this.now - t0 < 0.5) q.dur = Math.max(q.dur, this._read(text)); else if (q.voiced) q.dur = Math.min(q.dur, Math.max(q.t, 0.8)); /* said is said, also where the picture crawls and this clock with it */ }, () => { q.open = false; }); } else q.dur = Math.max(q.dur, m ? this._read(text) : 0);
    G.events.emit('dialogue:line', { speaker, name: `speaker.${speaker}`, key: q.key, vo: m ? q.key : null, dur: q.dur + TAIL, text, bark: q.bark, pos: q.pos }); }; if (!(q.lead > 0)) q.say(); // a remark takes a breath first: if a story line comes in the same moment, nobody hears half a syllable
  }
  _read(s) { return s ? clamp(0.95 + s.length / (CPS[this.lang] || 14), 1.5, 14) * 0.8 : 0; }
  _end(how) {
    const q = this.cur; if (!q) return; this.cur = null; if (q.say) { this.last.delete(q.key); this.history.pop(); this.stats.dropped++; this.gapT = 0; q.done({ cut: true }); return; } if (how !== 'done') { if (q.open || q.voiced || this.meta(q.key)) this.G.audio?.voStop?.(0.15); if (how === 'cut') this.stats.cut++; } if (q.speaker === 'arani') this.G.player?.speak?.(0); this.gapT = q.gap;
    this.G.events.emit('dialogue:end', { key: q.key, skipped: how === 'skip', cut: how === 'cut' }); q.done({ played: q.voiced, skipped: how === 'skip', cut: how === 'cut', dur: q.t });
  }
  /** The voice waits while the game is paused. The player's source simply stops turning. */
  _hold(on) { this.held = on; const v = this.G.audio?.voNow; try { if (v?.s?.playbackRate) v.s.playbackRate.value = on ? 0 : 1; } catch { /* finished meanwhile */ } }
  update() {
    const G = this.G; if (G.paused || this.held) return; const dt = Math.min(0.1, G.realDt ?? G.time?.dt ?? 1 / 60); this.now += dt; const q = this.cur;
    if (q) {
      if (q.say) { if ((q.lead -= dt) > 0) return; q.lead = 0; q.say(); return; } q.t += dt; if (q.speaker === 'arani' && G.player?.speak) G.player.speak(this._mouth(q)); const end = q.t >= q.dur + TAIL; if (end && (!q.open || q.t > q.dur + 1.6)) { this._end('done'); return; }
      const I = G.input; if (q.t > 0.35 && !q.bark && I?.pressed?.('skip') && !I.pressed('dodge') && (G.state?.current ?? 'playing') === 'playing') this.skip(); return;
    }
    if (this.gapT > 0 && (this.gapT -= dt) > 0) return; for (let i = this.queue.length - 1; i >= 0; i--) { const w = this.queue[i]; if (w.bark && (w.t += dt) > w.wait) { this.queue.splice(i, 1); this.stats.dropped++; w.done({ cut: true }); } } if (this.queue.length) this._next(); else if (this._idle !== this.stats.lines) { this._idle = this.stats.lines; G.events.emit('dialogue:idle', {}); }
  }
  /** Lips from the text: open on vowels, closed at commas and stops, a syllable about every 0.18 s. */
  _mouth(q) { const s = q.text || '', i = Math.floor((q.t / Math.max(0.3, q.dur)) * s.length); if (!s || i >= s.length) return 0; const c = s[i].toLowerCase(); return /[.,;:!?…—।]/.test(c) ? 0 : /[aeiouāīūṛआईऊएऐओऔािीुूेैोौ]/.test(c) ? 0.55 + 0.35 * Math.sin(q.t * 17) ** 2 : 0.18 + 0.12 * Math.sin(q.t * 23); }
  debugState() { return { now: this.cur?.key || null, left: this.cur ? +(this.cur.dur - this.cur.t).toFixed(1) : 0, queued: this.queue.map((q) => q.key), voices: this.vo[this.voiceLang]?.size || 0, text: this.dict[this.lang] ? 'ok' : 'none', missing: this.noText.size, ...this.stats }; }
}
