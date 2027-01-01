// She promised. The water keeps its half: one finger's breadth at a time, over the lip, to her feet.
import { ctx } from '../../world/chapters/ch2/plan.js';
const PI = Math.PI, F = -24, MARK = [0, F, -176.6];

export default {
  id: 'pool_rises', dur: 14, out: 1.6,
  *run(C) {
    const H = C.hero, P = ctx.pool, head = (o) => H.head(o); H.mark(MARK, PI); H.look([0, F - 0.6, -182]); C.music('explore', { intensity: 0.1, fade: 6 }); C.sfx('pool_rise', { pos: [0, F, -180], gain: 0.9 }); const w = C.loop('water_loop', { pos: [0, F, -182], gain: 0.05, fade: 2 }); C.tween(10, (k) => w.set({ gain: 0.05 + 0.5 * k }));
    // along the lip, where the oil lamps stand, at the height of the water
    C.shot({ pos: [[3.1, F + 0.74, -178.5], [2.1, F + 0.68, -178.35]], look: [[-3.4, F + 0.2, -177.7], [-3.6, F + 0.3, -177.6]], fov: 34, sec: 5, ease: 'soft', stop: 2, hand: 0.15, focus: 2.6, free: true }); yield 1.2; C.G.water?.ripple?.({ x: 0.6, z: -178.6 }, 0.06, 0.3); yield 2.1;
    // her
    C.shot({ pos: [[-0.75, F + 1.18, -178.75], [-0.6, F + 1.3, -178.45]], look: H.frame(), fov: [34, 30], sec: 4, stop: 2, lag: 0.3, focus: head, see: [head] }); C.light({ shot: true, type: 'point', pos: [0.5, F + 0.6, -178.4], color: [0.35, 0.72, 0.85], intensity: 2.2, radius: 4, flicker: 0.3 }); yield 0.9; H.face('awe', 1); yield 0.8; H.face('smile', 0.9); H.look([0, F + 4, -196]); yield 1.3;
    // the whole well drinks
    C.shot({ pos: [[5.5, F + 2.4, -173.6], [12.5, F + 8, -168.4], [15.5, F + 12, -166]], look: [[-1, F + 0.4, -182], [-2.5, F + 1, -187], [-3, F + 2.4, -190]], fov: [46, 52], sec: 6.5, ease: 'inout', stop: 5.6, hand: 0.4, focus: [0, F, -184] }); H.look([0, F, -186]); yield 5.4;
    C.shot({ pos: [H.from(0.43, 2, -3.2), H.from(0.43, 1.8, -3.6)], look: [H.from(0.43, 0.9, 6), H.from(0.43, 1.2, 6)], fov: 50, sec: 1.4, stop: 8, ease: 'out' }); yield 0.9;
  },
  end(C) { const P = ctx.pool; if (P) { P.gush = true; P.set?.('rising'); P.start?.(); } if (!C.opts.fast) C.settle([0, F, -175.6], PI); },
};
