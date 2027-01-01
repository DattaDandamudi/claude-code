// G.quest: runs the story. Chapter files export `beats` (contract: story/README.md); this plays them in order, brings the player back after a death, hands over between chapters and saves.
//
//   begin(chapter=1)   a new run from the first beat of a chapter, with the equipment she has there        resume()   from the save        restart()   from the last checkpoint, after a death
//   goto(beatId | checkpointId)       debug start; a beat without checkpoint is reached by fast-forwarding from the nearest one before it      stop(why)   leave the story (title screen)
//       all four return a promise that resolves when the player can be shown the world (setup done, run() started). `false` when something newer replaced it.
//   skip()             fast-forward the current beat: lines, cutscenes and waits end at once, fights count as won, triggers and interactables are fired so their handlers run
//   skipFight()        win the running encounter or boss properly (his end is still played). canSkipFight: on Katha always, otherwise after three deaths at the same checkpoint
//   Abort              the error every awaited S call rejects with when the beat is cut short      active  chapter  beat  objective {key, at}  target {pos, kind, id}|null  deaths (at this checkpoint)
//   list() -> [{id, chapter, checkpoint}]   beats(ch) -> Promise<[beat]>   debugState()
//   passFight()        skipFight(), or if that fight has not begun yet (she died and stands before it): the one she fell in, or else the next, is passed over when it comes. Once
//   skipFights = true  (or ?skipfights=1) every encounter and boss is won at once, for tests
// EMITS quest:beat {id, chapter, index, count, resumed}   quest:update {id, step, textKey, at, vars}   quest:done {id}   quest:target {pos, kind, id}   quest:finished   checkpoint {id, pos, beat}   chapter:loading {chapter, on}
//       tutorial:show {key, action}   tutorial:done {key}   fade {k, sec}   assist:offer {deaths, kind}
// Everything waits on fixedUpdate. When no chapter file has beats yet, story/fallback.js carries the player through with what there is.
import { Abort, isAbort, quietAborts } from './story/abort.js';
import { Scope, vec } from './story/scope.js';
import { fallback } from './story/fallback.js';
import { Pocket } from './story/pocket.js';

/** What she owns at the start of a chapter. */
export const LOADOUT = { 1: { form: 'none', astras: [] }, 2: { form: 'asthi', astras: ['agni'] }, 3: { form: 'asthi', astras: ['agni', 'varuna'] }, 4: { form: 'vajra', astras: ['agni', 'varuna', 'vayu', 'rudra'] } };
const RANK = { none: 0, asthi: 1, vajra: 2 }, ALIAS = { agneya: 'agni', vayavya: 'vayu' }, norm = (a) => { const k = String(a).toLowerCase(); return ALIAS[k] || k; };
const FAST_MAX = 10; // game seconds a fast-forwarded beat may take before it is given up
/** What a beat puts into her hands, declared or read from its text. */
export function grants(beat) {
  if (beat.gives) return { form: beat.gives.form || null, astras: [].concat(beat.gives.unlock || beat.gives.astras || []).map(norm) };
  const src = typeof beat.run === 'function' ? Function.prototype.toString.call(beat.run) : '', f = [...src.matchAll(/\bgive\(\s*['"`](none|asthi|vajra)['"`]/g)].pop(), u = [...src.matchAll(/\bunlock\(\s*['"`](\w+)['"`]/g)];
  return { form: f ? f[1] : null, astras: u.map((m) => norm(m[1])) };
}
export function loadoutAt(list, index, ch) { const o = { form: LOADOUT[ch].form, astras: [...LOADOUT[ch].astras] }; for (let i = 0; i < index; i++) { const g = grants(list[i]); if (g.form) o.form = g.form; for (const a of g.astras) if (!o.astras.includes(a)) o.astras.push(a); } return o; }

export default class Quest {
  static id = 'quest';
  constructor(G) {
    this.G = G; this.Abort = Abort; this.gen = 0; this.active = false; this.chapter = 0; this.scope = null; this.cur = null; this.cp = null; this.lists = new Map(); this.objective = null; this.target = null; this.deaths = 0; this.steps = 0; this.dirty = false; this.errors = []; this.log = []; this.finished = false; this.load = { form: 'none', astras: [] };
    this.entered = new Map(); this.usedT = new Map(); this.uses = new Map(); this.usedI = new Map(); this.snap = null; this.skipFights = G.params?.get?.('skipfights') === '1'; this.importer = (ch) => import(`../world/chapters/ch${ch}.js`); this._tt = 0; this._warned = new Set(); this._cuts = 0;
  }
  init() {
    quietAborts(); this.pocket = new Pocket(this.G); const ev = this.G.events, inc = (k) => (e) => { if (e?.id !== undefined) this[k].set(e.id, (this[k].get(e.id) || 0) + 1); }; // looked up late: a restart replaces the maps
    ev.on('trigger:enter', inc('entered')); ev.on('interact:use', inc('uses'));
    ev.on('player:die', () => { if (!this.active) return; const f = this._fight(); this.fellIn = f ? f.id ?? null : null; this.deaths++; this.gen++; this._kill('death'); if (!this.G.state?.handlesDeath) this._auto = 2; if (this.deaths >= 3) ev.emit('assist:offer', { deaths: this.deaths, kind: 'difficulty' }); });
    // how far she has got with a demon belongs to the checkpoint: the game says so on the screen, so it has to be true after the window was closed too
    ev.on('boss:phase', (e) => { const c = this.cp; if (!this.active || !c || !e?.id || !(e.phase > 1) || (c.boss?.id === e.id && c.boss.phase >= e.phase)) return; c.boss = { id: e.id, phase: e.phase }; try { const d = this.G.save?.read?.(); if (d?.quest?.cp) { d.quest.cp.boss = { ...c.boss }; this.G.save.write?.({}, 'boss'); } } catch (x) { this.fail('save', x); } });
  }

  // ---------------------------------------------------------------------------------------------- the list of beats
  async beats(ch) {
    if (this.lists.has(ch)) return this.lists.get(ch); let m = null; try { m = await this.importer(ch); } catch (e) { if (!/fetch|Cannot find|404|loading/i.test(e.message)) this.fail(`ch${ch}.js`, e); }
    let L = m?.beats ?? m?.default?.beats; if (typeof L === 'function') try { L = L(this.G); } catch (e) { this.fail(`ch${ch} beats()`, e); L = null; }
    if (!Array.isArray(L) || !L.length) { L = fallback(ch, this.G); if (!this._warned.has('fb' + ch)) { this._warned.add('fb' + ch); console.info(`[quest] chapter ${ch} has no beats yet, using the stand-in`); } this.standIn = { ...this.standIn, [ch]: true }; }
    const seen = new Set(); L = L.filter((b, i) => { b.id ||= `ch${ch}_beat${i}`; if (seen.has(b.id)) { console.error(`[quest] two beats are called "${b.id}"`); return false; } seen.add(b.id); return true; }); this.lists.set(ch, L); return L;
  }
  async find(id) { for (let ch = 1; ch <= 4; ch++) { const L = await this.beats(ch), i = L.findIndex((b) => b.id === id); if (i >= 0) return { ch, i, beat: L[i] }; } return null; }
  /** The beat a checkpoint belongs to: its own, or one that is set while it runs (then `inner`). */
  async findCheckpoint(id) { for (let ch = 1; ch <= 4; ch++) { const L = await this.beats(ch); for (let i = 0; i < L.length; i++) { const b = L[i], own = this._cpId(b) === id; if (own || (typeof b.run === 'function' && new RegExp(`checkpoint\\(\\s*['"\`]${String(id).replace(/\W/g, '')}['"\`]|checkpoint\\(\\s*['"\`]${String(id).replace(/\W/g, '').replace(/\d+$/, '')}['"\`]\\s*\\+`).test(Function.prototype.toString.call(b.run)))) return { ch, i, beat: b, inner: !own }; } } return null; }
  async list() { const out = []; for (let ch = 1; ch <= 4; ch++) for (const b of await this.beats(ch)) out.push({ id: b.id, chapter: ch, checkpoint: this._cpId(b) }); return out; }
  _cpId(b) { const c = b.checkpoint; return !c ? null : typeof c === 'string' ? c : c === true ? b.id : c.id || b.id; }

  // ---------------------------------------------------------------------------------------------- coming in
  async begin(ch = 1) { const L = await this.beats(ch); const F = this.flags(); for (const k in F) if (+(/^ch(\d)\./.exec(k)?.[1] || 0) >= ch) delete F[k]; /* what was lit, seen and heard there has not happened yet */ this.pass = null; this.cp = null; this.deaths = 0; if (this.G.boss?.reached) this.G.boss.reached = {}; return this._jump({ ch, i: 0, beat: L[0] }, { fresh: true, why: 'new' }); }
  async resume() {
    this.pass = null; const d = this.G.save?.read?.(), c = d?.quest?.cp, r = (c?.beat && (await this.find(c.beat))) || (d?.quest?.id && (await this.find(d.quest.id))); this.deaths = 0;
    if (!r) return this.begin(Math.min(4, Math.max(1, d?.chapter || 1))); this.cp = c?.beat === r.beat.id ? { ...c } : null; return this._jump(r, { fresh: true, why: 'load', cp: this.cp });
  }
  async restart() { const c = this.cp, r = c && (await this.find(c.beat)); if (!r) return this.begin(this.chapter || 1); return this._jump(r, { why: 'restart', cp: c }); }
  async goto(id) { const r = typeof id === 'object' ? id : (await this.find(id)) || (await this.findCheckpoint(id)); if (!r) { console.error(`[quest] no beat "${id}". There are: ${(await this.list()).map((b) => b.id).join(' ')}`); return false; } this.cp = null; this.deaths = 0; if (!r.inner) return this._jump(r, { fresh: true, why: 'goto' });
    const hit = new Promise((res) => { this._until = { id, i: r.i, res }; }); if (!(await this._jump(r, { fresh: true, why: 'goto' }))) { this._until = null; return false; } return (await hit) ? this.restart() : false; } // runs the beat through to the mark, then starts from it exactly as a saved game does
  stop(why = 'quit') { this.gen++; this._kill(why); this.active = false; this.objective = null; this._target(null); const G = this.G; G.events.emit('game:quit', { why }); this._quiet(); }
  /** Silence whatever the old run left going. */
  _quiet() { const G = this.G, t = (f) => { try { f(); } catch (e) { this.fail('reset', e); } }; t(() => G.boss?.abort?.('restart')); t(() => G.enemies?.clear?.()); t(() => G.dialogue?.clear?.('restart')); t(() => (G.cine?.stop || G.cine?.abort)?.call(G.cine, 'restart')); t(() => G.vajra?.reset?.()); t(() => G.combat?.cancelAttack?.()); t(() => G.combat?.lock?.(null)); t(() => G.astra?.endRudra?.()); if (G.time) { G.time._slow = 0; G.time._hit = 0; } }
  _kill(why) { const s = this.scope; this.scope = null; s?.end(why); this.G.dialogue?.clear?.(why); }

  async _jump(r, { cp = null, fresh = false, why = '' } = {}) {
    const G = this.G, gen = ++this.gen; this._kill(why); this.active = true; this.finished = false; this._auto = 0; if (G.world) G.world.autoChapter = false; this._quiet();
    const list = await this.beats(r.ch); if (gen !== this.gen) return false; const saved = cp && cp.beat === r.beat.id; let base = r.i; if (!saved) while (base > 0 && !list[base].checkpoint) base--; const beat = list[base];
    if (fresh && this.dirty) this._pristine(); this.chapter = r.ch; if (G.chapter !== r.ch) this._setChapter(r.ch); await this._ready(r.ch, gen); if (gen !== this.gen) return false; this._rewind();
    // equipment: what the story says she has here, and never less than what the save says
    const L = loadoutAt(list, base, r.ch); if (saved) { if (RANK[cp.form] > RANK[L.form]) L.form = cp.form; for (const a of cp.astras || []) if (!L.astras.includes(a)) L.astras.push(a); } this._equip(L, saved ? cp.selected : null);
    if (saved && cp.flags) { const f = this.flags(); for (const k in f) delete f[k]; Object.assign(f, cp.flags); }
    if (saved && cp.boss && G.boss?.reached) G.boss.reached[cp.boss.id] = Math.max(G.boss.reached[cp.boss.id] || 0, cp.boss.phase);
    const own = this._where(beat), at = saved && cp.pos && (cp.inner || !own) ? { pos: cp.pos, yaw: cp.yaw } : own || this._spawn(r.ch), P = G.player;
    if (P) { const v = new G.THREE.Vector3(...at.pos), yaw = at.yaw ?? Math.PI; P.cancel?.(0); P.control = true; P.revive ? P.revive(v, yaw) : P.teleport?.(v, yaw); P.setControl?.(true); const h = saved ? cp.hero : null; if (P.tejas !== undefined) { P.tejas = Math.max(50, h?.tejas || 0); P.ojas = h?.ojas || 0; P._emitStats?.(); } G.cam?.look?.(yaw, -0.13); G.cam?.cut?.(); }
    const mood = (saved && cp.inner && cp.mood) || beat.mood || (saved && cp.mood) || null; if (mood) G.world?.mood?.(mood, 0); else if (G.world?.mood) { const M = (await import('../world/moods.js').catch(() => null))?.CHAPTER_MOOD; if (gen !== this.gen) return false; if (M?.[r.ch]) G.world.mood(M[r.ch], 0); }
    if (G.world?.regrow && (G.world.regrown || beat.regrow)) G.world.regrow(beat.regrow || 0); this.objective = null; if (saved && cp.objective) this.objective = { key: cp.objective, at: null, vars: cp.objVars || null }; G.events.emit('quest:update', { id: beat.id, step: 0, textKey: this.objective?.key ?? null, vars: this.objective?.vars ?? null, resumed: true });
    return new Promise((live) => { this._chain(gen, r.ch, base, { resumed: (saved && cp.id) || this._cpId(beat) || beat.id, fresh: why === 'new', to: r.i, live }).catch((e) => this.fail('chain', e)).finally(() => live(gen === this.gen)); });
  }
  /** Worlds keep what was done to them. For another save or another chapter they are taken down and built again. */
  _pristine() { const G = this.G, W = G.world; this.dirty = false; for (const m of [this.entered, this.usedT, this.uses, this.usedI]) m.clear(); this.snap = null; if (!W?.chapters?.keys || !W.drop) return; for (const ch of [...W.chapters.keys()]) try { W.drop(ch); } catch (e) { this.fail('drop', e); } G.chapter = 0; }
  _setChapter(ch) { const G = this.G, P = G.player, p = P?.pos?.clone?.(), yaw = P?.yaw, prev = G.chapter; G.setChapter?.(ch); if (G.chapter !== ch) G.chapter = ch; if (p && prev && Math.abs(prev - ch) === 1 && P.pos.distanceTo(p) > 0.5) P.teleport(p, yaw); }
  async _ready(ch, gen) {
    const W = this.G.world; if (!W?.ready) return; let done = false, told = false; const p = Promise.resolve(W.ready(ch)).then(() => { done = true; }, (e) => { done = true; this.fail(`world ch${ch}`, e); }); await Promise.race([p, new Promise((r) => { const ch2 = new MessageChannel(); let n = 0; ch2.port1.onmessage = () => { if (done || ++n > 4) { ch2.port1.close(); r(); } else ch2.port2.postMessage(0); }; ch2.port2.postMessage(0); })]);
    if (!done) { told = true; this.loading = ch; this.G.events.emit('chapter:loading', { chapter: ch, on: true }); await p; } if (told) { this.loading = 0; if (gen === this.gen) this.G.events.emit('chapter:loading', { chapter: ch, on: false }); }
  }
  _equip(L, selected) {
    const G = this.G; this.load = { form: L.form, astras: [...L.astras] }; const V = G.vajra; if (V?.setForm && V.form !== L.form) { if (V.form !== 'none') V.setForm('none'); if (L.form !== 'none') V.setForm(L.form); V.reset?.(); }
    if (G.astra?.restore) G.astra.restore({ unlocked: L.astras, selected: selected || L.astras.filter((a) => a !== 'rudra').pop() || null });
  }
  /** Where a beat starts: written down by its author, in the layout, or something in the world with that name. */
  _where(b) {
    const c = b.checkpoint, p = vec(b.pos || (c && c.pos)), id = typeof c === 'string' ? c : c?.id; if (p) return { pos: p, yaw: b.yaw ?? c?.yaw }; const S = id && (this.G.layout?.SPAWNS?.[id] || this.G.world?.chapters?.get?.(this.chapter)?.mod?.points?.[id]); if (S) return { pos: vec(S.pos || S), yaw: S.yaw };
    const q = id && this.placeOf(id); if (!q) return null; const g = this.G.physics?.ground?.(q[0], q[2], q[1] + 1.5); return { pos: [q[0], g ? g.y : q[1], q[2]] };
  }
  _spawn(ch) { const s = this.G.world?.spawnPoint?.(ch) || this.G.layout?.SPAWNS?.[ch] || { pos: [0, 0, 0], yaw: Math.PI }; return { pos: vec(s.pos), yaw: s.yaw }; }

  // ---------------------------------------------------------------------------------------------- the run
  async _chain(gen, ch, i, { resumed = null, fresh = false, to = i, live = null } = {}) {
    let first = true;
    while (gen === this.gen) {
      const L = await this.beats(ch); if (gen !== this.gen) return;
      if (i >= L.length) { if (ch >= 4) { this._finish(); live?.(true); return; } ch++; i = 0; to = -1; await this._handover(ch, gen); continue; }
      const fast = i < to || (i === to && !!this._until), r = await this._beat(gen, ch, i, L[i], { resumed: first ? resumed : null, fresh: first && fresh, setup: first, fast, live: i >= to ? live : null }); first = false; if (gen !== this.gen || r === 'gone') return;
      if (r === 'cut') { if (++this._cuts > 5) { this.fail(L[i].id, new Error('cut short again and again: going on')); this._cuts = 0; i++; continue; } this.restart(); return; }
      if (r.next) { const n = await this.find(r.next); if (gen !== this.gen) return; if (n) { if (n.ch !== ch) { await this._handover(n.ch, gen); if (gen !== this.gen) return; } ch = n.ch; i = n.i; to = -1; continue; } this.fail(L[i].id, new Error(`S.next("${r.next}"): no such beat`)); } i++;
    }
  }
  async _beat(gen, ch, i, beat, { resumed, fresh, setup, fast, live }) {
    const G = this.G, sc = (this.scope = new Scope(this, beat, { resumed, fresh, fast })); this.cur = { ch, i, beat }; this.chapter = ch; this.dirty = true; let ended; const over = new Promise((r) => { ended = r; }); sc.tidy.push((why) => ended(why)); this.log.push({ id: beat.id, t: +(G.time?.t ?? 0).toFixed(1) }); if (this.log.length > 200) this.log.shift();
    G.events.emit('quest:beat', { id: beat.id, chapter: ch, index: i, count: this.lists.get(ch)?.length, resumed, fast }); let res = 'done', err = null;
    if (beat.checkpoint && !fast) this._checkpoint(beat, { keep: resumed && this.cp?.beat === beat.id ? this.cp : null });
    try { if (setup && beat.setup) await beat.setup(sc.S); if (sc.dead) throw new Abort(sc.why); live?.(true); await Promise.race([(async () => beat.run?.(sc.S))().catch((e) => { err = e; }), over]); if (err) throw err; } catch (e) { if (gen !== this.gen) return 'gone'; if (!isAbort(e)) this.fail(beat.id, e); else if (!sc.dead) res = 'cut'; }
    if (gen === this.gen && this._until?.i === i) { const u = this._until; this._until = null; u.res(false); } // the beat ended and never set that mark
    if (gen !== this.gen || (sc.dead && sc.why !== 'next' && sc.why !== 'slow')) { sc.end('gone'); return 'gone'; } live?.(true); const next = sc.nextId; sc.end(res === 'cut' ? 'cut' : 'done'); if (this.scope === sc) this.scope = null; if (res === 'cut') return 'cut'; this._cuts = 0;
    if (G.player?.alive !== false && !G.cine?.playing) G.player?.setControl?.(true); G.events.emit('quest:done', { id: beat.id }); return { next };
  }
  finishBeat(sc) { sc.end('next'); }
  async _handover(ch, gen) { const G = this.G; this.chapter = ch; if (G.chapter !== ch) this._setChapter(ch); await this._ready(ch, gen); }
  _finish() { this.finished = true; this.active = false; this._target(null); const G = this.G; G.events.emit('quest:finished', {}); G.state?.credits?.(); }

  // ---------------------------------------------------------------------------------------------- checkpoints and the save
  _checkpoint(beat, { keep = null } = {}) {
    const G = this.G, P = G.player, id = this._cpId(beat), w = this._where(beat), pos = w?.pos || vec(P?.safe?.[0] || P?.pos) || [0, 0, 0];
    if (keep) { this.cp = { ...keep }; this._snapshot(); } else { this.pass = null; this.fellIn = null;  this.cp = this._state({ beat: beat.id, id, pos, yaw: w?.yaw ?? P?.yaw ?? Math.PI, inner: false, chapter: this.chapter }); this.deaths = 0; this._snapshot(); } this._store('checkpoint');
  }
  checkpointAt(id, { pos, yaw } = {}, sc) { const mark = this._until?.id === id ? this._until : null; if (sc.fast && !mark) return; if (mark) { this._until = null; mark.res(true); } const P = this.G.player, p = vec(pos) || vec(P?.onGround === false ? P.safe?.[0] : P?.pos) || [0, 0, 0]; this.cp = this._state({ beat: sc.beat.id, id, pos: p, yaw: yaw ?? P?.yaw ?? Math.PI, inner: true, chapter: this.chapter }); this.deaths = 0; this._snapshot(); this._store('checkpoint'); }
  _state(o) { const G = this.G, P = G.player; return { ...o, form: this.load.form, astras: [...this.load.astras], selected: G.astra?.selected || null, mood: G.world?.moods?.current?.name || (typeof G.world?.moods?.current === 'string' ? G.world.moods.current : null), objective: this.objective?.key ?? null, objVars: this.objective?.vars ?? null, hero: { hp: null, tejas: Math.round(P?.tejas || 0), ojas: Math.round(P?.ojas || 0) }, flags: { ...this.flags() } }; }
  _store(reason) {
    const G = this.G, c = this.cp; if (!c) return; try { const d = G.save?.read?.(); if (d?.quest) d.quest.cp = JSON.parse(JSON.stringify(c)); G.save?.write?.({ chapter: c.chapter, checkpoint: { id: c.id, pos: c.pos, chapter: c.chapter }, quest: { id: c.beat }, reforged: c.form === 'vajra', astras: c.astras, hero: c.hero }, reason); } catch (e) { this.fail('save', e); }
    G.events.emit('checkpoint', { id: c.id, pos: G.THREE ? new G.THREE.Vector3(...c.pos) : c.pos, beat: c.beat });
  }
  flags() { const d = this.G.save?.read?.(); return d ? (d.flags ||= {}) : (this._flags ||= {}); }
  setFlag(k, v) { this.flags()[k] = v; this.G.save?.write?.({}, 'flag'); }
  _snapshot() { const W = this.G.world?.triggers; this.snap = { entered: new Map(this.entered), usedT: new Map(this.usedT), uses: new Map(this.uses), usedI: new Map(this.usedI), fired: new Set(), on: new Map(), ch: this.chapter }; if (W?.list) { for (const [id, T] of W.list) { if (T.fired) this.snap.fired.add(id); } for (const [id, I] of W.uses) this.snap.on.set(id, { on: I.on, used: I.used }); } }
  /** Triggers and interactables go back to how they were at the checkpoint. */
  _rewind() {
    const s = this.snap, W = this.G.world?.triggers; if (s) for (const k of ['entered', 'usedT', 'uses', 'usedI']) this[k] = new Map(s[k]); if (!W?.list) return;
    for (const [id, T] of W.list) { T.inside = false; if (T.fired && !s?.fired.has(id)) T.reset?.(); } for (const [id, I] of W.uses) { const o = s?.on.get(id); if (o) { I.used = o.used; I.enable(o.on); } else if (s && I.used) { I.used = 0; if (I.once) I.enable(true); } }
  }

  // ---------------------------------------------------------------------------------------------- what S asks for
  give(form) { this.G.vajra?.setForm?.(form); this.load.form = form; }
  unlock(id) { id = norm(id); if (!this.load.astras.includes(id)) this.load.astras.push(id); if (this.G.astra?.unlock) this.G.astra.unlock(id); else this.G.events.emit('astra:unlock', { id }); }
  setObjective(key, sc, o) { const vars = o.vars || (o.n !== undefined ? { n: o.n, total: o.total } : null); this.objective = key ? { key, at: o.at ?? null, vars } : null; this.G.events.emit('quest:update', { id: sc?.beat.id ?? null, step: ++this.steps, textKey: key ?? null, vars, at: o.at ? (typeof o.at === 'string' ? this.placeOf(o.at) : vec(o.at.pos || o.at)) : null }); }
  /** Say the goal again: she ran against something that will not open yet. */
  remind() { const o = this.objective; if (!o) return; this.G.events.emit('quest:update', { id: this.scope?.beat.id ?? null, step: this.steps, textKey: o.key, vars: o.vars, at: o.at ? (typeof o.at === 'string' ? this.placeOf(o.at) : vec(o.at.pos || o.at)) : null }); }
  placeOf(id) { const W = this.G.world?.triggers, T = W?.list?.get(id); if (T) return [T.pos[0], T.pos[1], T.pos[2]]; const I = W?.uses?.get(id); if (I) { const p = I.at?.(); if (p) return vec(p); } const S = this.G.layout?.SPAWNS?.[id]; return S ? vec(S.pos) : null; }
  _missing(w, what) { if (w.t > 2 && !w.told) { w.told = true; console.warn(`[quest] ${this.scope?.beat.id}: waiting for ${what} "${w.id}", which does not exist`); this.errors.push(`no ${what} ${w.id}`); } return false; }
  waitReach(sc, id, o) {
    const W = this.G.world?.triggers, P = () => this.G.player?.pos;
    if (typeof id === 'object') { const c = vec(id.pos || id), r = id.r || o.r || 3, h = id.h || 5; return sc.wait('reach', { id: id.id || 'point', target: () => c, max: o.max, fast: () => { sc.S.teleport(c); }, test: () => { const p = P(); return !!p && Math.hypot(p.x - c[0], p.z - c[2]) < r && Math.abs(p.y - c[1]) < h; } }); }
    const seen = () => { if ((this.entered.get(id) || 0) > (this.usedT.get(id) || 0)) { this.usedT.set(id, this.entered.get(id)); return true; } const T = W?.list?.get(id), p = P(); return !!T && !!p && (T.inside || (T.once && T.fired && W.inside(T, p))); };
    return sc.wait('reach', { id, max: o.max, target: () => this.placeOf(id), fast: () => { const T = W?.list?.get(id), c = T && this.placeOf(id); if (c) { const F = this.G.physics, g = F?.ground?.(c[0], c[2], c[1] + (T.type === 'cylinder' ? 2.5 : 1)) || F?.ground?.(c[0], c[2], c[1] + 5); /* many places start a metre under the ground */ sc.S.teleport([c[0], g ? g.y : c[1], c[2]]); } if (T && !T.fired) { T.inside = true; this.G.world.fire(id); } seen(); },
      test: (h, w) => { const T = W?.list?.get(id); if (!T) return seen() || this._missing(w, 'trigger'); if (!T.on) T.enable(true); return seen(); } });
  }
  waitInteract(sc, id, o) {
    const W = this.G.world?.triggers, get = () => W?.uses?.get(id), n = () => this.uses.get(id) || 0, old = () => n() > (this.usedI.get(id) || 0); let was = null; const I0 = get(); if (!(I0?.once && old())) this.usedI.set(id, n());
    return sc.wait('interact', { id, max: o.max, target: () => this.placeOf(id), onOver: () => { if (was === false) get()?.enable(false); this.usedI.set(id, n()); }, fast: () => { const c = this.placeOf(id); if (c) { const g = this.G.physics?.ground?.(c[0], c[2], c[1] + 1); sc.S.teleport([c[0], g && Math.abs(g.y - c[1]) < 3 ? g.y : c[1], c[2] + 0.9]); } if (get()) this.G.world.fire(id); },
      test: (h, w) => { if (old()) return true; const I = get(); if (!I) return this._missing(w, 'interactable'); if (was === null) { was = I.on; if (!I.on) I.enable(true); } return false; } });
  }
  tutorial(sc, key, done, o) {
    const off = this.G.settings?.get?.('gameplay.tutorials') === false; if (off || sc.fast) return sc.wait('tutorial', { id: key, test: () => true }); const ev = this.G.events; ev.emit('tutorial:show', { key, action: o.action || null, hold: !!o.hold });
    return sc.wait('tutorial', { id: key, hint: o.action || o.hint, max: o.max, test: (h, w) => (done ? !!done() : w.t > 6), fast: () => true, onOver: (ok) => { ev.emit('tutorial:done', { key, ok }); const d = this.G.save?.read?.(); if (ok && d?.tutorials && !d.tutorials.includes(key)) d.tutorials.push(key); } });
  }
  /** Has she asked to be let past this one? Asked once, good once. */
  _passes(id) { const p = this.pass; if (this.skipFights) return true; if (!p || (p.id !== null && p.id !== id)) return false; this.pass = null; return true; }
  runEncounter(sc, spec) {
    const A = spec?.arena, s0 = spec?.waves?.[0]?.spawns?.[0]?.pos || spec?.spawns?.[0]?.pos, c = A ? [A.x, A.y ?? vec(s0)?.[1] ?? 0, A.z] : vec(s0); if (!this.G.enemies?.encounter || this._passes(spec?.id)) return sc.wait('encounter', { id: spec?.id, target: () => c, test: (h, w) => (w.t > 0.4 ? { value: { id: spec?.id, skipped: true } } : false) });
    return sc.foreign('encounter', { id: spec.id, target: () => c, arena: A, fast: (w) => { w.skipped = true; this.G.enemies?.clear?.({ fade: true }); return { id: spec.id, skipped: true }; } }, () => this.G.enemies.encounter(spec));
  }
  runBoss(sc, id, opts = {}) {
    if (!this.G.boss?.fight || this._passes(id)) return sc.wait('boss', { id, test: (h, w) => (w.t > 0.4 ? { value: { id, skipped: true } } : false) });
    return sc.foreign('boss', { id, target: () => this.G.boss.active?.pos || null, fast: (w) => { w.skipped = true; this.G.boss.abort?.('skip'); return { id, skipped: true }; } }, () => this.G.boss.fight(id, opts));
  }
  runCine(sc, id, o) {
    const C = this.G.cine; if (!C?.play) { if (!this._warned.has('cine')) { this._warned.add('cine'); console.info('[quest] no cinematics yet: sequences are skipped'); } return sc.wait('cine', { id, test: () => ({ value: { id, skipped: true } }) }); }
    const skip = () => { try { C.skip?.(); } catch (e) { this.fail('cine skip', e); } }; if (sc.fast) { let p = null; return sc.wait('cine', { id, fast: (w) => { if (!p) { p = Promise.resolve(C.skip ? C.play(id, { ...o, fast: true }) : null).catch(() => {}); skip(); p.then(() => w.resolve({ id, skipped: true })); return sc; } skip(); return w.t > 3 ? { id, skipped: true } : sc; } }); }
    return sc.foreign('cine', { id, max: 300, fast: (w) => { skip(); return w.t > 3 || !C.playing ? { id, skipped: true } : sc; } }, () => C.play(id, o));
  }
  /** Win the fight she is in, the kind way. */
  get canSkipFight() { const w = this._fight(); return !!w && (this.G.settings?.get?.('gameplay.difficulty') === 'katha' || this.deaths >= 3); }
  _fight() { if (this.scope) for (const w of this.scope.waits) if (w.kind === 'encounter' || w.kind === 'boss') return w; return null; }
  skipFight() { const w = this._fight(), G = this.G; if (!w) return false; w.skipped = true; if (w.kind === 'boss') { if (G.boss?.active && G.boss.finish) G.boss.finish(w.id); else { w.resolve({ id: w.id, skipped: true }); G.boss?.abort?.('skip'); /* still loading: or he would walk into the next scene */ } } else { G.enemies?.clear?.({ fade: true }); w.resolve({ id: w.id, skipped: true }); } return true; }
  passFight() { if (this._fight()) return this.skipFight(); if (!this.active) return false; this.pass = { id: this.fellIn ?? null }; return true; }
  skip() { const s = this.scope; if (!s) return false; s.fast = true; s.fastT = 0; return s.beat.id; }
  fail(what, e) { const m = `${this.cur?.beat.id || '-'}: ${what}: ${e?.message || e}`; if (this.errors.length < 60) this.errors.push(m); console.error(`[quest] ${m}`, e?.stack || ''); }

  // ---------------------------------------------------------------------------------------------- clock
  fixedUpdate(h) {
    this.pocket?.update(h); const s = this.scope; if (s && !s.dead) { s.step(h); if (s.fast && s.fastT > FAST_MAX && !s.dead) { this.fail(s.beat.id, new Error('fast-forward took too long, going on')); s.end('slow'); } } if (this._auto > 0 && (this._auto -= h) <= 0) { this._auto = 0; if (!this.G.state) this.restart(); }
    if ((this._tt -= h) <= 0) { this._tt = 0.25; this._aim(); }
  }
  /** The one place the player should go now, for the compass and for the bot. */
  _aim() {
    const s = this.scope; if (!s) { if (this.target && !this.active) this._target(null); return; } let b = null, br = -1; const R = { interact: 5, reach: 4, encounter: 3, boss: 3, until: 2, tutorial: 1, walk: 0 };
    for (const w of s.waits) { const k = R[w.kind]; if (k === undefined || k <= br) continue; let p = null; try { p = w.hint?.pos || (w.hint?.act === 'use' && this.placeOf(w.hint.id)) || (typeof w.target === 'function' ? w.target() : null); } catch { /* not there yet */ } if (p) { b = { pos: vec(p), kind: w.kind, id: w.id ?? null }; br = k; } }
    if (!b || b.kind === 'until') { const q = s.goal?.(); if (q) b = { pos: q, kind: 'objective', id: this.objective?.key ?? null }; } this._target(b);
  }
  _target(t) { const o = this.target; if (!t && !o) return; if (t && o && t.kind === o.kind && t.id === o.id && Math.hypot(t.pos[0] - o.pos[0], t.pos[1] - o.pos[1], t.pos[2] - o.pos[2]) < 0.5) return; this.target = t; this.G.events.emit('quest:target', t || { pos: null }); }
  debugState() { const s = this.scope; return { active: this.active, finished: this.finished, chapter: this.chapter, beat: this.cur?.beat.id || null, n: this.cur ? `${this.cur.i + 1}/${this.lists.get(this.cur.ch)?.length}` : null, objective: this.objective?.key || null, target: this.target, ...(s ? s.debugState() : {}), cp: this.cp ? { beat: this.cp.beat, id: this.cp.id } : null, load: this.load, deaths: this.deaths, loading: this.loading || 0, standIn: this.standIn || null, errors: this.errors.slice(-8) }; }
}
