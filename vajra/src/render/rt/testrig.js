// ?testscene=1&rtrig=mirror|shadow|bleed, or with the world system rtrig=hall|stepwell   small sets that show what only ray tracing can do. Placed in the plaza of debug/testscene.js, away from its columns.
import * as THREE from 'three';
import { patch } from '../materials/patch.js';
export default function rig(G, which) {
  const S = new THREE.Group(); S.name = 'rt-rig'; G.scene.add(S); const mat = (p) => patch(new THREE.MeshStandardMaterial(p), { macro: 0, detail: 0, wet: 0, dust: 0 });
  const add = (g, m, x, y, z, ry = 0) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.rotation.y = ry; o.castShadow = o.receiveShadow = true; o.userData.rt = true; S.add(o); return o; }, box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
  if (which === 'mirror') { // spheres look at a red arch, a teal wall and a glowing panel that stand BEHIND the camera
    const O = [0, 0, 30], sg = new THREE.SphereGeometry(0.9, 64, 40); [0.03, 0.16, 0.32].forEach((r, i) => add(sg, mat({ color: 0xffd9a0, roughness: r, metalness: 1 }), (i - 1) * 2.1, 0.92, O[2] - 4));
    add(box(12, 0.1, 14), mat({ color: 0x20201e, roughness: 0.08, metalness: 0 }), 0, -0.04, O[2]); add(box(0.5, 4, 0.5), mat({ color: 0xb02a18, roughness: 0.7 }), -1.6, 2, O[2] + 4.2); add(box(0.5, 4, 0.5), mat({ color: 0xb02a18, roughness: 0.7 }), 1.6, 2, O[2] + 4.2); add(box(4.2, 0.6, 0.6), mat({ color: 0xb02a18, roughness: 0.7 }), 0, 4.3, O[2] + 4.2);
    add(box(0.3, 3, 6), mat({ color: 0x1f8a80, roughness: 0.7 }), 5, 1.5, O[2] + 1); add(box(0.1, 1.4, 1.4), mat({ color: 0x110a05, emissive: 0xff8a30, emissiveIntensity: 6 }), -5, 1.6, O[2] + 1.5);
  } else if (which === 'shadow') { // a tall pole, a lattice and a ball: the penumbra must open with the distance to the caster
    const m = mat({ color: 0xb9ad9a, roughness: 0.9 }), z = 30; add(box(16, 0.2, 16), m, 0, -0.08, z); add(box(0.25, 5, 0.25), mat({ color: 0x8a5a34, roughness: 0.8 }), -2, 2.5, z); add(new THREE.SphereGeometry(0.5, 32, 20), mat({ color: 0x3f6f8a, roughness: 0.6 }), 1.2, 0.52, z); for (let i = 0; i < 5; i++) add(box(0.1, 2.4, 0.1), m, 2.6, 1.2, z - 2.6 + i * 0.35); add(box(0.12, 0.1, 1.7), m, 2.6, 2.4, z - 1.9);
  } else if (which === 'bleed') { // Cornell-ish room corner in daylight
    const w = mat({ color: 0xd8d2c6, roughness: 0.92 }), z = 30; add(box(7, 0.2, 7), w, 0, -0.08, z); add(box(0.3, 3.4, 7), mat({ color: 0xc21d10, roughness: 0.9 }), -3, 1.7, z); add(box(7, 3.4, 0.3), w, 0, 1.7, z - 3.2); add(box(0.3, 3.4, 7), mat({ color: 0x1f8f3a, roughness: 0.9 }), 3, 1.7, z); add(box(7, 0.3, 4.2), w, 0, 3.5, z - 1.4); add(box(1.1, 1.1, 1.1), w, -1.2, 0.57, z - 1, 0.5); add(new THREE.SphereGeometry(0.6, 40, 26), w, 1.2, 0.62, z - 0.6);
  }
  if (which === 'hall') return hall(G); if (which === 'stepwell') return stepwell(G);
  S.updateMatrixWorld(true); return S;
}

/** A pillared hall from the temple kit on the temple pad (x 0, z -311), open to the sky on one side: polished floor, off-screen pillars, lamps. Needs the world system. resolves __rig. */
function hall(G) {
  const P = [0, 12, -311], go = async () => {
    const W = G.world, K = 'kit_temple/', o = { chapter: 3 }, at = (x, y, z, r = 0) => ({ pos: [P[0] + x, P[1] + y, P[2] + z], rotY: r, ...o });
    for (let i = -3; i < 3; i++) for (let j = -4; j < 4; j++) W.place(K + 'floor_3' + 'abc'[(i * 7 + j * 3 + 60) % 3], at(i * 3 + 1.5, 0.02, j * 3 + 1.5));
    for (let j = -4; j <= 4; j++) for (const x of [-4.5, 4.5]) W.place(K + (j % 2 ? 'pillar_turned' : 'pillar_square'), at(x, 0.02, j * 3));
    for (let j = -4; j < 4; j++) { W.place(K + 'wall_niche_3', at(-9, 0.02, j * 3 + 1.5, Math.PI / 2)); for (const x of [-4.5, 4.5]) W.place(K + 'beam_3', at(x, 4.5, j * 3 + 1.5, Math.PI / 2)); }
    for (let j = -2; j < 2; j++) for (const x of [-6, 0]) W.place(K + 'roof_slab_6', at(x, 5.1, j * 6 + 3)); for (let i = -3; i < 3; i++) W.place(K + 'wall_3', at(i * 3 + 1.5, 0.02, -12));
    for (const [x, z] of [[-3.4, -6], [3.4, -6], [-3.4, 0], [3.4, 3]]) W.light?.({ pos: [P[0] + x, P[1] + 2, P[2] + z], color: 0xffa050, intensity: 14, range: 9, flicker: 0, chapter: 3 }); await W.commit(3);
  }; return (window.__rig = (async () => { await window.__H?.ready; await go(); return 'built'; })());
}

/** The two lowest tiers of the stepwell with the pavilion, and its floor under black water: most of what the pool mirrors is above the frame. */
function stepwell(G) {
  const go = async () => {
    const W = G.world, K = 'kit_baori/', B = G.layout.ZONES.baori, c = { chapter: 2 };
    for (let t = B.tiers - 3; t < B.tiers; t++) { const h = B.half - t * B.tierInset, y = -(t + 1) * B.tierDrop, len = 2 * (h - B.tierInset), k = Math.max(1, Math.floor(len / 10)), d = h - B.tierInset / 2; for (let s = 0; s < 4; s++) { const a = (s * Math.PI) / 2, x = Math.cos(a), z = Math.sin(a); for (let i = 0; i < k; i++) { const u = (i - (k - 1) / 2) * 10; W.place(K + 'tier_flight', { pos: [B.x + u * x - d * z, y, B.z - u * z - d * x], rotY: a, ...c }); } const e = 1.25 - h; W.place(K + 'tier_corner', { pos: [B.x + e * x + e * z, y, B.z - e * z + e * x], rotY: a, ...c }); } }
    W.place(K + 'pavilion', { pos: [B.x, -24, B.z - 18], rotY: 0, ...c }); for (const [x, y, z] of [[-5, -21.4, -9.5], [5, -21.4, -9.5], [-11, -21.6, 4], [11, -21.6, -2]]) W.light?.({ pos: [B.x + x, y, B.z + z], color: 0xffa050, intensity: 10, range: 10, flicker: 0, ...c });
    window.__pool = W.water({ kind: 'pool', rect: [B.x - 15, B.z - 15, B.x + 15, B.z + 15], level: -23.75, depth: 2, look: 'black', ...c }); await W.commit(2);
  }; return (window.__rig = (async () => { await window.__H?.ready; await go(); return 'built'; })());
}
