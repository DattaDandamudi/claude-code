// A father, and somebody who has come to ask him for the knife. He is a face in the rock; she is as tall as his lip. Nobody raises a voice.
import { FORGE, ctx } from '../../world/chapters/ch3/plan.js';
const PI = Math.PI, Y = FORGE.y, MARK = [0.25, Y, -364.2], F = FORGE.face;

export default {
  id: 'tvashtr_confession', dur: 64, out: 1.5,
  *run(C) {
    const H = C.hero, st = ctx.stage, head = (o) => H.head(o), EYES = [0, Y + 6.1, F + 1.4], MOUTH = [0, Y + 3.4, F + 1.6]; C.music('silence', { fade: 3 }); C.mood('ch3_forge', 2); st?.hammer?.(true);
    H.mark([0.3, Y, -360.6], PI); H.look(EYES); H.walk(MARK, { speed: 1.0, yaw: PI }); const key = C.light({ type: 'point', pos: [-1.5, Y + 1.5, -366.3], color: [1, 0.47, 0.17], intensity: 7, radius: 6, flicker: 0.35 }), rim = C.light({ type: 'point', pos: [1.9, Y + 2.9, -362.2], color: [0.5, 0.72, 1], intensity: 4.5, radius: 5 });
    // how big he is
    C.shot({ pos: [[1.9, Y + 1.0, -357.6], [1.55, Y + 1.15, -359]], look: [[0, Y + 3.6, F], [0, Y + 4.1, F]], fov: [46, 44], sec: 10, stop: 5.6, focus: 11, ease: 'soft', hand: 0.3 }); yield 2.2; yield* C.say('ch3.tva.01', 0.9);
    // him: a slow push that never arrives
    C.shot({ pos: [[2.5, Y + 2.2, -364.6], [1.5, Y + 2.6, -365.6], [0.9, Y + 2.9, -366.3]], look: [[0, Y + 4.4, F], [0, Y + 4.7, F]], fov: [40, 36], sec: 15, stop: 4, focus: EYES, ease: 'soft', hand: 0.25 }); yield* C.say('ch3.tva.02', 1.3); C.fx('ember_drift', { pos: [0, Y + 0.9, -369.4], scale: 1.6 }); yield* C.say('ch3.tva.03', 1);
    // she hears it. It is the thing she has come to kill
    C.shot({ pos: [H.from(-0.85, 1.42, 1.5), H.from(-0.55, 1.47, 1.28)], look: [H.at(0, 1.42, 0), H.frame()], fov: [34, 30], sec: 11, stop: 2, lag: 0.3, focus: head, hand: 0.4, see: [head] }); H.face('frown', 0.7); const L4 = C.line('ch3.tva.04'); yield C.len('ch3.tva.04') * 0.62; H.look([0.1, Y + 0.3, -366]); yield L4; yield 1.3; H.look(EYES); yield 0.5; yield* C.say('ch3.ara.04', 0.7);
    // the hammer stops
    st?.hammer?.(false); C.shot({ pos: [[-5.1, Y + 1.35, -363.9], [-4.6, Y + 1.5, -363.4]], look: [[2.3, Y + 2.55, -369.2], [2, Y + 2.7, -369.4]], fov: [48, 46], sec: 8, stop: 5.6, focus: head, hand: 0.25 }); yield 1.1; yield* C.say('ch3.tva.05', 1);
    // and what he asks for
    C.shot({ pos: [[-1.5, Y + 3.3, -367.0], [-0.85, Y + 3.7, -367.5]], look: [[0, Y + 5.5, F], [0, Y + 5.75, F]], fov: [36, 32], sec: 10, stop: 3.2, focus: EYES, ease: 'soft', hand: 0.2 }); key.set({ intensity: 5 }); yield 0.3; yield* C.say('ch3.tva.06', 1.5);
    // the bone in her hands
    H.look(H.at(0.12, 1.22, 1.1)); H.clip('Offer_Bone', { fade: 0.5, speed: 0.6 }); C.shot({ pos: [H.from(0.8, 1.36, 1.8), H.from(0.66, 1.4, 1.5)], look: [H.at(0.05, 1.17, 0.2), H.at(0.03, 1.22, 0.18), H.at(0.02, 1.34, 0.1)], fov: [36, 34], sec: 9, stop: 2, focus: head, hand: 0.4, see: [head] }); H.face('frown', 1); yield 0.9; yield* C.say('ch3.ara.05', 0.3);
    const L = C.line('ch3.dad.05'); C.rack((o) => H.hand(o), { stop: 2, sec: 0.9 }); yield L; yield 1.6; C.rack(head, { stop: 2, sec: 0.7 }); H.rest(1.0); H.look(EYES); const L6 = C.line('ch3.dad.06'); yield 0.7; H.face('calm'); yield L6; yield 0.5;
    C.shot({ pos: [H.from(0.9, 1.1, -2.6), H.from(0.7, 1.25, -2.9)], look: [[0.2, Y + 2.7, F], [0.2, Y + 2.9, F]], fov: [46, 48], sec: 2, stop: 5.6, focus: 8 }); yield 1;
  },
  end(C) { ctx.stage?.hammer?.(false); if (!C.opts.fast) C.settle(MARK, PI); },
};
