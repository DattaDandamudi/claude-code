// The air. Transmittance and multiple-scattering tables after S. Hillaire, "A Scalable and Production Ready Sky and Atmosphere Rendering Technique" (EGSR 2020), written from the paper.
//   tTrans  256x64   transmittance to space (altitude x zenith angle)                redrawn when haze or dust change
//   tMulti  32x32    light that has bounced twice or more                            same
//   tSkyR   256x128  sky radiance over the upper hemisphere: Rayleigh + multiple scattering of the sun, everything of the moon     redrawn when sun, moon or air change
//   tSkyM   256x128  single Mie scattering of the sun WITHOUT its phase function, which is applied per pixel, so the glow round the sun stays sharp and can take shadow shafts
// Azimuth is the world's, elevation is square-root spaced so the horizon gets the texels. Lengths in km. Sky strength 8.5 x skyIntensity and moonlight x 0.22 are the pipeline's units.
import * as THREE from 'three';
import { fsMaterial } from '../fullscreen.js';

const RG = 6360, RT = 6460, BR = [5.802e-3, 13.558e-3, 33.1e-3], BO = [0.65e-3, 1.881e-3, 0.085e-3], HR = 8, HM = 1.2;
const V3 = () => new THREE.Vector3(), ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

const MEDIUM = /* glsl */`
const float RG = 6360.0, RT = 6460.0; const vec3 BR = vec3(5.802, 13.558, 33.1) * 1e-3, BO = vec3(0.650, 1.881, 0.085) * 1e-3;
uniform vec3 uMieS, uMieE;
vec3 rho(float h) { return vec3(exp(-h / 8.0), exp(-h / 1.2), max(0.0, 1.0 - abs(h - 25.0) / 15.0)); }
vec3 extinction(vec3 r) { return BR * r.x + uMieE * r.y + BO * r.z; }
float toTop(float r, float mu) { return max(0.0, -r * mu + sqrt(max(r * r * (mu * mu - 1.0) + RT * RT, 0.0))); }
float toGround(float r, float mu) { float d = r * r * (mu * mu - 1.0) + RG * RG; return mu < 0.0 && d > 0.0 ? max(0.0, -r * mu - sqrt(d)) : -1.0; }
vec2 transUv(float r, float mu) { float H = sqrt(RT * RT - RG * RG), p = sqrt(max(r * r - RG * RG, 0.0)), d = toTop(r, mu), a = RT - r, b = p + H; return vec2((d - a) / (b - a), p / H) * vec2(255.0 / 256.0, 63.0 / 64.0) + 0.5 / vec2(256.0, 64.0); }
`;
const LIGHT = /* glsl */`
uniform sampler2D tTrans, tMulti;
/** Sunlight left at radius r for a body at cosine mu, with the planet's soft shadow edge */
vec3 lightAt(float r, float mu) { float h = -sqrt(max(1.0 - (RG / r) * (RG / r), 0.0)); return textureLod(tTrans, transUv(r, max(mu, h + 0.0005)), 0.0).rgb * smoothstep(h - 0.009, h + 0.005, mu); }
vec2 multiUv(float h, float mu) { return vec2(0.5 + 0.5 * sign(mu) * sqrt(abs(mu)), sqrt(saturate(h / 100.0))) * (31.0 / 32.0) + 0.5 / 32.0; }
vec3 multiAt(float h, float mu) { return textureLod(tMulti, multiUv(h, mu), 0.0).rgb; }
`;

/** What any shader needs to ask the sky for a colour. Spread `atmo.U` into its uniforms. */
export const SKY_LIB = /* glsl */`
uniform sampler2D tSkyR, tSkyM; uniform vec3 uMieTint, uMieE, uMieS, uTauH; uniform vec4 uGlow, uAir; // uGlow: aureole g1 g2 mix, night factor. uAir: metres to km for aerial perspective, sky dimming by cloud, airglow, unused
vec2 skyUv(vec3 d) { float v = sqrt(asin(clamp(d.y, 0.0, 1.0)) / 1.5707963); return vec2(atan(d.x, -d.z) / 6.2831853, (v * 127.0 + 0.5) / 128.0); }
float widePhase(float c) { return mix(miePhaseCS(c, uGlow.x), 0.0795775, uGlow.w); } // dust is rounder than mist: part of it scatters everywhere, which is why a dusty evening is gold all the way round
float glowPhase(float c) { return mix(widePhase(c), miePhaseCS(c, uGlow.y), uGlow.z); }
vec3 skyBase(vec3 d) { return textureLod(tSkyR, skyUv(d), 0.0).rgb + uSkyC.rgb * uAir.z * mix(1.35, 0.75, sqrt(saturate(d.y))); }
vec3 skyMie(vec3 d) { return textureLod(tSkyM, skyUv(d), 0.0).rgb * uMieTint; }
/** Three wavelengths standing in for a spectrum turn the passage from blue to gold green; real skies go through cream and rose. Takes back most of the excess. */
vec3 cream(vec3 c) { c.g -= 0.7 * max(0.0, c.g - 0.5 * (c.r + c.b)); return c; }
/** Clear-sky radiance, no discs. shaft: how much of the haze along the ray the sun reaches */
vec3 skyClear(vec3 d, float shaft) {
  vec3 u = d; if (u.y < 0.0) u = normalize(vec3(d.x, 0.0, d.z)); float cs = dot(d, uSkyA.xyz); vec3 c = skyBase(u) + skyMie(u) * (d.y < 0.0 ? mix(glowPhase(cs), widePhase(cs), smoothstep(0.0, 0.03, -d.y)) : glowPhase(cs)) * shaft; c = cream(c);
  if (d.y < 0.0) { vec3 g = vec3(0.30, 0.235, 0.17) * (0.3183 * uSunColor * max(uSunDir.y, 0.0) + c * 0.75); c = mix(c, g, smoothstep(0.0, 0.16, -d.y) * 0.85); }
  return c;
}
/** Air between the eye and something dist metres away: in-scattered light, and what is left of its own. Same coefficients as the sky, so the far end of the land melts into the horizon it stands against. Without the sharp aureole: whatever ends the ray also shades the air in front of it. */
vec3 airLight(vec3 d, float dist, float shaft, out vec3 T) {
  float km = dist * uAir.x; T = exp(-(vec3(5.802, 13.558, 33.1) * 1e-3 + uMieE) * km); vec3 u = normalize(vec3(d.x, clamp(d.y, 0.012, 0.12), d.z));
  vec3 s = skyBase(u) * uAir.y + skyMie(u) * widePhase(min(dot(d, uSkyA.xyz), 0.97)) * shaft * mix(uAir.y, 1.0, 0.5); return cream(s) * (1.0 - T) / uTauH;
}
`;

export default class Atmosphere {
  constructor(p) {
    this.p = p; const rt = (n, w, h, c = 1) => { const t = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, depthBuffer: false, count: c, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, wrapS: c > 1 ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping }); t.textures.forEach((x, i) => { x.name = n + i; }); return t; };
    this.trans = rt('sky-trans', 256, 64); this.multi = rt('sky-multi', 32, 32); this.view = rt('sky-view', 256, 128, 2); this.amb = rt('sky-amb', 1, 1);
    this.U = { tSkyR: { value: this.view.textures[0] }, tSkyM: { value: this.view.textures[1] }, tSkyAmb: { value: this.amb.texture }, uMieTint: { value: V3().set(1, 1, 1) }, uMieE: { value: V3() }, uMieS: { value: V3() }, uTauH: { value: V3().set(1, 1, 1) }, uGlow: { value: new THREE.Vector4(0.76, 0.955, 0.10, 0.2) }, uAir: { value: new THREE.Vector4(0.01, 1, 1, 0) } };
    const T = { tTrans: { value: this.trans.texture } }, U = this.U;
    this.mT = fsMaterial({ name: 'sky-transmittance', head: MEDIUM, uniforms: { uMieE: U.uMieE, uMieS: U.uMieS }, frag: /* glsl */`void main() {
      vec2 u = (gl_FragCoord.xy - 0.5) / vec2(255.0, 63.0); float H = sqrt(RT * RT - RG * RG), p = H * u.y, r = sqrt(p * p + RG * RG), a = RT - r, b = p + H, d = a + u.x * (b - a), mu = d < 1e-3 ? 1.0 : clamp((H * H - p * p - d * d) / (2.0 * r * d), -1.0, 1.0);
      vec3 od = vec3(0.0); const float N = 48.0; float tp = 0.0; for (float i = 0.0; i < N; i += 1.0) { float k = (i + 1.0) / N, t = d * k * k, dt = t - tp, m = tp + dt * 0.5; tp = t; od += extinction(rho(max(sqrt(r * r + m * m + 2.0 * r * m * mu) - RG, 0.0))) * dt; } fragColor = vec4(exp(-od), 1.0); }` });
    this.mM = fsMaterial({ name: 'sky-multi', head: MEDIUM + LIGHT.replace('uniform sampler2D tTrans, tMulti;', 'uniform sampler2D tTrans;').replace(/vec3 multiAt.*\n/, ''), uniforms: { ...T, uMieE: U.uMieE, uMieS: U.uMieS }, frag: /* glsl */`void main() {
      vec2 u = (gl_FragCoord.xy - 0.5) / 31.0; float x = u.x * 2.0 - 1.0, ms = sign(x) * x * x, h = max(u.y * u.y * 100.0, 0.01), r0 = RG + h; vec3 L = vec3(0.0), F = vec3(0.0), sd = vec3(sqrt(max(1.0 - ms * ms, 0.0)), ms, 0.0);
      for (int i = 0; i < 64; i++) { float cz = 1.0 - (float(i) + 0.5) / 32.0, ph = float(i) * 2.39996323, sz = sqrt(1.0 - cz * cz); vec3 d = vec3(cos(ph) * sz, cz, sin(ph) * sz); float tg = toGround(r0, d.y), tm = tg > 0.0 ? tg : toTop(r0, d.y); vec3 Tr = vec3(1.0); float tp = 0.0;
        for (float k = 0.0; k < 20.0; k += 1.0) { float q = (k + 1.0) / 20.0, t = tm * q * q, dt = t - tp; vec3 P = vec3(0.0, r0, 0.0) + d * (tp + dt * 0.5); tp = t; float r = length(P); vec3 n = rho(max(r - RG, 0.0)), sc = BR * n.x + uMieS * n.y, ex = extinction(n), e = exp(-ex * dt), w = Tr * sc * (1.0 - e) / max(ex, vec3(1e-7)); F += w; L += w * lightAt(r, dot(P, sd) / r) * 0.0795775; Tr *= e; }
        if (tg > 0.0) { vec3 P = vec3(0.0, r0, 0.0) + d * tg; float c = dot(P, sd) / RG; L += Tr * lightAt(RG + 0.01, c) * max(c, 0.0) * vec3(0.30, 0.25, 0.19) * 0.31831; } }
      fragColor = vec4(L / 64.0 / max(1.0 - F / 64.0, vec3(0.05)), 1.0); }` });
    this.uV = { ...T, tMulti: { value: this.multi.texture }, uMieE: U.uMieE, uMieS: U.uMieS, uSunS: { value: V3() }, uMoonS: { value: V3() }, uSd: { value: V3() }, uMd: { value: V3() } };
    this.mV = fsMaterial({ name: 'sky-view', head: MEDIUM + LIGHT, outputs: 2, uniforms: this.uV, frag: /* glsl */`uniform vec3 uSunS, uMoonS, uSd, uMd; void main() {
      float az = vUv.x * 6.2831853, v = (gl_FragCoord.y - 0.5) / 127.0, el = v * v * 1.5707963; vec3 d = vec3(sin(az) * cos(el), sin(el), -cos(az) * cos(el)), P0 = vec3(0.0, RG + 0.12, 0.0);
      float tm = toTop(P0.y, d.y), tp = 0.0, cs = dot(d, uSd), cm = dot(d, uMd); vec3 Tr = vec3(1.0), A = vec3(0.0), M = vec3(0.0); bool moon = uMoonS.g > 1e-5, sun = uSunS.g > 1e-5; const float N = 40.0;
      for (float k = 0.0; k < N; k += 1.0) {
        float q = (k + 1.0) / N, t = tm * q * q, dt = t - tp; vec3 P = P0 + d * (tp + dt * 0.5); tp = t; float r = length(P), h = max(r - RG, 0.0); vec3 n = rho(h), sr = BR * n.x, sm = uMieS * n.y, ex = extinction(n), e = exp(-ex * dt), w = Tr * (1.0 - e) / max(ex, vec3(1e-7)); Tr *= e;
        if (sun) { float mu = dot(P, uSd) / r; vec3 l = lightAt(r, mu); A += w * (sr * l * rayleighPhase(cs) + (sr + sm) * multiAt(h, mu)) * uSunS; M += w * sm * l * uSunS; }
        if (moon) { float mu = dot(P, uMd) / r; vec3 l = lightAt(r, mu); A += w * (l * (sr * rayleighPhase(cm) + sm * mix(miePhaseCS(cm, 0.76), miePhaseCS(cm, 0.93), 0.2)) + (sr + sm) * multiAt(h, mu)) * uMoonS; } }
      fragColor = vec4(A, 1.0); fragColor1 = vec4(M, 1.0); }` });
    const { tSkyAmb, ...rest } = U; // irradiance of the clear sky on level ground
    this.mA = fsMaterial({ name: 'sky-ambient', head: SKY_LIB, uniforms: rest, frag: 'void main() { vec3 s = vec3(0.0); for (int i = 0; i < 96; i++) { float u = (float(i) + 0.5) / 96.0, y = sqrt(1.0 - u), a = float(i) * 2.39996323, r = sqrt(u); s += min(skyClear(vec3(cos(a) * r, y, sin(a) * r), 1.0), vec3(60.0)); } fragColor = vec4(s / 96.0 * PI, 1.0); }' });
    this.key = ''; this.airKey = ''; this.sunGround = [1, 1, 1]; this.draws = 0;
  }
  /** Transmittance from altitude h km to space towards sin(elevation) s. Numbers for the CPU: light colours, tints. */
  T(s, h = 0.1, out = [0, 0, 0]) {
    const r = RG + h, E = this.U.uMieE.value, hz = -Math.sqrt(1 - (RG / r) ** 2), mu = Math.max(s, hz + 0.0008), d = -r * mu + Math.sqrt(r * r * (mu * mu - 1) + RT * RT), vis = ss(hz - 0.009, hz + 0.005, s); let R = 0, M = 0, O = 0, tp = 0;
    for (let i = 1; i <= 32; i++) { const t = d * (i / 32) ** 2, dt = t - tp, m = tp + dt / 2; tp = t; const a = Math.max(0, Math.sqrt(r * r + m * m + 2 * r * m * mu) - RG); R += Math.exp(-a / HR) * dt; M += Math.exp(-a / HM) * dt; O += Math.max(0, 1 - Math.abs(a - 25) / 15) * dt; }
    out[0] = vis * Math.exp(-(BR[0] * R + E.x * M + BO[0] * O)); out[1] = vis * Math.exp(-(BR[1] * R + E.y * M + BO[1] * O)); out[2] = vis * Math.exp(-(BR[2] * R + E.z * M + BO[2] * O)); return out;
  }
  /** Redraw what the lighting state has made stale. Cheap to call; returns true if the sky changed. */
  update(ctx) {
    const s = this.p.env.state, U = this.U, haze = s.haze, dust = s.dust || 0, q = (x, n = 1e4) => Math.round(x * n), air = `${q(haze, 1e3)},${q(dust, 1e3)}`;
    // aerosol: grey haze plus mineral dust, which swallows blue; dust is what turns an evening gold
    const g = 0.0035 + 0.017 * haze, k = 0.011 * dust; U.uMieS.value.set(g + k, g + k * 0.86, g + k * 0.62); U.uMieE.value.set((g + k) * 1.08, g * 1.09 + k * 1.02, g * 1.1 + k * 1.12);
    U.uGlow.value.w = 0.10 + 0.34 * Math.min(1, dust * 1.6); const S = 8.5 * s.skyIntensity, m = s.moonIntensity * 0.22 * s.skyIntensity, key = `${air}|${s.sunDir.map((v) => q(v))}|${s.moonDir.map((v) => q(v))}|${q(S, 1e3)},${q(m, 1e5)}|${s.sunColor.map((v) => q(v, 1e3))},${q(s.sunIntensity, 100)},${s.nightGlow.map((v) => q(v))}`; if (key === this.key) return false; this.key = key; const V = this.uV, sd = s.sunDir, md = s.moonDir;
    if (air !== this.airKey) { this.airKey = air; this.p.fsq.draw(this.mT, this.trans, ctx); this.p.fsq.draw(this.mM, this.multi, ctx); this.draws += 2; }
    V.uSd.value.fromArray(sd); V.uMd.value.fromArray(md); V.uSunS.value.setScalar(sd[1] > -0.33 ? S : 0); const mk = m * ss(-0.03, 0.05, md[1]); V.uMoonS.value.set(mk, mk, mk); this.p.fsq.draw(this.mV, this.view, ctx); this.draws++;
    // The key light's colour is chosen by hand; let the glow round the sun, the disc and the clouds follow it, so light and source agree. The blue of the sky stays physics.
    const T = this.T(Math.max(sd[1], 0.012)), c = s.sunColor, w = ss(-0.12, 0.02, sd[1]) * (s.sunIntensity > 0.01 ? 1 : 0), t = U.uMieTint.value, f = (i) => Math.min(2.2, Math.max(0.45, c[i] * s.sunIntensity / Math.max(1e-4, S * T[i])));
    const a = [f(0), f(1), f(2)], l = 0.2126 * a[0] + 0.7152 * a[1] + 0.0722 * a[2], lk = Math.min(1.5, Math.max(0.7, l)) / l; t.set(1 + (a[0] * lk - 1) * w, 1 + (a[1] * lk - 1) * w, 1 + (a[2] * lk - 1) * w); this.sunGround = T;
    // how much of the horizon's glow the full path holds (normalises airLight)
    const E = U.uMieE.value, L = (b, e) => 1 - Math.exp(-(b * 190 + e * 62)); U.uTauH.value.set(L(BR[0], E.x), L(BR[1], E.y), L(BR[2], E.z)); this.p.fsq.draw(this.mA, this.amb, ctx); return true;
  }
  invalidate() { this.key = this.airKey = ''; }
  dispose() { this.trans.dispose(); this.multi.dispose(); this.view.dispose(); this.amb.dispose(); }
}
