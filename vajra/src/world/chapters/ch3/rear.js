// Outside again: the walled court behind the hall, under the great tower, where she finds out what the finished vajra does, and the north gate with the mountain in it.
import { REAR, MANDAPA } from './plan.js';

export function rear(K, ctx) {
  const y = REAR.y, r = K.r, S = [-1, 1], g = (x, z) => K.T.heightAt(x, z);
  K.floor(-36.6, -16.4, -378.6, -341.2, y); K.floor(-16.4, 10.4, -379.0, -376.6, y); K.floor(-16.4, -9.4, -376.6, -358.9, y); K.floor(-3, 3, -381.6, -379.0, y + 0.05);
  // ---- porch steps down from the hall
  const pz = MANDAPA.porchZ + 1.0; K.p('stair_3', -17.6, 12, pz, -Math.PI / 2); for (const q of [-1.9, 1.9]) { K.p('kit_statues/lion_yali', -16.9, y, pz + q, -Math.PI / 2, { scale: 0.85 }); K.lamps(-17.8, pz + q, y, 5, 0.3, 0.9); }
  // ---- the hall and the tower's plinth as seen from out here: blind arcades, lamps in the niches
  K.run(['wall_niche_3', 'wall_3', 'wall_niche_3'], [-15.95, -339.9], [-15.95, -348.9], MANDAPA.y, [-1, 0]); K.run(['wall_3', 'wall_niche_3'], [-15.95, -351.9], [-15.95, -357.9], MANDAPA.y, [-1, 0]); K.run(['wall_niche_3', 'wall_3'], [-15.9, -358.35], [-9.9, -358.35], MANDAPA.y, [0, -1]); K.run('plinth_3', [-15.9, -358.0], [-9.4, -358.0], 12, [0, -1]);
  for (const z of [-341.4, -347.4, -356.4]) K.lamps(-16.3, z, MANDAPA.y + 1.02, 2, 0.12, 1);
  // ---- the enclosure wall, west and north, with gaps where years have pushed it over; the gaps are full of their own stones
  const wall = (a, b, f, o = {}) => { K.run(o.ids || ['wall_3', 'wall_niche_3', 'wall_3', 'wall_3'], a, b, 12, f, o); K.run('parapet_3', a, b, 16.5, f, { ...o, skip: (i, x, z) => o.skip?.(i, x, z) || r() < 0.18 }); };
  const gapW = (z) => z < -365 && z > -370.5; wall([-37.2, -341.0], [-37.2, -382.0], [1, 0], { skip: (i, x, z) => gapW(z) }); wall([37.2, -341.0], [37.2, -382.0], [-1, 0]);
  K.rubble(-36.4, -366.5, y, 9, 2.2, { s: 1.25 }); K.p('nature/boulder_c', -37.6, 11.9, -368.2, 0.8, { scale: 1.35, tint: [0.42, 0.44, 0.5] }); K.p('nature/boulder_a', -38.0, 12, -365.6, 2.2, { scale: 1.2, tint: [0.42, 0.44, 0.5] }); K.p('broken_pillar_b', -35.0, y, -369.9, 2.0);
  wall([-37.2, -382.3], [-3.2, -382.3], [0, 1], { ids: ['wall_niche_3', 'wall_3'] }); for (const [x, n] of [[-23.4, 3], [-16.2, 5], [-11.4, 6]]) K.lamps(x, -381.3, y, n, 0.34, 0.9); /* more of them the nearer to the gate */ wall([3.2, -382.3], [37.2, -382.3], [0, 1]); K.run('wall_3', [-36.6, -340.9], [-16, -340.9], 12, [0, -1]); K.run('wall_3', [16, -340.9], [36.6, -340.9], 12, [0, -1]);
  // ---- east of the tower the way is stopped by a fallen turret
  K.rubble(12.4, -378.9, y, 9, 2.0, { s: 1.35 }); K.p('shikhara_small', 14.2, 11.2, -379.3, 0.4, { rot: [0.1, 0.5, -0.22], scale: 0.9 }); K.p('broken_pillar_b', 10.7, y, -377.6, 1.1); K.run('wall_3', [11.6, -376.6], [11.6, -382.2], 12, [-1, 0], { n: 2 });
  // ---- shrines and trees around the fighting floor; the floor itself is bare
  K.p('shikhara_small', -33.6, 12, -345.2, Math.PI / 4 * 3, { tint: K.stone(0.05) }); K.p('shikhara_small', -34.0, 12, -378.4, 2.3, { tint: K.stone(0.05) }); K.lamps(-31.6, -347.1, y, 7, 0.5, 0.8); K.lamps(-32.0, -376.4, y, 6, 0.5, 0.6);
  K.p('nature/dead_tree_a', -20.2, 11.9, -344.6, 2.0, { scale: 1.5, tint: [0.68, 0.7, 0.78] }); K.p('nature/roots_a', -20.2, 11.95, -344.6, 0.5, { scale: 1.3, tint: [0.68, 0.7, 0.78] }); K.p('nature/dead_tree_b', -35.0, 11.9, -358.4, 0.6, { scale: 1.6, tint: [0.68, 0.7, 0.78] });
  ctx.avenue.towers.push([K.p('deepa_stambha', -12.4, y, -361.4, 1.2, { tint: K.stone(0.06), tag: 'rear' }), 0.35]);
  K.p('kit_statues/elephant_guard', -4.6, y, -380.4, -0.5, { scale: 1.05, tint: K.stone(0.05) }); K.p('kit_statues/elephant_guard', 4.9, y, -380.3, 0.6, { scale: 1.05, tint: K.stone(0.05) });
  for (const [x, z, n, s] of [[-35.2, -352.6, 5, 0.9], [-18.4, -377.2, 4, 0.8], [-27.5, -342.9, 5, 0.9], [-10.6, -374.8, 3, 0.6], [-26.5, -380.9, 5, 0.9]]) { K.rubble(x, z, y, n, 1.1, { s }); K.weeds(x + 0.9, z + 0.6, y, 4, 0.8); }
  K.p('broken_pillar_a', -17.2, y, -355.6, 0.4); K.p('broken_pillar_a', -32.6, y, -352.4, 1.4); K.p('broken_pillar_b', -16.9, y, -369.6, 0.2);
  // ---- the north gate: a sandstone torana, older than the wall, and nothing behind it but the mountain
  K.p('torana', 0, 12.05, REAR.gate[2], 0, { tint: [0.62, 0.66, 0.74] }); for (const s of S) { for (let i = 0; i < 3; i++) K.p('kit_ashram/bell_hang_' + 'abc'[i], s * (0.45 + i * 0.42), 16.95 + i * 0.08, REAR.gate[2], r() * 6, { scale: 1.25, collide: false }); K.lamps(s * 2.9, -381.1, 12.12, 5, 0.35, 0.9); }
  // ---- the plinth of the great tower, where the way squeezes past it to the gate: moulded all round, lamps along its foot (its north side has its mouldings already, and the camera needs the room there)
  K.run('plinth_3', [-9.25, -359.2], [-9.25, -376.6], 12, [-1, 0]); K.run('plinth_3', [9.25, -359.2], [9.25, -376.6], 12, [1, 0]);
  for (const z of [-363.6, -369.8, -375.2]) K.lamps(-9.95, z, y, 3, 0.24, 1); K.lamps(-6.4, -377.05, y, 4, 0.3, 0.9);
  // ---- light
  const bowl = (x, yy, z, o = {}) => { K.p('kit_baori/lamp_pillar', x, yy, z, 0, { scale: [1.1, 0.62, 1.1], tint: [0.27, 0.58, 1.05] }); ctx.fires.push({ pos: [x, yy + 2.05, z], cell: 'rear', ...o }); };
  bowl(-19.6, y, -344.9, { I: 20 }); bowl(-6.9, y, -380.2, { I: 7, size: 1.1, radius: 13, kelvin: 2750 }); // small: it marks the gate, and must not paint the first steps of the mountain
  bowl(-33.2, y, -374.2, { I: 18, size: 1.1 });
  // beyond the gate, the first rocks of the mountain path
  for (const [x, z, s, id] of [[-5.5, -385.5, 1.3, 'c'], [6.2, -386.0, 1.4, 'a'], [-9, -388, 1.6, 'b'], [9.6, -389.2, 1.5, 'd']]) K.p('nature/boulder_' + id, x, g(x, z) - 0.3, z, r() * 6, { scale: s, tint: [0.5, 0.52, 0.58] });
}
