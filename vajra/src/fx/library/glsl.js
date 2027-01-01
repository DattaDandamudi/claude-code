// GLSL and uniforms shared by everything in src/fx: cheap lighting for things without a surface, flipbook lookup, flame colours, glare control, fog.
// fxMaterial({name, vert, frag, uniforms, blend, ...}) builds a RawShaderMaterial with the frame block, COMMON, ENV (diffuse), SHADOW (fast tap) and FOG already in place.
import * as THREE from 'three';
import { FRAME_GLSL, COMMON, PHASE, ENV, SHADOW, NOISE } from '../../render/glsl/common.js';
import { shared } from '../../render/materials/patch.js';
import { FOG_SAMPLE } from '../../render/volumetric/glsl.js';

const V = (value) => ({ value });
/** One set of uniform objects for all effects: update a value once, every material sees it. */
export const U = {
  tNoise: shared.uniforms.tNoise, tShadow: shared.uniforms.tShadow, tShadowBlk: shared.uniforms.tShadowBlk, tHero: shared.uniforms.tHero, tEnv: shared.uniforms.tEnv,
  tLinDepth: V(null), tBookA: V(null), tBookB: V(null), tBookM: V(null), uMotion: V(new Float32Array(6)), tMeter: V(null), uFxT: V(0), uCalm: V(0),
};
export const BOOK = { puff: 0, billow: 1, wisp: 2, flame: 3, fireball: 4, splash: 5 };

export const HEAD = 'precision highp float;\nprecision highp int;\nprecision highp sampler2D;\nprecision highp sampler2DShadow;\nprecision highp samplerCube;\n';

export const LIGHT = /* glsl */`
uniform float uFxT; uniform highp sampler2D tMeter;
const float IPI = 0.31830989;
/** Night vision opens the exposure by a factor of ten and more; what glows is held back a little so that fire keeps its colour instead of turning into white holes. */
float glare() { return pow(max(1.0, uExposure * 0.67), -0.72); }
vec3 ptLight(int i, vec3 p, out vec3 l) { vec3 d = uPointPos[i].xyz - p; float r2 = dot(d, d), x = r2 / (uPointPos[i].w * uPointPos[i].w), q = clamp(1.0 - x * x, 0.0, 1.0); l = d * inversesqrt(max(r2, 1e-6)); vec3 e = uPointCol[i].rgb * (q * q / (r2 + uPointCol[i].w + 0.04)); return e / (1.0 + max(e.r, max(e.g, e.b)) * uExposure * 0.12); } // the knee keeps the colour of smoke that hangs right at a lamp
float fwd(vec3 rd) { float c = max(dot(rd, uSunDir), 0.0); c *= c; return 0.72 + 2.6 * c * c * c; }
/** Light a small white sphere would show: for motes, drops, flakes. */
vec3 lightIso(vec3 p, vec3 rd, float sh) { vec3 L = uSH[0].rgb * IPI + uSunColor * (sh * IPI * 0.6 * fwd(rd)), l; for (int i = 0; i < int(uLightN.x + 0.5); i++) L += ptLight(i, p, l) * IPI * 0.55; return L; }
/** Two-sided leaf or flake. */
vec3 lightFlat(vec3 p, vec3 n, float sh, float trans) { vec3 L = envDiffuse(n) * IPI, l; float d = dot(n, uSunDir); L += uSunColor * (sh * IPI * (max(d, 0.0) + trans * max(-d, 0.0))); for (int i = 0; i < int(uLightN.x + 0.5); i++) { vec3 e = ptLight(i, p, l); d = dot(n, l); L += e * IPI * (max(d, 0.0) + trans * max(-d, 0.0)); } return L; }
/** Wood flame: soot glowing between 1400 and 2100 K. x 0..1 heat of the sheet. */
vec3 flameRamp(float x) { x = max(x, 0.0); return vec3(pow(x, 1.1) * 1.9, pow(x, 1.72) * 0.52, pow(x, 3.3) * 0.06); }
/** How bright a flame is drawn. The film curve turns anything far over white into cream, so fire is exposed like a cinematographer would: two to five times over, more at night, never more than it really is. */
float flameGain() { float E = max(uExposure, 1e-3), m = texelFetch(tMeter, ivec2(0), 0).r; m = m > 0.0 ? clamp(m, E * 0.3, E * 1.6) : E; return min(7.0, 2.3 * pow(max(E, 1.0), 0.26) / m); } // m: what the exposure meter really chose last frame; a fire lights the floor, the meter closes, and the flame must not sink with it
/** Black body, linear sRGB, scaled so that its red is 1 at 1900 K and falls as steeply as the real thing. */
vec3 hot(float T) { float t = T / 1000.0; vec3 c = vec3(1.0, clamp(0.235 * t - 0.085 + 0.012 * t * t, 0.0, 1.0), clamp(0.16 * t - 0.21, 0.0, 1.0)); return c * exp2((t - 1.9) * 3.1); }
`;
export const SIX = /* glsl */`
struct Six { vec3 r, t, b, l, d, f; };
void addSix(inout Six s, vec3 l, vec3 e, vec3 R, vec3 T, vec3 F) { vec3 c = vec3(dot(l, R), dot(l, T), dot(l, F)), w = c * c; if (c.x > 0.0) s.r += e * w.x; else s.l += e * w.x; if (c.y > 0.0) s.t += e * w.y; else s.d += e * w.y; if (c.z > 0.0) s.f += e * w.z; else s.b += e * w.z; }
/** Everything that lights a puff, sorted into the six directions its flipbook knows. R right, T up, F towards the eye. */
Six sixOf(vec3 p, vec3 R, vec3 T, vec3 F, vec3 rd, float sh) {
  Six s; float k = IPI * 0.1833; s.r = envDiffuse(R) * k; s.l = envDiffuse(-R) * k; s.t = envDiffuse(T) * k; s.d = envDiffuse(-T) * k; s.f = envDiffuse(F) * k; s.b = envDiffuse(-F) * k;
  addSix(s, uSunDir, uSunColor * (sh * IPI * fwd(rd)), R, T, F); vec3 l; for (int i = 0; i < int(uLightN.x + 0.5); i++) { vec3 e = ptLight(i, p, l); addSix(s, l, e * IPI, R, T, F); } return s;
}
`;
/** Frame lookup with motion vectors. uv: x right, y down, 0..1 over the frame. */
export const FLIP = /* glsl */`
uniform sampler2D tBookA, tBookB, tBookM; uniform float uMotion[6];
vec2 tileUv(vec2 uv, float f, float book) { uv = clamp(uv, 0.008, 0.992); f = mod(f, 64.0); return (vec2(mod(book, 2.0), floor(book * 0.5)) + (vec2(mod(f, 8.0), floor(f / 8.0)) + uv) * 0.125) / vec2(2.0, 3.0); }
void bookUv(vec2 uv, float frame, float book, out vec2 a, out vec2 b, out float k) {
  float i = floor(frame); k = frame - i; a = tileUv(uv, i, book); b = tileUv(uv, i + 1.0, book);
  #ifndef NO_MOTION
  float s = uMotion[int(book + 0.5)]; vec2 ma = (texture(tBookM, a).rg * 2.0 - 1.0) * vec2(s, -s), mb = (texture(tBookM, b).rg * 2.0 - 1.0) * vec2(s, -s); a = tileUv(uv - ma * k, i, book); b = tileUv(uv + mb * (1.0 - k), i + 1.0, book);
  #endif
}
`;
const FOGGY = /* glsl */`
#ifdef FX_FOG
${FOG_SAMPLE}
vec4 fogAt(vec2 uv, float z) { return uFogPx.z > 0.5 ? fogSample(clamp(uv, 0.0, 1.0), z) : vec4(0.0, 0.0, 0.0, 1.0); }
#else
vec4 fogAt(vec2 uv, float z) { return vec4(0.0, 0.0, 0.0, 1.0); }
#endif
`;
const SAMP = 'uniform sampler2D tNoise; uniform highp sampler2DShadow tShadow, tHero; uniform highp sampler2D tShadowBlk, tLinDepth;\n#define VJ_NO_ENVMAP\n';
let fogU = null;
/** Called once the renderer is up: picks up the fog volume's uniforms when there is one. */
export function bindFog(G) { fogU = G.render?.fog?.uniforms || null; }

export const BLEND = { over: [THREE.OneFactor, THREE.OneMinusSrcAlphaFactor], add: [THREE.OneFactor, THREE.OneFactor] };
/** vert, frag: bodies with main(). Output of frag: layout 0 `outColor`, premultiplied. Alpha doubles as TAA's reactive mask. */
export function fxMaterial({ name, vert, frag, uniforms = {}, blend = 'over', defines = {}, side = THREE.DoubleSide, depthTest = true, noise = false, outputs = null, libV = '', libF = '' }) {
  const defs = (fogU ? '#define FX_FOG\n' : '') + Object.entries(defines).filter(([, v]) => v !== false).map(([k, v]) => `#define ${k} ${v === true ? '' : v}\n`).join(''), lib = SAMP + COMMON + PHASE + ENV + SHADOW + LIGHT + (noise ? NOISE : '') + FOGGY;
  const b = BLEND[blend] || BLEND.over, m = new THREE.RawShaderMaterial({ name, glslVersion: THREE.GLSL3, uniforms: { ...U, ...(fogU || {}), ...uniforms }, vertexShader: HEAD + defs + FRAME_GLSL + lib.replace(/gl_FragCoord\.xy \* uFogPx\.xy/g, 'vec2(0.5)') + libV + vert, fragmentShader: HEAD + defs + FRAME_GLSL + (outputs || 'layout(location = 0) out highp vec4 outColor;\n') + lib + libF + frag,
    transparent: true, depthWrite: false, depthTest, side, blending: THREE.CustomBlending, blendSrc: b[0], blendDst: b[1], blendEquation: THREE.AddEquation });
  m.toneMapped = false; return m;
}
/** Quad or fan around the origin for instancing; n corners. An octagon wastes a sixth less fill than a quad on round sprites. */
export function spriteGeometry(n = 4) {
  const g = new THREE.InstancedBufferGeometry(), p = [], ix = []; if (n === 4) { p.push(-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0); ix.push(0, 1, 2, 0, 2, 3); } else { const c = 0.45; p.push(-1, -c, 0, -c, -1, 0, c, -1, 0, 1, -c, 0, 1, c, 0, c, 1, 0, -c, 1, 0, -1, c, 0); for (let i = 1; i < 7; i++) ix.push(0, i, i + 1); }
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(ix); g.instanceCount = 0; return g;
}
export const interleaved = (g, data, stride, parts) => { const b = new THREE.InstancedInterleavedBuffer(data, stride); b.setUsage(THREE.DynamicDrawUsage); let o = 0; for (const [n, k] of parts) { g.setAttribute(n, new THREE.InterleavedBufferAttribute(b, k, o)); o += k; } return b; };
export const upload = (b, n) => { b.clearUpdateRanges(); b.addUpdateRange(0, n * b.stride); b.needsUpdate = true; };
export const fxMesh = (g, m, order = 50, layer = 1) => { const o = new THREE.Mesh(g, m); o.frustumCulled = false; o.layers.set(layer); o.renderOrder = order; o.matrixAutoUpdate = false; o.raycast = () => {}; o.name = m.name; o.userData.fx = true; return o; };
