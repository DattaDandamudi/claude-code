// The renderer core. G.render = Pipeline.  Contract: docs/ARCHITECTURE.md, "Render pipeline". Everything a pass author needs is on this page.
//
// FRAME ORDER  pre -> shadow -> opaque -> water -> lighting -> atmosphere -> transparent -> taa -> post
// LAYERS       0 opaque (G-buffer) | 1 transparent, forward into hdr | 2 water (drawn by the water pass) | 3 casts shadows only | 30 lights (moved there automatically)
//              Transparent or unpatchable materials found on layer 0 are moved to layer 1. Standard/Physical/Basic materials are patched on sight.
//
// ctx (one object, reused every frame; optional inputs are nulled at frame start)
//   renderer camera G q dt frame time  cut (camera jumped: drop your history)  resized (render size changed this frame)
//   res outRes (Vector2)  jitter (Vector2, uv units)
//   color normalRough velocity specF depth   G-buffer textures.  gbuffer: the MRT render target itself (stage water draws into it)
//   linDepth depthPrev                       R32F view distance in metres, this frame and last
//   sceneColor sceneDepth                    copies of colour (opaque direct+ambient, no specular IBL) and linDepth from before the water stage; call ctx.copyScene() first
//   hdr                                      texture holding the image so far. hdrRT: its render target (blend into it, never sample hdr meanwhile)
//   hdrTarget + swap()                       write hdrTarget while sampling hdr, then swap()
//   depthTo(rt, on)                          attach/detach the scene depth to a colour target for depth testing (never sample ctx.depth meanwhile, use linDepth)
//   hdrOut, outTarget + swapOut()            the same ping-pong at output size for stage 'post'
//   hdrPrev                                  last frame's resolved image before post (output size). Null on the first frame
//   viewMatrix projMatrix (unjittered) projMatrixJittered invProj invView viewProj invViewProj prevViewProj prevInvViewProj prevViewMatrix cameraPos
//   sun {dir,color,intensity,isMoon}  shadow {map,blockers,matrices,splits,texel,glsl,...}  env {tex,glsl,sh,state}  blueNoise noiseTex wetness exposureEstimate
//   ao reflection gi rtShadow bloom bloomStrength exposure grade overlay     set these; see passes/composite.js and passes/output.js
//   fs(material, target)                     full-screen draw with auto-bound samplers, see render/fullscreen.js
// Pipeline helpers: createRT(name,{size:'render'|'out'|[w,h],scale,type,format,filter,mips,count}) (resized and counted for you), createChain(name, n, opts), addPass(Class), drawScene(layer), await warm(object3D) (compile ahead), requestCut(), get(passId), debugView(name), debugState()
import * as THREE from 'three';
import { FullScreen, fsMaterial, AUTO } from './fullscreen.js';
import { FrameUBO, MAX_POINT, MAX_SPOT } from './glsl/frame.js';
import { ENV, SHADOW } from './glsl/common.js';
import { BLUE_NOISE_RG8, BLUE_NOISE_SIZE } from './glsl/bluenoise.js';
import { makeNoiseTextures } from './glsl/noise_textures.js';
import { LAYER, resolveQuality, DynamicRes } from './quality.js';
import { patch, isPatched, shared, initAttribDefaults, adoptSkeleton, depthMaterialFor, toStandard } from './materials/patch.js';
import { PASSES } from './passes/index.js';
import Env from './env.js';
import { multiDraw } from './multidraw.js';
export { LAYER };

const STAGES = ['pre', 'shadow', 'opaque', 'water', 'lighting', 'atmosphere', 'transparent', 'taa', 'post'];
const BYTES = { [THREE.UnsignedByteType]: 1, [THREE.HalfFloatType]: 2, [THREE.FloatType]: 4, [THREE.UnsignedIntType]: 4, [THREE.UnsignedInt5999Type]: 1 };
const CH = { [THREE.RGBAFormat]: 4, [THREE.RedFormat]: 1, [THREE.RGFormat]: 2 };
const halton = (i, b) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; };
const _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _q = new THREE.Quaternion(), _s = new THREE.Vector2(), BLACK = new THREE.Color(0, 0, 0);

export default class Pipeline {
  static id = 'render';
  constructor(G) {
    this.G = G; this.canvas = G.canvas;
    const r = this.renderer = new THREE.WebGLRenderer({ canvas: G.canvas, antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'high-performance', preserveDrawingBuffer: false });
    r.toneMapping = THREE.NoToneMapping; r.outputColorSpace = THREE.SRGBColorSpace; r.autoClear = false; r.info.autoReset = false; r.setClearColor(BLACK, 0); r.sortObjects = true; r.debug.checkShaderErrors = G.harness || G.params.has('gldebug');
    const gl = this.gl = r.getContext(); if (!gl.getExtension('EXT_color_buffer_float')) console.error('[render] EXT_color_buffer_float missing: nothing can be drawn without 32-bit float targets'); gl.getExtension('OES_texture_float_linear');
    // three leaves its pack buffer bound while an asynchronous read waits, and until then every direct read (photo mode's focus) fails with INVALID_OPERATION. It binds it again itself when the data is there.
    const later = r.readRenderTargetPixelsAsync; r.readRenderTargetPixelsAsync = (...a) => { const p = later.apply(r, a); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null); return p; };
    this.runs = multiDraw(r); // the browser has no multi-draw: batches sort their lists into runs
    this.stats = { calls: 0, triangles: 0, shadowCalls: 0, shadowTriangles: 0, cpuMs: 0 }; this.vram = { shadow: 0 }; this.rts = new Map(); this.passes = []; this.stage = {}; for (const s of STAGES) this.stage[s] = []; this.provides = { sky: false, fog: false };
    this.ubo = new FrameUBO(); this.ubo.init(gl); initAttribDefaults(gl); this.fsq = new FullScreen(r); this.env = new Env(this); this.drs = new DynamicRes(r);
    this.lights = []; this.scores = new Float32Array(256); this.heroLight = null; this.heroIndex = 0; this.off = new Set((G.params.get('off') || '').split(',').filter(Boolean)); this.view = G.params.get('view') || null; this.warned = new Set();
    this.size = { w: 0, h: 0, W: 0, H: 0 }; this.q = null; this.frame = 0; this.rebuild = false; this.cut = true; this.camPos = new THREE.Vector3(); this.camDir = new THREE.Vector3(); this.last = 0; this.failed = new Map();
    const M = () => new THREE.Matrix4(); this.m = { proj: M(), projJ: M(), invProj: M(), view: M(), invView: M(), vp: M(), ivp: M(), pvp: M(), pivp: M(), pview: M() }; this.jit = new THREE.Vector2(); this.pjit = new THREE.Vector2(); this.pcam = new THREE.Vector3(); this.pt = 0;
    const px = Uint8Array.from(atob(BLUE_NOISE_RG8), (c) => c.charCodeAt(0)); const bn = this.blueNoise = new THREE.DataTexture(px, BLUE_NOISE_SIZE, BLUE_NOISE_SIZE, THREE.RGFormat, THREE.UnsignedByteType); bn.wrapS = bn.wrapT = THREE.RepeatWrapping; bn.unpackAlignment = 1; bn.needsUpdate = true; bn.name = 'bluenoise';
    this.ctx = { renderer: r, camera: G.camera, G, q: null, dt: 0, frame: 0, time: 0, cut: true, resized: false, res: new THREE.Vector2(), outRes: new THREE.Vector2(), jitter: this.jit, fs: (m, t) => this.fs(m, t),
      swap: () => this.swap(), swapOut: () => this.swapOut(), copyScene: () => this.copyScene(), depthTo: (rt, on) => this.depthTo(rt, on), viewMatrix: this.m.view, projMatrix: this.m.proj, projMatrixJittered: this.m.projJ, invProj: this.m.invProj, invView: this.m.invView, viewProj: this.m.vp, invViewProj: this.m.ivp, prevViewProj: this.m.pvp, prevInvViewProj: this.m.pivp, prevViewMatrix: this.m.pview, cameraPos: this.camPos,
      sun: this.env.sun, shadow: { map: null, blockers: null, heroMap: null, matrices: [], splits: [], glsl: SHADOW }, env: { tex: null, glsl: ENV, sh: this.env.sh, state: this.env.state }, blueNoise: bn, noiseTex: null, wetness: 0, exposureEstimate: 1, hdrPrev: null };
    addEventListener('resize', () => { this.needSize = true; }); G.events.on('gl:restored', () => { this.rebuild = true; });
    G.events.on('settings:changed', () => { this.needQuality = true; }); // cuts: whoever jumps the camera says so, and a jump of more than 4 m in one frame is taken for one (beginFrame). Walking from one chapter into the next is not a cut, nor is a cutscene that glides in
  }
  // ---------------------------------------------------------------- set-up
  async init() {
    this.q = this.ctx.q = resolveQuality(this.G); this.env.interval = this.q.envInterval; this.env.init(this.q.envSize); this.ctx.env.tex = this.env.tex; this.tex = makeNoiseTextures(this.fsq); this.ctx.noiseTex = this.tex.noise.texture;
    const S = shared.uniforms; S.tNoise.value = this.tex.noise.texture; S.tDetail.value = this.tex.detail.texture; S.tEnv.value = this.env.tex;
    const dt = new THREE.DepthTexture(1, 1, THREE.UnsignedIntType); dt.compareFunction = THREE.LessEqualCompare; dt.minFilter = dt.magFilter = THREE.LinearFilter; this.lit = new THREE.WebGLRenderTarget(1, 1, { depthTexture: dt }); this.clearLit();
    this.computeSize(); this.createTargets();
    const mods = await Promise.all(PASSES.map(async ([id, path]) => { if (this.off.has(id)) return null; try { return (await import(new URL('./passes/' + path.replace('./', ''), import.meta.url).href)).default; } catch (e) { console.warn(`[render] pass ${id} not loaded: ${e.message}`); return null; } }));
    for (const C of mods) if (C) this.addPass(C);
    this.mLin = fsMaterial({ name: 'lin-depth', frag: 'void main() { fragColor = vec4(linearDepth(texture(tDepth, vUv).r)); }' });
    this.mCopy = fsMaterial({ name: 'copy', frag: 'uniform sampler2D tSrc; void main() { fragColor = texture(tSrc, vUv); }', uniforms: { tSrc: { value: null } } });
    // pixels no geometry touched: no colour, rotation-only velocity, so TAA and motion blur treat the sky correctly
    this.mBack = fsMaterial({ name: 'gbuffer-sky', outputs: 4, z: 1, depthTest: true, depthFunc: THREE.LessEqualDepth, frag: `void main() { vec2 uv = vUv + uJitter.xy; vec4 p = uPrevViewProj * vec4(uCamPos + mat3(uInvView) * vec3((uv * 2.0 - 1.0) * uClip.zw, -1.0) * uClip.y * 0.98, 1.0);
      fragColor = vec4(0.0); fragColor1 = vec4(0.0, 0.0, 1.0, 0.0); fragColor2 = vec4(uv - (p.xy / p.w * 0.5 + 0.5), 1.0, 4.0); fragColor3 = vec4(0.0); }` });
    if (this.G.params.get('testscene') === '1') { this.test = (await import('./debug/testscene.js')).default(this.G); await this.test.ready; }
    this.dv = (await import('./debug/views.js')).default(this);
  }
  /** 1x1 depth map without casters, bound while there is no shadow pass: three's own placeholder is never uploaded and fails validation. */
  clearLit() { const r = this.renderer, c = this.ctx.shadow, S = shared.uniforms; r.setRenderTarget(this.lit); r.clear(true, true, false); r.setRenderTarget(null); c.map = c.heroMap = S.tShadow.value = S.tHero.value = this.lit.depthTexture; S.tSkyVis.value ||= this.lit.depthTexture; }
  addPass(C) {
    const id = C.id || C.name; if (this.off.has(id) || this.passes.some((p) => p.__id === id)) return null; let p; try { p = new C(this, this.G); } catch (e) { console.error(`[render] pass ${id} constructor`, e); this.G.events.emit('render:error', { id, e }); return null; }
    p.__id = id; p.__stage = C.stage; p.__order = C.order || 0; p.__provides = C.provides || []; p.__on = false; this.passes.push(p); (this.stage[C.stage] || (this.stage[C.stage] = [])).push(p); this.stage[C.stage].sort((a, b) => a.__order - b.__order); if (this.size.w) this.safe(p, 'resize', this.size.w, this.size.h, this.size.W, this.size.H); return p;
  }
  get(id) { return this.passes.find((p) => p.__id === id) || null; }
  safe(p, m, ...a) { if (!p[m]) return undefined; try { return p[m](...a); } catch (e) { this.fail(p, m, e); return undefined; } }
  fail(p, m, e) { const n = (this.failed.get(p.__id) || 0) + 1; this.failed.set(p.__id, n); if (n <= 2) { console.error(`[render] pass ${p.__id}.${m}`, e); window.__H?.errors.push(`pass ${p.__id}.${m}: ${e.stack}`); } if (n >= 4) { p.__dead = true; console.error(`[render] pass ${p.__id} switched off after repeated errors`); } }

  // ---------------------------------------------------------------- targets
  /** Managed render target. size 'render' | 'out' follow resolution changes, [w,h] is fixed. */
  createRT(name, { size = 'render', scale = 1, type = THREE.HalfFloatType, format = THREE.RGBAFormat, filter = THREE.LinearFilter, mips = false, count = 1, depthTexture = null, wrap = THREE.ClampToEdgeWrapping } = {}) {
    const d = this.dims(size, scale), rt = new THREE.WebGLRenderTarget(d[0], d[1], { type, format, count, minFilter: mips ? THREE.LinearMipmapLinearFilter : filter, magFilter: filter, generateMipmaps: mips === 'auto', depthBuffer: !!depthTexture, depthTexture, wrapS: wrap, wrapT: wrap });
    if (mips && mips !== 'auto') rt.texture.mipmaps = Array.from({ length: Math.floor(Math.log2(Math.max(...d))) + 1 }, () => ({})); // draw each level yourself through {rt, level}
    rt.textures.forEach((t, i) => { t.name = name + (count > 1 ? i : ''); }); this.rts.set(name, { rt, size, scale, mips }); return rt;
  }
  /** Down/up-sample chains (bloom, Hi-Z, blurs): n separate targets, each half the size of the one before. Prefer this to drawing into the mips of one texture:
   *  WebGL2 calls it a feedback loop to read level l-1 while writing level l. mips:'auto' (generateMipmap after each draw) and mips:true with {rt, level} while sampling OTHER textures are fine. */
  createChain(name, n, o = {}) { const L = []; for (let i = 0; i < n; i++) L.push(this.createRT(name + i, { ...o, scale: (o.scale ?? 1) / 2 ** i, mips: false })); return L; }
  releaseRT(name) { const e = this.rts.get(name); if (e) { e.rt.dispose(); this.rts.delete(name); } }
  dims(size, k) { if (Array.isArray(size)) return size; const s = this.size, w = size === 'out' ? s.W : s.w, h = size === 'out' ? s.H : s.h; return [Math.max(1, Math.ceil((w || 1) * k)), Math.max(1, Math.ceil((h || 1) * k))]; }
  createTargets() {
    const N = THREE.NearestFilter, depth = this.depthTex = new THREE.DepthTexture(this.size.w, this.size.h, THREE.UnsignedIntType); depth.minFilter = depth.magFilter = N; depth.name = 'depth';
    const g = this.gb = this.createRT('gbuffer', { count: 4, filter: N, depthTexture: depth }); g.textures[0].minFilter = g.textures[0].magFilter = THREE.LinearFilter; g.textures[3].type = THREE.UnsignedByteType;
    this.hdr = [this.createRT('hdr0'), this.createRT('hdr1')]; this.hi = 0; const lin = (n) => this.createRT(n, { type: THREE.FloatType, format: THREE.RedFormat, filter: N }); this.lin = [lin('lin0'), lin('lin1')]; this.li = 0;
    const c = this.ctx; c.color = g.textures[0]; c.normalRough = g.textures[1]; c.velocity = g.textures[2]; c.specF = g.textures[3]; c.depth = depth; c.gbuffer = g;
  }
  computeSize() {
    const c = this.canvas, q = this.q, cap = q.outputCap === 'auto' ? 2160 : q.outputCap || 2160, dpr = this.G.harness && !this.G.params.has('dpr') ? devicePixelRatio : Math.min(devicePixelRatio || 1, 3);
    let W = Math.max(2, Math.round((c.clientWidth || innerWidth) * dpr)), H = Math.max(2, Math.round((c.clientHeight || innerHeight) * dpr)); const k = Math.min(1, cap / Math.min(H, W), 3840 / Math.max(W, H)); W = Math.round(W * k); H = Math.round(H * k);
    const s = Math.min(1, q.renderScale * this.drs.scale), w = Math.max(16, Math.round(W * s / 2) * 2), h = Math.max(16, Math.round(H * s / 2) * 2), o = this.size; if (o.w === w && o.h === h && o.W === W && o.H === H) return false;
    if (o.W !== W || o.H !== H) this.renderer.setSize(W, H, false); o.w = w; o.h = h; o.W = W; o.H = H; this.ctx.res.set(w, h); this.ctx.outRes.set(W, H); return true;
  }
  resize() {
    if (!this.computeSize()) return; const s = this.size; for (const e of this.rts.values()) if (!Array.isArray(e.size)) { const d = this.dims(e.size, e.scale); if (e.rt.width !== d[0] || e.rt.height !== d[1]) { if (e.rt.depthTexture) { e.rt.depthTexture.image.width = d[0]; e.rt.depthTexture.image.height = d[1]; } e.rt.setSize(d[0], d[1]); if (e.mips && e.mips !== 'auto') e.rt.texture.mipmaps = Array.from({ length: Math.floor(Math.log2(Math.max(d[0], d[1]))) + 1 }, () => ({})); } }
    const c = this.G.camera; if (!this.G.camOverride?.aspect) { c.aspect = s.W / s.H; c.updateProjectionMatrix(); } for (const p of this.passes) this.safe(p, 'resize', s.w, s.h, s.W, s.H); this.ctx.resized = true; this.G.events.emit('render:resize', s);
  }
  setQuality(name) { if (name) this.G.params.set('q', name); this.needQuality = true; }
  requestCut() { this.cut = true; }

  // ---------------------------------------------------------------- helpers on ctx
  fs(material, target) { this.fsq.draw(material, target, this.ctx); }
  swap() { this.hi ^= 1; this.bindHdr(); }
  bindHdr() { const c = this.ctx; c.hdrRT = this.hdr[this.hi]; c.hdr = c.hdrRT.texture; c.hdrTarget = this.hdr[this.hi ^ 1]; }
  swapOut() { const c = this.ctx; c.hdrOut = c.outTarget.texture; this.oi ^= 1; c.outTarget = this.out[this.oi]; }
  copyScene() { const c = this.ctx; if (this.copied === this.frame) return; this.copied = this.frame; if (!this.sceneRT) { this.sceneRT = this.createRT('sceneColor'); this.sceneZ = this.createRT('sceneDepth', { type: THREE.FloatType, format: THREE.RedFormat, filter: THREE.NearestFilter }); }
    this.mCopy.uniforms.tSrc.value = c.color; this.fs(this.mCopy, this.sceneRT); this.mCopy.uniforms.tSrc.value = c.linDepth; this.fs(this.mCopy, this.sceneZ); c.sceneColor = this.sceneRT.texture; c.sceneDepth = this.sceneZ.texture; }
  depthTo(rt, on) { const r = this.renderer, gl = this.gl; r.setRenderTarget(rt); const t = r.properties.get(this.depthTex).__webglTexture; gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, on ? t : null, 0); }

  // ---------------------------------------------------------------- scene scan: patch materials, sort layers, collect lights
  scan(o) {
    if (!o.visible) return;
    if (o.isMesh) { if (o.__vjm !== o.material || (o.isSkinnedMesh && o.skeleton && !o.skeleton.__vj)) this.prepare(o); }
    else if (o.isLight) { if (o.layers.mask !== 1 << LAYER.LIGHT) o.layers.set(LAYER.LIGHT); if ((o.isPointLight || o.isSpotLight) && o.intensity > 0 && this.lights.length < 256) this.lights.push(o); }
    else if ((o.isPoints || o.isLine || o.isSprite) && (o.layers.mask & 1) && !o.material?.userData?.gbuffer) { o.layers.disable(0); o.layers.enable(LAYER.TRANSPARENT); }
    const c = o.children; for (let i = 0, n = c.length; i < n; i++) this.scan(c[i]);
  }
  prepare(o) {
    if (o.isSkinnedMesh && o.skeleton) adoptSkeleton(o.skeleton);
    const one = (m) => {
      if (!m) return m; if (m.isMeshLambertMaterial || m.isMeshPhongMaterial || m.isMeshToonMaterial) m = toStandard(m);
      if ((m.isMeshStandardMaterial || m.isMeshBasicMaterial) && !isPatched(m) && !(m.isMeshBasicMaterial && (m.transparent || !(o.layers.mask & 1)))) patch(m, m.userData?.vj || {});
      return m;
    };
    if (Array.isArray(o.material)) for (let i = 0; i < o.material.length; i++) o.material[i] = one(o.material[i]); else o.material = one(o.material);
    const m0 = Array.isArray(o.material) ? o.material[0] : o.material; o.__vjm = o.material; if (!m0) return;
    if (o.layers.mask & 1) { const bad = !m0.isMeshStandardMaterial && !m0.isMeshBasicMaterial && !m0.userData?.gbuffer; if (m0.transparent || bad) { o.layers.disable(0); o.layers.enable(LAYER.TRANSPARENT); if (bad && !this.warned.has(m0.uuid)) { this.warned.add(m0.uuid); console.info(`[render] ${o.name || m0.name || m0.type}: custom shader without G-buffer outputs, moved to the transparent layer`); } } }
    if (o.castShadow && !m0.isShaderMaterial && (!o.customDepthMaterial || o.customDepthMaterial.name === 'vj-depth')) o.customDepthMaterial = depthMaterialFor(m0, o);
  }
  /** Compile everything under `root` (hidden objects too) without stalling: await it before showing new content. Includes shadow variants. */
  async warm(root = this.G.scene) {
    const r = this.renderer, meshes = []; root.traverse((o) => { if (o.isMesh && o.material) { this.prepare(o); meshes.push(o); } }); const cam = this.warmCam ??= new THREE.PerspectiveCamera(); cam.layers.set(LAYER.OPAQUE);
    const old = r.getRenderTarget(), swap = meshes.filter((o) => o.castShadow && o.customDepthMaterial), keep = swap.map((o) => o.material), jobs = []; r.setRenderTarget(this.gb);
    try { jobs.push(r.compileAsync(root, cam, this.warmScene ??= new THREE.Scene())); swap.forEach((o) => { o.material = o.customDepthMaterial; }); jobs.push(r.compileAsync(root, cam, this.warmScene)); } catch (e) { console.warn('[render] warm', e); } finally { swap.forEach((o, i) => { o.material = keep[i]; }); r.setRenderTarget(old); }
    await Promise.all(jobs).catch((e) => console.warn('[render] warm', e)); return meshes.length;
  }
  gatherLights() {
    // the best N by estimated irradiance at the camera's point of interest; the last one in fades so swaps never pop
    const L = this.lights, S = this.scores, q = this.q, U = this.ubo, cp = this.camPos; let np = 0, ns = 0; _v2.copy(this.camDir).multiplyScalar(6).add(cp);
    for (let i = 0; i < L.length; i++) { const l = L[i], r = l.distance || 30; _v.setFromMatrixPosition(l.matrixWorld); const d = Math.max(0, _v.distanceTo(_v2) - r * 0.35); S[i] = l.intensity * maxc(l.color) * (l.userData.priority || 1) / (4 + d * d) * (d > r + 60 ? 0 : 1); }
    let hero = null, heroI = 0; const pick = (spot, max, write) => { let n = 0; for (; n < max; n++) { let b = -1, bs = 1e-5; for (let i = 0; i < L.length; i++) if (!!L[i].isSpotLight === spot && S[i] > bs) { b = i; bs = S[i]; } if (b < 0) break; const l = L[b]; S[b] = 0; this.sel[n] = l; this.selS[n] = bs; }
      let nx = 0; if (n === max) for (let i = 0; i < L.length; i++) if (!!L[i].isSpotLight === spot && S[i] > nx) nx = S[i]; for (let i = 0; i < n; i++) write(this.sel[i], i, nx > 0 ? Math.min(1, (this.selS[i] - nx) / (this.selS[i] * 0.35 + 1e-6)) : 1); return n; };
    this.sel ??= new Array(MAX_POINT); this.selS ??= new Float32Array(MAX_POINT);
    np = pick(false, Math.min(q.points, MAX_POINT), (l, i, f) => { _v.setFromMatrixPosition(l.matrixWorld); const k = l.intensity * f, r = l.userData.sourceRadius || 0.06; U.v4('uPointPos', _v.x, _v.y, _v.z, l.distance || 30, i); U.v4('uPointCol', l.color.r * k, l.color.g * k, l.color.b * k, Math.max(r * r, 0.004), i); });
    ns = pick(true, Math.min(q.spots, MAX_SPOT), (l, i, f) => { _v.setFromMatrixPosition(l.matrixWorld); l.target.updateWorldMatrix(true, false); _v2.setFromMatrixPosition(l.target.matrixWorld).sub(_v).normalize(); const k = l.intensity * f, co = Math.cos(l.angle), ci = Math.max(co + 1e-3, Math.cos(l.angle * (1 - l.penumbra)));
      U.v4('uSpotPos', _v.x, _v.y, _v.z, l.distance || 40, i); U.v4('uSpotDir', _v2.x, _v2.y, _v2.z, co, i); U.v4('uSpotCol', l.color.r * k, l.color.g * k, l.color.b * k, ci, i); if (l.castShadow && !hero && q.heroShadow) { hero = l; heroI = i + 1; } });
    U.v4('uLightN', np, ns, 0, 0); this.heroLight = hero; this.heroIndex = heroI; this.nLights = np + ns; this.lights.length = 0;
  }

  // ---------------------------------------------------------------- per frame
  beginFrame(dt) {
    const G = this.G, cam = G.camera, m = this.m, c = this.ctx, s = this.size, U = this.ubo;
    if (cam.parent === null) cam.updateMatrixWorld(); cam.matrixWorldInverse.copy(cam.matrixWorld).invert();
    if (Math.abs(cam.aspect - s.W / s.H) > 1e-3 && !G.camOverride?.aspect) { cam.aspect = s.W / s.H; } cam.updateProjectionMatrix();
    // history
    m.pvp.copy(m.vp); m.pivp.copy(m.ivp); m.pview.copy(m.view); this.pjit.copy(this.jit); this.pcam.copy(this.camPos); const pd = _v2.copy(this.camDir);
    m.proj.copy(cam.projectionMatrix); m.view.copy(cam.matrixWorldInverse); m.invView.copy(cam.matrixWorld); m.invProj.copy(m.proj).invert(); m.vp.multiplyMatrices(m.proj, m.view); m.ivp.copy(m.vp).invert();
    this.camPos.setFromMatrixPosition(cam.matrixWorld); this.camDir.set(0, 0, -1).transformDirection(cam.matrixWorld);
    if (this.camPos.distanceTo(this.pcam) > 4 || this.camDir.dot(pd) < 0.72) this.cut = true;
    c.cut = this.cut; this.cut = false; if (c.cut) { m.pvp.copy(m.vp); m.pivp.copy(m.ivp); m.pview.copy(m.view); this.pcam.copy(this.camPos); c.hdrPrev = null; }
    // jitter
    if (this.taaOn) { const n = Math.min(64, Math.ceil(8 * (s.W / s.w) ** 2)), i = this.frame % n + 1; this.jit.set((halton(i, 2) - 0.5) / s.w, (halton(i, 3) - 0.5) / s.h); } else this.jit.set(0, 0); if (c.cut) this.pjit.copy(this.jit);
    m.projJ.copy(m.proj); m.projJ.elements[8] += this.jit.x * 2; m.projJ.elements[9] += this.jit.y * 2;
    const t = G.time.t; c.dt = dt; c.frame = this.frame; c.time = t; c.wetness = this.env.state.wetness; c.exposureEstimate = this.env.exposureEstimate; c.camera = cam;
    c.ao = c.reflection = c.gi = c.rtShadow = c.bloom = c.exposure = c.grade = c.overlay = c.sceneColor = c.sceneDepth = c.hdrOut = null; c.aoHasSpec = c.grainDone = false; c.bloomStrength = 1;
    // uniform block
    U.m4('uView', m.view); U.m4('uProj', m.proj); U.m4('uProjJ', m.projJ); U.m4('uInvProj', m.invProj); U.m4('uInvView', m.invView); U.m4('uViewProj', m.vp); U.m4('uInvViewProj', m.ivp); U.m4('uPrevViewProj', m.pvp); U.m4('uPrevInvViewProj', m.pivp); U.m4('uPrevView', m.pview);
    U.v4('uRes', s.w, s.h, 1 / s.w, 1 / s.h); U.v4('uOutRes', s.W, s.H, 1 / s.W, 1 / s.H); U.v4('uJitter', this.jit.x, this.jit.y, this.pjit.x, this.pjit.y); U.v4('uClip', cam.near, cam.far, 1 / m.proj.elements[0], 1 / m.proj.elements[5]);
    U.v3('uCamPos', this.camPos); U.f('uTime', t % 3600); U.v3('uPrevCamPos', this.pcam); const cont = t - this.pt; U.f('uPrevTime', (cont >= 0 && cont < 0.5 ? this.pt : t) % 3600 > t % 3600 ? t % 3600 : (cont >= 0 && cont < 0.5 ? this.pt : t) % 3600); this.pt = t;
    U.f('uFrame', this.frame % 4096); U.f('uDt', dt); U.f('uCut', c.cut ? 1 : 0); this.gatherLights(); this.env.upload(U);
  }
  uploadFrame() { this.env.upload(this.ubo); this.ubo.upload(); }
  drawScene(layer) { const cam = this.G.camera, r = this.renderer, mask = cam.layers.mask; cam.layers.set(layer); cam.projectionMatrix.copy(this.m.projJ); r.render(this.G.scene, cam); cam.layers.mask = mask; cam.projectionMatrix.copy(this.m.proj); }
  runStage(name) { const L = this.stage[name], q = this.q; for (let i = 0; i < L.length; i++) { const p = L[i]; if (!p.__on) continue; try { p.render(this.ctx); } catch (e) { this.fail(p, 'render', e); } if (this.checkGL) { const e = this.gl.getError(); if (e) { const s = `GL error 0x${e.toString(16)} after pass ${p.__id}`; if (!this.warned.has(s)) { this.warned.add(s); console.error('[render] ' + s); } } } } }

  /** Called by main.js once per displayed frame with real seconds. */
  render(real) {
    if (!this.q || !this.dv || this.gl.isContextLost()) return; const t0 = performance.now(), G = this.G, r = this.renderer, gl = this.gl, c = this.ctx, dt = Math.min(0.1, real || 1 / 60);
    if (this.rebuild) this.restore();
    if (this.needQuality) { this.needQuality = false; const o = this.q; this.q = c.q = resolveQuality(G); this.env.interval = this.q.envInterval; if (o.shadowSize !== this.q.shadowSize) this.get('shadow')?.invalidate(); this.needSize = true; for (const p of this.passes) this.safe(p, 'quality', this.q, o); G.events.emit('render:quality', this.q); }
    c.resized = false; if (this.drs.tick(t0 - this.last, this.q)) this.needSize = true; this.last = t0; if (this.needSize || this.canvas.clientWidth !== this.cw || this.canvas.clientHeight !== this.ch) { this.needSize = false; this.cw = this.canvas.clientWidth; this.ch = this.canvas.clientHeight; this.resize(); }
    this.frame++; shared.frame = this.frame; r.info.reset(); this.drs.begin(this.q.dynamicRes);
    // which passes run
    const pv = this.provides; pv.sky = pv.fog = false; this.taaOn = false; for (const p of this.passes) { let on = !p.__dead && !this.off.has(p.__id); if (on && p.enabled) { const v = this.safe(p, 'enabled', this.q, c); on = v === undefined ? false : !!v; } p.__on = on; if (on) { for (const k of p.__provides) pv[k] = true; if (p.__stage === 'taa') this.taaOn = true; } }
    // scene
    const sc = G.scene, au = sc.matrixWorldAutoUpdate; if (au) sc.updateMatrixWorld(); sc.matrixWorldAutoUpdate = false; if (sc.background) sc.background = null; if (sc.environment) sc.environment = null; if (sc.fog) sc.fog = null; this.lights.length = 0; this.scan(sc);
    this.checkGL = G.harness || G.params.has('gldebug'); if (this.checkGL) gl.getError();
    if (G.harness && this.env.dirty) this.env.urgent = true;
    this.beginFrame(dt); this.ubo.upload(); this.env.update(dt);
    this.li ^= 1; c.linDepth = this.lin[this.li].texture; c.depthPrev = this.lin[this.li ^ 1].texture; this.bindHdr();
    try {
      this.runStage('pre');
      this.runStage('shadow'); this.stats.shadowCalls = r.info.render.calls; this.stats.shadowTriangles = r.info.render.triangles; const P = this.get('shadow'), S0 = shared.uniforms; if (P?.__on && P.pub.map) Object.assign(c.shadow, P.pub); else { c.shadow.map = c.shadow.heroMap = this.lit.depthTexture; this.ubo.v4('uShadowCfg', 1, 1 / 2048, 0, 0); this.ubo.v4('uHeroCfg', 0, 1, 0.1, 10); }
      S0.tShadow.value = c.shadow.map; S0.tShadowBlk.value = c.shadow.blockers; S0.tHero.value = c.shadow.heroMap; this.ubo.upload();
      // opaque
      r.setRenderTarget(this.gb); r.setClearColor(BLACK, 0); r.clear(true, true, false); shared.gbuffer = true; this.drawScene(LAYER.OPAQUE); this.runStage('opaque'); this.fs(this.mBack, this.gb); this.fs(this.mLin, this.lin[this.li]); if (this.checkGL) this.glCheck('opaque');
      let water = false; for (const p of this.stage.water) water ||= p.__on; if (water) { r.setRenderTarget(this.gb); this.runStage('water'); this.fs(this.mLin, this.lin[this.li]); } shared.gbuffer = false;
      this.runStage('lighting'); if (!this.get('composite')?.__on) { this.mRaw ??= fsMaterial({ name: 'raw', frag: 'void main() { fragColor = vec4(texture(tColor, vUv).rgb, 0.0); }' }); this.fs(this.mRaw, c.hdrRT); } this.runStage('atmosphere');
      this.depthTo(c.hdrRT, true); this.drawScene(LAYER.TRANSPARENT); this.runStage('transparent'); this.depthTo(c.hdrRT, false); if (this.checkGL) this.glCheck('transparent');
      this.runStage('taa'); if (!c.hdrOut) { c.hdrOut = c.hdr; c.hdrResolved = c.hdr; }
      if (this.stage.post.length > 1) { if (!this.out) { this.out = [this.createRT('out0', { size: 'out' }), this.createRT('out1', { size: 'out' })]; } this.oi = 0; c.outTarget = this.out[0]; }
      const resolved = c.hdrResolved; if (this.view) this.dv.draw(this.view, c); else this.runStage('post'); c.hdrPrev = resolved === c.hdr ? null : resolved;
    } finally { sc.matrixWorldAutoUpdate = au; r.setRenderTarget(null); }
    this.drs.end(); const S = this.stats; S.calls = r.info.render.calls; S.triangles = r.info.render.triangles; S.cpuMs += (performance.now() - t0 - S.cpuMs) * 0.1;
  }
  glCheck(where) { const e = this.gl.getError(); if (e) { const s = `GL error 0x${e.toString(16)} in ${where}`; if (!this.warned.has(s)) { this.warned.add(s); console.error('[render] ' + s); window.__H?.errors.push(s); } } }
  fixedUpdate(h) { this.env.tick(h); this.test?.tick?.(h); }
  restore() { this.rebuild = false; multiDraw(this.renderer); this.fsq.restored(); this.ubo.init(this.gl); initAttribDefaults(this.gl); this.drs.init(); this.clearLit(); this.tex.draw(); this.env.rebuild(); this.get('shadow')?.invalidate(); this.cut = true; const t = this.get('taa'); if (t) t.fresh = true; for (const p of this.passes) this.safe(p, 'restored'); this.G.events.emit('render:restored', {}); }

  // ---------------------------------------------------------------- debug
  /** Show a buffer: see debug/views.js for names. null returns to the game image. */
  debugView(name) { this.view = name || null; return Object.keys(this.dv?.names || {}); }
  /** PNG data URL of the current frame at output size. */
  capture(type = 'image/png', quality) { this.render(1 / 60); return this.canvas.toDataURL(type, quality); }
  estimateVRAM() {
    let b = this.vram.shadow; for (const { rt, mips } of this.rts.values()) { for (const t of rt.textures) b += rt.width * rt.height * (BYTES[t.type] || 1) * (CH[t.format] || 4) * (mips ? 1.33 : 1); if (rt.depthTexture) b += rt.width * rt.height * 4; } b += this.env.size ** 2 * 6 * 8 * 2.66; const targets = b;
    const seen = new Set(); let tb = 0, gb = 0; const tex = (t) => { if (!t?.isTexture || seen.has(t) || t.isRenderTargetTexture) return; seen.add(t); if (t.userData.bytes) tb += t.userData.bytes; else if (t.isCompressedTexture && t.mipmaps?.length) { for (const m of t.mipmaps) tb += m.data?.byteLength || (m.width * m.height); } else { const i = t.image; if (i?.width) tb += i.width * i.height * 4 * (t.generateMipmaps ? 1.33 : 1); } };
    this.G.scene.traverse((o) => { const ms = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : null; if (!ms) return; for (const m of ms) { for (const k in m) if (m[k]?.isTexture) tex(m[k]); } const g = o.geometry; if (g && !seen.has(g)) { seen.add(g); for (const k in g.attributes) gb += g.attributes[k].array?.byteLength || 0; if (g.index) gb += g.index.array.byteLength; } if (o.isInstancedMesh) gb += o.instanceMatrix.array.byteLength; });
    const MB = (x) => Math.round(x / 1048576); return { targetsMB: MB(targets), texturesMB: MB(tb), geometryMB: MB(gb), totalMB: MB(targets + tb + gb) };
  }
  debugState() {
    const s = this.size, S = this.stats, i = this.renderer.info; return { quality: this.q?.name, passes: this.passes.filter((p) => p.__on).map((p) => p.__id), idle: this.passes.filter((p) => !p.__on).map((p) => p.__id + (p.__dead ? '(dead)' : '')), draws: S.calls, triangles: S.triangles, shadowDraws: S.shadowCalls, shadowTriangles: S.shadowTriangles,
      textures: i.memory.textures, geometries: i.memory.geometries, programs: i.programs?.length, vram: this.estimateVRAM(), render: `${s.w}x${s.h}`, output: `${s.W}x${s.H}`, drs: +this.drs.scale.toFixed(2), gpuMs: this.drs.gpu ? +this.drs.ms.toFixed(1) : null, cpuMs: +S.cpuMs.toFixed(2), lights: this.nLights, exposure: +this.env.exposureEstimate.toFixed(3), frame: this.frame, view: this.view };
  }
}
const maxc = (c) => Math.max(c.r, c.g, c.b);
