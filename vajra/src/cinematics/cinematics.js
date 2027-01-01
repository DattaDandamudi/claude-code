// G.cine: the scenes the game tells with its own actors, on its own ground.
//
//   play(id, {fast}) -> Promise<{id, skipped, stopped?, missing?}>     never rejects        has(id)   sequences {id: sequence}   playing -> id | null   t, dur of the running one
//   skip()   to the end state, at once: the world afterwards is the one after watching it      stop(why) / abort(why)   throw it away: picture, hands and lamps are given back, the story is not moved on
//   skipK    undefined: the UI draws and measures the hold (hud.js). Without a UI the key 'skip' held for .8 s does it here
// A sequence (sequences/<id>.js, default export):
//   { id, dur (about, seconds), skippable=true, out (blend back to play, s; 0 = cut), passive (no bars, no camera, hands stay on the stick: no cine:start is emitted),
//     *run(C)   the scene, see context.js for what C can do       or  async run(C)       or  tracks: [[t, (C) => ...], ...]
//     end(C, {skipped})   how the world is left. Runs after watching and after skipping alike; writes states, never adds to them }
// Time is game time: a pause, a photo or a hit-stop holds the scene. Reduced motion: every move becomes a few resting pictures, no shake, no handheld.
// EMITS cine:start {id}   cine:end {id, skipped}        HEARS game:state (the title ends a scene)
import { Rig } from './camera.js';
import { Screen } from './screen.js';
import { Context, Task } from './context.js';

const IDS = ['prologue', 'bone_wakes', 'riverbed_reveal', 'baori_reveal', 'shushna_intro', 'pool_rises', 'gopuram_reveal', 'yantra_intro', 'tvashtr_confession', 'reforge', 'summit_reveal', 'vritra_intro', 'yawn', 'sandhya', 'release', 'epilogue'];

export default class Cine {
  static id = 'cine';
  constructor(G) { this.G = G; this.sequences = {}; this.cur = null; this.blackK = 0; this.still = false; this.rig = new Rig(G); this.screen = new Screen(G); this.seen = []; this.last = null; this.holdT = 0; G.cinematics = this; }
  get playing() { return this.cur ? this.cur.id : null; } get active() { return !!this.cur && !this.cur.seq.passive; } get t() { return this.cur?.t || 0; } get dur() { return this.cur?.seq.dur || 0; }
  has(id) { return !!this.sequences[id]; }
  async init() {
    await Promise.all(IDS.map(async (id) => { try { const s = (await import(`./sequences/${id}.js`)).default; if (s?.run || s?.tracks) this.sequences[id] = s; } catch (e) { console.warn(`[cine] ${id}: ${e.message}`); } }));
    this.G.events.on('game:state', (e) => { if (e.state === 'menu' || e.state === 'credits') this.stop(e.state); });
  }
  setBlack(k) { this.blackK = k; this.screen.black(k); }

  play(id, opts = {}) {
    const G = this.G, seq = this.sequences[id]; if (!seq) return Promise.resolve({ id, missing: true, skipped: true }); if (this.cur) this.stop('replaced'); this._lift();
    this.still = !!G.settings?.get?.('accessibility.reducedMotion'); const C = new Context(this, seq, opts), passive = !!seq.passive, p = new Promise((ok) => { C.resolve = ok; }); this.cur = C; this.seen.push(id);
    if (!passive) { G.events.emit('cine:start', { id }); this.rig.begin(this.still); if (this.still) this.rig.onHold = () => { this._dip = 0.25; }; if (!opts.fast && seq.bars !== false) this.screen.bars(true, this.still); }
    if (opts.fast) { this._finish(true); return p; }
    try { seq.setup?.(C); let it; if (seq.tracks) it = tracks(seq.tracks, seq.dur)(C); else { const r = seq.run(C); it = r?.next ? r : wait(r); } C.main = new Task(it); C.main.step(0); this._check(); } catch (e) { this._broke(e); }
    return p;
  }
  /** Straight to the end state. */
  skip() { const C = this.cur; if (!C || C.seq.skippable === false) return false; this._finish(true); return true; }
  stop(why = 'stop') { const C = this.cur; if (!C) { this._lift(); return false; } this.cur = null; try { C.main?.stop(); } catch { /* already */ } this.G.dialogue?.clear?.('cine'); C._clean(); this._home(C, 0); C.resolve({ id: C.id, skipped: true, stopped: true, why }); return true; }
  abort(why) { return this.stop(why); }
  _broke(e) { console.error(`[cine] ${this.cur?.id}`, e); this._finish(true); }
  _check() { const C = this.cur; if (C?.main?.done) this._finish(false); }

  _finish(skipped) {
    const C = this.cur, G = this.G, q = C.seq; this.cur = null; if (skipped) { try { C.main?.stop(); } catch { /* already */ } if (!q.passive) G.dialogue?.clear?.('skip'); }
    C.skipped = skipped; C._clean(); try { q.end?.(C, { skipped, fast: !!C.opts.fast }); } catch (e) { console.error('[cine] end', C.id, e); } this.last = { id: C.id, skipped, t: +C.t.toFixed(2) };
    const seen = skipped && C.t > 0.05 && !q.passive; if (seen && !q.hold) { this.setBlack(1); this.out = { t: 0, d: 0.5 }; } // a skip lands in the dark and opens on the world as it is now
    this._home(C, skipped ? 0 : q.out ?? 1.2, !!q.hold || seen); C.resolve({ id: C.id, skipped });
  }
  /** Hands, camera and glass go back. */
  _home(C, blend, keepBlack) {
    const q = C.seq, G = this.G; if (q.passive) return; this.rig.end(blend); this.rig.onHold = null; this._dip = 0; this.screen.bars(false, this.still); this.screen.clear(keepBlack); if (!keepBlack) { this.blackK = 0; this.out = null; } if (q.hold) { this.held = 8; } G.events.emit('cine:end', { id: C.id, skipped: !!this.last?.skipped && this.last.id === C.id });
  }
  /** Nobody took over the black a scene ended on. */
  _lift() { this.held = 0; this.out = null; if (this.blackK) this.setBlack(0); }

  update(dt) {
    const real = this.G.paused ? 0 : Math.min(0.1, this.G.realDt ?? dt); if (this.out) { this.out.t += real; const k = 1 - Math.min(1, Math.max(0, this.out.t - 0.12) / this.out.d); this.setBlack(k * k * (3 - 2 * k)); if (!k) this.out = null; }
    if (this.held > 0) { const s = this.G.state?.current; if (s === 'credits' || s === 'menu') { if (this.G.state.veil?.k > 0.98 || (this.held -= real) <= 0) this._lift(); } else if ((this.held -= real) <= 0) { this.held = 0; this.out = { t: 0, d: 1.2 }; } }
    const C = this.cur; if (!C) return; if (!(dt > 0)) return; try { C.main.step(dt); if (this.cur !== C) return; C._step(dt); } catch (e) { if (this.cur === C) this._broke(e); return; }
    if (this.cur !== C) return; if (!this.G.ui && !C.seq.passive && this.G.input?.hold?.('skip', 0.8) >= 1) { this.skip(); return; } if (C.t > (C.seq.dur || 20) * 2.5 + 25) { console.warn(`[cine] ${C.id} ran too long`); this._finish(true); return; } this._check();
  }
  lateUpdate(dt) {
    const C = this.cur; if (!C || C.seq.passive) return; this.rig.update(dt); if (this._dip > 0) { this._dip = Math.max(0, this._dip - dt); this.screen.black(Math.max(this.blackK, this._dip / 0.25)); }
  }
  debugState() { const r = (v) => v.toArray().map((x) => +x.toFixed(2)); return { playing: this.playing, t: +this.t.toFixed(2), shot: this.rig.cutN, u: +this.rig.u.toFixed(2), cam: this.cur ? r(this.rig.pos) : null, look: this.cur ? r(this.rig.look) : null, black: +this.blackK.toFixed(2), moved: this.rig.log.slice(-6), last: this.last, have: Object.keys(this.sequences).length }; }
}
function* wait(p) { yield p; }
const tracks = (L, dur) => function* (C) { let t = 0; for (const [at, fn] of [...L].sort((a, b) => a[0] - b[0])) { if (at > t) { yield at - t; t = at; } const r = fn(C); if (r?.next) C.spawn(r); } if (dur > t) yield dur - t; };
