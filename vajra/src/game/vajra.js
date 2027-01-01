// G.vajra: the weapon. In the hand it is steel for combat.js; thrown it flies, sticks, waits, and comes home to the palm.
//
// STATE    form 'none' | 'asthi' (the bone) | 'vajra' (reforged)      state 'hand' | 'aim' | 'flight' | 'stuck' | 'recall'      away (bool)
//          object  Object3D in the scene, origin at the grip, haft along +Y      tip  Object3D at the leading prongs      pos  world position of its middle (kept current in every state)
//          eta     seconds until it reaches the hand while recalled, else 0      empowered  seconds left in which the next weapon hit discharges
//          aim     {point, dir, target, distance, surface, clear}  what the reticle rests on, valid while aiming      charge01  0..1 held heavy
// DO       setForm(f)      throwAt(dir | point:{x,y,z,isPoint:true})      recall()      drop(pos, normal)  plant it somewhere, for story beats      reset()  back in the hand at once
//          stow(on)        on her back, for scenes and offerings (it also stows itself while she kneels or talks)      canAim()
//          throwAt and recall do not ask the player's state machine; the buttons do.
// TARGETS  how a combat target treats the thrown weapon: d.vajra = 'stick' (default for enemies and levers) | 'through' (lamp ropes, cloth) | 'bounce' (bells, bronze).
//          d.vajraStuck?.(on, hit) is called when it lodges in a target and when it leaves; d.takeHit(hit) gets hit.kind 'throw' | 'recall' | 'tear' | 'chain' | 'discharge'.
// EMITS    vajra:throw {pos,dir,target}  vajra:stick {pos,normal,surface,target}  vajra:recall {pos,eta}  vajra:incoming {eta}  vajra:catch {perfect,pos}  vajra:early (perfect recall pressed too soon)
//          vajra:form {form}  vajra:reforged  vajra:bounce {pos,normal,surface}  vajra:discharge {target}  shake
// The carved gods and the seated rishi (combat.js, HOLY) take no weapon: it rings, turns in the air and falls at their feet, and leaves no mark.
// Flight runs in fixedUpdate with swept tests, so nothing is skipped at any frame rate; the picture is drawn between the last two steps.
import * as THREE from 'three';
import { HOLY } from './combat.js';

/** Metres, seconds, radians. */
export const TUNE = {
  speed: 38, gravity: 4.6, // a flat, fast throw; the aim is corrected so the arc ends on the reticle
  body: 0.06, reach: 0.13, // radius of the swept test against walls, and extra radius against bodies
  spin: 21, life: 2.6, range: 60, leash: 48, // end over end (rounded to whole turns so the prongs lead on arrival); then it comes home by itself
  throw: { asthi: { dmg: 24, poise: 34 }, vajra: { dmg: 30, poise: 38 } }, back: { asthi: { dmg: 15, poise: 24 }, vajra: { dmg: 19, poise: 28 } }, tear: { dmg: 7, poise: 14 },
  bite: 0.1, // how deep the prongs go in
  assist: 2.6, home: 0.7, // degrees of reticle magnetism, and rad/s of bend after a moving target, both at aim assist 1
  chain: { n: 2, range: 7, dmg: 15, hop: 0.07 }, // lightning to two more after the reforge
  recall: { tear: 0.14, v0: 13, v1: 54, accel: 66, max: 1.25, catch: 0.32, warn: 0.3, hitR: 0.34 },
  perfect: 0.12, late: 0.06, empower: 6, bonus: 0.6, // press again within 0.12 s of the catch: the next blow adds 60 % and leaps on
  release: 0.16, cooldown: 0.12,
};
const V3 = () => new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0), _a = V3(), _b = V3(), _c = V3(), _d = V3(), _e = V3(), _f = V3(), _q = new THREE.Quaternion(), _r = new THREE.Quaternion(), _m = new THREE.Matrix4(), _s = V3();
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v), smooth = (x) => x * x * (3 - 2 * x), HARD = /bronze|metal|iron|copper|gold/;
/** Hermite point and derivative. */
const hermite = (p0, t0, p1, t1, u, out) => { const u2 = u * u, u3 = u2 * u, a = 2 * u3 - 3 * u2 + 1, b = u3 - 2 * u2 + u, c = -2 * u3 + 3 * u2, d = u3 - u2; return out.set(p0.x * a + t0.x * b + p1.x * c + t1.x * d, p0.y * a + t0.y * b + p1.y * c + t1.y * d, p0.z * a + t0.z * b + p1.z * c + t1.z * d); };
const hermiteD = (p0, t0, p1, t1, u, out) => { const u2 = u * u, a = 6 * u2 - 6 * u, b = 3 * u2 - 4 * u + 1, c = -a, d = 3 * u2 - 2 * u; return out.set(p0.x * a + t0.x * b + p1.x * c + t1.x * d, p0.y * a + t0.y * b + p1.y * c + t1.y * d, p0.z * a + t0.z * b + p1.z * c + t1.z * d); };

export default class Vajra {
  static id = 'vajra';
  constructor(G) {
    this.G = G; this.form = 'none'; this.state = 'hand'; this.TUNE = TUNE; this.object = new THREE.Object3D(); this.object.name = 'vajra_weapon'; this.object.visible = false; this.tip = new THREE.Object3D(); this.object.add(this.tip); this.model = null; this.nodes = {}; this.len = { asthi: [-0.3, 0.65], vajra: [-0.34, 0.61] };
    this.pos = V3(); this.vel = V3(); this.quat = new THREE.Quaternion(); this.p0 = V3(); this.q0 = new THREE.Quaternion(); // the middle of the weapon now and one fixed step ago
    this.aim = { point: V3(), dir: new THREE.Vector3(0, 0, 1), target: null, distance: 0, surface: null, clear: true, hot: false }; this.eta = 0; this.empowered = 0; this.charge01 = 0; this.glow = 0; this.glowV = 0; this.hits = new Set(); this.t = 0; this.host = null; this.local = new THREE.Matrix4(); this.normal = V3(); this.surface = null; this.wob = { a: 0, v: 0, axis: V3() };
    this.curve = { p0: V3(), t0: V3(), t1: V3(), u: 0, v: 0, L: 1, k: 1 }; this.spin = { axis: V3(), a: 0, rate: 0, roll: 0, base: new THREE.Quaternion() }; this.pressed = null; this.cool = 0; this.pending = null; this.clips = {}; this.blend = { t: 1, dur: 0.1, p: V3(), q: new THREE.Quaternion() }; this._acc = 0; this._steps = 0; this.trail = null; this.trailOn = false; this._warned = new Set(); this.stats = { thrown: 0, stuck: 0, caught: 0, perfect: 0, passes: 0 }; this._stow = false; this.stowed = 0;
  }
  init() {
    const G = this.G, ev = G.events, draw = THREE.Object3D.prototype.updateMatrixWorld;
    this.object.updateMatrixWorld = (force) => { if (this.state === 'stuck' && this.host && this.anchor && G.combat?.alive(this.host)) { this._follow(); this._pin(); } draw.call(this.object, force); }; // enemies place their bodies after this system has run, so pin it again when the scene is drawn
    G.scene.add(this.object); this._model(); const f = G.params?.get?.('form'); if (f) this.setForm(f); else if (G.params?.get?.('arena') === '1') this.setForm('asthi');
    for (const e of ['player:die', 'player:dodge', 'player:roll', 'player:hurt']) ev.on(e, (x) => { if (x?.react !== 'none') this.pending = null; }); // a wind-up that is broken off throws nothing
    ev.on('player:spawn', () => this.reset()); ev.on('cine:start', () => this.reset()); ev.on('player:teleport', () => { if (this.away && this.pos.distanceTo(G.player.pos) > TUNE.leash) this.reset(); }); ev.on('chapter:leave', () => this.reset()); ev.on('enemy:death', ({ e }) => { const d = e?.combatant || e; if (this.host && (d === this.host || d?.id === this.host.id)) this._loose(); }); ev.on('dialogue:start', () => this.stow(true)); ev.on('dialogue:end', () => this.stow(false));
  }
  start() { if (this.form !== 'none' && !this.light) this._light(); }
  onChapter() { this.reset(); }

  // ---- the object ------------------------------------------------------------------------------------------------------------------------------------------------------------
  _model() {
    const G = this.G; let m = null; try { if (G.assets?.has?.('vajra')) m = G.assets.model('vajra'); } catch (e) { this._warn('model', e); }
    const stand = standIn(); this.object.add(stand.group); this.nodes = { asthi: stand.asthi, vajra: stand.vajra }; this.standIn = true; const use = (g) => { const in_ = (name) => { let f = null; g.traverse((c) => { if (!f && c !== g && (c.name === name || c.userData?.name === name)) f = c; }); return f; }, a = in_('asthi'), v = in_('vajra'); /* never the wrapper itself: the loader calls that 'vajra' too, and hiding it would hide the bone */ if (!a && !v) return; stand.group.removeFromParent(); this.object.add(g); this.model = g; this.nodes = { asthi: a || v, vajra: v || a }; this.standIn = false; this._measure(); this._show(); };
    if (m) { if (m.placeholder === false) use(m); else m.then?.((g) => use(g?.isObject3D ? g : m)).catch?.((e) => this._warn('model', e)); } this._measure(); this._show();
  }
  _measure() {
    const inv = new THREE.Matrix4(); this.object.updateMatrixWorld(true); inv.copy(this.object.matrixWorld).invert(); for (const k of ['asthi', 'vajra']) { const o = this.nodes[k]; if (!o) continue; const b = new THREE.Box3(), v = o.visible; o.visible = true; o.traverse((c) => { if (!c.isMesh) return; c.castShadow = true; c.receiveShadow = true; c.geometry.boundingBox || c.geometry.computeBoundingBox(); b.union(new THREE.Box3().copy(c.geometry.boundingBox).applyMatrix4(_m.multiplyMatrices(inv, c.matrixWorld))); }); o.visible = v; if (!b.isEmpty() && b.max.y > 0.05) this.len[k] = [b.min.y, b.max.y]; }
    this.mats = {}; for (const k of ['asthi', 'vajra']) { const s = new Set(); this.nodes[k]?.traverse((c) => { if (c.isMesh) for (const m of [].concat(c.material)) if (m?.emissive) s.add(m); }); this.mats[k] = [...s].map((m) => ({ m, base: m.userData.vajraBase ??= { i: m.emissiveIntensity, c: m.emissive.clone(), map: !!m.emissiveMap } })); }
  }
  _show() { for (const k of ['asthi', 'vajra']) if (this.nodes[k]) this.nodes[k].visible = false; if (this.nodes[this.form]) this.nodes[this.form].visible = true; this.object.visible = this.form !== 'none'; const [a, b] = this.len[this.form] || this.len.asthi; this.lo = a; this.hi = b; this.mid = (a + b) / 2; this.half = (b - a) / 2; this.tip.position.set(0, b, 0); }
  _light() { const G = this.G; if (!G.world?.light || this.light) return; try { this.light = G.world.light({ type: 'point', pos: this.pos, color: [0.55, 0.72, 1], intensity: 0, radius: 7, flicker: 0, priority: 2.5, glow: 0 }); } catch (e) { this._warn('light', e); } }
  setForm(f) {
    if (!['none', 'asthi', 'vajra'].includes(f)) { console.warn('[vajra] unknown form', f); return; } if (f === this.form) return; const was = this.form; if (f === 'none') this.reset(); this.form = f; this._show(); if (f !== 'none') this._light(); if (this.trailOn) { this.setTrail(false); } this.G.events.emit('vajra:form', { form: f, was }); if (f === 'vajra' && was !== 'none') { this.glow = 6; this.G.events.emit('vajra:reforged', { pos: this.pos }); }
  }
  get away() { return this.state === 'flight' || this.state === 'stuck' || this.state === 'recall'; }
  canAim() { const P = this.G.player; return this.form !== 'none' && !this.away && this.cool <= 0 && !this.G.astra?.busy && !(this.G.combat?.exec) && (P?.alive !== false); }
  stow(on) { this._stow = !!on; }
  _warn(k, e) { if (this._warned.has(k)) return; this._warned.add(k); console.warn(`[vajra] ${k}: ${e?.message || e}`); }
  _fx(fn, ...a) { try { return this.G.fx?.[fn]?.(...a) || null; } catch (e) { this._warn('fx.' + fn, e); return null; } }
  _play(id, o) { try { return this.G.audio?.play?.(id, o); } catch (e) { this._warn('audio', e); return null; } }
  _loop(id, o) { try { return this.G.audio?.loop?.(id, o) || null; } catch (e) { this._warn('audio', e); return null; } }
  /** Grip-side and tip-side ends of the striking part, world space. */
  gripWorld(a, b) { this.object.updateWorldMatrix(true, false); a.set(0, 0.04, 0).applyMatrix4(this.object.matrixWorld); b.set(0, this.hi, 0).applyMatrix4(this.object.matrixWorld); }
  charge(k) { this.charge01 = k; }
  setTrail(on, heavy) {
    if (on === this.trailOn && (!on || heavy === this._heavy)) return; this.trailOn = on; this._heavy = heavy; this.trail?.stop?.(); this.trail = null; if (!on || this.form === 'none') return; const v = this.form === 'vajra';
    this.trail = this._fx('trail', this.object, { a: [0, this.hi * 0.25, 0], b: [0, this.hi, 0], width: this.hi * 0.75, dur: this.away ? 0.26 : heavy ? 0.2 : 0.14, color: v ? [0.6, 0.8, 1.15] : [1, 0.93, 0.8], intensity: (v ? 1.7 : 0.55) * (heavy ? 1.35 : 1), kind: v ? 'lightning' : 'dust', id: v ? 'vajra' : 'asthi' });
  }

  // ---- aiming -----------------------------------------------------------------------------------------------------------------------------------------------------------------
  /** Where the hand is, as far as the simulation is concerned: the drawn hand if she has one, never behind a wall. */
  _hand(out) {
    const P = this.G.player, s = P.sockets?.handR; if (s) { s.updateWorldMatrix(true, false); out.setFromMatrixPosition(s.matrixWorld); _s.copy(P.pos).y += 1.1; if (out.distanceTo(_s) < 1.6) return out; } const y = P.yaw || 0; return out.set(P.pos.x - Math.cos(y) * 0.32 + Math.sin(y) * 0.2, P.pos.y + 1.15, P.pos.z + Math.sin(y) * 0.32 + Math.cos(y) * 0.2);
  }
  /** The reticle ray: from the camera, starting beside the player so nothing behind her counts, to the first wall or body. */
  _reticle() {
    const G = this.G, P = G.player, A = this.aim, cam = G.camera; if (!cam || !P?.pos) return A; const e = cam.matrixWorld.elements; _a.set(e[12], e[13], e[14]); _b.set(-e[8], -e[9], -e[10]).normalize(); if (G.cam?.aimRay && !G.camOverride) { this._ray ||= { origin: V3(), dir: V3() }; const r = G.cam.aimRay(this._ray) || this._ray; _a.copy(r.origin); _b.copy(r.dir).normalize(); } _c.copy(P.pos).y += 1.45; const t0 = Math.max(0, _c.sub(_a).dot(_b) + 0.35); _a.addScaledVector(_b, t0);
    return this._look(_a, _b, true);
  }
  _look(o, d, assist) {
    const G = this.G, A = this.aim, C = G.combat, w = G.physics?.raycast?.(o, d, TUNE.range) || null, L = w ? w.distance : TUNE.range; let hit = C?.ray?.(o, d, L, { r: 0.03, props: true }) || null; A.target = null; A.surface = w?.surface || null; A.dir.copy(d);
    if (hit) { A.target = hit.target; A.point.copy(o).addScaledVector(d, hit.distance + 0.05); A.distance = hit.distance; } else { A.point.copy(o).addScaledVector(d, L); A.distance = L; }
    if (!hit && assist && C) { // a little magnetism: a body whose skin is within a couple of degrees of the reticle
      const k = C.cfg?.assist ?? 0.4; if (k > 0) { const max = TUNE.assist * k * Math.PI / 180; let best = max, bd = null; for (const t of C.list) { if ((t.team !== 'asura' && !(t.team === 'prop' && t.vajra)) || t.noTarget || !C.alive(t)) continue; const hgt = t.height || 1.7, r = t.radius || 0.4; _e.copy(t.pos).y += hgt * 0.5; _f.subVectors(_e, o); const along = _f.dot(d); if (along < 1.5 || along > L + r) continue; _d.copy(o).addScaledVector(d, along); const dy = Math.max(0, Math.abs(_d.y - _e.y) - Math.max(0, hgt / 2 - r)), dx = Math.hypot(_d.x - _e.x, _d.z - _e.z), off = Math.atan2(Math.max(0, Math.hypot(dx, dy) - r), along); if (off < best && !G.physics?.blocked?.(o, _e)) { best = off; bd = t; A.distance = along; A.point.set(_e.x, clamp(_d.y, t.pos.y + r * 0.6, t.pos.y + Math.max(r, hgt - r * 0.6)), _e.z); } } A.target = bd; } }
    A.hot = !!A.target; return A;
  }

  // ---- throwing ---------------------------------------------------------------------------------------------------------------------------------------------------------------
  /** Throw it now. A direction (seen from her chest; the hand's offset is corrected), or a point {x,y,z,isPoint:true}; without either, at what the reticle rests on. */
  throwAt(dir) {
    const G = this.G; if (this.form === 'none' || this.away) return false; this.pending = null; const H = this._hand(V3()), A = this.aim, T = TUNE; if (dir?.isPoint) { A.point.set(dir.x, dir.y, dir.z); A.target = dir.target || null; } else if (dir) { _b.copy(dir).normalize(); _a.copy(G.player.pos).y += 1.3; this._look(_a, _b, false); } else this._reticle();
    // out of the body first: a hand through a wall must not throw from behind it
    _c.copy(G.player.pos).y += 1.25; if (G.physics?.blocked?.(_c, H)) H.copy(_c); const D = Math.max(0.3, A.point.distanceTo(H)), time = D / T.speed; this.vel.subVectors(A.point, H).multiplyScalar(1 / time); this.vel.y += 0.5 * T.gravity * time; const d = _d.copy(this.vel).normalize();
    this.state = 'flight'; this.t = 0; this.tumble = 0; this.skips = 0; this.passed = 0; this.g = T.gravity; this.target = A.target; this.pos.copy(H); this.p0.copy(H); this.hits.clear(); this.host = null; this.stats.thrown++; this.wet = false; const S = this.spin, turns = Math.round(T.spin * time / (Math.PI * 2)); // whole turns
    S.axis.crossVectors(Y, d); if (S.axis.lengthSq() < 1e-4) S.axis.set(1, 0, 0); S.axis.normalize(); S.base.setFromUnitVectors(Y, d); S.a = 0; S.rate = time > 0.1 ? Math.max(turns, time > 0.24 ? 1 : 0) * Math.PI * 2 / time : 0; S.end = S.rate ? time : 0; S.roll = 0; this._pose(); this.q0.copy(this.quat); this.away0 = true; this.charge01 = 0; this.setTrail(false); this.setTrail(true, true);
    this.flyS?.stop?.(0.05); this.flyS = this._loop('vajra_fly', { pos: this.pos, gain: 0.8 }); this._play('vajra_throw', { pos: H }); G.events.emit('vajra:throw', { pos: H, dir: d.clone(), target: A.target }); G.events.emit('shake', { amp: 0.09, freq: 14, dur: 0.16, dir: d.clone() }); this._fx('burst', 'throw', { pos: H, dir: d.clone(), scale: 0.8, form: this.form }); return true;
  }
  _pose() { const S = this.spin; this.quat.copy(S.base).premultiply(_q.setFromAxisAngle(S.axis, S.a)); if (S.roll) this.quat.multiply(_q.setFromAxisAngle(Y, S.roll)); }
  _flight(h) {
    const G = this.G, T = TUNE, S = this.spin, C = G.combat; this.t += h; if (this.t > T.life || this.pos.distanceTo(G.player.pos) > T.range || this.pos.y < -220) { this.recall(true); return; }
    if (!this.tumble && this.target && C?.alive(this.target) && this.t > 0.06) { const k = C.cfg.assist * T.home; if (k > 0 && this.target.team === 'asura') { _a.copy(this.target.pos).y += (this.target.height || 1.7) * 0.55; _a.sub(this.pos); const l = _a.length(); if (l > 1.5) { _a.y += 0.5 * this.g * (l / T.speed) ** 2; _a.normalize(); const sp = this.vel.length(); _b.copy(this.vel).multiplyScalar(1 / sp); const an = Math.acos(clamp(_b.dot(_a), -1, 1)); if (an > 1e-4 && an < 0.35) { _b.lerp(_a, Math.min(1, k * h / an)).normalize(); this.vel.copy(_b).multiplyScalar(sp); } } } }
    this.vel.y -= this.g * h; let left = this.vel.length() * h, guard = 0; if (this.tumble) { S.a += S.rate * h; } else if (S.rate && this.t < S.end) S.a = Math.min(S.rate * S.end, S.a + S.rate * h); else if (S.rate) S.a = S.rate * S.end + (this.t - S.end) * S.rate * 0.5; S.roll += (this.tumble ? 3 : 9) * h; this._pose();
    while (left > 1e-5 && guard++ < 5 && this.state === 'flight') {
      const d = _d.copy(this.vel).normalize(), w = G.physics?.sphereCast?.(this.pos, T.body, d, left) || null, L = w ? w.distance : left, b = C?.ray?.(this.pos, d, L, { r: T.reach, skip: this.hits, props: true }) || null;
      if (b && (!this.tumble || b.target.team === 'prop')) { this.pos.addScaledVector(d, b.distance); left -= b.distance + 1e-4; if (this._meet(b, d.clone())) return; continue; } if (b) this.hits.add(b.target);
      if (w) { this.pos.addScaledVector(d, Math.max(0, w.distance)); left -= w.distance + 1e-4; if (this._wall(w, d.clone())) return; left = Math.min(left, this.vel.length() * h * 0.5); continue; }
      this.pos.addScaledVector(d, left); left = 0;
    }
  }
  /** It reaches a body. True when it stays there. */
  _meet(b, d) {
    const G = this.G, C = G.combat, t = b.target, F = TUNE.throw[this.form]; this.hits.add(t); const point = this.pos.clone().addScaledVector(d, TUNE.reach), r = C.hit(t, { source: C.self || 'player', team: 'player', dmg: this.tumble ? 4 : F.dmg, poise: this.tumble ? 5 : F.poise, type: 'pierce', kind: 'throw', part: b.part, point, dir: d, push: 3.4, heavy: true, weapon: true, tejas: 6, stop: t.team === 'prop' ? 0.03 : 0.075, shake: 0.2 }); this.first = false; if (r && this.form === 'vajra' && t.team !== 'prop' && !r.evaded) this._chain(t, point);
    if (!r || r.evaded) return false; const how = t.vajra || (t.team === 'prop' ? 'bounce' : 'stick');
    if (how === 'through' || (t.team !== 'prop' && r.killed && how !== 'bounce')) { this.stats.passes++; if (t.team === 'prop') return false; if (++this.passed < 3) { this.vel.multiplyScalar(0.86); return false; } this._bounce(_a.copy(d).negate(), t.surface || 'clay', 0.12); return false; }
    if (how === 'bounce' || r.blocked) { _a.copy(point).sub(t.pos).setY(0); if (_a.lengthSq() < 1e-4) _a.copy(d).negate(); this._bounce(_a.normalize(), t.surface || 'bronze', 0.28); return false; }
    _a.copy(d).negate(); this._stick(point, _a, d, t.surface || 'clay', t, r.hit); return true;
  }
  /** It reaches stone, wood or earth. True when it stays there. */
  _wall(w, d) {
    const graze = -w.normal.dot(d), s = w.surface || 'stone'; if (s === 'water') { this._fx('burst', 'splash', { pos: w.point.clone(), normal: Y, scale: 1 }); this._play('water_splash', { pos: w.point }); }
    if (HOLY.test(w.id || '')) { if (++this.skips > 6) { this.recall(true); return true; } this.pos.addScaledVector(w.normal, 0.03); this._bounce(w.normal, 'holy', this.tumble ? 0.3 : 0.2, w.point); return false; }
    if (!this.tumble && ((HARD.test(s) && graze > 0) || (graze < 0.17 && this.skips < 1))) { this.skips++; this.pos.addScaledVector(w.normal, 0.02); if (graze < 0.17) { this.vel.addScaledVector(w.normal, graze * this.vel.length() * 1.7).multiplyScalar(0.82); this._sparks(w.point, w.normal, s, 0.7); this.target = null; return false; } this._bounce(w.normal, s, 0.2, w.point); return false; } // skims off a floor once, rings off metal
    if (this.tumble && this.vel.length() > 5 && this.skips < 3 && w.normal.y < 0.6) { this.skips++; this.pos.addScaledVector(w.normal, 0.02); this._bounce(w.normal, s, 0.3, w.point); return false; }
    const deep = !(HARD.test(s)); this._stick(w.point, w.normal, this.tumble ? _f.set(d.x * 0.35, -1, d.z * 0.35).normalize() : d, s, null, null, deep); return true;
  }
  _bounce(n, surface, keep, at) { const v = this.vel, S = this.spin, d = v.dot(n); v.addScaledVector(n, -2 * d).multiplyScalar(keep); v.y += 3; this.tumble = 1; this.g = 17; this.target = null; S.rate = 13; S.end = 0; const holy = surface === 'holy'; if (!holy) this._sparks(at || this.pos, n, surface, 1); this.setTrail(false); this.G.events.emit('vajra:bounce', { pos: (at || this.pos).clone(), normal: n.clone(), surface }); if (HARD.test(surface) || holy) this._play('vajra_ring', { pos: this.pos }); }
  _sparks(p, n, surface, scale) { this._fx('burst', HARD.test(surface) ? 'hit_metal' : 'hit_stone', { pos: p.clone(), normal: n.clone(), dir: this.vel.clone().normalize(), scale, surface }); }
  /** Lodge it: prongs in along the blow, leaned towards the wall's own normal so it reads as driven in and not as clipping. */
  _stick(point, n, d, surface, target, hit, deep = true) {
    const G = this.G; this.state = 'stuck'; this.t = 0; this.stats.stuck++; this.normal.copy(n); this.surface = surface; const into = _e.copy(n).multiplyScalar(target ? -0.15 : -0.65).addScaledVector(d, target ? 0.85 : 0.35).normalize(); if (into.dot(n) > -0.25) into.addScaledVector(n, -0.5).normalize(); // never lies in the surface
    let bite = deep ? TUNE.bite : 0.02; if (target) { _f.copy(target.pos).sub(point); bite = clamp(_f.x * into.x + _f.z * into.z - 0.1, TUNE.bite + 0.12, 0.36); } /* bodies are thinner than what is tested against, so go in nearly to the middle */ _q.setFromUnitVectors(Y, into); // keep the roll it arrived with, as far as the new axis allows
    _f.set(0, 1, 0).applyQuaternion(this.quat); _r.setFromUnitVectors(_f, into); if (_f.dot(into) > -0.5) this.quat.premultiply(_r); else this.quat.copy(_q); this.pos.copy(point).addScaledVector(into, bite - this.half); this.p0.copy(this.pos); this.q0.copy(this.quat); this.vel.set(0, 0, 0);
    this.wob.a = 0; this.wob.v = 5.5; this.wob.axis.crossVectors(into, n); if (this.wob.axis.lengthSq() < 1e-3) this.wob.axis.crossVectors(into, Math.abs(into.y) > 0.9 ? _f.set(1, 0, 0) : Y); this.wob.axis.normalize(); this.hinge = this.half - bite; this.host = null;
    if (target) { this.host = target; const o = (this.anchor = target.root?.isObject3D ? target.root : target.object?.isObject3D ? target.object : null); if (o) { o.updateWorldMatrix(true, false); this.local.compose(this.pos, this.quat, _s.set(1, 1, 1)).premultiply(_m.copy(o.matrixWorld).invert()); } else this.rel = this.pos.clone().sub(target.pos); target.vajraStuck?.(true, hit); }
    this.flyS?.stop?.(0.05); this.flyS = null; this.setTrail(false); if (!target) { this._sparks(point, n, surface, 1.15); this._fx('decal', this.form === 'vajra' ? 'scorch_lightning' : 'crack', { pos: point.clone(), normal: n.clone(), size: 0.45, surface }); if (G.combat?.cfg.stop > 0) G.time.hitstop?.(0.035 * G.combat.cfg.stop); G.events.emit('shake', { amp: 0.16, freq: 24, dur: 0.18, dir: d.clone() }); } this._play(target ? 'vajra_stick_flesh' : /wood/.test(surface) ? 'vajra_stick_wood' : 'vajra_stick', { pos: point }); G.events.emit('vajra:stick', { pos: point.clone(), normal: n.clone(), surface, target });
  }
  /** Its host fell apart: drop to the ground. */
  _loose() { if (this.state !== 'stuck' || !this.host) return; this._leave(null); this.state = 'flight'; this.t = 0; this.tumble = 1; this.skips = 2; this.g = 14; this.vel.set(0, 1.5, 0); const S = this.spin; S.base.copy(this.quat); S.axis.copy(this.wob.axis); S.a = 0; S.roll = 0; S.rate = 4; S.end = 0; this.target = null; }
  _leave(hit) { const t = this.host; if (t) t.vajraStuck?.(false, hit); this.host = null; this.anchor = null; }
  drop(pos, normal = Y) { if (this.form === 'none') return; this.setTrail(false); this.hits.clear(); this._stick(_c.copy(pos).clone(), _f.copy(normal).clone(), _b.copy(normal).negate().clone(), 'stone', null, null); this.wob.v = 0; }

  /** Lightning leaps on to the two nearest others. After the reforge only. */
  _chain(from, point, dmg = TUNE.chain.dmg, n = TUNE.chain.n) {
    const C = this.G.combat, K = TUNE.chain, seen = new Set([from]); let at = from, src = point; for (let i = 0; i < n; i++) { let best = null, bd = K.range; for (const e of C.list) { if (e.team !== 'asura' || seen.has(e) || !C.alive(e) || e.noTarget) continue; const l = e.pos.distanceTo(at.pos); if (l < bd) { _a.copy(at.pos).y += 1.1; _b.copy(e.pos).y += (e.height || 1.7) * 0.7; if (this.G.physics?.blocked?.(_a, _b)) continue; bd = l; best = e; } } if (!best) return; seen.add(best); const a = at, b = best, p = src ? src.clone() : null; C.after(K.hop * (i + 1), () => { if (!C.alive(b)) return; C.arc(p || a, b); C.hit(b, { source: C.self || 'player', team: 'player', dmg, poise: 18, type: 'lightning', kind: 'chain', dir: _c.subVectors(b.pos, a.pos).setY(0).lengthSq() > 1e-4 ? _c : null, push: 1.5, stop: 0.02, tejas: 2 }); }); at = best; src = null; }
  }
  /** The blow after a perfect recall. */
  _discharge(d, hit) { if (!this.empowered || hit.kind === 'discharge') return; this.empowered = 0; const C = this.G.combat, v = this.form === 'vajra', o = { source: C.self || 'player', team: 'player', dmg: Math.max(6, hit.dmg / (C.cfg.deal || 1) * TUNE.bonus), poise: 30, type: v ? 'lightning' : 'blunt', kind: 'discharge', dir: hit.dir, push: 3, stop: 0.09, tejas: 4, crit: false, point: hit.point }; if (C.alive(d)) C.hit(d, o); if (v) this._chain(d, hit.point, 12, 3); this._fx('shockwave', hit.point.clone(), { radius: 2.2, dur: 0.25, kind: v ? 'lightning' : 'dust', color: v ? [0.55, 0.75, 1] : [1, 0.9, 0.75] }); this.G.events.emit('vajra:discharge', { target: d, pos: hit.point }); }

  // ---- coming home ------------------------------------------------------------------------------------------------------------------------------------------------------------
  /** Call it back. From a wall it first shudders loose. `lost`: it was too far away to matter where from. */
  recall(lost) {
    const G = this.G, R = TUNE.recall; if (this.form === 'none' || (this.state !== 'stuck' && this.state !== 'flight')) return false; const H = this._hand(V3()), stuck = this.state === 'stuck', host = this.host; this.hits.clear(); this.pressed = null; this.warned = false;
    if (this.pos.distanceTo(H) > TUNE.leash) { _a.subVectors(this.pos, H).setLength(TUNE.leash * 0.8); this.pos.copy(H).add(_a); this.p0.copy(this.pos); } // it never takes longer because you walked away
    if (host) { this.hits.add(host); const C = G.combat; if (C?.alive(host) && host.team !== 'prop') { _a.subVectors(H, this.pos).setY(0); C.hit(host, { source: C.self || 'player', team: 'player', dmg: TUNE.tear.dmg, poise: TUNE.tear.poise, type: 'pierce', kind: 'tear', dir: _a.lengthSq() > 1e-4 ? _a.normalize().clone() : null, push: 2.6, stop: 0.02, tejas: 1, crit: false, point: this.pos.clone() }); } } this._leave(null);
    this.state = 'recall'; this.t = stuck && !lost ? 0 : R.tear; this.tearing = this.t < R.tear; this._plan(H); this.setTrail(false); this.flyS?.stop?.(0.05); this.flyS = null; this.eta = this._eta(); if (this.tearing) { this.shake0 = this.pos.clone(); this.shakeQ = this.quat.clone(); this._play('vajra_tear', { pos: this.pos }); } else this._leaveWall(); this._play('vajra_recall', { pos: G.player.pos }); if (!lost) this._reachOut(); G.events.emit('vajra:recall', { pos: this.pos.clone(), eta: this.eta }); return true;
  }
  /** Choose a curve: out along the way it went in, home from the outer side of the arm. Of a few shapes take the one that crosses the least stone. */
  _plan(H) {
    const c = this.curve, P = this.G.player, ph = this.G.physics; c.p0.copy(this.pos); c.u = 0; const to = _a.subVectors(H, this.pos), D = to.length() || 1e-3; to.multiplyScalar(1 / D); const side = _b.crossVectors(Y, to); if (side.lengthSq() < 1e-4) side.set(1, 0, 0); side.normalize(); _c.subVectors(this.pos, P.pos); const y = P.yaw || 0, sg = Math.sign(-(Math.cos(y) * side.x - Math.sin(y) * side.z)) || 1, m = D * clamp(0.55 + 2 / D, 0.55, 1.1); // sg: her right hand's side of the line
    const n = this.surface ? this.normal : null; let best = null, bw = Infinity; for (const [s, u, k] of [[0.55, 0.22, 1], [-0.55, 0.22, 1], [0.15, 0.8, 1], [1.05, 0.35, 1.15], [-1.05, 0.35, 1.15], [0.1, 1.5, 1.25]]) {
      const t0 = V3().copy(to).multiplyScalar(0.75).addScaledVector(side, sg * s).addScaledVector(Y, u); if (n && t0.dot(n) < 0.35) t0.addScaledVector(n, 0.6 - t0.dot(n)); t0.multiplyScalar(m * k); const t1 = V3().copy(to).multiplyScalar(0.9).addScaledVector(side, -sg * s * 0.95).addScaledVector(Y, -u * 0.55).multiplyScalar(m * k); let w = Math.abs(s) * 0.1 + u * 0.12, last = V3().copy(this.pos); if (n) last.addScaledVector(n, 0.15); const p = V3(); if (ph?.blocked) for (let i = 1; i <= 12; i++) { hermite(c.p0, t0, H, t1, i / 12, p); if (ph.blocked(last, p)) w += 1; last.copy(p); }
      if (w < bw) { bw = w; best = [t0, t1]; if (w < 0.09) break; } } c.t0.copy(best[0]); c.t1.copy(best[1]); let L = 0; const p = _c.copy(c.p0), q = _d; for (let i = 1; i <= 16; i++) { hermite(c.p0, c.t0, H, c.t1, i / 16, q); L += q.distanceTo(p); p.copy(q); } c.L = L; const R = TUNE.recall; c.v = R.v0; c.k = Math.max(1, this._time(L, R.v0) / R.max); c.walls = Math.floor(bw);
  }
  /** Seconds to cover s metres from speed v with the recall's acceleration. */
  _time(s, v) { const R = TUNE.recall, s1 = (R.v1 * R.v1 - v * v) / (2 * R.accel); return s <= 0 ? 0 : s < s1 ? (Math.sqrt(v * v + 2 * R.accel * s) - v) / R.accel : (R.v1 - v) / R.accel + (s - s1) / R.v1; }
  _eta() { const c = this.curve; return Math.max(0, TUNE.recall.tear - this.t) + this._time(c.L, c.v) / c.k; }
  _leaveWall() { this.tearing = false; this.surface && this._sparks(this.pos.clone().addScaledVector(this.normal, -this.half * 0.6), this.normal, this.surface, 0.8); this.surface = null; this.setTrail(true, true); this.flyS = this._loop('vajra_fly', { pos: this.pos, gain: 0.9 }); }
  _homing(h) {
    const G = this.G, R = TUNE.recall, c = this.curve, C = G.combat; this.t += h; this.eta = Math.max(0, this.eta - h); this._warnHand();
    if (this.tearing) { const k = Math.min(1, this.t / R.tear), w = k * k * 0.085; this.pos.copy(this.shake0).addScaledVector(this.normal, k * k * 0.07); this.quat.copy(this.shakeQ).premultiply(_q.setFromAxisAngle(this.wob.axis, Math.sin(this.t * 92) * w * 1.6)).premultiply(_q.setFromAxisAngle(_a.crossVectors(this.wob.axis, this.normal), Math.sin(this.t * 71) * w)); if (this.t >= R.tear) { this.pos.copy(this.shake0); c.p0.copy(this.pos); this._leaveWall(); } return; }
    const H = this._hand(_f); c.v = Math.min(R.v1, c.v + R.accel * h); let step = c.v * c.k * h; const from = _e.copy(this.pos); c.L = Math.max(0, c.L - step); // walk the curve by arc length; it bends with the hand, so it always ends in the palm
    for (let i = 0; i < 6 && step > 1e-5 && c.u < 1; i++) { const l = hermiteD(c.p0, c.t0, H, c.t1, c.u, _a).length() || 1e-3, s = Math.min(step, 0.35), du = s / l; hermiteD(c.p0, c.t0, H, c.t1, Math.min(1, c.u + du / 2), _a); c.u = Math.min(1, c.u + s / (_a.length() || 1e-3)); step -= s; } if (step > 0 && c.u < 1) c.u = Math.min(1, c.u + step / (hermiteD(c.p0, c.t0, H, c.t1, c.u, _a).length() || 1e-3));
    hermite(c.p0, c.t0, H, c.t1, c.u, this.pos); const end = c.u >= 1 || this.pos.distanceTo(H) < R.catch, near = this.pos.distanceTo(H), est = this._time(Math.max(near, c.L), c.v) / c.k; this.eta = end ? 0 : this.eta + (Math.max(this._rest(H), h * 0.5) - this.eta) * 0.5; if (!Number.isFinite(this.eta)) this.eta = est;
    // what it passes
    if (C?.ray) { _d.subVectors(this.pos, from); const l = _d.length(); if (l > 1e-5) { _d.multiplyScalar(1 / l); for (let n = 0; n < 8; n++) { const b = C.ray(from, _d, l, { r: R.hitR, skip: this.hits, props: true }); if (!b) break; this.hits.add(b.target); const F = TUNE.back[this.form]; C.hit(b.target, { source: C.self || 'player', team: 'player', dmg: F.dmg, poise: F.poise, type: 'slash', kind: 'recall', part: b.part, dir: _d.clone(), point: from.clone().addScaledVector(_d, b.distance), push: 3, stop: 0.035, shake: 0.12, tejas: 4, weapon: true }); if (this.state !== 'recall') return; } } }
    // it spins as it comes and settles grip first into the last third of a second
    const S = this.spin; S.a += h * 24; hermiteD(c.p0, c.t0, H, c.t1, Math.min(1, c.u), _a).normalize(); S.axis.crossVectors(Y, _a); if (S.axis.lengthSq() < 1e-4) S.axis.set(1, 0, 0); S.axis.normalize(); _q.setFromUnitVectors(Y, _a).premultiply(_r.setFromAxisAngle(S.axis, -S.a)); this.quat.slerp(_q, 1 - Math.exp(-26 * h)); const s = G.player.sockets?.handR; if (s && this.eta < 0.12) { s.getWorldQuaternion(_r); this.quat.slerp(_r, clamp(1 - this.eta / 0.12, 0, 1) * 0.55); }
    if (end) this._caught(H);
  }
  /** Seconds left on the curve from here. */
  _rest(H) { const c = this.curve; let L = 0; _b.copy(this.pos); for (let i = 1; i <= 6; i++) { hermite(c.p0, c.t0, H, c.t1, c.u + (1 - c.u) * i / 6, _c); L += _c.distanceTo(_b); _b.copy(_c); } return this._time(Math.max(0, L - TUNE.recall.catch), c.v) / c.k; }
  _warnHand() {
    const G = this.G; if (this.warned || this.eta > TUNE.recall.warn) return; this.warned = true; G.events.emit('vajra:incoming', { eta: this.eta }); this._reachOut();
  }
  /** The hand goes up the moment she calls, not when it is nearly there. A raised guard takes the arm back. */
  _reachOut() { const G = this.G, P = G.player; if (this.clips.reach && !this.clips.reach.done || G.combat?.busy || G.astra?.busy || P.guarding || P.alive === false) return; this.clips.reach = P.action?.('Recall_Reach', { layer: 'upper', kind: 'throw', loop: true, fade: 0.09, yields: true }) || null; }
  _caught(H) {
    const G = this.G, P = G.player; this.stats.caught++; this.state = 'hand'; this.cool = TUNE.cooldown; this.eta = 0; this.flyS?.stop?.(0.04); this.flyS = null; const perfect = this.pressed !== null && this.pressed <= TUNE.perfect && P.alive !== false; this.late = !perfect && this.pressed === null ? TUNE.late : 0; this.blend.t = 0; this.blend.dur = 0.07; this.blend.p.copy(this.pos); this.blend.q.copy(this.quat); this.hits.clear();
    this.clips.reach?.stop?.(0.08); this.clips.reach = null; if (!G.combat?.busy && !G.astra?.busy) P.action?.('Recall_Catch', { layer: 'upper', kind: 'throw', fade: 0.05, cancel: 0.1, cancelInto: ['attack', 'cast', 'guard'], yields: true }); this.setTrail(false); const at = H.clone(), d = _a.subVectors(H, this.p0).setY(0).lengthSq() > 1e-6 ? _a.normalize().clone() : new THREE.Vector3(0, 0, 1); this.caughtAt = at; this.caughtDir = d;
    if (G.combat?.cfg.stop > 0) G.time.hitstop?.((perfect ? 0.06 : 0.03) * G.combat.cfg.stop); G.events.emit('shake', { amp: perfect ? 0.26 : 0.15, freq: 19, dur: 0.2, dir: d }); this.glow = Math.max(this.glow, perfect ? 5 : 1.6); this._fx('burst', 'catch', { pos: at, dir: d, normal: d.clone().negate(), scale: perfect ? 1.4 : 0.8, form: this.form, perfect }); this._play('vajra_catch', { pos: at, gain: perfect ? 1 : 0.8 }); if (perfect) this._perfect(at); G.events.emit('vajra:catch', { perfect, pos: at });
  }
  _perfect(at) { this.empowered = TUNE.empower; this.late = 0; this.stats.perfect++; this.G.player?.addTejas?.(5); this._play('vajra_perfect', { pos: at }); this._fx('shockwave', at, { radius: 1.1, dur: 0.2, kind: this.form === 'vajra' ? 'lightning' : 'dust' }); }
  /** In the hand, now, without ceremony. */
  reset() { this._leave(null); this.pending = null; this.pressed = null; this.eta = 0; this.empowered = 0; this.flyS?.stop?.(0.05); this.flyS = null; this.setTrail(false); this.clips.reach?.stop?.(0.05); this.clips.aim?.stop?.(0.05); this.clips.reach = this.clips.aim = null; this.state = 'hand'; this.blend.t = 1; this.cool = 0; this.surface = null; this.hits.clear(); }

  // ---- buttons ----------------------------------------------------------------------------------------------------------------------------------------------------------------
  _buttons(h) {
    const G = this.G, P = G.player, I = G.input; if (!P?.pos || !I) return; if (this.cool > 0) this.cool -= h; if (this.late > 0) { this.late -= h; if (I.buffer('recall', 60)) { this._perfect(this._hand(V3())); G.events.emit('vajra:catch', { perfect: true, pos: this.caughtAt || P.pos, late: true }); } }
    if (this.form === 'none' || P.control === false || P.alive === false || G.cine?.playing) { this._unaim(); this.pending = null; return; }
    if (this.away) { this._unaim(); if (this.state === 'recall') { if (I.buffer('recall', 60) && this.pressed === null && this.t > 0.05) { this.pressed = this.eta; if (this.eta > TUNE.perfect) G.events.emit('vajra:early', { eta: this.eta }); } } else if (I.buffer('recall', 260) && (this.state === 'stuck' || this.t > 0.1)) this.recall(); return; }
    if (P.aiming && !this.pending) { if (this.state !== 'aim') { this.state = 'aim'; this.clips.aim = P.action?.('Throw_Aim', { layer: 'upper', kind: 'throw', loop: true, fade: 0.16 }) || null; } this._reticle(); if (I.buffer('throw', 220) || I.buffer('light', 220)) this._windup(); } else if (this.state === 'aim' && !this.pending) this._unaim();
    const W = this.pending; if (W) { W.t += h; this._reticle(); if (W.go || W.t >= W.at) { this.clips.aim = null; this.throwAt(); } }
  }
  _unaim() { if (this.state === 'aim') this.state = 'hand'; if (this.clips.aim) { this.clips.aim.stop?.(0.18); this.clips.aim = null; } }
  _windup() {
    this.G.input?.consume?.('light'); this.G.input?.consume?.('throw'); const P = this.G.player, i = P.animator?.info?.('Throw_Release'), hit = i?.hit ? i.hit[0] : TUNE.release, speed = clamp(hit / TUNE.release, 0.8, 2.2), W = (this.pending = { t: 0, at: hit / speed + 0.034, go: false }); this.clips.aim?.stop?.(0.06); this.clips.aim = null; P.action?.('Throw_Release', { layer: 'upper', kind: 'throw', force: true, fade: 0.05, speed, onHit: () => { W.go = true; } }); this._play('swing_heavy', { pos: P.pos, gain: 0.6 });
  }

  // ---- frame ------------------------------------------------------------------------------------------------------------------------------------------------------------------
  fixedUpdate(h) {
    if (!this.G.player?.pos) return; this._steps++; this.p0.copy(this.pos); this.q0.copy(this.quat); if (this.empowered > 0) this.empowered = Math.max(0, this.empowered - h); this._buttons(h);
    if (this.state === 'flight') this._flight(h); else if (this.state === 'recall') this._homing(h); else if (this.state === 'stuck') { this.t += h; const W = this.wob; W.v += (-W.a * 2600 - W.v * 13) * h; W.a += W.v * h; this._follow(); if (this.pos.distanceTo(this.G.player.pos) > TUNE.leash) this.recall(true); }
  }
  /** Ride on whatever it is stuck in. */
  _follow() { const t = this.host; if (!t) return; if (t._c?.gone || !this.G.combat?.alive(t)) { this._loose(); return; } if (this.anchor) { this.anchor.updateWorldMatrix(true, false); /* else it trails the body by one drawn frame */ _m.multiplyMatrices(this.anchor.matrixWorld, this.local); _m.decompose(this.pos, this.quat, _s); } else if (this.rel) this.pos.copy(t.pos).add(this.rel); }
  update(dt) {
    const L = this.light, k = this.form === 'vajra' ? 1 : 0; const want = this.form === 'none' ? 0 : (k ? 0.22 : 0) + this.charge01 * (k ? 2.6 : 0.7) + (this.empowered > 0 ? (k ? 2.4 : 1.1) : 0) + (this.away ? (k ? 1.6 : 0.12) : 0) + (this.G.astra?.rudra ? 2.2 : 0); this.glow += (want - this.glow) * (1 - Math.exp(-dt * (want > this.glow ? 14 : 6)));
    const n = this.glow * (k ? 0.88 + 0.12 * Math.sin(this.G.time.t * 37) * Math.sin(this.G.time.t * 23) : 1); if (L) L.intensity = this.object.visible ? Math.min(4, n) * (k ? 0.85 : 0.35) : 0; for (const { m, base } of this.mats?.[this.form] || []) { if (base.map) m.emissiveIntensity = base.i * (0.35 + Math.min(3, n)); else { m.emissive.setRGB(k ? 0.4 : 1, k ? 0.6 : 0.66, k ? 1 : 0.34); m.emissiveIntensity = Math.min(3, n) * (k ? 0.05 : 0.035); } /* without an emissive map only a breath of it, or the gold is lost */ }
  }
  /** Place the picture of the lodged weapon, with what is left of its quiver. */
  _pin() {
    const o = this.object, W = this.wob; _a.copy(this.pos); _q.copy(this.quat);
    if (Math.abs(W.a) + Math.abs(W.v) > 1e-3) { _b.set(0, 1, 0).applyQuaternion(_q).multiplyScalar(this.hinge); _c.copy(_a).add(_b); _r.setFromAxisAngle(W.axis, W.a); _q.premultiply(_r); _a.copy(_c).sub(_b.applyQuaternion(_r)); }
    o.quaternion.copy(_q); o.position.set(0, -this.mid, 0).applyQuaternion(_q).add(_a);
  }
  lateUpdate(dt) {
    const G = this.G, P = G.player, o = this.object, B = this.blend; if (!P) return; const hf = G.time.fixed || 1 / 60; this._acc = clamp(this._acc + dt - this._steps * hf, 0, hf); this._steps = 0; if (this.form === 'none') { G.combat?.postAnimation?.(); return; }
    if (this.state === 'hand' || this.state === 'aim') {
      const S = P.sockets || {}, busy = P.act?.kind === 'interact' && !P.act.handle?.done, want = (this._stow || busy) && S.back && !G.combat?.busy ? 1 : 0; this.stowed += clamp(want - this.stowed, -dt * 5, dt * 4); const s = S.handR; if (s) { s.updateWorldMatrix(true, false); s.matrixWorld.decompose(_a, _q, _s); } else { this._hand(_a); _q.setFromAxisAngle(Y, P.yaw || 0); }
      if (this.stowed > 0 && S.back) { S.back.updateWorldMatrix(true, false); S.back.matrixWorld.decompose(_b, _r, _s); const k = smooth(this.stowed); _a.lerp(_b, k); _a.y += Math.sin(k * Math.PI) * 0.12; _q.slerp(_r, k); }
      if (B.t < 1) { B.t = Math.min(1, B.t + dt / B.dur); const k = smooth(B.t); _b.set(0, -this.mid, 0).applyQuaternion(B.q).add(B.p); _a.lerpVectors(_b, _a, k); _q.slerpQuaternions(B.q, _q, k); } o.position.copy(_a); o.quaternion.copy(_q); this.quat.copy(_q); this.pos.set(0, this.mid, 0).applyQuaternion(_q).add(_a); this.p0.copy(this.pos); this.q0.copy(this.quat);
    } else {
      const k = clamp(this._acc / hf, 0, 1); if (this.state === 'stuck') this._follow(); if (this.state === 'stuck') this._pin(); else { _a.lerpVectors(this.p0, this.pos, k); _q.slerpQuaternions(this.q0, this.quat, k); o.quaternion.copy(_q); o.position.set(0, -this.mid, 0).applyQuaternion(_q).add(_a); }
    }
    o.updateMatrixWorld(true); if (this.light) this.light.pos.setFromMatrixPosition(this.tip.matrixWorld); G.combat?.postAnimation?.();
  }
  debugState() { const r = (v) => +v.toFixed(2); return { form: this.form, state: this.state, pos: this.pos.toArray().map(r), eta: r(this.eta), empowered: r(this.empowered), aim: this.state === 'aim' ? { target: this.aim.target?.id || null, dist: r(this.aim.distance) } : null, host: this.host?.id || null, standIn: !!this.standIn, ...this.stats }; }
}

// ================================================================================================================================================ until the model is there
/** Two plain bodies with the contract's proportions: the bone with its forked end, and the double-crowned thunderbolt. */
function standIn() {
  const group = new THREE.Group(), bone = new THREE.MeshStandardMaterial({ name: 'asthi_standin', color: 0xcdbb98, roughness: 0.62 }), gold = new THREE.MeshStandardMaterial({ name: 'vajra_standin', color: 0xd9a54a, roughness: 0.28, metalness: 1 }), wrap = new THREE.MeshStandardMaterial({ color: 0x5a3322, roughness: 0.9 }), add = (g, geo, mat) => { const m = new THREE.Mesh(geo, mat); m.castShadow = m.receiveShadow = true; g.add(m); return m; }, tube = (pts, r, seg = 28) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))), seg, r, 12);
  const lathe = (p) => new THREE.LatheGeometry(p.map(([x, y]) => new THREE.Vector2(x, y)), 24), asthi = new THREE.Group(); asthi.name = 'asthi'; add(asthi, lathe([[0, -0.32], [0.034, -0.31], [0.044, -0.285], [0.036, -0.25], [0.022, -0.2], [0.019, -0.1], [0.02, 0], [0.021, 0.14], [0.026, 0.26], [0.034, 0.33], [0.03, 0.37], [0, 0.39]]), bone); add(asthi, lathe([[0.0225, -0.09], [0.0245, -0.085], [0.0245, 0.085], [0.0225, 0.09]]), wrap);
  for (const s of [1, -1]) add(asthi, tube([[s * 0.01, 0.31, 0], [s * 0.052, 0.4, 0.004], [s * 0.05, 0.5, 0], [s * 0.022, 0.63, -0.004]], 0.0135), bone).scale.set(1, 1, 0.8);
  const vajra = new THREE.Group(); vajra.name = 'vajra'; add(vajra, lathe([[0, -0.1], [0.03, -0.1], [0.036, -0.085], [0.022, -0.07], [0.019, -0.03], [0.026, 0], [0.019, 0.03], [0.022, 0.07], [0.036, 0.085], [0.03, 0.1], [0, 0.1]]), gold); // grip with its lotus collars
  for (const s of [1, -1]) { const top = s > 0 ? 0.61 : -0.34, l = Math.abs(top) - 0.1; add(vajra, new THREE.ConeGeometry(0.016, l, 8).translate(0, l / 2, 0).rotateX(s > 0 ? 0 : Math.PI).translate(0, s * 0.1, 0), gold); for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2, c = Math.cos(a), n = Math.sin(a), at = (r, k) => [c * r, s * (0.1 + l * k), n * r]; add(vajra, tube([at(0.02, 0), at(0.062, 0.18), at(0.066, 0.42), at(0.035, 0.74), at(0.012, 0.93)], 0.0085, 24), gold); } }
  group.add(asthi, vajra); return { group, asthi, vajra };
}
