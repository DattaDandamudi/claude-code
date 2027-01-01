// The well itself: 277 pieces by the rule of the kit, and the floor with its pool.
import { CX, CZ, SIDE, at, wallD, MODULES, TINT, FLOOR, PAV, FLOOR_LAMPS } from './plan.js';

const ID = { H: 'tier_plain_half', P: 'tier_plain', F: 'tier_flight' };
export function well(K, ctx) {
  const q = (id, s, u, d, y, o = {}) => { const [x, z] = at(s, u, d); return K.p(id, x, y, z, SIDE[s] + (o.turn || 0), o); }; ctx.modules = [];
  for (const m of MODULES) { const h = q(ID[m.kind] + (m.tier >= 4 ? '_wet' : ''), m.side, m.u, m.d, m.y, { tint: K.stone(0.045, TINT[m.tier]) }); ctx.modules.push({ ...m, h }); }
  for (let i = 0; i < 6; i++) { const d = wallD(i); for (const s in SIDE) q('tier_corner' + (i >= 4 ? '_wet' : ''), s, -d, d, -4 * (i + 1), { tint: TINT[i] }); }
  ctx.pavilion = K.p('pavilion', PAV.x, FLOOR, PAV.z, 0, { tint: [1, 1, 1] }); ctx.pavilionBack = K.p('pavilion_back', PAV.x, FLOOR, PAV.z, 0, { tint: [0.95, 0.95, 0.93] });
  K.p('baori_floor', CX, FLOOR, CZ, 0, { tint: [0.62, 0.66, 0.56] }); const wet = [0.62, 0.68, 0.58];
  for (const s in SIDE) for (let k = 0; k < 3; k++) q('pool_edge_5', s, -4.6 + 5 * k, 7.5, FLOOR, { tint: K.stone(0.05, wet) });
  for (const s in SIDE) { for (let k = 0; k < 12; k++) q('rim_edge_5', s, -27.5 + 5 * k, 31.25, 0); q('rim_edge_corner', s, -31.25, 31.25, 0); const open = s === 'N' || s === 'S'; for (let k = 0; k < 13; k++) { if (open && k >= 5 && k <= 7) continue; q('rim_wall_5', s, -30 + 5 * k, 32.8, 0); } }
  for (const [x, z] of FLOOR_LAMPS) K.p('lamp_pillar', x, FLOOR, z, 0, { tint: [0.8, 0.82, 0.74] });
  ctx.spouts = []; for (const s of ['W', 'E']) for (const u of [-12.5, 12.5]) ctx.spouts.push(q('pool_spout', s, u, 15.62, FLOOR, { tint: wet }));
}
