// One photograph being made. While a session lives it stands in for G.render.render() and spends a slice of every displayed frame on the picture.
//
//   const s = new PhotoSession(G, { width, height, samples, bounces, method: 'pt' | 'raster', cam, focus, fStop, hide, onChange })
//   s.start()   s.pause() s.resume()   s.finish() (stop early and denoise)   await s.done -> HTMLCanvasElement's picture is on G.canvas     s.dispose() puts everything back
//   s.state     'prepare' | 'render' | 'denoise' | 'done' | 'failed'     s.progress 0..1 of the present step    s.n samples so far     s.left seconds
//
// How one sample is made (method 'pt'):
//   1  the game draws its G-buffer from a slightly different place on the lens (real depth of field) and a different sub-pixel offset (anti-aliasing, and a picture larger than the G-buffer),
//      under a white sky with every lamp out, so the colour target holds the surface itself. Every material of the game works unchanged
//   2  glsl.js TRACE follows one path per pixel through gather.js' copy of the world, in tiles small enough that the page never stalls
//   3  water is drawn over the traced image, its mirror image traced; then the game's own sky, clouds, fog, flames and particles go on top
//   4  the sample is filtered into 32-bit sums at picture size
// Method 'raster' (weak graphics, or after the tracer failed): step 2 is the game's own lighting at its best, 256 frames of it. Lens and pixel filter stay the same.
// The mean goes through the game's post chain (exposure, bloom, grade, output), so a photo has the colours of the game.
import * as THREE from 'three';
import { fsMaterial } from '../fullscreen.js';
import { warm } from '../post/util.js';
import { LENS } from '../passes/dof.js';
import { PRESETS } from '../quality.js';
import { gather } from './gather.js';
import { buildTree, TEX_W } from './bvh.js';
import { TRACE, TRACE_HEAD, COPY, SPLAT, GUIDE, DN_INIT, ATROUS, DN_DONE, MEAN, BLIT } from './glsl.js';

const OFF_PT = ['taa', 'gtao', 'rtshadow', 'rtgi', 'ssr', 'rtreflect', 'rtprobe', 'dof', 'motionblur'], OFF_RASTER = ['taa', 'dof', 'motionblur'], GUIDES = 24;
const halton = (i, b) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; };
const _q = new THREE.Quaternion(), _x = new THREE.Vector3(), _y = new THREE.Vector3();
class PhotoError extends Error { constructor(kind, m) { super(m || kind); this.kind = kind; } }

export class PhotoSession {
  constructor(G, o) {
    this.G = G; this.p = G.render; this.o = { width: 1920, height: 1080, samples: 256, bounces: 4, method: 'pt', fStop: 2.8, focus: 4, scale: 0, ...o }; this.state = 'idle'; this.n = 0; this.progress = 0; this.paused = false; this.left = 0; this.rts = []; this.mats = {}; this.error = null; this.fence = null; this.batch = 64 * 64; this.cursor = null; this.shown = 0; this.t = { prep: 0, render: 0 }; this.stats = {};
    this.done = new Promise((ok, no) => { this._ok = ok; this._no = no; }); this.done.catch(() => {});
  }
  get total() { return this.o.samples; }
  /** how often the graphics were lost while rendering: later sessions take smaller bites */
  static losses = 0;
  change() { try { this.o.onChange?.(this); } catch (e) { console.error('[photo]', e); } }
  set(state) { this.state = state; this.progress = 0; this.change(); }

  // ---------------------------------------------------------------- life
  start() {
    const p = this.p, G = this.G, o = this.o, c = G.camera; this.cam = o.cam || { pos: c.getWorldPosition(new THREE.Vector3()), quat: c.getWorldQuaternion(new THREE.Quaternion()), fov: c.fov };
    this.keep = { off: new Set(p.off), q: p.q, comp: null, fit: G.canvas.style.objectFit, gen: p.env?.src?.texture?.generateMipmaps }; G.canvas.style.objectFit = 'contain';
    const k = o.scale || Math.min(1, Math.max(0.5, (o.method === 'pt' ? 1200 : 1440) / o.height)); this.rw = Math.max(16, Math.round(o.width * k / 2) * 2); this.rh = Math.max(16, Math.round(o.height * k / 2) * 2);
    for (const id of o.method === 'pt' ? OFF_PT : OFF_RASTER) p.off.add(id);
    const q = p.q, U = PRESETS.ultra, up = { shadowTaps: Math.max(24, q.shadowTaps || 0), shadowStagger: false, points: 16, spots: Math.max(2, q.spots || 0), dynamicRes: false, sharpen: q.sharpen > 0 ? 0.12 : 0 }; // never what decides how many leaves or sparks there are: the picture must show what the player saw
    if (!/low|medium/.test(q.name)) { Object.assign(up, { volumeRes: U.volumeRes, cloudSteps: Math.max(q.cloudSteps, U.cloudSteps), cloudScale: Math.max(q.cloudScale, U.cloudScale || 0.5), aoScale: 1, ssrScale: 1, rtScale: 1 }); if (o.method === 'raster' && q.rt) up.rt = Math.max(q.rt, 2); } this.quality({ ...q, ...up });
    p.computeSize = () => { const s = p.size; if (s.w === this.rw && s.h === this.rh && s.W === o.width && s.H === o.height) return false; if (s.W !== o.width || s.H !== o.height) p.renderer.setSize(o.width, o.height, false); s.w = this.rw; s.h = this.rh; s.W = o.width; s.H = o.height; p.ctx.res.set(s.w, s.h); p.ctx.outRes.set(s.W, s.H); return true; };
    p.render = (real) => this.frame(real); this.P = Object.getPrototypeOf(p); this.offs = [G.events.on('gl:lost', () => { PhotoSession.losses++; this.fail(new PhotoError('failed', 'context lost')); })];
    p.needSize = true; this.job = this.prepare(); this.set('prepare'); this.t0 = performance.now(); return this;
  }
  quality(q) { const p = this.p, old = p.q; p.q = p.ctx.q = q; for (const x of p.passes) p.safe(x, 'quality', q, old); }
  pause() { this.paused = true; this.change(); } resume() { this.paused = false; this.last = 0; this.change(); }
  finish() { if (this.state === 'render' && this.n > 0) { this.wantEnd = true; this.paused = false; } }
  fail(e) { if (this.state === 'failed' || this.state === 'done' || this.state === 'gone') return; this.error = e; console.warn('[photo]', e?.stack || e); this.set('failed'); this._no(e); }
  dispose() {
    if (this.state === 'gone') return; const p = this.p, was = this.state; this.state = 'gone'; if (was !== 'done' && was !== 'failed') this._no(new PhotoError('cancelled')); if (!this.keep) return; this.offs?.forEach((f) => f?.());
    for (const k of ['computeSize', 'render', 'beginFrame', 'runStage', 'drawScene']) delete p[k]; p.off.clear(); for (const k of this.keep.off) p.off.add(k); this.quality(this.keep.q); this.G.canvas.style.objectFit = this.keep.fit; p.ctx.color = p.gb.textures[0]; p.needQuality = true; p.needSize = true; p.requestCut?.();
    this.free(); for (const k in this.mats) this.mats[k].dispose(); this.mats = {};
  }
  free() { for (const r of this.rts) r.dispose(); this.rts.length = 0; for (const t of this.tex || []) t.dispose(); this.tex = []; }
  rt(w, h, types, o = {}) {
    const r = new THREE.WebGLRenderTarget(w, h, { count: types.length, type: THREE.HalfFloatType, format: THREE.RGBAFormat, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false, ...o });
    types.forEach((t, i) => { const x = r.textures[i]; x.type = t === '16' ? THREE.HalfFloatType : THREE.FloatType; x.format = t === 'rg32' ? THREE.RGFormat : THREE.RGBAFormat; x.name = 'photo'; }); this.rts.push(r); return r;
  }
  clear(r) { const R = this.p.renderer; r.scissorTest = false; R.setRenderTarget(r); R.setClearColor(0x000000, 0); R.clear(true, false, false); R.setRenderTarget(null); }
  /** Out of memory shows up as an error on allocation or an incomplete framebuffer. */
  check(what) { const gl = this.p.gl; for (let i = 0, e; i < 8 && (e = gl.getError()); i++) if (e === gl.OUT_OF_MEMORY || e === gl.INVALID_FRAMEBUFFER_OPERATION) throw new PhotoError('memory', what); if (gl.isContextLost()) throw new PhotoError('failed', 'context lost'); }

  // ---------------------------------------------------------------- getting ready: a generator, a few milliseconds per frame
  *prepare() {
    const p = this.p, G = this.G, o = this.o, gl = p.gl, W = o.width, H = o.height, pt = o.method === 'pt', F = pt ? 0.9 : 0.3, say = (v) => { this.progress = v; };
    for (let i = 0; i < 6 && gl.getError(); i++);
    // the next chapter may still be building: nothing must enter the picture between two samples
    let busy = !!G.world?._chain; if (busy) { const end = () => { busy = false; }, t0 = performance.now(); G.world._chain.then(end, end); this.idle = true; while (busy && performance.now() - t0 < 60000) yield; this.idle = false; }
    this.place(0); G.camera.updateMatrixWorld(); G.scene.updateMatrixWorld(); p.env.refreshNow?.(); yield;
    const blend = !!(gl.getExtension('EXT_color_buffer_float') && gl.getExtension('EXT_float_blend')); this.blend = blend;
    // targets at picture size first: if they do not fit there is no point in the rest
    this.sum = this.rt(W, H, ['32', 'rg32']); if (!blend) this.sumB = this.rt(W, H, ['32', 'rg32']); this.mean = this.rt(W, H, ['16'], { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter }); for (const r of this.rts) this.clear(r); this.check('sums'); if (pt) { this.guide = this.rt(W, H, ['16', '16']); this.clear(this.guide); this.lit = this.rt(this.rw, this.rh, ['16', '16']); this.clear(this.lit); this.check('guides'); } yield;
    const M = this.mats, v4 = () => ({ value: new THREE.Vector4() }), add = (m) => { m.blending = THREE.CustomBlending; m.blendEquation = THREE.AddEquation; m.blendSrc = m.blendDst = m.blendSrcAlpha = m.blendDstAlpha = THREE.OneFactor; m.transparent = true; return m; };
    this.uSub = v4(); M.splat = fsMaterial({ name: 'photo-splat', outputs: 2, frag: SPLAT, defines: { DEMOD: pt, LERP: !blend }, uniforms: { tSrc: { value: null }, tSun: { value: null }, uSub: this.uSub, tSum: { value: null }, tSq: { value: null } } }); if (blend) add(M.splat); M.mean = fsMaterial({ name: 'photo-mean', frag: MEAN, uniforms: { tSum: { value: this.sum.textures[0] } } });
    if (pt) {
      // the world, in the levels of detail the camera draws at this size: let the instancer choose anew, without its cross-fade
      const K = G.world?.kits; K?.eye?.set?.(1e6, 1e6, 1e6); this.primary(); yield; G.camera.updateMatrixWorld();
      let r; const budget = o.tris || 1000000, g = gather(G, G.camera, { budget, hide: o.hide }, (v) => say(v * 0.35 * F)); while (!(r = g.next()).done) yield; const { soup, mats, lights, stats } = r.value; this.stats = stats; if (!soup.n) throw new PhotoError('failed', 'nothing to trace');
      const b = buildTree(soup, (v) => say((0.35 + 0.45 * v) * F)); while (!(r = b.next()).done) yield; const tree = r.value; Object.assign(stats, { nodes: tree.nNodes, depth: tree.depth, MB: Math.round((tree.nodes.byteLength + tree.tris.byteLength) / 1e6) }); soup.V = soup.N = soup.A = null; yield;
      const int = (d) => { const t = new THREE.DataTexture(d, TEX_W, d.length / 4 / TEX_W, THREE.RGBAIntegerFormat, THREE.UnsignedIntType); t.internalFormat = 'RGBA32UI'; t.minFilter = t.magFilter = THREE.NearestFilter; t.generateMipmaps = false; t.needsUpdate = true; return t; };
      const tNode = int(tree.nodes), tTri = int(tree.tris), table = mats.table(); this.tex = [tNode, tTri, table, lights.table, lights.cells]; for (const t of this.tex) { p.renderer.initTexture(t); yield; } this.check('tree'); say(0.84 * F);
      // its colours
      const maxL = gl.getParameter(gl.MAX_ARRAY_TEXTURE_LAYERS), n = Math.min(mats.layers.length, maxL); let size = o.texture || (n > 110 ? 256 : 512), arr = null;
      if (n) { arr = new THREE.WebGLArrayRenderTarget(size, size, n, { type: THREE.UnsignedByteType, format: THREE.RGBAFormat, colorSpace: THREE.SRGBColorSpace, depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, anisotropy: 1 }); this.rts.push(arr); M.blit = fsMaterial({ name: 'photo-blit', frag: BLIT, uniforms: { tSrc: { value: null }, uBias: { value: 0 } } });
        for (let i = 0; i < n; i++) { const t = mats.layers[i].tex; M.blit.uniforms.tSrc.value = t; M.blit.uniforms.uBias.value = Math.max(0, Math.log2((t.image?.width || size) / size)); arr.texture.generateMipmaps = i === n - 1; p.fs(M.blit, { rt: arr, face: i, level: 0 }); if ((i & 7) === 7) { say((0.84 + 0.1 * i / n) * F); yield; } } this.check('textures'); }
      stats.textureMB = Math.round(n * size * size * 4 * 1.33 / 1e6); const px = 2 * Math.tan(this.cam.fov * Math.PI / 360) / this.rh, grid = new THREE.Vector4(...lights.org, lights.n);
      const U = this.U = { tNode: { value: tNode }, tTri: { value: tTri }, tMatT: { value: table }, tLamp: { value: lights.table }, tCell: { value: lights.cells }, tTex: { value: arr?.texture || null }, tCube: { value: p.env.src.texture }, tOld: { value: null }, uRun: { value: new THREE.Vector4(0, o.bounces, 0, arr ? 1 : 0) }, uLim: { value: new THREE.Vector4(1, 1, px, size) }, uEnvK: { value: new THREE.Vector3() }, uGridO: { value: grid } };
      if (!arr) { const d = this.nil = new THREE.DataArrayTexture(new Uint8Array(4), 1, 1, 1); d.needsUpdate = true; U.tTex.value = d; this.tex.push(d); }
      M.trace = fsMaterial({ name: 'photo-trace', outputs: 2, head: TRACE_HEAD, frag: TRACE, uniforms: U }); M.copy = fsMaterial({ name: 'photo-copy', frag: COPY, uniforms: { tSrc: { value: null }, uA: { value: 0 } } }); M.guide = add(fsMaterial({ name: 'photo-guide', outputs: 2, frag: GUIDE, uniforms: { uSub: this.uSub } }));
      let ready = false; warm(p, [M.trace], this.lit).then(() => { ready = true; }); const t0 = performance.now(); while (!ready && performance.now() - t0 < 90000) { this.idle = true; yield; } this.idle = false;
    }
    say(F); this.check('ready'); p.requestCut?.(); return true;
  }

  // ---------------------------------------------------------------- camera
  /** Lens position and pixel offset of sample k, from low-discrepancy sequences: any number of samples covers lens and pixel evenly. */
  place(k) {
    const c = this.G.camera, o = this.o, C = this.cam, sx = halton(k + 1, 2) - 0.5, sy = halton(k + 1, 3) - 0.5, tan = Math.tan(C.fov * Math.PI / 360), f = LENS.sensor * 0.5 / tan, asp = o.width / o.height; let lx = 0, ly = 0; const F = Math.max(0.15, o.focus || 0);
    if (o.fStop > 0 && o.focus > 0) { let R = Math.min(LENS.format * f / (2 * o.fStop), 0.05 * LENS.sensor * F / f); const u = halton(k + 1, 5), a = halton(k + 1, 7) * 2 * Math.PI, n = 9, s = Math.PI / n, blade = Math.cos(s) / Math.cos((((a % (2 * s)) + 2 * s) % (2 * s)) - s); R *= Math.sqrt(u) * (0.35 + 0.65 * blade); lx = Math.cos(a) * R; ly = Math.sin(a) * R; } // nine rounded blades
    const q = _q.copy(C.quat); _x.set(1, 0, 0).applyQuaternion(q); _y.set(0, 1, 0).applyQuaternion(q); c.position.copy(C.pos).addScaledVector(_x, lx).addScaledVector(_y, ly); c.quaternion.copy(q); c.fov = C.fov; c.aspect = asp; c.updateProjectionMatrix(); c.updateMatrixWorld();
    this.sub = [sx / this.rw, sy / this.rh]; this.jit = [this.sub[0] - 0.5 * lx / (F * tan * asp), this.sub[1] - 0.5 * ly / (F * tan)];
    const r = o.width / this.rw; this.uSub?.value.set(this.sub[0], this.sub[1], 2.0 / Math.max(1, 1 + (r - 1) * 0.25), 48 / Math.max(1e-6, this.p.ctx.exposureEstimate || 1));
  }
  /** p.beginFrame with our own offset: the lens shift is an off-axis projection, and the pipeline already lets every pass live with one (uJitter). */
  hookBegin() { const p = this.p; p.beginFrame = (dt) => { this.P.beginFrame.call(p, dt); const m = p.m, U = p.ubo, [x, y] = this.jit; p.jit.set(x, y); m.projJ.copy(m.proj); m.projJ.elements[8] += x * 2; m.projJ.elements[9] += y * 2; U.m4('uProjJ', m.projJ); U.v4('uJitter', x, y, p.pjit.x, p.pjit.y); }; }

  // ---------------------------------------------------------------- one displayed frame
  frame(real) {
    const p = this.p; if (p.gl.isContextLost() || this.state === 'failed' || this.paused) return; if (this.state === 'done') { if (this.G.harness) this.show(this.final?.texture); return; }
    try {
      if (this.state === 'prepare') { const t = performance.now(), slice = this.G.harness ? 400 : 22; do { const r = this.job.next(); if (r.done) { this.t.prep = performance.now() - this.t0; this.t1 = performance.now(); this.set('render'); break; } } while (performance.now() - t < slice && !this.idle); this.change(); return; }
      if (!this.pace()) return;
      if (this.state === 'render') { const t = performance.now(); this.o.method === 'pt' ? this.stepPT() : this.stepRaster(); this.t.cpu = performance.now() - t; } else if (this.state === 'denoise') this.stepDenoise();
      this.mark();
    } catch (e) { for (const k of ['beginFrame', 'runStage', 'drawScene']) delete p[k]; p.renderer.setRenderTarget(null); this.fail(e); }
  }
  /** One batch of GPU work at a time. Its size follows how many frames the last one took: two is the aim (about 30 ms), so the page stays alive and no driver watchdog wakes. Never more than a sixth of the picture, because sky is cheap and the tile after it may not be. */
  pace() {
    const gl = this.p.gl; if (!this.fence) return true; const s = gl.clientWaitSync(this.fence, 0, 0); this.waited++; if (s === gl.TIMEOUT_EXPIRED && this.waited < 600) return false; if (s === gl.WAIT_FAILED) this.check('wait'); gl.deleteSync(this.fence); this.fence = null;
    if (this.tiled) this.batch = Math.max(32 * 32, Math.min(Math.max(1 << 16, this.rw * this.rh / 6) / (1 + PhotoSession.losses * 3), this.waited <= 1 ? this.batch * 1.35 : this.waited === 2 ? this.batch : this.batch * Math.max(0.35, 2 / this.waited))); return true;
  }
  mark() { const gl = this.p.gl; this.fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush(); this.waited = 0; if (this.G.harness) this.batch = Math.max(this.batch, this.rw * this.rh); }

  /** Draw the next piece of a full-screen pass. Returns true when the pass is complete. */
  tile(mat, rt, W, H) {
    const c = (this.cursor ||= { x: 0, y: 0 }), strip = this.batch >= W * 16, w = strip ? W : Math.min(W - c.x, Math.max(32, Math.ceil(Math.sqrt(this.batch) / 16) * 16)), h = Math.min(H - c.y, strip ? Math.floor(this.batch / W) : Math.max(16, Math.floor(this.batch / w / 8) * 8)); if (strip) c.x = 0; else if (c.x === 0) c.h = h; const hh = strip ? h : Math.min(c.h || h, H - c.y);
    rt.scissorTest = true; rt.scissor.set(c.x, c.y, w, hh); this.p.fs(mat, rt); rt.scissorTest = false; this.tiled = true; c.x += w; if (c.x >= W) { c.x = 0; c.y += hh; } this.progressTile = c.y / H; if (c.y >= H) { this.cursor = null; return true; } return false;
  }

  // ---------------------------------------------------------------- path-traced sample
  stepPT() {
    const p = this.p, c = p.ctx, U = this.U; this.tiled = false; this.phase ||= 'begin';
    if (this.phase === 'begin') { this.beginPT(); this.phase = 'trace'; if (!this.G.harness) return; }
    if (this.phase === 'trace') { U.uRun.value.z = 0; U.tOld.value = null; if (!this.tile(this.mats.trace, this.lit, this.rw, this.rh)) return; this.phase = (this.wetNow = this.water()) ? 'mirror' : 'end'; if (!this.G.harness) return; }
    if (this.phase === 'mirror') { U.uRun.value.z = 1; U.tOld.value = this.p.sceneZ.texture; if (!this.tile(this.mats.trace, this.lit2, this.rw, this.rh)) return; this.phase = 'end'; if (!this.G.harness) return; }
    this.endPT(c); this.phase = 'begin'; this.sampled();
  }
  /** The G-buffer under a white sky without a lamp: what the materials draw then is their own colour. */
  primary() {
    const p = this.p, P = this.P, U = p.ubo, D = U.data, a = U.at, k = {}; this.place(this.n); this.hookBegin();
    p.runStage = (n) => {
      if (n === 'opaque') { D.set(k.sun, a.uSunColor); D.set(k.n, a.uLightN); D.set(k.sh, a.uSH); U.upload(); } // the real light back, before anything else reads it
      if (n === 'pre' || n === 'shadow' || n === 'opaque') P.runStage.call(p, n);
      if (n === 'shadow') { k.sun = D.slice(a.uSunColor, a.uSunColor + 3); k.n = D.slice(a.uLightN, a.uLightN + 4); k.sh = D.slice(a.uSH, a.uSH + 36); D.fill(0, a.uSunColor, a.uSunColor + 3); D.fill(0, a.uLightN, a.uLightN + 4); D.fill(0, a.uSH, a.uSH + 36); D[a.uSH] = D[a.uSH + 1] = D[a.uSH + 2] = Math.PI; }
    };
    p.drawScene = (l) => { if (l === 0) P.drawScene.call(p, l); };
    try { P.render.call(p, 1 / 60); } finally { delete p.runStage; delete p.drawScene; delete p.beginFrame; }
  }
  beginPT() {
    const p = this.p; this.primary(); const e = p.env.uPre?.uTint?.value, ex = Math.max(1e-6, p.ctx.exposureEstimate || 1), v = this.U; v.uRun.value.x = this.n; v.uLim.value.x = 60 / ex; v.uLim.value.y = 12 / ex; if (e) v.uEnvK.value.set(e.r, e.g, e.b); else v.uEnvK.value.set(1, 1, 1);
    if (this.n < GUIDES) p.fs(this.mats.guide, this.guide);
  }
  /** Draw into the first attachment of the G-buffer only. */
  paint(mat) { const p = this.p, gl = p.gl, r = p.renderer, a = mat.__auto; if (a) for (const [u, f] of a) u.value = f(p.ctx); r.setRenderTarget(p.gb); const N = gl.NONE, A = gl.COLOR_ATTACHMENT0; gl.drawBuffers([A, N, N, N]); p.fsq.mesh.material = mat; r.render(p.fsq.scene, p.fsq.cam); gl.drawBuffers([A, A + 1, A + 2, A + 3]); }
  /** Water refracts the image behind it, so that image has to be there first. Returns true when any was drawn. */
  water() {
    const p = this.p; if (!p.stage.water.some((w) => w.__on) || !(this.G.water?.bodies?.length || p.get('water')?.water?.bodies?.length)) return false;
    if (!this.lit2) { this.lit2 = this.rt(this.rw, this.rh, ['16', '16']); this.check('water'); } this.place(this.n); this.mats.copy.uniforms.tSrc.value = this.lit.textures[0]; this.paint(this.mats.copy); p.copied = -1; p.renderer.setRenderTarget(p.gb); this.P.runStage.call(p, 'water'); p.fs(p.mLin, p.lin[p.li]); this.clear(this.lit2); return (p.get('water')?.stats?.drawn ?? 1) > 0;
  }
  endPT(c) {
    const p = this.p, M = this.mats; this.place(this.n);
    if (this.wet === undefined) { M.join = fsMaterial({ name: 'photo-join', frag: 'uniform highp sampler2D tLit, tLit2, tDry; uniform float uWet; void main() { ivec2 q = ivec2(gl_FragCoord.xy); vec4 a = texelFetch(tLit, q, 0); if (uWet > 0.5 && texelFetch(tLinDepth, q, 0).r < texelFetch(tDry, q, 0).r - 0.0002) a.rgb = texelFetch(tColor, q, 0).rgb + texelFetch(tLit2, q, 0).rgb; fragColor = vec4(a.rgb, 0.0); }', uniforms: { tLit: { value: this.lit.textures[0] }, tLit2: { value: null }, tDry: { value: null }, uWet: { value: 0 } } }); this.wet = 0; }
    M.join.uniforms.tLit2.value = this.lit2?.textures[0] || this.lit.textures[0]; M.join.uniforms.tDry.value = this.wetNow ? p.sceneZ.texture : null; M.join.uniforms.uWet.value = this.wetNow ? 1 : 0; c.color = p.gb.textures[0]; p.fs(M.join, c.hdrTarget); p.swap();
    c.color = this.lit.textures[1]; try { this.finishScene(); } finally { c.color = p.gb.textures[0]; } this.splat(c.hdr, this.lit.textures[1]);
  }
  /** What pipeline.render() does between lighting and anti-aliasing. */
  finishScene() { const p = this.p, c = p.ctx, P = this.P; P.runStage.call(p, 'atmosphere'); p.depthTo(c.hdrRT, true); const sc = this.G.scene, au = sc.matrixWorldAutoUpdate; sc.matrixWorldAutoUpdate = false; P.drawScene.call(p, 1); sc.matrixWorldAutoUpdate = au; P.runStage.call(p, 'transparent'); p.depthTo(c.hdrRT, false); }

  // ---------------------------------------------------------------- raster sample
  stepRaster() {
    const p = this.p, P = this.P; this.tiled = false; this.place(this.n); this.hookBegin(); p.runStage = (n) => { if (n !== 'taa' && n !== 'post') P.runStage.call(p, n); };
    try { P.render.call(p, 1 / 60); } finally { delete p.runStage; delete p.beginFrame; } this.settle ??= 8; if (this.settle > 0) { this.settle--; return; } // ambient occlusion and bounce light settle over a few frames first
    this.splat(p.ctx.hdr, null); this.sampled();
  }

  // ---------------------------------------------------------------- sums, picture, end
  splat(src, sun) {
    const M = this.mats, u = M.splat.uniforms; u.tSrc.value = src; u.tSun.value = sun; if (this.blend) { this.p.fs(M.splat, this.sum); return; }
    u.tSum.value = this.sum.textures[0]; u.tSq.value = this.sum.textures[1]; this.p.fs(M.splat, this.sumB); [this.sum, this.sumB] = [this.sumB, this.sum]; M.mean.uniforms.tSum.value = this.sum.textures[0];
  }
  sampled() {
    this.n++; const now = performance.now(), el = (now - this.t1) / 1000; this.progress = this.n / this.total; const per = el / this.n; this.left = Math.max(0, (this.total - this.n) * per); if (this.n === 1) this.check('sample');
    if (this.n >= this.total || this.wantEnd) { this.t.render = now - this.t1; this.phase = null; if (this.mats.trace) { this.dn = 0; this.set('denoise'); } else { this.show(); this.end(); } return; }
    if (this.n <= 2 || now - this.shown > Math.max(350, Math.min(2500, per * 3000))) { this.show(); this.shown = now; } this.change();
  }
  /** The mean so far (or a finished image) through the game's post chain onto the canvas. */
  show(image) {
    const p = this.p, c = p.ctx, r = p.renderer; if (!image) { p.fs(this.mats.mean, this.mean); image = this.mean.texture; } if (!p.out) p.out = [p.createRT('out0', { size: 'out' }), p.createRT('out1', { size: 'out' })];
    p.oi = 0; c.outTarget = p.out[0]; c.hdrOut = c.hdrResolved = image; c.bloom = c.exposure = c.grade = c.overlay = null; c.grainDone = false; c.bloomStrength = 1; c.cut = true; this.P.runStage.call(p, 'post'); c.hdrPrev = null; r.setRenderTarget(null);
  }
  stepDenoise() {
    const M = this.mats, o = this.o, W = o.width, H = o.height, LV = 5;
    if (!M.init) { const g = { tG0: { value: this.guide.textures[0] }, tG1: { value: this.guide.textures[1] } }; M.init = fsMaterial({ name: 'photo-dn0', frag: DN_INIT, uniforms: { tSum: { value: this.sum.textures[0] }, tSq: { value: this.sum.textures[1] }, ...g } }); M.atrous = fsMaterial({ name: 'photo-dn', frag: ATROUS, uniforms: { tIn: { value: null }, uStep: { value: 1 }, uK: { value: 3 }, ...g } }); M.out = fsMaterial({ name: 'photo-dn1', frag: DN_DONE, uniforms: { tIn: { value: null }, ...g } }); this.ping = [this.rt(W, H, ['16']), this.mean]; }
    const B = this.batch; this.batch = Math.max(this.batch, W * 64); const k = this.dn, A = this.ping; let ok;
    if (k === 0) ok = this.tile(M.init, A[0], W, H); else if (k <= LV) { M.atrous.uniforms.tIn.value = A[(k + 1) & 1].texture; M.atrous.uniforms.uStep.value = 1 << (k - 1); ok = this.tile(M.atrous, A[k & 1], W, H); } else { M.out.uniforms.tIn.value = A[LV & 1].texture; ok = this.tile(M.out, A[(LV + 1) & 1], W, H); }
    if (this.batch < B) this.batch = B; if (!ok) return; this.dn++; this.progress = this.dn / (LV + 2); if (k > LV) { this.final = A[(LV + 1) & 1]; this.show(this.final.texture); this.check('denoise'); this.end(); } else this.change();
  }
  end() { this.set('done'); this.progress = 1; this._ok(this); }
  /** Put the finished picture on the canvas again and hand it to fn in the same task (the drawing buffer is not preserved). */
  grab(fn) { this.show(this.final?.texture); return fn(this.G.canvas); }
  info() { return { state: this.state, n: this.n, size: `${this.o.width}x${this.o.height}`, render: `${this.rw}x${this.rh}`, batch: this.batch | 0, ...this.stats, prepMs: Math.round(this.t.prep), renderMs: Math.round(this.t.render) }; }
}
