// How the drought-born look: ember light in the cracks that breathes, flares before a blow and leaves at death, clay that crumbles away in the order baked into the mesh, wet clay, and a dry flash where they are struck.
// Wraps the renderer's patched materials (render/materials/patch.js): same G-buffer, a few lines added, one program for all of them, one set of uniforms per body.
//   const s = new Skin(G, root, {ember, seed, proc})     s.u.{dissolve, ember, flare, hit, wet, light}     s.dispose()
import * as THREE from 'three';
import { patch, depthMaterialFor } from '../../render/materials/patch.js';
import { outlined } from '../outline.js';

const NOISE3 = /* glsl */`
vec3 ashH(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx); }
vec4 ashCell(vec3 p) { vec3 i = floor(p), f = p - i; float a = 9.0, b = 9.0; vec3 id = vec3(0.0); for (int z = -1; z <= 1; z++) for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec3 g = vec3(x, y, z), h = ashH(i + g); vec3 r = g + h - f; float d = dot(r, r); if (d < a) { b = a; a = d; id = h; } else if (d < b) b = d; } return vec4(sqrt(b) - sqrt(a), id); }`;
const DECL = /* glsl */`uniform vec4 uAshA; uniform vec4 uAshB; uniform vec4 uAshS; varying float vCr; varying vec3 vRest;
float ashOrder(sampler2D n) { return vCr * 0.74 + 0.26 * (texture2D(n, vRest.xy * 1.9 + vRest.z * 1.3 + uAshA.w).r * 0.55 + texture2D(n, vRest.zy * 6.7 - vRest.x * 2.3).g * 0.45) - 0.05; }`;
const VDECL = 'attribute float aCrumble; varying float vCr; varying vec3 vRest; uniform vec4 uAshS;\nvoid main() {', VSET = '#include <begin_vertex>\n  vCr = aCrumble; vRest = (position - uAshS.xyz) * uAshS.w;';
const swap = (s, a, b) => { if (!s.includes(a)) console.warn('[enemies] skin: shader anchor missing:', a.slice(0, 50)); return s.replace(a, () => b); };

function ashen(mat, u, proc) {
  const base = mat.onBeforeCompile, key = mat.customProgramCacheKey; mat.customProgramCacheKey = () => key.call(mat) + '|ash' + (proc ? 'P' : '');
  mat.onBeforeCompile = (s, r) => {
    base.call(mat, s, r); s.uniforms.uAshA = u.A; s.uniforms.uAshB = u.B; s.uniforms.uAshS = u.S; s.vertexShader = swap(swap(s.vertexShader, 'void main() {', VDECL), '#include <begin_vertex>', VSET); let f = s.fragmentShader;
    f = swap(f, 'void main() {', `${proc ? NOISE3 : ''}${DECL}\nvoid main() {\n  float ashE = 1.0, ashK = 0.0; if (uAshA.x > 0.001) { ashE = ashOrder(tNoise) - uAshA.x * 1.05 + 0.03; if (ashE < 0.0) discard; ashK = 1.0 - smoothstep(0.0, 0.085, ashE); }`);
    f = swap(f, '  // ---- weather\n', `  vec3 ashEm = vec3(0.0); float ashLit = saturate(nHi.r * 1.6 - 0.1);${proc ? `
  { vec4 c = ashCell(vRest * vec3(13.0, 9.0, 13.0) + nHi.r * 0.7), c2 = ashCell(vRest * 37.0 + 5.0); float ck = 1.0 - smoothstep(0.015, 0.11, c.x), fine = 1.0 - smoothstep(0.01, 0.1, c2.x);
    alb *= 0.72 + 0.5 * c.y + 0.12 * nHi.g; alb *= vec3(1.0, 0.985 + 0.03 * c.z, 0.95 + 0.1 * c.w); alb *= (1.0 - 0.72 * ck) * (1.0 - 0.3 * fine); ao *= 1.0 - 0.6 * ck; N = normalize(N + (c.yzw - 0.5) * 0.42 + (c2.yzw - 0.5) * 0.14); rough = 0.94;
    float hot = ck * smoothstep(0.46, 0.9, vCr + (nLo.g - 0.5) * 0.3) * smoothstep(0.3, 0.8, nLo.r + 0.12); ashEm += vec3(1.0, 0.23, 0.035) * hot * 1.15; }` : ''}
  alb = mix(alb, vec3(0.47, 0.39, 0.30), max(ashK * 0.75, uAshB.x * 0.5)); rough = mix(rough, 0.98, ashK); alb *= 1.0 - 0.52 * uAshB.y; rough = mix(rough, 0.34, uAshB.y * 0.8); metal *= 1.0 - ashK;

  // ---- weather
`);
    f = swap(f, '  float specOcc = specOcclusion', `  { float br = 0.72 + 0.28 * sin(uTime * 2.1 + vRest.y * 4.0 + uAshA.w * 40.0) * sin(uTime * 0.83 + uAshA.w * 17.0), up = 1.0 + uAshA.z * (3.2 + 2.6 * saturate(sin(uTime * 34.0 + vRest.y * 9.0)));
    em = (em + ashEm) * uAshA.y * br * up * (1.0 - uAshB.y * 0.7); 
#if defined(USE_EMISSIVEMAP) && !defined(VJ_TRIPLANAR)
    if (uAshA.z > 0.01) { float g = max(texture(emissiveMap, vUvA, 2.5).r, texture(emissiveMap, vUvA, 4.0).r * 1.6); em += vec3(1.0, 0.24, 0.04) * smoothstep(0.006, 0.16, g) * uAshA.z * (1.1 + up * 0.3) * uAshA.y * (1.0 - uAshB.y * 0.7); } // the warning spreads from the cracks into the clay around them; cloth and iron have no ember near them and stay dark
#endif
    em += vec3(1.0, 0.27, 0.05) * ashK * ashK * ashK * 1.1 * (1.0 - 0.6 * uAshA.x); float li = saturate(vCr); em += mix(vec3(1.0, 0.3, 0.07), vec3(1.0, 0.56, 0.24), li) * uAshB.z * (0.06 + 1.5 * li * li) * (0.25 + 0.75 * sNV * sNV) * (0.3 + 0.7 * ashLit); }
  float specOcc = specOcclusion`);
    s.fragmentShader = f;
  };
  mat.needsUpdate = true; return mat;
}
/** Shadow caster that crumbles with the body. */
function ashDepth(mesh, mat, u) {
  const src = depthMaterialFor(new THREE.MeshStandardMaterial(), mesh), m = new THREE.ShaderMaterial({ name: 'ash-depth', vertexShader: swap(swap(src.vertexShader, 'void main() {', VDECL), '#include <begin_vertex>', VSET), uniforms: { uUvT: { value: new THREE.Matrix3() }, uAshA: u.A, uAshS: u.S }, colorWrite: false, polygonOffset: true, polygonOffsetFactor: 1.25, polygonOffsetUnits: 2,
    fragmentShader: `precision highp float; uniform vec4 uAshA; varying float vCr; varying vec3 vRest; float h3(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); } void main() { if (uAshA.x > 0.001 && vCr * 0.74 + 0.21 * h3(floor(vRest * 60.0)) - uAshA.x * 1.05 < 0.0) discard; gl_FragColor = vec4(1.0); }` });
  for (const k in FROZEN) Object.defineProperty(m, k, { get: () => FROZEN[k], set() {}, configurable: true }); return m;
}
const FROZEN = { map: null, alphaMap: null, alphaTest: 0, displacementMap: null, displacementScale: 1, displacementBias: 0, clippingPlanes: null };

/** One crumble value per vertex under one name, whatever the file calls it; 0 goes first (the extremities), 1 last. */
export function prepareGeometry(g, skinned) {
  if (g.attributes.aCrumble) return g; const n = g.attributes.position.count, out = new Uint8Array(n), P = g.attributes.position; let src = null, comp = 0;
  for (const k of ['_crumble', 'crumble', 'color_1', 'color1', '_color_1', 'uv1', 'uv2']) if (g.attributes[k]) { src = g.attributes[k]; comp = 0; if (/^uv/.test(k)) { src = null; continue; } break; }
  g.computeBoundingBox(); const b = g.boundingBox, c = b.getCenter(new THREE.Vector3()), s = b.getSize(new THREE.Vector3()), far = s.length() * 0.5 || 1; c.y += s.y * 0.15; const d = (i) => Math.hypot(P.getX(i) - c.x, P.getY(i) - c.y, P.getZ(i) - c.z) / far;
  if (src) { let lo = 9, hi = -9; for (let i = 0; i < n; i += 3) { const v = src.getComponent(i, comp); lo = Math.min(lo, v); hi = Math.max(hi, v); } if (hi - lo > 0.03 || (hi < 0.97 && hi > 0.02)) for (let i = 0; i < n; i++) out[i] = Math.round(255 * Math.min(1, Math.max(0, src.getComponent(i, comp)))); else src = null; } // all white or all black is no order at all
  if (!src) for (let i = 0; i < n; i++) out[i] = Math.round(255 * (skinned ? Math.max(0, 1 - d(i)) : 0.35)); g.setAttribute('aCrumble', new THREE.BufferAttribute(out, 1, true)); return g;
}

export class Skin {
  constructor(G, root, { ember = 1, seed = 0, proc = false, height = 1.7, length = 0 } = {}) {
    this.root = root; this.mats = []; this.A = { value: new THREE.Vector4(0, ember, 0, seed) }; this.B = { value: new THREE.Vector4(0, 0, 0, 0) }; this.meshes = []; this.lods = []; const done = new Map(), wet = { snow: 0, dust: 0.2, macro: 0, detail: 0.3, detailScale: 6 };
    root.traverse((o) => {
      if (!o.isMesh || !o.material || Array.isArray(o.material)) return; o.geometry = prepareGeometry(o.geometry, o.isSkinnedMesh); const g = o.geometry; if (!g.boundingBox) g.computeBoundingBox(); const b = g.boundingBox, h = length ? Math.max(b.max.y - b.min.y, b.max.z - b.min.z, b.max.x - b.min.x) : b.max.y - b.min.y, S = { value: new THREE.Vector4((b.max.x + b.min.x) / 2, b.min.y, (b.max.z + b.min.z) / 2, o.isSkinnedMesh ? (length || height) / Math.max(h, 1e-6) : 1) }, u = { A: this.A, B: this.B, S };
      const key = o.material.uuid + (o.isSkinnedMesh ? 's' : 'm'); let m = done.get(key); if (!m) { m = o.material.clone(); patch(m, { ...o.material.userData.vj, ...wet }); outlined(ashen(m, u, proc && !m.emissiveMap && o.name !== 'weapon')); done.set(key, m); this.mats.push(m); } o.material = m; o.customDepthMaterial = ashDepth(o, m, u); this.mats.push(o.customDepthMaterial); o.castShadow = true; o.receiveShadow = true; o.frustumCulled = true;
      if (o.isSkinnedMesh) { const q = new THREE.Vector3().setFromMatrixScale(o.matrixWorld), r = ((length || height) * 1.6) / (q.x || 1); o.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, (height * 0.5) / (q.x || 1), 0), r); o.computeBoundingSphere = () => {}; } const l = /_LOD(\d)/i.exec(o.name) || /_LOD(\d)/i.exec(o.parent?.name || ''); if (l) (this.lods[+l[1]] ??= []).push(o); this.meshes.push(o);
    });
    this.lod = -1; this.setLod(0);
  }
  get dissolve() { return this.A.value.x; } set dissolve(v) { this.A.value.x = v; } get ember() { return this.A.value.y; } set ember(v) { this.A.value.y = v; } get flare() { return this.A.value.z; } set flare(v) { this.A.value.z = v; }
  get dry() { return this.B.value.x; } set dry(v) { this.B.value.x = v; } get wet() { return this.B.value.y; } set wet(v) { this.B.value.y = v; } get flash() { return this.B.value.z; } set flash(v) { this.B.value.z = v; }
  setLod(k) { if (k === this.lod) return; this.lod = k; const n = this.lods.length; if (n < 2) return; const pick = Math.min(k, n - 1); for (let i = 0; i < n; i++) if (this.lods[i]) for (const o of this.lods[i]) o.visible = i === pick; }
  dispose() { for (const m of this.mats) m.dispose(); }
}
