// The mahamandapa (a dark nave of yali pillars, tight and low) and then the forge under the great tower, where the sanctum should be: fire, iron, and a father's face in the rock.
import { MANDAPA, FORGE } from './plan.js';
import { rod, merge, chain } from './kit.js';

export function mandapa(K, ctx, stage) {
  const M = MANDAPA, y = M.y, r = K.r, S = [-1, 1], X = [-15, -9, -3, 3, 9, 15], Z = [-339.9, -345.6, -351.4, -357.1];
  K.floor(-15.4, 15.4, -358.6, -340.6, y, { soot: 0.15 });
  const soot = (a = 0.1) => ({ tint: K.stone(0.08, a) });
  for (let j = 0; j < 4; j++) for (let i = 0; i < 6; i++) { const x = X[i], z = Z[j], edge = i === 0 || i === 5 || j === 0; if (j === 0 && Math.abs(x) < 4) continue; const nave = Math.abs(x) === 3; K.p(nave ? 'pillar_yali' : i % 2 ? 'pillar_turned' : 'pillar_square', x, y, z, nave ? (x < 0 ? Math.PI / 2 : -Math.PI / 2) : 0, soot(0.12)); K.p('bracket', x, y + 4.5, z, 0, soot(0.18)); }
  for (let j = 0; j < 4; j++) for (let i = 0; i < 5; i++) K.p('beam_6', (X[i] + X[i + 1]) / 2, y + 5.1, Z[j], 0, soot(0.2)); for (let i = 0; i < 6; i++) for (let j = 0; j < 3; j++) K.p('beam_6', X[i], y + 5.1, (Z[j] + Z[j + 1]) / 2, Math.PI / 2, soot(0.2));
  for (let i = 0; i < 5; i++) for (let j = 0; j < 3; j++) { const x = (X[i] + X[i + 1]) / 2, z = (Z[j] + Z[j + 1]) / 2; K.p('ceiling_lotus', x, y + 5.7, z, 0, soot(0.22)); K.as('mans', () => K.p('roof_slab_6', x, y + 6.45, z, 0, { collide: false })); }
  K.tag = 'mans'; // side walls: east shut with moon windows, west the same but for the porch door that lets her out at the end
  K.run(['wall_niche_3', 'wall_jali_3', 'wall_3', 'wall_jali_3', 'wall_niche_3', 'wall_3'], [15.35, -339.6], [15.35, -357.6], y, [-1, 0], soot()); K.run(['wall_niche_3', 'wall_jali_3', 'wall_3', null, 'wall_niche_3', 'wall_3'], [-15.35, -339.9], [-15.35, -357.9], y, [1, 0], soot());
  K.p('door_3', -15.3, y, M.porchZ + 1.0, Math.PI / 2, soot()); for (const s of S) { for (const h of [4.5, 5.1]) K.run('beam_6', [s * 15.35, -339.6], [s * 15.35, -357.6], y + h, [-s, 0], { len: 6 }); K.run('cornice_3', [s * 15.6, -339.4], [s * 15.6, -357.6], y + 5.6, [s, 0]); K.run('parapet_3', [s * 15.5, -339.4], [s * 15.5, -357.6], y + 6.4, [s, 0]); K.run('plinth_3', [s * 15.45, -338.9], [s * 15.45, -358.2], 12, [s, 0], s < 0 ? {} : {}); }
  stage.gate(K, 'porch', { x: -15.3, y, z: M.porchZ + 1.0, w: 1.6, h: 2.7, rotY: Math.PI / 2 }); stage.gate(K, 'mandapa', { x: 0, y, z: M.z0 - 0.35, w: 3.0, h: 4.8 });
  // north wall: open to the tower in the middle
  for (const s of S) { K.run(['wall_niche_3', 'wall_3', 'wall_niche_3', 'wall_3'], [s * 3.4, -357.9], [s * 15.2, -357.9], y, [0, 1], soot(0.2)); for (const h of [4.5, 5.1]) K.run('beam_6', [s * 3.2, -357.9], [s * 15.2, -357.9], y + h, [0, 1], { len: 6, ...soot(0.2) }); K.run('cornice_3', [s * 9.2, -358.0], [s * 15.4, -358.0], y + 5.6, [0, -1]); K.run('parapet_3', [s * 9.2, -358.0], [s * 15.4, -358.0], y + 6.4, [0, -1]); }
  K.tag = 'man'; // what stands about: lamps along the nave, reliefs of the story on the side walls, bells and garlands of chain, dust in the far corners
  K.p('kit_statues/serpent_relief', 14.9, y + 0.15, -349.2, -Math.PI / 2, { scale: [0.94, 0.95, 1] }); K.p('kit_statues/indra_relief', -14.85, y + 0.1, -345.6, Math.PI / 2, { scale: 0.86 });
  for (const s of S) { K.p('lamp_hanging', s * 3, y + 3.0, Z[1] + 2.9, 0.2, { lamps: true, tint: [1, 1, 1], collide: false }); K.p('lamp_hanging', s * 3, y + 3.0, Z[2] + 2.9, 1, { lamps: true, tint: [1, 1, 1], collide: false }); for (const z of [-342.7, -348.5]) K.iron(rod([s * 3, y + 4.55, z], [s * 3, y + 5.2, z], 0.01));
    for (const z of Z.slice(1)) K.lamps(s * 2.15, z + 0.55, y, 4, 0.22, 0.8); K.lamps(s * 13.6, -345.6 - s * 3.6, y, 7, 0.5, 0.9); K.rubble(s * 13.5, -341.6, y, 4, 0.8, { s: 0.6 }); K.weeds(s * 13.9, -355.9, y, 4, 0.6, ['nature/dead_branch_a', 'nature/rocks_small_b']);
    for (const q of [-345.6, -351.4]) for (let i = 0; i < 3; i++) K.p('kit_ashram/bell_hang_' + 'abc'[i], s * (4.4 + i * 1.5), y + 5.0, q, r() * 6, { scale: 1.1, collide: false }); }
  // the way out to the west: somebody lit this door, so that she finds it with the hearth at her back
  K.p('lamp_hanging', -12.0, y + 2.9, -350.4, 0.5, { lamps: true, tint: [1, 1, 1], collide: false }); K.iron(rod([-12.0, y + 4.45, -350.4], [-12.0, y + 5.6, -350.4], 0.01)); K.lamps(-14.35, -348.75, y, 5, 0.26, 1); K.lamps(-14.3, -352.6, y, 4, 0.26, 1); K.lamps(-9.0, -350.1, y, 4, 0.22, 0.9);
  K.p('kit_ashram/pots_a', 7.6, y, -355.4, 1.0); K.p('kit_ashram/firewood', -8.2, y, -355.6, 0.1, { scale: 1.3, tint: [0.3, 0.3, 0.3] }); K.p('kit_ashram/firewood', -9.9, y, -355.9, 2.9, { scale: 1.1, tint: [0.3, 0.3, 0.3] });
}

export function forge(K, ctx, stage) {
  const F = FORGE, y = F.y, W = K.W, G = K.G, r = K.r, hot = { tint: K.stone(0.06, 0.3) };
  K.tag = 'tower'; K.p('shikhara_main', F.x, y - 0.02, F.z, 0, { tint: [1, 1, 1], detail: 1.6 });
  for (const s of [-1, 1]) { K.p('wall_niche_3', s * 1.5, y, -375.75, Math.PI, { tint: K.stone(0.06, 0.12) }); K.p('wall_3', s * 1.5, y + 4.5, -375.75, Math.PI, { tint: K.stone(0.06, 0.12) }); } // the tower is open at the back: walled up behind the great face, or one looks from the gate into an empty shell
  K.as('within', () => K.p('shikhara_main', F.x, y - 0.02, F.z, 0, { tint: [1, 1, 1], detail: 0.14, collide: false, castShadow: false, rt: false })); /* from inside one sees its plain doorway, not its carving */ K.block(-9.2, 9.2, -376.3, -358.8, y, 11.9); // it stands on the same plinth as the hall in front
  K.tag = 'forge'; K.floor(-6.75, 6.75, -373.7, -358.4, y + 0.02, { soot: 0.3, size: 2.7 });
  // the face: as wide as the room, lit from below by what it has been staring at for twelve years
  K.p('kit_statues/tvashtr_face', 0, y - 1.25, F.face - 0.35, 0, { rot: [0.11, 0, 0], scale: [1.02, 1, 1], tint: [0.9, 0.88, 0.86] });
  // a trough of slag at its foot
  const tz = -369.3; W.water({ kind: 'slag', rect: [-3.6, tz - 0.95, 5.2, tz + 0.55], level: y + 0.36, heat: 9, crust: 0.28, speed: 0.16 }); for (const z of [tz + 0.72]) K.run('beam_6', [-3.9, z], [5.5, z], y - 0.12, [0, 1], { len: 6, sz: 0.5, ...hot }); for (const x of [-3.8, 5.4]) K.p('beam_3', x, y - 0.12, tz - 0.2, Math.PI / 2, { scale: [0.62, 1, 0.5], ...hot });
  // the hearth on her left, its mouth turned to the anvil
  const H = F.hearth; K.p('forge_hearth', H[0] - 0.15, y, H[1] + 0.9, Math.PI / 2, { scale: [0.82, 0.86, 0.8], tint: [0.9, 0.88, 0.86] });
  K.p('anvil', F.anvil[0], y, F.anvil[1], 0.25, { scale: 1.35, tint: [1, 1, 1] }); K.p('stump_a'.replace('stump_a', 'nature/stump_a'), F.anvil[0], y - 0.28, F.anvil[1], 1, { scale: [1.15, 0.5, 1.15], tint: [0.5, 0.5, 0.5], collide: false });
  // the two bellows the halls feed, right of the trough and behind the hearth
  for (const [x, z, yaw, sc, w] of [[5.0, -366.6, -2.2, 0.95, 0], [5.15, -362.6, -1.9, 0.8, 1]]) { stage.bellows.push({ h: K.cells.add(W.place('kit_temple/bellows', { pos: [x, y, z], rotY: yaw, scale: sc, dynamic: true, collide: false }), 'forge'), pos: [x, y, z], yaw, scale: sc, w, k: 0, forge: true }); K.solid([x - 0.95, x + 0.95, y, y + 2, z - 1.1, z + 1.1], { surface: 'wood' }); }
  // twelve years of tools, and nothing made
  K.p('kit_ashram/pots_b', -5.6, y, -361.0, 0.9); K.p('kit_ashram/firewood', -5.5, y, -362.6, 1.55, { scale: 1.1, tint: [0.3, 0.3, 0.3] }); K.p('kit_ashram/baskets', 5.5, y, -360.2, 2.2, { tint: [0.5, 0.5, 0.5] }); K.rubble(3.9, -361.0 + 1.2, y, 3, 0.5, { s: 0.35, collide: false });
  K.lamps(-3.3, -359.6, y, 6, 0.35, 0.9); K.lamps(3.3, -359.6, y, 6, 0.35, 0.9);
  for (const [x, z, L] of [[-4.9, -362.8, 5.0], [5.3, -368.4, 6.0], [4.7, -363.0, 4.4], [-5.3, -369.4, 5.6]]) { const top = y + 9.6; K.iron(chain([x, top, z], [x, top - L, z], { link: 0.2, r: 0.022 })); K.iron(rod([0, 0, 0], [0, -0.22, 0], 0.02), [x, top - L, z]); }
  // light: the hearth carries the room, the trough only edges it. The face is modelled from above, by the moon, with the one shadow there is to give: lit from the fire's side alone he is only rock
  const add = (o) => { const h = K.light(o); ctx.forgeGlow.push({ h, I: o.intensity }); return h; };
  add({ type: 'slag', pos: [-1.6, y + 0.8, tz + 0.5], intensity: 11, radius: 18, priority: 1.8, glow: 0.12 }); add({ type: 'slag', pos: [3.6, y + 0.8, tz + 0.5], intensity: 11, radius: 18, priority: 1.8, glow: 0.12 }); ctx.fires.push({ pos: [-3.75, y + 1.0, -366.45], I: 46, size: 1.05, forge: true, cell: 'forge' });
  add({ type: 'spot', pos: [-5.7, y + 2.5, -366.6], target: [0.4, y + 4.5, -371.0], color: [1.0, 0.40, 0.13], intensity: 130, radius: 17, angle: 0.74, penumbra: 0.9, flicker: 0.3 });
  K.light({ type: 'spot', pos: [3.4, y + 12, -364.6], target: [0.1, y + 4.1, -371.0], color: [0.42, 0.70, 1.0], intensity: 520, radius: 26, angle: 0.62, penumbra: 0.8, priority: 1.9, shadow: true }); // moonlight down the shaft of the tower, on his brow
  ctx.roof = []; for (const s of [-1, 1]) ctx.roof[ctx.roof.length] = W.light({ type: 'fire', flame: false, glow: 0, pos: [s * 5.2, 21.6, -354.2], intensity: 64, radius: 30, color: { kelvin: 2300 }, priority: 4 }); // bowls up on the roof, out of sight: they draw the tower out of the mountain behind it
}
