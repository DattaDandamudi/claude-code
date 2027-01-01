// G.settings: every option in the game, declared once. The settings screen is generated from `schema`.
//
//   G.settings.get('graphics.bloom')      canonical keys are '<group>.<name>'. A bare unique name ('bloom') or a listed alias also works.
//   G.settings.set('graphics.rt', 2)      validates, clamps, persists, emits 'settings:changed' {key,value,prev,apply}
//   G.settings.on('audio.master', fn)     fn(value, key) now and on every change; returns off(). '*' or 'audio.*' listen to a group (no initial call)
//   get('quality') is always one of low|medium|high|ultra|cinematic, whatever 'auto' or 'custom' stand for
//   G.settings.schema                     [{key,group,section,type,default,min,max,step,options,unit,label,help,apply:'live'|'reload',when}]
//   G.settings.all                        plain copy of every value      .quality() graphics values without the prefix, preset resolved
//   G.settings.reset(key|group|undefined) .gpu {renderer,vendor,tier,mobile,software,maxTexture,formats}  .needsReload (bool)
// Choosing a preset writes the options that belong to it; touching one of those afterwards turns the preset to 'custom'
// (`basePreset` keeps the last named one, for internals such as sample counts that are not exposed).
// Emits: settings:changed {key,value,prev,apply,bulk}   settings:applied {keys,preset}   (once, after a preset or reset wrote several keys)

const STORE = 'vajra.settings', VERSION = 1;
export const PRESET_NAMES = ['low', 'medium', 'high', 'ultra', 'cinematic'];

/** What each preset means, in PRESET_NAMES order. Keys here are the ones a preset owns. */
export const PRESETS = {
  resolutionCap: [1080, 1440, 2160, 2160, 2160], renderScale: [0.6, 0.67, 0.75, 0.85, 1], dynamicRes: [true, true, true, true, false], targetFps: [30, 60, 60, 60, 30],
  textureMax: [1024, 2048, 2048, 2048, 4096], anisotropy: [2, 4, 8, 16, 16], shadows: [1, 2, 3, 4, 4], rt: [0, 0, 1, 2, 3], reflections: [1, 2, 2, 3, 3], ao: [1, 1, 1, 1, 1], volumetrics: [1, 2, 2, 3, 3],
  clouds: [1, 1, 2, 3, 3], water: [1, 2, 2, 2, 2], foliageDensity: [0.25, 0.45, 0.7, 1, 1.3], drawDistance: [0.6, 0.8, 1, 1.25, 1.5], particles: [0.4, 0.7, 1, 1.25, 1.5], motionBlur: [0, 1, 1, 1, 1], dof: [false, false, true, true, true], flares: [false, true, true, true, true],
};

const R = (min, max, step, d, x) => ({ type: 'range', min, max, step, default: d, ...x });
const B = (d, x) => ({ type: 'bool', default: d, ...x });
const E = (options, d, x) => ({ type: 'enum', options, default: d, ...x });
const J = (d, x) => ({ type: 'json', default: d, ...x });
const LEVELS = [0, 1, 2, 3], reload = { apply: 'reload' };

// group -> section -> name -> definition
const DEFS = {
  general: { language: { language: E(['en', 'hi'], 'en'), voiceLanguage: E(['text', 'en', 'hi'], 'text') } }, // 'text' follows the text language
  graphics: {
    display: {
      preset: E(['auto', ...PRESET_NAMES, 'custom'], 'auto'), resolutionCap: E([720, 1080, 1440, 1800, 2160], 2160, { unit: 'p' }), renderScale: R(0.4, 1, 0.01, 0.75, { unit: '%' }),
      dynamicRes: B(true), targetFps: E([30, 60, 90, 120], 60, { unit: 'fps' }), fov: R(38, 70, 1, 50, { unit: '°' }), brightness: R(0.6, 1.5, 0.01, 1), contrast: R(0.8, 1.25, 0.01, 1),
    },
    quality: {
      textureMax: E([512, 1024, 2048, 4096], 2048), anisotropy: E([1, 2, 4, 8, 16], 8), shadows: E([0, 1, 2, 3, 4], 3), rt: E(LEVELS, 1), reflections: E(LEVELS, 2), ao: E([0, 1], 1),
      volumetrics: E(LEVELS, 2), clouds: E(LEVELS, 2), water: E(LEVELS, 2), foliageDensity: R(0, 1.5, 0.05, 0.7, reload), drawDistance: R(0.5, 1.5, 0.05, 1), particles: R(0.1, 1.5, 0.05, 1),
    },
    // 1 is the look as graded; these scale it
    camera: { motionBlur: R(0, 1.5, 0.05, 1), dof: B(true), bloom: R(0, 1.5, 0.05, 1), flares: B(true), filmGrain: R(0, 1.5, 0.05, 1), chromaticAberration: R(0, 1.5, 0.05, 1), vignette: R(0, 1.5, 0.05, 1), sharpen: R(0, 1, 0.05, 0.35) },
  },
  audio: {
    levels: { master: R(0, 1, 0.01, 0.9), music: R(0, 1, 0.01, 0.75), sfx: R(0, 1, 0.01, 0.9), ambience: R(0, 1, 0.01, 0.8), voice: R(0, 1, 0.01, 1), ui: R(0, 1, 0.01, 0.7) },
    output: { range: E(['wide', 'normal', 'night'], 'normal'), mono: B(false), muteOnBlur: B(true) },
  },
  controls: {
    look: {
      sensitivity: R(0.1, 3, 0.05, 1), padSensitivity: R(0.1, 3, 0.05, 1), touchSensitivity: R(0.1, 3, 0.05, 1), aimSensitivity: R(0.2, 1.5, 0.05, 0.65), invertX: B(false), invertY: B(false),
      deadZone: R(0.02, 0.4, 0.01, 0.14), responseCurve: E(['linear', 'smooth', 'sharp'], 'smooth'), swapSticks: B(false), vibration: R(0, 1, 0.05, 1),
    },
    actions: { sprintMode: E(['hold', 'toggle'], 'hold'), guardMode: E(['hold', 'toggle'], 'hold'), aimMode: E(['hold', 'toggle'], 'hold'), aimAssist: R(0, 1, 0.05, 0.4) },
    bindings: { keyMap: J({}), padMap: J({}) }, // overrides only: {action:['KeyF','Mouse2',null]}; defaults live in core/input.js
    touch: { touchLayout: J({ scale: 1, opacity: 0.7, leftHanded: false, offsets: {}, offsetsTall: {} }), touchAuto: B(true) },
  },
  gameplay: {
    play: { difficulty: E(['katha', 'kshatriya', 'tapas'], 'kshatriya'), lockOn: E(['toggle', 'hold', 'auto'], 'toggle'), autoLock: B(true), hitStop: R(0, 1, 0.05, 1), cameraFollow: R(0, 1, 0.05, 0.6), tutorials: B(true) },
  },
  accessibility: {
    text: { subtitles: B(true), subtitleSize: R(0.8, 2, 0.05, 1), subtitleBackground: R(0, 1, 0.05, 0.45), speakerNames: B(true), captions: B(false) },
    hud: { hudScale: R(0.75, 1.75, 0.05, 1), hudHide: B(false), highContrast: B(false), enemyOutline: B(false), colorVision: E(['none', 'protan', 'deutan', 'tritan'], 'none'), colorVisionStrength: R(0, 1, 0.05, 1, { when: (g) => g('colorVision') !== 'none' }) },
    motion: { cameraShake: R(0, 1, 0.05, 1), headBob: R(0, 1, 0.05, 0.6), flashLimit: B(false), reducedMotion: B(false) },
    assist: { holdToTap: B(false), damageTaken: R(0.1, 1, 0.05, 1), parryWindow: R(1, 3, 0.1, 1), slowdown: R(0.5, 1, 0.05, 1) },
  },
};

export const SCHEMA = [];
for (const group in DEFS) for (const section in DEFS[group]) for (const name in DEFS[group][section]) {
  const key = `${group}.${name}`, d = DEFS[group][section][name];
  SCHEMA.push({ key, name, group, section, apply: 'live', label: `settings.${key}`, help: `settings.${key}.help`, optionLabel: d.type === 'enum' ? `settings.opt.${name}` : undefined, ...d });
}
const BY_KEY = new Map(SCHEMA.map((s) => [s.key, s]));
const ALIAS = new Map(Object.entries({
  preset: 'graphics.preset', outputcap: 'graphics.resolutionCap', volumetric: 'graphics.volumetrics', texturesize: 'graphics.textureMax', grassdensity: 'graphics.foliageDensity', raytracing: 'graphics.rt', textures: 'graphics.textureMax', maxtexture: 'graphics.textureMax', scale: 'graphics.renderScale',
  resolution: 'graphics.resolutionCap', foliage: 'graphics.foliageDensity', grain: 'graphics.filmGrain', ca: 'graphics.chromaticAberration', gamma: 'graphics.brightness', fps: 'graphics.targetFps',
  volume: 'audio.master', 'audio.vo': 'audio.voice', vo: 'audio.voice', 'audio.ambient': 'audio.ambience', ambient: 'audio.ambience', 'audio.dialogue': 'audio.voice', 'audio.volume': 'audio.master', 'audio.effects': 'audio.sfx',
  lang: 'general.language', voicelang: 'general.voiceLanguage', 'audio.voicelanguage': 'general.voiceLanguage', rumble: 'controls.vibration', shake: 'accessibility.cameraShake', screenshake: 'accessibility.cameraShake', photosensitivity: 'accessibility.flashLimit', photosensitive: 'accessibility.flashLimit',
  colorblind: 'accessibility.colorVision', colourvision: 'accessibility.colorVision', colorfilter: 'accessibility.colorVision', colorvisionfilter: 'accessibility.colorVision', colourvisionstrength: 'accessibility.colorVisionStrength', 'graphics.colorvision': 'accessibility.colorVision',
  subtitlebg: 'accessibility.subtitleBackground', hitstopstrength: 'gameplay.hitStop', damageassist: 'accessibility.damageTaken', parryassist: 'accessibility.parryWindow', mousesensitivity: 'controls.sensitivity', highcontrastenemies: 'accessibility.enemyOutline', deadzone: 'controls.deadZone',
}));
for (const s of SCHEMA) { const k = s.name.toLowerCase(); if (!ALIAS.has(k)) ALIAS.set(k, s.key); ALIAS.set(s.key.toLowerCase(), s.key); }
/** Canonical key for a loose one, or null. */
export function resolveKey(k) {
  if (BY_KEY.has(k)) return k;
  const l = String(k).toLowerCase().replace(/^(settings|gfx|a11y|access|video)\./, (m) => (m === 'gfx.' || m === 'video.' ? 'graphics.' : m === 'settings.' ? '' : 'accessibility.'));
  return ALIAS.get(l) ?? ALIAS.get(l.slice(l.lastIndexOf('.') + 1)) ?? null;
}

const clone = (v) => (v && typeof v === 'object' ? JSON.parse(JSON.stringify(v)) : v);
/** Force any value into what the definition allows; undefined when hopeless. */
export function coerce(def, v) {
  if (v === undefined || v === null) return undefined;
  if (def.type === 'bool') return typeof v === 'string' ? !/^(0|false|off|no|)$/i.test(v) : !!v;
  if (def.type === 'range') { if (typeof v === 'boolean') v = v ? def.default || def.max : def.min; v = +v; if (!Number.isFinite(v)) return undefined; v = Math.min(def.max, Math.max(def.min, v)); return +(Math.round((v - def.min) / def.step) * def.step + def.min).toFixed(4); }
  if (def.type === 'enum') {
    if (def.options.includes(v)) return v;
    const hit = def.options.find((o) => String(o) === String(v)); if (hit !== undefined) return hit;
    if (typeof def.options[0] === 'number' && typeof v !== 'object') { if (typeof v === 'boolean') return v ? def.default : def.options[0]; const n = +v; if (Number.isFinite(n)) return def.options.reduce((a, b) => (Math.abs(b - n) < Math.abs(a - n) ? b : a)); }
    return undefined;
  }
  return typeof v === 'object' ? clone(v) : undefined;
}

let GPU = null;
const SOFT = /swiftshader|llvmpipe|softpipe|basic render|software/i;
/** Look at the graphics hardware once, through a throwaway context. */
export function probeGpu() {
  if (GPU) return GPU;
  const nav = globalThis.navigator || {}, ua = nav.userAgent || '';
  const g = { renderer: '', vendor: '', maxTexture: 0, webgl2: false, formats: {}, mobile: /Android|iPhone|iPad|iPod|Mobile/i.test(ua) || (/Macintosh/.test(ua) && nav.maxTouchPoints > 1), software: false, memory: nav.deviceMemory || 0, cores: nav.hardwareConcurrency || 0, tier: 1 };
  try {
    const cv = typeof OffscreenCanvas !== 'undefined' && !/^((?!chrome|android).)*safari/i.test(ua) ? new OffscreenCanvas(4, 4) : document.createElement('canvas');
    const gl = cv.getContext('webgl2', { powerPreference: 'high-performance' });
    if (gl) {
      const dbg = gl.getExtension('WEBGL_debug_renderer_info'), has = (n) => !!gl.getExtension(n), astc = gl.getExtension('WEBGL_compressed_texture_astc');
      g.webgl2 = true; g.renderer = String(gl.getParameter(dbg ? dbg.UNMASKED_RENDERER_WEBGL : gl.RENDERER) || ''); g.vendor = String(gl.getParameter(dbg ? dbg.UNMASKED_VENDOR_WEBGL : gl.VENDOR) || '');
      g.maxTexture = gl.getParameter(gl.MAX_TEXTURE_SIZE); g.maxDrawBuffers = gl.getParameter(gl.MAX_DRAW_BUFFERS); g.floatTargets = has('EXT_color_buffer_float'); g.floatLinear = has('OES_texture_float_linear');
      g.formats = { astcSupported: !!astc, astcHDRSupported: !!astc?.getSupportedProfiles?.().includes('hdr'), etc1Supported: has('WEBGL_compressed_texture_etc1'), etc2Supported: has('WEBGL_compressed_texture_etc'), dxtSupported: has('WEBGL_compressed_texture_s3tc'), bptcSupported: has('EXT_texture_compression_bptc'), pvrtcSupported: has('WEBGL_compressed_texture_pvrtc') };
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    }
  } catch { /* no WebGL: tier 0 */ }
  g.software = SOFT.test(g.renderer); g.tier = guessTier(g);
  return (GPU = g);
}
/** 0 low .. 3 ultra. Cinematic is never picked automatically. */
export function guessTier(g) {
  const r = g.renderer; let t;
  if (g.webgl2 === false || g.software || SOFT.test(r)) return 0;
  const num = (re) => { const m = re.exec(r); return m ? +m[1] : 0; };
  const rtx = num(/RTX\s*(?:A|PRO\s*)?(\d{4})/i), gtx = num(/GTX\s*(\d{3,4})/i), rx = num(/RX\s*(\d{3,4})/i), arc = num(/Arc.*?[AB](\d{3})/i), adreno = num(/Adreno.*?(\d{3})/i), mali = num(/Mali-G(\d{2,3})/i);
  if (rtx) { const tier = rtx % 100, gen = Math.floor(rtx / 1000); t = (tier >= 80 && gen >= 3) || (tier >= 70 && gen >= 4) ? 3 : rtx < 2060 ? 1 : 2; if (/laptop|mobile|max-q/i.test(r) && t === 3 && tier < 80) t = 2; }
  else if (gtx) t = gtx >= 1660 || gtx === 1080 || gtx === 1070 ? 2 : gtx >= 960 ? 1 : 0;
  else if (rx) t = rx >= 9000 || rx >= 7800 || (rx >= 6800 && rx < 7000) ? 3 : rx >= 6600 || rx >= 5700 ? 2 : 1; // RX 5xx polaris -> 1
  else if (arc) t = arc >= 570 ? 2 : 1;
  else if (/Apple M\d+ (Max|Ultra)/i.test(r)) t = 3; else if (/Apple M(\d+) Pro/i.test(r)) t = 2; else if (/Apple M(\d+)/i.test(r)) t = num(/Apple M(\d+)/i) >= 3 ? 2 : 1;
  else if (/Apple/i.test(r)) t = 1; // Safari hides the model
  else if (adreno) t = adreno >= 730 ? 1 : 0; else if (mali) t = mali >= 710 && mali < 1000 ? 1 : 0; else if (/Xclipse|Immortalis/i.test(r)) t = 1;
  else if (/Intel|UHD|Iris|HD Graphics|Radeon(\(TM\))? (Vega|Graphics|\d{3}M)|Vega/i.test(r)) t = 0; else if (/NVIDIA|Quadro|GeForce/i.test(r)) t = 1; else t = 1;
  if (g.mobile) t = Math.min(t, 1);
  if (g.maxTexture && g.maxTexture < 8192) t = 0;
  if (g.memory && g.memory <= 4) t = Math.max(0, t - 1);
  if (g.cores && g.cores <= 2) t = Math.max(0, t - 1);
  return t;
}

export default class Settings {
  static id = 'settings';
  constructor(G) {
    this.G = G; this.schema = SCHEMA; this.values = {}; this.subs = new Map(); this.needsReload = false; this._warned = new Set(); this._timer = 0;
    for (const s of SCHEMA) this.values[s.key] = clone(s.default);
    this.gpu = probeGpu(); this.basePreset = PRESET_NAMES[this.gpu.tier]; this._persist = !G.harness || G.params?.get('persist') === '1';
    const v = this.values, nav = globalThis.navigator || {};
    if (/^hi\b/i.test(nav.language || '')) v['general.language'] = 'hi';
    try { if (matchMedia('(prefers-reduced-motion: reduce)').matches) { v['accessibility.reducedMotion'] = true; v['accessibility.cameraShake'] = 0.2; v['accessibility.headBob'] = 0; v['graphics.motionBlur'] = 0; } if (matchMedia('(prefers-contrast: more)').matches) v['accessibility.highContrast'] = true; } catch { /* not a browser */ }
    if (this.gpu.mobile) v['controls.aimAssist'] = 0.8;
    this._bundle(this.basePreset); v['graphics.preset'] = 'auto'; this._defaults = clone(v);
    if (this._persist) this._read();
    this._fromUrl(G.params);
  }
  _read() {
    let d; try { d = JSON.parse(localStorage.getItem(STORE) || 'null'); } catch { return; }
    if (!d || typeof d !== 'object' || !d.values) return;
    // An automatic or named preset is re-derived, so better defaults in a later version reach old saves.
    const p = d.values['graphics.preset'] ?? 'auto'; if (p !== 'custom') { this.basePreset = p === 'auto' ? PRESET_NAMES[this.gpu.tier] : PRESET_NAMES.includes(p) ? p : 'medium'; this._bundle(this.basePreset); } else if (PRESET_NAMES.includes(d.basePreset)) this.basePreset = d.basePreset;
    for (const k in d.values) { const def = BY_KEY.get(k); if (!def || (p !== 'custom' && def.group === 'graphics' && def.name in PRESETS)) continue; const c = coerce(def, d.values[k]); if (c !== undefined) this.values[k] = c; }
  }
  _fromUrl(params) {
    if (!params) return;
    const q = params.get('q'); if (q && [...PRESET_NAMES, 'auto'].includes(q)) { this.basePreset = q === 'auto' ? PRESET_NAMES[this.gpu.tier] : q; this._bundle(this.basePreset); this.values['graphics.preset'] = q; }
    for (const kv of (params.get('set') || '').split(',')) { const i = kv.indexOf('='); if (i < 1) continue; const k = resolveKey(kv.slice(0, i)); if (!k) continue; const c = coerce(BY_KEY.get(k), kv.slice(i + 1)); if (c !== undefined) this.values[k] = c; }
    const l = params.get('lang'); if (l === 'en' || l === 'hi') this.values['general.language'] = l;
  }
  _bundle(name, changed) {
    const i = Math.max(0, PRESET_NAMES.indexOf(name));
    for (const n in PRESETS) { const k = 'graphics.' + n, v = PRESETS[n][i]; if (this.values[k] !== v) { changed?.push([k, this.values[k]]); this.values[k] = v; } }
  }
  get(k) {
    const v = this.values[k]; if (v !== undefined) return v; if (k === 'quality' || k === 'graphics.quality') return this.basePreset; // always a named preset, never 'auto' or 'custom'
    const c = resolveKey(k); if (c) return this.values[c];
    if (!this._warned.has(k)) { this._warned.add(k); console.debug(`[settings] unknown key "${k}"`); }
    return undefined;
  }
  def(k) { return BY_KEY.get(resolveKey(k)); }
  set(k, value) {
    const key = /^(graphics\.)?quality$/.test(k) ? 'graphics.preset' : resolveKey(k); if (!key) { console.warn(`[settings] unknown key "${k}"`); return undefined; }
    const def = BY_KEY.get(key), v = coerce(def, value), prev = this.values[key]; if (v === undefined || (def.type !== 'json' && v === prev)) return prev;
    if (key === 'graphics.preset') {
      const changed = []; this.values[key] = v;
      if (v !== 'custom') { this.basePreset = v === 'auto' ? PRESET_NAMES[this.gpu.tier] : v; this._bundle(this.basePreset, changed); }
      for (const [ck, cp] of changed) this._emit(ck, cp, true);
      this._emit(key, prev, false); this.G.events?.emit('settings:applied', { keys: [key, ...changed.map((c) => c[0])], preset: v });
    } else {
      this.values[key] = v; this._emit(key, prev, false);
      if (def.group === 'graphics' && def.name in PRESETS && this.values['graphics.preset'] !== 'custom') { const p = this.values['graphics.preset']; this.values['graphics.preset'] = 'custom'; this._emit('graphics.preset', p, true); }
    }
    this._save(); return v;
  }
  toggle(k) { const d = this.def(k); return d?.type === 'bool' ? this.set(k, !this.get(k)) : d?.type === 'enum' ? this.set(k, d.options[(d.options.indexOf(this.get(k)) + 1) % d.options.length]) : undefined; }
  _emit(key, prev, bulk) {
    const value = this.values[key], def = BY_KEY.get(key); if (def.apply === 'reload') this.needsReload = true;
    this.G.events?.emit('settings:changed', { key, value, prev, apply: def.apply, bulk });
    for (const id of [key, def.group + '.*', '*']) { const s = this.subs.get(id); if (s) for (const fn of [...s]) try { fn(value, key); } catch (e) { console.error('[settings]', e); } }
  }
  on(k, fn) {
    const wild = k === '*' || k.endsWith('.*'), id = wild ? k : resolveKey(k); if (!id) { console.warn(`[settings] unknown key "${k}"`); return () => {}; }
    let s = this.subs.get(id); if (!s) this.subs.set(id, (s = new Set())); s.add(fn); if (!wild) fn(this.values[id], id);
    return () => s.delete(fn);
  }
  reset(what) {
    const keys = [], one = what && !DEFS[what] ? resolveKey(what) : null, touched = [];
    for (const s of SCHEMA) if (!what || s.group === what || s.key === one) keys.push(s.key);
    if (!one && (!what || what === 'graphics')) this.basePreset = PRESET_NAMES[this.gpu.tier];
    for (const k of keys) { const prev = this.values[k], v = clone(this._defaults[k]); if (JSON.stringify(prev) !== JSON.stringify(v)) { this.values[k] = v; touched.push([k, prev]); } }
    for (const [k, p] of touched) this._emit(k, p, touched.length > 1);
    if (touched.length) this.G.events?.emit('settings:applied', { keys: touched.map((t) => t[0]), preset: this.values['graphics.preset'] });
    this._save();
  }
  get all() { return clone(this.values); }
  quality() { const o = { preset: this.basePreset }; for (const s of SCHEMA) if (s.group === 'graphics' && s.name !== 'preset') o[s.name] = this.values[s.key]; return o; }
  /** Should option s be shown given the others? */
  visible(s) { return !s.when || !!s.when((n) => this.get(n)); }
  get voiceLanguage() { const v = this.values['general.voiceLanguage']; return v === 'text' ? this.values['general.language'] : v; }
  _save() { if (!this._persist) return; clearTimeout(this._timer); this._timer = setTimeout(() => this.flush(), 250); }
  flush() { if (!this._persist) return false; try { localStorage.setItem(STORE, JSON.stringify({ v: VERSION, basePreset: this.basePreset, values: this.values })); return true; } catch { return false; } }
  init() { try { addEventListener('pagehide', () => this.flush()); } catch { /* not a browser */ } }
  debugState() { return { preset: this.values['graphics.preset'], base: this.basePreset, gpu: this.gpu.renderer.slice(0, 60), tier: this.gpu.tier }; }
}
