// Sky, sun, moon, stars, Milky Way, high ice cloud, and the air between the eye and the land. Replaces basicsky (provides 'sky') and draws the environment map's sky (env.setSkyRenderer).
// Order inside stage 'atmosphere': clouds (-10, marching only) -> this (0) -> volumetric fog and the rest.
//   opaque pixels   cloud shadow taken off the direct light, then aerial perspective with the sky's own coefficients
//   sky pixels      clear sky from the tables, Milky Way, sun disc (limb darkening, flattened and reddened at the horizon), moon (LRO albedo and heights, true phase, earthshine), cirrus
//   then            stars as points, the volumetric clouds, the rainbow
// Star time follows the sun of the current mood: the game's night is one night in the month of Phalguna at 27.3 N. Krittika stands high in the west and Saptarishi in the north-east in chapter 3;
// Dhruva, the pole star, hangs over Trikakud. api: this.starDir(raHours, decDeg, out) -> world direction, this.LST
import * as THREE from 'three';
import { fsMaterial } from '../fullscreen.js';
import { FRAME_GLSL } from '../glsl/common.js';
import { sharedSky } from '../sky/shared.js';
import { SKY_LIB } from '../sky/atmosphere.js';
import { CLOUD_HEAD, CIRRUS_LIB } from '../sky/cloudscape.js';
import { SHADOW_LIB } from './clouds.js';

const LAT = 27.3 * Math.PI / 180, SUN_RA = 22.5, SUN_R = 0.40 * Math.PI / 180, MOON_R = 0.62 * Math.PI / 180, V3 = () => new THREE.Vector3(), V4 = () => new THREE.Vector4(), URL_ = (f) => new URL('../../../assets/env/' + f, import.meta.url).href;
const DISCS = /* glsl */`
uniform sampler2D tMoon, tMilky; uniform mat3 uEq; uniform vec3 uMoonUp, uAirTau; uniform vec4 uDisc; // uDisc: sun radius, moon radius, moon brightness, sun flattening
float airmass(float y) { return 1.0 / (max(y, 0.0) + 0.15 * pow(max(degrees(asin(clamp(y, -0.02, 1.0))) + 3.885, 0.5), -1.253)); }
vec3 sunAndMoon(vec3 d, inout vec3 sky) {
  vec3 o = vec3(0.0), s = uSkyA.xyz; float c = dot(d, s);
  if (c > 0.999 && d.y > -0.01) { vec3 q = d - s * c; q.y *= uDisc.w; float r = length(q) / uDisc.x, aa = fwidth(r), m = 1.0 - smoothstep(1.0 - aa, 1.0 + aa, r);
    if (m > 0.0) { float mu = sqrt(max(1.0 - min(r * r, 1.0), 0.0)); vec3 limb = pow(vec3(max(mu, 0.02)), vec3(0.42, 0.52, 0.68)); o += uSkyD.rgb * limb * m * exp(-uAirTau * (airmass(d.y) - airmass(max(s.y, 0.0))) * 0.8); } }
  vec3 mo = uSkyB.xyz; c = dot(d, mo);
  if (c > 0.9995 && uDisc.z > 0.0 && d.y > -0.01) { vec3 rt = normalize(cross(mo, uMoonUp)), up = cross(rt, mo); vec2 q = vec2(dot(d, rt), dot(d, up)) / uDisc.y; float r2 = dot(q, q), r = sqrt(r2), aa = fwidth(r), m = 1.0 - smoothstep(1.0 - aa, 1.0 + aa * 0.5, r);
    if (m > 0.0) { q /= max(1.0, r * 1.002); float z = sqrt(max(1.0 - dot(q, q), 0.0)); vec2 uv = (q * 0.985 * 0.5 + 0.5) * vec2(0.5, 1.0); float lod = max(0.0, log2(aa * 256.0)), e = 1.5 / 512.0 * exp2(lod); vec3 a = textureLod(tMoon, uv, lod).rgb; a *= a;
      vec2 hu = uv + vec2(0.5, 0.0); float h = textureLod(tMoon, hu, lod).g; vec2 g = vec2(textureLod(tMoon, hu + vec2(e * 0.5, 0.0), lod).g, textureLod(tMoon, hu + vec2(0.0, e), lod).g) - h; vec3 n = normalize(rt * q.x + up * q.y - mo * z), nb = normalize(n - (rt * g.x + up * g.y) * 0.016 / (e * 1.0));
      float mu0 = dot(nb, s), g0 = dot(n, s), v = max(z, 0.05), ls = max(mu0, 0.0) / (max(mu0, 0.0) + v) * 1.75 * smoothstep(-0.04, 0.06, g0); vec3 lum = a * (ls + 0.012 * vec3(0.55, 0.75, 1.0)); // Lommel-Seeliger: a full moon is flat, not a ball
      o += lum * uDisc.z * exp(-uAirTau * airmass(d.y)) * m; } }
  return o;
}
vec3 milkyWay(vec3 d) { vec3 e = d * uEq; vec2 uv = vec2(0.5 - atan(-e.z, e.x) / 6.2831853, 0.5 + asin(clamp(e.y, -1.0, 1.0)) / 3.14159265); vec3 c = textureLod(tMilky, uv, 0.0).rgb; c *= c; return mix(luma(c) * vec3(0.90, 0.97, 1.10), c, 0.25) * exp(-uAirTau.g * airmass(d.y) * 1.3) * vec3(1.0, 0.99, 0.97); }
`;
export default class SkyPass {
  static id = 'sky'; static stage = 'atmosphere'; static order = 0; static provides = ['sky'];
  constructor(p, G) {
    this.p = p; this.G = G; const K = this.sky = sharedSky(p, G), u = (v) => ({ value: v }); K.sky = this; const A = K.atmo.U, C = K.scape.U, I = K.scape.I;
    const px = (r, g, b) => { const t = new THREE.DataTexture(new Uint8Array([r, g, b, 255]), 1, 1); t.needsUpdate = true; return t; }, one = px(255, 255, 255);
    this.U = { tMoon: u(px(150, 150, 150)), tMilky: u(px(0, 0, 0)), uEq: u(new THREE.Matrix3()), uMoonUp: u(V3().set(0, 1, 0)), uAirTau: u(V3()), uDisc: u(new THREE.Vector4(SUN_R, MOON_R, 0, 1)), uStarK: u(0) };
    this.uX = { tShaft: u(one), uShK: u(0), tCloudSh: u(one), uShR: u(V4()), uShU: u(V4()), uShC: u(V4()) }; const none = { ...this.uX }; this.none = none; this.cache = new Map();
    this.uBasis = u(new THREE.Matrix3()); this.mEnv = fsMaterial({ name: 'sky-env', head: SKY_LIB + CLOUD_HEAD + CIRRUS_LIB, uniforms: { ...A, ...C, ...I, uBasis: this.uBasis, uPx: u(0.02) }, frag: /* glsl */`uniform mat3 uBasis; uniform float uPx;
      void main() { vec3 d = normalize(uBasis * vec3(vUv * 2.0 - 1.0, 1.0)), L = skyClear(d, 1.0); cloudAmbient(); vec4 c = cirrus(vec3(uCamPos.x, 100.0, uCamPos.z), d, uPx); fragColor = vec4(min(L * c.a + c.rgb, vec3(1500.0)), 1.0); }` });
    this.LST = 5; this.first = true; this.load(); this.stars = null; this.scene = new THREE.Scene(); this.scene.matrixWorldAutoUpdate = false; this.cam = new THREE.Camera();
    p.env.setSkyRenderer((info) => this.env(info));
  }
  material(k) {
    let m = this.cache.get(k); if (m) return m; const K = this.sky, sh = K.clouds?.S || {};
    m = fsMaterial({ name: 'sky', head: SKY_LIB + CLOUD_HEAD + CIRRUS_LIB + SHADOW_LIB + DISCS, defines: { SHAFT: !!(k & 1), CLOUDSH: !!(k & 2), MILKY: !!(k & 4), RTSH: !!(k & 8) }, uniforms: { ...K.atmo.U, ...K.scape.U, ...K.scape.I, ...this.U, ...this.uX, ...sh }, frag: /* glsl */`uniform sampler2D tShaft; uniform float uStarK;
void main() {
  float dv = texture(tDepth, vUv).r, shaft = 1.0; vec3 ray = viewRay(vUv), d = normalize(ray); 
  #ifdef SHAFT
  shaft = textureLod(tShaft, vUv + uJitter.xy, 0.0).y;
  #endif
  if (!isSky(dv)) { vec4 h = texture(tHdr, vUv); float z = linearDepth(dv), dist = z * length(ray);
    #ifdef CLOUDSH
    { vec4 g = texture(tColor, vUv); vec3 dir = g.rgb * (1.0 - g.a); if (flagOf(texture(tVelocity, vUv)) == FLAG_EMISSIVE) dir *= 0.0;
      #ifdef RTSH
      dir *= texture(tRtShadow, vUv).r;
      #endif
      h.rgb = max(h.rgb - dir * (1.0 - cloudShadow(uCamPos + ray * z)), h.rgb * 0.08); }
    #endif
    vec3 T, s = airLight(d, dist, shaft, T); fragColor = vec4(h.rgb * T + s, h.a); return; }
  vec3 L = skyClear(d, shaft), o = sunAndMoon(d, L);
  #ifdef MILKY
  if (d.y > 0.0) L += milkyWay(d) * uStarK * 0.2;
  #endif
  cloudAmbient(); vec4 c = cirrus(uCamPos, d, uClip.w * 2.0 * uRes.w); o *= mix(c.a, 1.0, 0.15); fragColor = vec4(min(L * c.a + c.rgb + o, vec3(12000.0)), 0.0);
}` }); this.cache.set(k, m); return m;
  }
  load() {
    const T = new THREE.TextureLoader(), tex = (f, key, o) => T.load(URL_(f), (t) => { t.colorSpace = THREE.NoColorSpace; Object.assign(t, o); t.needsUpdate = true; this.U[key].value = t; }, undefined, () => console.warn('[sky] missing ' + f));
    tex('moon.jpg', 'tMoon', { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, anisotropy: 4 }); tex('milkyway.jpg', 'tMilky', { wrapS: THREE.RepeatWrapping, generateMipmaps: false, minFilter: THREE.LinearFilter });
    this.starsReady = fetch(URL_('stars.bin')).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error('http ' + r.status)))).then((b) => this.buildStars(b)).catch((e) => console.warn('[sky] stars', e.message));
  }
  buildStars(buf) {
    const n = buf.byteLength >> 3, dv = new DataView(buf), P = new Float32Array(n * 3), M = new Float32Array(n * 3), col = new THREE.Color(), f = (ra, de) => { const a = ra * Math.PI / 12, d = de * Math.PI / 180; return [Math.cos(d) * Math.cos(a), Math.sin(d), -Math.cos(d) * Math.sin(a)]; };
    // helped a little so they can be found on a screen: Krittika as a cluster, the seven of Saptarishi (and Arundhati) a third of a magnitude
    const pick = [[f(3.79, 24.1), 0.99965, 0.55], ...[[11.062, 61.75], [11.031, 56.38], [11.897, 53.69], [12.257, 57.03], [12.9, 55.96], [13.399, 54.93], [13.792, 49.31]].map(([a, d]) => [f(a, d), 0.99995, 0.35])];
    for (let i = 0; i < n; i++) { const o = i * 8, x = dv.getInt16(o, true) / 32767, y = dv.getInt16(o + 2, true) / 32767, z = dv.getInt16(o + 4, true) / 32767, l = Math.hypot(x, y, z), bv = dv.getUint8(o + 7) / 100 - 0.5; let m = dv.getUint8(o + 6) / 28 - 2; P[i * 3] = x / l; P[i * 3 + 1] = y / l; P[i * 3 + 2] = z / l;
      for (const [d, c, k] of pick) if ((d[0] * x + d[1] * y + d[2] * z) / l > c) { m -= k; break; } const t = 4600 * (1 / (0.92 * bv + 1.7) + 1 / (0.92 * bv + 0.62)), r = this.tint(t, col); M[i * 3] = m; M[i * 3 + 1] = r[0]; M[i * 3 + 2] = r[1]; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('aStar', new THREE.BufferAttribute(M, 3)); g.boundingSphere = new THREE.Sphere(V3(), 1e9); const U = this.uS = { uEq: this.U.uEq, uAirTau: this.U.uAirTau, uStarK: this.U.uStarK, uCull: { value: V4() }, uPS: { value: 1 } };
    const m = new THREE.RawShaderMaterial({ name: 'stars', glslVersion: THREE.GLSL3, uniforms: U, depthTest: true, depthWrite: false, depthFunc: THREE.LessEqualDepth, transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
      vertexShader: `precision highp float;\n${FRAME_GLSL}` + /* glsl */`uniform mat3 uEq; uniform vec3 uAirTau; uniform vec4 uCull; uniform float uStarK, uPS; in vec3 position, aStar; out vec3 vC; out vec2 vK;
float airmass(float y) { return 1.0 / (max(y, 0.0) + 0.15 * pow(max(degrees(asin(clamp(y, -0.02, 1.0))) + 3.885, 0.5), -1.253)); }
void main() { vec3 d = uEq * position; vec4 c = uProjJ * vec4(mat3(uView) * d, 0.0); if (d.y < 0.002 || c.w <= 0.0 || dot(d, uCull.xyz) > uCull.w) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 0.0; return; }
  float am = airmass(d.y), id = float(gl_VertexID), lum = exp2(-1.18 * (aStar.x - 1.0)); // a touch flatter than true (1.33): a screen has fewer stops than an eye in the dark
  float t = uTime * 9.0, s = sin(t + id * 7.1) * sin(t * 0.73 + id * 3.3) + 0.6 * sin(t * 1.9 + id * 1.7), a = clamp(0.05 * pow(am, 1.15), 0.0, 0.55); lum *= max(0.1, 1.0 + a * s);
  vec3 col = vec3(aStar.y, 1.0 - 0.35 * abs(aStar.y - aStar.z), aStar.z); col *= 1.0 + a * 0.35 * vec3(sin(t * 1.3 + id), 0.0, sin(t * 1.7 + id * 2.0));
  float r = uPS * (0.78 + 0.62 * smoothstep(3.5, -1.5, aStar.x)); vK = vec2(0.5 / (r * r), ceil(r * 3.0) + 1.0); gl_PointSize = 2.0 * vK.y; vC = col * lum * uStarK * exp(-uAirTau * am) / (r * r); gl_Position = vec4(c.xy, c.w * 0.9999999, c.w); }`,
      fragmentShader: `precision highp float; in vec3 vC; in vec2 vK; out highp vec4 o; void main() { vec2 q = (gl_PointCoord * 2.0 - 1.0) * vK.y; float r2 = dot(q, q); o = vec4(vC * (exp(-r2 * vK.x) + 0.012 * exp(-r2 * vK.x * 0.16)), 0.0); }` });
    m.toneMapped = false; this.stars = new THREE.Points(g, m); this.stars.frustumCulled = false; this.stars.matrixAutoUpdate = this.stars.matrixWorldAutoUpdate = false; this.scene.add(this.stars); this.starCount = n;
  }
  /** Star colour from temperature, r and b relative to green, desaturated the way eyes see points */
  tint(k, c) { const t = Math.min(200, Math.max(20, k / 100)), r = t <= 66 ? 255 : 329.7 * Math.pow(t - 60, -0.13320), b = t >= 66 ? 255 : t <= 19 ? 0 : 138.52 * Math.log(t - 10) - 305.04; c.setRGB(r / 255, 1, b / 255, THREE.SRGBColorSpace); return [0.55 + 0.45 * Math.min(1.1, c.r), 0.50 + 0.50 * Math.min(1.1, c.b)]; }
  /** World direction of a place on the celestial sphere */
  starDir(raHours, decDeg, out = V3()) { const a = raHours * Math.PI / 12, d = decDeg * Math.PI / 180; return out.set(Math.cos(d) * Math.cos(a), Math.sin(d), -Math.cos(d) * Math.sin(a)).applyMatrix3(this.U.uEq.value); }
  /** Turn the sky to the hour the sun implies. It jumps on camera cuts and otherwise creeps, so a mood change never spins the stars. */
  turn(cut, dt) {
    const s = this.p.env.state.sunDir, sp = Math.sin(LAT), cp = Math.cos(LAT), H = Math.atan2(-s[0], cp * s[1] + sp * s[2]) * 12 / Math.PI, want = this.p.env.state.siderealTime ?? (SUN_RA + H + 48) % 24; let d = ((want - this.LST + 36) % 24) - 12;
    if (this.first || cut || this.p.env.state.starIntensity < 0.02) this.LST = want; else { const m = 0.03 * dt; d = Math.min(m, Math.max(-m, d)); this.LST = (this.LST + d + 24) % 24; } this.first = false;
    const a = this.LST * Math.PI / 12, S = Math.sin(a), C = Math.cos(a); this.U.uEq.value.set(-S, 0, -C, cp * C, sp, -cp * S, sp * C, -cp, -sp * S); this.U.uMoonUp.value.set(0, sp, -cp);
  }
  env(info) { const K = this.sky; K.tick(info.ctx || this.p.ctx); if (!K.noise.ready) { this.uBasis.value.copy(info.basis); } this.uBasis.value.copy(info.basis); info.fs(this.mEnv, info.target); K.clouds?.face(info); }
  render(ctx) {
    const K = this.sky, s = this.p.env.state, U = this.U, E = K.atmo.U.uMieE.value, t = U.uAirTau.value; K.tick(ctx); this.turn(ctx.cut, ctx.dt); t.set(0.0058 * 8 + E.x * 1.2 + 0.0098, 0.01356 * 8 + E.y * 1.2 + 0.0282, 0.0331 * 8 + E.z * 1.2 + 0.0013);
    const el = s.sunDir[1]; U.uDisc.value.set(SUN_R, MOON_R, Math.min(1.6, s.moonIntensity * 5) * 1.15 * (s.moonDir[1] > -0.02 ? 1 : 0), 1 + 0.2 * Math.exp(-Math.max(0, el) * 26)); U.uStarK.value = s.starIntensity * 0.15;
    const C = K.clouds, live = C?.live, X = this.uX, shaft = live && C.uM.uFx.value.y > 0.01, sh = live && C.S.uShK.value > 0.01, milky = s.starIntensity > 0.05 && K.scape.c.cover < 0.9; if (shaft) X.tShaft.value = C.uC.tCD.value;
    ctx.fs(this.material((shaft ? 1 : 0) | (sh ? 2 : 0) | (milky ? 4 : 0) | (sh && ctx.rtShadow ? 8 : 0)), ctx.hdrTarget); ctx.swap();
    if (this.stars && s.starIntensity > 0.01) { this.uS.uCull.value.set(s.moonDir[0], s.moonDir[1], s.moonDir[2], Math.cos(MOON_R)); this.uS.uPS.value = Math.min(1.6, Math.max(0.72, ctx.res.y / 1080)); ctx.depthTo(ctx.hdrRT, true); ctx.renderer.render(this.scene, this.cam); ctx.depthTo(ctx.hdrRT, false); }
    if (live) C.composite(ctx);
  }
  quality() { this.sky.resizeNoise(); }
  restored() { this.sky.noise.redo(); this.sky.atmo.invalidate(); }
  debugState() { return { LST: +this.LST.toFixed(2), look: this.sky.scape.named, cover: +this.sky.scape.c.cover.toFixed(2) }; }
}
