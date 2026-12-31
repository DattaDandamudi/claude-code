// Fallback sky: single-scattering atmosphere (Rayleigh, Mie, ozone) with Schueler's Chapman-function transmittance, so 10 view steps and no inner loop.
// Handles low sun, blue hour (cheap multiple-scattering term), moonlight and a star field. The sky specialist replaces it through env.setSkyRenderer() and an 'atmosphere' pass.
export const SKY = /* glsl */`
#ifndef VJ_SKY
#define VJ_SKY
float vjChapman(float X, float h, float c) {
  float s = sqrt(X + h);
  if (c >= 0.0) return s / (s * c + 1.0) * exp(-h);
  float x0 = sqrt(max(1.0 - c * c, 0.0)) * (X + h), s0 = sqrt(x0);
  return 2.0 * s0 * exp(min(X - x0, 40.0)) - s / (1.0 - s * c) * exp(-h);
}
const vec3 VJ_BR = vec3(5.802, 13.558, 33.1) * 1e-3; // per km
const vec3 VJ_BO = vec3(0.65, 1.881, 0.085) * 1e-3;
vec3 vjScatter(vec3 rd, vec3 ld, float S, float haze) {
  if (S <= 0.0) return vec3(0.0);
  const float R = 6360.0, HR = 8.0; float HM = 1.2; float bM = 0.004 + 0.022 * haze;
  float mu = max(rd.y, 0.0), r0 = R + 0.05, tMax = -r0 * mu + sqrt(max(r0 * r0 * (mu * mu - 1.0) + 6440.0 * 6440.0, 0.0));
  float c = dot(rd, ld), pR = 0.0596831 * (1.0 + c * c), g = 0.76, pM = 0.1193662 * (1.0 - g * g) * (1.0 + c * c) / ((2.0 + g * g) * pow(max(1.0 + g * g - 2.0 * g * c, 1e-3), 1.5));
  vec3 L = vec3(0.0), T = vec3(1.0); float tp = 0.0;
  for (int i = 0; i < 10; i++) {
    float u = (float(i) + 1.0) / 10.0, t = tMax * u * u * u, dt = t - tp, tm = tp + dt * 0.5; tp = t;
    vec3 p = vec3(0.0, r0, 0.0) + rd * tm; float r = length(p), h = max(r - R, 0.0), cz = dot(p, ld) / r;
    float dR = exp(-h / HR), dM = exp(-h / HM), dO = max(0.0, 1.0 - abs(h - 25.0) / 15.0);
    float oR = HR * vjChapman(R / HR, h / HR, cz), oM = HM * vjChapman(R / HM, h / HM, cz), oO = 15.0 * exp(-max(h - 25.0, 0.0) / 12.0) / max(sqrt(cz * cz + 0.012), 0.11);
    vec3 od = VJ_BR * oR + bM * 1.1 * oM + VJ_BO * oO, Ts = exp(-min(od, vec3(60.0)));
    vec3 ext = VJ_BR * dR + bM * 1.1 * dM + VJ_BO * dO, Tv = exp(-ext * dt);
    vec3 src = (VJ_BR * dR * pR + bM * dM * pM) * Ts + (VJ_BR * dR + bM * 0.8 * dM) * 0.0795775 * 0.5 * exp(-min(od * 0.32, vec3(60.0))) * (0.35 + 0.65 * smoothstep(-0.32, 0.1, cz));
    L += T * src * (1.0 - Tv) / max(ext, vec3(1e-7)); T *= Tv;
  }
  return L * S;
}
/** Sky radiance in a world direction, no sun disc or stars. Below the horizon: dusty lit ground, so upward-facing bounce is plausible. */
vec3 skyRadiance(vec3 d) {
  vec3 u = d; if (u.y < 0.0) u = normalize(vec3(d.x, 0.004 - d.y * 0.15, d.z));
  vec3 c = vjScatter(u, uSkyA.xyz, uSkyA.w, uHaze) + vjScatter(u, uSkyB.xyz, uSkyB.w, uHaze) + uSkyC.rgb * (0.7 + 0.3 * u.y);
  if (d.y < 0.0) { vec3 g = vec3(0.30, 0.235, 0.17) * (0.3183 * uSunColor * max(uSunDir.y, 0.0) + c * 0.75); c = mix(c, g, smoothstep(0.0, 0.1, -d.y)); }
  return c;
}
vec3 vjStars(vec3 d) {
  vec3 a = abs(d); vec2 uv = a.x > a.y && a.x > a.z ? d.yz / a.x : a.y > a.z ? d.xz / a.y : d.xy / a.z; float f = a.x > a.y && a.x > a.z ? 1.0 : a.y > a.z ? 2.0 : 3.0;
  vec3 s = vec3(0.0);
  for (int k = 0; k < 2; k++) {
    float n = k == 0 ? 60.0 : 150.0; vec2 p = uv * n, i = floor(p); vec2 h = fract(sin(vec2(dot(i, vec2(127.1, 311.7)) + f * 17.0, dot(i, vec2(269.5, 183.3)) + f * 31.0)) * 43758.5453);
    float m = fract(h.x * 57.31 + h.y * 13.7); vec2 q = p - i - 0.2 - 0.6 * h; float r2 = dot(q, q);
    s += mix(vec3(1.0, 0.78, 0.58), vec3(0.66, 0.78, 1.0), h.x) * pow(m, k == 0 ? 14.0 : 7.0) * exp(-r2 * (k == 0 ? 260.0 : 190.0)) * (k == 0 ? 1.0 : 0.35);
  }
  return s * smoothstep(-0.01, 0.25, d.y);
}
vec3 sunDisc(vec3 d) { float c = dot(d, uSkyA.xyz), m = dot(d, uSkyB.xyz); vec3 o = uSkyD.rgb * smoothstep(0.99998, 0.9999905, c) * step(0.0, d.y);
  return o + vec3(0.8, 0.86, 1.0) * uSkyB.w * 6.0 * smoothstep(0.99994, 0.99997, m) * step(0.0, d.y); }
#endif
`;
