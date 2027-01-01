// The thing that walks round the last pool every night has heard water in her. It gets up out of the dust, and it is only thirst.
import { pose, ease } from '../../game/boss/common.js';
const PI = Math.PI, F = -24, MARK = [0, F, -176.3], AT = [0, F, -196.1];
const IDLE = pose({ hip: [0, -0.17, -0.06], pel: [0, 12, 0], sp: [0, 34, 0], nk: [0, -26, 0], R: [-0.3, -0.78, 0.36], L: [0.34, -0.74, 0.46], fR: [-0.25, -0.14], fL: [0.25, 0.18], gR: 0.35, gL: 0.35, hR: [0, 10], hL: [0, 10] });
const HEAP = pose(IDLE, { hip: [0, -0.56, -0.04], pel: [0, 20, 0], sp: [0, 70, 0], nk: [0, 40, 0], R: [-0.14, -0.62, 0.42], L: [0.14, -0.62, 0.42] }), KNEEL = pose(IDLE, { hip: [0, -0.5, 0], pel: [0, 14, 0], sp: [0, 40, 0], nk: [0, -34, 6], R: [-0.3, -0.86, 0.34], L: [0.5, -0.74, 0.3], fR: [-0.2, -0.5], fL: [0.26, 0.2], gR: 0, gL: 0.2, jaw: 0.35 }), TALL = pose(IDLE, { hip: [0, -0.02, 0], pel: [0, 0, 0], sp: [6, 8, 0], nk: [-8, -6, 4], R: [-0.34, -0.9, 0.16], L: [0.34, -0.9, 0.16], gR: 0.1, gL: 0.1, jaw: 0.12 }), LEAN = pose(IDLE, { hip: [0, -0.12, 0.12], sp: [-10, 30, 0], nk: [14, -34, 8], R: [-0.3, -0.6, 0.62], gR: 0, jaw: 0.3 });

export default {
  id: 'shushna_intro', dur: 24, out: 1.4,
  *run(C) {
    const H = C.hero, b = C.boss('shushna'), head = (o) => H.head(o), face = (o) => (b?.rig?.joint ? b.rig.joint('hd', o) : o.set(AT[0], F + 2.5, AT[2])); C.music('silence', { fade: 2 }); H.mark(MARK, PI); H.look([0, F + 0.8, AT[2]]); const heat = (k) => { if (b) b.heatTo = k; };
    if (b) { b.rig.freq = 3; b.rig.lookW = 0; b.rig.set(HEAP); if (b.model) b.model.visible = false; b.solidity = 0; heat(0.1); } const whirl = C.attach('dust_whirl', AT, { scale: 0.55 }); C.sfx('boss_shushna_reform', { pos: AT, gain: 0.8 }); C.sfx('drag_dry', { pos: AT, gain: 0.7 });
    // low over the stones: dust that gathers against the wind
    C.shot({ pos: [[4.3, F + 0.5, -193.5], [3.1, F + 0.62, -193.0]], look: [[0, F + 0.55, AT[2]], (o) => face(o).setY(Math.max(F + 0.7, o.y - 0.75))], lag: 0.3, fov: [42, 46], sec: 6, stop: 2.4, hand: 0.4, focus: AT, free: true }); yield 1.5;
    if (b) { if (b.model) b.model.visible = true; C.tween(1.3, (k) => { b.solidity = k; if (b.model) b.model.scale.set(1 + 0.35 * (1 - k), 0.35 + 0.65 * k, 1 + 0.35 * (1 - k)); }); b.rig.to(KNEEL, 2.2, ease.io); } C.fx('husk_rise', { pos: AT, scale: 1.8 }); whirl.stop(1.5); heat(0.9); yield 0.9; const L = C.line('shushna.kindling', { pos: face(new C.THREE.Vector3()) }); yield 2.3;
    // across the black water
    C.shot({ pos: [[-0.98, F + 1.72, -173.6], [-0.8, F + 1.68, -174.1]], look: [[0.5, F + 1.5, -190], [0.3, F + 1.9, -196]], fov: [30, 27], sec: 5, stop: 4, focus: face, hand: 0.4 }); if (b) { b.rig.to(TALL, 2.4, ease.io); b.rig.lookW = 1; } heat(0.45); yield L; yield 0.8;
    // round him, as he goes round the pool
    C.shot({ pos: [[3.3, F + 1.25, -193.2], [1.1, F + 1.5, -192.2], [-1.9, F + 1.7, -192.9]], look: face, lag: 0.25, fov: [38, 34], sec: 6, ease: 'soft', stop: 2, focus: face, hand: 0.5, free: true }); const S = C.line('shushna.stayed', { pos: face(new C.THREE.Vector3()) }); yield 1.9; if (b) b.rig.to(LEAN, 1.6, ease.io); heat(1); C.fx('throat_light', { pos: face }); yield S; yield 0.25;
    // she sets her feet
    C.shot({ pos: [H.from(0.52, 1.18, 1.6), H.from(0.44, 1.3, 1.4)], look: H.frame(), fov: [33, 30], sec: 3.4, stop: 1.9, lag: 0.2, focus: head, hand: 0.5, see: [head] }); C.light({ shot: true, type: 'point', pos: H.from(-0.9, 1.5, 1.7).toArray(), color: [1, 0.52, 0.22], intensity: 3.2, radius: 4.5, flicker: 0.25 }); H.look(face); H.face('frown', 1); H.clip('Crouch_Idle_Loop', { fade: 1.1, loop: true, layer: 'base' }); yield 0.7; yield* C.say('ch2.ara.04', 0.35);
    C.shot({ pos: [H.from(0.44, 1.75, -2.9), H.from(0.42, 1.9, -3.9)], look: [H.from(0.42, 1.5, 9), H.from(0.42, 1.35, 9)], fov: [45, 51], sec: 1.4, stop: 8, ease: 'out' }); if (b) b.rig.to(IDLE, 1, ease.io); C.sfx('boss_shushna_inhale', { pos: AT, gain: 0.8 }); H.rest(0.6); yield 1.1;
  },
  end(C) { const b = C.boss('shushna'); if (b) { if (b.model) { b.model.visible = true; b.model.scale.set(1, 1, 1); } b.solidity = 1; b.heatTo = 0.25; b.rig.freq = 8; b.rig.lookW = 1; b.rig.to(IDLE, C.opts.fast ? 0.1 : 0.5, ease.io); } if (!C.opts.fast) C.settle(MARK, PI); },
};
