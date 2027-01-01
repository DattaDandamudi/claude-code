// Where things stand on Trikakud. Metres; north is -z. The stair is six legs between seven corners (world/layout.js, PATHS.windstair); a point on it is (leg, s, u):
// s metres along the leg, u metres to the right of its middle line. Terrain under a leg is one even ramp, so flights stand proud of it at their heads and the landings are built out on masonry.
import { PATHS, ZONES, SUMMIT } from '../../layout.js';

export const ctx = { G: null, live: [] }; // filled by build, emptied on the next build
const P = PATHS.windstair;
/** Six legs: o start, d direction, r right hand, L length, yaw of a module whose way up is local -z. */
export const LEG = P.slice(0, -1).map((a, i) => { const b = P[i + 1], dx = b[0] - a[0], dz = b[2] - a[2], L = Math.hypot(dx, dz), d = [dx / L, dz / L]; return { o: [a[0], a[2]], d, r: [-d[1], d[0]], L, yaw: Math.atan2(-d[0], -d[1]), face: Math.atan2(d[0], d[1]), y0: a[1], y1: b[1] }; });
export const at = (i, s, u = 0) => { const l = typeof i === 'number' ? LEG[i] : i; return [l.o[0] + l.d[0] * s + l.r[0] * u, l.o[1] + l.d[1] * s + l.r[1] * u]; };
/** A frame of its own: origin, and the way it looks. */
export const frame = (x, z, dx, dz) => { const L = Math.hypot(dx, dz), d = [dx / L, dz / L]; return { o: [x, z], d, r: [-d[1], d[0]], L: 0, yaw: Math.atan2(-d[0], -d[1]), face: Math.atan2(d[0], d[1]) }; };

/** leg, s at the foot, run, height at the foot, height at the head */
export const FLIGHTS = [
  [0, 4.6, 5.5, 12.85, 15.0], [0, 14.2, 5.4, 15.0, 17.7],
  [1, 2.6, 5.2, 17.7, 20.8], [1, 11.6, 5.4, 20.8, 23.95], [1, 20.6, 5.4, 23.95, 27.1],
  [2, 4.0, 5.4, 27.1, 30.33], [2, 11.1, 5.4, 30.33, 33.57], [2, 18.2, 5.4, 33.57, 36.8],
  [3, 6.0, 5.2, 36.8, 39.55], [3, 12.95, 5.2, 39.55, 42.3], [3, 19.9, 5.2, 42.3, 45.05],
  [4, 3.0, 5.2, 45.05, 48.0], [4, 10.05, 5.2, 48.0, 50.95], [4, 17.1, 5.2, 50.95, 53.9],
  [5, 3.0, 5.4, 53.9, 56.95], [5, 13.2, 5.4, 56.95, 60.0],
];
export const WIDE = 1.2; // the stair module is 5 m wide; a pilgrims' way is a little more

const mid = (a, b) => [a.d[0] + b.d[0], a.d[1] + b.d[1]];
/** The terrace of the fight, half way: eighteen metres by fourteen, flush with the mountain at its back, four metres proud at its front. */
export const TERRACE = { ...frame(P[3][0], P[3][2], ...mid(LEG[2], LEG[3])), y: 36.8, v0: -8.2, v1: 6.3, w: 9 };
TERRACE.arena = { x: at(TERRACE, -1)[0], y: 36.8, z: at(TERRACE, -1)[1], r: 9.4 };
/** The quiet ledge: it leaves the fourth corner and looks back south over everything. */
export const LEDGE = { ...frame(-16.2, -477.4, -0.80, 0.60), y: 45.06, s1: 12.2, w: 3.9 };
LEDGE.stand = at(LEDGE, 9.6, 0.2); LEDGE.look = [0.0, 13, -230];
export const TOP = { x: ZONES.summit.x, y: ZONES.summit.y, z: ZONES.summit.z, r: SUMMIT.ringOuter, mouthR: SUMMIT.mouthRadius, mouths: SUMMIT.mouthAngles };
export const ARENA = { shape: 'circle', x: TOP.x, y: TOP.y, z: TOP.z, r: TOP.r };
/** Checkpoints: feet and heading. */
export const CP = {
  start: { pos: [0, 12.02, -384], yaw: Math.PI }, terrace: { pos: [...at(2, 1.2)].flatMap((v, i) => (i ? [27.13, v] : [v])), yaw: LEG[2].face }, held: { pos: [at(TERRACE, 3)[0], 36.82, at(TERRACE, 3)[1]], yaw: LEG[3].face },
  ledge: { pos: [at(LEDGE, 2)[0], 45.08, at(LEDGE, 2)[1]], yaw: LEDGE.face }, summit: { pos: [0, 60.05, -531], yaw: Math.PI }, after: { pos: [0, 60.1, -540], yaw: 0 }, rain: { pos: [0, 60.05, -527], yaw: 0 },
};
/** On a flight the side stones are the edge; between flights it is the landing and a little of the slope beside it. Otherwise one climbs over the stones and sits in a hole behind them. */
export const HALF = [5.4, 4.6, 4.4, 4.4, 4.2, 5.0], ENDS = [[-6, 24], [-2, 33], [-4, 26], [0, 32], [-2, 27], [-2, 26]];
const NECK = { 1: [1.2, 1.7], 2: [1.3, 0.6], 3: [1.1, 0] }; // on these legs the stones at a flight's head and foot leave pockets behind them: metres after a head and before a foot where the landing is no wider than the stair
const WAY = LEG.flatMap((_, i) => { const out = [], F = FLIGHTS.filter((f) => f[0] === i), [na, nb] = NECK[i] || [0, 0]; let s = ENDS[i][0], head = false;
  for (const [, a, run] of F) { const s1 = head ? s + na : s, e = a + 0.35, e1 = head ? e - 0.35 - nb : e; if (s1 > s) out.push([i, s, s1, 3.5]); if (e1 > s1 - 0.1) out.push([i, s1 - 0.1, e1, head && na ? 3.85 : HALF[i]]); if (e1 < e) out.push([i, Math.min(e1, s1) - 0.1, e, 3.5]); out.push([i, a, a + run, 2.95]); s = a + run - 0.15; head = true; }
  if (i === 5) { out.push([i, s, 24.4, 4.3]); s = 24.3; } // the arrival stands 0.6 m proud of the slope: beside it, behind the bell posts, was a pocket nobody got out of
  out.push([i, s, ENDS[i][1], HALF[i]]); return out; });
/** Ground where she may walk: capsules along the legs [leg, half width from s0 to s1], boxes in a frame [frame, s0, s1, half], and the ring. Rocks and walls say it to the eye; rails.js keeps her honest. */
export const WALK = {
  legs: WAY,
  boxes: [[TERRACE, -7.9, 9, 8.7], [LEDGE, -4, 11.9, 3.3]], ring: [TOP.x, TOP.z, 33.5], court: [-40, 40, -388.5],
};
