// Every small lamp lights its own patch of stone. The renderer's pool has a dozen real lights and keeps them for what is near; the other hundreds are drawn here as what they are: a hand's breadth of
// flame that reaches two metres and no further. One instanced draw of quads over the lit image: depth gives the place, the G-buffer normal the relief, and a pixel out of reach ends after one read.
// Added after the composite and before the air, so mist, reflections and the black water all see it. Cost: per lamp the pixels of its reach (a 2.4 m sphere), three reads each. Off on 'low'.
import * as THREE from 'three';
import { FRAME_GLSL, COMMON } from '../../../render/glsl/common.js';

const MAXL = 900;
const VS = `precision highp float; precision highp int;
in vec3 position; in vec4 aL, aC; flat out vec4 vL; flat out vec3 vC;
${FRAME_GLSL}
void main() { vec3 c = (uView * vec4(aL.xyz, 1.0)).xyz; vL = vec4(c, aL.w); vC = aC.rgb; float z = max(-c.z - aL.w, 0.3); vec3 f = vec3(c.xy * (z / max(-c.z, 0.3)), -z); // quad on the near side of the sphere, a little too large
  f.xy = c.xy * (z / max(-c.z, z)) + position.xy * aL.w * 1.08; gl_Position = uProjJ * vec4(f, 1.0); gl_Position.z = 0.0; }`;
const FS = `precision highp float; precision highp int; precision highp sampler2D;
flat in vec4 vL; flat in vec3 vC; layout(location = 0) out highp vec4 fragColor;
${FRAME_GLSL}uniform highp sampler2D tLinDepth, tNormalRough, tColor;\n${COMMON}
void main() {
  ivec2 px = ivec2(gl_FragCoord.xy); vec2 uv = gl_FragCoord.xy * uRes.zw; float z = texelFetch(tLinDepth, px, 0).r; vec3 p = viewPosFromLinear(uv, z), l = vL.xyz - p; float d2 = dot(l, l), r2 = vL.w * vL.w; if (d2 >= r2) discard;
  vec4 nr = texelFetch(tNormalRough, px, 0); vec3 n = octDecode(nr.xy); l *= inversesqrt(d2); float nl = dot(n, l), wrap = saturate(nl * 0.86 + 0.14); if (wrap <= 0.0) discard;
  float w = 1.0 - d2 * d2 / (r2 * r2), e = w * w / (d2 + 0.045); vec3 v = -normalize(p), h = normalize(l + v); float a = max(nr.z * nr.z, 0.03), a2 = a * a, nh = saturate(dot(n, h)), q = nh * nh * (a2 - 1.0) + 1.0, s = a2 / (PI * q * q) * 0.25 * 0.05 / max(sq(saturate(dot(l, h))) * (nr.z + 0.5), 0.1);
  float dry = smoothstep(0.10, 0.22, nr.z); vec3 c = texelFetch(tColor, px, 0).rgb; vec3 alb = mix(vec3(0.30, 0.235, 0.18), c / max(maxc(c), 1e-4) * vec3(0.40, 0.24, 0.13), 0.45); // no albedo in the G-buffer: sandstone, leaning to the hue the pixel has
  fragColor = vec4(vC * e * (alb * wrap * dry * 0.3183 + vec3(min(s, 6.0)) * saturate(nl) * 0.3183), 0.0);
}`;
export default class LampLight {
  static id = 'ch2-lamplight'; static stage = 'lighting'; static order = 1000.5;
  constructor(p, G) { this.p = p; this.G = G; this.n = 0; this.gain = 0.62; this.reach = 2.7; }
  enabled(q) { return q.points >= 8 && !!this.G.ch2?.lamps && (this.G.chapter === 2 || this.G.ch2.shown === true); }
  build() {
    const g = (this.geo = new THREE.InstancedBufferGeometry()); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); this.at = ['aL', 'aC'].map((n) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(MAXL * 4), 4); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(n, a); return a; });
    this.U = { tLinDepth: { value: null }, tNormalRough: { value: null }, tColor: { value: null } }; const m = (this.mat = new THREE.RawShaderMaterial({ name: 'ch2-lamplight', glslVersion: THREE.GLSL3, vertexShader: VS, fragmentShader: FS, uniforms: this.U, depthTest: false, depthWrite: false, transparent: true, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor })); m.toneMapped = false;
    this.scene = new THREE.Scene(); this.scene.matrixWorldAutoUpdate = false; this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); this.cam.matrixAutoUpdate = this.cam.matrixWorldAutoUpdate = false; const o = new THREE.Mesh(g, m); o.frustumCulled = false; o.matrixAutoUpdate = o.matrixWorldAutoUpdate = false; this.scene.add(o); this.fr = new THREE.Frustum(); this.sp = new THREE.Sphere();
  }
  render(ctx) {
    if (!this.geo) this.build(); const A = this.at[0].array, C = this.at[1].array, c = ctx.cameraPos, dt = ctx.dt, S = this.sp, ease = ctx.cut ? 1 : 1 - Math.exp(-dt * 6); let n = 0; this.fr.setFromProjectionMatrix(ctx.viewProj);
    for (const g of this.G.ch2.lamps.groups.values()) for (const it of g.items) {
      const L = it.h; if (L.k <= 0) { it.sp = undefined; continue; } const want = L.real ? 1 - (L.near ?? 1) : 1; it.sp = it.sp === undefined ? want : it.sp + (want - it.sp) * ease; if (it.sp < 0.02 || n >= MAXL) continue; const p = L.pos, d = Math.hypot(p.x - c.x, p.y - c.y, p.z - c.z), R = Math.min(4.5, this.reach * Math.sqrt(Math.max(1, L.intensity / 1.15))); if (d > 130) continue; S.center.copy(p); S.radius = R; if (!this.fr.intersectsSphere(S)) continue;
      const r1 = R * (1 - 0.18 * Math.min(1, Math.max(0, (d - 20) / 25))); const b = L.k * L.f * it.sp * Math.max(L.intensity, 1.15) * this.gain, k = L.color, o = n++ * 4; A[o] = p.x; A[o + 1] = p.y + L.lift + 0.05; A[o + 2] = p.z; A[o + 3] = r1; C[o] = k[0] * b; C[o + 1] = k[1] * b; C[o + 2] = k[2] * b; C[o + 3] = 0;
    }
    this.n = n; if (!n) return; for (const a of this.at) { a.clearUpdateRanges(); a.addUpdateRange(0, n * 4); a.needsUpdate = true; } this.geo.instanceCount = n; this.U.tLinDepth.value = ctx.linDepth; this.U.tNormalRough.value = ctx.normalRough; this.U.tColor.value = ctx.color; const r = ctx.renderer, ac = r.autoClear; r.autoClear = false; r.setRenderTarget(ctx.hdrRT); r.render(this.scene, this.cam); r.autoClear = ac;
  }
  debugState() { return { lamps: this.n }; }
}
