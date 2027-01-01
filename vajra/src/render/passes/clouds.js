// Volumetric clouds. Runs before the sky pass (order -10): marches and resolves; sky.js then draws the sky, using the shafts from here, and calls composite() last.
//   march    one ray per B x B block of the cloud buffer each frame (B = 4: sixteen frames for a full refresh, B = 2 on low/medium/ultra), the whole buffer at once after a camera cut
//   resolve  reprojects last frame's buffer through the camera, the wind and the turning of the storm, clamps it to what the new rays saw, drops the new rays in
//   shadow   256^2 map in light space, r: 3 km round the camera, g: 28 km. `shadowGLSL` + `S` uniforms: float cloudShadow(vec3 worldPos), 0 shaded .. 1 lit, for anyone who marches light
// Buffers: L.rgb premultiplied radiance, L.a transmittance; D.x mean distance km x opacity, D.y visibility of the sun along the ray below the clouds (crepuscular rays), D.z 1 = valid.
// Cost on high at 1080p internal: 480x270... rays 240x135 a frame x up to 48 steps; empty steps read 2 textures, cloudy ones 3 + 2 x 5.
import * as THREE from 'three';
import { fsMaterial } from '../fullscreen.js';
import { sharedSky } from '../sky/shared.js';
import { CLOUD_LIB } from '../sky/cloudscape.js';
import { SKY_LIB } from '../sky/atmosphere.js';

const BAYER = [0, 10, 2, 8, 5, 15, 7, 13, 1, 11, 3, 9, 4, 14, 6, 12], N3 = 256, V3 = () => new THREE.Vector3(), V4 = () => new THREE.Vector4();
export const SHADOW_LIB = /* glsl */`
uniform sampler2D tCloudSh; uniform vec4 uShR, uShU, uShC; uniform float uShK; // light-space axes with 1/size of the near and far maps in w, centres, strength
vec2 cloudShadowRaw(vec3 p) { vec2 q = vec2(dot(p, uShR.xyz), dot(p, uShU.xyz)), a = (q - uShC.xy) * uShR.w, b = (q - uShC.zw) * uShU.w; float ea = smoothstep(0.5, 0.42, max(abs(a.x), abs(a.y))), eb = smoothstep(0.5, 0.40, max(abs(b.x), abs(b.y)));
  float f = mix(1.0, textureLod(tCloudSh, b + 0.5, 0.0).g, eb); return vec2(mix(f, textureLod(tCloudSh, a + 0.5, 0.0).r, ea), f); }
float cloudShadow(vec3 p) { return mix(1.0, cloudShadowRaw(p).x, uShK); }
`;
export default class CloudsPass {
  static id = 'clouds'; static stage = 'atmosphere'; static order = -10;
  constructor(p, G) {
    this.p = p; this.G = G; const K = this.sky = sharedSky(p, G); K.clouds = this; const A = K.atmo.U, C = K.scape.U, u = (v) => ({ value: v }); this.w = this.h = 0; this.i = 0; this.n = 0; this.fresh = true;
    this.S = { tCloudSh: u(null), uShR: u(V4()), uShU: u(V4()), uShC: u(V4()), uShK: u(0) }; this.shadowGLSL = SHADOW_LIB;
    this.uM = { uGrid: u(V4()), uOff: u(new THREE.Vector2()), uSteps: u(48), uLS: u(5), uFx: u(V4()) };
    this.mMarch = fsMaterial({ name: 'cloud-march', outputs: 2, head: SKY_LIB + CLOUD_LIB + SHADOW_LIB, uniforms: { ...A, ...C, ...this.S, ...this.uM }, frag: /* glsl */`uniform vec4 uGrid, uFx; uniform vec2 uOff; uniform float uSteps; uniform int uLS; // uFx: air scale for cloud, shafts 0..1
void main() {
  vec2 px = floor(gl_FragCoord.xy) * uGrid.z + uOff + 0.5, uv = min(px / uGrid.xy, vec2(1.0)); vec3 d = normalize(mat3(uInvView) * vec3((uv * 2.0 - 1.0) * uClip.zw, -1.0)); fragColor = vec4(0.0, 0.0, 0.0, 1.0); fragColor1 = vec4(0.0, 1.0, 1.0, 0.0);
  float lo = uC0.z - uC2.x * (uC2.y * 1.4 + 45.0), near = uCamPos.y < lo ? (d.y > 0.0 ? toAlt(uCamPos.y, d.y, lo) : 60000.0) : 0.0, z = 0.0; ivec2 hi = ivec2(uRes.xy) - 1;
  for (int i = 0; i < 5; i++) { vec2 o = i == 0 ? vec2(0.0) : vec2(i < 3 ? 1.0 : -1.0, (i & 1) == 0 ? 1.0 : -1.0) * 0.05; z = max(z, texelFetch(tLinDepth, clamp(ivec2((uv + o) * uRes.xy), ivec2(0), hi), 0).r); }
  if (z < uClip.y * 0.98 && z < near * 0.5 && uFx.y < 0.01) { fragColor1.z = 0.0; return; } // solid ground here and all around
  cloudAmbient(); vec2 bn = blue2(px, 1); bool clear = z >= uClip.y * 0.98; float shaft = 1.0;
  if (uFx.y > 0.01) { // sunlight reaching the air below the clouds
    float end = min(d.y > 0.004 ? toAlt(uCamPos.y, d.y, max(lo + 60.0, uCamPos.y + 50.0)) : 9000.0, 14000.0); if (!clear) end = min(end, z * 3.0 + 300.0); float s = 0.0, w = 0.0, e = smoothstep(0.2, 0.5, uC0.x); const float N = 16.0;
    for (float i = 0.0; i < N; i += 1.0) { float k = (i + bn.y) / N, t = end * k * (0.3 + 0.7 * k), a = exp(-t / 9000.0) * (0.3 + 1.4 * k); vec3 p = uCamPos + d * t; vec4 g = textureLod(tCWeather, vec2(dot(p, uShR.xyz), dot(p, uShU.xyz)) / 7500.0, 1.0); s += cloudShadowRaw(p).y * mix(1.0, smoothstep(0.34, 0.62, g.a * 0.7 + g.g * 0.3) * 0.9 + 0.1, e) * a; w += a; } shaft = mix(1.0, s / w * mix(1.0, 1.9, e), uFx.y); // second factor: the small breaks the shadow map is too coarse for, fixed in the light's own frame so they fan out from the sun
    fragColor1.y = shaft; }
  if (clear || z > near * 0.5) { Cloud c = cloudMarch(uCamPos, d, uSteps, bn.x, uLS, 90000.0);
    if (c.T < 0.999) { vec3 Ta, s = airLight(d, c.z * uFx.x / uAir.x, shaft, Ta); fragColor = vec4(c.L * Ta + s * (1.0 - c.T), c.T); fragColor1.x = c.z * 0.001 * (1.0 - c.T); } }
}` });
    this.uR = { tSL: u(null), tSD: u(null), tHL: u(null), tHD: u(null), uGrid: this.uM.uGrid, uOff: this.uM.uOff, uReset: u(1), uAirMove: u(V4()), uAxis: u(new THREE.Vector2()), uMix: u(0.5), uFl: u(0) };
    this.mResolve = fsMaterial({ name: 'cloud-resolve', outputs: 2, uniforms: this.uR, frag: /* glsl */`uniform sampler2D tSL, tSD, tHL, tHD; uniform vec4 uGrid, uAirMove; uniform vec2 uOff, uAxis; uniform float uReset, uMix, uFl;
void main() {
  ivec2 ip = ivec2(gl_FragCoord.xy), B = ivec2(int(uGrid.z)), b = ip / B, o = ip - b * B, hi = textureSize(tSL, 0) - 1; bool now = o == ivec2(uOff); vec2 uv = gl_FragCoord.xy / uGrid.xy, su = (gl_FragCoord.xy - uOff - 0.5) / uGrid.z / vec2(hi + 1) + 0.5 / vec2(hi + 1);
  vec4 L = now ? texelFetch(tSL, b, 0) : texture(tSL, su), D = now ? texelFetch(tSD, b, 0) : texture(tSD, su); vec3 d = normalize(mat3(uInvView) * vec3((uv * 2.0 - 1.0) * uClip.zw, -1.0));
  float km = D.x / max(1.0 - L.a, 0.02); vec3 wp = uCamPos + d * (L.a > 0.995 ? 20000.0 : max(km * 1000.0, 100.0)); vec2 q = wp.xz - uAxis + uAirMove.xy; wp.xz = uAxis + vec2(uAirMove.z * q.x - uAirMove.w * q.y, uAirMove.w * q.x + uAirMove.z * q.y);
  vec4 c = uPrevViewProj * vec4(wp, 1.0); vec2 h = c.xy / c.w * 0.5 + 0.5; bool ok = uReset < 0.5 && c.w > 0.0 && all(greaterThan(h, vec2(0.0))) && all(lessThan(h, vec2(1.0)));
  if (ok) { vec4 hL = texture(tHL, h), hD = texture(tHD, h); if (hD.z > 0.6) {
      if (uFl > 0.0) { // lightning: light inside the cloud jumps within a frame, but only one pixel in B x B looks again. What the new rays gained or lost is carried over to the pixels between them, or the old light shows as a grid
        vec2 g = (vec2(ip) - uOff) / uGrid.z, g0 = floor(g + 0.5), t = g - g0; vec2 W[3] = vec2[3](0.5 * (0.5 - t) * (0.5 - t), 0.75 - t * t, 0.5 * (0.5 + t) * (0.5 + t)); vec3 dl = vec3(0.0); // a quadratic spline: bilinear weights would print their squares
        for (int i = 0; i < 9; i++) { ivec2 s = ivec2(i % 3, i / 3), k = clamp(ivec2(g0) + s - 1, ivec2(0), hi); dl += W[s.x].x * W[s.y].y * (texelFetch(tSL, k, 0).rgb - texelFetch(tHL, k * B + ivec2(uOff), 0).rgb); } hL.rgb = max(hL.rgb + dl * uFl, vec3(0.0)); }
      vec4 mn = vec4(1e9), mx = vec4(-1e9); float smn = 1e9, smx = -1e9; for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { ivec2 k = clamp(b + ivec2(x, y), ivec2(0), hi); vec4 s = texelFetch(tSL, k, 0); float f = texelFetch(tSD, k, 0).y; mn = min(mn, s); mx = max(mx, s); smn = min(smn, f); smx = max(smx, f); }
      vec4 e = (mx - mn) * 0.35 + vec4(0.02 * mx.rgb, 0.02); hL = clamp(hL, mn - e, mx + e); hD.y = clamp(hD.y, smn - 0.06, smx + 0.06); if (now) { L = mix(hL, L, uMix); D.xy = mix(hD.xy, D.xy, uMix); } else { L = hL; D.xy = hD.xy; } D.z = 1.0; } }
  fragColor = max(L, vec4(0.0)); fragColor1 = D;
}` });
    // the frame after a cut is marched whole, one noisy ray per pixel: a small tent takes the grain out, and the sixteen frames that follow put the detail back
    this.mSmooth = fsMaterial({ name: 'cloud-smooth', outputs: 2, uniforms: { tSL: this.uR.tSL, tSD: this.uR.tSD }, frag: /* glsl */`uniform sampler2D tSL, tSD; void main() { ivec2 p = ivec2(gl_FragCoord.xy), hi = textureSize(tSL, 0) - 1; vec4 L = vec4(0.0); vec2 D = vec2(0.0); float z = texelFetch(tSD, p, 0).z, w = 0.0;
      for (int y = -2; y <= 2; y++) for (int x = -2; x <= 2; x++) { ivec2 q = clamp(p + ivec2(x, y), ivec2(0), hi); vec4 d = texelFetch(tSD, q, 0); float k = exp(-0.45 * float(x * x + y * y)) * (abs(d.z - z) < 0.5 ? 1.0 : 0.0); L += texelFetch(tSL, q, 0) * k; D += d.xy * k; w += k; } fragColor = L / w; fragColor1 = vec4(D / w, z, 0.0); }` });
    this.uC = { tCL: u(null), tCD: u(null), tBow: u(null), uBow: u(0), uBeam: u(0), uTexel: u(new THREE.Vector2()) };
    // premultiplied "over", leaving hdr.a (the TAA reactive mask) alone
    const over = (m) => { m.blending = THREE.CustomBlending; m.blendSrc = THREE.OneFactor; m.blendDst = THREE.SrcAlphaFactor; m.blendSrcAlpha = THREE.ZeroFactor; m.blendDstAlpha = THREE.OneFactor; m.blendEquation = THREE.AddEquation; return m; };
    this.mComp = over(fsMaterial({ name: 'cloud-composite', blending: THREE.CustomBlending, uniforms: this.uC, frag: /* glsl */`uniform sampler2D tCL, tCD, tBow; uniform float uBow, uBeam; uniform vec2 uTexel;
void main() {
  vec2 uv = vUv + uJitter.xy, bn = (blue2(gl_FragCoord.xy, 2) - 0.5) * uTexel; vec4 L = texture(tCL, uv + bn), D = texture(tCD, uv + bn); vec3 ray = viewRay(vUv); float dv = texture(tDepth, vUv).r, dist = 1e6;
  if (!isSky(dv)) { dist = linearDepth(dv) * length(ray); float zm = D.x * 1000.0 / max(1.0 - L.a, 0.01), f = L.a > 0.995 ? 0.0 : smoothstep(0.72, 1.15, dist / max(zm, 1.0)); L = vec4(L.rgb * f, mix(1.0, L.a, f)); }
  if (uBow > 0.001) { vec3 d = normalize(ray); float a = acos(clamp(-dot(d, uSkyA.xyz), -1.0, 1.0)) * 57.29578; if (a < 60.0) { float rain = (1.0 - exp(-dist / 900.0)) * smoothstep(-0.05, 0.06, d.y) * mix(0.35, 1.0, min(D.y * D.y, 1.0)); L.rgb += texture(tBow, vec2(a / 60.0, 0.5)).rgb * uSunColor * uBow * rain; } }
  if (uBeam > 0.01) L *= 1.0 + uBeam * 0.6 * (D.y - 0.72) * smoothstep(-0.1, 0.95, dot(normalize(ray), uSkyA.xyz)) * (1.0 - exp(-dist / 700.0)); // the eye sees rays by contrast, more than single scattering alone would give them
  fragColor = L;
}` }));
    this.mShadow = fsMaterial({ name: 'cloud-shadow', head: CLOUD_LIB, uniforms: { ...C, uShR: this.S.uShR, uShU: this.S.uShU, uShC: this.S.uShC, uShD: u(V3()), uShN: u(14) }, frag: /* glsl */`uniform vec4 uShR, uShU, uShC; uniform vec3 uShD; uniform float uShN;
// A low sun looks through kilometres of a tall layer and would find every gap closed, so only a slab is traced, thick enough for about 2 km of path: gaps in the cover stay gaps in the light
float column(vec2 q, float lod) { vec3 p = uShR.xyz * q.x + uShU.xyz * q.y; float lo = uC0.z - uC2.x * uC2.y, full = uC0.w - lo, th = clamp(2000.0 * uShD.y, 160.0, full), y0 = lo + (full - th) * 0.16, a = (y0 - p.y) / uShD.y, dt = th / uShD.y / uShN, od = 0.0, h, jit = ign(gl_FragCoord.xy); vec3 k;
  for (float i = 0.0; i < uShN; i += 1.0) { vec3 w = p + uShD * (a + dt * (i + jit)); od += cloudShape(w, w.y, lod, h, k); } return exp(-od * min(dt, full * 1.6 / uShN) * uC1.x * 0.55); }
void main() { vec2 q = vUv - 0.5; fragColor = vec4(column(q / uShR.w + uShC.xy, 1.0), column(q / uShU.w + uShC.zw, 2.0), 0.0, 1.0); }` });
    this.sh = new THREE.WebGLRenderTarget(N3, N3, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter }); this.sh.texture.name = 'cloud-shadow'; this.S.tCloudSh.value = this.sh.texture;
    this.uE = { uBasis: u(new THREE.Matrix3()) };
    this.mEnv = fsMaterial({ name: 'cloud-env', head: SKY_LIB + CLOUD_LIB, uniforms: { ...A, ...C, ...this.uE, uFx: this.uM.uFx }, frag: /* glsl */`uniform mat3 uBasis; uniform vec4 uFx; void main() { vec3 d = normalize(uBasis * vec3(vUv * 2.0 - 1.0, 1.0)); fragColor = vec4(0.0, 0.0, 0.0, 1.0); if (d.y < 0.0) return; cloudAmbient();
      Cloud c = cloudMarch(vec3(uCamPos.x, min(uCamPos.y, 200.0), uCamPos.z), d, 18.0, ign(gl_FragCoord.xy), 3, 60000.0); if (c.T < 0.999) { vec3 Ta, s = airLight(d, c.z * uFx.x / uAir.x, 1.0, Ta); fragColor = vec4(c.L * Ta + s * (1.0 - c.T), c.T); } }` }); over(this.mEnv);
  }
  enabled(q) { return q.clouds > 0; }
  get live() { return this.__on && this.sky.noise.ready; }
  resize(w, h) {
    const q = this.p.q, k = q.cloudScale || 0.5, B = this.B = k < 0.5 || q.cloudSteps >= 72 ? 2 : 4, W = Math.ceil(Math.max(32, w * k) / B) * B, H = Math.ceil(Math.max(32, h * k) / B) * B; if (W === this.w && H === this.h && this.b === B) return; this.w = W; this.h = H; this.b = B; this.fresh = true;
    const mk = (n, x, y) => { this.p.releaseRT(n); return this.p.createRT(n, { size: [x, y], count: 2 }); }; this.small = mk('cloud-new', W / B, H / B); this.hist = [mk('cloud-h0', W, H), mk('cloud-h1', W, H)];
  }
  quality() { this.w = 0; this.resize(this.p.size.w, this.p.size.h); }
  restored() { this.fresh = true; }
  /** Light-space frame of the shadow map, from the key light with its elevation kept above 6 degrees */
  frameShadow(cam) {
    const S = this.S, K = this.p.env.sun, d = this.mShadow.uniforms.uShD.value.copy(K.dir); if (d.y < 0.105) { const h = Math.hypot(d.x, d.z) || 1, k = 0.9945 / h; d.set(d.x * k, 0.105, d.z * k); } const r = this._r ||= V3(), u = this._u ||= V3(); r.set(0, 1, 0).cross(d).normalize(); u.crossVectors(d, r).normalize();
    const a = 3000, b = 28000, A = a / N3, F = b / N3, x = cam.dot(r), y = cam.dot(u); S.uShR.value.set(r.x, r.y, r.z, 1 / a); S.uShU.value.set(u.x, u.y, u.z, 1 / b); S.uShC.value.set(Math.round(x / A) * A, Math.round(y / A) * A, Math.round(x / F) * F, Math.round(y / F) * F);
  }
  render(ctx) {
    const K = this.sky, c = K.scape.c; K.tick(ctx); if (!K.noise.ready) return; if (!this.w) this.resize(ctx.res.x, ctx.res.y); const q = ctx.q, U = this.uM, full = this.fresh || ctx.cut, B = this.B;
    U.uFx.value.set(c.vortex > 0.3 ? 0.0035 : 0.0014 + 0.0016 * c.shafts, c.shafts * (K.scape.moonKey ? 0 : 1), 0, 0); this.S.uShK.value = c.shadow; const need = c.shadow > 0.01 || U.uFx.value.y > 0.01;
    if (need && c.cover > 0.01 && (full || (this.n & 3) === 0)) { this.frameShadow(ctx.cameraPos); ctx.fs(this.mShadow, this.sh); } if (c.cover <= 0.01) { this.S.uShK.value = 0; U.uFx.value.y = 0; }
    U.uSteps.value = q.cloudSteps || 48; U.uLS.value = q.cloudSteps < 32 ? 3 : 5; const a = this.hist[this.i], b = this.hist[this.i ^= 1];
    if (full) { U.uGrid.value.set(this.w, this.h, 1, 1); U.uOff.value.set(0, 0); ctx.fs(this.mMarch, a); this.uR.tSL.value = a.textures[0]; this.uR.tSD.value = a.textures[1]; ctx.fs(this.mSmooth, b); }
    else { const n = B * B, k = B === 4 ? BAYER[this.n % 16] : [0, 3, 1, 2][this.n % 4]; U.uGrid.value.set(this.w, this.h, B, n); U.uOff.value.set(k % B, Math.floor(k / B)); ctx.fs(this.mMarch, this.small);
      const R = this.uR, s = K.scape; R.tSL.value = this.small.textures[0]; R.tSD.value = this.small.textures[1]; R.tHL.value = a.textures[0]; R.tHD.value = a.textures[1]; R.uReset.value = 0; R.uAxis.value.set(s.U.uC4.value.x, s.U.uC4.value.y); R.uAirMove.value.set(s.mx, s.mz, Math.cos(s.dAng), Math.sin(s.dAng)); const fl = s.flashNow > 0.004; R.uFl.value = fl || this.flashed ? 1 : 0; R.uMix.value = fl || this.flashed ? 1 : 0.6; this.flashed = fl; ctx.fs(this.mResolve, b); }
    this.n++; this.fresh = false; ctx.cloudShadowMap = this.sh.texture; ctx.cloudData = b.textures[1]; this.uC.tCL.value = b.textures[0]; this.uC.tCD.value = b.textures[1]; this.uC.uTexel.value.set(1 / this.w, 1 / this.h); if (!K.sky?.__on) this.composite(ctx);
  }
  composite(ctx) { if (!this.live) return; const K = this.sky, bow = 0.15 * K.scape.c.bow * K.scape.rain * Math.max(0, 1 - this.p.env.state.sunDir[1] * 1.35) * (this.p.env.state.sunDir[1] > 0.01 ? 1 : 0); this.uC.uBow.value = bow; { const e = Math.min(1, Math.max(0, (K.scape.c.cover - 0.2) / 0.3)); this.uC.uBeam.value = this.uM.uFx.value.y * e; } if (K.scape.c.cover < 0.004 && bow < 0.001) return; this.uC.tBow.value = K.bow(); ctx.fs(this.mComp, ctx.hdrRT); }
  /** One cube face of the environment map: over what the sky already drew there */
  face(info) { if (!this.sky.noise.ready || this.__on === false || this.sky.scape.c.cover < 0.004) return; this.uM.uFx.value.x = this.sky.scape.c.vortex > 0.3 ? 0.0035 : 0.0014; this.uE.uBasis.value.copy(info.basis); info.fs(this.mEnv, info.target); }
  dispose() { this.sh.dispose(); }
}
