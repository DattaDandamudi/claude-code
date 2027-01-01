// A doorkeeper does its job. It asks what she carries; she shows it; it lifts the weight that weighs. Three stones light on three counts.
import { pose, ease } from '../../game/boss/common.js';
import { COURT } from '../../world/chapters/ch3/plan.js';
const PI = Math.PI, Y = COURT.y, MARK = [0, Y, -317.2];
const STAND = pose({ hip: [0, 0, 0], sp: [0, 0, 0], nk: [0, 4, 0], R: [-0.5, -0.62, 0.3], L: [0.24, -0.34, 0.7], w: [0, 1, 0], fR: [-0.2, 0], fL: [0.2, 0], gR: 1, gL: 0.9, eL: 25, wr: [1, 0, 0] });
const SLEEP = pose(STAND, { hip: [0, -0.1, 0], sp: [0, 20, 0], nk: [0, 34, 0], R: [-0.42, -0.8, 0.22] }), LOOK = pose(STAND, { hip: [0, -0.04, 0.05], sp: [0, 14, 0], nk: [0, 26, 0] }), WEIGH = pose(STAND, { hip: [0, -0.06, -0.04], pel: [14, 0, 0], sp: [10, -6, 0], nk: [-14, 12, 0], R: [-0.66, 0.42, 0.3], w: [0.05, 1, 0.16] });

export default {
  id: 'yantra_intro', dur: 26, out: 1.5,
  *run(C) {
    const H = C.hero, b = C.boss('yantra'), head = (o) => H.head(o), bp = b?.pos || { x: 0, y: 12.05, z: -327.5 }, face = (o) => (b?.rig?.joint ? b.rig.joint('hd', o) : o.set(bp.x, bp.y + 3.5, bp.z)); const B = [bp.x, bp.y, bp.z]; C.music('silence', { fade: 2 });
    if (b) { b.rig.freq = 3; b.rig.lookW = 0; b.rig.set(SLEEP); b.awakeTo = 0; } H.mark([2.1, Y, -305], PI); H.look(B); H.walk([1.7, Y, -313], { speed: 1.5 });
    // past its elbow: a bronze that has stood here longer than the moss, and somebody small
    C.shot({ pos: [[2.4, Y + 2.5, B[2] - 2.9], [1.9, Y + 2.7, B[2] - 2.5]], look: [[-0.5, Y + 1.5, -307], [-0.2, Y + 1.5, -311]], fov: [27, 24], sec: 4.6, stop: 2.4, hand: 0.3, focus: head, free: true }); yield 3.2;
    // it wakes
    C.shot({ pos: [[-1.3, Y + 2.1, B[2] + 3.2], [-0.9, Y + 2.5, B[2] + 3]], look: face, lag: 0.35, fov: [34, 30], sec: 5, stop: 2.2, focus: face, hand: 0.3 }); yield 0.5; if (b) { b.awakeTo = 1; b.cue?.('wake'); b.rig.to(STAND, 1.5, ease.io); } C.fx('gear_steam', { pos: [bp.x, Y + 2.2, bp.z + 0.4], scale: 1 }); C.shake(0.14, 0.7, 12); yield 0.9; const L = C.line('yantra.halt'); if (b) b.rig.lookW = 1; yield L; yield 0.3;
    // she has an answer
    H.mark(MARK, PI); H.look(face); C.shot({ pos: [H.from(-0.72, 1.36, 1.75), H.from(-0.56, 1.4, 1.5)], look: [H.at(0, 1.28, 0.15), H.at(0, 1.36, 0.1)], fov: [37, 33], sec: 5, stop: 2, focus: head, see: [head] }); C.light({ shot: true, type: 'point', pos: H.from(0.7, 1.9, 1.9).toArray(), color: [1, 0.55, 0.25], intensity: 2.8, radius: 5, flicker: 0.2 }); C.light({ shot: true, type: 'point', pos: H.from(-1.3, 2.3, -1.5).toArray(), color: [0.5, 0.7, 1], intensity: 3, radius: 4.5 }); H.clip('Offer_Bone', { fade: 0.4, speed: 0.95 }); yield 1.3; if (b) b.rig.to(LOOK, 1.4, ease.io); yield* C.say('ch3.ara.03', 0.7);
    // it bends down to look, and then it lifts
    C.shot({ pos: [H.from(0.95, 0.95, -1.9), H.from(0.8, 0.85, -1.5)], look: [[-0.2, Y + 2.7, B[2]], [-0.4, Y + 3.3, B[2]]], fov: [42, 46], sec: 7, stop: 4, focus: face, hand: 0.4, ease: 'soft' }); const W = C.line('yantra.weigh'), T = C.len('yantra.weigh'); yield T * 0.4;
    for (let i = 1; i <= 3; i++) { if (b) { if (b.gem) b.gem[i - 1] = 1; b.cue?.('beat'); } C.G.events.emit('boss:beat', { id: 'yantra', n: i, of: 3, kind: 'cine' }); C.shake(0.06 * i, 0.3, 14); if (i === 3) { if (b) { b.rig.freq = 5; b.rig.to(WEIGH, 0.9, ease.io); } H.rest(0.6); H.face('effort', 0.5); C.sfx('boss_yantra_gear', { pos: B, gain: 0.8 }); } yield T * 0.17; }
    yield W; C.shot({ pos: [H.from(0.44, 1.7, -3), H.from(0.43, 1.75, -3.7)], look: [H.from(0.43, 1.9, 8), H.from(0.43, 1.7, 8)], fov: [46, 50], sec: 1.6, stop: 8, ease: 'out', blend: 1.1 }); yield 1.2;
  },
  end(C) { const b = C.boss('yantra'); if (b) { b.awakeTo = 1; b.rig.freq = 7; b.rig.lookW = 1; b.rig.to(STAND, C.opts.fast ? 0.1 : 0.9, ease.io); } if (!C.opts.fast) C.settle(MARK, PI); },
};
