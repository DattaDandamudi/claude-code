// What a sequence can do. Everything it starts is remembered and undone when the sequence ends, is skipped or is thrown away.
//
// A sequence is a generator: `yield 1.5` waits seconds, `yield () => bool` waits for something, `yield handle` waits for anything with .done (a line, a tween, a walk), `yield` is one frame. `yield* C.say(key, pause)` speaks.
//   picture   C.shot({...}) see camera.js   C.rack(target, o)   C.black(k, sec)   C.still(draw, k)   C.verse(key | null, sec)   C.bars(on)
//   hero      C.hero.mark(pos, yaw)  .clip(name, o) -> handle  .rest(fade)  .walk(pos, {speed, yaw}) -> handle  .turn(yaw | point, sec)  .look(point | null)  .face(name, k, sec)  .head(out) .hand(out, 'R'|'L') .chest(out)  .show(bool)
//   words     C.line(key) -> handle   C.len(key) seconds in the language that is spoken
//   sound     C.sfx(id, {pos, gain, rate, delay})   C.loop(id, {pos, gain, fade}) -> {stop}   C.music(state, o)   C.sting(id)
//   world     C.fx(id, o)  C.attach(id, at, o) -> handle   C.light(o) -> handle, {shot: true} burns until the next cut   C.mood(name, sec, extra)   C.env(state, sec)   C.shake(amp, dur)   C.flash(rgb, k, sec)   C.add(object3D)
//   time      C.tween(sec, fn(k), ease) -> handle   C.after(sec, fn)   C.spawn(generatorFn) -> handle   C.defer(fn) undo at the end, always     C.t seconds since the start   C.still_ reduced motion
import * as THREE from 'three';
import { read } from './camera.js';

const V3 = THREE.Vector3, smooth = (x) => { x = x < 0 ? 0 : x > 1 ? 1 : x; return x * x * (3 - 2 * x); }, wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const NO = { done: true, stop() {}, set() {} };
export { smooth, wrap, V3, THREE };

/** A generator with a clock. What is left of a step is handed on, so that the cut falls at the same time at 30 and at 144 frames. */
export class Task {
  constructor(it) { this.it = it; this.done = false; this.w = 0; this.on = null; }
  step(dt) {
    for (let n = 0; n < 64 && !this.done; n++) {
      if (this.on) { const o = this.on, ok = typeof o === 'function' ? o() : o.done; if (!ok) return; this.on = null; } else if (this.w > 0) { if (this.w > dt + 1e-9) { this.w -= dt; return; } dt -= this.w; if (dt < 0) dt = 0; this.w = 0; } else if (this.held) { this.held = false; }
      const r = this.it.next(dt); if (r.done) { this.done = true; return; } const v = r.value; if (typeof v === 'number') this.w = Math.max(0, v); else if (v === undefined || v === null) { this.held = true; return; } else if (typeof v.then === 'function') { const h = { done: false }; v.then(() => { h.done = true; }, () => { h.done = true; }); this.on = h; } else this.on = v;
    }
  }
  stop() { if (this.done) return; this.done = true; try { this.it.return?.(); } catch (e) { console.error('[cine]', e); } }
}

export class Context {
  constructor(cine, seq, opts) { this.cine = cine; this.G = cine.G; this.seq = seq; this.id = seq.id; this.opts = opts; this.t = 0; this.still_ = cine.still; this.tasks = []; this.undo = []; this.ups = []; this.hero = new Hero(this); this.rig = cine.rig; this.screen = cine.screen; this.v = {}; this.THREE = THREE; }
  // ---------------------------------------------------------------- time
  _step(dt) { this.t += dt; for (const f of this.ups) f(dt); for (let i = 0; i < this.tasks.length; i++) this.tasks[i].step(dt); if (this.tasks.some((t) => t.done)) this.tasks = this.tasks.filter((t) => !t.done); }
  spawn(fn) { const t = new Task(typeof fn === 'function' ? fn(this) : fn); this.tasks.push(t); return t; }
  tween(sec, fn, ease = smooth) { const C = this; return this.spawn(function* () { let t = 0; fn(ease(0)); while (t < sec) { const a = C.t; yield; t += C.t - a; fn(ease(Math.min(1, t / sec))); } }); }
  after(sec, fn) { return this.spawn(function* () { yield sec; fn(); }); }
  every(fn) { this.ups.push(fn); return () => { const i = this.ups.indexOf(fn); if (i >= 0) this.ups.splice(i, 1); }; }
  defer(fn) { this.undo.push(fn); return fn; }
  _clean() { for (const t of this.tasks.splice(0)) t.stop(); this.ups.length = 0; for (const f of this.undo.splice(0).reverse()) try { f(); } catch (e) { console.error('[cine] undo', this.id, e); } this.hero._clean(); }
  // ---------------------------------------------------------------- picture
  shot(o) { return this.rig.shot(o); }
  rack(t, o) { this.rig.rack(t, o); }
  black(k, sec = 0) { const s = this.cine, a = s.blackK; this._bk?.stop(); if (!(sec > 0)) { s.setBlack(k); return NO; } return (this._bk = this.tween(sec, (e) => s.setBlack(a + (k - a) * e))); }
  still(draw, k = 1) { this.screen.still(draw, k); }
  bars(on) { this.screen.bars(on, this.still_); }
  verse(key, sec = 1.5) { const S = this.screen, t = (k) => { const s = this.G.dialogue?.text?.(k) ?? (this.G.ui?.hasKey?.(k) ? this.G.ui.t(k) : ''); return s && s !== k ? s : ''; }; if (!key) return this.tween(sec, (k) => S.verseK(1 - k)); S.verse({ deva: t(key), iast: t(key + '.iast'), tr: t(key + '.tr'), src: t(key + '.src') }); return this.tween(sec, (k) => S.verseK(k)); }
  // ---------------------------------------------------------------- words and sound
  len(key) { return this.G.dialogue?.lineDur?.(key) ?? 3; }
  line(key, o) { const h = { done: false, key }, D = this.G.dialogue; if (!D?.say) { this.spawn(function* () { yield 2.5; h.done = true; }); return h; } Promise.resolve(D.say(key, { owner: 'cine', ...o })).then(() => { h.done = true; }, () => { h.done = true; }); return h; }
  *say(key, pause = 0, o) { yield this.line(key, o); if (pause) yield pause; }
  sfx(id, o = {}) { try { return this.G.audio?.play?.(id, o.pos ? { ...o, pos: read(o.pos, new V3()) } : o); } catch (e) { console.warn('[cine] sfx', id, e.message); } return null; }
  loop(id, o = {}) { let h = null; try { h = this.G.audio?.loop?.(id, o.pos ? { ...o, pos: read(o.pos, new V3()) } : o); } catch (e) { console.warn('[cine] loop', id, e.message); } if (!h) return NO; let on = true; const s = { stop: (f = 1) => { if (on) { on = false; h.stop?.(f); } }, set: (q) => h.set?.(q) }; this.defer(() => s.stop(0.8)); return s; }
  music(s, o) { try { this.G.audio?.music?.state?.(s, o); } catch { /* none */ } } sting(id) { try { this.G.audio?.music?.stinger?.(id); } catch { /* none */ } }
  // ---------------------------------------------------------------- world
  fx(id, o = {}) { return this.G.fx?.burst?.(id, { ...o, pos: o.pos ? read(o.pos, new V3()) : undefined }); }
  attach(id, at, o = {}) { const h = this.G.fx?.attach?.(id, Array.isArray(at) ? new V3(...at) : at, o); if (!h) return NO; let on = true; const s = { stop: (f) => { if (on) { on = false; h.stop?.(f); } }, set: (q) => h.set?.(q) }; this.defer(() => s.stop(0.6)); return s; }
  /** A lamp of the film crew: gone when the sequence is. fade out over `out` seconds. */
  light(o) { const h = this.G.world?.light?.({ priority: 2.5, glow: 0, flame: false, ...o, pos: Array.isArray(o.pos) ? o.pos : read(o.pos, new V3()).toArray() }); if (!h) return { set() {}, remove() {}, pos: new V3() }; let on = true, off = null; const rm = () => { if (on) { on = false; off?.(); h.remove?.(); } }; this.defer(rm); if (o.shot) { const n = this.rig.cutN; off = this.every(() => { if (this.rig.cutN !== n) rm(); }); } return { set: (q) => on && h.set?.(q), remove: rm, get pos() { return h.pos; } }; }
  // {shot: true}: a lamp that goes out with the picture it was set for. Call it after C.shot()
  mood(n, sec = 0, extra) { this.G.world?.mood?.(n, sec, extra); } env(s, sec = 0) { this.G.render?.env?.set?.(s, sec); }
  shake(amp, dur = 1, freq = 9, pos) { if (!this.still_) this.G.events.emit('shake', { amp, dur, freq, ...(pos ? { pos } : {}) }); }
  flash(color = [0.75, 0.88, 1], k = 0.4, sec = 0.4) { this.G.events.emit('flash', { color, intensity: this.G.settings?.get?.('accessibility.flashLimit') ? Math.min(k, 0.12) : k, dur: sec }); }
  add(o, keep) { const W = this.G.world; W?.add ? W.add(o) : this.G.scene.add(o); if (!keep) this.defer(() => o.removeFromParent()); return o; }
  /** The actor of a boss fight, standing ready or already fighting. */
  boss(id) { const B = this.G.boss; let b = null; try { b = B?.get?.(id) || (B?.active?.id === id ? B.active : null) || B?.standing?.get?.(id) || null; } catch { /* none */ } return b && !b.disposed ? b : null; }
  /** Where she stands when it is over. She is only moved if a skip or an early end left her somewhere else. */
  settle(pos, yaw, tol = this.skipped ? 0.03 : 0.6) { const P = this.G.player; if (!P?.pos || P.alive === false) return; if (Math.hypot(P.pos.x - pos[0], P.pos.z - pos[2]) > tol) { const y = this.ground(pos[0], pos[2], (pos[1] ?? P.pos.y) + 0.6); P.teleport(new V3(pos[0], y, pos[2]), yaw); } else P.yaw = yaw; }
  ground(x, z, y) { const g = this.G.physics?.ground?.(x, z, y); if (g && Number.isFinite(g.y)) return g.y; const T = this.G.world?.terrain; return T?.heightAt && !T.holeAt?.(x, z) ? T.heightAt(x, z) : y ?? 0; }
}

/** Arani under direction. Her own animator, physics and face do the work; here she only takes her marks. */
class Hero {
  constructor(C) { this.C = C; this.G = C.G; this.h = null; this.tv = new V3(); }
  get p() { return this.G.player; }
  /** Stand here, now. Only behind a cut. y is found unless given. */
  mark(pos, yaw) { const P = this.p; if (!P?.teleport) return; const y = pos[1] ?? pos.y, x = pos[0] ?? pos.x, z = pos[2] ?? pos.z; this.rest(0); this._walk = null; P.teleport(new V3(x, this.C.ground(x, z, (y ?? 0) + 0.6), z), yaw); P.vel?.set(0, 0, 0); if (P.state !== 'cinematic') P._to?.('cinematic'); }
  clip(name, o = {}) { const an = this.p?.animator; if (!an) return NO; const old = this.h, h = an.play(name, { layer: 'full', fade: 0.35, hold: true, ...o }); this.h = h; if (old && old !== h && !old.done) old.stop?.(o.fade ?? 0.35); this._name = name; return h || NO; }
  rest(fade = 0.4) { this.h?.stop?.(fade); this.h = null; }
  walk(pos, { speed = 1.35, yaw = null, radius = 0.18, timeout = 12 } = {}) { const P = this.p, h = { done: false }; if (!P?.moveTo) { h.done = true; return h; } this.rest(0.3); P._to?.('locomotion'); this._walk = h; P.moveTo(new V3(pos[0], pos[1] ?? P.pos.y, pos[2]), { speed, yaw, radius, timeout }).then(() => { h.done = true; if (this._walk === h && P.state === 'locomotion' && this.C.cine.cur === this.C) { this._walk = null; P._to('cinematic'); } }); return h; }
  halt() { const P = this.p; P?.goal?.done?.(false); this._walk = null; if (P?.state === 'locomotion') P._to?.('cinematic'); }
  turn(to, sec = 0.8) { const P = this.p; if (!P) return NO; const a = P.yaw, b = typeof to === 'number' ? to : (read(to, this.tv), Math.atan2(this.tv.x - P.pos.x, this.tv.z - P.pos.z)), d = wrap(b - a); return this.C.tween(sec, (k) => { P.yaw = wrap(a + d * k); }); }
  look(t) { this._lk?.(); this._lk = null; if (typeof t === 'function') { const v = new V3(), f = t; f(v); this._lk = this.C.every(() => f(v)); t = v; } this.p?.lookAt?.(Array.isArray(t) ? new V3(...t) : t || null); } // a function is followed
  face(n, k = 1, sec = 0) { this.p?.expression?.(n, k, sec); }
  _bone(n, out, y) { const b = this.p?.animator?.bone?.(n); if (b) return out.setFromMatrixPosition(b.matrixWorld); return out.copy(this.p?.view?.pos || this.p?.pos || out).setY((this.p?.pos?.y || 0) + y); }
  /** Keys for shots and focus: pass them as functions, they follow her. Eyes sit a hand's breadth over and before the head bone. */
  head(out = new V3()) { this._bone('DEF-head', out, 1.45); out.y += 0.07; const y = this.p?.view?.yaw ?? 0; out.x += Math.sin(y) * 0.06; out.z += Math.cos(y) * 0.06; return out; }
  /** The look of a close shot: her eyes stand in the upper third, above the words. */
  frame(d = 0.11) { return (o) => { this.head(o); o.y -= d; return o; }; }
  chest(out = new V3()) { return this._bone('DEF-spine003', out, 1.2); }
  hand(out = new V3(), s = 'R') { return this._bone('DEF-hand' + s, out, 0.9); }
  /** A point given in her own axes: right, up, forward from her feet. For cameras that keep company with her. */
  at(r, u, f) { return (out) => { const P = this.p, v = P?.view?.pos || P?.pos, y = P?.view?.yaw ?? P?.yaw ?? 0, s = Math.sin(y), c = Math.cos(y); return out.set((v?.x || 0) - c * r + s * f, (v?.y || 0) + u, (v?.z || 0) + s * r + c * f); }; }
  /** The same, from her mark and the way she faces now: the camera does not follow. */
  from(r, u, f) { const o = new V3(); this.at(r, u, f)(o); return o; }
  show(on) { const r = this.p?.root; if (r) { r.visible = on; if (!on) this._hid = true; } }
  _clean() { this._lk = null; const P = this.p; if (!P) return; this.rest(0.35); if (this._walk || P.goal) P.goal?.done?.(false); this._walk = null; P.lookAt?.(null); P.expression?.('calm'); P.speak?.(0); if (this._hid && P.root) P.root.visible = true; if (P.face !== undefined) P.face = null; }
}
