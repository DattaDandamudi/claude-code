// Vritra from far away: his coils lying round the three horns of Trikakud, sliding, so slowly that one doubts it at first. For chapters 1 to 3 (and the climb). Knows nothing of G.boss.
//
//   import { createDistantCoil } from './game/boss/vritra/distant.js'
//   const coil = createDistantCoil(G, { radius: 7.5, speed: 1.3 })      adds itself to G.scene unless add:false
//   coil.update(dt)        every frame (cheap: three uniforms)          coil.stir(k = 1, sec = 6)   he moves in his sleep: for a beat, a roar, a look up
//   coil.object            one Mesh, one draw call, about 12k triangles, no shadow pass          coil.visible = bool          coil.dispose()
// He hides himself when the real one wakes (boss:intro / boss:start with id 'vritra').
//
// The line he lies on is found on the terrain: round each horn a spiral pulled tight like a rope, so it rests on the outermost rock and spans the gullies; between the horns he hangs. Both ends go into the mountain, which is why he never runs out.
// The tube itself stands still. His hide, his breath, the swellings of his body and the crest on his back travel along it, which cannot be told from a body sliding by and costs nothing.
// At a kilometre a metre is a pixel: what says serpent is the outline (crest, swellings, loops that lie aslant) and the big marks (saddles on the back, pale belly, darkness where he presses on rock), not scales.
import * as THREE from 'three';
import { deformMaterial, loadKtx, TILE } from './body.js';
import { RIM, RIM_GLSL, rim } from './rim.js';

const PERIOD = TILE * 2, clamp = (v, a, b) => (v < a ? a : v > b ? b : v), smooth = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const SAG = 0.06, CREST = 10.5; // a spine of the crest every so many metres
// He comes out of the western horn, climbs the tall one in the middle, hangs over to the eastern one and goes in again. turns > 0 = counter-clockwise seen from above.
const HORNS = [{ x: -150, z: -690, h: 235, from: 2.6, turns: -1.45, y0: 0.50, y1: 0.74 }, { x: 5, z: -780, h: 300, from: 2.75, turns: 2.35, y0: 0.50, y1: 0.80 }, { x: 165, z: -700, h: 220, from: 3.5, turns: -1.5, y0: 0.76, y1: 0.50 }];

/** Points {p: [x, y, z], c: [x, z] axis he lies round} every `step` metres. `heightAt(x, z)` is the terrain. */
export function coilPath(heightAt, { horns = HORNS, radius = 7.5, step = 6 } = {}) {
  const raw = []; let prev = null;
  for (const q of horns) {
    let top = 0, cx = q.x, cz = q.z; for (let z = -36; z <= 36; z += 4) for (let x = -36; x <= 36; x += 4) { const h = heightAt(q.x + x, q.z + z); if (h > top) { top = h; cx = q.x + x; cz = q.z + z; } } // the true summit
    const foot = top * 0.38, N = Math.ceil(Math.abs(q.turns) * 64), R = [], Y = [], T = [];
    for (let i = 0; i <= N; i++) { const u = i / N, th = q.from + u * q.turns * Math.PI * 2, y = foot + (top - foot) * (q.y0 + (q.y1 - q.y0) * smooth(u)) + radius * 0.5 * Math.sin(th * 2.3 + cx) + q.h * 0.055 * Math.sin(th + cx * 0.7) * smooth(Math.min(u, 1 - u) * 5), c = Math.cos(th), s = Math.sin(th); let r = 2; while (r < 120 && heightAt(cx + c * r, cz + s * r) > y - radius * 0.35) r += 1.5; T.push(th); Y.push(y); R.push(r); }
    const D = R.map((r, i) => { let m = r; for (let k = -7; k <= 7; k++) { const j = clamp(i + k, 0, N); m = Math.max(m, R[j] * Math.cos(k * 0.0982) ); } return Math.max(m, radius * 2.1); }); // a rope under tension touches the outermost rock only
    for (let it = 0; it < 8; it++) { const o = D.slice(); for (let i = 1; i < N; i++) D[i] = o[i] * 0.5 + (o[i - 1] + o[i + 1]) * 0.25; }
    const turn = []; for (let i = 0; i <= N; i++) { const r = D[i] + radius * 0.3; turn.push({ p: [cx + Math.cos(T[i]) * r, Y[i], cz + Math.sin(T[i]) * r], c: [cx, cz] }); }
    if (prev) { const a = prev.p, b = turn[0].p, L = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), n = Math.ceil(L / step); for (let i = 1; i < n; i++) { const t = i / n, x = a[0] + (b[0] - a[0]) * t, z = a[2] + (b[2] - a[2]) * t, y = a[1] + (b[1] - a[1]) * t - L * SAG * 4 * t * (1 - t); raw.push({ p: [x, Math.max(y, heightAt(x, z) + radius * 0.2), z], c: [prev.c[0] + (cx - prev.c[0]) * t, prev.c[1] + (cz - prev.c[1]) * t] }); } } // between two horns he hangs, or lies on the saddle
    raw.push(...turn); prev = turn[turn.length - 1];
  }
  for (let it = 0; it < 14; it++) { const o = raw.map((q) => q.p.slice()); for (let i = 1; i < raw.length - 1; i++) for (let k = 0; k < 3; k++) raw[i].p[k] = o[i][k] * 0.5 + (o[i - 1][k] + o[i + 1][k]) * 0.25; } // nothing that thick has corners
  const E = 10; for (let i = 0; i < E; i++) for (const q of [raw[i], raw[raw.length - 1 - i]]) { const k = smooth(1 - i / E), dx = q.c[0] - q.p[0], dz = q.c[1] - q.p[2]; q.p[0] += dx * k * 0.9; q.p[2] += dz * k * 0.9; q.p[1] -= 26 * k; } // both ends go into the mountain
  const out = [raw[0]]; let left = step; for (let i = 1; i < raw.length; i++) { let a = raw[i - 1]; const b = raw[i]; let d = Math.hypot(b.p[0] - a.p[0], b.p[1] - a.p[1], b.p[2] - a.p[2]); while (d >= left) { const t = left / d; a = { p: a.p.map((v, k) => v + (b.p[k] - v) * t), c: a.c.map((v, k) => v + (b.c[k] - v) * t) }; out.push(a); d -= left; left = step; } left -= d; } return out;
}

const HEAD = /* glsl */`attribute vec3 aCen; attribute vec4 aSer; attribute vec2 aFin; uniform vec4 uSlide; // aSer: metre, angle, radius, metres of outward play    aFin: 1 on the edge of the crest, how close the rock is    uSlide: metres gone by, one frame ago, breath, one frame ago
vec3 coilAt(vec3 p, float gone, float br) { float s = aSer.x - gone, w = sin(s * 0.031) * 0.50 + sin(s * 0.074 + 1.3) * 0.32 + sin(s * 0.137 + 4.0) * 0.18; vec3 off = p - aCen; float k = 1.0 + 0.17 * w + 0.022 * sin(br - aSer.x * 0.012); vec3 o = aCen + off * k + vec3(0.0, 1.0, 0.0) * 1.5 * sin(s * 0.022 + 0.6) * aSer.w;
  if (aFin.x > 0.5) { float f = fract(s / ${CREST.toFixed(2)}), h = smoothstep(0.0, 0.24, f) * pow(1.0 - f, 1.15) * (0.72 + 0.28 * sin(s * 0.043)); o += off * k * 0.62 * h; } return o; }`;
const CALL = `dfP = coilAt(position, uSlide.x, uSlide.z); dfQ = coilAt(position, uSlide.y, uSlide.w); dfN = normal; float along = aSer.x - uSlide.x; vSerp = vec4(along, aSer.y, aFin.y, aSer.z); vUvA = vec2(abs(aSer.y) * 0.31830989, -along / ${(PERIOD).toFixed(4)} * 3.2 / aSer.z); vSerp2 = vec3(-vUvA.y, aFin.x, -1.0);`;
const FHEAD = 'varying vec4 vSerp; varying vec3 vSerp2; float sHgt; vec3 sEm;\n' + RIM_GLSL;
const HIDE = /* glsl */`sEm = vec3(0.0); { float a = texture2D(tNoise, vec2(vSerp.x * 0.0061, 0.31)).r, ang = abs(vSerp.y); vec4 g = texture2D(tNoise, vec2(vSerp.x * 0.019, ang * 0.05)), q = texture2D(tNoise, vec2(vSerp.x * 0.0047, vSerp.y * 0.02 + 0.6)); alb *= 0.46 + 0.50 * a; alb = mix(alb, alb * vec3(1.18, 1.02, 0.84), saturate(g.g * 1.6 - 0.5) * 0.6);
    float belly = smoothstep(1.95, 2.5, ang), sad = sin(vSerp.x * 0.335 + (q.r - 0.5) * 9.0), back = smoothstep(-0.25, 0.35, sad + 0.35 - ang * 0.95 + (g.r - 0.5) * 0.9), rim0 = back * (1.0 - back) * 4.0, scute = smoothstep(0.45, 0.95, sin(vSerp.x * 1.35));
    alb *= (1.0 - 0.62 * back + 0.35 * rim0) * (1.0 + belly * (1.15 - 0.6 * scute)); alb *= mix(1.0, 0.55, vSerp2.y); float dark = vSerp.z * (0.55 + 0.45 * belly); alb *= 1.0 - 0.72 * dark; ao *= 1.0 - 0.75 * dark; rough = mix(rough, max(rough, 0.55), 0.7); sEm += vjRim(N, Ng, V, ao) * 0.55; }`; // saddles on the back, a pale belly in plates, night where he lies on the rock

export function createDistantCoil(G, { radius = 7.5, speed = 1.3, horns, add = true, textures = true, heightAt } = {}) {
  const H = heightAt || ((x, z) => { const t = G.world?.terrain; return t?.heightAt ? t.heightAt(x, z) : 0; }), path = coilPath(H, { radius, step: 5, ...(horns ? { horns } : {}) }), n = path.length, M = 13, FS = 3, nf = (n - 1) * FS + 1, all = n * M + nf * 3;
  const pos = new Float32Array(all * 3), nor = new Float32Array(all * 3), cen = new Float32Array(all * 3), ser = new Float32Array(all * 4), fin = new Float32Array(all * 2), idx = [], ring = [], rock = (x, y, z) => smooth((H(x, z) - y + radius * 0.75) / (radius * 0.9)); const t = new THREE.Vector3(), up = new THREE.Vector3(), side = new THREE.Vector3(), v = new THREE.Vector3(); let len = 0;
  for (let i = 0; i < n; i++) {
    const a = path[Math.max(0, i - 1)].p, b = path[Math.min(n - 1, i + 1)].p, p = path[i].p, ax = path[i].c; if (i) len += Math.hypot(p[0] - a[0], p[1] - a[1], p[2] - a[2]); t.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize(); up.set(p[0] - ax[0], 0, p[2] - ax[1]).normalize().multiplyScalar(0.55).add(v.set(0, 1, 0)); up.addScaledVector(t, -up.dot(t)).normalize(); side.crossVectors(up, t); const hang = 1 - rock(p[0] - up.x * radius, p[1] - radius * 0.9, p[2] - up.z * radius), r = radius * (0.84 + 0.18 * Math.sin(i / n * Math.PI)) * (1.06 - 0.16 * hang); ring.push({ p, up: up.clone(), side: side.clone(), r, len });
    for (let j = 0; j < M; j++) { const q = (j / (M - 1) * 2 - 1) * Math.PI, c = Math.cos(q), s = Math.sin(q), o = (i * M + j) * 3, f = (i * M + j) * 4; for (let k = 0; k < 3; k++) { const d = up.getComponent(k) * c * 0.94 + side.getComponent(k) * s * 1.05; nor[o + k] = d; pos[o + k] = p[k] + d * r; cen[o + k] = p[k]; } ser[f] = len; ser[f + 1] = q; ser[f + 2] = r; ser[f + 3] = smooth(Math.min(i, n - 1 - i) / 12); fin[(i * M + j) * 2 + 1] = rock(pos[o], pos[o + 1], pos[o + 2]); }
  }
  for (let i = 0; i < n - 1; i++) for (let j = 0; j < M - 1; j++) { const a = i * M + j, b = a + 1, c = a + M, d = c + 1; idx.push(a, c, b, b, c, d); }
  for (let i = 0; i < nf; i++) { const u = i / FS, a = ring[Math.min(n - 1, u | 0)], b = ring[Math.min(n - 1, (u | 0) + 1)], t1 = u - (u | 0), mix = (x, y) => x + (y - x) * t1, r = mix(a.r, b.r), L = mix(a.len, b.len); // the crest: a low prism along his back, its edge drawn out into spines by the vertex program
    for (let j = 0; j < 3; j++) { const k0 = n * M + i * 3 + j, o = k0 * 3, q = (j - 1) * 0.2, c = Math.cos(q) * (j === 1 ? 1 : 0.97), s = Math.sin(q); for (let k = 0; k < 3; k++) { const U = mix(a.up.getComponent(k), b.up.getComponent(k)), Q = mix(a.side.getComponent(k), b.side.getComponent(k)), P = mix(a.p[k], b.p[k]), d = U * c * 0.94 + Q * s * 1.05; pos[o + k] = P + d * r; cen[o + k] = P; nor[o + k] = j === 1 ? U : Q * (j - 1) * 0.85 + U * 0.5; } ser.set([L, q, r, smooth(Math.min(u, n - 1 - u) / 12)], k0 * 4); fin[k0 * 2] = j === 1 ? 1 : 0; fin[k0 * 2 + 1] = 0; if (i < nf - 1 && j < 2) idx.push(k0, k0 + 3, k0 + 1, k0 + 1, k0 + 3, k0 + 4); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('aFin', new THREE.BufferAttribute(fin, 2)); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('aCen', new THREE.BufferAttribute(cen, 3)); g.setAttribute('aSer', new THREE.BufferAttribute(ser, 4)); g.setIndex(idx); g.computeBoundingSphere(); g.boundingSphere.radius += 8;
  const px = (r, gg, b) => { const q = new THREE.DataTexture(new Uint8Array([r, gg, b, 255]), 1, 1); q.wrapS = q.wrapT = THREE.RepeatWrapping; q.needsUpdate = true; return q; }, ph = [px(116, 106, 92), px(128, 128, 255), px(225, 165, 70)]; ph[0].colorSpace = THREE.SRGBColorSpace;
  const u = { uSlide: { value: new THREE.Vector4() }, ...RIM }, m = new THREE.MeshStandardMaterial({ map: ph[0], normalMap: ph[1], roughnessMap: ph[2], metalnessMap: ph[2], aoMap: ph[2], roughness: 1, metalness: 0 }); m.name = 'vritra-distant'; m.color.setRGB(0.40, 0.42, 0.49); deformMaterial(m, u, { macro: 0.2, macroScale: 0.02, detail: 0, dust: 0.05, snow: 0.12, wet: 1, porosity: 0.6, instanceVar: 0, specular: 0.9 }, 'vritra-distant', { head: HEAD, call: CALL, fhead: FHEAD, hide: HIDE, noise: 'vec2(vSerp.y * vSerp.w, vSerp.x) * 0.25' });
  const mesh = new THREE.Mesh(g, m); mesh.name = 'vritra-distant'; mesh.castShadow = false; mesh.receiveShadow = true; mesh.userData.noRT = true; if (add) G.scene?.add(mesh); let gone = 0, br = 0, stir = 0, hush = 1, dead = false; const own = [];
  if (textures && typeof fetch === 'function' && typeof document !== 'undefined') Promise.all(['col', 'nrm', 'arm'].map((k, i) => loadKtx(G, new URL(`./tex/vritra_far_${k}.ktx2`, import.meta.url).href).then((q) => { if (dead) { q.dispose(); return; } q.wrapS = THREE.ClampToEdgeWrapping; q.wrapT = THREE.RepeatWrapping; q.colorSpace = i ? THREE.NoColorSpace : THREE.SRGBColorSpace; q.minFilter = THREE.LinearMipmapLinearFilter; q.magFilter = THREE.LinearFilter; q.anisotropy = 4; q.needsUpdate = true; own.push(q); if (i === 0) m.map = q; else if (i === 1) m.normalMap = q; else m.roughnessMap = m.metalnessMap = m.aoMap = q; }))).catch((e) => console.warn('[vritra] distant coil keeps its plain hide: ' + e.message));
  const off = [], api = { object: mesh, path, length: len, get visible() { return mesh.visible; }, set visible(q) { mesh.visible = !!q; }, set speed(q) { speed = q; }, get speed() { return speed; },
    stir(k = 1, sec = 6) { stir = Math.max(stir, k); hush = 1 / sec; },
    update(dt) { if (mesh.visible) rim(G); if (!(dt > 0)) { u.uSlide.value.y = gone; u.uSlide.value.w = br; return; } const S = u.uSlide.value, a = gone, b = br; stir = Math.max(0, stir - dt * hush); gone += dt * speed * (0.65 + 0.35 * Math.sin(br * 0.21)) * (1 + 7 * smooth(stir)); br += dt * 0.55; S.set(gone, a, br, b); },
    dispose() { if (dead) return; dead = true; for (const f of off) f?.(); mesh.removeFromParent(); g.dispose(); m.dispose(); for (const q of [...own, ...ph]) q.dispose(); } };
  for (const e of ['boss:intro', 'boss:start']) off.push(G.events?.on?.(e, (p) => { if (p?.id === 'vritra') mesh.visible = false; })); return api;
}
export default createDistantCoil;
