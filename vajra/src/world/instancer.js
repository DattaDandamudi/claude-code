// Kit placement: thousands of instances of hundreds of pieces in one multi-draw per material and chapter.
//
//   place(id, opts) -> handle     id 'kit/piece'. opts: pos [x,y,z]|Vector3, rotY | rot [x,y,z] | quat, scale n|[x,y,z], matrix (wins over the rest), chapter, collide=true, rt=true,
//                                 tint 0xrrggbb|Color|[r,g,b], surface 'stone'.., castShadow=true, lamps true|{light opts} (a pool light at every .lamp.NN empty), dynamic=false, tag
//     handle.sockets('lamp'|'fx'|'socket') -> [{name,pos,quat,matrix}] (after commit)   handle.setMatrix(m)  setVisible(b)  remove()   handle.object (dynamic pieces: a normal Object3D you may move)
//   commit(chapter) -> Promise    loads the kits it needs and bakes everything placed since the last commit into batches
//   spawn(id, opts) -> Promise<Object3D>      a free-standing copy (LOD0) with library materials
//   Pieces get coarser levels than their file has where that pays (lodgen.js): up to LEVELS in all.
//   piece(id) -> Promise<{size,center,radius,sockets,triangles}>      collectStatic(center, radius) -> [{geometry, matrix, material, tint}]  full-detail copies for the path tracer
//
// How it draws. All geometry of one material in one chapter lives in a single vertex buffer. Every view (main camera, each shadow cascade, the hero light) gets its own
// compacted draw list from one CPU pass over the placements: frustum, distance and size culling, LOD by projected triangle density with hysteresis, and a short dithered
// cross-fade. Shadow views drop to about a quarter of the triangles and skip anything smaller than a shadow texel. Nothing here allocates per frame.
// The per-draw index texture carries the instance number in its low 20 bits, the cross-fade in the ten above and the frame's place in the dither pattern in the last two, so the vertex format stays that of a plain mesh.
// Where the browser has no WEBGL_multi_draw, equal ranges are put side by side and every run of them goes out as one instanced draw (render/multidraw.js).
import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { moreLods, LEVELS } from './lodgen.js';

/** What a file got wrong, put right once as the piece is read. moved(): the vertices of every level that pick() names, in the piece's own metres, are shifted by `by`. */
const moved = (p, pick, by) => { const M = new THREE.Matrix4(), I = new THREE.Matrix4(), v = new THREE.Vector3(); for (const l of p.lods) for (const q of l.parts) { const g = q.mesh.geometry, A = g.attributes.position, P = new Float32Array(A.count * 3); I.copy(M.multiplyMatrices(p.inv, q.mesh.matrixWorld)).invert(); let n = 0; for (let i = 0; i < A.count; i++) { v.fromBufferAttribute(A, i).applyMatrix4(M); if (pick(v)) { v.add(by); n++; } v.applyMatrix4(I).toArray(P, i * 3); } if (n) { g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.boundingBox = g.boundingSphere = null; } } };
const MEND = {
  /** The low table with the palm-leaf books. Nobody steps on books: the collider was no higher than a stair. And the one still wrapped in its cloth lay on the ground in front; it belongs on top of the others. */
  manuscripts(p) { moved(p, (v) => v.z > 0.3 && v.y < 0.2, new THREE.Vector3(-0.67, 0.418, -0.505)); p.rtBake = p.col.map((o) => bake(o.geometry, _m.multiplyMatrices(p.inv, o.matrixWorld))); /* light still sees a low table */ const S = new THREE.Matrix4().makeScale(1, 1.55 / 0.32, 1); /* higher than she jumps */ for (const o of p.col) { o.matrixWorldAutoUpdate = false; o.matrixWorld.premultiply(p.inv).premultiply(S).premultiply(_m.copy(p.inv).invert()); } },
};
const MAX_VIEWS = 8, FADE_TIME = 0.28, IDBITS = 20, IDMASK = (1 << IDBITS) - 1;
const _m = new THREE.Matrix4(), _m2 = new THREE.Matrix4(), _v = new THREE.Vector3(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _e = new THREE.Euler(), _c = new THREE.Color(), _n3 = new THREE.Matrix3(); let _at = new Uint32Array(256), _was = new Uint32Array(1024), _wasR = new Uint16Array(1024);

/** Sizes from the contract (W, H, D). Stand-ins of this size appear until a kit file exists, so chapters can be laid out and walked before the art lands. */
const SIZES = {
  kit_temple: { pillar_square: [.9, 4.5, .9], pillar_turned: [.9, 4.5, .9], pillar_yali: [1.4, 4.5, 1.8], bracket: [2, .6, 2], beam_3: [3, .6, .7], beam_6: [6, .6, .7], ceiling_lotus: [6, .8, 6], roof_slab_6: [6, .6, 6], plinth_3: [3, 1.5, 1.2], plinth_corner: [1.2, 1.5, 1.2],
    wall_3: [3, 4.5, .8], wall_niche_3: [3, 4.5, .8], wall_jali_3: [3, 4.5, .8], door_3: [3, 4.5, .8], door_grand: [6, 7, 1.6], cornice_3: [3, .8, 1.2], parapet_3: [3, 1.4, 1], stair_3: [3, 1.5, 2.7], stair_grand_9: [9, 1.5, 2.7], floor_3a: [3, .3, 3], floor_3b: [3, .3, 3], floor_3c: [3, .3, 3],
    torana: [6, 7, 1.2], gopuram: [20, 32, 12], shikhara_main: [18, 44, 18], shikhara_small: [5, 13, 5], deepa_stambha: [2.4, 9, 2.4], dhvaja_stambha: [1, 12, 1], forge_hearth: [7, 5, 5], bellows: [2, 2.4, 3], anvil: [1.2, .8, .8], bell_large: [1.2, 1.5, 1.2], bell_small: [.4, .5, .4], lamp_hanging: [.4, 1, .4], diya: [.09, .04, .09],
    rubble_a: [3, 1, 3], rubble_b: [2, .8, 2], rubble_c: [1.4, .5, 1.4], broken_pillar_a: [.9, 2.4, .9], broken_pillar_b: [3.2, .9, .9] },
  kit_baori: { tier_flight: [10, 4, 2.5], tier_corner: [2.5, 4, 2.5], tier_plain: [5, 4, 2.5], pavilion: [24, 24, 7], chhatri: [4, 5, 4], rim_wall_5: [5, 1.1, .6], lamp_pillar: [1, 3.4, 1], pool_edge_5: [5, .5, .8], pool_spout: [1, 1, 1], ring_segment: [12, .8, 18], river_mouth: [8, 10, 9], stair_wind_5: [5, 3, 5.4], bell_post: [.6, 3.2, .6], cairn: [1, 1.4, 1], broken_ring_a: [6, 1, 6], broken_ring_b: [5, 1, 5] },
  kit_ashram: { hut_a: [6, 5, 6], hut_b: [5, 4, 7], yajna_kunda: [3, .9, 3], dadhichi_seat: [3, 1.2, 2], lean_to: [4, 2.6, 3], fence_3: [3, 1.1, .2], gate_bamboo: [3, 3, .4], well: [2.2, 1, 2.2], pots_a: [1.2, .7, 1.2], pots_b: [1, .6, 1], baskets: [1, .6, 1], cot: [1, .5, 2], firewood: [1.4, .8, 1], manuscripts: [.6, .2, .4], water_trough_dry: [2, .5, .7], bone_stand: [.8, 1.2, .5],
    bell_tree_frame: [3, 3.4, 1], boat_wreck: [3, 2, 11], banyan: [34, 22, 34], banyan_root_a: [3, 1, 3], banyan_root_b: [3, 1, 3], deer_bones: [1.4, .4, .7], cart: [2, 1.6, 3.4] },
  kit_statues: { elephant_guard: [1.8, 2.4, 3], lion_yali: [1.4, 2.6, 2], makara_head: [1.6, 1.4, 2], kirtimukha_panel: [3, 3, .6], dvarapala_relief: [2, 4, .8], rishi_seated_embers: [1.1, 1.3, 1], serpent_relief: [6, 4, .5], lotus_pedestal: [1.6, .8, 1.6], indra_relief: [4, 5, .7], tvashtr_face: [14, 10, 5] },
  nature: { boulder_a: [3, 2.2, 3], boulder_b: [2, 1.4, 2], boulder_c: [4, 3, 3], rocks_small_a: [1.2, .3, 1.2], rocks_small_b: [1.2, .3, 1.2], cliff_a: [12, 9, 6], cliff_b: [10, 7, 6], cliff_c: [8, 12, 6], scree_a: [5, .6, 5], dead_tree_a: [5, 6, 5], dead_tree_b: [4, 5, 4], dead_branch_a: [2, .4, 1], shrub_dry_a: [1.2, .8, 1.2], shrub_dry_b: [.9, .6, .9],
    grass_dry_a: [.6, .5, .6], grass_dry_b: [.6, .4, .6], grass_green_a: [.6, .5, .6], fern_a: [.8, .5, .8], sapling_a: [.8, 1.8, .8], flower_a: [.3, .4, .3], roots_a: [2, .6, 2], stump_a: [1, .7, 1] },
};
const KIT_MAT = { kit_temple: 'sandstone_red', kit_baori: 'sandstone_buff', kit_ashram: 'plaster_lime', kit_statues: 'granite_dark', nature: 'gneiss_cliff' };
const PIECE_MAT = [[/tree|branch|root|stump|cart|cot|boat|gate|fence|firewood|frame|stand/, 'wood_old'], [/hut|lean_to|basket/, 'thatch'], [/banyan/, 'bark_banyan'], [/bell|lamp|dhvaja|diya|deepa/, 'bronze_aged'], [/pots/, 'terracotta'], [/shrub|grass|fern|sapling|flower/, 'dry_grass_ground'], [/forge|anvil|tvashtr|gopuram/, 'granite_dark'], [/ring|river_mouth|stair_wind|cairn/, 'gneiss_cliff']];
/** Average linear albedo by material, for ray tracing proxies. */
export const ALBEDO = { sandstone_buff: [.45, .33, .21], sandstone_red: [.36, .16, .09], sandstone_blocks: [.42, .28, .18], granite_dark: [.09, .09, .095], schist_carved: [.10, .115, .11], gneiss_cliff: [.27, .25, .235], rock_scree: [.27, .235, .20], trim_sandstone: [.43, .30, .19], trim_red: [.35, .16, .09], trim_granite: [.09, .09, .095], trim_bronze: [.42, .27, .13],
  dust_ground: [.42, .30, .19], cracked_mud: [.38, .29, .21], river_pebbles: [.30, .27, .24], dry_grass_ground: [.36, .29, .15], moss_ground: [.09, .15, .04], mud_wet: [.10, .075, .05], snow: [.86, .88, .92], wood_old: [.16, .105, .065], bark_banyan: [.17, .135, .10], thatch: [.33, .25, .13], bone: [.62, .55, .43], plaster_lime: [.60, .55, .46], terracotta: [.38, .17, .085],
  cloth_cotton: [.55, .30, .10], cloth_silk: [.20, .12, .30], leather: [.13, .07, .035], bronze_aged: [.42, .27, .13], brass: [.62, .45, .20], gold: [.92, .67, .28], copper: [.70, .38, .25], iron: [.20, .19, .18] };
const SURFACE = [[/wood|bark|thatch/, 'wood'], [/bronze|brass|gold|copper|iron/, 'metal'], [/dust|cracked|plaster|terracotta/, 'dust'], [/mud/, 'mud'], [/grass|moss/, 'grass'], [/pebbles|scree/, 'gravel'], [/snow/, 'snow'], [/bone/, 'bone'], [/cloth|leather/, 'cloth']];
export const surfaceOf = (mat) => { for (const [r, s] of SURFACE) if (r.test(mat)) return s; return 'stone'; };
const matName = (m) => (m?.userData?.name || m?.name || '').replace(/^M_/, '').replace(/\.\d+$/, '') || 'sandstone_buff';
const vec = (p, out) => (p === undefined ? out.set(0, 0, 0) : p.isVector3 ? out.copy(p) : Array.isArray(p) ? out.set(p[0], p[1], p[2]) : out.set(p.x, p.y, p.z));

/** One vertex layout for everything: position f32x3, normal i16x4n, uv f32x2, color u8x4n. Quantised and node-transformed sources are baked here. */
function bake(geo, matrix) {
  if (!geo.index) { geo = mergeVertices(geo.clone(), 1e-5); }
  const P = geo.attributes.position, N = geo.attributes.normal, T = geo.attributes.uv, C = geo.attributes.color, n = P.count, pos = new Float32Array(n * 3), nor = new Int16Array(n * 4), uv = new Float32Array(n * 2), col = new Uint8Array(n * 4).fill(255);
  _n3.getNormalMatrix(matrix); if (!C) for (let i = 0; i < n; i++) { col[i * 4 + 1] = 0; col[i * 4 + 2] = 0; }
  for (let i = 0; i < n; i++) {
    _v.fromBufferAttribute(P, i).applyMatrix4(matrix); pos[i * 3] = _v.x; pos[i * 3 + 1] = _v.y; pos[i * 3 + 2] = _v.z;
    if (N) { _v.fromBufferAttribute(N, i).applyMatrix3(_n3).normalize(); nor[i * 4] = _v.x * 32767; nor[i * 4 + 1] = _v.y * 32767; nor[i * 4 + 2] = _v.z * 32767; } else nor[i * 4 + 1] = 32767;
    if (T) { uv[i * 2] = T.getX(i); uv[i * 2 + 1] = T.getY(i); }
    if (C) { col[i * 4] = C.getX(i) * 255; col[i * 4 + 1] = C.getY(i) * 255; col[i * 4 + 2] = C.getZ(i) * 255; col[i * 4 + 3] = C.itemSize > 3 ? C.getW(i) * 255 : 255; }
  }
  const src = geo.index.array, idx = new Uint32Array(src.length); idx.set(src); if (matrix.determinant() < 0) for (let i = 0; i < idx.length; i += 3) { const t = idx[i]; idx[i] = idx[i + 1]; idx[i + 1] = t; }
  return { pos, nor, uv, col, idx, n };
}
export function toGeometry(b) {
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(b.pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(b.nor, 4, true)); g.setAttribute('uv', new THREE.BufferAttribute(b.uv, 2)); g.setAttribute('color', new THREE.BufferAttribute(b.col, 4, true)); g.setIndex(new THREE.BufferAttribute(b.idx, 1)); return g;
}

/** All draws of one material in one chapter. Looks like a BatchedMesh to the renderer, but the draw lists are ours. */
class KitBatch extends THREE.Mesh {
  constructor(owner, chapter, material, maxInstances, maxDraws, geometry, ranges) {
    super(geometry, material); this.isBatchedMesh = true; this.owner = owner; this.chapter = chapter; this.name = `kit:${chapter}:${matName(material)}`;
    this.frustumCulled = false; this.castShadow = true; this.receiveShadow = true; this.matrixAutoUpdate = false; this.ranges = ranges; /* [start, count] of every piece and level in here */ this.maxDraws = maxDraws; this.userData.surface = matName(material);
    let s = Math.max(4, Math.ceil(Math.sqrt(maxInstances * 4) / 4) * 4); this._matricesTexture = new THREE.DataTexture(new Float32Array(s * s * 4), s, s, THREE.RGBAFormat, THREE.FloatType); this._matricesTexture.needsUpdate = true;
    s = Math.max(2, Math.ceil(Math.sqrt(maxInstances))); const c = new Float32Array(s * s * 4).fill(1); this._tints = c; this._colorsTexture = this.colorTexture = new THREE.DataTexture(c, s, s, THREE.RGBAFormat, THREE.FloatType); this._colorsTexture.needsUpdate = true; // every batch has one, white where nobody asked for a tint: a depth material shared by batches with and without it was set up anew at every change, 45 times a frame
    this.views = Array.from({ length: MAX_VIEWS }, () => null); this._multiDrawInstances = null; this._multiDrawStarts = new Int32Array(1); this._multiDrawCounts = new Int32Array(1); this._multiDrawCount = 0; this._indirectTexture = this._view(0).tex; this.count = 0;
  }
  _view(k) {
    if (this.views[k]) return this.views[k]; const s = Math.max(2, Math.ceil(Math.sqrt(this.maxDraws))), ids = new Uint32Array(s * s), tex = new THREE.DataTexture(ids, s, s, THREE.RedIntegerFormat, THREE.UnsignedIntType); tex.needsUpdate = true;
    return (this.views[k] = { starts: new Int32Array(this.maxDraws), counts: new Int32Array(this.maxDraws), ids, tex, rid: this.owner.runs ? new Uint16Array(this.maxDraws) : null, n: 0, tris: 0 });
  }
  /** Draws of the same range side by side, for browsers that have to send them as instances. A counting sort that allocates nothing once its tables are large enough. */
  group(v) {
    const n = v.n, R = this.ranges, m = R.length >> 1, id = v.rid, ps = this.bytesPer; if (n < 2) return; if (_at.length < m) _at = new Uint32Array(m * 2); if (_was.length < n) _was = new Uint32Array(n * 2); if (_wasR.length < n) _wasR = new Uint16Array(n * 2); _at.fill(0, 0, m);
    for (let i = 0; i < n; i++) { _at[id[i]]++; _was[i] = v.ids[i]; _wasR[i] = id[i]; } for (let r = 0, a = 0; r < m; r++) { const c = _at[r]; _at[r] = a; a += c; }
    for (let i = 0; i < n; i++) { const r = _wasR[i], k = _at[r]++; v.ids[k] = _was[i]; id[k] = r; v.starts[k] = R[r * 2] * ps; v.counts[k] = R[r * 2 + 1]; }
  }
  setMatrix(i, m) { m.toArray(this._matricesTexture.image.data, i * 16); this._matricesTexture.needsUpdate = true; }
  setTint(i, c) {
    this._tints[i * 4] = c.r; this._tints[i * 4 + 1] = c.g; this._tints[i * 4 + 2] = c.b; this._colorsTexture.needsUpdate = true;
  }
  onBeforeRender(renderer, scene, camera) { if (this.material.onBeforeCompile !== this.material.__kitFade) wrapFade(this.material); const v = this._view(this.owner.viewFor(camera)); this._multiDrawStarts = v.starts; this._multiDrawCounts = v.counts; this._multiDrawCount = v.n; this._indirectTexture = v.tex; }
  onBeforeShadow(renderer, object, camera, shadowCamera) { this.onBeforeRender(renderer, null, shadowCamera); }
  raycast() {}
  dispose() { this.geometry.dispose(); this._matricesTexture.dispose(); this._colorsTexture?.dispose(); for (const v of this.views) v?.tex.dispose(); }
}

export default class Instancer {
  constructor(G, world) {
    this.G = G; this.world = world; this.group = new THREE.Group(); this.group.name = 'kits'; this.kits = new Map(); this.pending = []; this.chapters = new Map(); this.nextId = 1; this.serial = 0;
    this.views = Array.from({ length: MAX_VIEWS }, () => ({ m: new Float64Array(16).fill(NaN) /* as precise as the camera's own numbers, or no camera would ever be recognised */, frame: -1, planes: new Float32Array(24), cam: null })); this.nViews = 0; this.frame = -1; this.eye = new THREE.Vector3(1e9, 0, 0); this.fades = 0;
    this.lodBias = 1; this.pxPerTri = 5; this.minPx = 1.6; this.stats = { draws: 0, tris: 0, visible: 0, views: 0 }; this._mats = new Map(); this.rtGroup = new THREE.Group(); this.rtGroup.name = 'rt-proxies'; this.placeholders = new Set();
  }

  // ---- kits --------------------------------------------------------------------------------------------------------------------------------------------
  async kit(id) {
    let k = this.kits.get(id); if (!k) { k = this._loadKit(id); this.kits.set(id, k); } return k;
  }
  async _loadKit(id) {
    let gltf = null; const A = this.G.assets;
    try { if (A?.model && (A.has?.(id) ?? true)) { gltf = await A.model(id); if (gltf?.placeholder) gltf = null; } gltf ||= await this._fallbackLoad(id); // not in the manifest yet: ask the server
    } catch (e) { console.warn(`[instancer] kit ${id} not available, using stand-ins: ${e?.message || e}`); }
    const root = gltf?.scene || gltf, pieces = new Map(); if (root?.isObject3D) this._indexKit(root, pieces); return { id: id.replace(/__.*/, ''), pieces, missing: !pieces.size }; // kit_temple__b is a part of kit_temple
  }
  async _fallbackLoad(id) {
    const [{ GLTFLoader }, { MeshoptDecoder }] = await Promise.all([import('three/addons/loaders/GLTFLoader.js'), import('three/addons/libs/meshopt_decoder.module.js')]);
    const r = await fetch(`assets/models/${id}.glb`); if (!r.ok) throw new Error(`HTTP ${r.status}`); const l = new GLTFLoader(); l.setMeshoptDecoder(MeshoptDecoder); const k = typeof this.G.mat?.loader === 'function' ? await this.G.mat.loader() : null; if (k) l.setKTX2Loader(k); return l.parseAsync(await (await import('../core/assets.js')).unzip(await r.arrayBuffer()), 'assets/models/');
  }
  _indexKit(root, pieces) {
    root.updateMatrixWorld(true); const get = (n) => { let p = pieces.get(n); if (!p) pieces.set(n, (p = { name: n, lods: [], col: [], sockets: [], inv: null })); return p; };
    const nodes = []; root.traverse((o) => nodes.push(o));
    for (const o of nodes) { const m = /^(.+?)_LOD(\d)$/.exec(o.userData?.name || o.name) || /^(.+?)_LOD(\d)$/.exec(o.name); if (m) { const p = get(m[1]); if (!p.root) p.root = o.parent && o.parent !== root && (o.parent.name === m[1] || o.parent.userData?.name === m[1]) ? o.parent : null; (p.lodNodes ||= [])[+m[2]] = o; } }
    for (const o of nodes) {
      const name = o.userData?.name || o.name; const c = /^(.+?)_COL(?:_\d+)?$/.exec(name); if (c) { get(c[1]).colNode = o; continue; }
      const e = /^(.+?)[._]?(lamp|fx|socket)[._]?(\d+)(?:[._]\w+)?$/.exec(name); if (e && !o.isMesh) { const p = pieces.get(e[1].replace(/[._]$/, '')); if (p) p.sockets.push({ kind: e[2], name, node: o }); }
    }
    for (const [name, p] of pieces) {
      if (!p.lodNodes) { if (!p.colNode) pieces.delete(name); continue; }
      const inv = new THREE.Matrix4(); const r = p.root || p.lodNodes.find(Boolean); inv.copy(r.matrixWorld).invert(); if (!p.root) inv.identity(); p.inv = inv;
      p.lodNodes.forEach((n, i) => { const parts = []; n?.traverse((o) => { if (o.isMesh) parts.push({ mesh: o, material: o.material }); }); if (parts.length) p.lods[p.lods.length] = { parts, tris: parts.reduce((s, q) => s + (q.mesh.geometry.index ? q.mesh.geometry.index.count : q.mesh.geometry.attributes.position.count) / 3, 0), level: i }; });
      p.colNode?.traverse((o) => { if (o.isMesh) p.col.push(o); }); try { MEND[name]?.(p); } catch (e) { console.warn('[instancer] mend', name, e.message); }
      for (const s of p.sockets) { s.matrix = new THREE.Matrix4().multiplyMatrices(inv, s.node.matrixWorld); delete s.node; }
      const box = new THREE.Box3(), b = new THREE.Box3(); for (const q of p.lods[0].parts) { q.mesh.geometry.computeBoundingBox(); b.copy(q.mesh.geometry.boundingBox).applyMatrix4(_m.multiplyMatrices(inv, q.mesh.matrixWorld)); box.union(b); } this._bounds(p, box);
    }
  }
  _bounds(p, box) { p.box = box; p.center = box.getCenter(new THREE.Vector3()); p.size = box.getSize(new THREE.Vector3()); p.radius = p.size.length() / 2; }
  _standIn(kit, name) {
    const S = SIZES[kit.id]?.[name] || [1, 1, 1], [w, h, d] = S, mn = (PIECE_MAT.find(([r]) => r.test(name)) || [0, KIT_MAT[kit.id] || 'sandstone_buff'])[1], mat = this._material(mn); let g;
    if (/pillar|stambha|tree|stump|dhvaja|cairn|well|pots|post/.test(name)) g = new THREE.CylinderGeometry(Math.min(w, d) * .42, Math.min(w, d) * .5, h, 10, 1); else if (/boulder|rock|shrub|scree|grass|fern|flower|rubble|bones/.test(name)) g = new THREE.IcosahedronGeometry(.5, 1).scale(w, h, d); else g = new THREE.BoxGeometry(w, h, d);
    if (/^(door|torana|gopuram|gate)/.test(name)) { // leave the opening open so the route can be walked
      const o = name === 'gopuram' ? [4, 6] : name === 'door_3' ? [1.6, 2.7] : [w * .5, h * .7], side = (w - o[0]) / 2, parts = [new THREE.BoxGeometry(side, h, d).translate(-(o[0] + side) / 2, 0, 0), new THREE.BoxGeometry(side, h, d).translate((o[0] + side) / 2, 0, 0), new THREE.BoxGeometry(o[0], h - o[1], d).translate(0, o[1] / 2, 0)];
      g = new THREE.BufferGeometry(); const pos = [], nor = [], uv = [], idx = []; let base = 0; for (const q of parts) { pos.push(...q.attributes.position.array); nor.push(...q.attributes.normal.array); uv.push(...q.attributes.uv.array); for (const i of q.index.array) idx.push(i + base); base += q.attributes.position.count; }
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
    }
    if (/^(tier_flight|stair)/.test(name)) { g = new THREE.BufferGeometry(); const W = w / 2, D = d / 2; g.setAttribute('position', new THREE.Float32BufferAttribute([-W, 0, D, W, 0, D, -W, h, -D, W, h, -D, -W, 0, -D, W, 0, -D].map((v, i) => (i % 3 === 1 ? v - h / 2 : v)), 3)); g.setIndex([0, 1, 3, 0, 3, 2, 0, 2, 4, 1, 5, 3, 4, 2, 3, 4, 3, 5]); g = g.toNonIndexed(); g.computeVertexNormals(); }
    g.translate(0, h / 2, 0); const mesh = new THREE.Mesh(g, mat); mesh.updateMatrixWorld(true); const p = { name, standIn: true, inv: new THREE.Matrix4(), lods: [{ parts: [{ mesh, material: mat }], tris: 20, level: 0 }], col: [mesh], sockets: [] };
    if (/deepa|lamp|diya|chhatri/.test(name)) for (let i = 0; i < (name === 'deepa_stambha' ? 12 : 1); i++) p.sockets.push({ kind: 'lamp', name: `${name}.lamp.${i}`, matrix: new THREE.Matrix4().setPosition(name === 'deepa_stambha' ? Math.cos(i * 2.1) * w * .5 : 0, name === 'deepa_stambha' ? 1 + i * h / 14 : h + .04, name === 'deepa_stambha' ? Math.sin(i * 2.1) * w * .5 : 0) });
    this._bounds(p, new THREE.Box3(new THREE.Vector3(-w / 2, 0, -d / 2), new THREE.Vector3(w / 2, h, d / 2))); this.placeholders.add(`${kit.id}/${name}`); kit.pieces.set(name, p); return p;
  }
  _material(name) { const M = this.G.mat; let m = null; try { if (M?.has?.(name) ?? true) m = M?.get?.(name); } catch { /* library not ready */ } if (!m) { m = this._mats.get(name); if (!m) { const a = ALBEDO[name] || [.4, .35, .3]; m = new THREE.MeshStandardMaterial({ color: new THREE.Color(...a), roughness: .85 }); m.name = name; this._mats.set(name, m); } } return m; }
  async _piece(id) { const i = id.indexOf('/'), name = id.slice(i + 1), base = id.slice(0, i), kit = await this.kit(this.G.assets?.home?.(base, name) || base); return kit.pieces.get(name) || (kit.missing || (console.warn(`[instancer] no piece ${id}`), true) ? this._standIn(kit, name) : null); }
  async piece(id) { const p = await this._piece(id); return { size: p.size, center: p.center, radius: p.radius, sockets: p.sockets, triangles: p.lods.map((l) => l.tris), standIn: !!p.standIn }; }

  // ---- placement ---------------------------------------------------------------------------------------------------------------------------------------
  place(id, o = {}) {
    const m = new THREE.Matrix4(); if (o.matrix) m.copy(o.matrix); else {
      vec(o.pos, _v); if (o.quat) Array.isArray(o.quat) ? _q.fromArray(o.quat) : _q.copy(o.quat); else if (o.rot) _q.setFromEuler(_e.set(o.rot[0] ?? o.rot.x, o.rot[1] ?? o.rot.y, o.rot[2] ?? o.rot.z, 'YXZ')); else _q.setFromAxisAngle(_s.set(0, 1, 0), o.rotY || 0);
      const s = o.scale ?? 1; if (typeof s === 'number') _s.setScalar(s); else vec(s, _s); m.compose(_v, _q, _s); }
    const L = this.G.layout, h = { id, matrix: m, chapter: o.chapter ?? this.world?.building ?? L?.chapterAt(m.elements[14]) ?? 1, opts: o, uid: this.nextId++, visible: true, slot: -1, piece: null, object: null, colliders: [], lights: [], removed: false,
      sockets: (kind) => (h.piece ? h.piece.sockets.filter((s) => !kind || s.kind === kind).map((s) => { const w = new THREE.Matrix4().multiplyMatrices(h.matrix, s.matrix), q = new THREE.Quaternion(), p = new THREE.Vector3(); w.decompose(p, q, _s); return { name: s.name, kind: s.kind, pos: p, quat: q, matrix: w }; }) : []),
      setMatrix: (n) => { h.matrix.copy(n); this._applyMatrix(h); }, setVisible: (b) => { h.visible = b; const C = this.chapters.get(h.chapter); if (h.object) h.object.visible = !!b; else if (C && h.slot >= 0) C.vis[h.slot] = b === 'shadow' ? 2 : b ? 1 : 0; } /* 'shadow': out of sight, still keeps the light out */, remove: () => this._remove(h) };
    this.pending.push(h); return h;
  }
  _remove(h) { if (h.removed) return; h.removed = true; h.setVisible(false); h.object?.removeFromParent(); for (const c of h.colliders) (c?.remove ? c.remove() : this.G.physics?.removeStatic?.(c)); for (const l of h.lights) l.remove?.(); h.colliders.length = 0; }
  _applyMatrix(h) {
    if (h.object) { h.object.matrix.copy(h.matrix); h.object.matrix.decompose(h.object.position, h.object.quaternion, h.object.scale); h.object.updateMatrixWorld(true); return; }
    const C = this.chapters.get(h.chapter); if (!C || h.slot < 0) return; this._bound(C, h.slot, h); for (let k = C.refStart[h.slot]; k < C.refStart[h.slot] + C.refCount[h.slot]; k++) C.batches[C.refBatch[k]].setMatrix(C.refInst[k], h.matrix);
  }
  _bound(C, i, h) { const p = h.piece; _v.copy(p.center).applyMatrix4(h.matrix); const s = h.matrix.getMaxScaleOnAxis(); C.x[i] = _v.x; C.y[i] = _v.y; C.z[i] = _v.z; C.r[i] = p.radius * s; for (let l = 0; l < LEVELS; l++) C.sw[i * LEVELS + l] = p.lods[l] ? p.radius * s * (h.opts.detail || 1) / Math.sqrt(Math.max(12, p.lods[l].tris)) : 0; }

  async spawn(id, o = {}) {
    const p = await this._piece(id), g = new THREE.Group(); g.name = id; for (const q of ((o.lod && p.lods.filter((l) => !l.made)[o.lod]) || p.lods[0]).parts) { /* lod: a coarser one of the file's own levels */ const m = new THREE.Mesh(q.mesh.geometry, q.material); m.matrixAutoUpdate = false; m.matrix.multiplyMatrices(p.inv, q.mesh.matrixWorld); m.castShadow = m.receiveShadow = true; g.add(m); }
    if (o.pos) vec(o.pos, g.position); if (o.rotY) g.rotation.y = o.rotY; if (o.scale) typeof o.scale === 'number' ? g.scale.setScalar(o.scale) : vec(o.scale, g.scale); g.userData.sockets = p.sockets; g.userData.size = p.size; return g;
  }

  // ---- baking ------------------------------------------------------------------------------------------------------------------------------------------
  async commit(chapter) {
    const list = this.pending.filter((h) => h.chapter === chapter && !h.removed); this.pending = this.pending.filter((h) => h.chapter !== chapter); if (!list.length) return this.chapters.get(chapter) || null;
    const names = [...new Set(list.map((h) => h.id))], pieces = new Map(await Promise.all(names.map(async (n) => [n, await this._piece(n)]))); for (const h of list) h.piece = pieces.get(h.id); try { await moreLods(pieces.values(), (q, p) => (q.baked ||= bake(q.mesh.geometry, _m.multiplyMatrices(p.inv, q.mesh.matrixWorld)))); } catch (e) { console.warn('[instancer] far levels', e.message); }
    const stat = list.filter((h) => !h.opts.dynamic); for (const h of list) if (h.opts.dynamic) { h.object = await this.spawn(h.id); this._applyMatrix(h); if (this.world?.add) this.world.add(h.object, chapter); else this.group.add(h.object); /* not put up when the chapter was left while it loaded */ if (!h.visible) h.object.visible = false; }
    const old = this.chapters.get(chapter), C = this._bake(chapter, old ? old.list.filter((h) => !h.removed).concat(stat) : stat); if (old) this._free(old); this.chapters.set(chapter, C); this._collide(list, chapter); if (this.G.render?.q?.rt !== 0) this._proxies(C, chapter); // without ray tracing nobody looks at them, and they are fifty to eighty megabytes: proxies() below makes them when it is turned on
    for (const h of list) if (h.opts.lamps) for (const s of h.sockets('lamp')) { const l = this.world?.light?.({ type: 'diya', chapter, ...(typeof h.opts.lamps === 'object' ? h.opts.lamps : {}), pos: s.pos }); if (l) h.lights.push(l); }
    this.frame = -1; return C;
  }
  /** The level a piece starts at. The finest is more than half of a chapter's vertices, here and again on the card; the low preset does without it where the next is close behind. */
  _first(p) { const L = p.lods; return this.lean && L.length > 1 && L[0].tris > 200 && L[1].tris > L[0].tris * 0.3 ? 1 : 0; }
  get wantsLean() { return (this.G.render?.q?.lodBias ?? 1) < 0.6; }
  /** Once a frame, outside drawing: whoever turns the quality up or down in the middle of a journey gets the chapters built for it. */
  refit() {
    if (this.lean === this.wantsLean || this.world?.building) return; this.lean = this.wantsLean;
    for (const [ch, old] of [...this.chapters]) { if (!old.list.some((h) => h.piece.lods.length > 1)) continue; const C = this._bake(ch, old.list.filter((h) => !h.removed)); C.group.visible = old.group.visible; C.unseen = old.unseen; C.rt = old.rt; old.rt = null; this._free(old); this.chapters.set(ch, C); }
    this.frame = -1;
  }
  _bake(chapter, list) {
    this.lean ??= this.wantsLean; const n = list.length, C = { chapter, list, n, x: new Float32Array(n), y: new Float32Array(n), z: new Float32Array(n), r: new Float32Array(n), sw: new Float32Array(n * LEVELS), lods: new Uint8Array(n), first: new Uint8Array(n), lod: new Uint8Array(n).fill(255), prev: new Uint8Array(n), fade: new Float32Array(n).fill(1), seen: new Int32Array(n).fill(-9), vis: new Uint8Array(n).fill(1), cast: new Uint8Array(n),
      refStart: new Uint32Array(n), refCount: new Uint32Array(n), refBatch: null, refInst: null, refRange: null, refRid: null, batches: [], group: new THREE.Group(), rt: null };
    const mats = new Map(), geos = new Map(); // material -> {verts, tris, ranges, instances}
    for (const h of list) for (let l = this._first(h.piece); l < Math.min(LEVELS, h.piece.lods.length); l++) for (const q of h.piece.lods[l].parts) {
      const M = this._batchMaterial(q.material); let b = mats.get(M); if (!b) mats.set(M, (b = { M, src: [], nv: 0, ni: 0, inst: 0, map: new Map() })); let e = b.map.get(q);
      if (!e) { let g = geos.get(q); if (!g) geos.set(q, (g = q.baked ||= bake(q.mesh.geometry, _m.multiplyMatrices(h.piece.inv, q.mesh.matrixWorld)))); e = { start: b.ni, count: g.idx.length, g, base: b.nv, k: b.src.length }; b.map.set(q, e); b.src.push(e); b.nv += g.n; b.ni += g.idx.length; }
    }
    const refB = [], refI = [], refR = [], refK = [], runs = (this.runs = !!this.G.render?.runs); let bi = 0; for (const b of mats.values()) b.index = bi++;
    list.forEach((h, i) => { // one instance number per batch a placement touches, with a range for each LOD
      h.slot = i; C.lods[i] = Math.min(LEVELS, h.piece.lods.length); C.first[i] = this._first(h.piece); C.vis[i] = h.visible === 'shadow' ? 2 : h.visible ? 1 : 0; C.cast[i] = h.opts.castShadow === false || h.piece.radius * h.matrix.getMaxScaleOnAxis() < .12 ? 0 : 1; this._bound(C, i, h); C.refStart[i] = refB.length; const mine = new Map();
      for (let l = C.first[i]; l < C.lods[i]; l++) for (const q of h.piece.lods[l].parts) { const b = mats.get(this._batchMaterial(q.material)), e = b.map.get(q); let k = mine.get(b); if (!k) { k = []; mine.set(b, k); } let slot = k.find((s) => !s.r[l]); if (!slot) { slot = { r: [], id: b.inst++ }; k.push(slot); } slot.r[l] = e; }
      for (const [b, slots] of mine) for (const s of slots) { refB.push(b.index); refI.push(s.id); for (let l = 0; l < LEVELS; l++) { refR.push(s.r[l] ? s.r[l].start : 0, s.r[l] ? s.r[l].count : 0); if (runs) refK.push(s.r[l] ? s.r[l].k : 0); } }
      C.refCount[i] = refB.length - C.refStart[i];
    });
    C.refBatch = Uint16Array.from(refB); C.refInst = Uint32Array.from(refI); C.refRange = Uint32Array.from(refR); C.refRid = runs ? Uint16Array.from(refK) : null;
    for (const b of mats.values()) {
      const pos = new Float32Array(b.nv * 3), nor = new Int16Array(b.nv * 4), uv = new Float32Array(b.nv * 2), col = new Uint8Array(b.nv * 4), idx = b.nv > 65535 ? new Uint32Array(b.ni) : new Uint16Array(b.ni);
      for (const e of b.src) { pos.set(e.g.pos, e.base * 3); nor.set(e.g.nor, e.base * 4); uv.set(e.g.uv, e.base * 2); col.set(e.g.col, e.base * 4); const s = e.g.idx, o = e.start; for (let i = 0; i < s.length; i++) idx[o + i] = s[i] + e.base; }
      const g = toGeometry({ pos, nor, uv, col, idx }); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), Infinity); g.boundingBox = new THREE.Box3(); const B = new KitBatch(this, chapter, b.M, b.inst, b.inst * 2 + 4, g, Uint32Array.from(b.src.flatMap((e) => [e.start, e.count]))); B.bytesPer = idx.BYTES_PER_ELEMENT; C.batches[b.index] = B; C.group.add(B);
    }
    list.forEach((h, i) => { for (let k = C.refStart[i]; k < C.refStart[i] + C.refCount[i]; k++) { const B = C.batches[C.refBatch[k]]; B.setMatrix(C.refInst[k], h.matrix); if (h.opts.tint !== undefined) { const t = h.opts.tint; Array.isArray(t) ? _c.setRGB(t[0], t[1], t[2]) : _c.set(t); B.setTint(C.refInst[k], _c); } } });
    for (const p of new Set(list.map((h) => h.piece))) for (const l of p.lods) for (const q of l.parts) if (!q.made) q.baked = null; // the copy in the batch is enough: on a phone a second one of every piece is a hundred megabytes. Whoever needs it again bakes it again
    C.group.name = `kits:ch${chapter}`; this.group.add(C.group); return C;
  }
  _free(C) { C.group.removeFromParent(); for (const b of C.batches) b.dispose(); C.rt?.removeFromParent(); C.rt?.children.forEach((m) => m.geometry.dispose()); }
  dropChapter(ch) { this.pending = this.pending.filter((h) => h.chapter !== ch); const C = this.chapters.get(ch); if (C) { this._free(C); this.chapters.delete(ch); } this.G.physics?.removeChapter?.(ch); }

  /** The material as used by a batch: the library's, plus the dithered cross-fade read from the top bits of the draw's index. */
  _batchMaterial(src) {
    let m = this._mats.get(src); if (m) return m; const name = matName(src), M = this.G.mat; m = null; try { if (src.userData?.library || M?.has?.(name)) m = M.get(src.userData?.dress?.as || name, { ...(src.userData?.vj?.triplanar ? { triplanar: true } : {}), ...(src.userData?.dress?.opts || {}), kit: true, use: 'batch' }); /* dress: a chapter's own cut of a stone for one piece */ } catch { /* library not ready: use what came with the kit */ }
    if (!m) { m = src.clone(); m.name = name; m.userData = { ...src.userData }; try { M?.patch?.(m, { ...(src.userData?.vj || {}), kit: true }); } catch (e) { console.warn('[instancer] patch', name, e.message); } } wrapFade(m); this._mats.set(src, m); this._mats.set(m, m); return m;
  }

  _collide(list, chapter) {
    const P = this.G.physics; if (!P?.addStatic) return; let any = false; const cache = new Map();
    for (const h of list) {
      if (h.opts.collide === false || !h.piece.col.length || (h.opts.collide === undefined && /shrub|grass|fern|flower|diya|dead_branch|rocks_small/.test(h.id))) continue;
      let g = cache.get(h.piece); if (!g) cache.set(h.piece, (g = h.piece.col.map((o) => { const b = bake(o.geometry, _m.multiplyMatrices(h.piece.inv, o.matrixWorld)), q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.BufferAttribute(b.pos, 3)); q.setIndex(new THREE.BufferAttribute(b.idx, 1)); return [q, surfaceOf(matName(o.material) === 'sandstone_buff' && !o.material?.name ? this._mainMat(h.piece) : matName(o.material))]; })));
      g.forEach(([geo, surf], k) => { const id = `${h.id}#${h.uid}${k ? '.' + k : ''}`; try { const r = P.addStatic(geo, h.matrix, { surface: h.opts.surface || surf, id, chapter }); h.colliders.push(r && typeof r === 'object' ? r : id); any = true; } catch (e) { console.warn('[instancer] collider', id, e.message); } });
    }
    if (any) return P.build?.();
  }
  _mainMat(p) { let best = '', t = -1; for (const q of p.lods[p.lods.length - 1].parts) { const n = q.mesh.geometry.index ? q.mesh.geometry.index.count : q.mesh.geometry.attributes.position.count; if (n > t) { t = n; best = matName(q.material); } } return best; }

  /** What was baked for a part, baked again if the instancer has let go of it. The path tracer asks for it. */
  source(q, p) { return q.baked || bake(q.mesh.geometry, _m.multiplyMatrices(p.inv, q.mesh.matrixWorld)); }
  /** Asked for by the ray tracer before it looks round: the chapters that were built while it was off. */
  proxies() { for (const [ch, C] of this.chapters) if (!C.rt) { this._proxies(C, ch); C.rt.visible = C.group.visible; } }
  /** Ray tracing sees one merged low-poly mesh per material and chapter, on no layer, so the raster passes skip it. */
  _proxies(C, chapter) {
    C.rt?.removeFromParent(); C.rt = new THREE.Group(); C.rt.name = `rt:ch${chapter}`; const by = new Map();
    for (const h of C.list) { if (h.opts.rt === false || h.removed) continue; const p = h.piece, mn = this._mainMat(p), src = p.col.length ? p.col : p.lods[p.lods.length - 1].parts.map((q) => q.mesh); if (h.opts.rt === undefined && p.radius * h.matrix.getMaxScaleOnAxis() < .35) continue; let e = by.get(mn); if (!e) by.set(mn, (e = { l: [], n: 0, i: 0 })); p.rtBake ||= src.map((o) => bake(o.geometry, _m.multiplyMatrices(p.inv, o.matrixWorld))); for (const b of p.rtBake) { e.l.push([b, h.matrix]); e.n += b.n; e.i += b.idx.length; } }
    for (const [mn, e] of by) {
      const pos = new Float32Array(e.n * 3), idx = new Uint32Array(e.i); let v = 0, k = 0; for (const [b, m] of e.l) { const f = m.determinant() < 0; for (let i = 0; i < b.n; i++) { _v.fromArray(b.pos, i * 3).applyMatrix4(m).toArray(pos, (v + i) * 3); } for (let i = 0; i < b.idx.length; i += 3) { idx[k] = b.idx[i] + v; idx[k + 1] = b.idx[f ? i + 2 : i + 1] + v; idx[k + 2] = b.idx[f ? i + 1 : i + 2] + v; k += 3; } v += b.n; }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setIndex(new THREE.BufferAttribute(idx, 1)); g.computeVertexNormals(); const M = this._material(mn), a = (this.G.mat?.has?.(mn) && this.G.mat.average(mn).color) || ALBEDO[mn] || [.4, .35, .3], r = new THREE.Mesh(g, M); r.name = `rt:ch${chapter}:${mn}`; r.layers.disableAll(); r.frustumCulled = true; r.matrixAutoUpdate = false; r.castShadow = false;
      r.userData.rt = true; r.userData.rtColor = new THREE.Color(...a); r.userData.rtMetal = /bronze|brass|gold|copper|iron/.test(mn) ? 1 : 0; r.userData.rtRough = M?.roughness ?? .8; r.userData.chapter = chapter; C.rt.add(r);
    }
    this.rtGroup.add(C.rt);
  }
  collectStatic(center, radius) {
    const out = [], c = vec(center, new THREE.Vector3()); for (const C of this.chapters.values()) for (let i = 0; i < C.n; i++) { const h = C.list[i]; if (h.removed || !h.visible || Math.hypot(C.x[i] - c.x, C.y[i] - c.y, C.z[i] - c.z) > radius + C.r[i]) continue; for (const q of h.piece.lods[0].parts) out.push({ geometry: (q.geo ||= toGeometry(q.baked || bake(q.mesh.geometry, _m.multiplyMatrices(h.piece.inv, q.mesh.matrixWorld)))), matrix: h.matrix, material: q.material, materialName: matName(q.material), tint: h.opts.tint }); } return out;
  }
  setChapterVisible(ch, on) { const C = this.chapters.get(ch); if (C) { C.group.visible = on; if (C.rt) C.rt.visible = on; } }

  // ---- per frame ---------------------------------------------------------------------------------------------------------------------------------------
  /** Which draw list belongs to this camera this frame. Builds it the first time the camera (or a cascade's matrix) is seen. */
  viewFor(camera) {
    const f = this.G.time.frame; if (f !== this.frame) { this.frame = f; this.nViews = 0; this.stats.draws = this.stats.tris = this.stats.visible = 0; }
    _m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); const e = _m.elements;
    for (let k = 0; k < this.nViews; k++) { const a = this.views[k].m; let same = true; for (let i = 0; i < 16; i++) if (Math.abs(a[i] - e[i]) > 1e-7) { same = false; break; } if (same) return k; }
    const k = this.nViews < MAX_VIEWS ? this.nViews++ : MAX_VIEWS - 1, V = this.views[k]; V.m.set(e); V.cam = camera; this._build(k, V, camera); this.stats.views = this.nViews; return k;
  }
  _build(k, V, camera) {
    const main = camera === this.G.camera || camera.userData.isMain, ortho = !!camera.isOrthographicCamera, P = V.planes, e = V.m; // Gribb-Hartmann, normalised: left right bottom top near far
    frustumPlanes(e, P, ortho);
    const cam = main ? camera : this.G.camera, me = cam.matrixWorld.elements, ex = me[12], ey = me[13], ez = me[14], H = this.G.render?.res?.y || this.G.render?.ctx?.res?.y || this.G.canvas?.height || 1080, pf = Math.min(H, 1440) * .5 * Math.abs(cam.projectionMatrix.elements[5]);
    const dd = +(this.G.settings?.get?.('graphics.drawDistance') ?? 1) || 1, K = pf * dd * this.lodBias / Math.sqrt(this.pxPerTri) * 1.77, minPx = this.minPx / dd, texel = ortho ? 2 / Math.abs(camera.projectionMatrix.elements[0]) / 1024 : 0, dt = Math.min(.1, this.G.realDt || 1 / 60);
    const jump = main && ((ex - this.eye.x) ** 2 + (ey - this.eye.y) ** 2 + (ez - this.eye.z) ** 2 > 36); if (main) this.eye.set(ex, ey, ez); const fr = this.frame; let vis = 0;
    for (const C of this.chapters.values()) {
      const B = C.batches; for (let b = 0; b < B.length; b++) { const v = B[b]._view(k); v.n = 0; v.tris = 0; } if (!C.group.visible || C.unseen) continue; // unseen: a neighbour that no line of sight reaches, set by the chapter she is in
      const { x, y, z, r, sw, lods, first, lod, prev, fade, seen, vis: on, cast, refStart, refCount, refBatch, refInst, refRange, refRid } = C;
      for (let i = 0; i < C.n; i++) {
        if (!on[i] || (main && on[i] === 2)) continue; const R = r[i], X = x[i], Y = y[i], Z = z[i]; if (!main && (!cast[i] || R < texel * 1.2)) continue; let out = false; for (let p = 0; p < 24; p += 4) if (P[p] * X + P[p + 1] * Y + P[p + 2] * Z + P[p + 3] < -R) { out = true; break; } if (out || (R > 5 && boxOut(P, C.list[i], X, Y, Z))) continue;
        const d = Math.sqrt((X - ex) * (X - ex) + (Y - ey) * (Y - ey) + (Z - ez) * (Z - ez)), px = 2 * R * pf / Math.max(.1, d - R * .5); if (px < (main ? minPx : minPx * 2.5)) continue;
        const nl = lods[i], de = Math.max(.05, d - R * .6); let want = first[i]; while (want < nl - 1 && de > sw[i * LEVELS + want] * K) want++;
        let l = lod[i], pl = 255, fd = 1;
        if (main) {
          if (l === 255 || jump || fr - seen[i] > 30) { l = want; fade[i] = 1; } // first sight: no fade
          else if (want !== l && fade[i] >= 1) { const edge = sw[i * LEVELS + Math.min(want, l)] * K; if (want > l ? de > edge * 1.05 : de < edge * .95) { prev[i] = l; l = want; fade[i] = 0; } }
          if (fade[i] < 1) { fade[i] = Math.min(1, fade[i] + dt / FADE_TIME); if (fade[i] < 1) { pl = prev[i]; fd = fade[i]; } } lod[i] = l; seen[i] = fr; vis++;
        } else { const l0 = fr - seen[i] <= 30 && l !== 255 ? l : want, s0 = sw[i * LEVELS + l0] * 1.9; l = Math.min(nl - 1, l0 + 1); while (l < nl - 1 && (sw[i * LEVELS + l] < s0 || sw[i * LEVELS + l] < texel * 1.25)) l++; } // a far cascade cannot tell a level from the next while they differ by less than its texel
        const fk = pl === 255 ? 0 : (1 + Math.min(509, (fd * 510) | 0)) | (fr & 3) << 10; // 0 solid, 1..510 fading in, 512..1021 fading out with the opposite dither; above that the frame, so that the grain moves and the temporal filter turns it into a real blend
        for (let c = refStart[i], ce = c + refCount[i]; c < ce; c++) { const bt = B[refBatch[c]], v = bt._view(k), ps = bt.bytesPer; let q = (c * LEVELS + l) * 2; if (refRange[q + 1]) { v.starts[v.n] = refRange[q] * ps; v.counts[v.n] = refRange[q + 1]; if (refRid) v.rid[v.n] = refRid[q >> 1]; v.ids[v.n++] = (refInst[c] | (fk << IDBITS)) >>> 0; v.tris += refRange[q + 1] / 3; } if (pl !== 255) { q = (c * LEVELS + pl) * 2; if (refRange[q + 1]) { v.starts[v.n] = refRange[q] * ps; v.counts[v.n] = refRange[q + 1]; if (refRid) v.rid[v.n] = refRid[q >> 1]; v.ids[v.n++] = (refInst[c] | ((fk + 511) << IDBITS)) >>> 0; v.tris += refRange[q + 1] / 3; } } }
      }
      for (let b = 0; b < B.length; b++) { const v = B[b].views[k]; if (v.n) { if (refRid) B[b].group(v); v.tex.needsUpdate = true; this.stats.draws++; this.stats.tris += v.tris; } }
    }
    if (main) this.stats.visible = vis; if (this.nViews < MAX_VIEWS) V.frame = fr;
  }
}

/** Put the fade on top of whatever compiles this material, once. Patching the material again drops it, so batches check before drawing. */
function wrapFade(m) { const prev = m.onBeforeCompile, key = m.customProgramCacheKey; m.__kitFade = m.onBeforeCompile = function (sh, r) { prev?.call(m, sh, r); injectFade(sh); }; m.customProgramCacheKey = function () { return (key ? key.call(m) : '') + '|kitfade'; }; m.needsUpdate = true; }

/** The ball round a tower reaches far past its walls: large pieces are asked again with their box. */
function boxOut(P, h, X, Y, Z) {
  const e = h.matrix.elements, s = h.piece.size, a = s.x / 2, b = s.y / 2, c = s.z / 2; for (let p = 0; p < 24; p += 4) { const nx = P[p], ny = P[p + 1], nz = P[p + 2]; if (nx * X + ny * Y + nz * Z + P[p + 3] < -(Math.abs(nx * e[0] + ny * e[1] + nz * e[2]) * a + Math.abs(nx * e[4] + ny * e[5] + nz * e[6]) * b + Math.abs(nx * e[8] + ny * e[9] + nz * e[10]) * c)) return true; } return false;
}

/** Six normalised planes from a view-projection matrix (Gribb-Hartmann): left right bottom top near far, inside positive. A light's near plane is dropped: casters in front of it
 *  still matter and the renderer clamps their depth. */
export function frustumPlanes(e, P, ortho) {
  for (let i = 0; i < 6; i++) { const a = i >> 1, s = i & 1 ? -1 : 1, x = e[3] + s * e[a], y = e[7] + s * e[4 + a], z = e[11] + s * e[8 + a], w = e[15] + s * e[12 + a], l = 1 / Math.hypot(x, y, z); P[i * 4] = x * l; P[i * 4 + 1] = y * l; P[i * 4 + 2] = z * l; P[i * 4 + 3] = w * l; }
  if (ortho) { P[16] = P[17] = P[18] = 0; P[19] = 1e9; }
}

/** Adds instance number masking and the dithered fade to any three shader that goes through the batching chunks. */
export function injectFade(sh) {
  if (sh.vertexShader.includes('uint kitWord()')) return; // a material patched again after wrapping carries the first wrap inside
  const decl = `
#ifdef USE_BATCHING
flat varying float vKitFade;
uint kitWord() { int s = textureSize(batchingIdTexture, 0).x; return texelFetch(batchingIdTexture, ivec2(gl_DrawID % s, gl_DrawID / s), 0).r; }
#endif
`;
  const chunk = THREE.ShaderChunk.batching_pars_vertex.replace('return float( texelFetch( batchingIdTexture, ivec2( x, y ), 0 ).r );', `return float( texelFetch( batchingIdTexture, ivec2( x, y ), 0 ).r & ${IDMASK}u );`);
  if (sh.vertexShader.includes('#include <batching_pars_vertex>')) sh.vertexShader = sh.vertexShader.replace('#include <batching_pars_vertex>', chunk + decl);
  else sh.vertexShader = sh.vertexShader.replace('return float( texelFetch( batchingIdTexture, ivec2( x, y ), 0 ).r );', `return float( texelFetch( batchingIdTexture, ivec2( x, y ), 0 ).r & ${IDMASK}u );`).replace(/void\s+main\s*\(\s*(void)?\s*\)\s*\{/, (m) => decl + m);
  sh.vertexShader = sh.vertexShader.replace(/void\s+main\s*\(\s*(void)?\s*\)\s*\{/, (m) => `${m}\n#ifdef USE_BATCHING\n  vKitFade = float(kitWord() >> ${IDBITS}u);\n#endif\n`);
  sh.fragmentShader = sh.fragmentShader.replace(/void\s+main\s*\(\s*(void)?\s*\)\s*\{/, (m) => `#ifdef USE_BATCHING\nflat varying float vKitFade;\n#endif\n${m}\n#ifdef USE_BATCHING\n  if (vKitFade > 0.5) { float kp = floor(vKitFade / 1024.0), kf = vKitFade - kp * 1024.0, kd = fract(52.9829189 * fract(dot(gl_FragCoord.xy + 5.588238 * kp, vec2(0.06711056, 0.00583715)))); if (kf < 511.5 ? kd > (kf - 1.0) / 510.0 : kd <= (kf - 512.0) / 510.0) discard; }\n#endif\n`);
}
