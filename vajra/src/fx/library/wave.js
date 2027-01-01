// A ring of water running over the ground: Varuna's answer, and the first rush when the rivers are let go. G.fx.waves
//   add({pos, radius=8, dur=.9, height=.8, from=.6, color})
// A torus-like swell: steep in front, long behind, its crest torn by noise. Drawn forward with refraction of the scene behind it, Fresnel sky, sun glint and foam where it is thin. Four at most.
import * as THREE from 'three';
import { fxMaterial, fxMesh } from './glsl.js';
const N = 4, AR = 192, RR = 20;
const VS = /* glsl */`
in vec3 position; uniform vec4 uW, uV; out vec3 vW, vP, vN; out vec4 vC; // uW: centre, radius   uV: height, age 0..1, seed, width      position: angle 0..1, across 0 (back) .. 1 (front)
float life() { return smoothstep(0.0, 0.12, uV.y) * (1.0 - smoothstep(0.55, 1.0, uV.y)); }
vec3 swell(float u, float x, out float prof) {
  float a = u * 6.2831853; vec2 d = vec2(cos(a), sin(a)); float lump = textureLod(tNoise, d * 0.11 + uV.z + uV.y * 0.05, 0.0).r, fine = textureLod(tNoise, d * 0.43 + uV.z * 1.7 + uV.y * 0.12, 0.0).g;
  float H = uV.x * life() * (0.55 + 0.9 * lump) * (1.0 + 0.5 * fine), w = uV.w * (0.8 + 0.5 * lump); prof = x < 0.72 ? pow(max(x, 0.0) / 0.72, 1.9) : pow(max(1.0 - (x - 0.72) / 0.28, 0.0), 0.55); float lean = smoothstep(0.45, 0.8, x) * (1.0 - smoothstep(0.9, 1.0, x)) * H * 0.38;
  float r = uW.w + (x - 0.72) * w + lean + (lump - 0.5) * 0.5 * min(uW.w * 0.25, 1.0); return vec3(d.x * r, prof * H, d.y * r);
}
void main() {
  float p0, p1; vec3 p = swell(position.x, position.y, p0), e = swell(position.x + 0.004, position.y, p1) - swell(position.x - 0.004, position.y, p1), f = swell(position.x, min(position.y + 0.04, 1.0), p1) - swell(position.x, max(position.y - 0.04, 0.0), p1); vN = normalize(cross(f, e) + vec3(0.0, 1e-4, 0.0)); if (vN.y < 0.0) vN = -vN; // smooth over the facets
  vW = uW.xyz + p; vP = vec3(position.xy, p0); vec4 v4 = uView * vec4(vW, 1.0); gl_Position = uProjJ * v4; vec2 fuv = gl_Position.xy / max(gl_Position.w, 0.05) * 0.5 + 0.5; vC = fogAt(fuv, max(-v4.z, 0.1)); vC.a *= life() > 0.001 ? 1.0 : 0.0;
}`;
const FS = /* glsl */`
in vec3 vW, vP, vN; in vec4 vC; uniform vec4 uW, uV; uniform sampler2D tScene; uniform highp sampler2D tSceneZ; uniform float uHave;
void main() {
  vec3 n = normalize(vN), V = normalize(uCamPos - vW); if (dot(n, V) < 0.0) n = -n; float run = vP.y * 0.55 - uV.y * 0.7; vec4 a = texture(tNoise, vec2(vP.x * 7.0, run + uV.z)), b = texture(tNoise, vec2(vP.x * 19.0 + 0.3, run * 2.6)); /* whole numbers of repeats: no seam */ vec3 t = normalize(vec3(-sin(vP.x * 6.283), 0.0, cos(vP.x * 6.283))); n = normalize(n + t * (a.r - 0.5) * 1.3 + (b.r - 0.5) * 1.2 * t + vec3(0.0, 1.0, 0.0) * (b.g - 0.4) * 0.9);
  vec2 uv = gl_FragCoord.xy * uRes.zw; float z = 1.0 / gl_FragCoord.w, thick = 0.05 + 0.55 * vP.z * uV.x; vec2 off = (mat3(uView) * n).xy * 0.05 * min(1.0, 4.0 / z); vec3 sh = vec3(sunShadowFast(vW)), sky = envDiffuse(vec3(0.0, 1.0, 0.0)) * IPI;
  vec3 behind = sky * 0.05; if (uHave > 0.5) { vec2 u2 = clamp(uv + off, 0.002, 0.998); if (texture(tSceneZ, u2).r < z) u2 = uv; behind = texture(tScene, u2).rgb; } vec3 body = behind * exp(-vec3(1.5, 0.50, 0.40) * thick * 2.0) + lightIso(vW, -V, sh.x) * vec3(0.055, 0.105, 0.100) * (1.0 - exp(-thick * 2.5));
  float f = 0.02 + 0.98 * pow(1.0 - max(dot(n, V), 0.0), 5.0); vec3 r = reflect(-V, n); vec3 refl = envDiffuse(normalize(r + vec3(0.0, 0.25, 0.0))) * IPI; vec3 h = normalize(V + uSunDir); float sp = pow(max(dot(n, h), 0.0), 220.0) * 20.0; vec3 spec = uSunColor * sh * sp * 0.2, l; for (int i = 0; i < int(uLightN.x + 0.5); i++) { vec3 e = ptLight(i, vW, l); spec += e * pow(max(dot(n, normalize(V + l)), 0.0), 120.0) * 2.2; }
  float cr = smoothstep(0.58, 0.73, vP.y) * smoothstep(0.98, 0.80, vP.y), net = smoothstep(0.34, 0.72, b.b) * (0.5 + 0.5 * b.a), patchy = smoothstep(0.40, 0.66, a.r + 0.12 * uV.y); float foam = clamp(net * patchy * (0.22 + 0.95 * cr) + cr * smoothstep(0.50, 0.72, a.r * 0.6 + b.r * 0.5) * 0.85, 0.0, 1.0); foam = clamp(foam + smoothstep(0.92, 0.985, vP.y) * net * 0.5, 0.0, 1.0); vec3 col = mix(body, refl, f) + spec * (1.0 - foam); col = mix(col, (lightIso(vW, -V, sh.x) * 1.0 + sky * 0.1) * vec3(0.84, 0.92, 0.94) * (0.72 + 0.5 * b.r), foam * 0.82);
  float edge = smoothstep(0.0, 0.34, vP.y + 0.22 * (a.r - 0.5)) * smoothstep(1.0, 0.94, vP.y + 0.10 * (b.r - 0.5)), al = edge * clamp(thick * 5.0, 0.0, 1.0) * vC.a; float zs = textureLod(tLinDepth, uv, 0.0).r; al *= clamp((zs - z) / 0.12, 0.0, 1.0); if (al < 0.003) discard; al = clamp(al, 0.0, 1.0); outColor = vec4((col * vC.a + vC.rgb) * al, al);
}`;
export class Waves {
  constructor(G) { this.G = G; this.list = []; this.n = 0; }
  build(root) {
    const g = new THREE.BufferGeometry(), p = [], ix = []; for (let i = 0; i <= AR; i++) for (let j = 0; j <= RR; j++) p.push(i / AR, j / RR, 0); for (let i = 0; i < AR; i++) for (let j = 0; j < RR; j++) { const o = i * (RR + 1) + j; ix.push(o, o + 1, o + RR + 1, o + 1, o + RR + 2, o + RR + 1); } g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(ix);
    this.tS = { value: null }; this.tZ = { value: null }; this.h = { value: 0 }; for (let i = 0; i < N; i++) { const uW = { value: new THREE.Vector4() }, uV = { value: new THREE.Vector4() }, m = fxMaterial({ name: 'fx-wave', vert: VS, frag: FS, uniforms: { uW, uV, tScene: this.tS, tSceneZ: this.tZ, uHave: this.h } }); const o = fxMesh(g, m, 44); o.visible = false; root.add(o); this.list.push({ o, uW: uW.value, uV: uV.value, on: false }); }
  }
  add({ pos, radius = 8, dur = 0.9, height = 0.8, from = 0.6, width }) { const w = this.list.find((q) => !q.on) || this.list[0]; if (!w) return; w.on = true; w.t = 0; w.dur = dur; w.R = radius; w.from = from; w.h = height; w.w = width ?? Math.max(0.7, height * 2.6); w.uW.set(pos.x, pos.y, pos.z, from); w.uV.set(height, 0, Math.random(), w.w); }
  update(dt) { let n = 0; for (const w of this.list) { if (!w.on) continue; w.t += dt; const u = w.t / (w.dur * 1.35); if (u >= 1) { w.on = false; w.o.visible = false; continue; } const k = Math.min(1, w.t / w.dur), e = 1 - (1 - k) * (1 - k) * (1 - 0.3 * k); w.uW.w = w.from + (w.R - w.from) * e; w.uV.y = u; w.uV.x = w.h * (1 - 0.35 * k); w.uV.w = w.w * (0.7 + 0.9 * k); w.o.visible = true; n++; } this.n = n; }
  prepare(ctx) { if (!this.n) return; try { ctx.copyScene(); } catch (e) { /* no copy this frame */ } this.tS.value = ctx.sceneColor; this.tZ.value = ctx.sceneDepth; this.h.value = ctx.sceneColor ? 1 : 0; }
  clear() { for (const w of this.list) { w.on = false; w.o.visible = false; } this.n = 0; }
}
