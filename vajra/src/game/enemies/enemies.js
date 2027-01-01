// The drought-born and the hand that directs them. System id 'enemies'.
//   spawn(type, {pos, yaw, elite, asleep}) -> e            husk | brute | spitter. It rises out of the ground; asleep ones wait in it until she comes near.
//   await encounter({id, arena:{x,z,r,y?}, waves:[{at:'start'|'cleared'|seconds, spawns:[{type,pos,yaw,elite}]}], seal, music})   resolves when the last one is dust.
//                                                          Rejects with G.quest.Abort (or an Error with .abort) when clear() cuts it short.
//   clear({fade})   prepare({husk:4,...}) builds bodies ahead   list, living   nearest(pos, max)   projectiles [{pos,vel,team,deflect(dir)}]
//   an e:  type nameKey elite hp maxHp pos yaw vel radius height alive state staggered stagger01 (0..1, for the brute's bar) telegraphing
// Emits  enemy:spawn {e}  enemy:alert {e}  enemy:telegraph {e,kind,time,offscreen,unblockable,ranged}  enemy:death {e,pos}  encounter:start {id}  encounter:end {id}
//        enemy:swing {e,kind}  enemy:step {e,pos,foot}  enemy:stagger {e,time}  enemy:slam {e,pos}  enemy:crash {e,pos}  enemy:spit {e,pos}  enemy:splat {pos}  enemy:burrow {e,on}  enemy:cripple {e}
//        enemy:crumble {e,pos}  enemy:clatter {pos,k,type}  enemy:land {e}  encounter:wave {id,wave}
// Test arena: ?enemytest=1 (dev.js).
import { Vector3 } from 'three';
import { makeRng } from '../../core/rng.js';
import { TYPES, TIERS, MAX_ACTIVE, NAV_CELLS, NOISE, OFFSCREEN_WAIT } from './tuning.js';
import { NavGrid } from './nav.js';
import { CLASS, wrap } from './agent.js';
import { Body } from './body.js';
import { Remains } from './remains.js';
const hypot = (x, y, z = 0) => Math.sqrt(x * x + y * y + z * z); // Math.hypot is not inlined and leaves garbage
const { atan2, min, max, abs, sin, cos } = Math, D = Math.PI / 180, v0 = new Vector3(), v1 = new Vector3(), v2 = new Vector3(), UP = new Vector3(0, 1, 0), clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

export default class Enemies {
  static id = 'enemies';
  constructor(G) {
    this.G = G; this.list = []; this.pool = { husk: [], brute: [], spitter: [] }; this.bodies = { husk: [], brute: [], spitter: [] }; this.made = { husk: 0, brute: 0, spitter: 0 }; this.queue = []; this.building = false; this.navs = []; this.enc = null; this.projectiles = []; this.h = 1 / 60; this.acc = 0; this.gapT = 0; this.now = 0; this.hold = false; this.kills = 0;
    this.rng = G.rng?.fork?.(77) || makeRng(77); this.rngLook = G.rng?.fork?.(78) || makeRng(78); /* looks and debris draw from their own stream, so that they never change a fight */ this.stats = { attacks: 0, maxMelee: 0, maxRanged: 0, stuck: 0, reformed: 0, deaths: 0, tele: [9, 0], unseen: 0 }; this.remains = new Remains(G, this.rngLook, (pos, k, type) => this.G.events.emit('enemy:clatter', { pos, k, type })); this._tier = null;
  }
  get tier() { return (this._tier ||= TIERS[this._name()] || TIERS.kshatriya); }
  get target() { const p = this.G.player; return p?.pos && p.alive !== false && !p.hidden ? p : null; }
  get living() { let n = 0; for (const e of this.list) if (e.alive) n++; return n; }
  async init() {
    const ev = this.G.events; ev.on('settings:changed', () => { this._tier = null; }); ev.on('cine:start', () => { this.hold = true; this._drop(); }); ev.on('cine:end', () => { this.hold = false; }); ev.on('player:die', () => this._drop());
    for (const k in NOISE) ev.on(k, (d) => { const p = d?.point || (d?.pos?.isVector3 ? d.pos : null) || this.G.player?.pos; if (p && this.list.length) for (const e of this.list) e.hear(p, NOISE[k]); });
    ev.on('assets:loaded', ({ kind, id }) => { if (kind === 'model') this._arrived(id); });
    if (this.G.params?.get?.('enemytest')) { const { default: Dev } = await import('./dev.js'); this.dev = new Dev(this.G, this); }
  }
  start() { this.remains.build(this.G.scene); this.dev?.build(); if (!this.G.harness && typeof window !== 'undefined') this.prepare({ husk: 3 }).then(() => this.G.assets?.settled?.()).then(() => this.prepare({ brute: 1, spitter: 1 })); } // the first body of each kind also compiles its shaders, while the title screen is up
  /** Everyone gone when the chapter changes. */
  onChapter() { this.clear(); this.navs.length = 0; }

  // ---------------------------------------------------------------- bodies
  /** Build bodies ahead of a fight, so nothing is made while it runs. Resolves when they stand ready. */
  async prepare(want) { for (const t in want) { const n = min(want[t], MAX_ACTIVE) - this.made[t]; for (let i = 0; i < n; i++) this.queue.push(t); } while (this.queue.length || this.building) await (this.building || this._build()); }
  _build() {
    const t = this.queue.shift(); if (!t) return null; this.made[t]++; const first = this.made[t] === 1; return (this.building = Body.build(this.G, t, this.rngLook()).then(async (b) => { if (first && this.G.render?.warm) { b.root.visible = true; if (b.drop) b.drop.visible = true; try { await this.G.render.warm(b.root); if (b.drop) await this.G.render.warm(b.drop); } catch (e) { console.warn('[enemies] warm', e); } b.root.visible = false; if (b.drop) b.drop.visible = false; } this.bodies[t].push(b); }).catch((e) => { this.made[t]--; console.error('[enemies] body', t, e); }).finally(() => { this.building = false; }));
  }
  /** A model came after all, on a later attempt: the clay stand-ins made in the meantime go, those in a fight as soon as it is over. */
  _arrived(id) { for (const t in this.bodies) { if (TYPES[t]?.model !== id) continue; (this.real ||= new Set()).add(t); const B = this.bodies[t]; for (let i = B.length - 1; i >= 0; i--) if (B[i].stand) { B.splice(i, 1)[0].dispose(); this.made[t]--; } } }
  _lend(e) { const B = this.bodies[e.type]; let b = B.length ? B.shift() : null; if (!b) { if (!this.building && !this.queue.includes(e.type)) { this.queue.push(e.type); this._build(); } else if (!this.queue.includes(e.type)) this.queue.push(e.type); return; } this.remains.recall(b); this.remains.build(this.G.scene); this.remains.root.add(b.root); e.dress(b); }

  // ---------------------------------------------------------------- coming and going
  spawn(type, o = {}) {
    if (!CLASS[type]) { console.warn('[enemies] unknown type', type); type = 'husk'; } const pos = o.pos || this.G.player?.pos || v0.set(0, 0, 0), x = pos.x ?? pos[0], y = pos.y ?? pos[1] ?? 0, z = pos.z ?? pos[2]; const e = this.pool[type].pop() || new CLASS[type](this, type); this.list.push(e); e.spawn({ ...o, pos: v1.set(x, y, z), yaw: o.yaw ?? this._facing(x, z), nav: o.nav || this.mapAt(x, y, z), rng: this.rng }); e._v = (e._v ||= new Vector3()).copy(e.pos); e._w = (e._w ||= new Vector3()).copy(e.pos); e._yaw = e.yaw; this._lend(e); return e;
  }
  _facing(x, z) { const p = this.G.player?.pos; return p ? atan2(p.x - x, p.z - z) : this.rng() * 6.28; }
  /** Outside an encounter the walking map is made round the place they stand, and kept. */
  mapAt(x, y, z) { for (const n of this.navs) if (n.covers(x, z, 8) && abs(n.y - y) < 6) { n.seed(x, y, z); return n; } const n = new NavGrid(this.G, { x, z, r: 18 }); n.y = y; n.seed(x, y, z); if (this.navs.length >= 6) this.navs.shift(); this.navs.push(n); return n; }
  join(e) { this.G.combat?.register(e); }
  _free(e, i) { this.list.splice(i, 1); this.G.combat?.unregister(e); e.to('gone'); if (e.vis) { e.vis.root.visible = false; e.vis.motion.e = e; if (e.vis.stand && this.real?.has(e.type)) { e.vis.dispose(); this.made[e.type]--; } else this.bodies[e.type].push(e.vis); e.vis = e.root = e.motion = e.skin = null; } this.pool[e.type].push(e); }
  nearest(pos, r = 20) { let b = null, d = r; for (const e of this.list) { if (!e.alive || e.under) continue; const q = e.pos.distanceTo(pos); if (q < d) { d = q; b = e; } } return b; }
  /** Remove everyone. An encounter that is running is broken off and its promise rejected with an abort. */
  clear({ fade = false } = {}) {
    const E = this.enc; this.enc = null; for (let i = this.list.length - 1; i >= 0; i--) { const e = this.list[i]; this.release(e); if (fade && e.alive && e.vis && e.state !== 'pending') { e.alive = false; e.to('crumble'); } else this._free(e, i); } for (const p of [...this.projectiles]) p.stop(); this.projectiles.length = 0; this.remains.clear(); if (fade) this.remains.lower(); else if (this.remains.wall) this.remains.wall.visible = false;
    if (E) { this.G.events.emit('encounter:end', { id: E.id, aborted: true }); const A = this.G.quest?.Abort; let err; try { err = A ? new A('encounter cleared') : new Error('encounter cleared'); } catch { err = new Error('encounter cleared'); } err.abort = true; E.reject(err); }
  }

  // ---------------------------------------------------------------- encounters
  encounter(spec) {
    if (this.enc) { console.warn('[enemies] encounter', spec.id, 'replaces', this.enc.id); this.clear(); } const waves = spec.waves?.length ? spec.waves : [{ at: 'start', spawns: spec.spawns || [] }], all = waves.flatMap((w) => w.spawns || []), p0 = all[0]?.pos || [0, 0, 0], y = spec.arena?.y ?? p0.y ?? p0[1] ?? 0; let A = spec.arena;
    if (!A) { let x = 0, z = 0; for (const s of all) { x += s.pos.x ?? s.pos[0]; z += s.pos.z ?? s.pos[2]; } x /= all.length || 1; z /= all.length || 1; A = { x, z, r: 14 }; } const E = (this.enc = { id: spec.id, A, y, waves, w: 0, t: 0, since: 0, queue: [], alive: 0, done: 0, total: all.length, inside: false, seal: spec.seal !== false, over: 0, seen: false });
    E.nav = new NavGrid(this.G, { x: A.x, z: A.z, r: A.r + 0.5 }); E.nav.y = y; for (const s of all) E.nav.seed(s.pos.x ?? s.pos[0], s.pos.y ?? s.pos[1] ?? y, s.pos.z ?? s.pos[2]); const p = this.G.player?.pos; if (p) E.nav.seed(p.x, p.y, p.z);
    const want = {}; for (const w of waves) { const n = {}; for (const s of w.spawns || []) n[s.type] = (n[s.type] || 0) + 1; for (const t in n) want[t] = max(want[t] || 0, n[t]); } this.prepare(want); // the largest wave of each kind
    const P = new Promise((res, rej) => { E.resolve = res; E.reject = rej; }); P.catch(() => {}); this.gapT = 1.2; this.G.events.emit('encounter:start', { id: E.id, total: E.total, arena: A }); if (E.seal) this.remains.raise(A.x, y, A.z, A.r); return P;
  }
  _direct(h) {
    const E = this.enc; if (!E) return; E.t += h; E.since += h; if (!E.nav.done) this._slice(E.nav); let alive = 0; for (const e of this.list) if (e.enc === E && e.alive) alive++; E.alive = alive;
    if (E.w < E.waves.length) { const w = E.waves[E.w], at = w.at ?? (E.w ? 'cleared' : 'start'), clear = alive === 0 && !E.queue.length; if (at === 'start' || (at === 'cleared' ? clear && E.since > 0.8 : E.t >= +at || (clear && E.since > 1.6))) { E.w++; E.since = 0; for (const s of w.spawns || []) E.queue.push(s); this.G.events.emit('encounter:wave', { id: E.id, wave: E.w, of: E.waves.length }); } else if (!clear) E.since = at === 'cleared' || E.t < +at ? 0 : E.since; }
    if (E.queue.length && alive < MAX_ACTIVE) { E.stag = (E.stag || 0) - h; if (E.stag <= 0) { E.stag = 0.14 + this.rng() * 0.22; const s = E.queue.shift(); this.spawn(s.type, { ...s, nav: E.nav, enc: E, asleep: false }); } }
    if (E.w >= E.waves.length && !E.queue.length && alive === 0) { if ((E.over += h) > 0.9) { this.enc = null; this.remains.lower(); this.G.events.emit('encounter:end', { id: E.id }); E.resolve({ id: E.id, time: E.t }); } } else E.over = 0;
    const p = this.target; if (E.seal && p) { const dx = p.pos.x - E.A.x, dz = p.pos.z - E.A.z, d = hypot(dx, dz), R = E.A.r - 0.45; if (!E.inside) { if (d < R - 0.4) E.inside = true; } else if (d > R) { const nx = dx / d, nz = dz / d, over = d - R; if (over < 3) { p.pos.x -= nx * over; p.pos.z -= nz * over; if (p.vel) { const v = p.vel.x * nx + p.vel.z * nz; if (v > 0) { p.vel.x -= nx * v; p.vel.z -= nz * v; } } } else E.inside = false; } }
  }
  _slice(n) { n.step(NAV_CELLS); } // a count, not a clock: a fight must play the same on a slow machine, and the same twice from one seed

  // ---------------------------------------------------------------- who may strike
  _used(ranged) { let n = 0; for (const e of this.list) if (e.token && e.tokenR === ranged) n += e.tokenC; return n; }
  release(e) { if (!e.token) return; e.token = false; e.pick = e.state === 'attack' ? e.pick : null; e.waitT = 0; e.offT = 0; this.gapT = max(this.gapT, this.tier.gap * (0.7 + 0.6 * this.rng())); }
  _drop() { for (const e of this.list) if (e.token && e.state !== 'attack') this.release(e); }
  /** Pick one attack that suits the distance now, or one that will after a few steps. */
  _choose(e, dist) {
    const A = e.T.attacks; let tot = 0, pick = null; for (const k in A) { const a = A[k]; if (e.crawling ? k !== 'crawlSwipe' : a.weight <= 0) continue; if (e.cool[k] > 0.25) continue; let w = e.crawling ? 1 : a.weight; if (a.min > 1.5) { if (dist < a.min || dist > a.max + 0.5) continue; w *= 1.6; } else if (dist > a.max + 7) w *= 0.5; if (a.ranged && !e.seen) continue; if (a.charge && !this._lane(e)) continue; if (e.T.rig === 'serpent' && k === 'bite' && dist > 3.4) continue; tot += w; if (this.rng() * tot < w) pick = k; } return pick;
  }
  /** Room for a charge: a clear floor most of the way, whatever stands behind her. */
  _lane(e) { const p = this.target; return !!p && (!e.nav?.done || e.nav.line(e.pos.x, e.pos.z, p.pos.x, p.pos.z, 0.6)); }
  _tokens(h) {
    this.gapT -= h; const p = this.target; if (!p || this.hold || this.gapT > 0) return; const T = this.tier, melee = this._used(false), ranged = this._used(true); let best = null, bs = -1e9; const free = T.tokens - melee, freeR = T.ranged - ranged;
    for (const e of this.list) {
      if (!e.alive || e.token || e.state !== 'hunt' || e.rested > 0 || e.under || e.waitT < T.patience * 0.35) continue; const shooter = e.type === 'spitter' && e.dist > 3.2, cost = min(e.T.cost, T.tokens), d = e.dist ?? 9; if (shooter ? freeR < 1 : free < cost && !(d < 3.6 && this._idler(cost - free))) continue; if (!shooter && d > e.T.ring[1] + 2.5 && !(e.T.attacks.charge && e.cool.charge <= 0.25)) continue; const seen = this.onScreen(e);
      let s = e.waitT * 0.9 - d * 0.28 + (seen ? 2.2 : 0) + this.rng() * 1.2 - (e.crawling ? 0.8 : 0) - (e.lostT > 1 ? 2 : 0); if (!shooter) for (const o of this.list) if (o !== e && o.token && !o.tokenR) { const a = abs(wrap(atan2(o.pos.x - p.pos.x, o.pos.z - p.pos.z) - atan2(e.pos.x - p.pos.x, e.pos.z - p.pos.z))); if (a < 0.7) s -= 1.5; } // not two from the same side
      if (s > bs) { bs = s; best = e; }
    }
    if (!best) return; const k = this._choose(best, best.dist ?? 9); if (!k) { best.waitT -= 0.25; return; } if (!best.T.attacks[k].ranged) { let need = min(best.T.cost, T.tokens) - free; while (need > 0) { const o = this._idler(1); if (!o) return; need -= o.tokenC; this.release(o); } } best.token = true; best.tokenR = !!best.T.attacks[k].ranged; best.tokenC = best.tokenR ? 1 : min(best.T.cost, T.tokens); best.pick = k; best.deadline = best.T.attacks[k].ranged ? 3 : 4.5; best.offT = 0; this.gapT = T.gap * (0.75 + 0.5 * this.rng()); this.stats.maxMelee = max(this.stats.maxMelee, this._used(false)); this.stats.maxRanged = max(this.stats.maxRanged, this._used(true));
  }
  /** Someone who holds a token but is still walking up, and would have to give way to one already standing before her. */
  _idler(n) { let b = null, bd = 4.5, sum = 0; for (const o of this.list) if (o.token && !o.tokenR && o.state === 'hunt' && o.dist > 4.5) { sum += o.tokenC; if (o.dist > bd) { bd = o.dist; b = o; } } return sum >= n ? b : null; }
  /** The chosen attack no longer fits: another from here? */
  rethink(e, dist) { const k = this._choose(e, dist); if (!k || (e.T.attacks[k].min > dist)) { this.release(e); return true; } if (!!e.T.attacks[k].ranged !== e.tokenR) { this.release(e); return true; } e.pick = k; return false; }
  /** Asked at the moment of starting. From behind her back they wait, come round into view, and in the end give a longer warning. */
  mayStrike(e) { if (this.hold) return false; const t = this.now; if (t - (this.lastStart ?? -9) < this.tier.gap * 0.55) return false; if (!this.onScreen(e)) { e.offT += this.h; if (e.offT < OFFSCREEN_WAIT) return false; this.stats.unseen++; } this.lastStart = t; this.stats.attacks++; return true; }
  onScreen(e) { v2.copy(e.pos); v2.y += e.height * 0.6; return this.inView(v2); }
  inView(p) { const c = this.G.camera; if (!c || !this.G.render) return true; v2.copy(p).applyMatrix4(c.matrixWorldInverse); if (v2.z > -0.1) return false; const z = -v2.z; v2.applyMatrix4(c.projectionMatrix); return abs(v2.x) < 0.96 && abs(v2.y) < 1.1 && z < 60; }
  /** One has seen her: those near it know. */
  rouse(e) { for (const o of this.list) if (o !== e && o.alive && (o.state === 'idle' || o.state === 'home' || o.state === 'search') && o.pos.distanceTo(e.pos) < 12) o.notice(false); }

  // ---------------------------------------------------------------- blows
  hit(b) {
    const C = this.G.combat; if (C?.strike) return C.strike(b); const p = this.target; if (!p?.takeHit || b.once.has(p)) return null; const s = b.shape, q = p.pos, dx = q.x - s.pos.x, dz = q.z - s.pos.z, d = hypot(dx, dz); // no combat module: enough to play
    if (s.type === 'arc' ? d > s.r + 0.3 || abs(wrap(atan2(dx, dz) - atan2(s.dir.x, s.dir.z))) > s.angle / 2 : d > s.r + 0.3) return null; b.once.add(p); const r = p.takeHit(b) || {}; if (r.parried) b.source.onParried?.({ reaction: 'stagger', stagger: 1.9, push: 2 }); return { count: 1, hits: [{ target: p, ...r }] };
  }
  /** The ground carries the slam outward. Jump it. */
  shock(e, pos, S) {
    this.emit('enemy:slam', e, { pos: pos.clone() }); this._shake(0.55, 14, 0.5, pos); const F = this.G.fx; try { F?.burst?.('stomp_ring', { pos, normal: UP, scale: 1.2 }); F?.shockwave?.(pos, { r: S.r, speed: S.speed, height: 0.4 }); } catch (x) { this._warn('fx.shockwave', x); }
    const C = this.G.combat; if (C?.wave) { const w = C.wave({ source: e, team: 'asura', pos, r0: 0.6, r1: S.r, speed: S.speed, h: S.high, dmg: S.dmg * e.dmgK, poise: S.poise, type: 'blunt', kind: 'shock', through: false, onStep: (r) => { if (r > (w.puff || 1)) { w.puff = r + 1.1; for (let i = 0; i < 6; i++) { const a = (i / 6) * 6.283 + r; v0.set(pos.x + sin(a) * r, pos.y, pos.z + cos(a) * r); this.fx('dust_step', v0, null, 1.5); } } } }); w.o.once = e.once; }
  }
  /** A glob on a lob, aimed a little ahead of her. */
  spit(e, from, p, a) {
    const g = a.glob, C = this.G.combat, GR = 7; this.emit('enemy:spit', e, { pos: from.clone() }); this.fx('spit_glob', from, null, 0.8); if (!C?.projectile || !p) return; const lead = { katha: 0.15, kshatriya: 0.4, tapas: 0.75 }[this._name()] ?? 0.4, d0 = hypot(p.pos.x - from.x, p.pos.z - from.z), t = clamp(d0 / g.speed, 0.2, 1.8);
    v0.set(p.pos.x + (p.vel?.x || 0) * t * lead - from.x, 0, p.pos.z + (p.vel?.z || 0) * t * lead - from.z); const dy = p.pos.y + 1.05 - from.y; v0.set(v0.x / t, dy / t + 0.5 * GR * t, v0.z / t); const look = this.remains.glob(), sys = this; if (look) { look.r = g.r; look.p.copy(from); look.v.copy(v0); }
    const P = C.projectile({ pos: from, vel: v0, r: g.r, team: 'asura', source: e, dmg: a.dmg * e.dmgK, type: 'pierce', kind: 'spit', poise: a.poise, gravity: GR, life: 5, ranged: true, onMove(q) { if (look) { look.p.copy(q.pos); look.v.copy(q.vel); } },
      onDeflect(q) { q.gravity = 1.2; q.o.dmg = 34; q.o.poise = 60; q.o.knockdown = true; if (look) look.mine = true; sys.G.events.emit('enemy:returned', { e, pos: q.pos }); }, // parried back: it goes home fast, and knocks down whoever made it
      onHit(r, q) { sys._splat(q, g, r.count ? r.hits : null, r.normal); }, onEnd(q) { if (look) look.on = false; q.trail?.stop?.(); const i = sys.projectiles.indexOf(q); if (i >= 0) sys.projectiles.splice(i, 1); } });
    P.deflect = (dir) => C.deflect(P, dir); try { P.trail = this.G.fx?.attach?.('spit_glob', () => P.pos, { scale: 0.7 }); } catch (x) { this._warn('fx.attach', x); } this.projectiles.push(P);
  }
  _name() { return this.G.settings?.get?.('gameplay.difficulty') ?? this.G.settings?.get?.('difficulty') ?? 'kshatriya'; }
  _splat(q, g, hits, normal) {
    this.fx('spit_impact', q.pos, null, 1, 0, normal); this.G.events.emit('enemy:splat', { pos: q.pos.clone(), hit: !!hits }); const once = new Set(); if (hits) for (const h of hits) once.add(h.target); try { if (!hits) this.G.fx?.decal?.('spit', { pos: q.pos, normal: normal || UP, size: 0.9 }); } catch (x) { this._warn('fx.decal', x); }
    this.G.combat.strike({ source: q.team === 'player' ? this.G.combat.self : q.source, team: q.team, shape: { type: 'sphere', pos: q.pos, r: g.splash }, dmg: g.splashDmg, poise: 8, type: 'pierce', kind: 'splash', once, ranged: true, unparryable: true });
  }
  /** Stone met at a run. */
  crash(e, pos, n) { this.emit('enemy:crash', e, { pos: pos.clone(), normal: n.clone() }); this._shake(0.8, 12, 0.6, pos); this.fx('stone_chips', pos, n, 1.6, 0, n); this.fx('dust_land', e.pos, null, 2); this.fx('clay_chips', pos, n, 1.4, 0, n); }
  /** Killed: the hand opens, the light goes up. The clay follows a moment later. */
  fallen(e) { this.kills++; this.stats.deaths++; if (e.vis) this.remains.drop(e.vis, e.vel); this.remains.mote(e.pos.x, e.pos.y + e.height * 0.35, e.pos.z, e.scale * (e.weight > 1.5 ? 1.7 : 1)); this.fx('husk_hit', e.pos, e.hitDir, e.weight > 1.5 ? 1.6 : 1, e.height * 0.55); }
  crumbled(e) { const big = e.weight > 1.5; this.remains.mound(e.pos.x, e.pos.y, e.pos.z, (e.type === 'spitter' ? 0.8 : big ? 2.1 : 1) * e.scale, e.T.crumble * 0.9); this.emit('enemy:crumble', e, { pos: e.pos }); this.fx('husk_death', e.pos, null, big ? 1.8 : 1, e.height * 0.4); this.G.combat?.unregister(e); }
  step(e, x, z) { v0.set(x, e.pos.y, z); const big = e.weight > 1.5; this.G.events.emit('enemy:step', { e, pos: v0 }); const p = this.G.camera?.position; if (p && p.distanceTo(v0) < 16) this.fx('dust_step', v0, null, big ? 1.6 : 0.7); if (big) this._shake(0.1, 9, 0.2, v0); }
  _shake(amp, freq, dur, pos) { const p = this.G.player?.pos, d = p ? p.distanceTo(pos) : 5, k = clamp(1.25 - d / 14, 0, 1); if (k > 0.05) this.G.events.emit('shake', { amp: amp * k, freq, dur, pos: pos.clone?.() ?? pos }); }
  emit(name, e, extra) { if (name === 'enemy:telegraph') { const s = this.stats.tele; s[0] = min(s[0], extra.time); s[1] = max(s[1], extra.time); } this.G.events.emit(name, extra ? { e, ...extra } : { e }); }
  fx(id, pos, dir, scale = 1, up = 0, normal) { const F = this.G.fx; if (!F?.burst) return; const o = (this._fo ||= { pos: new Vector3(), dir: null, normal: UP, scale: 1 }); o.pos.copy(pos); o.pos.y += up; o.dir = dir || undefined; o.normal = normal || UP; o.scale = scale; try { F.burst(id, o); } catch (x) { this._warn('fx ' + id, x); } }
  _warn(k, e) { if ((this._warned ||= new Set()).has(k)) return; this._warned.add(k); console.warn(`[enemies] ${k}: ${e?.message || e}`); }

  // ---------------------------------------------------------------- time
  fixedUpdate(h) {
    this.h = h; this.now += h; this.acc = max(0, this.acc - h); if (this.queue.length && !this.building) this._build(); const L = this.list; this._direct(h); if (!L.length) { this.remains.fixed(h); this.dev?.fixed(h); return; }
    let sliced = false; for (const e of L) if (!e.vis && e.state !== 'gone') this._lend(e); else if (!sliced && ((e.nav && !e.nav.done) || (e.navNext && !e.navNext.done))) { sliced = true; this._slice(e.nav.done ? e.navNext : e.nav); }
    const p = this.target; if (p) { this._flow(p); } this._tokens(h); this._separate(h); for (let i = L.length - 1; i >= 0; i--) { const e = L[i]; e._w.copy(e.pos); e._w.y -= e.stepOffset || 0; e._yaw = e.yaw; e.tick(h); if (e.pos.distanceToSquared(e._w) > 4) { e._w.copy(e.pos); e._yaw = e.yaw; } if (e.state === 'gone') this._free(e, i); }
    this.remains.fixed(h); this.dev?.fixed(h);
  }
  _flow(p) { this.flowN = (this.flowN || 0) + 1; for (const e of this.list) { const n = e.nav; if (!n?.done || n.flowAt === this.flowN) continue; if (n.flowAt && this.flowN - n.flowAt < 9) { continue; } n.flowAt = this.flowN; n.flow(p.pos.x, p.pos.z, 0.35); let big = false; for (const o of this.list) if (o.nav === n && o.radius > 0.5) big = true; if (big) n.flow(p.pos.x, p.pos.z, 0.72); } }
  /** Bodies do not stand in one another, nor in her; slots on the ring drift apart so that they come from all sides. */
  _separate(h) {
    const L = this.list, p = this.target; for (let i = 0; i < L.length; i++) {
      const a = L[i]; if (!a.alive || a.under || a.state === 'asleep' || a.state === 'pending') continue; if (p) { const dx = a.pos.x - p.pos.x, dz = a.pos.z - p.pos.z, d = hypot(dx, dz) || 1e-3, m = a.radius + (p.radius || 0.32) + 0.04; if (d < m && abs(p.pos.y - a.pos.y) < a.height && a.state !== 'rise') { const k = ((m - d) / d) * min(1, h * 12), w = a.weight > 1.5 ? 0.15 : 0.8; a.pos.x += dx * k * w; a.pos.z += dz * k * w; } }
      for (let j = i + 1; j < L.length; j++) {
        const b = L[j]; if (!b.alive || b.under || b.state === 'asleep' || b.state === 'pending') continue; const dx = a.pos.x - b.pos.x, dz = a.pos.z - b.pos.z, d2 = dx * dx + dz * dz, m = (a.radius + b.radius) * 1.15; if (d2 < m * m && abs(a.pos.y - b.pos.y) < 1.5) { const d = Math.sqrt(d2) || 1e-3, k = ((m - d) / d) * min(1, h * 9), wa = b.weight / (a.weight + b.weight); a.pos.x += dx * k * wa; a.pos.z += dz * k * wa; b.pos.x -= dx * k * (1 - wa); b.pos.z -= dz * k * (1 - wa); }
        if (a.slotSet && b.slotSet && a.type !== 'spitter' && b.type !== 'spitter') { const w = wrap(a.slotA - b.slotA), lim = 48 * D; if (abs(w) < lim) { const k = (1 - abs(w) / lim) * h * 0.9 * (w >= 0 ? 1 : -1); if (!a.token) a.slotA = wrap(a.slotA + k); if (!b.token) b.slotA = wrap(b.slotA - k); } }
      }
    }
  }
  update(dt) { this.acc += dt; }
  /** Bones and places, once per drawn frame, between the last two ticks. */
  lateUpdate(dt) {
    const L = this.list, a = clamp(this.acc / this.h, 0, 1), cam = this.G.camera?.position, zoom = (this.G.camera?.fov || 50) / 50; this.remains.update(dt, this.target); this.dev?.update(dt); if (!L.length) return;
    for (const e of L) {
      const r = e.root; if (!r || !r.visible) continue; const x = e.pos.x, y = e.pos.y, z = e.pos.z, yaw = e.yaw, so = e.stepOffset; e.stepOffset = 0; e.pos.set(e._w.x + (x - e._w.x) * a, e._w.y + (y - (so || 0) - e._w.y) * a, e._w.z + (z - e._w.z) * a); e.yaw = yaw - wrap(yaw - e._yaw) * (1 - a); e.place(); if (e.sink && e.T.rig !== 'serpent') r.position.y -= e.sink; r.updateMatrixWorld(false);
      // detail of the mesh goes sooner than the rate of the movement
      if (cam) { const d = cam.distanceTo(e.pos) * zoom, k = e.lodK || 0, n = d > 24 ? 2 : d > 11 ? 1 : 0, km = e.lodM || 0, m = d > 19 ? 2 : d > 8 ? 1 : 0; if (n !== k && (n > k || d < (k === 2 ? 21 : 9.5))) { e.lodK = n; e.motion.setLod(n); } if (m !== km && (m > km || d < (km === 2 ? 17 : 7))) { e.lodM = m; e.skin.setLod(m); } } if (dt > 0 || !e.posed) { e.motion.pose(dt); e.posed = true; } e.pos.set(x, y, z); e.yaw = yaw; e.stepOffset = so;
    }
  }
  debugState() { const by = {}; for (const e of this.list) by[e.state] = (by[e.state] || 0) + 1; return { n: this.list.length, alive: this.living, by, tokens: `${this._used(false)}/${this.tier.tokens} +${this._used(true)}/${this.tier.ranged}`, enc: this.enc ? { id: this.enc.id, wave: `${this.enc.w}/${this.enc.waves.length}`, queued: this.enc.queue.length } : null, bodies: { ...this.made }, shots: this.projectiles.length, stats: { ...this.stats, tele: this.stats.tele.map((v) => +v.toFixed(2)) }, ...(this.dev ? { dev: this.dev.debugState() } : {}) }; }
}
