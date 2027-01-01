// He lets go. The water does not fall on the world, it comes home to it: over the ring, over the rim, down the stair of wind, out to the plain and a brown dot of an ashram that turns green. And then somebody smells rain.
const PI = Math.PI, Y = 60, C0 = [0, -560], AIR = { haze: 0.06, fogDensity: 0.0004, sunIntensity: 13, rain: 0.18, exposureBias: -0.25 }; // from up there the air and the rain have to be thinner, or there is no world below them

export default {
  id: 'release', dur: 47, out: 2,
  setup(C) { const W = C.G.water; C.v.R = C.boss('vritra')?.R7 || W?.rivs?.[0] || null; if (!C.v.R) W?.rivers?.({ chapter: C.G.chapter === 4 ? 4 : C.G.chapter })?.then?.((R) => { C.v.R = R; if (!(R.t >= 0)) R.release?.(22); }); },
  *run(C) {
    const G = C.G, H = C.hero, b = C.boss('vritra') || G.boss?.active, V3 = C.THREE.Vector3, head = (o) => H.head(o), P = G.player.pos, pt = (x, y, z) => (o) => (b?._pt ? b._pt(x, y, z, o) : o.set(C0[0] + x - 6, Y + 4 + y, C0[1] - 14 + z)); C.music('silence', { fade: 2 }); const roar = C.loop('amb_falls', { gain: 0.35, fade: 3 });
    // where she stands: a few steps before his stone face, whatever the fight has left
    const hp = pt(0, 0, 5)(new V3()), mk = new V3(P.x - hp.x, 0, P.z - hp.z); if (mk.length() < 0.1) mk.set(0, 0, 1); mk.normalize().multiplyScalar(5.2).add(hp); if (Math.hypot(mk.x - C0[0], mk.z - C0[1]) > 29) { const k = 29 / Math.hypot(mk.x - C0[0], mk.z - C0[1]); mk.set(C0[0] + (mk.x - C0[0]) * k, 0, C0[1] + (mk.z - C0[1]) * k); } H.mark([mk.x, Y, mk.z], Math.atan2(hp.x - mk.x, hp.z - mk.z)); H.look(pt(0, 1, 4)); H.face('calm');
    // the stone has a closed eye. His own coils lie on one side of it: look from the other
    const free = (q) => { let m = 99; if (!b?.spine?.at) return m; const c = pt(q * 5.4, 2, 9)(new V3()), n = []; for (let i = 13; i < 120; i += 3) { b.spine.at(i, n); m = Math.min(m, Math.hypot(n[0] - c.x, n[1] - c.y, n[2] - c.z) - (b.spine.girth?.(i) || 2)); } return m; }, q = free(1) > free(-1) ? 1 : -1;
    C.shot({ pos: [pt(q * 6.2, 2.6, 12.6), pt(q * 6.6, 2.4, 10.4), pt(q * 6.9, 2.2, 8.2)], look: [pt(0, 0.3, 4.6), pt(q * 0.3, 0.55, 4.2), pt(q * 0.6, 0.75, 3.9)], fov: [39, 32], sec: 8.5, ease: 'soft', stop: 3.2, focus: pt(q * 1.5, 0.9, 3.6), hand: 0.2, free: true }); yield 1.6; yield* C.say('vritra.last', 1.6);
    // she lets the weapon hang
    C.shot({ pos: [H.from(-0.75, 1.15, 1.9), H.from(-0.5, 1.32, 1.5)], look: H.frame(), fov: [36, 32], sec: 6, stop: 2, focus: head, lag: 0.3, hand: 0.4, see: [head] }); C.light({ shot: true, type: 'point', pos: H.from(-0.9, 1.9, 2.4).toArray(), color: [1, 0.78, 0.56], intensity: 3, radius: 5 }); yield 1.4; H.look(H.from(0.6, 0, 1.4)); yield 1.6; H.look(H.from(-1.5, 14, 3)); H.face('awe', 1); C.music('release', { fade: 4 }); yield 1.9;
    // up, until he is a hill with seven springs
    C.shot({ pos: [[mk.x + 2.2, Y + 2.2, mk.z + 4], [mk.x + 5, Y + 13, mk.z + 13], [8, Y + 34, C0[1] + 48], [12, Y + 42, C0[1] + 64]], look: [[mk.x, Y + 1.2, mk.z], [0, Y + 2, C0[1]], [0, Y - 2, C0[1] - 6]], fov: [48, 52], sec: 8.5, ease: 'inout', stop: 8, hand: 0.3, focus: 40, holds: 2 }); yield 7.2;
    // over the rim
    const F = (C.v.R?.falls || []).slice().sort((a, q) => q.height - a.height)[0]; if (F) { const out = new V3(F.foot.x - C0[0], 0, F.foot.z - C0[1]).normalize(), side = new V3(-out.z, 0, out.x), h = F.height, at = (o, s, y) => [F.foot.x + out.x * o + side.x * s, F.foot.y + y, F.foot.z + out.z * o + side.z * s]; C.shot({ pos: [at(h * 0.9 + 4, 5, h * 0.95), at(h * 0.9 + 6, 3, h * 0.3 + 1.4)], look: [[F.top.x, F.top.y, F.top.z], [(F.top.x + F.foot.x) / 2, F.foot.y + h * 0.35, (F.top.z + F.foot.z) / 2]], fov: [50, 46], sec: 5.5, ease: 'soft', stop: 8, hand: 0.3, focus: h + 5 }); roar.set({ gain: 0.7 }); yield 4.6; }
    // and out: back over everything she walked through. His father's house, the gate, the well, full; the river; a tree
    b?.lieDown?.(); /* and the way down is free */ C.mood('ch4_release', 0, AIR); C.shot({ pos: [[20, Y + 5, -520], [-24, Y + 10, -455], [-52, Y - 2, -370], [-56, Y - 16, -285]], look: [[2, 34, -320], [-6, 8, -210], [-12, 0, -110], [-14, 2, -50]], fov: [46, 41], sec: 9.5, ease: 'soft', stop: 8, hand: 0.3, focus: 300, holds: 3 }); roar.set({ gain: 0.3 }); yield 7.8; C.mood('ch4_release', 0);
    // what it smells like
    H.mark([0, Y, C0[1] + 27.5], 0); H.look([6, Y + 2, C0[1] + 90]); C.shot({ pos: [H.from(0.62, 1.44, 1.35), H.from(0.46, 1.5, 1.08)], look: H.frame(), fov: [33, 29], sec: 7.5, stop: 1.8, focus: head, lag: 0.3, hand: 0.35, see: [head] }); yield 1.5; H.face('dead', 0.75); yield 1.3; H.face('smile', 0.6); yield* C.say('ch4.ara.06', 0.6); H.face('smile', 1); yield 0.9;
    // the hymn, over all of it
    C.shot({ pos: [[3.4, Y + 2.4, C0[1] + 22.6], [2.2, Y + 7.5, C0[1] + 14]], look: [[0, Y + 1.5, C0[1] + 34], [0, Y - 8, C0[1] + 90]], fov: [46, 52], sec: 12, ease: 'inout', stop: 11, hand: 0.25, focus: 60, holds: 1 }); yield 0.9; yield C.verse('verse.release', 1.8); yield 6.2; yield C.verse(null, 1.4); yield 0.4;
  },
  end(C) { (C.boss('vritra') || C.G.boss?.active)?.lieDown?.(); if (C.skipped) C.mood('ch4_release', 0); const R = C.v.R || C.boss('vritra')?.R7 || C.G.water?.rivs?.[0]; if (R?.set) { R.set(1); } C.G.world?.regrow?.(1); C.music('release', { fade: 2 }); if (!C.opts.fast) C.settle([0, Y, C0[1] + 27.5], 0); void PI; },
};
