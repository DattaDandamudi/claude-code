// "A hand goes into the ash, and the ash is warm." Three pictures: the bone among the embers; her face across the fire; and the old man, out of focus until he makes his joke.
import { FIRE, SEAT, ctx } from '../../world/chapters/ch1/plan.js';
const MARK = [0.34, 0, 1.52], PI = Math.PI;

export default {
  id: 'bone_wakes', dur: 17, out: 1.6,
  *run(C) {
    const G = C.G, H = C.hero, st = ctx.stage, fy = C.ground(FIRE.x, FIRE.z, 0.3) * 0 + (G.world?.terrain?.heightAt?.(FIRE.x, FIRE.z) || 0), bone = [FIRE.x, fy + 0.74, FIRE.z], sit = [SEAT.at[0], fy + 1.3, SEAT.at[1]], head = (o) => H.head(o);
    st?.fire?.(0.4, 4); C.music('silence', { fade: 3 }); C.sfx('foley_cloth', { gain: 0.5 }); H.mark(MARK, PI); H.look(bone); H.face('frown', 0.4);
    // the thing itself, where he was
    C.shot({ pos: [[-1.02, fy + 1.5, 0.86], [-0.72, fy + 1.24, 0.66]], look: bone, fov: [36, 31], sec: 4.4, stop: 2, hand: 0.3, focus: bone }); C.light({ shot: true, type: 'point', pos: [-0.5, fy + 1.15, 0.2], color: [1, 0.5, 0.2], intensity: 2.2, radius: 2.4, flicker: 0.5 });
    const L1 = C.line('ch1.dad.04'); yield 1.5; H.clip('Kneel_Take', { fade: 0.6, speed: 0.78 }); yield 1.5;
    // across the corner of the hearth
    C.shot({ pos: [[-1.5, fy + 1.5, 0.08], [-1.16, fy + 1.44, 0.3]], look: [H.at(0, 1.0, 0.1), (o) => H.chest(o).setY(o.y + 0.08)], fov: [37, 31], sec: 7, focus: head, stop: 2, lag: 0.3, see: [head] });
    yield L1; st?.fire?.(0.5, 1); C.fx('ember_drift', { pos: bone, scale: 0.9 }); C.sfx('fire_ignite', { pos: bone, gain: 0.35 }); if (st?.bone) st.bone.visible = false; G.vajra?.setForm?.('asthi'); yield 0.25; C.sfx('vajra_ring', { pos: bone, gain: 0.7 }); H.face('calm'); yield* C.say('ch1.ara.02', 0.3);
    // he is there. He always was
    H.look(sit); C.shot({ pos: [[3.95, fy + 1.5, 2.5], [3.75, fy + 1.52, 2.42]], look: [[sit[0], sit[1] + 0.02, sit[2] + 0.3], [sit[0], sit[1] + 0.02, sit[2]]], fov: [16.5, 15], sec: 4.4, focus: head, stop: 1.8, ease: 'out', see: [head] });
    const L2 = C.line('ch1.dad.05'); C.light({ shot: true, type: 'point', pos: [sit[0] + 1.3, sit[1] - 0.1, sit[2] + 0.8], color: [1, 0.5, 0.18], intensity: 13, radius: 4.5, flicker: 0.3 }); yield 0.8; C.rack(sit, { stop: 1.8, sec: 0.9 }); yield C.len('ch1.dad.05') * 0.5 + 0.6;
    // and she, before she remembers that she is angry with him
    C.shot({ pos: [[-1.0, fy + 1.5, 0.3], [-0.84, fy + 1.5, 0.45]], look: H.frame(), fov: [31, 28], sec: 4, focus: head, stop: 1.9, lag: 0.3, see: [head] }); yield 0.5; H.face('smile', 0.9, 1.7); yield L2; yield 1.2; H.face('calm'); H.look([0, fy + 1, -3]); H.rest(1.1); st?.fire?.(0.35, 5);
    C.shot({ pos: [[1.1, fy + 1.75, 4.6], [0.95, fy + 1.8, 4.9]], look: [[-0.1, fy + 1.3, -2], [-0.1, fy + 1.25, -2]], fov: [47, 50], sec: 1.6, stop: 8, ease: 'out', see: [head] }); yield 1;
  },
  end(C) { const st = ctx.stage; if (st?.bone) st.bone.visible = false; st?.fire?.(0.35, 6); C.G.vajra?.setForm?.('asthi'); if (!C.opts.fast) C.settle(MARK, PI); C.music('explore', { fade: 4 }); },
};
