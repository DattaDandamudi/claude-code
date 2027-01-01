// G.weather: the air of the world. One wind for everything that moves, dust, snow, lightning, and the rain that has not come for twelve years.
//
//   windAt(pos, out?) -> Vector3 m/s    gustAt(pos) -> 0..1    gust({pos, dir, strength=1, dur=1.2})   one blast that runs along dir        (./wind.js, also WIND_FIELD for shaders)
//   set(state, seconds=4)   'auto' back to what the mood wants | 'clear' 'calm' 'breeze' | 'dust' 'dust_storm' | 'snow' | 'storm' | 'first_drops' 'rain' 'downpour' 'clearing' | 'release' (see below)
//                           or any of { rain, storm, dust, snow: 0..1, wind: factor on the mood's wind, gust: added gustiness }. Holds until the next mood:change.
//   strike(pos?, {intensity=1, far=false})   a bolt there, or somewhere in sight. false when it would be the second flash in too short a time
//   shelterAt(pos) -> 0..1  a roof overhead (only known while something falls)      tree({pos, radius, height, color}) -> {remove()}   a crown that loses leaves to the gusts
//   devil({pos, life, scale})   a dust devil      wind, rain (the two engines)      k, wet, stage   how hard it rains, how wet the ground is, 'dry' | 'drops' | 'front' | 'rain' | 'clearing'
// LISTENS  mood:change {rain, storm, seconds}: wishes. seconds 0 = already so, no transition.    world:rain {k}: overrules the mood.    lightning: everybody's flashes light the land from their side and count for the flash limit
// EMITS    world:rain {k, weather:true} when the change came from here      lightning {from, to | pos, intensity, dur}      thunder {pos, distance, delay, intensity}      weather:stage {stage, k}
//
// THE FIRST RAIN, from dry ground: the wind drops. One drop, three, a dozen, each leaves a dark spot in the dust. Above k 0.55 a wall of rain then comes over the plain with the wind (about seven seconds), the gust in front of it,
// and the ground turns dark behind its edge. Wetness, puddles, running water follow at their own pace; when it stops, edges drip for a minute and mist stands over the ground.
// 'release' is the end of Vritra: it lets that run, gives the downpour 55 s, lets it thin out into a sun shower, and clears after 100 s unless someone says world:rain again.
//
// It owns env.state.wind, gust, wetness, rainRipple, dust. Set them through env.set or moods as ever: a new value there is taken as the new basis, and what the weather adds goes on top.
// PHOTOSENSITIVITY  Never two strikes within 1.25 s, each at most two pulses. accessibility.flashLimit: one slow swell at under a third of the brightness, 6 s apart at least. reducedMotion: fewer near streaks, no dust devils near you.
import * as THREE from 'three';
import WindField, { WIND_FIELD } from './wind.js';
import Rain from './rain.js';
import { bindFog, BOOK } from './library/glsl.js';
import { KIND } from './particles.js';
import { PATHS } from '../world/layout.js';

const { Vector3: V3 } = THREE, _a = new V3(), _b = new V3(), _c = new V3(), _w = new V3(), clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x), smooth = (x) => { x = clamp(x); return x * x * (3 - 2 * x); }, lerp = (a, b, t) => a + (b - a) * t, to = (v, t, s) => (v < t ? Math.min(t, v + s) : Math.max(t, v - s));
const STATES = {
  clear: { rain: 0, storm: 0, dust: 0, snow: 0, wind: 1, gust: 0 }, calm: { wind: 0.35, gust: -0.3 }, breeze: { wind: 1, gust: 0.1 }, dust: { dust: 0.4 }, dust_storm: { dust: 1, rain: 0 }, duststorm: { dust: 1, rain: 0 }, snow: { snow: 0.7 }, storm: { storm: 1 },
  first_drops: { rain: 0.12 }, drizzle: { rain: 0.2 }, rain: { rain: 0.7 }, downpour: { rain: 1 }, clearing: { rain: 0, storm: 0 },
};
const MOODW = { ch1_dusk: { dust: 0.16 }, ch1_ritual: { dust: 0.03 }, ch4_climb: { snow: 0.6 }, ch4_storm: { snow: 0.16 }, ch4_yawn: { snow: 0.1 } };
const SAND = [0.60, 0.465, 0.32], SNOW = [0.90, 0.94, 1.0], SPRAY = [0.80, 0.84, 0.88];

/** A key of env.state that weather modulates: whoever writes it (tween or value) sets the basis, we write basis + weather. */
class Basis {
  constructor(key) { this.key = key; this.arr = false; this.v = 0; this.from = 0; this.to = 0; this.t = 1; this.d = 1; this.last = undefined; this.snap = true; }
  take(env, dt) {
    const k = this.key, tw = env.tw.get(k), s = env.state[k]; this.snap = false;
    if (tw) { this.from = this.v; this.to = tw.to; this.d = Math.max(1e-3, tw.d - tw.t); this.t = 0; env.tw.delete(k); } else if (s !== this.last) { this.v = this.from = this.to = s; this.t = this.d; this.snap = true; }
    if (this.t < this.d) { this.t = Math.min(this.d, this.t + dt); this.v = lerp(this.from, this.to, smooth(this.t / this.d)); } return this.v;
  }
  put(env, v) { env.state[this.key] = this.last = v; }
}
class BasisVec { // wind: [x, y, z]
  constructor(key) { this.key = key; this.v = [0, 0, 0]; this.from = [0, 0, 0]; this.to = [0, 0, 0]; this.t = 1; this.d = 1; this.last = [NaN, 0, 0]; this.snap = true; }
  take(env, dt) {
    const k = this.key, tw = env.tw.get(k), s = env.state[k], L = this.last; this.snap = false; const set = (o, a) => { o[0] = a[0]; o[1] = a[1]; o[2] = a[2]; };
    if (tw) { set(this.from, this.v); set(this.to, tw.to); this.d = Math.max(1e-3, tw.d - tw.t); this.t = 0; env.tw.delete(k); } else if (s[0] !== L[0] || s[1] !== L[1] || s[2] !== L[2]) { set(this.v, s); set(this.to, s); this.t = this.d; this.snap = true; }
    if (this.t < this.d) { this.t = Math.min(this.d, this.t + dt); const e = smooth(this.t / this.d); for (let i = 0; i < 3; i++) this.v[i] = lerp(this.from[i], this.to[i], e); } return this.v;
  }
  put(env, x, y, z) { const s = env.state[this.key], L = this.last; s[0] = L[0] = x; s[1] = L[1] = y; s[2] = L[2] = z; }
}

export default class Weather {
  static id = 'weather';
  constructor(G) {
    this.G = G; this.rng = G.rng?.fork ? G.rng.fork(4711) : Math.random; this.wind = new WindField(this.rng); this.rain = new Rain(G, this.wind); this.rain.windGLSL = WIND_FIELD;
    this.B = { wind: new BasisVec('wind'), gust: new Basis('gust'), wetness: new Basis('wetness'), rainRipple: new Basis('rainRipple'), dust: new Basis('dust') };
    this.stage = 'dry'; this.t = 0; this.k = 0; this.want = 0; this.wet = 0; this.spots = 0; this.wash = 0; this.run = 0; this.drip = 0; this.dried = 1e9; this.moodRain = 0; this.wish = null; this.heard = -1e9; this.release = null;
    this.lv = { dust: 0, snow: 0, storm: 0, wind: 1, gust: 0 }; this.goal = { dust: 0, snow: 0, storm: 0, wind: 1, gust: 0 }; this.rate = { dust: 1, snow: 1, storm: 1, wind: 1, gust: 1 }; this.mood = ''; this.hush = 1; this.surge = { t: 40, k: 0, d: 0 };
    this.flash = { t: 1, d: 1, i: 0, soft: false, dir: new V3(0, 1, 0), col: [0.72, 0.82, 1.0], on: false }; this.lastFlash = -1e9; this.next = { sheet: 3, far: 7, near: 14, boss: 2.5 }; this.swapped = false;
    this.trees = []; this.devils = []; this.devilT = 6; this.leafT = 0; this.puffT = 0; this.ashT = 0; this.gustT = 0; this.mist = []; this.gz = 0; this.stats = { strikes: 0, leaves: 0 }; this.focus = new V3(); this.warned = new Set();
  }
  init() {
    const on = (e, f) => this.G.events.on(e, (p) => { try { f(p || {}); } catch (x) { this.oops(e, x); } });
    on('mood:change', (e) => this._mood(e)); on('world:rain', (e) => { if (!e.weather) { this.wish = null; this.heard = this.G.time.t; this._want(clamp(e.k ?? 0), 0, false); } });
    on('lightning', (e) => this._lit(e)); on('settings:changed', () => this._opts()); on('chapter:leave', (e) => this._calmDown(e.near)); on('player:teleport', () => { this.wind.snap(); for (const d of this.devils) d.life = Math.min(d.life, d.t + 0.5); }); on('world:built', () => { this._treeT = 0; });
    this._opts();
  }
  start() { bindFog(this.G); try { this.rain.build(); } catch (e) { this.oops('rain', e); } }
  onChapter(id) { this.ch = id; this.surge.t = 30 + 30 * this.rng(); this.devilT = 5; }
  oops(w, e) { if (this.warned.has(w)) return; this.warned.add(w); console.warn(`[weather] ${w}:`, e?.stack || e); }
  _opts() { const g = (k) => { try { return !!this.G.settings?.get?.(k); } catch { return false; } }; this.limit = g('accessibility.flashLimit'); this.still = g('accessibility.reducedMotion'); this.q = this.G.render?.q?.particles ?? 1; this.rain.still = this.still; }

  // ---------------------------------------------------------------- what others call
  windAt(p, out) { return this.wind.at(p, out); }
  gustAt(p) { return this.wind.gustAt(p.x ?? p[0], p.z ?? p[2]); }
  gust(o = {}) { const p = o.pos, d = o.dir; return this.wind.gust({ pos: p, dir: d, strength: o.strength ?? 1, dur: o.dur ?? 1.2, radius: o.radius, speed: o.speed }); }
  shelterAt(p) { return this.rain.shelter(p); }
  tree(o) { const p = o.pos, t = { x: p.x ?? p[0], y: p.y ?? p[1], z: p.z ?? p[2], r: o.radius ?? 9, h: o.height ?? 11, c: o.color || null }; this.trees.push(t); return { remove: () => { const i = this.trees.indexOf(t); if (i >= 0) this.trees.splice(i, 1); } }; }
  set(state, sec = 4) {
    if (state === 'auto' || state == null) { this._levels(MOODW[this.mood] || {}, sec, true); this.goal.storm = this.moodStorm || 0; this._want(this.moodRain, sec, true); return; }
    if (state === 'release') { this.release = { t: 0 }; this.goal.storm = 0; this.rate.storm = 1; if (this.G.time.t - this.heard > 3 && this.want <= 0) { this._want(0.35, 0, true); this.release.call = 6; } return; }
    const s = typeof state === 'string' ? STATES[state] : state; if (!s) { this.oops('state ' + state, new Error('unknown weather')); return; } this.release = null; this._levels(s, sec, false); if (s.rain !== undefined) { this.wish = null; this._want(clamp(s.rain), sec, true); }
  }
  _levels(s, sec, reset) { for (const k in this.goal) { if (s[k] === undefined && !reset) continue; const d = k === 'wind' ? 1 : 0; this.goal[k] = s[k] ?? d; this.rate[k] = sec > 0.01 ? Math.max(0.02, Math.abs(this.goal[k] - this.lv[k]) / sec) : 1e9; } }

  // ---------------------------------------------------------------- events
  _mood(e) {
    const sec = e.seconds || 0, snap = sec <= 0.01; this.mood = e.name || ''; this.moodRain = clamp(e.rain || 0); this.moodStorm = clamp(e.storm || 0); this._levels({ ...(MOODW[this.mood] || {}), storm: this.moodStorm }, sec, true);
    if (snap) { this._snapRain(this.moodRain); this.wish = null; this.release = null; } else if (this.moodRain > 0 || this.want > 0) this.wish = { k: this.moodRain, t: this.moodRain > 0 ? 2.5 : 0.1, sec }; // somebody may still say world:rain
  }
  _snapRain(k) { this.want = this.k = k; this.stage = k > 0 ? 'rain' : 'dry'; this.t = 0; this.spots = this.wash = 0; this.snapWet = true; this.run = k > 0.3 ? smooth((k - 0.3) * 2) : 0; this.drip = k > 0 ? k : 0; this.dried = k > 0 ? 0 : 1e9; this.rain.front.on = false; this.hush = 1; this._mistOff(0); this.rain.cover && (this.rain.cover.dirty = true); }
  _go(s) { if (this.stage !== s) { this.stage = s; this.t = 0; this.G.events.emit('weather:stage', { stage: s, k: this.want }); } }
  _want(k, sec, say) {
    const was = this.want; this.want = k; if (k > 0) { if (this.stage === 'dry' || (this.stage === 'clearing' && this.wet < 0.35)) { this._go('drops'); this._play('gust', 0.25, 0.7); } else if (this.stage === 'clearing') this._go('rain'); if (k >= 0.55 && this.k < 0.45 && this.stage !== 'drops' && !this.rain.front.on) this._front(); this._mistOff(8); }
    else if (was > 0 || this.k > 0) { this._go('clearing'); this.rain.front.on = false; this.k0 = this.k; this._mistOn(); } if (say && k !== was) this.G.events.emit('world:rain', { k, weather: true });
  }
  /** The wall of rain sets out upwind of the camera. */
  _front() {
    const f = this.rain.front, c = this.focus, l = Math.hypot(this.wind.base.x, this.wind.base.z) || 1; let x = this.wind.base.x / l, z = this.wind.base.z / l; if (l < 0.2) { x = 0; z = 1; }
    const e = this.G.camera.matrixWorld.elements, d = -(e[8] * x + e[10] * z); if (d > 0.35) { const s = -(e[8] * -z + e[10] * x) > 0 ? 1 : -1; const nx = lerp(x, z * s, 0.75), nz = lerp(z, -x * s, 0.75), m = Math.hypot(nx, nz) || 1; x = nx / m; z = nz / m; } // it should not come from behind unseen
    f.x = x; f.z = z; f.at = c.x * x + c.z * z - 118; f.on = true; f.hit = false; this.kAhead = Math.max(0.05, this.k); this._go('front');
  }
  /** near: she walks over into the next chapter and sees it happen. */
  _calmDown(near) { this._mistOff(near ? 12 : 0); if (near) for (const d of this.devils) d.life = Math.min(d.life, d.t + 3); else { for (const d of this.devils) d.field?.stop?.(); this.devils.length = 0; } this.trees.length = 0; this._tree = null; this._treeT = 0; this._asked = false; }
  _play(id, gain = 1, rate = 1, pos) { try { this.G.audio?.play?.(id, { gain, rate, pos }); } catch { /* silent */ } }

  // ---------------------------------------------------------------- lightning
  _may(t) { return t - this.lastFlash >= (this.limit ? 6 : 1.25); }
  _eye() { const e = this.G.render?.env?.exposureEstimate; return e > 4 ? Math.max(0.1, 4 / e) : 1; }
  /** Somebody's flash (ours too): for its duration it is the key light of the whole scene, with shadows. */
  _lit(e) {
    const t = this.G.time.t, p = e.pos || null, a = p || e.from, b = p || e.to; if (!a) return; const again = t - this.lastFlash < (this.limit ? 6 : 1.0) && t - this.lastFlash > 0.02; this.lastFlash = t; if (again) return;
    const X = (v) => v.x ?? v[0], Y = (v) => v.y ?? v[1], Z = (v) => v.z ?? v[2]; _a.set(lerp(X(a), X(b), 0.45), lerp(Y(a), Y(b), 0.45), lerp(Z(a), Z(b), 0.45)).sub(this.focus); const d = _a.length(); if (d < 14) return;
    _a.divideScalar(d); _a.y = Math.max(_a.y, 0.55); _a.normalize(); this._taa(); const F = this.flash; F.dir.copy(_a); F.t = 0; F.soft = this.limit; F.d = this.limit ? Math.max(1.3, e.dur || 0) : clamp((e.dur ?? 0.4) * 1.25, 0.3, 0.95); F.again = 0.22 + 0.2 * this.rng(); const boss = this.G.boss?.active?.id === 'vritra' && !e.weather ? 0.45 : 1;
    F.i = (e.intensity ?? 1) * boss * clamp(Math.sqrt(160 / Math.max(60, d)), 0.3, 1.2) * (this.limit ? 0.28 : 1);
  }
  /** The picture of a moment ago is worthless once the light has jumped. Only the antialiasing history is dropped, exposure and the rest keep theirs. */
  _taa() { const T = this.G.render?.get?.('taa'); if (T) T.fresh = true; }
  _pulse() { const F = this.flash; if (F.t >= F.d) return 0; const u = F.t / F.d; if (F.soft) return F.i * Math.sin(Math.PI * u) ** 2; const v = u - F.again; return F.i * (Math.exp(-u * 9) + (v > 0 ? 0.62 * Math.exp(-v * 11) : 0)) * (1 - u * u); }
  strike(pos, { intensity = 1, far = false, sheet = false } = {}) {
    const G = this.G, t = G.time.t; if (!this._may(t)) return false; const e = G.camera.matrixWorld.elements, r = this.rng, P = this.focus, i = intensity * (this.limit ? 0.3 : 1), E = G.events; this.stats.strikes++;
    let a = Math.atan2(-e[10], -e[8]) + (r() - 0.5) * (r() < 0.3 ? 2.6 : sheet ? 1.6 : 0.95); const d = sheet ? 300 + 900 * r() : far ? 260 + 420 * r() : 75 + 85 * r();
    if (pos) _b.set(pos.x ?? pos[0], pos.y ?? pos[1], pos.z ?? pos[2]); else { _b.set(P.x + Math.cos(a) * d, 0, P.z + Math.sin(a) * d); let h = G.world?.terrain?.heightAt?.(_b.x, _b.z); _b.y = Number.isFinite(h) ? h : P.y; }
    _c.set(_b.x + (r() - 0.5) * 50, Math.max(_b.y + 150, P.y + (far ? 380 : 190)), _b.z + (r() - 0.5) * 50); const dist = Math.hypot(_b.x - e[12], _b.z - e[14]), eye = this._eye();
    if (sheet) { const q = _c.clone(); E.emit('lightning', { pos: q, intensity: 0.7 * i * Math.sqrt(eye), dur: 0.55, weather: true }); this._amb(0.35 * i, 0.5); if (r() < 0.55) E.emit('thunder', { pos: q, distance: dist, delay: dist / 343, intensity: 0.4 * i }); return true; }
    if (far || dist > 210) { G.fx?.lightning?.(_c.clone(), _b.clone(), { width: (0.0011 + 0.0008 * r()) * dist * (this.limit ? 0.6 : 1), dur: this.limit ? 1.2 : 0.42 + 0.2 * r(), branches: 6, light: 0 }); E.emit('lightning', { from: _c.clone(), to: _b.clone(), intensity: i * Math.sqrt(eye), dur: 0.5, weather: true }); this._amb(0.6 * i, 0.4); E.emit('thunder', { pos: _b.clone(), distance: dist, delay: dist / 343, intensity: 0.75 * i }); return true; }
    if (G.fx?.ready) G.fx.lightning(_c.clone(), _b.clone(), { sky: true, width: 0.24 * (0.7 + 0.5 * i), dur: this.limit ? 1.2 : 0.5, branches: 5 }); else { E.emit('lightning', { from: _c.clone(), to: _b.clone(), intensity: i, dur: 0.5, weather: true }); E.emit('thunder', { pos: _b.clone(), distance: dist, delay: dist / 343, intensity: i }); this._amb(i, 0.4); }
    this.rumble = { t: dist / 343, amp: 0.22 * i * clamp(80 / Math.max(dist, 30)) }; return true;
  }
  _amb(k, dur) { k *= this._eye() * (this.limit ? 1 : 1); this.G.render?.env?.flash?.([0.085 * k, 0.108 * k, 0.16 * k], this.limit ? Math.max(1.2, dur) : dur); }
  _storm(dt) {
    const s = this.lv.storm, N = this.next, r = this.rng, G = this.G; if (s < 0.05) return; const wait = (m) => -Math.log(1 - 0.96 * r()) * m, A = G.boss?.active;
    if (A?.id === 'vritra' && typeof A.strike === 'function' && G.boss.fighting) { N.boss -= dt; if (N.boss <= 0) { N.boss = (A.phase === 1 ? 4 : 3) + (A.phase === 1 ? 6 : 4) * r(); if (this._may(G.time.t) && !(A.petrify < 200) && !A.stage) { const i = (0.55 + 0.45 * r()) * (A.yawning ? 0.75 : 1); try { A.strike(i); } catch (e) { this.oops('vritra.strike', e); } } } return; }
    const cine = !!G.cinematics?.active; N.sheet -= dt; N.far -= dt; N.near -= dt;
    if (N.near <= 0) { if (s > 0.7 && !cine && this.strike(null, { intensity: 0.75 + 0.35 * r() })) { N.near = 9 + wait(lerp(50, 16, s)); N.far = Math.max(N.far, 3); N.sheet = Math.max(N.sheet, 2.5); return; } N.near = 4; }
    if (N.far <= 0) { if (this.strike(null, { far: true, intensity: 0.6 + 0.5 * r() })) { N.far = 4 + wait(lerp(26, 9, s)); N.sheet = Math.max(N.sheet, 1.8); } else N.far = 0.6; return; } if (N.sheet <= 0) { if (this.strike(null, { sheet: true, intensity: (0.5 + 0.6 * r()) * (0.5 + 0.5 * s) })) N.sheet = 1.5 + wait(lerp(11, 4, s)); else N.sheet = 0.5; }
  }

  // ---------------------------------------------------------------- rain
  _rainStep(dt, env) {
    const R = this.rain, B = this.B, f = R.front; this.t += dt; if (this.wish) { this.wish.t -= dt; if (this.wish.t <= 0) { const w = this.wish; this.wish = null; this._want(w.k, w.sec, false); } }
    const L = this.release; if (L) { if (L.call !== undefined && (L.call -= dt) <= 0) { L.call = undefined; this._want(1, 0, true); } if (this.stage === 'rain' && this.want >= 0.55) { L.t += dt; if (L.t > 55) { this._want(0.5, 0, true); L.t = 200; } } else if (L.t >= 200) { L.t += dt; if (L.t > 245) { this.release = null; this._want(0, 0, true); } } }
    let quiet = 1, here = this.k;
    if (this.stage === 'drops') {
      const t = this.t, w = this.want; quiet = 0.22 + 0.78 * smooth((t - 9) / 8); const k = t < 5 ? 0.035 + 0.011 * t : Math.min(Math.max(w, 0.05), 0.09 + (t - 5) * 0.022); this.k = here = Math.min(k, Math.max(0.05, w)); this.spots = Math.min(1, this.spots + dt * (0.010 + 0.55 * this.k * this.k + 0.10 * this.k)); if (w >= 0.55 && t > 4.5) this._front(); else if (t > 5 && this.k >= w) this._go('rain');
    } else if (this.stage === 'front') {
      const c = this.focus, s = f.at - (c.x * f.x + c.z * f.z); f.at += dt * (16 + 4 * smooth((s + 60) / 60)); this.spots = Math.min(1, this.spots + dt * 0.03); here = s > 0 ? this.want : this.kAhead; quiet = s < -30 ? 0.35 + 0.65 * smooth((s + 90) / 50) : 1.9 - 0.9 * smooth((s - 25) / 90); if (!f.hit && s > -14) { f.hit = true; this.wind.gust({ pos: _a.set(c.x - f.x * 14, c.y, c.z - f.z * 14), dir: _b.set(f.x, 0, f.z), strength: 0.75, dur: 2.2, radius: 60, speed: 16 }); this._play('gust', 0.8, 0.8); }
      R.ahead = Math.pow(this.kAhead / Math.max(this.want, 0.1), 1.45); this.k = this.want; if (s > 130) { f.on = false; this._go('rain'); }
    } else if (this.stage === 'rain') { this.k = to(this.k, this.want, dt * 0.09); here = this.k; if (this.wet < 0.8) this.spots = Math.min(1, this.spots + dt * 0.12 * this.k); } else if (this.stage === 'clearing') { const u = this.t / 11; this.k = here = (this.k0 || 0.5) * Math.max(0, 1 - u) ** 1.6; if (this.k < 0.004) { this.k = 0; if (this.drip < 0.02 && this.wet < 0.5) this._go('dry'); } }
    // the ground
    const base = B.wetness.v, rainy = here > 0 || this.want > 0 || this.moodRain > 0 || this.dried < 240; if (this.k > 0) this.dried = 0; else this.dried += dt;
    if (!rainy) this.wet = this.snapWet || B.wetness.snap ? base : to(this.wet, base, dt * 0.25); else if (this.snapWet) this.wet = this.want > 0 ? Math.max(base, 0.5 + 0.45 * this.want) : base; else if (here > 0.02) { const goal = here < 0.12 ? 0.10 : clamp(0.45 + 0.55 * smooth(here / 0.85), 0, 0.96); this.wet = this.wet < goal ? Math.min(goal, this.wet + dt * lerp(0.008, 0.10, here)) : to(this.wet, goal, dt * 0.004); } else this.wet = to(this.wet, this.moodRain > 0 && this.stage !== 'clearing' ? this.wet : base, dt * 0.010); this.snapWet = false;
    if (this.stage === 'front' || (this.stage === 'rain' && this.want > 0.5)) this.wash = to(this.wash, 1, dt * 0.8); else this.wash = to(this.wash, 0, dt * 0.12); if (this.wet > 0.86) { this.wash = to(this.wash, 0, dt * 0.2); this.spots = to(this.spots, 0, dt * 0.12); } if (here <= 0) this.spots = to(this.spots, 0, dt * 0.02);
    const run = smooth((here - 0.3) / 0.45) * smooth((this.wet - 0.3) / 0.4); this.run = to(this.run, run, dt * (run > this.run ? 0.14 : 0.035)); this.drip = here > this.drip ? to(this.drip, here, dt * 0.08) : to(this.drip, here * 0.9, dt * 0.012); this.hush += (quiet - this.hush) * (1 - Math.exp(-dt * 1.3));
    R.k = this.k; R.spots = this.spots; R.wash = this.wash; R.run = this.run; R.drip = this.drip; R.dusty = (1 - smooth(this.wet / 0.45)) * (this.wash > 0.5 ? 0.3 : 1); B.wetness.put(env, this.wet); const rip = here > 0.02 ? clamp(0.10 + 0.95 * here) : this.drip > 0.05 ? 0.06 * this.drip : rainy ? 0 : B.rainRipple.v; this.rip = this.rip === undefined || B.rainRipple.snap ? rip : to(this.rip, rip, dt * 0.35); B.rainRipple.put(env, this.rip); this.here = here;
  }
  /** After the rain: mist stands over the wet ground and lifts. */
  _mistOn() { const F = this.G.render?.fog; if (!F?.addBox || this.mist.length || this.wet < 0.3) return; const P = this.focus; try { for (let i = 0; i < 3; i++) { const a = i * 2.1 + 0.6, r = i ? 26 : 0, x = P.x + Math.cos(a) * r, z = P.z + Math.sin(a) * r, h = this.G.world?.terrain?.heightAt?.(x, z); this.mist.push(F.addBox({ pos: [x, (Number.isFinite(h) ? h : P.y) + 1.1, z], size: [54, 3.6, 46], rotY: a, density: 0.030, color: [0.96, 0.98, 1], falloff: 0.75, noise: 1.9, scale: 1.5, rise: 0.10, fade: 9 })); } this.mistT = 75; } catch (e) { this.oops('mist', e); } }
  _mistOff(sec) { for (const m of this.mist) try { m.remove(sec); } catch { /* gone */ } this.mist.length = 0; }

  // ---------------------------------------------------------------- dust, leaves, snow
  _ground(x, z) { const h = this.G.world?.terrain?.heightAt?.(x, z); return Number.isFinite(h) ? h : this.focus.y; }
  devil({ pos, life = 18, scale = 1 } = {}) { const p = pos || this.focus, x = p.x ?? p[0], z = p.z ?? p[2], d = { t: 0, life, s: scale, p: new V3(x, this._ground(x, z), z), a: this.rng() * 6.28, n: 0, g: 0, r: 0.85 * scale, h: (9 + 5 * this.rng()) * scale, seed: this.rng() * 9, field: null }; d.field = this.G.fx?.field?.({ pos: d.p, y: 3.2 * scale, reach: 3.4 * scale, swirl: 7.5, pull: 2.6, lift: 3.4, grip: 3.2, life }); this.devils.push(d); return d; }
  _devils(dt) {
    const F = this.G.fx, r = this.rng; this.rain.devils = Math.min(2, this.devils.length); for (let i = 0; i < 2; i++) { const d = this.devils[i]; this.rain.ready && this.rain.devil(i, d, d ? smooth(d.t / 2.5) * smooth((d.life - d.t) / 3) : 0); }
    for (let i = this.devils.length - 1; i >= 0; i--) {
      const d = this.devils[i]; d.t += dt; if (d.t >= d.life) { d.field?.stop?.(); this.devils.splice(i, 1); continue; } const k = smooth(d.t / 2.5) * smooth((d.life - d.t) / 3), s = d.s; this.wind.at(d.p, _w); d.a += dt * (0.7 * Math.sin(d.t * 0.6 + d.life)); _w.multiplyScalar(0.75); _w.x += Math.cos(d.a) * 1.6; _w.z += Math.sin(d.a) * 1.6;
      const ex = d.p.x - this.focus.x, ez = d.p.z - this.focus.z, e = Math.hypot(ex, ez); if (e < 9) { const q = (9 - e) * 0.5 / Math.max(e, 0.1); _w.x += ex * q; _w.z += ez * q; } d.p.x += _w.x * dt; d.p.z += _w.z * dt; d.p.y = this._ground(d.p.x, d.p.z); if (!F?.puffs || !F.ready) continue; const c = this.rain.ground;
      for (d.n += dt * 6 * k * (0.5 + 0.5 * this.q); d.n >= 1; d.n--) { const a = r() * 6.283, q = (0.5 + 0.6 * r()) * s; F.puffs.spawn(BOOK.wisp, d.p.x + Math.cos(a) * q, d.p.y + 0.2, d.p.z + Math.sin(a) * q, -Math.sin(a) * 3.5 + _w.x, 0.5, Math.cos(a) * 3.5 + _w.z, 0.9 + 0.7 * r(), 0.3 * s, (0.9 + 0.5 * r()) * s, c[0], c[1], c[2], 0.20 * k, 1.6, 0.2, 0.75, 0.3, 0, d.p.y, 0, 0.25); } // the skirt; the column itself is drawn by rain.js
      for (d.g += dt * 34 * k * this.q; d.g >= 1; d.g--) { const a = r() * 6.283, q = (0.2 + 0.9 * r()) * s, leaf = r() < 0.10; F.grains.spawn(leaf ? KIND.leaf : KIND.grit, d.p.x + Math.cos(a) * q, d.p.y + 0.1, d.p.z + Math.sin(a) * q, -Math.sin(a) * 4.5, 2 + 3.5 * r(), Math.cos(a) * 4.5, leaf ? 5 : 1.4 + r(), leaf ? 0.055 : 0.002 + 0.003 * r(), leaf ? 0.30 : c[0], leaf ? 0.19 : c[1], leaf ? 0.07 : c[2], d.p.y); }
    }
  }
  _river(p) { const L = PATHS.riverbed; if (p.z > -34 || p.z < -152) return 0; let b = 1e9; for (let i = 0; i < L.length - 1; i++) { const A = L[i], C = L[i + 1], dx = C[0] - A[0], dz = C[2] - A[2], t = clamp(((p.x - A[0]) * dx + (p.z - A[2]) * dz) / (dx * dx + dz * dz)); b = Math.min(b, Math.hypot(p.x - A[0] - dx * t, p.z - A[2] - dz * t) - lerp(A[3], C[3], t)); } return smooth(1 - b / 22) * smooth((-34 - p.z) / 14) * smooth((p.z + 152) / 8); }
  _dry(dt, env) {
    const R = this.rain, V = this.lv, r = this.rng, P = this.focus, F = this.G.fx, S = this.surge, ch1 = this.mood.startsWith('ch1'), bed = ch1 ? this._river(P) : 0, cine = !!this.G.cinematics?.active; this.bed = bed; let wetK = 1 - smooth(this.wet / 0.3);
    if (ch1 && bed > 0.5 && !cine) { S.t -= dt; if (S.t <= 0) { S.d = S.n = 15 + 8 * r(); S.t = 65 + 50 * r(); this._play('gust', 0.9, 0.7); } this.devilT -= dt; if (this.devilT <= 0 && !this.still) { this.devilT = 14 + 16 * r(); if (this.devils.length < 2 && F?.ready) { const e = this.G.camera.matrixWorld.elements, a = Math.atan2(-e[10], -e[8]) + (r() - 0.5) * 1.1, d = 17 + 20 * r(), x = P.x + Math.cos(a) * d, z = P.z + Math.sin(a) * d; if (this._river(_a.set(x, 0, z)) > 0.55) this.devil({ pos: [x, 0, z], life: 14 + 9 * r(), scale: 0.8 + 0.7 * r() }); else this.devilT = 2; } } }
    if (S.d > 0) S.d -= dt; const su = S.d > 0 ? smooth((S.n - S.d) / 4) * smooth(S.d / 5) : 0; S.k = su; const dust = Math.max(V.dust > 0.35 ? V.dust : V.dust * (ch1 ? bed : 1), su * 0.62 * bed) * wetK; this.dustNow = dust;
    const big = smooth((dust - 0.25) / 0.75); this.wind.add.set(0, 0, 0); const l = Math.hypot(this.wind.base.x, this.wind.base.z) || 1, more = 1.2 * smooth(dust / 0.25) + 9 * big; this.wind.add.set(this.wind.base.x / l * more, 0, this.wind.base.z / l * more); this.wind.addG = V.gust + 0.25 * smooth(dust / 0.2) + 0.5 * big;
    const snow = V.snow * (this.mood === 'ch4_climb' ? lerp(0.35, 1, smooth((P.y - 14) / 34)) : 1) * (1 - 0.8 * smooth(this.k / 0.2)); R.sand = clamp(dust * 1.1); R.snow = clamp(snow); const lead = snow > dust; const spray = 0.05 * smooth((this.here - 0.55) / 0.4); R.airColor = spray > 0 ? SPRAY : lead ? SNOW : SAND; R.air = lead ? 0.0032 * snow * snow : 0.0006 * smooth(dust / 0.2) + 0.030 * big; R.airH = lead ? 14 : 6 + 12 * big; R.airBase = P.y - 1; R.ribbons = (lead ? 0.9 * snow : 1.1 * clamp(dust * 1.3)) * wetK * (1 - smooth(this.k / 0.3)) + spray; B_put(this.B.dust, env, clamp(this.B.dust.v + 0.35 * big));
    // stone dust and spindrift torn off the edges when a front passes
    const g = this.gustAt(P), sp = this.wind.speed; if (F?.ready && (snow > 0.15 || dust > 0.25) && g > 0.5) { for (this.puffT += dt * 7 * (0.4 + 0.6 * this.q) * Math.max(snow, dust) * (g - 0.3); this.puffT >= 1; this.puffT--) { const a = r() * 6.283, d = 4 + 15 * r(), x = P.x + Math.cos(a) * d - this.wind.mean.x * 0.6, z = P.z + Math.sin(a) * d - this.wind.mean.z * 0.6, y = this._ground(x, z); if (Math.abs(y - P.y) > 9) continue; this.wind.at(_a.set(x, y, z), _w); const c = lead ? (r() < 0.6 ? SNOW : R.stone) : R.ground; F.puffs.spawn(BOOK.wisp, x, y + 0.25, z, _w.x * 0.8, 0.5 + 0.7 * r(), _w.z * 0.8, 1.3 + 1.1 * r(), 0.35, 1.6 + 1.2 * r(), c[0], c[1], c[2], 0.13 + 0.10 * r(), 2.2, 0.1, 1, 0.35, 0, y, 0, 0.3); } }
    this.gustT -= dt; if (this.gustT <= 0 && g > 0.82 && sp * (1 + this.wind.G) > 4.5) { this.gustT = 6 + 8 * r(); _a.copy(P).addScaledVector(this.wind.mean, -2.2); this._play('gust', clamp(0.25 + sp * 0.06), 0.85 + 0.3 * r(), _a.clone()); } void env;
  }
  _leaves(dt) {
    const F = this.G.fx; if (!F?.ready) return; if (this.trees.length === 0 && this.mood.startsWith('ch1')) { if (!(this._treeT > 0)) { this._treeT = 4; this._findTree(); } this._treeT -= dt; } const P = this.focus, r = this.rng;
    for (const t of this._tree ? [this._tree] : this.trees) { const d = Math.hypot(t.x - P.x, t.z - P.z); if (d > 55) continue; const g = this.wind.gustAt(t.x, t.z), sp = this.wind.speed * (0.5 + g); this.leafT += dt * (1.8 + 9 * g * g * smooth((sp - 0.4) / 3)) * (0.5 + 0.5 * this.q) * (this.wet > 0.5 ? 0.3 : 1);
      while (this.leafT >= 1) { this.leafT--; const a = r() * 6.283, q = t.r * Math.sqrt(0.15 + 0.85 * r()), x = t.x + Math.cos(a) * q, z = t.z + Math.sin(a) * q, y = t.y + t.h * (0.5 + 0.4 * r()); this.wind.at(_a.set(x, y, z), _w); const c = t.c, dry = r(); F.grains.spawn(KIND.leaf, x, y, z, _w.x * 0.6, -0.3, _w.z * 0.6, 9 + 6 * r(), 0.055 + 0.035 * r(), c ? c[0] : lerp(0.22, 0.58, dry), c ? c[1] : lerp(0.20, 0.35, dry), c ? c[2] : 0.055, this._ground(x, z)); this.stats.leaves++; } }
  }
  /** The banyan of the ashram: wherever the chapter has put it. */
  _findTree() { if (this._asked) return; this._asked = true; import('../world/chapters/ch1/plan.js').then((m) => { const B = m.BAN; if (B && this.mood.startsWith('ch1')) this._tree = { x: B.x, y: this._ground(B.x, B.z), z: B.z, r: 12, h: 13, c: null }; }).catch(() => {}); }
  _ash(dt) { // flakes that still sink out of the air of the burnt temple, and new ones off its fires
    const F = this.G.fx, L = this.G.world?.lights?.list; if (!F?.ready || !L || !this.mood.startsWith('ch3')) return; this.ashT += dt * 5.5 * (0.4 + 0.6 * this.q) * (1 - 0.9 * smooth(this.k * 4)); if (this.ashT < 1) return; this.ashT = 0; const r = this.rng, P = this.focus, n = L.length; if (r() < 0.65) { const a = r() * 6.283, d = 1.5 + 10 * Math.sqrt(r()), x = P.x + Math.cos(a) * d, z = P.z + Math.sin(a) * d, y = P.y + 1.2 + 3.4 * r(), c = 0.16 + 0.22 * r(); this.wind.at(_a.set(x, y, z), _w); F.grains.spawn(KIND.ash, x, y, z, _w.x * 0.4, -0.15, _w.z * 0.4, 8 + 5 * r(), 0.007 + 0.011 * r() * r(), c, c * 0.97, c * 0.93, this._ground(x, z)); return; } for (let i = 0, s = (r() * n) | 0; i < Math.min(n, 60); i++) { const l = L[(s + i) % n]; if (l.type !== 'fire' || !(l.k > 0.3) || l.size < 0.25) continue; const p = l.pos; if (Math.hypot(p.x - P.x, p.z - P.z) > 24 || Math.abs(p.y - P.y) > 8) continue; const g = 0.06 + 0.10 * r(); F.grains.spawn(KIND.ash, p.x + (r() - 0.5) * 0.3, p.y + l.size * 0.9, p.z + (r() - 0.5) * 0.3, (r() - 0.5) * 0.5, 1.3 + 1.2 * r(), (r() - 0.5) * 0.5, 7 + 5 * r(), 0.006 + 0.008 * r(), g, g, g, this._ground(p.x, p.z)); return; }
  }

  // ---------------------------------------------------------------- frame
  update(dt) {
    const G = this.G, env = G.render?.env; if (!env?.state) return; if (this.swapped) { this.swapped = false; env.derive(); } const P = G.player?.pos && G.player.root?.visible !== false && G.mode !== 'free' ? G.player.pos : null, e = G.camera.matrixWorld.elements; if (P && Math.hypot(P.x - e[12], P.z - e[14]) < 30) this.focus.copy(P); else this.focus.set(e[12] - e[8] * 5, e[13] - 1.6, e[14] - e[10] * 5);
    const B = this.B, V = this.lv, w = B.wind.take(env, dt), g = B.gust.take(env, dt), W = this.wind; B.wetness.take(env, dt); B.rainRipple.take(env, dt); B.dust.take(env, dt); for (const k in V) V[k] = to(V[k], this.goal[k], this.rate[k] * dt + (this.rate[k] >= 1e9 ? 1e9 : 0)); W.base.set(w[0], w[1], w[2]); W.gusty = g;
    try { this._rainStep(dt, env); W.mul = V.wind * this.hush; this._dry(dt, env); if (B.wind.snap && G.time.t < 3) W.snap(); else if (B.wind.snap) W.snap(); W.update(dt); this._storm(dt); this._leaves(dt); this._ash(dt); this._devils(dt); } catch (x) { this.oops('update', x); }
    if (this.mist.length && (this.mistT -= dt) <= 0) this._mistOff(25); { const F = this.flash; if (F.t < F.d) { const a = F.t / F.d; F.t += dt; if (!F.soft && a < F.again && F.t / F.d >= F.again) this._taa(); } } if (this.rumble && (this.rumble.t -= dt) <= 0) { G.events.emit('shake', { amp: this.rumble.amp, freq: 7, dur: 0.9 }); this.rumble = null; } // the ground hears it when we do
    // one wind for the frame block: what blows at the player, with the quick part taken out (shaders add their own travelling gusts)
    const gq = W.gustAt(this.focus.x, this.focus.z); this.gz += (gq - this.gz) * (1 - Math.exp(-dt * 0.9)); const k = 1 + W.G * (0.9 * this.gz - 0.35); B.wind.put(env, W.mean.x * k, W.mean.y, W.mean.z * k); B.gust.put(env, clamp(W.G)); this.rain.update(dt);
  }
  lateUpdate() {
    const env = this.G.render?.env, F = this.flash; if (!env?.sun) return; let f = this._pulse(); if (f < 0.004) return; const K = env.sun, lum = 0.2126 * K.color.r + 0.7152 * K.color.g + 0.0722 * K.color.b, b = K.intensity * lum; f *= 7.5 / Math.max(0.3, env.exposureEstimate); this.swapped = true;
    if (f > b) { K.dir.copy(F.dir); K.color.setRGB(F.col[0] / 0.81, F.col[1] / 0.81, F.col[2] / 0.81); K.intensity = f * smooth((f - b) / f / 0.35); } else K.intensity *= smooth((b - f) / b / 0.35);
  }
  debugState() { const r = (v) => Math.round(v * 1000) / 1000, W = this.wind, R = this.rain; return { stage: this.stage, k: r(this.k), want: this.want, wet: r(this.wet), spots: r(this.spots), run: r(this.run), drip: r(this.drip), ripple: r(this.rip || 0), front: R.front.on ? r(R.front.at - this.focus.x * R.front.x - this.focus.z * R.front.z) : null, wind: [r(W.mean.x), r(W.mean.z)], gust: r(W.G), storm: r(this.lv.storm), dust: r(this.dustNow || 0), snow: r(R.snow), air: r(R.air), strikes: this.stats.strikes, devils: this.devils.length, leaves: this.stats.leaves, covers: R.cover?.draws || 0, edges: R.cover?.n || 0, rel: this.release ? r(this.release.t) : null }; }
}
const B_put = (b, env, v) => b.put(env, v);
export { WIND_FIELD };
