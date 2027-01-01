// The visible Arani: model or stand-in, sockets, and everything that happens to the pose after the Animator: lean, look, breath, feet, cloth and hair, face, grime.
// Player calls: load() update(dt, ahead) lateUpdate(dt) reset() step(foot, speed) land(k) footPos(foot, out). Others use player.sockets, player.lookAt(), player.expression().
import * as THREE from 'three';
import { Animator } from '../anim.js';
import { figure, hangArms } from './figure.js';
import Springs from './springs.js';
import FootIK from './ik.js';
import Face from './face.js';
import CharacterMaterials from './materials.js';
import Levels from './lod.js';
import Grip from './grip.js';
const _v = new THREE.Vector3(), clamp = (x, a, b) => (x < a ? a : x > b ? b : x), wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const ikOpts = { weight: 1, speed: 0 }, grime = { surface: '', speed: 0, exertion: 0, inWater: false };

export default class Body {
  constructor(G, player) { this.G = G; this.p = player; this.sockets = {}; this.lookTarget = null; this.lk = { yaw: 0, pitch: 0, vy: 0, vp: 0 }; this.lean = { p: 0, r: 0, vp: 0, vr: 0 }; this.pv = new THREE.Vector3(); this.acc = new THREE.Vector3(); this.nod = 0; this.talk = 0; this.fwd = new THREE.Vector3(0, 0, 1); this.dip = 0; this.dipV = 0; this.air = 0; this.standIn = true; }
  async load() {
    const G = this.G; let m = null; try { m = await G.assets?.model?.('hero_arani'); } catch (e) { console.warn('[body]', e.message); } if (!m || m.placeholder) m = figure(); else this.standIn = false; let clips; try { clips = await G.assets?.clips?.('anim_humanoid'); const j = await G.assets?.json?.('models/anim_events'); this.events = j; } catch { /* stand-ins cover it */ }
    this._use(m, clips);
  }
  _use(m, clips) {
    const G = this.G, P = this.p; this.model?.removeFromParent(); this.model = m; P.root.add(m); P.root.updateMatrixWorld(true); this.animator = new Animator(G, m, { clips: clips?.size ? clips : m.animations?.length > 5 ? m.animations : clips, events: this.events }); if (!clips?.size && !(m.animations?.length > 5)) hangArms(this.animator);
    const find = (n) => this.animator.bone(n) || m.getObjectByName(n), S = this.sockets; for (const [k, n, b] of [['handR', 'socket_hand_R', 'DEF-handR'], ['handL', 'socket_hand_L', 'DEF-handL'], ['back', 'socket_back', 'DEF-spine003'], ['hip', 'socket_hip', 'DEF-hips']]) { let o = find(n); if (!o) { o = new THREE.Object3D(); o.name = n; const q = find(b); (q || m).add(o); if (/hand/.test(n)) { o.position.set(0, 0.08, 0.01); o.rotation.x = Math.PI / 2; } } S[k] = o; }
    try { this.grip = this.standIn ? null : new Grip(P.root, this.animator, S.handR); } catch (e) { this.grip = null; console.warn('[body] grip', e.message); }
    const hb = this.head = this.animator.bone('DEF-head'); if (hb) { P.root.getWorldQuaternion(_q); this.fwd.set(0, 0, 1).applyQuaternion(_q).applyQuaternion(hb.getWorldQuaternion(_q).invert()); }
    m.traverse((o) => { if (o.isSkinnedMesh) { o.frustumCulled = false; o.castShadow = o.receiveShadow = true; } }); this.grime = new CharacterMaterials(G, m); this.springs = new Springs(G, P.root, this.animator); this.ik = new FootIK(G, P.root, this.animator); this.face = new Face(G, m); this.meshes = []; m.traverse((o) => { if (o.isMesh) this.meshes.push(o); }); this.levels = m.lod1?.length ? new Levels(m.lod1, 1.7) : null;
  }
  reset() { this.springs?.reset(); this.ik?.reset(); this.pv.copy(this.p.vel); this.acc.set(0, 0, 0); }
  footPos(f, out) { const b = this.animator.bone('DEF-toe' + f) || this.animator.bone('DEF-foot' + f); if (!b) return out.copy(this.p.view.pos); out.setFromMatrixPosition(b.matrixWorld); return out; }
  step(f, speed) { if (speed > 3) this.dipV -= 0.12; }
  land(k) { this.dipV -= 1.1 * k; this.springs?.kick(0, -1.5 * k, 0); this.grime?.soil(0.02 * k); }
  /** How far down the clip itself hangs her head, and how much of that to take back: fighters' idles stare at the floor. */
  _level(dt, dash) { let t = 0; if (this.head && !dash && !this.p.act && !this.p.upper && this.p.state !== 'cinematic' && this.p.onGround) { _v.copy(this.fwd).applyQuaternion(this.head.getWorldQuaternion(_q)); t = clamp(-(Math.asin(clamp(-_v.y, -1, 1)) - this.animator.overlay.headPitch) * 0.8, -0.34, 0.1); } this.nod += (t - this.nod) * (1 - Math.exp(-dt * 4)); return this.nod; }
  /** Where should she look? World point or null. */
  _look(out) {
    const P = this.p, t = this.lookTarget || (P.lockTarget?.alive !== false && P.lockTarget) || null; if (t) { if (t.isObject3D) out.setFromMatrixPosition(t.matrixWorld); else if (t.isVector3) out.copy(t); else if (t.pos) { out.copy(t.pos); out.y += (t.height || 1.6) * 0.82; } else return 0; return 1; }
    if (P.state === 'cinematic' || !P.alive) return 0; const it = this.G.world?.triggers?.prompt?.at?.(); if (it) { out.copy(it); return 0.85; } const c = this.G.cam; if (!c || this.G.camOverride) return 0; const y = c.yaw ?? P.yaw, q = c.pitch ?? 0; out.set(Math.sin(y) * Math.cos(q), Math.sin(q), Math.cos(y) * Math.cos(q)).multiplyScalar(20).add(P.view.pos); out.y += 1.5; return P.aiming ? 1 : P.speed < 0.3 ? 0.55 : 0.3;
  }
  update(dt, ahead) {
    const P = this.p, an = this.animator, O = an.overlay, s = Math.sin(P.view.yaw), c = Math.cos(P.view.yaw), v = P.vel; if (dt > 0) {
      // lean: into acceleration, into turns, and a little into the slope
      const k = 1 - Math.exp(-dt * 9); this.acc.x += ((v.x - this.pv.x) / dt - this.acc.x) * k; this.acc.z += ((v.z - this.pv.z) / dt - this.acc.z) * k; this.pv.copy(v); const dash = P.state === 'dodge' || P.state === 'roll' || !P.alive || P.state === 'knockdown', af = dash ? 0 : this.acc.x * s + this.acc.z * c, ar = dash ? 0 : this.acc.x * c - this.acc.z * s; const n = P.body.normal, sl = P.onGround ? -(n.x * s + n.z * c) : 0; // + uphill
      const tp = clamp(af * 0.0085, -0.14, 0.17) + clamp(sl * 0.16, -0.08, 0.14) * Math.min(1, P.speed) + (P.aiming ? -(this.G.cam?.pitch || 0) * 0.55 : 0), tr = -clamp(ar * 0.0095, -0.2, 0.2); spring(this.lean, 'p', 'vp', tp, 90, dt); spring(this.lean, 'r', 'vr', tr, 80, dt); O.pitch = this.lean.p; O.roll = this.lean.r;
      const w = this._look(_v); let ty = 0, tpz = 0; if (w > 0) { const hx = _v.x - P.view.pos.x, hz = _v.z - P.view.pos.z, hy = _v.y - (P.view.pos.y + 1.52), d = Math.hypot(hx, hz) || 1e-3, y = wrap(Math.atan2(hx, hz) - P.view.yaw); const lim = Math.abs(y) > 2.1 ? 0 : 1; ty = clamp(y, -1.15, 1.15) * w * lim; tpz = -clamp(Math.atan2(hy, d), -0.55, 0.6) * w * lim; } if (P.act || dash) { ty *= 0.35; tpz *= 0.35; }
      spring(this.lk, 'yaw', 'vy', ty, 60, dt); spring(this.lk, 'pitch', 'vp', tpz, 60, dt); const nod = this._level(dt, dash), sp = this.face.jaw; this.talk += (sp - this.talk) * (1 - Math.exp(-dt * 3)); this.tt = (this.tt || 0) + dt; O.headYaw = this.lk.yaw + this.talk * 0.05 * Math.sin(this.tt * 1.7); O.headPitch = this.lk.pitch + nod + this.talk * 0.07 * Math.sin(this.tt * 3.1 + Math.sin(this.tt * 1.3)); O.breath = P.alive ? 0.35 + P.exertion * 1.3 : 0; O.breathRate = 0.25 + P.exertion * 0.55; this.dipV += (-170 * this.dip - 20 * this.dipV) * dt; this.dip = clamp(this.dip + this.dipV * dt, -0.16, 0.05);
      if (P.act?.kind === 'attack' && this.face.name === 'calm') this.face.set('effort', 0.8, 0.35); this.face.update(dt, P.exertion); grime.surface = P.body.surface; grime.speed = P.speed; grime.exertion = P.exertion; grime.inWater = P.body.surface === 'water'; this.grime.update(dt, grime);
      if (P.state === 'roll' && P.onGround) this.grime.soil(dt * 0.12);
    }
    an.pose(ahead, dt);
  }
  lateUpdate(dt) {
    const P = this.p, an = this.animator; if (Math.abs(this.dip) > 1e-4 && P.onGround) { const h = an.bone('DEF-hips'); if (h) { _v.set(0, this.dip, 0); h.parent.getWorldQuaternion(_q).invert(); h.position.add(_v.applyQuaternion(_q)); } }
    const W = this.G.vajra, held = W && W.form !== 'none' && !W.away && !(W.stowed > 0.3); if (dt > 0 || this.grip?.w > 0) this.grip?.hold(held ? 1 : 0, dt);
    P.root.updateMatrixWorld(true); const full = P.state === 'roll' || P.state === 'dodge' || P.state === 'knockdown' || P.state === 'jump' || P.state === 'fall' || !P.onGround; ikOpts.weight = full ? 0 : P.state === 'dead' ? 0 : P.puppet ? 0.7 : 1; ikOpts.speed = P.speed; if (dt > 0 || this.ik.w > 0) this.ik.update(dt, ikOpts); if (dt > 0 || this.grip?.b > 0) this.grip?.brace(held && P.guarding ? 1 : 0, dt, W?.form === 'vajra' ? 0.2 : 0.165, W?.form === 'vajra' ? 0.072 : 0.02); this.springs.update(dt); this.levels?.update(this.G);
  }
  attach(o, socket = 'handR') { this.sockets[socket]?.add(o); return o; }
  setVisible(k) { this.shown = !!k; if (this.model) this.model.visible = this.shown && !this.near; }
  /** The camera is inside her head room (a wall behind her back): do not draw her over the whole screen. */
  setNear(k) { this.near = k; if (this.model) this.model.visible = this.shown !== false && !k; }
  debugState() { return { model: this.standIn ? 'stand-in' : 'hero_arani', springs: this.springs?.debugState(), ik: this.ik?.debugState(), look: [+this.lk.yaw.toFixed(2), +this.lk.pitch.toFixed(2)], dust: +(this.grime?.dust || 0).toFixed(2), wet: +(this.grime?.wet || 0).toFixed(2), level: this.levels?.level, kinds: [...new Set(this.grime?.list.map((e) => e.kind))] }; }
}
const _q = new THREE.Quaternion();
function spring(o, x, v, goal, k, dt) { const n = dt > 0.02 ? Math.ceil(dt / 0.02) : 1, h = dt / n; for (let i = 0; i < n; i++) { o[v] += (k * (goal - o[x]) - 2 * Math.sqrt(k) * o[v]) * h; o[x] += o[v] * h; } }
