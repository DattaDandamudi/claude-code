// Vritra's head: assets/models/vritra_head.glb on its own bones (jaw, lids, fangs, hood, tongue) and morphs (lid_close, brow_sad, nostril_flare), one of three levels of detail, plus two eyes with
// their corneas, the throat and a shadow-only mesh. Until that file is here: one simpler mesh of our own, from tools/sculpt_head.py and bake_head.py (tex/vritra_head.*), posed in the vertex shader.
//
//   const H = new Head(G, body)   await H.load()   scene.add(H.group)
//   H.pose   {jaw (rad, 0 shut .. 1.35), lidL, lidR (0 open .. 1 shut), gazeX, gazeY (rad), brow (-1 rage .. 1 grief), nostril, swallow (0..1 wave position), breath (-1..1), tongue (0 in .. 1 out), curl, throat (0..1 light), skin (light in the seams), eyes (0..3 their own light)}
//   H.join(D, o, camera)   after place() and Body.update(): ties the nape to the end of the neck (D: curve data, o: offset of its frame row) and picks the level of detail
//   H.place(pos, quat, prevQuat?)      H.local(v, out) head space to world      mouth(out), throat(out), eye(side, out), horn(side, out), brow(out): useful points, world
import * as THREE from 'three';
import { deformMaterial, deformDepth, TURN_GLSL } from './body.js';
import { RIM, RIM_GLSL, rim } from './rim.js';

const { Vector3: V3, Quaternion: Q4 } = THREE;
export const POSE0 = { jaw: 0.06, lidL: 0.3, lidR: 0.3, gazeX: 0, gazeY: 0, brow: 0.5, nostril: 0, swallow: 0, breath: 0, tongue: 0, curl: 0, throat: 0, skin: 0, eyes: 1 };
const HEAD_GLSL = (meta) => /* glsl */`
attribute vec4 arig; uniform vec4 uPose[4]; uniform vec4 uPoseP[4]; varying float vIn;
const vec3 HG = vec3(${meta.hinge.map((x) => x.toFixed(4)).join(',')}), EY = vec3(${meta.eye.map((x) => x.toFixed(4)).join(',')}); const float OPEN = ${(meta.open * Math.PI / 180).toFixed(5)};
vec3 rx(vec3 v, float a) { float c = cos(a), s = sin(a); return vec3(v.x, c * v.y - s * v.z, s * v.y + c * v.z); }
vec3 ra(vec3 v, vec3 k, float a) { float c = cos(a); return v * c + cross(k, v) * sin(a) + k * dot(k, v) * (1.0 - c); }
/** p0: jaw, lidL, lidR, tongue out   p1: gaze x, y, brow, nostril   p2: swallow, breath, curl, throat */
void headPose(vec4 p0, vec4 p1, vec4 p2, inout vec3 P, inout vec3 N) {
  float code = floor(arig.w * 255.0 + 0.5), part = floor(code / 40.0 + 0.01), sg = code - part * 40.0 > 10.0 ? 1.0 : -1.0;
  if (part < 0.5 || part > 2.5) {
    if (part < 0.5) { float ax = abs(P.x); vec3 b = vec3(ax - 0.85, P.y - 1.9, (P.z - 4.3) * 0.7); float k = exp(-dot(b, b) * 1.9); P.y += k * 0.20 * p1.z; P.x -= sign(P.x) * k * 0.10 * max(-p1.z, 0.0); P.y -= exp(-dot(b - vec3(0.9, -0.3, -1.2), b - vec3(0.9, -0.3, -1.2)) * 1.6) * 0.12 * p1.z;
      vec3 n = vec3(ax - 0.56, P.y - 0.6, P.z - 8.2); k = exp(-dot(n, n) * 7.0); P.x += sign(P.x) * k * 0.14 * p1.w; P.y += k * 0.08 * p1.w;
      float gul = smoothstep(-0.4, -1.8, P.y) * smoothstep(5.5, 1.5, P.z) * smoothstep(-2.5, 0.0, P.z), sw = exp(-pow((P.z - mix(4.0, -2.0, p2.x)) * 0.9, 2.0)) * step(0.001, p2.x); P.y -= gul * (0.16 * p2.y + 0.40 * sw) * (1.0 - arig.z); P.x *= 1.0 + gul * 0.05 * p2.y; }
    else { float t = arig.z, L = p0.w; P.z = 1.1 + (P.z - 1.1) * (0.72 + 0.50 * L); P.y += t * t * (1.5 * p2.z * (0.3 + L)) + L * 0.3 * t; P.x *= 1.0 + 0.5 * L * smoothstep(0.7, 1.0, t); }
    float a = (p0.x - OPEN) * arig.x; P = HG + rx(P - HG, a); N = rx(N, a); return; }
  vec3 C = vec3(EY.x * sg, EY.yz), D = normalize(vec3(sg * 0.86, 0.10, 0.50)), R = normalize(cross(vec3(0.0, 1.0, 0.0), D)), U = cross(D, R); P -= C;
  if (part < 1.5) { P = ra(ra(P, U, p1.x), R, -p1.y); N = ra(ra(N, U, p1.x), R, -p1.y); }
  else { float shut = sg > 0.0 ? p0.y : p0.z, a = arig.y > 0.5 ? -(1.0 - shut) * 1.02 : (1.0 - shut) * 0.30 - shut * 0.20; P = ra(P, R, a); N = ra(N, R, a); }
  P += C;
}`;
const CALL = 'dfP = position; dfN = normal.xyz; dfQ = position; { vec3 nn = dfN; headPose(uPose[0], uPose[1], uPose[2], dfP, dfN); headPose(uPoseP[0], uPoseP[1], uPoseP[2], dfQ, nn); } vSerp = vec4(position, arig.x); vSerp2 = vec3(arig.z, floor(arig.w * 255.0 / 40.0 + 0.01), 0.0); vIn = arig.z;';
const FHEAD = /* glsl */`varying vec4 vSerp; varying vec3 vSerp2; varying float vIn; uniform vec4 uTurn; uniform vec3 uRiverCol; uniform vec4 uPose[4]; float sHgt; vec3 sEm;\n${RIM_GLSL}`;
const HIDE = /* glsl */`
  sEm = vec3(0.0);
  { float part = floor(vSerp2.y + 0.5), ins = part < 0.5 ? vIn : 0.0; float deep = smoothstep(5.5, -0.5, vSerp.z), th = uPose[2].w, sk = uPose[3].x;
    float flow = texture2D(tNoise, vec2(vSerp.x * 0.16, vSerp.z * 0.10 - uTime * 0.22)).r, fl2 = texture2D(tNoise, vec2(vSerp.x * 0.45 + 0.3, vSerp.z * 0.21 - uTime * 0.4)).g;
    if (part < 0.5) { float g = smoothstep(0.13, 0.0, sHgt); sEm += uRiverCol * sk * g * g * g * (0.15 + 5.0 * fl2 * fl2 * fl2 * flow) * 1.5 * (1.0 - ins); } // only in the deepest joints, and never evenly
    sEm += uRiverCol * ins * th * (pow(deep, 2.2) * (1.6 + 9.0 * flow * flow) + 0.10 * deep + pow(deep, 1.2) * 1.5 * pow(fl2, 3.0));
    if (part > 2.5) { sEm += uRiverCol * th * 0.5 * smoothstep(0.55, 0.0, vIn); }
    if (part > 0.5 && part < 1.5) { sEm += vec3(1.0, 0.74, 0.36) * 0.055 * alb * alb * uPose[3].y * (1.0 + 0.5 * flow); }
    sEm += vjRim(N, Ng, V, ao) * (1.0 - ins);
    float e = -vSerp.z - uTurn.x + (nLo.r - 0.5) * 5.0; if (part > 0.5) e -= 1.0; ${TURN_GLSL}
  }`;
const SKIN = /* glsl */`
  sEm = vec3(0.0);
  { float flow = texture2D(tNoise, vec2(vSerp.x * 0.16, vSerp.z * 0.10 - uTime * 0.22)).r; sEm += uRiverCol * vjSample(emissiveMap).g * uPose[3].x * (0.6 + 5.0 * flow * flow) + vjRim(N, Ng, V, ao); // light in the deepest joints, and his outline
    float e = -vSerp.z - uTurn.x + (nLo.r - 0.5) * 5.0; ${TURN_GLSL}
  }`, EYE = /* glsl */`
  sHgt = 0.3; sEm = vec3(1.0, 0.56, 0.19) * (0.10 + 6.5 * uPose[3].z) * vjSample(emissiveMap).r * uPose[3].y; { float e = -5.0 - uTurn.x; ${TURN_GLSL} }`, THROAT = /* glsl */`
  sHgt = 0.3; { float th = uPose[2].w, d = texture2D(emissiveMap, vUvA + vec2(0.0, -uTime * 0.16)).g, d2 = texture2D(emissiveMap, vUvA * 1.7 + vec2(0.3, -uTime * 0.27)).g; sEm = uRiverCol * th * (0.5 + 9.0 * d * d * d2); float e = -2.0 - uTurn.x; ${TURN_GLSL} }`;
const _v = new V3(), _q = new Q4(), _r = new Q4(), FLIP = new Q4(0, 1, 0, 0), _X = new V3(1, 0, 0), _Y = new V3(0, 1, 0), D2R = Math.PI / 180, TONGUE = [-0.07, -0.16, -0.13, 0.26], step = (a, b, v) => { v = Math.min(1, Math.max(0, (v - a) / (b - a))); return v * v * (3 - 2 * v); };

export default class Head {
  constructor(G, body) {
    this.G = G; this.body = body; this.group = new THREE.Group(); this.group.name = 'vritra-head'; this.pose = { ...POSE0 }; this.mesh = null; this.quat = new Q4(); this.pos = new V3(); const vec = () => Array.from({ length: 4 }, () => new THREE.Vector4());
    this.u = { uPose: { value: vec() }, uPoseP: { value: vec() }, uTurn: body.u.uTurn, uRiverCol: body.u.uRiverCol, ...RIM }; this.f = -1; this.cur = vec(); this.fresh = true;
  }
  /** The model from the asset pipeline. False when it is not there. */
  async _model() {
    const A = this.G.assets; if (!A?.model || typeof document === 'undefined') return false; let M = A.model('vritra_head'); if (M?.then) M = await M; const T = M?.nodes; let E = null; M?.traverse?.((c) => { if (c.userData?.hinge) E = c.userData; }); if (!T || M.placeholder || !T.head_LOD0?.isSkinnedMesh || !T.jaw || !T.root || !E?.hinge) return false;
    this.meta = { hinge: E.hinge, eye: E.eye, lid: E.lid || { wideDeg: -33, shutDeg: 37 }, fang: E.fang?.erectDeg ?? -78, hood: E.hood?.flareDeg?.r ?? 22 }; const mats = this.mats = [], std = (src, o, hide, height, noise = 'vec2(vSerp.x + vSerp.z * 0.7, vSerp.y + vSerp.z * 0.5)') => { const m = new THREE.MeshStandardMaterial({ color: src.color, map: src.map, normalMap: src.normalMap, roughnessMap: src.roughnessMap, metalnessMap: src.roughnessMap, aoMap: src.roughnessMap, emissiveMap: src.emissiveMap, emissive: 0x000000, roughness: o.rough ?? 1, metalness: 0 }); m.name = 'vritra-' + o.n; if (o.film) { m.transparent = true; m.depthWrite = false; m.vertexColors = true; } if (src.normalScale) m.normalScale.copy(src.normalScale); deformMaterial(m, this.u, { macro: 0.14, macroScale: 0.05, detail: 0, detailScale: 20, dust: 0.3, snow: 0.03, wet: 1, porosity: 0.6, instanceVar: 0, specular: 1.1, ...o.p }, 'vritra-' + o.n, { skin: true, fhead: FHEAD.replace('varying float vIn; ', ''), hide, height, noise }); mats.push(m); return m; };
    const L = this.lod = [T.head_LOD0, T.head_LOD1, T.head_LOD2].filter(Boolean), skin = std(L[0].material, { n: 'face', p: { detail: 0.35 } }, SKIN, '(t.b - 0.145) * 0.9'), S = new THREE.Sphere(new V3(0, 0, 3.5), 9.5); this.skin = skin; for (const m of L) { m.material = skin; m.castShadow = false; m.receiveShadow = true; m.frustumCulled = true; m.boundingSphere = S; }
    const B = L[L.length - 1], sh = new THREE.SkinnedMesh(B.geometry, B.material); sh.name = 'vritra-head-shadow'; sh.bind(B.skeleton, B.bindMatrix); sh.morphTargetInfluences = B.morphTargetInfluences; sh.castShadow = true; sh.receiveShadow = false; sh.frustumCulled = false; sh.layers.set(3); B.parent.add(sh); this.shade = sh;
    this.small = []; const eye = T.eye_l && std(T.eye_l.material, { n: 'eye', rough: 0.22, p: { dust: 0, snow: 0, macro: 0 } }, EYE); for (const k of ['l', 'r']) { const e = T['eye_' + k], c = T['cornea_' + k]; if (e) { e.material = eye; e.castShadow = false; this.small.push(e); } if (c) { c.castShadow = false; (this.cornea ||= []).push(c); } }
    const W = []; T.M_throat?.traverse((c) => { if (c.isMesh) W.push(c); }); for (const c of W) { c.castShadow = false; c.boundingSphere = S; c.frustumCulled = true; const film = /film/.test(c.material.name); c.material = std(c.material, { n: film ? 'film' : 'throat', rough: 0.3, film, p: { dust: 0, snow: 0 } }, THROAT); this.small.push(c); } // the film lets the glow of the gullet fade out along its walls
    const rest = {}; for (const n of ['root', 'head', 'jaw', 'hood_l', 'hood_r', 'lid_l', 'lid_r', 'fang_l', 'fang_r', 'tongue_01', 'tongue_02', 'tongue_03', 'tongue_04', 'eye_l', 'eye_r']) if (T[n]) rest[n] = { o: T[n], q: T[n].quaternion.clone(), p: T[n].position.clone() }; this.rig = rest; const D = L[0].morphTargetDictionary || {}; this.morph = [D.lid_close, D.brow_sad, D.nostril_flare]; this.nape = new Q4(); this.mesh = L[0]; M.scale.setScalar(1); this.group.add(M); this.model = M; return true;
  }
  tint(k) { this.skin?.color.setScalar(k); }
  _turn(n, axis, a, more) { const b = this.rig[n]; if (!b) return; b.o.quaternion.copy(b.q).multiply(_r.setFromAxisAngle(axis, a)); if (more) b.o.quaternion.multiply(_r.setFromAxisAngle(_Y, more)); }
  join(D, o, camera) {
    if (!this.rig) return; const p = this.pose, R = this.rig, G = this.G, T = this.meta; _q.set(D[o], D[o + 1], D[o + 2], D[o + 3]).multiply(FLIP); this.nape.copy(this.quat).invert().multiply(_q); // where the neck ends, as the head sees it
    if (this.nape.w < 0) { const n = this.nape; n.set(-n.x, -n.y, -n.z, -n.w); } R.root.o.quaternion.copy(R.root.q).multiply(this.nape); R.head.o.quaternion.copy(R.head.q).multiply(_r.copy(this.nape).invert()); R.head.o.position.copy(R.head.p).applyQuaternion(_r);
    const jaw = Math.min(1.31, Math.max(0, p.jaw)), deg = jaw / D2R, lid = (v) => (T.lid.wideDeg + (T.lid.shutDeg - T.lid.wideDeg) * Math.min(1, Math.max(0, v))) * D2R, hood = (this.body.u.uHood.value.x * 1.0 + 0.10 * p.breath + 0.25 * Math.max(0, -p.brow)) * T.hood * D2R, er = T.fang * D2R * step(9, 30, deg);
    this._turn('jaw', _X, jaw); this._turn('lid_l', _X, lid(p.lidL)); this._turn('lid_r', _X, lid(p.lidR)); this._turn('fang_l', _X, er); this._turn('fang_r', _X, er); this._turn('hood_l', _Y, -hood); this._turn('hood_r', _Y, hood); const gx = Math.min(0.38, Math.max(-0.38, p.gazeX)), gy = Math.min(0.38, Math.max(-0.38, p.gazeY)); this._turn('eye_l', _Y, gx); this._turn('eye_r', _Y, gx); for (const n of ['eye_l', 'eye_r']) if (R[n]) R[n].o.quaternion.multiply(_r.setFromAxisAngle(_X, -gy));
    for (let i = 1; i < 5; i++) this._turn('tongue_0' + i, _X, TONGUE[i - 1] * step(5, 45, deg) - p.curl * 0.13 * (0.4 + p.tongue) * Math.sin(i * 1.3)); const t = R.tongue_01; if (t) t.o.position.copy(t.p).z += 1.3 * p.tongue;
    const m = this.morph, grief = Math.min(1, Math.max(0, 0.15 + 0.85 * p.brow)), nos = Math.min(1, Math.max(0, p.nostril)); for (const l of this.lod) { const I = l.morphTargetInfluences; if (!I) continue; I[m[0]] = 0; I[m[1]] = grief; I[m[2]] = nos; } // lid_close is the same closing as the lid bones, in a straight line: one or the other
    const c = (camera || G.camera)?.matrixWorld.elements, d = c ? Math.hypot(c[12] - this.pos.x, c[13] - this.pos.y, c[14] - this.pos.z) / (G.render?.q?.lodBias ?? 1) : 0, k = Math.min(this.lod.length - 1, d < 19 ? 0 : d < 62 ? 1 : 2); for (let i = 0; i < this.lod.length; i++) this.lod[i].visible = i === k; const wet = this.u.uTurn.value.x > -5; if (this.cornea) for (const q of this.cornea) q.visible = d < 60 && wet; this.group.updateMatrixWorld(true);
  }
  async load() {
    try { if (await this._model()) return this; } catch (e) { console.warn('[vritra] head model: ' + e.message); this.rig = null; }
    const base = new URL('./tex/', import.meta.url).href; let g, meta; try { const b = await (await fetch(base + 'vritra_head.bin')).arrayBuffer(); ({ g, meta } = parse(b)); } catch (e) { console.warn('[vritra] head mesh: ' + e.message); g = new THREE.SphereGeometry(2.4, 32, 24); g.scale(1, 0.8, 1.9); g.translate(0, 0, 3); g.setAttribute('arig', new THREE.BufferAttribute(new Uint8Array(g.attributes.position.count * 4).fill(0), 4, true)); meta = { hinge: [0, -0.35, 1.05], eye: [1.5, 1.02, 3.42], open: 26, er: 0.47 }; this.standin = true; }
    this.meta = meta; const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 0, map: this.body.ph.col, normalMap: this.body.ph.nrm, roughnessMap: this.body.ph.arm, metalnessMap: this.body.ph.arm, aoMap: this.body.ph.arm }); m.name = 'vritra-head'; const H = HEAD_GLSL(meta);
    deformMaterial(m, this.u, { macro: 0.18, macroScale: 0.05, detail: 0.5, detailScale: 18, dust: 0.4, snow: 0.2, wet: 1, porosity: 0.6, instanceVar: 0, specular: 1.15 }, 'vritra-head', { head: H, call: CALL, fhead: FHEAD, hide: HIDE, noise: 'vec2(vSerp.x + vSerp.z * 0.7, vSerp.y + vSerp.z * 0.5)' });
    const mesh = this.mesh = new THREE.Mesh(g, m); mesh.name = 'vritra-head'; mesh.castShadow = mesh.receiveShadow = true; mesh.customDepthMaterial = deformDepth(this.u, H, CALL.replace(/vSerp = .*$/, '')); mesh.frustumCulled = true; mesh.onBeforeRender = this._wrap(mesh.onBeforeRender); this.group.add(mesh);
    if (!this.standin) { const t = await Promise.all([['col', 1], ['nrm', 0], ['arm', 0]].map(([k, c]) => this.body.texture('vritra_head_' + k, c))); if (t[0]) m.map = t[0]; if (t[1]) m.normalMap = t[1]; if (t[2]) m.roughnessMap = m.metalnessMap = m.aoMap = t[2]; this.maps = t; }
    return this;
  }
  _wrap(fn) { return (...a) => { fn?.apply(this.mesh, a); }; }
  /** Once per rendered frame, before drawing. */
  place(pos, quat) {
    rim(this.G); this.group.position.copy(pos); this.group.quaternion.copy(quat); this.pos.copy(pos); this.quat.copy(quat); this.group.updateMatrixWorld(true); const p = this.pose, c = this.cur, U = this.u;
    for (let i = 0; i < 4; i++) U.uPoseP.value[i].copy(U.uPose.value[i]); c[0].set(p.jaw, p.lidL, p.lidR, p.tongue); c[1].set(p.gazeX, p.gazeY, p.brow, p.nostril); c[2].set(p.swallow, p.breath, p.curl, p.throat); c[3].set(p.skin, p.eyes, 1 / Math.max(0.3, this.G.render?.env?.exposureEstimate ?? 1), 0); for (let i = 0; i < 4; i++) U.uPose.value[i].copy(c[i]); if (this.fresh) { this.fresh = false; for (let i = 0; i < 4; i++) U.uPoseP.value[i].copy(c[i]); }
  }
  local(v, out) { return out.copy(v).applyQuaternion(this.quat).add(this.pos); }
  _jaw(y, z, out) { const a = this.pose.jaw, h = this.meta?.hinge || [0, -0.35, 1.05], dy = y - h[1], dz = z - h[2]; out.y = h[1] + Math.cos(a) * dy - Math.sin(a) * dz; out.z = h[2] + Math.sin(a) * dy + Math.cos(a) * dz; return out; }
  mouth(out, z = 6.2) { const a = this.pose.jaw * 0.5; return this.local(_v.set(0, -0.55 - Math.sin(a) * (z - 1), 1 + Math.cos(a) * (z - 1)), out); }
  throat(out) { return this.local(_v.set(0, -0.75 - this.pose.jaw * 0.5, 1.3), out); }
  eye(side, out) { if (this.rig) return this.local(_v.set(this.meta.eye[0] * side, this.meta.eye[1], this.meta.eye[2]), out); return this.local(_v.set(1.6 * side, 1.05, 3.5), out); }
  horn(side, out) { if (this.rig) return this.local(side > 0 ? _v.set(2.0, 3.0, 0.9) : _v.set(-2.1, 3.5, 0.0), out); return this.local(side > 0 ? _v.set(2.2, 2.95, 1.2) : _v.set(-2.0, 2.8, 1.5), out); }
  brow(out) { return this.local(_v.set(0, 1.9, 4.2), out); }
  snout(out) { return this.local(_v.set(0, 0.2, 8.5), out); }
  dispose() { this.group.removeFromParent(); if (this.rig) { for (const m of this.mats) m.dispose(); for (const l of this.lod) l.skeleton?.dispose(); return; } this.mesh?.geometry.dispose(); this.mesh?.material.dispose(); this.mesh?.customDepthMaterial?.dispose(); for (const t of this.maps || []) t?.dispose(); }
}
/** 'VRHD', JSON length, JSON, payload: written by tools/bake_head.py. */
function parse(b) {
  const dv = new DataView(b); if (dv.getUint32(0, false) !== 0x56524844) throw new Error('not a head'); const n = dv.getUint32(4, true), meta = JSON.parse(new TextDecoder().decode(new Uint8Array(b, 8, n))), o = 8 + n, g = new THREE.BufferGeometry(), T = { float32: Float32Array, int16: Int16Array, uint16: Uint16Array, uint8: Uint8Array, uint32: Uint32Array };
  for (const a of meta.attrs) { const arr = new T[a.type](b, o + a.off, a.count), at = new THREE.BufferAttribute(arr, a.size, !!a.norm); if (a.name === 'index') g.setIndex(at); else g.setAttribute(a.name, at); } g.boundingSphere = new THREE.Sphere(new V3(0, 0, 1.5), 9.5); g.boundingBox = new THREE.Box3(new V3(-4.5, -6, -5), new V3(4.5, 5, 9.5)); return { g, meta };
}
