// One drought-born: a body in the physics world, senses, a small state machine and an attack clock. enemies.js decides who may attack; husk, brute and spitter differ by their tuning
// table and by the few methods overridden at the end of this file. The object itself is what combat.js knows as a target and what physics.js moves.
// States: pending asleep rise idle alert hunt attack hurt stagger down getup stunned burrow search home dying crumble gone reform
import { Vector3 } from 'three';
import { GRAVITY, TYPES, ELITE, RESIST, telegraphTime } from './tuning.js';
const hypot = (x, y, z = 0) => Math.sqrt(x * x + y * y + z * z); // Math.hypot is not inlined and leaves garbage
const { sin, cos, atan2, min, max, abs, exp, PI } = Math, D = PI / 180;
export const wrap = (a) => a - 2 * PI * Math.floor((a + PI) / (2 * PI)); const clamp = (v, a, b) => (v < a ? a : v > b ? b : v), smooth = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const o2 = { x: 0, y: 0, z: 0 }, eye = new Vector3(), tgt = new Vector3(), v0 = new Vector3(), v1 = new Vector3(), RAYS = 16, SIN = Array.from({ length: RAYS }, (_, i) => sin((i / RAYS) * 2 * PI)), COS = Array.from({ length: RAYS }, (_, i) => cos((i / RAYS) * 2 * PI)), gr = { y: 0, normal: new Vector3() };
const TICK = Object.fromEntries('rise idle alert search home hunt attack hurt stagger stunned down getup burrow dying reform'.split(' ').map((s) => [s, 'in_' + s])); let serial = 0;

export class Enemy {
  constructor(sys, type) {
    this.sys = sys; this.G = sys.G; this.type = type; this.T = TYPES[type]; this.N = {}; for (const n of ['Threat', 'Rise', 'Stagger', 'Down', 'GetUp', 'Death', 'Death_Fall']) this.N[n] = `${this.T.set}_${n}`; this.kind = 'enemy'; this.team = 'asura'; this.id = `${type}_${++serial}`; this.nameKey = this.T.nameKey; 
    this.pos = new Vector3(); this.vel = new Vector3(); this.normal = new Vector3(0, 1, 0); this.wallNormal = new Vector3(); this._last = new Vector3(); this.home = new Vector3(); this.know = new Vector3(); this.goal = new Vector3(); this.stuckAt = new Vector3(); this.hitDir = new Vector3(0, 0, 1);
    this.root = null; this.vis = null; this.motion = null; this.skin = null; this.once = new Set(); this.cool = {}; for (const k in this.T.attacks) this.cool[k] = 0; this.res = { killed: false, blocked: false, parried: false }; this.weight = this.T.weight; this.resist = RESIST[type]; this.vajra = 'stick'; this.alive = false; this.state = 'gone'; this.hp = 0; this.maxHp = this.T.hp; this.poise = this.maxPoise = this.T.poise;
    this.arc = { type: 'arc', pos: this.pos, dir: new Vector3(), r: 1, angle: 1, y0: 0, y1: 2 }; this.ball = { type: 'sphere', pos: new Vector3(), r: 1 }; this.blow = { source: this, team: 'asura', shape: null, dmg: 0, type: 'slash', poise: 0, dir: new Vector3(), once: this.once, kind: '', heavy: false, unblockable: false }; this.loco = { v: 0, a: 0 };
  }
  // ---------------------------------------------------------------- life
  spawn({ pos, yaw = 0, elite = false, asleep = false, nav = null, enc = null, rng }) {
    const T = this.T, tier = this.sys.tier, x = elite ? ELITE : null; this.rng = rng; this.seed = rng(); this.elite = !!elite; this.scale = (x ? x.scale : 1) * (0.96 + 0.08 * this.seed); this.enc = enc; this.nav = nav; this.navNext = null; this.pos.set(pos.x ?? pos[0], pos.y ?? pos[1] ?? 0, pos.z ?? pos[2]);
    const g = this.G.physics?.ground(this.pos.x, this.pos.z, this.pos.y + 0.6, gr); if (g && abs(g.y - this.pos.y) < 2.5) this.pos.y = g.y; this.home.copy(this.pos); this.stuckAt.copy(this.pos); this._last.copy(this.pos); this.vel.set(0, 0, 0); this.yaw = yaw; this.floor = this.pos.y;
    this.maxHp = Math.round(T.hp * tier.hp * (x ? x.hp : 1)); this.hp = this.maxHp; this.maxPoise = T.poise * tier.stagger * (x ? x.poise : 1); this.poise = this.basePoise = this.maxPoise; this.brace = 0; this.dmgK = x ? x.dmg : 1; this.radius = T.radius * this.scale; this.height = T.height * this.scale; this.stepHeight = 0.38; this.onGround = true; this.stepOffset = 0; this.sink = 0;
    this.alive = true; this.token = false; this.pick = null; this.atk = null; this.u = 0; this.pinned = false; this.sT = 0; this.trying = 0; this.crawling = false; this.softT = 0; this.wary = 0; this.seen = false; this.sawT = 9; this.senseT = rng() * 0.2; this.flinches = 0; this.offT = 0; this.waitT = 0; this.stuckT = 0; this.stuckN = 0; this.lostT = 0; this.hideT = 0; this.slotA = 0; this.slotSet = false; this.circle = rng() < 0.5 ? -1 : 1; this.circleT = 2 + rng() * 4; this.ringK = rng(); this.wx = this.wz = 0; this.superArmour = false; this.noTarget = false; this.invulnerable = false; this.executable = this.weight <= 1.5; this.rested = 0.4; this.pushed = 0; this.pace = 1; this.deadline = 0; this.telegraphs = 0;
    for (const k in this.cool) this.cool[k] = rng() * 0.5; this.to(asleep ? 'asleep' : 'pending'); return this;
  }
  /** The body arrives (models load in the background). */
  dress(vis) {
    this.vis = vis; this.root = vis.root; this.motion = vis.motion; this.skin = vis.skin; vis.reset(this); this.motion.e = this; this.motion.onStep = (s, x, z) => this.sys.step(this, x, z); this.place(); this.root.visible = false;
  }
  place() { const r = this.root; if (!r) return; r.position.set(this.pos.x, this.pos.y - (this.stepOffset || 0), this.pos.z); if (this.T.rig !== 'serpent') r.rotation.y = this.yaw; r.scale.setScalar(this.scale); }
  to(s) { this.prev = this.state; this.state = s; this.t = 0; }
  get stagger01() { return this.maxPoise > 0 ? 1 - this.poise / this.maxPoise : 0; } // for a stagger bar
  get staggered() { return this.state === 'stagger' || this.state === 'stunned'; }
  get active() { return this.alive && this.state !== 'asleep'; }
  get fighting() { return this.alive && (this.state === 'hunt' || this.state === 'attack' || this.state === 'hurt' || this.state === 'stagger' || this.state === 'stunned' || this.state === 'down' || this.state === 'getup' || this.state === 'burrow'); }
  /** How soon and how sure: 0 idle .. 1 in a fight. */
  wake() { if (this.state === 'asleep') { this.to('pending'); return true; } if (this.state === 'idle' || this.state === 'search' || this.state === 'home') { this.notice(true); return true; } return false; }

  // ---------------------------------------------------------------- one fixed tick
  tick(h) {
    this.t += h; const S = this.state, T = this.T; for (const k in this.cool) if (this.cool[k] > 0) this.cool[k] -= h; if (this.flinches > 0) this.flinches = max(0, this.flinches - h * 0.5); if (this.softT > 0) this.softT -= h; if (this.brace > 0 && (this.brace -= h) <= 0) { this.maxPoise = this.basePoise; this.poise = min(this.poise, this.maxPoise); } if (this.pushed > 0) this.pushed -= h; if (this.rested > 0) this.rested -= h;
    if (S === 'pending') { if (this.vis) this._rise(false); return; } if (S === 'asleep') { this._sense(h); if (this.seen) this.to('pending'); return; } if (S === 'gone') return;
    if (S === 'crumble') { this._crumble(); this.motion.tick(h); return; } this.wx = this.wz = 0; let ground = true;
    const f = TICK[S]; if (f) this[f](h); if (this.state === 'gone') return;
    // body
    const wantV = hypot(this.wx, this.wz), a = (this.onGround ? T.accel : 1) * h, free = this.pushed > 0 || !this.onGround; if (!free) { const dx = this.wx - this.vel.x, dz = this.wz - this.vel.z, l = hypot(dx, dz), k = l > 0 ? min(1, (wantV < 0.05 ? max(a, 14 * h) : this.state === 'attack' ? 40 * h : a) / l) : 0; this.vel.x += dx * k; this.vel.z += dz * k; } else if (this.onGround) { const k = exp(-6 * h); this.vel.x *= k; this.vel.z *= k; }
    this.vel.y += GRAVITY * h; if (this.state === 'burrow' && this.under) ground = false; if (ground) this.G.physics?.moveCapsule(this, h); else { this.vel.y = 0; }
    if (this.justLanded && this.landSpeed > 6) this.sys.emit('enemy:land', this); this._safety(h); const v = hypot(this.vel.x, this.vel.z);
    this.loco.v = v; if (this.state === 'hunt' || this.state === 'idle' || this.state === 'alert' || this.state === 'search' || this.state === 'home') this._gait(v); this._look(); this._skin(h); this.motion.tick(h);
  }
  _gait(v) { const m = this.motion; if (this.crawling) { m.speed = v; m.loop('Husk_Crawl'); return; } if (v < 0.12 && this.state === 'hunt' && this.threat) { m.loop(this.N.Threat, 0.4); return; } m.gait(v / this.scale, v > 0.05 ? wrap(atan2(this.vel.x, this.vel.z) - this.yaw) : 0, 0); }
  _look() { const p = this.sys.target, m = this.motion; if (p && (this.seen || this.sawT < 1) && this.state !== 'stagger' && this.state !== 'dying' && this.state !== 'rise' && this.state !== 'down') { const dx = p.pos.x - this.pos.x, dz = p.pos.z - this.pos.z, a = wrap(atan2(dx, dz) - this.yaw), dy = p.pos.y + 1.45 - (this.pos.y + this.height * 0.9); m.look(abs(a) > 2.1 ? 0 : a, atan2(dy, hypot(dx, dz))); } else m.look(0, 0); }
  _skin(h) { const s = this.skin; if (!s) return; if (s.flash > 0 && this.state !== 'dying') s.flash = max(0, s.flash - h * 5); s.dry = max(0, s.dry - h * 3.5); s.wet += ((this.softT > 0 ? 1 : 0) - s.wet) * (1 - exp(-h * 2.5)); const f = this.state === 'attack' && this.u < 1.2 ? smooth(this.u / 0.9) : 0; s.flare += (f - s.flare) * (1 - exp(-h * (f > s.flare ? 18 : 7))); }
  /** Roaming ones take their map with them: near its rim another is made round where the chase is, and used when ready. */
  _follow(h) { if (this.navNext?.done) { this.nav = this.navNext; this.navNext = null; } if ((this.mapT = (this.mapT ?? 1) - h) > 0 || this.navNext || this.wary <= 0) return; this.mapT = 0.7; const p = this.sys.target, n = this.nav; if (n?.covers(this.pos.x, this.pos.z, 4) && (!p || n.covers(p.pos.x, p.pos.z, 2) || hypot(p.pos.x - this.pos.x, p.pos.z - this.pos.z) > 20)) return; const m = this.sys.mapAt(this.pos.x, this.pos.y, this.pos.z); if (m !== n) this.navNext = m; }
  /** Off the map, wedged or falling: go back to dust and rise where the fight is. */
  _safety(h) {
    const n = this.nav; if (!this.alive || this.state === 'burrow' || this.state === 'reform' || this.state === 'rise') return; if (!this.enc) this._follow(h); if (this.pos.y < this.floor - 7 || !(abs(this.pos.x) < 1e5)) return this._reform(); if (!n?.done || !n.covers(this.pos.x, this.pos.z, 0.6)) return;
    this.offT2 = n.walkable(this.pos.x, this.pos.z, 0.3) && abs((n.height(this.pos.x, this.pos.z) || 0) - this.pos.y) < 1.2 ? 0 : (this.offT2 || 0) + h; if (this.offT2 > 3 && this.state !== 'stagger' && this.state !== 'down') return this._reform();
    this.stuckT += h; if (this.stuckT > 1.5) { const moved = hypot(this.pos.x - this.stuckAt.x, this.pos.z - this.stuckAt.z); this.stuckAt.copy(this.pos); this.stuckT = 0; const want = this.trying > 0.5; this.trying = 0; if (want && moved < 0.22) { this.stuckN++; this.circle = -this.circle; this.dodgeA = this.rng() * 6.28; this.dodgeT = 0.6; this.sys.stats.stuck++; if (this.stuckN > 3) { this.stuckN = 0; this._reform(); } } else this.stuckN = max(0, this.stuckN - 1); }
  }

  // ---------------------------------------------------------------- senses
  _sense(h) {
    this.senseT -= h; const p = this.sys.target; if (!p) { this.seen = false; return; } this.sawT += h; if (this.senseT > 0) return; this.senseT = 0.18 + this.rng() * 0.06; const T = this.T, dx = p.pos.x - this.pos.x, dz = p.pos.z - this.pos.z, dist = hypot(dx, dz), dy = abs(p.pos.y - this.pos.y), fight = this.wary > 0;
    let see = dist < T.sight * (fight ? 1.8 : 1) && dy < 9; if (see && !fight && dist > 2.2) see = abs(wrap(atan2(dx, dz) - this.yaw)) < T.fov * D * 0.5; if (see && this.state === 'asleep') see = dist < 6.5 && dy < 2.5;
    if (see && this.G.physics?.blocked) { eye.copy(this.pos); eye.y += this.height * 0.85; tgt.copy(p.pos); tgt.y += 1.3; see = !this.G.physics.blocked(eye, tgt); if (!see && fight) { tgt.y = p.pos.y + 0.6; see = !this.G.physics.blocked(eye, tgt); } } this.seen = see; if (see) { this.sawT = 0; this.know.copy(p.pos); }
  }
  /** Something made a noise at pos that carries r metres. */
  hear(pos, r) { if (!this.alive || this.state === 'pending') return; const d = hypot(pos.x - this.pos.x, pos.z - this.pos.z); if (d > r * this.T.hearing || abs(pos.y - this.pos.y) > 8) return; if (this.state === 'asleep') { if (d < r * 0.5) this.to('pending'); return; } if (this.wary > 0) { this.know.copy(pos); return; } if (this.state === 'idle' || this.state === 'home' || this.state === 'search') { this.know.copy(pos); if (d < r * 0.55) this.notice(true); else if (this.state !== 'search') this.to('search'); } }
  notice(tell) { if (this.wary > 0 && this.state !== 'idle' && this.state !== 'search' && this.state !== 'home') return; this.wary = 1; this.lostT = 0; const p = this.sys.target; if (p) this.know.copy(p.pos); this.to('alert'); this.sys.emit('enemy:alert', this); if (tell) this.sys.rouse(this); }

  // ---------------------------------------------------------------- moving
  /** Walk towards x,z: straight when the way is clear, else down the shared field towards the player; around the others; never over an edge. */
  steer(x, z, speed, h, near = 0) {
    const n = this.nav, p = this.pos; let dx = x - p.x, dz = z - p.z, d = hypot(dx, dz); if (d <= near + 0.05) return d; dx /= d; dz /= d; const R = this.radius; let clearway = true;
    if (n?.done) { const i = n.idx(p.x, p.z), ox = n.cx - p.x, oz = n.cz - p.z, o = hypot(ox, oz); if ((i < 0 || n.S[i] !== 1) && o > n.r - 0.6) { const v = max(speed, this.T.walk) * this.pace; this.wx = (ox / o) * v; this.wz = (oz / o) * v; this.trying += v * h; return d; } } // a charge or a shove has carried it off the map of a sealed arena: straight back in, or the fight never ends
    if (n?.done && d > 0.6) { clearway = n.line(p.x, p.z, x, z, R); if (!clearway) { const left = n.dir(p.x, p.z, R, o2); if (left > 0 && (o2.x || o2.z)) { dx = o2.x; dz = o2.z; } this.blockedWay = left < 0; } else this.blockedWay = false; }
    if (this.dodgeT > 0) { this.dodgeT -= h; dx = sin(this.dodgeA); dz = cos(this.dodgeA); }
    const fresh = this.sT === undefined || (this.sT -= h) <= 0 || this.dodgeT > 0; if (!fresh) { const v = speed * (d < 1 && near === 0 ? 0.35 + 0.65 * d : 1) * this.pace * (this.softT > 0 ? 0.65 : 1) * (this.pinned ? 0.6 : 1); if (this.sX || this.sZ) { const wx = this.sX * v, wz = this.sZ * v; if (!this._edge(wx, wz)) { this.wx = wx; this.wz = wz; this.trying += v * h; } } return d; } this.sT = 0.05; this.sX = this.sZ = 0;
    // look round in sixteen directions: pull of the goal, push of neighbours, walls and drops are out of the question
    let best = -9, bx = 0, bz = 0; const L = this.sys.list, look = 0.55 + speed * 0.12; for (let i = 0; i < RAYS; i++) {
      const cx = SIN[i], cz = COS[i]; let s = cx * dx + cz * dz; if (s < -0.45) continue; if (n?.done) { if (!n.walkable(p.x + cx * look, p.z + cz * look, R)) s -= n.idx(p.x + cx * look, p.z + cz * look) < 0 ? 2 : 1.3; else if (!n.walkable(p.x + cx * look * 1.9, p.z + cz * look * 1.9, R)) s -= 0.35; }
      for (let j = 0; j < L.length; j++) { const o = L[j]; if (o === this || !o.alive || o.under) continue; const ox = o.pos.x - p.x, oz = o.pos.z - p.z, od = hypot(ox, oz) || 1e-3, rr = R + o.radius + 0.75; if (od > rr + 0.8) continue; const f = (ox * cx + oz * cz) / od; if (f > 0) s -= f * f * (od < rr ? 1.5 * (1 - od / rr) + 0.35 : 0.25 * (1 - (od - rr) / 0.8)); }
      s += (this.vel.x * cx + this.vel.z * cz) * 0.04; if (s > best) { best = s; bx = cx; bz = cz; }
    }
    if (best < -0.3) return d; const w = 0.55; bx = bx * w + dx * (1 - w); bz = bz * w + dz * (1 - w); const l = hypot(bx, bz) || 1; this.sX = bx / l; this.sZ = bz / l; const v = speed * (d < 1 && near === 0 ? 0.35 + 0.65 * d : 1) * this.pace * (this.softT > 0 ? 0.65 : 1) * (this.pinned ? 0.6 : 1); bx = (bx / l) * v; bz = (bz / l) * v; if (this._edge(bx, bz)) return d; this.wx = bx; this.wz = bz; this.trying += v * h; return d;
  }
  /** Would half a second of this walk leave the floor? */
  _edge(vx, vz) { const n = this.nav, l = hypot(vx, vz); if (!n?.done || l < 0.05) return false; const k = (this.radius * 0.6 + 0.3) / l, i = n.idx(this.pos.x + vx * k, this.pos.z + vz * k), here = n.idx(this.pos.x, this.pos.z); return i !== here && (i < 0 || n.C[i] === 0) && here >= 0 && n.C[here] > 0; }
  face(yaw, rate, h) { const d = wrap(yaw - this.yaw), m = rate * D * h * (this.softT > 0 ? 0.7 : 1); this.yaw = wrap(this.yaw + clamp(d, -m, m)); return abs(d); }
  faceTo(p, rate, h) { return this.face(atan2(p.x - this.pos.x, p.z - this.pos.z), rate, h); }
  /** Floor height for feet; NaN when unknown. */
  groundAt(x, z) { const n = this.nav; return n?.done ? n.height(x, z) : NaN; }

  // ---------------------------------------------------------------- states
  _rise(again) { this.to('rise'); this.root.visible = true; this.invulnerable = 'silent'; this.noTarget = true; this.skin.dissolve = 1; this.skin.ember = 0; this.skin.flash = 0; this.quick = again; this.motion.shot(this.N.Rise, this.T.riseTime * (again ? 0.65 : 1), 0.01); this.motion.placed = false; if (!again) { this.sys.join(this); this.sys.emit('enemy:spawn', this); } this.sys.fx('husk_rise', this.pos, null, this.radius * 2.6); }
  in_rise(h) { const D0 = this.T.riseTime * (this.quick ? 0.65 : 1), k = this.t / D0; this.skin.dissolve = clamp(1 - k / 0.5, 0, 1); this.skin.ember = smooth((k - 0.3) / 0.5) * (this.elite ? ELITE.ember : 1); if (this.wary > 0 || this.enc) { const p = this.sys.target; if (p && k > 0.5) this.faceTo(p.pos, this.T.turn * 0.5, h); } if (k > 0.55 && this.invulnerable) { this.invulnerable = false; this.noTarget = false; } if (k >= 1) { this.skin.dissolve = 0; if (this.enc || this.wary > 0) { this.wary = 1; const p = this.sys.target; if (p) this.know.copy(p.pos); this.to('hunt'); if (!this.quick) this.sys.emit('enemy:alert', this); } else this.to('idle'); } }
  in_idle(h) {
    this._sense(h); if (this.seen) { this.sawFor = (this.sawFor || 0) + h; if (this.sawFor > 0.25) { this.sawFor = 0; return this.notice(true); } } else this.sawFor = 0;
    if (!(this.wanderT > 0)) { this.wanderT = 3 + this.rng() * 6; this.goal.copy(this.home); if (this.nav?.done && this.rng() < 0.7) this.nav.pick(this.rng, this.home.x, this.home.z, 1, 4.5, this.radius, this.goal); } this.wanderT -= h; const d = hypot(this.goal.x - this.pos.x, this.goal.z - this.pos.z); if (d > 0.5) { if (this.steer(this.goal.x, this.goal.z, this.T.walk * 0.75, h) > 0.5 && (this.wx || this.wz)) this.face(atan2(this.wx, this.wz), 110, h); }
  }
  in_alert(h) { this._sense(h); const p = this.sys.target; if (p) this.faceTo(this.know, this.T.turn, h); if (this.t > 0.55 + this.seed * 0.35) this.to('hunt'); }
  in_search(h) { this._sense(h); if (this.seen) return this.notice(true); const d = this.steer(this.know.x, this.know.z, this.T.walk * 1.3, h, 0.8); if (this.wx || this.wz) this.face(atan2(this.wx, this.wz), 160, h); else if (d < 1.4 || this.t > 3) this.face(this.yaw + sin(this.t * 1.3) * 0.9, 60, h); if (this.t > 9) { this.wary = 0; this.to(this.enc ? 'hunt' : 'home'); } }
  in_home(h) { this._sense(h); if (this.seen && !this.leashed) return this.notice(true); if (this.t > 2.5) this.leashed = false; this.hp = min(this.maxHp, this.hp + this.maxHp * 0.08 * h); const d = this.steer(this.home.x, this.home.z, this.T.walk * 1.4, h); if (this.wx || this.wz) this.face(atan2(this.wx, this.wz), 170, h); if (d < 0.7 || this.t > 25) { this.wary = 0; this.to('idle'); } }

  /** In the fight, not striking: hold a place on the ring and look for an opening, or close in when the token is ours. */
  in_hunt(h) {
    this._sense(h); const p = this.sys.target, T = this.T; if (!p) { if (this.t > 1.5) { this.wary = 0; this.to(this.enc ? 'hunt' : 'home'); } return; } if (this.seen) this.lostT = 0; else this.lostT += h; const k = this.know;
    if (!this.enc) { if (hypot(this.pos.x - this.home.x, this.pos.z - this.home.z) > 24) { this.leashed = true; this.sys.release(this); return this.to('home'); } if (this.lostT > 5) { this.sys.release(this); return this.to('search'); } } else if (this.lostT > 1.2) k.copy(p.pos); // sealed in with her: they know
    const dx = k.x - this.pos.x, dz = k.z - this.pos.z, dist = hypot(dx, dz); this.dist = dist; if (this.token) return this._close(h, dist, p);
    this.waitT += h; const R = T.ring[0] + (T.ring[1] - T.ring[0]) * this.ringK; if (!this.slotSet) { this.slotA = atan2(-dx, -dz); this.slotSet = true; } this.circleT -= h; if (this.circleT <= 0) { this.circleT = 2.5 + this.rng() * 4; this.circle = this.rng() < 0.3 ? 0 : this.rng() < 0.5 ? -1 : 1; }
    this.slotA = wrap(this.slotA + this.circle * h * (this.crawling ? 0 : 0.85 / R)); let tx = k.x + sin(this.slotA) * R, tz = k.z + cos(this.slotA) * R; if (this.nav?.done) { const f = this.nav.clip(k.x, k.z, tx, tz, this.radius, o2); if (f < 0.98) { if (f < 0.55) { this.circle = this.circle || 1; this.slotA = wrap(this.slotA + this.circle * h * 1.2); } tx = o2.x + (k.x - o2.x) * 0.08; tz = o2.z + (k.z - o2.z) * 0.08; } }
    const gx = tx - this.pos.x, gz = tz - this.pos.z, gd = hypot(gx, gz), far = gd > 2.4 || dist > R + 2.5; this.threat = gd < 0.55 && this.circle === 0; if (gd > 0.3) this.steer(tx, tz, far && !this.crawling ? T.run * (0.82 + 0.18 * this.seed) : this._walk() * (dist < R - 1 ? 1.25 : 1), h, 0.12);
    if (far && dist > 6 && (this.wx || this.wz)) this.face(atan2(this.wx, this.wz), T.turn, h); else this.faceTo(k, T.turn * 0.75, h);
  }
  _walk() { return this.crawling ? 0.75 : this.T.walk; }
  _close(h, dist, p) {
    const T = this.T, a = this.pick ? T.attacks[this.pick] : null; this.deadline -= h; if (!a || this.deadline <= 0) { this.sys.release(this); return; } const yawTo = atan2(p.pos.x - this.pos.x, p.pos.z - this.pos.z), off = abs(wrap(yawTo - this.yaw)), dy = abs(p.pos.y - this.pos.y), reach = a.max - (a.lunge > 2 ? 0 : 0.15);
    if (dist <= reach && dist >= a.min * 0.85 && off < 0.55 && dy < 1.3 && (this.seen || dist < 1.6) && (a.lunge < 2 || !this.nav?.done || this.nav.line(this.pos.x, this.pos.z, p.pos.x, p.pos.z, this.radius)) && this.sys.mayStrike(this, a)) return this.strike(this.pick);
    if (dist < a.min) { if (this.sys.rethink(this, dist)) return; } if (dist > max(1.1, T.keep)) this.steer(p.pos.x, p.pos.z, this.crawling ? 0.75 : dist > reach + 0.6 ? T.run : T.walk * 1.5, h, max(0.9, T.keep * 0.9)); if (dist > 5 && (this.wx || this.wz) && off > 1.2) this.face(atan2(this.wx, this.wz), T.turn, h); else this.face(yawTo, T.turn, h); 
  }

  // ---------------------------------------------------------------- attacking
  strike(id, link = 0) {
    const a = this.T.attacks[id], tier = this.sys.tier; this.atk = a; this.pick = id; this.u = 0; this.once.clear(); this.fired = false; this.unseen = !this.sys.onScreen(this); this.wind = link || telegraphTime(tier, a, this.unseen); this.pace = 1; this.to('attack'); this.motion.attack(a.clip, link ? 0.08 : 0.12); this.telegraphs++; this.sys.emit('enemy:telegraph', this, { kind: id, time: this.wind, offscreen: this.unseen, unblockable: !!a.unblockable, ranged: !!a.ranged });
  }
  in_attack(h) {
    const a = this.atk, p = this.sys.target, u0 = this.u, tier = this.sys.tier; let u = u0; u += h / (u < 1 ? this.wind : u < 2 ? a.live : a.rest * tier.recover); if (u0 < 1 && u >= 1) { u = 1; this.sys.emit('enemy:swing', this, { kind: this.pick }); } if (u0 < 2 && u0 >= 1 && u > 2) u = 2; this.u = u; this.motion.clock(u); this.superArmour = !!a.armour && u >= a.armour[0] && u <= a.armour[1] && !(this.softT > 0);
    if (p && u < a.track) this.faceTo(p.pos, a.turn * (0.4 + 0.6 * (1 - u)), h);
    if (a.charge) { this._charge(h, a, p); if (this.state !== 'attack') return; } else if (a.lunge) { // the step into the blow: starts a breath before it lands, stops short of her and of any edge
      const from = 0.93, to = a.lunge > 2 ? 1.95 : 1.7; if (u > from && u < to) { const T0 = (1 - from) * this.wind + (to - 1) * a.live, sx = sin(this.yaw), cz = cos(this.yaw), d = p ? hypot(p.pos.x - this.pos.x, p.pos.z - this.pos.z) : 9, stop = this.radius + (p?.radius || 0.32) + 0.3; let v = d < stop ? 0 : a.lunge / T0; if (this._edge(sx * v, cz * v)) v = 0; this.wx = sx * v; this.wz = cz * v; }
    }
    if (u >= 1 && !this.fired && (a.ranged || a.shape?.type === 'sphere')) { this.fired = true; this._release(a); } if (u >= 1 && u <= 2 && a.shape) this._hit(a);
    if (u >= 2.2 && a.link && !this.linked && p) { this.linked = true; const d = hypot(p.pos.x - this.pos.x, p.pos.z - this.pos.z); if (this.rng() < tier.combo && d < 3.2 && !(this.softT > 0)) { this.cool[this.pick] = a.cool; return this.strike(a.link.id, max(0.45, a.link.wind * (0.8 + tier.telegraph * 0.35))); } }
    if (u >= 3) { this.cool[this.pick] = a.cool; this.done(); }
  }
  /** Leave the attack, whatever ended it. */
  done(next = 'hunt') { this.atk = null; this.superArmour = false; this.linked = false; this.pick = null; this.charging = false; this.sys.release(this); this.rested = 0.5 + this.rng() * 0.6; if (next) this.to(next); }
  _fill(a, dx, dz) { const b = this.blow; b.dmg = a.dmg * this.dmgK; b.type = a.kind; b.poise = a.poise; b.dir.set(dx, 0, dz); b.kind = this.pick; b.heavy = a.poise >= 45; b.unblockable = !!a.unblockable; b.ranged = false; b.push = undefined; return b; }
  _hit(a) {
    const s = a.shape, sx = sin(this.yaw), cz = cos(this.yaw), k = this.scale, b = this._fill(a, sx, cz); if (s.type === 'arc') { const q = this.arc; q.dir.set(sx, 0, cz); q.r = s.reach * k; q.angle = s.arc * D; q.y0 = s.y0; q.y1 = s.y1 * k; b.shape = q; } else { const q = this.ball; q.pos.set(this.pos.x + sx * s.reach * k, this.pos.y + 0.5, this.pos.z + cz * s.reach * k); q.r = s.r * k; b.shape = q; }
    const r = this.sys.hit(b); if (r?.count) this.landed = true;
  }
  _release(a) { // the moment itself
    const s = a.shape, k = this.scale; if (a.shock) { v0.set(this.pos.x + sin(this.yaw) * s.reach * k, this.pos.y, this.pos.z + cos(this.yaw) * s.reach * k); this.sys.shock(this, v0, a.shock); } if (a.glob) this._spit(a);
  }
  _charge() {} _spit() {} in_burrow() { this.to('hunt'); }

  // ---------------------------------------------------------------- being struck
  /** From combat.js. hit: {dmg,type,poise,dir,point,crit,reaction,stagger,from,push,lift,heavy,tick}. */
  takeHit(hit) {
    const r = this.res, T = this.T; r.killed = r.blocked = r.parried = false; if (!this.alive) { r.ignored = true; return r; } r.ignored = false; this.hp = max(0, this.hp - (hit.dmg || 0)); this.wary = 1; this.lostT = 0; const p = this.sys.target; if (p) this.know.copy(p.pos); if (hit.dir) this.hitDir.copy(hit.dir);
    if (hit.type === 'water') this.softT = 6; if (!hit.tick) { const s = this.skin; if (s) { s.dry = 1; if (hit.type === 'fire') s.flash = 0.5; if (hit.crit) s.flash = max(s.flash, 0.6); } const k = min(1.6, 0.35 + (hit.poise || 0) / 34) / Math.sqrt(this.weight), sy = sin(this.yaw), cy = cos(this.yaw), dx = this.hitDir.x, dz = this.hitDir.z; this.motion?.flinch(dx * cy - dz * sy, dx * sy + dz * cy, k); if (hit.push) { this.vel.x += dx * hit.push; this.vel.z += dz * hit.push; this.pushed = max(this.pushed, 0.16); } }
    if (this.hp <= 0) { r.killed = true; this.die(hit); return r; } const R = hit.reaction || ((hit.poise || 0) >= 8 ? 'flinch' : 'none');
    if (this.state === 'rise' || this.state === 'reform' || this.under) return r; if (this.state === 'idle' || this.state === 'search' || this.state === 'home') this.sys.rouse(this);
    if (R === 'launch') { this.vel.y = hit.lift || 6; this.onGround = false; this.pushed = 0.5; this._interrupt(); this._fall(); } else if (R === 'knockdown') { this._interrupt(); this._fall(); } else if (R === 'stagger') { if (this.state !== 'stagger') this._interrupt(); this._staggered(hit.stagger || T.staggerTime); }
    else if (R === 'flinch') { if (T.crawl && !this.crawling && !this.elite && this.hp < this.maxHp * 0.34 && (hit.type === 'blunt' || hit.heavy) && this.rng() < T.crawl) this._cripple(); else if (this.weight <= 1.5 && this.state !== 'stagger' && this.state !== 'down' && this.state !== 'getup' && this.flinches < 3.2 && !(this.state === 'attack' && this.u > 0.82 && this.u < 2)) { this.flinches += 1; this._interrupt(); this.to('hurt'); this.hurtFor = 0.3 + min(0.25, (hit.poise || 0) * 0.008); this.crawling ? this.motion.loop('Husk_Crawl') : this.T.rig === 'serpent' ? this.motion.shot('Hurt', this.hurtFor * 1.5, 0.05) : this.motion.has('Husk_Hurt') ? this.motion.shot('Husk_Hurt', this.hurtFor * 1.35, 0.05) : this.motion.loop('Husk_Stagger', 0.07); } }
    return r;
  }
  _interrupt() { if (this.state === 'attack' || this.token) { if (this.pick) this.cool[this.pick] = max(this.cool[this.pick], 0.8); this.done(null); } }
  /** Open for a while. Blows that land meanwhile may prolong it a little, never for ever; afterwards it stands firmer for a few seconds, so nobody is shoved to death. */
  _staggered(sec) { if (this.state === 'stagger') { this.openFor = max(this.openFor, min(this.t + sec * 0.6, this.openMax)); return; } this.to('stagger'); this.openFor = sec; this.openMax = max(sec, this.T.staggerTime) * 1.35; this.motion.loop(this.crawling ? 'Husk_Crawl' : this.N.Stagger, 0.14); this.sys.fx('clay_chips', this.pos, this.hitDir, 1, this.height * 0.6); this.sys.emit('enemy:stagger', this, { time: sec }); }
  _fall() { if (this.crawling) return this._staggered(1); this.to('down'); this.motion.shot(this.N.Down, 0.45, 0.08); }
  /** The legs go first. It keeps coming. */
  _cripple() { this._interrupt(); this.crawling = true; this.height = 0.75 * this.scale; this.executable = false; this.vis.legs(false); this.to('hurt'); this.hurtFor = 0.9; this.motion.loop('Husk_Crawl', 0.3); this.sys.fx('husk_death', this.pos, null, 0.6, 0.3); this.sys.emit('enemy:cripple', this); }
  /** combat.js: the blow was turned aside. */
  onParried(back) { const opened = back.reaction === 'stagger'; this.motion.flinch(0, -1, 1.3); if (opened) { this._interrupt(); this._staggered(back.stagger || this.T.staggerTime); } else if (this.state === 'attack') { this.u = max(this.u, 2); this.linked = true; } this.pushed = 0.2; this.vel.x -= sin(this.yaw) * (back.push || 0); this.vel.z -= cos(this.yaw) * (back.push || 0); }
  /** combat.js: hold still for the finisher. */
  hold(sec) { if (this.state === 'rise' || this.state === 'reform' || this.under) return; /* not out of the ground yet: breaking this off left it beyond harm for the rest of the fight */ if (this.state !== 'stagger') { this._interrupt(); this._staggered(sec); } else this.openFor = max(this.openFor, this.t + sec); this.held = sec; }
  impulse(v) { if (this.state === 'rise' || this.state === 'reform' || this.under) return; this.vel.add(v0.copy(v).multiplyScalar(1 / Math.max(1, this.weight * 0.8))); this.pushed = 0.3; if (v.y > 2 && this.weight <= 1.5) { this.onGround = false; this._interrupt(); this._fall(); } }
  /** vajra.js: the weapon stands in the body. It drags at every step until it is called back. */
  vajraStuck(on) { this.pinned = on; if (on && this.weight <= 1.5 && this.alive && this.state === 'attack' && this.u < 0.9) { this._interrupt(); this.to('hurt'); this.hurtFor = 0.45; } }
  onStatus(name, on) { if (name === 'wet' && on) this.softT = max(this.softT, 6); }
  in_hurt() { if (this.t >= this.hurtFor) this.to('hunt'); }
  in_stagger() { if (this.t >= this.openFor) { this.to('hunt'); this.rested = 0.4; this.brace = 4; this.maxPoise = this.basePoise * 3; this.poise = this.maxPoise; this.sys.G.combat?.setStatus?.(this, 'stagger', 0); } }
  in_stunned() { if (this.t >= this.openFor) { this.executable = this.weight <= 1.5; this.to('hunt'); this.rested = 0.5; } }
  in_down() { if (this.onGround && this.t > 0.3) { this.lay = (this.lay || 0) + this.sys.h; if (this.lay > this.T.downTime) { this.lay = 0; this.to('getup'); this.motion.shot(this.N.GetUp, 0.85, 0.15); } } if (this.t > 5) { this.lay = 0; this.to('getup'); } }
  in_getup() { if (this.t > 0.85) this.to('hunt'); }

  // ---------------------------------------------------------------- the end, and what is left
  die(hit) {
    this.alive = false; this.sys.release(this); this.atk = null; this.superArmour = false; this.noTarget = true; const heavy = hit && (hit.heavy || hit.reaction === 'launch' || hit.reaction === 'execute') && this.weight <= 1.5; this.to('dying'); this.hard = heavy; const N = this.N, m = this.motion; if (this.crawling) m.shot('Husk_Crawl', 1, 0.2); else m.shot(m.has(N.Death) || !heavy || this.T.rig === 'serpent' ? N.Death : N.Death_Fall, this.T.dieTime * (heavy ? 0.8 : 1) + 0.4, 0.1);
    this.sys.emit('enemy:death', this, { pos: this.pos }); this.sys.fallen(this, hit);
  }
  in_dying() { const k = this.t / (this.T.dieTime * (this.hard ? 0.65 : 1)), s = this.skin; s.flash = smooth(k * 1.4); s.flare = 0; if (k >= 1) { this.to('crumble'); this.sys.crumbled(this); } }
  /** Called through tick while crumbling: the light leaves upwards, then the clay lets go from the hands and feet inwards. */
  _crumble() { const s = this.skin, T = this.T, k = this.t / T.crumble; s.flash = max(0, 1 - k * 2.6); s.ember = max(0, (this.elite ? ELITE.ember : 1) * (1 - k * 3)); s.dissolve = k < 0.06 ? 0 : min(1, (k - 0.06) / 0.94) ** 1.25; if (this.T.rig !== 'serpent') this.sink = k * 0.12; if (k >= 1) { this.to('gone'); this.root.visible = false; } }
  _reform() { this._interrupt(); this.to('reform'); this.sys.stats.reformed++; this.sys.fx('husk_death', this.pos, null, 0.8); }
  in_reform() { const k = this.t / 0.55; this.skin.dissolve = min(1, k); this.skin.ember = max(0, 1 - k); this.vel.set(0, min(0, this.vel.y), 0); if (k < 1) return; const p = this.sys.target, n = this.nav, R = this.T.ring; let ok = false; if (n?.done) ok = (p && n.pick(this.rng, p.pos.x, p.pos.z, R[0], R[1] + 2, this.radius, o2)) || n.near(this.home.x, this.home.z, this.radius, o2) || n.near(this.home.x, this.home.z, 0.3, o2); if (ok) this.pos.set(o2.x, o2.y, o2.z); else this.pos.copy(this.home); this.vel.set(0, 0, 0); this._last.copy(this.pos); this.onGround = true; this.stepOffset = 0; this.stuckT = 0; this.offT2 = 0; this.slotSet = false; if (this.motion.laid !== undefined) this.motion.laid = false; this._rise(true); }
}

export class Husk extends Enemy { constructor(s) { super(s, 'husk'); } }
export class Brute extends Enemy {
  constructor(s) { super(s, 'brute'); }
  /** Head down and straight on. Whatever stone it meets, it meets at full speed. */
  _charge(h, a, p) {
    const c = a.charge, u = this.u; if (u < 1) { this.vx0 = 0; return; } if (u >= 2) return; if (!this.charging) { this.charging = true; this.ran = 0; this.passed = 0; } const sp = c.speed * smooth((u - 1) * 7 + 0.25); let dx = sin(this.yaw), dz = cos(this.yaw); if (p) { const tx = p.pos.x - this.pos.x, tz = p.pos.z - this.pos.z; if (tx * dx + tz * dz > 0) { if (!this.passed) this.faceTo(p.pos, c.steer, h); } else this.passed = this.passed || this.ran; }
    dx = sin(this.yaw); dz = cos(this.yaw); this.ran += sp * h; this.wx = dx * sp; this.wz = dz * sp; const n = this.nav; let halt = this.passed && this.ran - this.passed > c.past;
    if (this.hitWall && u > 1.12 && -(this.wallNormal.x * dx + this.wallNormal.z * dz) > 0.55) return this._crash(c, dx, dz); if (n?.done) { const X = this.pos.x + dx * 1.5, Z = this.pos.z + dz * 1.5, i = n.idx(X, Z), g = this.G.physics?.ground(X, Z, this.pos.y + 0.4, gr); if ((!g || this.pos.y - g.y > 0.9) && (i < 0 || n.S[i] !== 1)) halt = true; }
    if (halt) { this.u = 2; this.wx *= 0.4; this.wz *= 0.4; }
  }
  _crash(c, dx, dz) { v0.set(this.pos.x + dx * this.radius, this.pos.y + 1.1, this.pos.z + dz * this.radius); v1.copy(this.wallNormal); this.cool.charge = this.T.attacks.charge.cool; this.done(null); this.to('stunned'); this.openFor = c.stun; this.vel.set(-dx * 2.4, 0, -dz * 2.4); this.pushed = 0.25; this.motion.flinch(0, -1, 1.6); this.motion.loop('Brute_Stagger', 0.12); this.sys.crash(this, v0, v1); const C = this.G.combat; if (C?.hit) C.hit(this, { source: null, team: 'player', dmg: c.hurt, type: 'blunt', poise: 0, crit: false, kind: 'crash', noGain: true, noFx: true, dir: v1, point: v0, stop: 0.03, shake: 0 }); else this.takeHit({ dmg: c.hurt, dir: v1 }); if (this.alive) { C?.setStatus?.(this, 'open', c.stun); C?.setStatus?.(this, 'stagger', c.stun); this.sys.emit('enemy:stagger', this, { time: c.stun }); } }
}
export class Spitter extends Enemy {
  constructor(s) { super(s, 'spitter'); }
  _spit(a) { const p = this.sys.target; this.motion.pose?.(0.02); this.motion.hand(v0); if (hypot(v0.x - this.pos.x, v0.z - this.pos.z) > 2.5 || !(v0.y > this.pos.y)) v0.set(this.pos.x + sin(this.yaw) * 0.8, this.pos.y + 1, this.pos.z + cos(this.yaw) * 0.8); this.sys.spit(this, v0, p, a); }
  /** Too close, or no line: dive and come up elsewhere on the ring. */
  in_hunt(h) { this.cool.burrow = max(0, (this.cool.burrow ?? 2) - h); const near = this.dist !== undefined && this.dist < 4.2 && !this.token, blind = this.lostT > 2.5 || this.blockedWay; if ((near || blind) && this.cool.burrow <= 0 && this.nav?.done && this.sys.target && this.t > 0.6) return this.dive(); super.in_hunt(h); }
  dive() { this.sys.release(this); this.cool.burrow = 7; this.to('burrow'); this.under = false; this.noTarget = true; this.motion.shot('Burrow', 0.75, 0.12); this.sys.fx('husk_rise', this.pos, null, 0.9); this.sys.emit('enemy:burrow', this, { on: true }); }
  in_burrow(h) {
    const p = this.sys.target, s = this.skin; if (!this.under) { const k = this.t / 0.75; this.sink = smooth((k - 0.35) / 0.65) * 1.1; s.dissolve = clamp((k - 0.45) / 0.55, 0, 1); if (k >= 1) { this.under = true; this.invulnerable = 'silent'; this.root.visible = false; this.G.combat?.lockTarget === this && this.G.combat.lock(null); let best = -9, ok = false; const n = this.nav; for (let i = 0; i < 8; i++) if (p && n.pick(this.rng, p.pos.x, p.pos.z, this.T.ring[0], this.T.ring[1], this.radius, o2)) { eye.set(o2.x, o2.y + 1.2, o2.z); tgt.copy(p.pos); tgt.y += 1.2; let v = this.G.physics.blocked(eye, tgt) ? -1 : 1; v += this.sys.inView(eye) ? 0.6 : 0; v += min(1, hypot(o2.x - this.pos.x, o2.z - this.pos.z) / 10) * 0.5; if (v > best) { best = v; this.goal.set(o2.x, o2.y, o2.z); ok = true; } } if (!ok) this.goal.copy(this.pos); this.digT = clamp(hypot(this.goal.x - this.pos.x, this.goal.z - this.pos.z) / 9, 0.7, 1.8); this.digAt = 0; v1.copy(this.pos); this.fromX = this.pos.x; this.fromZ = this.pos.z; this.t = 0; } return; }
    const k = min(1, this.t / this.digT); this.pos.x = this.fromX + (this.goal.x - this.fromX) * k; this.pos.z = this.fromZ + (this.goal.z - this.fromZ) * k; const y = this.nav.height(this.pos.x, this.pos.z); if (y === y) this.pos.y = y; this.digAt -= h; if (this.digAt <= 0) { this.digAt = 0.12; this.sys.fx('dust_slide', this.pos, null, 0.8); } // a line of dust gives it away
    if (k >= 1) { this.pos.copy(this.goal); this._last.copy(this.pos); this.vel.set(0, 0, 0); this.onGround = true; this.stepOffset = 0; this.under = false; this.sink = 0; if (p) this.yaw = atan2(p.pos.x - this.pos.x, p.pos.z - this.pos.z); this.motion.laid = false; this.slotSet = false; this.sys.emit('enemy:burrow', this, { on: false }); this._rise(true); }
  }
}
export const CLASS = { husk: Husk, brute: Brute, spitter: Spitter };
