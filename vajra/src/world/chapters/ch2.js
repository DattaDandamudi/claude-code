// VAJRA, chapter 2: the Baori, a stepwell at blue hour. What the player walks on lives in ./ch2/*.js, what happens lives in ./ch2/beats.js.
import { ctx } from './ch2/plan.js';
import { Kit } from './ch2/kit.js';
import { well } from './ch2/well.js';
import { rim } from './ch2/rim.js';
import { pavilion } from './ch2/pavilion.js';
import { dress } from './ch2/dress.js';
import { adorn } from './ch2/adorn.js';
import { Lamps, lampPlan } from './ch2/lamps.js';
import { Pool } from './ch2/water.js';
import { Stage, Rails } from './ch2/mech.js';
import { soot } from './ch2/soot.js';
import LampLight from './ch2/lamplight.js';
import { Sky, air, live, places } from './ch2/air.js';
import { Horizon } from './ch2/horizon.js';

export default {
  id: 2,
  async build(G) {
    for (const k of Object.keys(ctx)) delete ctx[k]; ctx.G = G; G.ch2 = ctx; ctx.lamps = new Lamps(G);
    well(new Kit(G, 2203), ctx); rim(new Kit(G, 2207), ctx); pavilion(new Kit(G, 2213), ctx); dress(new Kit(G, 2221), ctx); adorn(new Kit(G, 2237), ctx); await lampPlan(G, ctx);
    ctx.pool = new Pool(G, ctx); await ctx.pool.build(); places(G); air(G, ctx); ctx.stage = new Stage(G, ctx); ctx.sky = new Sky(G, ctx); ctx.rails = new Rails(G); ctx.horizon = new Horizon(G); ctx.stage.set({}); ctx.lamplight = G.render?.get?.(LampLight.id) || G.render?.addPass?.(LampLight) || null;
    ctx.clock = { id: 'ch2-clock', fixedUpdate: (h) => { ctx.pool.fixed(h); ctx.rails.fixed(); } }; // the lift under the water has to move in step with the player
  },
  enter(G) { soot(G, ctx); ctx.stage?.enter(); ctx.sky?.enter(); ctx.live = live(G, ctx); if (ctx.clock && !G.systems.includes(ctx.clock)) G.systems.push(ctx.clock); },
  leave(G) { ctx.stage?.leave(); ctx.sky?.leave(); ctx.horizon?.leave(); for (const h of ctx.live || []) { try { h.stop?.(0.6); } catch { /* already gone */ } } ctx.live = []; const i = G.systems.indexOf(ctx.clock); if (i >= 0) G.systems.splice(i, 1); },
  update(G, dt) { ctx.stage?.update(dt); ctx.lamps?.update(dt); ctx.pool?.update(dt); ctx.sky?.update(dt); ctx.horizon?.update(dt); },
  dispose(G) { this.leave(G); ctx.pool?.dispose(); if (G.ch2 === ctx) G.ch2 = null; },
};
export { beats } from './ch2/beats.js';
