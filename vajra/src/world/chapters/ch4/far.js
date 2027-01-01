// What she sees when she looks back. Only the next chapter's neighbour is kept in memory, so the clearing and the well, which are three and five hundred metres behind her, stand here as what is left of them at that distance:
// a tree, four roofs, a fire and its smoke; a square of still water with a broken edge, four domes, lamps. The temple between them is the real one. Nothing here is solid, and it is only shown while she is in this chapter.
import * as THREE from 'three';
import { ZONES } from '../../layout.js';
import { FIRE, BAN } from '../ch1/plan.js';

const B = ZONES.baori;
export class Far {
  constructor(G) { this.G = G; this.h = []; this.m = []; this.on = false; }
  build(K) {
    const W = K.W, p = (id, x, z, yaw, o = {}) => { const h = W.place(id, { pos: [x, K.y(x, z) + (o.y || 0), z], rotY: yaw, collide: false, rt: false, castShadow: false, ...o }); h.setVisible(false); this.h.push(h); return h; };
    p('kit_ashram/banyan', BAN.x, BAN.z, BAN.yaw); this.lush = p('kit_ashram/banyan_leaves_lush', BAN.x, BAN.z, BAN.yaw); this.h.pop(); p('kit_ashram/hut_a', 15.6, 15.2, -2.34); p('kit_ashram/hut_b', 20.5, -10, -1.2); p('kit_ashram/hut_a', -6, 24, 2.9); p('kit_ashram/lean_to', 9, -19, 0.3);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) { const h = W.place('kit_baori/chhatri', { pos: [B.x + sx * 30.6, 0.03, B.z + sz * 30.6], scale: 0.9, collide: false, rt: false, castShadow: false }); h.setVisible(false); this.h.push(h); }
    for (const [x, z] of [[-31, -12], [-31, 12], [31, -12], [31, 12], [-12, 31], [12, 31]]) { const h = W.place('kit_baori/chhatri', { pos: [B.x + x, 0.03, B.z + z], scale: 0.8, collide: false, rt: false, castShadow: false }); h.setVisible(false); this.h.push(h); }
    // the mouth of the well: two courses of ledges, and the water he could not keep
    const P = [], I = [], N = [], quad = (a, b, c, d, n) => { const o = P.length / 3; for (const q of [a, b, c, d]) { P.push(...q); N.push(...n); } I.push(o, o + 1, o + 2, o, o + 2, o + 3); }, ring = (r, y0, y1, r2) => { for (let k = 0; k < 4; k++) { const c = [1, 0, -1, 0][k], s = [0, 1, 0, -1][k], at = (u, d, y) => [B.x + u * c + d * s, y, B.z - u * s + d * c]; quad(at(-r, -r, y1), at(r, -r, y1), at(r, -r, y0), at(-r, -r, y0), [-s, 0, -c].map((v) => -v)); quad(at(-r, -r, y1), at(-r2, -r2, y1), at(r2, -r2, y1), at(r, -r, y1), [0, 1, 0]); } };
    ring(30, -4, 0.02, 31.2); ring(27.5, -8, -4, 30); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(P.length / 3 * 2), 2)); g.setIndex(I);
    const s = this.G.mat?.get?.('sandstone_blocks', { triplanar: true, use: 'ch4far', side: THREE.DoubleSide }) || new THREE.MeshStandardMaterial({ color: 0x8a5a44, side: THREE.DoubleSide }), w = new THREE.MeshStandardMaterial({ color: 0x0b1614, roughness: 0.09, metalness: 0 }); this.G.mat?.patch?.(w, { macro: 0, detail: 0, dust: 0, snow: 0 });
    this.m.push(K.mesh(g, s, { name: 'ch4 far well', rt: false, shadow: false })); const wg = new THREE.PlaneGeometry(55, 55); wg.rotateX(-Math.PI / 2); this.m.push(K.mesh(wg, w, { name: 'ch4 far pool', rt: false, shadow: false, pos: [B.x, -4.55, B.z] })); for (const m of this.m) m.visible = false;
  }
  /** Fires big enough to be seen as what they are from up there. */
  fires() {
    // the lamps of world/lights.js end at 260 m; these are sparks for the eye only. x y z, radius of the halo, strength
    const S = [[FIRE.x, 1.6, FIRE.z, 10, 1.1], [15, 2.4, 11.5, 3.5, 0.45], [19, 2.4, -8, 3.5, 0.4], [-5, 2.4, 21, 3.5, 0.4], [B.x - 18, 3, B.z + 10, 16, 0.35], [B.x - 30.6, 4.6, B.z + 30.6, 5, 0.9], [B.x - 12, 4.4, B.z + 31, 4.5, 0.7], [B.x + 12, 4.4, B.z + 31, 4.5, 0.7], [B.x - 31, 4.4, B.z + 12, 4.5, 0.7], [B.x - 31, 4.4, B.z - 12, 4.5, 0.6], [B.x - 30.6, 4.6, B.z - 30.6, 5, 0.8], [B.x + 30.6, 2.6, B.z + 30.6, 4.5, 1], [B.x + 31, 2.4, B.z + 12, 4, 0.8]];
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.setAttribute('aAt', new THREE.InstancedBufferAttribute(new Float32Array(S.flatMap((s) => s.slice(0, 4))), 4)); g.setAttribute('aK', new THREE.InstancedBufferAttribute(new Float32Array(S.map((s) => s[4])), 1)); g.instanceCount = S.length; g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), Infinity);
    const m = new THREE.ShaderMaterial({ name: 'ch4-far-lamps', transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendEquation: THREE.AddEquation, uniforms: { uT: (this.uT = { value: 0 }) },
      vertexShader: 'attribute vec4 aAt; attribute float aK; varying vec2 vQ; varying float vK; uniform float uT; void main() { vQ = position.xy; vec4 c = viewMatrix * vec4(aAt.xyz, 1.0); float f = 1.0 + 0.16 * sin(uT * 7.1 + aAt.x) * sin(uT * 3.3 + aAt.z); vK = aK * f; c.xy += position.xy * aAt.w * f; c.z += 3.0; gl_Position = projectionMatrix * c; }',
      fragmentShader: 'varying vec2 vQ; varying float vK; void main() { float r = dot(vQ, vQ); if (r >= 1.0) discard; float k = 1.0 - r; gl_FragColor = vec4(vec3(1.0, 0.36, 0.09) * vK * (k * k * k * 0.10 / (r * 9.0 + 0.06)), 0.0); }' });
    const q = new THREE.Mesh(g, m); q.name = 'ch4 far lamps'; q.frustumCulled = false; q.layers.set(1); q.renderOrder = 41; q.visible = false; q.userData.noRT = true; q.raycast = () => {}; this.G.world.add(q); this.m.push(q);
    this.G.render?.fog?.addPlume?.({ pos: [FIRE.x, 3, FIRE.z], height: 46, radius: 1.9, density: 0.5, color: [0.86, 0.82, 0.78], rise: 1.3, chapter: 4 });
  }
  show(on) { if (on === this.on) return; this.on = on; for (const h of this.h) h.setVisible(on); for (const m of this.m) m.visible = on; this.green(this.k || 0); }
  update() { if (this.uT) this.uT.value = this.G.time.t; }
  green(k) { this.k = k; this.lush?.setVisible(this.on && k > 0.5); }
}
