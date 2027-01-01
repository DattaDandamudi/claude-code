// The stair of wind: sixteen flights, the landings between them, and the mountain that closes in on it and opens again. Order of a climb: a crack in the rock, a long slope with the whole valley behind it,
// a steep flight up to a terrace that hides what is on it, a second crack, and then the crest with nothing on either side.
import { LEG, FLIGHTS, WIDE, TERRACE, LEDGE, at, ctx } from './plan.js';

const PI = Math.PI;
export function stair(K) {
  const R = K.r; for (const [i, s, run, a, b] of FLIGHTS) K.flight(LEG[i], s, run, a, b, WIDE);
  const D = (i, s0, s1, w, y, o) => K.deck(LEG[i], s0, s1, -w, w, y, o);
  // The second paving of a corner ends where the head of the flight below begins: it used to lie over the top steps, and she ran into its edge, knee high, and stood still.
  // It has dice of its own, and the throws of the longer one are still spent first: nothing else on the mountain moves.
  const E = (i, was, s0, ...a) => { const { r, masonry, box } = K; K.masonry = K.box = () => null; D(i, was, ...a); K.masonry = masonry; K.box = box; K.r = r.fork(i); D(i, s0, ...a); K.r = r; };
  // ---- built landings. Corners are two pavings that meet, one a finger higher than the other
  D(0, 10.0, 14.5, 3.6, 15.0); D(0, 19.5, 26.6, 3.8, 17.7); D(1, -3, 2.9, 3.8, 17.726, { walls: 'lr' });
  D(1, 7.7, 11.9, 3.5, 20.8); D(1, 16.9, 20.9, 3.5, 23.95); D(1, 25.9, 35.6, 5.0, 27.1, { name: 'first terrace' }); E(2, -5, -2.35, 4.3, 4.6, 27.126, { walls: 'lr', name: 'first terrace' });
  D(2, 9.3, 11.4, 3.3, 30.33); D(2, 16.4, 18.5, 3.3, 33.57);
  D(3, 11.1, 13.2, 3.3, 39.55); D(3, 18.05, 20.2, 3.3, 42.3); D(3, 25.0, 34.0, 4.5, 45.05, { name: 'fourth corner' }); E(4, -4.4, -1.4, 3.3, 4.5, 45.076, { walls: 'lr', name: 'fourth corner' });
  D(4, 8.1, 10.35, 3.6, 48.0); D(4, 15.15, 17.4, 3.6, 50.95); D(4, 22.2, 28.4, 4.0, 53.9); D(5, -3, 3.3, 4.0, 53.926, { walls: 'lr' });
  D(5, 8.3, 13.7, 4.3, 56.95, { name: 'last landing' }); D(5, 18.5, 24.5, 4.6, 60.03, { name: 'arrival', walls: 'flr' });
  foot(K); slope(K); terrace(K); crack(K); ledge(K); crest(K); arrival(K); hem(K);
}
/** Where she may not go (rails.js) there has to be something that says so. Measured with a ray every half metre: these stretches beside the stair lay open. leg, side, from, to */
const OPEN = [[0, -1, 5.5, 16], [0, -1, 17.5, 23.5], [0, 1, 14, 24], [1, -1, 2.5, 6], [1, -1, 10, 15.5], [1, -1, 21, 25.5], [1, 1, 0.5, 7], [1, 1, 10.5, 16.5], [1, 1, 19, 25.5], [2, -1, 4, 7.5], [2, -1, 11.5, 16], [2, -1, 18.5, 22.5], [2, 1, -2.5, 3.5], [2, 1, 8.5, 16], [2, 1, 21.5, 23.5],
  [3, -1, 10, 18], [3, 1, 9, 16], [3, 1, 20.5, 24.5], [4, -1, -0.5, 6.5], [5, -1, 0.5, 2.4], [5, 1, 0.5, 2.4], [5, -1, 22, 24.4], [5, 1, 22, 26]];
/** The title looks across here (game/story/vista.js, TITLE[4]): nothing higher than a knee. */
const low = (i, e, s) => i === 2 && e < 0 && s > 3 && s < 9;
function hem(K) {
  // on both sides of every flight's foot a fallen stone: the way is between them
  for (const [i, s] of FLIGHTS) if (i || s > 9) for (const e of [-1, 1]) { const gap = i === 4 && s > 9 && s < 11 && e > 0, k = K.r.range(0.6, 0.72) * (low(i, e, s + 1) ? 0.55 : 1), [x, z] = spot(i, s + 1.0 + (gap ? 1.1 : 0) + K.r() * 0.2, e * (3.15 + 1.45 * k)); K.g('nature/' + K.r.pick(['boulder_a', 'boulder_a', 'boulder_c']), x, z, LEG[i].yaw + (K.r() - 0.5) * 0.5, { scale: [k, k * K.r.range(0.95, 1.3), k], sink: 0.2, tint: K.tone(0.12, [0.56, 0.60, 0.67]) }); K.rocks(...spot(i, s + 0.1, e * 4.2), 3, 0.5, { s: 0.7, big: 0 }); }
  const R = K.r, w = [5.4, 4.6, 4.4, 4.4, 4.2, 5.0]; for (const [i, e, a, b] of OPEN) for (let s = a, big = R() < 0.5; s < b + 0.3; big = R() < 0.35 ? big : !big) { // fallen from above, and nobody had a reason to clear it away
    if (low(i, e, s)) big = false; const k = (big ? R.range(0.74, 1.02) : R.range(0.5, 0.66)) * (low(i, e, s) ? 0.7 : 1), d = 1.05 * k, [x, z] = spot(i, s + d * 0.8, e * (w[i] + 0.45 + d * 0.55 + R() * 0.25)); K.g('nature/' + R.pick(big ? ['boulder_a', 'boulder_c', 'boulder_b'] : ['boulder_b', 'boulder_d', 'boulder_a']), x, z, R() * 6.28, { scale: [k, k * R.range(0.85, 1.25), k], sink: 0.28 * k, tilt: [R() * 0.3 - 0.15, R() * 0.3 - 0.15], tint: K.tone(0.12, [0.56, 0.60, 0.67]) });
    if (R() < 0.35) { const [p, q] = spot(i, s + 0.3, e * (w[i] - 0.1)); K.rocks(p, q, 3, 0.5, { s: 0.7, big: 0 }); } if (R() < 0.3) { const [p, q] = spot(i, s + 0.6, e * (w[i] + 0.1)); K.tufts(p, q, 2, 0.5); } s += d * 1.75;
  }
  // beside the last flights what is left of a wall, so that the eye runs up it into the sky
  const wall = (s0, s1, e, gaps) => K.parapet(spot(5, s0, e * 5.45), spot(5, s1, e * 5.45), (t) => K.y(...spot(5, s0 + t, e * 5.45)) - 0.12, { h: 0.8, gaps }); wall(2.8, 11.6, -1, [[3.1, 3.7]]); wall(13.8, 19.8, -1, [[2.0, 2.5]]); wall(4.2, 8.4, 1, []); wall(13.8, 18.4, 1, [[2.8, 3.4]]);
}
/** A cliff piece beside a leg, its good side to the stair. */
const flank = (K, i, s, u, id, { turn = 0, ...o } = {}) => { const F = typeof i === 'number' ? LEG[i] : i, k = -Math.sign(u), [x, z] = at(F, s, u); return K.cliff(id, x, z, Math.atan2(F.r[0] * k, F.r[1] * k) + turn, o); };
const spot = (F, s, u) => at(typeof F === 'number' ? LEG[F] : F, s, u);
/** Stones and dead grass where a wall meets the ground. */
function skirt(K, i, s0, s1, u, n, { s = 1, big = 0.45, r = 1.1 } = {}) { for (let k = 0; k < n; k++) { const q = s0 + (s1 - s0) * (k + 0.5 + (K.r() - 0.5) * 0.6) / n, [x, z] = spot(i, q, u * (1 + (K.r() - 0.5) * 0.25)); K.rocks(x, z, 4, r, { s, big }); if (K.r() < 0.55) K.tufts(x, z, 3, 1.2); if (K.r() < 0.3) K.scree(x, z, 0.5 + K.r() * 0.4); } }

// ------------------------------------------------------------------------------------------------------------ leg 0: out of the temple, into the rock
function foot(K) {
  flank(K, 0, 7.5, 10.2, 'cliff_c', { s: [0.95, 0.9, 1], turn: -0.25 }); flank(K, 0, 18, 10.6, 'cliff_a', { s: [1, 1.05, 1], turn: 0.12 });
  flank(K, 0, 5, -12.4, 'cliff_d', { s: [1, 0.95, 1], turn: 0.3 }); flank(K, 0, 13.8, -9.6, 'cliff_c', { s: [0.9, 0.82, 1], turn: 0.1 }); flank(K, 0, 22.5, -10.8, 'cliff_b', { s: [1, 1.2, 1], turn: -0.2 });
  { const [x, z] = spot(0, 1.2, 4.3); K.cairn(x, z, 1.15); } { const [x, z] = spot(0, 1.0, -4.5); K.cairn(x, z, 0.8); K.lamps(x + 0.7, z + 0.5, 4, 0.35, { lit: 0.8, light: { color: { kelvin: 2650 }, intensity: 0.6 } }); /* the plain lamp colour painted the whole foot of the stair red */ }
  { const [x, z] = spot(0, 12.9, 2.9); K.cairn(x, z, 0.8, 15.0); } { const [x, z] = spot(0, 24.6, 3.0); K.cairn(x, z, 1.05, 17.7); K.lamps(x - 0.9, z + 0.3, 3, 0.25, { y: 17.71, lit: 1 }); }
  skirt(K, 0, 3, 19, 4.9, 4); skirt(K, 0, 3, 19, -4.9, 4); skirt(K, 0, -3, 1, 7.5, 2); for (const [s, u, k] of [[14, 6.0, 1], [6, -6.4, 0.9]]) { const [x, z] = spot(0, s, u); K.scree(x, z, k); }
}
// ------------------------------------------------------------------------------------------------------------ leg 1: the long slope, with the valley behind it
function slope(K) {
  const Y = 27.1; flank(K, 1, 5, 10.9, 'cliff_b', { s: [1, 1.1, 1], turn: -0.15 }); flank(K, 1, 15, 11.6, 'cliff_d', { s: [1, 0.85, 1] }); flank(K, 1, 6.5, -11.2, 'cliff_a', { s: [1, 0.9, 1], turn: 0.1 }); flank(K, 1, 16, -12.5, 'cliff_d', { s: [0.9, 0.62, 1], turn: -0.2 });
  for (const [s, u, k] of [[20.5, 7.6, 1.1], [23.6, 8.3, 0.9], [22.5, -10.5, 1.0], [23.0, -12.8, 1.3]]) { const [x, z] = spot(1, s, u); K.g('nature/boulder_c', x, z, K.r() * 6.28, { scale: k, sink: 0.5 * k, tint: K.tone(0.1, [0.6, 0.6, 0.64]) }); }
  skirt(K, 1, 1, 26, 4.8, 5); skirt(K, 1, 1, 18, -4.8, 4);
  // ---- the first terrace: a little tower-shrine somebody carried up here stone by stone, split by lightning since; its lamp is not out
  const S = (ctx.shrine = spot(1, 32.2, 7.1)), face = Math.atan2(-LEG[1].r[0], -LEG[1].r[1]), F = LEG[1]; K.deck(F, 29.3, 35.1, 5.0, 10.1, Y + 0.32, { walls: 'flrb', name: 'shrine' }); K.p('shikhara_small', S[0], Y + 0.30, S[1], face, { scale: [0.72, 0.60, 0.72], tint: [0.40, 0.42, 0.47] });
  { const c = spot(1, 32.2, 4.1); K.lamps(c[0], c[1], 5, 0.5, { y: Y + 0.03, lit: 0.8 }); const g = spot(1, 30.2, 4.3); K.cairn(g[0], g[1], 0.75, Y); K.p('rubble_b', ...[...spot(1, 29.0, 5.6)].flatMap((v, i) => (i ? [Y - 0.05, v] : [v])), 0.6, { scale: 0.8, tint: [0.62, 0.64, 0.7] }); }
  flank(K, 1, 32, 15.4, 'cliff_c', { s: [1.15, 1.05, 1], turn: 0.1 }); flank(K, 1, 41.5, 4.0, 'cliff_a', { s: [1.15, 1.0, 1], turn: -1.35 }); flank(K, 1, 42, -6.9, 'cliff_a', { s: [0.85, 0.66, 1], turn: 1.25, sink: 0.9, tilt: [0.05, -0.11] });
  for (const [s, u, k, id] of [[38.4, -3.4, 0.85, 'boulder_c'], [38.0, -6.2, 1.15, 'boulder_a'], [37.6, 1.4, 0.8, 'boulder_d'], [38.6, 3.6, 1.0, 'boulder_c']]) { const [x, z] = spot(1, s, u); K.g('nature/' + id, x, z, K.r() * 6.28, { scale: k, sink: 0.3 * k, tint: K.tone(0.1, [0.6, 0.6, 0.64]) }); }
  { const [x, z] = spot(1, 35.2, -2.4); K.cairn(x, z, 1.25, Y); K.rocks(x + 1.3, z - 0.8, 4, 0.8, { y: Y, s: 0.7, big: 0 }); }
  const e = (s, u) => spot(1, s, u); K.parapet(e(26.1, -4.8), e(29.3, -4.8), Y, { h: 0.34 }); K.parapet(e(29.3, -4.8), e(34.9, -4.8), Y, { h: 0.72, gaps: [[3.7, 5.6]] }); // low at first: the title picture looks over it
}
// ------------------------------------------------------------------------------------------------------------ leg 2 and the terrace of the fight
function terrace(K) {
  flank(K, 2, 6.5, 9.9, 'cliff_a', { s: [0.95, 1.1, 1], turn: 0.1 }); flank(K, 2, 16, 11.4, 'cliff_c', { s: [1, 0.95, 1], turn: -0.15 }); // the left is open: there the whole slope falls away to the temple
  for (const [s, u, id, k] of [[7.2, -7.0, 'boulder_c', 0.95], [12.6, -7.7, 'boulder_a', 1.15], [18.6, -7.2, 'boulder_c', 1.05], [22.3, -8.0, 'boulder_a', 1.3], [1.5, -8.0, 'boulder_a', 0.9]]) { const [x, z] = spot(2, s, u); K.g('nature/' + id, x, z, K.r() * 6.28, { scale: k, sink: 0.35 * k, tint: K.tone(0.1, [0.6, 0.6, 0.64]) }); }
  skirt(K, 2, 4, 24, 4.6, 4); skirt(K, 2, 4, 24, -4.8, 5); { const [x, z] = spot(2, 10.4, -2.7); K.cairn(x, z, 0.7, 30.33); } { const [x, z] = spot(2, 17.5, 2.7); K.cairn(x, z, 0.75, 33.57); }
  // ---- eighteen by fourteen metres, clean in the middle
  const T = TERRACE, Y = T.y, t = (s, u) => at(T, s, u); K.deck(T, T.v0, T.v1, -T.w, T.w, Y, { walls: 'flr', name: 'terrace', worn: 0.012 });
  K.parapet(t(T.v0 + 0.25, -8.75), t(T.v1 + 1.4, -8.75), Y, { h: 0.9, gaps: [[3.2, 5.0], [10.6, 12.6]] }); K.parapet(t(T.v0 + 0.25, -8.6), t(T.v0 + 0.25, -3.7), Y, { h: 0.9, gaps: [[1.2, 1.9]] }); K.parapet(t(T.v0 + 0.25, 3.7), t(T.v0 + 0.25, 8.6), Y, { h: 0.9 });
  K.parapet(t(T.v0 + 0.4, 8.75), t(T.v0 + 4.4, 8.75), Y, { h: 0.9 }); K.parapet(t(T.v1 - 3.6, 8.75), t(T.v1 + 0.6, 8.75), Y, { h: 0.9, gaps: [[2.9, 3.6]] }); // between them nothing: that is where he goes by
  for (const [s, u] of [[T.v1 - 0.7, -4.4]]) { const [x, z] = t(s, u); K.p('kit_baori/bell_post', x, Y, z, T.yaw + (u > 0 ? 0.2 : -0.1), { tint: [0.9, 0.9, 0.95] }); }
  // what stood round it once: four pillars, one of them still whole
  for (const [s, u, id, yaw, k, rot] of [[5.2, -7.5, 'pillar_turned', 0.1, 0.86], [5.6, 7.3, 'broken_pillar_a', 0.7, 0.95], [-6.6, -7.3, 'broken_pillar_a', 2.1, 0.9], [-6.9, 7.2, 'broken_pillar_b', 1.9, 0.9]]) { const [x, z] = t(s, u); K.p(id, x, Y - 0.02, z, T.yaw + yaw, { scale: k, tint: [0.62, 0.65, 0.72], ...(rot ? { rot } : {}) }); }
  for (const [s, u] of [[6.6, -4.6], [7.0, 5.0], [-7.2, -6.0]]) { const [x, z] = t(s, u); K.rocks(x, z, 4, 0.8, { y: Y, s: 0.55, big: 0 }); } { const [x, z] = t(5.9, -6.1); K.lamps(x, z, 4, 0.35, { y: Y + 0.01, lit: 0.7 }); }
  flank(K, T, 11.6, -11.4, 'cliff_b', { s: [1, 1.15, 1], turn: 0.55 }); flank(K, T, -1, -16.5, 'cliff_d', { s: [1.1, 0.7, 1], turn: PI, top: 35.2 }); flank(K, T, -9.5, -14, 'cliff_a', { s: [1, 0.7, 1], turn: PI, top: 34.6 });
  // the two rocks he comes out of and goes into
  flank(K, T, -12.2, 13.6, 'cliff_a', { s: [1.0, 1.0, 1], turn: -0.55 }); flank(K, T, 12.6, 13.2, 'cliff_c', { s: [1.0, 1.0, 1], turn: 0.5 }); { const [x, z] = spot(T, -7.6, 11.2); K.g('nature/boulder_a', x, z, 0.7, { scale: 1.3, sink: 0.3 }); } { const [x, z] = spot(T, 8.0, 11.0); K.g('nature/boulder_c', x, z, 2.1, { scale: 1.2, sink: 0.3 }); }
}
// ------------------------------------------------------------------------------------------------------------ leg 3: the second crack in the rock
function crack(K) {
  flank(K, 3, 14.5, 9.2, 'cliff_c', { s: [1, 0.95, 1], turn: 0.15 }); flank(K, 3, 24, 10.4, 'cliff_a', { s: [1, 1.15, 1], turn: -0.25 }); flank(K, 3, 14.5, -9.6, 'cliff_a', { s: [0.95, 1.1, 1], turn: 0.2 }); flank(K, 3, 22.5, -11.6, 'cliff_b', { s: [0.85, 0.72, 1], turn: -0.5 });
  skirt(K, 3, 7, 24, 4.7, 4); skirt(K, 3, 7, 22, -4.7, 4); { const [x, z] = spot(3, 12.1, 2.7); K.cairn(x, z, 0.8, 39.55); } { const [x, z] = spot(3, 19.0, -2.7); K.cairn(x, z, 0.7, 42.3); K.lamps(x + 0.8, z, 2, 0.2, { y: 42.31, lit: 1 }); }
  // from here one can already see the ledge, and there is no way up to it but the stair: the old wall on that side still stands
  K.parapet(spot(3, 18.1, -3.25), spot(3, 20.1, -3.25), 42.3, { h: 0.95 });
  // the fourth corner reaches forward beside the last flight: a built shoulder, so that nobody who climbs over the side stones ends in a hole
  K.deck(LEG[3], 20.28, 25.02, -5.0, -3.04, 45.045, { walls: 'flr', name: 'shoulder' }); K.parapet(spot(3, 20.45, -4.8), spot(3, 25.0, -4.8), 45.04, { h: 0.9 }); K.parapet(spot(3, 20.5, -4.6), spot(3, 20.5, -3.3), 45.04, { h: 0.9 });
}
// ------------------------------------------------------------------------------------------------------------ the ledge
function ledge(K) {
  const L = LEDGE, Y = L.y, l = (s, u) => at(L, s, u); K.deck(L, 1, L.s1, -L.w, L.w, Y + 0.03, { walls: 'blr', name: 'ledge', skip: (x, z, s, u) => s > 10.6 && Math.abs(u) > 2.7 });
  flank(K, L, 15.2, 0.6, 'cliff_d', { s: [1.05, 1, 1], turn: PI / 2, top: Y - 1.1 }); flank(K, L, 6, 7.2, 'cliff_b', { s: [0.9, 0.85, 0.9], turn: PI, top: Y - 0.5 }); // what it stands on, seen from below
  // somebody has kept a lamp here: a small lotus base to set it on, a cairn, a little wall against the wind
  { const [x, z] = l(8.9, -2.5); K.p('kit_statues/lotus_pedestal', x, Y + 0.02, z, 0.4, { scale: [0.62, 0.5, 0.62], tint: [0.5, 0.52, 0.56] }); } { const [x, z] = l(11.0, 2.2); K.cairn(x, z, 1.3, Y + 0.02); K.lamps(x + 0.6, z - 0.9, 4, 0.4, { y: Y + 0.04, lit: 0.8 }); }
  K.parapet(l(3.0, -3.65), l(10.4, -3.65), Y + 0.02, { h: 1.25, gaps: [[5.0, 6.2]] }); K.parapet(l(8.2, 3.6), l(10.6, 3.6), Y + 0.02, { h: 0.5 }); K.parapet(l(11.9, -2.5), l(11.9, 2.5), Y + 0.02, { h: 0.42, gaps: [[1.2, 3.4]] });
  flank(K, L, 7, -9.2, 'cliff_c', { s: [1, 0.72, 1], turn: 0.2 }); { const [x, z] = l(3.4, -2.9); K.rocks(x, z, 4, 0.6, { y: Y + 0.02, s: 0.5, big: 0 }); K.tufts(x, z, 3, 0.5, Y + 0.02); }
  { const [x, z] = l(5.6, -2.6); K.at('nature/dead_tree_b', x - 0.2, z - 1.9, 1.2, undefined, { scale: 0.8, tint: [0.55, 0.55, 0.6] }); }
}
// ------------------------------------------------------------------------------------------------------------ leg 4: the crest. Wind, and a wall just high enough to trip over
function crest(K) {
  const y = (s) => 44 + 0.3557 * s, e = (s, u) => spot(4, s, u), line = (s0, s1, u, o) => K.parapet(e(s0, u), e(s1, u), (t) => K.y(...e(s0 + t, u)) - 0.15, o);
  line(3.2, 23, 5.0, { h: 0.95, gaps: [[5.6, 8.0], [11.6, 12.2]] }); line(3.6, 9.2, -5.2, { h: 0.9, gaps: [[2.2, 3.0]] }); line(16.5, 22, -5.3, { h: 0.9, gaps: [[3.6, 4.2]] });
  // shelters on the windward side: whoever built them knew how long a person can stand here
  for (const s of [9.2, 16.3]) { const w = s > 12 ? 50.95 : 48.0, a = e(s - 1.05, -3.25), b = e(s + 1.05, -3.25); K.parapet(a, b, w, { h: 1.55, thick: 0.3, name: 'shelter' }); const [x, z] = e(s + 0.55, -2.5); K.lamps(x, z, 2, 0.18, { y: w + 0.01, lit: 1 }); }
  { const [x, z] = e(13.1, -5.4); K.cairn(x, z, 1.6); } { const [x, z] = e(2.0, -5.3); K.cairn(x, z, 1.2); } { const [x, z] = e(22.8, 3.3); K.cairn(x, z, 0.9, 53.9); }
  flank(K, 4, 6, 12.5, 'cliff_a', { s: [1.1, 1, 1], turn: PI, top: 43.2 }); flank(K, 4, 15, 12.6, 'cliff_c', { s: [1.1, 1, 1], turn: PI, top: 46.6 }); flank(K, 4, 24, 12.8, 'cliff_b', { s: [1.1, 1, 1], turn: PI, top: 50.3 });
  flank(K, 4, 11, -11.6, 'cliff_d', { s: [1, 0.9, 1], top: 49.6 }); flank(K, 4, 21.5, -11.2, 'cliff_b', { s: [1, 1.1, 1], turn: 0.1, top: 55.4 }); flank(K, 4, 30.5, -9.4, 'cliff_c', { s: [0.9, 0.8, 1], turn: -0.5, sink: 1.5 });
  skirt(K, 4, 4, 21, 4.1, 4, { s: 0.8, big: 0.2, r: 0.7 }); skirt(K, 4, 4, 21, -6.4, 5, { s: 1.1 }); void y;
}
// ------------------------------------------------------------------------------------------------------------ leg 5: what is left of a gate, and the sky
function arrival(K) {
  const Y = 56.95, e = (s, u) => spot(5, s, u), F = LEG[5]; for (const [s, u, id, k, yaw, rot] of [[11.9, -3.7, 'pillar_turned', 1.05, 0.05], [11.9, 3.7, 'broken_pillar_a', 1.15, 0.4], [9.2, 3.5, 'broken_pillar_b', 0.85, 0.5]]) { const [x, z] = e(s, u); K.p(id, x, Y - 0.02, z, F.yaw + yaw, { scale: k, tint: [0.6, 0.63, 0.7], ...(rot ? { rot } : {}) }); }
  { const [x, z] = e(12.9, 6.6); K.p('beam_6', x, K.y(x, z) + 0.1, z, 0.9, { rot: [0.14, F.yaw + 0.7, 0.1], tint: [0.6, 0.63, 0.7] }); } { const [x, z] = e(10.6, -6.2); K.g('kit_baori/broken_ring_b', x, z, 1.1, { sink: 0.25, tilt: [0.25, 0.1] }); }
  for (const s of [-1, 1]) { const [x, z] = e(20.0, 5.0 * s); K.p('kit_baori/bell_post', x, 59.7, z, F.yaw + 0.1 * s, { scale: 1.1 }); const [a, b] = e(20.9, 4.0 * s); K.lamps(a, b, 3, 0.3, { y: 60.04, lit: 1 }); }
  { const [x, z] = e(10.3, -3.1); K.lamps(x, z, 3, 0.25, { y: Y + 0.01, lit: 1 }); } skirt(K, 5, 3, 19, 5.4, 4, { s: 0.9 }); skirt(K, 5, 3, 19, -5.6, 4, { s: 0.9 });
  flank(K, 5, 8, 13.0, 'cliff_d', { s: [1.1, 1, 1], turn: PI, top: 54.4 }); flank(K, 5, 17, 13.4, 'cliff_a', { s: [1.1, 1, 1], turn: PI, top: 57.6 }); flank(K, 5, 5.5, -11.5, 'cliff_a', { s: [0.9, 0.55, 1], turn: 0.25 }); flank(K, 5, 15, -13.5, 'cliff_d', { s: [1.05, 0.75, 1], turn: 0.15 });
}
