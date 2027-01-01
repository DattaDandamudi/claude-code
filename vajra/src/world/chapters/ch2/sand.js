// Blown sand with no outline. Every vertex says how deep the sand is there (aF, 0 none .. 1 covers everything); the shader thins it out grain by grain, so a drift ends the way drifts end and not on a polygon.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const VERT = 'attribute float aF; varying vec4 vSandF;\n', FRAG = `varying vec4 vSandF;
float sdH(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float sdN(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(sdH(i), sdH(i + vec2(1, 0)), f.x), mix(sdH(i + vec2(0, 1)), sdH(i + vec2(1, 1)), f.x), f.y); }
`, CUT = ` { vec2 sq = vSandF.xz + vSandF.y * 0.7; float big = sdN(sq * 1.7) * 0.5 + sdN(sq * 5.3) * 0.3 + sdN(sq * 17.0) * 0.2, grain = mix(sdH(floor(sq * 260.0)), sdH(gl_FragCoord.xy), smoothstep(2.5, 7.0, length(vSandF.xyz - cameraPosition))); if (vSandF.w < 0.10 + 0.34 * big + 0.42 * grain * grain) discard; }\n`, WET = ` { vec2 sq = vSandF.xz; if (vSandF.w < 0.08 + 0.42 * sdN(sq * 1.3) + 0.22 * sdN(sq * 3.7) + 0.08 * sdN(sq * 11.0) + 0.03 * sdN(sq * 37.0)) discard; }\n`; // water ends on a line, sand does not
function wrap(m, wet) {
  const prev = m.onBeforeCompile, key = m.customProgramCacheKey, main = /void\s+main\s*\(\s*(void)?\s*\)\s*\{/;
  m.__sand = m.onBeforeCompile = function (sh, r) { prev?.call(m, sh, r); if (sh.vertexShader.includes('vSandF')) return; sh.vertexShader = sh.vertexShader.replace(main, (q) => VERT + q + '\n  vSandF = vec4(position, aF);\n'); sh.fragmentShader = sh.fragmentShader.replace(main, (q) => FRAG + q + '\n' + (wet ? WET : CUT)); };
  m.customProgramCacheKey = function () { return (key ? key.call(m) : '') + (wet ? '|ch2wet' : '|ch2sand'); }; m.needsUpdate = true;
}
const grid = (nu, nv, f) => {
  const P = [], U = [], F = [], I = [], o = {}; for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { f(i / nu, j / nv, o); P.push(o.x, o.y, o.z); U.push(o.u, o.v); F.push(o.f); }
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const k = j * (nu + 1) + i; if (Math.max(F[k], F[k + 1], F[k + nu + 1], F[k + nu + 2]) < 0.1) continue; I.push(k, k + nu + 1, k + 1, k + 1, k + nu + 1, k + nu + 2); } // nothing is ever left where it is thinner than this
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setAttribute('aF', new THREE.Float32BufferAttribute(F, 1)); g.setIndex(I); g.computeVertexNormals(); return g;
};
export class Sand {
  constructor(r) { this.r = r; this.parts = []; }
  /** A drift against a wall: steep where it leans, feathered where the wind ends. len along the wall, depth away from it. */
  drift(x, y, z, rotY, len, depth, h) {
    const r = this.r, a = r() * 9, b = r() * 9, g = grid(14, 7, (s, v, o) => { const u = s * 2 - 1, env = Math.pow(Math.max(0, 1 - u * u), 0.8) * (0.78 + 0.22 * Math.sin(u * 5 + a)), D = depth * 1.3 * (0.55 + 0.45 * env) * (0.85 + 0.15 * Math.sin(u * 7 + b)); o.x = u * len / 2; o.y = h * env * Math.pow(1 - v, 1.7) + 0.006 + 0.008 * env * Math.sin(u * 23 + v * 9) * (1 - v); o.z = v * D; o.u = o.x; o.v = o.z; o.f = Math.min(1, 1.7 * env * (1 - v)); });
    g.rotateY(rotY); g.translate(x, y, z); this.parts.push(g); return this;
  }
  /** A tongue of sand lying over whatever top(x, z) says is the ground: rx by rz metres, thick in the middle. */
  blot(x, z, rx, rz, thick, rot, top) {
    const r = this.r, a = r() * 9, b = r() * 9, c = Math.cos(rot), s = Math.sin(rot), n = Math.max(8, Math.min(18, Math.round(Math.max(rx, rz) * 7)));
    this.parts.push(grid(n, n, (i, j, o) => { const u = i * 2 - 1, v = j * 2 - 1, q = Math.hypot(u, v), w = Math.max(0, 1 - q * (1 + 0.16 * Math.sin(Math.atan2(v, u) * 3 + a) + 0.1 * Math.sin(Math.atan2(v, u) * 7 + b))); o.x = x + u * rx * c - v * rz * s; o.z = z + u * rx * s + v * rz * c; o.y = top(o.x, o.z) + 0.004 + thick * w; o.u = o.x; o.v = o.z; o.f = Math.min(1, w * 2.1); })); return this;
  }
  /** Standing water in the hollows of a floor: a level sheet, so the unevenness of the slabs draws its edge, and the grains the rest. */
  puddle(x, z, rx, rz, rot, y) { return this.blot(x, z, rx, rz, 0, rot, () => y); }
  mesh(K, name, color = [0.92, 0.78, 0.66], wet = false) {
    if (!this.parts.length) return null; const g = mergeGeometries(this.parts), M = K.G.mat, c = new THREE.Color().setRGB(...color), m = wet ? M?.patch?.(new THREE.MeshStandardMaterial({ name: name, color: c, roughness: 0.05 }), { kit: false, macro: 0, detail: 0, wet: 0, dust: 0, snow: 0, instanceVar: 0, specular: 0.55, flag: 3 }) : M?.get?.('dust_ground', { vUp: true, color: c, kit: false, unique: true }); const mat = m || new THREE.MeshStandardMaterial({ color: 0x8a6f58 }); wrap(mat, wet);
    const o = K.mesh(g, mat, { shadow: false }); o.name = name; o.onBeforeRender = () => { if (wet) mat.roughness = K.G.render?.q?.ssr ? 0.05 : 0.42; /* without reflections of the place itself a mirror shows nothing but sky: damp stone then */ if (mat.onBeforeCompile !== mat.__sand) wrap(mat, wet); }; g.computeBoundingSphere(); return o;
  }
}
