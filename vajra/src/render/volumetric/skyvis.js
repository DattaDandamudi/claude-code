// How much sky a point in the air can see. One depth map looking straight down on everything that casts shadows (roofs, canopies, walls), redrawn only when the camera has walked away from its
// centre or the world changed; the fog shader takes a couple of random taps per froxel and frame and lets time average them. Without this, halls fill with blue skylight and look like a grey overlay.
// Uses the shadow pass's own plumbing (three's WebGLShadowMap: culling, instancing, cut-outs), so it costs one far-cascade refresh every fifteen metres or so.
import * as THREE from 'three';
import { shared } from '../materials/patch.js';
const SIZE = 512, EXT = 56, UP = 60, DOWN = 60, ONE = new THREE.Vector2(1, 1), _m = new THREE.Matrix4();
const BIAS = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
class DownSlot { // quacks like a three light + shadow, as in passes/shadow.js
  constructor() { const c = this.camera = new THREE.OrthographicCamera(-EXT, EXT, EXT, -EXT, 0, UP + DOWN); c.up.set(0, 0, -1); this.shadow = this; this.name = 'sky-slot'; this.isPointLight = false; this.autoUpdate = false; this.needsUpdate = false; this.map = null; this.mapSize = new THREE.Vector2(SIZE, SIZE); this.vp = new THREE.Vector4(0, 0, 1, 1); this.frustum = new THREE.Frustum(); this.matrix = new THREE.Matrix4(); }
  getFrameExtents() { const m = this.map; m.scissorTest = false; m.viewport.set(0, 0, SIZE, SIZE); return ONE; }
  getViewportCount() { return 1; } getViewport() { return this.vp; } updateMatrices() {} getFrustum() { return this.frustum; }
  place(x, y, z) { const c = this.camera; c.position.set(x, y + UP, z); c.quaternion.setFromRotationMatrix(_m.lookAt(c.position, new THREE.Vector3(x, y, z), c.up)); c.updateMatrixWorld(true); c.matrixWorldInverse.copy(c.matrixWorld).invert(); c.updateProjectionMatrix(); _m.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse); this.frustum.setFromProjectionMatrix(_m); this.matrix.multiplyMatrices(BIAS, _m); }
}
export class SkyVis {
  constructor(p, G) {
    this.p = p; this.G = G; this.slot = null; this.at = new THREE.Vector3(1e9, 0, 0); this.dirty = true; this.age = 0; this.draws = 0;
    const S = shared.uniforms; this.uniforms = { tSkyVis: S.tSkyVis, uSkyMat: S.uSkyMat, uSkyCfg: S.uSkyCfg }; this.hid = []; // the same objects every patched material reads: roofs keep rain and snow off the floor
    for (const e of ['world:built', 'chapter:enter', 'gl:restored', 'baori:changed']) G.events.on(e, () => { this.dirty = true; });
  }
  build() {
    const d = new THREE.DepthTexture(SIZE, SIZE, THREE.UnsignedIntType); d.compareFunction = THREE.LessEqualCompare; d.minFilter = d.magFilter = THREE.LinearFilter; d.name = 'sky-vis';
    this.rt = new THREE.WebGLRenderTarget(SIZE, SIZE, { format: THREE.RedFormat, type: THREE.UnsignedByteType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthTexture: d, depthBuffer: true }); this.rt.texture.name = 'sky-vis-c'; this.p.renderer.initRenderTarget(this.rt); this.slot = new DownSlot(); this.slot.map = this.rt; this.uniforms.tSkyVis.value = d;
  }
  /** @returns true when it was redrawn. */
  update(ctx) {
    const S = this.p.get('shadow'), c = this.uniforms.uSkyCfg.value; if (!S?.__on || !S.fire) { if (!this.rt) this.build(); c.x = 0; return false; } if (!this.slot) this.build();
    const q = ctx.cameraPos, a = this.at, far = Math.max(Math.abs(q.x - a.x), Math.abs(q.z - a.z), Math.abs(q.y - a.y) * 0.7); this.age += ctx.dt; if (this.dirty) { this.dirty = false; this.age = 1e9; }
    if (far < 14 && this.age < 12) return false; // the slow refresh catches kits that streamed in, doors, collapsed walls
    this.age = 0; a.copy(q); const t = 2 * EXT / SIZE; this.slot.place(Math.round(q.x / t) * t, Math.round(q.y), Math.round(q.z / t) * t); this.slot.needsUpdate = true;
    const hid = this.hid; hid.length = 0; this.G.scene.traverseVisible((o) => { if (o.isSkinnedMesh || o.userData.noCover) hid.push(o); }); if (this.G.player?.root?.visible) hid.push(this.G.player.root); for (const o of hid) o.visible = false; // people are not roofs
    try { S.fire([this.slot]); } finally { for (const o of hid) o.visible = true; } hid.length = 0; this.draws++; this.uniforms.uSkyMat.value.copy(this.slot.matrix); c.x = 1; return true;
  }
  dispose() { this.rt?.dispose(); }
}
export const SKYVIS = /* glsl */`
uniform highp sampler2DShadow tSkyVis; uniform mat4 uSkyMat; uniform vec4 uSkyCfg; // on, floor
float skyTap(vec3 p) { vec3 q = (uSkyMat * vec4(p, 1.0)).xyz; if (any(greaterThan(abs(q.xy - 0.5), vec2(0.495))) || q.z < 0.0) return 1.0; return textureLod(tSkyVis, vec3(q.xy, min(q.z, 0.9999) - 0.0008), 0.0); }
/** 0..1. Two probes a frame: one almost overhead, one out to the side and up. r: four random numbers. */
float skyVis(vec3 p, vec4 r) {
  if (uSkyCfg.x < 0.5) return 1.0;
  float a = r.x * 6.2831853, d = 2.6 * r.y, b = a + 2.4, e = mix(3.0, 15.0, r.z * r.z);
  return 0.5 * skyTap(p + vec3(cos(a) * d, d * 0.8, sin(a) * d)) + 0.5 * skyTap(p + vec3(cos(b) * e, e * mix(0.15, 1.1, r.w), sin(b) * e));
}
`;
