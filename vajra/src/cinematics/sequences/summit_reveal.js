// The only order he ever gave her twice. She has climbed with her eyes on her feet. This time there is somebody up there.
import { SPAWNS } from '../../world/layout.js';
const PI = Math.PI, [x, Y, z] = SPAWNS.summit.pos;

export default {
  id: 'summit_reveal', dur: 17, out: 1.8,
  setup(C) { const B = C.G.boss; C.v.up = !!C.boss('vritra') || !B?.prepare; if (!C.v.up) B.prepare('vritra', {}).then(() => { C.v.up = true; }, () => { C.v.up = true; }); }, // the fight takes over the same body
  *run(C) {
    const H = C.hero, head = (o) => H.head(o), HEAD = (o) => (C.boss('vritra')?.h?.p ? o.copy(C.boss('vritra').h.p) : o.set(0, Y + 13, z - 52)); C.music('silence', { fade: 2 }); H.mark([x, Y, z + 2.6], PI); H.look([x, Y, z - 1.6]); H.walk([x, Y, z], { speed: 0.8, yaw: PI }); C.loop('vritra_breath', { gain: 0.5, fade: 3 }); C.sfx('gust', { gain: 0.5 });
    // her face, looking at her feet
    C.shot({ pos: [[x - 0.55, Y + 0.95, z - 1.9], [x - 0.5, Y + 1.12, z - 1.55]], look: [H.at(0, 1.25, 0), H.frame()], fov: [37, 32], sec: 5.5, stop: 2.2, focus: head, lag: 0.25, hand: 0.6, see: [head] }); yield 2.6; const L = C.line('ch4.dad.01'); yield 1.0; H.look(HEAD); H.face('awe', 1); yield L; yield 0.7; yield () => C.v.up || C.t > 14;
    // up, and up
    C.shot({ pos: [[x + 1.15, Y + 1.15, z + 2.2], [x + 0.95, Y + 1.0, z + 2.5]], look: [[x - 0.3, Y + 0.3, z - 20], (o) => HEAD(o).lerp(new C.THREE.Vector3(x, Y + 9, z - 40), 0.5), HEAD], fov: [43, 47], sec: 7, stop: 8, focus: 40, ease: 'inout', hand: 0.5 }); yield 2.5; C.sfx('boss_vritra_moan', { gain: 0.5, rate: 0.9 }); C.shake(0.14, 2.5, 6); C.fx('dust_land', { pos: [x - 2, Y, z - 3], scale: 2 }); yield 4.2;
    C.shot({ pos: [H.from(0.44, 1.7, -3), H.from(0.43, 1.7, -3.6)], look: [H.from(0.43, 2.1, 8), H.from(0.43, 2, 8)], fov: [48, 51], sec: 1.5, stop: 8 }); yield 0.9;
  },
  end(C) { if (!C.opts.fast) C.settle([x, Y, z], PI); },
};
