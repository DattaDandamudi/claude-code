// VAJRA, chapter 3: Tvashtr's forge-temple. What the player walks on lives in ./ch3/*.js, what happens lives in ./ch3/beats.js.
import { ctx } from './ch3/plan.js';
import * as THREE from 'three';
import { makeRng } from '../../core/rng.js';
import { Kit } from './ch3/kit.js';
import { avenue } from './ch3/avenue.js';
import { court, courtChannels } from './ch3/court.js';
import { halls } from './ch3/halls.js';
import { mandapa, forge } from './ch3/forge.js';
import { rear } from './ch3/rear.js';
import { loadBronze } from './ch3/bronzes.js';
import { Stage } from './ch3/bells.js';
import { Rails } from './ch3/rails.js';
import { Cells } from './ch3/cells.js';
import { Sky, air, embers, sounds, places } from './ch3/air.js';

export default {
  id: 3,
  async build(G) {
    Object.assign(ctx, { G, fires: [], court: [], hallSlag: [], forgeGlow: [], shapes: {}, courtLights: [[], []], sluiceAt: 9.1, blown: 0 }); const stage = (ctx.stage = G.ch3 = new Stage(G, ctx)); ctx.bell = (K, w, s) => stage.bell(K, w, s); ctx.cells?.stop(); const C = (ctx.cells = new Cells(G, ctx));
    ctx.cast = await loadBronze(G); avenue(new Kit(G, 3303, C, 'ave'), ctx); court(new Kit(G, 3311, C, 'court'), ctx); halls(new Kit(G, 3317, C, 'ws'), ctx); courtChannels(new Kit(G, 3319, C, 'court'), ctx); const K = new Kit(G, 3331, C, 'man'); mandapa(K, ctx, stage); forge(K, ctx, stage); rear(new Kit(G, 3343, C, 'rear'), ctx); C.flush(K);
    G.world.vegetation?.cover?.(-8, -272, 8, -232); // the stair and the terrace
    for (const f of ctx.fires) { const h = G.world.light({ type: 'fire', pos: f.pos, intensity: f.I || 26, size: f.size || 1.4, radius: f.radius || 26, color: { kelvin: f.kelvin || (f.forge ? 2050 : 2300) }, glow: f.glow ?? 0.42, priority: f.priority || (f.forge ? 2 : 1) }); C.add(h, f.cell); if (f.forge) ctx.forgeGlow.push({ h, I: f.I }); }
    await towers(G, ctx); places(G, ctx); air(G, ctx); ctx.sky = new Sky(G, ctx); ctx.rails = new Rails(G); stage.set({}); C.start();
  },
  enter(G) { ctx.stage?.enter(); ctx.sky?.enter(); ctx.live = [...embers(G, ctx), ...sounds(G)]; },
  leave(G) { ctx.stage?.leave(); ctx.sky?.leave(); for (const h of ctx.live || []) { try { h.stop?.(0.6); } catch { /* already gone */ } } ctx.live = []; },
  dispose(G) { ctx.cells?.dispose(); if (G?.ch3 === ctx.stage) G.ch3 = null; for (const k of Object.keys(ctx)) delete ctx[k]; },
  update(G, dt) { ctx.stage?.update(dt); ctx.sky?.update(dt); ctx.rails?.update(); },
};
/** The lamp towers: each holds ninety-seven lamps, and somebody still climbs up to fill some of them. Real flames, in clusters, more of them towards the top where the wind has not reached the oil. */
async function towers(G, ctx) {
  const P = await G.world.piece?.('kit_temple/deepa_stambha').catch(() => null), S = (P?.sockets || []).filter((s) => (s.kind || s.name) === 'lamp'), r = makeRng(3361); if (!S.length) return;
  for (const [h, k] of ctx.avenue.towers) { const M = h.matrix; if (!M) continue; const patch = r() * 6.28; for (const s of S) { const p = new THREE.Vector3().setFromMatrixPosition(s.matrix), a = Math.atan2(p.x, p.z), side = 0.5 + 0.5 * Math.cos(a - patch); if (r() > (k >= 1 ? 0.5 : k * (0.35 + 1.3 * side))) continue; ctx.cells.add(G.world.light({ type: 'diya', pos: p.applyMatrix4(M), color: { kelvin: 2100 } }), h.opts.tag); } }
}
export { beats } from './ch3/beats.js';
