// Three blows. Each one is a promise kept to somebody else: the gods, his craft, his son. There is no hand and no hammer: the iron only rings.
import { FORGE, ctx } from '../../world/chapters/ch3/plan.js';
const PI = Math.PI, Y = FORGE.y, [ax, az] = FORGE.anvil, TOP = [ax, Y + 1.09, az], MARK = [0.55, Y, -363.55], F = FORGE.face;
/** The weapon lies along the iron: drop() would stand it on its end. */
const lay = (C) => {
  const V = C.G.vajra, { Vector3: V3, Matrix4 } = C.THREE; if (!V || V.form === 'none') return; if (V.state !== 'stuck') V.drop?.(new V3(...TOP), new V3(0, 1, 0)); if (V.state !== 'stuck' || !V.quat || !V.p0) return;
  const along = new V3(1, 0, -0.16).normalize(), up = new V3(0, 1, 0), x = new V3().crossVectors(along, up); V.pos.set(ax, TOP[1] + (V.form === 'vajra' ? 0.076 : 0.028), az); V.quat.setFromRotationMatrix(new Matrix4().makeBasis(x, along, up)); V.p0.copy(V.pos); V.q0?.copy(V.quat); if (V.wob) V.wob.a = V.wob.v = 0;
};

export default {
  id: 'reforge', dur: 30, out: 1.5,
  *run(C) {
    const G = C.G, H = C.hero, st = ctx.stage, head = (o) => H.head(o), yaw = Math.atan2(ax - MARK[0], az - MARK[2]); C.music('silence', { fade: 1 }); C.mood('ch3_forge', 1, { fogDensity: 0.005 }); st?.hammer?.(false); lay(C); H.mark(MARK, yaw); H.look(TOP); H.face('frown', 0.8);
    const hot = C.light({ type: 'point', pos: [ax - 0.3, Y + 1.35, az + 0.25], color: [1, 0.55, 0.22], intensity: 1.4, radius: 5 }), fill = C.light({ type: 'point', pos: [-1.3, Y + 1.5, -365.3], color: [1, 0.5, 0.2], intensity: 4, radius: 5, flicker: 0.3 }); C.light({ type: 'point', pos: [2.3, Y + 2.7, -362.1], color: [0.5, 0.72, 1], intensity: 4, radius: 5 }); const hit = (i) => { lay(C); st?.blow?.(i); C.flash([1, 0.85, 0.62], 0.25 + 0.2 * i, 0.35); C.tween(1.8, (k) => hot.set({ intensity: 1.4 + 0.5 * i + (26 + 22 * i) * (1 - k) ** 3 })); C.shake(0.2 + 0.12 * i, 0.8, 12); };
    // the bone, alone on the iron. Behind it, out of focus, a face
    C.shot({ pos: [[ax + 0.85, Y + 1.44, az + 1.5], [ax + 0.6, Y + 1.36, az + 1.2]], look: [[ax + 0.05, Y + 1.12, az], [ax + 0.02, Y + 1.13, az]], fov: [32, 29], sec: 4.5, stop: 2, focus: TOP, hand: 0.2, free: true }); C.sfx('bellows', { pos: [-4.5, Y + 1, -367], gain: 0.9 }); yield 2.6; C.fx('kiln_breath', { pos: [-3.6, Y + 1, -366.4], scale: 0.9 }); yield 0.8; hit(1); yield 1.3;
    // his terms
    C.shot({ pos: [[2.9, Y + 1.5, -362.1], [2.5, Y + 1.7, -362.4]], look: [[0.5, Y + 2.8, -369], [0.45, Y + 3.3, -370]], fov: [46, 44], sec: 7.5, stop: 5.6, focus: 8, hand: 0.3 }); yield 0.2; yield* C.say('ch3.tva.07', 0.4);
    // her face, lit by it
    C.shot({ pos: [[ax + 0.1, Y + 1.36, az + 0.42], [ax - 0.02, Y + 1.38, az + 0.62]], look: H.frame(), fov: [33, 29], sec: 4, stop: 2.4, focus: head, hand: 0.4, lag: 0.2, free: true }); yield 0.9; hit(2); H.face('effort', 1, 1.2); H.clip('Hit_Chest', { fade: 0.08, speed: 0.55, hold: false }); yield 1.6; H.face('frown', 0.6); yield 0.5;
    // the third
    C.shot({ pos: [[ax - 1.9, Y + 0.95, az + 2.1], [ax - 1.5, Y + 1.0, az + 1.75]], look: [[ax + 0.05, Y + 1.25, az], [ax, Y + 1.15, az]], fov: [44, 40], sec: 5, stop: 3.2, focus: TOP, hand: 0.35, free: true }); C.sfx('boss_yantra_gear', { pos: TOP, gain: 0.3 }); yield 1.5; hit(3); G.time?.slow?.(0.35, 0.5); G.vajra?.setForm?.('vajra'); lay(C); C.sting('st_victory'); yield 1.1; C.sfx('vajra_reforged', { pos: TOP, gain: 0.8 }); yield 1.5;
    // what lies there now
    C.shot({ pos: [[ax + 0.72, Y + 1.56, az + 0.98], [ax + 0.4, Y + 1.46, az + 0.95], [ax - 0.05, Y + 1.44, az + 1.0]], look: [[ax + 0.06, Y + 1.13, az], [ax, Y + 1.13, az]], fov: [33, 30], sec: 6.5, stop: 2.2, focus: TOP, hand: 0.15, free: true }); const arcs = C.attach('rudra_arc', TOP, { scale: 0.25 }); C.after(1.6, () => arcs.stop(0.8)); yield 1.5; const L = C.line('ch3.tva.08'); yield 3.2;
    C.shot({ pos: [H.from(0.75, 1.5, 1.3), H.from(0.6, 1.5, 1.12)], look: H.frame(), fov: [34, 31], sec: 4.5, stop: 2, focus: head, lag: 0.25, hand: 0.4, free: true }); H.look([0, Y + 6, F]); H.face('calm'); yield 1.2; H.face('awe', 1); yield L; yield 0.9;
    C.shot({ pos: [H.from(0.5, 1.65, -2.4), H.from(0.44, 1.7, -3)], look: [H.from(0.35, 1.3, 2), H.from(0.3, 1.35, 3)], fov: [46, 49], sec: 1.5, stop: 5.6, focus: TOP }); yield 0.9;
  },
  end(C) { const V = C.G.vajra, st = ctx.stage; if (V?.form !== 'vajra') V?.setForm?.('vajra'); if (!C.opts.fast) { lay(C); C.settle(MARK, PI); } if (st) { st.hammer?.(false); st.forged = true; } },
};
