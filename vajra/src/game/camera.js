// G.cam: the third-person camera. Over-the-shoulder spring arm with collision, framings that follow the situation, and a clean hand-off to and from cutscenes.
//
//   yaw pitch (rad; yaw as for characters: 0 looks along +Z; pitch + looks up)   moveYaw (what "forward" on the stick means)   aimYaw aimPitch   mode   distance   settled
//   aimRay(out={origin,dir}) -> centre-of-screen ray      look(yaw, pitch, seconds=0)   recenter(seconds=.35)   cut() no smoothing next frame   nudge(yaw, pitch) recoil kick, springs back
//   shake({amp 0..1, freq, dur, pos?}) same as the 'shake' event      fovKick(degrees, seconds)
//   frame(hint | null)   hint {subject: Vector3 | Object3D | {pos, height}, distance (arm), height (of the pivot over her feet), side, fov, pitch, weight 0..1, ttl s, id}: a wish from bosses and arenas, also through the event 'cam:frame' (null or {off:true, id?} ends it). One with a ttl lies over the standing one and gives way to it again
//   G.camOverride = {pos:[x,y,z], target:[x,y,z] | quat:[x,y,z,w], fov?, roll?, blend? s}   someone else holds the camera (cinematics, photo, harness). When it is set to null we blend back; release(sec) sets how long.
// HEARS shake, cam:frame, encounter:start/end, enemy:alert, combat:hit, boss:start/end, player:land, player:teleport, player:attack, vajra:throw/catch, chapter:enter, cine:end, settings:changed.
// Settings: graphics.fov, accessibility.cameraShake, headBob, reducedMotion, gameplay.cameraFollow. Smoothing runs on real time, so hit-stop and slow motion never make the camera sticky.
import * as THREE from 'three';

/** Framings. dist behind the shoulder point, height of the pivot over the feet, side to the right, fov added to the player's setting, rest pitch. */
export const FRAMES = {
  explore: { dist: 3.7, height: 1.52, side: 0.42, fov: 0, rest: -0.13 }, sprint: { dist: 4.0, height: 1.46, side: 0.34, fov: 5, rest: -0.12 }, combat: { dist: 4.7, height: 1.72, side: 0.32, fov: 2.5, rest: -0.2 },
  lock: { dist: 4.4, height: 1.72, side: 0.55, fov: 2, rest: -0.16 }, aim: { dist: 1.65, height: 1.56, side: 0.56, fov: -11, rest: null }, guard: { dist: 3.4, height: 1.55, side: 0.45, fov: 0, rest: null }, dead: { dist: 5.2, height: 0.9, side: 0, fov: -4, rest: -0.5 },
};
export const LIMITS = { min: 0.6, radius: 0.22, pitchLo: -1.22, pitchHi: 0.95, aimLo: -1.0, aimHi: 1.05 };
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)), clamp = (x, a, b) => (x < a ? a : x > b ? b : x), ease = (k, dt) => 1 - Math.exp(-k * dt), smooth = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); }, D2R = Math.PI / 180, UP = new THREE.Vector3(0, 1, 0);
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _d = new THREE.Vector3(), _r = new THREE.Vector3(), _f = new THREE.Vector3(), _s = new THREE.Vector3(), _w = new THREE.Vector3(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _m = new THREE.Matrix4(), _e = new THREE.Euler(0, 0, 0, 'YXZ'), _hit = { point: new THREE.Vector3(), normal: new THREE.Vector3(), distance: 0, surface: '', id: null }, _g = { y: 0, normal: new THREE.Vector3(), surface: '', id: null };
/** Smooth noise, -1..1, different per lane. */
function noise(t, lane) { const i = Math.floor(t), f = t - i, u = f * f * (3 - 2 * f), h = (n) => { const x = Math.sin(n * 127.1 + lane * 311.7) * 43758.5453; return (x - Math.floor(x)) * 2 - 1; }; return h(i) + (h(i + 1) - h(i)) * u; }

export default class Cam {
  static id = 'cam';
  constructor(G) {
    this.G = G; this.yaw = Math.PI; this.pitch = -0.13; this.cur = { ...FRAMES.explore }; this.mode = 'explore'; this.len = FRAMES.explore.dist; this.sideK = 1; this.pivot = new THREE.Vector3(); this.pv = new THREE.Vector3(); this.pos = new THREE.Vector3(0, 2, 6); this.quat = new THREE.Quaternion(); this.fov = 50; this.fresh = true; this.idle = 9; this.hold = 0; this.occ = 0; this.lift = 0; this.combatT = 0; this.arena = false; this.hint = this.hintBase = null;
    this.quakes = Array.from({ length: 10 }, () => ({ amp: 0, dur: 1, t: 9, freq: 18, seed: 0 })); this.qi = 0; this.nt = 0; this.kick = { y: 0, p: 0, vy: 0, vp: 0 }; this.fk = { d: 0, t: 0, T: 1 }; this.ov = null; this.blend = { t: 1, T: 1, pos: new THREE.Vector3(), quat: new THREE.Quaternion(), fov: 50 }; this.nextBlend = null; this.lastOv = { pos: new THREE.Vector3(), quat: new THREE.Quaternion(), fov: 50 }; this.lookTo = null; this.distance = this.len; this.subj = new THREE.Vector3(); this.lockYaw = 0; this.trauma = 0; this.offs = [];
  }
  get moveYaw() { return this.yaw; } get aimYaw() { return this.yaw; } get aimPitch() { return this.pitch; } get settled() { return this.blend.t >= 1 && !this.G.camOverride; }
  _s(k, d) { const v = this.G.settings?.get(k); return v === undefined ? d : v; }
  _cfg() { const r = this._s('accessibility.reducedMotion', false); this.c = { fov: this._s('graphics.fov', 50), shake: this._s('accessibility.cameraShake', 1) * (r ? 0.35 : 1), bob: this._s('accessibility.headBob', 0.6) * (r ? 0 : 1), follow: this._s('gameplay.cameraFollow', 0.6), kick: r ? 0 : 1 }; }
  init() {
    this._cfg(); const on = (e, f) => this.offs.push(this.G.events.on(e, f)); on('settings:changed', () => this._cfg()); on('shake', (e) => this.shake(e)); on('cam:frame', (e) => { if (e && !e.off) this.frame(e); else if (!e?.id || !this.hint?.id || e.id === this.hint.id) this.frame(null); }); on('encounter:start', () => { this.arena = true; }); on('encounter:end', () => { this.arena = false; this.combatT = 1.5; }); on('enemy:alert', () => { this.combatT = Math.max(this.combatT, 5); }); on('combat:hit', () => { this.combatT = Math.max(this.combatT, 6); });
    on('boss:intro', () => { this.arena = true; }); on('boss:start', () => { this.arena = true; }); on('boss:end', () => { this.arena = false; this.frame(null); this.combatT = 2; }); on('player:teleport', () => { this.fresh = true; if (!this.G.camOverride) this.G.render?.requestCut?.(); }); on('player:spawn', () => { this.yaw = this.G.player?.yaw ?? this.yaw; this.pitch = -0.13; this.fresh = true; }); on('vajra:throw', () => { this.nudge(0, 0.012); this.fovKick(2, 0.25); }); on('vajra:catch', (e) => { this.nudge(0.006, -0.016); if (e?.perfect) this.fovKick(-2.5, 0.3); });
    on('player:dodge', (e) => { if (!e?.perfect) this.fovKick(1.8, 0.3); }); on('player:die', () => this.frame(null));
  }
  start() { const P = this.G.player; if (P) this.yaw = P.yaw; this.fresh = true; }

  // ---- verbs
  look(yaw, pitch = this.pitch, sec = 0) { if (sec > 0) this.lookTo = { y0: this.yaw, p0: this.pitch, y1: yaw, p1: pitch, t: 0, T: sec }; else { this.yaw = wrap(yaw); this.pitch = clamp(pitch, LIMITS.pitchLo, LIMITS.pitchHi); this.lookTo = null; } }
  recenter(sec = 0.35) { const P = this.G.player; if (P) this.look(P.yaw, FRAMES.explore.rest, sec); }
  cut() { this.fresh = true; this.blend.t = 1; this.G.render?.requestCut?.(); }
  nudge(y, p) { this.kick.vy += y * 26 * this.c.shake; this.kick.vp += p * 26 * this.c.shake; }
  fovKick(d, sec = 0.3) { if (!this.c.kick) return; this.fk.d = d; this.fk.t = 0; this.fk.T = sec; }
  frame(h) { if (!h) { this.hint = this.hintBase = null; return; } const n = { weight: 1, ...h, left: h.ttl ?? Infinity }; if (n.left === Infinity) this.hintBase = n; this.hint = n; } // one with a ttl lies on top of the standing one
  release(sec) { this.nextBlend = sec; }
  shake({ amp = 0.3, freq = 18, dur = 0.35, pos } = {}) { let k = clamp(amp, 0, 1.5); if (pos) { const d = Math.hypot((pos.x ?? pos[0]) - this.pos.x, (pos.y ?? pos[1]) - this.pos.y, (pos.z ?? pos[2]) - this.pos.z); k *= 1 / (1 + (d / 9) * (d / 9)); } if (k < 0.01) return; const q = this.quakes[(this.qi = (this.qi + 1) % this.quakes.length)]; q.amp = k; q.dur = Math.max(0.05, dur); q.t = 0; q.freq = clamp(freq, 2, 40); q.seed = this.qi * 7.7; }
  aimRay(out = { origin: new THREE.Vector3(), dir: new THREE.Vector3() }) { const c = this.G.camera; out.origin.setFromMatrixPosition(c.matrixWorld); const e = c.matrixWorld.elements; out.dir.set(-e[8], -e[9], -e[10]).normalize(); return out; }

  // ---- frame
  update() { // read the stick before anything moves this frame
    const G = this.G, I = G.input, P = G.player; if (!I || G.camOverride || G.paused) return; const l = I.axis('look'); if (P?.state === 'cinematic') return; if (l.x || l.y) { this.lookTo = null; this.yaw = wrap(this.yaw - l.x); this.pitch += l.y; this.idle = Math.abs(l.x) + Math.abs(l.y) > 2e-4 ? 0 : this.idle; this.mx = l.x; } else this.mx = 0;
    if (I.pressed('lockOn')) { const was = this._lk; if (!P?.lockTarget && !was) this.recenter(); } this._lk = !!P?.lockTarget;
  }
  _mode(P) { if (P.state === 'dead') return 'dead'; if (P.aiming) return 'aim'; if (P.lockTarget) return 'lock'; if (P.guarding && !(this.arena || this.combatT > 0)) return 'guard'; if (this.arena || this.combatT > 0) return 'combat'; return P.sprinting ? 'sprint' : 'explore'; }
  _subject(s, out) { if (!s) return null; let h = 1.7; if (s.isObject3D) out.setFromMatrixPosition(s.matrixWorld); else if (s.isVector3) { out.copy(s); h = 0; } else if (Array.isArray(s)) { out.fromArray(s); h = 0; } else if (s.pos) { out.copy(s.pos); h = s.height || 1.7; } else return null; this.subjH = h; return out; }

  lateUpdate(dtGame) {
    const G = this.G, P = G.player, cam = G.camera, dt = G.paused ? 0 : clamp(G.realDt ?? dtGame, 0, 0.1), O = G.camOverride;
    if (O) { this._override(O, dt); return; } if (this.ov) { const b = this.blend; b.pos.copy(this.lastOv.pos); b.quat.copy(this.lastOv.quat); b.fov = this.lastOv.fov; const sec = this.nextBlend ?? this.ov.blendOut ?? 1.1; this.nextBlend = null; this.ov = null; this.fresh = true; if (P) { _f.set(0, 0, -1).applyQuaternion(b.quat); const y = Math.atan2(_f.x, _f.z), far = b.pos.distanceTo(P.view.pos); if (far < 9 && Math.abs(wrap(y - P.yaw)) < 1.9) { this.yaw = y; this.pitch = clamp(Math.asin(clamp(_f.y, -1, 1)), -0.5, 0.25); } else { this.yaw = P.yaw; this.pitch = -0.13; } b.T = Math.max(0.01, far > 40 ? 0.01 : sec); b.t = sec > 0 && far <= 40 ? 0 : 1; if (b.t === 1) G.render?.requestCut?.(); } }
    if (!P?.view) return; if (dt === 0 && !this.fresh) { return; }
    this.idle += dt; this.combatT = Math.max(0, this.combatT - dt); const m = (this.mode = this._mode(P)), F = FRAMES[m], C = this.cur, k = ease(m === 'aim' ? 11 : this.pm === 'aim' ? 7 : 3.4, dt); if (m !== 'aim' && this.cur.fov > -2) this.pm = m; else if (m === 'aim') this.pm = 'aim';
    let dist = F.dist, height = F.height, side = F.side, fov = F.fov; const H = this.hint; if (H && Number.isFinite(H.left)) { H.left -= dt; if (H.left <= 0) this.hint = this.hintBase; } const locked = m === 'lock', S = locked ? this._subject(P.lockTarget, this.subj) : H && m !== 'aim' && m !== 'dead' ? this._subject(H.subject, this.subj) : null; let sd = 0;
    if (S) { sd = Math.hypot(S.x - P.view.pos.x, S.z - P.view.pos.z); const tall = this.subjH, rise = S.y + tall - P.view.pos.y; if (tall > 2.4 || rise > 4) { const need = clamp((rise - 1.6) * 0.4 + 5.5 / Math.max(3, sd), 0, 4.8); dist += need; height += clamp(rise * 0.06, 0, 0.9); fov += clamp((rise - 2.4) * 1.1, 0, 9); side += clamp(4.5 / Math.max(3, sd), 0, 1) * 0.5 + need * 0.12; } else if (locked) dist += clamp((3.2 - sd) * 0.25, 0, 0.6) + clamp((sd - 7) * 0.08, 0, 0.7); }
    if (H && m !== 'aim' && m !== 'dead') { const w = H.weight; if (H.distance) dist += (H.distance - dist) * w; if (H.height) height += (Math.min(3.4, H.height) - height) * w; if (H.fov) fov += (H.fov > 20 ? H.fov - this.c.fov : H.fov) * w; if (H.side !== undefined) side += (H.side - side) * w; }
    if (this.fresh) { C.dist = dist; C.height = height; C.side = side; C.fov = fov; } else { C.dist += (dist - C.dist) * k; C.height += (height - C.height) * k; C.side += (side - C.side) * k; C.fov += (fov - C.fov) * k; }
    this._steer(P, S, sd, F, H, dt, locked);
    // --- pivot: tight sideways, soft up and down (stairs, steps), faster when falling
    const V = P.view.pos, fall = !P.onGround && P.vel.y < -6; _a.copy(V); if (P.state === 'dead' && P.animator) { const h = P.animator.bone('DEF-hips'); if (h) { _b.setFromMatrixPosition(h.matrixWorld); _a.x = _b.x; _a.z = _b.z; } } if (this.fresh) { this.pivot.copy(_a); } else { const kh = ease(m === 'aim' ? 34 : 17, dt), kv = ease(fall ? 16 : P.onGround ? 8.5 : 6, dt); this.pivot.x += (_a.x - this.pivot.x) * kh; this.pivot.z += (_a.z - this.pivot.z) * kh; this.pivot.y += (_a.y - this.pivot.y) * kv; const lag = 0.55; this.pivot.y = clamp(this.pivot.y, _a.y - 0.4, _a.y + (fall ? 1.6 : 0.75)); const dx = this.pivot.x - _a.x, dz = this.pivot.z - _a.z, d = Math.hypot(dx, dz); if (d > lag) { this.pivot.x = _a.x + (dx / d) * lag; this.pivot.z = _a.z + (dz / d) * lag; } }
    this._arm(P, V, dt);
    // --- hand-held life, steps, shake
    this.nt += dt; const c = this.c, run = P.onGround ? clamp(P.speed / 7, 0, 1) : 0, ph = (P.animator?.lo?.phase || 0) * Math.PI * 4, aimK = m === 'aim' ? 0.35 : 1; let ry = noise(this.nt * 0.31, 1) * 0.0022 * c.bob * aimK, rp = noise(this.nt * 0.37, 2) * 0.002 * c.bob * aimK, rr = noise(this.nt * 0.23, 3) * 0.0022 * c.bob * aimK, ox = 0, oy = 0; oy += Math.sin(ph) * 0.011 * run * run * c.bob; ox += Math.sin(ph * 0.5) * 0.008 * run * run * c.bob; rr += Math.sin(ph * 0.5) * 0.0016 * run * c.bob;
    let tr = 0; for (let i = 0; i < this.quakes.length; i++) { const q = this.quakes[i]; if (q.t >= q.dur) continue; q.t += dt; const u = clamp(q.t / q.dur, 0, 1), e = q.amp * (1 - u) * (1 - u); tr += e; const n = q.t * q.freq * 0.62 + q.seed, z = Math.min(1, e) * c.shake; ry += noise(n, 11) * 0.028 * z; rp += noise(n, 12) * 0.03 * z; rr += noise(n * 0.8, 13) * 0.034 * z; ox += noise(n, 14) * 0.05 * z; oy += noise(n, 15) * 0.06 * z; } this.trauma = Math.min(1, tr);
    const K = this.kick; for (let i = 0, n = Math.max(1, Math.ceil(dt / 0.016)), h = dt / n; i < n; i++) { K.vy += (-220 * K.y - 24 * K.vy) * h; K.vp += (-220 * K.p - 24 * K.vp) * h; K.y += K.vy * h; K.p += K.vp * h; } this.fk.t += dt; const fk = this.fk.t < this.fk.T ? this.fk.d * Math.sin((this.fk.t / this.fk.T) * Math.PI) : 0;
    _e.set(this.vPitch + rp + K.p, this.yaw + Math.PI + ry + K.y, rr, 'YXZ'); this.quat.setFromEuler(_e); _r.set(1, 0, 0).applyQuaternion(this.quat); this.fov = clamp(c.fov + C.fov + fk, 25, 95);
    _s.copy(this.pos).addScaledVector(_r, ox * Math.min(1, this.len)); _s.y += oy * Math.min(1, this.len); const b = this.blend;
    if (b.t < 1) { b.t = Math.min(1, b.t + dt / b.T); const u = smooth(b.t); _s.lerpVectors(b.pos, _s, u); _q.slerpQuaternions(b.quat, this.quat, u); this._put(cam, _s, _q, b.fov + (this.fov - b.fov) * u); } else this._put(cam, _s, this.quat, this.fov);
    this.distance = cam.position.distanceTo(_w.copy(this.pivot).setY(this.pivot.y + C.height)); this.fresh = false;
  }
  _put(cam, p, q, fov) { if (!(p.x + p.y + p.z < 1e9 && p.x + p.y + p.z > -1e9) || !(q.x + q.y + q.z + q.w < 9)) { this.fresh = true; this.yaw = this.G.player?.yaw || 0; this.pitch = -0.13; this.pos.set(0, 2, 0); this.len = 2; return; } cam.position.copy(p); cam.quaternion.copy(q); if (Math.abs(cam.fov - fov) > 1e-3) { cam.fov = fov; cam.updateProjectionMatrix(); } cam.updateMatrixWorld(true); }

  /** Everything that turns the camera besides the player's hand. */
  _steer(P, S, sd, F, H, dt, locked) {
    if (this.lookTo) { const L = this.lookTo; L.t += dt; const u = smooth(L.t / L.T); this.yaw = wrap(L.y0 + wrap(L.y1 - L.y0) * u); this.pitch = L.p0 + (L.p1 - L.p0) * u; if (L.t >= L.T) this.lookTo = null; }
    else if (S && locked) { // keep both in frame: she on the left third, the enemy past her right shoulder; the stick can pull away and it eases back
      const V = P.view.pos, yT = Math.atan2(S.x - V.x, S.z - V.z), near = clamp(1.6 / Math.max(1, sd), 0, 0.5), want = wrap(yT + near * 0.55), free = this.idle < 0.35 ? 0.15 : 1; this.yaw = wrap(this.yaw + clamp(wrap(want - this.yaw) * ease(6.5 * free, dt), -4.5 * dt, 4.5 * dt)); this.pitch += (this._pitchFor(S, sd) - this.pitch) * ease(4.5 * free, dt);
    } else if (S && H && this.idle > 1.1) { const V = P.view.pos, yT = Math.atan2(S.x - V.x, S.z - V.z), k = ease(1.6 * H.weight, dt); if (sd > 1.5) this.yaw = wrap(this.yaw + wrap(yT - this.yaw) * k); this.pitch += ((H.pitch ?? this._pitchFor(S, sd)) - this.pitch) * k; }
    else if (this.mode !== 'aim' && P.state !== 'dead' && this.idle > 0.9 && P.speed > 1.2 && this.c.follow > 0) { // drift behind her while she runs; never when she runs at the camera
      const vy = Math.atan2(P.vel.x, P.vel.z), g = wrap(vy - this.yaw), a = Math.abs(g), k = Math.sin(Math.min(a, Math.PI)) * smooth((this.idle - 0.9) / 0.8) * clamp(P.speed / 5, 0, 1.3) * this.c.follow * (a > 2.5 ? 0 : 1); this.yaw = wrap(this.yaw + Math.sign(g) * Math.min(a, k * 1.35 * dt)); const n = P.body.normal, l = P.speed || 1, up = P.onGround ? -(n.x * P.vel.x + n.z * P.vel.z) / l : 0; this.slope = (this.slope || 0) + (up - (this.slope || 0)) * ease(1.6, dt); const rest = (F.rest ?? this.pitch) + clamp(this.slope * 0.34, -0.26, 0.16); this.pitch += (rest - this.pitch) * ease(0.85 * this.c.follow * smooth((this.idle - 1.4) / 1.2), dt);
    }
    const aim = this.mode === 'aim'; const lo = aim ? LIMITS.aimLo : LIMITS.pitchLo, hi = aim ? LIMITS.aimHi : LIMITS.pitchHi, p = clamp(this.pitch, lo, hi); this.pitch = Math.abs(p - this.pitch) < 0.02 || this.idle === 0 && Math.abs(p - this.pitch) < 0.05 ? p : this.pitch + (p - this.pitch) * ease(12, dt);
  }
  /** Pitch that puts the subject's top and her feet at equal margins. */
  _pitchFor(S, sd) { const V = this.G.player.view.pos, eye = V.y + this.cur.height + 0.5, d = sd + this.cur.dist, hi = Math.atan2(S.y + this.subjH - eye, Math.max(2, d)), lo = Math.atan2(V.y + 0.2 - eye, this.cur.dist), half = (this.fov * D2R) / 2; let p = hi > half * 0.8 ? (hi + lo) / 2 + (hi - lo > half * 1.7 ? (hi - lo - half * 1.7) * 0.5 : 0) : -0.16 + hi * 0.35; return clamp(p, -0.55, 0.62); }

  /** The arm: shoulder point, then back. Sphere casts keep it out of walls; whiskers start the pull-in early so nothing pops. */
  _arm(P, V, dt) {
    const Ph = this.G.physics, C = this.cur, R = LIMITS.radius, cp = Math.cos(this.pitch), sy = Math.sin(this.yaw), cy = Math.cos(this.yaw); _f.set(sy * cp, Math.sin(this.pitch), cy * cp); _r.set(-cy, 0, sy); const cast = (o, d, max, r = R) => { if (!Ph?.sphereCast || max < 1e-3) return max; const h = Ph.sphereCast(o, r, d, max, _hit); return h ? h.distance : max; };
    // the centre line of her body is always free space; walk out from it to the shoulder
    const base = _w.set(this.pivot.x, this.pivot.y + C.height, this.pivot.z), core = _a.set(V.x, V.y + 1.15, V.z); _d.subVectors(base, core); let l = _d.length(); if (l > 1e-3) { _d.multiplyScalar(1 / l); base.copy(core).addScaledVector(_d, cast(core, _d, l)); }
    const low = this.lift; if (low > 0.01) base.y += cast(base, UP, low); const want = C.side * clamp(this.len / 1.6, 0.25, 1); let side = want; if (want > 0.01) { const free = cast(base, _r, want + 0.12) - 0.12; if (free < want) { _d.copy(_r).negate(); const other = cast(base, _d, want + 0.12) - 0.12; side = other > free + 0.25 && free < 0.1 ? -Math.min(other, want * 0.7) : Math.max(0, free); } } this.sideK += (side - this.sideK) * (this.fresh ? 1 : ease(Math.abs(side) < Math.abs(this.sideK) ? 22 : 5, dt)); const sk = this.sideK; const lim = sk >= 0 ? cast(base, _r, sk + 0.02) : cast(base, _d.copy(_r).negate(), -sk + 0.02); const shoulder = _b.copy(base).addScaledVector(_r, sk >= 0 ? Math.min(sk, lim) : Math.max(sk, -lim));
    _d.copy(_f).negate(); const D = C.dist; let free = cast(shoulder, _d, D), soft = free, held = false; // hard limit straight back
    if (free < D - 0.05 && Ph?.sphereCast) { // a pillar rather than a wall? Then look past it for a moment and swing round instead of lunging in
      const end = _s.copy(shoulder).addScaledVector(_d, D), clear = !Ph.overlapCapsule || !Ph.overlapCapsule(_v2.copy(end).setY(end.y - 0.3), 0.3, 0.6, _hit), back = clear ? cast(end, _f, D) : 0, thick = D - free - back; const p = clear && back > 0.4 && thick < 1.15 ? this._whisker(shoulder, 0.3, D, cast) : 0, n = p || (clear && back > 0.4 && thick < 1.15) ? this._whisker(shoulder, -0.3, D, cast) : 0; const W = this.turn || 0, open = W > 0.35 ? p : W < -0.35 ? n : Math.max(p, n); if (open > D * 0.8 && !this.fresh && this.len > free + R) { this.occ += dt; if (this.occ < 0.8) { held = true; free = soft = Math.min(D, this.len + 0.02); if (this.occ > 0.12 && Math.abs(this.mx || 0) < 1e-4 && Math.max(p, n) > D * 0.8) this.yaw = wrap(this.yaw + (p >= n ? 1 : -1) * 0.9 * dt * (this.mode === 'aim' ? 0 : 1)); } } else this.occ = Math.max(0, this.occ - dt); } else this.occ = Math.max(0, this.occ - dt * 2);
    if (free >= D - 0.05 && !this.fresh) { const p = this._whisker(shoulder, 0.22, D, cast), n = this._whisker(shoulder, -0.22, D, cast); soft = Math.min(D, 0.45 * D + 0.55 * Math.min(p, n)); }
    this.turn = (this.turn || 0) + ((dt > 0 ? -(this.mx || 0) / dt : 0) - (this.turn || 0)) * ease(18, dt); let pre = D; if (Math.abs(this.turn) > 0.35 && !this.fresh) { pre = this._whisker(shoulder, clamp(this.turn * 0.24, -1, 1), D, cast); if (pre < free - 0.3) soft = Math.min(soft, pre + 0.3); else pre = D; }
    if (P.speed > 1 && !this.fresh && Ph?.sphereCast) { const t = 0.26, a = _v2.copy(shoulder); _v3.set(P.vel.x, 0, P.vel.z).multiplyScalar(t); const l = _v3.length(); _v3.multiplyScalar(1 / l); a.addScaledVector(_v3, cast(shoulder, _v3, l)); const f = cast(a, _d, D); if (f < free - 0.3) { pre = Math.min(pre, f); soft = Math.min(soft, f + 0.25); } } this.pre = pre; // where she will be in a quarter of a second
    const target = Math.min(free, soft); if (this.fresh) { this.len = free; this.hold = 0; } else if (free < this.len - 2e-3) { this.len = Math.max(free, this.len - Math.max(9, (this.len - free) * 26) * dt); this.len = Math.min(this.len, free + 0.02); this.hold = 0.22; } else if (target < this.len) { this.len += (target - this.len) * ease(this.pre < D ? 11 : 3.2, dt); this.hold = 0.12; } else if ((this.hold -= dt) <= 0) this.len += Math.min((target - this.len) * ease(3.4, dt), 5.5 * dt); // in at once, out gently
    this.lift += ((1 - smooth(this.len / 1.15)) * 0.72 - this.lift) * (this.fresh ? 1 : ease(this.len < 1 ? 16 : 8, dt)); this.pos.copy(shoulder).addScaledVector(_d, Math.max(0, this.len)); this.vPitch = this.pitch - this.lift * 0.55; // squeezed against a wall it climbs and looks down past her
    if (held && Ph?.overlapCapsule?.(_v2.copy(this.pos).setY(this.pos.y - 0.1), 0.1, 0.2, _hit)) { this.occ = 2; held = false; }
    if (!held && this.len < 2.2) this._sight(V, this.pos, cast);
    this.gap = this.pos.distanceTo(_a.set(V.x, V.y + 1.45, V.z)); if (this.gap < LIMITS.min) this._room(V, cast);
    const hide = this.gap < (this.hidden ? 0.78 : 0.68) && this.mode !== 'aim'; if (hide !== !!this.hidden) { this.hidden = hide; P.bodyView?.setNear?.(hide); } const T = this.G.world?.terrain; if (T?.heightAt && !T.holeAt?.(this.pos.x, this.pos.z)) { const y = T.heightAt(this.pos.x, this.pos.z) + 0.2; if (this.pos.y < y && V.y > y - 2.5) this.pos.y = y; }
  }
  /** Pull p to where a clear line from her chest ends. */
  _sight(V, p, cast) { const c = _v2.set(V.x, V.y + 1.15, V.z); _v3.subVectors(p, c); const l = _v3.length(); if (l < 1e-3) return; _v3.multiplyScalar(1 / l); const k = cast(c, _v3, l, 0.1); if (k < l - 1e-3) p.copy(c).addScaledVector(_v3, k); }
  /** No room behind her: look for the nearest free spot that keeps the minimum distance, starting with the one used last. */
  _room(V, cast) {
    const need = LIMITS.min + 0.03, head = _a.set(V.x, V.y + 1.45, V.z); let best = this.gap, pick = -1; _room0.copy(this.pos); const a0 = Math.atan2(this.pos.x - head.x, this.pos.z - head.z);
    for (let i = -1; i < 14 && best < need - 0.01; i++) { const k = i < 0 ? this.spot ?? 0 : i, up = k === 1 || k === 3 ? 0.75 : k === 0 ? 0.25 : k === 2 ? 1.4 : k > 8 ? 0.5 : 0, a = a0 + (k < 4 ? 0 : (k % 2 ? 1 : -1) * Math.ceil((k - 3) / 2) * 0.6); _room1.set(head.x + Math.sin(a) * Math.cos(up) * need, head.y + Math.sin(up) * need, head.z + Math.cos(a) * Math.cos(up) * need); this._sight(V, _room1, cast); const g = _room1.distanceTo(head); if (g > best) { best = g; pick = k; _room0.copy(_room1); } }
    if (pick >= 0) { this.pos.copy(_room0); this.spot = pick; } this.gap = best;
  }
  _whisker(o, a, D, cast) { const c = Math.cos(a), s = Math.sin(a); _v3.set(_d.x * c + _d.z * s, _d.y, _d.z * c - _d.x * s); return cast(o, _v3, D, 0.12); }

  _override(O, dt) { // a cutscene, photo mode or the harness holds the camera; we only place it, and remember where it was
    const cam = this.G.camera, L = this.lastOv; const P = O.pos, first = !this.ov; if (first && O.blend) { const b = this.blend; b.pos.copy(cam.position); b.quat.copy(cam.quaternion); b.fov = cam.fov; b.t = 0; b.T = O.blend; } else if (first) this.blend.t = 1; this.ov = O; if (!P) { L.pos.copy(cam.position); L.quat.copy(cam.quaternion); L.fov = cam.fov; return; } if (P.isVector3) L.pos.copy(P); else L.pos.set(P[0], P[1], P[2]);
    if (O.quat) { if (O.quat.isQuaternion) L.quat.copy(O.quat); else L.quat.fromArray(O.quat); } else if (O.target) { const t = O.target; _v2.set(t.x ?? t[0], t.y ?? t[1], t.z ?? t[2]); _m.lookAt(L.pos, _v2, UP); L.quat.setFromRotationMatrix(_m); if (O.roll) L.quat.multiply(_q2.setFromAxisAngle(_v3.set(0, 0, 1), O.roll)); } L.fov = O.fov || cam.fov;
    let tr = 0; for (const q of this.quakes) if (q.t < q.dur) { q.t += dt; const u = clamp(q.t / q.dur, 0, 1), e = Math.min(1, q.amp * (1 - u) * (1 - u)) * this.c.shake * (O.shake ?? 0.6); tr += e; const n = q.t * q.freq * 0.62 + q.seed; _e.set(noise(n, 12) * 0.02 * e, noise(n, 11) * 0.02 * e, noise(n, 13) * 0.024 * e); L.quat.multiply(_q2.setFromEuler(_e)); } this.trauma = Math.min(1, tr);
    const b = this.blend; if (b.t < 1) { b.t = Math.min(1, b.t + dt / b.T); const u = smooth(b.t); _s.lerpVectors(b.pos, L.pos, u); _q.slerpQuaternions(b.quat, L.quat, u); this._put(cam, _s, _q, b.fov + (L.fov - b.fov) * u); } else this._put(cam, L.pos, L.quat, L.fov); this.pos.copy(cam.position);
  }
  debugState() { const r = (x) => +x.toFixed(3); return { mode: this.G.camOverride ? 'override' : this.mode, yaw: r(this.yaw), pitch: r(this.pitch), len: r(this.len), dist: r(this.distance), fov: r(this.fov), pos: this.G.camera.position.toArray().map(r), trauma: r(this.trauma), hint: this.hint?.id || !!this.hint, side: r(this.sideK), lift: r(this.lift) }; }
  dispose() { for (const f of this.offs) f(); }
}
const _room0 = new THREE.Vector3(), _room1 = new THREE.Vector3(), _v2 = new THREE.Vector3(), _v3 = new THREE.Vector3();
