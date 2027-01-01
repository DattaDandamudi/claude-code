// The rim: a torana that frames the first look down, chhatris on the corners for a skyline seen from below, and what people leave at the top of a well.
import { CZ, SIDE, at, GATE } from './plan.js';
import { RED } from './kit.js';
import { Sand } from './sand.js';
import { makeRng } from '../../../core/rng.js';

export function rim(K, ctx) {
  const T = (x, z) => K.T?.heightAt?.(x, z) ?? 0, buff = [1.0, 0.80, 0.64], R = K.r; ctx.gateFires = [];
  // south gate: torana between two stubs of wall, so there is one way in and one picture
  ctx.torana = K.p('kit_temple/torana', 0, 0.02, GATE.z - 1.3, 0, { tint: buff }); for (const s of [-1, 1]) K.p('rim_wall_5', s * 5.45, 0, GATE.z - 1.3, 0, { scale: [0.93, 1, 1] });
  for (const [z, r] of [[CZ + 32.8, 0], [CZ - 32.8, Math.PI]]) for (const s of [-1, 1]) { K.p('lamp_pillar', s * 8.1, 0, z, r, {}); ctx.gateFires.push(G_(K).world.light({ type: 'fire', pos: [s * 8.1, 3.36, z], color: [1, 0.46, 0.17], size: 0.62, intensity: 15, radius: 17, priority: 1.1 })); }
  // forecourt: flagstones laid flat on the highest ground under them, and the dust that has come over their edges since
  const F = [], flag = (x, z, rot, tint) => { let y = -9; for (let i = -4; i <= 4; i++) for (let j = -2; j <= 2; j++) y = Math.max(y, T(x + i * 0.62, z + j * 0.62)); y += 0.015 + R() * 0.02; F.push([x, y, z]); K.p('rim_edge_5', x, y, z, rot, { tint: K.stone(0.12, tint), scale: [0.985, 1, 0.985] }); };
  const top = (x, z) => { let y = T(x, z) + 0.008; for (const f of F) if (Math.abs(x - f[0]) < 2.46 && Math.abs(z - f[2]) < 1.23) y = Math.max(y, f[1]); return y; };
  ctx.top = (x, z) => (Math.max(Math.abs(x), Math.abs(z - CZ)) < 32.5 ? 0.042 : top(x, z));
  for (let j = 0; j < 3; j++) for (let i = -1; i <= 1; i++) { if (j === 2 && R.chance(0.35)) continue; flag(i * 5 + (j % 2) * 1.2, GATE.z + 0.6 + j * 2.5, R.chance(0.5) ? 0 : Math.PI, [0.76, 0.8, 0.82]); }
  for (const s of [-1, 1]) { K.p('rim_wall_5', s * 9.6, T(s * 9.6, -150) - 0.02, -149.6, s * Math.PI / 2, {}); K.p('rim_wall_5', s * 9.9, T(s * 9.9, -145) - 0.28, -144.7, s * (Math.PI / 2 + 0.05), { scale: [1, 0.8, 1] }); K.rubble(s * 10.3, -147.2, T(s * 10, -147), 4, 1.1, { s: 0.7 }); K.p('kit_statues/lion_yali', s * 7.1, T(s * 7, -149.4), -149.7, s * -0.12, { scale: 0.82, tint: RED }); }
  // north gate: the elephants of the road that starts here
  for (const s of [-1, 1]) { K.p('kit_statues/elephant_guard', s * 6.1, T(s * 6.1, -219.2), -219.4, Math.PI + s * 0.1, { scale: 0.95, tint: RED }); K.p('rim_wall_5', s * 9.3, T(s * 9.3, -221) - 0.05, -220.6, s * Math.PI / 2, {}); K.rubble(s * 9.6, -223.9, T(s * 9.6, -224), 4, 1.2, { s: 0.75 }); }
  for (let j = 0; j < 2; j++) for (const i of [-1, 0, 1]) flag(i * 4.9 + j, -219.1 - j * 2.5, j * Math.PI, [0.72, 0.78, 0.82]);
  const Q = makeRng(977); ctx.sand = new Sand(Q); for (const [x, , z] of F) { for (const e of [-1, 1]) for (let k = 0; k < 2; k++) { if (Q.chance(0.2)) continue; ctx.sand.blot(x + (k ? 1 : -1) * (0.5 + Q() * 1.6), z + e * (1.2 + Q() * 0.2), 0.7 + Q() * 1.1, 0.28 + Q() * 0.42, 0.012 + Q() * 0.03, (Q() - 0.5) * 0.5, top); } if (Math.abs(x) > 3) ctx.sand.blot(x + Math.sign(x) * 2.5, z, 0.35 + Q() * 0.5, 0.9 + Q() * 0.7, 0.03 + Q() * 0.03, 0, top); }
  for (const [x, z, a, b, h] of [[-5.6, -144.6, 2.6, 1.3, 0.05], [5.9, -145.3, 2.2, 1.6, 0.05], [0.4, -143.9, 2.4, 0.9, 0.04], [-7.2, -147.9, 1.2, 1.7, 0.06], [7.4, -147.2, 1.1, 1.5, 0.06]]) ctx.sand.blot(x, z, a, b, h, Q() * 0.6, top);
  // chhatris: corners, and between the flights of the three open walls. One walks through them
  ctx.chhatris = []; for (const sx of [-1, 1]) for (const sz of [-1, 1]) ctx.chhatris.push(K.p('chhatri', sx * 30.62, 0.03, CZ + sz * 30.62, 0, { scale: 0.9 })); for (const s of ['W', 'E', 'S']) for (const u of [-15, 15]) { const [x, z] = at(s, u, 30.55); ctx.chhatris.push(K.p('chhatri', x, 0.03, z, SIDE[s], { scale: [0.8, 0.9, 0.8] })); }
  // life and neglect
  const pots = (x, z, r, id = 'a') => K.p('kit_ashram/pots_' + id, x, 0.03, z, r, { tint: [1, 0.95, 0.9] }); pots(4.4, -151.3, 2.6); pots(-31.2, -164.2, 1.2, 'b'); pots(31.4, -190.4, 4.1); pots(-4.6, -217.1, 0.4, 'b'); K.p('kit_ashram/baskets', -4.3, 0.05, -151.2, 0.7); K.p('kit_ashram/water_trough_dry', 12.6, 0.03, -153.3, 0.06, { tint: RED }); K.p('kit_ashram/bell_hang_b', 0, 4.35, GATE.z - 1.3, 0.3, { collide: false });
  for (const [x, z, n, r] of [[-31.5, -171, 5, 1.1], [31.4, -176, 4, 1], [-16.4, -152.9, 4, 0.9], [17.2, -152.8, 5, 1], [-31.6, -203, 4, 1.2], [31.4, -206, 5, 1.1], [14, -217.2, 4, 0.9], [-14.5, -217.3, 4, 0.9]]) { K.rubble(x, z, 0.03, n, r, { s: 0.5 }); K.weeds(x + 0.8, z, 0.03, 4, 1.1); }
  for (const [x, z, s, r, id] of [[-38.5, -158, 1.15, 0.5, 'a'], [40.5, -205, 1.0, 2.2, 'b'], [37.6, -149, 0.85, 4.0, 'b'], [-37, -212.5, 0.95, 1.4, 'b'], [-15.5, -143.5, 0.9, 3.1, 'a']]) K.p('nature/dead_tree_' + id, x, T(x, z) - 0.15, z, r, { scale: s, tint: [0.6, 0.55, 0.52] });
  for (let i = 0; i < 26; i++) { const a = i / 26 * 6.283 + R() * 0.2, q = 36 + R() * 7, x = Math.sin(a) * q, z = CZ + Math.cos(a) * q; if (Math.abs(x) < 12) continue; if (R.chance(0.5)) K.rubble(x, z, T(x, z), 2 + R.int(0, 2), 1.2, { s: 0.55, collide: false }); else K.weeds(x, z, T(x, z), 5, 1.6, ['nature/shrub_dry_a', 'nature/shrub_dry_b', 'nature/grass_dry_a']); }
}
const G_ = (K) => K.G;
