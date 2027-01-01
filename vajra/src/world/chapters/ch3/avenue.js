// The processional stair: ruined elephants in pairs, dead lamp towers, and at the top of everything the gate-tower with the moon behind it.
// Read from below it is three pictures: the climb (tight, between podiums), the terrace (open, where the skirmish is), the last flight (the tower fills the sky).
import { AV } from './plan.js';

export function avenue(K, ctx) {
  const { G } = K, r = K.r, T = K.T, g = (x, z) => T.heightAt(x, z), S = [-1, 1], out = ctx.avenue = { towers: [] };
  // ---- stairs and the podiums that hold them
  AV.flights.forEach(([z, y], i) => {
    K.p('stair_grand_9', 0, y, z - 1.35, 0); const upper = i > 4, half = upper ? 10.2 : 9;
    for (const s of S) { // stepped podium: one step per flight, so the elephants climb with her
      const top = y + 1.5 + (upper && i < 7 ? 0 : 0), x0 = s * 4.5, x1 = s * half; K.block(x0, x1, z - 2.7, z, top, Math.min(y, g(x1 + s, z) - 0.2, g(x1, z) - 0.2)); }
  });
  // ---- landing where she starts
  K.floor(-AV.low.half, AV.low.half, AV.low.z1, AV.low.z0, AV.low.y); for (const s of S) { K.run('plinth_3', [s * 9.05, AV.low.z0], [s * 9.05, AV.low.z1], 0, [s, 0], { n: 1 }); K.run('parapet_3', [s * 8.5, AV.low.z0], [s * 8.5, AV.low.z1], 1.5, [s, 0], { n: 1 }); }
  // ---- the terrace: clean floor, things to hide behind at the rim
  const t = AV.terrace, H = t.half; K.floor(-H, H, t.z1, t.z0, t.y);
  for (const s of S) {
    K.block(s * 9, s * H, t.z0 - 1.2, t.z0, t.y, 2.6); // south retaining wall, outside the stair podium
    for (const y of [6, 4.5]) K.run('plinth_3', [s * (H - 0.45), t.z0], [s * (H - 0.45), t.z1], y, [s, 0], { skip: (i, x, z) => g(x + s, z) > y + 1.45 });
    K.run('parapet_3', [s * (H - 0.5), t.z0 - 0.3], [s * (H - 0.5), t.z1 + 0.3], t.y, [s, 0], { skip: (i) => s < 0 && i === 2 }); // one length has gone over the edge on the west
    K.run('parapet_3', [s * 5.0, t.z0 - 0.5], [s * (H - 0.9), t.z0 - 0.5], t.y, [0, 1]);
    K.run('parapet_3', [s * 10.2, t.z1 + 0.2], [s * H, t.z1 + 0.2], t.y, [0, -1]);
  }
  K.p('parapet_3', -15.6, 5.0, -246.6, 1.2, { rot: [0.5, 1.9, 0.25] }); K.rubble(-15.4, -245.2, g(-15.4, -245.2), 5, 1.4);
  // ---- upper stair, forecourt
  const u = AV.top; K.floor(-u.half, u.half, -265.4, u.z0, u.y); K.as('gate', () => K.floor(-2.1, 2.1, -277.3, -265.4, u.y)); // through the gate
  for (const s of S) { K.run('parapet_3', [s * (u.half - 0.5), u.z0], [s * (u.half - 0.5), -265.3], u.y, [s, 0]); K.run('plinth_3', [s * (u.half - 0.45), u.z0], [s * (u.half - 0.45), -265.3], 10.55, [s, 0]); K.run('parapet_3', [s * 10.4, u.z0 - 0.4], [s * u.half, u.z0 - 0.4], u.y, [0, 1], { n: 1 }); K.block(s * 10.2, s * u.half, -261.8, -260.6, u.y, 9); }

  // ---- the outer wall: what is left of it runs out from the foot of the stair on both sides and ends in the rocks
  for (const s of S) {
    const Z = -222.3; K.run(['wall_niche_3', 'wall_3', 'wall_3'], [s * 9.9, Z], [s * 24.9, Z], -0.1, [0, 1], { skip: (i) => i === (s < 0 ? 3 : 1) || i === 4 }); K.run('parapet_3', [s * 9.9, Z], [s * 15.9, Z], 4.4, [0, 1], { skip: (i) => s > 0 && i === 1 });
    const gaps = s < 0 ? [20.4, 23.4] : [14.4, 23.4]; for (const x of gaps) { K.rubble(s * x, Z + 0.2, g(s * x, Z) - 0.1, 8, 1.5, { s: 1.5 }); K.p('wall_3', s * x, -2.6 - (x > 20 ? 0.8 : 0), Z - 0.1, 0, { rot: [0.05, 0, 0.06 * s] }); }
    for (const [x, zz, k, id] of [[27.0, -222.8, 2.3, 'a'], [31.5, -221.9, 2.6, 'c'], [36.4, -223.0, 2.4, 'b'], [41.2, -222.2, 2.7, 'a'], [46.5, -223.4, 2.7, 'c'], [52, -222.4, 3.0, 'b'], [58, -223.6, 3.0, 'a']]) K.p('nature/boulder_' + id, s * x, g(s * x, zz) - 0.5, zz, r() * 6.28, { scale: k, tint: [0.5, 0.52, 0.56] });
    K.weeds(s * 12, Z + 1.2, g(s * 12, Z + 1), 6, 2.2); K.weeds(s * 21, Z + 1.4, g(s * 21, Z + 1), 6, 2.4);
  }
  // ---- the gate-tower
  K.tag = 'gate';
  K.p('gopuram', 0, 12, -271, 0, { tint: [1, 1, 1] }); for (const s of S) { K.p('kit_statues/dvarapala_relief', s * 3.55, u.y, -264.45, 0, { scale: [1.05, 1.05, 1], tint: K.stone(0.05, 0.36) }); K.lamps(s * 3.5, -263.45, u.y, 6, 0.55, 0.5); }
  K.run(['wall_niche_3', 'wall_3'], [-37.4, -272], [-10.2, -272], 12, [0, 1]); K.run(['wall_3', 'wall_niche_3'], [10.2, -272], [37.4, -272], 12, [0, 1]); K.run('parapet_3', [-37.4, -272], [-10.2, -272], 16.5, [0, 1], { skip: (i) => i === 3 }); K.run('parapet_3', [10.2, -272], [37.4, -272], 16.5, [0, 1], { skip: (i) => i === 5 || i === 6 });

  K.tag = 'ave';
  // ---- elephants: six pairs, each broken in its own way. Pair three is where she hears what the sound is.
  const E = (x, y, z, rot, o = {}) => K.p('kit_statues/elephant_guard', x, y, z, rot, { scale: 1.12, tint: K.stone(0.08), ...o });
  E(-6.6, 1.5, -226.6, 0.05); K.lamps(-6.6, -224.9 - 0.1, 1.5, 4, 0.35, 0.5); E(6.9, 1.28, -226.9, 0, { rot: [0.16, -0.5, 0.22] }); K.rubble(6.3, -225.6, 1.5, 4, 0.9, { s: 0.7 }); // one fallen forward off its block
  E(-6.7, 4.5, -232.2, 0); E(6.7, 4.5, -232.2, 0); K.rubble(6.9, -230.6, 3.0, 3, 0.8, { s: 0.6 });
  E(-6.9, 7.5, -237.7, 0); K.p('kit_statues/lotus_pedestal', 6.9, 7.5, -237.7, 0.4, { scale: [1.3, 0.8, 1.3] }); K.rubble(7.6, -238.0, 7.5, 5, 1.2, { s: 0.75 }); // third pair: the east one is gone, only its seat is left
  E(-6.9, 9.0, -254.0, 0); E(6.9, 9.0, -254.0, 0); K.rubble(-8.9, -254.1, 9.0, 3, 0.7, { s: 0.6 });
  E(-7.0, 12.05, -262.6, 0.12); E(7.0, 12.05, -262.6, -0.12);

  // ---- lamp towers: two dead on the terrace, one fallen across its corner, two burning at the top
  const D = (x, y, z, o = {}) => { const h = K.p('deepa_stambha', x, y, z, r() * 6.283, { tint: K.stone(0.06), tag: 'ave', ...o }); return h; };
  out.towers.push([D(-10.9, 7.5, -241.3), 0.03], [D(10.9, 7.5, -241.3), 0.06], [D(-10.9, 7.5, -250.0), 0.25], [D(9.0, 12.05, -262.2), 1], [D(-9.0, 12.05, -262.2), 1]);
  D(10.6, 7.9, -247.4, { rot: [0, 0.35, 1.42], scale: 0.92 }); K.rubble(10.9, -250.3, 7.5, 7, 1.5); K.rubble(4.7, -249.3, 7.5, 3, 0.9, { s: 0.8 });
  // cover in the arena: two stumps of pillar, nothing that catches a cloak
  K.p('broken_pillar_a', -5.2, 7.5, -247.6, 0.7); K.p('broken_pillar_b', 5.4, 7.5, -243.3, 0.5); K.p('broken_pillar_a', 6.3, 7.5, -249.9, 2.4); K.rubble(-6.4, -248.3, 7.5, 3, 0.8, { s: 0.6, collide: false });

  // ---- what the hill and twelve dry years have done
  const tree = (id, x, z, s, rot) => K.p('nature/' + id, x, g(x, z), z, rot, { scale: s, tint: [0.7, 0.72, 0.78] });
  tree('dead_tree_a', -17.5, -232, 1.5, 0.3); tree('dead_tree_b', 18.5, -236.5, 1.6, 2.2); tree('dead_tree_a', 19.5, -254, 1.7, 1.1); tree('dead_tree_b', -19.0, -251.5, 1.9, 0.4); tree('dead_tree_a', -23, -263, 1.6, 4); tree('dead_tree_b', 24, -265, 1.5, 5); tree('dead_tree_a', 13.2, -224.6, 1.1, 3.4);
  for (const [x, z, s, id] of [[-11.5, -227, 1.0, 'a'], [11.8, -229.5, 1.3, 'c'], [-12.5, -234, 1.2, 'b'], [12.6, -235.5, 0.9, 'd'], [-16.4, -240, 1.3, 'c'], [16.3, -242.5, 1.1, 'a'], [16.0, -250.5, 1.0, 'b'], [-16.2, -254.5, 1.3, 'a'], [14.2, -257, 1.2, 'd'], [-13.2, -257.8, 1.1, 'c'], [-10.9, -222.6, 0.8, 'd'], [17.5, -260, 1.6, 'c'], [-18, -259.5, 1.5, 'b']]) K.p('nature/boulder_' + id, x, g(x, z) - 0.25, z, r() * 6.283, { scale: s, tint: [0.45, 0.48, 0.55] });
  for (const [x, z, y] of [[-8.3, -225.5, 1.5], [8.2, -227.6, 1.5], [-12.6, -240.3, 7.5], [12.5, -251.2, 7.5], [-12.4, -251.4, 7.5], [5.6, -239.9, 7.5], [-5.6, -239.8, 7.5], [-12.6, -261.6, 12.05], [12.5, -264.5, 12.05], [4.9, -252.1, 7.5], [-4.9, -252.1, 7.5]]) K.weeds(x, z, y, 5, 0.8);
  for (const [x, z, y, n, s] of [[-12.2, -246, 7.5, 4, 0.8], [12.3, -244.5, 7.5, 4, 0.7], [-10.6, -264.2, 12.05, 4, 0.8], [11.4, -264.3, 12.05, 5, 1], [-1.1, -224.9, 1.5, 2, 0.4]]) K.rubble(x, z, y, n, 1.0, { s });
  // offerings nobody has come back for: a line of clay lamps up one side of the stair
  for (const [x, z, y, l] of [[-3.6, -224.9, 1.5, 0.6], [4.1, -239.6, 7.5, 0.3], [-4.0, -252.0, 7.5, 0.7], [3.9, -261.1, 12.05, 0.9], [-3.9, -261.1, 12.05, 0.9]]) K.lamps(x, z, y, 5, 0.35, l);

  // ---- the passage: dark, low, one hanging lamp, then the court opens
  K.tag = 'gate';
  K.p('lamp_hanging', 0, 15.9, -268.4, 0.4, { lamps: true, tint: [1, 1, 1] }); K.p('lamp_hanging', 0, 15.9, -274.2, 1.2, { lamps: true, tint: [1, 1, 1] });
  for (const s of S) for (const z of [-266.6, -270.2, -273.8]) K.p('kit_ashram/bell_hang_' + 'abc'[(Math.abs(z) | 0) % 3], s * 1.2, 17.35, z, r() * 6, { scale: 1.3, collide: false });

  // ---- light: fire bowls where the eye should climb to, moon does the rest
  K.tag = 'ave';
  const bowl = (x, y, z, o = {}) => { K.p('kit_baori/lamp_pillar', x, y, z, 0, { scale: [1.1, 0.62, 1.1], tint: [0.27, 0.58, 1.05] }); ctx.fires.push({ pos: [x, y + 2.05, z], cell: K.tag, ...o }); };
  bowl(-5.1, 12.05, -261.3, { I: 19 }); bowl(5.1, 12.05, -261.3, { I: 19 }); bowl(-8.3, 7.5, -251.3, { I: 15, size: 1.1 });
  // somebody still sets lamps down along the stair, on the edge of the podium where the wind does not reach: two lines of them that run together at the gate
  AV.flights.forEach(([z, y], i) => { for (const s of S) for (const d of [0.55, 1.9]) if (i && r() < (i < 5 ? 0.82 : 0.6)) K.p('diya', s * (4.72 + r() * 0.12), y + 1.5, z - d, r() * 6, { scale: 1.9 + r() * 0.5, tint: [1, 1, 1], lamps: true, collide: false }); });
}
