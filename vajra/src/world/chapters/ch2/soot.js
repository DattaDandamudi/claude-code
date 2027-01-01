// Four hundred years of lamp black: a tongue of soot on the stone over every niche, and a broad stain over the murals. One mesh that multiplies what is behind it; the places are found by asking
// the collision where the wall really is, so it runs once, when the chapter is first entered.
import * as THREE from 'three';
import { SIDE, at } from './plan.js';

export function soot(G, ctx) {
  const P = G.physics; if (!P?.raycast || ctx.sootMesh) return; const pos = [], uv = [], sd = [], idx = [], o = new THREE.Vector3(), d = new THREE.Vector3(), h = { point: new THREE.Vector3(), normal: new THREE.Vector3() };
  /** Stain on the wall that a ray from o along d meets: w wide, tall high, its foot `up` below the ray. k strength. */
  const stain = (x, y, z, dx, dz, far, w, tall, foot, k) => {
    o.set(x, y, z); d.set(dx, 0, dz); const q = P.raycast(o, d, far, h); if (!q || Math.abs(q.normal.y) > 0.2 || q.normal.x * dx + q.normal.z * dz > -0.7) return; const n = q.normal, rx = n.z, rz = -n.x, c = q.point, e = 0.022, b = pos.length / 3, s = (Math.sin(x * 12.9 + z * 78.2 + y) * 43758.5) % 1;
    for (const [u, v] of [[-1, 0], [1, 0], [1, 1], [-1, 1]]) { pos.push(c.x + rx * u * w / 2 + n.x * e, y - foot + v * tall, c.z + rz * u * w / 2 + n.z * e); uv.push(u, v); sd.push(s * 17, k); } idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
  };
  for (const m of ctx.modules) { const t = SIDE[m.side], dx = -Math.sin(t), dz = -Math.cos(t); if (m.kind === 'H') continue; const [x, z] = at(m.side, m.u, m.d - 3.2); stain(x, m.y + 2.25, z, dx, dz, 4.6, 1.15, 1.75, 0.5, 0.85); }
  for (const x of [0, -5, 5, -10, 10]) { stain(x, -8 + 2.5, -209.2, 0, -1, 4, 1.3, 1.3, 0.5, 0.9); stain(x, -12 + 2.9, -206.9, 0, -1, 4, x ? 1.9 : 5.4, 1.5, 0.75, 0.75); stain(x, -16 + 2.6, -204.4, 0, -1, 4, 1.4, 1.4, 0.5, 0.85); stain(x, -20 + 2.6, -204.4, 0, -1, 4, 1.4, 1.4, 0.5, 0.85); }
  if (!idx.length) return; const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('aS', new THREE.Float32BufferAttribute(sd, 2)); g.setIndex(idx); g.computeBoundingSphere();
  const m = new THREE.ShaderMaterial({ name: 'ch2-soot', transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcColorFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    vertexShader: 'attribute vec2 aS; varying vec2 vQ, vS; varying float vZ; void main() { vQ = uv; vS = aS; vec4 p = modelViewMatrix * vec4(position, 1.0); vZ = -p.z; gl_Position = projectionMatrix * p; }',
    fragmentShader: `varying vec2 vQ, vS; varying float vZ; float h(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); } float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
void main() { vec2 q = vec2(vQ.x + (n(vec2(vQ.y * 3.0, vS.x)) - 0.5) * 0.35 * vQ.y, vQ.y); float w = mix(0.34, 0.8, pow(q.y, 0.7)), a = smoothstep(w, w * 0.15, abs(q.x)) * smoothstep(0.0, 0.16, q.y) * pow(1.0 - q.y, 0.85); a *= 0.55 + 0.75 * n(vec2(q.x * 3.5 + vS.x * 7.0, q.y * 4.0 - vS.x)) * (0.7 + 0.6 * n(vec2(q.x * 15.0, q.y * 9.0) + vS.x)); a = clamp(a * vS.y * 1.25, 0.0, 0.9) * exp(-vZ * 0.006); gl_FragColor = vec4(mix(vec3(1.0), vec3(0.10, 0.085, 0.075), a), 1.0); }` });
  const mesh = new THREE.Mesh(g, m); mesh.name = 'ch2-soot'; mesh.layers.set(1); mesh.renderOrder = 2; mesh.castShadow = false; mesh.userData.rt = false; mesh.matrixAutoUpdate = false; ctx.sootMesh = mesh; G.world.add(mesh);
}
