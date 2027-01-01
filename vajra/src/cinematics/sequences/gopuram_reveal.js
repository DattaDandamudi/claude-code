// Something in that tower is being struck, every four seconds, and has been for twelve years. Nobody speaks.
import { AV, ctx } from '../../world/chapters/ch3/plan.js';
const PI = Math.PI;

export default {
  id: 'gopuram_reveal', dur: 17, out: 1.8,
  *run(C) {
    const H = C.hero, [x, y, z] = AV.start, head = (o) => H.head(o), st = ctx.stage; H.mark([x, y, z + 1.6], PI); H.look([0, y + 1, z - 6]); C.music('silence', { fade: 3 }); st?.hammer?.(true); const n = () => st?.strokes || 0, next = (max) => { const s = n(), t = C.t; return () => n() > s || C.t - t > max; };
    // her feet, her back, and then the whole height of it
    C.shot({ pos: [[0.95, y + 0.34, z + 3.4], [0.8, y + 0.55, z + 2.5]], look: [[0, y + 2.4, z - 10], [0, 27, -271], [0, 31, -271]], fov: [42, 46], sec: 6.5, ease: 'inout', stop: 5.6, hand: 0.5, focus: 30 }); H.walk([x, y, z], { speed: 0.95, yaw: PI }); yield 2.4; H.look([0, 24, -271]); yield next(4.2); C.shake(0.1, 0.5, 11); yield 2;
    // her face, when it comes again
    C.shot({ pos: [H.from(-0.95, 1.46, 1.9), H.from(-0.8, 1.5, 1.6)], look: H.frame(), fov: [32, 30], sec: 5, stop: 2, lag: 0.3, focus: head, see: [head], hand: 0.5 }); yield 0.8; yield next(3.6); C.shake(0.08, 0.4, 11); H.face('frown', 0.6); yield 1.3;
    // up the stair, through the lamps, to the door that is a mountain
    C.shot({ pos: [[-4.6, 9.4, -240], [-1.2, 10.4, -246.5], [0, 12.4, -254]], look: [[0, 15, -271], [0, 21, -271], [0, 27, -272]], fov: [42, 46], sec: 6, stop: 5.6, ease: 'soft', hand: 0.4, focus: 24 }); yield next(4.6); C.shake(0.14, 0.6, 10); C.fx('ember_drift', { pos: [0, 15, -268], scale: 2 }); yield 1.9;
    C.shot({ pos: [H.from(0.43, 1.5, -3.1), H.from(0.43, 1.42, -3.5)], look: [H.from(0.43, 2.9, 8), H.from(0.43, 2.8, 8)], fov: [48, 50], sec: 2, ease: 'out', stop: 8 }); yield 1;
  },
  end(C) { ctx.stage?.hammer?.(true); if (!C.opts.fast) { C.settle(AV.start, PI); C.G.cam?.look?.(PI, 0.17); } C.music('explore', { fade: 6 }); },
};
