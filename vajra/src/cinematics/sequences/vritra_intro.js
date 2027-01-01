// The hill opens its eyes. He is not angry. He wants to know whether his father sent her.
import { SPAWNS } from '../../world/layout.js';
const PI = Math.PI, Y = 60;

export default {
  id: 'vritra_intro', dur: 22, out: 1.6,
  *run(C) {
    const H = C.hero, G = C.G, b = C.boss('vritra') || G.boss?.active, V = (...p) => new C.THREE.Vector3(...p), head = (o) => H.head(o), P = G.player.pos, M = [0, Y, -541]; H.mark(M, PI); const f = b?.face, pt = (x, y, z) => (o) => (b?._pt ? b._pt(x, y, z, o) : o.set(x * 1, Y + 9 + y, -566 + z));
    const cin = b ? (b.cinema = { pos: V(-2, Y + 8.4, -575), look: V(0, Y + 3.2, -546), rate: 1.2, flow: 3 }) : null; if (b) C.defer(() => { if (b.cinema === cin) b.cinema = null; }); const low = (o) => { pt(0, 0, 4)(o); o.y = Y + 1.9 + (o.y - Y) * 0.32; return o; }; let lids = 1; if (f) C.every(() => { f.lids = lids; }); H.look(pt(0, 0.6, 5)); C.music('silence', { fade: 1 }); C.loop('vritra_breath', { gain: 0.8, fade: 1 });
    // across the ring, low: the slope behind her is breathing
    C.shot({ pos: [[2.1, Y + 1.0, -536.2], [1.5, Y + 1.25, -537.4]], look: [[-0.4, Y + 4.4, -566], [-0.6, Y + 5.6, -566]], fov: [48, 44], sec: 6, stop: 8, focus: 20, hand: 0.5 }); C.sfx('boss_vritra_moan', { pos: pt(0, 0, 4), gain: 0.9 }); C.shake(0.25, 2.6, 6); C.fx('rock_fall', { pos: [-4, Y + 7, -566], scale: 1.4 }); yield 3.7;
    // the eye
    C.shot({ pos: [pt(3.9, 2.4, 9.2), pt(3.3, 2.1, 8.4)], look: [pt(1.5, 1.0, 4.2), pt(1.4, 1.0, 4.4)], fov: [34, 28], sec: 5.5, stop: 2.8, focus: pt(1.5, 1.0, 4.4), hand: 0.2, free: true }); yield 0.9; C.tween(1.5, (k) => { lids = 1 - 0.72 * k; }); if (f) f.skin = 0.15; C.sfx('boss_vritra_rear', { gain: 0.35, rate: 0.7 }); yield 1.9; C.tween(0.16, (k) => { lids = 0.28 + 0.72 * k; }); yield 0.2; C.tween(0.5, (k) => { lids = 1 - 0.85 * k; }); yield 0.8;
    // between them
    if (cin) { cin.pos.set(-1.2, Y + 5.2, -569.5); cin.look.set(0, Y + 1.6, -541); cin.rate = 1.5; } C.shot({ pos: [[2.5, Y + 1.25, -537.5], [2.15, Y + 1.38, -537.9]], look: [[-0.9, Y + 3.0, -556], [-0.6, Y + 2.8, -556]], fov: [48, 45], sec: 7, stop: 5.6, focus: head, hand: 0.4, see: [head] }); yield 0.9; C.asked = true; yield* C.say('vritra.who', 0.9);
    // she does not say it
    C.shot({ pos: [H.from(-0.66, 1.32, 1.5), H.from(-0.5, 1.4, 1.26)], look: H.frame(), fov: [34, 30], sec: 4, stop: 2, focus: head, lag: 0.25, hand: 0.5, see: [head] }); C.light({ shot: true, type: 'point', pos: H.from(0.8, 1.9, 2.6).toArray(), color: [1, 0.55, 0.25], intensity: 2, radius: 5 }); H.face('frown', 0.8); yield 2.1;
    C.shot({ pos: [H.from(0.75, 1.15, -2.3), H.from(0.5, 1.5, -3.1)], look: [low, low], lag: 0.4, fov: [46, 50], sec: 5, stop: 8, focus: 20, hand: 0.5 }); const L = C.line('vritra.hold'); yield 1.2; if (cin) { cin.pos.set(-3, Y + 11.5, -577); cin.rate = 1.1; } yield L; C.sfx('boss_vritra_rear', { gain: 0.8 }); C.shake(0.35, 1.2, 8); yield 0.8;
  },
  end(C, { skipped }) { const b = C.boss('vritra') || C.G.boss?.active; if (b) { b.cinema = null; if (b.face) { b.face.lids = 0.1; } } if (b && (!skipped || C.asked)) b.introSeen = true; /* he asks once */ if (!C.opts.fast && !(Math.hypot(C.G.player.pos.x, C.G.player.pos.z + 560) < 31)) C.settle([0, Y, -541], PI); },
};
