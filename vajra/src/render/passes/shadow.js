// Shadow maps for the key light (4 cascades, 2x2 tiles of one depth texture) and one hero spot/point light.
// three's own WebGLShadowMap does the traversal, culling and buffer uploads; the "lights" it sees are the slots below, so there is no light in the scene graph
// and no material recompile. Far cascades refresh on a stagger. After the maps, a quarter-size nearest-blocker map is built for contact-hardening penumbrae.
// Published on ctx.shadow: { map, blockers, heroMap, matrices[4], splits[4], texel[4], size, count, hero, glsl }.
import * as THREE from 'three';
import { fsMaterial } from '../fullscreen.js';
import { SHADOW } from '../glsl/common.js';
import { LAYER } from '../quality.js';

const _v = new THREE.Vector3(), _c = new THREE.Vector3(), _r = new THREE.Vector3(), _u = new THREE.Vector3(), _d = new THREE.Vector3(), _m = new THREE.Matrix4();
const BIAS = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1), ONE = new THREE.Vector2(1, 1);

/** A view volume that also turns away what would cover less than two texels of its map each way from the middle: a bell rope 100 m off is a draw call and no shadow. */
class View extends THREE.Frustum {
  constructor() { super(); this.min = 0; }
  intersectsObject(o) { const b = o.boundingSphere !== undefined ? o.boundingSphere : o.geometry.boundingSphere; if (this.min > 0 && b && b.radius * o.matrixWorld.getMaxScaleOnAxis() < this.min) return false; return super.intersectsObject(o); }
}
/** Quacks like a three Light + LightShadow, enough for WebGLShadowMap.render(). */
class Slot {
  constructor(cam, tile) {
    this.camera = cam; this.tile = tile; this.shadow = this; this.name = 'slot'; this.isPointLight = false; this.autoUpdate = false; this.needsUpdate = false; this.map = null;
    this.mapSize = new THREE.Vector2(); this.vp = new THREE.Vector4(0, 0, 1, 1); this.frustum = new View(); this.matrix = new THREE.Matrix4(); this.live = false;
    this.texel = 1; this.range = 1; this.far = 0; this.center = new THREE.Vector3(); this.dir = new THREE.Vector3(); this.extent = 1;
  }
  getFrameExtents() { const s = this.mapSize.x, m = this.map; m.scissorTest = true; m.scissor.set(this.vp.x * s, this.vp.y * s, s, s); m.viewport.copy(m.scissor); return ONE; } // called right before the clear: restrict it to our tile
  getViewportCount() { return 1; }
  getViewport() { return this.vp; }
  updateMatrices() {}
  getFrustum() { return this.frustum; }
  place() { const c = this.camera; c.updateMatrixWorld(true); c.matrixWorldInverse.copy(c.matrixWorld).invert(); _m.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse); this.frustum.setFromProjectionMatrix(_m); this.matrix.multiplyMatrices(BIAS, _m); }
}

export default class ShadowPass {
  static id = 'shadow'; static stage = 'shadow'; static order = 0;
  constructor(p, G) {
    this.p = p; this.G = G; this.slots = []; this.lights = [];
    for (let i = 0; i < 4; i++) { const c = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); const s = new Slot(c, i); s.vp.set(i & 1, i >> 1, 1, 1); this.slots.push(s); }
    this.hero = new Slot(new THREE.PerspectiveCamera(60, 1, 0.1, 30), 0); this.heroLight = null; this.frame = 0; this.empty = new THREE.Scene(); this.empty.matrixWorldAutoUpdate = false;
    this.cam = new THREE.PerspectiveCamera(); this.cam.layers.set(LAYER.OPAQUE); this.cam.layers.enable(LAYER.SHADOW_ONLY); this.splits = [0, 0, 0, 0]; this.matrices = this.slots.map((s) => s.matrix); this.texel = [1, 1, 1, 1];
    let armed = null, mine = null; const hook = () => { const sm = p.renderer.shadowMap; if (sm === mine) return; mine = sm; const base = sm.render; sm.enabled = true; sm.render = () => { if (armed) base.call(sm, armed, p.G.scene, this.cam); }; }; hook();
    this.fire = (list) => { hook(); armed = list; // three makes a new shadowMap object after a context restore
      try { p.renderer.render(this.empty, this.cam); } finally { armed = null; } };
    this.mBlk = fsMaterial({ name: 'shadow-blockers', uniforms: { tRaw: { value: null }, uTile: { value: new THREE.Vector4() } }, frag: /* glsl */`uniform highp sampler2D tRaw; uniform vec4 uTile;
void main() { ivec2 b = ivec2(gl_FragCoord.xy) * 4, lo = ivec2(uTile.xy), hi = ivec2(uTile.zw) - 1; float z = 1.0;
  for (int y = 0; y < 4; y++) for (int x = 0; x < 4; x++) z = min(z, texelFetch(tRaw, clamp(b + ivec2(x, y), lo, hi), 0).r); fragColor = vec4(z); }` });
    this.pub = { map: null, blockers: null, heroMap: null, matrices: this.matrices, splits: this.splits, texel: this.texel, size: 0, count: 4, hero: null, glsl: SHADOW };
  }
  enabled(q) { return q.shadowSize > 0; }
  build(size) {
    this.dispose(); const mk = (w, n) => { const depth = new THREE.DepthTexture(w, w, THREE.UnsignedIntType); depth.compareFunction = THREE.LessEqualCompare; depth.minFilter = depth.magFilter = THREE.LinearFilter; depth.name = n;
      const rt = new THREE.WebGLRenderTarget(w, w, { format: THREE.RedFormat, type: THREE.UnsignedByteType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthTexture: depth, depthBuffer: true }); rt.texture.name = n + '-c'; return rt; };
    this.size = size; this.rt = mk(size, 'shadow'); this.heroRT = mk(1024, 'hero-shadow'); this.blk = new THREE.WebGLRenderTarget(size / 4, size / 4, { format: THREE.RedFormat, type: THREE.FloatType, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }); this.blk.texture.name = 'shadow-blockers';
    for (const s of this.slots) { s.map = this.rt; s.mapSize.set(size / 2, size / 2); s.live = false; } this.hero.map = this.heroRT; this.hero.mapSize.set(1024, 1024); this.hero.live = false;
    this.p.renderer.initRenderTarget(this.rt); this.p.renderer.initRenderTarget(this.heroRT); this.p.vram.shadow = size * size * 5 + 1024 * 1024 * 5 + size * size / 16 * 4;
  }
  invalidate() { for (const s of this.slots) s.live = false; }

  fit(i, near, far, cam, dir, casterRange) {
    // bounding sphere of the frustum slice: constant size, so texel snapping holds while the camera turns
    const s = this.slots[i], t = Math.tan(cam.fov * Math.PI / 360) / cam.zoom, k = t * t * (1 + cam.aspect * cam.aspect), zc = Math.min(far, 0.5 * (near + far) * (1 + k)), r = Math.ceil(Math.sqrt(Math.max((far - zc) ** 2 + far * far * k, (zc - near) ** 2 + near * near * k)) * 8) / 8;
    _c.set(0, 0, -zc).applyMatrix4(cam.matrixWorld); _d.copy(dir); _u.set(0, 1, 0); if (Math.abs(_d.y) > 0.995) _u.set(0, 0, 1); _r.crossVectors(_u, _d).normalize(); _u.crossVectors(_d, _r).normalize();
    const res = this.size / 2, ext = r * res / (res - 8), texel = 2 * ext / res, x = Math.floor(_c.dot(_r) / texel) * texel, y = Math.floor(_c.dot(_u) / texel) * texel, z = _c.dot(_d), back = casterRange + r, c = s.camera;
    c.position.set(0, 0, 0).addScaledVector(_r, x).addScaledVector(_u, y).addScaledVector(_d, z + back); c.up.copy(_u); _m.lookAt(c.position, _v.copy(c.position).sub(_d), _u); c.quaternion.setFromRotationMatrix(_m);
    c.left = c.bottom = -ext; c.right = c.top = ext; c.near = 0; c.far = back + r * 1.6 + 30; c.updateProjectionMatrix(); s.place(); s.texel = this.texel[i] = texel; s.frustum.min = i > 1 ? texel * 2 : 0; s.range = c.far; s.far = this.splits[i] = far; s.needsUpdate = true; s.live = true; s.dir.copy(dir); s.extent = r; s.center.set(0, 0, -zc).applyMatrix4(cam.matrixWorld); s.zc = zc;
  }
  /** Has the view drifted off a cascade that is waiting for its turn? */
  drifted(s, cam) { return _v.set(0, 0, -s.zc).applyMatrix4(cam.matrixWorld).distanceTo(s.center) > s.extent * 0.12; }
  render(ctx) {
    const p = this.p, q = ctx.q, cam = this.G.camera, U = p.ubo, sun = ctx.sun; if (!this.rt || this.size !== q.shadowSize) this.build(q.shadowSize);
    this.frame++; const n = q.shadowCascades;
    const list = this.lights; list.length = 0;
    if (sun.intensity > 0) {
      const F = q.shadowDistance, N0 = Math.max(cam.near, 0.1); let prev = N0;
      for (let i = 0; i < n; i++) {
        const f = (i + 1) / n, far = i === n - 1 ? F : 0.84 * N0 * Math.pow(F / N0, 0.42 + 0.58 * f) + 0.16 * (N0 + (F - N0) * f * f * f), s = this.slots[i], every = ctx.cut || s.dir.distanceToSquared(sun.dir) > 3e-5 || !s.live || !q.shadowStagger ? 1 : i < 2 ? 1 : i === 2 ? 3 : 6; // 24 to 75 m, and beyond: never both in one frame. A sun that creeps through a long fade waits its turn too, a third of a degree at most
        if (every === 1 || (this.frame + i) % every === 0 || this.drifted(s, cam)) { this.fit(i, prev * 0.92, far, cam, sun.dir, q.shadowCasterRange); list.push(s); } prev = far;
      }
    }
    // hero light: a SpotLight or PointLight with castShadow
    const L = p.heroLight, H = this.hero; if (L) {
      const c = H.camera; _v.setFromMatrixPosition(L.matrixWorld); c.position.copy(_v); if (L.isSpotLight) { _c.setFromMatrixPosition(L.target.matrixWorld); c.fov = Math.min(150, L.angle * 2 * 180 / Math.PI + 2); } else { _c.copy(L.userData.aim || cam.position); if (!L.userData.aim) _c.y -= 1; c.fov = 120; }
      c.near = 0.08; c.far = L.distance || 25; c.up.set(0, 1, 0); _d.subVectors(_c, _v).normalize(); if (Math.abs(_d.y) > 0.98) c.up.set(0, 0, 1); c.lookAt(_c); c.updateProjectionMatrix(); H.place(); H.needsUpdate = true; list.push(H);
    }
    if (list.length) { this.fire(list); this.blockers(list, n); }
    for (let i = 0; i < 4; i++) { const s = this.slots[i]; U.m4('uShadowMat', s.matrix, i); U.v4('uShadowInfo', s.texel, s.range, s.far, i < n && s.live && sun.intensity > 0 ? 1 : 0, i); }
    U.v4('uShadowCfg', q.shadowTaps, 1 / this.size, n, 1); U.m4('uHeroMat', H.matrix); U.v4('uHeroCfg', L ? p.heroIndex : 0, 1 / 1024, H.camera.near, H.camera.far);
    const o = this.pub; o.map = this.rt.depthTexture; o.blockers = this.blk.texture; o.heroMap = this.heroRT.depthTexture; o.size = this.size; o.count = n; o.hero = L || null;
  }
  blockers(list, n) {
    const r = this.p.renderer, gl = r.getContext(), t = r.properties.get(this.rt.depthTexture).__webglTexture; if (!t) return; let any = false; for (const s of list) if (s !== this.hero) any = true; if (!any) return;
    const par = (m, f) => { r.state.activeTexture(gl.TEXTURE0); r.state.bindTexture(gl.TEXTURE_2D, t); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, m); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, f); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, f); };
    par(gl.NONE, gl.NEAREST); this.mBlk.uniforms.tRaw.value = this.rt.depthTexture; const h = this.size / 2, b = h / 4; this.blk.scissorTest = true;
    for (const s of list) { if (s === this.hero) continue; const x = s.vp.x, y = s.vp.y; this.mBlk.uniforms.uTile.value.set(x * h, y * h, (x + 1) * h, (y + 1) * h); this.blk.scissor.set(x * b, y * b, b, b); this.p.fs(this.mBlk, this.blk); }
    par(gl.COMPARE_REF_TO_TEXTURE, gl.LINEAR);
  }
  dispose() { this.rt?.dispose(); this.heroRT?.dispose(); this.blk?.dispose(); this.rt = null; }
}
