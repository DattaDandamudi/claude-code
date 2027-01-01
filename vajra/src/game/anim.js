// Skeletal animation for every character. Clips are baked once into flat arrays (shared by all characters on the same skeleton) and blended by hand:
// no AnimationMixer, no allocation per frame, exact control over masks, phase and root motion.
//
//   const an = new Animator(G, root, {clips?, events?, hipScale?, lod?})     clips: Map | AnimationClip[] | model id (default 'anim_humanoid'); events default models/anim_events.json
//   an.play(name, {fade=.15, loop=false, speed=1, layer='base'|'upper'|'full'|'add', weight=1, from=0, hold=false, rootMotion, onEnd(finished)}) -> handle | null
//        handle {name, time, dur, done, speed, weight, stop(fade)}. A one-shot fades back to what is below it when it ends; hold keeps its last frame until stop().
//        'upper' is masked to spine, head and arms. 'full' also hides 'upper'. 'add' adds the clip's movement away from its first frame.
//   an.locomotion({idle, walk, run, sprint, back?, strafeL?, strafeR?}, metresPerSecond, {strafeAngle=0, turn=0})     the bottom of the stack; feet keep phase and match the ground speed.
//        strafeAngle: direction of travel relative to the facing, radians, + = to the left. Without strafe clips the hips turn into it and the spine turns back.
//   an.on('hit0'|'hit1'|'cancel'|'step'|'sound'|'end'|'*', fn(clip, data, event)) -> off     step data {foot:'L'|'R'}, hit data {i}, sound data {id}
//   an.window(clip, 'hit'|'cancel') -> bool     an.isPlaying(name)   an.info(name) -> {dur, loop, hit, cancel, steps, sound, speed, source}|null   an.has(name) exact, no stand-in
//   an.update(dt)  =  an.tick(dt) (clocks, events, root motion; safe in fixedUpdate) + an.pose(ahead=0) (writes the bones). `posed` is true when the last update wrote them.
//   an.setLod(k)     0 every frame, 1 at 30 Hz without fingers, 2 at 15 Hz, 3 at 7.5 Hz, 4 frozen pose (clocks and events always run)
//   an.takeRoot(out) -> out {x, y, z, yaw}     movement of _RM clips since the last call, in model space (metres, +Z forward). Add it to the body, turned by its yaw.
//   an.overlay {pitch, yaw, roll (spine, radians, model space), hipYaw, headPitch, headYaw, breath 0..1, breathRate Hz}     procedural, on top of the clips
//   an.flinch(x, z, k=1)     additive spring recoil of the spine along a model-space direction
//   an.boneIndex(name) an.bone(name)     names without dots, as three gives them ('DEF-spine001')
// Contract names that have no clip yet play the nearest UAL clip (table STAND_IN). anim_events.json wins over the built-in timings.
import * as THREE from 'three';

const clean = (n) => String(n).replace(/\s/g, '_').replace(/[[\].:/]/g, '');
const HUMAN = (() => { // canonical order, parents first
  const o = ['root', 'DEF-hips', 'DEF-spine001', 'DEF-spine002', 'DEF-spine003', 'DEF-neck', 'DEF-head'];
  for (const s of 'LR') { for (const b of ['shoulder', 'upper_arm', 'forearm', 'hand']) o.push(`DEF-${b}${s}`); for (const b of ['thigh', 'shin', 'foot', 'toe']) o.push(`DEF-${b}${s}`); for (const f of ['thumb', 'f_index', 'f_middle', 'f_ring', 'f_pinky']) for (const i of [1, 2, 3]) o.push(`DEF-${f}0${i}${s}`); }
  return o;
})();
const UPPER = { 'DEF-spine001': 0.3, 'DEF-spine002': 0.65, 'DEF-spine003': 1, 'DEF-neck': 1, 'DEF-head': 1 };
const FINGER = /-(thumb|f_)/, SPINE = ['DEF-spine001', 'DEF-spine002', 'DEF-spine003'];

// contract clip -> [UAL clip, from, to (seconds of the source), {mirror, speed, loop}]
const S = (c, a, b, o) => [c, a, b, o];
export const STAND_IN = {
  Atk_L1: S('Sword_Attack', 0.12, 1.1, { speed: 1.35 }), Atk_L2: S('Sword_Attack', 0.12, 1.1, { speed: 1.35, mirror: true }), Atk_L3: S('Sword_Attack', 0, 1.5, { speed: 1.25 }), Atk_H1_Charge: S('Sword_Attack', 0, 0.3, { speed: 0.6 }), Atk_H1_Release: S('Sword_Attack', 0.25, 1.5, { speed: 1.1 }),
  Atk_Sprint: S('Sword_Attack', 0.1, 1.3, { speed: 1.3 }), Atk_Air: S('Sword_Attack', 0.15, 1, { speed: 1.4 }), Throw_Aim: S('Spell_Simple_Idle_Loop', 0, 9, { loop: true, mirror: true }), Throw_Release: S('Spell_Simple_Shoot', 0, 9, { mirror: true }), Recall_Reach: S('Spell_Simple_Idle_Loop', 0, 9, { loop: true, mirror: true }), Recall_Catch: S('Punch_Jab', 0.1, 0.6),
  Dodge_F: S('Roll', 0.05, 1.2, { speed: 1.9 }), Dodge_B: S('Roll', 0.05, 1.2, { speed: 1.9 }), Dodge_L: S('Roll', 0.05, 1.2, { speed: 1.9 }), Dodge_R: S('Roll', 0.05, 1.2, { speed: 1.9 }), Guard_Loop: S('Sword_Idle', 0, 9, { loop: true }), Guard_Hit: S('Hit_Chest'), Parry: S('Punch_Jab', 0.05, 0.7, { speed: 1.3 }),
  Hurt_F: S('Hit_Chest'), Hurt_B: S('Hit_Head'), Hurt_Heavy: S('Hit_Head', 0, 9, { speed: 0.6 }), Knockdown: S('Death01'), GetUp: S('Sitting_Exit'), Death_F: S('Death01'), Cast_Agni: S('Spell_Simple_Shoot', 0, 9, { speed: 0.7 }), Cast_Varuna: S('Spell_Simple_Shoot', 0, 9, { speed: 0.6 }), Cast_Vayu: S('Spell_Simple_Shoot', 0, 9, { speed: 0.6 }), Rudra_Start: S('Spell_Simple_Enter', 0, 9, { speed: 0.5 }),
  Run_Fwd: S('Jog_Fwd_Loop'), Strafe_L: null, Strafe_R: null, Walk_Back: null, Kneel_Take: S('Fixing_Kneeling'), Offer_Bone: S('Interact'), Climb_Ledge: S('Jump_Start', 0, 1),
  Husk_Idle: S('Idle_Torch_Loop', 0, 9, { loop: true, speed: 0.7 }), Husk_Walk: S('Walk_Loop'), Husk_Run: S('Jog_Fwd_Loop'), Husk_Atk_A: S('Sword_Attack', 0, 1.3), Husk_Atk_B: S('Sword_Attack', 0, 1.3, { mirror: true }), Husk_Lunge: S('Sword_Attack', 0, 1.4, { speed: 1.1 }), Husk_Hurt: S('Hit_Chest'), Husk_Death: S('Death01'),
  Brute_Idle: S('Idle_Loop', 0, 9, { speed: 0.6 }), Brute_Walk: S('Walk_Loop'), Brute_Slam: S('Sword_Attack', 0, 1.5, { speed: 0.65 }), Brute_Sweep: S('Sword_Attack', 0, 1.5, { speed: 0.7, mirror: true }), Brute_Charge: S('Sprint_Loop'), Brute_Hurt: S('Hit_Chest', 0, 9, { speed: 0.7 }), Brute_Death: S('Death01', 0, 9, { speed: 0.8 }),
  Yantra_Idle: S('Idle_Loop', 0, 9, { speed: 0.5 }), Yantra_Walk: S('Walk_Formal_Loop'), Yantra_Stomp: S('Jump_Land', 0, 1.2, { speed: 0.6 }), Yantra_Chop: S('Sword_Attack', 0, 1.5, { speed: 0.5 }), Yantra_Spin: S('Sword_Attack', 0, 1.5, { speed: 0.5, mirror: true }), Yantra_Kneel: S('Fixing_Kneeling', 0, 2, { speed: 0.6 }),
  Run_Loop: S('Jog_Fwd_Loop'), Walk_Fwd: S('Walk_Loop'), Sprint_Fwd: S('Sprint_Loop'), Idle: S('Idle_Loop'), Land: S('Jump_Land'), Fall_Loop: S('Jump_Loop'), Talk: S('Idle_Talking_Loop'),
};
/** Measured on the UAL clips: when the hand is fast. Stand-ins cut from them inherit these. Seconds of the source. */
const SOURCE_EV = { Sword_Attack: { hit: [0.36, 0.5], cancel: 0.72 }, Punch_Jab: { hit: [0.12, 0.26], cancel: 0.42 }, Punch_Cross: { hit: [0.2, 0.36], cancel: 0.55 }, Spell_Simple_Shoot: { hit: [0.12, 0.2], cancel: 0.32 } };
// used when neither the clip nor its events exist: fractions of the clip
const GUESS = [[/^(Atk|Husk_Atk|Husk_Lunge|Brute_S|Yantra_[SC]|Sword_Attack|Punch)/, { hit: [0.3, 0.48], cancel: 0.62 }], [/^(Cast|Throw_Release|Spell_Simple_Shoot)/, { hit: [0.3, 0.4], cancel: 0.6 }], [/^(Dodge|Roll)/, { cancel: 0.7 }], [/^(Hurt|Husk_Hurt|Hit_|Guard_Hit|Parry|Recall_Catch|Jump_Land)/, { cancel: 0.5 }]];

// ------------------------------------------------------------------------------------------------ baking
const BAKED = new WeakMap(); // AnimationClip -> Map(key -> Baked)
const mirrorName = (n) => (/L$/.test(n) ? n.replace(/L$/, 'R') : /R$/.test(n) ? n.replace(/R$/, 'L') : n);

class Skel { // one per set of bone names; shared
  constructor(names, human) {
    this.names = names; this.human = human; this.n = names.length; this.index = new Map(names.map((n, i) => [n, i])); this.upper = new Float32Array(this.n); this.lod1 = new Uint8Array(this.n); this.mirror = names.map((n) => this.index.get(mirrorName(n)) ?? this.index.get(n));
    names.forEach((n, i) => { this.upper[i] = human ? UPPER[n] ?? (/-(shoulder|upper_arm|forearm|hand|thumb|f_)/.test(n) ? 1 : 0) : 1; this.lod1[i] = FINGER.test(n) ? 0 : 1; }); this.hips = this.index.get('DEF-hips') ?? -1; this.root = this.index.get('root') ?? -1;
  }
}
const SKELS = new Map();
function skelFor(names) { const human = names.includes('DEF-hips'), key = human ? 'human' : names.join('|'); let s = SKELS.get(key); if (!s) SKELS.set(key, (s = new Skel(human ? HUMAN : names, human))); return s; }

function bake(clip, skel, seg) {
  const from = Math.max(0, seg?.from ?? 0), to = Math.min(clip.duration, seg?.to ?? clip.duration), dur = Math.max(1 / 60, to - from), mirror = !!seg?.mirror;
  let fps = 30; for (const f of [24, 25, 30]) { let ok = true; for (const t of clip.tracks) { for (let i = 0; i < t.times.length && ok; i++) if (Math.abs(t.times[i] * f - Math.round(t.times[i] * f)) > 0.02) ok = false; if (!ok) break; } if (ok) { fps = f; break; } }
  const n = Math.max(2, Math.round(dur * fps) + 1), B = skel.n, b = { dur, n, step: (n - 1) / dur, rot: new Float32Array(n * B * 4), has: new Uint8Array(B), pos: [], root: null, rootN: 0, speed: 0, feet: null };
  for (const t of clip.tracks) {
    const dot = t.name.lastIndexOf('.'), prop = t.name.slice(dot + 1), node = clean(t.name.slice(0, dot).replace(/^.*\[(.*)\]$/, '$1')); let i = skel.index.get(node); if (i === undefined) continue; if (mirror) i = skel.mirror[i];
    if (prop === 'quaternion') {
      const it = t.createInterpolant(new Float32Array(4)); b.has[i] = 1; let px = 0, py = 0, pz = 0, pw = 1;
      for (let f = 0; f < n; f++) { const q = it.evaluate(from + (f / (n - 1)) * dur); let x = q[0], y = q[1], z = q[2], w = q[3]; if (mirror) { y = -y; z = -z; } const l = 1 / (Math.hypot(x, y, z, w) || 1), s = f && x * px + y * py + z * pz + w * pw < 0 ? -l : l; const o = (f * B + i) * 4; b.rot[o] = px = x * s; b.rot[o + 1] = py = y * s; b.rot[o + 2] = pz = z * s; b.rot[o + 3] = pw = w * s; }
    } else if (prop === 'position') {
      if (skel.human && i !== skel.hips && i !== skel.root) continue; // joint offsets belong to the body, not to the clip
      const it = t.createInterpolant(new Float32Array(3)), d = new Float32Array(n * 3); let moves = false; for (let f = 0; f < n; f++) { const p = it.evaluate(from + (f / (n - 1)) * dur); d[f * 3] = mirror ? -p[0] : p[0]; d[f * 3 + 1] = p[1]; d[f * 3 + 2] = p[2]; if (Math.hypot(d[f * 3] - d[0], d[f * 3 + 1] - d[1], d[f * 3 + 2] - d[2]) > 1e-3) moves = true; }
      if (i === skel.root && skel.human) { if (moves) b.root = d; } else if (moves || i === skel.hips) b.pos.push({ i, d });
    }
  }
  return b;
}

// quaternion helpers on flat arrays
const TQ = new Float64Array(8);
function qmul(o, ax, ay, az, aw, bx, by, bz, bw) { o[0] = aw * bx + ax * bw + ay * bz - az * by; o[1] = aw * by - ax * bz + ay * bw + az * bx; o[2] = aw * bz + ax * by - ay * bx + az * bw; o[3] = aw * bw - ax * bx - ay * by - az * bz; }
function qrot(o, q, k, x, y, z) { const qx = q[k], qy = q[k + 1], qz = q[k + 2], qw = q[k + 3], tx = 2 * (qy * z - qz * y), ty = 2 * (qz * x - qx * z), tz = 2 * (qx * y - qy * x); o[0] = x + qw * tx + qy * tz - qz * ty; o[1] = y + qw * ty + qz * tx - qx * tz; o[2] = z + qw * tz + qx * ty - qy * tx; }

/** Walk the leg chains of a baked clip: how fast the planted foot slides back (metres per second at hipScale 1), and when each foot lands. */
function analyseFeet(b, skel, rig) {
  const chain = (s) => ['root', 'DEF-hips', `DEF-thigh${s}`, `DEF-shin${s}`, `DEF-foot${s}`, `DEF-toe${s}`].map((n) => skel.index.get(n)), n = b.n, k = 1 / rig.hipScale, P = {}, v = [0, 0, 0], hip = b.pos.find((p) => p.i === skel.hips);
  for (const s of 'LR') {
    const c = chain(s), out = (P[s] = new Float32Array(n * 3));
    for (let f = 0; f < n; f++) { let Q = [0, 0, 0, 1], x = 0, y = 0, z = 0; for (let j = 0; j < c.length; j++) { const i = c[j], rp = rig.restPos; let ox = rp[i * 3] * k, oy = rp[i * 3 + 1] * k, oz = rp[i * 3 + 2] * k; if (j === 1 && hip) { ox = hip.d[f * 3]; oy = hip.d[f * 3 + 1]; oz = hip.d[f * 3 + 2]; } qrot(v, Q, 0, ox, oy, oz); x += v[0]; y += v[1]; z += v[2]; const o = (f * skel.n + i) * 4, R = b.has[i] ? b.rot : rig.rest, q = b.has[i] ? o : i * 4; qmul(TQ, Q[0], Q[1], Q[2], Q[3], R[q], R[q + 1], R[q + 2], R[q + 3]); Q = [TQ[0], TQ[1], TQ[2], TQ[3]]; } out[f * 3] = x; out[f * 3 + 1] = y; out[f * 3 + 2] = z; }
  }
  const dt = b.dur / (n - 1), m = n - 1; let minY = 9; for (const s of 'LR') for (let f = 0; f < n; f++) minY = Math.min(minY, P[s][f * 3 + 1]);
  const sp = [], land = { L: 0, R: 0 }; let dir = [0, 0];
  for (const s of 'LR') { const p = P[s]; let best = 9; for (let f = 0; f < m; f++) { const a = f, c = (f + 1) % m, y = Math.min(p[a * 3 + 1], p[c * 3 + 1]); if (y < minY + 0.035) { const vx = (p[c * 3] - p[a * 3]) / dt, vz = (p[c * 3 + 2] - p[a * 3 + 2]) / dt; sp.push([Math.hypot(vx, vz), vx, vz]); } } // landing: the frame where the toe comes down below 3 cm for the first time
    let start = 0; for (let f = 0; f < m; f++) if (p[f * 3 + 1] > best || best === 9) { best = p[f * 3 + 1]; start = f; } for (let e = 0; e < m; e++) { const f = (start + e) % m; if (p[f * 3 + 1] < minY + 0.03) { land[s] = (f / m) * b.dur; break; } } }
  sp.sort((a, c) => a[0] - c[0]); const mid = sp.slice(Math.floor(sp.length * 0.35), Math.ceil(sp.length * 0.85)); let v0 = 0; for (const q of mid) { v0 += q[0]; dir[0] += q[1]; dir[1] += q[2]; } v0 = mid.length ? v0 / mid.length : 0;
  b.speed = v0; b.feet = land; b.angle = Math.atan2(-dir[0], -dir[1]);
}

// ------------------------------------------------------------------------------------------------ one clip as this animator sees it
class Clip {
  constructor(name, source, baked, speed, loop, ev, guessed) {
    this.name = name; this.source = source; this.b = baked; this.rate = speed; this.dur = baked.dur / speed; this.loop = loop; // times below are in seconds of the clip as played at speed 1
    const e = ev || {}, k = guessed ? this.dur : 1, two = (h) => (!h ? [] : Array.isArray(h[0]) ? h : h.length > 2 ? h.reduce((a, t, i) => (i % 2 ? a[a.length - 1].push(t) : a.push([t]), a), []) : [h]); this.hits = two(e.hit).map((h) => [h[0] * k, (h[1] ?? h[0] + 0.1) * k]); this.cancel = e.cancel !== undefined && e.cancel !== null ? e.cancel * k : this.dur * 0.75;
    this.marks = []; const add = (t, type, data) => { t = +t; if (t >= 0 && t <= this.dur + 1e-3) this.marks.push({ t: Math.min(t, this.dur - 1e-4), type, data }); };
    this.hits.forEach((h, i) => { add(h[0], 'hit0', { i }); add(h[1], 'hit1', { i }); }); if (!loop) add(this.cancel, 'cancel', {});
    for (const s of [].concat(e.sound || [])) { const o = typeof s === 'object' && !Array.isArray(s) ? s : { t: Array.isArray(s) ? s[0] : typeof s === 'number' ? s : 0, id: Array.isArray(s) ? s[1] : typeof s === 'string' ? s : null }; add(o.t ?? o.time ?? 0, 'sound', { id: o.id ?? o.sound ?? o.name ?? null }); }
    this.steps = []; let alt = 0; for (const s of e.steps || []) { const o = typeof s === 'object' && !Array.isArray(s) ? s : { t: Array.isArray(s) ? s[0] : s, foot: Array.isArray(s) ? s[1] : null }, foot = /^r/i.test(o.foot || '') ? 'R' : /^l/i.test(o.foot || '') ? 'L' : alt++ % 2 ? 'R' : 'L'; this.steps.push({ t: (o.t ?? o.time) * 1, foot }); }
    if (!this.steps.length && loop && baked.feet) this.steps = [{ t: baked.feet.L / speed, foot: 'L' }, { t: baked.feet.R / speed, foot: 'R' }]; for (const s of this.steps) add(s.t, 'step', { foot: s.foot }); this.marks.sort((a, b) => a.t - b.t);
    this.speed = (e.speed ?? baked.speed * speed) || 0; const l = this.steps.find((s) => s.foot === 'L'); this.phase0 = l ? l.t / this.dur : 0;
  }
}

class Handle {
  constructor() { this.clip = null; this.layer = 'base'; this.t = 0; this.w = 0; this.goal = 1; this.rate = 1; this.max = 1; this.speed = 1; this.loop = false; this.hold = false; this.done = false; this.ending = false; this.onEnd = null; this.rm = false; this.fade = 0.15; this.an = null; }
  get name() { return this.clip.name; } get time() { return this.t; } set time(v) { this.t = v; } get dur() { return this.clip.dur; } get weight() { return this.max; } set weight(v) { this.max = v; }
  /** Fade out. Calls onEnd(false) if the clip had not finished. */
  stop(fade = this.fade) { if (this.ending) return; this.ending = true; this.goal = 0; this.rate = fade > 0 ? 1 / fade : 1e9; this._end(false); }
  _end(ok) { if (this.done) return; this.done = true; const f = this.onEnd; this.onEnd = null; if (f) try { f(ok); } catch (e) { console.error('[anim] onEnd', e); } }
}

const HZ = [0, 1 / 30, 1 / 15, 1 / 7.5, Infinity], made = new WeakMap(); // bodies made so far, per game
const smooth = (x) => x * x * (3 - 2 * x), clamp = (x, a, b) => (x < a ? a : x > b ? b : x);

export class Animator {
  constructor(G, root, { clips, events, hipScale, lod = 0 } = {}) {
    this.G = G; this.root = root; const bones = new Map(), names = []; root.traverse((o) => { if (o === root || o.isMesh) return; const n = clean(o.name); if (n && !bones.has(n)) { bones.set(n, o); names.push(n); } }); this.byName = bones;
    const sk = (this.skel = skelFor(names)), n = sk.n; this.bones = sk.names.map((q) => bones.get(q) || null); this.rest = new Float32Array(n * 4); this.restPos = new Float32Array(n * 3);
    this.bones.forEach((b, i) => { if (b) { b.quaternion.toArray(this.rest, i * 4); b.position.toArray(this.restPos, i * 3); } else this.rest[i * 4 + 3] = 1; });
    const h = sk.hips >= 0 ? Math.hypot(this.restPos[sk.hips * 3], this.restPos[sk.hips * 3 + 1], this.restPos[sk.hips * 3 + 2]) : 0; let ud; root.traverse((o) => { ud ??= o.userData?.hipScale; }); this.hipScale = hipScale ?? ud ?? (h > 0.1 ? h / 0.9184 : 1);
    this.src = typeof clips === 'string' ? G.assets?.clips(clips) : Array.isArray(clips) ? new Map(clips.map((c) => [c.name, c])) : clips || G.assets?.clips?.('anim_humanoid') || new Map(); this.ev = events || G.assets?.json?.('models/anim_events') || {}; this.cache = new Map(); this._seen = this.src.size; this._evn = 0; this.missing = new Set();
    this.out = new Float32Array(n * 4); this.tmp = new Float32Array(n * 4); this.tmp2 = new Float32Array(n * 4); this.hip = new Float64Array(3); this.hipT = new Float64Array(3); this.extra = new Float32Array(n * 3); this.hasExtra = false; this.acc = new Float64Array(8);
    this.stack = { base: [], upper: [], full: [], add: [] }; this.pool = []; this.fns = new Map(); this.lo = { set: null, clips: null, v: 0, angle: 0, turn: 0, phase: 0, last: 0, w: [1, 0, 0, 0], idleT: 0, seenKey: '' }; this.overlay = { pitch: 0, yaw: 0, roll: 0, hipYaw: 0, headPitch: 0, headYaw: 0, breath: 0.35, breathRate: 0.28 };
    this.warp = 0; this.fl = { x: 0, z: 0, vx: 0, vz: 0 }; const nth = made.get(G) || 0; made.set(G, nth + 1); /* each body breathes at its own moment, the same one in every run */ this.br = (nth * 2.399963) % 6; this.rm = { x: 0, y: 0, z: 0, yaw: 0 }; this.timeScale = 1; this.lod = lod; this.skip = (nth % 4) / 4 / 30; this.posed = false; this.spine = SPINE.map((q) => sk.index.get(q)).filter((q) => q !== undefined); this.head = [sk.index.get('DEF-neck'), sk.index.get('DEF-head')];
    this.out.set(this.rest); this.hipRest = sk.hips >= 0 ? sk.hips * 3 : -1;
  }
  bone(n) { return this.byName.get(clean(n)) || null; }
  boneIndex(n) { return this.skel.index.get(clean(n)) ?? -1; }
  has(n) { return this.src.has(n); }

  // ---- clips
  _clip(name) {
    if (!name) return null; if (this.src.size !== this._seen) { this._seen = this.src.size; this.cache.clear(); this.lo.seenKey = ''; } let c = this.cache.get(name); if (c !== undefined) return c;
    let src = this.src.get(name), seg = null, speed = 1, loop = /(_Loop|_Idle|Walk|_Run|^Run_Fwd|Strafe_|Brute_Charge|Throw_Aim|Recall_Reach)/.test(name) && !/_Enter|_Exit/.test(name), stand = null; const e = this.ev[name];
    if (!src && name in STAND_IN) { const s = STAND_IN[name]; stand = s && this.src.get(s[0]); if (stand) { src = stand; const o = s[3] || {}; seg = { from: s[1] || 0, to: s[2] ?? 9, mirror: o.mirror }; speed = o.speed || 1; if (o.loop !== undefined) loop = o.loop; else loop = /_Loop/.test(s[0]); } }
    if (!src && STAND_IN[name] && !this.src.size) { const g = GUESS.findIndex(([r]) => r.test(name)), dur = loop ? 1 : g === 0 ? 0.85 : g === 2 ? 0.55 : /Death|Knock/.test(name) ? 1.4 : 0.6, n = this.skel.n; c = new Clip(name, null, { dur, n: 2, step: 1 / dur, rot: new Float32Array(n * 8), has: new Uint8Array(n), pos: [], root: null, speed: 0, feet: null }, 1, loop, e || GUESS[g]?.[1], !e && g >= 0); this.cache.set(name, c); return c; } // no library at all: empty clips keep the clocks and events of the game running
    if (!src) { if (this.src.size && !this.missing.has(name)) { this.missing.add(name); if (STAND_IN[name] !== null) console.info(`[anim] no clip "${name}"`); } this.cache.set(name, null); return null; }
    const key = `${this.skel.human ? 'human' : this.skel.names.length}|${seg ? `${seg.from}-${seg.to}-${seg.mirror ? 1 : 0}` : ''}`; let m = BAKED.get(src); if (!m) BAKED.set(src, (m = new Map())); let b = m.get(key); if (!b) { m.set(key, (b = bake(src, this.skel, seg))); if (this.skel.human && loop) analyseFeet(b, this.skel, this); }
    if (e && !stand && e.loop !== undefined) loop = !!e.loop; let ev = stand ? null : e, guess = false; const se = SOURCE_EV[src.name]; if (!ev && se && !loop) { const f = seg?.from || 0, q = (t) => Math.max(0.02, (t - f) / speed); ev = { hit: [q(se.hit[0]), q(se.hit[1])], cancel: q(se.cancel) }; if (ev.hit[0] > b.dur / speed) ev = { cancel: b.dur / speed }; } if (!ev || (ev.hit === undefined && ev.cancel === undefined && !loop)) { const g = GUESS.find(([r]) => r.test(name)); if (g && !loop) { ev = { ...g[1] }; guess = true; } }
    c = new Clip(name, src.name, b, speed, loop, ev, guess); c.speed *= e?.speed && !stand ? 1 : this.hipScale; this.cache.set(name, c); return c;
  }
  info(name) { const c = this._clip(name); return c ? { dur: c.dur, loop: c.loop, hit: c.hits[0] || null, hits: c.hits, cancel: c.cancel, steps: c.steps, sound: c.marks.filter((m) => m.type === 'sound').map((m) => ({ t: m.t, id: m.data.id })), speed: c.speed, source: c.source } : null; }
  /** Bake ahead of time, so the first use does not cost a millisecond. */
  warm(names) { for (const n of names) this._clip(n); }

  // ---- control
  play(name, { fade = 0.15, loop, speed = 1, layer = 'base', weight = 1, from = 0, hold = false, rootMotion, onEnd = null } = {}) {
    const c = this._clip(name); if (!c) return null; const st = this.stack[layer] || this.stack.base, h = new Handle(); h.an = this; h.clip = c; h.layer = layer; h.t = from; h.speed = speed; h.loop = loop ?? c.loop; h.hold = hold; h.onEnd = onEnd; h.max = weight; h.fade = fade; h.goal = 1; h.rate = fade > 0 ? 1 / fade : 1e9; h.w = fade > 0 ? 0 : 1; h.rm = rootMotion ?? /_RM$/.test(name);
    if (layer !== 'add') for (const o of st) if (!o.done) o._end(false); // covered from now on; it is dropped once the new one is fully in
    if (st.length > 5) st.shift(); st.push(h); return h;
  }
  stop(layer, fade) { for (const k in this.stack) if (!layer || k === layer) for (const h of this.stack[k]) h.stop(fade); }
  locomotion(set, v, o) { const L = this.lo; L.set = set; L.to = v > 0 ? v : 0; L.angle = o?.strafeAngle || 0; L.turn = o?.turn || 0; }
  on(type, fn) { let s = this.fns.get(type); if (!s) this.fns.set(type, (s = [])); s.push(fn); return () => { const i = s.indexOf(fn); if (i >= 0) s.splice(i, 1); }; }
  _emit(type, clip, data) { const s = this.fns.get(type); if (s) for (let i = 0; i < s.length; i++) try { s[i](clip.name, data, type); } catch (e) { console.error('[anim] event', type, e); } const a = this.fns.get('*'); if (a) for (let i = 0; i < a.length; i++) a[i](clip.name, data, type); }
  _find(name) { for (const k in this.stack) { const s = this.stack[k]; for (let i = s.length - 1; i >= 0; i--) if (s[i].clip.name === name && !s[i].ending) return s[i]; } return null; }
  isPlaying(name) { const h = this._find(name); return !!h && !h.done; }
  window(name, kind = 'hit') { const h = this._find(name); if (!h) return false; if (kind === 'cancel') return h.done || h.t >= h.clip.cancel; for (const w of h.clip.hits) if (h.t >= w[0] && h.t <= w[1]) return true; return false; }
  flinch(x, z, k = 1) { const l = Math.hypot(x, z) || 1; this.fl.vx += (x / l) * k * 5; this.fl.vz += (z / l) * k * 5; }
  setLod(k) { this.lod = clamp(k | 0, 0, 4); }
  takeRoot(out) { const r = this.rm; out.x = r.x; out.y = r.y; out.z = r.z; out.yaw = r.yaw; r.x = r.y = r.z = r.yaw = 0; return out; }

  // ---- clocks
  update(dt) { this.tick(dt); this.pose(0, dt); }
  _marks(c, a, b) { const M = c.marks; for (let i = 0; i < M.length; i++) if (M[i].t >= a && M[i].t < b) this._emit(M[i].type, c, M[i].data); }
  tick(dt) {
    dt *= this.timeScale; if (!(dt > 0)) return; this._loco(dt);
    for (const k in this.stack) {
      const st = this.stack[k];
      for (let i = 0; i < st.length; i++) {
        const h = st[i], c = h.clip, t0 = h.t, adv = dt * h.speed; let t1 = t0 + adv;
        if (!(h.done && !h.hold && !h.loop) || h.ending) {
          if (t1 >= c.dur && h.loop) { if (!h.done) { this._marks(c, t0, c.dur); this._marks(c, 0, t1 - c.dur); } if (h.rm) { this._root(c, t0, c.dur, h.w); this._root(c, 0, t1 - c.dur, h.w); } t1 %= c.dur; }
          else { if (!h.done) this._marks(c, t0, t1); if (h.rm && t0 < c.dur) this._root(c, t0, Math.min(t1, c.dur), h.done ? h.w : 1); }
          h.t = h.loop ? t1 : Math.min(t1, c.dur);
          if (!h.loop && !h.hold && !h.ending && !h.done && h.t >= c.dur - h.fade * 0.6 * h.speed && k !== 'add') { h.goal = 0; h.rate = 1 / Math.max(0.08, h.fade); } // begin to leave a little before the end so nothing freezes
          if (!h.loop && t1 >= c.dur && !h.done) { this._emit('end', c, null); h._end(true); if (!h.hold) { h.goal = 0; h.ending = true; } }
        }
        h.w = h.goal > h.w ? Math.min(h.goal, h.w + dt * h.rate) : Math.max(h.goal, h.w - dt * h.rate);
      }
      if (k !== 'add') for (let i = st.length - 1; i > 0; i--) if (st[i].w >= 1 && st[i].goal === 1) { for (let j = 0; j < i; j++) st[j]._end(false); st.splice(0, i); break; }
      for (let i = st.length - 1; i >= 0; i--) if (st[i].w <= 0 && st[i].goal === 0) { if (!st[i].done && !st[i].ending) st[i]._end(true); st.splice(i, 1); }
    }
    const f = this.fl; if (f.x || f.z || f.vx || f.vz) { const K = 210, D = 17; f.vx += (-K * f.x - D * f.vx) * dt; f.vz += (-K * f.z - D * f.vz) * dt; f.x += f.vx * dt; f.z += f.vz * dt; if (Math.abs(f.x) + Math.abs(f.z) + Math.abs(f.vx) + Math.abs(f.vz) < 1e-4) f.x = f.z = f.vx = f.vz = 0; }
    this.br += dt * 6.2832 * this.overlay.breathRate; this.skip += dt;
  }
  _root(c, a, b, w) { const d = c.b.root; if (!d || b <= a) return; const s = this.hipScale * w, r = this.rm; r.x += (at3(d, c.b, b * c.rate, 0) - at3(d, c.b, a * c.rate, 0)) * s; r.y += (at3(d, c.b, b * c.rate, 1) - at3(d, c.b, a * c.rate, 1)) * s; r.z += (at3(d, c.b, b * c.rate, 2) - at3(d, c.b, a * c.rate, 2)) * s; }

  /** Phase-synced locomotion. One clock in cycles; every gait reads it from its own left-foot landing, so blends never cross their legs. */
  _loco(dt) {
    const L = this.lo, set = L.set; if (!set) return; if (L.clips === null || L.seen !== set || L.size !== this.src.size) { L.seen = set; L.size = this.src.size; const c = (n, d) => this._clip(n || d); L.clips = [c(set.idle, 'Idle_Loop'), c(set.walk, 'Walk_Loop'), c(set.run, 'Jog_Fwd_Loop'), c(set.sprint, 'Sprint_Loop'), c(set.back), c(set.strafeL), c(set.strafeR)]; }
    const [idle, walk, run, sprint, back, sl, sr] = L.clips; if (idle) L.idleT = (L.idleT + dt) % idle.dur; const dv = (L.to ?? L.v) - L.v, mv = 60 * dt; L.v += dv > mv ? mv : dv < -mv ? -mv : dv; /* m/s^2: a dash or a wall must not swap the gait between two frames */ const v = L.v, W = L.w, V1 = walk?.speed || 1.4, V2 = Math.max(V1 + 0.3, run?.speed || 3.6), V3 = Math.max(V2 + 0.3, sprint?.speed || 6.5);
    W[0] = W[1] = W[2] = W[3] = 0; const go = smooth(clamp(v / Math.max(0.35, V1 * 0.45), 0, 1)), ms = 9 * dt, still = (L.st = (L.st ??= go) + clamp(go - L.st, -ms, ms)); W[0] = 1 - still; let a; if (v <= V1 || !run) W[1] = still; else if (v <= V2 || !sprint) { a = clamp((v - V1) / (V2 - V1), 0, 1); W[1] = (1 - a) * still; W[2] = a * still; } else { a = clamp((v - V2) / (V3 - V2), 0, 1); W[2] = (1 - a) * still; W[3] = a * still; }
    let stride = 0, sum = 0; const g1 = walk, g2 = run, g3 = sprint; if (g1) { stride += W[1] * V1 * g1.dur; sum += W[1]; } if (g2) { stride += W[2] * V2 * g2.dur; sum += W[2]; } if (g3) { stride += W[3] * V3 * g3.dur; sum += W[3]; } stride = sum > 1e-3 ? stride / sum : V1; // metres per cycle of the blended gait
    if (v < V1) stride *= 0.55 + 0.45 * (v / V1); // short steps when slow, rather than slow long ones
    // directional: side and back clips when they exist, otherwise turn the hips toward the travel
    let ang = L.angle; ang = Math.atan2(Math.sin(ang), Math.cos(ang)); const f = Math.cos(ang), s = Math.sin(ang); let rev = false; L.wb = L.wl = L.wr = 0;
    if ((sl && sr) || back) { L.wb = back && f < 0 ? -f : 0; L.wl = sl && s > 0 ? s : 0; L.wr = sr && s < 0 ? -s : 0; const all = Math.max(0, f) + L.wb + L.wl + L.wr || 1; L.wb /= all; L.wl /= all; L.wr /= all; this.warpGoal = back && !(sl && sr) ? clamp(f < 0 ? Math.atan2(-s, -f) : ang, -1.2, 1.2) * -1 * (f < 0 ? 1 : -1) : 0; } else { rev = Math.abs(ang) > 1.92; this.warpGoal = rev ? Math.atan2(Math.sin(ang + Math.PI), Math.cos(ang + Math.PI)) : ang; }
    this.warp += (this.warpGoal * still - this.warp) * (1 - Math.exp(-dt * 12)); let cad = v / Math.max(0.2, stride); if (v < 0.08) { cad = 0; if (Math.abs(L.turn) > 0.4) { cad = clamp(Math.abs(L.turn) / 3.2, 0.3, 1.1); W[0] = 0.55; W[1] = 0.45; } } if (rev) cad = -cad;
    const p0 = L.phase; L.phase += cad * dt; let g = W[3] > 0.5 ? g3 : W[2] > 0.5 ? g2 : g1; if (g && (still > 0.3 || W[1] > 0.4)) for (let i = 0; i < g.steps.length; i++) { const q = g.steps[i].t / g.dur - g.phase0; if (Math.floor(L.phase - q) !== Math.floor(p0 - q)) this._emit('step', g, g.steps[i]); } if (L.phase > 1e4 || L.phase < 0) L.phase += L.phase < 0 ? 1e4 : -1e4;
  }

  // ---- pose
  _sample(c, t, out, hip) { // t in seconds as played; writes local rotations, and the hips offset into hip
    const b = c.b, B = this.skel.n, R = b.rot, rest = this.rest; let x = clamp(t * c.rate, 0, b.dur) * b.step; let i = Math.floor(x); if (i > b.n - 2) i = b.n - 2; const a = x - i; let p = i * B * 4, q = p + B * 4; const lod = this.lod > 0 ? this.skel.lod1 : null;
    for (let k = 0, o = 0; k < B; k++, o += 4, p += 4, q += 4) { if (!b.has[k]) { out[o] = rest[o]; out[o + 1] = rest[o + 1]; out[o + 2] = rest[o + 2]; out[o + 3] = rest[o + 3]; continue; } if (lod && !lod[k]) { out[o] = R[p]; out[o + 1] = R[p + 1]; out[o + 2] = R[p + 2]; out[o + 3] = R[p + 3]; continue; } out[o] = R[p] + (R[q] - R[p]) * a; out[o + 1] = R[p + 1] + (R[q + 1] - R[p + 1]) * a; out[o + 2] = R[p + 2] + (R[q + 2] - R[p + 2]) * a; out[o + 3] = R[p + 3] + (R[q + 3] - R[p + 3]) * a; }
    const h = this.hipRest, s = this.hipScale; let got = false; for (let k = 0; k < b.pos.length; k++) { const e = b.pos[k], d = e.d, u = i * 3; const X = d[u] + (d[u + 3] - d[u]) * a, Y = d[u + 1] + (d[u + 4] - d[u + 1]) * a, Z = d[u + 2] + (d[u + 5] - d[u + 2]) * a; if (e.i === this.skel.hips) { hip[0] = X * s; hip[1] = Y * s; hip[2] = Z * s; got = true; } else { this.extra[e.i * 3] = X; this.extra[e.i * 3 + 1] = Y; this.extra[e.i * 3 + 2] = Z; this.hasExtra = true; } } if (!got && h >= 0) { hip[0] = this.restPos[h]; hip[1] = this.restPos[h + 1]; hip[2] = this.restPos[h + 2]; }
  }
  _mix(dst, src, w, mask) { if (w <= 0) return; const n = this.skel.n * 4; for (let o = 0, k = 0; o < n; o += 4, k++) { const m = mask ? w * mask[k] : w; if (m <= 0) continue; let x = src[o], y = src[o + 1], z = src[o + 2], q = src[o + 3]; if (dst[o] * x + dst[o + 1] * y + dst[o + 2] * z + dst[o + 3] * q < 0) { x = -x; y = -y; z = -z; q = -q; } const r = 1 - m; x = dst[o] * r + x * m; y = dst[o + 1] * r + y * m; z = dst[o + 2] * r + z * m; q = dst[o + 3] * r + q * m; const l = 1 / Math.sqrt(x * x + y * y + z * z + q * q); dst[o] = x * l; dst[o + 1] = y * l; dst[o + 2] = z * l; dst[o + 3] = q * l; } }
  _layer(st, ahead, out, hip, first) { // fold a stack over `out`
    for (let i = 0; i < st.length; i++) { const h = st[i], w = smooth(clamp(h.w, 0, 1)) * h.max; if (w <= 0) continue; let t = h.t + ahead * h.speed; if (h.loop) t = t < 0 ? 0 : t % h.clip.dur; this._sample(h.clip, t, this.tmp, this.hipT); this._mix(out, this.tmp, w, first); if (hip) for (let j = 0; j < 3; j++) hip[j] += (this.hipT[j] - hip[j]) * w; }
  }
  _gait(c, w, phase, out, hip) { if (!c || w <= 0) return; let u = phase + c.phase0; u -= Math.floor(u); this._sample(c, u * c.dur, this.tmp, this.hipT); const a = (this._sum += w), k = w / a; if (k >= 1) { out.set(this.tmp); hip[0] = this.hipT[0]; hip[1] = this.hipT[1]; hip[2] = this.hipT[2]; } else { this._mix(out, this.tmp, k); for (let j = 0; j < 3; j++) hip[j] += (this.hipT[j] - hip[j]) * k; } }
  /** Write the bones for the state of the last tick. `ahead` shifts the clocks by a fraction of a tick, for smooth frames between fixed steps. */
  pose(ahead = 0, dt = 0) {
    const lod = this.lod; this.posed = false; if (lod > 0 && this.skip < HZ[lod]) return; this.skip = lod > 0 ? this.skip % HZ[lod] : 0; if (lod === 4) return; this.posed = true;
    const out = this.out, hip = this.hip, L = this.lo, st = this.stack, sk = this.skel; this.hasExtra = false; const full = st.full.length ? st.full[st.full.length - 1] : null, covered = (st.base.length === 1 && st.base[0].w >= 1 && st.base[0].max >= 1) || (full && full.w >= 1 && full.max >= 1);
    if (L.clips && !covered) {
      const [idle, walk, run, sprint, back, sl, sr] = L.clips, W = L.w, fw = 1 - ((L.wb || 0) + (L.wl || 0) + (L.wr || 0)), mv = W[1] + W[2] + W[3], ph = L.phase; this._sum = 0; if (idle && W[0] > 0) { this._sample(idle, L.idleT, this.tmp, this.hipT); out.set(this.tmp); hip[0] = this.hipT[0]; hip[1] = this.hipT[1]; hip[2] = this.hipT[2]; this._sum = W[0]; }
      this._gait(walk, W[1] * fw, ph, out, hip); this._gait(run, W[2] * fw, ph, out, hip); this._gait(sprint, W[3] * fw, ph, out, hip); this._gait(back, (L.wb || 0) * mv, ph, out, hip); this._gait(sl, (L.wl || 0) * mv, ph, out, hip); this._gait(sr, (L.wr || 0) * mv, ph, out, hip); if (!this._sum) this._restPose(out, hip);
    } else if (!st.base.length && !full) this._restPose(out, hip); else if (!covered || !L.clips) { if (!covered) this._restPose(out, hip); }
    this._layer(st.base, ahead, out, hip, null); if (st.upper.length && !(full && full.w >= 1)) this._layer(st.upper, ahead, out, null, sk.upper); if (st.full.length) this._layer(st.full, ahead, out, hip, null);
    for (let i = 0; i < st.add.length; i++) this._add(st.add[i], ahead, out); if (sk.human) this._procedural(out);
    const bones = this.bones, lod1 = lod > 0 ? sk.lod1 : null; for (let i = 0, o = 0; i < bones.length; i++, o += 4) { const b = bones[i]; if (!b || (lod1 && !lod1[i] && lod > 1)) continue; const q = b.quaternion; q._x = out[o]; q._y = out[o + 1]; q._z = out[o + 2]; q._w = out[o + 3]; } // straight into the fields: the setters would refresh an Euler nobody reads
    if (sk.hips >= 0 && bones[sk.hips]) bones[sk.hips].position.set(hip[0], hip[1], hip[2]); if (this.hasExtra) { const E = this.extra; for (let i = 0; i < bones.length; i++) if (bones[i] && (E[i * 3] || E[i * 3 + 1] || E[i * 3 + 2])) bones[i].position.set(E[i * 3], E[i * 3 + 1], E[i * 3 + 2]); }
  }
  _restPose(out, hip) { out.set(this.rest); const h = this.hipRest; if (h >= 0) { hip[0] = this.restPos[h]; hip[1] = this.restPos[h + 1]; hip[2] = this.restPos[h + 2]; } }
  _add(h, ahead, out) { // local-space difference from the first frame
    const w = clamp(h.w, 0, 1) * h.max; if (w <= 0) return; this._sample(h.clip, h.t + ahead * h.speed, this.tmp, this.hipT); this._sample(h.clip, 0, this.tmp2, this.hipT); const a = this.tmp, r = this.tmp2, T = TQ, n = this.skel.n * 4;
    for (let o = 0; o < n; o += 4) { qmul(T, -r[o], -r[o + 1], -r[o + 2], r[o + 3], a[o], a[o + 1], a[o + 2], a[o + 3]); const s = T[3] < 0 ? -1 : 1, x = T[0] * s * w, y = T[1] * s * w, z = T[2] * s * w, q = 1 - w + T[3] * s * w, l = 1 / Math.sqrt(x * x + y * y + z * z + q * q); qmul(T, out[o], out[o + 1], out[o + 2], out[o + 3], x * l, y * l, z * l, q * l); out[o] = T[0]; out[o + 1] = T[1]; out[o + 2] = T[2]; out[o + 3] = T[3]; }
  }
  /** Turn bone i by a small rotation given in model space. P (acc 0..3) is the model-space rotation of its parent. */
  _turn(out, i, rx, ry, rz) { const P = this.acc, o = i * 4, a = Math.sqrt(rx * rx + ry * ry + rz * rz); if (a < 1e-5) return; const s = Math.sin(a / 2) / a, x = -P[0], y = -P[1], z = -P[2], w = P[3], tx = 2 * (y * rz - z * ry), ty = 2 * (z * rx - x * rz), tz = 2 * (x * ry - y * rx), lx = (rx + w * tx + y * tz - z * ty) * s, ly = (ry + w * ty + z * tx - x * tz) * s, lz = (rz + w * tz + x * ty - y * tx) * s; qmul(TQ, lx, ly, lz, Math.cos(a / 2), out[o], out[o + 1], out[o + 2], out[o + 3]); out[o] = TQ[0]; out[o + 1] = TQ[1]; out[o + 2] = TQ[2]; out[o + 3] = TQ[3]; }
  _down(out, i) { const P = this.acc, o = i * 4; qmul(TQ, P[0], P[1], P[2], P[3], out[o], out[o + 1], out[o + 2], out[o + 3]); P[0] = TQ[0]; P[1] = TQ[1]; P[2] = TQ[2]; P[3] = TQ[3]; }
  _procedural(out) {
    const O = this.overlay, sk = this.skel, P = this.acc, f = this.fl, sp = this.spine; if (sp.length < 3) return; P[0] = P[1] = P[2] = 0; P[3] = 1; if (sk.root >= 0) this._down(out, sk.root); const act = this._cover(), hy = O.hipYaw + this.warp * (1 - act), b = Math.sin(this.br) * O.breath, n = sp.length;
    this._turn(out, sk.hips, 0, hy, 0); this._down(out, sk.hips); const px = (O.pitch + f.z) / n, ry = (O.yaw - hy * 0.9) / n, rz = (O.roll - f.x) / n; for (let i = 0; i < n; i++) { this._turn(out, sp[i], px - (i === n - 1 ? b * 0.022 : -b * 0.006), ry, rz); this._down(out, sp[i]); }
    const nk = this.head[0], hd = this.head[1]; if (nk !== undefined && hd !== undefined) { const hx = O.headPitch - O.pitch * 0.35 - f.z * 0.5 + b * 0.012, hz = -(O.roll - f.x) * 0.5; this._turn(out, nk, hx * 0.4, O.headYaw * 0.4, hz * 0.4); this._down(out, nk); this._turn(out, hd, hx * 0.6, O.headYaw * 0.6, hz * 0.6); }
  }
  /** How much of the legs is owned by a clip rather than by locomotion, 0..1. */
  _cover() { let c = 0; for (const h of this.stack.base) c = Math.max(c, smooth(clamp(h.w, 0, 1)) * h.max); for (const h of this.stack.full) c = Math.max(c, smooth(clamp(h.w, 0, 1)) * h.max); return c; }
  get cover() { return this._cover(); }
  dispose() { for (const k in this.stack) this.stack[k].length = 0; this.fns.clear(); }
  debugState() { const o = {}; for (const k in this.stack) if (this.stack[k].length) o[k] = this.stack[k].map((h) => `${h.clip.name}@${h.t.toFixed(2)}*${h.w.toFixed(2)}`); return { ...o, loco: this.lo.set ? { v: +this.lo.v.toFixed(2), w: this.lo.w.map((x) => +x.toFixed(2)), phase: +(((this.lo.phase % 1) + 1) % 1).toFixed(2) } : null, clips: this.src.size }; }
}
function at3(d, b, t, k) { const x = clamp(t, 0, b.dur) * b.step; let i = Math.floor(x); if (i > b.n - 2) i = b.n - 2; const a = x - i; return d[i * 3 + k] + (d[i * 3 + 3 + k] - d[i * 3 + k]) * a; }
export default Animator;
