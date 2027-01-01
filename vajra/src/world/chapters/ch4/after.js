// After he lets go. The fight itself opens the mouths, starts the rain and calls the green back; this makes the same world when a game is continued there, and adds what only the walk down needs:
// plants that come up out of the joints of the stair, wet stone, mist over the falls, birds, a sun that has got past the edge of the cloud, and the bow over the valley.
//   world()     the water runs, he lies along the gates as a hill of stone, nothing of the drought is left (also for the credits)
//   instant()   as if it had all happened      begin()   in normal flow: takes over what the fight left      morning(sec)   the rain thins over the ledge      k   how far the green has come
import * as THREE from 'three';
import { LEG, FLIGHTS, TERRACE, LEDGE, TOP, at, ctx } from './plan.js';
import { Hill } from './hill.js';

/** Over the ring the sun stands in the gap of the plain, due east: the eastern horn hides everything north of it up to twenty degrees. By the time she is at the ledge it has come round to the north-east, as it does when the rains begin: then the bow stands over the plain, where she looks. */
const SUN = { azimuth: 106, elevation: 18 }, LATER = { azimuth: 74, elevation: 20 }, RAIN = 0.4; // high enough to come over the ridge onto the ring; more rain than this is a grey curtain before the very thing she fought for
const _m = new THREE.Matrix4(), _s = new THREE.Vector3(), smooth = (t) => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); };
export class After {
  constructor(G) { this.G = G; this.list = []; this.k = -1; this.loops = []; this.spray = []; this.on = false; }
  /** Greens wait under the joints at a thousandth of their size. */
  plant(K) {
    const W = K.W, r = K.r, add = (id, x, z, s, y) => { const yy = y ?? K.y(x, z), m = new THREE.Matrix4().compose(new THREE.Vector3(x, yy - 0.03, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), r() * 6.28), new THREE.Vector3(s, s * (0.85 + r() * 0.3), s)), h = W.place('nature/' + id, { matrix: m, collide: false, castShadow: s > 0.8, rt: false }); this.list.push({ h, m, at: r() * 0.55, shown: null }); };
    const pick = () => { const q = r(); return q < 0.5 ? 'grass_green_a' : q < 0.72 ? 'flower_a' : q < 0.9 ? 'fern_a' : 'sapling_a'; };
    for (const [i, s, run, a, b] of FLIGHTS) for (const e of [-1, 1]) for (let k = 0; k < 3; k++) { const q = s + run * r(), u = e * (3.25 + r() * 0.9), [x, z] = at(i, q, u); void a; void b; add(pick(), x, z, 0.55 + r() * 0.6); }
    for (const i of [3, 4, 5]) for (let k = 0; k < 16; k++) { const e = r() < 0.5 ? -1 : 1, [x, z] = at(i, r() * LEG[i].L, e * (4.2 + r() * 3.2)); add(pick(), x, z, 0.6 + r() * 0.8); }
    for (let k = 0; k < 9; k++) { const e = r() < 0.5 ? -1 : 1, [x, z] = at(LEDGE, 2 + r() * 8, e * (3.1 + r() * 0.4)); add(r() < 0.6 ? 'flower_a' : 'grass_green_a', x, z, 0.5 + r() * 0.35, LEDGE.y + 0.03); }
    for (let k = 0; k < 9; k++) { const [x, z] = at(TERRACE, -7 + r() * 13, (r() < 0.5 ? -1 : 1) * (8.1 + r() * 0.4)); add(pick(), x, z, 0.5 + r() * 0.4, TERRACE.y); }
    for (let k = 0; k < 44; k++) { const a = r() * 6.283, d = 41.5 + r() * 4.5, x = TOP.x + Math.cos(a) * d, z = TOP.z + Math.sin(a) * d; if (K.y(x, z) < TOP.y - 2.5) continue; add(pick(), x, z, 0.7 + r() * 0.9); }
    this.grow(0);
  }
  /** k 0..1: pieces appear in their own order and grow over a third of the way. */
  grow(k) {
    if (Math.abs(k - this.k) < 0.004 && k > 0 && k < 1) return; this.k = k; ctx.far?.green(k); ctx.snow?.melt(Math.min(1, k * 1.6)); for (const e of this.list) { const u = smooth((k - e.at) / 0.42), on = u > 0.02; if (on !== e.shown) { e.h.setVisible?.(on); e.shown = on; e.u = -1; } if (on && Math.abs(u - (e.u ?? -1)) > 0.03 || on && u === 1 && e.u !== 1) { e.u = u; _m.copy(e.m).scale(_s.setScalar(Math.max(0.02, u))); e.h.setMatrix?.(_m); } }
  }
  enter() { this.off = this.G.events?.on?.('world:regrow', (e) => { this.target = e?.k ?? 0; }); this.target = this.G.world?.regrown || 0; this.grow(this.target); if (this.target > 0.5) this.world(); }
  update() { this.hill?.update(); if (this.target !== undefined && this.target !== this.k) this.grow(this.target); }
  /** What the fight hands over. */
  begin(sec = 40) { if (sec > 0) this.G.world?.mood?.('ch4_release', sec, { sunDir: SUN, rain: RAIN }); ctx.released = this.runs = true; this.on = true; this._jets(this.G.water?.rivs?.[0]); ctx.gusts?.on(false); ctx.horns?.show(false); ctx.coil?.reset(false); this._sound(); }
  instant() {
    const G = this.G; this.begin(0); G.world?.regrow?.(1); G.world?.mood?.('ch4_release', 0, { sunDir: SUN, rain: RAIN }); G.weather?.set?.('release', 0); G.events?.emit('world:rain', { k: RAIN }); this.world();
  }
  world() {
    const G = this.G; ctx.released = true; ctx.gusts?.on(false); ctx.horns?.show(false); ctx.coil?.reset(false); this.runs = true; const go = (R) => { if (R && this.runs) { R.set?.(1); this._jets(R); } }; if (G.water?.rivs?.[0]) go(G.water.rivs[0]); else Promise.resolve(G.water?.rivers?.({ chapter: 4 })).then(go, (e) => console.warn('[ch4] rivers', e?.message)); this.target = 1; if (!this.hill && !G.boss?.get?.('vritra')) this.loading = (this.hill = new Hill(G)).load();
  }
  /** Continued here, she opens her eyes on the hill, not on the place where it will be. */
  settled(max = 9) { return this.hill && !this.hill.ready && this.loading ? Promise.race([this.loading, new Promise((r) => setTimeout(r, max * 1000))]) : Promise.resolve(); }
  /** From across the ring a sheet of pure foam looks like a cloth hung out to dry: let the stone show through it. */
  _jets(R) {
    if (!R || this.jetted === R) return; this.jetted = R; for (const j of [...(R.bodies?.jets || []), ...(R.bodies?.strands || []).map((q) => q[1])]) if (j) { j.white = 0.24; j.foam = Math.min(j.foam ?? 0.6, 0.6); } if (R.bodies?.ring) R.bodies.ring.agitate = Math.max(R.bodies.ring.agitate || 0, 0.12); const fx = this.G.fx; if (!fx?.attach) return;
    for (const [i, m] of (R.mouths || []).entries()) { const foot = m.pos.clone().addScaledVector(m.dir, 4.0).setY(TOP.y + 0.16), go = () => { if (this.jetted === R && this.runs) for (const [id, o] of [['waterfall_mist', { scale: 0.8, radius: 1.0 }], ['foam_wreath', { scale: 1.2 }]]) try { this.spray.push(fx.attach(id, foot, o)); } catch { /* no such effect */ } }; if (R.bodies.jets[i]?.front > 4) go(); else ctx.later?.(2.5 + i * 1.1, go); } // where it strikes the flooded ring
  }
  _sound() { if (this.loops.length) return; const A = this.G.audio, V = (x, y, z) => new THREE.Vector3(x, y, z), L = (id, p, gain) => { try { const h = A?.loop?.(id, { ...(p ? { pos: V(...p) } : {}), gain, fade: 4 }); if (h) this.loops.push(h); } catch { /* not in the bank */ } }; L('amb_falls', [TOP.x - 44, 56, TOP.z + 34], 0.8); L('amb_falls', [44, 54, -520], 0.7); L('amb_river', null, 0.3); }
  /** Over the ledge the rain thins and the light comes under it. */
  morning(sec = 16) { const G = this.G; G.weather?.set?.('clearing', sec); G.world?.mood?.('ch4_release', sec, { sunIntensity: 9.5, sunDir: LATER, rain: 0.22, haze: 0.2, fogDensity: 0.0014 }); G.render?.fog?.set?.({ mist: 0.03 }, sec); { const C = G.render?.__sky?.scape; C?.go?.({ ...C.c, bow: 3.2, cover: 0.42 }, sec); } /* thin rain, but the sun is full on it */ for (const [id, t, p] of [['koel', 3, [-60, 40, -470]], ['peacock', 9, [-50, 25, -400]]]) ctx.later?.(t, () => G.audio?.play?.(id, { pos: new THREE.Vector3(...p), gain: 0.5 })); }
  /** Back into the drought: the chapter is played again. */
  dry() { this._calm(); if (!this.runs) return; this.runs = false; for (const R of [...(this.G.water?.rivs || [])]) R.remove?.(); this.hill?.dispose(); this.hill = null; }
  _calm() { for (const h of this.spray.splice(0)) h?.stop?.(); this.jetted = null; }
  leave() { this._calm(); this.on = false; this.off?.(); this.off = null; for (const h of this.loops.splice(0)) h.stop?.(1.5); this.G.render?.fog?.set?.(null, 2); }
}
