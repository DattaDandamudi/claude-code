// Several hundred lamps in groups. A group is a pattern with a meaning; lighting one is a wave that runs along the stone.
import * as THREE from 'three';
import { makeRng } from '../../../core/rng.js';
import { at, MODULES, wallD, FLOOR, POOL, PILLARS } from './plan.js';

const TREAD = 4.18 / 19; // the kit's flights: 20 risers of .2, nosings from 4.78 to .6
export class Lamps {
  constructor(G) { this.G = G; this.W = G.world; this.groups = new Map(); this.queue = []; this.fill = []; this.t = 0; this.r = makeRng(2214); for (const g of ['niche', 'way', 'diaW', 'diaE', 'pavilion']) this.group(g); for (const g of ['diaS', 'rowsW', 'rowsE', 'rowsN', 'pool', 'run_sw', 'run_nw', 'run_se', 'mural']) this.group(g, false); }
  group(name, on = true) { let g = this.groups.get(name); if (!g) this.groups.set(name, (g = { name, items: [], base: on, on })); return g; }
  /** One lamp: a clay dish set down by hand, and its flame. y is the stone it stands on; s 2.3 is a dish of fifteen centimetres. */
  add(g, x, y, z, { dish = true, s = 2.3, size = 0.085, glow = true, I, r, rotY } = {}) {
    if (typeof g === 'string') g = this.group(g); const R = this.r, k = s * (0.62 + R() * 0.19), a = rotY ?? R() * 6.283, it = { x, y, z, k, h: null, dish: null, g };
    if (dish) it.dish = this.W.place('kit_temple/diya', { pos: [x, y - 0.004, z], rotY: a, scale: k, collide: false, castShadow: false, rt: false });
    it.h = this.W.light({ type: 'diya', color: [1, 0.42, 0.14], pos: [x + Math.sin(a) * 0.03 * k, y + (dish ? 0.036 * k : 0), z + Math.cos(a) * 0.03 * k], on: g.base, size: size * (0.76 + R() * 0.3), ...(glow ? {} : { glow: false }), ...(I ? { intensity: I } : {}), ...(r ? { radius: r } : {}) }); g.items.push(it); return it;
  }
  /** Light a group: a wave that starts at `from` and takes `sec` to reach the last lamp. */
  kindle(name, sec = 3, from) {
    const g = this.groups.get(name); if (!g || g.on) return 0; g.on = true; if (!(sec > 0)) { for (const i of g.items) i.h.light(0.01); return 0; } const d = (i) => (from ? Math.hypot(i.x - from[0], i.y - from[1], i.z - from[2]) : 0); let m = 0; for (const i of g.items) m = Math.max(m, d(i)); let n = 0;
    for (const i of g.items) this.queue.push({ at: this.t + (m ? d(i) / m : this.r()) * sec + this.r() * 0.12, i, fx: n++ % 9 === 0 }); this.queue.sort((a, b) => b.at - a.at); return sec;
  }
  douse(name, sec = 0.4) { const g = this.groups.get(name); if (!g) return; g.on = false; this.queue = this.queue.filter((q) => q.i.g !== g); for (const i of g.items) i.h.douse(sec); }
  reset() { this.queue.length = 0; for (const g of this.groups.values()) { g.on = g.base; for (const i of g.items) g.base ? i.h.light(0.01) : i.h.douse(0.01); } }
  update(dt) { this.t += dt; const Q = this.queue; while (Q.length && Q[Q.length - 1].at <= this.t) { const q = Q.pop(); q.i.h.light(0.35); if (q.fx) { try { this.G.fx?.burst?.('diya_lit', { pos: new THREE.Vector3(q.i.x, q.i.y + 0.1, q.i.z), scale: 0.8 }); } catch { /* no fx */ } } } }
  count() { let n = 0, on = 0; for (const g of this.groups.values()) for (const i of g.items) { n++; if (i.h.on) on++; } return { n, on }; }
}

/** Lamps up both arms of a flight, on the open edge of the treads. */
export function flightLamps(L, g, tier, side, u, { every = 3, from = 2, top = true, glowEvery = 5 } = {}) {
  const d = wallD(tier), y0 = -4 * (tier + 1); let n = 0; for (const a of [-1, 1]) for (let k = from; k < 20; k += every) { const x = 4.78 - (k - 0.5) * TREAD, [wx, wz] = at(side, u + a * x, d - 1.07); L.add(g, wx, y0 + k * 0.2, wz, { glow: n++ % glowEvery === 0, I: 0.62 }); }
  if (top) for (const a of [-1, 1]) { const [wx, wz] = at(side, u + a * 0.42, d - 1.07); L.add(g, wx, y0 + 4, wz, { I: 0.7 }); }
}
/** A row along the lip of a ledge. */
export function ledgeRow(L, g, level, side, u0, u1, step = 0.62, { back = false, glowEvery = 2, skip } = {}) { const d = wallD(level) + (back ? 2.3 : 0.1), y = -4 * level, N = Math.max(1, Math.round(Math.abs(u1 - u0) / step)); for (let i = 0; i <= N; i++) { const u = u0 + (u1 - u0) * i / N; if (skip?.(u)) continue; const [x, z] = at(side, u, d); L.add(g, x, y + 0.02, z, { glow: i % glowEvery === 0 }); } }

/** Lamps one after another along a broken line [[x, y, z], ...]; only where there is stone to stand on, which the caller knows. */
export function trail(L, g, P, step = 0.7, o = {}) { for (let i = 0; i + 1 < P.length; i++) { const a = P[i], b = P[i + 1], n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[2] - a[2]) / step)); for (let k = i ? 1 : 0; k <= n; k++) { const u = k / n; L.add(g, a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u, { glow: false, ...o }); } } }

/** Who has lit what. `niche`, `way`, `diaW`, `diaE`, `pavilion` burn when she comes; the rest is the answer to the four fires. */
export async function lampPlan(G, ctx) {
  const L = ctx.lamps, v = new THREE.Vector3(), sock = {}; for (const id of ['tier_flight', 'tier_plain', 'tier_plain_half', 'pavilion', 'pavilion_back', 'chhatri']) sock[id] = (await G.world.piece('kit_baori/' + id)).sockets.filter((s) => s.kind === 'lamp').map((s) => v.setFromMatrixPosition(s.matrix).clone());
  const put = (g, h, p, o) => { const q = p.clone().applyMatrix4(h.matrix); return L.add(g, q.x, q.y, q.z, o); }, DIA = [[0, [0]], [1, [-5, 5]], [2, [-10, 10]], [3, [-5, 5]], [4, [0]]];
  // the niche before every flight: the grid everything else is read against
  for (const m of ctx.modules) { const S = sock[m.h.id.split('/')[1].replace('_wet', '')]; if (m.kind === 'F') put('niche', m.h, S[0], { s: 2.6, size: 0.1, I: 1.5 }); else if (m.kind === 'P') put('niche', m.h, S[0], {}); }
  for (const p of sock.pavilion) if (!(p.y > 11.5 && p.y < 15.9)) put('pavilion', ctx.pavilion, p, {}); for (const p of sock.pavilion_back) if (p.y > 15.9) put('pavilion', ctx.pavilionBack, p, {}); for (const h of ctx.chhatris) put('pavilion', h, sock.chhatri[0], { s: 4, size: 0.2, I: 3.4, r: 10 });
  // the great diamond of each open wall: flights 0 / +-5 / +-10 / +-5 / 0 from the rim to the last ledge
  for (const s of ['W', 'E', 'S']) for (const [t, us] of DIA) for (const u of us) flightLamps(L, 'dia' + s, t, s, u, { top: !(s === 'S' && t === 0) });
  // the way: first flight, then a lamp wherever the road turns
  flightLamps(L, 'way', 0, 'S', 0, { every: 4, from: 4 }); for (const a of [-1, 1]) for (let i = 0; i < 4; i++) { const x = a * (2.15 + 0.12 * (i % 2)), z = -145.6 - i * 1.25; L.add('way', x, (G.world.terrain?.heightAt?.(x, z) ?? 0) + 0.02, z, { I: 0.9, s: 2.6 }); }
  // garlands along the lips of the ledges, whole rows with the flights left open; they answer one wall at a time
  const open = (tier, s) => (u) => MODULES.some((m) => m.kind === 'F' && m.side === s && m.tier === tier && Math.abs(m.u - u) < 0.95); // where a flight of the next tier starts down
  for (const s of ['W', 'E']) for (const l of [1, 3, 5]) { const h = wallD(l) - 1.6; ledgeRow(L, 'rows' + s, l, s, -h, h, 1.62, { skip: open(l, s), glowEvery: 99 }); }
  for (const l of [3, 5]) ledgeRow(L, 'diaS', l, 'S', -(wallD(l) - 1.6), wallD(l) - 1.6, 1.62, { skip: open(l, 'S'), glowEvery: 99 });
  for (const yy of [-20, -16, -8, -4]) for (const sx of [-1, 1]) for (let i = 0; i < 9; i++) { const x = sx * (1.0 + i * 1.32); L.add('rowsN', x, yy + (yy === -4 ? 0.02 : 0.02), -201.18, { glow: false }); } for (const sx of [-1, 1]) for (const [l, a, b] of [[1, 12.6, 24.6], [2, 12.6, 22.2], [3, 12.6, 19.8]]) ledgeRow(L, 'rowsN', l, 'N', sx * a, sx * b, 1.62, { skip: open(l, 'N'), glowEvery: 99 });
  // around the water: two lamps to a flagstone, so the black square has an edge of light
  for (const s of ['N', 'W', 'S', 'E']) for (let i = 0; i < 12; i++) { const u = -7.2 + i * 1.309, [x, z] = at(s, u, POOL.half + 0.27); L.add('pool', x, FLOOR + 0.51, z, { glow: i % 3 === 0, s: 2.6, size: 0.1 }); }
  // from each upper fire its oil runs down the corner of the well and across the floor to its twin
  for (const p of PILLARS) { if (!p.twin) continue; const sx = Math.sign(p.pos[0]), sz = Math.sign(p.pos[2] + 185); for (let l = p.level; l < 6; l++) { const d = wallD(l); trail(L, 'run_' + p.id, [[sx * (d + 0.16), -4 * l + 0.02, -185 + sz * (d - 1.5)], [sx * (d + 0.16), -4 * l + 0.02, -185 + sz * (d + 0.16)], [sx * (d - 1.5), -4 * l + 0.02, -185 + sz * (d + 0.16)]], 0.55); } trail(L, 'run_' + p.id, [[sx * 14.8, FLOOR + 0.02, -185 + sz * 14.8], [sx * 11.1, FLOOR + 0.02, -185 + sz * 11.1]], 0.62); }
}
