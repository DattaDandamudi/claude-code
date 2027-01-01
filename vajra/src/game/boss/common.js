// Shared boss framework. Used by shushna.js, yantra.js and free for vritra.js. No side effects at import, runs in Node (tests) as well as in the page.
//
//   difficulty(G)                 {id, hp, tell, rest, poise, heal, adds}: multipliers. Damage dealt TO the player is scaled by the player, not here.
//   class Script                  generator runner on game time. In a script:  yield 0.6 (seconds, exact, the remainder carries over) | yield (one fixed step) | yield () => bool
//                                 | yield {until: () => bool, max: 2} | yield otherGenerator.   run(gen, name)  tick(h)  stop() (runs `finally` blocks)  safe to call from inside itself
//   class Selector                utility selection: moves [{id, w: n|(c)=>n, min, max (metres), cd (s), when:(c)=>bool, first: s, phase:[..]}]   pick(c, now) -> move   used(id, now)
//                                 weights fade for what was just used, so nothing repeats three times and nothing is starved.
//   class Arena                   {shape:'square'|'circle', x, y, z, half|r, hole (half size of a square pool in the middle), pillars:[[x,z,r]]}   clamp solid inside steer
//   geometry                      inSector inRing onLine segNear: tests against the player's upright capsule
//   class Rig                     procedural full-body animation for any body on the UAL skeleton: key poses, springs, two-bone IK for arms and legs, planted feet, a held weapon, stretchable arms
//   pose(base, {...})             authoring helper, see POSE below
//   class BossFx                  ground marks (one instanced draw), dust whirl / shock ring / breath volumes (fallbacks when G.fx has none), salt spikes, lights
//   class BossActor               the base class: combatant, weak points, stagger, phases with health gates, attacks, telegraphs, movement, camera hints, arena seal
//
// Events used by every boss (beyond the contract):
//   boss:cue {id, cue, pos, time?}      an audible or visible tell with a name (docs in each boss file). Also played through G.audio as 'boss_<id>_<cue>' when that sound exists
//   boss:beat {id, n, of, kind}         rhythm tick       boss:open {id, part, time}  boss:close {id, part}     a weak point opens / closes
//   boss:hint {id, key, n}              teaching line, i18n key 'hint.<id>.<key>': shown through G.ui.toast at most twice each
//   boss:intro {id} boss:outro {id, stage}      cam:frame {id, subject, distance, height, fov, weight, ttl} (see game/camera.js; {off:true} ends it)   arena:seal {id, on, arena}
import * as THREE from 'three';
import { FRAME_GLSL, ENV } from '../../render/glsl/common.js';
import Levels from '../character/lod.js';

const { Vector3: V3, Quaternion: Q4, Matrix4: M4 } = THREE;
export const STEP = 1 / 60, RAD = Math.PI / 180;
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v), clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v), lerp = (a, b, k) => a + (b - a) * k;
export const smooth = (t) => { t = clamp01(t); return t * t * (3 - 2 * t); };
export const wrap = (a) => a - Math.PI * 2 * Math.round(a / (Math.PI * 2));
export const ease = { linear: (t) => t, in: (t) => t * t, in3: (t) => t * t * t, out: (t) => 1 - (1 - t) * (1 - t), out3: (t) => 1 - (1 - t) ** 3, io: (t) => t * t * (3 - 2 * t), snap: (t) => 1 - (1 - t) ** 5, wind: (t) => 1 - (1 - t) ** 2.4 };

export const DIFFICULTY = {
  katha: { hp: 0.7, tell: 1.28, rest: 1.35, poise: 0.75, heal: 0.5, adds: 1, balm: 1 },
  kshatriya: { hp: 1, tell: 1, rest: 1, poise: 1, heal: 1, adds: 2, balm: 1 },
  tapas: { hp: 1.2, tell: 0.84, rest: 0.72, poise: 1.2, heal: 1.25, adds: 2, balm: 0.6 },
};
export const difficulty = (G) => { let id = 'kshatriya'; try { id = G.settings?.get('gameplay.difficulty') || id; } catch { /* no such key */ } return { id, ...(DIFFICULTY[id] || DIFFICULTY.kshatriya) }; };

// ------------------------------------------------------------------------------------------------ script runner
export class Script {
  constructor() { this.stack = []; this.wait = 0; this.until = null; this.max = 0; this.name = ''; this.t = 0; this._in = false; this._next = null; }
  get running() { return this.stack.length > 0; }
  run(gen, name = '') { if (this._in) { this._next = [gen, name]; return; } this._clear(); this.stack.push(gen); this.name = name; this.t = 0; }
  stop() { if (this._in) { this._next = [null, '']; return; } this._clear(); }
  _clear() { while (this.stack.length) { const g = this.stack.pop(); try { g.return(); } catch (e) { console.error('[boss script]', e); } } this.wait = 0; this.until = null; this.name = ''; }
  tick(h) {
    if (!this.stack.length) return; let left = h, guard = 0; this.t += h; this._in = true;
    try {
      while (this.stack.length && guard++ < 256) {
        if (this.until) { this.max -= left; if (!this.until() && this.max > 0) break; this.until = null; }
        if (this.wait > 0) { if (this.wait > left + 1e-9) { this.wait -= left; break; } left -= this.wait; this.wait = 0; }
        const r = this.stack[this.stack.length - 1].next(); if (this._next) break; if (r.done) { this.stack.pop(); continue; }
        const v = r.value; if (v == null) break; if (typeof v === 'number') this.wait = v; else if (typeof v === 'function') { this.until = v; this.max = Infinity; } else if (v.until) { this.until = v.until; this.max = v.max ?? Infinity; } else if (v.next) this.stack.push(v);
      }
    } finally { this._in = false; }
    if (this._next) { const [g, n] = this._next; this._next = null; this._clear(); if (g) { this.stack.push(g); this.name = n; this.t = 0; } }
  }
}

// ------------------------------------------------------------------------------------------------ utility selection
export class Selector {
  constructor(moves, rng = Math.random) { this.moves = moves; this.rng = rng; this.last = new Map(); this.recent = []; this.t0 = 0; }
  /** c: {dist, phase, ...} is handed to every `w` and `when`. Always returns something if any move has no range limits. */
  pick(c, now) {
    let best = null, top = 0, near = null, nd = Infinity;
    for (const m of this.moves) {
      if (m.phase && !m.phase.includes(c.phase)) continue; if (m.when && !m.when(c)) continue; if (m.first && now - this.t0 < m.first) continue;
      const cd = m.cd || 0, since = now - (this.last.get(m.id) ?? -1e9); if (since < cd) continue;
      const off = c.dist < (m.min ?? 0) ? (m.min ?? 0) - c.dist : c.dist > (m.max ?? 1e9) ? c.dist - (m.max ?? 1e9) : 0; if (off > 0) { if (off < nd) { nd = off; near = m; } continue; }
      let w = typeof m.w === 'function' ? m.w(c) : m.w ?? 1; if (!(w > 0)) continue;
      const i = this.recent.lastIndexOf(m.id); if (i >= 0) { const age = this.recent.length - 1 - i; w *= age === 0 ? 0.18 : age === 1 ? 0.55 : 0.85; } else w *= 1.25;
      w *= 0.7 + 0.6 * this.rng(); if (w > top) { top = w; best = m; }
    }
    return best || near;
  }
  used(id, now) { this.last.set(id, now); this.recent.push(id); if (this.recent.length > 6) this.recent.shift(); }
  reset(now = 0) { this.last.clear(); this.recent.length = 0; this.t0 = now; }
}

// ------------------------------------------------------------------------------------------------ arena
export class Arena {
  constructor(o) { Object.assign(this, { shape: 'circle', x: 0, y: 0, z: 0, r: 15, half: 0, hole: 0, pillars: [] }, o); if (this.shape === 'square' && !this.half) this.half = this.r; if (this.shape === 'circle' && this.half && !o.r) this.r = this.half; this.size = this.shape === 'square' ? this.half : this.r; }
  inside(x, z, m = 0) { const dx = x - this.x, dz = z - this.z; return this.shape === 'square' ? Math.max(Math.abs(dx), Math.abs(dz)) <= this.half - m : dx * dx + dz * dz <= (this.r - m) ** 2; }
  overHole(x, z, m = 0) { return this.hole > 0 && Math.max(Math.abs(x - this.x), Math.abs(z - this.z)) < this.hole + m; }
  /** Keep a circle of radius r inside the outer edge. Returns how far it had to be moved. */
  clamp(p, r = 0) {
    let dx = p.x - this.x, dz = p.z - this.z, m = 0; const s = this.size - r;
    if (this.shape === 'square') { const cx = clamp(dx, -s, s), cz = clamp(dz, -s, s); m = Math.hypot(cx - dx, cz - dz); dx = cx; dz = cz; } else { const l = Math.hypot(dx, dz); if (l > s) { m = l - s; dx *= s / l; dz *= s / l; } }
    if (m > 0) { p.x = this.x + dx; p.z = this.z + dz; } return m;
  }
  /** Push a circle out of the pool and the pillars. */
  solid(p, r, noHole = false) {
    if (this.hole && !noHole) { const dx = p.x - this.x, dz = p.z - this.z, H = this.hole + r, ax = Math.abs(dx), az = Math.abs(dz); if (ax < H && az < H) { if (ax > az) p.x = this.x + Math.sign(dx || 1) * H; else p.z = this.z + Math.sign(dz || 1) * H; } }
    for (const [x, z, pr] of this.pillars) { const dx = p.x - x, dz = p.z - z, l = Math.hypot(dx, dz), R = pr + r; if (l < R) { const k = l > 1e-4 ? R / l : 0; p.x = l > 1e-4 ? x + dx * k : x + R; p.z = z + dz * k; } }
  }
  _cross(ax, az, bx, bz, H) { // does the segment pass through the square |x|,|z| < H around the centre
    let t0 = 0, t1 = 1; const o = [ax - this.x, az - this.z], d = [bx - ax, bz - az]; for (let i = 0; i < 2; i++) { if (Math.abs(d[i]) < 1e-9) { if (Math.abs(o[i]) >= H) return false; } else { let a = (-H - o[i]) / d[i], b = (H - o[i]) / d[i]; if (a > b) [a, b] = [b, a]; t0 = Math.max(t0, a); t1 = Math.min(t1, b); if (t0 >= t1) return false; } } return true;
  }
  /** Unit direction from `from` towards `to`, round the pool by the shorter way and past pillars. out {x, z, dist}: dist is the length of the way left. */
  steer(from, to, r, out) {
    let tx = to.x, tz = to.z, extra = 0;
    if (this.hole && this._cross(from.x, from.z, to.x, to.z, this.hole + r * 0.9)) {
      const c = this.hole + r + 0.35; let best = Infinity;
      for (let i = 0; i < 4; i++) { const px = this.x + (i & 1 ? c : -c), pz = this.z + (i & 2 ? c : -c), d0 = Math.hypot(px - from.x, pz - from.z); if (d0 < 0.34 || this._cross(from.x, from.z, px, pz, this.hole + r * 0.9)) continue;
        let d1 = Math.hypot(to.x - px, to.z - pz); if (this._cross(px, pz, to.x, to.z, this.hole + r * 0.9)) d1 += c * 0.9; if (d0 + d1 < best) { best = d0 + d1; tx = px; tz = pz; extra = d1; } }
    }
    let dx = tx - from.x, dz = tz - from.z, l = Math.hypot(dx, dz) || 1e-6; out.dist = l + extra; dx /= l; dz /= l;
    for (const [x, z, pr] of this.pillars) { const px = x - from.x, pz = z - from.z, a = px * dx + pz * dz; if (a < -0.2 || a > Math.min(l, 4)) continue; const side = px * dz - pz * dx, R = pr + r + 0.15; if (Math.abs(side) < R) { const k = (R - Math.abs(side)) / R * 1.6, s = side > 0 ? 1 : -1; const nx = -dz * s, nz = dx * s; dx += nx * k; dz += nz * k; } }
    l = Math.hypot(dx, dz) || 1; out.x = dx / l; out.z = dz / l; return out;
  }
}

// ------------------------------------------------------------------------------------------------ hit geometry. p: player feet, r: radius, h: height
export const inSector = (p, r, ox, oz, yaw, r0, r1, half) => { const dx = p.x - ox, dz = p.z - oz, d = Math.hypot(dx, dz); if (d < r0 - r || d > r1 + r) return false; if (d < r) return r0 <= r; return Math.abs(wrap(Math.atan2(dx, dz) - yaw)) <= half + Math.asin(Math.min(1, r / d)); };
export const inRing = (p, r, ox, oz, radius, thick) => Math.abs(Math.hypot(p.x - ox, p.z - oz) - radius) <= thick + r;
export const onLine = (p, r, ax, az, bx, bz, w) => { const dx = bx - ax, dz = bz - az, l = dx * dx + dz * dz, t = l > 0 ? clamp01(((p.x - ax) * dx + (p.z - az) * dz) / l) : 0; return Math.hypot(p.x - ax - dx * t, p.z - az - dz * t) <= w + r; };
/** Distance between segment a-b and the player's axis, minus both radii. Negative means contact. */
export function segNear(a, b, rad, p, r, h) {
  const y0 = p.y + r, y1 = p.y + Math.max(r, h - r), ux = b.x - a.x, uy = b.y - a.y, uz = b.z - a.z, vy = y1 - y0, wx = a.x - p.x, wy = a.y - y0, wz = a.z - p.z;
  const A = ux * ux + uy * uy + uz * uz, B = uy * vy, C = vy * vy, D = ux * wx + uy * wy + uz * wz, E = vy * wy, den = A * C - B * B; let s = den > 1e-9 ? clamp01((B * E - C * D) / den) : 0, t = C > 1e-9 ? (B * s + E) / C : 0;
  t = clamp01(t); s = A > 1e-9 ? clamp01((B * t - D) / A) : 0; return Math.hypot(wx + ux * s, wy + uy * s - vy * t, wz + uz * s) - rad - r;
}

// ------------------------------------------------------------------------------------------------ poses
// Character space: +Z forward, +X the character's LEFT, +Y up. Angles in degrees. Lengths of hips and feet in units of hip height, hands in units of arm length from the shoulder
// (in the chest's frame, so hands follow the torso). All keys optional:
//   hip [x,y,z] shift   pel [yaw,pitch,roll]   sp [yaw,pitch,roll] spine, shared over three joints   nk [yaw,pitch,roll] head relative to chest   (pitch + bends forward, yaw + turns left)
//   R, L [x,y,z] wrists   eR, eL elbow swivel   fR, fL [x,z] foot stance   uR, uL foot lift   gR, gL grip 0 open..1 fist   hR, hL [yaw,pitch] of the hand   sR, sL arm stretch (1 = natural)
//   w [x,y,z] weapon direction from grip to blade   wr [x,y,z] the blade edge is cross(wr, w): [1,0,0] chops down, [0,1,0] sweeps right to left, [0,-1,0] left to right
//   lg 0..1 left hand on the haft   lgd distance along the haft (arm lengths, + towards the blade)   jaw 0..1
const F = {}; let NF = 0; const field = (k, n = 1) => { F[k] = NF; NF += n; };
field('hip', 3); field('pel', 3); field('sp', 3); field('nk', 3); field('R', 3); field('L', 3); field('eR'); field('eL'); field('fR', 2); field('fL', 2); field('uR'); field('uL'); field('gR'); field('gL'); field('hR', 2); field('hL', 2); field('sR'); field('sL'); field('w', 3); field('wr', 3); field('lg'); field('lgd'); field('jaw');
export const POSE = F, POSE_N = NF; const VECS = [F.R, F.L, F.w, F.wr];
const BASE = new Float32Array(NF); { const s = (k, ...v) => BASE.set(v, F[k]); s('R', -0.16, -0.95, 0.1); s('L', 0.16, -0.95, 0.1); s('fR', -0.17, 0); s('fL', 0.17, 0); s('sR', 1); s('sL', 1); s('w', 0, 1, 0); s('wr', 1, 0, 0); s('gR', 0.3); s('gL', 0.3); }
export function pose(base, o = {}) { if (!(base instanceof Float32Array)) { o = base || {}; base = BASE; } const p = Float32Array.from(base); for (const k in o) { if (F[k] === undefined) throw new Error('pose key ' + k); const v = o[k]; if (Array.isArray(v)) p.set(v, F[k]); else p[F[k]] = v; } return p; }
/** Blend two poses. Hands and weapon travel on arcs, not through the body. */
export function mix(a, b, k, out) {
  for (let i = 0; i < NF; i++) out[i] = a[i] + (b[i] - a[i]) * k;
  for (const o of VECS) { const la = Math.hypot(a[o], a[o + 1], a[o + 2]), lb = Math.hypot(b[o], b[o + 1], b[o + 2]), l = Math.hypot(out[o], out[o + 1], out[o + 2]); if (l > 1e-4) { const w = lerp(la, lb, k) / l; out[o] *= w; out[o + 1] *= w; out[o + 2] *= w; } }
  return out;
}

const BONES = { hips: 'hips', s1: 'spine001', s2: 'spine002', s3: 'spine003', nk: 'neck', hd: 'head', clR: 'shoulderR', uaR: 'upper_armR', faR: 'forearmR', haR: 'handR', clL: 'shoulderL', uaL: 'upper_armL', faL: 'forearmL', haL: 'handL', thR: 'thighR', shR: 'shinR', ftR: 'footR', thL: 'thighL', shL: 'shinL', ftL: 'footL' };
const ORDER = ['hips', 's1', 's2', 's3', 'nk', 'hd', 'clR', 'uaR', 'faR', 'haR', 'clL', 'uaL', 'faL', 'haL', 'thR', 'shR', 'ftR', 'thL', 'shL', 'ftL'];
const _a = new V3(), _b = new V3(), _c = new V3(), _d = new V3(), _e = new V3(), _f = new V3(), _g = new V3(), _x = new V3(), _y = new V3(), _z = new V3(), _q = new Q4(), _q2 = new Q4(), _q3 = new Q4(), _m = new M4(), _eu = new THREE.Euler(0, 0, 0, 'YXZ');
const euler = (yaw, pitch, roll, out) => out.setFromEuler(_eu.set(pitch * RAD, yaw * RAD, roll * RAD, 'YXZ'));
/** Orientation whose x axis is `dir` and whose z axis leans towards `pole`. */
const frameQ = (dir, pole, out) => { _x.copy(dir).normalize(); _z.copy(pole).addScaledVector(_x, -pole.dot(_x)); if (_z.lengthSq() < 1e-8) { _z.set(_x.z, 0, -_x.x); if (_z.lengthSq() < 1e-8) _z.set(0, 0, 1); } _z.normalize(); _y.crossVectors(_z, _x); _m.makeBasis(_x, _y, _z); return out.setFromRotationMatrix(_m); };

export class Rig {
  /** root: the model, standing at rest (T-pose) at its own origin, facing +Z. opts {stepTime:[slow,fast], stepLift, speed (m/s at which steps are fastest), onStep(side, worldPos), yOffset} */
  constructor(root, o = {}) {
    this.root = root; this.o = { stepTime: [0.52, 0.27], stepLift: 0.15, speed: 5, ...o }; const by = {}; root.traverse((n) => { const k = n.name.replace(/[.\s]/g, '').replace(/^DEF-/, ''); if (!by[k] && !n.isMesh) by[k] = n; });
    root.updateWorldMatrix(true, true); const inv = new M4().copy(root.matrixWorld).invert(); this.b = {}; this.ok = true;
    for (const k of ORDER) {
      const bone = by[BONES[k]]; if (!bone) { this.ok = false; continue; } const m = new M4().multiplyMatrices(inv, bone.matrixWorld), pm = new M4().multiplyMatrices(inv, bone.parent.matrixWorld), J = { bone, k, rp: new V3(), rq: new Q4(), pr: new Q4(), lp: bone.position.clone(), D: new Q4(), p: new V3(), par: null, psi: new M4().copy(pm).invert() };
      m.decompose(J.rp, J.rq, _a); pm.decompose(_a, J.pr, _b); this.b[k] = J;
    }
    if (!this.ok) return;
    for (const k of ORDER) { let n = this.b[k].bone.parent; while (n && n !== root) { const f = ORDER.find((q) => this.b[q].bone === n); if (f) { this.b[k].par = this.b[f]; break; } n = n.parent; } }
    const B = this.b, len = (a, c) => B[a].rp.distanceTo(B[c].rp); this.hipH = (B.thL.rp.y + B.thR.rp.y) / 2; this.arm = [len('uaR', 'faR'), len('faR', 'haR')]; this.leg = [len('thR', 'shR'), len('shR', 'ftR')]; this.armL = this.arm[0] + this.arm[1]; this.ankle = B.ftR.rp.y; this.height = B.hd.rp.y + 0.12 * this.hipH;
    this.fingers = { R: [], L: [] }; for (const k in by) { const m = /^(f_|thumb)/.test(k) && /([RL])$/.exec(k); if (m) this.fingers[m[1]].push({ bone: by[k], rq: by[k].quaternion.clone(), thumb: k.startsWith('thumb') }); }
    this.hand = { R: 0.1, L: 0.1 }; for (const s of ['R', 'L']) { const f = by['f_middle01' + s]; if (f) { f.getWorldPosition(_a); root.worldToLocal(_a); this.hand[s] = _a.distanceTo(B['ha' + s].rp); } else this.hand[s] = this.armL * 0.2; }
    this.rest = {}; for (const s of ['R', 'L']) { const sg = s === 'R' ? -1 : 1; this.rest[s] = { ua: frameQ(_a.subVectors(B['fa' + s].rp, B['ua' + s].rp), _b.set(0, 0, -1), new Q4()).invert(), fa: frameQ(_a.subVectors(B['ha' + s].rp, B['fa' + s].rp), _b.set(0, 0, -1), new Q4()).invert(), ha: frameQ(_a.set(sg, 0, 0), _b.set(0, 0, 1), new Q4()).invert(),
      th: frameQ(_a.subVectors(B['sh' + s].rp, B['th' + s].rp), _b.set(0, 0, 1), new Q4()).invert(), sh: frameQ(_a.subVectors(B['ft' + s].rp, B['sh' + s].rp), _b.set(0, 0, 1), new Q4()).invert() }; }
    this.from = pose(); this.target = pose(); this.key = pose(); this.cur = pose(); this.prev = pose(); this.vel = new Float32Array(NF); this.out = pose(); this.t = 1; this.dur = 0; this.fn = ease.io; this.queue = []; this.freq = 8; this.damp = 0.8; this.breath = 1; this.time = 0;
    this.pos = new V3(); this.ppos = new V3(); this.opos = new V3(); this.yaw = this.pyaw = this.oyaw = 0; this.v = new V3(); this.look = null; this.lookW = 0; this.lookNow = [0, 0]; this.lookPrev = [0, 0];
    this.feet = {}; for (const s of ['R', 'L']) this.feet[s] = { x: 0, z: 0, yaw: 0, y: 0, px: 0, pz: 0, pyaw: 0, py: 0, on: false, t: 0, dur: 0.4, fx: 0, fz: 0, fyaw: 0, tx: 0, tz: 0, tyaw: 0, pitch: 0, ppitch: 0 };
    this.weapon = null; this.grip = new V3(); this.wq = new Q4(); this.palm = { R: new V3(), L: new V3() }; this.weight = 1; this.sway = 0; this.psway = 0; this.lift = 0; this.plift = 0;
  }
  /** Go to a pose over `dur` seconds. seq queues more: seq([[pose, dur, ease], ...]). */
  to(p, dur = 0.3, fn = ease.io) { this.queue.length = 0; this._go(p, dur, fn); return this; }
  seq(list) { this.queue = list.slice(1); this._go(...list[0]); return this; }
  _go(p, dur = 0.3, fn = ease.io) { this.from.set(this.key); this.target = p; this.dur = Math.max(1e-4, dur); this.t = 0; this.fn = fn; }
  set(p) { this.queue.length = 0; for (const a of [this.key, this.cur, this.prev, this.from, this.out]) a.set(p); this.target = p; this.vel.fill(0); this.t = this.dur = 1; }
  place(pos, yaw) { this.pos.copy(pos); this.ppos.copy(pos); this.yaw = this.pyaw = yaw; this.v.set(0, 0, 0); for (const s of ['R', 'L']) { const f = this.feet[s]; this._home(s, f); f.x = f.px = f.tx; f.z = f.pz = f.tz; f.yaw = f.pyaw = f.tyaw; f.on = false; f.y = f.py = 0; } }
  _home(s, f) { const o = F['f' + s], u = this.hipH, x = this.cur[o] * u, z = this.cur[o + 1] * u, c = Math.cos(this.yaw), n = Math.sin(this.yaw); f.tx = this.pos.x + x * c + z * n; f.tz = this.pos.z - x * n + z * c; f.tyaw = this.yaw + (s === 'R' ? -0.16 : 0.16); }
  /** One fixed step: key poses, springs, steps. pos and yaw: where the body stands now. */
  step(h, pos, yaw) {
    this.time += h; this.ppos.copy(this.pos); this.pyaw = this.yaw; this.v.subVectors(pos, this.pos).divideScalar(h); this.pos.copy(pos); this.yaw = yaw; this.prev.set(this.cur); this.lookPrev[0] = this.lookNow[0]; this.lookPrev[1] = this.lookNow[1]; this.psway = this.sway; this.plift = this.lift;
    this.t += h; while (this.t >= this.dur && this.queue.length) { const over = this.t - this.dur; this.key.set(this.target); this._go(...this.queue.shift()); this.t = over; }
    mix(this.from, this.target, this.fn(clamp01(this.t / this.dur)), this.key);
    const w = this.freq * Math.PI * 2, k = w * w * h, c = 2 * this.damp * w * h, n = 2; for (let j = 0; j < n; j++) for (let i = 0; i < NF; i++) { this.vel[i] += (k * (this.key[i] - this.cur[i]) - c * this.vel[i]) / n; this.cur[i] += this.vel[i] * h / n; if (Math.abs(this.vel[i]) > 1e4 || Number.isNaN(this.cur[i])) { this.vel[i] = 0; this.cur[i] = this.key[i]; } }
    // head follows the look target
    let ly = 0, lp = 0; if (this.look && this.lookW > 0) { const L = this.look, dx = L.x - pos.x, dz = L.z - pos.z; ly = clamp(wrap(Math.atan2(dx, dz) - yaw) / RAD, -75, 75) * this.lookW; lp = clamp(-Math.atan2(L.y + 1.4 - pos.y - this.height * 0.92, Math.hypot(dx, dz)) / RAD, -30, 50) * this.lookW; } const e = 1 - Math.exp(-7 * h); this.lookNow[0] += (ly - this.lookNow[0]) * e; this.lookNow[1] += (lp - this.lookNow[1]) * e;
    this._feet(h);
  }
  _feet(h) {
    const v = Math.hypot(this.v.x, this.v.z), k = clamp01(v / this.o.speed), dur = lerp(this.o.stepTime[0], this.o.stepTime[1], k), u = this.hipH, fs = this.feet; let pick = null, worst = 0;
    for (const s of ['R', 'L']) {
      const f = fs[s], other = fs[s === 'R' ? 'L' : 'R']; f.px = f.x; f.pz = f.z; f.pyaw = f.yaw; f.py = f.y; f.ppitch = f.pitch; const lift = this.cur[F['u' + s]] * u;
      if (f.on) { f.t += h / f.dur; if (f.t < 0.75) { this._home(s, f); f.tx += this.v.x * f.dur * (1.5 - f.t); f.tz += this.v.z * f.dur * (1.5 - f.t); } const e = smooth(f.t); f.x = lerp(f.fx, f.tx, e); f.z = lerp(f.fz, f.tz, e); f.yaw = f.fyaw + wrap(f.tyaw - f.fyaw) * e; f.y = Math.sin(Math.PI * clamp01(f.t)) * this.o.stepLift * u * (0.6 + 0.6 * k) + lift; f.pitch = Math.sin(Math.PI * 2 * clamp01(f.t)) * 22;
        if (f.t >= 1) { f.on = false; f.y = lift; f.pitch = 0; this.o.onStep?.(s, f, v); } continue; }
      f.y = lift; f.pitch += (-lift * 14 - f.pitch) * 0.3; if (lift > 0.03 * u) { this._home(s, f); f.x += (f.tx - f.x) * 0.2; f.z += (f.tz - f.z) * 0.2; continue; }
      this._home(s, f); const err = Math.hypot(f.tx - f.x, f.tz - f.z), turn = Math.abs(wrap(f.tyaw - f.yaw)), thr = Math.max(0.1 * u, 0.45 * v * dur), score = err / thr + turn / 0.45; if (score > 1 && score > worst && (!other.on || (other.t > 0.72 && v > 1.5))) { worst = score; pick = s; }
    }
    if (pick) { const f = fs[pick]; f.on = true; f.t = 0; f.dur = dur * (v < 0.5 ? 0.8 : 1); f.fx = f.x; f.fz = f.z; f.fyaw = f.yaw; }
    const a = fs.R.on ? 1 : 0, b = fs.L.on ? 1 : 0, want = (a - b) * 0.045 * (1 - 0.5 * k), up = a || b ? Math.sin(Math.PI * clamp01((a ? fs.R : fs.L).t)) * 0.022 : -0.008 * (v > 0.3 ? 1 : 0); this.sway += (want - this.sway) * 0.16; this.lift += (up - this.lift) * 0.3;
  }
  /** Solve the body. alpha 0..1 between the last two fixed steps; 1 = now. */
  solve(alpha = 1) {
    const p = this.out, B = this.b, u = this.hipH, A = this.armL, br = this.breath * Math.sin(this.time * 1.9), br2 = this.breath * Math.sin(this.time * 1.9 - 0.7); if (alpha >= 1) p.set(this.cur); else mix(this.prev, this.cur, alpha, p);
    this.opos.lerpVectors(this.ppos, this.pos, alpha); this.oyaw = this.pyaw + wrap(this.yaw - this.pyaw) * alpha; const lk0 = lerp(this.lookPrev[0], this.lookNow[0], alpha), lk1 = lerp(this.lookPrev[1], this.lookNow[1], alpha), sway = lerp(this.psway, this.sway, alpha), up = lerp(this.plift, this.lift, alpha);
    // pelvis and spine
    euler(p[F.pel], p[F.pel + 1], p[F.pel + 2] + sway * 30, B.hips.D); B.hips.p.copy(B.hips.rp); B.hips.p.x += (p[F.hip] + sway) * u; B.hips.p.y += (p[F.hip + 1] + up + br * 0.004) * u; B.hips.p.z += p[F.hip + 2] * u;
    // keep planted feet in reach: lower the pelvis if a leg is too short
    const ft = this._ft || (this._ft = { R: new V3(), L: new V3() }), c = Math.cos(this.oyaw), n = Math.sin(this.oyaw); let drop = 0;
    for (const s of ['R', 'L']) { const f = this.feet[s], x = lerp(f.px, f.x, alpha) - this.opos.x, z = lerp(f.pz, f.z, alpha) - this.opos.z, y = lerp(f.py, f.y, alpha); ft[s].set(x * c - z * n, y + this.ankle, x * n + z * c); const J = B['th' + s]; _a.subVectors(J.rp, B.hips.rp).applyQuaternion(B.hips.D).add(B.hips.p); const hx = _a.x - ft[s].x, hz = _a.z - ft[s].z, d = Math.hypot(hx, hz), R = (this.leg[0] + this.leg[1]) * 0.995; const maxY = ft[s].y + Math.sqrt(Math.max(0.04 * u * u, R * R - d * d)); if (_a.y > maxY) drop = Math.max(drop, _a.y - maxY); } B.hips.p.y -= Math.min(drop, 0.55 * u);
    const chain = (k, par, qx) => { const J = B[k], P = B[par]; J.D.copy(P.D).multiply(qx); J.p.subVectors(J.rp, P.rp).applyQuaternion(P.D).add(P.p); };
    const tl = clamp(lk0 * 0.22, -16, 16); euler((p[F.sp] + tl) / 3, (p[F.sp + 1] + br * 1.1) / 3, (p[F.sp + 2] - sway * 40) / 3, _q); chain('s1', 'hips', _q); chain('s2', 's1', _q); chain('s3', 's2', _q);
    euler((p[F.nk] + lk0 - tl) * 0.45, (p[F.nk + 1] + lk1) * 0.45, p[F.nk + 2] * 0.45, _q); chain('nk', 's3', _q); euler((p[F.nk] + lk0 - tl) * 0.55, (p[F.nk + 1] + lk1) * 0.55, p[F.nk + 2] * 0.55, _q); chain('hd', 'nk', _q);
    // right arm, the weapon in it, then the left arm (perhaps on the haft)
    this._arm('R', p[F.R], p[F.R + 1] + br2 * 0.008, p[F.R + 2], p[F.eR], p[F.sR], p[F.hR], p[F.hR + 1], p[F.gR], 0);
    if (this.weapon) { const J = B.haR; _d.set(p[F.w], p[F.w + 1], p[F.w + 2]); if (_d.lengthSq() < 1e-6) _d.set(0, 1, 0); _d.normalize(); this._hold('R', _d, 1); _e.set(p[F.wr], p[F.wr + 1], p[F.wr + 2]); _f.crossVectors(_e, _d); frameQ(_d, _f, _q); this.wq.copy(_q).multiply(WFIX); this.grip.copy(this.palm.R); this.weapon.position.copy(this.grip); this.weapon.quaternion.copy(this.wq); }
    this._arm('L', p[F.L], p[F.L + 1] + br2 * 0.008, p[F.L + 2], p[F.eL], p[F.sL], p[F.hL], p[F.hL + 1], p[F.gL], this.weapon ? clamp01(p[F.lg]) : 0, p[F.lgd]);
    for (const s of ['R', 'L']) this._leg(s, ft[s], lerp(this.feet[s].pyaw, this.feet[s].yaw, alpha), lerp(this.feet[s].ppitch, this.feet[s].pitch, alpha));
    // write local transforms
    const w = this.weight; if (w > 0) for (const k of ORDER) { const J = B[k], P = J.par; if (P) _q.copy(P.D).multiply(J.pr); else _q.copy(J.pr); _q.invert().multiply(_q2.copy(J.D).multiply(J.rq)); if (w >= 1) J.bone.quaternion.copy(_q); else J.bone.quaternion.slerp(_q, w); }
    if (w > 0) { _a.copy(B.hips.p).applyMatrix4(B.hips.psi); if (w >= 1) B.hips.bone.position.copy(_a); else B.hips.bone.position.lerp(_a, w); for (const s of ['R', 'L']) { const k = p[F['s' + s]]; B['fa' + s].bone.position.copy(B['fa' + s].lp).multiplyScalar(k); B['ha' + s].bone.position.copy(B['ha' + s].lp).multiplyScalar(k); } }
    this.root.position.copy(this.opos); this.root.rotation.set(0, this.oyaw, 0);
  }
  _arm(s, x, y, z, swivel, stretch, hy, hp, grip, onHaft, haftD) {
    const B = this.b, sg = s === 'R' ? -1 : 1, cl = B['cl' + s], ua = B['ua' + s], fa = B['fa' + s], ha = B['ha' + s], ch = B.s3, L1 = this.arm[0] * stretch, L2 = this.arm[1] * stretch, A = this.armL;
    euler(clamp(-z * sg * 14, -18, 18), 0, clamp((y + 0.35) * 16, -4, 24) * sg, _q); cl.D.copy(ch.D).multiply(_q); cl.p.subVectors(cl.rp, ch.rp).applyQuaternion(ch.D).add(ch.p); ua.p.subVectors(ua.rp, cl.rp).applyQuaternion(cl.D).add(cl.p);
    _a.set(x, y, z).multiplyScalar(A).applyQuaternion(ch.D); if (onHaft > 0) { _b.set(0, 1, 0).applyQuaternion(this.wq).multiplyScalar((haftD || 0) * A).add(this.grip).sub(ua.p); const l = _b.length(); _b.multiplyScalar(Math.max(0.1, l - this.hand[s] * 0.7) / Math.max(l, 1e-4)); _a.lerp(_b, onHaft); }
    const d = clamp(_a.length(), Math.abs(L1 - L2) + 0.12 * A, (L1 + L2) * 0.998); _a.normalize(); // _a: direction to the wrist
    const back = Math.max(0, -z); _b.set(sg * (0.5 + back * 0.7), -0.65 + back * 0.6, -0.55 + back * 0.4).applyQuaternion(ch.D); _b.addScaledVector(_a, -_b.dot(_a)); if (_b.lengthSq() < 1e-5) _b.set(0, 0, -1).addScaledVector(_a, _a.z); _b.normalize(); if (swivel) _b.applyAxisAngle(_a, swivel * RAD * sg);
    const ca = clamp((L1 * L1 + d * d - L2 * L2) / (2 * L1 * d), -1, 1), sa = Math.sqrt(1 - ca * ca); _c.copy(_a).multiplyScalar(ca).addScaledVector(_b, sa); // upper arm direction
    ua.D.copy(frameQ(_c, _b, _q)).multiply(this.rest[s].ua); fa.p.copy(ua.p).addScaledVector(_c, L1); ha.p.copy(ua.p).addScaledVector(_a, d); _d.subVectors(ha.p, fa.p).normalize(); fa.D.copy(frameQ(_d, _b, _q)).multiply(this.rest[s].fa);
    euler(hy * sg, 0, -hp * sg, _q); ha.D.copy(fa.D).multiply(_q); this._palm(s);
    if (onHaft > 0) { _e.set(0, 1, 0).applyQuaternion(this.wq); this._hold(s, _e, onHaft); }
    const cu = lerp(4, 74, clamp01(grip)) * RAD; for (const f of this.fingers[s]) { _q.setFromAxisAngle(_x.set(1, 0, 0), f.thumb ? cu * 0.35 : cu); f.bone.quaternion.copy(f.rq).multiply(_q); }
  }
  _palm(s) { const J = this.b['ha' + s]; this.palm[s].set(s === 'R' ? -1 : 1, 0, 0).applyQuaternion(J.D).multiplyScalar(this.hand[s] * 0.8).add(J.p); }
  /** Turn a hand so that a haft along `axis` lies across its palm. */
  _hold(s, axis, w) { const J = this.b['ha' + s], sg = s === 'R' ? -1 : 1; _g.set(sg, 0, 0).applyQuaternion(this.b['fa' + s].D); _f.copy(_g).addScaledVector(axis, -_g.dot(axis)); if (_f.lengthSq() < 1e-4) return; frameQ(_f.normalize(), axis, _q3).multiply(this.rest[s].ha); if (w >= 1) J.D.copy(_q3); else J.D.slerp(_q3, w); this._palm(s); }
  _leg(s, foot, yaw, pitch) {
    const B = this.b, sg = s === 'R' ? -1 : 1, th = B['th' + s], sh = B['sh' + s], ft = B['ft' + s], L1 = this.leg[0], L2 = this.leg[1], ry = wrap(yaw - this.oyaw);
    th.p.subVectors(th.rp, B.hips.rp).applyQuaternion(B.hips.D).add(B.hips.p); _a.subVectors(foot, th.p); const d = clamp(_a.length(), Math.abs(L1 - L2) + 0.05, (L1 + L2) * 0.999); _a.normalize();
    _b.set(Math.sin(ry) + sg * 0.16, 0, Math.cos(ry)).addScaledVector(_a, -(_a.x * (Math.sin(ry) + sg * 0.16) + _a.z * Math.cos(ry))); if (_b.lengthSq() < 1e-5) _b.set(0, 1, 0); _b.normalize();
    const ca = clamp((L1 * L1 + d * d - L2 * L2) / (2 * L1 * d), -1, 1), sa = Math.sqrt(1 - ca * ca); _c.copy(_a).multiplyScalar(ca).addScaledVector(_b, sa); th.D.copy(frameQ(_c, _b, _q)).multiply(this.rest[s].th); sh.p.copy(th.p).addScaledVector(_c, L1); ft.p.copy(th.p).addScaledVector(_a, d); _d.subVectors(ft.p, sh.p).normalize(); sh.D.copy(frameQ(_d, _b, _q)).multiply(this.rest[s].sh);
    euler(ry / RAD, pitch, 0, ft.D);
  }
  /** World position of a joint ('haR', 'hd', 's3', ...) from the last solve. */
  joint(k, out) { return this.world(out.copy(this.b[k].p)); }
  tip(s, out, reach = 1.9) { const J = this.b['ha' + s]; return this.world(out.set(s === 'R' ? -1 : 1, 0, 0).applyQuaternion(J.D).multiplyScalar(this.hand[s] * reach).add(J.p)); }
  world(v) { const c = Math.cos(this.oyaw), n = Math.sin(this.oyaw), x = v.x, z = v.z; v.x = this.opos.x + x * c + z * n; v.z = this.opos.z - x * n + z * c; v.y += this.opos.y; return v; }
  /** A point on the held weapon, metres from the grip towards the blade. */
  onWeapon(d, out) { return this.world(out.set(0, d, 0).applyQuaternion(this.wq).add(this.grip)); }
}
const WFIX = new Q4().setFromRotationMatrix(new M4().makeBasis(new V3(0, -1, 0), new V3(1, 0, 0), new V3(0, 0, 1))); // weapon model: haft +Y, edge +Z; frameQ gives x = haft, z = edge

// ------------------------------------------------------------------------------------------------ stand-in bodies on the same skeleton
// joint: parent, position, then the bone's Y and Z axes in the T-pose (UAL, metres for a 1.7 m body)
const SK = { hips: [null, 0, .917, -.05, 0, .97, .25, 0, -.25, .97], spine001: ['hips', 0, 1.051, -.016, 0, .99, .12, 0, -.12, .99], spine002: ['spine001', 0, 1.174, 0, 0, 1, -.03, 0, .03, 1], spine003: ['spine002', 0, 1.315, -.005, 0, 1, -.03, 0, .03, 1], neck: ['spine003', 0, 1.488, -.011, 0, .98, .19, 0, -.19, .98], head: ['neck', 0, 1.569, .005, 0, 1, .03, 0, -.03, 1],
  shoulderL: ['spine003', .019, 1.458, .071, .86, 0, -.51, 0, 1, 0], upper_armL: ['shoulderL', .192, 1.441, -.065, 1, 0, 0, 0, 0, 1], forearmL: ['upper_armL', .466, 1.441, -.07, 1, 0, 0, 0, 0, 1], handL: ['forearmL', .739, 1.441, -.065, 1, 0, 0, 0, 0, 1], thighL: ['hips', .089, .932, .001, 0, -1, 0, 0, 0, -1], shinL: ['thighL', .089, .532, -.001, 0, -1, -.08, 0, .08, -1], footL: ['shinL', .089, .104, -.036, 0, -.51, .86, 0, -.86, -.51], toeL: ['footL', .089, .015, .113, 0, 0, 1, 0, 1, 0] };
/** Skeleton with UAL names and rest axes. shape(name, V3) may move joints to fit another body. Returns {root, bones:{name:Bone}, at(name)->V3}. extra: [[name, parent, x,y,z]] */
export function makeSkeleton(shape = (n, p) => p, extra = []) {
  const T = {}; for (const k in SK) { T[k] = SK[k]; if (k.endsWith('L')) { const [p, x, y, z, ax, ay, az, bx, by, bz] = SK[k]; T[k.slice(0, -1) + 'R'] = [p.endsWith('L') ? p.slice(0, -1) + 'R' : p, -x, y, z, -ax, ay, az, -bx, by, bz]; } }
  for (const [n, p, x, y, z] of extra) T[n] = [p, x, y, z, 0, 1, 0, 0, 0, 1]; const root = new THREE.Group(), W = {}, bones = {}, X = new V3(), Y = new V3(), Z = new V3();
  for (const k in T) { const [p, x, y, z, ax, ay, az, bx, by, bz] = T[k]; Y.set(ax, ay, az).normalize(); Z.set(bx, by, bz).normalize(); X.crossVectors(Y, Z).normalize(); Z.crossVectors(X, Y); W[k] = new M4().makeBasis(X, Y, Z).setPosition(shape(k, new V3(x, y, z))); const b = bones[k] = new THREE.Bone(); b.name = extra.some((e) => e[0] === k) ? k : 'DEF-' + k; const L = p ? new M4().copy(W[p]).invert().multiply(W[k]) : W[k]; L.decompose(b.position, b.quaternion, b.scale); (p ? bones[p] : root).add(b); }
  root.updateMatrixWorld(true); return { root, bones, at: (k) => new V3().setFromMatrixPosition(W[k]) };
}
/** Collects rigid parts, each following one bone, into one skinned mesh per material. add(material, bone, geometry (in T-pose space), scale of uv) */
export class Parts {
  constructor(sk) { this.sk = sk; this.names = Object.keys(sk.bones); this.lists = new Map(); this.w = new Set(); }
  add(mat, bone, g, uv = 1) { g = g.index ? g.toNonIndexed() : g; const P = g.attributes.position, N = g.attributes.normal, n = P.count, U = new Float32Array(n * 2), I = new Uint16Array(n * 4), W = new Float32Array(n * 4), b = this.names.indexOf(bone); for (let i = 0; i < n; i++) { const ax = Math.abs(N.getX(i)), ay = Math.abs(N.getY(i)), az = Math.abs(N.getZ(i)); U[i * 2] = (ax > ay && ax > az ? P.getZ(i) : P.getX(i)) * uv; U[i * 2 + 1] = (ay > ax && ay >= az ? P.getZ(i) : P.getY(i)) * uv; I[i * 4] = b; W[i * 4] = 1; }
    let L = this.lists.get(mat); if (!L) this.lists.set(mat, (L = [])); L.push({ p: P.array.slice(0, n * 3), n: N.array.slice(0, n * 3), U, I, W, c: n }); return this; }
  build() { const out = [], sk = new THREE.Skeleton(this.names.map((n) => this.sk.bones[n])); for (const [mat, L] of this.lists) { let c = 0; for (const e of L) c += e.c; const g = new THREE.BufferGeometry(), put = (k, s, C, name) => { const a = new C(c * s); let o = 0; for (const e of L) { a.set(e[k], o); o += e[k].length; } g.setAttribute(name, new THREE.BufferAttribute(a, s)); }; put('p', 3, Float32Array, 'position'); put('n', 3, Float32Array, 'normal'); put('U', 2, Float32Array, 'uv'); put('I', 4, Uint16Array, 'skinIndex'); put('W', 4, Float32Array, 'skinWeight'); const m = new THREE.SkinnedMesh(g, mat); m.frustumCulled = false; m.castShadow = m.receiveShadow = true; m.bind(sk, new M4()); this.sk.root.add(m); out.push(m); } return out; }
}
/** Tapered limb between two points, with rings: prof [[t, radius], ...]. */
export function limb(a, b, prof, seg = 12, flat = 1) { const d = new V3().subVectors(b, a), l = d.length(), pts = prof.map(([t, r]) => new THREE.Vector2(Math.max(r, 1e-3), t * l)); const g = new THREE.LatheGeometry(pts, seg); if (flat !== 1) g.scale(1, 1, flat); g.applyQuaternion(new Q4().setFromUnitVectors(new V3(0, 1, 0), d.normalize())); g.translate(a.x, a.y, a.z); g.computeVertexNormals(); return g; }
export const box = (w, h, d, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => { const g = new THREE.BoxGeometry(w, h, d); g.applyMatrix4(new M4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)).setPosition(x, y, z)); return g; };

// ------------------------------------------------------------------------------------------------ visuals that must read at a glance, so they do not depend on G.fx
const MARKS = 72, TYPES = { disc: 0, ring: 1, sector: 2, line: 3, patch: 4, glow: 5 };
const MARK_VERT = `precision highp float;
${FRAME_GLSL}
uniform mat4 projectionMatrix, viewMatrix; in vec3 position; in vec4 aXf, aSh, aCo, aTi; out vec2 vP; flat out vec4 vSh, vCo, vTi; out vec3 vW;
void main() { vSh = aSh; vCo = aCo; vTi = aTi; vec2 q = position.xz; float T = aSh.x; vec3 w;
  if (T > 4.5) { vP = q; vec4 v = viewMatrix * vec4(aXf.xyz, 1.0); v.xy += q * aSh.y; v.z += aSh.z; gl_Position = projectionMatrix * v; vW = aXf.xyz; return; }
  vec2 p = T > 2.5 && T < 3.5 ? vec2(q.x * (aSh.z + 0.5), (q.y * 0.5 + 0.5) * (aSh.y + 1.0) - 0.5) : q * (T > 0.5 && T < 1.5 ? aSh.y + aSh.z + 0.8 : aSh.y + 0.6);
  vP = p; float c = cos(aXf.w), s = sin(aXf.w); w = aXf.xyz + vec3(p.x * c + p.y * s, 0.0, -p.x * s + p.y * c); vW = w; vec4 v = viewMatrix * vec4(w, 1.0); v.z += 0.03; gl_Position = projectionMatrix * v; }`;
/* What glows keeps its colour when the eye has opened up for the night (exposure 13 in the well): gold, vermilion and teal are how a blow says what it is, and white says nothing. */
const GLARE_GLSL = 'float glare() { return pow(max(1.0, uExposure * 0.67), -0.62); }';
/** The same for emissive materials. */
export const glare = (G) => Math.pow(Math.max(1, (G.render?.env?.exposureEstimate ?? 1) * 0.67), -0.85);
const MARK_FRAG = `precision highp float;
${FRAME_GLSL}
${GLARE_GLSL}
in vec2 vP; flat in vec4 vSh, vCo, vTi; in vec3 vW; out vec4 fragColor;
vec2 h2(vec2 p) { p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3))); return fract(sin(p) * 43758.5453); }
float edge(vec2 x) { vec2 n = floor(x), f = fract(x), mg = vec2(0.0), mr = vec2(0.0); float md = 8.0; for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) { vec2 g = vec2(i, j), r = g + h2(n + g) - f; float d = dot(r, r); if (d < md) { md = d; mr = r; mg = g; } }
  md = 8.0; for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) { vec2 g = mg + vec2(i, j), r = g + h2(n + g) - f; if (dot(mr - r, mr - r) > 1e-5) md = min(md, dot(0.5 * (mr + r), normalize(r - mr))); } return md; }
float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h2(i).x, h2(i + vec2(1, 0)).x, f.x), mix(h2(i + vec2(0, 1)).x, h2(i + vec2(1, 1)).x, f.x), f.y); }
void main() { float T = vSh.x, k = vCo.x, a = vCo.y, heat = vCo.z, seed = vCo.w; if (a <= 0.001) discard; float gl = glare(); vec3 col = vTi.rgb * gl;
  if (T > 4.5) { float r = length(vP); float q = max(0.0, 1.0 - r), g = q * q * 1.25 / (1.0 + 30.0 * r * r); /* a point with a long tail: a bell curve clips to a flat disc with a rim once the eye has opened up in the dark */ fragColor = vec4(col * g * a, 0.0); return; }
  float d, prog; vec2 p = vP;
  if (T < 0.5) { float r = length(p); d = r - vSh.y; prog = r / vSh.y; }
  else if (T < 1.5) { float r = length(p); d = abs(r - vSh.y) - vSh.z; prog = 0.0; }
  else if (T < 2.5) { float r = length(p), an = abs(atan(p.x, p.y)) - vSh.w; d = max(r - vSh.y, max(r * sin(clamp(an, -1.57, 1.57)), vSh.z - r)); prog = r / vSh.y; }
  else if (T < 3.5) { vec2 q = abs(vec2(p.x, p.y - vSh.y * 0.5)) - vec2(vSh.z, vSh.y * 0.5); d = max(q.x, q.y); prog = p.y / vSh.y; }
  else { float an = atan(p.x, p.y), r = length(p); d = r - vSh.y * (0.78 + 0.3 * vn(vec2(an * 1.6 + seed * 9.0, seed * 31.0)) + 0.12 * vn(vW.xz * 3.0)); prog = 0.0; }
  float far = length(vW - uCamPos), lod = smoothstep(26.0, 9.0, far), wob = (vn(vW.xz * 2.3 + seed) - 0.5) * 0.22; d += wob * 0.6;
  float inn = smoothstep(0.02, -0.35, d), e1 = edge(vW.xz * 1.35 + seed), crack = smoothstep(0.075 + 0.05 * heat, 0.0, e1), fine = smoothstep(0.05, 0.0, edge(vW.xz * 4.1 + seed)) * lod * 0.45;
  float front = smoothstep(k * 1.2 + 0.03, k * 1.2 - 0.16, prog), lead = exp(-pow((prog - k * 1.1) * 7.0, 2.0)) * (1.0 - step(1.0, k));
  float rim = exp(-abs(d) * (T > 0.5 && T < 1.5 ? 7.0 : 13.0)), breathe = 0.82 + 0.18 * sin(uTime * 9.0 + seed * 20.0 + vW.x * 2.0);
  if (T > 3.5) { float cool = vn(vW.xz * 1.1 + seed * 7.0 + uTime * 0.05), body = inn * (0.16 + 0.5 * cool * cool) * heat; float g = inn * (crack * 1.6 + fine) * (0.35 + heat) + body; vec3 bb = mix(vec3(0.55, 0.035, 0.004), mix(vec3(1.0, 0.24, 0.035), vec3(1.0, 0.62, 0.26), heat * heat), clamp(g * heat, 0.0, 1.0)); fragColor = vec4(bb * gl * g * a * breathe, inn * a * heat * 0.42); return; }
  float g = inn * front * (crack * 1.25 + fine * 0.7 + 0.055 + 0.1 * k * k) + rim * (0.35 + 0.65 * k) * (T > 0.5 && T < 1.5 ? 1.0 : 0.8) + inn * lead * 0.5; g *= mix(1.0, breathe, 0.5);
  fragColor = vec4(mix(col, vec3(dot(col, vec3(0.34))) + col * 0.6, clamp(g * heat * 0.4, 0.0, 0.6)) * g * a, min(0.72, (inn * (0.34 + 0.3 * front) + rim * 0.25) * a)); }`;
const VOL_VERT = `precision highp float;
#define VJ_NO_ENVMAP
${FRAME_GLSL}
${ENV}
uniform mat4 projectionMatrix, viewMatrix, modelMatrix; in vec3 position, normal; in vec2 uv; out vec2 vUv; out vec3 vW, vN; out vec3 vL;
void main() { vUv = uv; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vN = normalize(mat3(modelMatrix) * normal); vec3 L = max(envDiffuse(vec3(0.0, 1.0, 0.0)), 0.0) * 0.7 + max(envDiffuse(vN), 0.0) * 0.5; for (int i = 0; i < int(uLightN.x + 0.5); i++) { vec3 d = uPointPos[i].xyz - w.xyz; float r2 = dot(d, d), q = clamp(1.0 - r2 / (uPointPos[i].w * uPointPos[i].w), 0.0, 1.0); L += uPointCol[i].rgb * q * q / (r2 + 0.6); } vec3 tv = normalize(w.xyz - uCamPos); L += uSunColor.rgb * (0.10 + 0.55 * pow(max(dot(tv, uSunDir), 0.0), 3.0)) * max(uSunDir.y * 4.0, 0.0) / (1.0 + max(uSunDir.y * 4.0, 0.0)) * smoothstep(-14.0, -6.0, w.y); vL = L * 0.3183; gl_Position = projectionMatrix * viewMatrix * w; }`;
const VOL_FRAG = `precision highp float;
${FRAME_GLSL}
${GLARE_GLSL}
uniform vec4 uP; uniform vec3 uTint, uGlow; in vec2 vUv; in vec3 vW, vN, vL; out vec4 fragColor;
float h1(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float n3(vec3 x) { vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f); return mix(mix(mix(h1(i), h1(i + vec3(1, 0, 0)), f.x), mix(h1(i + vec3(0, 1, 0)), h1(i + vec3(1, 1, 0)), f.x), f.y), mix(mix(h1(i + vec3(0, 0, 1)), h1(i + vec3(1, 0, 1)), f.x), mix(h1(i + vec3(0, 1, 1)), h1(i + vec3(1, 1, 1)), f.x), f.y), f.z); }
void main() { float t = uP.y, kind = uP.x, a; vec3 V = normalize(uCamPos - vW); float face = abs(dot(normalize(vN), V)); vec2 u = vUv; vec3 col;
  if (kind < 0.5) { float an = u.x * 6.2831853, sw = t * (5.5 - 2.5 * u.y) + u.y * 5.0; vec3 q = vec3(cos(an - sw) * 2.2, u.y * 5.0 - t * 1.6, sin(an - sw) * 2.2); float n = n3(q) * 0.6 + n3(q * 2.7 + 3.0) * 0.4; float str = n3(vec3(q.x * 1.3, q.y * 0.35, q.z * 1.3) + 7.0); a = smoothstep(0.34, 0.74, n * 0.65 + str * 0.35 + 0.1 * (1.0 - u.y)) * smoothstep(0.0, 0.16, u.y) * smoothstep(1.0, 0.55, u.y + 0.25 * str) * smoothstep(0.05, 0.85, face); col = uTint * vL * (0.35 + 1.3 * n * str) + (uGlow * glare()) * pow(n, 3.0) * (1.2 - u.y); }
  else if (kind < 1.5) { float an = u.x * 6.2831853; vec3 q = vec3(cos(an) * 9.0, u.y * 2.0 - t * 2.4, sin(an) * 9.0); float n = n3(q) * 0.6 + n3(q * 2.9) * 0.4; a = smoothstep(0.3, 0.75, n + 0.35 * (1.0 - u.y)) * smoothstep(1.0, 0.25, u.y) * smoothstep(0.02, 0.3, face); col = uTint * vL * (0.7 + 0.6 * n) + (uGlow * glare()) * (1.0 - u.y) * (0.4 + n); }
  else { float an = u.x * 6.2831853; vec3 q = vec3(cos(an) * (1.0 + u.y * 2.5), u.y * 4.0 - t * 5.5, sin(an) * (1.0 + u.y * 2.5)); float n = n3(q * 1.3) * 0.55 + n3(q * 3.1) * 0.45; a = smoothstep(0.34 + 0.2 * u.y, 0.8, n) * smoothstep(1.0, 0.35, u.y) * smoothstep(0.0, 0.04, u.y) * smoothstep(0.0, 0.5, face); col = uTint * vL * 0.6 + (uGlow * glare()) * pow(n * 1.25, 2.0) * (1.35 - u.y); }
  a *= uP.z * smoothstep(0.6, 3.0, length(uCamPos - vW)); if (a < 0.003) discard; fragColor = vec4(col, a * uP.w); }`;

export class BossFx {
  constructor(G) {
    this.G = G; this.group = new THREE.Group(); this.group.name = 'boss-fx'; this.t = 0; this.marks = Array.from({ length: MARKS }, () => ({ on: false })); this.vols = []; this.lights = new Set(); this.handles = new Set();
    const g = this.geo = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, -1, -1, 0, 1, 1, 0, 1, 1, 0, -1], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); this.at = {}; for (const n of ['aXf', 'aSh', 'aCo', 'aTi']) { const a = this.at[n] = new THREE.InstancedBufferAttribute(new Float32Array(MARKS * 4), 4); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(n, a); } g.instanceCount = 0;
    const m = this.mark_ = new THREE.Mesh(g, new THREE.RawShaderMaterial({ name: 'boss-marks', glslVersion: THREE.GLSL3, vertexShader: MARK_VERT, fragmentShader: MARK_FRAG, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, side: THREE.DoubleSide })); m.frustumCulled = false; m.layers.set(1); m.visible = false; m.renderOrder = 2; this.group.add(m); G.scene?.add(this.group);
  }
  /** A mark on the ground. {type, x,y,z, yaw, a, b, c, tint:[r,g,b], charge (s until k = 1), hold, fade, alpha, heat, follow(m)} -> mark: change its fields freely; m.kill(fade).
   *  disc a=radius | ring a=radius b=half thickness | sector a=outer b=inner c=half angle | line a=length b=half width | patch (hot ground) a=radius heat 0..1 | glow (billboard) a=radius b=towards camera */
  mark(o) { let m = this.marks.find((q) => !q.on); if (!m) { m = this.marks.reduce((x, y) => (y.t / (y.charge + y.hold + 0.01) > x.t / (x.charge + x.hold + 0.01) ? y : x)); } for (const k in m) delete m[k]; Object.assign(m, { x: 0, y: 0, z: 0, yaw: 0, a: 1, b: 0.3, c: 0.5, tint: EMBER, charge: 0.5, hold: 1e9, fade: 0.3, alpha: 1, heat: 0, k: 0, on: true, t: 0, out: -1, seed: (this.seed = ((this.seed || 0) + 0.37) % 1) }, o); m.ty = TYPES[o.type || 'disc']; m.kill = (f = m.fade) => { if (m.out < 0) { m.out = 0; m.fade = Math.max(0.01, f); } }; return m; }
  /** kind 'whirl' {r, h} | 'wave' {h} (scale it: set({r})) | 'breath' {length, r}. -> {obj, alpha, set, stop(fade)} */
  vol(kind, o = {}) {
    let g; const seg = 40, K = { whirl: 0, wave: 1, breath: 2 }[kind], lathe = (pts) => { const q = new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), seg); return q; };
    if (K === 0) { const r = o.r || 1.1, h = o.h || 4; g = lathe(Array.from({ length: 13 }, (_, i) => { const t = i / 12; return [r * (0.42 + 0.75 * t * t + 0.12 * Math.sin(t * 7)), t * h]; })); } else if (K === 1) g = lathe(Array.from({ length: 6 }, (_, i) => [1 + 0.03 * Math.sin(i), (i / 5) * (o.h || 1.2)])); else { const L = o.length || 9, r = o.r || 3; g = lathe(Array.from({ length: 12 }, (_, i) => { const t = i / 11; return [0.22 + (r - 0.22) * t ** 0.8, t * L]; })); g.rotateX(Math.PI / 2); }
    const mat = new THREE.RawShaderMaterial({ name: 'boss-vol', glslVersion: THREE.GLSL3, vertexShader: VOL_VERT, fragmentShader: VOL_FRAG, transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uP: { value: new THREE.Vector4(K, 0, 1, o.alpha ?? 0.8) }, uTint: { value: new V3(...(o.tint || [0.62, 0.5, 0.38])) }, uGlow: { value: new V3(...(o.glow || [0, 0, 0])) } } }), mesh = new THREE.Mesh(g, mat); mesh.frustumCulled = false; mesh.layers.set(1); mesh.renderOrder = 1; /* before the marks: the heart is seen through the dust */
    const v = { kind, obj: new THREE.Group(), alpha: 1, now: 0, rate: 6, out: false, mat, stop: (f = 0.4) => { v.alpha = 0; v.rate = 3 / Math.max(0.05, f); v.out = true; } }; v.obj.add(mesh); if (K === 0) { const b = new THREE.Mesh(g, mat); b.scale.set(0.62, 0.93, 0.62); b.rotation.y = 2; b.layers.set(1); b.frustumCulled = false; v.obj.add(b); } this.group.add(v.obj); this.vols.push(v); return v;
  }
  /** Salt crystals bursting from the ground at x, z after `delay`, gone after `hold`. */
  spikes(x, y, z, delay = 0, hold = 1.6, size = 1, tilt = 0) {
    if (!this.crystal) { const n = 240, parts = [], r = this.G.rng || Math.random; for (let i = 0; i < 5; i++) { const a = i * 1.26 + 0.4, d = i ? 0.2 : 0, h = i ? 0.55 + 0.18 * ((i * 7) % 3) : 1.25, g = new THREE.CylinderGeometry(0.012, i ? 0.095 : 0.15, h, 6, 1); g.translate(0, h / 2 - 0.08, 0); g.rotateY(i * 2.1); g.rotateX(i ? 0.42 : 0.06); g.rotateY(a); g.translate(Math.sin(a) * d, 0, Math.cos(a) * d); parts.push(g.toNonIndexed()); } let c = 0; for (const g of parts) c += g.attributes.position.count; const P = new Float32Array(c * 3); let o = 0; for (const g of parts) { P.set(g.attributes.position.array, o); o += g.attributes.position.array.length; } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.computeVertexNormals(); g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(c * 2), 2));
      const mat = new THREE.MeshStandardMaterial({ name: 'salt', color: 0xe9dccb, roughness: 0.32, metalness: 0, emissive: 0xff5a18, emissiveIntensity: 0.05 }); this.G.mat?.patch?.(mat, { dust: 0, wet: 0, instanceVar: 0.2 }); const m = this.crystal = new THREE.InstancedMesh(g, mat, n); m.count = 0; m.frustumCulled = false; m.castShadow = m.receiveShadow = true; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.group.add(m); this.sp = []; this.spr = r; }
    if (this.sp.length < 240) this.sp.push({ x, y, z, t: -delay, hold, size: size * (0.8 + 0.4 * this.spr()), yaw: this.spr() * 6.28, tilt });
  }
  light(o) { const l = this.G.world?.light?.({ type: 'point', flicker: 0.3, ...o }); if (l) this.lights.add(l); return l || null; }
  /** G.fx wrappers that are always safe. */
  burst(id, o) { try { this.G.fx?.burst?.(id, o); } catch (e) { warnOnce('fx ' + id, e); } }
  attach(id, at, o) { let h = null; try { h = this.G.fx?.attach?.(id, at, o) || null; } catch (e) { warnOnce('fx ' + id, e); } const w = { real: !!h, h, stop: (f) => { try { h?.stop?.(f); } catch { /* gone */ } this.handles.delete(w); } }; this.handles.add(w); return w; }
  update(dt) {
    this.t += dt; let n = 0; const A = this.at, X = A.aXf.array, S = A.aSh.array, C = A.aCo.array, T = A.aTi.array;
    for (const m of this.marks) { if (!m.on) continue; m.t += dt; m.follow?.(m); m.k = clamp01(m.t / Math.max(0.01, m.charge)); if (m.out < 0 && m.t > m.charge + m.hold) m.out = 0; let a = m.alpha * Math.min(1, m.t / 0.1); if (m.out >= 0) { m.out += dt; a *= 1 - m.out / m.fade; if (a <= 0) { m.on = false; continue; } }
      const o = n++ * 4; X[o] = m.x; X[o + 1] = m.y + 0.035; X[o + 2] = m.z; X[o + 3] = m.yaw; S[o] = m.ty; S[o + 1] = m.a; S[o + 2] = m.b; S[o + 3] = m.c; C[o] = m.k; C[o + 1] = a; C[o + 2] = m.heat; C[o + 3] = m.seed; T[o] = m.tint[0]; T[o + 1] = m.tint[1]; T[o + 2] = m.tint[2]; T[o + 3] = 0; }
    this.geo.instanceCount = n; this.mark_.visible = n > 0; if (n) for (const k in A) { A[k].clearUpdateRanges(); A[k].addUpdateRange(0, n * 4); A[k].needsUpdate = true; }
    for (let i = this.vols.length - 1; i >= 0; i--) { const v = this.vols[i]; v.now += (v.alpha - v.now) * Math.min(1, v.rate * dt); const p = v.mat.uniforms.uP.value; p.y += dt; p.z = v.now; if (v.out && v.now < 0.02) { v.obj.removeFromParent(); v.obj.children[0].geometry.dispose(); v.mat.dispose(); this.vols.splice(i, 1); } }
    if (this.crystal) { let c = 0; for (let i = this.sp.length - 1; i >= 0; i--) { const s = this.sp[i]; s.t += dt; if (s.t > s.hold + 0.5) { this.sp[i] = this.sp[this.sp.length - 1]; this.sp.pop(); continue; } } for (const s of this.sp) { if (s.t < 0) continue; const up = s.t < s.hold ? ease.snap(clamp01(s.t / 0.16)) : 1 - ease.in(clamp01((s.t - s.hold) / 0.5)); _m.makeRotationY(s.yaw); _a.set(s.size, s.size * Math.max(0.01, up), s.size); _m.scale(_a); _m.setPosition(s.x, s.y - 0.1 * (1 - up), s.z); this.crystal.setMatrixAt(c++, _m); } this.crystal.count = c; this.crystal.visible = c > 0; if (c) this.crystal.instanceMatrix.needsUpdate = true; }
  }
  dispose() { for (const h of [...this.handles]) h.stop(0.2); for (const l of this.lights) try { l.remove?.(); } catch { /* gone */ } this.lights.clear(); for (const v of this.vols) { v.obj.children[0].geometry.dispose(); v.mat.dispose(); } this.vols.length = 0; this.geo.dispose(); this.mark_.material.dispose(); this.crystal?.geometry.dispose(); this.crystal?.material.dispose(); this.group.removeFromParent(); }
}
export const EMBER = [3.2, 0.72, 0.12], GOLD = [2.3, 1.72, 0.55], SALT = [1.5, 1.35, 1.2], TEAL = [0.35, 1.5, 1.7], VERMILION = [3.1, 0.22, 0.1];
const warned = new Set(); export const warnOnce = (k, e) => { if (!warned.has(k)) { warned.add(k); console.warn('[boss] ' + k, e?.message || e || ''); } };

// ------------------------------------------------------------------------------------------------ the actor
let serial = 0; const _p0 = new V3(), _p1 = new V3(), _st = { x: 0, z: 0, dist: 0 };
/** Is this hit the thrown weapon, on its way out or on its way home? null for everything else. */
export function flightOf(G, hit) { const k = String(hit.kind || ''); if (/recall|return|tear/i.test(k)) return 'recall'; if (/throw|thrown|flight/i.test(k)) return 'throw'; if (k) return null; const s = G.vajra?.state; return hit.source === 'vajra' || hit.source === G.vajra ? (s === 'recall' ? 'recall' : 'throw') : null; }

export class BossActor {
  static id = 'boss';
  /** opts: {arena, phase, intro (default true), pos, yaw}. Subclasses set the numbers, build the body in load() and write *fight(), *opening(), *finale(). */
  constructor(G, opts = {}) {
    this.G = G; this.opts = opts; this.id = this.constructor.id; this.name = `boss.${this.id}.name`; this.diff = difficulty(G); this.rng = G.rng?.fork ? G.rng.fork(this.id.length * 97 + 13) : Math.random; this.rngLook = G.rng?.fork ? G.rng.fork(this.id.length * 97 + 14) : Math.random; /* blinks, grit: never the fight */
    this.team = 'asura'; this.boss = true; this.weight = 10; this.executable = false; this.alive = true; this.pos = new V3(); this.vel = new V3(); this.yaw = 0; this.radius = 1; this.height = 3; this.hp = this.maxHp = 1000; this.poise = this.maxPoise = 100; this.superArmour = false; this.immune = false; this.vajra = 'stick'; this.surface = 'clay';
    this.phase = 1; this.phases = [1]; this.gate = 0; this.state = 'dormant'; this.time = 0; this.brain = new Script(); this.side = new Script(); this.tests = []; this.parts = new Map(); this.atk = null; this.fx = new BossFx(G); this.wish = new V3(); this.accel = 14; this.turn = { yaw: null, rate: 0 }; this._since = 0; this._hold = 0; this._offs = []; this._hints = {}; this._stamp = { t: -1, k: null, s: null };
    this.stats = { time: 0, idle: 0, maxIdle: 0, attacks: {}, landed: 0, evaded: 0, blocked: 0, parried: 0, dealt: 0, staggers: 0, weak: 0 }; this.onDone = null; this.model = null; this.rig = null; this.placeholder = false; this.sealed = false; this._poolT = 0; this._feetSounds = true;
  }
  // ---- life cycle
  async load() {}
  /** Stand somewhere without fighting: for level dressing and cutscenes. */
  stand(pos, yaw, p) { this.pos.copy(pos); this.yaw = yaw; if (this.rig) { if (p) this.rig.set(p); this.rig.place(this.pos, this.yaw); this.rig.solve(1); } }
  start(phase = 1) {
    const C = this.G.combat; this.diff = difficulty(this.G); this.phase = phase; this.hp = this.maxHp; this.poise = this.maxPoise; C?.register?.(this); this.state = 'intro'; this.brain.run(this._run(phase), 'intro');
    this._offs.push(this.G.events.on('player:die', () => { if (this.state !== 'won' && this.state !== 'done') this.rest(); }));
  }
  *_run(phase) {
    this.seal(true); this.setup?.(phase); if (this.opts.intro !== false) { this.G.events.emit('boss:intro', { id: this.id }); yield* this.intro(); } this.G.events.emit('boss:start', { id: this.id, name: this.name, hp: this.hp, maxHp: this.maxHp, phase }); this.G.events.emit('boss:phase', { id: this.id, phase }); this._hp(true); this.state = 'fight'; this._idle = 0; yield* this.fight();
  }
  *intro() { yield 1; }
  *fight() { while (true) yield 1; }
  *opening() { yield 2; }
  *finale() { yield 2; }
  /** The player is down. Stop hurting, step back, wait. */
  rest() { this.state = 'won'; this.calm(); this.brain.run(this.gloat(), 'won'); }
  *gloat() { while (true) yield 1; }
  /** Drop every running attack, mark and opening. */
  calm() { for (const t of this.tests) t.A.done = true; this.tests.length = 0; this.atk = null; for (const m of this.fx.marks) if (m.on && !m.keep) m.kill(0.35); for (const k of this.parts.keys()) this.close(k); this.superArmour = false; }
  end() { // defeated: *finale() plays out, then the fight resolves
    if (this.state === 'outro' || this.state === 'done') return; this.state = 'outro'; this.alive = false; this.calm(); this.G.combat?.unregister?.(this); this.G.events.emit('boss:outro', { id: this.id, stage: 'start' }); this.G.time?.slow?.(0.35, 0.7); this.brain.run(this._outro(), 'outro');
  }
  *_outro() { yield* this.finale(); this.seal(false); this.state = 'done'; this.release(); const r = { id: this.id, time: this.stats.time, ...this.endInfo }; this.G.events.emit('boss:end', r); this.onDone?.({ ...r, stats: this.stats }); while (true) yield* this.after(); }
  *after() { yield 1; }
  dispose() { this.brain.stop(); this.side.stop(); for (const f of this._offs) f(); this._offs.length = 0; const C = this.G.combat; for (const p of this.parts.values()) C?.unregister?.(p); C?.unregister?.(this); if (this.sealed) this.seal(false); this.release(); this.fx.dispose(); this.model?.traverse?.((o) => { if (o.isMesh && this.placeholder) o.geometry.dispose(); }); this.model?.removeFromParent(); this.model = null; }
  // ---- damage in
  /** Subclasses: return {mult, flat, blocked, ignored}. Damage is hit.dmg * mult + flat. */
  onHit() { return null; }
  takeHit(hit) {
    if (!this.alive || this.immune || this.state !== 'fight' && this.state !== 'stagger') return { killed: false, blocked: true, ignored: !this.alive || this.state === 'won' }; const S = this._stamp;
    if (S.t === this.time && S.k === hit.kind && S.s === hit.source && !hit.tick && S.d !== hit.target) return { killed: false, blocked: false, ignored: true }; S.t = this.time; S.k = hit.kind; S.s = hit.source; S.d = hit.target;
    const r = this.onHit(hit, flightOf(this.G, hit)) || {}; if (r.ignored) return { killed: false, blocked: false, ignored: true }; if (r.blocked) { return { killed: false, blocked: true, bounce: true }; }
    this.damage(hit.dmg * (r.mult ?? 1) + (r.flat || 0), hit); if (hit.reaction === 'stagger' && this.alive && !r.noStagger) this.stagger(hit.parry ? 'parry' : 'poise'); return { killed: !this.alive, blocked: false };
  }
  damage(n, hit) { if (!(n > 0) || !this.alive) return; const before = this.hp; this.hp = Math.max(this.gate, this.hp - n); this.stats.dealt += before - this.hp; { const k = (hit?.kind || 'other') + (hit?.part ? '*' : ''); (this.stats.by ||= {})[k] = Math.round((this.stats.by[k] || 0) + before - this.hp); } if (hit?.part) this.stats.weak += before - this.hp; this._hp(); if (this.hp <= 0) { this.hp = 0; this.end(); } else if (this.hp <= this.gate && this.gate > 0) { this.turning = true; this.onGate?.(this.gate); if (this.gate > 0) this.turning = false; } }
  heal(n) { const b = this.hp; this.hp = Math.min(this.maxHp, this.hp + n); if (this.hp !== b) this._hp(); return this.hp - b; }
  _hp(force) { const v = Math.ceil(this.hp); if (force || v !== this._shown) { this._shown = v; this.G.events.emit('boss:hp', { id: this.id, hp: this.hp, maxHp: this.maxHp }); } }
  onParried(back) { const A = this.atk; if (A) A.parried = true; this.stats.parried++; if (this.turning) return; if (back?.reaction === 'stagger') this.stagger('parry'); else this.recoil?.(A); }
  stagger(why = 'poise') { if (this.state !== 'fight' || this.superArmour || this.turning) return false; this.stats.staggers++; this.calm(); this.state = 'stagger'; this.poise = this.maxPoise; this.G.events.emit('boss:stagger', { id: this.id, why }); this.cue('stagger'); this.brain.run(this._stagger(why), 'stagger'); return true; }
  *_stagger(why) { yield* this.opening(why); this.state = 'fight'; this.active(); this.poise = this.maxPoise; yield* this.fight(); }
  /** A little prana back to the player, for doing the brave thing. */
  grace(n) { const P = this.G.player; if (P?.alive !== false && P?.hp > 0) P.heal?.(n * (this.balm ?? this.diff.balm ?? 1)); }
  setPhase(n) { this.phase = n; this.turning = false; this.G.events.emit('boss:phase', { id: this.id, phase: n }); this.onPhase?.(n); }
  // ---- weak points: extra lock-on targets while open. `at(out)` gives the centre each step; the damage itself comes through hurtboxes and onHit(hit.part)
  part(name, o) { const d = { id: `${this.id}.${name}`, team: 'asura', pos: new V3(), radius: 0.5, height: 1, weak: true, owner: this, weight: 10, executable: false, noCrit: true, aimY: (o.height ?? 1) * 0.5, alive: false, hp: 1, maxHp: 1, poise: 0, maxPoise: 0, vajra: 'stick', surface: this.surface, root: this.model, takeHit: (hit) => { hit.part = hit.part || name; return this.takeHit(hit); }, name, ...o }; this.parts.set(name, d); return d; }
  open(name, time = 0) { const d = this.parts.get(name); if (!d || d.alive) return d; d.alive = true; this._place(d); this.G.combat?.register?.(d); if (d._c) d._c.gone = false; this.G.events.emit('boss:open', { id: this.id, part: name, time }); return d; }
  close(name) { const d = this.parts.get(name); if (!d || !d.alive) return; d.alive = false; this.G.combat?.unregister?.(d); this.G.events.emit('boss:close', { id: this.id, part: name }); }
  isOpen(name) { return !!this.parts.get(name)?.alive; }
  _place(d) { d.at(d.pos); d.pos.y -= d.height * 0.5; d.yaw = this.yaw; }
  // ---- damage out
  /** Start an attack: announces it. `tell` seconds until it can hurt. Then call live(A, test, seconds). opts: dmg type poise push parry heavy knockdown every (s between ticks) through */
  attack(name, o = {}) { const A = { name, id: ++serial, dmg: 12, type: 'blunt', poise: 20, push: 4, parry: true, heavy: false, tell: 0, every: 0, next: 0, done: false, landed: 0, evaded: false, parried: false, t0: this.time, ...o }; A.hitAt = this.time + A.tell; this.atk = A; this.active(); this.stats.attacks[name] = (this.stats.attacks[name] || 0) + 1; this.G.events.emit('enemy:telegraph', { e: this, kind: name, time: A.tell, parry: A.parry, unblockable: !!A.unblockable, boss: true }); return A; }
  /** For `sec` seconds, each fixed step after the body has moved: does test(A) touch the player? Truthy, or a V3 direction, lands the hit. */
  live(A, test, sec) { this.active(); this.tests.push({ A, test, end: this.time + sec }); return A; }
  hit(A, dir) {
    const G = this.G, P = G.player, C = G.combat; if (!P || P.alive === false || !(P.hp > 0) || G.cine?.playing || this.state === 'won' || this.state === 'outro') return null; if (!dir || dir === true) dir = _p0.subVectors(P.pos, this.pos).setY(0); if (dir.lengthSq() < 1e-6) dir.set(Math.sin(this.yaw), 0, Math.cos(this.yaw));
    const o = { source: this, team: 'asura', dmg: A.dmg, type: A.type, poise: A.poise, push: A.push, dir: dir.clone().normalize(), kind: A.name, heavy: A.heavy, knockdown: A.knockdown, unblockable: !!A.unblockable, parry: A.parry, unparryable: !A.parry, tick: !!A.tick, react: A.react }; let r = null;
    if (C?.hit && C.self) r = C.hit(C.self, o); else if (P.takeHit) { r = P.takeHit({ ...o, unparryable: !A.parry, point: _p1.copy(P.pos).setY(P.pos.y + 1.1).clone() }) || {}; if (r.parried) { this.poise -= 45; this.onParried({ reaction: this.poise <= 0 ? 'stagger' : 'flinch' }); } } if (!r) return null;
    if (r.evaded) { A.evaded = true; this.stats.evaded++; if (!A.every) A.done = true; } else if (r.parried) { A.parried = A.done = true; } else { A.landed++; this.stats.landed++; if (r.blocked) this.stats.blocked++; if (A.every) A.next = this.time + A.every; else A.done = true; } return r;
  }
  // ---- senses and movement
  get target() { return this.G.player?.pos || this._dummy || (this._dummy = new V3(this.arena?.x || 0, this.arena?.y || 0, (this.arena?.z || 0) + 6)); }
  dist() { const p = this.target; return Math.hypot(p.x - this.pos.x, p.z - this.pos.z); }
  bearing(p = this.target) { return Math.atan2(p.x - this.pos.x, p.z - this.pos.z); }
  angle(p) { return wrap(this.bearing(p) - this.yaw); }
  /** Where the player will be in t seconds, at most `cap` metres from where she is. */
  lead(t, cap, out) { const P = this.G.player, v = P?.vel; out.copy(this.target); if (v) { const l = Math.hypot(v.x, v.z) * t, k = l > cap ? cap / l : 1; out.x += v.x * t * k; out.z += v.z * t * k; } return out; }
  faceTo(yaw, rate) { this.turn.yaw = yaw; this.turn.rate = rate * RAD; }
  go(x, z, speed) { if (!Number.isFinite(x + z + speed)) { warnOnce('go', new Error('a step that is not a number')); return; } const l = Math.hypot(x, z) || 1; this.wish.set(x / l * speed, 0, z / l * speed); this._going = true; }
  *turnTo(rate = 160, tol = 12, max = 1.2) { const end = this.time + max; while (this.time < end && Math.abs(this.angle()) > tol * RAD) { this.faceTo(this.bearing(), rate); yield; } }
  /** Walk until `stop` metres from the player, round obstacles. Counts as pressure, not as idling, for `max` seconds only. */
  *approach({ stop = 3, speed = 3, max = 2, rate = 200 } = {}) { const end = this.time + max; while (this.time < end) { const d = this.dist(); if (d < stop) break; const s = this.arena ? this.arena.steer(this.pos, this.target, this.radius, _st) : _st; this.go(s.x, s.z, speed * clamp01(0.35 + (d - stop) * 0.7)); this.faceTo(d < 7 ? this.bearing() : Math.atan2(s.x, s.z), rate); yield; } return this.dist() < stop + 0.5; }
  *walkTo(p, { speed = 3, stop = 0.4, max = 3, rate = 260, face = null } = {}) { const end = this.time + max; while (this.time < end) { const s = this.arena.steer(this.pos, p, this.radius, _st); if (s.dist < stop) return true; this.go(s.x, s.z, speed * clamp01(0.3 + s.dist)); this.faceTo(face !== null ? face : Math.atan2(s.x, s.z), rate); yield; } return false; }
  /** Circle the player at about `r` metres: threatening, never idle. */
  *prowl(sec, r = 5, speed = 2, side = this.rng() < 0.5 ? 1 : -1) { const end = this.time + sec; while (this.time < end) { const b = this.bearing(), d = this.dist(), k = clamp((d - r) * 0.8, -1, 1); this.go(Math.sin(b) * k + Math.cos(b) * side * (1 - Math.abs(k) * 0.6), Math.cos(b) * k - Math.sin(b) * side * (1 - Math.abs(k) * 0.6), speed); this.faceTo(b, 220); yield; } }
  active() { this._idle = 0; }
  // ---- presentation
  cue(name, o = {}) { const pos = o.pos || this.pos; this.G.events.emit('boss:cue', { id: this.id, cue: name, pos, ...o }); try { const A = this.G.audio, id = `boss_${this.id}_${name}`; if (A?.play && (!A.has || A.has(id))) A.play(id, { pos, gain: o.gain ?? 1 }); } catch (e) { warnOnce('audio', e); } }
  shake(amp, dur = 0.3, freq = 16, pos = this.pos) { this.G.events.emit('shake', { amp, freq, dur, pos }); }
  /** Camera wish: distance (m), height of the thing to look at (m), fov, weight, `hold` seconds (0 = until the next one). Ends with release(). */
  frame({ hold = 0, ...o } = {}) { const h = { id: this.id, subject: { pos: this.pos, height: this.height }, weight: 0.45, ...o }; if (hold) h.ttl = hold; this.G.events.emit('cam:frame', h); }
  release() { this.G.events.emit('cam:frame', { off: true, id: this.id }); }
  hint(key) { const n = (this._hints[key] = (this._hints[key] || 0) + 1); if (n > 2) return; this.G.events.emit('boss:hint', { id: this.id, key, n }); const k = `hint.${this.id}.${key}`, U = this.G.ui; try { if (U?.toast && (!U.hasKey || U.hasKey(k))) U.toast(k); } catch (e) { warnOnce('ui.toast', e); } }
  // ---- arena
  seal(on) { if (this.sealed === on) return; this.sealed = on; this.G.events.emit('arena:seal', { id: this.id, on, arena: this.arena }); this.onSeal?.(on); }
  /** Keep the player inside while sealed, out of deep water, and out of the boss's own body. */
  _keep(h) {
    const P = this.G.player, A = this.arena; if (!P?.pos || !A || this.G.cine?.playing || P.state === 'cinematic') return; const p = P.pos;
    if (this.sealed && this.state !== 'done') {
      const out = Math.hypot(p.x - A.x, p.z - A.z) - A.size * 1.5; if ((out > 6 || Math.abs(p.y - A.y) > 9) && P.alive !== false) { this._entry(_p0); P.teleport ? P.teleport(_p0.clone(), Math.atan2(this.pos.x - _p0.x, this.pos.z - _p0.z)) : p.copy(_p0); }
      else { _p0.copy(p); const m = A.clamp(p, 0.35); if (m > 0) { const nx = (p.x - _p0.x) / m, nz = (p.z - _p0.z) / m, v = P.vel; if (v) { const k = v.x * nx + v.z * nz; if (k < 0) { v.x -= nx * k; v.z -= nz * k; } } if (this.time - (this._wall || -9) > 1.2) { this._wall = this.time; this.G.events.emit('arena:push', { id: this.id, pos: p.clone(), normal: [nx, nz] }); this.onWall?.(p, nx, nz); } } }
      if (A.hole && A.overHole(p.x, p.z, -0.2) && p.y < A.y - 0.6) { this._poolT += h; if (this._poolT > 0.7) { this._poolT = 0; const b = Math.atan2(p.x - A.x, p.z - A.z), H = A.hole + 1.2; let x = Math.sin(b), z = Math.cos(b); const k = H / Math.max(Math.abs(x), Math.abs(z)); _p0.set(A.x + x * k, A.y + 0.05, A.z + z * k); this.G.events.emit('arena:rescue', { id: this.id, pos: _p0.clone() }); this.fx.burst('wet_splash', { pos: _p0.clone(), scale: 1.5 }); P.teleport ? P.teleport(_p0.clone(), P.yaw ?? b) : p.copy(_p0); } } else this._poolT = 0;
    }
    if (this.alive && !this.ghost && this.state !== 'dormant') { const dx = p.x - this.pos.x, dz = p.z - this.pos.z, d = Math.hypot(dx, dz), R = this.radius * 0.8 + (P.radius || 0.32); if (d < R && p.y < this.pos.y + this.height) { const k = Math.min(R - d, 5 * h), l = d || 1; p.x += (d ? dx / l : 1) * k; p.z += dz / l * k; } }
  }
  _entry(out) { const e = this.arena.entry; if (e) return out.set(e[0], this.arena.y + 0.05, e[1]); return out.set(this.arena.x, this.arena.y + 0.05, this.arena.z + this.arena.size * 0.7); }
  // ---- clock
  fixedUpdate(h) {
    if (this.state === 'dormant') { this.time += h; this.rig?.step(h, this.pos, this.yaw); this._since -= h; return; }
    this.time += h; if (this.state === 'fight' || this.state === 'stagger') { this.stats.time += h; if (this.state === 'fight') { this._idle += h; if (this._idle > this.stats.maxIdle) this.stats.maxIdle = this._idle; } }
    this._going = false; this.brain.tick(h); this.side.tick(h); if (!this._going) this.wish.set(0, 0, 0);
    if (this.kinematic) this.vel.set(0, 0, 0); else { const a = this.accel * h, dx = this.wish.x - this.vel.x, dz = this.wish.z - this.vel.z, l = Math.hypot(dx, dz), k = l > a ? a / l : 1; this.vel.x += dx * k; this.vel.z += dz * k; this.vel.y = 0; this.pos.x += this.vel.x * h; this.pos.z += this.vel.z * h; }
    if (this.arena && this.state !== 'outro') { this.arena.solid(this.pos, this.radius, this.overWater); this.arena.clamp(this.pos, this.radius); }
    if (this.turn.yaw !== null) { const d = wrap(this.turn.yaw - this.yaw), m = this.turn.rate * h; this.yaw = wrap(this.yaw + clamp(d, -m, m)); this.turn.yaw = null; }
    if (this.rig) { this.rig.step(h, this.pos, this.yaw); this.rig.solve(1); }
    for (let i = 0; i < this.tests.length; i++) { const t = this.tests[i], A = t.A; if (A.done || this.time > t.end) { this.tests.splice(i--, 1); continue; } if (A.every && this.time < A.next) continue; const P = this.G.player; if (!P?.pos) continue; const r = t.test(P.pos, P.radius || 0.32, P.height || 1.68, A); if (r) { this.active(); this.hit(A, r === true ? null : r); if (!this.tests.length) break; } }
    for (const d of this.parts.values()) if (d.alive) this._place(d); this._keep(h); this.think?.(h); this._since -= h;
  }
  update(dt) { this._since = clamp(this._since + dt, 0, STEP); if (this.rig && this.model) this.rig.solve(clamp01(this._since / STEP)); this.fx.update(dt); this.look?.(dt); if (this.levels === undefined && this.model) this.levels = this.placeholder ? null : Levels.named(this.model, this.height || 3); this.levels?.update(this.G, this.pos); }
  debugState() { const r = (v) => +v.toFixed(2), A = this.atk; return { state: this.state, phase: this.phase, hp: Math.ceil(this.hp), maxHp: this.maxHp, poise: Math.round(this.poise), pos: [r(this.pos.x), r(this.pos.y), r(this.pos.z)], yaw: r(this.yaw), radius: this.radius, act: this.brain.name, attack: A && !A.done ? { name: A.name, hitIn: r(A.hitAt - this.time), parry: A.parry, unblockable: !!A.unblockable } : null, open: [...this.parts.values()].filter((d) => d.alive).map((d) => ({ name: d.name, pos: [r(d.pos.x), r(d.pos.y + d.height / 2), r(d.pos.z)] })), placeholder: this.placeholder, stats: { ...this.stats, time: r(this.stats.time), maxIdle: r(this.stats.maxIdle), dealt: Math.round(this.stats.dealt) } }; }
}
