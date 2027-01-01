// The ray-traced copy of the world. Pass id 'rtscene' (stage pre): runs before the passes that trace and draws nothing itself.
//   Static: every mesh with userData.rt === true (kits publish merged _COL proxies per chapter) plus a terrain grid of its own, in one world-space BVH in three textures.
//     userData.rtProxy (BufferGeometry), rtColor, rtRough, rtMetal, rtEmissive override what is read from the mesh and its material. rt meshes that move become capsules (dynamics.js).
//   Building runs in a module worker; without workers it runs here in slices of ~3 ms. The finished tree is uploaded over several frames into fresh textures and swapped in whole, so a
//   frame always sees one complete tree. A new build starts when the set of rt meshes changes (chapters streaming in and out).
//   Other passes: p.get('rtscene') -> { live, uniforms (spread into fsMaterial), dyn, probes (rt/probes.js once its grids hold light), count(name, texture, channel) }.  p.debugState().rt has the numbers, rays per frame included.
//   URL: ?rt=0..3  ?rtworker=1 use the worker under the harness too   ?rtrig=mirror|shadow|bleed adds a test set to the test scene
import * as THREE from 'three';
import { fsMaterial } from '../fullscreen.js';
import { build, TEX_W } from './bvh.js';
import { Dynamics } from './dynamics.js';
import { MAX_CAPS, MAX_GROUPS } from './trace.glsl.js';

const MATS = 2048, _m = new THREE.Matrix4(), _c = new THREE.Color(), SLICE = 3, UPLOAD = 2.5e6; // ms per frame, bytes per frame
const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
const s2l = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const GROUND = { dust: [0.38, 0.29, 0.19], mud: [0.24, 0.18, 0.12], gravel: [0.30, 0.27, 0.23], rock: [0.27, 0.24, 0.21], grass: [0.26, 0.23, 0.11], snow: [0.78, 0.82, 0.88] };

export default class RTScene {
  static id = 'rtscene'; static stage = 'pre'; static order = -50;
  constructor(p, G) {
    this.p = p; this.G = G; this.live = false; this.frame = 0; this.sig = ''; this.want = ''; this.job = 0; this.building = null; this.front = null; this.up = null; this.stats = { tris: 0, nodes: 0, depth: 0, meshes: 0, dropped: 0, buildMs: 0, MB: 0, mats: 0, worker: false }; this.wait = 0; this.meshState = new WeakMap(); this.avg = new WeakMap(); this.lights = [];
    const tex = (d, w, h, f, t, i) => { const x = new THREE.DataTexture(d, w, h, f, t); x.internalFormat = i; x.minFilter = x.magFilter = THREE.NearestFilter; x.generateMipmaps = false; x.unpackAlignment = 4; x.needsUpdate = true; return x; }; this.mk = tex;
    this.nil = tex(new Uint32Array(4), 1, 1, THREE.RGBAIntegerFormat, THREE.UnsignedIntType, 'RGBA32UI'); this.matData = new Float32Array(256 * (MATS / 128) * 4); this.matTex = tex(this.matData, 256, MATS / 128, THREE.RGBAFormat, THREE.FloatType, 'RGBA32F');
    this.dyn = new Dynamics(G); this.dyn.colorOf = (o) => { const a = this.material(o, Array.isArray(o.material) ? o.material[0] : o.material); return [a.c[0], a.c[1], a.c[2], a.rough, 0]; };
    this.uniforms = { tRtNode: { value: this.nil }, tRtTri: { value: this.nil }, tRtMat: { value: this.matTex }, uRtCfg: { value: new THREE.Vector4(0, 0, 0.6, 0.02) }, uRtCap: { value: this.dyn.cap }, uRtCapCol: { value: this.dyn.col }, uRtGrp: { value: this.dyn.grp }, uRtGrpN: { value: this.dyn.grpN }, uRtSunSteps: { value: 48 }, uRtWat: { value: [0, 1, 2, 3].map(() => new THREE.Vector4()) }, uRtWatY: { value: new THREE.Vector4(-1e9, -1e9, -1e9, -1e9) },
      tPbR: { value: null }, tPbG: { value: null }, tPbB: { value: null }, tPbD: { value: null }, uPbO: { value: [new THREE.Vector4(0, 0, 0, 1), new THREE.Vector4(0, 0, 0, 1)] }, uPbBand: { value: Array.from({ length: 64 }, () => new THREE.Vector4()) } };
    this.counters = new Map(); this.rays = {}; const base = p.debugState.bind(p); p.debugState = () => ({ ...base(), rt: this.debugState() });
    for (const e of ['world:built', 'chapter:enter']) G.events.on(e, () => { this.wait = 0; this.dyn.dirty = true; });
    if (G.params.has('rtrig')) import('./testrig.js').then((m) => { for (const k of G.params.get('rtrig').split(',')) m.default(G, k); }).catch((e) => console.error('[rt] testrig', e));
  }
  enabled(q) { return q.rt > 0; }
  get worker() {
    if (this._w !== undefined) return this._w; this._w = null; if (this.G.harness && !this.G.params.has('rtworker')) return null;
    try { const w = new Worker(new URL('./bvh.worker.js', import.meta.url), { type: 'module' }); w.ready = false; w.onmessage = (e) => this.fromWorker(e.data); w.onerror = (e) => { e.preventDefault?.(); console.info('[rt] no worker, building on the main thread'); this._w = null; w.terminate(); if (this.building?.remote) { this.building = null; this.sig = ''; } }; this._w = w; this._wT = performance.now(); } catch { this._w = null; } return this._w;
  }
  fromWorker(m) { const w = this._w; if (m.type === 'ready') { w.ready = true; return; } if (!this.building || m.job !== this.building.job) return; if (m.type === 'error') { console.error('[rt] worker', m.message); this.building = null; return; } this.finish(m.bvh, m.probes); }

  // ---------------------------------------------------------------- what is in the scene
  /** Mean colour of a readable image, sRGB decoded when the texture says so. Compressed maps come through G.mat.average. */
  average(t) {
    if (!t) return null; let a = this.avg.get(t); if (a) return a; const im = t.image; a = null;
    try { if (t.isDataTexture && im?.data) { const n = im.width * im.height, ch = im.data.length / n | 0, s = [0, 0, 0], st = Math.max(1, n >> 10), k = im.data.BYTES_PER_ELEMENT === 1 ? 255 : 1; let q = 0; for (let i = 0; i < n; i += st, q++) for (let j = 0; j < 3; j++) s[j] += im.data[i * ch + Math.min(j, ch - 1)] / k; a = s.map((v) => v / q); } else if (im && !t.isCompressedTexture && im.width) { const c = document.createElement('canvas'); c.width = c.height = 8; const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(im, 0, 0, 8, 8); const d = x.getImageData(0, 0, 8, 8).data, s = [0, 0, 0]; let w = 0; for (let i = 0; i < 256; i += 4) { const k = d[i + 3]; w += k; for (let j = 0; j < 3; j++) s[j] += d[i + j] * k; } a = s.map((v) => v / Math.max(w, 1) / 255); } } catch { a = null; }
    if (a) { if (t.colorSpace === THREE.SRGBColorSpace) a = a.map(s2l); this.avg.set(t, a); } return a;
  }
  material(o, m) {
    const u = o.userData, M = m || {}, arr = (c) => (c?.isColor ? [c.r, c.g, c.b] : Array.isArray(c) ? c : typeof c === 'number' ? new THREE.Color(c).toArray() : null), lib = M.name && this.G.mat?.has?.(M.name) ? this.G.mat.average(M.name) : null;
    let c = arr(u.rtColor) || arr(M.userData?.rtColor); if (!c) { c = arr(M.color) || [0.4, 0.35, 0.3]; const a = this.average(M.map); if (a) c = c.map((v, i) => v * a[i]); }
    const arm = lib ? null : this.average(M.roughnessMap), rough = u.rtRough ?? (lib ? lib.rough : (M.roughness ?? 0.85) * (arm ? arm[1] : 1)), metal = u.rtMetal ?? (lib ? lib.metal : (M.metalness ?? 0) * (arm && M.metalnessMap ? arm[2] : 1));
    let e = arr(u.rtEmissive); if (!e) { e = arr(M.emissive) || [0, 0, 0]; const k = (M.emissiveIntensity ?? 1) * (M.userData?.vj?.emissiveScale ?? 1), a = this.average(M.emissiveMap); e = e.map((v, i) => v * k * (a ? a[i] : 1)); }
    return { c: c.map((v) => Math.min(0.95, Math.max(0.005, v))), rough: Math.min(1, Math.max(0.05, rough)), metal: Math.min(1, metal), e };
  }
  /** Walks the scene for rt meshes. Those that move are handed to the capsules. */
  gather() {
    const L = [], go = (o) => { if (!o.visible) return; if (o.isMesh && o.userData.rt === true && !o.isSkinnedMesh && !this.dyn.movers.has(o) && o !== this.G.world?.terrain?.rtMesh) L.push(o); const c = o.children; for (let i = 0; i < c.length; i++) go(c[i]); }; go(this.G.scene);
    let h = 0; const mix = (v) => { h = (Math.imul(h ^ (v | 0), 16777619) + 97) | 0; };
    for (let i = L.length - 1; i >= 0; i--) { const o = L[i], e = o.matrixWorld.elements; let s = 0; for (let k = 0; k < 15; k++) s = s * 1.37 + e[k]; const st = this.meshState.get(o); if (!st) this.meshState.set(o, { s, n: 0 }); else if (Math.abs(st.s - s) > 1e-4) { st.s = s; if (++st.n >= 2) { this.dyn.movers.add(o); this.dyn.dirty = true; L.splice(i, 1); continue; } } mix(o.id); mix((o.userData.rtProxy || o.geometry).id); mix((o.userData.rtProxy || o.geometry).attributes.position?.version); mix(s * 1000); mix(o.isInstancedMesh ? o.count : 1); }
    const T = this.G.world?.terrain; if (T?.ready && T.heightAt) mix(this.span()[1] * 31 + this.span()[0]); return { list: L, sig: `${L.length}:${h}` };
  }
  /** Resident stretch of the journey in z. */
  span() { const B = this.G.layout?.CHAPTER_BOUNDS, C = this.G.world?.chapters; let z0 = 60, z1 = -620; if (B && C?.size) { z0 = -1e9; z1 = 1e9; for (const k of C.keys()) if (B[k]) { z0 = Math.max(z0, B[k].z0); z1 = Math.min(z1, B[k].z1); } } return [z0 + 30, z1 - 30]; }
  /** Terrain of our own: 2 m cells along the route, 12 m cells out to the ridges. Pushed down 4 cm so the drawn, finer ground never starts inside it. */
  *terrain() { // a row of cells per step, so that streaming never holds up a frame
    const T = this.G.world?.terrain; if (!T?.ready || !T.heightAt) return []; const [za, zb] = this.span(), out = [], by = new Map();
    const grid = function* (x0, x1, z0, z1, s, sink, skip) { const nx = Math.round((x1 - x0) / s) + 1, nz = Math.round((z1 - z0) / s) + 1, pos = new Float32Array(nx * nz * 3); for (let j = 0, k = 0; j < nz; j++, yield) for (let i = 0; i < nx; i++) { const x = x0 + i * s, z = z0 + j * s; pos[k++] = x; pos[k++] = T.heightAt(x, z) - sink; pos[k++] = z; }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); const all = []; by.clear(); for (let j = 0; j < nz - 1; j++, yield) for (let i = 0; i < nx - 1; i++) { const x = x0 + (i + 0.5) * s, z = z0 + (j + 0.5) * s; if (skip(x, z)) continue; const a = j * nx + i, c = a + nx, k = T.surfaceAt?.(x, z) || 'dust'; let l = by.get(k); if (!l) by.set(k, (l = [])); l.push(a, c, c + 1, a, c + 1, a + 1); all.push(a, c, c + 1, a, c + 1, a + 1); }
      g.setIndex(all); g.computeVertexNormals(); const nor = g.attributes.normal.array; for (const [k, l] of by) out.push({ pos, nor, idx: Uint32Array.from(l), inst: new Float32Array(_m.identity().elements), mats: [{ start: 0, count: l.length, m: { c: GROUND[k] || GROUND.dust, rough: k === 'snow' ? 0.6 : 0.95, metal: 0, e: [0, 0, 0] } }] }); };
    const hole = (x, z, s) => T.holeAt?.(x - s, z - s) || T.holeAt?.(x + s, z + s) || T.holeAt?.(x + s, z - s) || T.holeAt?.(x - s, z + s), X = 72, a = Math.floor(zb / 12) * 12, b = Math.ceil(za / 12) * 12;
    yield* grid(-X, X, a, b, 2, 0.04, (x, z) => hole(x, z, 1.01)); yield* grid(-480, 480, -1200, 240, 12, 0.35, (x, z) => (Math.abs(x) < X - 6 && z > a + 6 && z < b - 6) || hole(x, z, 6)); return out;
  }
  /** Mesh -> plain arrays for the builder. rt group meshes are already merged in world space, so this is mostly a copy. */
  extract(o) {
    const g = o.userData.rtProxy || o.geometry, P = g.attributes.position, N = g.attributes.normal; if (!P) return null; const flat = (a) => { if (!a) return null; if (!a.isInterleavedBufferAttribute && a.array instanceof Float32Array && a.itemSize === 3) return a.array.slice(); const r = new Float32Array(a.count * 3); for (let i = 0; i < a.count; i++) { r[i * 3] = a.getX(i); r[i * 3 + 1] = a.getY(i); r[i * 3 + 2] = a.getZ(i); } return r; };
    const idx = g.index ? g.index.array.slice() : null, total = idx ? idx.length : P.count, ms = Array.isArray(o.material) ? o.material : [o.material], mats = Array.isArray(o.material) && g.groups.length ? g.groups.map((r) => ({ start: r.start, count: Math.min(r.count, total - r.start), m: this.material(o, ms[r.materialIndex] || ms[0]) })) : [{ start: 0, count: total, m: this.material(o, ms[0]) }];
    let inst; if (o.isInstancedMesh) { inst = new Float32Array(o.count * 16); for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, _m); _m.premultiply(o.matrixWorld).toArray(inst, i * 16); } } else inst = new Float32Array(o.matrixWorld.elements); return { pos: flat(P), nor: flat(N), idx, inst, mats };
  }
  /** Material table: equal materials share a row. */
  matId(m) { const k = [...m.c, m.rough, m.metal, ...m.e].map((v) => Math.round(v * 200)).join(); let i = this.matMap.get(k); if (i !== undefined) return i; i = this.matMap.size; if (i >= MATS) return 0; this.matMap.set(k, i); const o = i * 8, d = this.matNext; d[o] = m.c[0]; d[o + 1] = m.c[1]; d[o + 2] = m.c[2]; d[o + 3] = m.rough; d[o + 4] = m.e[0]; d[o + 5] = m.e[1]; d[o + 6] = m.e[2]; d[o + 7] = m.metal; return i; }

  // ---------------------------------------------------------------- build
  start(list, sig) {
    this.sig = sig; const job = ++this.job, G = this.G, ch = G.chapter || 0, tri = (o) => { const g = o.userData.rtProxy || o.geometry; return (g.index ? g.index.count : g.attributes.position?.count || 0) / 3 * (o.isInstancedMesh ? o.count : 1); };
    // the builder thins out what is over budget (small and far first); meshes are left out whole only when the sum is absurd, other chapters first
    const near = (o) => Math.abs((o.userData.chapter ?? ch) - ch), L = list.map((o) => ({ o, n: tri(o), k: near(o) })).sort((a, b) => a.k - b.k || b.n - a.n), max = G.params.has('rttris') ? +G.params.get('rttris') : 600000, keep = []; let sum = 0, dropped = 0; for (const e of L) { if (sum + e.n > 2.4e6) { dropped += e.n; continue; } sum += e.n; keep.push(e.o); }
    if (dropped) console.warn(`[rt] absurd triangle count: ${dropped | 0} left out`); this.stats.meshes = keep.length; this.stats.source = sum | 0; this.stats.dropped = dropped | 0; this.matMap = new Map(); this.matNext = new Float32Array(this.matData.length); const B = G.layout?.CHAPTER_BOUNDS?.[ch];
    const w = this.worker, b = (this.building = { job, keep, i: 0, meshes: [], remote: !!w, t0: performance.now(), gen: null, opts: { maxTris: max, focus: { x: 40, z0: B ? Math.min(B.z0, B.z1) : -60, z1: B ? Math.max(B.z0, B.z1) : 60 } } }); this.stats.worker = !!w;
    if (G.harness && !w) { while (b.i < keep.length || !b.ground) this.feed(b); const g = build(b.meshes, b.opts); let r; do r = g.next(); while (!r.done); this.finish(r.value, null); while (this.up) this.upload(Infinity); }
  }
  feed(b) { // one mesh per call
    const push = (m) => { if (!m) return; for (const r of m.mats) { r.id = this.matId(r.m); delete r.m; } if (b.remote) { const t = [m.pos.buffer, m.inst.buffer]; if (m.nor && m.nor.buffer !== m.pos.buffer) t.push(m.nor.buffer); if (m.idx) t.push(m.idx.buffer); this._w.postMessage({ type: 'mesh', job: b.job, mesh: m }, [...new Set(t)]); } else b.meshes.push(m); };
    if (!b.ground) { const r = (b.tg ||= this.terrain()).next(); if (r.done) { b.ground = true; for (const m of r.value) push({ ...m, keep: true, pos: m.pos.slice(), nor: m.nor.slice() }); } return; }
    if (b.i < b.keep.length) { const o = b.keep[b.i++]; try { push(this.extract(o)); } catch (e) { console.warn('[rt] skipped', o.name, e.message); } }
  }
  step() {
    const b = this.building; if (!b) return; const t = performance.now();
    if (b.remote && !this._w?.ready && (this._wn = (this._wn | 0) + 1) > (this.G.harness ? 20 : 150) && t - this._wT > 6000) { console.info('[rt] worker did not answer, building on the main thread'); this._w?.terminate(); this._w = null; this.building = null; this.sig = ''; return; }
    if (b.sent || (b.remote && !this._w.ready)) return;
    while (performance.now() - t < SLICE) {
      if (!b.ground || b.i < b.keep.length) { this.feed(b); continue; }
      if (b.remote) { this._w.postMessage({ type: 'build', job: b.job, opts: b.opts }); b.sent = true; return; }
      b.gen ||= build(b.meshes, b.opts); const r = b.gen.next(); if (r.done) { this.finish(r.value, null); return; }
    }
  }
  finish(bvh) {
    const S = this.stats; S.buildMs = Math.round(bvh.ms || performance.now() - this.building.t0); this.building = null; const mk = (d) => { const t = this.mk(d, TEX_W, d.length / (TEX_W * 4), THREE.RGBAIntegerFormat, THREE.UnsignedIntType, 'RGBA32UI'); t.source.dataReady = false; return t; };
    this.up?.set.forEach((t) => t.dispose()); this.up = { set: [mk(bvh.nodes), mk(bvh.tris)], k: 0, row: 0, bvh, mats: this.matNext, nm: this.matMap.size };
  }
  /** Row-wise upload into textures nobody samples yet; the last row swaps them in. */
  upload(budget) {
    const u = this.up, r = this.p.renderer, gl = r.getContext(); if (!u) return;
    while (budget > 0 && u.k < 2) {
      const t = u.set[u.k], h = t.image.height; if (!r.properties.get(t).__webglTexture) r.initTexture(t); const rows = Math.min(h - u.row, Math.max(1, Math.ceil(Math.min(budget, UPLOAD) / (TEX_W * 16))));
      r.state.activeTexture(gl.TEXTURE0); r.state.bindTexture(gl.TEXTURE_2D, r.properties.get(t).__webglTexture); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4); gl.pixelStorei(gl.UNPACK_ROW_LENGTH, 0); gl.pixelStorei(gl.UNPACK_SKIP_ROWS, 0); gl.pixelStorei(gl.UNPACK_SKIP_PIXELS, 0);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, u.row, TEX_W, rows, gl.RGBA_INTEGER, gl.UNSIGNED_INT, t.image.data, u.row * TEX_W * 4); u.row += rows; budget -= rows * TEX_W * 16; if (u.row >= h) { u.k++; u.row = 0; }
    }
    if (u.k < 2) return; const U = this.uniforms, S = this.stats, old = this.front; this.front = { set: u.set, bvh: u.bvh }; U.tRtNode.value = u.set[0]; U.tRtTri.value = u.set[1]; this.matData.set(u.mats); this.matTex.needsUpdate = true; old?.set.forEach((t) => t.dispose());
    S.tris = u.bvh.nTris; S.nodes = u.bvh.nNodes; S.depth = u.bvh.depth; S.mats = u.nm; S.MB = +((u.bvh.nodes.byteLength + u.bvh.tris.byteLength) / 1048576).toFixed(1); this.live = u.bvh.nTris > 0; this.version = (this.version || 0) + 1; this.up = null; this.p.vram.rt = u.bvh.nodes.byteLength + u.bvh.tris.byteLength; this.G.events.emit('rt:scene', { ...S });
  }
  restored() { this.front = null; this.live = false; this.up = null; this.building = null; this.sig = ''; this.uniforms.tRtNode.value = this.uniforms.tRtTri.value = this.nil; for (const t of [this.nil, this.matTex]) t.needsUpdate = true; }

  // ---------------------------------------------------------------- per frame
  /** Still water for rays: the four nearest sheets of G.world.waters. Rivers and falls flow on slopes and stay out (their bed is hit instead). */
  waters() {
    const Y = this.uniforms.uRtWatY.value.set(-1e9, -1e9, -1e9, -1e9), R = this.uniforms.uRtWat.value, c = this.G.camera.position, L = []; const num = (...a) => a.find((x) => Number.isFinite(x));
    for (const w of this.G.world?.waters || []) { if (w.visible === false || w.kind === 'fall' || w.type === 'fall' || w.kind === 'river' || w.type === 'river' || w.path) continue; const P = w.pos || w.center || w.position, x = num(P?.x, P?.[0], w.x), z = num(P?.z, P?.[2], w.z), y = num(w.level, w.y, w.height, P?.y, P?.[1]); let r = null;
      if (Array.isArray(w.rect)) r = w.rect; else if (w.min && w.max) r = [num(w.min.x, w.min[0]), num(w.min.z, w.min[2], w.min[1]), num(w.max.x, w.max[0]), num(w.max.z, w.max[2], w.max[1])]; else if (Array.isArray(w.polygon || w.shape) && (w.polygon || w.shape).length) { const q = w.polygon || w.shape, X = q.map((a) => num(a.x, a[0])), Z = q.map((a) => num(a.z, a.y, a[2], a[1])); r = [Math.min(...X), Math.min(...Z), Math.max(...X), Math.max(...Z)]; } else { const s = w.size, a = num(s?.[0], s?.x, w.w, w.width, w.radius * 1.8, s) / 2, b = num(s?.[2], s?.[1], s?.z, s?.y, w.d, w.depthZ, w.length, w.radius * 1.8, s) / 2; r = [x - a, z - b, x + a, z + b]; }
      if (!Number.isFinite(y) || !r.every(Number.isFinite)) continue; const dx = Math.max(r[0] - c.x, 0, c.x - r[2]), dz = Math.max(r[1] - c.z, 0, c.z - r[3]); L.push({ r, y: y + (w.offsetY || 0), d: dx * dx + dz * dz }); }
    L.sort((a, b) => a.d - b.d); for (let i = 0; i < Math.min(4, L.length); i++) { R[i].set(...L[i].r); Y.setComponent(i, L[i].y); } this.stats.water = Math.min(4, L.length);
  }
  render(ctx) {
    if (this.G.world?.waters?.length || this.stats.water) this.waters();
    this.frame++; this.uploadedFrame = false;
    if (--this.wait <= 0) { this.G.world?.kits?.proxies?.(); const { list, sig } = this.gather(); this.wait = this.G.harness ? 1 : 24; if (sig !== this.sig) { if (this.G.harness || sig === this.want) this.start(list, sig); else { this.want = sig; this.wait = 12; } } }
    this.step(); if (this.up) this.upload(UPLOAD);
    const D = this.dyn, c = this.uniforms.uRtCfg.value; D.update(ctx.cameraPos, this.frame); c.x = this.live ? 1 : 0; c.y = D.n; this.uniforms.uRtSunSteps.value = ctx.q.rt >= 3 ? 64 : 40;
  }

  // ---------------------------------------------------------------- counting: rays are flags in a texture, averaged over a jittered grid on the GPU and read back later
  /** Estimate how many texels of `tex` have channel `ch` > 0.5 (mode 'flag') or the sum of the channel (mode 'sum'). Runs every 8th frame per name. */
  count(name, tex, ch, w, h, mode = 'flag', per = 1) {
    let c = this.counters.get(name); if (!c) this.counters.set(name, (c = { busy: false, last: -99, buf: new Float32Array(16 * 9 * 4) })); if (c.busy || this.frame - c.last < (this.G.harness ? 1 : 8)) return; c.last = this.frame;
    this.cRT ||= new THREE.WebGLRenderTarget(16, 9, { type: THREE.FloatType, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }); this.cMat ||= fsMaterial({ name: 'rt-count', uniforms: { tSrc: { value: null }, uCh: { value: new THREE.Vector4() }, uSum: { value: 0 } }, frag: /* glsl */`uniform highp sampler2D tSrc; uniform vec4 uCh; uniform float uSum;
void main() { ivec2 s = textureSize(tSrc, 0); float n = 0.0, k = mod(uFrame, 64.0); for (int i = 0; i < 32; i++) { vec2 o = fract(vec2(0.754877, 0.569840) * (float(i) + k * 0.31) + 0.5), uv = (floor(gl_FragCoord.xy) + o) / vec2(16.0, 9.0); float v = dot(texelFetch(tSrc, min(ivec2(uv * vec2(s)), s - 1), 0), uCh); n += uSum > 0.5 ? v : step(0.5, v); } fragColor = vec4(n / 32.0); }` });
    const u = this.cMat.uniforms; u.tSrc.value = tex; u.uCh.value.set(ch === 0 ? 1 : 0, ch === 1 ? 1 : 0, ch === 2 ? 1 : 0, ch === 3 ? 1 : 0); u.uSum.value = mode === 'sum' ? 1 : 0; const r = this.p.renderer; this.p.fs(this.cMat, this.cRT); const done = () => { let s = 0; for (let i = 0; i < c.buf.length; i += 4) s += c.buf[i]; this.rays[name] = Math.round(s / 144 * (mode === 'mean' ? 1 : w * h) * per); c.busy = false; };
    if (this.G.harness) { r.readRenderTargetPixels(this.cRT, 0, 0, 16, 9, c.buf); done(); } else { c.busy = true; r.readRenderTargetPixelsAsync(this.cRT, 0, 0, 16, 9, c.buf).then(done).catch(() => { c.busy = false; }); }
  }
  clearCount(name) { delete this.rays[name]; }
  debugState() { const r = this.rays; let total = 0; for (const k in r) if (!k.startsWith('_')) total += r[k]; return { live: this.live, ...this.stats, building: !!this.building, uploading: !!this.up, capsules: this.dyn.n, characters: this.dyn.groups, movers: this.dyn.movers.size, raysPerFrame: total, rays: { ...r }, probes: this.probes ? { rowsFilled: this.probes.rows.filter((r) => r.n > 0).length, of: 64 } : null }; }
  dispose() { this._w?.terminate(); this.front?.set.forEach((t) => t.dispose()); }
}
