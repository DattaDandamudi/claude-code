// G.combat: who can be hit, what a hit does, and the feel of the player's attacks. All timing is game time (fixedUpdate).
//
// TARGETS
//   register(d) -> d      d = {id, team:'player'|'asura'|'prop', pos: Vector3 (feet), radius, height, hp, maxHp, alive, poise, takeHit(hit) -> {killed, blocked, parried}}
//       optional: yaw (front +Z)  root|object (Object3D)  vel  weight or mass (1 husk, 5 brute, 10 boss: >1.5 is never launched, >2.5 never knocked down)  invulnerable
//                 armour (points: soaks 60 % and all flinching until broken, blunt and heavy break it twice as fast)  superArmour (bool: hurt but never flinches)
//                 resist {fire:0.5, ...} damage multipliers  executable (false: no finisher)  noCrit  noTarget (not lockable, no aim assist)  impulse(v3)  onParried(hit)  onStatus(name, on)
//                 hurtboxes [{a,b,r,id,mult,crit}] or () => that, world space, for bodies one capsule cannot describe (coils, weak points). hit.part is the box id.
//                 vajra 'stick'|'through'|'bounce' how the thrown weapon behaves on it (see vajra.js)
//       Without takeHit, combat keeps hp itself. `poise` is the live value, `maxPoise` is taken from it at registration.
//   unregister(d|id)   get(id)   list
// HITS
//   strike({source, team, shape, dmg, type, poise, dir, once, ...}) -> {count, hits:[{target, dmg, killed, blocked, parried, evaded, crit, reaction}]}
//       shape  {type:'sphere', pos, r}   {type:'capsule', a, b, r}   {type:'blade', a, b, pa, pb, r, pivot} (swept from pa-pb to a-b about pivot)
//              {type:'arc', pos, dir, r, angle, y0=-.4, y1=2.3, inner}   {type:'cone', pos, dir, r, angle}   {type:'ring', pos, r0, r1, h=1}      angles are full width, radians
//       once   a Set shared by the calls of one swing (nobody is hit twice), or any string/number/object used as a key that is forgotten 1.5 s after its last use
//       more   apply {wet:s, burn:s}  push m/s  lift m/s  launch|knockdown|heavy|unblockable|through (ignore walls) bool  crit true|false  stop (hit-stop seconds)  kind (name)  tejas  props false
//   swing(o) -> {hits, strike(shape), blade(a,b,pivot), reset()}     the same with a hit set and the last blade position remembered
//   wave({pos, r0, r1, speed, h, ...strike fields, onStep(r)}) -> handle     a ring running over the ground, hits each target once as it passes. Bosses may use it.
//   projectile({pos, vel, r, team, source, dmg, type, gravity, life, onHit(result|surfaceHit), onMove(p), ...}) -> p       swept; a parry or Vayavya turns it round
//   The hit your takeHit(hit) gets: {source, team, dmg, type, poise, dir, point, crit, kind, part, heavy, tick, parry, lethal, blocked,
//       reaction 'none'|'flinch'|'stagger'|'launch'|'knockdown'|'execute'|'death', stagger (s), from 'front'|'back'|'left'|'right' (side it came from), push, lift (m/s)}
//   status(d) -> {wet, burn, shock, stagger, open, armour} seconds left     setStatus(d, name, sec)     staggered(d)
// TARGETING
//   pickTarget({pos, dir, maxDist=12, cone=1.2 (half angle), team='asura', los=true, sticky}) -> d|null      ray(origin, dir, max, {team, r, skip}) -> {target, distance, part}|null
//   lock(d|null)   cycle(±1)   lockTarget     after(sec, fn) -> cancel()
// PLAYER   attack {id, t, ...}|null   cancelAttack()   MOVES and TUNE below are the tuning tables. Times are the clip's clock (anim_events.json); a clip is sped up or slowed so that
//          its edge goes live when the table says. Guard, parry test, dodge and player damage scaling live in player.js; what a parry does to the enemy, guard balance and anti-mash live here.
// Emits: combat:hit  combat:stagger {target,time}  combat:armour {target,broken}  combat:status {target,name,on}  combat:evade {source,target}  combat:lock {target}  combat:execute {target,dur}
//        combat:charge {k,full}  combat:parried {source,target,opens}  combat:counter {on}  player:attack {name,stage,target,heavy}  shake  flash
// ?arena=1 builds a flat arena with six targets, a wall, a post, a bell and a lamp rope.   ?hitbox=1 draws what is being struck.
import * as THREE from 'three';
import { edge } from './outline.js';

const deg = Math.PI / 180;
/** Everything one would want to tune. Seconds, metres, m/s; player prana is 100, a husk has about 60 hp and 30 poise. */
export const TUNE = {
  buffer: 200, // ms an attack press waits for its moment
  chainGrace: 0.42, // s after a move ends in which the next press still continues the chain
  assist: { reach: 3.4, coneFree: 75 * deg, coneStick: 48 * deg, lunge: 1.2, stand: 0.62, height: 1.4 }, // whom a swing leans towards, and at most 1.2 m of step-in to get there
  hitstop: { base: 0.018, perPoise: 0.0011, crit: 0.03, kill: 0.035, max: 0.13, hurt: 0.05, parry: 0.085 },
  shake: { perPoise: 0.0045, max: 0.55, freq: 21, dur: 0.22 },
  crit: { back: 1.5, open: 2, backCos: -0.35 }, // from behind; on an enemy opened by a parry
  parry: { mash: 0.5, mashTime: 0.55, slow: 0.3, slowTime: 0.35, open: 1.9, tejas: 16, ojas: 7, bossPoise: 45, counter: 0.9 }, // the 0.16 s window itself is player.js TUNE.parry. Raising the guard again within mashTime leaves only this part of it: no fishing
  guard: { break: 90, max: 70, regen: 24, delay: 1.0 }, // guard has its own balance: poise damage spends it, and when it is empty the next blow goes through
  poise: { regen: 14, delay: 2.4, stagger: 1.7, flinch: 8, launchWeight: 1.5, downWeight: 2.5 },
  armour: { soak: 0.4, heavy: 2 },
  wet: { time: 9, lightning: 1.5, conduct: 5, share: 0.55, fire: 0.55 }, burn: { time: 4, dps: 5, every: 0.5 },
  execute: { reach: 1.9, stand: 1.2, hit: 0.34, dur: 0.95, slow: 0.3, slowTime: 0.4, heal: 6, tejas: 14 },
  charge: { min: 0.1, full: 0.72, hold: 2.6 },
  lock: { dist: 24, drop: 30, lost: 2.2, flick: 0.34, rest: 0.32 },
  difficulty: { katha: 1.3, kshatriya: 1, tapas: 0.92 }, // damage dealt by the player. Enemies scale their own hp, the player scales what she takes
  dodge: { tejas: 6, counter: 0.7, slow: 0.4, slowTime: 0.14 }, // a dodge that lets a blow pass through her earns a little, and the next strike is a counter
};
/** hit: when the edge is live. cancel: from here a dodge, guard or the next move may cut in. chain: when a press counts for `next`. Clip timings in anim_events.json win over these.
 *  reach is from the player's axis to the furthest skin that can be hit; the blade sweep is what normally connects, the arc at the middle of the window makes sure of what it aimed at. */
export const MOVES = {
  L1: { clip: 'Atk_L1', dur: 0.62, hit: [0.15, 0.28], cancel: 0.36, next: 'L2', dmg: 12, poise: 13, type: 'slash', reach: 2.2, arc: 130, push: 1.6, move: 0.25, tejas: 4, stage: 1 },
  L2: { clip: 'Atk_L2', dur: 0.64, hit: [0.15, 0.29], cancel: 0.38, next: 'L3', dmg: 14, poise: 15, type: 'slash', reach: 2.25, arc: 150, push: 1.8, move: 0.25, tejas: 4, stage: 2 },
  L3: { clip: 'Atk_L3', dur: 0.86, hit: [0.24, 0.4], cancel: 0.56, next: 'L1', dmg: 24, poise: 32, type: 'blunt', reach: 2.35, arc: 120, push: 4.5, move: 0.15, tejas: 7, stage: 3, heavy: true, ring: true },
  H1: { clip: 'Atk_H1_Release', dur: 0.95, hit: [0.16, 0.32], cancel: 0.62, next: 'L2', dmg: 32, poise: 42, type: 'blunt', reach: 2.4, arc: 150, push: 5, move: 0.1, tejas: 8, stage: 1, heavy: true },
  sprint: { clip: 'Atk_Sprint', dur: 0.8, hit: [0.18, 0.36], cancel: 0.5, next: 'L2', dmg: 22, poise: 34, type: 'slash', reach: 2.5, arc: 110, push: 5.5, move: 0.8, tejas: 6, stage: 1, heavy: true },
  air: { clip: 'Atk_Air', dur: 0.6, hit: [0.12, 0.34], cancel: 0.4, next: 'air', dmg: 15, poise: 20, type: 'slash', reach: 2.2, arc: 170, push: 2.5, move: 0.7, tejas: 5, stage: 1, air: true },
  plunge: { clip: 'Atk_Air', dur: 1.4, hit: [0.1, 1.3], cancel: 1.3, dmg: 26, poise: 45, type: 'blunt', reach: 1.6, arc: 360, push: 5, move: 0.2, tejas: 8, stage: 1, air: true, heavy: true, plunge: true },
  counter: { clip: 'Atk_L3', dur: 0.8, hit: [0.2, 0.38], cancel: 0.5, next: 'L1', dmg: 30, poise: 40, type: 'pierce', reach: 2.6, arc: 110, push: 5, move: 0.1, tejas: 8, stage: 1, heavy: true },
  shove1: { clip: 'Punch_Jab', alt: 'Atk_L1', dur: 0.5, hit: [0.12, 0.24], cancel: 0.28, next: 'shove2', dmg: 4, poise: 9, type: 'blunt', reach: 1.65, arc: 100, push: 2.4, move: 0.3, tejas: 2, stage: 1, bare: true },
  shove2: { clip: 'Punch_Cross', alt: 'Atk_L2', dur: 0.6, hit: [0.14, 0.28], cancel: 0.34, next: 'shove1', dmg: 6, poise: 22, type: 'blunt', reach: 1.7, arc: 100, push: 5.5, move: 0.2, tejas: 2, stage: 2, bare: true },
};
const CHARGE = { clip: 'Atk_H1_Charge', move: 0.35, dmg: 34, poise: 60 }; // a full charge adds this much on top of H1 and launches
const RING = { r1: 5.2, speed: 13, dmg: 10, poise: 22 }; // the shock that runs from L3 once the weapon is reforged

// ------------------------------------------------------------------------------------------------------------------------------------------ geometry, no allocation
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v), wrap = (a) => a - Math.PI * 2 * Math.round(a / (Math.PI * 2));
const Q = new Float64Array(8); // closest points of the last segSeg: 0..2 on the first, 3..5 on the second, 6 parameter on the first, 7 on the second
/** Squared distance between two segments. */
export function segSeg(px, py, pz, qx, qy, qz, rx, ry, rz, sx, sy, sz) {
  const ux = qx - px, uy = qy - py, uz = qz - pz, vx = sx - rx, vy = sy - ry, vz = sz - rz, wx = px - rx, wy = py - ry, wz = pz - rz;
  const a = ux * ux + uy * uy + uz * uz, e = vx * vx + vy * vy + vz * vz, f = vx * wx + vy * wy + vz * wz; let s = 0, t = 0;
  if (a <= 1e-12 && e <= 1e-12) { s = t = 0; } else if (a <= 1e-12) t = clamp(f / e, 0, 1); else {
    const c = ux * wx + uy * wy + uz * wz; if (e <= 1e-12) s = clamp(-c / a, 0, 1); else {
      const b = ux * vx + uy * vy + uz * vz, d = a * e - b * b; s = d > 1e-12 ? clamp((b * f - c * e) / d, 0, 1) : 0; t = (b * s + f) / e;
      if (t < 0) { t = 0; s = clamp(-c / a, 0, 1); } else if (t > 1) { t = 1; s = clamp((b - c) / a, 0, 1); }
    }
  }
  Q[0] = px + ux * s; Q[1] = py + uy * s; Q[2] = pz + uz * s; Q[3] = rx + vx * t; Q[4] = ry + vy * t; Q[5] = rz + vz * t; Q[6] = s; Q[7] = t;
  return (Q[0] - Q[3]) ** 2 + (Q[1] - Q[4]) ** 2 + (Q[2] - Q[5]) ** 2;
}
/** Ray (unit direction) against a capsule. Distance to the first contact, 0 when it starts inside, -1 for a miss. */
export function rayCapsule(ox, oy, oz, dx, dy, dz, max, ax, ay, az, bx, by, bz, r) {
  if (segSeg(ox, oy, oz, ox, oy, oz, ax, ay, az, bx, by, bz) <= r * r) return 0;
  const bax = bx - ax, bay = by - ay, baz = bz - az, oax = ox - ax, oay = oy - ay, oaz = oz - az, baba = bax * bax + bay * bay + baz * baz, bard = bax * dx + bay * dy + baz * dz, baoa = bax * oax + bay * oay + baz * oaz, rdoa = dx * oax + dy * oay + dz * oaz, oaoa = oax * oax + oay * oay + oaz * oaz; let best = Infinity;
  if (baba > 1e-12) { const a = baba - bard * bard, b = baba * rdoa - baoa * bard, c = baba * oaoa - baoa * baoa - r * r * baba, h = b * b - a * c; if (a > 1e-12 && h >= 0) { const t = (-b - Math.sqrt(h)) / a, y = baoa + t * bard; if (t >= 0 && y > 0 && y < baba) best = t; } }
  for (let k = 0; k < 2; k++) { const cx = k ? ox - bx : oax, cy = k ? oy - by : oay, cz = k ? oz - bz : oaz, b = dx * cx + dy * cy + dz * cz, c = cx * cx + cy * cy + cz * cz - r * r, h = b * b - c; if (h > 0) { const t = -b - Math.sqrt(h); if (t >= 0 && t < best) best = t; } }
  return best <= max ? best : -1;
}
const MAXBOX = 64, HV = new Float64Array(MAXBOX * 7), HM = new Array(MAXBOX).fill(null); // hurt volumes of the target being tested: a xyz, b xyz, radius
function loadHurt(d) {
  const L = typeof d.hurtboxes === 'function' ? d.hurtboxes() : d.hurtboxes;
  if (L?.length) { const n = Math.min(L.length, MAXBOX); for (let i = 0; i < n; i++) { const q = L[i], o = i * 7, b = q.b || q.a || q.pos, a = q.a || q.pos; HV[o] = a.x; HV[o + 1] = a.y; HV[o + 2] = a.z; HV[o + 3] = b.x; HV[o + 4] = b.y; HV[o + 5] = b.z; HV[o + 6] = q.r ?? 0.4; HM[i] = q; } return n; }
  const p = d.pos, r = d.radius || 0.4, h = Math.max(d.height || 1.7, r * 2); HV[0] = HV[3] = p.x; HV[2] = HV[5] = p.z; HV[1] = p.y + r; HV[4] = p.y + h - r; HV[6] = r; HM[0] = null; return 1;
}
/** Images of the gods and of the rishi: nothing lodges in them, nothing chips them. Names of the pieces, as the collision world has them. */
export const HOLY = /(indra_relief|dvarapala_relief|tvashtr_face|rishi_seated)/;
const AWAKE = new Set(['alert', 'hunt', 'attack', 'hurt', 'stagger', 'stunned', 'down', 'getup', 'burrow']); // an enemy in one of these knows that she is there
const MATTER = { bronze: 'hit_metal', metal: 'hit_metal', iron: 'hit_metal', stone: 'hit_stone', rock: 'hit_stone', serpent: 'hit_scale', scale: 'hit_scale', wood: 'hit_wood', cloth: 'dust', foliage: 'hit_wood', skin: 'dust' }; // what flies off: everything else is baked clay
const CP = new THREE.Vector3(); // contact point of the last successful test
/** Put the contact on the skin of hurt volume o, on the side facing x,y,z. */
function contact(o, x, y, z) {
  segSeg(x, y, z, x, y, z, HV[o], HV[o + 1], HV[o + 2], HV[o + 3], HV[o + 4], HV[o + 5]); const dx = x - Q[3], dy = y - Q[4], dz = z - Q[5], l = Math.hypot(dx, dy, dz), k = l > 1e-5 ? Math.min(1, HV[o + 6] / l) : 0; CP.set(Q[3] + dx * k, Q[4] + dy * k, Q[5] + dz * k); return true;
}
const wide = (s) => { const a = s.half !== undefined ? s.half * 2 : s.angle ?? Math.PI / 2; return (a > 6.3 ? a * deg : a) / 2; }; // someone will pass degrees
const reach = (s) => s.r ?? s.radius ?? s.length ?? s.range ?? 1;
/** Does the shape touch hurt volume i? Leaves the contact point in CP. */
function test(s, i) {
  const o = i * 7, ax = HV[o], ay = HV[o + 1], az = HV[o + 2], bx = HV[o + 3], by = HV[o + 4], bz = HV[o + 5], R = HV[o + 6], p = s.pos || s.a;
  switch (s.type) {
    case 'capsule': { const r = reach(s), a = s.a || s.pos, b = s.b || a; if (segSeg(a.x, a.y, a.z, b.x, b.y, b.z, ax, ay, az, bx, by, bz) > (r + R) ** 2) return false; return contact(o, Q[0], Q[1], Q[2]); }
    case 'blade': return testBlade(s, o, ax, ay, az, bx, by, bz, R);
    case 'arc': {
      const r = reach(s), half = wide(s), y0 = p.y + (s.y0 ?? -0.4), y1 = p.y + (s.y1 ?? 2.3); if (Math.max(ay, by) + R < y0 || Math.min(ay, by) - R > y1) return false;
      const dl = Math.hypot(s.dir.x, s.dir.z) || 1, fx = s.dir.x / dl, fz = s.dir.z / dl;
      for (let k = 0; k < 3; k++) { // vertical bodies give the same answer three times; slanted ones are probed at both ends and the nearest point
        let x, z; if (k === 0) { const vx = bx - ax, vz = bz - az, l = vx * vx + vz * vz, t = l > 1e-9 ? clamp(((p.x - ax) * vx + (p.z - az) * vz) / l, 0, 1) : 0; x = ax + vx * t; z = az + vz * t; if (l <= 1e-9) k = 2; } else if (k === 1) { x = ax; z = az; } else { x = bx; z = bz; }
        const dx = x - p.x, dz = z - p.z, d = Math.hypot(dx, dz); if (d > r + R || d + R < (s.inner || 0)) continue;
        if (d > R && half < Math.PI) { const a = Math.acos(clamp((dx * fx + dz * fz) / d, -1, 1)); if (a > half + Math.asin(Math.min(1, R / d))) continue; }
        return contact(o, p.x + fx * 0.3, clamp(p.y + 1.1, Math.min(ay, by), Math.max(ay, by)), p.z + fz * 0.3);
      }
      return false;
    }
    case 'cone': {
      const L = reach(s), half = wide(s), dl = Math.hypot(s.dir.x, s.dir.y, s.dir.z) || 1, dx = s.dir.x / dl, dy = s.dir.y / dl, dz = s.dir.z / dl, tan = Math.tan(Math.min(half, 1.5)), cos = Math.cos(Math.min(half, 1.5));
      for (let k = 0; k < 3; k++) {
        let x, y, z; if (k === 0) { segSeg(p.x, p.y, p.z, p.x + dx * L, p.y + dy * L, p.z + dz * L, ax, ay, az, bx, by, bz); x = Q[3]; y = Q[4]; z = Q[5]; } else if (k === 1) { x = ax; y = ay; z = az; } else { x = bx; y = by; z = bz; }
        const vx = x - p.x, vy = y - p.y, vz = z - p.z, d2 = vx * vx + vy * vy + vz * vz; if (d2 <= R * R) return contact(o, p.x, p.y, p.z); if (d2 > (L + R) ** 2) continue;
        const t = vx * dx + vy * dy + vz * dz; if (t < -R) continue; const off = Math.sqrt(Math.max(0, d2 - t * t)); if (off <= Math.max(0, t) * tan + (s.base ?? 0.25) + R / cos) return contact(o, p.x, p.y, p.z);
      }
      return false;
    }
    case 'ring': {
      const h = s.h ?? 1; if (Math.min(ay, by) - R > p.y + h || Math.max(ay, by) + R < p.y - h) return false; const vx = bx - ax, vz = bz - az, l = vx * vx + vz * vz, t = l > 1e-9 ? clamp(((p.x - ax) * vx + (p.z - az) * vz) / l, 0, 1) : 0, x = ax + vx * t, z = az + vz * t, d = Math.hypot(x - p.x, z - p.z);
      if (d - R > s.r1 || Math.max(d, Math.hypot(ax - p.x, az - p.z), Math.hypot(bx - p.x, bz - p.z)) + R < s.r0) return false; return contact(o, p.x, Math.min(ay, by) + 0.4, p.z);
    }
    default: { const r = reach(s); if (segSeg(p.x, p.y, p.z, p.x, p.y, p.z, ax, ay, az, bx, by, bz) > (r + R) ** 2) return false; return contact(o, p.x, p.y, p.z); }
  }
}
/** A blade that moved from pa-pb to a-b since the last look. It travels on arcs about the pivot, not on straight lines, so a wide cut at a low frame rate stays round. */
function testBlade(s, o, ax, ay, az, bx, by, bz, R) {
  const A = s.a, B = s.b, PA = s.pa || A, PB = s.pb || B, r = s.r ?? 0.2, rr = (r + R) ** 2, v = s.pivot;
  const cx = v ? v.x : 0, cz = v ? v.z : 0, polar = !!v; let ra0, ra1, aa, da, rb0, rb1, ab, db;
  if (polar) { ra0 = Math.hypot(PA.x - cx, PA.z - cz); ra1 = Math.hypot(A.x - cx, A.z - cz); aa = Math.atan2(PA.x - cx, PA.z - cz); da = wrap(Math.atan2(A.x - cx, A.z - cz) - aa); rb0 = Math.hypot(PB.x - cx, PB.z - cz); rb1 = Math.hypot(B.x - cx, B.z - cz); ab = Math.atan2(PB.x - cx, PB.z - cz); db = wrap(Math.atan2(B.x - cx, B.z - cz) - ab); }
  const travel = polar ? Math.abs(db) * Math.max(rb0, rb1) + Math.abs(B.y - PB.y) + Math.abs(rb1 - rb0) : Math.hypot(B.x - PB.x, B.y - PB.y, B.z - PB.z), n = Math.min(32, Math.max(1, Math.ceil(travel / (r + R * 0.5))));
  for (let i = 1; i <= n; i++) {
    const t = i / n; let x0, y0, z0, x1, y1, z1; y0 = PA.y + (A.y - PA.y) * t; y1 = PB.y + (B.y - PB.y) * t;
    if (polar) { const ra = ra0 + (ra1 - ra0) * t, th = aa + da * t, rb = rb0 + (rb1 - rb0) * t, ph = ab + db * t; x0 = cx + Math.sin(th) * ra; z0 = cz + Math.cos(th) * ra; x1 = cx + Math.sin(ph) * rb; z1 = cz + Math.cos(ph) * rb; } else { x0 = PA.x + (A.x - PA.x) * t; z0 = PA.z + (A.z - PA.z) * t; x1 = PB.x + (B.x - PB.x) * t; z1 = PB.z + (B.z - PB.z) * t; }
    if (segSeg(x0, y0, z0, x1, y1, z1, ax, ay, az, bx, by, bz) <= rr) return contact(o, Q[0], Q[1], Q[2]);
  }
  return false;
}
/** Centre and radius of a circle on the ground around the shape, for quick rejection. */
const BS = { x: 0, z: 0, r: 0 };
function bounds(s) {
  if (s.type === 'capsule') { const a = s.a || s.pos, b = s.b || a; BS.x = (a.x + b.x) / 2; BS.z = (a.z + b.z) / 2; BS.r = Math.hypot(a.x - b.x, a.z - b.z) / 2 + reach(s); } else if (s.type === 'blade') { const v = s.pivot || s.b, m = (p) => (p ? Math.hypot(p.x - v.x, p.z - v.z) : 0); BS.x = v.x; BS.z = v.z; BS.r = Math.max(m(s.a), m(s.b), m(s.pa), m(s.pb)) + (s.r ?? 0.2); } else { BS.x = s.pos.x; BS.z = s.pos.z; BS.r = s.type === 'ring' ? s.r1 : reach(s); } return BS;
}
/** Does a shape touch a target? For tests and for callers that only want to know. */
export function overlaps(shape, d) { const n = loadHurt(d); for (let i = 0; i < n; i++) if (test(shape, i)) return true; return false; }

const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _d = new THREE.Vector3(), _e = new THREE.Vector3(), _f = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), NONE = Object.freeze({ count: 0, hits: Object.freeze([]) });
const forward = (yaw, out) => out.set(Math.sin(yaw), 0, Math.cos(yaw));
let serial = 0;
const heft = (d) => d.weight ?? d.mass ?? 1;

export default class Combat {
  static id = 'combat';
  constructor(G) {
    this.G = G; this.list = []; this.byId = new Map(); this.keys = new Map(); this.timers = []; this.waves = []; this.projectiles = []; this._busy = 0; this._gone = false; this.rain = 0;
    this.lockTarget = null; this._lost = 0; this._flick = 0; this._rest = 0; this.TUNE = TUNE; this.MOVES = MOVES; this.stats = { strikes: 0, hits: 0, dealt: 0, taken: 0, parries: 0, kills: 0 };
    this.guard = { on: false, last: -9, mash: false, balance: TUNE.guard.max, rest: 0 }; this.counterT = 0; this.lastDeal = -9;
    this.attack = null; this.chain = { next: null, t: 0 }; this.exec = null; this._pa = new THREE.Vector3(); this._pb = new THREE.Vector3(); this._la = new THREE.Vector3(); this._lb = new THREE.Vector3(); this._ready = false; this._self = null; this._ev = new Map(); this.enabled = true;
    this.hitboxes = G.params?.get?.('hitbox') === '1' ? [] : null;
  }
  init() {
    const ev = this.G.events, reset = () => { this.cancelAttack(); this.lock(null); }, g = this.guard;
    ev.on('player:die', reset); ev.on('cine:start', reset); ev.on('player:spawn', () => { reset(); g.balance = TUNE.guard.max; }); ev.on('world:rain', ({ k }) => { this.rain = k || 0; });
    ev.on('player:dodge', (e) => { if (e.perfect) { this.G.player?.addTejas?.(TUNE.dodge.tejas); this._counter(TUNE.dodge.counter); this._nearMiss(e.source); } else this.cancelAttack(true); }); ev.on('player:roll', () => this.cancelAttack(true)); ev.on('player:hurt', () => { if (!this._ticking) this.cancelAttack(true); }); ev.on('player:land', () => this._landed()); ev.on('player:lock', ({ target }) => { if ((target || null) === this.lockTarget) return; if (!target && !this.alive(this.lockTarget)) this._relock(); else this.lock(target || null); });
    ev.on('player:guard', ({ on }) => { g.on = on; if (on) { const t = this.G.time.t; g.mash = t - g.last < TUNE.parry.mashTime; g.last = t; } }); ev.on('enemy:death', ({ e }) => this._fallen(e)); ev.on('settings:changed', () => { this._cfg = null; });
    if (this.G.params?.get?.('arena') === '1') this.arena = new Arena(this.G, this);
  }
  start() { this.arena?.build(); }

  // ---- settings, cached until one changes -----------------------------------------------------------------------------------------------------------------------
  get cfg() {
    if (this._cfg) return this._cfg; const g = (k, d) => this.G.settings?.get?.(k) ?? d;
    return (this._cfg = { deal: TUNE.difficulty[g('gameplay.difficulty', 'kshatriya')] ?? 1, stop: g('gameplay.hitStop', 1), shake: g('accessibility.cameraShake', 1), assist: g('controls.aimAssist', 0.4), lockMode: g('gameplay.lockOn', 'toggle'), autoLock: g('gameplay.autoLock', true), flash: g('accessibility.flashLimit', false) ? 0.3 : 1, pace: g('accessibility.slowdown', 1) });
  }

  // ---- targets ----------------------------------------------------------------------------------------------------------------------------------------------------
  register(d) {
    if (!d || !d.pos) { console.warn('[combat] register without a position', d?.id); return d; } d.id ??= `t${++serial}`; const old = this.byId.get(d.id); if (old && old !== d) this.unregister(old); if (d._c && !d._c.gone) return d;
    if (d.alive === undefined) try { d.alive = true; } catch { /* a getter */ } if (d.hp === undefined && !d.takeHit) { d.hp = d.maxHp ?? 1; } d.maxHp ??= d.hp;
    d.maxPoise ??= d.poise ?? (d.team === 'prop' ? 0 : 30); if (d.poise === undefined) d.poise = d.maxPoise;
    const c = { wet: 0, burn: 0, burnT: 0, shock: 0, stagger: 0, open: 0, armour: d.armour || 0, quiet: 9, gone: false, seen: 0, fx: null }; try { Object.defineProperty(d, '_c', { value: c, writable: true, enumerable: false, configurable: true }); } catch { d._c = c; }
    this.list.push(d); this.byId.set(d.id, d); return d;
  }
  unregister(x) {
    const d = typeof x === 'object' ? x : this.byId.get(x); if (!d?._c || d._c.gone) return; d._c.gone = true; this._stopFx(d); if (this.byId.get(d.id) === d) this.byId.delete(d.id); if (this.lockTarget === d) this._relock();
    if (this._busy) this._gone = true; else { const i = this.list.indexOf(d); if (i >= 0) this.list.splice(i, 1); }
  }
  get(id) { return this.byId.get(id) || null; }
  _sweep() { if (this._busy || !this._gone) return; this._gone = false; for (let i = this.list.length - 1; i >= 0; i--) if (this.list[i]._c.gone) this.list.splice(i, 1); }
  /** The player's entry (player.js registers itself). */
  get self() { const s = this._self; if (s && !s._c.gone) return s; return (this._self = this.list.find((d) => d.team === 'player' && !d._c.gone && (d === this.G.player || d.id === 'player')) || null); }
  alive(d) { return !!d && !!d._c && !d._c.gone && d.alive !== false && !(d.hp <= 0 && d.maxHp > 0); }

  // ---- status -------------------------------------------------------------------------------------------------------------------------------------------------------
  status(d) { return d?._c || null; }
  staggered(d) { return !!d?._c && d._c.stagger > 0; }
  setStatus(d, name, sec) {
    const c = d?._c; if (!c || c[name] === undefined) return; const was = c[name] > 0; c[name] = sec > 0 ? Math.max(c[name], sec) : 0; if (name === 'burn' && !was) c.burnT = TUNE.burn.every; const on = c[name] > 0; if (on === was) return;
    d.onStatus?.(name, on); this.G.events.emit('combat:status', { target: d, name, on }); const f = c.fx?.[name]; if (!on && f) { f.stop?.(); c.fx[name] = null; }
    if (on && !f && (name === 'burn' || name === 'wet')) { const at = d.root || d.object || (() => _f.copy(d.pos).setY(d.pos.y + (d.height || 1.7) * 0.5)); try { const hd = this.G.fx?.attach?.(name === 'burn' ? 'burning' : 'dripping', at, { height: d.height, radius: d.radius }); if (hd) (c.fx ||= {})[name] = hd; } catch (e) { this._warn('fx.attach', e); } }
  }
  _stopFx(d) { const f = d._c.fx; if (f) for (const k in f) { f[k]?.stop?.(); f[k] = null; } }
  _warn(k, e) { if ((this._warned ||= new Set()).has(k)) return; this._warned.add(k); console.warn(`[combat] ${k}: ${e?.message || e}`); }

  // ---- striking ------------------------------------------------------------------------------------------------------------------------------------------------------
  _set(once) {
    if (!once) return null; if (once instanceof Set) return once; if (once.hits instanceof Set) return once.hits; const now = this.G.time.t; let k = this.keys.get(once); if (!k || now - k.t > 1.5) this.keys.set(once, (k = { t: now, set: new Set() })); k.t = now; return k.set;
  }
  _foe(team, d, o) { if (d.team === team) return false; if (d.team === 'prop') return team === 'player' ? o.props !== false : !!d.anyTeam; return !!d._c; }
  strike(o) {
    const s = o.shape, team = o.team ?? o.source?.team ?? 'asura', set = this._set(o.once), L = this.list, B = bounds(s); this.stats.strikes++; if (this.hitboxes) this.hitboxes.push({ s, t: 0 }); let out = null; this._busy++;
    const bx = B.x, bz = B.z, br = B.r;
    try {
      for (let i = 0, n = L.length; i < n; i++) {
        const d = L[i]; if (d === o.source || d === o.source?.combatant || d._c.gone || d.alive === false || !this._foe(team, d, o) || (set && set.has(d))) continue;
        if (!d.hurtboxes) { const x = d.pos.x - bx, z = d.pos.z - bz, r = br + (d.radius || 0.4); if (x * x + z * z > r * r) continue; }
        const nb = loadHurt(d); let part = null, found = false; for (let k = 0; k < nb; k++) if (test(s, k)) { const q = HM[k]; if (!found || (q?.mult ?? 1) > (part?.mult ?? 1)) { _e.copy(CP); part = q; } found = true; if (nb === 1) break; }
        if (!found) continue; if (!o.through && d.team !== 'prop' && this._walled(o, d, _e)) continue;
        set?.add(d); const r = this._hit(o, d, part, _e, team); if (r) { (out ||= { count: 0, hits: [] }).hits.push(r); if (!r.evaded) out.count++; }
      }
    } finally { this._busy--; }
    this._sweep(); return out || NONE;
  }
  /** Hit one known target, without a shape: chain lightning, scripted blows. */
  hit(d, o) { if (!d?._c || d._c.gone || d.alive === false) return null; _e.copy(o.point || d.pos); if (!o.point) _e.y += (d.height || 1.7) * 0.6; this._busy++; try { return this._hit(o, d, o.part || null, _e, o.team ?? o.source?.team ?? 'player'); } finally { this._busy--; this._sweep(); } }
  _walled(o, d, at) {
    const P = this.G.physics; if (!P?.blocked) return false; const s = o.shape, f = o.from || o.source?.pos; if (s.type === 'ring' || (!f && !s.pos)) return false; if (f) _a.copy(f).setY(f.y + (o.from ? 0 : Math.min(1.2, (o.source.height || 1.6) * 0.7))); else _a.copy(s.pos);
    _b.copy(at); _c.subVectors(_a, _b); const l = _c.length(); if (l < 0.5) return false; _b.addScaledVector(_c, Math.min(0.15, l * 0.2) / l); if (!P.blocked(_a, _b)) return false; _b.y = d.pos.y + (d.height || 1.7) * 0.85; return P.blocked(_a, _b); // second look at the head: a low wall does not protect anyone
  }

  /** One hit on one target: defence, damage, status, reaction, feel. */
  _hit(o, d, part, at, team) {
    const G = this.G, c = d._c, src = o.source, me = d === this.self, mine = team === 'player', prop = d.team === 'prop', type = o.type || 'blunt', T = TUNE;
    if ((d.invulnerable && !me) || (me && this.exec)) { if (d.invulnerable !== 'silent') G.events.emit('combat:evade', { source: src, target: d, kind: o.kind }); return { target: d, dmg: 0, killed: false, evaded: true }; } // the player's own dodge is judged by takeHit
    const dir = new THREE.Vector3(); if (o.dir) dir.copy(o.dir); else if (src?.pos) dir.subVectors(d.pos, src.pos); else dir.subVectors(d.pos, o.shape?.pos || at); dir.y = o.dir ? dir.y : 0; const aimed = dir.lengthSq() > 1e-6; if (!aimed) dir.set(0, 0, 1); dir.normalize();
    const hit = { source: src, team, target: d, dmg: o.dmg || 0, type, poise: o.poise || 0, dir, point: at.clone(), crit: false, kind: o.kind || null, part: part?.id ?? null, heavy: !!o.heavy, tick: !!o.tick, unblockable: !!o.unblockable, launch: !!o.launch, knockdown: !!o.knockdown, reaction: 'none', from: 'front', stagger: 0, push: o.push ?? (me ? undefined : 0), lift: o.lift ?? 0, blocked: false, parried: false, lethal: false };
    // which side of the body the blow lands on. For an area, that is the side facing its source
    const yaw = d.yaw ?? d.body?.yaw; if (yaw !== undefined) { const sx = -dir.x, sz = -dir.z, f = sx * Math.sin(yaw) + sz * Math.cos(yaw), r = -sx * Math.cos(yaw) + sz * Math.sin(yaw); hit.from = f > 0.6 ? 'front' : f < -0.6 ? 'back' : r > 0 ? 'right' : 'left'; hit.back = aimed && f < T.crit.backCos; hit.facing = f; }

    if (me) this._guardRules(hit, o); else if (d.defend) { const v = d.defend(hit); if (v === 'parry') return { target: d, dmg: 0, killed: false, parried: true }; if (v === 'block') { hit.blocked = true; hit.dmg *= d.guardChip ?? 0.2; hit.poise *= 0.4; } }

    // damage
    if (mine) { hit.dmg *= this.cfg.deal; if (G.astra?.rudra && !o.tick) hit.dmg *= 1.2; }
    if (part?.mult) hit.dmg *= part.mult; if (!prop && !o.tick) {
      if (o.crit === true || part?.crit) hit.crit = true; if (o.crit !== false && !d.noCrit && !me && !hit.blocked && o.kind !== 'chain') { if (c.open > 0) { hit.crit = true; hit.dmg *= T.crit.open; } else if (hit.back && mine) { hit.crit = true; hit.dmg *= T.crit.back; } }
      if (type === 'lightning' && c.wet > 0) { hit.dmg *= T.wet.lightning; hit.poise *= 1.5; hit.conducted = true; } if (type === 'fire' && c.wet > 0) { hit.dmg *= T.wet.fire; hit.steam = true; } if (type === 'water' && c.burn > 0) hit.steam = true;
      if (d.resist?.[type] !== undefined) hit.dmg *= d.resist[type];
      if (c.armour > 0 && type !== 'fire') { const w = hit.heavy || type === 'blunt' ? T.armour.heavy : 1; c.armour -= hit.dmg * w; hit.dmg *= T.armour.soak; hit.poise *= 0.25; hit.armoured = true; if (c.armour <= 0) { c.armour = 0; hit.broke = true; hit.poise = Math.max(hit.poise, d.maxPoise * 0.7); } if ('armour' in d) try { d.armour = c.armour; } catch { /* read only */ } }
    }
    hit.dmg = Math.round(hit.dmg * 10) / 10; hit.lethal = d.hp !== undefined && d.hp - hit.dmg <= 0;

    // poise and what the body does
    if (!prop && !me) {
      const w = heft(d), solid = d.superArmour && !hit.broke; if (!o.tick) { c.quiet = 0; d.poise = Math.max(0, (d.poise ?? 0) - hit.poise); }
      if (o.reaction) { hit.reaction = o.reaction; hit.stagger = o.stagger ?? T.poise.stagger; } else if (hit.lethal) hit.reaction = 'death';
      else if (hit.blocked) hit.reaction = 'none'; else if (o.tick) hit.reaction = 'none';
      else if (o.launch && !solid && w <= T.poise.launchWeight) { hit.reaction = 'launch'; hit.lift ||= 6; } else if ((o.knockdown || o.launch) && !solid && w <= T.poise.downWeight) hit.reaction = 'knockdown';
      else if (d.poise <= 0 && !solid && d.maxPoise > 0) { hit.reaction = 'stagger'; hit.stagger = o.stagger ?? T.poise.stagger; } else if (!solid && !(c.armour > 0) && hit.poise >= T.poise.flinch) hit.reaction = 'flinch';
      if (w > 1) hit.push /= w; if (hit.reaction === 'stagger' || hit.reaction === 'knockdown' || hit.reaction === 'launch') { d.poise = d.maxPoise; }
    }
    if (me) { if (o.react || o.tick) hit.react = o.react || 'none'; this._ticking = !!o.tick; } const r = d.takeHit ? d.takeHit(hit) || {} : this._own(d, hit); this._ticking = false; hit.blocked = hit.blocked || !!r.blocked; hit.parried = !!r.parried; const killed = hit.killed = r.killed ?? !this.alive(d);
    if (r.evaded || r.ignored) return { target: d, dmg: 0, killed: false, evaded: true }; if (me && r.parried) return this._parried(d, hit, o);

    // status
    if (!prop && !c.gone) {
      if (hit.reaction === 'stagger' && !killed) { this.setStatus(d, 'stagger', hit.stagger); c.stagger = hit.stagger; G.events.emit('combat:stagger', { target: d, time: hit.stagger }); }
      if (hit.crit && c.open > 0) c.open = Math.min(c.open, 0.5); if (hit.armoured) G.events.emit('combat:armour', { target: d, broken: !!hit.broke });
      const wet = o.apply?.wet ?? (type === 'water' ? T.wet.time : 0), burn = o.apply?.burn ?? 0; if (wet > 0) { this.setStatus(d, 'burn', 0); if (!killed) this.setStatus(d, 'wet', wet); } else if (type === 'fire' && !o.tick) { if (c.wet > 0) this.setStatus(d, 'wet', 0); else if (burn > 0 && !killed && !hit.blocked) { this.setStatus(d, 'burn', burn); c.by = src; } }
      if (type === 'wind' && c.burn > 0) this._fan(d); if (killed) { this._stopFx(d); c.wet = c.burn = c.stagger = c.open = 0; }
    }
    this.stats.hits++; if (me) this.stats.taken += hit.dmg; else if (mine) { this.stats.dealt += hit.dmg; if (killed && !prop) this.stats.kills++; }
    this._feel(o, d, hit, { me, mine, prop, killed }); if (hit.conducted && !o._arc) this._conduct(d, hit, o);
    return { target: d, dmg: hit.dmg, killed, blocked: hit.blocked, parried: hit.parried, crit: hit.crit, reaction: hit.reaction, hit };
  }
  _own(d, hit) { if (d.hp === undefined) return {}; d.hp = Math.max(0, d.hp - hit.dmg); const killed = d.hp <= 0 && d.maxHp > 0 && d.alive !== false; if (killed) d.alive = false; return { killed }; }

  /** Everything the player sees, hears and feels when a blow lands. */
  _feel(o, d, hit, { me, mine, prop, killed }) {
    const G = this.G, T = TUNE, H = T.hitstop, C = this.cfg; G.events.emit('combat:hit', { source: hit.source ?? (mine ? 'player' : null), target: d, dmg: hit.dmg, type: hit.type, point: hit.point, dir: hit.dir, crit: hit.crit, killed, blocked: hit.blocked, kind: hit.kind, reaction: hit.reaction, heavy: hit.heavy, part: hit.part, tick: hit.tick, hit });
    if (hit.tick) { /* heat and wind are felt as well, only less */ if (me) { this._fx(o, d, { ...hit, poise: -14, crit: false }, false); G.events.emit('shake', { amp: 0.09, freq: 16, dur: 0.16 }); } return; } const p = Math.max(hit.poise, o.poise || 0); let stop = 0;
    if (mine) { stop = o.stop ?? H.base + Math.min(60, p) * H.perPoise; if (!prop) { if (hit.crit) stop += H.crit; if (killed) stop += H.kill; } if (hit.armoured && !hit.broke) stop *= 0.6; } else if (me && !hit.blocked) stop = o.stop ?? H.hurt + Math.min(60, p) * 0.0006; else if (me) stop = 0.03;
    if (stop > 0 && C.stop > 0) G.time.hitstop(Math.min(H.max, stop) * C.stop);
    const amp = Math.min(T.shake.max, (o.shake ?? p * T.shake.perPoise) * (hit.blocked ? 0.5 : 1) + (hit.crit ? 0.08 : 0) + (killed ? 0.06 : 0)); if (amp > 0.03 && mine) G.events.emit('shake', { amp, freq: T.shake.freq, dur: T.shake.dur + amp * 0.25, dir: hit.dir });
    if (mine && (hit.heavy || killed || hit.crit)) G.input?.rumble?.(Math.min(1, 0.35 + p * 0.009 + (killed ? 0.2 : 0)), 90 + p * 1.2, 0.5);
    this._fx(o, d, hit, killed);
    if (mine && !prop && !o.noGain && G.player) { const n = o.tejas ?? 3; if (n) G.player.addTejas?.(n * (hit.crit ? 1.5 : 1)); if (!G.astra?.rudra) G.player.addOjas?.((hit.heavy ? 3 : 1.8) + (killed ? 5 : 0)); this.lastDeal = G.time.t; }
    if (mine && !o._arc && !o.tick) { if (G.astra?.rudra && o.kind !== 'chain') G.astra._onHit?.(d, hit); if (G.vajra?.empowered && !prop && o.weapon) G.vajra._discharge?.(d, hit); }
  }
  /** Sparks, dust and blood-less clay: the look comes from G.fx, chosen by what met what. */
  _fx(o, d, hit, killed) {
    const F = this.G.fx; if (!F?.burst || o.noFx) return; const mat = d.surface || (d.team === 'prop' ? 'stone' : hit.armoured ? 'bronze' : 'clay'), id = hit.blocked ? 'hit_block' : { fire: 'hit_fire', water: 'hit_water', lightning: 'hit_lightning', wind: 'hit_wind' }[hit.type] || (d === this.self ? (/burn|acid|venom/.test(hit.type) ? 'hit_fire' : 'dust_slide') : MATTER[mat] || 'hit_clay');
    try { F.burst(id, { pos: hit.point, dir: hit.dir, normal: _d.copy(hit.dir).negate(), scale: 0.7 + Math.min(1.2, hit.poise / 45) + (hit.crit ? 0.35 : 0), type: hit.type, surface: mat, crit: hit.crit }); if (hit.steam) F.burst('steam', { pos: hit.point, normal: UP, scale: 1.2 }); } catch (e) { this._warn('fx.burst', e); }
  }
  /** Water carries it on: every other wet body near a struck wet body takes a share, each once, passing from one to the next. */
  _conduct(d, hit, o) {
    const seen = new Set([d]), q = [d]; let dmg = hit.dmg * TUNE.wet.share, n = 0; this._busy++;
    try { while (q.length && n < 8 && dmg > 1) { const f = q.shift(); for (let i = 0, L = this.list.length; i < L && n < 8; i++) { const e = this.list[i]; if (seen.has(e) || !(e._c.wet > 0) || e._c.gone || !this.alive(e) || !this._foe(hit.team, e, o) || e.pos.distanceTo(f.pos) > TUNE.wet.conduct) continue; seen.add(e); q.push(e); n++; this.arc(f, e); _e.copy(e.pos); _e.y += (e.height || 1.7) * 0.55; this._hit({ source: hit.source, dmg, type: 'lightning', poise: 14, kind: 'chain', _arc: true, tejas: 1, dir: _d.subVectors(e.pos, f.pos).setY(0), stop: 0, shake: 0 }, e, null, _e, hit.team); } dmg *= 0.75; } } finally { this._busy--; }
  }
  /** Lightning between two bodies or points. */
  arc(a, b, opts) { const p = (x, v) => (x.isVector3 ? v.copy(x) : v.copy(x.pos).setY(x.pos.y + (x.height || 1.6) * 0.55)); try { this.G.fx?.lightning?.(p(a, new THREE.Vector3()), p(b, new THREE.Vector3()), opts || { width: 0.035, dur: 0.22 }); } catch (e) { this._warn('fx.lightning', e); } }
  _fan(d) { for (const e of this.list) if (e !== d && e.team === d.team && !e._c.gone && !(e._c.wet > 0) && e.pos.distanceTo(d.pos) < 3) this.setStatus(e, 'burn', TUNE.burn.time * 0.75); }
  /** Move a body by a push, whatever kind of body it is. */
  shove(d, x, y, z) { if (d.impulse) d.impulse(_d.set(x, y, z)); else if (d.vel) { d.vel.x += x; d.vel.y += y; d.vel.z += z; } }

  swing(o) {
    const C = this, S = { hits: new Set(), a: new THREE.Vector3(), b: new THREE.Vector3(), pa: new THREE.Vector3(), pb: new THREE.Vector3(), has: false, o: { ...o }, count: 0,
      strike(shape) { S.o.shape = shape; S.o.once = S.hits; const r = C.strike(S.o); S.count += r.count; return r; },
      blade(a, b, pivot, r = 0.2) { if (!S.has) { S.pa.copy(a); S.pb.copy(b); S.has = true; } S.a.copy(a); S.b.copy(b); shape.r = r; shape.pivot = pivot || null; const q = S.strike(shape); S.pa.copy(a); S.pb.copy(b); return q; }, prime(a, b) { S.pa.copy(a); S.pb.copy(b); S.has = true; }, reset() { S.hits.clear(); S.has = false; } }, shape = { type: 'blade', a: S.a, b: S.b, pa: S.pa, pb: S.pb, r: 0.2, pivot: null }; return S;
  }
  wave(o) { const w = { ...o, pos: o.pos.clone(), r: o.r0 ?? 0.3, prev: 0, r1: o.r1 ?? 6, speed: o.speed ?? 10, hits: new Set(), done: false, shape: { type: 'ring', pos: null, r0: 0, r1: 0, h: o.h ?? 1 }, stop() { w.done = true; } }; w.prev = w.r; w.shape.pos = w.pos; w.o = { ...o, shape: w.shape, once: w.hits }; delete w.o.pos; this.waves.push(w); return w; }
  _waves(h) {
    for (let i = this.waves.length - 1; i >= 0; i--) { const w = this.waves[i]; if (!w.done) { w.prev = w.r; w.r = Math.min(w.r1, w.r + w.speed * h); w.shape.r0 = Math.max(0, w.prev - (w.thick ?? 0.35)); w.shape.r1 = w.r; const k = 1 - 0.5 * (w.r / w.r1); w.o.dmg = (w.dmg || 0) * (w.falloff === false ? 1 : k); w.onStep?.(w.r, k, w); this.strike(w.o); if (w.r >= w.r1) w.done = true; } if (w.done) { w.onEnd?.(w); this.waves.splice(i, 1); } }
  }
  projectile(o) { const p = { r: 0.15, team: 'asura', gravity: 0, life: 6, dmg: 10, type: 'pierce', poise: 12, ...o, pos: o.pos.clone(), vel: o.vel.clone(), prev: o.pos.clone(), done: false, hits: new Set(), stop() { p.done = true; } }; p.o = { ...p, shape: { type: 'capsule', a: p.prev, b: p.pos, r: p.r }, once: p.hits, through: true }; for (const k of ['pos', 'vel', 'prev', 'o', 'hits']) delete p.o[k]; p.o.stop = o.stop; /* the seconds of hit-stop, not the method above */ this.projectiles.push(p); return p; }
  _projectiles(h) {
    const P = this.G.physics;
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i]; if (!p.done) {
        p.prev.copy(p.pos); p.vel.y -= p.gravity * h; p.life -= h; const l = p.vel.length() * h; let wall = null; if (l > 1e-6) { _a.copy(p.vel).normalize(); wall = P?.sphereCast?.(p.pos, p.r, _a, l) || null; p.pos.addScaledVector(_a, wall ? wall.distance : l); } p.o.dir = _b.copy(p.vel).normalize(); p.o.team = p.team; p.o.source = p.source;
        const r = this.strike(p.o); if (r.count) { const q = r.hits.find((x) => !x.evaded); if (q.parried) { this.deflect(p); } else { p.done = !p.pierce; p.onHit?.(r, p); } } else if (wall) { p.done = true; p.onHit?.(wall, p); } if (p.life <= 0) p.done = true; p.onMove?.(p, h);
      } if (p.done) { p.onEnd?.(p); this.projectiles.splice(i, 1); }
    }
  }
  /** Send a projectile back where it came from, now on our side. */
  deflect(p, dir) { const v = Math.max(12, p.vel.length() * 1.15); p.hits.clear(); const s = p.source; if (dir) p.vel.copy(dir).setLength(v); else if (s?.pos) p.vel.subVectors(_c.copy(s.pos).setY(s.pos.y + (s.height || 1.5) * 0.6), p.pos).setLength(v); else p.vel.negate().setLength(v); p.gravity *= 0.3; p.team = 'player'; p.source = this.self; p.life = Math.max(p.life, 2); p.deflected = true; p.onDeflect?.(p); }

  after(sec, fn) { const t = { t: sec, fn }; this.timers.push(t); return () => { t.fn = null; }; }

  // ---- defence -------------------------------------------------------------------------------------------------------------------------------------------------------
  /** Before player.js judges a blow: a fished-for parry does not count, and a guard whose balance is spent does not hold. */
  _guardRules(hit, o) {
    const g = this.guard, P = this.G.player, T = TUNE.guard; if (o.unparryable) hit.unparryable = true; if (!P?.guarding || hit.unblockable || !(hit.facing > 0.35)) return; const win = P.cfg?.parry ?? 0.16, age = P.guardT ?? 9; if (g.mash && age > win * TUNE.parry.mash) hit.unparryable = true; if (age <= win && !hit.unparryable) return;
    g.balance -= Math.max(4, o.poise || 10); g.rest = T.delay; if (g.balance <= 0 || (o.poise || 0) >= T.break) { hit.unblockable = hit.guardBreak = true; g.balance = T.max * 0.6; this.G.events.emit('combat:guardBreak', { source: hit.source, point: hit.point }); }
  }
  /** player.js has turned the blow aside. Time thickens, the attacker is left open, and the next strike is a counter. */
  _parried(d, hit, o) {
    const G = this.G, T = TUNE.parry, s = this.byDesc(hit.source); hit.parried = true; hit.dmg = 0; this.stats.parries++; this.guard.balance = TUNE.guard.max; this._counter(T.counter); G.player?.addTejas?.(T.tejas); G.player?.addOjas?.(T.ojas);
    if (this.cfg.stop > 0) G.time.hitstop(TUNE.hitstop.parry * this.cfg.stop); G.time.slow(T.slow, T.slowTime); const melee = !o.ranged && s?.pos && s.pos.distanceTo(d.pos) < 5 + (s.radius || 0); let opens = false;
    if (melee) {
      const c = s._c, big = heft(s) > 2.5, back = { source: d, team: 'player', target: s, dmg: 0, type: 'blunt', poise: big ? T.bossPoise : 999, dir: hit.dir.clone().negate(), point: hit.point, crit: false, kind: 'parry', parry: true, reaction: 'stagger', stagger: T.open, from: 'front', push: big ? 0 : 2.4, lift: 0, heavy: true };
      s.poise = Math.max(0, (s.poise ?? 0) - back.poise); opens = !big || s.poise <= 0; if (!opens) { back.reaction = 'flinch'; back.stagger = 0; } else { s.poise = s.maxPoise; c.open = T.open; c.stagger = Math.max(c.stagger, T.open); c.quiet = 0; } if (s.onParried) s.onParried(back); else s.takeHit?.(back); if (opens) G.events.emit('combat:stagger', { target: s, time: T.open, parry: true });
    }
    G.events.emit('combat:parried', { source: s || hit.source, target: d, point: hit.point, dir: hit.dir, opens }); G.events.emit('shake', { amp: 0.22, freq: 28, dur: 0.18, dir: hit.dir }); G.events.emit('flash', { color: [1, 0.93, 0.78], intensity: 0.14 * this.cfg.flash, dur: 0.12 });
    try { G.fx?.burst?.('parry', { pos: hit.point, dir: hit.dir, normal: _d.copy(hit.dir).negate(), scale: 1 }); } catch (e) { this._warn('fx.burst', e); } return { target: d, dmg: 0, killed: false, blocked: false, parried: true, crit: false, reaction: 'none', hit };
  }
  /** The blow passes where she was: time catches for a breath and the air it cut glints, so that the hand knows a counter is open. */
  _nearMiss(src) { const G = this.G, P = G.player, T = TUNE.dodge; if (this.cfg.stop > 0) G.time.slow?.(T.slow, T.slowTime); const from = src?.pos || this.byDesc(src)?.pos, dir = new THREE.Vector3(Math.sin(P.yaw), 0, Math.cos(P.yaw)); if (from) { dir.subVectors(P.pos, from).setY(0); if (dir.lengthSq() < 1e-4) dir.set(0, 0, 1); dir.normalize(); } const at = P.pos.clone().addScaledVector(dir, -0.35); at.y += 1.15; try { G.fx?.burst?.('near_miss', { pos: at, dir, normal: _d.copy(dir).negate(), scale: 1 }); } catch (e) { this._warn('fx.burst', e); } }
  _counter(t) { const on = this.counterT > 0; this.counterT = Math.max(this.counterT, t); if (!on) this.G.events.emit('combat:counter', { on: true }); }
  /** Find the registered entry for whatever a caller passed as `source`. */
  byDesc(s) { if (!s) return null; if (s._c) return s; if (s.combatant?._c) return s.combatant; return this.byId.get(s.id) || null; }
  _armed() { const v = this.G.vajra; return v ? v.form !== 'none' && (v.state === 'hand' || v.state === 'aim') : false; }

  // ---- targeting --------------------------------------------------------------------------------------------------------------------------------------------------------
  pickTarget({ pos, dir, maxDist = 12, cone = 1.2, team = 'asura', los = true, sticky = null, height = 99 } = {}) {
    let best = null, bs = Infinity; const dl = dir ? Math.hypot(dir.x, dir.z) || 1 : 1, P = this.G.physics, eye = _a.copy(pos).setY(pos.y + 1.4);
    for (const d of this.list) {
      if (d.team !== team || d.noTarget || d._c.gone || !this.alive(d)) continue; const x = d.pos.x - pos.x, z = d.pos.z - pos.z, r = d.radius || 0.4, gap = Math.max(0, Math.hypot(x, z) - r), y = Math.abs(d.pos.y - pos.y); if (gap > maxDist || y > height) continue;
      let a = 0; const l = Math.hypot(x, z); if (dir && l > 1e-4) { a = Math.max(0, Math.acos(clamp((x * dir.x + z * dir.z) / (l * dl), -1, 1)) - Math.asin(Math.min(1, r / l)) * 0.6); if (a > cone) continue; }
      let s = gap / maxDist + (dir ? 1.15 * a / cone : 0) + y * 0.05 - (d === sticky ? 0.25 : 0) - (this.staggered(d) ? 0.08 : 0); if (s >= bs) continue; if (los && gap > 1 && P?.blocked) { _b.copy(d.pos).setY(d.pos.y + (d.height || 1.7) * 0.8); if (P.blocked(eye, _b)) continue; } bs = s; best = d;
    }
    return best;
  }
  /** First body along a ray (dir unit length). `r` widens it. */
  ray(origin, dir, max, { team = 'asura', r = 0, skip = null, props = false } = {}) {
    let best = max, hit = null, part = null; for (const d of this.list) { if (d._c.gone || d === skip || skip?.has?.(d) || d.alive === false || !(d.team === team || (props && d.team === 'prop'))) continue; const n = loadHurt(d); for (let k = 0; k < n; k++) { const o = k * 7, t = rayCapsule(origin.x, origin.y, origin.z, dir.x, dir.y, dir.z, best, HV[o], HV[o + 1], HV[o + 2], HV[o + 3], HV[o + 4], HV[o + 5], HV[o + 6] + r); if (t >= 0 && (t < best || !hit)) { best = t; hit = d; part = HM[k]; } } } return hit ? { target: hit, distance: best, part } : null;
  }
  lock(d) { if (d && (!this.alive(d) || d.noTarget)) d = null; if (this.lockTarget === d) return; this.lockTarget = d; this._lost = 0; this._flick = 0; if (this.G.player) try { this.G.player.lockTarget = d; } catch { /* read only */ } this.G.events.emit('combat:lock', { target: d }); }
  _best(maxDist = TUNE.lock.dist, cone = 0.95) { const P = this.G.player; if (!P?.pos) return null; this._camDir(_c); return this.pickTarget({ pos: P.pos, dir: _c, maxDist, cone }) || this.pickTarget({ pos: P.pos, maxDist: maxDist * 0.5 }); }
  _relock() { const P = this.G.player; this.lock(this.cfg.autoLock && P?.pos ? this.pickTarget({ pos: P.pos, dir: this._camDir(_c), maxDist: 14, cone: 2.4 }) : null); }
  /** The next enemy to the right (1) or left (-1) on screen. */
  cycle(s) {
    const P = this.G.player, t = this.lockTarget; if (!P?.pos || !t) return; const a0 = Math.atan2(t.pos.x - P.pos.x, t.pos.z - P.pos.z); let best = null, bs = Infinity;
    for (const d of this.list) { if (d === t || d.team !== 'asura' || d.noTarget || d._c.gone || !this.alive(d)) continue; const x = d.pos.x - P.pos.x, z = d.pos.z - P.pos.z, l = Math.hypot(x, z); if (l > TUNE.lock.dist) continue; const a = -wrap(Math.atan2(x, z) - a0) * s; if (a <= 0.02 || a > 2.6) continue; const c = a + l * 0.02; if (c < bs) { bs = c; best = d; } } if (best) this.lock(best);
  }
  _camDir(out) { const e = this.G.camera?.matrixWorld?.elements; if (!e) return out.set(0, 0, -1); out.set(-e[8], 0, -e[10]); if (out.lengthSq() < 1e-6) out.set(-e[4], 0, -e[6]); return out.normalize(); }
  _fallen(e) { const d = e?._c ? e : this.byDesc(e); if (d && d === this.lockTarget) this._relock(); }
  _locking(dt) {
    const G = this.G, I = G.input, L = TUNE.lock, t = this.lockTarget; if (!I || !G.player?.pos) return; const mode = this.cfg.lockMode;
    if (mode === 'hold') { if (I.down('lockOn')) { if (!t) this.lock(this._best()); } else if (t) this.lock(null); } else if (I.pressed('lockOn')) this.lock(t ? null : this._best()); else if (mode === 'auto' && !t && G.time.t - this.lastDeal < 1.5 && !this._noAuto) this.lock(this._best(12, 1.4));
    if (!t) return; if (!this.alive(t) || t.noTarget) { this._relock(); return; } const d = t.pos.distanceTo(G.player.pos); if (d > L.drop) { this.lock(null); return; }
    _a.copy(G.player.pos).y += 1.5; _b.copy(t.pos).y += (t.height || 1.7) * 0.8; this._lost = G.physics?.blocked?.(_a, _b) ? this._lost + dt : 0; if (this._lost > L.lost) { this.lock(null); return; }
    // a flick of the mouse or right stick moves on to the next one
    if (G.astra?.radialOpen) return;
    const x = I.axis('look').x, real = G.realDt || dt || 1 / 60; this._rest = Math.max(0, this._rest - real); if (I.device === 'pad') { const v = x / Math.max(real, 1e-3); if (Math.abs(v) < 0.8) this._flick = 0; else if (!this._flick && Math.abs(v) > 2.2 && !this._rest) { this._flick = 1; this._rest = L.rest; this.cycle(Math.sign(x)); } }
    else { this._flick = this._flick * Math.exp(-real * 9) + x; if (Math.abs(this._flick) > L.flick && !this._rest) { this.cycle(Math.sign(this._flick)); this._flick = 0; this._rest = L.rest; } }
  }

  // ---- the player's attacks ----------------------------------------------------------------------------------------------------------------------------------------------
  /** Clip clock for a move: the file knows when the edge is live in the drawing, the table knows when it should be live for the hand. Speed makes them agree. */
  _times(m) {
    const clip = this._clip(m), i = this.G.player?.animator?.info?.(clip); if (!i?.hit || m.plunge) return { clip, speed: 1, dur: m.dur, h0: m.hit[0], h1: m.hit[1], cancel: m.cancel };
    const speed = clamp(i.hit[0] / m.hit[0], 0.85, 1.6), h0 = i.hit[0], h1 = Math.max(i.hit[1], h0 + 0.06 * speed), cancel = Math.min(i.dur, Math.max(h1 + 0.04 * speed, Math.min(i.cancel ?? i.dur, m.cancel * speed * 1.15))); return { clip, speed, dur: i.dur, h0, h1, cancel };
  }
  _has(clip) { const a = this.G.player?.animator, i = a?.info?.(clip); return !!(a?.has?.(clip) || (i && i.source === clip)); }
  _clip(m) { return m.alt && !this._has(m.clip) ? m.alt : m.clip; }
  get busy() { return !!this.attack || !!this.exec; }
  _fast() { const P = this.G.player; return P.state === 'sprint' || !!P.sprinting; }
  _airborne() { const b = this.G.player.body; return b ? !b.onGround && (b.airTime ?? 1) > 0.08 : this.G.player.onGround === false; }
  /** Where the player means to strike: the locked enemy, else the stick, else straight ahead. */
  _aimDir(out) {
    const P = this.G.player, m = this.G.input?.axis('move'), t = this.lockTarget; this._stick = false; if (t && this.alive(t)) { out.subVectors(t.pos, P.pos).setY(0); if (out.lengthSq() > 1e-4) return out.normalize(); }
    if (m && Math.hypot(m.x, m.y) > 0.25) { this._camDir(_c); out.set(_c.x * m.y - _c.z * m.x, 0, _c.z * m.y + _c.x * m.x).normalize(); this._stick = true; return out; } return forward(P.yaw || 0, out);
  }
  _begin(id, extra) {
    const G = this.G, P = G.player, m = MOVES[id]; if (!P?.action) return false; const t = this._times(m), A = TUNE.assist, dir = this._aimDir(new THREE.Vector3()), k = this.cfg.assist, lock = this.lockTarget; let target = null;
    if (lock && this.alive(lock) && lock.pos.distanceTo(P.pos) < A.reach + 2.5) target = lock; else if (k > 0) target = this.pickTarget({ pos: P.pos, dir, maxDist: A.reach * (0.7 + 0.45 * k), cone: (this._stick ? A.coneStick : A.coneFree) * (0.6 + 0.6 * k), sticky: this._last, height: m.air ? 4 : A.height });
    if (target) { dir.subVectors(target.pos, P.pos).setY(0); if (dir.lengthSq() < 1e-4) forward(P.yaw || 0, dir); dir.normalize(); }
    const me = { id, m, t: 0, k: 0, ...t, target, dir, hits: null, open: false, last: false, sure: false, queued: null, done: false, handle: null, clinked: false, step: target && (k > 0 || target === lock) ? this._stepIn(target, m.reach * A.stand, A.lunge) : 0, ...extra };
    const handle = this._do(t.clip, { kind: 'attack', fade: 0.07, speed: m.plunge ? 0 : t.speed, faceDir: Math.atan2(dir.x, dir.z), turnRate: 20, moveScale: m.move, cancelInto: ['attack'], cancel: t.cancel, lunge: me.step, lungeT: [0.02, Math.max(0.1, t.h0 / t.speed)], force: this.counterT > 0 && id === 'counter', onEnd: () => { if (this.attack === me) this._finish(true); } }); if (!handle) return false;
    if (this.attack) this._finish(false); this.attack = me; me.handle = handle; this._last = target; this.chain.next = null; if (m.plunge && P.vel) { P.vel.y = Math.min(P.vel.y, -9); P.vel.x *= 0.4; P.vel.z *= 0.4; }
    G.events.emit('player:attack', { name: id, stage: m.stage, target, heavy: !!m.heavy }); return true;
  }
  /** Metres of step-in that bring the target into the sweet spot. Never more than `max`, never through a wall or over an edge. */
  _stepIn(target, stand, max) {
    const P = this.G.player, ph = this.G.physics, dx = target.pos.x - P.pos.x, dz = target.pos.z - P.pos.z, d = Math.hypot(dx, dz) || 1e-6, want = clamp(d - (target.radius || 0.4) - stand, 0, max); if (want < 0.04 || Math.abs(target.pos.y - P.pos.y) > TUNE.assist.height) return 0;
    if (ph?.blocked && ph.blocked(_a.copy(P.pos).setY(P.pos.y + 0.9), _b.set(P.pos.x + dx / d * want, P.pos.y + 0.9, P.pos.z + dz / d * want))) return 0; if (ph?.ground && !this._airborne()) { const g = ph.ground(P.pos.x + dx / d * (want + 0.2), P.pos.z + dz / d * (want + 0.2), P.pos.y); if (g && P.pos.y - g.y > 0.8) return 0; } return want;
  }
  _finish(keepChain) { const A = this.attack; if (!A) return; this.attack = null; if (A.open) this._close(A); A.done = true; if (keepChain && A.m?.next && A.hits) { this.chain.next = A.m.next; this.chain.t = TUNE.chainGrace; } this.G.vajra?.charge?.(0); this.G.events.emit('combat:attackEnd', { name: A.id }); }
  /** soft: the body already does something else (a dodge, a hurt), so leave its clip alone. */
  cancelAttack(soft) { const A = this.attack; if (A) { this.attack = null; if (A.open) { A.sure = true; A.m = { ...A.m, ring: false }; this._close(A); } A.done = true; if (!soft) A.handle?.stop?.(0.12); this.G.vajra?.charge?.(0); } if (this.exec && !soft) { this.exec = null; this.G.vajra?.setTrail?.(false); } this.chain.next = null; }

  _player(h) {
    const G = this.G, P = G.player, I = G.input, g = this.guard; if (!P?.pos || !I) return; if (this.counterT > 0 && (this.counterT -= h) <= 0) { this.counterT = 0; G.events.emit('combat:counter', { on: false }); }
    if (g.rest > 0) g.rest -= h; else g.balance = Math.min(TUNE.guard.max, g.balance + TUNE.guard.regen * h); if (this.chain.t > 0 && !this.attack && (this.chain.t -= h) <= 0) this.chain.next = null;
    if (this.exec) { this._executing(h); return; } if (!this.enabled || P.control === false || P.alive === false || G.cine?.playing) { if (this.attack) this.cancelAttack(); return; }
    if (this.attack) this._attacking(this.attack, h); const A = this.attack;
    if (A && I.pressed('guard') && !this._airborne()) { A.queued = null; I.consume('light'); I.consume('heavy'); if (A.id === 'charge' || A.t < A.h0) { const H = A.handle; this._finish(false); H?.stop?.(0.08); return; } } // until the edge is live a raised guard breaks the blow off, as a dodge does; after that it waits for the cancel
    if (A?.id === 'charge') return; if (P.aiming || G.vajra?.state === 'aim' || G.astra?.busy) return;
    // a press during a move is remembered and comes out the moment that move lets go
    if (A && A.t < A.cancel) { if (A.t > 0.06) { if (I.buffer('light', 60)) A.queued = 'light'; if (I.buffer('heavy', 60)) A.queued = 'heavy'; } return; }
    const armed = this._armed(), air = this._airborne(), ask = A?.queued || (I.peek('heavy', TUNE.buffer) ? 'heavy' : I.peek('light', TUNE.buffer) ? 'light' : null); if (!air) this._airUsed = false;
    if (!ask) { if (A && !air) { const m = I.axis('move'); if (I.down('guard') || (A.t > A.cancel + 0.07 && Math.hypot(m.x, m.y) > 0.4)) { const H = A.handle; this._finish(true); H?.stop?.(0.16); } } return; } // recovery gives way to the guard and to walking off
    if (!P.canAct || P.canAct('attack') || this.counterT > 0) {
      let ok = false;
      if (ask === 'heavy') { const x = this._victim(); ok = x ? this._execute(x) : air ? armed && this._begin('plunge') : armed ? this._charge() : this._begin('shove2'); }
      else { const id = !armed ? (air ? null : this._nextIn('shove1')) : air ? (this._airUsed ? null : 'air') : this.counterT > 0 ? 'counter' : !A && !this.chain.next && this._fast() ? 'sprint' : this._nextIn('L1'); ok = !!id && this._begin(id); if (ok && id === 'counter') this.counterT = 1e-6; if (ok && id === 'air') this._airUsed = true; }
      if (ok || A?.queued) { I.buffer(ask, TUNE.buffer); if (A) A.queued = null; }
    }
  }
  /** player.action, but the fight goes on when a clip failed to load: then the body turns and steps and the tables keep the time. */
  _do(clip, o) { const P = this.G.player, h = P.action?.(clip, o); if (h) return h; if (P.animator && (P.animator.has?.(clip) || P.animator.info?.(clip) || !(o.force || !P.canAct || P.canAct('attack')))) return null; P.faceTo?.(o.faceDir, o.turnRate); if (o.lunge) P.lunge?.(o.faceDir, o.lunge, Math.max(0.05, o.lungeT[1] - o.lungeT[0]), o.lungeT[0]); return { name: clip, time: undefined, done: false, stop() { this.done = true; } }; }
  _nextIn(first) { const n = this.attack?.hits ? this.attack.m.next : this.chain.next; return n && !!MOVES[n].bare === !!MOVES[first].bare && !MOVES[n].air ? n : first; }
  _charge() {
    const P = this.G.player, dir = this._aimDir(new THREE.Vector3()), me = { id: 'charge', m: CHARGE, t: 0, k: 0, h0: 9, h1: 9, cancel: 0, dir, handle: null, full: false }; const handle = this._do(CHARGE.clip, { kind: 'attack', fade: 0.08, speed: 0, faceDir: Math.atan2(dir.x, dir.z), turnRate: 14, moveScale: CHARGE.move, cancelInto: ['attack'], cancel: 0, onEnd: () => { if (this.attack === me) this._finish(false); } }); if (!handle) return false;
    if (this.attack) this._finish(false); this.attack = me; me.handle = handle; this.G.events.emit('player:attack', { name: 'charge', stage: 0 }); return true;
  }
  /** Hold a clip open: we move its clock ourselves, so it can neither run out nor be late. k 0..1 of the clip. */
  _pose(A, k) { const H = A.handle; if (!H || H.time === undefined || H.done) return; H.speed = 0; H.time = (H.dur || 0.4) * 0.96 * k; }
  _attacking(A, h) {
    const G = this.G, I = G.input, T = TUNE.charge;
    if (A.id === 'charge') {
      A.t += h; this._pose(A, 1 - (1 - Math.min(1, A.t / 0.38)) ** 2); const k = (A.k = clamp((A.t - T.min) / (T.full - T.min), 0, 1)); this._aimDir(A.dir); G.player.faceTo?.(Math.atan2(A.dir.x, A.dir.z), 9); G.vajra?.charge?.(k); if (k >= 1 && !A.full) { A.full = true; I.rumble?.(0.35, 60, 0.6); G.events.emit('combat:charge', { k: 1, full: true }); }
      const tap = G.settings?.get?.('accessibility.holdToTap'); if ((tap ? k >= 1 || (A.t > T.min && I.buffer('heavy', 60)) : !I.down('heavy') && A.t >= T.min) || A.t > T.hold) { if (!this._begin('H1', { k: A.full ? 1 : k * k * 0.8 })) this.cancelAttack(); } return;
    }
    const m = A.m, H = A.handle; A.t = m.plunge || H?.time === undefined ? A.t + h * (A.speed || 1) : Math.max(A.t, H.time); if (!A.hits && A.t >= A.h0) { A.open = true; A.hits = this.swing(this._blow(A)); if (this._ready) A.hits.prime(this._la, this._lb); G.vajra?.setTrail?.(true, m.heavy); this._whoosh(A); }
    if (A.open) { if (!A.sure && !m.plunge && A.t >= A.h0 + (A.h1 - A.h0) * 0.55) { A.sure = true; this._sure(A); } if (A.t >= A.h1) this._close(A); }
    if (m.plunge) { this._pose(A, Math.min(0.5, A.t * 1.1)); if (!this._airborne() && A.t > 0.05) this._landed(); } if (A === this.attack && A.t >= A.dur) { this._finish(true); H?.stop?.(0.15); }
  }
  _blow(A) { const m = A.m, k = A.k || 0, full = A.id === 'H1' && k >= 0.99, V = this.G.vajra; return { source: this.self || 'player', team: 'player', dmg: m.dmg + (A.id === 'H1' ? CHARGE.dmg * k : 0), poise: m.poise + (A.id === 'H1' ? CHARGE.poise * k : 0), type: m.type, push: m.push * (1 + k * 0.6), heavy: !!m.heavy, launch: full, lift: full ? 6.5 : 0, kind: A.id, tejas: m.tejas, weapon: !m.bare, crit: undefined, dir: null, form: V?.form }; }
  _sure(A) { const P = this.G.player, m = A.m; _a.copy(A.target && this.alive(A.target) ? A.target.pos : P.pos); forward(P.yaw || 0, _b); if (A.target && this.alive(A.target)) { _c.subVectors(A.target.pos, P.pos).setY(0); if (_c.lengthSq() > 1e-4 && _c.normalize().dot(_b) > 0.2) _b.copy(_c); } this._arc ||= { type: 'arc', pos: new THREE.Vector3(), dir: new THREE.Vector3(), r: 2, angle: 2 }; const s = this._arc; s.pos.copy(P.pos); s.dir.copy(_b); s.r = m.reach; s.half = m.arc * deg / 2; A.hits.strike(s); } // the guaranteed sweep
  _close(A) { if (!A.sure && !A.m.plunge) { A.sure = true; this._sure(A); } A.open = false; A.last = true; this.G.vajra?.setTrail?.(false); if (A.m.ring && this._armed() && this.G.vajra?.form === 'vajra') this._shock(A); }
  /** After the reforge the third blow sends a ring of lightning out along the ground. */
  _shock(A) { const G = this.G, P = G.player; forward(P.yaw || 0, _a); const pos = _b.copy(P.pos).addScaledVector(_a, 1.3), g = G.physics?.ground?.(pos.x, pos.z, pos.y + 0.3); if (g && Math.abs(g.y - pos.y) < 1) pos.y = g.y; const w = this.wave({ pos, r0: 0.4, r1: RING.r1, speed: RING.speed, h: 1, source: this.self, team: 'player', dmg: RING.dmg, poise: RING.poise, type: 'lightning', kind: 'shock', push: 4, tejas: 1, stop: 0, shake: 0.05, props: false }); for (const d of A.hits.hits) w.hits.add(d); try { G.fx?.shockwave?.(pos, { radius: RING.r1, dur: RING.r1 / RING.speed, color: [0.55, 0.75, 1], kind: 'lightning' }); } catch (e) { this._warn('fx.shockwave', e); } G.events.emit('shake', { amp: 0.28, freq: 18, dur: 0.3 }); }
  _landed() {
    const A = this.attack, G = this.G, P = G.player; if (!A?.m?.plunge) return; A.hits ||= this.swing(this._blow(A)); A.hits.strike({ type: 'sphere', pos: _f.copy(P.pos).setY(P.pos.y + 0.6), r: 2.3 }); A.open = false; A.sure = true; G.vajra?.setTrail?.(false); A.m = { ...A.m, plunge: false }; A.t = 0; A.h0 = A.h1 = 0; A.cancel = 0.26; A.dur = 0.5; A.speed = 1; if (A.handle) A.handle.speed = 1; A.handle = { stop: A.handle?.stop?.bind(A.handle) };
    G.events.emit('shake', { amp: 0.4, freq: 16, dur: 0.32 }); if (G.vajra?.form === 'vajra' && this._armed()) this._shock(A); else try { G.fx?.shockwave?.(P.pos.clone(), { radius: 2.8, dur: 0.35, kind: 'dust' }); } catch (e) { this._warn('fx.shockwave', e); }
  }
  _whoosh(A) { const P = this.G.player; try { this.G.audio?.play?.(A.m.bare ? 'swing_light' : A.m.heavy ? 'swing_heavy' : 'swing_light', { pos: P.pos, gain: 0.7, rate: 0.95 + (this.G.rng?.() ?? 0.5) * 0.1 }); } catch (e) { this._warn('audio.play', e); } }

  /** Once per rendered frame, after the skeleton has moved: sweep the real blade from where it was to where it is. */
  _sweepBlade() {
    const G = this.G, P = G.player, V = G.vajra, A = this.attack; if (!P?.pos) return; const has = this._bladeAt(this._pa, this._pb); if (!has) { this._ready = false; return; }
    if (A?.hits && (A.open || A.last) && !A.m.plunge) { A.last = false; const swing = A.hits; if (!swing.has && this._ready) swing.prime(this._la, this._lb); swing.blade(this._pa, this._pb, P.pos, A.m.bare ? 0.24 : 0.17); if (!A.clinked && !A.m.bare && V) this._clink(A); }
    this._la.copy(this._pa); this._lb.copy(this._pb); this._ready = true;
  }
  /** Grip and tip of the weapon in the world, or the forearm when the hands are empty. */
  _bladeAt(a, b) {
    const V = this.G.vajra, s = this.G.player.sockets?.handR; if (!s) return false; s.updateWorldMatrix(true, false); a.setFromMatrixPosition(s.matrixWorld); const e = s.matrixWorld.elements; if (this._armed() && V.tip) { V.gripWorld?.(a, b); return true; } _f.subVectors(a, this.G.player.pos).setY(0); if (_f.lengthSq() < 1e-4) _f.set(e[8], 0, e[10]); b.copy(a).addScaledVector(_f.normalize(), 0.25); return true;
  }
  /** The edge scrapes a wall or pillar: sparks once per swing, no stop. */
  _clink(A) { const ph = this.G.physics; if (!ph?.raycast || A.hits.count) return; _a.subVectors(this._pb, this._pa); const l = _a.length(); if (l < 0.1) return; const w = ph.raycast(this._pa, _a.multiplyScalar(1 / l), l); if (!w || w.normal.y > 0.7) return; A.clinked = true; try { if (HOLY.test(w.id || '')) this.G.audio?.play?.('vajra_ring', { pos: w.point, gain: 0.35 }); else { this.G.fx?.burst?.('hit_stone', { pos: w.point, normal: w.normal, dir: _a, scale: 0.6, surface: w.surface }); this.G.audio?.play?.('hit_stone', { pos: w.point, gain: 0.5 }); } } catch (e) { this._warn('clink', e); } this.G.input?.rumble?.(0.2, 50); this.G.events.emit('shake', { amp: 0.06, freq: 26, dur: 0.12 }); }

  // ---- finishers ------------------------------------------------------------------------------------------------------------------------------------------------------------
  _victim() { const P = this.G.player, X = TUNE.execute; if (!this._armed() || this._airborne()) return null; let best = null, bd = X.reach; forward(P.yaw || 0, _a); for (const d of this.list) { if (d.team !== 'asura' || d._c.gone || !(d._c.stagger > 0.15) || d.executable === false || heft(d) > 1.5 || !this.alive(d)) continue; _b.subVectors(d.pos, P.pos); if (Math.abs(_b.y) > 0.8) continue; _b.y = 0; const l = _b.length(), g = l - (d.radius || 0.4); if (g > bd || (l > 0.6 && _b.dot(_a) / l < 0.1)) continue; bd = g; best = d; } return best; }
  _execute(d) {
    const G = this.G, P = G.player, X = TUNE.execute, dir = new THREE.Vector3().subVectors(d.pos, P.pos).setY(0); if (dir.lengthSq() < 1e-4) forward(P.yaw || 0, dir); dir.normalize(); const clip = this._has('Execute') ? 'Execute' : 'Atk_H1_Release', i = P.animator?.info?.(clip), h0 = i?.hit ? i.hit[0] : X.hit, speed = clamp(h0 / X.hit, 0.8, 1.5), at = h0 / speed + 0.03, step = this._stepIn(d, X.stand - (d.radius || 0.4), TUNE.assist.lunge);
    const E = { target: d, t: 0, at, dur: Math.max(X.dur, at + 0.5), hit: false, handle: null, dir }; const handle = this._do(clip, { kind: 'attack', force: true, fade: 0.08, speed, faceDir: Math.atan2(dir.x, dir.z), turnRate: 30, moveScale: 0, noDodge: true, cancelInto: [], cancel: 9, lunge: step, lungeT: [0, Math.min(0.24, at)] }); if (!handle) return false;
    if (this.attack) this._finish(false); this.exec = E; E.handle = handle; d._c.stagger = Math.max(d._c.stagger, at + 0.6); d.hold?.(at + 0.6); G.vajra?.setTrail?.(true, true); G.events.emit('combat:execute', { target: d, dur: E.dur, at }); G.events.emit('player:attack', { name: 'execute', stage: 1, target: d, heavy: true }); return true;
  }
  _executing(h) {
    const E = this.exec, X = TUNE.execute, G = this.G, d = E.target; E.t += h;
    if (!E.hit && E.t >= E.at) { E.hit = true; if (this.alive(d)) { d.poise = d.maxPoise; const r = this.hit(d, { source: this.self || 'player', team: 'player', dmg: Math.max(200, (d.maxHp || 60) * 4), poise: 60, type: 'pierce', kind: 'execute', reaction: 'execute', crit: false, heavy: true, push: 3, dir: E.dir, stop: 0.11, tejas: X.tejas, weapon: true }); if (r) { G.time.slow(X.slow, X.slowTime); G.player.heal?.(X.heal); try { G.fx?.burst?.('shatter', { pos: r.hit?.point || d.pos, dir: E.dir, scale: 1.3 }); } catch (e) { this._warn('fx.burst', e); } } } G.vajra?.setTrail?.(false); }
    if (E.t >= E.dur) { this.exec = null; if (!E.handle.done) E.handle.stop?.(0.18); }
  }

  // ---- frame ------------------------------------------------------------------------------------------------------------------------------------------------------------------
  fixedUpdate(h) {
    this.self; this._sweep(); for (let i = this.timers.length - 1; i >= 0; i--) { const t = this.timers[i]; if ((t.t -= h) <= 0 || !t.fn) { this.timers.splice(i, 1); try { t.fn?.(); } catch (e) { console.error('[combat] timer', e); } } }
    this._status(h); this._player(h); this._waves(h); this._projectiles(h); this.arena?.fixedUpdate(h);
    if (this.keys.size > 40) for (const [k, v] of this.keys) if (this.G.time.t - v.t > 2) this.keys.delete(k);
  }
  _status(h) {
    const P = TUNE.poise, B = TUNE.burn; this._busy++; try {
      for (let i = 0, n = this.list.length; i < n; i++) {
        const d = this.list[i], c = d._c; if (c.gone || d.team === 'prop') continue; c.quiet += h; if (c.stagger > 0 && (c.stagger -= h) <= 0) { c.stagger = 0; d.onStatus?.('stagger', false); this.G.events.emit('combat:status', { target: d, name: 'stagger', on: false }); } if (c.open > 0) c.open = Math.max(0, c.open - h); if (c.shock > 0) c.shock = Math.max(0, c.shock - h);
        if (c.quiet > P.delay && d.poise < d.maxPoise) d.poise = Math.min(d.maxPoise, d.poise + P.regen * h); if (!this.alive(d)) continue; if (this.rain > 0.4 && c.wet < 0.5 && d.team === 'asura') { this.setStatus(d, 'burn', 0); this.setStatus(d, 'wet', 1); }
        if (c.wet > 0 && (c.wet -= h) <= 0) { c.wet = 1e-6; this.setStatus(d, 'wet', 0); }
        if (c.burn > 0) { c.burn -= h; c.burnT -= h; if (c.burnT <= 0) { c.burnT += B.every; _e.copy(d.pos).y += (d.height || 1.7) * 0.55; this._hit({ source: c.by, dmg: B.dps * B.every, type: 'fire', poise: 0, tick: true, kind: 'burn', dir: UP }, d, null, _e, d.team === 'player' ? 'asura' : 'player'); } if (c.burn <= 0) { c.burn = 1e-6; this.setStatus(d, 'burn', 0); } }
      }
    } finally { this._busy--; } this._sweep();
  }
  /** Somebody means her harm: an enemy that knows she is there, or a demon in the ring. */
  get danger() { const B = this.G.boss; if (B?.fighting && B.active?.state === 'fight') return true; for (const d of this.list) if (d.team === 'asura' && AWAKE.has(d.state) && this.alive(d)) return true; return false; }
  /** Fights at the pace the player chose (accessibility.slowdown). The world and everybody in it slow down together; menus, voices, the camera's turning and the buttons keep real time. Eased, so nothing jerks. */
  _pace() { const T = this.G.time, k = this.cfg.pace, want = k < 1 && this.danger && !this.G.cine?.playing ? k : 1; if (T.pace === undefined || T.pace === want) { T.pace = want; return; } const s = (this.G.realDt || 1 / 60) * (want < T.pace ? 1.6 : 0.8); T.pace = T.pace < want ? Math.min(want, T.pace + s) : Math.max(want, T.pace - s); }
  update(dt) { this._pace(); edge(this.G); this._locking(dt); this.arena?.update(dt); if (this.hitboxes) this._draw(dt); }
  lateUpdate() { if (!this.G.vajra) this.postAnimation(); }
  /** Called by vajra.lateUpdate once the weapon sits in the hand for this frame. Without a vajra module we run it ourselves. */
  postAnimation() { if (this.G.time.dt > 0) this._sweepBlade(); }
  _draw(dt) {
    if (!this._lines) { this._lg = new THREE.BufferGeometry(); this._lg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6000 * 3), 3)); this._lines = new THREE.LineSegments(this._lg, new THREE.LineBasicMaterial({ color: 0xff4020, transparent: true, depthTest: false })); this._lines.frustumCulled = false; this._lines.layers.set(1); this.G.scene.add(this._lines); }
    const p = this._lg.attributes.position; let n = 0; const seg = (a, b) => { if (n < 5998) { p.setXYZ(n++, a.x, a.y, a.z); p.setXYZ(n++, b.x, b.y, b.z); } }, ringAt = (c, r, y, a0 = 0, a1 = Math.PI * 2) => { for (let i = 0; i < 24; i++) { const u = a0 + (a1 - a0) * i / 24, v = a0 + (a1 - a0) * (i + 1) / 24; seg({ x: c.x + Math.sin(u) * r, y: c.y + y, z: c.z + Math.cos(u) * r }, { x: c.x + Math.sin(v) * r, y: c.y + y, z: c.z + Math.cos(v) * r }); } };
    for (let i = this.hitboxes.length - 1; i >= 0; i--) { const q = this.hitboxes[i], s = q.s; if ((q.t += dt) > 0.15) { this.hitboxes.splice(i, 1); continue; } if (s.type === 'arc') { const a = Math.atan2(s.dir.x, s.dir.z), w = wide(s); for (const y of [0.1, 1.2]) ringAt(s.pos, reach(s), y, a - w, a + w); } else if (s.type === 'ring') ringAt(s.pos, s.r1, 0.1); else if (s.a) seg(s.a, s.b); else ringAt(s.pos, reach(s), 0); }
    for (const d of this.list) { ringAt(d.pos, d.radius || 0.4, 0.05); ringAt(d.pos, d.radius || 0.4, d.height || 1.7); } this._lg.setDrawRange(0, n); p.needsUpdate = true;
  }
  debugState() { const A = this.attack, s = this.self; return { targets: this.list.length, alive: this.list.filter((d) => d.team === 'asura' && this.alive(d)).length, attack: A ? `${A.id} ${A.t.toFixed(2)}` : null, chain: this.chain.next, guard: this.guard.on, balance: Math.round(this.guard.balance), lock: this.lockTarget?.id || null, exec: !!this.exec, player: s ? { wet: +s._c.wet.toFixed(1), burn: +s._c.burn.toFixed(1) } : null, ...Object.fromEntries(Object.entries(this.stats).map(([k, v]) => [k, Math.round(v)])), ...(this.arena ? { arena: this.arena.debugState() } : {}) }; }
}

// ================================================================================================================================================ ?arena=1
/** A flat floor, six clay targets with different habits, and one of everything the weapon can meet. For tuning and tests, never in the shipped flow. */
class Arena {
  constructor(G, C) { this.G = G; this.C = C; this.t = 0; this.dummies = []; this.props = []; }
  build() {
    const G = this.G, y = G.world ? 120 : 0, o = (this.origin = new THREE.Vector3(0, y, 0)), root = (this.root = new THREE.Group()); root.name = 'arena'; G.scene.add(root); const M = (n, c, r = 0.85) => (G.mat?.has?.(n) ? G.mat.get(n) : new THREE.MeshStandardMaterial({ color: c, roughness: r }));
    const floor = new THREE.BoxGeometry(60, 1, 60).translate(0, -0.5, 0), stone = M('sandstone_buff', 0xb79a72), wood = M('wood_old', 0x6b4a2f), clay = M('cracked_mud', 0x8a6a50); this.clay = clay;
    const solid = (g, x, yy, z, mat, surface, ry = 0) => { const m = new THREE.Mesh(g, mat); m.position.set(o.x + x, o.y + yy, o.z + z); m.rotation.y = ry; m.updateMatrixWorld(); m.castShadow = m.receiveShadow = true; root.add(m); G.physics?.addStatic(g, m.matrixWorld, { surface, id: 'arena', chapter: 1 }); return m; };
    solid(floor, 0, 0, 0, stone, 'stone'); solid(new THREE.BoxGeometry(8, 4.5, 0.8).translate(0, 2.25, 0), 0, 0, -14, stone, 'stone'); solid(new THREE.CylinderGeometry(0.22, 0.26, 3, 20).translate(0, 1.5, 0), 6, 0, -5, wood, 'wood'); solid(new THREE.BoxGeometry(0.9, 4.5, 0.9).translate(0, 2.25, 0), -7, 0, -4, stone, 'stone'); G.physics?.build?.({ sync: true });
    // position x,z, facing yaw, extras
    this.dummies = [['plain', 0, -3.2, 0, {}], ['plain2', 1.9, -4.2, 0, {}], ['back', -2.4, -4.4, Math.PI, {}], ['armoured', 4.4, -7.4, 0, { armour: 40, maxHp: 120 }], ['mover', -4.5, -8, 0, { move: 3 }], ['striker', 0, -8.5, 0, { strike: 2.6, maxHp: 160 }]].map((q) => this._dummy(...q));
    this._prop('bell', 3, 3, 0, 0.42, { vajra: 'bounce', surface: 'bronze' }, new THREE.LatheGeometry([[0.02, 0.62], [0.12, 0.6], [0.2, 0.5], [0.24, 0.25], [0.36, 0.04], [0.38, 0]].map(([a, b]) => new THREE.Vector2(a, b)), 32), M('bronze_aged', 0x8c6a3a, 0.45)); this._prop('rope', -4, 2, 2, 0.12, { vajra: 'through', surface: 'wood', height: 2.2 }, new THREE.CylinderGeometry(0.03, 0.03, 2.2, 8).translate(0, 1.1, 0), wood);
    this._prop('lever', -7, 0.8, 3, 0.25, { vajra: 'stick', surface: 'wood', height: 1.2 }, new THREE.CylinderGeometry(0.05, 0.07, 1.2, 10).translate(0, 0.6, 0), wood);
  }
  _dummy(id, x, z, yaw, x2) {
    const G = this.G, C = this.C, root = new THREE.Group(), pos = this.origin.clone().add(new THREE.Vector3(x, 0, z)), body = new THREE.Mesh(new THREE.CapsuleGeometry(0.3, 0.95, 8, 24).translate(0, 0.78, 0), this.clay), head = new THREE.Mesh(new THREE.SphereGeometry(0.15, 24, 16).translate(0, 1.6, 0.03), this.clay), nose = new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.12, 12).rotateX(Math.PI / 2).translate(0, 1.58, 0.2), this.clay);
    for (const m of [body, head, nose]) { m.castShadow = m.receiveShadow = true; root.add(m); } root.position.copy(pos); root.rotation.y = yaw; this.root.add(root);
    const d = { id: 'arena_' + id, team: 'asura', pos, home: pos.clone(), yaw, radius: 0.36, height: 1.75, hp: x2.maxHp || 90, maxHp: x2.maxHp || 90, alive: true, poise: 30, weight: 1, vel: new THREE.Vector3(), root, log: [], tilt: new THREE.Vector2(), tv: new THREE.Vector2(), back: 0, cd: x2.strike || 0, telegraph: 0, ...x2 };
    d.takeHit = (hit) => { d.log.push({ t: G.time.t, dmg: hit.dmg, kind: hit.kind, crit: hit.crit, reaction: hit.reaction, from: hit.from }); d.hp = Math.max(0, d.hp - hit.dmg); const s = 2.5 + Math.min(40, hit.poise) * 0.12, c = Math.cos(d.yaw), n = Math.sin(d.yaw); d.tv.x += (hit.dir.x * n + hit.dir.z * c) * s; d.tv.y -= (hit.dir.x * c - hit.dir.z * n) * s; d.vel.x += hit.dir.x * hit.push; d.vel.z += hit.dir.z * hit.push; if (hit.reaction === 'launch') d.vel.y = hit.lift; if (hit.reaction === 'stagger' || hit.reaction === 'launch' || hit.reaction === 'knockdown') d.telegraph = 0; const killed = d.hp <= 0 && d.alive; if (killed) { d.alive = false; d.back = 2.5; G.events.emit('enemy:death', { e: d, pos: d.pos }); } return { killed }; };
    return C.register(d);
  }
  _prop(id, x, y, z, r, o, g, mat) { const G = this.G, m = new THREE.Mesh(g, mat); const p = this.origin.clone().add(new THREE.Vector3(x, y, z)); m.position.copy(p); m.castShadow = true; this.root.add(m); const d = this.C.register({ id: 'arena_' + id, team: 'prop', pos: p, radius: r, height: r * 2, hp: Infinity, maxHp: Infinity, alive: true, root: m, rings: 0, ...o, takeHit: (h) => { d.rings++; d.swing = 1; if (id === 'bell') G.audio?.play?.('bell_small', { pos: p }); return { killed: false }; } }); this.props.push(d); return d; }
  fixedUpdate(h) {
    this.t += h; const C = this.C, o = this.origin, P = this.G.player; if (!this.placed && P?.teleport && this.t > 0.05) { this.placed = true; P.teleport(_a.copy(o).add(_b.set(0, 0, 2)).clone(), Math.PI); this.G.cam?.look?.(Math.PI, -0.13); } if (this.placed && P?.pos && P.pos.y < o.y - 20) this.placed = false; // whoever steps off the edge starts again
    for (const d of this.dummies) {
      if (!d.alive) { d.back -= h; if (d.back <= 0) { d.alive = true; d.hp = d.maxHp; d.poise = d.maxPoise; d.pos.copy(d.home); d.vel.set(0, 0, 0); d._c.armour = d.armour = d.id.endsWith('armoured') ? 40 : 0; } continue; }
      d.vel.y -= 20 * h; d.pos.addScaledVector(d.vel, h); if (d.pos.y <= o.y) { d.pos.y = o.y; d.vel.y = 0; const k = Math.exp(-7 * h); d.vel.x *= k; d.vel.z *= k; } if (d.move && !C.staggered(d)) d.pos.x = d.home.x + Math.sin(this.t * 0.9) * d.move; else if (d.pos.y === o.y && d.vel.lengthSq() < 0.05) d.pos.lerp(d.home, 1 - Math.exp(-0.8 * h));
      if (d.strike && !C.staggered(d) && this.G.player?.pos) { const p = this.G.player.pos, l = Math.hypot(p.x - d.pos.x, p.z - d.pos.z); if (l < 9 && !d.telegraph) { d.yaw = Math.atan2(p.x - d.pos.x, p.z - d.pos.z); } d.cd -= h; if (d.cd <= 0 && l < 2.6 && !d.telegraph) { d.telegraph = 0.55; this.G.events.emit('enemy:telegraph', { e: d, kind: 'melee', time: 0.55 }); } if (d.telegraph > 0) { d.telegraph -= h; if (d.telegraph <= 0) { d.telegraph = 0; d.cd = d.strike; d.last = C.strike({ source: d, team: 'asura', shape: { type: 'arc', pos: d.pos, dir: forward(d.yaw, new THREE.Vector3()), r: 2.3, angle: 1.7 }, dmg: 14, poise: 18, type: 'slash', kind: 'dummy' }); } } }
    }
  }
  update(dt) { for (const d of this.dummies) { d.tv.x += (-d.tilt.x * 90 - d.tv.x * 9) * dt; d.tv.y += (-d.tilt.y * 90 - d.tv.y * 9) * dt; d.tilt.x = clamp(d.tilt.x + d.tv.x * dt, -0.8, 0.8); d.tilt.y = clamp(d.tilt.y + d.tv.y * dt, -0.8, 0.8); d.root.position.copy(d.pos); d.root.rotation.set(d.tilt.x + (d.alive ? 0 : 1.4) - (d.telegraph > 0 ? 0.25 : 0), d.yaw, d.tilt.y, 'YXZ'); } for (const p of this.props) if (p.swing) { p.swing *= Math.exp(-1.2 * dt); p.root.rotation.z = Math.sin(this.t * 7) * 0.35 * p.swing; if (p.swing < 0.01) p.swing = 0; } }
  debugState() { return { hp: this.dummies.map((d) => Math.round(d.hp)), rings: this.props.map((p) => p.rings) }; }
}
