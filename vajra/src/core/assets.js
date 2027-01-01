// G.assets: everything that comes from a file. Listed in assets/manifest.json (run `node tools/manifest.mjs` after adding assets).
//
// Getters answer at once and never throw. If the file is not in memory yet you get a stand-in that turns into the real thing in place, and that you can
// `await` for the real thing. If the file does not exist the stand-in stays (labelled, contract size) and one warning is logged. So both of these work:
//     const hero = await G.assets.model('hero_arani');      scene.add(G.assets.model('hero_arani'));
//   model(id)          a fresh copy (skeleton included): a Group that is also its own `.scene`, with .animations, .nodes {name: Object3D}, .clip(name), .placeholder, .lod1 [[fine, light mesh]] (hidden) where the file has them
//   clips(id)          Map name -> AnimationClip, shared
//   kit(kitId, piece)  or kit('kit/piece'): {lods:[{geometry, material, parts:[{geometry,material}], triangles}], collider, empties:[{name,matrix,kind}], size, box}  in piece space, floats, shared: do not mutate
//   pieces(kitId)      names      home(kitId, piece)  the file that holds the piece. A kit may be spread over files by chapter: kit_temple.glb, kit_temple__b.glb; callers go on writing 'kit_temple/torana'
//   texture(id, {srgb, wrap}?)  'granite_dark_col' or a path. Repeat wrap, flipY off (V runs down, as in glTF), anisotropy and size cap from the settings
//   json(id)  binary(id) -> ArrayBuffer   audio(id) -> AudioBuffer (a promise until decoded)   url(id) for streaming
//   load(group | id | [..], {priority=1, quiet}) -> Promise    prefetch(x) same, idle priority, not counted in the progress bar     groups: core ch1..ch4 sfx music vo-en vo-hi lazy
//   unload(group | ids)     drops one reference; at zero the GPU and CPU copies go    release(groups, keep)  all that only these groups need (main.js, when a chapter is two away)    has(id)  progress {loaded,total,k,label}   settled() -> Promise when nothing is loading
// A download that breaks off is tried five times over about thirteen seconds. If it still fails, the stand-in stays for now, and the file is asked for again by whoever wants it next, by load(), when the chapter changes, when the
// browser says it is online, and now and then in between; every stand-in handed out meanwhile turns into the real thing when it arrives. What the server says it does not have (4xx) is not asked for twice.
// Materials called M_<name> become G.mat.get('<name>'); others go through G.mat.patch once.
// Emits: assets:progress {loaded,total,k,label,done} (bytes)   assets:loaded {kind,id}   assets:missing {kind,id}   assets:group {id}
// URL flags: ?lazy=1 skips the blocking preload (nothing is loaded until asked for).
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { probeGpu } from './settings.js';
import { workers } from './workers/bvh.js';

const ROOT = new URL('../../', import.meta.url).href, BASE = ROOT + 'assets/'; // relative to this file, so any sub-path works
const GLUE = ROOT + 'src/core/workers/basis_transcoder.js'; // our copy runs without eval
const DIR = { model: ['models/', '.glb'], texture: ['textures/', '.ktx2'], json: ['', '.json'], binary: ['', '.bin'], audio: ['audio/sfx/', '.mp3'] };

// Contract sizes for stand-ins, W x H x D in metres.
const SIZES = {}; const table = (kit, s) => { for (const e of s.split(' ')) { const [n, d] = e.split(':'); for (const p of n.split(',')) SIZES[`${kit}/${p}`] = d.split('x').map(Number); } };
table('kit_temple', 'pillar_square,pillar_turned:.9x4.5x.9 pillar_yali:1.4x4.5x1.8 bracket:2x.6x2 beam_3:3x.6x.7 beam_6:6x.6x.7 ceiling_lotus:6x.8x6 roof_slab_6:6x.6x6 plinth_3:3x1.5x1.2 plinth_corner:1.2x1.5x1.2 wall_3,wall_niche_3,wall_jali_3,door_3:3x4.5x.8 door_grand:6x7x1.6 cornice_3:3x.8x1.2 parapet_3:3x1.4x1 stair_3:3x1.5x2.7 stair_grand_9:9x1.5x2.7 floor_3a,floor_3b,floor_3c:3x.3x3 torana:6x7x1.2 gopuram:20x32x12 shikhara_main:18x44x18 shikhara_small:5x13x5 deepa_stambha:2.4x9x2.4 dhvaja_stambha:1x12x1 forge_hearth:7x5x5 bellows:2x2.4x3 anvil:1.2x.8x.8 bell_large:1.2x1.5x1.2 bell_small:.4x.5x.4 lamp_hanging:.4x1x.4 diya:.09x.04x.09 rubble_a:3x1x3 rubble_b:2x.8x2 rubble_c:1.4x.5x1.4 broken_pillar_a:.9x2.4x.9 broken_pillar_b:3.2x.9x.9');
table('kit_baori', 'tier_flight:10x4x2.5 tier_corner:2.5x4x2.5 tier_plain:5x4x2.5 pavilion:24x24x7 chhatri:4x5x4 rim_wall_5:5x1.1x.6 lamp_pillar:1x3.4x1 pool_edge_5:5x.5x.8 pool_spout:1x1x1 ring_segment:12x.8x18 river_mouth:8x10x9 stair_wind_5:5x3x5.4 bell_post:.6x3.2x.6 cairn:1x1.4x1 broken_ring_a:6x1x6 broken_ring_b:5x1x5');
table('kit_ashram', 'hut_a:6x5x6 hut_b:5x4x7 yajna_kunda:3x.9x3 dadhichi_seat:3x1.2x2 lean_to:4x2.6x3 fence_3:3x1.1x.2 gate_bamboo:3x3x.4 well:2.2x1x2.2 pots_a:1.2x.7x1.2 pots_b,baskets:1x.6x1 cot:1x.5x2 firewood:1.4x.8x1 manuscripts:.6x.2x.4 water_trough_dry:2x.5x.7 bone_stand:.8x1.2x.5 bell_tree_frame:3x3.4x1 boat_wreck:3x2x11 banyan:34x22x34 banyan_root_a,banyan_root_b:3x1x3 deer_bones:1.4x.4x.7 cart:2x1.6x3.4');
table('kit_statues', 'elephant_guard:1.8x2.4x3 lion_yali:1.4x2.6x2 makara_head:1.6x1.4x2 kirtimukha_panel:3x3x.6 dvarapala_relief:2x4x.8 rishi_seated_embers:1.1x1.3x1 serpent_relief:6x4x.5 lotus_pedestal:1.6x.8x1.6 indra_relief:4x5x.7 tvashtr_face:14x10x5');
table('nature', 'boulder_a:3x2.2x3 boulder_b:2x1.4x2 boulder_c:4x3x3 rocks_small_a,rocks_small_b:1.2x.3x1.2 cliff_a:12x9x6 cliff_b:10x7x6 cliff_c:8x12x6 scree_a:5x.6x5 dead_tree_a:5x6x5 dead_tree_b:4x5x4 dead_branch_a:2x.4x1 shrub_dry_a:1.2x.8x1.2 shrub_dry_b:.9x.6x.9 grass_dry_a,grass_green_a:.6x.5x.6 grass_dry_b:.6x.4x.6 fern_a:.8x.5x.8 sapling_a:.8x1.8x.8 flower_a:.3x.4x.3 roots_a:2x.6x2 stump_a:1x.7x1');
table('model', 'hero_arani:.5x1.68x.35 vajra:.16x.95x.16 enemy_husk:.6x1.75x.4 enemy_brute:1.5x2.6x1 enemy_spitter:.5x.5x3 boss_shushna:1.5x3.4x1.1 boss_yantra:2.8x5x2 vritra_head:7x5x10 vritra_body:4x4x4');
const NOCOL = /grass|shrub|flower|fern|sapling|dead_branch|rocks_small|diya|lamp_hanging/;

/** A promise's result, or the stand-in now: makes `obj` awaitable without making it a promise. `then` disappears before it resolves, so awaiting twice is safe. */
function awaitable(obj, promise) { const strip = () => { delete obj.then; return obj; }; const p = promise.then(strip, strip); Object.defineProperty(obj, 'then', { value: (ok, no) => p.then(() => ok(obj), no), configurable: true, enumerable: false }); return obj; }
const idle = (f) => (globalThis.requestIdleCallback ? requestIdleCallback(f, { timeout: 2000 }) : setTimeout(f, 50));

const TWICE = /^textures\/(cracked_mud|dust_ground|gneiss_cliff|rock_scree)_/; // the ground takes its own copy of these away and the kits wear them too: keep the packed bytes until the second asks
/** Geometry is stored gzipped, whatever the server does about compression: meshopt output still shrinks by a third to a half. */
export async function unzip(buf) { const b = new Uint8Array(buf, 0, 2); return b[0] === 0x1f && b[1] === 0x8b ? new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer() : buf; }
/** Rewrite a KTX2 file without its largest mips. Works on a download that stopped before them. */
export function capKtx2(buf, max) {
  const v = new DataView(buf); if (buf.byteLength < 104 || v.getUint32(0, true) !== 0x58544bab) return buf; const w = v.getUint32(20, true), h = v.getUint32(24, true), levels = Math.max(1, v.getUint32(40, true)); let n = 0; while (n < levels - 1 && Math.max(w, h) >> n > max) n++; if (!n) return buf;
  const u8 = new Uint8Array(buf); let end = 0; for (let i = n; i < levels; i++) end = Math.max(end, Number(v.getBigUint64(80 + i * 24, true) + v.getBigUint64(88 + i * 24, true))); if (end > buf.byteLength) return buf;
  for (const [o, l] of [[48, 52], [56, 60]]) end = Math.max(end, v.getUint32(o, true) + v.getUint32(l, true)); const so = Number(v.getBigUint64(64, true)), sl = Number(v.getBigUint64(72, true)); end = Math.max(end, so + sl);
  const out = u8.slice(0, end), o = new DataView(out.buffer); o.setUint32(20, Math.max(1, w >> n), true); if (h) o.setUint32(24, Math.max(1, h >> n), true); o.setUint32(40, levels - n, true); out.copyWithin(80, 80 + n * 24, 80 + levels * 24);
  if (v.getUint32(44, true) === 1 && sl) { const cut = n * Math.max(1, v.getUint32(32, true)) * Math.max(1, v.getUint32(36, true)) * 20; out.copyWithin(so + cut, so, so + 20); o.setBigUint64(64, BigInt(so + cut), true); o.setBigUint64(72, BigInt(sl - cut), true); } // BasisLZ keeps one 20-byte record per image after its header
  return out.buffer;
}
class Ktx extends KTX2Loader {
  _createTexture(buf, cfg) { let b = buf; try { b = capKtx2(buf, buf.sharp && this.maxSize >= 2048 ? 4096 : this.maxSize || 4096); } catch (e) { console.warn('[assets] ktx2 cap', e.message); } return super._createTexture(b, cfg); }
}
/** Can this page run a worker from a blob? Sandboxes and content policies differ, and a refused worker often fails silently, so ask one to answer. */
function probeWorker() { return new Promise((ok) => { let w; const end = (r) => { clearTimeout(t); try { w?.terminate(); } catch { /* gone */ } ok(r); }, t = setTimeout(() => end(false), 2500); try { const u = URL.createObjectURL(new Blob(['postMessage(1)'], { type: 'text/javascript' })); w = new Worker(u); w.onmessage = () => { URL.revokeObjectURL(u); end(true); }; w.onerror = () => end(false); } catch { end(false); } }); }
/** Stand-in for KTX2Loader's worker pool that transcodes on this thread, one image at a time. Only used where workers are refused. */
class LocalBasis {
  constructor(cfg) { this.cfg = cfg; this.chain = Promise.resolve(); }
  setWorkerLimit() {} dispose() {}
  ready() {
    return (this._r ||= (async () => {
      const p = ROOT + 'vendor/three/addons/libs/basis/'; await new Promise((ok, no) => { const s = document.createElement('script'); s.src = GLUE; s.onload = ok; s.onerror = () => no(new Error('basis transcoder script')); document.head.append(s); });
      const wasmBinary = await (await fetch(p + 'basis_transcoder.wasm')).arrayBuffer(); await new Promise((ok) => { this.M = { wasmBinary, onRuntimeInitialized: ok }; globalThis.BASIS(this.M); }); this.M.initializeBasis();
    })());
  }
  postMessage(msg) { return (this.chain = this.chain.catch(() => {}).then(() => this.ready()).then(() => new Promise((r) => setTimeout(r))).then(() => ({ data: { type: 'transcode', data: this.run(msg.buffer) } }))); }
  run(buffer) {
    const f = new this.M.KTX2File(new Uint8Array(buffer)); try {
      if (!f.isValid() || !f.startTranscoding()) throw new Error('unreadable ktx2'); const c = this.cfg, alpha = f.getHasAlpha(), uastc = f.isUASTC(), w = f.getWidth(), h = f.getHeight();
      const [t, format] = uastc && c.astcSupported ? [10, THREE.RGBA_ASTC_4x4_Format] : c.bptcSupported ? [7, THREE.RGBA_BPTC_Format] : c.etc2Supported ? (alpha ? [1, THREE.RGBA_ETC2_EAC_Format] : [0, THREE.RGB_ETC2_Format]) : c.dxtSupported ? (alpha ? [3, THREE.RGBA_S3TC_DXT5_Format] : [2, THREE.RGB_S3TC_DXT1_Format]) : [13, THREE.RGBAFormat];
      const faces = []; for (let q = 0; q < f.getFaces(); q++) { const mipmaps = []; for (let m = 0; m < f.getLevels(); m++) { const parts = [], L = Math.max(1, f.getLayers()); let i; for (let l = 0; l < L; l++) { i = f.getImageLevelInfo(m, l, q); const d = new Uint8Array(f.getImageTranscodedSizeInBytes(m, l, 0, t)); if (!f.transcodeImage(d, m, l, q, t, 0, -1, -1)) throw new Error('transcode failed'); parts.push(d); } const data = L === 1 ? parts[0] : new Uint8Array(parts.reduce((s, p) => s + p.length, 0)); if (L > 1) { let o = 0; for (const p of parts) { data.set(p, o); o += p.length; } } mipmaps.push({ data, width: i.origWidth, height: i.origHeight }); } faces.push({ mipmaps, width: w, height: h, format, type: THREE.UnsignedByteType }); }
      return { faces, width: w, height: h, hasAlpha: alpha, format, type: THREE.UnsignedByteType, dfdFlags: f.getDFDFlags() };
    } finally { f.close(); f.delete(); }
  }
}

export default class Assets {
  static id = 'assets';
  constructor(G) {
    this.G = G; this.files = {}; this.byId = new Map(); this.entries = new Map(); this.queue = []; this.active = 0; this._front = 0; this.maxActive = 6; this.open = new Set(); this.progress = { loaded: 0, total: 0, k: 0, label: '' }; this.missing = new Set(); this._bar = new Set(); this._emitT = 0; this._kits = new Map(); this._phs = new Map(); this._ready = null; this._groups = new Map(); this._homes = new Map(); this._taken = new Set(); this._packed = new Map();
  }
  async init() {
    this._hold = true; await this._setup(); const G = this.G, lazy = G.params?.get('lazy') === '1', want = +(G.params?.get('chapter') || 0); for (const k in this.files) if (this.files[k].kind === 'json' && this.files[k].bytes < 600000) this._entry('json', k);
    const small = Promise.all([...this.entries.values()].filter((e) => e.kind === 'json').map((e) => e.promise));
    let first = null; if (!lazy && (!G.harness || want)) { const ch = want || Math.min(4, Math.max(1, G.save?.read?.().chapter || 1)); first = this.load(['core', 'ch' + ch]); } // one bar for the lot
    this._hold = false; await Promise.all([small, first]);
    if (typeof window !== 'undefined') window.addEventListener?.('online', () => this.retry()); G.events?.on('chapter:enter', () => this.retry());
    G.events?.on('gl:restored', () => this._again()); G.events?.on('settings:changed', ({ key, value }) => { if (key === 'graphics.textureMax') this.ktx.maxSize = this.maxTex = Math.min(value, G.settings.gpu?.maxTexture || 4096); // applies to what loads from now on
      if (key === 'graphics.anisotropy') for (const e of this.entries.values()) if (e.kind === 'texture' && e.value) { e.value.anisotropy = value; if (e.done) e.value.needsUpdate = true; } });
  }
  _setup() {
    return (this._ready ||= (async () => {
      const [man, worker, wasm] = await Promise.all([fetch(BASE + 'manifest.json').then((r) => (r.ok ? r.json() : null)).catch(() => null), probeWorker(), Promise.resolve().then(() => WebAssembly.instantiate(Uint8Array.of(0, 97, 115, 109, 1, 0, 0, 0))).then(() => true, () => false)]); this.wasm = wasm; if (!wasm) console.warn('[assets] WebAssembly is not allowed on this page: packed models and textures stay stand-ins');
      if (man?.files) this.files = man.files; else console.warn('[assets] no manifest: assets load on request only (node tools/manifest.mjs)');
      for (const p in this.files) { const f = this.files[p], id = p.slice(p.lastIndexOf('/') + 1).replace(/\.\w+$/, ''); for (const k of [f.kind + ':' + p, f.kind + ':' + p.replace(/\.\w+$/, ''), f.kind + ':' + p.replace(/\.\w+$/, '').replace(/^[^/]+\//, ''), f.kind + ':' + id]) if (!this.byId.has(k)) this.byId.set(k, p); const cut = id.indexOf('__'); if (cut > 0) for (const q in f.pieces) this._homes.set(id.slice(0, cut) + '/' + q, id); }
      for (const e of [...this.entries.values()]) { const path = this._path(e.kind, e.id); if (e.listed || !path) continue; this.entries.delete(e.key); e.key = e.kind + ':' + path; e.path = path; e.listed = true; this.entries.set(e.key, e); this._bar.add(e); } // asked for before the manifest arrived
      this.worker = workers.ok = worker; const cores = globalThis.navigator?.hardwareConcurrency || 4, fm = { ...(this.G.settings?.gpu || probeGpu()).formats }; for (const k of ['astcSupported', 'astcHDRSupported', 'etc1Supported', 'etc2Supported', 'dxtSupported', 'bptcSupported', 'pvrtcSupported']) fm[k] = !!fm[k];
      this.maxTex = Math.min(this.G.settings?.get('graphics.textureMax') ?? 2048, this.G.settings?.gpu?.maxTexture || 4096); const kt = (this.ktx = new Ktx(new THREE.LoadingManager().setURLModifier((u) => (/basis_transcoder\.js$/.test(u) ? GLUE : u)))); kt.setTranscoderPath(ROOT + 'vendor/three/addons/libs/basis/'); kt.workerConfig = fm; kt.maxSize = this.maxTex; kt.setWorkerLimit(Math.max(1, Math.min(4, cores - 2)));
      if (!worker) { console.info('[assets] workers refused: decoding on the main thread'); kt.workerPool = new LocalBasis(fm); kt.init = () => Promise.resolve(); } else if (cores >= 4) try { MeshoptDecoder.useWorkers(2); } catch { /* main thread is fine */ }
      for (const e of this.entries.values()) if (e.listed && !e.bytes) e.bytes = this._need(this.files[e.path]);
      kt.loadAsync = (url) => this._take(url); this.gltf = new GLTFLoader(); this.gltf.pluginCallbacks.unshift((parser) => this._embedded(parser)); this.gltf.setMeshoptDecoder(MeshoptDecoder); this.gltf.setKTX2Loader(kt);
    })());
  }

  /** Shared KTX2 loader (one worker pool, capped to the texture setting, works where workers are refused). `loadAsync(url)`: the caller owns the result. */
  get ktx2() { return this.ktx; }

  // ---- bookkeeping -----------------------------------------------------------------------------------------------------------------------------------------
  _path(kind, id) { return id in this.files ? id : this.byId.get(kind + ':' + id) ?? this.byId.get(kind + ':' + String(id).replace(/^assets\//, '').replace(/\.\w+$/, '')) ?? null; }
  has(id) { return !!(this.files[id] || ['model', 'texture', 'audio', 'json', 'binary'].some((k) => this._path(k, id))); }
  url(id) { const p = ['audio', 'texture', 'model', 'json', 'binary'].map((k) => this._path(k, id)).find(Boolean); return BASE + (p || id); }
  /** What belongs to this chapter comes first; the rest waits until nothing else is under way. Snow is chapter 4's, but the ground is one array of eight layers and needs it everywhere. */
  _pri(kind, id) { if (/^snow_/.test(id)) return 1; const f = this.files[this._path(kind, id)], g = f?.groups, c = 'ch' + (this.G.chapter || 1); return !g || g.includes('core') || (g.includes(c) && !f.late?.includes(c)) ? 1 : 2; }
  /** The one record per file. Creating it starts the load. */
  _entry(kind, id, pri = 1, bar = true) {
    const path = this._path(kind, id), key = kind + ':' + (path || id); let e = this.entries.get(key); if (e) { if (pri < e.pri) { e.pri = pri; this._pump(); } if (e.failed && e.again && performance.now() >= e.again) this._begin(e); return e; }
    const f = path ? this.files[path] : null; e = { kind, key, id: String(id).replace(/^.*\//, '').replace(/\.\w+$/, ''), path: path || (/\.\w+$/.test(id) ? id : (kind === 'texture' && /^(env|textures)\//.test(id) ? '' : DIR[kind][0]) + id + DIR[kind][1]), listed: !!f, bytes: f ? this._need(f) : 0, got: 0, refs: 0, pri, value: null, done: false, failed: false };
    if (!f && Object.keys(this.files).length && kind === 'audio') e.skip = true; this.entries.set(key, e); if (bar && f) this._bar.add(e); this._begin(e); return e;
  }
  /** Fetch and decode it, for the first time or once more. */
  _begin(e) {
    const { kind, key, id } = e; e.failed = false; e.got = 0; this.open.add(e);
    e.promise = this._run(e).then((v) => { e.value = v; e.done = true; e.again = 0; this.missing.delete(key); this.G.events?.emit('assets:loaded', { kind, id: e.id }); for (const f of e.late?.splice(0) || []) try { f(); } catch (x) { console.error('[assets] late', key, x); } }, (err) => {
      e.failed = true; const gone = e.skip || (err?.status >= 400 && err.status < 500 && ![408, 416, 425, 429].includes(err.status)); e.again = e.listed && !gone ? performance.now() + Math.min(60000, 1000 * (2 ** (e.rounds = (e.rounds || 0) + 1) - 2)) : 0; if (e.again) this._soon(); if (!this.missing.has(key)) { this.missing.add(key); console.warn(`[assets] ${kind} "${id}" ${err?.status === 404 || e.skip ? 'does not exist yet' : 'failed: ' + (err?.message || err)}; using a stand-in`); this.G.events?.emit('assets:missing', { kind, id: e.id }); } }).then(() => { e.got = e.bytes; this.open.delete(e); this._tick(e); return e; });
  }
  /** Everything that broke off is asked for again. */
  retry() { let n = 0; for (const e of this.entries.values()) if (e.failed && e.again) { this._begin(e); n++; } return n; }
  _soon() { if (this.G.harness || this._retryT) return; this._retryT = setTimeout(() => { this._retryT = 0; this.retry(); }, 20000); this._retryT.unref?.(); }
  /** Run fn when this file is here: now, soon, or after a later attempt. -> promise of the attempt under way */
  _when(e, fn) { const go = () => { if (e.done) fn(); else if (e.again) (e.late ||= []).push(fn); }; if (e.failed) { go(); return null; } return e.promise.then(go); }
  /** The light level of a skinned model lies beside the scene (extras.lod1Nodes), so that a plain loader does not draw it twice. */
  async _light(g) { let ids = null; g.scene.traverse((o) => { ids ||= o.userData?.lod1Nodes; }); if (!ids) return; g.lod1 = []; try { for (const o of await Promise.all(ids.map((i) => g.parser.getDependency('node', i)))) o.traverse((c) => { if (c.isSkinnedMesh) g.lod1.push(c); }); } catch (e) { g.lod1 = null; console.warn('[assets] light level:', e.message); } }
  _need(f) { if (!f.mips) return f.bytes; let n = 0; while (n < f.mips.length - 1 && Math.max(f.w, f.h) >> n > (this.maxTex || 4096)) n++; return n ? f.mips[n] : f.bytes; }
  async _run(e) {
    await this._setup(); if (e.skip) throw new Error('not in the manifest'); const buf = await this._bytes(e);
    if (e.kind === 'binary') return buf; if (e.kind === 'json') return JSON.parse(new TextDecoder().decode(buf)); if (e.kind === 'texture') return this._decodeTexture(e, buf); if (e.kind === 'audio') return this._decodeAudio(buf);
    const g = await this.gltf.parseAsync(await unzip(buf), BASE + e.path.slice(0, e.path.lastIndexOf('/') + 1)); await this._light(g); g.parser = null; /* it holds the whole packed file */ this._prepare(e, g); this._sharpen(e, g); return g;
  }
  async _bytes(e) { if (!TWICE.test(e.path)) return this._fetch(e); const k = this._packed.get(e.path); if (k) { this._packed.delete(e.path); return k; } const b = await this._fetch(e); this._packed.set(e.path, b.slice(0)); return b; } // the decoder's worker takes the buffer it is given
  /** The finest level of a model's maps may lie beside it in textures/tops_<id>.bin (pipeline/size): u32 length, JSON {image: [offset, bytes]}, one KTX2 per image that holds that level alone. It is put on top of the levels already there, in place, once nobody waits for anything else. */
  _sharpen(e, g) {
    const path = `textures/tops_${e.id}.bin`, f = this.files[path]; if (!f || !(this.maxTex >= 2048)) return; const T = new Map(), q = { kind: 'binary', key: 'tops:' + path, id: e.id, path, listed: true, bytes: f.bytes, got: 0, pri: 2 };
    g.scene.traverse((o) => { for (const m of [].concat(o.material || [])) for (const k in m) { const t = m[k]; if (t?.isCompressedTexture && t.userData.image) { let x = T.get(t.userData.image); if (!x) T.set(t.userData.image, (x = { all: new Set(), low: t.mipmaps.map((l) => ({ ...l })) })); x.all.add(t); } } });
    this.open.add(q); q.promise = this._fetch(q).then(async (b) => {
      const n = new DataView(b).getUint32(0, true), ix = JSON.parse(new TextDecoder().decode(new Uint8Array(b, 4, n)));
      for (const name in ix) { const x = T.get(name); if (!x || this.entries.get(e.key) !== e) continue; const [o, len] = ix[name], r = await this._decodeTexture({ path: 'x.ktx2' }, Object.assign(b.slice(o, o + len), { sharp: true })), t0 = [...x.all][0]; if (r.format !== t0.format || r.mipmaps[r.mipmaps.length - 1].width !== x.low[0].width * 2) { console.warn(`[assets] ${path}: ${name} does not fit`); continue; }
        r.mipmaps = [...r.mipmaps, ...x.low]; for (const t of x.all) { r.minFilter = t.minFilter; r.magFilter = t.magFilter; this._fill(t, { value: r, srgb: 0 }); } await new Promise((ok) => setTimeout(ok, 30)); } // one upload at a time
    }).catch((x) => console.warn(`[assets] ${path}: ${x.message}`)).finally(() => this.open.delete(q));
  }
  /** Is something under way that the player is waiting for? Then later chapters wait, and while the first screen is being built they wait a little longer, for the next thing it will ask for. */
  _busy() { if (this._front > 0) return true; const st = this.G.state, wait = (this._hold ? 1e9 : st && (st.current === 'boot' || st.loading) ? 2500 : 0) - (performance.now() - (this._last || 0)); if (wait <= 0) return false; clearTimeout(this._later); this._later = setTimeout(() => this._pump(), Math.min(wait + 20, 2600)); return true; }
  _fetch(e) { return new Promise((ok, no) => { this.queue.push({ e, ok, no }); this._pump(); }); }
  _pump() {
    while (this.active < this.maxActive && this.queue.length) { let b = 0; for (let i = 1; i < this.queue.length; i++) if (this.queue[i].e.pri < this.queue[b].e.pri) b = i; if (this.queue[b].e.pri > 1 && (this.active >= 2 || this._busy())) return; const j = this.queue.splice(b, 1)[0], front = j.e.pri <= 1; this.active++; if (front) this._front++; this._get(j.e).then(j.ok, j.no).finally(() => { this.active--; if (front) { this._front--; this._last = performance.now(); } this._pump(); }); }
  }
  async _get(e, tries = 0) {
    try {
      const part = e.kind === 'texture' && !tries && e.bytes && e.bytes < (this.files[e.path]?.bytes ?? 0), r = await fetch(BASE + e.path, part ? { headers: { Range: `bytes=0-${e.bytes - 1}` } } : undefined); if (!r.ok) throw Object.assign(new Error('HTTP ' + r.status), { status: r.status }); if (!r.body?.getReader) { const b = await r.arrayBuffer(); e.got = e.bytes; this._tick(e); return b; }
      const rd = r.body.getReader(), limit = e.kind === 'texture' && e.bytes && e.listed ? e.bytes : Infinity; let parts = [], n = 0, out = e.bytes ? new Uint8Array(e.bytes) : null; // the size is known, so chunks go straight into place
      for (;;) { const { done, value } = await rd.read(); if (done) break; if (out && n + value.length > out.length) { if (n + value.length >= limit) { out.set(value.subarray(0, limit - n), n); n = limit; rd.cancel().catch(() => {}); break; } parts = [out.slice(0, n)]; out = null; } if (out) out.set(value, n); else parts.push(value); n += value.length; e.got = Math.min(n, e.bytes || n); this._tick(e); if (n >= limit && limit < (this.files[e.path]?.bytes ?? 0)) { rd.cancel().catch(() => {}); break; } }
      if (out) { if (n < out.length) { if (this.files[e.path] && n < out.length * 0.98) throw new Error(`short read ${n}/${out.length}`); return out.slice(0, n).buffer; } return out.buffer; } const all = new Uint8Array(n); let o = 0; for (const p of parts) { all.set(p, o); o += p.length; } return all.buffer;
    } catch (x) { if ((x.status >= 400 && x.status < 500 && x.status !== 416) || tries >= (e.listed ? 4 : 2)) throw x; e.got = 0; await new Promise((r) => setTimeout(r, Math.min(8000, 400 * 3 ** tries))); return this._get(e, tries + 1); }
  }
  /** Bytes of everything in the current batch; a file counts as complete once it is decoded, so 100 % means ready. */
  _tick(e) {
    if (!this._bar.has(e)) return; let loaded = 0, total = 0, open = !!this._hold; for (const b of this._bar) { total += b.bytes; const live = this.open.has(b); loaded += live ? Math.min(b.got, b.bytes * 0.97) : b.bytes; open ||= live; } const P = this.progress, now = performance.now(); P.loaded = Math.round(loaded); P.total = total; P.k = total ? loaded / total : 1; P.label = e.id;
    if (now - this._emitT > 40 || !open) { this._emitT = now; this.G.events?.emit('assets:progress', { loaded: P.loaded, total, k: P.k, label: e.id, done: !open }); } if (!open) this._bar.clear();
  }

  home(kitId, piece) { return this._homes.get(kitId + '/' + piece) || kitId; }

  // ---- groups --------------------------------------------------------------------------------------------------------------------------------------------------
  _members(x) { const out = []; for (const n of [].concat(x)) { const paths = Object.keys(this.files).filter((p) => this.files[p].groups?.includes(n)); if (paths.length) out.push(...paths); else { const p = ['model', 'texture', 'audio', 'json', 'binary'].map((k) => this._path(k, n)).find(Boolean); if (p) out.push(p); else if (!/^(core|ch\d|lazy|sfx|music|vo-\w+|font)$/.test(n)) this._entry(/_(col|nrm|arm)$/.test(n) ? 'texture' : 'model', n); } } return [...new Set(out)].filter((p) => this.files[p].kind !== 'font'); }
  async load(x, { priority = 1, quiet = false } = {}) {
    await this._setup(); const es = this._members(x).filter((p) => (!this._taken.has(p) || this.entries.has('texture:' + p)) && !(priority <= 1 && this.files[p].late?.some((n) => x === n || x.includes?.(n)))).map((p) => this._entry(this.files[p].kind, p, priority, !quiet)); for (const e of es) { e.refs++; if (e.failed && e.again) this._begin(e); } for (const n of [].concat(x)) this._groups.set(n, es);
    await Promise.all(es.map((e) => e.promise)); if (!quiet && !this._bar.size) this.G.events?.emit('assets:progress', { ...this.progress, k: 1, done: true }); for (const n of [].concat(x)) this.G.events?.emit('assets:group', { id: n }); return es.length;
  }
  prefetch(x) { return this.load(x, { priority: 2, quiet: true }); }
  unload(x) { for (const p of this._members(x)) { const e = this.entries.get(this.files[p].kind + ':' + p); if (e && !(--e.refs > 0)) this._drop(e); } }
  /** A chapter is left behind: everything that belongs to `groups` and to none of `keep` goes, however often it was asked for. Returns the ids. */
  release(groups, keep = []) {
    const K = new Set(['core', ...keep]), out = []; for (const p in this.files) { const f = this.files[p], g = f.groups || []; if (!g.some((x) => groups.includes(x)) || g.some((x) => K.has(x))) continue; out.push(p.slice(p.lastIndexOf('/') + 1).replace(/\.\w+$/, '')); const e = this.entries.get(f.kind + ':' + p); if (e?.done) this._drop(e); } return out;
  }
  _drop(e) {
    this.entries.delete(e.key); this.open.delete(e); this._bar.delete(e); const v = e.value; if (!v) return;
    if (e.kind === 'texture') v.dispose(); else if (e.kind === 'model') { v.scene.traverse((o) => { if (!o.isMesh) return; o.geometry.dispose(); for (const m of [].concat(o.material)) if (m.userData?.fromFile) { for (const k in m) if (m[k]?.isTexture) m[k].dispose(); m.dispose(); } }); for (const [k, q] of this._kits) if (q.file === e.id) { for (const l of q.lods) l.geometry.dispose(); this._kits.delete(k); } } // materials from G.mat belong to G.mat
  }
  /** What `G.assets.ktx2.loadAsync(url)` does: a texture whose GPU life belongs to the caller. A copy decoded by a preload is handed over, not decoded twice. */
  async _take(url) {
    await this._setup(); const path = url.startsWith(BASE) ? url.slice(BASE.length) : url.replace(/^(\.?\/)?assets\//, ''), key = 'texture:' + path, e = this.entries.get(key);
    if (e && !e.handle && !e.failed) { await e.promise; if (e.done && !e.handle && this.entries.get(key) === e) { this.entries.delete(key); this._taken.add(path); return e.value; } } this._taken.add(path);
    const f = this.files[path], q = { kind: 'texture', key, id: path.replace(/^.*\//, '').replace(/\.\w+$/, ''), path, listed: !!f, bytes: f ? this._need(f) : 0, got: 0, pri: 1 }; if (f) this._bar.add(q); this.open.add(q); let end; q.promise = new Promise((r) => (end = r));
    try { return await this._decodeTexture(q, await this._bytes(q)); } catch (x) { this._taken.delete(path); throw x; } finally { this.open.delete(q); this._tick(q); end(); }
  }
  async settled() { await this._setup(); while (this.open.size) await Promise.all([...this.open].map((e) => e.promise)); }
  onChapter(id) { if (this.G.harness) return; clearTimeout(this._pre); this._pre = setTimeout(() => idle(() => { this.prefetch('ch' + id).then(() => id < 4 && this.prefetch('ch' + (id + 1))); }), 3000); }

  /** glTF plugin: decode images packed inside a GLB straight from memory. The stock loader goes through blob: URLs, which strict pages refuse to fetch. */
  _embedded(parser) {
    const seen = new Map(), kin = new Map(), J = parser.json; return { name: 'VAJRA_embedded_images', loadTexture: (i) => {
      const d = J.textures[i], x = d.extensions || {}, n = x.KHR_texture_basisu?.source ?? x.EXT_texture_webp?.source ?? x.EXT_texture_avif?.source ?? d.source, im = J.images?.[n]; if (im?.bufferView === undefined) return null; const ext = (im.mimeType || 'image/png').split('/')[1];
      let p = seen.get(n); const first = !p; if (first) seen.set(n, (p = parser.getDependency('bufferView', im.bufferView).then((b) => this._decodeTexture({ path: 'x.' + ext }, Object.assign(b.slice(0), { sharp: !!im.extras?.sharp })))));
      return p.then((t0) => { const t = first ? t0 : t0.clone(), s = J.samplers?.[d.sampler] || {}, wrap = { 33071: THREE.ClampToEdgeWrapping, 33648: THREE.MirroredRepeatWrapping }; t.flipY = false; t.name = d.name || im.name || ''; t.userData.image = im.name || ''; t.wrapS = wrap[s.wrapS] || THREE.RepeatWrapping; t.wrapT = wrap[s.wrapT] || THREE.RepeatWrapping; t.magFilter = s.magFilter === 9728 ? THREE.NearestFilter : THREE.LinearFilter; t.anisotropy = this.G.settings?.get('graphics.anisotropy') ?? 4; t.needsUpdate = true; if (!kin.has(n)) kin.set(n, []); kin.get(n).push(t); t.onUpdate = () => this._spent(t, kin.get(n)); parser.associations.set(t, { textures: i }); return t; }).catch((e) => { console.warn('[assets] embedded image', n, e?.message || e); return null; });
    } };
  }

  /** The GPU has the picture now: the copy in memory goes, for this texture and for those that share it. Levels up to 64 px stay, so that one somebody still wears after _drop() comes back blurred and not broken. */
  _spent(t, kin) {
    for (const k of kin) { if (!k.isCompressedTexture || !(k === t || (k.source === t.source && ['wrapS', 'wrapT', 'magFilter', 'minFilter', 'anisotropy', 'colorSpace'].every((p) => k[p] === t[p])))) continue;
      const small = k.mipmaps.filter((l) => Math.max(l.width, l.height) <= 64); if (!small.length || small.length === k.mipmaps.length) continue; k.userData.bytes = k.mipmaps.reduce((s, l) => s + (l.data?.byteLength || 0), 0); k.mipmaps = small; }
  }
  /** The graphics context came back empty: read the maps of every model in use once more. Until they are here the small levels stand in. */
  async _again() {
    for (const e of [...this.entries.values()]) { if (e.kind !== 'model' || !e.done) continue; const T = new Map(); e.value.scene.traverse((o) => { for (const m of [].concat(o.material || [])) for (const k in m) { const t = m[k]; if (t?.isCompressedTexture && t.userData.image) (T.get(t.userData.image) || T.set(t.userData.image, new Set()).get(t.userData.image)).add(t); } }); if (!T.size) continue;
      const q = { kind: 'binary', key: 'again:' + e.path, id: e.id, path: e.path, listed: true, bytes: e.bytes, got: 0, pri: 1 }; this.open.add(q);
      try { const g = await this.gltf.parseAsync(await unzip(await this._fetch(q)), BASE + e.path.slice(0, e.path.lastIndexOf('/') + 1)), F = new Map(); g.scene.traverse((o) => { for (const m of [].concat(o.material || [])) for (const k in m) if (m[k]?.isCompressedTexture) F.set(m[k].userData.image, m[k]); }); if (this.entries.get(e.key) !== e) continue; for (const [n, all] of T) { const r = F.get(n); if (r) for (const t of all) { const a = t.minFilter, b = t.magFilter; this._fill(t, { value: r, srgb: 0 }); t.minFilter = a; t.magFilter = b; } } this._sharpen(e, e.value); } catch (x) { console.warn(`[assets] ${e.id} after the context loss: ${x.message}`); } finally { this.open.delete(q); } }
  }

  // ---- models ----------------------------------------------------------------------------------------------------------------------------------------------------
  _prepare(e, g) { // once per file
    g.scene.name = e.id; g.scene.traverse((o) => { if (!o.isMesh) return; o.castShadow = o.receiveShadow = true; if (o.isSkinnedMesh) o.frustumCulled = false; const uv = o.geometry.attributes.uv; if (uv && !(uv.array instanceof Float32Array) && !e.uvWarned && [].concat(o.material).some((m) => /^M_/.test(m.name))) { e.uvWarned = true; console.warn(`[assets] ${e.id}: texture coordinates are quantised and the shared materials cannot undo that; pack it with gltfpack -vtf`); } for (const m of [].concat(o.material)) { m.userData.fromFile = true; if (o.geometry.attributes.color && (/^M_/.test(m.name) || /^(kit_|nature)/.test(e.id))) m.vertexColors = false; } }); // COLOR_0 is wear data, not colour; a clip can move a skinned mesh out of its rest bounds
    g.scene.updateMatrixWorld(true); g.clipMap = new Map(g.animations.map((c) => [c.name, c])); g.swapped = false;
  }
  _material(m) {
    const M = this.G.mat, n = /^M_(.+?)(?:\.\d+)?$/.exec(m?.name || ''); if (!M || !m?.userData?.fromFile) return m; try { if (n) return M.get?.(n[1]) || m; if (m.userData.patched) return m; const r = M.patch?.(m, { ...(m.userData.vj || {}) }); if (r === undefined && !M.patch) return m; m.userData.patched = true; return r?.isMaterial ? r : m; } catch (x) { if (!this._mw) { this._mw = true; console.warn('[assets] material library:', x.message); } return m; }
  }
  _swap(g) { if (g.swapped || !this.G.mat) return; let all = true; g.scene.traverse((o) => { if (!o.isMesh) return; const f = (m) => { const r = this._material(m); if (r === m && /^M_/.test(m?.name || '')) all = false; return r; }; o.material = Array.isArray(o.material) ? o.material.map(f) : f(o.material); }); g.swapped = all; } // the library starts after us: keep trying until it answers for every name
  model(id) {
    const e = this._entry('model', id, this._pri('model', id)); if (e.done) { this._swap(e.value); return this._dress(cloneSkinned(e.value.scene), e.value); }
    const stand = this._dress(this._standIn(e.id), null); stand.placeholder = true;
    const p = this._when(e, () => { this._swap(e.value); const c = cloneSkinned(e.value.scene); for (const o of [...stand.children]) if (o.userData.standIn) stand.remove(o); for (const o of [...c.children]) stand.add(o); if (c.matrixAutoUpdate) { stand.scale.multiply(c.scale); } Object.assign(stand.userData, c.userData); stand.placeholder = false; this._dress(stand, e.value); }); return p ? awaitable(stand, p) : stand;
  }
  _dress(o, g) { o.scene = o; o.animations = g ? g.animations : []; const nodes = (o.nodes = {}); o.traverse((c) => { if (c.name) nodes[c.name] ??= c; if (c.userData?.name) nodes[c.userData.name] ??= c; }); o.clip = (n) => g?.clipMap.get(n) || null; if (g) o.placeholder = false;
    if (g?.lod1 && !o.lod1) { o.lod1 = []; for (const s of g.lod1) { const host = nodes[s.name.replace(/_LOD1$/, '')]; if (!host?.isSkinnedMesh) continue; const m = new THREE.SkinnedMesh(s.geometry, host.material); m.name = s.name; m.bind(host.skeleton, host.bindMatrix); m.visible = false; m.frustumCulled = false; host.parent.add(m); o.lod1.push([host, m]); } } return o; }
  clips(id) { const e = this._entry('model', id); if (e.done) return e.value.clipMap; const m = new Map(), p = this._when(e, () => { for (const [k, v] of e.value.clipMap) m.set(k, v); }); return p ? awaitable(m, p) : m; }
  pieces(kitId) { const f = this.files[this._path('model', kitId)]; return Object.keys(f?.pieces || {}).concat([...this._homes.keys()].filter((k) => k.startsWith(kitId + '/')).map((k) => k.slice(kitId.length + 1)), f?.pieces ? [] : Object.keys(SIZES).filter((k) => k.startsWith(kitId + '/')).map((k) => k.slice(kitId.length + 1))); }

  /** One kit piece, ready for instancing. The object is shared and filled in place when the kit arrives. */
  kit(kitId, piece) {
    if (piece === undefined) { const i = kitId.indexOf('/'); if (i < 0) return this.model(kitId); piece = kitId.slice(i + 1); kitId = kitId.slice(0, i); } const key = kitId + '/' + piece; let p = this._kits.get(key);
    if (p) { if (!p.swapped && !p.placeholder) this._pieceMaterials(p); if (p.placeholder && !p.then) this._entry('model', p.file); /* it may have broken off: ask again */ return p; } const e = this._entry('model', this.home(kitId, piece)); p = { id: key, file: e.id, ...this._pieceStandIn(kitId, piece) }; this._kits.set(key, p);
    const fill = () => { if (!e.done) return; const r = this._extract(e.value.scene, piece); if (!r) { if (!this.missing.has(key)) { this.missing.add(key); console.warn(`[assets] ${kitId} has no piece "${piece}"; using a stand-in`); } return; } Object.assign(p, r, { placeholder: false, swapped: false }); this._pieceMaterials(p); };
    if (e.done) fill(); else { const q = this._when(e, fill); if (q) awaitable(p, q); } return p;
  }
  _pieceMaterials(p) { let all = !!this.G.mat; for (const l of p.lods) { for (const q of l.parts) { const m = this._material(q.source); if (m === q.source && /^M_/.test(m?.name || '')) all = false; q.material = m; } l.material = l.parts.length === 1 ? l.parts[0].material : l.parts.map((q) => q.material); } p.swapped = all; }
  _extract(scene, piece) {
    const nm = (o) => o.userData?.name || o.name, esc = piece.replace(/[^\w]/g, '\\$&'), lodRe = new RegExp(`^${esc}_LOD(\\d)$`), colRe = new RegExp(`^${esc}_COL(_\\d+)?$`), empRe = new RegExp(`^${esc}[._]?(lamp|fx|socket)[._]?(\\w+)`), lodN = [], colN = [], emp = []; let root = null;
    scene.traverse((o) => { const n = nm(o); let m; if (n === piece && !root) root = o; else if ((m = lodRe.exec(n))) lodN[+m[1]] = o; else if (colRe.test(n)) colN.push(o); else if (!o.isMesh && (m = empRe.exec(n))) emp.push([o, m[1], n]); }); if (!root && !lodN.length) return null;
    if (!lodN.length) lodN[0] = root; const base = root && !root.isMesh ? root : lodN.find(Boolean).parent || scene, inv = new THREE.Matrix4().copy(base.matrixWorld).invert(), rel = (o) => new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld);
    const lods = lodN.filter(Boolean).map((n) => { const parts = []; n.traverse((o) => { if (o.isMesh && (o === n || !/_LOD\d$|_COL/.test(nm(o)))) parts.push({ geometry: floatGeometry(o.geometry, rel(o)), material: o.material, source: o.material }); }); return this._lod(parts); }).filter((l) => l.parts.length); if (!lods.length) return null;
    const cg = []; for (const n of colN) n.traverse((o) => { if (o.isMesh) cg.push(floatGeometry(o.geometry, rel(o), true)); }); const g0 = lods[0].geometry, last = lods[lods.length - 1]; g0.computeBoundingBox(); const box = g0.boundingBox.clone(), size = box.getSize(new THREE.Vector3());
    const collider = cg.length ? (cg.length > 1 ? mergeGeometries(cg) : cg[0]) : NOCOL.test(piece) ? null : last.triangles < 400 ? last.geometry : new THREE.BoxGeometry(size.x, size.y, size.z).translate((box.min.x + box.max.x) / 2, (box.min.y + box.max.y) / 2, (box.min.z + box.max.z) / 2);
    return { lods, collider, colliderGuessed: !cg.length, empties: emp.map(([o, kind, name]) => ({ name, kind, matrix: rel(o) })), size, box };
  }
  _lod(parts) {
    let geometry = parts[0]?.geometry; if (parts.length > 1) { const names = new Set(parts.flatMap((p) => Object.keys(p.geometry.attributes))); const gs = parts.map((p) => { const g = new THREE.BufferGeometry(), n = p.geometry.attributes.position.count; g.setIndex(p.geometry.index || [...Array(n).keys()]); for (const a of names) { const s = p.geometry.attributes[a], size = a === 'uv' || a === 'uv1' ? 2 : a === 'position' || a === 'normal' ? 3 : 4; const arr = new Float32Array(n * size); if (s) for (let i = 0; i < n; i++) for (let c = 0; c < Math.min(size, s.itemSize); c++) arr[i * size + c] = s.getComponent(i, c); else if (a === 'color') arr.fill(1); g.setAttribute(a, new THREE.BufferAttribute(arr, size)); } return g; }); geometry = mergeGeometries(gs, true) || geometry; }
    return { geometry, material: parts.length === 1 ? parts[0].material : parts.map((p) => p.material), parts, triangles: Math.round((geometry?.index ? geometry.index.count : geometry?.attributes.position.count || 0) / 3) };
  }

  // ---- stand-ins ----------------------------------------------------------------------------------------------------------------------------------------------------
  _label(text, w = 1, h = 1) {
    let m = this._phs.get(text); if (m) return m; m = new THREE.MeshStandardMaterial({ color: 0x8a8378, roughness: 0.9 }); m.name = 'placeholder'; m.userData.fromFile = true;
    if (typeof document !== 'undefined') try { const c = document.createElement('canvas'); c.width = 256; c.height = 256; const x = c.getContext('2d'); x.fillStyle = '#8d8474'; x.fillRect(0, 0, 256, 256); x.fillStyle = '#7b7263'; for (let i = 0; i < 64; i++) if ((i + (i >> 3)) & 1) x.fillRect((i & 7) * 32, (i >> 3) * 32, 32, 32); x.fillStyle = '#1a1712'; x.textAlign = 'center'; const lines = text.replace('/', '\n').split('\n').concat(`${+w.toFixed(2)} x ${+h.toFixed(2)} m`); lines.forEach((l, i) => { x.font = `bold ${Math.min(30, Math.floor(400 / Math.max(6, l.length)))}px sans-serif`; x.fillText(l, 128, 112 + i * 34); }); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; m.map = t; m.color.set(0xffffff); } catch { /* unlabelled is fine */ }
    this._phs.set(text, m); return m;
  }
  _standIn(id) {
    const s = SIZES['model/' + id], g = new THREE.Group(); g.name = id; if (!s) { if (/^anim_/.test(id)) return g; }
    const [w, h, d] = s || [1, 1, 1], person = /^(hero|enemy_husk|enemy_brute|boss)/.test(id), geo = person ? new THREE.CapsuleGeometry(w * 0.5, Math.max(0.05, h - w), 6, 16).translate(0, h / 2, 0) : new THREE.BoxGeometry(w, h, d).translate(0, h / 2, 0), m = new THREE.Mesh(geo, this._label(id, w, h)); m.castShadow = m.receiveShadow = true; m.userData.standIn = true; m.name = 'stand-in'; g.add(m);
    if (person) for (const [n, x, y, z] of [['socket_hand_R', -0.55 * w, 0.52 * h, 0.1], ['socket_hand_L', 0.55 * w, 0.52 * h, 0.1], ['socket_back', 0, 0.75 * h, -0.4 * d], ['socket_hip', 0.4 * w, 0.55 * h, 0], ['DEF-head', 0, 0.9 * h, 0], ['weapon', -0.55 * w, 0.52 * h, 0.1]]) { const o = new THREE.Object3D(); o.name = THREE.PropertyBinding.sanitizeNodeName(n); o.position.set(x, y, z); o.userData.standIn = true; g.add(o); } return g;
  }
  _pieceStandIn(kitId, piece) { const key = kitId + '/' + piece, [w, h, d] = SIZES[key] || [1, 1, 1], geometry = new THREE.BoxGeometry(w, h, d).translate(0, h / 2, 0), material = this._label(key, w, h), lod = { geometry, material, triangles: 12, parts: [{ geometry, material, source: material }] }; geometry.computeBoundingBox(); return { lods: [lod], collider: NOCOL.test(piece) ? null : geometry, colliderGuessed: true, empties: [], size: new THREE.Vector3(w, h, d), box: geometry.boundingBox.clone(), placeholder: true, swapped: true }; }

  // ---- textures ---------------------------------------------------------------------------------------------------------------------------------------------------------
  texture(id, o = {}) {
    let e = this._entry('texture', id, this._pri('texture', id)); if (e.done && e.value.mipmaps?.length && e.value.mipmaps[0].data === null) { this.entries.delete(e.key); e = this._entry('texture', id); } if (e.handle) return e.handle; // G.mat frees the pixels of what it uploads: the next caller gets a fresh copy
    const t = (e.handle = new THREE.Texture()), n = e.id, nrm = /_(nrm|normal|nor)/.test(n), srgb = o.srgb ?? (/(_col|_basecolor|_albedo|_diff|_emis\w*|_color)$/i.test(n) ? true : /_(nrm|normal|arm|orm|rough|height|hgt|mask|ao|noise|data|metal)/i.test(n) ? false : null);
    t.name = n; t.wrapS = t.wrapT = o.wrap ?? THREE.RepeatWrapping; t.anisotropy = this.G.settings?.get('graphics.anisotropy') ?? 4; t.flipY = false; t.generateMipmaps = false; t.minFilter = t.magFilter = THREE.LinearFilter; if (srgb !== null) t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; e.srgb = srgb;
    t.image = { data: new Uint8Array(nrm ? [128, 128, 255, 255] : /_(arm|orm)/.test(n) ? [255, 205, 0, 255] : /_(height|hgt|ao|mask)/.test(n) ? [128, 128, 128, 255] : [128, 118, 104, 255]), width: 1, height: 1 }; t.isDataTexture = true; t.needsUpdate = true; t.placeholder = true;
    if (e.done) { this._fill(t, e); return t; } const p = this._when(e, () => this._fill(t, e)); return p ? awaitable(t, p) : t;
  }
  /** Turn the stand-in object into the loaded texture, keeping whatever the caller already set on it. */
  _fill(t, e) {
    const r = e.value; if (r === t) return; t.dispose(); delete t.isDataTexture; for (const k of ['isCompressedTexture', 'isCompressedArrayTexture', 'isDataTexture', 'isDataArrayTexture', 'isCubeTexture', 'isCompressedCubeTexture']) if (r[k]) t[k] = true;
    t.source = r.source; t.mipmaps = r.mipmaps; t.format = r.format; t.type = r.type; t.internalFormat = r.internalFormat; t.unpackAlignment = r.unpackAlignment; t.generateMipmaps = r.generateMipmaps; t.minFilter = r.minFilter; t.magFilter = r.magFilter; t.premultiplyAlpha = false; if (r.layerUpdates) { t.layerUpdates = r.layerUpdates; t.wrapR = r.wrapR; t.clearLayerUpdates = r.clearLayerUpdates; } if (e.srgb === null) t.colorSpace = r.colorSpace; t.placeholder = false; t.needsUpdate = true; e.value = t; // one texture, one GPU copy
  }
  async _decodeTexture(e, buf) {
    const ext = e.path.slice(e.path.lastIndexOf('.') + 1).toLowerCase(); if (ext === 'ktx2') { if (!this.wasm) throw new Error('no WebAssembly'); return new Promise((ok, no) => { let n = 0; const t = setInterval(() => { if (++n > 45) { clearInterval(t); no(new Error('transcoder gave no answer')); } }, 1000), end = (f) => (v) => { clearInterval(t); f(v); }; this.ktx.parse(buf, end(ok), end(no)); }); } // a dead worker must not hold the loading screen. Counted in beats of this thread, so a page that stood still for a minute (a slow machine, a sleeping tab) does not blame the worker
    if (ext === 'hdr') { const { RGBELoader } = await import('three/addons/loaders/RGBELoader.js'), d = new RGBELoader().parse(buf), t = new THREE.DataTexture(d.data, d.width, d.height, THREE.RGBAFormat, d.type); t.minFilter = t.magFilter = THREE.LinearFilter; t.colorSpace = THREE.LinearSRGBColorSpace; return t; }
    const blob = new Blob([buf], { type: 'image/' + (ext === 'jpg' ? 'jpeg' : ext) }), opt = { imageOrientation: 'none', premultiplyAlpha: 'none', colorSpaceConversion: 'none' }; let img = await createImageBitmap(blob, opt).catch(() => createImageBitmap(blob)); const k = this.maxTex / Math.max(img.width, img.height);
    if (k < 1) { const s = await createImageBitmap(img, { ...opt, resizeWidth: Math.max(1, Math.round(img.width * k)), resizeHeight: Math.max(1, Math.round(img.height * k)), resizeQuality: 'high' }).catch(() => null); if (s) { img.close(); img = s; } }
    const t = new THREE.Texture(img); t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; return t;
  }

  // ---- data and sound ------------------------------------------------------------------------------------------------------------------------------------------------------
  json(id) { const e = this._entry('json', id); if (e.done) return e.value; const o = {}, p = this._when(e, () => { if (e.value && typeof e.value === 'object') { Object.assign(o, e.value); if (!Array.isArray(e.value)) e.value = o; } }); return p ? awaitable(o, p) : o; }
  binary(id) { const e = this._entry('binary', id); return e.done ? e.value : e.promise.then(() => e.value); }
  audio(id) { const e = this._entry('audio', id, 1, false); return e.done ? e.value : e.promise.then(() => e.value || (this._silence ||= this._offline().createBuffer(1, 2400, 48000))); }
  _offline() { return (this._oac ||= new (globalThis.OfflineAudioContext || globalThis.webkitOfflineAudioContext)(1, 1, 48000)); } // decodes without a user gesture
  _decodeAudio(buf) { const c = this._offline(); return new Promise((ok, no) => { const p = c.decodeAudioData(buf, ok, no); p?.catch?.(no); }); }

  debugState() { let n = 0, tex = 0; for (const e of this.entries.values()) if (e.done) { n++; if (e.kind === 'texture') for (const m of e.value.mipmaps || []) tex += m.data?.byteLength || 0; } return { files: Object.keys(this.files).length, loaded: n, open: this.open.size, missing: [...this.missing], texMB: +(tex / 1048576).toFixed(1), maxTex: this.maxTex, worker: this.worker }; }
}

/** Geometry with `m` baked in. Quantised attributes become floats; vertex colours stay as they are. */
export function floatGeometry(src, m, positionOnly = false) {
  const g = new THREE.BufferGeometry(), P = src.attributes.position, n = P.count, pos = new Float32Array(n * 3), v = new THREE.Vector3(), nm = new THREE.Matrix3().getNormalMatrix(m), flip = m.determinant() < 0;
  for (let i = 0; i < n; i++) v.fromBufferAttribute(P, i).applyMatrix4(m).toArray(pos, i * 3); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); let idx = src.index ? src.index.array.slice() : null; if (flip) { if (!idx) { idx = new Uint32Array(n); for (let i = 0; i < n; i++) idx[i] = i; } for (let i = 0; i < idx.length; i += 3) { const t = idx[i + 1]; idx[i + 1] = idx[i + 2]; idx[i + 2] = t; } } if (idx) g.setIndex(new THREE.BufferAttribute(idx, 1)); if (positionOnly) return g;
  const N = src.attributes.normal; if (N) { const a = new Float32Array(n * 3); for (let i = 0; i < n; i++) v.fromBufferAttribute(N, i).applyMatrix3(nm).normalize().toArray(a, i * 3); g.setAttribute('normal', new THREE.BufferAttribute(a, 3)); } else g.computeVertexNormals();
  const T = src.attributes.tangent; if (T) { const a = new Float32Array(n * 4); for (let i = 0; i < n; i++) { v.set(T.getX(i), T.getY(i), T.getZ(i)).transformDirection(m).toArray(a, i * 4); a[i * 4 + 3] = T.getW(i) * (flip ? -1 : 1); } g.setAttribute('tangent', new THREE.BufferAttribute(a, 4)); }
  for (const k of ['uv', 'uv1']) { const U = src.attributes[k]; if (!U) continue; const a = new Float32Array(n * 2); for (let i = 0; i < n; i++) { a[i * 2] = U.getX(i); a[i * 2 + 1] = U.getY(i); } g.setAttribute(k, new THREE.BufferAttribute(a, 2)); } if (src.attributes.color) { const C = src.attributes.color, a = new Uint8Array(n * 4).fill(255); for (let i = 0; i < n; i++) for (let c = 0; c < C.itemSize; c++) a[i * 4 + c] = Math.round(Math.min(1, Math.max(0, C.getComponent(i, c))) * 255); g.setAttribute('color', new THREE.BufferAttribute(a, 4, true)); }
  return g;
}
