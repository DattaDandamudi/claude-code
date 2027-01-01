// He breathes in, and in. Five seconds: the dust goes first, then the rain of small stones, then her shawl, and then she has to hold on.
const Y = 60;

export default {
  id: 'yawn', dur: 5.2, out: 0.7,
  *run(C) {
    const G = C.G, H = C.hero, b = C.boss('vritra') || G.boss?.active, P = G.player, head = (o) => H.head(o), V3 = C.THREE.Vector3, pt = (x, y, z) => (o) => (b?._pt ? b._pt(x, y, z, o) : o.set(x, Y + 7 + y, -580 + z)); const a = (b?.spine?.theta ?? -2.14) + 0.55, spot = new V3(Math.sin(a) * 30.5, Y + 6.4, -560 + Math.cos(a) * 30.5);
    const from = b?.h?.p ? b.h.p.clone() : spot; if (b) { b.cinema = { pos: from.clone().lerp(new V3(from.x, Y + 7.5, from.z), 0.8), look: P.pos.clone().setY(Y + 3), rate: 2.2, flow: 1 }; C.defer(() => { b.cinema = null; }); } H.turn(from, 0.3); H.look(pt(0, 0, 4)); if (b?.face) { const f = b.face; C.tween(4.4, (k) => { f.jaw = 0.85 * k; f.lids = 0.15 + 0.8 * k; f.throat = 0.25 * k; }); }
    C.sfx('boss_vritra_yawn_build', { pos: pt(0, 0, 4), gain: 1 }); C.shot({ pos: [pt(6.5, -1.2, 14), pt(5.2, -1.6, 12)], look: [pt(0, 0.1, 4), pt(0, 0.4, 4)], fov: [44, 40], sec: 3, stop: 5.6, focus: pt(0, 0, 5), hand: 0.3, free: true }); yield 2.3;
    C.fx('dust_whirl', { pos: P.pos.clone(), scale: 0.8 }); H.clip('Guard_Loop', { fade: 0.35, loop: true }); H.face('effort', 1); C.shot({ pos: [H.from(0.95, 1.05, -3.2), H.from(0.7, 1.35, -3.9)], look: [pt(0, -0.8, 5), pt(0, -0.2, 5)], fov: [50, 56], sec: 3, ease: 'in', stop: 8, focus: 18, hand: 1, lag: 0.2 }); C.shake(0.3, 2.6, 11); yield 2.9;
  },
  end(C) { const b = C.boss('vritra') || C.G.boss?.active; if (b) b.cinema = null; },
};
