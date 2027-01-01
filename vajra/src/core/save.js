// G.save: progress that survives crashes, power cuts, old versions and browsers without storage. Nothing here ever throws.
//
//   G.save.read()            current slot's data (always a complete object, treat as read-only)      .has  true when there is progress to continue
//   G.save.write(patch)      deep-merges plain objects (arrays and scalars replace) and stores it; returns true when it reached the disk
//   G.save.clear(slot?)      wipe a slot       .newGame(slot?)  wipe and start fresh      .select(n)  switch slot 1..3
//   G.save.slots             [{id, empty, current, chapter, checkpoint, playtime, updated, difficulty, completed}]
//   G.save.exportCode() / importCode(str)    a text code, for browsers that forbid storage (sandboxed frames)      readCode(str) -> the save in it or null, changes nothing
//   G.save.persistent        false when we are only keeping progress in memory: there is no storage, or it refused the last write. Every later write tries again
// Each slot is two alternating records with a sequence number and checksum: a torn write can only lose the newest one.
// Autosaves on: checkpoint, quest:update, quest:done, astra:unlock, vajra:reforged, diya:lit, boss:end, player:die (stats only).
// Nothing is autosaved while the state is boot|menu|credits|photo, so a title-screen backdrop cannot overwrite progress.
// Emits: save:written {slot,reason,persistent}   save:loaded {slot}   save:recovered {slot}  (newest record was damaged, previous one used)

const KEY = 'vajra.save', SLOTS = 3;
export const SAVE_VERSION = 2;

export const blank = () => ({
  version: SAVE_VERSION, created: 0, updated: 0, playtime: 0, started: false, completed: false, completions: 0, difficulty: null,
  chapter: 1, chapterMax: 1, checkpoint: null, // checkpoint: {id, pos:[x,y,z], chapter}
  quest: { id: null, step: 0, done: [] }, astras: [], reforged: false, diyas: [], bosses: [], codex: [], tutorials: [], flags: {},
  hero: { hp: null, tejas: null, ojas: null }, stats: { deaths: 0, kills: 0, parries: 0, perfectCatches: 0, damageTaken: 0 },
});

/** version -> function upgrading data from that version to the next. Never remove one. */
const MIGRATIONS = {
  1: (d) => { d.chapterMax = Math.max(d.chapterMax || 1, d.chapter || 1); if (Array.isArray(d.checkpoint)) d.checkpoint = { id: 'legacy', pos: d.checkpoint, chapter: d.chapter || 1 }; return d; },
};

const plain = (v) => v !== null && typeof v === 'object' && !Array.isArray(v) && !v.isVector3;
const pos3 = (p) => (Array.isArray(p) ? p.slice(0, 3).map(Number) : p && typeof p === 'object' ? [+p.x || 0, +p.y || 0, +p.z || 0] : null);
export function merge(into, patch) {
  for (const k in patch) { const v = patch[k]; if (k === '__proto__' || v === undefined || typeof v === 'function') continue; if (plain(v) && plain(into[k])) merge(into[k], v); else into[k] = v?.isVector3 ? pos3(v) : v && typeof v === 'object' ? JSON.parse(JSON.stringify(v)) : v; }
  return into;
}
export function checksum(s) { // cyrb53
  let a = 0xdeadbeef, b = 0x41c6ce57; for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909); b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
}
const pack = (seq, data) => { const body = JSON.stringify(data); return JSON.stringify({ seq, sum: checksum(seq + '|' + body), body }); };
function unpack(str) { // -> {seq,data} | null (absent) | false (damaged)
  if (!str) return null;
  try { const r = JSON.parse(str); if (!Number.isInteger(r.seq) || typeof r.body !== 'string' || r.sum !== checksum(r.seq + '|' + r.body)) return false; const data = JSON.parse(r.body); return plain(data) ? { seq: r.seq, data } : false; } catch { return false; }
}
/** Bring any stored object to the current shape: run migrations, fill missing fields, drop values of the wrong type. */
export function migrate(d) {
  let v = Number.isInteger(d.version) ? d.version : 1;
  while (v < SAVE_VERSION) { try { d = MIGRATIONS[v]?.(d) || d; } catch { /* keep what we have */ } v++; }
  const out = blank();
  const fill = (o, src) => { for (const k in src) { if (!(k in o)) { o[k] = src[k]; continue; } const a = o[k], b = src[k]; if (a === null) o[k] = b; else if (Array.isArray(a)) { if (Array.isArray(b)) o[k] = b; } else if (plain(a)) { if (plain(b)) fill(a, b); } else if (typeof a === typeof b && !(typeof b === 'number' && !Number.isFinite(b))) o[k] = b; } return o; };
  fill(out, d); out.version = Math.max(SAVE_VERSION, v); out.chapter = Math.min(4, Math.max(1, out.chapter | 0)); out.chapterMax = Math.min(4, Math.max(out.chapter, out.chapterMax | 0));
  if (out.checkpoint && !(plain(out.checkpoint) && pos3(out.checkpoint.pos)?.every(Number.isFinite))) out.checkpoint = null;
  return out;
}

class MemoryStore { constructor() { this.m = new Map(); } getItem(k) { return this.m.get(k) ?? null; } setItem(k, v) { this.m.set(k, String(v)); } removeItem(k) { this.m.delete(k); } }
function openStore(wanted) {
  if (wanted) try { const s = globalThis.localStorage, t = KEY + '.test'; s.setItem(t, '1'); if (s.getItem(t) !== '1') throw 0; s.removeItem(t); return [s, true]; } catch { /* blocked, missing or full */ }
  return [new MemoryStore(), false];
}

export default class Save {
  static id = 'save';
  constructor(G, store) {
    this.G = G; const persist = !G.harness || G.params?.get('persist') === '1';
    if (store) { this.store = store; this.persistent = true; } else [this.store, this.persistent] = openStore(persist); this.real = this.persistent; this.held = new Map(); // slot -> the record the disk did not take
    let c = 1; try { c = +this.store.getItem(KEY + '.current') || 1; } catch { /* default */ }
    this.slot = Math.min(SLOTS, Math.max(1, c)); this.state = null; this._clock = 0; this.data = blank(); this._load();
  }
  _recs(slot) { const get = (n) => { try { return unpack(this.store.getItem(`${KEY}.${slot}.${n}`)); } catch { return null; } }; return [get('a'), get('b')]; }
  _best(slot) { const h = this.held.get(slot); if (h) return { rec: unpack(h), damaged: false }; const [a, b] = this._recs(slot); return { rec: a && b ? (a.seq >= b.seq ? a : b) : a || b || null, damaged: a === false || b === false }; }
  _load() {
    const { rec, damaged } = this._best(this.slot); this.seq = rec ? rec.seq : 0; this.data = rec ? migrate(rec.data) : blank();
    if (damaged && rec) this.G.events?.emit('save:recovered', { slot: this.slot });
    this.G.events?.emit('save:loaded', { slot: this.slot });
  }
  read() { return this.data; }
  get has() { return !!this.data.started; }
  write(patch = {}, reason = 'manual') {
    try { merge(this.data, patch); } catch (e) { console.warn('[save] patch refused', e.message); return false; }
    const d = this.data, now = Date.now(); if (!d.created) d.created = now; d.updated = now; d.started = true; d.version = SAVE_VERSION; d.playtime = Math.round(d.playtime + this._clock); this._clock = 0;
    d.chapterMax = Math.max(d.chapterMax, d.chapter); d.difficulty = this.G.settings?.get('gameplay.difficulty') ?? d.difficulty;
    return this._commit(reason);
  }
  _commit(reason) {
    let ok = false;
    try {
      const seq = this.seq + 1, key = `${KEY}.${this.slot}.${seq % 2 ? 'a' : 'b'}`, str = pack(seq, this.data);
      try { this.store.setItem(key, str); } catch (e) { // quota: drop the record we were going to overwrite and retry once
        try { this.store.removeItem(key); this.store.setItem(key, str); } catch { throw e; }
      }
      ok = this.store.getItem(key) === str; if (ok) { this.seq = seq; this.held.delete(this.slot); if (this.real && !this.persistent && !this.held.size) { this.persistent = true; console.info('[save] storage takes saves again'); } } // otherwise the previous record is still the newest valid one
    } catch (e) { // full, or refused this once: hold it here and try the disk again with the next save
      if (this.persistent) console.warn('[save] storage failed, keeping progress in memory for now:', e.message); this.persistent = false; try { this.held.set(this.slot, pack(this.seq + 1, this.data)); } catch { /* unserialisable */ }
    }
    this.G.events?.emit('save:written', { slot: this.slot, reason, persistent: this.persistent && ok }); return ok && this.persistent;
  }
  clear(slot = this.slot) { this.held.delete(slot); for (const n of ['a', 'b']) try { this.store.removeItem(`${KEY}.${slot}.${n}`); } catch { /* ignore */ } if (slot === this.slot) { this.seq = 0; this.data = blank(); this._clock = 0; } }
  newGame(slot = this.slot) { this.select(slot); const keep = { completions: this.data.completions, codex: this.data.codex }; this.clear(slot); merge(this.data, keep); return this.data; }
  select(slot) { slot = Math.min(SLOTS, Math.max(1, slot | 0)); if (slot !== this.slot) { this.slot = slot; try { this.store.setItem(KEY + '.current', String(slot)); } catch { /* ignore */ } this._clock = 0; this._load(); } return this.data; }
  get slots() {
    const out = [];
    for (let i = 1; i <= SLOTS; i++) { const { rec } = this._best(i), d = i === this.slot ? this.data : rec ? migrate(rec.data) : blank(); out.push({ id: i, empty: !d.started, current: i === this.slot, chapter: d.chapter, chapterMax: d.chapterMax, checkpoint: d.checkpoint, playtime: d.playtime, updated: d.updated, difficulty: d.difficulty, completed: d.completed }); }
    return out;
  }
  exportCode() { try { const b = new TextEncoder().encode(pack(this.seq, this.data)); let s = ''; for (const c of b) s += String.fromCharCode(c); return 'VAJRA1.' + btoa(s); } catch { return ''; } }
  readCode(code) { try { const m = /VAJRA1\.([A-Za-z0-9+/=]+)/.exec(String(code).replace(/\s+/g, '')), r = m && unpack(new TextDecoder().decode(Uint8Array.from(atob(m[1]), (c) => c.charCodeAt(0)))); return r ? migrate(r.data) : null; } catch { return null; } }
  importCode(code) {
    const d = this.readCode(code); if (!d) return false; if (this._due) { clearTimeout(this._due); this._due = 0; } this._clock = 0; this.data = d; d.started = true; this._commit('import'); this.G.events?.emit('save:loaded', { slot: this.slot }); return true;
  }
  init() {
    const ev = this.G.events, d = () => this.data, live = () => this.state === null || this.state === 'playing' || this.state === 'cinematic' || this.state === 'paused' || this.state === 'dead';
    const add = (arr, v) => { if (v !== undefined && v !== null && !arr.includes(v)) arr.push(v); };
    const auto = (type, fn) => ev?.on(type, (p) => { if (!live()) return; try { if (fn(p || {}) !== false) this._soon(type); } catch (e) { console.warn('[save]', type, e.message); } });
    // Reaching the credits from play completes the game; opening them from the title does not.
    ev?.on('game:state', (p) => { const was = this.state; this.state = p.state; if (p.state === 'credits' && (was === 'playing' || was === 'cinematic')) { merge(this.data, { completed: true, completions: this.data.completions + 1 }); this.write({}, 'completed'); } });
    auto('checkpoint', (p) => { d().chapter = this.G.chapter || this.G.layout?.chapterAt?.(pos3(p.pos)?.[2] ?? 0) || d().chapter; d().checkpoint = { id: p.id ?? null, pos: pos3(p.pos), chapter: d().chapter }; });
    auto('quest:update', (p) => { d().quest.id = p.id ?? d().quest.id; d().quest.step = p.step ?? 0; });
    auto('quest:done', (p) => add(d().quest.done, p.id));
    auto('astra:unlock', (p) => add(d().astras, p.id)); auto('vajra:reforged', () => { d().reforged = true; }); auto('boss:end', (p) => add(d().bosses, p.id));
    auto('diya:lit', (p) => { const q = pos3(p.pos); if (!q) return false; add(d().diyas, q.map((n) => +n.toFixed(1)).join(',')); });
    const count = (type, fn) => ev?.on(type, (p) => { if (live()) fn(d().stats, p || {}); });
    count('player:die', (s) => { s.deaths++; this._soon('player:die'); }); count('enemy:death', (s) => { s.kills++; }); count('player:parry', (s) => { s.parries++; });
    count('vajra:catch', (s, p) => { if (p.perfect) s.perfectCatches++; }); count('player:hurt', (s, p) => { s.damageTaken = Math.round(s.damageTaken + (+p.dmg || 0)); });
    try { addEventListener('pagehide', () => this._flush()); document.addEventListener('visibilitychange', () => { if (document.hidden) this._flush(); }); } catch { /* not a browser */ }
  }
  /** Coalesce bursts: several events in the same moment make one write, off the hot path. */
  _soon(reason) { this._reason = reason; if (this._due) return; this._due = setTimeout(() => this._flush(), 120); }
  _flush() { if (!this._due) return false; clearTimeout(this._due); this._due = 0; return this.write({}, this._reason); }
  update() { if (this.state === 'playing' || this.state === 'cinematic') this._clock += this.G.realDt || 0; }
  debugState() { return { slot: this.slot, chapter: this.data.chapter, checkpoint: this.data.checkpoint?.id ?? null, seq: this.seq, persistent: this.persistent }; }
}
