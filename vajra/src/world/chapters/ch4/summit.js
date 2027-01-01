// The ring of seven mouths, as it was laid out in the pipeline, and what stands and lies round it. Inside the ring nothing is added: that floor belongs to the fight, and the band from 33 to 43 metres to his body.
import { TOP } from './plan.js';
import { Masonry } from './kit.js';

const PI = Math.PI;
export function summit(K) {
  const C = [TOP.x, TOP.z], W = K.W; for (let i = 0; i < 16; i++) W.place('kit_baori/ring_segment', { pos: [C[0], TOP.y - 0.71, C[1]], rotY: i * PI / 8 }); W.place('kit_baori/ring_center', { pos: [C[0], TOP.y - 0.71, C[1]] });
  for (const a of TOP.mouths) { const x = C[0] + Math.cos(a) * TOP.mouthR, z = C[1] + Math.sin(a) * TOP.mouthR; W.place('kit_baori/river_mouth', { pos: [x, TOP.y, z], rotY: Math.atan2(-Math.cos(a), -Math.sin(a)) }); }
  apron(K); const ring = (deg, r) => { const a = deg * PI / 180; return [C[0] + Math.sin(a) * r, C[1] + Math.cos(a) * r, a]; }; // 0 south, towards the stair; 90 east
  // ---- a colonnade that once went all the way round
  for (const [deg, r, id, k, lean] of [[17, 45, 'pillar_square', 1.5, 0], [-17, 45, 'broken_pillar_a', 1.6, 0], [33, 45.5, 'broken_pillar_a', 1.5, 0], [-35, 46, 'pillar_square', 1.5, 0.05], [-62, 46.5, 'broken_pillar_a', 1.7, 0], [-80, 47, 'pillar_square', 1.5, -0.04], [-98, 46.5, 'pillar_square', 1.55, 0], [-116, 47, 'broken_pillar_a', 1.6, 0], [-154, 47, 'broken_pillar_a', 1.45, 0], [-172, 46, 'pillar_square', 1.55, 0], [166, 46, 'broken_pillar_a', 1.7, 0], [147, 45, 'pillar_square', 1.45, -0.06], [60, 44.5, 'broken_pillar_a', 1.5, 0], [118, 44.5, 'pillar_square', 1.45, 0.05]]) {
    const [x, z, a] = ring(deg, r), y = K.y(x, z); if (y < TOP.y - 3.2) continue; K.p(id, x, y - 0.25, z, a, { scale: k, tint: K.tone(0.08, [0.55, 0.57, 0.64]), ...(lean ? { rot: [lean, a, lean * 0.6] } : {}) }); if (K.r() < 0.7) K.rocks(x + 1.2, z + 0.8, 4, 1.2, { s: 0.7, big: 0.2 }); }
  for (const [deg, r, yaw] of [[-71, 47, 0.3], [-125, 48, 1.4], [176, 48, 2.2], [45, 45.5, 0.8], [-26, 47, 1.9]]) { const [x, z] = ring(deg, r); if (K.y(x, z) < TOP.y - 3) continue; K.g('broken_pillar_b', x, z, yaw, { scale: 1.5, sink: 0.1, tint: K.tone(0.08, [0.55, 0.57, 0.64]) }); }
  for (const [deg, r, s] of [[-45, 48.5, 1.3], [-145, 50, 1.5], [155, 48, 1.2], [75, 45, 1.1]]) { const [x, z, a] = ring(deg, r); if (K.y(x, z) < TOP.y - 4) continue; K.g('kit_baori/broken_ring_' + (s > 1.2 ? 'a' : 'b'), x, z, a, { scale: s, sink: 0.3, tilt: [0.2, 0.15] }); }
  // ---- the rock it was cut from stands up behind, west and north, and frames the horns
  for (const [deg, r, id, s, top] of [[-52, 58, 'cliff_a', 1.3], [-70, 60, 'cliff_c', 1.25], [-90, 62, 'cliff_b', 1.5], [-110, 61, 'cliff_c', 1.5], [-130, 62, 'cliff_a', 1.6], [-151, 62, 'cliff_c', 1.35], [-170, 61, 'cliff_d', 1.5], [170, 60, 'cliff_b', 1.3], [30, 53, 'cliff_d', 1.2, 58.6], [-32, 53, 'cliff_b', 1.15, 60.5], [62, 52, 'cliff_a', 1.3, 58.8], [88, 51, 'cliff_b', 1.3, 59], [115, 52, 'cliff_d', 1.3, 59.2], [140, 53, 'cliff_a', 1.3, 59.4]]) { const [x, z, a] = ring(deg, r); K.cliff(id, x, z, top ? a : a + PI, { s, sink: 1.2, ...(top ? { top } : {}) }); }
  for (let i = 0; i < 26; i++) { const deg = -178 + i * 13.8, [x, z] = ring(deg, 42.6 + K.r() * 2.4); if (Math.abs(((deg + 180) % 360) - 180) < 14 || K.y(x, z) < TOP.y - 3) continue; K.rocks(x, z, 4, 1.4, { s: 0.8, big: 0.35 }); if (K.r() < 0.5) K.tufts(x, z, 3, 1.2); }
}
/** Paving round the ring, course after course, the outer ones broken up and gone: the floor does not end in sand. Flush with the ground, so nothing to stumble over. In four pieces, for the camera's sake. */
function apron(K) {
  const R = K.r, seg = [0, 1, 2, 3].map(() => new Masonry(R)); let r = 32.25;
  for (let c = 0; c < 6; c++) {
    const d = R.range(0.72, 1.12), lost = [0, 0.04, 0.12, 0.3, 0.55, 0.78][c]; for (let a = R() * 0.03; a < 2 * PI - 0.01;) {
      const w = Math.min(R.range(0.75, 1.9) / r, 2 * PI - a), m = a + w / 2; a += w; const x = TOP.x + Math.cos(m) * (r + d / 2), z = TOP.z + Math.sin(m) * (r + d / 2); if (w * r < 0.3) continue;
      if (TOP.mouths.some((q) => { const u = Math.atan2(Math.sin(m - q), Math.cos(m - q)) * r; return Math.abs(u) < 3.7; })) continue; if (R() < lost * (0.55 + 0.9 * Math.sin(m * 7.3 + 1) ** 2) || K.y(x, z) < TOP.y - 0.3) continue;
      seg[Math.min(3, Math.floor(m / (PI / 2)))].block(x, TOP.y - 0.125 + (R() - 0.5) * 0.035 - 0.012 * c, z, w * r / 2 - 0.012, 0.15, d / 2 - 0.012, -Math.sin(m), Math.cos(m), { hero: 'y+', tilt: 0.012 + 0.012 * c, jit: 0.022, bev: 0.045, dirt: 0.3 + 0.3 * R() });
    } r += d;
  }
  for (const M of seg) K.mesh(M.geometry(), K.stone, { name: 'ch4 apron', shadow: false, rt: false });
}
