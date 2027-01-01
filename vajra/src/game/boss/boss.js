// G.boss: runs the boss fights. The demons themselves live in ./shushna.js, ./yantra.js and ./vritra.js, on the framework in ./common.js.
//
//   await fight(id, {arena, phase, intro, pos, yaw, lamps, ...})   resolves {id, time, stats} when the boss is beaten. Rejects with an Error named 'Abort' when the player dies, the fight
//                              is replaced, or abort() is called, so the quest can go back to its checkpoint. phase: start there (default: the furthest phase already reached since the
//                              last victory, so a death in phase 2 begins in phase 2; on Tapas always from the start). intro: false skips the opening pose (default: false on a retry).
//   await prepare(id, opts)    load it and let it stand in place without fighting, for a cutscene. fight(id) then uses the same body.       warm(ids) preload, no body in the scene
//   active                     the running BossActor or null (hp, maxHp, phase, state, pos)     get(id)      fighting (bool)
//   abort(reason)  clear()     stop and remove everything       finish(id)  debug: beat it now       reached {id: phase}
// EMITS  boss:start {id, name, hp, maxHp, phase}  boss:phase {id, phase}  boss:hp {id, hp, maxHp}  boss:stagger {id, why}  boss:roar {id}  boss:end {id, time}  boss:abort {id, reason}
//        boss:open/close {id, part} weak points  boss:cue {id, cue, pos}  boss:beat {id, n, of}  boss:hint {id, key}  boss:outro {id, stage}  arena:seal {id, on}
// The last frame of a beaten boss (Yantra kneeling at the gate) stays until clear(), the chapter changes, or the next fight.
// Dev: ?boss=shushna|yantra|vritra[&phase=2] starts it once the world is ready.  tools: __H.G.boss.debugState()
const MODULES = { shushna: './shushna.js', yantra: './yantra.js', vritra: './vritra.js' };
const abortError = (why) => Object.assign(new Error(`boss fight ended: ${why}`), { name: 'Abort', reason: why });

export default class BossSystem {
  static id = 'boss';
  constructor(G) { this.G = G; this.active = null; this.reached = {}; this.classes = {}; this.standing = new Map(); this.job = null; this._offs = []; this._gen = 0; this._warned = new Set(); }
  init() {
    const on = (e, f) => this._offs.push(this.G.events.on(e, f));
    on('player:die', () => { if (this.fighting) this._reject('player'); });
    on('boss:phase', (e) => { if (e.id && e.phase > (this.reached[e.id] || 0)) this.reached[e.id] = e.phase; }); on('chapter:enter', () => { if (!this.fighting) this.clear(); }); on('save:loaded', () => { this.reached = {}; this.abort('load'); }); on('game:quit', () => this.abort('quit'));
    const p = this.G.params, dev = p?.get?.('boss'); if (dev && MODULES[dev]) { const ph = +(p.get('phase') || 0) || undefined; this._dev = () => { this._dev = null; this.fight(dev, { phase: ph, dev: true }).catch(() => {}); }; }
  }
  get fighting() { return !!this.job; }
  get(id) { return this.active?.id === id ? this.active : this.standing.get(id) || null; }
  async _class(id) { if (this.classes[id]) return this.classes[id]; if (!MODULES[id]) throw new Error(`no boss "${id}"`); const m = await import(new URL(MODULES[id], import.meta.url).href); return (this.classes[id] = m.default); }
  async warm(ids = Object.keys(MODULES)) { for (const id of ids) try { await this._class(id); await this.G.assets?.preload?.([`boss_${id}`]); } catch (e) { this._warn(id, e); } }
  _warn(k, e) { if (this._warned.has(k)) return; this._warned.add(k); console.warn(`[boss] ${k}: ${e.message}`); }
  async _make(id, opts) {
    const gen = ++this._gen, C = await this._class(id); const old = this.standing.get(id); if (old && !opts.fresh && old.state === 'dormant') { Object.assign(old.opts, opts); return old; } if (old) { old.dispose?.(); this.standing.delete(id); }
    const b = new C(this.G, opts); await b.load(); if (gen !== this._gen) { b.dispose?.(); throw abortError('replaced'); } return b;
  }
  prepare(id, opts = {}) { const p = this._prepare(id, opts), L = { id, p }; this._loading = L; const end = () => { if (this._loading === L) this._loading = null; }; p.then(end, end); return p; }
  async _prepare(id, opts) { const b = await this._make(id, { ...opts }); this.standing.set(id, b); if (opts.pos) { b.pos.set(opts.pos[0] ?? opts.pos.x, opts.pos[1] ?? opts.pos.y, opts.pos[2] ?? opts.pos.z); b.stand?.(b.pos, opts.yaw ?? b.yaw); } return b; }
  fight(id, opts = {}) {
    if (this.job) this._reject('replaced'); if (this.active) { this.active.dispose?.(); this.active = null; }
    const job = { id, done: false }; const promise = new Promise((resolve, reject) => { job.resolve = resolve; job.reject = reject; }); promise.catch(() => { /* a fight nobody waits for may be aborted quietly */ }); this.job = job; this._run(job, id, opts).catch((e) => { if (e.name !== 'Abort') console.error('[boss]', e); if (this.job === job) this.job = null; if (!job.done) { job.done = true; job.reject(e); } }); return promise;
  }
  async _run(job, id, opts) {
    let hard = 'kshatriya'; try { hard = this.G.settings?.get('gameplay.difficulty') || hard; } catch { /* no key */ } const back = hard === 'tapas' ? 1 : this.reached[id] || 1, phase = opts.phase || back, retry = phase > 1 || (this.reached[id] || 0) > 0;
    if (this._loading?.id === id) await this._loading.p.catch(() => {}); // a cutscene that was skipped is still loading him: take that body, do not throw it away half compiled
    const b = await this._make(id, { ...opts, intro: opts.intro ?? !retry }); if (job.done || this.job !== job) { if (this.standing.get(id) === b) this.standing.delete(id); /* she fell while he was still loading */ b.dispose?.(); throw abortError('replaced'); }
    this.standing.delete(id); for (const [k, s] of this.standing) { s.dispose?.(); this.standing.delete(k); } this.active = b; b.onDone = (r) => { if (job.done) return; job.done = true; if (this.job === job) this.job = null; delete this.reached[id]; job.resolve(r || { id }); }; b.start(phase); this._watch = 0;
  }
  _reject(why) { const j = this.job; if (!j || j.done) return; j.done = true; this.job = null; const b = this.active; if (b) { b.rest?.(); b._fade = why === 'player' ? 6 : 0; } this.G.events.emit('boss:abort', { id: j.id, reason: why }); j.reject(abortError(why)); }
  abort(why = 'abort') { this._gen++; this._reject(why); this.clear(); }
  clear() { if (this.job) { this._reject('clear'); } this.active?.dispose?.(); this.active = null; for (const s of this.standing.values()) s.dispose?.(); this.standing.clear(); }
  finish(id) { const b = this.active; if (b && (!id || b.id === id)) { b.gate = 0; b.immune = false; b.hp = 0; b.end?.(); } }
  _guard(b, fn, what) { try { fn(); b._bad = 0; } catch (e) { b._bad = (b._bad || 0) + 1; if (b._bad < 4) console.error(`[boss] ${b.id} ${what}`, e); if (b._bad === 30 && b.brain) { b.brain.stop(); if (b.state === 'fight' && b.fight) b.brain.run(b.fight(), 'recover'); } } }
  fixedUpdate(h) {
    if (this._dev && this.G.player?.pos && (this.G.time?.t ?? 1) > 0.2) this._dev(); const b = this.active; if (b) { if (this.G.cine?.playing && b.state !== 'outro' && b.state !== 'done') return; this._guard(b, () => b.fixedUpdate(h), 'step'); if (this.active === b && b._fade > 0) { b._fade -= h; const P = this.G.player; if (!this.job && P && P.alive !== false && P.hp > 0) { b.dispose?.(); this.active = null; } } } // after a death the demon stays until she stands up again somewhere
    for (const s of this.standing.values()) this._guard(s, () => s.fixedUpdate(h), 'stand');
  }
  update(dt) { const b = this.active; if (b) this._guard(b, () => b.update(dt), 'draw'); for (const s of this.standing.values()) this._guard(s, () => s.update(dt), 'draw'); }
  dispose() { this.clear(); for (const f of this._offs) f(); this._offs.length = 0; }
  debugState() { return { active: this.active ? this.active.id : null, fighting: this.fighting, reached: { ...this.reached }, standing: [...this.standing.keys()], boss: this.active?.debugState?.() || null }; }
}
