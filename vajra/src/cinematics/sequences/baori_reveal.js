// A house for water, built downwards. One move: over her shoulder, over the edge, and it keeps going down. Then the answer from the bottom: how small she is up there.
const PI = Math.PI, MARK = [0, 0.05, -154.4];

export default {
  id: 'baori_reveal', dur: 25, out: 1.8,
  *run(C) {
    const H = C.hero, head = (o) => H.head(o); H.mark([0.1, 0.1, -151.2], PI); H.look([0, 0.2, -158]); H.walk(MARK, { speed: 1.05, yaw: PI }); C.sfx('gust', { gain: 0.25 }); C.loop('amb_well', { gain: 0.6, fade: 5 });
    C.shot({ pos: [[0.95, 1.5, -148.6], [0.7, 1.85, -151.6], [1.5, 2.6, -155.6], [3.1, -0.6, -160.6], [2.6, -8, -166.4], [-0.6, -16, -172], [-4.6, -21.6, -176.4], [-5.6, -22.9, -177.6]],
      look: [[0, 0.9, -160], [0, -2.2, -172], [0, -12, -186], [0, -20, -188], [0.5, -24.2, -189], [1, -24, -193], [1.4, -20.5, -201], [1.5, -18.6, -203]], fov: [40, 44, 52, 54, 52, 50, 46], sec: 15, ease: 'inout', stop: 4, hand: 0.5, focus: null, holds: 4 });
    yield 2.6; H.look([0, -22, -186]); H.face('awe', 1); yield 5; yield* C.say('ch2.ara.01', 0); yield () => C.rig.u > 0.9; C.sfx('drip', { pos: [0, -24, -184], gain: 0.8 }); const L = C.line('ch2.dad.01'); yield 3.1; C.sfx('drip', { pos: [-3, -24, -182], gain: 0.5 }); yield 0.6;
    // from the water: a small figure on the edge, and the stars
    H.mark([0, 0.1, -157.3], PI); H.look([0, -22, -186]); C.shot({ pos: [[2.6, -23.1, -193], [2.3, -23.05, -192.4]], look: [[0, -4.5, -158], [0, -1.6, -157.5]], fov: [27, 20], sec: 5.5, stop: 4, hand: 0.25, focus: [0, 0, -157] }); yield L; yield 0.4; H.mark(MARK, PI);
    C.shot({ pos: [H.from(0.44, 2.2, -2.9), H.from(0.43, 1.8, -3.5)], look: [H.from(0.43, -0.9, 6), H.from(0.43, 0.3, 6)], fov: [46, 50], sec: 1.9, ease: 'out', stop: 8 }); yield 1.1;
  },
  end(C) { if (!C.opts.fast) C.settle(MARK, PI); },
};
