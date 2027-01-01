// The open court: one tall vertical on the axis, a clean stone floor, two lit colonnades, and the front of the forge across the far end with the great tower over it.
import { COURT, MANDAPA, HALL } from './plan.js';

export function court(K, ctx) {
  const { G } = K, r = K.r, C = COURT, y = C.y, S = [-1, 1];
  K.floor(-C.x, C.x, -277.2, -336, y);
  // ---- south side: shrines in the corners of the eye, walls closing the gaps beside the gate-tower
  for (const s of S) {
    K.tag = 'gate'; K.p('shikhara_small', s * 15.6, 12, -281.4, Math.PI - s * 0.0, { tint: K.stone(0.05) }); K.as('court', () => K.lamps(s * 15.6, -284.6, y, 6, 0.5, 0.7));
    K.run(['wall_niche_3'], [s * 10.3, -277.6], [s * 13.3, -277.6], 12, [0, -1], { n: 1 }); K.run(['wall_3', 'wall_niche_3', 'wall_3'], [s * 18.0, -277.6], [s * 37.4, -277.6], 12, [0, -1]);
    K.run('wall_3', [s * 21.2, -277.9], [s * 21.2, -283.4], 12, [-s, 0], { n: 2 }); K.run('cornice_3', [s * 21.2, -277.9], [s * 21.2, -283.4], 16.5, [-s, 0], { n: 2 }); K.run('cornice_3', [s * 18, -277.6], [s * 21, -277.6], 16.5, [0, -1], { n: 1 }); K.tag = 'court';
    K.rubble(s * 19.2, -279.6, y, 6, 1.3, { s: 0.9 }); K.weeds(s * 18.9, -281.2, y, 6, 1.0);
  }
  K.p('nature/dead_tree_a', -19.0, 11.9, -286.6, 0.9, { scale: 1.25, tint: [0.7, 0.72, 0.78] }); K.p('nature/roots_a', -19.0, 11.95, -286.6, 2.2, { scale: 1.2, tint: [0.7, 0.72, 0.78] });
  // ---- the flag column and its altar of lamps, a little forward of the arena
  K.p('dhvaja_stambha', 0, y, -289.2, 0, { tint: [1, 1, 1], scale: [1.15, 1.1, 1.15] }); K.p('kit_statues/lotus_pedestal', 0, y, -286.7, 0, { scale: [0.9, 0.75, 0.9] }); K.lamps(0, -286.7, y + 0.58, 7, 0.45, 0.9); K.lamps(0, -288.0, y, 5, 0.8, 0.5);
  // ---- hall fronts are built with the halls; here only what has fallen from them, tight against the plinths so the arena stays clear
  for (const [x, z, n, s] of [[-19.9, -300.5, 5, 0.9], [-19.7, -316.5, 4, 0.7], [19.9, -306.5, 5, 0.9], [19.8, -288.2, 4, 0.8], [20.0, -329.3, 3, 0.6]]) { K.rubble(x, z, y, n, 0.9, { s }); K.weeds(x + Math.sign(x) * -0.4, z + 1.2, y, 3, 0.7); }
  K.p('broken_pillar_b', -18.9, y, -302.8, 1.2); K.p('broken_pillar_a', 19.2, y, -309.4, 0.3);

  // ---- front of the mahamandapa: three steps of stair_grand, elephants, plinth, walls with moon windows, and the great door
  K.tag = 'front'; const zf = MANDAPA.z0, yp = MANDAPA.y; K.p('stair_grand_9', 0, 12, -337.0, 0); K.floor(-MANDAPA.x - 0.9, MANDAPA.x + 0.9, -341, -338.2, yp); // narrow terrace in front of the wall
  for (const s of S) {
    K.run('plinth_3', [s * 4.5, -337.9], [s * 16.2, -337.9], 12, [0, 1]); K.p('kit_statues/elephant_guard', s * 6.1, y, -335.7, 0, { scale: 1.05, tint: K.stone(0.05) });
    K.run(['wall_jali_3', 'wall_niche_3', 'wall_jali_3', 'wall_3'], [s * 3.1, zf], [s * 15, zf], yp, [0, 1]); K.run('beam_3', [s * 3.1, zf - 0.05], [s * 15, zf - 0.05], yp + 4.5, [0, 1]); K.run('beam_3', [s * 3.1, zf - 0.05], [s * 15, zf - 0.05], yp + 5.1, [0, 1]);
    K.run('cornice_3', [s * 3.1, zf + 0.15], [s * 15.3, zf + 0.15], yp + 5.6, [0, 1]); K.run('parapet_3', [s * 3.3, zf + 0.1], [s * 15.3, zf + 0.1], yp + 6.4, [0, 1]);
    K.p('kit_statues/lion_yali', s * 3.95, yp, -338.7, 0, { scale: 0.8 }); K.lamps(s * 2.6, -338.4, yp, 5, 0.35, 0.8);
    // closing walls between the halls and the mahamandapa; the west one is where the way goes on, later, from inside
    K.run('wall_3', [s * 15.4, -340.6], [s * 21.4, -340.6], 12, [0, 1]); K.run('parapet_3', [s * 15.4, -340.6], [s * 21.4, -340.6], 16.5, [0, 1]); K.rubble(s * 18.6, -339.0, y, 5, 1.1, { s: 0.9 });
  }
  K.p('door_grand', 0, yp, zf - 0.1, 0, { tint: [1, 1, 1] });
  // tiers of the roof, so the building climbs towards the tower instead of stopping at a flat line
  const top = yp + 7.0; K.block(-13, 13, -356, -342.4, top + 1.4, top); K.block(-9.5, 9.5, -355, -345, top + 2.9, top + 1.4); K.block(-6, 6, -354, -347.5, top + 4.4, top + 2.9); for (const s of S) { K.p('shikhara_small', s * 12.6, top, -343.0, 0, { scale: 0.52, tint: K.stone(0.05) }); K.p('shikhara_small', s * 8.2, top + 1.4, -346.4, 0, { scale: 0.44, tint: K.stone(0.05) }); }
  K.p('shikhara_small', 0, top + 1.4, -345.6, 0, { scale: 0.74, tint: K.stone(0.05) });
  // ---- light
  // ---- the two alleys beside the forge front are walled up, in a hurry, with whatever lay about
  for (const s of S) { K.run('wall_3', [s * 15.2, -338.4], [s * 21.4, -338.4], y, [0, 1], { tint: K.stone(0.1, 0.1) }); K.run('parapet_3', [s * 15.2, -338.4], [s * 21.4, -338.4], y + 4.5, [0, 1], { skip: (i) => i === (s > 0 ? 0 : 1) }); K.rubble(s * 18.6, -337.2, y, 5, 1.0, { s: 0.6 }); }
  const bowl = (x, yy, z, o = {}) => { K.p('kit_baori/lamp_pillar', x, yy, z, 0, { scale: [1.1, 0.62, 1.1], tint: [0.27, 0.58, 1.05] }); ctx.fires.push({ pos: [x, yy + 2.05, z], cell: K.tag, ...o }); };
  bowl(-8.6, y, -335.6, { I: 24, priority: 20, cell: 'beacon' }); bowl(8.6, y, -335.6, { I: 24, priority: 20, cell: 'beacon' }); // these two show her where to go, so they light their wall from wherever she stands
  K.tag = 'court'; bowl(-12.2, y, -283.0, { I: 16, size: 1.1 });
}

/** Slag from both halls runs along the foot of the forge front and under the great stair. Curbs are low enough to step over. */
export function courtChannels(K, ctx) {
  const y = COURT.y, z = -334.3;
  for (const s of [-1, 1]) { const path = [[s * 32.1, 13.92, -336.5, 0.3], [s * 28, 13.9, -336.7, 0.3], [s * 24.6, 13.88, -336, 0.3], [s * 23.2, 13.87, -335.1, 0.3], [s * 21.9, 13.86, -335, 0.3], [s * 21.0, 13.84, -335, 0.3], [s * 20.62, 13.6, -335, 0.27], [s * 20.5, 12.75, -335, 0.24], [s * 20.35, 12.27, -335, 0.3], [s * 19.6, 12.24, -334.85, 0.34], [s * 18.2, 12.23, -334.4, 0.34], [s * 16, 12.225, z, 0.34], [s * 10, 12.21, z, 0.34], [s * 5.2, 12.2, z, 0.34], [s * 3.4, 12.19, z, 0.34]];
    ctx.court[s < 0 ? 0 : 1] = K.W.water({ kind: 'slag', path, heat: 7, crust: 0.45, front: 0, speed: 0.5 });
    for (const q of [-0.48, 0.48]) K.run('beam_6', [s * 2.6, z + q], [s * 18.2, z + q], y - 0.3, [0, 1], { len: 6, sy: 0.9, sz: 0.32 }); K.p('kit_statues/makara_head', s * 20.9, 13.0, -335, s > 0 ? -Math.PI / 2 : Math.PI / 2, { scale: [0.72, 0.72, 0.8] });
    for (const [x, zz, at] of [[19, -334.8, 0.52], [13, z, 0.72], [7, z, 0.88], [3.4, z, 0.98]]) ctx.courtLights[s < 0 ? 0 : 1].push({ h: K.light({ type: 'slag', pos: [s * x, y + 0.55, zz + 0.2], radius: 11, intensity: 15, glow: 0.18, on: false }), at });
    K.p('beam_3', s * 2.55, y - 0.3, z, Math.PI / 2, { scale: [0.4, 0.95, 0.5] }); }
  K.p('floor_3c', 0, y - 0.03, z, 0, { scale: [1.7, 0.95, 0.5] });
}
