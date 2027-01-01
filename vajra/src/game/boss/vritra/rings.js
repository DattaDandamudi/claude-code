// The sculpted body, assets/models/vritra_body.glb, bent along the spine. body.js asks for it and keeps its own plain tube when the file is not there.
//
//   const R = await loadRings(G)      null, or {pair: [lod0..2], neck: [..], tail: [..], maps: {col, nrm, arm}}: geometries ready for instancing
//   RING_GLSL                         vertex function ringVert(position, normal, uv, out P, out N, out Q); needs CURVE_GLSL before it
//   segments()                        [{kind: 'neck' | 'pair' | 'tail', s0, len, k}] from the nape to the tip
//
// In the file +Z runs towards the head and a ring is 4 m long and 3.2 m in radius. Here every piece is normalised to that radius (his girth comes from the spine), z becomes 0..1, and two
// rings are joined to one 8 m pair, which is one repeat of the hide. Where he is slender a pair is shorter, so the scales keep their shape and shrink with him.
import * as THREE from 'three';
import { LEN, girth } from './spine.js';

export const NECK = 6.4, TIP = 10, NAPE = 0.6389; // metres of neck and tail piece, and the scale at the cut edge of the head
export function segments() {
  const a = NECK, b = LEN - TIP, L = []; let s = a, sum = 0; while (s < b) { const l = 8 * girth(s + 4 * girth(s) / 3.2) / 3.2; L.push(l); s += l; sum += l; } const f = (b - a) / sum, out = [{ kind: 'neck', s0: 0, len: NECK, k: 0.66 }]; s = a; for (const l of L) { out.push({ kind: 'pair', s0: s, len: l * f, k: girth(s + l * f / 2) / 3.2 }); s += l * f; } out.push({ kind: 'tail', s0: b, len: TIP, k: girth(b + 3) / 3.2 }); return out;
}
const table = (at, v) => (z) => { if (z <= at[0]) return v[0]; const n = at.length - 1; if (z >= at[n]) return v[n]; let i = 1; while (at[i] < z) i++; const t = (z - at[i - 1]) / (at[i] - at[i - 1]); return v[i - 1] + (v[i] - v[i - 1]) * t; };
/** parts: [{geometry, z0, z1 (where it goes in 0..1), scale(z), flat}] */
function join(parts, inst) {
  let nv = 0, ni = 0; for (const p of parts) { nv += p.geometry.attributes.position.count; ni += p.geometry.index.count; } const P = new Float32Array(nv * 3), N = new Float32Array(nv * 3), U = new Float32Array(nv * 2), C = new Uint8Array(nv * 4).fill(255), I = new (nv > 65535 ? Uint32Array : Uint16Array)(ni); let v = 0, i = 0;
  for (const q of parts) {
    const A = q.geometry.attributes, X = q.geometry.index, n = A.position.count; for (let j = 0; j < X.count; j++) I[i++] = X.getX(j) + v;
    for (let j = 0; j < n; j++) { const z = A.position.getZ(j), k = 1 / q.scale(z), o = (v + j) * 3; P[o] = A.position.getX(j) * k; P[o + 1] = A.position.getY(j) * k; P[o + 2] = q.z0 + (q.z1 - q.z0) * (z - q.a) / (q.b - q.a); const x = A.normal.getX(j), y = A.normal.getY(j), w = q.flat ? 0 : A.normal.getZ(j), l = 1 / (Math.hypot(x, y, w) || 1); N[o] = x * l; N[o + 1] = y * l; N[o + 2] = w * l; U[(v + j) * 2] = A.uv.getX(j); U[(v + j) * 2 + 1] = A.uv.getY(j); if (A.color) { const c = (v + j) * 4; C[c] = A.color.getX(j) * 255 + 0.5; C[c + 1] = A.color.getY(j) * 255 + 0.5; C[c + 2] = A.color.getZ(j) * 255 + 0.5; } }
    v += n;
  }
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.BufferAttribute(U, 2)); g.setAttribute('color', new THREE.BufferAttribute(C, 4, true)); g.setIndex(new THREE.BufferAttribute(I, 1));
  g.setAttribute('aTile', new THREE.InstancedBufferAttribute(new Float32Array(inst * 4), 4).setUsage(THREE.DynamicDrawUsage)); g.instanceCount = 0; g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5); return g;
}
export async function loadRings(G) {
  const A = G.assets; if (!A?.model || typeof document === 'undefined') return null; let M = A.model('vritra_body'); if (M?.then) M = await M; const T = M?.nodes; if (!T || M.placeholder || !T.ring_a_LOD0 || !T.neck_LOD0 || !T.tail_LOD0) return null;
  let E = {}; M.traverse((c) => { if (c.userData?.neck) E = c.userData; }); const mesh = (n) => { const o = T[n]; let m = null; o?.traverse((c) => { if (!m && c.isMesh && !/wound$/.test(c.material.name)) m = c; }); return m; }, one = () => 1, count = segments().length;
  if (!E.neck?.scale || !E.tail?.radius) return null; const nk = table(E.neck.at, E.neck.scale), tr = table(E.tail.at, E.tail.radius.map((r) => r / 3.2)), L = [0, 1, 2], R = { pair: [], neck: [], tail: [] };
  for (const l of L) {
    R.pair.push(join([{ geometry: mesh('ring_a_LOD' + l).geometry, a: 0, b: 4, z0: 0, z1: 0.5, scale: one }, { geometry: mesh('ring_b_LOD' + l).geometry, a: 0, b: 4, z0: 0.5, z1: 1, scale: one }], count));
    R.neck.push(join([{ geometry: mesh('neck_LOD' + l).geometry, a: -8, b: 0, z0: 0, z1: 1, scale: nk, flat: true }], 1)); R.tail.push(join([{ geometry: mesh('tail_LOD' + l).geometry, a: -24, b: 0, z0: 0, z1: 1, scale: tr, flat: true }], 1));
  }
  const m = mesh('ring_a_LOD0').material; R.maps = { col: m.map, nrm: m.normalMap, arm: m.roughnessMap }; if (!R.maps.col || !R.maps.arm) return null; return R;
}
export const RING_GLSL = /* glsl */`
void ringVert(vec3 g, vec3 n, vec2 tuv, out vec3 P, out vec3 N, out vec3 Q) {
  float s = aTile.x + (1.0 - g.z) * aTile.y, past = min(s, 0.0); scS = s; vec4 pr, q; float slope; scCurve(s, 0, pr, q, slope);
  float f = clamp(s * uCurveCfg.y, 0.0, uCurveCfg.x - 0.001); int i = int(f); scL = mix(texelFetch(tCurve, ivec2(i, 4), 0).w, texelFetch(tCurve, ivec2(i + 1, 4), 0).w, f - float(i)); scUv = tuv; scR = pr.w;
  float rr = length(g.xy), a = rr > 1e-4 ? atan(-g.x, g.y) : 0.0, h = rr - 3.2, w = 0.0; scA = a; // the file looks at him from the front, the spine from behind: x changes sides
  if (aTile.w >= 0.0) { vec4 W = uWound[int(aTile.w)]; float da = a - W.y; da -= 6.2831853 * floor(da / 6.2831853 + 0.5); vec2 wp = vec2(s - W.x, da * pr.w); float d = length(wp * vec2(1.25, 0.82)) / W.z; d += (textureLod(tHide, tuv * 1.7 + 0.31, 4.0).b * 1.3 - 0.3) * 1.1; w = 1.0 - smoothstep(0.62, 0.92, d); float rim = smoothstep(1.35, 0.95, d) * smoothstep(0.72, 0.95, d); float fi = abs(wp.x + 0.30 * sin(wp.y * 1.7 + W.x)) / (0.16 + 0.50 * max(0.0, 1.0 - wp.y * wp.y / (W.z * W.z * 0.95))); h = mix(h, -0.24 + clamp(h, -0.2, 0.3) * 0.35 - 0.42 * smoothstep(1.5, 0.2, fi), w) + rim * 0.14; }
  float nape = smoothstep(0.0, 2.5, s), R = (3.2 + h) * mix(${NAPE}, pr.w / 3.2, nape), own = smoothstep(0.0, 5.0, s); vec2 er = vec2(sin(a), cos(a)), et = vec2(er.y, -er.x), c = mix(er * R, scSection(a, s, R), own);
  vec2 tS = normalize(mix(et, normalize(scSection(a + 0.04, s, pr.w) - scSection(a - 0.04, s, pr.w)), own)), nS = vec2(-tS.y, tS.x);
  if (uHood.x > 0.001) slope = dot(scSection(a, s + 0.4, pr.w + slope * 0.4) - scSection(a, s - 0.4, pr.w - slope * 0.4), nS) / 0.8;
  float nr = dot(vec2(-n.x, n.y), er), nt = dot(vec2(-n.x, n.y), et); P = pr.xyz + scQ(q, vec3(c, past)); N = scQ(q, normalize(vec3(nr * nS + nt * tS, -n.z - slope * nr * own)));
  if (uCurveCfg.w > 0.5) { vec4 pr2, q2; float sl; scCurve(s, 2, pr2, q2, sl); float R2 = (3.2 + h) * mix(${NAPE}, pr2.w / 3.2, nape); Q = pr2.xyz + scQ(q2, vec3(mix(er * R2, scSection(a, s, R2), own), past)); } else Q = P;
}`;
