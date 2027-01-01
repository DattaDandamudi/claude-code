// G.player: Arani under the player's hands. Input -> state machine -> capsule physics -> Animator -> body (src/game/character/).
//
// CONTRACT  pos (feet, Vector3) vel yaw state hp maxHp tejas maxTejas ojas maxOjas control sockets{handR,handL,back,hip} root animator lockTarget invulnerable alive
//   setControl(on)   teleport(pos, yaw)   canAct(kind='attack') -> bool   takeHit(hit) -> {killed, blocked, parried, evaded}   heal(n) addTejas(n) addOjas(n) spendTejas(n)->bool   revive(pos, yaw)
//   action(clip, opts) -> Animator handle | null (null: the state machine refuses; test canAct first if you hold a buffered press)
//      opts: kind 'attack'|'cast'|'parry'|'interact'|'guard'|'throw'... (guessed from the clip name)   layer 'base' (default) | 'upper' (legs stay free, state does not change) | 'full'
//            fade speed loop hold from   rootMotion (true: use the clip's root track)   lunge: metres forward, spread over lungeT [t0,t1] (default: start .. first hit)
//            faceDir Vector3 | yaw number   turnRate rad/s (14)   moveScale 0..1 how much the stick still moves her (0, or 1 on 'upper')   gravity (true)
//            cancelInto [kinds] allowed before the clip's cancel time ('dodge' is always allowed outside the hit window unless noDodge)   cancel seconds, overrides the clip's
//            onHit(i) at each hit0, onHitEnd(i) at hit1, onCancel() when the cancel window opens, onEnd(finished)   force (ignore refusal)
//   lunge(dirOrYaw, metres, seconds)   push(Vector3 velocity)   faceTo(yaw | pos | null, rate)   moveTo(pos, {speed, radius, yaw}) -> Promise<bool>  (walks there by itself, for story and cutscenes)
//   view: interpolated {pos, yaw} of what is on screen (cameras and FX follow this, not pos)   socket(name) -> Object3D   aiming guarding sprinting onGround speed surface exertion 0..1
//   drivers {attack, guard, aim}: who reads those buttons. attack is ours only while there is no G.combat; combat.js may set any of them to false and drive action()/setGuard()/setAim() itself.
//   setGuard(on) setAim(on)   parry: a guard raised less than parryWindow seconds ago turns a frontal hit into {parried:true}
//   expression(name, k, sec) 'smile'|'frown'|'effort'|'pain'|'calm'   lookAt(pos | Object3D | null)   speak(level 0..1) jaw
// EMITS player:spawn player:step {foot,surface,pos,speed,wet} player:jump player:land {speed,heavy} player:dodge {dir,perfect} player:roll player:attack player:hurt {dmg,hp,dir,heavy,react} (react 'none': a tick of heat or wind that breaks nothing off) player:die player:heal player:parry {source}
//   player:guard {on} player:block {dmg} player:state {state,prev} player:rescue {from,to} player:lock {target} player:sprint {on} stats {...} shake
// HEARS cine:start cine:end game:state settings:changed. Everything runs on game time.
import * as THREE from 'three';
import { Animator } from './anim.js';
import Body from './character/body.js';

/** All feel numbers in one place. Metres, seconds, radians. */
export const TUNE = {
  radius: 0.32, height: 1.68, gravity: 21, fallGravity: 1.4, maxFall: 42,
  walk: 1.6, run: 4.7, sprint: 7.0, aim: 1.9, guard: 1.9, strafe: 3.6, // m/s
  accel: 34, brake: 30, sprintAccel: 9, turnAccel: 46, airAccel: 9, airBrake: 2, // m/s^2. accel gives run speed in 0.14 s, 60 % of it within 0.08 s
  faceSlow: 16, faceRun: 11, faceSprint: 6.5, // 1/s, how eagerly the body turns to the travel direction
  slopeUp: 0.42, slopeDown: 0.1,
  jump: 1.12, jumpCut: 0.5, coyote: 0.12, buffer: 0.17,
  dodge: { dist: 3.4, time: 0.42, iframes: [0.02, 0.24], cancel: 0.3, back: 2.7 }, roll: { dist: 4.7, time: 0.68, iframes: [0.02, 0.42], cancel: 0.52 }, chainRest: 0.22, // chainRest: pause after the second dodge in a row
  parry: 0.16, guardArc: 1.15, parryArc: 1.45, guardTaken: 0.2, guardRaise: 0.06,
  landHard: 9.5, landHeavy: 14.5, fallHurt: 17.5, fallScale: 5.5, // m/s on landing
  hurtTime: 0.34, heavyTime: 0.75, downTime: 0.95, grace: 0.55, dyingGrace: 1.2,
  hp: 100, tejas: 100, ojas: 100, rescueCost: 12,
};
export const DIFF = { katha: { taken: 0.5, regen: 5, regenTo: 0.6, tejas: 1.5, parry: 1.6 }, kshatriya: { taken: 1, regen: 2, regenTo: 0.35, tejas: 1, parry: 1 }, tapas: { taken: 1.5, regen: 0, regenTo: 0, tejas: 0.85, parry: 0.85 } };
const GAIT = { idle: 'Idle_Loop', walk: 'Walk_Loop', run: 'Run_Fwd', sprint: 'Sprint_Loop', back: 'Walk_Back', strafeL: 'Strafe_L', strafeR: 'Strafe_R' };
const FREE = new Set(['locomotion', 'sprint', 'land', 'aim', 'guard']), AIR = new Set(['jump', 'fall']), DOWN = new Set(['hurt', 'knockdown', 'dead', 'cinematic']);
const kindOf = (c) => (/^(Atk|Sword|Punch)/.test(c) ? 'attack' : /^(Cast|Spell|Rudra)/.test(c) ? 'cast' : /^Parry/.test(c) ? 'parry' : /^Guard/.test(c) ? 'guard' : /^(Throw|Recall)/.test(c) ? 'throw' : /^(Kneel|Offer|Interact|PickUp|Climb)/.test(c) ? 'interact' : 'act');
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)), clamp = (x, a, b) => (x < a ? a : x > b ? b : x), UP = new THREE.Vector3(0, 1, 0);
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _root = { x: 0, y: 0, z: 0, yaw: 0 }, _loco = { strafeAngle: 0, turn: 0 }, _g = { y: 0, normal: new THREE.Vector3(), surface: '', id: null };

export default class Player {
  static id = 'player';
  constructor(G) {
    this.G = G; this.id = 'player'; this.team = 'player'; this.root = new THREE.Group(); this.root.name = 'player';
    this.body = { pos: new THREE.Vector3(0, 0, 34), vel: new THREE.Vector3(), radius: TUNE.radius, height: TUNE.height, onGround: true, normal: new THREE.Vector3(0, 1, 0), surface: 'dust', stepOffset: 0 }; this.pos = this.body.pos; this.vel = this.body.vel; this.radius = TUNE.radius; this.height = TUNE.height; this.poise = 30;
    this.yaw = Math.PI; this.state = 'locomotion'; this.prev = 'locomotion'; this.t = 0; this.hp = this.maxHp = TUNE.hp; this.tejas = 0; this.maxTejas = TUNE.tejas; this.ojas = 0; this.maxOjas = TUNE.ojas; this.alive = true; this.control = true; this.lockTarget = null; this.god = false;
    this.drivers = { attack: true, guard: true, aim: true }; this.threats = []; this.guardAt = null; this.aiming = this.guarding = this.sprinting = false; this.guardT = 0; this._wantGuard = this._wantAim = false; this.act = null; this.upper = null; this.grace = 0; this.exertion = 0; this.stun = 0; this.speed = 0;
    this.wish = new THREE.Vector3(); this.wishLen = 0; this.goal = null; this.face = null; this.faceRate = 14; this.dash = { dir: new THREE.Vector3(), t: 0, T: 1, d: 0, kind: 'dodge', n: 0, rest: 0, face: 0 }; this.lg = { x: 0, z: 0, t: 0, T: 0, d: 0 }; this.air = 0; this.coyote = 0; this.fallTop = 0; this.combo = 0; this.comboT = 0;
    this.view = { pos: new THREE.Vector3().copy(this.pos), yaw: this.yaw }; this._p0 = this.pos.clone(); this._y0 = this.yaw; this._s0 = 0; this._acc = 0; this._stepped = 0; this.safe = [this.pos.clone()]; this._safeT = 0; this._stats = ''; this.stepsN = 0; this.sinceHurt = 99; this.offs = [];
  }
  get invulnerable() { return this.god || this.grace > 0 || !this.alive || this.state === 'cinematic' || this._iframe(); }
  set invulnerable(v) { this.god = !!v; }
  get onGround() { return this.body.onGround; }
  get surface() { return this.body.surface; }
  get sockets() { return this.bodyView?.sockets || {}; }
  socket(n) { return this.sockets[n] || this.root; }
  _iframe() { const d = this.dash; if (this.state !== 'dodge' && this.state !== 'roll') return false; const f = TUNE[d.kind].iframes; return d.t >= f[0] && d.t < f[1]; }
  _set(k, d) { const v = this.G.settings?.get(k); return v === undefined ? d : v; }
  _cfg() { const s = this.cfg = {}; s.diff = DIFF[this._set('gameplay.difficulty', 'kshatriya')] || DIFF.kshatriya; s.taken = s.diff.taken * this._set('accessibility.damageTaken', 1); s.parry = TUNE.parry * s.diff.parry * this._set('accessibility.parryWindow', 1); }

  async init() {
    const G = this.G; this._cfg(); G.scene.add(this.root); this.bodyView = new Body(G, this); await this.bodyView.load(); this.animator = this.bodyView.animator; this._wire();
    const on = (e, f) => this.offs.push(G.events.on(e, f)); on('settings:changed', () => this._cfg());
    on('enemy:telegraph', (e) => { if (!e.e?.pos) return; if (this.threats.length > 11) this.threats.shift(); this.threats.push({ src: e.e, at: (this.time || 0) + (e.time || 0.5) }); }); on('player:teleport', () => { this.threats.length = 0; });
    on('cine:start', () => { this._cineControl = this.control; this._to('cinematic'); this.control = false; }); on('cine:end', () => { if (this.state === 'cinematic') this._to('locomotion'); if (this.alive) this.control = true; }); on('game:state', (e) => { if (e.state === 'menu' && this.alive) this.vel.set(0, 0, 0); });
  }
  _wire() {
    const an = this.animator; an.on('step', (c, d) => this._step(d.foot)); an.on('hit0', (c, d) => this._mark('onHit', c, d.i)); an.on('hit1', (c, d) => this._mark('onHitEnd', c, d.i)); an.on('cancel', (c) => this._mark('onCancel', c)); an.on('sound', (c, d) => { if (d.id) this.G.audio?.play?.(d.id, { pos: this.pos }); });
    an.warm(Object.values(GAIT)); an.locomotion(GAIT, 0, _loco);
  }
  _mark(fn, clip, i) { for (const a of [this.act, this.upper]) if (a && a.handle.name === clip && !a.handle.done) { if (fn === 'onHit') a.hot = true; if (fn === 'onHitEnd') a.hot = false; try { a.o[fn]?.(i); } catch (e) { console.error('[player]', fn, e); } } }
  start() {
    const G = this.G; if (G.combat) this.drivers.attack = false; G.combat?.register?.(this); const s = G.world?.spawnPoint?.(G.chapter || 1) || G.layout?.SPAWNS?.[1]; if (s) this.teleport(s.pos.isVector3 ? s.pos : _a.fromArray(s.pos), s.yaw); G.events.emit('player:spawn', { pos: this.pos }); this._emitStats();
  }
  onChapter(id, prev) { if (prev && Math.abs(id - prev) === 1 && (!this.G.harness || this.G.quest?.active)) return; const s = this.G.world?.spawnPoint?.(id); if (s) this.teleport(s.pos, s.yaw); }

  // ------------------------------------------------------------------------------------------------ public verbs
  setControl(on) { this.control = !!on; if (!on) { this.wish.set(0, 0, 0); this.wishLen = 0; this.setGuard(false); this.setAim(false); if (this.sprinting) this._sprint(false); } }
  teleport(p, yaw) {
    const b = this.body; if (p) b.pos.set(p.x ?? p[0], p.y ?? p[1], p.z ?? p[2]); if (yaw !== undefined && yaw !== null) this.yaw = yaw; b.vel.set(0, 0, 0); b.onGround = true; b.stepOffset = 0; b._last?.copy(b.pos); b.airTime = 0; const g = this.G.physics?.ground?.(b.pos.x, b.pos.z, b.pos.y + 0.5, _g); if (g && Math.abs(g.y - b.pos.y) < 1.2) b.pos.y = g.y;
    this._p0.copy(b.pos); this._y0 = this.yaw; this._s0 = 0; this.view.pos.copy(b.pos); this.view.yaw = this.yaw; this.air = 0; this.coyote = 0; this.fallTop = b.pos.y; this.lg.T = 0; this.goal?.done(false); this.safe.length = 0; this.safe.push(b.pos.clone()); if (AIR.has(this.state) || this.state === 'dodge' || this.state === 'roll') this._to('locomotion'); this.root.position.copy(b.pos); this.root.rotation.y = this.yaw; this.root.updateMatrixWorld(true); this.bodyView?.reset(); this.G.events.emit('player:teleport', { pos: b.pos, yaw: this.yaw });
  }
  /** May a new action of this kind start now? */
  canAct(kind = 'attack') {
    if (!this.alive || !this.control || this.stun > 0) return false; const s = this.state; if (s === 'dead' || s === 'cinematic' || s === 'knockdown') return false; if (s === 'hurt') return this.t > TUNE.hurtTime * 0.7 && kind !== 'interact';
    if (s === 'dodge' || s === 'roll') return this.dash.t >= TUNE[this.dash.kind].cancel || (kind === 'attack' && this.dash.t >= TUNE[this.dash.kind].cancel - 0.06); if (AIR.has(s)) return kind === 'attack' || kind === 'throw' || kind === 'cast';
    const a = this.act; if (a && !a.handle.done) { if (a.o.cancelInto?.includes(kind)) return true; return a.handle.time >= a.cancel; } return true;
  }
  action(clip, o = {}) {
    const kind = o.kind || kindOf(clip), up = o.layer === 'upper'; if (!o.force && !this.canAct(kind)) return null; const an = this.animator, handle = an.play(clip, { fade: o.fade ?? (up ? 0.12 : 0.09), loop: o.loop, speed: o.speed ?? 1, layer: o.layer || 'base', from: o.from || 0, hold: o.hold, rootMotion: o.rootMotion, onEnd: (ok) => this._actEnd(rec, ok) }); if (!handle) return null;
    const c = handle.clip, rec = { kind, o, handle, hot: false, cancel: o.cancel ?? c.cancel, turn: o.turnRate ?? 14, move: o.moveScale ?? (up ? 1 : 0), clip }; if (o.faceDir !== undefined && o.faceDir !== null) this.faceTo(o.faceDir, rec.turn);
    if (up) this.upper = rec; else { this.act = rec; this._to(kind === 'act' ? 'attack' : kind === 'throw' ? 'attack' : kind); this.dash.T = 0; } if (o.lunge) { const t = o.lungeT || [0, c.hits[0]?.[0] || 0.18]; this.lunge(this.face !== null ? this.face : this.yaw, o.lunge, Math.max(0.05, t[1] - t[0]), t[0]); } return handle;
  }
  _actEnd(rec, ok) { try { rec.o.onEnd?.(ok); } catch (e) { console.error('[player] onEnd', e); } if (this.upper === rec) this.upper = null; if (this.act === rec) { this.act = null; this.face = null; if (!DOWN.has(this.state) && !FREE.has(this.state) && !AIR.has(this.state) && this.state !== 'dodge' && this.state !== 'roll') this._to(this.body.onGround ? 'locomotion' : 'fall'); } }
  cancel(fade = 0.12) { this.act?.handle.stop(fade); this.upper?.handle.stop(fade); }
  lunge(d, metres, sec = 0.18, delay = 0) { const y = typeof d === 'number' ? d : Math.atan2(d.x, d.z), l = this.lg; l.x = Math.sin(y); l.z = Math.cos(y); l.t = -delay; l.T = sec; l.d = metres; }
  push(v) { this.vel.x += v.x; this.vel.z += v.z; if (v.y > 0) { this.vel.y = Math.max(this.vel.y, v.y); this.body.onGround = false; if (!DOWN.has(this.state)) this._to('fall'); } }
  faceTo(d, rate = 14) { this.face = d === null || d === undefined ? null : typeof d === 'number' ? d : d.isVector3 && d.lengthSq() < 1.6 ? Math.atan2(d.x, d.z) : Math.atan2(d.x - this.pos.x, d.z - this.pos.z); this.faceRate = rate; }
  /** Walk to a point without the player's hands. Resolves true on arrival, false when interrupted or stuck. */
  moveTo(p, { speed = TUNE.walk, radius = 0.25, yaw = null, timeout = 20 } = {}) { this.goal?.done(false); return new Promise((ok) => { const g = { pos: p.isVector3 ? p.clone() : new THREE.Vector3(...p), speed, radius, yaw, left: timeout, done: (r) => { if (this.goal === g) this.goal = null; ok(r); } }; this.goal = g; }); }
  setGuard(on) { on = !!on; if (on === this._wantGuard) return; this._wantGuard = on; } setAim(on) { this._wantAim = !!on; }
  heal(n) { if (!this.alive || !(n > 0)) return; const h = this.hp; this.hp = Math.min(this.maxHp, this.hp + n); if (this.hp > h) { this.G.events.emit('player:heal', { amount: this.hp - h }); this._emitStats(); } }
  addTejas(n) { this.tejas = clamp(this.tejas + (n > 0 ? n * this.cfg.diff.tejas : n), 0, this.maxTejas); this._emitStats(); } addOjas(n) { this.ojas = clamp(this.ojas + n, 0, this.maxOjas); this._emitStats(); }
  spendTejas(n) { if (this.tejas + 1e-6 < n) return false; this.tejas -= n; this._emitStats(); return true; }
  revive(pos, yaw) { this.alive = true; this.hp = this.maxHp; this.grace = 1; this.stun = 0; this.act = this.upper = null; this.animator.stop(null, 0); this.state = 'locomotion'; this._to('locomotion'); this.control = true; if (pos) this.teleport(pos, yaw); this.bodyView.face?.set('calm'); this._emitStats(); this.G.events.emit('player:spawn', { pos: this.pos }); }
  expression(n, k = 1, sec = 0) { this.bodyView?.face?.set(n, k, sec); } speak(k) { this.bodyView?.face?.talk(k); } lookAt(t) { if (this.bodyView) this.bodyView.lookTarget = t || null; }
  _emitStats() { const k = `${Math.ceil(this.hp)}|${this.maxHp}|${Math.round(this.tejas * 4)}|${Math.round(this.ojas * 4)}`; if (k === this._stats) return; this._stats = k; this.G.events.emit('stats', { hp: this.hp, maxHp: this.maxHp, tejas: this.tejas, maxTejas: this.maxTejas, ojas: this.ojas, maxOjas: this.maxOjas }); }

  // ------------------------------------------------------------------------------------------------ being hit
  takeHit(hit = {}) {
    const G = this.G, r = { killed: false, blocked: false, parried: false, evaded: false }; if (!this.alive) return r; const src = hit.source, dir = _a.set(0, 0, 0); if (hit.dir) dir.set(hit.dir.x, 0, hit.dir.z); if (dir.lengthSq() < 1e-6 && src?.pos) dir.set(this.pos.x - src.pos.x, 0, this.pos.z - src.pos.z); if (dir.lengthSq() < 1e-6) dir.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw)); dir.normalize();
    if (this._iframe()) { r.evaded = true; if (!this.dash.saved && !hit.tick) { /* hot ground and a stream of fire hurt all the time: there is no moment to be quick in */ this.dash.saved = true; G.events.emit('player:dodge', { dir: this.dash.dir, perfect: true, source: src }); } return r; } if (this.invulnerable) { r.evaded = true; return r; }
    const from = Math.atan2(-dir.x, -dir.z), off = Math.abs(wrap(from - this.yaw)), front = off < (this.guardT <= this.cfg.parry ? TUNE.parryArc : TUNE.guardArc); let dmg = (hit.dmg || 0) * this.cfg.taken;
    if (this.guarding && front && !hit.unblockable) {
      if (this.guardT <= this.cfg.parry && !hit.unparryable) { r.parried = true; this.guardUsed = true; this.action('Parry', { force: true, kind: 'parry', faceDir: from, cancel: 0.22 }); G.events.emit('player:parry', { source: src, pos: hit.point || this.pos }); return r; }
      r.blocked = true; dmg *= TUNE.guardTaken; this.vel.x += dir.x * 3; this.vel.z += dir.z * 3; this.animator.play('Guard_Hit', { layer: 'add', weight: 0.8, fade: 0.04 }); G.events.emit('player:block', { dmg, source: src, dir: dir.clone(), point: hit.point }); G.events.emit('shake', { amp: clamp(0.12 + (hit.poise || 12) * 0.005, 0.14, 0.42), freq: 22, dur: 0.2, dir: dir.clone() }); if (dmg < 0.5) return r;
    }
    this.hp = Math.max(0, this.hp - dmg); this.sinceHurt = 0; const p = hit.poise ?? hit.dmg ?? 10, react = hit.react || (r.blocked ? 'none' : hit.launch || hit.knockdown || p >= 70 ? 'knockdown' : p >= 32 ? 'heavy' : 'light'), local = wrap(from - this.yaw); this._emitStats(); if (r.blocked) G.input?.rumble?.(0.35, 90, 0.7); /* what comes through the guard is not a wound: player:block has told it */ else { G.events.emit('player:hurt', { dmg, hp: this.hp, dir: dir.clone(), heavy: react !== 'light' && react !== 'none', react, source: src, type: hit.type, kind: hit.kind }); this.bodyView.face?.set('pain', 1, 0.5); G.input?.rumble?.(clamp(0.25 + dmg / 45, 0.25, 1), react === 'none' ? 70 : react === 'light' ? 150 : 260); }
    if (this.hp <= 0) { r.killed = true; this._die(dir); return r; } const up = this.act?.o.armour && react === 'light'; if (react === 'none' || up) { this.animator.flinch(-Math.sin(local), -Math.cos(local), 0.5); return r; } G.events.emit('shake', { amp: react === 'light' ? 0.28 : 0.55, freq: 20, dur: react === 'light' ? 0.22 : 0.4, dir: dir.clone() });
    const kb = hit.push ?? (react === 'light' ? 2.6 : react === 'heavy' ? 6 : 5.4); this.vel.x = dir.x * kb; this.vel.z = dir.z * kb; this.cancel(0.05); this.upper = this.act = null; this.lg.T = 0; this.setAim(false); this.animator.flinch(-Math.sin(local), -Math.cos(local), react === 'light' ? 0.8 : 1.2);
    if (react === 'knockdown') { this.vel.y = Math.max(this.vel.y, hit.launch === true || !hit.launch ? 3.6 : hit.launch); this.body.onGround = false; this.yaw = from; this._to('knockdown'); this.stun = 0; this.animator.play('Knockdown', { fade: 0.08, hold: true, layer: 'full' }); } else { this.stun = 0; this.hurtFor = react === 'light' ? TUNE.hurtTime : TUNE.heavyTime; this._to('hurt'); this.t = 0; this.animator.play(react === 'heavy' ? 'Hurt_Heavy' : Math.abs(local) < 1.8 ? 'Hurt_F' : 'Hurt_B', { fade: 0.05 }); }
    return r;
  }
  hurt(dmg, o) { return this.takeHit({ dmg, ...o }); }
  _die(dir) { this.alive = false; this.stun = 0; this.cancel(0.05); this.vel.x = dir.x * 3; this.vel.z = dir.z * 3; this._to('dead'); this.setGuard(false); this.setAim(false); this.animator.play('Death_F', { fade: 0.1, hold: true, layer: 'full' }); this.bodyView.face?.set('dead'); this.G.events.emit('player:die', { pos: this.pos }); }

  // ------------------------------------------------------------------------------------------------ state machine
  _to(s) { if (s === this.state) return; const p = this.prev = this.state; this.state = s; this.t = 0; if (s !== 'sprint' && this.sprinting) this._sprint(false); if ((s === 'dodge' || s === 'roll' || s === 'hurt' || s === 'jump') && this.act) { const a = this.act; this.act = null; a.handle.stop(0.08); } this.G.events.emit('player:state', { state: s, prev: p }); }
  _sprint(on) { if (on === this.sprinting) return; this.sprinting = on; this.G.events.emit('player:sprint', { on }); }
  _read(h) { // stick -> wish direction in the world
    const I = this.G.input, m = this.control ? I?.axis?.('move') : null; let x = m?.x || 0, y = m?.y || 0; const g = this.goal;
    if (g) { g.left -= h; const dx = g.pos.x - this.pos.x, dz = g.pos.z - this.pos.z, d = Math.hypot(dx, dz); if (d < g.radius) { if (g.yaw !== null && Math.abs(wrap(g.yaw - this.yaw)) > 0.05) { this.wish.set(0, 0, 0); this.wishLen = 0; this.faceTo(g.yaw, 8); return; } this.face = null; g.done(true); this.wishLen = 0; this.wish.set(0, 0, 0); return; } if (g.left <= 0) { g.done(false); return; } this.wish.set(dx / d, 0, dz / d); this.wishLen = Math.min(1, 0.35 + d); return; }
    const l = Math.hypot(x, y); if (l < 0.05) { this.wish.set(0, 0, 0); this.wishLen = 0; return; } const yaw = this.G.cam?.moveYaw ?? this.G.cam?.yaw ?? camYaw(this.G.camera), s = Math.sin(yaw), c = Math.cos(yaw); this.wish.set((s * y - c * x) / l, 0, (c * y + s * x) / l); this.wishLen = Math.min(1, l);
  }
  _strafing() { return this.aiming || this.guarding || (!!this.lockTarget && !this.sprinting && this.state !== 'sprint'); }
  /** Whom a raised guard faces: the one whose blow is due next, else the nearest foe in front of the view. */
  _threat() {
    const P = this.pos, T = this.time, Q = this.threats; let best = null, soon = 9; for (let i = Q.length - 1; i >= 0; i--) { const q = Q[i], s = q.src; if (T > q.at + 0.7 || !s.pos || s.alive === false) { Q.splice(i, 1); continue; } const d = Math.hypot(s.pos.x - P.x, s.pos.z - P.z); if (d > (s.boss ? 34 : 10) || d < 0.05 || T > q.at + 0.35) continue; if (q.at - T < soon) { soon = q.at - T; best = s; } } if (best) return best;
    const L = this.G.combat?.list; if (!L) return null; const cy = this.G.cam?.yaw ?? this.yaw; let near = 7; for (const d of L) { if (d.team !== 'asura' || d.alive === false || !d.pos || d._c?.gone || d.weak) continue; const x = d.pos.x - P.x, z = d.pos.z - P.z, l = Math.hypot(x, z) - (d.radius || 0.4); if (l > near || Math.abs(d.pos.y - P.y) > 3 || Math.abs(wrap(Math.atan2(x, z) - cy)) > 1.9) continue; near = l; best = d; } return best;
  }
  _lookYaw() { const L = this.lockTarget || (this.guarding ? this.guardAt : null); if (L?.pos && !this.aiming) return Math.atan2(L.pos.x - this.pos.x, L.pos.z - this.pos.z); return this.aiming ? this.G.cam?.aimYaw ?? this.G.cam?.yaw ?? this.yaw : this.guarding && this.wishLen < 0.1 ? this.yaw : this.G.cam?.yaw ?? this.yaw; }
  _startDash(kind) {
    const D = this.dash, T = TUNE[kind], still = this.wishLen < 0.2, st = this._strafing(); D.kind = kind; D.t = 0; D.T = T.time; D.saved = false; D.n = this.time - (D.at ?? -9) < 0.75 ? D.n + 1 : 1; D.at = this.time; if (still && kind === 'dodge') D.dir.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw)); else if (still) D.dir.set(Math.sin(this.yaw), 0, Math.cos(this.yaw)); else D.dir.copy(this.wish); D.d = still && kind === 'dodge' ? T.back : T.dist;
    this.cancel(0.06); this.act = this.upper = null; this.lg.T = 0; this._to(kind); this.t = 0; this.stun = 0; const dirYaw = Math.atan2(D.dir.x, D.dir.z), rel = wrap(dirYaw - this.yaw); let clip = 'Dodge_F';
    if (kind === 'roll') { clip = 'Roll'; D.face = dirYaw; } else if (still) { clip = 'Dodge_B'; D.face = this.yaw; } else if (st) { D.face = this._lookYaw(); const q = wrap(dirYaw - D.face); clip = Math.abs(q) < 0.8 ? 'Dodge_F' : Math.abs(q) > 2.35 ? 'Dodge_B' : q > 0 ? 'Dodge_L' : 'Dodge_R'; } else D.face = dirYaw;
    if (!this.animator.has(clip) && clip !== 'Roll') { D.face = still ? this.yaw : dirYaw; if (still) D.face = this.yaw; } // the stand-in is a forward roll: face where it goes
    const i = this.animator.info(clip), len = kind === 'roll' ? T.time * 1.25 : T.time * 1.12; this.animator.play(clip, { fade: 0.06, layer: 'full', speed: i ? i.dur / len : 1 }); this.exertion = Math.min(1, this.exertion + 0.12); this.G.events.emit(kind === 'roll' ? 'player:roll' : 'player:dodge', { dir: D.dir, rel }); this.G.input?.rumble?.(0.15, 60);
  }
  _canDodge() { if (!this.alive || !this.control) return false; const s = this.state, a = this.act, D = this.dash; if (this.time < D.rest) return false; if (s === 'dead' || s === 'cinematic' || AIR.has(s)) return false; if (s === 'knockdown') return this.body.onGround && this.t > TUNE.downTime * 0.55; if (s === 'hurt') return this.t > this.hurtFor * 0.55; if (s === 'dodge' || s === 'roll') return D.t >= TUNE[D.kind].cancel; if (a && !a.handle.done) return !a.o.noDodge && (!a.hot || a.handle.time >= a.cancel); return true; }

  fixedUpdate(h) {
    const G = this.G, I = G.input, b = this.body, v = this.vel, an = this.animator; if (!an) return; this.time = (this.time || 0) + h; this.t += h; this._p0.copy(this.pos); this._y0 = this.yaw; this._s0 = b.stepOffset || 0; this._stepped++;
    this.grace = Math.max(0, this.grace - h); this.stun = Math.max(0, this.stun - h); this.sinceHurt += h; this.comboT -= h; this._read(h); const ctl = this.control && this.alive;
    // --- held modes
    if (ctl) { if (this.drivers.guard) this._wantGuard = !!I?.down?.('guard'); if (this.drivers.aim) this._wantAim = !!I?.down?.('aim') && (G.vajra ? G.vajra.canAim?.() ?? G.vajra.form !== 'none' : true); }
    if (!this._wantGuard) this.guardUsed = false; /* one press, one parry: holding on through it gives a plain guard */ const free = FREE.has(this.state), dashing = this.state === 'dodge' || this.state === 'roll'; if (this._wantGuard && ctl && free && b.onGround && this.upper?.o.yields) { const u = this.upper; this.upper = null; u.handle.stop(0.06); } const g = this._wantGuard && ctl && free && b.onGround && !this.upper; if (g) this.guardAt = this.lockTarget || this._threat() || (this.guarding && this.guardAt?.alive ? this.guardAt : null); else this.guardAt = null; if (g !== this.guarding) { this.guarding = g; this.guardT = this.guardUsed ? 99 : 0; if (g) this.gh = an.play('Guard_Loop', { layer: 'upper', loop: true, fade: 0.08 }); else { this.gh?.stop(0.16); this.gh = null; } G.events.emit('player:guard', { on: g }); } else if (g) this.guardT += h;
    this.aiming = this._wantAim && ctl && !this.guarding && !dashing && !DOWN.has(this.state) && !(this.act && !this.act.handle.done);
    // --- presses, most urgent first
    if (ctl && I) {
      if (I.peek('roll', 170) && dashing && this.dash.kind === 'dodge' && this.dash.t > 0.1) { I.consume('roll'); I.consume('dodge'); this._read(h); this._startDash('roll'); }
      else if (I.peek('dodge', 190) && !(dashing && this.dash.kind === 'dodge' && I.peek('roll', 170)) && this._canDodge()) { I.consume('dodge'); if (this.dash.n >= 2 && this.time - (this.dash.at ?? -9) < 0.75) this.dash.rest = this.time + TUNE.roll.time + TUNE.chainRest; this._startDash('dodge'); }
      else if (I.peek('jump', TUNE.buffer * 1000) && this.coyote > 0 && (free || (dashing && this.dash.t > TUNE[this.dash.kind].cancel) || (this.act && this.canAct('jump')))) { I.consume('jump'); this._jump(); }
      if (this.drivers.attack) this._simpleCombo(I);
    }
    this._move(h); this._after(h); this._anim(h);
    if (this.pos.y < -58 || (this.air > 5.5) || !(this.pos.y > -1e5)) this._rescue();
  }
  _jump() { this.coyote = 0; const b = this.body; this.vel.y = Math.sqrt(2 * TUNE.gravity * TUNE.jump); b.onGround = false; this.guarding && this.setGuard(false); this._to('jump'); this.cut = false; this.fallTop = this.pos.y; this.animator.play('Jump_Start', { fade: 0.05, speed: 1.6, from: 0.22, layer: 'base', hold: true }); this.exertion = Math.min(1, this.exertion + 0.08); this.G.events.emit('player:jump', { pos: this.pos, speed: this.speed }); }
  /** Built-in light combo, only while there is no combat system. */
  _simpleCombo(I) { if (I.peek('light', 60) && this.act?.o.kind === 'attack') this.queued = this.time; if (this.aiming || !(I.peek('light', 220) || this.time - (this.queued ?? -9) < 0.45) || !this.canAct('attack')) return; I.consume('light'); this.queued = -9; this.combo = this.comboT > 0 ? (this.combo % 3) + 1 : 1; const n = this.combo; this.action(this.sprinting ? 'Atk_Sprint' : `Atk_L${n}`, { lunge: 0.8, moveScale: 0, faceDir: this.wishLen > 0.2 ? Math.atan2(this.wish.x, this.wish.z) : null }); this.comboT = 1.1; this.G.events.emit('player:attack', { name: `L${n}`, stage: n }); }

  /** Desired velocity from the state, then the capsule. */
  _move(h) {
    const b = this.body, v = this.vel, T = TUNE, s = this.state, W = this.wish, len = this.wishLen, ground = b.onGround, a = this.act; let tx = 0, tz = 0, acc = T.accel, brake = T.brake; const strafe = this._strafing();
    if (s === 'dodge' || s === 'roll') {
      const D = this.dash; D.t += h; const u = Math.min(1, D.t / D.T), e = 1.15, k = (D.d / D.T) * (1 + e) * Math.pow(1 - Math.min(1, (D.t - h * 0.5) / D.T), e); const keep = len > 0.2 && !strafe ? T.run * 0.75 * smooth(u) : 0, sp = Math.max(k, keep); v.x = D.dir.x * sp; v.z = D.dir.z * sp; this.yaw = turn(this.yaw, D.face, 26, h); if (D.t >= D.T) { this._to(ground ? 'locomotion' : 'fall'); }
    } else if (FREE.has(s) || AIR.has(s) || (a && a.move > 0)) {
      let sp = 0; const I = this.G.input; const wantSprint = this.control && len > 0.5 && !strafe && !!I?.down?.('sprint') && FREE.has(s) && !this.upper; if (this.goal) { sp = this.goal.speed; } else if (wantSprint && ground) sp = T.sprint; else sp = this.aiming ? T.aim : this.guarding ? T.guard : strafe ? T.strafe : T.run; if (FREE.has(s) && ground) { if (wantSprint && this.speed > T.run * 0.7) { if (s !== 'sprint') { this._to('sprint'); this._sprint(true); } } else if (s === 'sprint') this._to('locomotion'); }
      if (!this.goal && !wantSprint) sp *= len < 0.55 ? T.walk / T.run + (len / 0.55) * 0.12 : Math.min(1, 0.45 + (len - 0.55) / 0.35 * 0.55); if (a) sp *= a.move; if (s === 'land') sp *= this.landK ?? 0.75; if (len < 0.05) sp = 0;
      if (ground && sp > 0) { const n = b.normal, up = -(n.x * W.x + n.z * W.z) / Math.max(0.3, n.y); sp *= up > 0 ? 1 - T.slopeUp * Math.min(1, up) : 1 + T.slopeDown * Math.min(1, -up); } tx = W.x * sp; tz = W.z * sp;
      if (!ground) { acc = T.airAccel; brake = T.airBrake; } else if (s === 'sprint' && this.speed > T.run) acc = T.sprintAccel;
    } else if (s === 'hurt' || s === 'knockdown' || s === 'dead') { brake = ground ? 13 : 1; } else brake = 24;
    if (s !== 'dodge' && s !== 'roll') { // approach the target velocity: braking, speeding up and turning each have their own strength
      const dx = tx - v.x, dz = tz - v.z, d = Math.hypot(dx, dz), sp = Math.hypot(v.x, v.z), ts = Math.hypot(tx, tz); if (d > 1e-5) { const along = ts > 0.01 && sp > 0.01 ? (v.x * tx + v.z * tz) / (sp * ts) : 1; let k = ts < sp - 0.05 && along > 0.5 ? brake : acc; if (ground && along < 0.85 && ts > 0.3) k = Math.max(k, this.state === 'sprint' ? T.turnAccel * 0.55 : T.turnAccel); const m = Math.min(1, (k * h) / d); v.x += dx * m; v.z += dz * m; }
      // facing
      let want = null, rate = 0; const Y = this.face; if (Y !== null && (a || this.goal)) { want = Y; rate = this.faceRate; } else if (!a || a.move > 0) { if (strafe && s !== 'dead') { want = this._lookYaw(); rate = this.aiming ? 22 : this.guarding && this.guardT < 0.2 ? 30 : 12; this.turnGap = wrap(want - this.yaw); if (this.guarding && !this.lockTarget && !this.guardAt && len < 0.1) want = null; } else if (len > 0.05 && (FREE.has(s) || AIR.has(s))) { want = Math.atan2(W.x, W.z); const gap = Math.abs(wrap(want - this.yaw)); rate = s === 'sprint' ? T.faceSprint : T.faceSlow + (T.faceRun - T.faceSlow) * Math.min(1, this.speed / T.run); if (gap > 2.2) rate *= 1.3; if (!ground) rate *= 0.35; } }
      const y0 = this.yaw; if (want !== null) this.yaw = turn(this.yaw, want, rate, h); this.turnRate = wrap(this.yaw - y0) / h;
    } else this.turnRate = 0;
    // extra displacement: lunges, root motion
    let ex = 0, ez = 0; const L = this.lg; if (L.T > 0) { L.t += h; if (L.t > 0) { const u0 = Math.max(0, (L.t - h) / L.T), u1 = Math.min(1, L.t / L.T), d = (ease(u1) - ease(u0)) * L.d; ex += (L.x * d) / h; ez += (L.z * d) / h; if (L.t >= L.T) L.T = 0; } }
    const R = this.animator.takeRoot(_root); if (R.x || R.z) { const s1 = Math.sin(this.yaw), c1 = Math.cos(this.yaw); ex += (R.x * c1 + R.z * s1) / h; ez += (R.z * c1 - R.x * s1) / h; }
    if (!ground || v.y > 0) { const cutting = s === 'jump' && v.y > 0 && !this.cut && this.control && !this.G.input?.down?.('jump') && this.t > 0.06; if (cutting) { v.y *= T.jumpCut; this.cut = true; } v.y = Math.max(-T.maxFall, v.y - T.gravity * (v.y < 0.5 ? T.fallGravity : 1) * h); } else v.y = Math.min(0, v.y);
    if (s === 'cinematic' && this.puppet) return; // a cutscene moves her by hand
    v.x += ex; v.z += ez; this.G.physics?.moveCapsule ? this.G.physics.moveCapsule(b, h) : this._plain(b, h); v.x -= ex; v.z -= ez; if (b.hitWall && (ex || ez)) { const n = b.wallNormal; if (n && (ex * n.x + ez * n.z) < 0) L.T = 0; }
    this._separate(h);
  }
  _plain(b, h) { b.pos.addScaledVector(b.vel, h); const y = this.G.world?.terrain?.heightAt?.(b.pos.x, b.pos.z) ?? 0; const was = b.onGround; b.justLanded = false; if (b.pos.y <= y || (was && b.vel.y <= 0 && b.pos.y < y + 0.3)) { if (!was) { b.justLanded = true; b.landSpeed = -b.vel.y; } b.pos.y = y; b.vel.y = 0; b.onGround = true; } else b.onGround = false; }
  /** Do not stand inside living enemies: a soft push, never through walls (the capsule pass of the next step resolves those). */
  _separate(h) { const L = this.G.combat?.units || this.G.combat?.list; if (!L || this.state === 'dodge' || this.state === 'roll' || this.state === 'cinematic') return; for (const u of L.values ? L.values() : L) { if (!u || u === this || u.team === 'player' || u.team === 'prop' || !u.alive || !u.pos || u.ghost) continue; const dx = this.pos.x - u.pos.x, dz = this.pos.z - u.pos.z, r = (u.radius || 0.4) + this.radius, d2 = dx * dx + dz * dz; if (d2 > r * r || Math.abs(this.pos.y - u.pos.y) > (u.height || 1.8)) continue; const d = Math.sqrt(d2) || 1e-3, k = Math.min(r - d, 3 * h); this.pos.x += (dx / d) * k; this.pos.z += (dz / d) * k; } }

  /** Transitions that physics decides. */
  _after(h) {
    const b = this.body, v = this.vel, s = this.state, G = this.G; this.speed = Math.hypot(v.x, v.z);
    if (b.onGround) {
      this.coyote = TUNE.coyote; const drop = this.fallTop - this.pos.y; if (b.justLanded || AIR.has(s)) this._land(b.landSpeed || 0, drop); this.air = 0; this.fallTop = this.pos.y; if (this.state === 'land' && this.t > (this.landFor || 0.12)) this._to('locomotion');
      this._safeT += h; if (this._safeT > 0.3 && b.normal.y > 0.8 && !b.sliding && this.alive && !b.waiting) { this._safeT = 0; const q = this.safe.length >= 6 ? this.safe.shift() : new THREE.Vector3(); this.safe.push(q.copy(this.pos)); }
    } else if (!b.waiting) { this.coyote = v.y > 0.5 && s === 'jump' ? 0 : Math.max(0, this.coyote - h); this.air += h; this.fallTop = Math.max(this.fallTop, this.pos.y); if (s === 'jump' && v.y < 0) this._to('fall'); if (FREE.has(s) && this.air > 0.1) this._to('fall'); if (this.state === 'fall' && this.air > 0.16 && (!this.fh || this.fh.done)) this.fh = this.animator.play('Jump_Loop', { fade: 0.22, loop: true, layer: 'base' }); }
    if (s === 'hurt' && this.t > this.hurtFor) { this.grace = Math.max(this.grace, TUNE.grace * 0.5); this._to('locomotion'); } if (s === 'knockdown' && b.onGround && this.t > TUNE.downTime) { if (!this.up) { this.up = true; this.animator.play('GetUp', { fade: 0.18, layer: 'full' }); this.grace = 0.9; } if (this.t > TUNE.downTime + 0.55) this._to('locomotion'); } if (s !== 'knockdown') this.up = false;
    const moving = this.speed / TUNE.sprint, tx = this.state === 'sprint' ? 1 : this.act ? 0.7 : moving * 0.35; this.exertion += (tx - this.exertion) * h * (tx > this.exertion ? 0.16 : 0.11);
    const D = this.cfg.diff; if (this.alive && D.regen && this.sinceHurt > 6 && this.hp < this.maxHp * D.regenTo) { this.hp = Math.min(this.maxHp * D.regenTo, this.hp + D.regen * h); this._emitStats(); } if (this.lockTarget && (this.lockTarget.alive === false || (this.lockTarget.pos && this.lockTarget.pos.distanceToSquared(this.pos) > 40 * 40))) { this.lockTarget = null; G.events.emit('player:lock', { target: null }); }
  }
  _land(sp, drop) {
    const G = this.G, was = this.state; this.fh?.stop(0.12); this.fh = null; const heavy = sp > TUNE.landHeavy; if (AIR.has(was)) { this.animator.stop('base', 0.1); this._to('land'); this.landFor = heavy ? 0.34 : sp > TUNE.landHard ? 0.16 : 0.07; this.landK = heavy ? 0.15 : sp > TUNE.landHard ? 0.6 : 0.95; if (sp > 5.5 && (heavy || this.wishLen < 0.2)) this.animator.play('Jump_Land', { fade: 0.05, speed: heavy ? 1.5 : 2.2, from: 0.08, layer: 'base' }); }
    this.bodyView?.land(Math.min(1, sp / 16)); if (sp > 2.5) { G.events.emit('player:land', { speed: sp, heavy, surface: this.body.surface, pos: this.pos }); G.events.emit('shake', { amp: clamp((sp - 5) / 26, 0, 0.5), freq: 14, dur: 0.22 }); if (heavy) G.input?.rumble?.(0.5, 140); }
    if (sp > TUNE.fallHurt && drop > 4 && this.alive && !this.god) { const d = Math.min(this.hp - 1, (sp - TUNE.fallHurt) * TUNE.fallScale * this.cfg.taken); if (d > 0) { this.hp -= d; this._emitStats(); G.events.emit('player:hurt', { dmg: d, hp: this.hp, dir: UP, heavy, type: 'fall' }); } }
  }
  _rescue() { const from = this.pos.clone(), n = this.safe.length, p = this.safe[Math.max(0, n - 3)] || from, to = p.clone(); if (!(to.y > -1e5)) to.set(0, 0, 34); this.G.events.emit('player:rescue', { from, to }); const y = this.yaw; this.teleport(to, y); if (this.alive && !this.god) { this.hp = Math.max(1, this.hp - TUNE.rescueCost * this.cfg.taken); this._emitStats(); } this.grace = 1.2; this._to('locomotion'); this.animator.stop(null, 0.1); }

  _step(foot) { if (!this.body.onGround || this.speed < 0.25 && Math.abs(this.turnRate || 0) < 0.4) return; this.stepsN++; const f = this.bodyView?.footPos(foot, _b) || _b.copy(this.pos); const R = this.G.render?.env?.state; this.G.events.emit('player:step', { foot, surface: this.body.surface, pos: _b.copy(f), speed: this.speed, wet: R?.wetness || 0 }); this.bodyView?.step(foot, this.speed); }
  _anim(h) {
    const an = this.animator, strafe = this._strafing(), v = this.vel; _loco.strafeAngle = this.speed > 0.2 && strafe ? wrap(Math.atan2(v.x, v.z) - this.yaw) : 0; _loco.turn = this.speed < 0.2 && strafe ? this.turnRate || 0 : 0; const s = this.state === 'dodge' || this.state === 'roll' ? this.speed * 0.6 : this.speed; an.locomotion(GAIT, this.body.hitWall && this.speed > 1 ? Math.min(s, Math.hypot(this.pos.x - this._p0.x, this.pos.z - this._p0.z) / h) : s, _loco); an.tick(h);
  }

  // ------------------------------------------------------------------------------------------------ frame
  update(dt) {
    if (!this.animator) return; const h = this.G.time.fixed; this._acc = clamp(this._acc + dt - this._stepped * h, 0, h); if (this._stepped === 0 && dt === 0) this._acc = this._acc; this._stepped = 0; const a = this.state === 'cinematic' && this.puppet ? 1 : clamp(this._acc / h, 0, 1); // draw between the last two fixed steps
    const V = this.view, off = this._s0 + ((this.body.stepOffset || 0) - this._s0) * a; V.pos.lerpVectors(this._p0, this.pos, a); V.pos.y -= off; V.yaw = this._y0 + wrap(this.yaw - this._y0) * a; this.root.position.copy(V.pos); this.root.rotation.y = V.yaw; this.bodyView.update(dt, (a - 1) * h);
  }
  lateUpdate(dt) { this.bodyView?.lateUpdate(dt); }
  debugState() { const r = (x) => +x.toFixed(2); return { pos: this.pos.toArray().map(r), vel: this.vel.toArray().map(r), speed: r(this.speed), yaw: r(this.yaw), state: this.state, hp: r(this.hp), tejas: r(this.tejas), ojas: r(this.ojas), ground: this.body.onGround, surface: this.body.surface, control: this.control, inv: this.invulnerable, aim: this.aiming, guard: this.guarding, act: this.act?.clip || null, lock: this.lockTarget?.id || null, body: this.bodyView?.debugState(), anim: this.animator?.debugState() }; }
  dispose() { for (const f of this.offs) f(); this.root.removeFromParent(); }
}
const smooth = (x) => x * x * (3 - 2 * x), ease = (u) => 1 - (1 - u) * (1 - u);
function turn(y, want, rate, h) { return wrap(y + wrap(want - y) * (1 - Math.exp(-rate * h))); }
function camYaw(c) { const e = c.matrixWorld.elements; return Math.atan2(-e[8], -e[10]); }
