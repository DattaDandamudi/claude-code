// Morning in Naimisha. Nothing happens, for the first time in twelve years. She tells it to an empty seat, and then it is not quiet.
import { SEAT, FIRE, ctx } from '../../world/chapters/ch1/plan.js';
const PI = Math.PI, HEARTH = [0.34, 0, 1.86];

export default {
  id: 'epilogue', dur: 42, hold: true, bars: true,
  *run(C) {
    const G = C.G, H = C.hero, head = (o) => H.head(o); C.black(1); G.events.emit('fade', { k: 0, sec: 0 }); C.music('silence', { fade: 1 }); const river = C.loop('amb_river', { gain: 0.5, fade: 2 });
    if (G.chapter !== 1) { G.boss?.clear?.(); for (const R of [...(G.water?.rivs || [])]) R.remove?.(); G.world.moodOnEnter = false; G.setChapter?.(1); yield G.world.ready(1); G.world.moodOnEnter = true; } let R = G.water?.rivs?.[0]; if (!R && G.water?.rivers) { let got = false; G.water.rivers({ chapter: 1 }).then((r) => { R = r; got = true; }, () => { got = true; }); yield () => got; } R?.set?.(1); G.world.regrow?.(1); G.events.emit('world:rain', { k: 0 }); G.weather?.set?.('clear', 0); C.mood('credits', 0); ctx.stage?.fire?.(0.3, 0); ctx.stage?.ash?.(0, 0); const St = ctx.stage; St?.body?.stop?.(0); C.every(() => { if (St?.body3d?.visible) St.body3d.visible = false; }); C.defer(() => { if (St?.body3d) St.body3d.visible = true; }); // the seat is empty now
    const gy = C.ground(FIRE.x, FIRE.z + 2, 1), sit = [SEAT.at[0], gy, SEAT.at[1]];
    C.loop('amb_morning', { gain: 0.6, fade: 3 }); H.mark([1.6, gy, 7.5], PI); G.vajra?.setForm?.('none'); yield 0.4;
    // the clearing is green; she comes across it with the day's first work
    C.shot({ pos: [[-5.2, gy + 0.55, 5.2], [-4.4, gy + 0.95, 6.1]], look: [[0.6, gy + 1.1, 3.6], [0.2, gy + 1.1, 1.6]], fov: [40, 42], sec: 9, stop: 4, focus: head, hand: 0.3, ease: 'soft' }); C.black(0, 2); H.walk([HEARTH[0], gy, HEARTH[2]], { speed: 1.0, yaw: PI }); yield 2; const L1 = C.line('ep.ara.01'); yield 3.9; H.clip('Fixing_Kneeling', { fade: 0.9, loop: true }); H.look([FIRE.x, gy + 0.6, FIRE.z]); yield 1.2;
    C.shot({ pos: [[-2.05, gy + 0.6, 2.8], [-1.8, gy + 0.78, 2.6]], look: [(o) => head(o).setY(o.y - 0.02), (o) => head(o).setY(o.y - 0.12)], fov: [36, 33], sec: 7, stop: 2.2, focus: head, hand: 0.35, lag: 0.3 }); yield L1; H.face('smile', 0.7, 2); yield 1.6;
    // thunder, very far away. Her back is straight before she knows it
    const L2 = C.line('ep.ara.02'); yield C.len('ep.ara.02') * 0.55; C.sfx('thunder_far', { pos: [40, 60, -700], gain: 0.55 }); yield 0.5; H.rest(0.7); H.look([10, 130, -760]); yield 0.4; H.face('smile', 0.8); yield L2; yield 1.5;
    // his seat. Somebody has lit the lamps, and nobody is sitting there
    H.look(sit); C.shot({ pos: [[sit[0] + 4.4, gy + 0.75, sit[2] + 3.4], [sit[0] + 3.5, gy + 0.85, sit[2] + 2.8]], look: [[sit[0], gy + 0.75, sit[2]], [sit[0], gy + 0.8, sit[2]]], fov: [38, 35], sec: 6, stop: 2.8, hand: 0.3 }); yield 1; yield* C.say('ep.ara.03', 1);
    // and the river
    river.set({ gain: 0.9 }); C.shot({ pos: [[-14, 0.9, -68], [-15.6, 1.5, -74.5], [-15.9, 2.6, -79]], look: [[-17, -0.6, -100], [-10, 6, -240], [0, 60, -600]], fov: [42, 40], sec: 11, ease: 'inout', stop: 8, hand: 0.3, focus: 30, holds: 2 }); yield 1.6; yield* C.say('ep.ara.04', 3.4); C.black(1); yield 1.8;
  },
  end(C) { C.black(1); C.G.events.emit('fade', { k: 0, sec: 0 }); C.G.world?.regrow?.(1); if (!C.opts.fast && C.G.chapter === 1) C.settle(HEARTH, PI); },
};
