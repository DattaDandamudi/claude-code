// The pillared halls where Tvashtr kept trying. Two aisles of six-metre bays, moon windows on the outer side, a slow stream of slag along the wall, and the same bronze face again and again.
// Behind a barred bay at the north end of each hangs a great bell.
import * as THREE from 'three';
import { HALL, bayZ } from './plan.js';
import { bronzes } from './bronzes.js';
import { rod, merge } from './kit.js';

export function halls(K, ctx) { ctx.bars = []; for (const s of [-1, 1]) hall(K, ctx, s); }

function hall(K, ctx, s) {
  const H = HALL, y = H.y, r = K.r, w = s < 0 ? 0 : 1, X = (u) => s * u, SH = s < 0 ? 'ws' : 'es', IN = s < 0 ? 'w' : 'e', face = [-s, 0], back = [s, 0], z0 = H.z0, z1 = z0 - 6 * H.bays, N = H.bays, rotIn = Math.atan2(-s, 0);
  const open = w === 0 ? [[0, 3], [1, 6], [0, 8]] : [[1, 2], [0, 4], [1, 5]], isOpen = (c, k) => open.some(([a, b]) => a === c && b === k); // bays whose ceiling has come down: that is where the moon gets in
  K.tag = SH; // ---- body: plinth to the court, floor, steps
  K.run('plinth_3', [X(21.55), z0 + 0.6], [X(21.55), z1 - 0.6], 12, face); K.run('plinth_3', [X(21.2), z0 + 0.5], [X(36), z0 + 0.5], 12, [0, 1]); K.floor(X(21.05), X(36), z1 - 0.9, z0 + 0.9, y, { soot: 0.08 });
  for (const k of H.stairs) for (const q of [-1.5, 1.5]) K.p('stair_3', X(19.62), 12, bayZ(k) + q, rotIn);
  { // the second stair has fallen: a way out of the hall, not a way in. What is left of it lies in the court, and the sill is too high to jump
    const z = bayZ(H.drop); for (const q of [-2, 0, 2]) K.p('beam_3', X(21.5), y - 0.22, z + q, Math.PI / 2, { scale: [0.68, 1, 1], tint: K.stone(0.12) }); K.solid([Math.min(X(21.2), X(21.85)), Math.max(X(21.2), X(21.85)), y - 1.4, y + 0.31, z - 3.0, z + 3.0]);
    K.p('stair_3', X(18.5), 11.72, z + 0.9, rotIn + 0.5, { rot: [0.16, rotIn + 0.5, 0.2], scale: [0.5, 0.42, 0.7], collide: false }); K.rubble(X(19.6), z - 1.1, 12.05, 6, 1.2, { s: 0.5, collide: false }); K.rubble(X(18.3), z - 0.4, 12.05, 5, 1.6, { s: 0.42, collide: false }); }
  // ---- pillars, brackets, beams
  for (let j = 0; j <= N; j++) for (let i = 0; i < 3; i++) {
    K.tag = i ? IN : SH; // the row towards the court belongs to the outside
    const x = X(H.cols[i]), z = z0 - 6 * j, broke = w === 0 && i === 1 && j === 3 || w === 1 && i === 1 && j === 5; if (broke) { K.p('broken_pillar_a', x, y, z, r() * 6); K.rubble(x + s * 0.5, z + 0.7, y, 4, 1.0, { s: 0.7 }); }
    else K.p(i === 1 ? 'pillar_turned' : i === 0 && (j % 3 === 0) ? 'pillar_yali' : 'pillar_square', x, y, z, i === 0 ? rotIn : j % 2 * Math.PI / 2, { tint: K.stone(0.1, i * 0.08) });
    K.p('bracket', x, y + 4.5, z, 0); if (i < 2) { const c = isOpen(i, j) && isOpen(i, j - 1); if (!c) K.as(IN, () => K.p('beam_6', X(H.tiles[i]), y + 5.1, z, 0, { tint: K.stone(0.1, 0.1) })); } if (j < N) K.p('beam_6', x, y + 5.1, z - 3, Math.PI / 2, { tint: K.stone(0.1, 0.1) });
  }
  K.tag = IN; for (let k = 0; k < N; k++) for (let i = 0; i < 2; i++) { const x = X(H.tiles[i]), z = bayZ(k); if (isOpen(i, k)) { K.rubble(x + r.range(-1, 1), z + r.range(-1, 1), y, 6, 1.7, { s: 0.85 }); K.p('roof_slab_6', x + s * 1.1, y + 4.9, z + 1.4, 0, { rot: [0.05, 0, s * -0.0], scale: [0.45, 0.7, 0.4], collide: false }); continue; } K.p('ceiling_lotus', x, H.ceil, z, 0, { tint: K.stone(0.08, 0.12) }); K.as(SH, () => K.p('roof_slab_6', x, H.ceil + 0.8, z, 0, { collide: false })); }
  K.tag = SH; // ---- eave and crest to the court
  K.run('cornice_3', [X(22.0), z0 + 0.5], [X(22.0), z1 - 0.5], H.ceil - 0.05, face); K.run('parapet_3', [X(22.15), z0 + 0.5], [X(22.15), z1 - 0.5], H.ceil + 0.72, face, { skip: (i) => (i * 7 + w * 3) % 11 === 4 });
  // ---- outer wall: moon windows two and two, a lamp niche between
  for (let k = 0; k < N; k++) for (const q of [1.5, -1.5]) { const id = (k * 2 + (q < 0 ? 1 : 0)) % 4 === 1 ? 'wall_niche_3' : 'wall_jali_3', z = bayZ(k) + q; K.p(id, X(H.wall), y, z, rotIn, { tint: K.stone(0.1, 0.1) }); if (id === 'wall_niche_3' && k % 2 === w) K.as(IN, () => K.lamps(X(H.wall - 0.34), z, y + 1.02, 2, 0.14, 1)); }
  for (const h of [4.5, 5.1]) K.run('beam_6', [X(H.wall - 0.05), z0 + 0.3], [X(H.wall - 0.05), z1 - 0.3], y + h, face, { len: 6, tint: K.stone(0.1, 0.1) });
  // ---- ends
  for (const [z, f] of [[z0 + 0.55, -1], [z1 - 0.55, 1]]) { K.run(['wall_niche_3', 'wall_3'], [X(22.2), z], [X(35.4), z], y, [0, f], { tint: K.stone(0.1, 0.1) }); for (const h of [4.5, 5.1]) K.run('beam_6', [X(22.3), z], [X(35.4), z], y + h, [0, f], { len: 6 }); }
  // ---- seats with sloping backs between the court pillars, except where the steps come up
  for (let k = 0; k < N; k++) if (!H.stairs.includes(k) && k !== H.drop && k !== N - 1) for (const q of [1.28, -1.28]) K.p('kakshasana_3', X(22.55), y, bayZ(k) + q, rotIn, { scale: [0.85, 1, 1] });
  for (const q of [1.28, -1.28]) K.p('wall_jali_3', X(22.5), y, bayZ(N - 1) + q, rotIn, { scale: [0.85, 1, 1] }); // the bell chamber keeps its light in

  K.tag = IN; // ---- slag along the outer aisle, in a raised channel; the bronzes stand in front of it
  const cx = 33.35, cz0 = H.part + 0.9, cz1 = z0 - 3.4; ctx.hallSlag[w] = K.W.water({ kind: 'slag', path: [[X(cx), y + 0.24, cz0, 0.26], [X(cx), y + 0.22, -322, 0.28], [X(cx), y + 0.2, -310, 0.28], [X(cx), y + 0.19, -298, 0.28], [X(cx), y + 0.17, cz1, 0.28]], heat: 6, crust: 0.72, speed: 0.1 });
  for (const q of [-0.4, 0.4]) K.run('beam_6', [X(cx + q), cz0], [X(cx + q), cz1], y - 0.3, face, { len: 6, sy: 0.96, sz: 0.3 }); K.p('kit_statues/makara_head', X(cx), y - 0.05, H.part + 0.55, 0, { scale: [0.62, 0.5, 0.5] });
  for (const z of [-292, -303, -314]) K.light({ type: 'slag', pos: [X(cx), y + 0.55, z], intensity: 8, radius: 9 });
  K.p('kit_statues/lotus_pedestal', X(cx), y - 0.35, cz1 - 0.1 + 0.9, 0, { scale: [0.9, 0.8, 0.9] });

  // ---- partition and the barred bay
  const zp = H.part; K.run(['wall_niche_3', 'wall_3'], [X(23.05), zp], [X(28.15), zp], y, [0, 1], { n: 2, tint: K.stone(0.1, 0.1) }); K.p('beam_6', X(31.6), y, zp, 0, { scale: [0.86, 0.9, 1] }); // a low sill
  const bars = []; for (let i = 0; i < 8; i++) { const x = X(31.6 + (i - 3.5) * 0.66), bent = i === 2 || i === 5; if (bent) { const d = i === 2 ? -0.1 : 0.16; bars.push(rod([x, y + 0.5, zp], [x, y + 1.35, zp + d], 0.034), rod([x, y + 1.33, zp + d], [x, y + 4.55, zp], 0.034)); } else bars.push(rod([x, y + 0.5, zp], [x, y + 4.55, zp], 0.034)); K.solid([x - 0.034, x + 0.034, y, y + 1.55, zp - 0.034, zp + 0.034], { surface: 'metal' }); }
  for (const h of [0.95, 4.0]) bars.push(rod([X(29.05), y + h, zp], [X(34.15), y + h, zp], 0.028)); K.iron(merge(bars));
  ctx.bell(K, w, s); // the bell, its chain, sluice, bellows: see bells.js
  // ---- workshop litter: moulds, tools, charcoal, baskets; the rest of a working day twelve years long
  const A = (id, u, z, rot, o) => K.p(id, X(u), y, z, rot, o); const Z = bayZ;
  A('anvil', 24.6, Z(0) + 1.2, 0.5); A('kit_ashram/pots_a', 24.0, Z(2) - 1.9, 1.2, { scale: 1.1 }); A('kit_ashram/firewood', 34.0, Z(0) + 1.9, 1.5, { scale: 1.3, tint: [0.35, 0.33, 0.33] }); A('kit_ashram/baskets', 24.1, Z(4) + 1.9, 2.4); A('kit_ashram/pots_b', 29.6, Z(5) - 2.2, 0.4, { scale: 1.15 }); A('kit_ashram/manuscripts', 23.9, Z(7) + 1.8, rotIn + 0.3); A('kit_ashram/cart', 25.6, Z(0) - 0.2, 0.9 + s * 0.5, { tint: [0.6, 0.6, 0.6] });
  for (const [u, k, q] of [[29.7, 2, 1.2], [24.2, 5, -1.5], [34.1, 7, 1.4], [27.7, 7, -2]]) K.lamps(X(u), Z(k) + q, y, 4, 0.35, 0.8);
  for (const k of [1, 4, 7]) { K.p('lamp_hanging', X(H.tiles[0]), y + 3.1, Z(k) + (k === 1 ? 2.2 : 0), 0.3 * k, { lamps: true, tint: [1, 1, 1], collide: false }); K.iron(rod([X(H.tiles[0]), y + 4.6, Z(k) + (k === 1 ? 2.2 : 0)], [X(H.tiles[0]), y + 5.7, Z(k) + (k === 1 ? 2.2 : 0)], 0.01)); }
  for (const [u, k] of [[22.9, 2], [34.2, 3], [34.3, 5], [22.9, 7]]) K.weeds(X(u), Z(k) + 2.3, y, 3, 0.4, ['nature/dead_branch_a', 'nature/rocks_small_a', 'nature/grass_dry_b']);
  for (const k of [2, 3, 5, 6]) for (let i = 0; i < 2; i++) K.p('kit_ashram/bell_hang_' + 'abc'[(k + i) % 3], X(28.6 + (i ? 1.1 : -1.1)), y + 5.05, z0 - 6 * k, r() * 6, { scale: 1.2, collide: false });
  bronzes(K, ctx, s, w);
}
