// Heat haze, shock fronts and anything else that bends light: a quarter-size buffer of screen offsets that the final pass follows. Order 40 of stage 'post'. Costs nothing while the buffer is empty.
//   ctx.heat   RG16F, offset in fractions of the picture height (x right, y up), added up over all sources
// WRITE TO IT (G.render.get('heat')):
//   .haze({pos, radius=.5, height=1.6, strength=1, life=0 s, rise=1}) -> h     shimmering air over something hot. pos: Vector3 | [x,y,z] | Object3D (followed). life 0: until h.stop(fade)
//   .ring({pos, radius=4, life=.45, strength=1, width=.22, flat=false}) -> h   a pressure front running outwards; flat: lying on the ground, else facing the camera
//   .add(object3D) / .remove(object3D)    your own meshes. Keep them in the scene for their transform but off layers 0..3 (add() puts them on layer 4). Material: heat.material(frag, uniforms), or any additive
//                                         RawShaderMaterial that writes the offset to rg. In frag you have vUv (0..1 over the mesh uv), vView (view position), and must define  vec2 bend(vec2 uv)  in METRES at the
//                                         surface; projection, occlusion by nearer things and edge safety are done for you.
// Already wired: every burning fire and slag light near the camera shimmers; Agneya, Vayavya, perfect catches, parries, roars and the start of Rudra send a front. An effect that draws its own sets heat.events = false.
// accessibility.reducedMotion halves it.
import * as THREE from 'three';
import { FRAME_GLSL } from '../glsl/common.js';
import { additive, ease, clamp, postClock, setting } from '../post/util.js';
const LAYER = 4, MAX = 24;
const TAIL = /* glsl */`
void main() { vec2 uv = gl_FragCoord.xy / uHpx; float z = -vView.z, zs = texelFetch(tLinDepth, ivec2(uv * uRes.xy), 0).r; float k = clamp((zs - z + uSoft) / (2.0 * uSoft), 0.0, 1.0); if (k <= 0.0) discard;
  vec2 o = bend(vUv) * uProj[1][1] * 0.5 / max(z, 0.4) * k * uAmt; float l = length(o); o *= min(1.0, 0.03 / max(l, 1e-5)); vec2 to = uv + o * vec2(uOutRes.y * uOutRes.z, 1.0);
  float zt = texelFetch(tLinDepth, ivec2(clamp(to, vec2(0.0), vec2(0.9999)) * uRes.xy), 0).r; o *= clamp((zt - z + uSoft) / uSoft, 0.0, 1.0); // never pull a nearer thing into the shimmer behind it
  fragColor = vec4(o, 0.0, 0.0); }`;
const HEAD = `precision highp float;\nprecision highp int;\nprecision highp sampler2D;\n${FRAME_GLSL}`, UNI = `in vec2 vUv; in vec3 vView; out highp vec4 fragColor; uniform highp sampler2D tLinDepth; uniform sampler2D tNoise; uniform vec2 uHpx; uniform float uSoft, uAmt;\n`;
// built-in sources: one instanced quad. iA: xyz position, w kind (0 haze, 1 ring facing, 2 ring flat)   iB: radius, height, strength, progress   iC: seed, width
const QV = HEAD + /* glsl */`in vec3 position; in vec4 iA, iB; in vec2 iC; out vec2 vUv; out vec3 vView; flat out vec4 vB; flat out vec3 vK;
void main() { vec2 p = position.xy; vUv = p * 0.5 + 0.5; vB = iB; vK = vec3(iA.w, iC); vec3 w;
  if (iA.w > 1.5) w = iA.xyz + vec3(p.x, 0.0, -p.y) * iB.x; else if (iA.w > 0.5) { vec4 v = uView * vec4(iA.xyz, 1.0); v.xy += p * iB.x; vView = v.xyz; gl_Position = uProj * v; return; }
  else { vec3 r = vec3(uInvView[0].x, 0.0, uInvView[0].z); w = iA.xyz + normalize(r + 1e-5) * p.x * iB.x * (1.0 + 0.35 * vUv.y) + vec3(0.0, vUv.y * iB.y, 0.0); }
  vec4 v = uView * vec4(w, 1.0); vView = v.xyz; gl_Position = uProj * v; }`;
const QF = HEAD + UNI + /* glsl */`flat in vec4 vB; flat in vec3 vK;
vec2 bend(vec2 uv) { vec2 p = uv * 2.0 - 1.0;
  if (vK.x > 0.5) { float r = length(p), w = vK.z, d = (r - (1.0 - w)) / w; if (abs(d) > 1.0) return vec2(0.0); float s = (1.0 - d * d); s *= s * d; return p / max(r, 1e-3) * s * 0.2 * vB.z * sqrt(vB.x) * (1.0 - vB.w) * (1.0 - vB.w); } // squeezed ahead of the front, stretched behind it
  float t = uTime, m = (1.0 - p.x * p.x); m *= m * smoothstep(0.0, 0.12, uv.y) * (1.0 - smoothstep(0.35, 1.0, uv.y)); vec2 q = vec2(p.x * vB.x, uv.y * vB.y) * 0.42 + vK.y; // metres, so big fires have as fine a shimmer as small ones
  vec2 n = textureLod(tNoise, q * vec2(1.0, 0.55) - vec2(0.0, t * 0.34), 0.0).rg + textureLod(tNoise, q * vec2(2.3, 1.2) - vec2(0.13 * t, t * 0.71), 0.0).gr * 0.5 - 0.75; return n * vec2(0.12, 0.085) * m * vB.z * vB.w * smoothstep(0.8, 4.0, -vView.z); } // with the eye inside the hot air a metre is half the picture: walls turned to rubber
` + TAIL;
const _v = new THREE.Vector3();
export default class HeatPass {
  static id = 'heat'; static stage = 'post'; static order = 40;
  constructor(p, G) {
    this.p = p; this.G = G; this.clock = postClock(G); this.src = []; this.meshes = []; this.events = true; this.scene = new THREE.Scene(); this.scene.matrixWorldAutoUpdate = false; this.fires = []; this.scan = 0; const v = (x) => ({ value: x });
    this.u = { tLinDepth: v(null), tNoise: v(null), uHpx: v(new THREE.Vector2()), uSoft: v(0.35), uAmt: v(1) }; const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    const A = (n, k) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(MAX * k), k); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(n, a); return a; }; this.a = A('iA', 4); this.b = A('iB', 4); this.c = A('iC', 2); g.instanceCount = 0;
    const m = additive(new THREE.RawShaderMaterial({ name: 'heat-sources', glslVersion: THREE.GLSL3, uniforms: this.u, vertexShader: QV, fragmentShader: QF, side: THREE.DoubleSide })); m.toneMapped = false; this.quad = new THREE.Mesh(g, m); this.quad.frustumCulled = false; this.quad.layers.set(LAYER); this.quad.matrixAutoUpdate = this.quad.matrixWorldAutoUpdate = false;
    const on = (t, f) => G.events.on(t, (e) => { if (this.events) f(e || {}); }), P = (q, h = 0) => { const o = q || G.player?.pos; if (!o) return null; return new THREE.Vector3(o.x ?? o[0], (o.y ?? o[1]) + h, o.z ?? o[2]); };
    on('astra:cast', (e) => { const at = P(e.pos); if (!at) return; if (e.id === 'agni' || e.id === 'agneya') { const d = e.dir || { x: 0, z: 0 }; for (let i = 1; i <= 3; i++) this.haze({ pos: [at.x + d.x * i * 1.7, at.y - 1.0, at.z + d.z * i * 1.7], radius: 0.7 + 0.45 * i, height: 2.4, strength: 1.5, life: 1.1 + 0.3 * i }); } else if (e.id === 'vayu' || e.id === 'vayavya') this.ring({ pos: at, radius: 6, life: 0.6, strength: 0.9, width: 0.34 }); });
    on('vajra:catch', (e) => { if (e.perfect) { const at = P(e.pos || G.vajra?.pos); if (at) this.ring({ pos: at, radius: 1.5, life: 0.28, strength: 0.6 }); } }); on('combat:parried', (e) => { const at = P(e.point, e.point ? 0 : 1.2); if (at) this.ring({ pos: at, radius: 2.0, life: 0.34, strength: 0.7 }); });
    on('boss:roar', (e) => { const at = P(e.pos || G.boss?.current?.pos, 2); if (at) this.ring({ pos: at, radius: 16, life: 0.9, strength: 0.5, width: 0.3 }); }); on('rudra:start', () => { const at = P(null, 1.1); if (at) this.ring({ pos: at, radius: 7, life: 0.55, strength: 1.1 }); });
  }
  _put(o) { const h = { kind: 0, radius: 0.5, height: 1.6, strength: 1, life: 0, rise: 1, width: 0.22, t: 0, k: 0, out: 0, seed: (this.seed = ((this.seed || 0) + 0.3819) % 1), ...o, stop(f = 0.5) { this.out = f > 0 ? 1 / f : 1e6; }, at: new THREE.Vector3() }; const q = o.pos; h.obj = q?.isObject3D ? q : null; if (!h.obj && q) h.at.set(q.x ?? q[0], q.y ?? q[1], q.z ?? q[2]); h.move = (w) => { h.at.set(w.x ?? w[0], w.y ?? w[1], w.z ?? w[2]); }; if (this.src.length > 40) this.src.shift(); this.src.push(h); return h; }
  haze(o = {}) { return this._put({ ...o, kind: 0 }); }
  ring(o = {}) { return this._put({ radius: 4, life: 0.45, ...o, kind: o.flat ? 2 : 1 }); }
  add(m) { m.traverse((o) => o.layers.set(LAYER)); if (!this.meshes.includes(m)) this.meshes.push(m); return m; }
  remove(m) { const i = this.meshes.indexOf(m); if (i >= 0) this.meshes.splice(i, 1); }
  material(frag, uniforms = {}) { const m = additive(new THREE.RawShaderMaterial({ name: 'heat-custom', glslVersion: THREE.GLSL3, uniforms: { ...this.u, ...uniforms }, side: THREE.DoubleSide, vertexShader: HEAD + 'in vec3 position; in vec2 uv; uniform mat4 modelMatrix; out vec2 vUv; out vec3 vView; void main() { vUv = uv; vec4 v = uView * modelMatrix * vec4(position, 1.0); vView = v.xyz; gl_Position = uProj * v; }', fragmentShader: HEAD + UNI + frag + TAIL })); m.toneMapped = false; return m; }
  /** Fires of the world: the nearest six within 32 m. */
  world() {
    const L = this.G.world?.lights?.list, c = this.G.camera.matrixWorld.elements, F = this.fires; if (!L) { F.length = 0; return; } if (this.scan-- > 0) return; this.scan = 20; F.length = 0;
    for (const l of L) { if ((l.type !== 'fire' && l.type !== 'slag') || !l.on || l.k < 0.2) continue; const d = Math.hypot(l.pos.x - c[12], l.pos.y - c[13], l.pos.z - c[14]); if (d < 32) { l.__hd = d; F.push(l); } } F.sort((a, b) => a.__hd - b.__hd); if (F.length > 6) F.length = 6;
  }
  write(n, x, y, z, kind, r, h, s, p, seed, w) { const a = this.a.array, b = this.b.array, c = this.c.array, o = n * 4; a[o] = x; a[o + 1] = y; a[o + 2] = z; a[o + 3] = kind; b[o] = r; b[o + 1] = h; b[o + 2] = s; b[o + 3] = p; c[n * 2] = seed; c[n * 2 + 1] = w; return n + 1; }
  enabled() {
    const dt = this.G.time.dt || 0; this.world(); let n = 0; for (const l of this.fires) { const slag = l.type === 'slag', s = l.size || 1; n = this.write(n, l.pos.x, l.pos.y + (slag ? 0 : s * 0.45), l.pos.z, 0, slag ? 1.5 : 0.3 + s * 0.42, slag ? 2.2 : 0.9 + s * 1.5, (slag ? 0.7 : 1) * (1 - ((l.__hd - 22) > 0 ? Math.min(1, (l.__hd - 22) / 10) : 0)), l.k, (l.id * 0.3819) % 1, 0); }
    const S = this.src; for (let i = S.length - 1; i >= 0; i--) { const h = S[i]; h.t += dt; if (h.out) { h.fade = (h.fade ?? 1) - dt * h.out; } if ((h.life > 0 && h.t >= h.life) || h.fade <= 0) { S.splice(i, 1); continue; } if (n >= MAX) continue; if (h.obj) h.at.setFromMatrixPosition(h.obj.matrixWorld);
      if (h.kind) { const u = h.t / h.life, e = 1 - (1 - u) ** 2.4; n = this.write(n, h.at.x, h.at.y, h.at.z, h.kind, Math.max(0.05, h.radius * e), 0, h.strength, u, h.seed, h.width); } else { h.k += (1 - h.k) * ease(6, dt || 0.1); const e = h.life > 0 ? clamp((h.life - h.t) / (h.life * 0.5), 0, 1) : 1; n = this.write(n, h.at.x, h.at.y, h.at.z, 0, h.radius, h.height, h.strength, h.k * e * (h.fade ?? 1), h.seed, 0); } }
    this.quad.geometry.instanceCount = n; this.n = n; return n + this.meshes.length > 0;
  }
  render(ctx) {
    const u = this.u, r = ctx.renderer; if (!this.rt) this.rt = this.p.createRT('heat', { size: 'out', scale: 0.25, format: THREE.RGFormat }); u.tLinDepth.value = ctx.linDepth; u.tNoise.value = ctx.noiseTex; u.uHpx.value.set(this.rt.width, this.rt.height); u.uAmt.value = setting(this.G, 'accessibility.reducedMotion', 0) ? 0.5 : 1;
    this.a.needsUpdate = this.b.needsUpdate = this.c.needsUpdate = true; const C = this.scene.children; C.length = 0; if (this.n) C.push(this.quad); for (const m of this.meshes) if (m.visible) C.push(m); if (!C.length) return; // borrowed, not re-parented: their world matrices are already up to date
    const cam = ctx.camera, mask = cam.layers.mask; cam.layers.set(LAYER); r.setRenderTarget(this.rt); r.clear(true, false, false); r.render(this.scene, cam); cam.layers.mask = mask; C.length = 0; ctx.heat = this.rt.texture;
  }
  debugState() { return { sources: this.n || 0, meshes: this.meshes.length }; }
}
