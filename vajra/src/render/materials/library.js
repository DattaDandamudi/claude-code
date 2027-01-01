// G.mat: the material library. Texture sets live in assets/textures/<name>_{col,nrm,arm}.ktx2, their parameters in assets/textures/materials.json.
//
//   G.mat.get('sandstone_buff')                       shared, cached, usable at once: it starts in its average colour and the maps pop in without a recompile
//   G.mat.get('gneiss_cliff', { triplanar: true })    world-space mapping at the material's real size, no UVs needed
//   G.mat.get('plaster_lime', { vUp: true })          for geometry made in code (three's primitives, V runs up). The default is a GLB: V runs down
//   G.mat.patch(material, opts)                       your own material through render/materials/patch.js
// Defaults fit the kits: UV0 in metres, V down, COLOR_0 (if there is any) is wear data and never tints.
// opts of get(), everything else goes to patch.js (macro, wet, dust, puddles, shelter, sway, sheen, ...):
//   scale        multiplies the real-world tile size (2 = twice as large)      tile   metres per repeat instead of the material's own
//   uv01         the UVs are 0..1 over an object this many metres wide      offset [u,v]  rotation (rad)      vUp   V runs up      kit: false   ignore COLOR_0
//   color        multiplies the albedo (cloth_* and bone take dye well)      roughness, metalness   multiply the ARM map      normalScale   1 = as measured
//   side, transparent, opacity, alphaTest, emissive, emissiveIntensity, emissiveMap, flatShading, depthWrite, polygonOffset, visible: set on the material
//   use          'mesh' | 'batched' | 'skinned' ...: any word gives a separate instance (three re-hashes programs when kinds of mesh share a material)
//   unique       true: a fresh uncached material that is yours to animate and dispose
// Also: names, has(name), info(name) -> parameters, average(name) -> {color:[r,g,b] linear, rough, metal} for ray tracing and particles, surface(name) -> footstep tag,
//   ready(names?) -> Promise once those textures are on the GPU, preload(names), textures(name) -> Promise<{col,nrm,arm}>, evict(name), sweep(root, files), reload(), debugState().
// The maps are stored bottom row first: texture v up = image up = normal map green, so any UVs or world axes light correctly with a positive normalScale.
// The trim sheet is the exception (top row first, sampled by glTF UVs as they are); this file negates its normalScale.y.
import * as THREE from 'three';

const BASE = new URL('../../../assets/textures/', import.meta.url).href;
const TRANSCODER = new URL('../../../vendor/three/addons/libs/basis/', import.meta.url).href;
const MAPS = ['col', 'nrm', 'arm'];
const OWN = new Set(['scale', 'tile', 'uv01', 'vUp', 'offset', 'rotation', 'color', 'roughness', 'metalness', 'normalScale', 'use', 'unique', 'name']);
const DIRECT = ['side', 'transparent', 'opacity', 'alphaTest', 'emissive', 'emissiveIntensity', 'emissiveMap', 'flatShading', 'depthWrite', 'depthTest', 'polygonOffset', 'polygonOffsetFactor', 'polygonOffsetUnits', 'visible', 'blending', 'shadowSide', 'forceSinglePass'];
const COLORS = new Set(['emissive']);
const UPLOAD_BYTES = 12e6; // GPU upload per frame while playing

/** Stable cache key for any plain options object. */
function keyOf(v) {
  if (v === null || typeof v !== 'object') return String(v);
  if (v.isTexture || v.isMaterial) return v.uuid; if (v.isColor) return '#' + v.getHexString();
  if (Array.isArray(v)) return '[' + v.map(keyOf).join() + ']';
  return '{' + Object.keys(v).filter((k) => v[k] !== undefined).sort().map((k) => k + ':' + keyOf(v[k])).join() + '}';
}
const byte = (x) => Math.max(0, Math.min(255, Math.round(x * 255)));
function pixel(r, g, b, srgb) {
  const t = new THREE.DataTexture(new Uint8Array([r, g, b, 255]), 1, 1, THREE.RGBAFormat); if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true; return t;
}
const gpuBytes = (t) => { let n = 0; for (const m of t.mipmaps || []) n += m.data?.byteLength || 0; return n; };

/** The three maps of one material and everybody who uses them. */
class TextureSet {
  constructor(name, def) {
    this.name = name; this.def = def; this.users = new Set(); this.tex = { col: null, nrm: null, arm: null }; this.state = 'idle'; this.promise = null; this.bytes = 0; this.gen = 0;
    this.files = { col: `${name}_col`, nrm: `${name}_nrm`, arm: `${name}_arm`, ...def.files };
    const a = def.avg, c = new THREE.Color().setRGB(...a.col).convertLinearToSRGB();
    this.ph = { col: pixel(byte(c.r), byte(c.g), byte(c.b), true), nrm: pixel(128, 128, 255), arm: pixel(255, byte(a.rough / (def.roughness || 1)), byte(a.metal)) }; // the material's own multipliers come on top
  }
  current(m) { return this.tex[m] || this.ph[m]; }
}

/** Any way of writing a colour: 0xrrggbb, '#rrggbb', Color, or [r, g, b] in linear light, which three's own constructor takes for white. */
const tone = (c) => (Array.isArray(c) ? new THREE.Color().setRGB(c[0], c[1], c[2]) : new THREE.Color(c));

export default class MaterialLibrary {
  static id = 'mat';
  constructor(G) {
    this.G = G; this.defs = {}; this.sets = new Map(); this.cache = new Map(); this.early = []; this.queue = []; this._patch = null; this._loader = null; this.failed = new Set(); this.files = new Map(); this.stale = new Set(); this.loaded = false; this.fallback = false;
    this.maxSize = 2048; this.anisotropy = 8; this.gone = new Set(); this.tick = 0; // gone: evicted by sweep()
  }

  async init() {
    const G = this.G;
    const [json, mod] = await Promise.all([
      fetch(BASE + 'materials.json').then((r) => (r.ok ? r.json() : Promise.reject(new Error('materials.json ' + r.status)))).catch((e) => { console.warn('[mat]', e.message); return { materials: {} }; }),
      import('./patch.js').catch((e) => { console.warn('[mat] patch.js is not available, materials are unlit:', e.message); return null; }),
    ]);
    this._patch = mod?.patchMaterial || mod?.patch || null; this.fallback = !this._patch; this.defs = json.materials || {}; this.readSettings(); this.loaded = true;
    for (const f of this.early.splice(0)) f();
    G.events?.on?.('settings:changed', (e) => { const k = String(e?.key || ''); if (/anisotropy|preset/i.test(k)) this.settingsChanged(); }); G.events?.on?.('settings:applied', () => this.settingsChanged());
    G.events?.on?.('gl:restored', () => this.reload());
  }
  readSettings() {
    const g = (k) => { try { return +this.G.settings?.get?.(k) || 0; } catch { return 0; } }, q = this.G.render?.q;
    this.maxSize = Math.min(this.G.settings?.gpu?.maxTexture || 4096, g('graphics.textureMax') || q?.textureSize || 2048); this.anisotropy = Math.max(1, g('graphics.anisotropy') || q?.anisotropy || 8);
  }
  /** Anisotropy changes in place; a new texture size applies when the game is restarted (the setting says so). */
  settingsChanged() {
    const was = this.anisotropy; this.readSettings(); if (was === this.anisotropy) return; const r = this.G.render?.renderer, x = r?.extensions?.get('EXT_texture_filter_anisotropic'), gl = r?.getContext?.();
    const live = new Set(); for (const s of this.sets.values()) for (const k of MAPS) if (s.tex[k]) live.add(s.tex[k]);
    for (const t of live) { const h = x && r.properties.get(t)?.__webglTexture; if (h) { r.state.bindTexture(gl.TEXTURE_2D, h); gl.texParameterf(gl.TEXTURE_2D, x.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(this.anisotropy, r.capabilities.getMaxAnisotropy())); } }
  }

  // ------------------------------------------------------------------------------------------------ materials
  get names() { return Object.keys(this.defs); }
  has(name) { return !!this.defs[name]; }
  info(name) { return this.defs[name] || null; }
  average(name) { const a = this.defs[name]?.avg; return a ? { color: a.col, rough: a.rough, metal: a.metal } : { color: [0.3, 0.27, 0.23], rough: 0.8, metal: 0 }; }
  surface(name) { return this.defs[name]?.surface || 'stone'; }

  get(name, opts = {}) {
    if (opts.unique) return this.build(name, opts);
    const k = name + '|' + keyOf(opts); let m = this.cache.get(k); if (!m) this.cache.set(k, m = this.build(name, opts)); if (this.gone.size) this.back(name); return m;
  }
  patch(material, opts = {}) {
    if (!this.loaded) { this.early.push(() => this.patch(material, opts)); return material; }
    if (this._patch) { try { return this._patch(material, opts, this.G) || material; } catch (e) { console.warn('[mat] patch failed', material?.name, e); } } return material;
  }
  build(name, opts) {
    // Asked before init(): hand out a plain material now and fill the same object in later.
    if (!this.loaded) { const m = new THREE.MeshStandardMaterial({ name, color: 0x8a7a66, roughness: 0.85 }); this.early.push(() => this.fill(m, name, opts)); return m; }
    const def = this.defs[name], o = { ...def?.opts, ...opts }, physical = o.clearcoat || o.iridescence;
    return this.fill(this.fallback ? new THREE.MeshBasicMaterial() : physical ? new THREE.MeshPhysicalMaterial() : new THREE.MeshStandardMaterial(), name, opts);
  }
  fill(m, name, opts) {
    let def = this.defs[name]; if (!def) { if (!this.failed.has(name)) { this.failed.add(name); console.warn(`[mat] unknown material "${name}"`); } def = { tile: 2, avg: { col: [0.3, 0.27, 0.23], rough: 0.85, metal: 0 }, files: { col: null, nrm: null, arm: null } }; }
    const o = { kit: true, ...def.opts, ...opts }, set = this.set(name, def), basic = m.isMeshBasicMaterial;
    m.name = name; m.color.set(0xffffff); if (def.color) m.color.setRGB(...def.color); if (o.color !== undefined) m.color.multiply(tone(o.color)); else if (basic) m.color.multiplyScalar(0.5);
    if (!basic) {
      const n = (def.normalScale ?? 1) * (o.normalScale ?? 1); m.normalScale.set(n, def.topDown ? -n : n);
      m.roughness = (def.roughness ?? 1) * (o.roughness ?? 1); m.metalness = (def.metalness ?? 1) * (o.metalness ?? 1);
    }
    for (const k of DIRECT) if (o[k] !== undefined) { if (COLORS.has(k)) m[k]?.copy?.(tone(o[k])); else m[k] = o[k]; }
    // mapping: UVs are metres unless uv01 says otherwise
    const tile = (o.tile ?? def.tile ?? 2) * (o.scale ?? 1), rep = def.uv === 'sheet' ? 1 : (typeof o.uv01 === 'number' ? o.uv01 : 1) / tile, down = def.uv !== 'sheet' && !o.vUp && !o.triplanar;
    const u = { rep, repV: down ? -rep : rep, off: o.offset || [0, 0], rot: o.rotation || 0 }, user = { m, u, key: `${u.rep},${u.repV},${u.off},${u.rot}`, basic };
    const po = {}; for (const k in o) if (!OWN.has(k) && !DIRECT.includes(k)) po[k] = o[k];
    if (po.triplanar === true) po.triplanar = 1 / tile;
    if (po.detail === undefined && def.detail !== undefined) po.detail = def.detail;
    if (po.detailScale === undefined) po.detailScale = tile / 0.45; // micro relief repeats every 45 cm whatever the tile
    set.users.add(user); this.assign(set, user);
    m.userData.surface = def.surface || 'stone'; m.userData.library = name; m.userData.rtColor = this.average(name).color.map((c, i) => c * m.color.toArray()[i]);
    if (basic) m.needsUpdate = true; else this.patch(m, po);
    if (opts.unique) m.addEventListener('dispose', () => set.users.delete(user));
    this.load(set); return m;
  }

  // ------------------------------------------------------------------------------------------------ textures
  set(name, def) { let s = this.sets.get(name); if (!s) this.sets.set(name, s = new TextureSet(name, def)); return s; }
  /** Point a material at the maps its set has now. Placeholders and real maps have the same shape, so the program stays. */
  assign(set, user) {
    const { m, u, key, basic } = user, view = (which) => {
      const t = set.current(which), vs = (t.__views ||= new Map()); let v = vs.get(key);
      if (!v) { const sv = t.source.version; v = vs.size ? t.clone() : t; t.source.version = sv; v.repeat.set(u.rep, u.repV); v.offset.set(u.off[0], u.off[1]); v.rotation = u.rot; if (v !== t && t.isDataTexture) v.needsUpdate = true; vs.set(key, v); } // clones share the GPU texture
      return v;
    };
    m.map = view('col'); if (basic) return;
    m.normalMap = view('nrm'); m.roughnessMap = m.metalnessMap = m.aoMap = view('arm');
  }
  load(set) {
    if (set.promise) return set.promise; const gen = ++set.gen; set.state = 'loading';
    return (set.promise = Promise.all(MAPS.map(async (k) => {
      const f = set.files[k]; if (!f) return; const t = await this.file(f, k === 'col'); if (!t || gen !== set.gen) return;
      await new Promise((done) => { this.queue.push({ set, k, t, gen, done }); if (this.G.harness) this.drain(Infinity); });
    })).then(() => { if (gen === set.gen) set.state = 'ready'; return set; }));
  }
  /** One texture file -> our own Texture (or null when it does not exist). G.assets downloads and decodes, so the chapter preload and this library share one copy. */
  file(name, srgb) {
    let p = this.files.get(name); if (p) return p;
    p = (async () => {
      let src = null; const A = this.G.assets;
      if (A?.texture && !this.stale.has(name)) { const h = A.texture(name, { srgb }); await h; if (!h.placeholder && !h.isDataTexture) src = h; }
      else { const L = await this.loader(), r = await fetch(BASE + name + '.ktx2'); if (!r.ok) throw new Error('HTTP ' + r.status); src = await new Promise((ok, no) => r.arrayBuffer().then((b) => L.parse(b, ok, no), no)); }
      if (!src) throw new Error('missing');
      const t = new THREE.CompressedTexture(src.mipmaps.slice(), src.mipmaps[0].width, src.mipmaps[0].height, src.format, src.type); let drop = 0; if (!A) while (t.mipmaps.length - drop > 3 && Math.max(t.mipmaps[drop].width, t.mipmaps[drop].height) > this.maxSize) drop++; // texture quality: keep the largest levels out of video memory
      if (drop) { t.mipmaps.splice(0, drop); t.source = new THREE.Source({ width: t.mipmaps[0].width, height: t.mipmaps[0].height }); }
      t.name = name; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = t.mipmaps.length > 1 ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = this.anisotropy; t.generateMipmaps = false;
      t.userData = { bytes: gpuBytes(t) }; t.needsUpdate = true; return t;
    })().catch((e) => { if (!this.failed.has(name)) { this.failed.add(name); console.warn(`[mat] texture ${name}: ${e?.message || e}`); } this.files.delete(name); return null; });
    this.files.set(name, p); return p;
  }
  /** Our own decoder, for a context that was lost or a page without G.assets. */
  async loader() {
    if (this.G.assets?.ktx) return this.G.assets.ktx;
    return (this._loader ||= import('three/addons/loaders/KTX2Loader.js').then(({ KTX2Loader }) => {
      const l = new KTX2Loader().setTranscoderPath(TRANSCODER).setWorkerLimit(2), r = this.G.render?.renderer, f = this.G.settings?.gpu?.formats, gl = document.createElement('canvas').getContext('webgl2'), h = (n) => !!gl?.getExtension(n);
      if (r) l.detectSupport(r); else l.workerConfig = f ? { ...f } : { astcSupported: h('WEBGL_compressed_texture_astc'), astcHDRSupported: false, etc1Supported: h('WEBGL_compressed_texture_etc1'), etc2Supported: h('WEBGL_compressed_texture_etc'), dxtSupported: h('WEBGL_compressed_texture_s3tc'), bptcSupported: h('EXT_texture_compression_bptc'), pvrtcSupported: false };
      gl?.getExtension('WEBGL_lose_context')?.loseContext(); return l;
    }));
  }
  /** Hand finished textures to the GPU, a few per frame so arrival never hitches. */
  drain(budget) {
    const r = this.G.render?.renderer;
    while (this.queue.length && budget > 0) {
      const { set, k, t, gen, done } = this.queue.shift(); if (gen !== set.gen) { done(); continue; }
      set.tex[k] = t; set.bytes += t.userData.bytes; for (const u of set.users) this.assign(set, u);
      if (!t.userData.up) { budget -= t.userData.bytes; if (r?.initTexture) try { r.initTexture(t); t.userData.up = true; for (const m of t.mipmaps) m.data = null; } catch (e) { console.warn('[mat] upload', t.name, e.message); } } // the GPU has it: drop the copy in memory
      done();
    }
  }
  update() { if (this.queue.length) this.drain(UPLOAD_BYTES); if (this.gone.size && ++this.tick % 120 === 0) this.wake(this.G.scene); }

  textures(name) { const d = this.defs[name]; if (!d) return Promise.reject(new Error('unknown material ' + name)); return this.load(this.set(name, d)).then((s) => ({ col: s.current('col'), nrm: s.current('nrm'), arm: s.current('arm') })); }
  preload(names) { return Promise.all((names || this.names).filter((n) => this.defs[n]).map((n) => this.load(this.set(n, this.defs[n])))); }
  ready(names) { return names ? this.preload([].concat(names)) : Promise.all([...this.sets.values()].map((s) => s.promise)); }
  /** Give the video memory of one material back. It keeps working in its average colour until preload(name). */
  evict(name, dead = false) { // dead: the graphics context is gone and took the textures with it, deleting them again would only raise an error in the new one
    const s = this.sets.get(name); if (!s) return; s.gen++; const old = MAPS.map((k) => s.tex[k]).filter(Boolean); s.tex = { col: null, nrm: null, arm: null }; s.promise = null; s.state = 'idle'; s.bytes = 0; for (const u of s.users) this.assign(s, u);
    for (const t of old) { if ([...this.sets.values()].some((q) => MAPS.some((k) => q.tex[k] === t))) continue; if (!dead) for (const v of t.__views?.values() || [t]) v.dispose(); this.files.delete(t.name); this.stale.add(t.name); }
  }
  /** Names of the library materials anything under `root` wears, seen or not. */
  worn(root, out = new Set()) { root.traverse((o) => { const m = o.material; if (Array.isArray(m)) { for (const q of m) if (q.userData.library) out.add(q.userData.library); } else if (m?.userData?.library) out.add(m.userData.library); }); return out; }
  /** A chapter is left behind: evict the materials all of whose files are among `files` and that nothing in the world wears. They come back by themselves when asked for, or worn, again. Returns bytes. */
  sweep(root, files) { const F = new Set(files), live = this.worn(root); let n = 0; for (const s of this.sets.values()) if (s.state === 'ready' && !live.has(s.name) && MAPS.every((k) => !s.files[k] || F.has(s.files[k])) && MAPS.some((k) => s.files[k])) { n += s.bytes; this.evict(s.name); this.gone.add(s.name); } return n; }
  wake(root) { for (const n of this.worn(root)) if (this.gone.has(n)) this.back(n); }
  back(n) { if (this.gone.delete(n)) { const s = this.sets.get(n); if (s && !s.promise) this.load(s); } }
  /** Fetch every live texture again, past G.assets, whose copy has been given up by now (graphics context lost). Comes from the HTTP cache. */
  reload() { const live = [...this.sets.values()].filter((s) => s.promise).map((s) => s.name); for (const n of live) this.evict(n, true); return this.preload(live); }

  debugState() {
    let mb = 0, ready = 0, loading = 0; for (const s of this.sets.values()) { mb += s.bytes; if (s.state === 'ready') ready++; else if (s.state === 'loading') loading++; }
    return { materials: this.cache.size, sets: this.sets.size, ready, loading, gpuMB: +(mb / 1e6).toFixed(1), maxSize: this.maxSize, unlit: this.fallback, failed: [...this.failed] };
  }
}
