// Gold dust, smoke, the wind that walks about in the river, and the volumes the story listens to.
import { BAN, FIRE, PYRE, GATE, THROW, REVEAL, NICHE, LAMPS, END, A1, inTree, ctx } from './plan.js';

const GOLD = [1, 0.84, 0.62];
export function air(G) {
  const F = G.render?.fog; if (!F?.addBox) return; const [sx, sz] = inTree(0, 9);
  F.addBox({ pos: [0, 1.6, -2], size: [82, 3.2, 82], density: 0.0018, color: GOLD, falloff: 0.5, noise: 1.5, scale: 9 });           // what forty feet of trodden ground gives off at evening
  F.addBox({ pos: [BAN.x + 4, 3.2, BAN.z], size: [34, 6.4, 34], density: 0.0065, color: GOLD, falloff: 0.35, noise: 1.3, scale: 5, rise: 0.05 }); // thick under the tree, where the sun comes in flat
  F.addPlume?.({ pos: [FIRE.x, 2.5, FIRE.z], height: 24, radius: 0.55, density: 1.0, color: [0.90, 0.86, 0.82], rise: 1.0 }); F.addPlume?.({ pos: [sx, 0.3, sz], height: 2.4, radius: 0.09, density: 0.9, color: [0.95, 0.93, 0.9], rise: 0.3 }); F.addHeat?.({ pos: [FIRE.x, 1.7, FIRE.z], size: [1.5, 2.2, 1.5], strength: 0.8 }); F.addPlume?.({ pos: [PYRE.x, 0.5, PYRE.z], height: 11, radius: 0.34, density: 0.55, color: [0.84, 0.82, 0.80], rise: 0.5 });
  F.addBox({ pos: [-9, -0.4, -56], size: [34, 2.6, 30], density: 0.003, color: GOLD, falloff: 0.7, noise: 1.8, scale: 6 });
  F.addBox({ pos: [-4, -2.2, -100], size: [90, 1.8, 66], density: 0.0035, color: [1, 0.82, 0.60], falloff: 0.8, noise: 2.0, scale: 8 });  // dust lying where water lay
  F.addHeat?.({ pos: [4, -2.2, -112], size: [70, 0.9, 24], strength: 0.35 });
}
/** Little whirlwinds. They keep to the far side of the bed, walk, die down, start again. */
const WHIRLS = [[-50, -99, 16, 9, 0.07, 2.6], [43, -96, 13, 12, 0.09, 2.1], [35, -121, 6, 7, 0.10, 1.5]];
export function wind(G) {
  const fx = G.fx, out = []; if (!fx?.attach) return out; for (const [i, [x, z, a, b, w, s]] of WHIRLS.entries()) { const p = new G.THREE.Vector3(), f = () => { const t = (G.time?.t ?? G.time?.now ?? performance.now() / 1000) * w + i * 2; p.set(x + Math.sin(t) * a, 0, z + Math.sin(t * 1.7 + i) * b); p.y = G.world.terrain?.heightAt?.(p.x, p.z) ?? 0; return p; }; try { const h = fx.attach('dust_whirl', f, { scale: s }); if (h) out.push(h); } catch (e) { console.warn('[ch1] whirl', e.message); } } return out;
}
export function places(G) {
  const W = G.world, y = (x, z) => W.terrain?.heightAt?.(x, z) ?? 0, T = (id, x, z, r, o = {}) => W.trigger({ id: 'ch1.' + id, shape: { type: 'cylinder', pos: [x, y(x, z) - 1, z], r, h: 7 }, ...o }), B = (id, x, z, w, d, o = {}) => W.trigger({ id: 'ch1.' + id, shape: { type: 'box', pos: [x, y(x, z) - 1.5, z], size: [w, 8, d] }, ...o });
  T('clearing', FIRE.x, FIRE.z, 12); T('tree', THROW.x - 2, THROW.z, 6.5); T('gate', GATE.x, GATE.z + 6, 6); B('river', -6, -50.5, 24, 3); T('bend', REVEAL.pos[0], REVEAL.pos[2], REVEAL.r); T('boat', A1.x, A1.z, 9); T('lamps', LAMPS.pos[0], LAMPS.pos[2], LAMPS.r); B('end', 0, END.z, 30, 3);
  const st = ctx.stage; W.interact({ id: 'ch1.fire', pos: [FIRE.x, 0.9, FIRE.z], radius: 3.1, key: 'act.fire', once: false, enabled: false }); W.interact({ id: 'ch1.pyre', pos: [PYRE.x, y(PYRE.x, PYRE.z) + 0.6, PYRE.z], radius: 2.7, key: 'act.take', once: false, enabled: false });
  W.interact({ id: 'ch1.diya', pos: st.nicheAt.toArray(), radius: 2.2, key: 'act.light', once: false, enabled: false, facing: false });
  W.interact({ id: 'ch1.rest', pos: st.nicheAt.toArray(), radius: 2.2, key: 'act.rest', once: false, enabled: false, facing: false, onUse: () => { G.player?.heal?.(999); st.niche.set({ intensity: 7 }); st.after(1.6, () => st.niche.set({ intensity: 3.2 })); st.play('bell_small', st.nicheAt, 0.5); } });
}
