// VAJRA, chapter 1: Naimisha. An ashram at dusk and the dead river behind it. Where things stand: ./ch1/plan.js. What happens: ./ch1/beats.js.
import { ctx } from './ch1/plan.js';
import { Kit } from './ch1/kit.js';
import { paint } from './ch1/ground.js';
import { ashram } from './ch1/ashram.js';
import { river } from './ch1/river.js';
import { Stage } from './ch1/stage.js';
import { air, wind, places } from './ch1/air.js';

export default {
  id: 1,
  async build(G) { Object.assign(ctx, { G, live: [], rest: [], plates: [], near: [], fish: [], fall: null }); paint(G); const st = (ctx.stage = G.ch1 = new Stage(G)), K = new Kit(G, 1103); ashram(K); river(new Kit(G, 1117)); st.build(K); places(G); air(G); st.set({}); await Promise.all([st.prop(), st.rishi(), ctx.char]); },
  enter(G) { ctx.stage?.enter(); ctx.live = wind(G); },
  leave(G) { ctx.stage?.leave(); for (const h of ctx.live || []) try { h.stop?.(0.6); } catch { /* already gone */ } ctx.live = []; },
  update(G, dt) { ctx.stage?.update(dt); },
  dispose(G) { this.leave(G); ctx.stage?.dispose(); if (G.ch1 === ctx.stage) G.ch1 = null; for (const k of Object.keys(ctx)) delete ctx[k]; },
};
export { beats } from './ch1/beats.js';
