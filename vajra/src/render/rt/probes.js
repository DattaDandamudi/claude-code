// Pass 'rtprobe': diffuse light for the whole neighbourhood from two camera-centred grids of 32 x 16 x 32 light probes (1.6 m and 5 m apart), traced in the BVH a few rows per frame.
// This is what gives the 'high' tier rooms that are dark inside, colour from walls and light at the bottom of the stepwell without one ray per pixel; on the tiers above it lights the
// places that reflected and bounced rays arrive at. Light bounces on from update to update, so lamps fill a hall.
//   a probe      4 x 4 directions (octahedral), one jittered ray each per update: radiance, distance, distance^2, back-face share      tPbRad / tPbD, 2048 x 256
//                -> first-order spherical harmonics per colour channel (x mean, yzw direction)                                         tPbR G B, 512 x 64. x < 0: inside stone
//   addressing   world cell c lives at c mod grid size, so moving the camera only replaces the cells that came into range. Row = z mod 32 + 32 * grid; a row is what one update covers
//   lookup       rtProbeIrradiance(p, n, v, w) in trace.glsl.js: eight probes, weighted by what each one can see (mean distance and its variance), so walls keep light in
// Cost: 2 rows per frame = 16384 rays at any resolution, a full round every 32 frames; 8 rows per frame until the grids are filled for the first time. Screen pass at half resolution.
// Sets ctx.gi (irradiance, confidence 0 outside the grids) unless rtgi runs.
import * as THREE from 'three';
import { fsMaterial } from '../fullscreen.js';
import { SAMPLING, TRACE, SHADE, PROBE, PB } from './trace.glsl.js';
import { geo, scaleOf, sync, ready, GiUpsample, HIST_GLSL } from '../passes/denoise.js';

const SPACING = [1.6, 5], WARM = 8, TILE = 4;
const RAYS = /* glsl */`${SAMPLING}${TRACE}${SHADE}
uniform vec4 uRows[${WARM}]; // row, blend factor, how often it was traced
void main() {
  ivec2 x = ivec2(gl_FragCoord.xy), cell = ivec2(x.x >> 2, x.y >> 2), tx = x & 3; vec4 u = uRows[cell.y]; int row = int(u.x), k = row >> 5; ivec3 N = PB_N, org = ivec3(uPbO[k].xyz), m = ivec3(cell.x & 31, cell.x >> 5, row & 31), c = org + ((m - org) & (N - 1)); vec3 P = (vec3(c) + 0.5) * uPbO[k].w;
  float a = pbHas(c, row) ? u.y : 1.0; vec2 j = fract(blueStatic(vec2(x), 11) + u.z * vec2(0.61803399, 0.75487767)); vec3 d = octDecode((vec2(tx) + j) * 0.5 - 1.0); RtHit h; float far = k == 0 ? 60.0 : 160.0; rtSeed = j.yx; pbRnd = vec4(j, fract(j.yx * 7.13 + 0.37)); vec3 L; float T = far;
  if (rtTrace(P, d, far, 72, h)) { T = h.t; if (h.back) { fragColor = vec4(0.0, 0.0, 0.0, a); fragColor1 = vec4(T * 0.2, T * T * 0.04, 1.0, a); return; } RtSurf s; rtSurface(P, d, h, s); s.emi = min(s.emi, vec3(6.0 / uExposure)); L = rtProxyLight(d, s); L = mix(L, rtSky(d, 0.5), smoothstep(far * 0.8, far, T)); } else L = rtSky(d, 0.5);
  float l = maxc(L) * uExposure; L *= min(1.0, 8.0 / max(l, 1e-6)); if (any(isnan(L)) || any(isinf(L))) L = vec3(0.0); T = min(T, uPbO[k].w * 2.5); fragColor = vec4(L, a); fragColor1 = vec4(T, T * T, 0.0, a);
}`;
const STORE = /* glsl */`uniform sampler2D tRay0; uniform highp sampler2D tRay1; uniform int uShift; void main() { ivec2 q = ivec2(gl_FragCoord.xy) - ivec2(0, uShift); fragColor = texelFetch(tRay0, q, 0); fragColor1 = texelFetch(tRay1, q, 0); }`;
const SH = /* glsl */`uniform sampler2D tRad; uniform highp sampler2D tMom; void main() {
  ivec2 b = ivec2(gl_FragCoord.xy) * 4; vec4 R = vec4(0.0), G = R, B = R; float W = 0.0, back = 0.0;
  for (int i = 0; i < 16; i++) { ivec2 t = ivec2(i & 3, i >> 2); vec2 f = (vec2(t) + 0.5) * 0.5 - 1.0; vec3 v = vec3(f, 1.0 - abs(f.x) - abs(f.y)), d = octDecode(f); float l = length(v), w = 1.0 / (l * l * l); vec4 y = vec4(1.0, d) * w; vec3 L = texelFetch(tRad, b + t, 0).rgb; R += y * L.r; G += y * L.g; B += y * L.b; W += w; back += w * texelFetch(tMom, b + t, 0).b; }
  R /= W; G /= W; B /= W; if (back / W > 0.3) R.x = -1.0; fragColor = R; fragColor1 = G; fragColor2 = B;
}`;
// Screen lookup, with a ray per pixel where the probes' own depth leaves doubt (pbGather). The answers add up over frames. fragColor1: visible share, number of frames, normal; fragColor2: depth
const VIEW = /* glsl */`uniform highp sampler2D tGz; uniform sampler2D tGn, tV0, tV1; uniform highp sampler2D tV2; uniform vec4 uTr; uniform float uFresh;${SAMPLING}${TRACE}${PROBE}${HIST_GLSL}
void main() {
  ivec2 t = ivec2(gl_FragCoord.xy), f = min(ivec2((vec2(t) + 0.5) * uTr.zw), ivec2(uRes.xy) - 1); vec4 gn = texelFetch(tGn, t, 0); fragColor = fragColor1 = fragColor2 = vec4(0.0); if (gn.w > 3.5) return; float z = texelFetch(tGz, t, 0).r; if (z > 90.0) return;
  vec2 uv = (vec2(f) + 0.5) * uRes.zw; vec3 p = (uInvView * vec4(viewPosFromLinear(uv, z), 1.0)).xyz, n = viewToWorldDir(octDecode(gn.xy)), v = normalize(uCamPos - p);
  vec4 rnd = vec4(blueStatic(vec2(t), 5).xy, blueStatic(vec2(t) + 31.0, 5).xy); rnd = fract(rnd + mod(uFrame, 256.0) * vec4(0.61803399, 0.75487767, 0.56984029, 0.35450));
  vec4 R = vec4(0.0), G = R, B = R; float V = 0.0, a = pbEdge(0, p), c = 0.0; pbRnd = rnd; if (a > 0.0) pbGather(0, p, n, v, a, R, G, B, c, V); if (c < 0.99) { float b = pbEdge(1, p) * (1.0 - c); pbRnd = rnd.wxyz; if (b > 0.0) pbGather(1, p, n, v, b, R, G, B, c, V); }
  if (c < 1e-3) return; vec3 E = vec3(pbEval(R / c, n), pbEval(G / c, n), pbEval(B / c, n)); V = max(V / c, 1e-4); float N = 0.0;
  vec4 vel = texelFetch(tVelocity, f, 0); vec2 h; if (uFresh < 0.5 && histUv(uv, z, vel, 1.0, h)) {
    vec2 hp = vec2(t) + (h - uv) * uTr.xy + 1e-3; ivec2 b = ivec2(floor(hp)), hi = ivec2(uTr.xy) - 1; vec2 fr = hp - vec2(b); float ze = -(uPrevView * vec4(p, 1.0)).z, ws = 0.0, vs = 0.0; vec3 es = vec3(0.0); // a still camera reads its own texel, so nothing creeps
    for (int i = 0; i < 4; i++) { ivec2 o = ivec2(i & 1, i >> 1), q = b + o; if (any(lessThan(q, ivec2(0))) || any(greaterThan(q, hi))) continue; vec4 h1 = texelFetch(tV1, q, 0); float k = (o.x == 1 ? fr.x : 1.0 - fr.x) * (o.y == 1 ? fr.y : 1.0 - fr.y) * step(0.8, dot(octDecode(h1.zw), n)) * step(abs(texelFetch(tV2, q, 0).r - ze), 0.05 + 0.03 * z + 2.0 * length(vel.xy) * z); if (k <= 0.0 || h1.y < 0.5) continue; es += texelFetch(tV0, q, 0).rgb * h1.x * k; vs += h1.x * k; N += h1.y * k; ws += k; }
    if (ws > 0.05) { N /= ws; vec4 st = reprojectWorld(p); N = min(N, mix(15.0, 5.0, saturate(length((uv - vel.xy) - (st.xy + uJitter.zw)) * uRes.x * 0.8 - 0.4))); float k = 1.0 / (N + 1.0), W = mix(vs / ws, V, k); E = mix(es / ws, E * V, k) / max(W, 1e-5); V = W; } else N = 0.0;
  }
  if (any(isnan(E)) || any(isinf(E))) { E = vec3(0.0); c = 0.0; N = 0.0; } fragColor = vec4(E, c); fragColor1 = vec4(V, N + 1.0, octEncode(n)); fragColor2 = vec4(z);
}`;

export default class RTProbePass {
  static id = 'rtprobe'; static stage = 'lighting'; static order = 60;
  constructor(p, G) {
    this.p = p; this.G = G; this.rows = Array.from({ length: PB.rows }, () => ({ n: 0, total: 0, org: new THREE.Vector3(1e9, 0, 0), age: 1e3 })); this.ready = false; this.version = -1;
    this.uRows = { value: Array.from({ length: WARM }, () => new THREE.Vector4()) }; this.us = { tRay0: { value: null }, tRay1: { value: null }, uShift: { value: 0 } }; this.uh = { tRad: { value: null }, tMom: { value: null } }; this.uv = { tGz: { value: null }, tGn: { value: null }, tV0: { value: null }, tV1: { value: null }, tV2: { value: null }, uFresh: { value: 1 }, uTr: { value: new THREE.Vector4() } };
    this.mStore = fsMaterial({ name: 'rtprobe-store', outputs: 2, uniforms: this.us, frag: STORE, blending: THREE.CustomBlending }); Object.assign(this.mStore, { blendEquation: THREE.AddEquation, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor }); this.mSH = fsMaterial({ name: 'rtprobe-sh', outputs: 3, uniforms: this.uh, frag: SH }); this.up = new GiUpsample(p, 'pgi');
  }
  enabled(q) { return q.rt >= 1 && q.gi !== 0; }
  restored() { this.reset(); }
  reset() { for (const r of this.rows) { r.n = 0; r.age = 1e3; } this.ready = false; const S = this.p.get('rtscene'); if (S) { S.probes = null; for (const b of S.uniforms.uPbBand.value) b.w = 0; } }
  init() {
    const p = this.p, N = THREE.NearestFilter, W = PB.x * PB.y * TILE, H = PB.rows * TILE; this.ray = p.createRT('rtprobeRays', { size: [W, WARM * TILE], count: 2, filter: N }); this.ray.textures[1].type = THREE.FloatType;
    this.atlas = p.createRT('rtprobeAtlas', { size: [W, H], count: 2, filter: THREE.LinearFilter }); this.sh = p.createRT('rtprobeSH', { size: [PB.x * PB.y, PB.rows], count: 3, filter: N }); for (const t of [this.ray, this.atlas, this.sh]) t.scissorTest = true;
  }
  render(ctx) {
    const p = this.p, q = ctx.q, S = p.get('rtscene'); if (!S?.live) { if (this.ready) this.reset(); S && (S.rays.probe = 0); return; } if (!this.ray) { this.init(); this.reset(); }
    const m = (this.mRay ||= fsMaterial({ name: 'rtprobe-rays', outputs: 2, uniforms: { ...S.uniforms, uRows: this.uRows }, defines: { RT_PROBES: true, PB_RAYS: true, RT_SUN_RAY: true, RT_TOL: '0.0' }, frag: RAYS })); if (!ready(p, m, this.ray)) return;
    const U = S.uniforms, R = this.rows, c = ctx.cameraPos, band = U.uPbBand.value; if (this.version !== S.version) { this.version = S.version; for (const r of R) r.n = Math.min(r.n, 2); }
    for (let k = 0; k < 2; k++) { const s = SPACING[k]; U.uPbO.value[k].set(Math.floor(c.x / s) - PB.x / 2, Math.floor((c.y - 0.5) / s) - PB.y / 2, Math.floor(c.z / s) - PB.z / 2, s); } U.tPbR.value = this.sh.textures[0]; U.tPbG.value = this.sh.textures[1]; U.tPbB.value = this.sh.textures[2]; U.tPbD.value = this.atlas.textures[1];
    // a probe remembers about nine rounds of rays, ten seconds of play. When the light outside has changed since a row was traced it may forget sooner; after a cut into another light all rows start over, eight a frame
    const sh = p.env.sh, K = p.env.sun, L = Math.log2(1e-6 + 0.2126 * sh[0] + 0.7152 * sh[1] + 0.0722 * sh[2] + 0.25 * K.intensity * (0.2126 * K.color.r + 0.7152 * K.color.g + 0.0722 * K.color.b)); if (ctx.cut) this.cutAt = ctx.frame; if (ctx.frame - (this.cutAt ?? -99) < 45 && Math.abs(L - (this.L ?? L)) > 0.6 && Math.abs(L - this.Lp) < 0.02) { for (const r of R) r.n = 0; this.L = L; this.cutAt = -99; }
    // which rows: never traced, then rows whose plane is new, then those with new cells at the sides, then the oldest
    const pick = (this._pick ||= []); pick.length = 0; let warm = false; for (const r of R) if (r.n === 0) warm = true; for (let i = 0; i < PB.rows; i++) { const r = R[i], o = U.uPbO.value[i >> 5]; r.age++; const z = o.z + (((i & 31) - o.z) & 31), zo = r.org.z + (((i & 31) - r.org.z) & 31); r.score = r.n === 0 ? 1e6 - Math.abs(z - o.z - 16) * 10 - (i >> 5) : r.age + (z !== zo ? 500 : 0) + (r.org.x !== o.x || r.org.y !== o.y ? 20 : 0); }
    const want = warm ? WARM : Math.min(WARM, q.rtProbeRows || 2); for (let j = 0; j < want; j++) { let b = -1, bs = -1; for (let i = warm ? 0 : (j & 1) * 32, e = warm ? 64 : i + 32; i < e; i++) if (R[i].score > bs && !pick.includes(i)) { bs = R[i].score; b = i; } pick.push(b); }
    for (const i of pick) { const r = R[i], e = Math.abs(L - (r.L ?? L)); if (r.n && e > 0.12) r.n = Math.min(r.n, e > 0.35 ? 1 : 3); r.L = L; } this.Lp = L; if (this.L === undefined || ctx.frame - (this.cutAt ?? -99) >= 45) this.L = L;
    for (let j = 0; j < pick.length; j++) { const i = pick[j]; this.uRows.value[j].set(i, Math.max(1 / (R[i].n + 1), 0.11), R[i].total % 256, 0); }
    const W = this.ray.width, n = pick.length; this.ray.scissor.set(0, 0, W, n * TILE); ctx.fs(m, this.ray); S.rays.probe = n * W * TILE;
    this.us.tRay0.value = this.ray.textures[0]; this.us.tRay1.value = this.ray.textures[1]; this.uh.tRad.value = this.atlas.textures[0]; this.uh.tMom.value = this.atlas.textures[1];
    pick.forEach((i, j) => { const r = R[i], o = U.uPbO.value[i >> 5]; this.us.uShift.value = (i - j) * TILE; this.atlas.scissor.set(0, i * TILE, W, TILE); ctx.fs(this.mStore, this.atlas); this.sh.scissor.set(0, i, PB.x * PB.y, 1); ctx.fs(this.mSH, this.sh); r.org.set(o.x, o.y, o.z); r.n++; r.total++; r.age = 0; band[i].set(o.x, o.y, o.z, 1); });
    this.ready = true; S.probes = this; const gi = p.get('rtgi'); if (gi?.__on && (gi.ok || sync(p))) return;
    const sc = 0.5, N = { scale: sc, count: 3, filter: THREE.NearestFilter }; this.view ||= [p.createRT('rtprobeView0', N), p.createRT('rtprobeView1', N)]; const i = (this.vi = (this.vi | 0) ^ 1), cur = this.view[i], old = this.view[i ^ 1], mv = (this.mView ||= fsMaterial({ name: 'rtprobe-view', outputs: 3, defines: { PB_RAYS: true }, uniforms: { ...U, ...this.uv }, frag: VIEW })); if (!ready(p, mv, cur)) return;
    const g = geo(ctx, p, sc), V = this.uv; scaleOf(cur, ctx, V.uTr.value); V.tGz.value = g.z; V.tGn.value = g.nr; V.tV0.value = old.textures[0]; V.tV1.value = old.textures[1]; V.tV2.value = old.textures[2]; V.uFresh.value = ctx.cut || ctx.resized || ctx.frame - (this.last ?? -9) > 1 ? 1 : 0; this.last = ctx.frame; ctx.fs(mv, cur); ctx.gi = this.up.run(ctx, cur.textures[0], g);
  }
}
