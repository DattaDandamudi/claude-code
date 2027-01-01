// Moving things for the ray tracer: up to 16 analytic capsules per frame, grouped per character so a ray can skip a whole body with one sphere test.
// Found automatically: every visible SkinnedMesh (humanoids on the shared UAL skeleton get limbs, other skeletons a chain of capsules along their longest bone line) and every
// static-looking mesh with userData.rt that turned out to move. The nearest and largest win the budget: 10 capsules for a close-up hero, 5 for others, 1 far away.
// Take control with userData on any Object3D:
//   rtCapsules = [{ a:[x,y,z]|Object3D, b:[x,y,z]|Object3D, r, color?:[r,g,b], rough?, emissive? }]   positions in the object's space, or world positions of other objects
//   rtCapsules = false          leave this object (and everything below it) out          rtPriority = n   weight in the budget (bosses: 3)
import * as THREE from 'three';
import { MAX_CAPS, MAX_GROUPS } from './trace.glsl.js';

const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _s = new THREE.Vector3(), _bx = new THREE.Box3(), _inv = new THREE.Matrix4();
const norm = (n) => n.toLowerCase().replace(/^def-?/, '').replace(/[^a-z0-9]/g, '');
// [from, to, radius for a 1.7 m body], most important first; near characters use all of them
const BODY = [['hips', 'spine003|neck|spine002', 0.165], ['head', 'head+', 0.115], ['thighl', 'footl', 0.075], ['thighr', 'footr', 0.075], ['upperarml', 'handl', 0.05], ['upperarmr', 'handr', 0.05]];
const BODY_NEAR = [['hips', 'spine003|neck|spine002', 0.165], ['head', 'head+', 0.115], ['thighl', 'shinl', 0.085], ['shinl', 'footl', 0.058], ['thighr', 'shinr', 0.085], ['shinr', 'footr', 0.058], ['upperarml', 'forearml', 0.05], ['forearml', 'handl', 0.04], ['upperarmr', 'forearmr', 0.05], ['forearmr', 'handr', 0.04]];

export class Dynamics {
  constructor(G) { this.G = G; this.cap = new Float32Array(MAX_CAPS * 8); this.col = new Float32Array(MAX_CAPS * 4); this.grp = new Float32Array(MAX_GROUPS * 4); this.grpN = new Float32Array(MAX_GROUPS * 4); this.n = 0; this.rigs = new WeakMap(); this.list = []; this.movers = new Set(); this.scan = 0; this.groups = 0; this.colorOf = () => [0.35, 0.25, 0.18, 0.7]; }
  /** Bones of a skeleton as capsule recipes: {near:[...], far:[...], one:[...]}. */
  rig(sk, mesh) {
    let r = this.rigs.get(sk); if (r) return r; const by = {}; for (const b of sk.bones) by[norm(b.name)] ??= b; const pick = (n) => { for (const k of n.split('|')) if (by[k]) return by[k]; return null; };
    const make = (T) => { const o = []; for (const [f, t, rad] of T) { const A = pick(f), B = t.endsWith('+') ? A : pick(t); if (A && B) o.push({ a: A, b: B, r: rad, up: t.endsWith('+') ? 0.09 : 0 }); } return o; };
    if (by.hips && (by.thighl || by.head)) { const hips = by.hips; _bx.makeEmpty(); for (const m of sk.boneInverses) _bx.expandByPoint(_a.setFromMatrixPosition(_inv.copy(m).invert())); _bx.getSize(_s); mesh.updateWorldMatrix(true, false); const k = Math.max(0.5, Math.min(6, (Math.max(_s.x, _s.y, _s.z) * mesh.matrixWorld.getMaxScaleOnAxis() + 0.12) / 1.7)); /* measured in the bind pose: a bone nobody has moved yet still sits at the world's origin, and made a giant of whoever was first seen far below or above it */ r = { near: make(BODY_NEAR), far: make(BODY), one: [{ a: hips, b: by.head || hips, r: 0.2, up: 0, down: 0.75 }], k }; }
    else { // serpents, ropes, unknown creatures: the longest parent chain
      let best = [], depth = (b) => { const c = [b]; let q = b; while (q.parent && q.parent.isBone) { q = q.parent; c.push(q); } return c; }; for (const b of sk.bones) if (!b.children.some((c) => c.isBone)) { const c = depth(b); if (c.length > best.length) best = c; } best.reverse(); if (!best.length) best = sk.bones.slice(0, 1);
      mesh.geometry.boundingBox || mesh.geometry.computeBoundingBox(); const s = mesh.geometry.boundingBox.getSize(_s), d = [s.x, s.y, s.z].sort((a, b) => a - b), rad = mesh.userData.rtRadius || Math.max(0.03, d[0] * 0.5); const seg = (n) => { const o = []; n = Math.min(n, Math.max(1, best.length - 1)); for (let i = 0; i < n; i++) o.push({ a: best[Math.round(i / n * (best.length - 1))], b: best[Math.round((i + 1) / n * (best.length - 1))], r: rad, up: 0 }); return o; };
      r = { near: seg(8), far: seg(4), one: seg(1), k: 1 };
    }
    this.rigs.set(sk, r); return r;
  }
  collect() { // find characters now and then, not every frame
    const L = this.list; L.length = 0; const seen = new Set(); const go = (o) => { if (!o.visible || o.userData.rtCapsules === false) return; if (Array.isArray(o.userData.rtCapsules)) L.push({ o, caps: o.userData.rtCapsules, w: o.userData.rtPriority || 1, d: 0 }); else if (o.isSkinnedMesh && o.skeleton && !seen.has(o.skeleton.bones[0])) { seen.add(o.skeleton.bones[0]); /* body, hair and clothes are one person, with a skeleton object each */ L.push({ o, sk: o.skeleton, root: o.skeleton.bones[0], w: o.userData.rtPriority || 1, d: 0, col: this.colorOf(o) }); } for (const c of o.children) go(c); }; go(this.G.scene);
    for (const o of this.movers) if (o.parent && o.visible) L.push({ o, mover: true, w: 0.7, d: 0, col: this.colorOf(o) }); else if (!o.parent) this.movers.delete(o);
  }
  put(x, y, z, u, v, w, r, col) { const i = this.n; if (i >= MAX_CAPS) return false; this.cap.set([x, y, z, r, u, v, w, col[3]], i * 8); this.col[i * 4] = col[0]; this.col[i * 4 + 1] = col[1]; this.col[i * 4 + 2] = col[2]; this.col[i * 4 + 3] = col[4] || 0; this.n++; return true; }
  update(cam, frame) {
    if (frame - this.scan > 40 || !this.scan || this.dirty) { this.scan = frame; this.dirty = false; this.collect(); }
    this.n = 0; this.groups = 0; this.grpN.fill(0); const L = this.list; if (!L.length) return;
    for (const e of L) { const m = (e.root || e.o).matrixWorld; e.d = _a.setFromMatrixPosition(m).distanceTo(cam) / e.w; } L.sort((a, b) => a.d - b.d);
    let left = MAX_CAPS, others = Math.min(L.length, MAX_GROUPS) - 1;
    for (const e of L) {
      if (this.groups >= MAX_GROUPS || left <= 0) break; if (e.d > 90) break; const first = this.n, keep = Math.max(0, others--);
      if (e.sk) { const r = this.rig(e.sk, e.o), T = e.d < 9 && left - keep * 2 >= r.near.length ? r.near : e.d < 30 && left - keep >= r.far.length ? r.far : r.one; for (const c of T) { _a.setFromMatrixPosition(c.a.matrixWorld); _b.setFromMatrixPosition(c.b.matrixWorld); if (c.up) { _s.setFromMatrixColumn(c.a.matrixWorld, 1).normalize(); _a.addScaledVector(_s, c.up * r.k * 0.7); _b.copy(_a).addScaledVector(_s, c.up * r.k * 0.5); } if (c.down) _a.y -= c.down * r.k; this.put(_a.x, _a.y, _a.z, _b.x, _b.y, _b.z, c.r * r.k, e.col); } }
      else if (e.caps) for (const c of e.caps) { const g = (v, t) => (v.isObject3D ? t.setFromMatrixPosition(v.matrixWorld) : t.fromArray(v).applyMatrix4(e.o.matrixWorld)); g(c.a, _a); g(c.b, _b); const k = c.color || [0.35, 0.25, 0.18]; this._c ||= [0, 0, 0, 0, 0]; const q = this._c; q[0] = k[0]; q[1] = k[1]; q[2] = k[2]; q[3] = c.rough ?? 0.7; q[4] = c.emissive || 0; this.put(_a.x, _a.y, _a.z, _b.x, _b.y, _b.z, c.r * (Array.isArray(c.a) ? e.o.matrixWorld.getMaxScaleOnAxis() : 1), q); }
      else { const g = e.o.geometry; g.boundingBox || g.computeBoundingBox(); _bx.copy(g.boundingBox); _bx.getSize(_s); _bx.getCenter(_b); const ax = _s.x >= _s.y && _s.x >= _s.z ? 0 : _s.y >= _s.z ? 1 : 2, l = _s.getComponent(ax), r = ((_s.x + _s.y + _s.z - l) * 0.25 + Math.hypot(_s.x, _s.y, _s.z) * 0.12) * (l > 1e-3 ? 1 : 0.5), h = Math.max(0, l * 0.5 - r); _a.copy(_b); _a.setComponent(ax, _a.getComponent(ax) - h); _b.setComponent(ax, _b.getComponent(ax) + h); _a.applyMatrix4(e.o.matrixWorld); _b.applyMatrix4(e.o.matrixWorld); this.put(_a.x, _a.y, _a.z, _b.x, _b.y, _b.z, r * e.o.matrixWorld.getMaxScaleOnAxis(), e.col); }
      if (this.n === first) continue; left = MAX_CAPS - this.n;
      // bounding sphere of the group
      let x = 0, y = 0, z = 0, k = 0; const C = this.cap; for (let i = first; i < this.n; i++) { x += C[i * 8] + C[i * 8 + 4]; y += C[i * 8 + 1] + C[i * 8 + 5]; z += C[i * 8 + 2] + C[i * 8 + 6]; k += 2; } x /= k; y /= k; z /= k; let r = 0; for (let i = first; i < this.n; i++) for (let j = 0; j < 8; j += 4) r = Math.max(r, Math.hypot(C[i * 8 + j] - x, C[i * 8 + j + 1] - y, C[i * 8 + j + 2] - z) + C[i * 8 + 3]);
      const g = this.groups++; this.grp.set([x, y, z, r + 0.08], g * 4); this.grpN[g * 4] = first; this.grpN[g * 4 + 1] = this.n;
    }
  }
}
