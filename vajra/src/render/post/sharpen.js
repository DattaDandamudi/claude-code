// Contrast-adaptive sharpening, run inside the final pass so that it costs five reads and no extra target.
// The idea of AMD FidelityFX RCAS (MIT): solve for the strongest negative lobe that cannot push the pixel beyond its four neighbours, so edges get crisp and never ring. Done here on exposed values
// squeezed to 0..1 and square-rooted, which is close to what the eye will see; single noisy pixels are left alone.
export const SHARPEN = /* glsl */`
vec3 sqz(vec3 c, float ex) { c = max(c, vec3(0.0)) * ex; return sqrt(c / (1.0 + maxc(c))); } vec3 unsqz(vec3 c, float ex) { c *= c; return c / max((1.0 - maxc(c)) * ex, 1e-4 * ex); }
vec3 sharpen(sampler2D t, vec2 uv, vec2 px, float ex, float amount, vec3 raw) {
  vec3 e = sqz(raw, ex), b = sqz(textureLod(t, uv + vec2(0.0, px.y), 0.0).rgb, ex), d = sqz(textureLod(t, uv - vec2(px.x, 0.0), 0.0).rgb, ex), f = sqz(textureLod(t, uv + vec2(px.x, 0.0), 0.0).rgb, ex), h = sqz(textureLod(t, uv - vec2(0.0, px.y), 0.0).rgb, ex);
  vec3 mn = min(min(b, d), min(f, h)), mx = max(max(b, d), max(f, h)); vec3 lo = min(mn, e) / (4.0 * mx + 1e-4), hi = (1.0 - max(mx, e)) / (4.0 * mn - 4.0); vec3 k = max(-lo, hi); float lobe = clamp(maxc(k), -0.1875, 0.0) * amount;
  float le = luma(e), lb = luma(b), ld = luma(d), lf = luma(f), lh = luma(h), nz = abs(0.25 * (lb + ld + lf + lh) - le) / max(max(max(lb, ld), max(lf, lh)) - min(min(lb, ld), min(lf, lh)), 0.02); lobe *= 1.0 - 0.5 * saturate(nz);
  return unsqz(min((e + (b + d + f + h) * lobe) / (1.0 + 4.0 * lobe), vec3(0.9995)), ex);
}
`;
