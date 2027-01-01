// The queen's pavilion. Five storeys at the foot of the north wall; the one at -12 is the gallery the road runs through, and it is dark until somebody brings fire.
import { PAV, FLOOR } from './plan.js';
import { RED } from './kit.js';

const GOLD = [1, 0.56, 0.24]; // lamplight that has met plaster once
export const GAL = { y: -12, z: -207.0, wall: -208.75, ceil: -8.34, rest: [7.4, -11.38, -206.1], serpent: [0, -12, -208.5] };
export function pavilion(K, ctx) {
  const W = K.W, y = GAL.y, red = [1.18, 0.84, 0.66], L = ctx.lamps;
  // the two side panels stand clear of the pilasters behind them
  ctx.murals = { serpent: K.p('kit_statues/serpent_relief', 0, y + 0.02, GAL.wall + 0.28, 0, { scale: 0.865, tint: red }), indra: K.p('kit_statues/indra_relief', -7.5, y + 0.02, GAL.wall + 0.46, 0, { scale: 0.69, tint: red }) };
  K.p('kit_statues/dvarapala_relief', 7.5, y + 0.02, GAL.wall + 0.44, 0, { scale: 0.86, tint: red });
  // lamps nobody has filled since the queen: bowls along the foot of the wall, brass from the beams. Agneya wakes them
  for (let i = 0; i < 9; i++) L.add('mural', -2.7 + i * 0.675, y + 0.02, GAL.wall + 1.02 + 0.16 * Math.cos(i * 0.8 - 3.2), { I: 1.1, r: 7, s: 2.8, size: 0.11 }); for (let i = 0; i < 4; i++) { L.add('mural', -8.5 + i * 0.66, y + 0.02, GAL.wall + 1.0, { I: 0.9, r: 6, s: 2.6, size: 0.1 }); L.add('mural', 6.5 + i * 0.66, y + 0.02, GAL.wall + 1.0, { I: 0.8, r: 6, s: 2.6, size: 0.1 }); }
  L.group('mural').soft = 0.42; // two dozen small flames in one room: each keeps its pool, and together they do not drown the reliefs
  ctx.brass = []; for (const [x, z] of [[-3.6, -205.4], [3.6, -205.4], [-10, -205.4], [10, -205.4]]) { const h = K.p('kit_temple/lamp_hanging', x, GAL.ceil - 1.6, z, x, { collide: false, tint: [1, 1, 1] }); ctx.brass.push(h); for (let i = 0; i < 5; i++) { const a = i / 5 * 6.283 + x; L.add('mural', x + Math.sin(a) * 0.17, GAL.ceil - 1.52, z + Math.cos(a) * 0.17, { dish: false, I: 0.9, r: 8, size: 0.06, glow: i < 2 }); } }
  // what was left behind
  K.p('kit_ashram/pots_a', -11.1, y + 0.02, -208.0, 0.4); K.p('kit_ashram/manuscripts', 3.9, y + 0.02, -208.1, 0.2); K.p('kit_ashram/baskets', 10.9, y + 0.02, -208.0, 2.1); K.p('kit_ashram/cot', 10.6, y + 0.02, -202.65, 1.5); K.rubble(-10.6, -202.0, y + 0.02, 3, 0.5, { s: 0.35, collide: false }); K.weeds(-4.4, -208.3, y + 0.02, 3, 0.4, ['nature/fern_a'], [0.6, 0.6, 0.5], 0.4);
  // other storeys, seen from across the well or walked by the curious
  K.p('kit_ashram/pots_b', -6.9, -8 + 0.02, -209.6, 1); K.p('kit_ashram/pots_a', 8.6, -4 + 0.02, -204.9, 2.2); K.p('kit_ashram/water_trough_dry', -9.4, -4 + 0.02, -208.3, 0.1, { tint: RED }); K.p('kit_ashram/pots_b', 3.4, -16 + 0.02, -206.0, 2); K.p('kit_ashram/pots_a', -10.3, -20 + 0.02, -205.9, 0.2);
  for (const [x, yy, z] of [[-10.8, -8, -210.3], [9.8, -8, -210.5], [0.4, -16, -206.3], [10.4, -20, -206.2], [-11, -4, -210.6], [11, -4, -210.7]]) K.rubble(x, z, yy + 0.02, 3, 0.6, { s: 0.38, collide: false });
  // the house is a lantern: every room that has a lamp in it glows back from its ceiling and its rear wall, and the pillars stand dark against it. Some rooms have none. The gallery waits for her fire
  for (const [yy, h, z, r] of [[-24, 2.1, -203.5, 3.5], [-20, 2.2, -203.6, 3.4], [-16, 2.2, -203.6, 3.4], [-12, 2.3, -205.2, 4.2], [-8, 2.2, -206.3, 4.4]]) for (let i = -3; i <= 3; i++) { const dark = K.r() < (yy === -24 ? 0 : 0.22); if (dark && yy !== -12) continue; L.fill.push({ x: i * 3.43 + (K.r() - 0.5) * 0.5, y: yy + h, z: z + (K.r() - 0.5) * 0.4, r, I: (1.1 + K.r() * 1.5) * (yy === -24 ? 0.75 : yy === -12 ? 0.42 : 1), f: K.r() * 40, k: 0, on: yy === -12 ? () => ctx.stage?.gallery && (ctx.pool?.level ?? -30) < yy : () => (ctx.pool?.level ?? -30) < yy + 0.3 }); }
  ctx.galleryGlow = W.light({ type: 'point', pos: [0, y + 2.3, -205.6], color: GOLD, intensity: 12, radius: 12, flicker: 0.35, priority: 14, source: 0.5, on: false });
  // the lamp to rest at
  const [rx, ry, rz] = GAL.rest; K.p('kit_statues/lotus_pedestal', rx, y + 0.02, rz, 0, { scale: [0.7, 0.78, 0.7], tint: red }); ctx.rest = rest(K, ctx, 0, [rx, ry, rz]);
  // the arcade at the foot has no floor in the collision of its piece: whoever looks at the pots in there must not fall out of the world
  K.solid([-12.6, 12.6, FLOOR - 1.2, FLOOR + 0.01, -209, -200.2], { id: 'ch2.arcade' }); void PAV;
}
/** A larger bowl on a stand. Kneel, and it gives back what was lost. */
export function rest(K, ctx, i, [x, y, z]) {
  const G = K.G; K.p('kit_temple/diya', x, y, z, i * 2, { scale: 3.6, collide: false, tint: [1, 1, 1] }); const L = G.world.light({ type: 'diya', color: [1, 0.42, 0.14], pos: [x, y + 0.13, z + 0.08], intensity: 2.6, radius: 9, size: 0.15, priority: 1.2 }); (ctx.rests ||= []).push(L);
  G.world.interact({ id: 'ch2.rest.' + i, pos: [x, y, z], radius: 1.9, key: 'act.rest', once: false, facing: false, onUse: () => { G.player?.heal?.(999); G.player?.addTejas?.(60); L.set({ intensity: 6 }); ctx.stage?.after(1.6, () => L.set({ intensity: 2.6 })); G.audio?.play?.('bell_small', { pos: new G.THREE.Vector3(x, y, z), gain: 0.5 }); } }); return L;
}
