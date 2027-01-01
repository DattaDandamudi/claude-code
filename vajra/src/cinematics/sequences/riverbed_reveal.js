// She has been looking at her feet since the ashram. She looks up, and the horizon is alive.
import { REVEAL, ctx } from '../../world/chapters/ch1/plan.js';
const PEAK = [5, 172, -780], YAW = Math.atan2(5 - REVEAL.pos[0], -780 - REVEAL.pos[2]);

export default {
  id: 'riverbed_reveal', dur: 21, out: 1.8,
  *run(C) {
    const H = C.hero, st = ctx.stage, [x, , z] = REVEAL.pos, y = C.ground(x, z, -2), head = (o) => H.head(o); H.mark([x - 0.1, y, z + 3.1], YAW); H.look([x + 0.1, y, z - 1.5]); C.music('silence', { fade: 2 });
    // in front of her, walking backwards; her eyes on the cracked mud
    C.shot({ pos: [[x + 0.55, y + 1.42, z - 0.9], [x + 0.62, y + 1.36, z - 2.15]], look: H.frame(), lag: 0.25, fov: 33, sec: 3.2, ease: 'soft', focus: head, stop: 2.2, hand: 0.7, see: [head] }); H.walk([x, y, z], { speed: 1.3, yaw: YAW });
    yield 1.5; st?.wakeCoil?.(1, 11); C.sfx('rock_fall', { gain: 0.6, rate: 0.55 }); C.loop('amb_coil', { gain: 0.35, fade: 3 }); C.shake(0.16, 3.2, 7); yield 0.5; C.fx('dust_land', { pos: [x - 2.5, y, z - 1], scale: 1.2 }); H.look(PEAK); H.face('awe', 1); yield 1.1;
    // what she sees
    C.shot({ pos: [H.from(0.85, 1.05, -2.7), H.from(0.62, 1.32, -2.2)], look: [[2, 70, -780], [4, 122, -780]], fov: [33, 31], sec: 6.5, focus: 90, stop: 5.6, hand: 0.5, see: [head] }); yield 1; yield* C.say('ch1.ara.06', 0.3);
    // and through a long lens: one length of it, sliding behind the stone
    C.shot({ pos: [[3, y + 3.4, -92], [3.4, y + 3.6, -93]], look: [[-26, 196, -780], [18, 204, -780]], fov: [11.5, 10], sec: 6.5, ease: 'linear', focus: 400, stop: 8, hand: 0.15 }); C.sfx('boss_vritra_moan', { gain: 0.22, rate: 0.72 }); yield* C.say('ch1.dad.16', 0.9);
    // close: she weighs the bone in her hand
    C.shot({ pos: [H.from(-0.5, 1.5, 1.28), H.from(-0.42, 1.48, 1.12)], look: H.frame(), fov: [31, 29], sec: 7.5, focus: head, stop: 1.8, lag: 0.3, hand: 0.5, see: [head] }); H.face('frown', 0.8); yield 0.7; H.look(H.from(0.25, 0.5, 0.9)); yield* C.say('ch1.ara.07', 0.25); const L = C.line('ch1.dad.17'); yield 1.6; H.look(PEAK); H.face('calm'); yield Math.max(0.5, C.len('ch1.dad.17') - 3.4);
    C.shot({ pos: [H.from(0.46, 1.66, -2.5), H.from(0.44, 1.78, -3.3)], look: [H.from(0.44, 1.9, 9), H.from(0.43, 1.66, 9)], fov: [46, 50], sec: 2.4, focus: 60, stop: 8, ease: 'inout', hand: 0.3 }); yield L; yield 0.3;
  },
  end(C) { const st = ctx.stage; if (st) { st.moving = true; if (!C.opts.fast) st.wakeCoil?.(0.6, 6); else if (st.coil) st.coil.speed = 1.3; } if (!C.opts.fast) C.settle(REVEAL.pos, YAW); C.music('explore', { fade: 5 }); },
};
