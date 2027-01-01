// G.astra: the invocations. A short mantra pose, one element answers, and it is over: no shouting, no juggling of light.
//
//   agni   (Agneya)    a cone of fire walks out from the palm, sets clay alight, wakes unlit diyas
//   varuna (Varuna)    a ring of water runs over the ground, drenches, puts out, sweeps off the feet. Wet bodies conduct lightning
//   vayu   (Vayavya)   the wind draws them together, then throws them up; arrows and spittle go back where they came from
//   rudra  (Rudra)     at full ojas, after the reforge: eight seconds in which every blow calls lightning, and it leaps on
//
// STATE    unlocked Set   selected id   cooldowns {id: s left}   busy (bool, in the pose)   rudra (bool)   rudraT s left   radialOpen (bool; the camera should ignore the look axis meanwhile)
// DO       unlock(id)   restore({unlocked, selected})   save() -> the same   cast(id?, {dir, free}) -> bool   startRudra({free}) -> bool   endRudra()   select(id)   ready(id) -> null | 'locked'|'cooldown'|'tejas'|'busy'
//          ids also answer to agneya, vayavya, vayu, vāyu. SPELLS and TUNE are the tuning tables.
// BUTTONS  astra: tap casts the selected one; hold opens the wheel in slow time, point with mouse or stick, let go to invoke, let go in the middle to keep things as they are.   astra1..3 cast directly   rudra
// EMITS    astra:begin {id}  astra:cast {id,pos,dir}  astra:unlock {id}  astra:select {id}  astra:deny {id,reason}  astra:ready {id}  astra:radial {open,index,options:[{id,unlocked,ready,cost,cooldown,cooldownMax}]}
//          astra:front {id,pos,dir,r0,r1,angle} every step of a travelling front, for hazards and puzzles (burning ground, dry channels, sails)   diya:lit {handle,pos,by}   light:doused {handle,pos}   rudra:start {dur}  rudra:end
// Sacred fires are never put out: Varuna douses only lights created or marked with dousable:true.
import * as THREE from 'three';

const deg = Math.PI / 180;
export const TUNE = { hold: 0.22, slow: 0.22, dead: 0.16, pose: 0.3, order: ['agni', 'varuna', 'vayu'], rudra: { dur: 8, chain: 2, dmg: 8, range: 7, gap: 0.09, move: 1.08 } };
/** cost in tejas (of 100), cd in seconds, pose = seconds from the press to the release. Angles are full widths. */
export const SPELLS = {
  agni: { clip: 'Cast_Agni', cost: 25, cd: 4, pose: 0.34, dmg: 26, poise: 24, burn: 4.5, range: 8, angle: 50 * deg, speed: 17, push: 2, light: [1, 0.42, 0.1], power: 42 },
  varuna: { clip: 'Cast_Varuna', cost: 30, cd: 7, pose: 0.42, dmg: 14, poise: 45, wet: 9, range: 9, speed: 11, push: 6, light: [0.45, 0.78, 0.9], power: 8 },
  vayu: { clip: 'Cast_Vayu', cost: 35, cd: 6, pose: 0.36, dmg: 18, poise: 40, range: 9.5, angle: 130 * deg, pull: 0.55, ahead: 3.1, blast: 2.7, lift: 8.6, light: [0.8, 0.95, 0.9], power: 0 },
  rudra: { clip: 'Rudra_Start', cost: 0, cd: 0, pose: 0.5, light: [0.5, 0.7, 1], power: 40 },
};
const ALIAS = { agneya: 'agni', fire: 'agni', water: 'varuna', vayavya: 'vayu', 'vāyu': 'vayu', wind: 'vayu', lightning: 'rudra' }, idOf = (s) => { const k = String(s || '').toLowerCase(); return SPELLS[k] ? k : ALIAS[k] || null; };
const V3 = () => new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0), _a = V3(), _b = V3(), _c = V3(), _d = V3(), clamp = (v, a, b) => (v < a ? a : v > b ? b : v), heft = (d) => d.weight ?? d.mass ?? 1;

export default class Astra {
  static id = 'astra';
  constructor(G) { this.G = G; this.TUNE = TUNE; this.SPELLS = SPELLS; this.unlocked = new Set(); this.selected = null; this.cooldowns = { agni: 0, varuna: 0, vayu: 0, rudra: 0 }; this.active = null; this.fronts = []; this.rudra = false; this.rudraT = 0; this._gap = 0; this.radialOpen = false; this.index = -1; this._held = 0; this._point = { x: 0, y: 0 }; this._warned = new Set(); this.stats = { casts: 0, hit: 0, denied: 0, bolts: 0 }; }
  init() {
    const G = this.G, ev = G.events, stop = () => { this._closeRadial(false); this._abort(); }; ev.on('player:die', () => { stop(); this.endRudra(); }); ev.on('cine:start', () => { stop(); this.endRudra(); }); ev.on('player:spawn', () => { stop(); this.endRudra(); for (const k in this.cooldowns) this.cooldowns[k] = 0; }); ev.on('player:hurt', (e) => { if (this.active && e.heavy) this._abort(); });
    ev.on('player:dodge', (e) => { if (!e.perfect) this._abort(); }); ev.on('player:roll', () => this._abort()); ev.on('chapter:leave', () => { this.fronts.length = 0; this.endRudra(); }); if (G.params?.get?.('arena') === '1') for (const id of ['agni', 'varuna', 'vayu', 'rudra']) this.unlock(id, true);
  }
  get busy() { return !!this.active; }
  _warn(k, e) { if (this._warned.has(k)) return; this._warned.add(k); console.warn(`[astra] ${k}: ${e?.message || e}`); }
  _fx(fn, ...a) { try { return this.G.fx?.[fn]?.(...a) || null; } catch (e) { this._warn('fx.' + fn, e); return null; } }
  _play(id, o) { try { return this.G.audio?.play?.(id, o); } catch (e) { this._warn('audio', e); return null; } }
  _light(o) { try { return this.G.world?.light?.({ type: 'point', flicker: 0, glow: 0, priority: 4, ...o }) || null; } catch (e) { this._warn('light', e); return null; } }
  get _flash() { return this.G.settings?.get?.('accessibility.flashLimit') ? 0.3 : 1; }

  // ---- what she knows -----------------------------------------------------------------------------------------------------------------------------------------------------
  unlock(s, quiet) { const id = idOf(s); if (!id) { console.warn('[astra] unknown', s); return false; } if (this.unlocked.has(id)) return false; this.unlocked.add(id); if (id !== 'rudra' && (!this.selected || !quiet)) this.selected = id; if (!quiet) this.G.events.emit('astra:unlock', { id }); return true; }
  save() { return { unlocked: [...this.unlocked], selected: this.selected }; }
  restore(o = {}) { this.unlocked.clear(); this.selected = null; for (const id of o.unlocked || []) this.unlock(id, true); if (o.selected && this.unlocked.has(idOf(o.selected))) this.selected = idOf(o.selected); }
  select(s) { const id = idOf(s); if (!id || id === 'rudra' || !this.unlocked.has(id) || id === this.selected) return; this.selected = id; this.G.events.emit('astra:select', { id }); }
  ready(s) { const id = idOf(s), P = this.G.player; if (!id || !this.unlocked.has(id)) return 'locked'; if (id === 'rudra') return this.rudra ? 'busy' : (P?.ojas ?? 0) >= (P?.maxOjas ?? 100) - 0.01 ? (this.active ? 'busy' : null) : 'ojas'; if (this.cooldowns[id] > 0) return 'cooldown'; if ((P?.tejas ?? 0) < SPELLS[id].cost && !this.rudra) return 'tejas'; return this.active ? 'busy' : null; }

  // ---- invoking ------------------------------------------------------------------------------------------------------------------------------------------------------------
  /** Take the pose; the element answers when the hand opens. Nothing is spent if she is interrupted before that. */
  cast(s = this.selected, o = {}) {
    const id = idOf(s), G = this.G, P = G.player; if (id === 'rudra') return this.startRudra(o); if (!id) return false; const no = o.free ? (this.active ? 'busy' : null) : this.ready(id); if (no) { this._deny(id, no); return false; } const S = SPELLS[id], dir = this._dir(id, o.dir, V3());
    if (!this._pose(id, dir, () => { if (!o.free && !this.rudra) { if (P.spendTejas ? !P.spendTejas(S.cost) : (P.tejas ?? 0) < S.cost) { this._deny(id, 'tejas'); return; } } this.cooldowns[id] = S.cd * (this.rudra ? 0.5 : 1); this._release(id, dir); })) return false; return true;
  }
  _deny(id, reason) { this.stats.denied++; this.G.events.emit('astra:deny', { id, reason }); this._play('astra_deny', { gain: 0.5 }); }
  _pose(id, dir, release) {
    const G = this.G, P = G.player, S = SPELLS[id]; if (!P?.pos || (P.canAct && !P.canAct('cast'))) return false; G.combat?.cancelAttack?.(true); const i = P.animator?.info?.(S.clip), hit = i?.hit ? i.hit[0] : S.pose, speed = clamp(hit / S.pose, 0.7, 1.8), A = { id, t: 0, at: hit / speed + 0.034, go: false, done: false, release, dir, handle: null, end: Math.max(hit / speed + 0.3, (i ? i.cancel ?? i.dur : 0.7) / speed) };
    const handle = P.action?.(S.clip, { kind: 'cast', fade: 0.1, speed, faceDir: Math.atan2(dir.x, dir.z), turnRate: 16, moveScale: 0.12, cancelInto: [], cancel: Math.max(hit + 0.12, i?.cancel ?? S.pose + 0.2), onHit: () => { A.go = true; }, onEnd: () => { if (this.active === A && !A.done && !A.go) this._abort(); else if (this.active === A) this.active = null; } }); if (P.action && !handle) return false; A.handle = handle;
    this.active = A; const at = P.sockets?.handL || (() => _c.copy(P.pos).setY(P.pos.y + 1.3)); A.fx = this._fx('attach', 'mantra_' + id, at, { color: S.light, scale: 0.6 }); if (S.power) A.light = this._light({ pos: P.sockets?.handL || _c.copy(P.pos).setY(P.pos.y + 1.3), color: S.light, intensity: 0.8 + S.power * 0.03, radius: 5, fade: 0.25 }); this._play('mantra_' + id, { pos: P.pos }); G.events.emit('astra:begin', { id }); return true;
  }
  _endPose(A) { A.done = true; A.fx?.stop?.(0.15); A.light?.douse?.(0.2); if (A.light) this.G.combat?.after?.(0.25, () => A.light.remove?.()) ?? A.light.remove?.(); }
  _abort() { const A = this.active; if (!A) return; this.active = null; if (!A.done) { this._endPose(A); if (A.id !== 'rudra') this.cooldowns[A.id] = Math.max(this.cooldowns[A.id], 0.4); } }
  /** Towards the locked or nearest fitting enemy, else where the stick or the camera points. */
  _dir(id, want, out) {
    const G = this.G, P = G.player, C = G.combat; if (want) { out.copy(want); if (out.lengthSq() > 1e-6) return out.normalize(); } C?._aimDir?.(out); if (out.lengthSq() < 1e-6) out.set(Math.sin(P.yaw || 0), 0, Math.cos(P.yaw || 0)); if (!C?.lockTarget && !C?._stick) C?._camDir?.(out);
    const t = C?.lockTarget || ((C?.cfg?.assist ?? 0.4) > 0 ? C?.pickTarget?.({ pos: P.pos, dir: out, maxDist: SPELLS[id].range || 8, cone: 0.6 }) : null); if (t) { out.subVectors(t.pos, P.pos); const l = Math.hypot(out.x, out.z) || 1; out.y = id === 'agni' ? clamp((t.pos.y + (t.height || 1.7) * 0.5 - P.pos.y - 1.25) / l, -0.35, 0.45) * l : 0; } return out.lengthSq() > 1e-6 ? out.normalize() : out.set(0, 0, 1);
  }
  _release(id, dir) {
    const G = this.G, P = G.player, S = SPELLS[id], pos = P.pos.clone(); this.stats.casts++; if (id === 'agni') this._agni(S, pos, dir); else if (id === 'varuna') this._varuna(S, pos, dir); else this._vayu(S, pos, dir); G.events.emit('astra:cast', { id, pos, dir: dir.clone() }); G.input?.rumble?.(0.5, 160, 0.4);
  }
  _base(id, S, x) { const C = this.G.combat; return { source: C.self || 'player', team: 'player', dmg: S.dmg, poise: S.poise, kind: 'astra_' + id, tejas: 0, stop: 0.02, shake: 0.08, crit: false, ...x }; }

  _agni(S, pos, dir) {
    const G = this.G, C = G.combat, o = pos.clone(); o.y += 1.2; o.addScaledVector(dir, 0.35); const F = { id: 'agni', o, dir: dir.clone(), r: 0.6, prev: 0, t: 0, S, hits: new Set(), light: this._light({ pos: o, color: S.light, intensity: S.power, radius: 17 }), hit: this._base('agni', S, { type: 'fire', push: S.push, apply: { burn: S.burn }, heavy: true, from: o.clone() }) };
    F.step = (h) => { F.prev = F.r; F.r = Math.min(S.range, F.r + S.speed * (1 - 0.45 * F.r / S.range) * h); F.hit.shape = { type: 'cone', pos: F.o, dir: F.dir, r: F.r, angle: S.angle, base: 0.35 }; F.hit.once = F.hits; F.hit.dir = null; F.hit.source = C?.self || 'player'; if (C) this.stats.hit += C.strike(F.hit).count; this._kindle(F); if (F.light) { _a.copy(F.o).addScaledVector(F.dir, F.r * 0.62); _a.y += 0.75; F.light.set({ pos: _a }); F.light.intensity = S.power * (F.r < S.range ? 1 - 0.35 * F.r / S.range : Math.max(0, 1 - (F.t - F.end) * 2.4) * 0.65); } this._front(F, S.angle); if (F.r >= S.range) { F.end ??= F.t; return F.t - F.end < 0.42; } return true; };
    this.fronts.push(F); this._fx('burst', 'agneya', { pos: o.clone(), dir: dir.clone(), length: S.range, range: S.range, angle: S.angle, speed: S.speed, dur: 0.75, scale: 1, color: S.light }); this._play('astra_agni', { pos }); G.events.emit('shake', { amp: 0.2, freq: 13, dur: 0.45, dir: dir.clone() }); G.events.emit('flash', { color: [1, 0.55, 0.2], intensity: 0.1 * this._flash, dur: 0.18 });
    const g = G.physics?.ground?.(o.x + dir.x * 2.6, o.z + dir.z * 2.6, pos.y + 0.6); if (g && Math.abs(g.y - pos.y) < 1.2) this._fx('decal', 'scorch', { pos: new THREE.Vector3(o.x + dir.x * 2.6, g.y, o.z + dir.z * 2.6), normal: g.normal?.clone?.() || Y, size: 2.6, dir: dir.clone() });
  }
  /** Fire wakes the lamps it passes. */
  _kindle(F) { const L = this.G.world?.lights?.list; if (!L) return; const cos = Math.cos(F.S.angle / 2 + 0.12); for (const l of L) { if (l.on || l.removed || (l.type !== 'diya' && !l.lightable)) continue; const d = _a.subVectors(l.pos, F.o), r = d.length(); if (r > F.r || r > F.S.range || (r > 0.8 && d.dot(F.dir) / r < cos) || (r > 0.5 && this.G.physics?.blocked?.(F.o, _b.copy(l.pos).setY(l.pos.y + 0.12)))) continue; l.light(0.35); this.G.events.emit('diya:lit', { handle: l, pos: l.pos.clone(), by: 'agni' }); } }

  _varuna(S, pos, dir) {
    const G = this.G, C = G.combat, g = G.physics?.ground?.(pos.x, pos.z, pos.y + 0.5); if (g && Math.abs(g.y - pos.y) < 1.2) pos.y = g.y; if (C?.self) C.setStatus(C.self, 'burn', 0); const light = this._light({ pos: _a.copy(pos).setY(pos.y + 1), color: S.light, intensity: S.power, radius: 15 }), F = { id: 'varuna', o: pos.clone(), dir: dir.clone(), r: 0.5, prev: 0, t: 0, S, light };
    const w = C?.wave({ ...this._base('varuna', S, { type: 'water', push: S.push, knockdown: true, apply: { wet: S.wet }, heavy: true, falloff: false }), pos: pos.clone(), r0: 0.5, r1: S.range, speed: S.speed, h: 1.3 });
    F.step = (h) => { F.prev = F.r; F.r = w ? w.r : Math.min(S.range, F.r + S.speed * h); if (light) light.intensity = S.power * Math.max(0, 1 - F.t / 1.1); if (F.r > F.prev) { this._quench(F); this._front(F, Math.PI * 2); } if (w?.done || F.r >= S.range) { F.end ??= F.t; if (w && !F.counted) { F.counted = true; this.stats.hit += w.hits.size; } return F.t < 1.1; } return true; };
    this.fronts.push(F); this._fx('shockwave', pos.clone(), { radius: S.range, dur: S.range / S.speed, kind: 'water', color: S.light, height: 0.9 }); this._fx('burst', 'varuna', { pos: pos.clone(), dir: dir.clone(), normal: Y.clone(), radius: S.range, speed: S.speed, scale: 1.2 }); this._play('astra_varuna', { pos }); G.events.emit('shake', { amp: 0.24, freq: 9, dur: 0.6 });
  }
  /** Water puts out what may be put out. Holy fires are left alone. */
  _quench(F) { const L = this.G.world?.lights?.list; if (!L) return; for (const l of L) { if (!l.on || !(l.dousable || l.userData?.dousable) || Math.abs(l.pos.y - F.o.y) > 1.6) continue; const r = Math.hypot(l.pos.x - F.o.x, l.pos.z - F.o.z); if (r > F.r || r < F.prev - 0.5) continue; l.douse(0.25); this._fx('burst', 'steam', { pos: l.pos.clone(), normal: Y.clone(), scale: 1 }); this.G.events.emit('light:doused', { handle: l, pos: l.pos.clone() }); } }

  _vayu(S, pos, dir) {
    const G = this.G, C = G.combat, flat = dir.clone().setY(0).normalize(), eye = pos.clone(); eye.y += 1.1; const ph = G.physics, w = ph?.raycast?.(eye, flat, S.ahead + 0.6), ahead = w ? Math.max(0.8, w.distance - 0.6) : S.ahead, focus = pos.clone().addScaledVector(flat, ahead), g = ph?.ground?.(focus.x, focus.z, pos.y + 1); if (g && Math.abs(g.y - pos.y) < 1.5) focus.y = g.y;
    const F = { id: 'vayu', o: pos.clone(), focus, dir: flat, r: S.range, prev: 0, t: 0, S, light: null, hits: new Set(), caught: new Set() }, half = S.angle / 2;
    F.step = (h) => {
      this._turnBack(F, eye);
      if (!F.blown) {
        if (C) for (const d of C.list) { if (d.team !== 'asura' || d._c.gone || !C.alive(d) || d.superArmour && heft(d) > 2) continue; const w2 = heft(d); if (w2 > 6) continue; const dx = d.pos.x - pos.x, dz = d.pos.z - pos.z, l = Math.hypot(dx, dz); if (l > S.range || Math.abs(d.pos.y - pos.y) > 3 || (l > 1 && Math.acos(clamp((dx * flat.x + dz * flat.z) / l, -1, 1)) > half)) continue; if (!F.caught.has(d)) { _b.copy(d.pos).y += 1; if (ph?.blocked?.(eye, _b)) continue; F.caught.add(d); C.setStatus(d, 'stagger', S.pull + 0.25); d.hold?.(S.pull + 0.1); }
          const fx = focus.x - d.pos.x, fz = focus.z - d.pos.z, fl = Math.hypot(fx, fz); if (fl < 0.5) continue; const want = Math.min(15, fl / Math.max(0.08, S.pull - F.t)) / Math.max(1, w2 * 0.8), vx = d.vel?.x || 0, vz = d.vel?.z || 0, q = 1 - Math.exp(-16 * h); C.shove(d, (fx / fl * want - vx) * q, 0, (fz / fl * want - vz) * q); }
        if (F.t >= S.pull) { F.blown = true; if (C) for (const d of F.caught) if (d.vel && C.alive(d)) C.shove(d, -d.vel.x * 0.9, 0, -d.vel.z * 0.9); // the wind stops dead, then lifts
          if (C) this.stats.hit += C.strike(this._base('vayu', S, { type: 'wind', launch: true, lift: S.lift, push: 1.5, heavy: true, stop: 0.05, shape: { type: 'capsule', a: focus.clone().setY(focus.y + 0.4), b: focus.clone().setY(focus.y + 1.8), r: S.blast }, through: true })).count; this._fx('burst', 'vayavya_launch', { pos: focus.clone(), dir: Y.clone(), normal: Y.clone(), radius: S.blast, scale: 1.3 }); this._fx('shockwave', focus.clone(), { radius: S.blast * 1.6, dur: 0.35, kind: 'dust' }); this._play('astra_vayu_launch', { pos: focus }); G.events.emit('shake', { amp: 0.32, freq: 12, dur: 0.4 }); }
      }
      F.prev = F.t; this._front(F, S.angle); return F.t < S.pull + 0.4;
    };
    this.fronts.push(F); this._fx('burst', 'vayavya', { pos: focus.clone(), from: eye.clone(), dir: flat.clone(), radius: S.range, dur: S.pull, scale: 1 }); this._play('astra_vayu', { pos: focus }); G.weather?.gust?.({ pos: focus, dir: flat, strength: 1, dur: 1.2 });
  }
  /** What flies at her while the wind holds flies back. */
  _turnBack(F, eye) { const C = this.G.combat; if (C) for (const p of C.projectiles) if (p.team !== 'player' && !p.deflected && p.pos.distanceTo(eye) < 6.5) { C.deflect(p); this._fx('burst', 'hit_wind', { pos: p.pos.clone(), dir: p.vel.clone().normalize(), scale: 0.7 }); } const E = this.G.enemies; if (E?.deflect) E.deflect(eye, 6.5, F.dir); else for (const p of E?.projectiles || []) if (p?.pos && p.deflect && !p.deflected && p.pos.distanceTo(eye) < 6.5) p.deflect(F.dir); }
  _front(F, angle) { this.G.events.emit('astra:front', { id: F.id, pos: F.focus || F.o, from: F.o, dir: F.dir, r0: F.prev, r1: F.r, angle }); }

  // ---- Rudra ------------------------------------------------------------------------------------------------------------------------------------------------------------------
  startRudra(o = {}) {
    const G = this.G, P = G.player, no = o.free ? (this.rudra || this.active ? 'busy' : null) : this.ready('rudra'); if (no) { this._deny('rudra', no); return false; } const dir = this._dir('rudra', o.dir, V3()).setY(0).normalize();
    return this._pose('rudra', dir, () => { const S = SPELLS.rudra; this.rudra = true; this.rudraT = TUNE.rudra.dur; if (P.ojas !== undefined && !o.free) this._ojas0 = P.ojas; else this._ojas0 = 0; const pos = P.pos.clone(); this.aura = this._fx('attach', 'rudra_aura', P.root || (() => P.pos), { color: S.light, scale: 1 }); this.rlight = this._light({ pos: P.sockets?.handR || pos, color: S.light, intensity: S.power * 0.1, radius: 12, flicker: 0.6 }); this._bolt(pos, 1); this._fx('shockwave', pos, { radius: 6, dur: 0.45, kind: 'lightning', color: S.light }); this._play('rudra_start', { pos });
      G.combat?.wave?.({ source: G.combat.self || 'player', team: 'player', pos: pos.clone(), r0: 0.5, r1: 6, speed: 16, dmg: 12, poise: 60, type: 'lightning', kind: 'chain', push: 5, tejas: 0, stop: 0.03, h: 1.6 }); G.events.emit('shake', { amp: 0.5, freq: 15, dur: 0.6 }); G.events.emit('rudra:start', { dur: TUNE.rudra.dur, pos }); });
  }
  endRudra() { if (!this.rudra) return; this.rudra = false; this.rudraT = 0; this.aura?.stop?.(0.6); this.aura = null; const L = this.rlight; this.rlight = null; if (L) { L.douse?.(0.6); this.G.combat?.after?.(0.7, () => L.remove?.()); } if (this.G.player?.ojas !== undefined && this._ojas0) { this.G.player.ojas = 0; this.G.player._emitStats?.(); } this.G.events.emit('rudra:end', {}); }
  /** A bolt out of the sky onto a point. */
  _bolt(p, k = 0.6) { const a = p.clone(); a.y += 26; a.x += (this.G.rng?.() ?? 0.5) * 6 - 3; a.z += (this.G.rng?.() ?? 0.5) * 6 - 3; this._fx('lightning', a, p.clone(), { width: 0.09 * (0.6 + k), dur: 0.28, branches: 3, sky: true }); this.G.events.emit('flash', { color: [0.7, 0.82, 1], intensity: 0.22 * k * this._flash, dur: 0.12 }); this._play('thunder_near', { pos: p, gain: 0.5 + k * 0.4 }); const L = this._light({ pos: _d.copy(p).setY(p.y + 3), color: [0.62, 0.78, 1], intensity: 60 * k * this._flash, radius: 24 }); if (L) { L.douse?.(0.22); this.G.combat?.after?.(0.3, () => L.remove?.()); } }
  /** combat.js calls this for each blow that lands while the storm is up. */
  _onHit(d, hit) {
    const C = this.G.combat, R = TUNE.rudra; if (!this.rudra || this._gap > 0 || hit.kind === 'chain' || hit.kind === 'discharge' || hit.kind === 'rudra' || d.team === 'prop') return; this._gap = R.gap; this.stats.bolts++; if (hit.heavy || hit.crit || this.stats.bolts % 3 === 1) this._bolt(hit.point, 0.45); else C.arc(_a.copy(this.G.player.pos).setY(this.G.player.pos.y + 1.2).clone(), d);
    if (C.alive(d)) C.hit(d, { source: C.self || 'player', team: 'player', dmg: R.dmg, poise: 10, type: 'lightning', kind: 'rudra', dir: hit.dir, point: hit.point, stop: 0, shake: 0, tejas: 0, crit: false, _arc: false }); this.G.vajra?._chain?.(d, hit.point.clone(), R.dmg + 2, R.chain);
  }

  // ---- buttons and the wheel ------------------------------------------------------------------------------------------------------------------------------------------------
  options() { return TUNE.order.map((id) => ({ id, unlocked: this.unlocked.has(id), ready: this.ready(id) === null, cost: SPELLS[id].cost, cooldown: this.cooldowns[id], cooldownMax: SPELLS[id].cd, selected: id === this.selected })); }
  _radial(on) { this.G.events.emit('astra:radial', { open: on, index: this.index, options: this.options() }); }
  _closeRadial(pick) { if (!this.radialOpen) return; this.radialOpen = false; const id = pick && this.index >= 0 ? TUNE.order[this.index] : null; this.G.time.slow(1, 0); this._radial(false); this.index = -1; if (id && this.unlocked.has(id)) { this.select(id); this.cast(id); } else if (id) this._deny(id, 'locked'); }
  _wheel(real) {
    const G = this.G, I = G.input, L = I.axis('look'), m = I.axis('move'), P = this._point, inv = G.settings?.get?.('controls.invertY') ? -1 : 1; G.time.slow(TUNE.slow, 0.12); if (I.device === 'pad' || I.device === 'touch') { const k = Math.max(real, 1e-3), x = L.x / k / 3, y = L.y / k / 3, useMove = Math.hypot(x, y) < 0.3 && Math.hypot(m.x, m.y) > 0.4; P.x = clamp(useMove ? m.x : x, -1, 1); P.y = clamp(useMove ? -m.y : -y, -1, 1); } else { P.x = clamp(P.x + L.x * 2.6, -1, 1); P.y = clamp(P.y - L.y * inv * 2.6, -1, 1); } try { L.x = L.y = 0; } catch { /* frozen */ } // the camera, which reads the same axis after us, holds still
    const r = Math.hypot(P.x, P.y), n = TUNE.order.length; let i = -1; if (r > TUNE.dead * (I.device === 'pad' ? 2 : 1)) { const a = Math.atan2(P.x, -P.y); i = ((Math.round(a / (Math.PI * 2 / n)) % n) + n) % n; } if (i !== this.index) { this.index = i; this._radial(true); if (i >= 0) { I.rumble?.(0.08, 25, 0.3); this._play('ui_tick', { gain: 0.4 }); } } // first at the top, then clockwise
  }
  _buttons(dt) {
    const G = this.G, I = G.input, P = G.player; if (!I || !P?.pos) return; const can = P.control !== false && P.alive !== false && !G.cine?.playing && !G.paused, real = G.realDt || dt; if (!can || !this.unlocked.size) { this._closeRadial(false); this._held = 0; return; }
    const tapMode = !!G.settings?.get?.('accessibility.holdToTap'); if (this.radialOpen) { this._wheel(real); if (tapMode ? I.pressed('astra') : !I.down('astra')) this._closeRadial(true); return; }
    if (I.pressed('astra')) { this._held = 1e-6; this._point.x = this._point.y = 0; } if (this._held > 0) { if (I.down('astra')) { this._held += real; if (this._held > TUNE.hold && this.selected) { this._held = 0; this.radialOpen = true; this.index = -1; this._radial(true); this._play('astra_wheel', { gain: 0.5 }); } } else { this._held = 0; this._want = { id: this.selected, t: 0.25 }; } }
    TUNE.order.forEach((id, k) => { if (I.pressed('astra' + (k + 1))) { if (this.unlocked.has(id)) { this.select(id); this._want = { id, t: 0.25 }; } } }); if (I.pressed('rudra') && this.unlocked.has('rudra')) this._want = { id: 'rudra', t: 0.25 };
    const W = this._want; if (W) { W.t -= real; const no = this.ready(W.id); if (no && no !== 'busy') { this._want = null; this._deny(W.id, no); } else if (!no && (!P.canAct || P.canAct('cast') || G.combat?.attack?.t > (G.combat.attack?.cancel ?? 9)) && this.cast(W.id)) this._want = null; else if (W.t <= 0) this._want = null; }
  }

  // ---- frame ------------------------------------------------------------------------------------------------------------------------------------------------------------------
  fixedUpdate(h) {
    for (const k in this.cooldowns) if (this.cooldowns[k] > 0 && (this.cooldowns[k] -= h) <= 0) { this.cooldowns[k] = 0; if (this.unlocked.has(k)) this.G.events.emit('astra:ready', { id: k }); }
    const A = this.active; if (A) { A.t += h; if (!A.done && (A.go || A.t >= A.at)) { this._endPose(A); A.release(); } if (A.done && A.t >= A.end && this.active === A) this.active = null; }
    for (let i = this.fronts.length - 1; i >= 0; i--) { const F = this.fronts[i]; F.t += h; let on = false; try { on = F.step(h); } catch (e) { console.error('[astra]', F.id, e); } if (!on) { F.light?.remove?.(); this.fronts.splice(i, 1); } }
    if (this._gap > 0) this._gap -= h; if (this.rudra) { this.rudraT -= h; const P = this.G.player; if (this._ojas0 && P) { P.ojas = Math.max(0, this._ojas0 * this.rudraT / TUNE.rudra.dur); P._emitStats?.(); } if (this.rudraT <= 0) this.endRudra(); }
  }
  update(dt) { this._buttons(dt); }
  debugState() { return { unlocked: [...this.unlocked].join(','), selected: this.selected, active: this.active?.id || null, rudra: +this.rudraT.toFixed(1), cd: Object.fromEntries(Object.entries(this.cooldowns).map(([k, v]) => [k, +v.toFixed(1)])), radial: this.radialOpen, fronts: this.fronts.length, ...this.stats }; }
}
