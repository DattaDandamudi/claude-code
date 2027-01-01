// He breathes in, and in. Five seconds: the dust goes first, then the rain of small stones, then her shawl, and then she has to hold on.
const Y = 60;

export default {
  id: 'yawn', dur: 5.2, out: 0.7,
  *run(C) {
    const G = C.G, H = C.hero, b = C.boss('vritra') || G.boss?.active, P = G.player, head = (o) => H.head(o), V3 = C.THREE.Vector3, pt = (x, y, z) => (o) => (b?._pt ? b._pt(x, y, z, o) : o.set(x, Y + 7 + y, -580 + z)); const a = (b?.spine?.theta ?? -2.14) + 0.55, spot = new V3(Math.sin(a) * 30.5, Y + 6.4, -560 + Math.cos(a) * 30.5);
    const over = (f, m = 0.9) => (o) => { f(o); o.y = Math.max(o.y, Y + m); return o; }; // never from under the paving, however low he lies
    // he draws his head back to breathe: room between his mouth and her, or his lip hides them both
    const from = b?.h?.p ? b.h.p.clone() : spot, to = new V3(from.x - P.pos.x, 0, from.z - P.pos.z); if (to.lengthSq() < 1) to.set(0, 0, -1); to.setLength(Math.max(18, to.length())).add(P.pos); { const x = to.x, z = to.z + 560, r = Math.hypot(x, z); if (r > 30) { to.x = x * 30 / r; to.z = z * 30 / r - 560; } } to.y = Y + 6.9; const near = Math.hypot(to.x - P.pos.x, to.z - P.pos.z) < 15;
    if (b) { b.cinema = { pos: to, look: P.pos.clone().setY(Y + 3), rate: 2.2, flow: 1 }; C.defer(() => { b.cinema = null; }); } H.turn(from, 0.3); H.look(pt(0, 0, 4)); if (b?.face) { const f = b.face; C.tween(4.4, (k) => { f.jaw = 0.85 * k; f.lids = 0.15 + 0.8 * k; f.throat = 0.25 * k; }); }
    C.sfx('boss_vritra_yawn_build', { pos: pt(0, 0, 4), gain: 1 }); C.shot({ pos: [over(pt(6.5, -1.2, 14)), over(pt(5.2, -1.6, 12))], look: [pt(0, 0.1, 4), pt(0, 0.4, 4)], fov: [44, 40], sec: 3, stop: 5.6, focus: pt(0, 0, 5), hand: 0.3, free: true }); yield 2.3;
    if (near) { const c = new V3(-to.x, 0, -560 - to.z).setLength(17).add(to); H.mark([c.x, P.pos.y, c.z], Math.atan2(to.x - c.x, to.z - c.z)); } // she had her back to the rim: on the cut she stands on the open side of him
    C.fx('dust_whirl', { pos: P.pos.clone(), scale: 0.8 }); H.clip('Guard_Loop', { fade: 0.35, loop: true }); H.face('effort', 1); C.shot({ pos: [H.from(0.95, 1.05, -3.2), H.from(0.7, 1.35, -3.9)], look: [pt(0, -0.8, 5), pt(0, -0.2, 5)], fov: [50, 56], sec: 3, ease: 'in', stop: 8, focus: 18, hand: 1, lag: 0.2 }); C.shake(0.3, 2.6, 11); yield 2.9;
  },
  end(C) { const b = C.boss('vritra') || C.G.boss?.active; if (b) b.cinema = null; },
};
