// What four hundred years and one drought have left on the ledges: sand, fallen stone, offerings, roots. And the pillars of fire, and the stones that say where not to go.
import { SIDE, at, wallD, FLOOR, PILLARS, MODULES } from './plan.js';
import { RED } from './kit.js';
import { rest } from './pavilion.js';
import { Sand } from './sand.js';
import { makeRng } from '../../../core/rng.js';

export function dress(K, ctx) {
  const R = K.r, G = K.G, S = (s, u, d, y, len, dep, h) => { const [x, z] = at(s, u, d); R(); R(); if (s === 'S' && d > 30 && Math.abs(u) - len / 2 < 3.5) ctx.sand.blot(x, z + 0.4, 1.5, 0.7, 0.03, 0.1, ctx.top); else ctx.sand.drift(x, y, z, SIDE[s], len, dep, h); }; // the gateway has no wall to lean on
  // ---- the three pillars on the way down (the fourth stands on the floor already)
  for (const p of PILLARS) if (p.level < 6) { K.p('lamp_pillar', p.pos[0], p.pos[1] + 0.02, p.pos[2], 0, { tint: [1.0, 0.98, 0.94] }); }
  // somebody still fills three small ones at the foot of each: that is how one finds them from across the well
  for (const p of PILLARS) { const sx = -Math.sign(p.pos[0]), sz = -Math.sign(p.pos[2] + 185); for (const [a, b] of [[0.2, 0.86], [0.66, 0.66], [0.86, 0.2]]) ctx.lamps.add('niche', p.pos[0] + sx * a, p.pos[1] + 0.02, p.pos[2] + sz * b, { s: 3.2, size: 0.13, I: 2.6, r: 9 }); }
  // ---- stones that fell from the rim: one ledge is closed by them, and there she has to step down
  { const [x, z] = at('E', -17.6, 22.6), y = -12; K.p('kit_temple/broken_pillar_b', x + 0.1, y, z + 0.2, 0.35, { scale: [1.0, 1.15, 1.25], tint: RED }); K.p('kit_temple/broken_pillar_a', x + 0.45, y, z - 1.1, 1.9, { scale: 0.92, tint: RED }); K.rubble(x - 0.3, z + 1.3, y, 5, 0.9, { s: 0.85 }); K.rubble(x + 0.2, z - 0.4, y + 0.55, 3, 0.7, { s: 0.7, collide: false }); K.solid([21.2, 23.9, y, y + 2.3, z - 0.8, z + 0.9]); 
    // what slid over the edge lies below as two steps: four metres of wall become a drop one can take, and not climb back
    K.p('kit_temple/broken_pillar_b', 20.62, -16, -205.2, 1.62, { scale: [0.86, 1.28, 0.9], tint: RED, collide: false }); K.rubble(20.5, -205.9, -14.9, 3, 0.35, { s: 0.55, collide: false }); K.rubble(20.55, -203.9, -16, 4, 0.4, { s: 0.62, collide: false }); K.rubble(19.6, -205.6, -16, 4, 0.5, { s: 0.5, collide: false }); K.solid([19.95, 21.25, -16, -14.5, -206.2, -204.3]); K.solid([19.95, 21.25, -16, -15.25, -204.3, -203.55]);
    for (const [lx, lz] of [[21.5, -206.1], [21.5, -205.2], [21.5, -204.3]]) ctx.lamps.add('way', lx, -11.98, lz, { I: 1.4, s: 2.6 }); for (const [lx, lz] of [[19.1, -203.2], [19.05, -202.2]]) ctx.lamps.add('way', lx, -15.98, lz, { I: 1.4, s: 2.6 }); }
  // three broad slabs at the side of the last flights, each a step higher: no one has to hunt for the first tread with water at her heels
  for (let i = 0; i < 4; i++) R(); // (the dice below fall as they always did)
  for (const a of [-1, 1]) for (const [x0, x1, h] of [[15.02, 15.78, 0.22], [15.78, 16.44, 0.49], [16.44, 17.06, 0.76]]) { K.W.place('kit_baori/rim_edge_5', { pos: [a * (x0 + x1) / 2, -8 + h - 0.045, -209.84], scale: [(x1 - x0) / 5 * 1.03, 1, 0.2], tint: RED, collide: false }); K.solid([a * (x0 + x1) / 2 - (x1 - x0) / 2, a * (x0 + x1) / 2 + (x1 - x0) / 2, -8.02, -8 + h, -210.1, -209.6]); }
  // ---- sand in every corner the wind reaches, thinner the deeper one goes
  for (const m of MODULES) { if (m.side === 'N' && m.tier > 0 && Math.abs(m.u) < 12) continue; const lvl = m.tier + 1, k = 1 - lvl / 7.5; if (lvl === 6) { if (R.chance(0.6)) S(m.side, m.u + (R() - 0.5) * 3, m.d - 0.02, FLOOR, 2 + R() * 3.5, 0.5 + R() * 0.7, 0.06 + R() * 0.12); continue; } if (m.kind !== 'F' && R.chance(0.55 * k + 0.25)) S(m.side, m.u, m.d, m.y, 1.8 + R() * 2.6, 0.5 + R() * 0.9, 0.08 + R() * 0.26 * k); if (m.kind === 'F') for (const a of [-1, 1]) if (R.chance(0.35 * k + 0.1)) S(m.side, m.u + a * 5, m.d, m.y, 1.2 + R() * 1.6, 0.5 + R() * 0.6, 0.06 + R() * 0.2 * k); }
  for (const s of ['W', 'E', 'S']) for (let i = 0; i < 7; i++) S(s, -26 + i * 8.6 + R() * 3, 32.52, 0.04, 2.5 + R() * 4, 0.6 + R() * 1.1, 0.12 + R() * 0.3);
  ctx.sand.mesh(K, 'ch2-sand');
  // ---- rubble, crumbs, weeds, offerings
  const ledge = (s, u, lvl, d = 1.9) => { const [x, z] = at(s, u, wallD(lvl) + d); return [x, -4 * lvl, z]; };
  for (const [s, u, l, n, r, k] of [['W', -21.5, 1, 4, 0.7, 0.5], ['W', 0, 1, 3, 0.6, 0.45], ['W', 12, 2, 5, 0.8, 0.6], ['W', -15, 2, 3, 0.6, 0.4], ['W', -6, 3, 3, 0.6, 0.45], ['E', 14, 1, 4, 0.8, 0.55], ['E', -3, 2, 4, 0.7, 0.5], ['E', 5.2, 3, 4, 0.6, 0.5], ['E', 9.6, 4, 3, 0.6, 0.45], ['E', -9.8, 5, 4, 0.7, 0.5], ['S', 9.8, 1, 3, 0.7, 0.45], ['S', -15, 2, 4, 0.8, 0.5], ['S', 5, 3, 3, 0.6, 0.4], ['W', 9.9, 4, 4, 0.6, 0.5], ['S', -9.8, 5, 3, 0.5, 0.45], ['W', 0, 5, 3, 0.6, 0.45]]) { const [x, y, z] = ledge(s, u, l); K.rubble(x, z, y, n, r, { s: k, collide: false }); }
  for (let i = 0; i < 70; i++) { const s = R.pick(['W', 'E', 'S', 'S', 'W', 'E']), l = R.int(1, 5), half = wallD(l) - 1, [x, y, z] = ledge(s, (R() * 2 - 1) * half, l, 1.2 + R() * 1.1); if (R.chance(0.6)) K.crumbs(x, z, y, 0.35 + R() * 0.5); else K.weeds(x, z, y, 2 + R.int(0, 2), 0.35, l > 3 ? ['nature/fern_a', 'nature/grass_green_a'] : ['nature/grass_dry_a', 'nature/grass_dry_b'], l > 3 ? [0.5, 0.6, 0.45] : [0.8, 0.74, 0.62], l > 3 ? 0.42 : 0.55); }
  for (const [s, u, l, r] of [['W', 17.5, 1, 1], ['E', -16, 1, 2], ['S', -20.5, 1, 3], ['W', -12.3, 3, 0.4], ['E', 14.2, 2, 5]]) { const [x, y, z] = ledge(s, u, l, 1.4); K.p('nature/roots_a', x, y - 0.05, z, r, { scale: 0.5, collide: false, tint: [0.6, 0.5, 0.42] }); }
  // offerings: pots and baskets where the flights land, flowers before the niches of the lowest ledge
  for (const [s, u, l, id, r] of [['S', -7.6, 1, 'pots_a', 1], ['W', -24.3, 1, 'pots_b', 2.4], ['W', 8.2, 3, 'baskets', 0.3], ['E', 0.2, 2, 'pots_b', 4], ['E', 12.1, 4, 'pots_a', 2], ['S', 12.2, 4, 'baskets', 1.1], ['W', -7.9, 5, 'pots_a', 5]]) { const [x, y, z] = ledge(s, u, l, 2.0); K.p('kit_ashram/' + id, x, y + 0.01, z, r, { scale: 0.9 }); }
  for (let i = 0; i < 26; i++) { const s = R.pick(['W', 'E', 'S']), [x, z] = at(s, (R() * 2 - 1) * 13, 14.9 + R() * 0.8); K.p('nature/flower_a', x, FLOOR + 0.02, z, R() * 6.28, { scale: 0.35 + R() * 0.3, collide: false, tint: [1.2, 0.62, 0.2] }); }
  // ---- the floor: clean in the middle, silt and fallen things against the walls
  for (const [x, z, n, r, s] of [[-13.9, -171.2, 5, 0.9, 0.6], [13.8, -171.4, 4, 0.8, 0.55], [14.3, -198.6, 4, 0.7, 0.5], [-14.2, -198.9, 5, 0.8, 0.6], [-14.6, -184.4, 3, 0.5, 0.45]]) K.rubble(x, z, FLOOR, n, r, { s, collide: false }); K.p('kit_temple/broken_pillar_b', -13.9, FLOOR, -201.2, 0.12, { scale: 0.85, tint: [0.72, 0.56, 0.44] });
  // what the mouths still weep, and what the pool leaves as it sinks: black water in the hollows of the slabs, a mirror for every lamp
  const wet = new Sand(makeRng(4111)); for (const [x, z, a, b, t] of [[-11.9, -172.4, 2.3, 1.2, 0.3], [3.6, -174.5, 2.1, 0.75, 0.05], [-4.2, -172.9, 1.7, 0.9, -0.2], [7.6, -171.6, 2.2, 1.0, 0.15], [0.6, -170.9, 1.4, 0.6, 0.1], [-11.6, -181.5, 1.1, 2.5, 0.1], [-10.6, -189.4, 0.9, 1.8, -0.1], [11.7, -179.4, 1.1, 2.2, 0.05], [10.8, -190.6, 1.2, 1.9, 0.2], [-6.2, -197.9, 2.5, 0.9, 0.05], [4.9, -196.6, 2.1, 0.85, -0.1], [-0.6, -198.9, 1.6, 0.6, 0], [-12.6, -197.5, 2.6, 0.5, 0], [12.6, -197.5, 2.6, 0.5, 0], [-12.6, -172.5, 2.6, 0.45, 0], [12.6, -172.5, 2.6, 0.5, 0]]) wet.puddle(x, z, a, b, t, FLOOR + 0.004); wet.mesh(K, 'ch2-puddles', [0.088, 0.066, 0.049], true);
  for (const s of [-1, 1]) K.p('kit_statues/makara_head', s * 5.2, FLOOR + 0.02, -200.03, 0, { scale: 0.8, tint: [0.66, 0.6, 0.5] }); // two makaras look at the water from the foot of the pavilion, each against its pier: cut heads, flat behind
  // a lamp at the foot of the stairs, a lamp by the torana
  K.p('kit_statues/lotus_pedestal', -6.9, 0.04, -153.2, 0, { scale: [0.7, 0.78, 0.7], tint: RED }); rest(K, ctx, 1, [-6.9, 0.66, -153.2]); K.p('kit_statues/lotus_pedestal', 14.2, FLOOR + 0.02, -170.8, 0, { scale: [0.7, 0.78, 0.7], tint: [0.7, 0.62, 0.5] }); rest(K, ctx, 2, [14.2, FLOOR + 0.63, -170.8]);
}
