// The seven rivers. Nothing of this exists until someone calls it: chapter 4's release, the epilogue, the credits.
//
//   import { sevenRivers } from './rivers.js';                     const R = await sevenRivers(G, { chapter: 4 });      (or G.water.rivers({...}) from anywhere)
//   await R.release(26)      the jaws break open, water crosses the ring, falls from the rim on all sides, runs down past the stair of wind and fills the bed to the ashram in that many seconds
//   R.set(k)                 0 dry .. 1 everything running, at once (epilogue, credits, quick load)
//   R.falls                  [{ top, foot, height, width, course }] the free falls, for cameras, mist and sound        R.mouths  [{ pos, dir }] the seven jaws
//   R.reach(x, z)            seconds after release() at which the front passes there (Infinity where no river goes), for cutting a cinematic against it          R.arrival  the same for the ashram bank
//   R.bodies                 { jets[7], ring, courses[7], sarasvati, tributary }                                       R.remove()
//
// The courses are least-cost ways down the real terrain (16-way search on a 2 m grid, climbing forbidden, the stair and the temples kept clear), baked as plan lines below. Heights are taken from the
// terrain at load: levels are filled from the bottom up so that water never climbs and never hides under a sill, then a falling-body pass lets it leave the rock where the rock falls away faster.
import * as THREE from 'three';
import { SUMMIT, ZONES } from './layout.js';

/** Plan lines x,z,x,z..., one per mouth in the order of SUMMIT.mouthAngles. 1 and 2 end in 0; 0 ends in the Sarasvati below the baori, 3 to 6 along its upper reach. */
export const COURSES = [
  [-28,-528,-29.1,-512.5,-28.1,-502,-28.7,-497.3,-41.1,-464.9,-42.9,-447.1,-57.9,-410.7,-58.8,-402.2,-57.2,-388,-63.1,-364,-63.6,-340,-72.7,-312,-71.2,-302,-63.4,-286,-60.9,-278,-61.3,-252,-57.1,-230,-58.6,-220,-68.9,-200,-71,-192,-70.5,-184,-66.6,-166,-67.2,-142,-59.2,-116,-60.5,-107.8,-67,-94.9,-68,-86],
  [-42,-558,-49.1,-554,-54,-549.8,-65.8,-528.2,-69.2,-518.7,-69.4,-502,-72.1,-490.2,-69.7,-483.5,-64.5,-477.5,-49.8,-464,-42,-460],
  [-30,-588,-48.2,-583.8,-64,-574,-71.1,-566.5,-79.3,-550.7,-85.7,-536.2,-86.8,-529.3,-83.8,-518.7,-83.5,-508.7,-79.8,-502,-72,-494],
  [0,-602,12.2,-608,19.8,-609.8,30,-609.6,41.3,-615,46.7,-615,52,-612],
  [30,-588,44.2,-602,50,-605.8,56,-608],
  [42,-558,52.9,-568,86,-586],
  [28,-528,44,-520,50.6,-515.1,59.7,-492.2,62.3,-482.7,71.4,-468.2,81.3,-459.1,88.2,-450.2,104.9,-435.3,111.1,-426.7,116.8,-421.3,121.6,-414,158,-382,176.2,-364,194,-350,214,-328]
];
const INTO = [-1, 0, 0, -1, -1, -1, -1], clamp = (v, a, b) => Math.min(b, Math.max(a, v)), smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

/** Even stations along a plan line, rounded by a centripetal Catmull-Rom. */
function stations(P, step) {
  const C = new THREE.CatmullRomCurve3(P.map((q) => new THREE.Vector3(q[0], 0, q[1])), false, 'centripetal'), L = C.getLength(), n = Math.max(4, Math.round(L / step)); C.arcLengthDivisions = n * 4; C.updateArcLengths(); return C.getSpacedPoints(n).map((v) => ({ x: v.x, z: v.z }));
}
/** Surface heights for a line of stations. H(x, z) ground, depth of the water, half width per station. */
export function surfaceLine(S, H, { depth, width, start = null, speed = 2.5, endLevel = -1e9, fall = true }) {
  const n = S.length, ds = new Float32Array(n), lv = new Float32Array(n); for (let i = 1; i < n; i++) ds[i] = Math.hypot(S[i].x - S[i - 1].x, S[i].z - S[i - 1].z);
  for (let i = 0; i < n; i++) { const a = S[Math.max(0, i - 1)], b = S[Math.min(n - 1, i + 1)], l = Math.hypot(b.x - a.x, b.z - a.z) || 1, nx = -(b.z - a.z) / l, nz = (b.x - a.x) / l, w = width(i / (n - 1), S[i]); S[i].w = w; const h = []; for (let k = -3; k <= 3; k++) h.push(H(S[i].x + nx * w * k * 0.16, S[i].z + nz * w * k * 0.16)); h.sort((p, q) => p - q); lv[i] = h[2] + (typeof depth === 'function' ? depth(i / (n - 1)) : depth); S[i].bed = h[0]; }
  for (let k = 0; k < 2; k++) for (let i = 1, p = lv[0]; i < n - 1; i++) { const c = lv[i]; lv[i] = Math.max(Math.min(lv[i], (p + 2 * c + lv[i + 1]) / 4 + 0.15), (p + 2 * c + lv[i + 1]) / 4 - 0.25); p = c; }
  lv[n - 1] = Math.max(lv[n - 1], endLevel); for (let i = n - 2; i >= 0; i--) lv[i] = Math.max(lv[i], lv[i + 1] + 0.003 * ds[i + 1]);
  let y = start ?? lv[0], vy = 0, vx = speed, air = 0; S[0].y = y; S[0].steep = 0;
  for (let i = 1; i < n; i++) {
    const t = ds[i] / vx, yb = y - vy * t - 4.905 * t * t; if (fall && yb > lv[i] + 0.12) { vy += 9.81 * t; y = yb; air += ds[i]; S[i].air = true; } else { const sl = (y - lv[i]) / Math.max(ds[i], 0.01); y = lv[i]; vy = clamp(sl * vx, 0, 6); vx = clamp(vx + (speed * (1 + clamp(sl, 0, 1.5)) - vx) * 0.3, 1.5, 6); air = 0; }
    S[i].y = y; S[i].sp = clamp(Math.hypot(vx, vy), 1, 16);
  }
  for (let i = 0; i < n; i++) { const a = S[Math.max(0, i - 1)], b = S[Math.min(n - 1, i + 1)], h = Math.hypot(b.x - a.x, b.z - a.z) || 1, sl = (a.y - b.y) / h; S[i].steep = Math.max(smooth(0.35, 1.3, sl), S[i].air ? 0.85 : 0); } return S;
}

export async function sevenRivers(G, o = {}) {
  const T = G.world?.terrain; if (T && !T.river && T.ready) await T.ready; const H = (x, z) => (T?.heightAt ? T.heightAt(x, z) : 0), C = new THREE.Vector3(SUMMIT.x ?? ZONES.summit.x, ZONES.summit.y, SUMMIT.z ?? ZONES.summit.z), chapter = o.chapter ?? 4, R = { bodies: { jets: [], ring: null, courses: [], sarasvati: null, tributary: null }, falls: [], mouths: [], t: -1 }, B = R.bodies, all = [], W = (d) => { const b = G.world.water({ chapter, ...d }); all.push(b); return b; };
  // the great river first: the others need to know its level
  const line = (P, depth, k, sp, from = 0) => { const Q = P.slice(from).map((q) => [q[0], q[2]]), rows = P.slice(from), S = []; for (let i = 0; i < Q.length - 1; i++) { const a = rows[i], b = rows[i + 1], L = Math.hypot(b[0] - a[0], b[2] - a[2]), near = Math.hypot((a[0] + b[0]) / 2, ((a[2] + b[2]) / 2 + 250)) < 700, n = Math.max(1, Math.round(L / (near ? 4 : 11))); for (let j = 0; j < n; j++) { const t = j / n; S.push({ x: a[0] + (b[0] - a[0]) * t, z: a[2] + (b[2] - a[2]) * t, b: a[1] + (b[1] - a[1]) * t, w: (a[3] + (b[3] - a[3]) * t) * k }); } } const z = rows[rows.length - 1]; S.push({ x: z[0], z: z[2], b: z[1], w: z[3] * k });
    for (let k2 = 0; k2 < 3; k2++) for (let i = 1; i < S.length - 1; i++) { S[i].x = (S[i - 1].x + 2 * S[i].x + S[i + 1].x) / 4; S[i].z = (S[i - 1].z + 2 * S[i].z + S[i + 1].z) / 4; } let y = 1e9; for (const q of S) { y = Math.min(y - 0.0005, q.b + depth); q.y = y; q.sp = sp; q.steep = 0; } return S; };
  const river = T?.river ? line(T.river, o.depth ?? 1.35, 1.16, 1.7) : null, levelNear = (x, z) => { let d = 1e9, y = 0; for (const q of river || []) { const e = (q.x - x) ** 2 + (q.z - z) ** 2; if (e < d) { d = e; y = q.y; } } return y; };
  if (river) B.sarasvati = W({ kind: 'river', path: river, speed: 1.7, look: 'river', front: 0, ground: H, foam: 0.75, depth: 2, wave: [0.05, 0.05], segments: 16 });
  if (T?.tributary?.length > 2) { const S = line(T.tributary, 1.0, 1.12, 1.5), e = S[S.length - 1]; const y = levelNear(e.x, e.z); for (let i = S.length - 1, l = y; i >= 0 && S[i].y < l; i--) { S[i].y = l; l += 0.002; } B.tributary = W({ kind: 'river', path: S, speed: 1.5, look: 'river', front: 0, ground: H, foam: 0.7, segments: 12 }); }
  // seven ways down
  const wid = [[1.15, 3.6], [1.0, 2.2], [1.0, 2.2], [1.0, 2.0], [1.1, 2.0], [1.15, 2.4], [1.1, 3.2]], lines = [];
  for (const i of [0, 1, 2, 3, 4, 5, 6]) {
    const a = SUMMIT.mouthAngles[i], ca = Math.cos(a), sa = Math.sin(a), r = SUMMIT.mouthRadius, P = []; for (let k = 0; k < COURSES[i].length; k += 2) P.push([COURSES[i][k], COURSES[i][k + 1]]); P.unshift([C.x + ca * (r + 3.6), C.z + sa * (r + 3.6)], [C.x + ca * (r + 5.2), C.z + sa * (r + 5.2)]); // out through the back of the statue, over the rim
    const S = stations(P, i === 0 || i === 6 ? 2.2 : 1.5), e = P[P.length - 1], end = INTO[i] >= 0 ? near(lines[INTO[i]], e[0], e[1]).y : river ? levelNear(e[0], e[1]) : -1e9;
    surfaceLine(S, H, { depth: (u) => 0.28 + 0.25 * u, width: (u) => wid[i][0] + (wid[i][1] - wid[i][0]) * Math.pow(u, 0.7), start: C.y + 1.02, speed: 3.2, endLevel: end }); lines[i] = S;
    B.courses[i] = W({ kind: 'river', path: S, speed: 3.2, look: 'river', front: 0, ground: H, foam: 0.9, white: 1.1, depth: 0.6, wave: [0.07, 0.07], segments: 10, course: i });
    for (let k = 0; k < S.length; k++) if (S[k].air) { let j = k; while (j < S.length - 1 && S[j].air) j++; const h = S[Math.max(0, k - 1)].y - S[j].y; if (h > 1.6) R.falls.push({ top: new THREE.Vector3(S[k].x, S[k].y, S[k].z), foot: new THREE.Vector3(S[j].x, S[j].y, S[j].z), height: h, width: S[j].w * 2, course: i, v: 0 }); k = j; }
    const d = new THREE.Vector3(-ca, 0, -sa), p = new THREE.Vector3(C.x + ca * (r - 3.5), C.y + 2.0, C.z + sa * (r - 3.5)); /* over the lower teeth, as wide as the jaw */ R.mouths.push({ pos: p, dir: d }); const J = (y, width, speed, foam, steep) => W({ kind: 'fall', pos: p.clone().setY(C.y + y), dir: [d.x, d.z], width, height: y + 0.1, speed, front: 0, foam, white: 0.3, steep }); B.jets[i] = J(2.0, 2.5, 6.4, 0.5, 0.8); (B.strands ||= []).push([i, J(2.25, 1.4, 7.3, 0.75, 0.95)], [i, J(1.75, 3.4, 4.5, 0.4, 0.7)]); // a gush and not a sheet: the body of it, a torn crest thrown further, a skirt that spills over the teeth
  }
  for (const f of R.falls) { let best = 1e9; for (const q of B.courses[f.course].samples) { const d = (q.x - f.foot.x) ** 2 + (q.z - f.foot.z) ** 2; if (d < best) { best = d; f.v = q.v; } } }
  B.ring = W({ kind: 'pool', pos: [C.x, C.y - 0.35, C.z], radius: 32.0, level: C.y - 0.35, depth: 0.4, look: 'clear', wave: [0.02, 0.022], edgeFoam: 0.1, wet: 0.08, caustics: 0.5 }); B.ring.hidden = true;
  const plan = (sec) => { const Q = []; B.jets.forEach((b, i) => Q.push([b, i * 0.035 * sec, 0.05 * sec])); for (const [i, b] of B.strands || []) Q.push([b, i * 0.035 * sec, 0.05 * sec]); B.courses.forEach((b, i) => { const t0 = (0.03 + 0.03 * i) * sec; b.release0 = t0; const main = INTO[i] >= 0 ? 0.2 : i === 0 ? 0.5 : i === 6 ? 0.34 : 0.14; Q.push([b, t0, main * sec]); }); if (B.sarasvati) Q.push([B.sarasvati, 0.2 * sec, 0.8 * sec]); if (B.tributary) Q.push([B.tributary, 0, 0.5 * sec]); return Q; };
  const BANK = river ? river.findIndex((q) => q.z > -130 && Math.abs(q.x) < 6) : -1, bankV = BANK >= 0 ? B.sarasvati.samples[BANK].v : 0, mist = [];
  /** Metres of the great river filled at fraction u of its time: it reaches the ashram bank at u = 0.9, then runs on to the horizon. */
  const great = (u) => { const L = B.sarasvati.length + 12, a = bankV + 60; return u < 1 ? a * Math.pow(u, 0.85) : Math.min(L, a + (u - 1) * L * 0.5); };
  const spray = () => { const fx = G.fx; if (!fx?.attach) return; for (const f of R.falls) { if (f.h || B.courses[f.course].front < f.v) continue; try { f.h = fx.attach('waterfall_mist', f.foot, { scale: clamp(f.height * 0.16, 0.7, 2.6), radius: f.width * 0.5 }); mist.push(f.h); } catch { f.h = { stop() {} }; } } for (const [i, m] of R.mouths.entries()) if (!m.h && B.jets[i].front > B.jets[i].length * 0.8) { try { m.h = fx.attach('waterfall_mist', m.pos.clone().addScaledVector(m.dir, 3.9).setY(C.y), { scale: 0.8 }); mist.push(m.h); } catch { m.h = { stop() {} }; } } };
  R.step = (t) => { const Q = R.q; if (!Q) return; let busy = false; for (const [b, t0, d] of Q) { const u = (t - t0) / d; if (b === B.sarasvati) { b.front = u <= 0 ? 0 : great(u); if (b.front < b.length + 12) busy = true; } else { b.front = clamp(u, 0, 1) * (b.length + 12); if (u < 1) busy = true; } }
    if (t > R.sec * 0.06) { const r = B.ring; r.hidden = false; const k = smooth(R.sec * 0.06, R.sec * 0.3, t); r.level = C.y - 0.35 + 0.495 * k; r.agitate = Math.max(r.agitate, 0.25 * (1 - k) + 0.02); } spray(); if (t >= R.sec && R.done) { R.done(R); R.done = null; } if (!busy) R.q = null; };
  R.release = (sec = 26) => new Promise((ok) => { R.sec = sec; R.q = plan(sec); R.t = 0; R.done = ok; for (const b of all) if (b !== B.ring) b.front = 0; for (const [i, m] of R.mouths.entries()) G.water?.later?.(i * 0.035 * sec, () => { G.fx?.burst?.('release_burst', { pos: m.pos, dir: m.dir, scale: 0.8 }); G.events?.emit?.('river:mouth', { i, pos: m.pos }); }); G.events?.emit?.('river:release', { sec }); });
  R.set = (k = 1) => { R.q = null; R.done = null; for (const b of all) if (b !== B.ring) b.front = k >= 1 ? b.length + 12 : k * (b.length + 12); B.ring.hidden = !(k > 0); B.ring.setLevel(C.y - 0.35 + 0.495 * smooth(0, 0.3, k)); spray(); return R; };
  R.reach = (x, z) => { const s = R.sec || 26, E = plan(s); let t = Infinity; for (const [b, t0, d] of E) { const q = G.water?.station?.(b, x, z); if (!q) continue; if (b === B.sarasvati) t = Math.min(t, t0 + d * Math.pow(q.v / (bankV + 60), 1 / 0.85)); else t = Math.min(t, t0 + d * q.v / (b.length + 12)); } return t; };
  Object.defineProperty(R, 'arrival', { get: () => (river && BANK >= 0 ? R.reach(river[BANK].x, river[BANK].z) : Infinity) });
  R.remove = () => { R.q = null; for (const b of all) b.remove(); for (const m of mist) m.stop?.(); const L = G.water?.rivs; if (L) { const i = L.indexOf(R); if (i >= 0) L.splice(i, 1); } }; (G.water.rivs ||= []).push(R); return R;
}
function near(S, x, z) { let d = 1e9, b = S[0]; for (const q of S) { const e = (q.x - x) ** 2 + (q.z - z) ** 2; if (e < d) { d = e; b = q; } } return b; }
