// Moves a humanoid enemy's bones. Two back ends behind one interface: clips through src/game/anim.js when the clip exists, otherwise hand-keyed poses solved on the rig (poses.js + rig.js)
// with feet that are planted in the world and step when the body leaves them behind. Switching between the two is cross-faded on the bones.
//   gait(speed, angle)            standing and travelling; angle = direction of travel relative to the facing, + = left
//   loop(name)  shot(name, dur)   states and one-shots, stretched to dur seconds      attack(name) then clock(u) every tick: 0..1 wind-up, 1..2 blow, 2..3 recovery
//   look(yaw, pitch)              flinch(x, z, k) recoil along a direction in body axes      tick(h) in fixedUpdate, pose(dt) once per frame
//   onStep(foot, x, z)            when a foot lands
import { Quaternion } from 'three';
import { F, NP, Rig, BONE, euler } from './rig.js';
import { CLIPS, sample } from './poses.js';
const hypot = (x, y, z = 0) => Math.sqrt(x * x + y * y + z * z); // Math.hypot is not inlined and leaves garbage
const { sin, cos, exp, abs, min, max, PI } = Math, smooth = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t)), wrap = (a) => a - 2 * PI * Math.floor((a + PI) / (2 * PI)), clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const A = new Float32Array(NP), B = new Float32Array(NP), qf = new Quaternion();
// gait feel: cycle seconds at rest speed and at a run, step height, hips bob, drag of the left leg, sway
const GAIT = { Husk: { c0: 1.18, c1: 0.56, v1: 3.5, lift: 0.13, drag: 0.55, bob: 0.035, sway: 0.035, arm: 0.16, jerk: 1, side: 0.13, home: 0.02 }, Brute: { c0: 1.35, c1: 0.62, v1: 8, lift: 0.12, drag: 0, bob: 0.03, sway: 0.05, arm: 0.12, jerk: 0.12, side: 0.2, home: 0 } };

export class Motion {
  constructor(e, root, animator, set, seed) {
    this.e = e; this.root = root; this.set = set; this.rig = new Rig(root); this.an = animator || null; this.g = GAIT[set] || GAIT.Husk; this.seed = seed; this.t = seed * 10; this.lod = 0; this.wait = 0;
    this.P = new Float32Array(NP); this.T = new Float32Array(NP); this.from = new Float32Array(NP); this.fade = 1; this.fadeT = 1; this.name = null; this.mode = 'gait'; this.u = 0; this.dur = 1; this.speed = 0; this.angle = 0; this.phase = seed; this.h = null; this.clipMode = false; this.lookYaw = 0; this.lookPitch = 0; this.ly = 0; this.lp = 0;
    this.fl = { x: 0, z: 0, vx: 0, vz: 0 }; this.feet = [0, 1].map(() => ({ x: 0, y: 0, z: 0, yaw: 0, sx: 0, sy: 0, sz: 0, syaw: 0, k: 1, d: 0.2, air: 0, pitch: 0 })); this.placed = false; this.onStep = null; this.loco = { idle: `${set}_Idle`, walk: `${set}_Walk`, run: this.has(`${set}_Run`) ? `${set}_Run` : null, sprint: null }; this.locoOpt = { strafeAngle: 0, turn: 0 };
    const n = this.rig.ok ? this.rig.bones.length : 0; this.snap = Array.from({ length: n }, () => new Quaternion()); this.snapY = 0; this.mix = 0; this.squash = 0; if (this.an && this.rig.ok) for (const c of ['Idle', 'Walk', 'Run', 'Atk_A', 'Atk_B', 'Lunge', 'Slam', 'Sweep', 'Charge', 'Hurt', 'Stagger', 'Death', 'Crawl', 'CrawlAtk']) if (this.has(`${set}_${c}`)) this.an.warm([`${set}_${c}`]);
    if (this.rig.ok && !this.has(`${set}_Idle`)) this.rig.grip(1, set === 'Brute' ? 0.8 : 0.35); sample(CLIPS[`${set}_Idle`], seed * 3, this.P); if (this.an) { this.an.on('step', (c, d) => { if (this.clipMode && this.mode === 'gait') this.onStep?.(d.foot === 'R' ? 0 : 1, this.e.pos.x, this.e.pos.z); }); }
  }
  has(n) { return !!(n && this.an && this.an.has(n)); }

  // ---- control
  gait(speed, angle = 0, turn = 0) { this.speed = speed; this.angle = angle; if (this.mode !== 'gait') this._begin('gait', null, 0.22); this.locoOpt.strafeAngle = angle; this.locoOpt.turn = turn; }
  loop(name, fade = 0.25) { if (this.mode === 'loop' && this.name === name) return; this._begin('loop', name, fade); this.u = 0; }
  shot(name, dur, fade = 0.12) { this._begin('shot', name, fade); this.u = 0; this.dur = dur || CLIPS[name]?.dur || 1; }
  attack(name, fade = 0.1) { this._begin('attack', name, fade); this.u = 0; const i = this.has(name) ? this.an.info(name) : null; this.map = i ? [0, i.hit ? i.hit[0] : i.dur * 0.35, i.hit ? i.hit[1] : i.dur * 0.55, i.dur] : null; }
  clock(u) { if (this.clipMode && this.rig.ok && abs(u - this.u) > 0.15) { this._snap(); this.mix = 1; this.mixRate = 7; } this.u = u; } // a jump along the clip (a charge cut short) is faded, not popped
  _begin(mode, name, fade) {
    const clip = mode === 'gait' ? this.has(this.loco.idle) : this.has(name); if (clip !== this.clipMode && this.rig.ok) { this._snap(); this.mix = 1; this.mixRate = 1 / max(0.08, fade); if (!clip) this.placed = false; }
    this.from.set(this.P); this.fade = 0; this.fadeT = max(0.02, fade); this.mode = mode; this.name = name; if (this.h && (clip || !this.clipMode)) this.h.stop(fade); else if (this.h) this.h.stop(0); this.h = null; this.clipMode = clip;
    if (clip && mode !== 'gait') this.h = this.an.play(name, { fade, loop: mode === 'loop', hold: mode !== 'loop', speed: mode === 'loop' ? 1 : 0 });
  }
  _snap() { const b = this.rig.bones; for (let i = 0; i < b.length; i++) if (b[i]) this.snap[i].copy(b[i].quaternion); this.snapY = b[0].position.y; }
  look(yaw, pitch) { this.lookYaw = clamp(yaw, -1.2, 1.2); this.lookPitch = clamp(pitch, -0.6, 0.6); }
  flinch(x, z, k = 1) { const l = hypot(x, z) || 1; this.fl.vx += (x / l) * k * 6; this.fl.vz += (z / l) * k * 6; if (this.clipMode && this.an) this.an.flinch(x, z, k); }
  setLod(k) { if (k === this.lod) return; this.lod = k; this.an?.setLod(k); }

  // ---- clocks: exact, 60 Hz
  tick(h) {
    this.t += h; if (this.fade < 1) this.fade = min(1, this.fade + h / this.fadeT); if (this.mode === 'loop') this.u += h; else if (this.mode === 'shot') this.u = min(1, this.u + h / this.dur);
    if (this.mix > 0) this.mix = max(0, this.mix - h * this.mixRate); this.ly += (this.lookYaw - this.ly) * (1 - exp(-h * 7)); this.lp += (this.lookPitch - this.lp) * (1 - exp(-h * 7));
    const f = this.fl; f.vx += (-190 * f.x - 15 * f.vx) * h; f.vz += (-190 * f.z - 15 * f.vz) * h; f.x += f.vx * h; f.z += f.vz * h;
    if (this.clipMode && this.an) {
      const an = this.an; if (this.mode === 'gait') an.locomotion(this.loco, this.speed / (this.unit || 1), this.locoOpt); else if (this.h && this.mode !== 'loop') { // drive the clip's clock from ours: the hand is where the hit is
        let t; if (this.mode === 'attack') { const m = this.map, u = min(2.999, this.u), i = Math.floor(u), k = u - i, w = i ? k : k < 0.55 ? (k / 0.55) * 0.82 : 0.82 + ((k - 0.55) / 0.45) * 0.18; t = m[i] + (m[i + 1] - m[i]) * w; } else t = this.u * this.h.dur; this.h.speed = (t - this.h.time) / h; }
      const o = an.overlay; o.headYaw = this.ly * 0.8; o.headPitch = this.lp; o.yaw = this.ly * 0.25; an.tick(h);
    }
  }
  // ---- bones
  pose(dt) {
    if (!this.rig.ok) { this.an?.pose(0, dt); return; } if (this.clipMode) { this.an.pose(0, dt); if (this.an.posed) this._blend(); this.placed = false; return; }
    this.wait += dt; if (this.lod > 0 && this.wait < (this.lod === 1 ? 0.03 : this.lod === 2 ? 0.065 : 0.13)) return; dt = min(0.1, this.wait); this.wait = 0; const T = this.T, P = this.P, c = CLIPS[this.name], g = this.g, jerk = g.jerk; let free = false, quick = 0;
    if (this.mode === 'gait') this._gaitPose(T, dt); else if (c) { sample(c, this.mode === 'attack' ? this.u : this.mode === 'shot' ? this.u * c.dur : this.u + this.seed * c.dur, T); free = c.free; quick = this.mode === 'attack' ? 1 : 0.4;
      if (this.name === 'Husk_Crawl') { const k = this.speed > 0.05 ? this.t * 1.05 : this.seed; sample(c, k, T); } if (c.tremble && this.u > 0.4 && this.u < 1) { const k = c.tremble * 0.02 * smooth((this.u - 0.4) / 0.6); for (let i = 3; i < 30; i++) T[i] += sin(this.t * (61 + i * 7.3) + i) * k; } }
    const k = smooth(this.fade); for (let i = 0; i < NP; i++) P[i] = k >= 1 ? T[i] : this.from[i] + (T[i] - this.from[i]) * k;
    // dry joints: small held positions that let go all at once, never the same twice
    if (jerk && this.mode !== 'attack') { const s = this.t * 1.7 + this.seed * 9, i = Math.floor(s), r = (n) => { const x = sin(n * 127.1 + this.seed * 311.7) * 43758.5453; return (x - Math.floor(x)) * 2 - 1; }, w = 1 - (1 - (s - i)) ** 6; for (let j = 0; j < 4; j++) { const a = r(i * 4 + j), b = r(i * 4 + 4 + j); P[[F.n + 2, F.n + 1, F.s + 2, F.Rw][j]] += (a + (b - a) * w) * jerk * [0.13, 0.1, 0.05, 0.12][j]; } }
    const br = sin(this.t * 1.7 + this.seed * 6); P[F.s] += br * 0.02; P[F.h + 1] += br * 0.004; P[F.n + 1] += this.ly * 0.75; P[F.n] -= this.lp; P[F.s + 1] += this.ly * 0.2; P[F.s] += this.fl.z * 0.8; P[F.s + 2] -= this.fl.x * 0.8; P[F.n] -= this.fl.z * 0.5; P[F.h + 2] += this.fl.z * 0.12; P[F.h] += this.fl.x * 0.12;
    this._feet(dt, free, quick); this.rig.apply(P, this.fy0, this.fy1); this._blend();
  }
  _blend() { if (this.mix <= 0) return; const b = this.rig.bones, k = smooth(this.mix); for (let i = 0; i < b.length; i++) if (b[i]) { qf.copy(b[i].quaternion); b[i].quaternion.copy(this.snap[i]).slerp(qf, 1 - k); } b[0].position.y += (this.snapY - b[0].position.y) * k; }
  _gaitPose(T, dt) {
    const s = this.set, v = this.speed, g = this.g, w = smooth(v / 0.9), r = smooth((v - 1.6) / 1.9), ph = this.phase * 2 * PI, back = cos(this.angle) < -0.2 ? -0.35 : 1, ar = g.arm * w * (1 + r * 0.8);
    sample(CLIPS[`${s}_Idle`], this.t, T); if (w > 0) { sample(CLIPS[`${s}_Walk`], this.t, A); for (let i = 0; i < NP; i++) T[i] += (A[i] - T[i]) * w; } if (r > 0) { sample(CLIPS[`${s}_Run`], this.t, B); for (let i = 0; i < NP; i++) T[i] += (B[i] - T[i]) * r; }
    T[F.hr] *= back; T[F.R + 2] += sin(ph + PI) * ar; T[F.L + 2] += sin(ph) * ar * 0.7; T[F.h] += sin(ph + 0.6) * g.sway * w; T[F.hr + 2] += sin(ph + 0.6) * 0.06 * w; T[F.s + 1] += sin(ph) * 0.12 * w; T[F.h + 1] += -g.bob * w * (0.5 + 0.5 * cos(ph * 2)); if (g.drag) { T[F.h + 1] -= max(0, sin(ph + 0.4)) * 0.05 * w * g.drag; T[F.s + 2] += max(0, sin(ph + 0.4)) * 0.16 * w * g.drag; }
  }
  /** Feet live in the world. Travelling: alternate steps that land ahead of the body. Standing or striking: a foot steps only when the pose has left it behind. */
  _feet(dt, free, quick) {
    const e = this.e, P = this.P, U = this.rig.unit, g = this.g, sy = sin(e.yaw), cy = cos(e.yaw), sc = e.scale || 1, vx = e.vel.x, vz = e.vel.z, v = hypot(vx, vz), go = this.mode === 'gait' || (this.mode === 'attack' && v > 2.4 && this.u > 1 && this.name === 'Brute_Charge'), base = e.pos.y - (e.stepOffset || 0);
    if (!this.placed) { for (let s = 0; s < 2; s++) this._home(s, U, sc, sy, cy, this.feet[s]); for (const f of this.feet) { f.y = this._ground(f.x, f.z, base); f.yaw = e.yaw; f.k = 1; f.pitch = 0; } this.placed = true; }
    const cyc = v > 0.12 && go ? g.c0 + (g.c1 - g.c0) * min(1, v / g.v1) : 0; if (cyc) { const p0 = this.phase; this.phase += dt / cyc; for (let s = 0; s < 2; s++) { const at = s * 0.5; if (Math.floor(this.phase - at) !== Math.floor(p0 - at)) this._step(s, min(0.42, cyc * (s && g.drag ? 0.46 : 0.4)), 1); } }
    const a = this.feet[0], b = this.feet[1];
    for (let s = 0; s < 2; s++) {
      const f = this.feet[s], o = s ? b : a, H = A; H[0] = 0; this._home(s, U, sc, sy, cy, HOME); let ty = this._ground(HOME.x, HOME.z, base);
      if (free) { const k = 1 - exp(-dt * 16); f.x += (HOME.x - f.x) * k; f.z += (HOME.z - f.z) * k; f.y = ty; f.yaw += wrap(e.yaw - f.yaw) * k; f.k = 1; f.air = 0; f.pitch += (P[(s ? F.fL : F.fR) + 3] - f.pitch) * k; continue; }
      const off = hypot(HOME.x - f.x, HOME.z - f.z) / sc, tw = abs(wrap(e.yaw - f.yaw)); if (!cyc && f.k >= 1 && (s ? a : b).k >= 0.75 && (off > (quick ? 0.16 : 0.22) || tw > 0.6)) this._step(s, quick === 1 ? 0.15 : 0.26, 0); if (off > 1.15 && f.k >= 1) this._step(s, 0.12, 0);
      if (f.k < 1) { // in the air: aim at where the hip will be when it lands
        f.k = min(1, f.k + dt / f.d); const left = (1 - f.k) * f.d + (cyc ? (cyc - f.d) * 0.42 : 0), tx = HOME.x + vx * left, tz = HOME.z + vz * left, w = smooth(f.k); ty = this._ground(tx, tz, base); f.x = f.sx + (tx - f.sx) * w; f.z = f.sz + (tz - f.sz) * w; const drag = s && g.drag ? 1 - g.drag * 0.75 : 1;
        f.y = f.sy + (ty - f.sy) * w; f.air = sin(PI * min(1, f.k * 1.05)) * g.lift * U * sc * (0.55 + min(1, v / 3) * 0.75) * drag * (quick ? 0.7 : 1); f.yaw = f.syaw + wrap(e.yaw - f.syaw) * w; f.pitch = (f.k < 0.5 ? sin(PI * f.k * 2) * 0.5 : -sin(PI * (f.k - 0.5) * 2) * 0.25) * min(1, 0.3 + v * 0.3) * (s && g.drag ? 0.4 : 1);
        if (f.k >= 1) { f.air = 0; f.pitch = 0; this.onStep?.(s, f.x, f.z); }
      } else { const past = ((e.pos.x - f.x) * vx + (e.pos.z - f.z) * vz) / max(0.2, v) / (U * sc); f.pitch += ((v > 0.3 && past > 0.25 ? min(0.7, (past - 0.25) * 1.4) : 0) - f.pitch) * (1 - exp(-dt * 14)); }
    }
    // hand the feet to the pose, body axes; lower the hips until both can reach
    let drop = 0; for (let s = 0; s < 2; s++) {
      const f = this.feet[s], o = s ? F.fL : F.fR, sg = s ? 1 : -1, dx = (f.x - e.pos.x) / sc, dz = (f.z - e.pos.z) / sc, x = dx * cy - dz * sy, z = dx * sy + dz * cy, y = (f.y + f.air - base) / sc + (free ? P[o + 1] * U : max(0, P[o + 1] * U)); const lift = abs(P[o + 3]) > 0.03 && !free ? sin(abs(P[o + 3])) * 0.13 : 0, pitch = P[o + 3] + f.pitch * (free ? 0 : 1) * (free ? 1 : 1);
      P[o] = (x * sg) / U; P[o + 2] = z / U; P[o + 1] = (y + max(lift, free ? sin(max(0, pitch)) * 0.05 : sin(abs(f.pitch)) * 0.11)) / U; if (!free) P[o + 3] = pitch; if (free) continue;
      const L = (this.rig.leg[0] + this.rig.leg[1]) * 0.985, hx = x - P[0] * U - sg * abs(this.rig.P[14].x), hz = z - P[2] * U, hh = this.rig.P[14].y + P[1] * U - (this.rig.ankle + P[o + 1] * U), m2 = L * L - hx * hx - hz * hz, reach = m2 > 0 ? Math.sqrt(m2) : 0.2; drop = max(drop, hh - reach);
    }
    if (drop > 0) P[1] -= min(0.35 * U, drop) / U; this.fy0 = wrap(a.yaw - e.yaw); this.fy1 = wrap(b.yaw - e.yaw);
  }
  _home(s, U, sc, sy, cy, out) { const o = s ? F.fL : F.fR, P = this.P, e = this.e, x = P[o] * U * (s ? 1 : -1) * sc, z = P[o + 2] * U * sc; out.x = e.pos.x + x * cy + z * sy; out.z = e.pos.z - x * sy + z * cy; }
  _step(s, d) { const f = this.feet[s]; if (f.k < 1) return; f.sx = f.x; f.sy = f.y; f.sz = f.z; f.syaw = f.yaw; f.k = 0; f.d = d; }
  _ground(x, z, base) { const y = this.e.groundAt ? this.e.groundAt(x, z) : base; return y === y && abs(y - base) < 0.5 ? y : base; }
  /** World position of the right hand, for weapon trails and drops. */
  hand(out) { const b = this.rig.bones?.[BONE.HANDR]; if (!b) return out.copy(this.e.pos).setY(this.e.pos.y + 1); return b.getWorldPosition(out); }
}
const HOME = { x: 0, z: 0 }; export { euler, wrap, clamp, smooth };
