// G.state: what the game is doing. One machine, one place that changes it: everything else listens to 'game:state'.
//
//   current   boot | menu | playing | paused | cinematic | dead | photo | credits          prev       loading  {on, chapter}|null      since (seconds of real time in this state)
//   newGame({difficulty, slot})   continue({slot, code})  code: a save as text, read in first   startChapter(n)  (chapter select, n <= chapterMax)      all return Promise<bool>; call them inside the click or key that asks for them
//   pause()   resume()   togglePause()   restart()  from the last checkpoint      toMenu()   credits()   photo(on)   setDifficulty('katha'|'kshatriya'|'tapas')
//   canContinue   chapterMax   savedChapter       The difficulty belongs to the journey: it is taken from the slot when one is opened, and a change is written there.
// On a death: the world slows, goes dark after 0.75 s, and she stands at the checkpoint with her hands free 1.45 s after the blow (clear picture at 1.85 s).
// The title shows the real world: story/vista.js moves the camera through the chapter the save is in. After the game has been finished it is the green one.
// EMITS game:state {state, prev}   game:loading {on, chapter, why}   fade {k, sec}   game:quit (by quest)
// HEARS cine:start cine:end player:die input:blur credits:end {}  (the UI's roll is over, or skipped)
// URL: ?beat=ch2_lamps starts there   ?menu=1 shows the title in the harness   ?story=1 starts a new game at once. The harness otherwise goes straight to 'playing' with no story running.
import { Veil } from './story/veil.js';
import { Vista, TITLE, CREDITS } from './story/vista.js';

const DEATH = { slow: 0.35, slowFor: 0.8, dark: 0.75, close: 0.4, back: 1.2, hands: 1.45, open: 0.4 }, LIVE = new Set(['playing', 'cinematic']);

export default class State {
  static id = 'state';
  constructor(G) { this.G = G; this.current = 'boot'; this.prev = null; this.loading = null; this.since = 0; this.handlesDeath = true; this.tok = 0; this.death = null; this.resumeTo = 'playing'; this.changed = -1; this.entering = false; this.log = []; }
  init() {
    const G = this.G, ev = G.events; this.veil = new Veil(G); this.vista = new Vista(G); if (!G.harness) this.veil.set(1, 0);
    ev.on('cine:start', () => { if (this.current === 'playing') this.set('cinematic'); }); ev.on('cine:end', () => { if (this.current === 'cinematic') this.set('playing'); else if (this.current === 'paused' || this.current === 'photo') this.resumeTo = 'playing'; });
    ev.on('player:die', () => this._die()); ev.on('input:blur', () => { if (!G.harness) this.pause('blur'); }); ev.on('credits:end', () => { if (this.current === 'credits') this.toMenu(); });
    ev.on('settings:changed', (e) => { if (e.key === 'gameplay.difficulty' && !this._own && G.save?.has) G.save.write?.({}, 'difficulty'); }); ev.on('save:loaded', () => this._difficulty());
    ev.on('chapter:loading', (e) => this._load(e.on, e.chapter, 'stream')); ev.on('gl:lost', () => this.pause('gl'));
  }
  start() {
    const G = this.G, p = G.params, beat = p?.get?.('beat'), run = beat ? () => G.quest?.goto(beat) : p?.get?.('story') === '1' ? () => G.quest?.begin(1) : null;
    if (run) { if (G.harness) this.set('playing'); this._enter(run, 'debug'); return; } if (G.harness && p?.get?.('menu') !== '1') { this.set('playing'); return; } this._menu(true);
  }
  /** A scene that takes her hands. A passive one (sandhya) does not, and it ends without cine:end: taken for a film it left the game in 'cinematic' for good, with no goal and no reticle, after a death or a Continue before the last throw. */
  get film() { const c = this.G.cine; return !!(c && (c.active ?? c.playing)); }
  /** The only door. */
  set(s) { if (s === this.current) return false; const prev = this.current; this.prev = prev; this.current = s; this.since = 0; this.changed = this.G.time?.frame ?? 0; this.log.push(s); if (this.log.length > 40) this.log.shift(); this.G.events.emit('game:state', { state: s, prev }); return true; }
  _load(on, chapter = 0, why = '') { const was = !!this.loading; this.loading = on ? { on: true, chapter, why } : null; if (on || was) this.G.events.emit('game:loading', { on: !!on, chapter, why }); }

  // ---------------------------------------------------------------------------------------------- what the player can ask for
  get canContinue() { return !!this.G.save?.has; } get chapterMax() { return this.G.save?.read?.().chapterMax || 1; } get savedChapter() { return this.G.save?.read?.().chapter || 1; }
  setDifficulty(d) { this.G.settings?.set?.('gameplay.difficulty', d); }
  /** The slot says how hard this journey is, not whatever was played last. */
  _difficulty() { const S = this.G.settings, d = this.G.save?.read?.().difficulty; if (!d || !S?.set || S.get('gameplay.difficulty') === d) return; this._own = true; try { S.set('gameplay.difficulty', d); } finally { this._own = false; } }
  newGame({ difficulty, slot } = {}) { const G = this.G; return this._enter(() => { G.save?.newGame?.(slot ?? G.save.slot); if (difficulty) this.setDifficulty(difficulty); G.world?.regrow?.(0); return G.quest?.begin(1); }, 'new'); }
  continue({ slot, code } = {}) { const G = this.G; return this._enter(() => { if (code) { G.quest?.stop?.('load'); /* or the running beat would be cut short, go back to its checkpoint and write that over the new save */ if (!G.save?.importCode?.(code)) console.error('[state] that code is not a save'); } if (slot) G.save?.select?.(slot); this._difficulty(); return G.quest?.resume(); }, 'continue'); }
  startChapter(n) { const ch = Math.min(4, Math.max(1, n | 0)); return this._enter(() => { this._difficulty(); return this.G.quest?.begin(ch); }, 'chapter'); }
  restart() { if (this.current === 'boot' || this.current === 'menu' || this.current === 'credits') return Promise.resolve(false); return this._enter(() => (this.G.quest?.active ? this.G.quest.restart() : this._standUp()), 'checkpoint'); }
  toMenu() { return this._menu(false); } quitToMenu() { return this._menu(false); } continueGame(o) { return this.continue(o); } chapterSelect(n) { return this.startChapter(n); }

  /** Dark, set the scene, light. Whatever is asked for last wins. */
  async _enter(fn, why) {
    const G = this.G, tok = ++this.tok, quick = G.harness ? 0 : 1; try { G.input?.lock?.(); } catch { /* not in a gesture */ } this.entering = true; this.death = null; this._load(true, 0, why); if (this.current === 'photo') this.set('playing'); /* the world stays still until the veil is shut */
    await this.veil.set(1, quick * (this.current === 'boot' ? 0 : why === 'checkpoint' ? 0.3 : 0.7)); if (tok !== this.tok) return false; this.vista.stop(0); G.paused = false; if (G.time) G.time._slow = G.time._hit = 0; if (G.world) { G.world.moodOnEnter = true; G.world.autoChapter = false; } if (G.player?.root) G.player.root.visible = true;
    let ok = false; try { ok = await fn(); } catch (e) { console.error('[state]', why, e); } if (tok !== this.tok) return false; this.entering = false; this._load(false); if (this.death) { if (G.player?.alive === false) return true; /* she fell while it was being set: that is seen to like any death */ this.death = null; } if (ok === false && !G.quest?.active) { /* active: something newer runs already, which is fine */ console.error(`[state] ${why} did not start`); if (this.current === 'boot' || this.current === 'menu') return this._menu(true), false; }
    const film = this.film; G.player?.setControl?.(!film); this.set(film ? 'cinematic' : 'playing'); await this.frames(quick * 3); if (tok === this.tok) { this.veil.set(0, quick * 0.9); this._away(); } return true;
  }
  /** n rendered frames from now: shaders and streams settle behind the black. */
  frames(n) { return n > 0 ? new Promise((ok) => { (this._fr ||= []).push({ n, ok }); }) : Promise.resolve(); }

  // ---------------------------------------------------------------------------------------------- title and credits
  async _menu(first) {
    const G = this.G, tok = ++this.tok, d = G.save?.read?.(), won = !!d?.completed, ch = won ? 1 : d?.started ? Math.min(4, Math.max(1, d.chapter || 1)) : 1; this.death = null; this.entering = false; this._difficulty(); if (!first) await this.veil.set(1, G.harness ? 0 : 0.8); else this.veil.set(1, 0); if (tok !== this.tok) return false;
    G.paused = false; if (G.time) G.time._slow = G.time._hit = 0; G.quest?.stop?.('menu'); G.boss?.clear?.(); G.enemies?.clear?.(); const P = G.player; if (P) { if (P.alive === false) P.revive?.(); P.setControl?.(false); P.lookAt?.(null); } this.vista.stop(0); this.set('menu'); this._load(true, ch, 'title');
    if (G.world) { G.world.autoChapter = false; G.world.moodOnEnter = true; } if (G.setChapter && G.chapter !== ch) { if (Math.abs((G.chapter || ch) - ch) > 1 || G.quest?.dirty) G.quest?._pristine?.(); G.setChapter(ch); } try { await G.world?.ready?.(ch); } catch (e) { console.error('[state] title', e); } if (tok !== this.tok) return false;
    if (G.world?.regrow && (won || G.world.regrown)) G.world.regrow(won ? 1 : 0); this.vista.play(TITLE[ch] || TITLE[1], { loop: true, mood: won ? 'credits' : null }); if (won) G.world?.mood?.('credits', 0); this._load(false); return true;
  }
  /** The river finds the ashram, and the names go by. Called by the quest after the last beat, or from the title. */
  async credits() {
    const G = this.G; if (this.current === 'credits') return false; const tok = ++this.tok; this.set('credits'); this.death = null; G.paused = false; G.player?.setControl?.(false); await this.veil.set(1, G.harness ? 0 : 1.6); if (tok !== this.tok) return false; G.quest?.stop?.('credits'); G.boss?.clear?.(); if (G.world) { G.world.autoChapter = false; G.world.moodOnEnter = false; G.world.regrow?.(1); }
    this.vista.stop(0); this.vista.play(CREDITS, { loop: false, mood: 'credits', onEnd: () => { if (tok === this.tok && (!G.ui || this.since > 300)) this.toMenu(); } }); G.world?.mood?.('credits', 0); return true;
  }

  // ---------------------------------------------------------------------------------------------- pause, photo
  pause(why = 'player') { if (!LIVE.has(this.current) || this.entering) return false; this.resumeTo = this.current; this.G.paused = true; this.pausedBy = why; return this.set('paused'); }
  resume() { const G = this.G; if (this.current !== 'paused') return false; try { G.input?.lock?.(); } catch { /* no gesture */ } G.paused = false; return this.set(this.resumeTo === 'cinematic' && this.film ? 'cinematic' : 'playing'); }
  /** She looked away while the scene was being set: wait for her. */
  _away() { if (!this.G.harness && typeof document !== 'undefined' && (document.hidden || document.hasFocus?.() === false)) this.pause('blur'); }
  togglePause() { return this.current === 'paused' ? this.resume() : this.pause(); }
  photo(on = this.current !== 'photo') { const G = this.G; if (on) { if (!LIVE.has(this.current) && this.current !== 'paused') return false; if (this.current !== 'paused') this.resumeTo = this.current; G.paused = true; return this.set('photo'); } if (this.current !== 'photo') return false; G.paused = false; try { G.input?.lock?.(); } catch { /* no gesture */ } return this.set(this.film ? 'cinematic' : 'playing'); }

  // ---------------------------------------------------------------------------------------------- death
  _die() { if (this.death || this.current === 'menu' || this.current === 'credits' || this.current === 'boot') return; if (this.current === 'paused' || this.current === 'photo') this.G.paused = false; this.death = { t: 0, n: 0 }; this._halt = false; this.G.time?.slow?.(DEATH.slow, DEATH.slowFor); this.set('dead'); }
  _standUp() { const G = this.G, P = G.player; G.enemies?.clear?.(); G.boss?.abort?.('restart'); G.vajra?.reset?.(); const s = G.world?.spawnPoint?.(G.chapter || 1); P?.revive?.(s?.pos || null, s?.yaw); return true; }
  _dying(real) {
    const D = this.death; D.t += real; if (D.n === 0 && D.t >= DEATH.dark) { D.n = 1; this.veil.set(1, DEATH.close); }
    if (D.n === 1 && D.t >= DEATH.back) { D.n = 2; const q = this.G.quest, go = q?.active || q?.cp ? q.restart() : Promise.resolve(this._standUp()); Promise.resolve(go).catch((e) => { console.error('[state] restart', e); this._standUp(); }).then(() => { if (this.death === D) D.n = 3; }); }
    if (D.n === 3 && D.t >= DEATH.hands) { this.death = null; this.lastDeath = +D.t.toFixed(2); const film = this.film; this.G.player?.setControl?.(!film); this.set(film ? 'cinematic' : 'playing'); this.veil.set(0, DEATH.open); if (this._halt) this.pause(); else this._away(); this._halt = false; }
  }

  update() {
    const G = this.G, real = Math.min(0.1, G.realDt ?? 1 / 60), I = G.input; this.since += real; this.veil.update(real); this.vista.update(real); if (this.death) this._dying(real); if (this._fr?.length) this._fr = this._fr.filter((f) => --f.n > 0 || (f.ok(), false));
    if (!I?.pressed || this.changed === G.time?.frame) return;
    if (I.pressed('pause')) { if (LIVE.has(this.current)) this.pause(); else if (this.current === 'paused' && !G.ui) this.resume(); else if (this.current === 'dead') this._halt = true; /* as soon as she stands */ } else if (I.pressed('photo') && LIVE.has(this.current) && G.photo && !G.photo.ownsKey) this.photo(true);
    else if (!G.ui && !G.harness && (I.pressed('ui_ok') || I.pressed('skip'))) { if (this.current === 'menu' && !this.entering) this.canContinue ? this.continue() : this.newGame(); else if (this.current === 'credits' && this.since > 2) this.toMenu(); } // with no UI yet the game still starts
  }
  debugState() { return { current: this.current, prev: this.prev, loading: this.loading?.why || null, since: +this.since.toFixed(1), veil: +this.veil.k.toFixed(2), vista: this.vista.playing ? this.vista.shot : null, dying: this.death ? +this.death.t.toFixed(2) : null, lastDeath: this.lastDeath ?? null }; }
}
