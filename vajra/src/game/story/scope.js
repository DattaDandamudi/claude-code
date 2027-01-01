// One running beat: the things it waits for, what it must tidy up, and the S object its author writes with. See README.md for the contract.
//   new Scope(quest, beat, {resumed, fast})   .S   .step(h)   .end(why)   .dead   .fast (everything that can be waited for happens at once)
//   .waits  Set of {kind, id, t, target, hint}   what the player has to do now, read by the compass and by the bot
import { Abort, isAbort } from './abort.js';

const vec = (p) => (!p ? null : Array.isArray(p) ? [+p[0], +p[1], +p[2]] : [+p.x || 0, +p.y || 0, +p.z || 0]);
/** 'go:1,2,3' -> {act:'go', pos:[1,2,3]}   'use:bell' -> {act:'use', id:'bell'}   'throw' -> {act:'throw'} */
export function parseHint(h) { if (!h) return null; if (typeof h === 'object') return h; const [act, rest] = String(h).split(/:(.*)/s); if (!rest) return { act }; const n = rest.split(',').map(Number); return n.length === 3 && n.every(Number.isFinite) ? { act, pos: n } : { act, id: rest }; }

export class Scope {
  constructor(quest, beat, { resumed = null, fresh = false, fast = false } = {}) {
    this.q = quest; this.G = quest.G; this.beat = beat; this.resumed = resumed; this.fresh = fresh; this.fast = fast; this.fastT = 0; this.dead = false; this.why = null; this.t = 0; this.step_ = 0; this.nextId = undefined; this.waits = new Set(); this.offs = []; this.tidy = []; this.goal = null; this.S = this._api();
  }

  // ---- waiting
  /** The one promise factory. o: {id, test(h, w) -> truthy to resolve (an object {value} passes the value), fast(w) -> what to do when skipping, target, hint, max, onMax} */
  wait(kind, o = {}) {
    if (this.dead) { const p = Promise.reject(new Abort(this.why)); p.catch(() => {}); return p; }
    const w = { kind, t: 0, ...o, hint: parseHint(o.hint) };
    const p = new Promise((res, rej) => { w.resolve = (v) => { if (w.over) return; w.over = true; this.waits.delete(w); w.onOver?.(true); res(v); }; w.reject = (e) => { if (w.over) return; w.over = true; this.waits.delete(w); w.onOver?.(false); rej(e); }; });
    p.catch(() => {}); this.waits.add(w); p.w = w; return p;
  }
  /** Something another system does for us. Its failure never stops the story; its being cut short sends us back to the checkpoint. */
  foreign(kind, o, start) {
    const p = this.wait(kind, o), w = p.w; if (!w || this.fast) return p; let r; // in fast mode the step below deals with it
    try { r = start(); } catch (e) { r = Promise.reject(e); }
    Promise.resolve(r).then((v) => w.resolve(v), (e) => { if (w.over || this.dead) return; if (w.skipped) { w.resolve({ id: o.id, skipped: true }); return; } if (isAbort(e)) { w.reject(new Abort(e.reason || e.why || 'cut')); return; } this.q.fail(`${kind} "${o.id}"`, e); w.resolve(undefined); });
    return p;
  }
  step(h) {
    this.t += h; if (this.fast) this.fastT += h;
    for (const w of [...this.waits]) {
      if (w.over) continue; w.t += h;
      try {
        if (this.fast) { if (w.t > h * 1.5 || w.kind === 'wait') { const v = w.fast?.(w); if (v !== this) w.resolve(v === undefined ? true : v); } continue; }
        const v = w.test?.(h, w); if (v) { w.resolve(v === true ? true : 'value' in Object(v) ? v.value : v); continue; }
        if (w.max && w.t >= w.max) w.resolve(w.onMax === undefined ? false : w.onMax);
      } catch (e) { this.q.fail(`${w.kind} "${w.id ?? ''}"`, e); w.test = null; if (w.kind === 'until') w.resolve(false); }
    }
  }
  /** Over, one way or another. Waiting calls reject, listeners go, handles are tidied. */
  end(why = 'done') {
    if (this.dead) return; this.dead = true; this.why = why; for (const off of this.offs.splice(0)) try { off(); } catch { /* gone already */ }
    const e = new Abort(why); for (const w of [...this.waits]) w.reject(e); this.waits.clear(); for (const f of this.tidy.splice(0).reverse()) try { f(why); } catch (x) { this.q.fail('cleanup', x); }
  }

  // ---- what the author sees
  _api() {
    const me = this, q = this.q, G = this.G, live = (fn) => (...a) => { if (me.dead) return undefined; try { return fn(...a); } catch (e) { q.fail('S call', e); return undefined; } };
    const at = (x) => (typeof x === 'string' ? q.placeOf(x) : x?.pos ? vec(x.pos) : vec(x)), name = (k) => (Array.isArray(k) ? k[0] : k);
    const S = {
      G, Abort, beat: this.beat, get resumed() { return me.resumed; }, get fresh() { return me.fresh; }, get done() { return me.dead; }, get fast() { return me.fast; },
      // the world
      mood: live((n, sec = 0) => G.world?.mood?.(n, me.fast ? 0 : sec)),
      objective: live((key, o = {}) => { me.goal = o.at ? () => at(o.at) : null; q.setObjective(key, me, o); }),
      give: live((form) => q.give(form)), unlock: live((id) => q.unlock(id)),
      checkpoint: live((id, o) => q.checkpointAt(id, o || {}, me)),
      control: live((on) => G.player?.setControl?.(on !== false)),
      teleport: live((pos, yaw) => { G.player?.teleport?.(G.THREE ? new G.THREE.Vector3(...vec(pos)) : vec(pos), yaw); if (yaw !== undefined) G.cam?.look?.(yaw); }),
      music: live((n, o) => G.audio?.music?.state?.(n, o)), sfx: live((id, o) => G.audio?.play?.(id, o)),
      flag(k, v) { const f = q.flags(); if (v === undefined) return f[k]; if (me.dead) return v; q.setFlag(k, v); return v; },
      // speech
      say: (key, o = {}) => { const p = me.wait('say', { id: name(key), fast: () => { G.dialogue?.clear?.('skip'); } }); if (me.dead || me.fast) return p; if (!G.dialogue?.say) { p.w.test = (h, w) => w.t > 1.2; return p; } Promise.resolve(G.dialogue.say(key, { ...o, owner: me })).then((r) => p.w.resolve(r), () => p.w.resolve({ cut: true })); return p; },
      bark: live((key, o) => { if (!me.fast) G.dialogue?.bark?.(key, o); }),
      // the player's part
      reach: (id, o = {}) => q.waitReach(me, id, o), interact: (id, o = {}) => q.waitInteract(me, id, o),
      until: (fn, o = {}) => me.wait('until', { id: o.id, max: o.max, hint: o.hint, target: o.at ? () => at(o.at) : null, test: () => { const v = fn(); return v ? { value: v } : false; } }),
      wait: (sec) => me.wait('wait', { left: sec, test: (h, w) => w.t >= sec - 1e-6 }),
      tutorial: (key, done, o = {}) => q.tutorial(me, key, done, o),
      walk: (pos, o = {}) => { const v = vec(pos); return me.foreign('walk', { target: () => v, fast: () => { S.teleport(v, o.yaw); return true; }, max: (o.timeout || 20) + 2 }, () => (G.player?.moveTo ? G.player.moveTo(new G.THREE.Vector3(...v), o) : true)); },
      // the large things
      encounter: (spec) => q.runEncounter(me, spec), boss: (id, o) => q.runBoss(me, id, o), cine: (id, o) => q.runCine(me, id, o),
      fade: (k, sec = 0.6) => { if (me.dead) return me.wait('fade'); G.events.emit('fade', { k, sec: me.fast ? 0 : sec }); return me.wait('fade', { test: (h, w) => w.t >= sec, real: true }); },
      // threads and tidying
      on: (ev, fn) => { if (me.dead) return () => {}; const off = G.events.on(ev, (p) => { if (!me.dead) fn(p); }); me.offs.push(off); return off; },
      cleanup: (fn) => { if (me.dead) { try { fn(me.why); } catch (e) { q.fail('cleanup', e); } } else me.tidy.push(fn); },
      spawnTask: (fn) => { if (me.dead) return Promise.resolve(); const p = (async () => fn(S))().catch((e) => { if (!isAbort(e)) q.fail('task', e); }); return p; },
      first: (...p) => { const r = Promise.race(p.flat()); r.catch(() => {}); return r; }, all: (...p) => { const r = Promise.all(p.flat()); r.catch(() => {}); return r; },
      next: (id) => { if (me.dead) return; me.nextId = id || null; q.finishBeat(me); },
    };
    S.parallel = S.spawnTask; S.race = S.first; return S;
  }
  debugState() { return { beat: this.beat.id, resumed: this.resumed, t: +this.t.toFixed(1), fast: this.fast, waiting: [...this.waits].map((w) => { let p = null; try { p = typeof w.target === 'function' ? w.target() : w.target; } catch { /* gone */ } return { kind: w.kind, id: w.id ?? null, t: +w.t.toFixed(1), ...(p ? { at: vec(p).map((n) => +n.toFixed(1)) } : {}), ...(w.hint ? { hint: w.hint } : {}) }; }) }; }
}
export { vec };
