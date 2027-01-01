// VAJRA, chapter 4: Trikakud. The stair of wind and the ring of seven mouths live in ./ch4/*.js, what happens lives in ./ch4/beats.js; the fight on the ring is game/boss/vritra.js.
import { ctx } from './ch4/plan.js';
import { Kit } from './ch4/kit.js';
import { stair } from './ch4/stair.js';
import { summit } from './ch4/summit.js';
import { CloseCoil } from './ch4/coil.js';
import { Gusts } from './ch4/gusts.js';
import { Rails } from './ch4/rails.js';
import { After } from './ch4/after.js';
import { Horns, air, fires, places, rests, sounds } from './ch4/air.js';

const drop = (a, x) => { const i = a ? a.indexOf(x) : -1; if (i >= 0) a.splice(i, 1); };
export default {
  id: 4,
  async build(G) {
    dispose(); for (const k of Object.keys(ctx)) delete ctx[k]; Object.assign(ctx, { G, live: [], timers: [], released: false }); G.ch4 = ctx; ctx.later = (t, fn) => ctx.timers.push({ t, fn }); ctx.hush = () => { ctx.coil?.hush?.(); };
    stair(new Kit(G, 4403)); summit(new Kit(G, 4421)); const K = new Kit(G, 4431); fires(G, K); rests(G, K); ctx.gusts = new Gusts(G); ctx.gusts.build(new Kit(G, 4441)); ctx.dawn = new After(G); ctx.dawn.plant(new Kit(G, 4457));
    air(G); places(G); ctx.rails = new Rails(G); ctx.horns = new Horns(G); ctx.coil = new CloseCoil(G); await ctx.coil.load();
    ctx.clock = { id: 'ch4', fixedUpdate: (h) => { ctx.gusts?.fixed(h); ctx.rails?.fixed(h); } };
  },
  enter(G) { ctx.horns?.enter(); ctx.dawn?.enter(); ctx.live = sounds(G); if (ctx.clock && !G.systems.includes(ctx.clock)) G.systems.push(ctx.clock); },
  leave(G) { drop(G.systems, ctx.clock); ctx.horns?.leave(); ctx.dawn?.leave(); ctx.coil?.hush?.(); for (const h of ctx.live || []) { try { h.stop?.(0.8); } catch { /* already gone */ } } ctx.live = []; },
  update(G, dt) { if (dt > 0) for (let i = ctx.timers.length - 1; i >= 0; i--) if ((ctx.timers[i].t -= dt) <= 0) ctx.timers.splice(i, 1)[0].fn(); ctx.horns?.update(dt); ctx.gusts?.update(dt); ctx.coil?.update(dt); ctx.dawn?.update(dt); },
  dispose() { dispose(); },
};
function dispose() { if (ctx.G) drop(ctx.G.systems, ctx.clock); ctx.coil?.dispose?.(); ctx.horns?.leave?.(); ctx.coil = ctx.horns = null; }
export { beats } from './ch4/beats.js';
