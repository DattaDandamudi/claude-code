// Fires, lamps and slag. Hundreds may burn; the few that matter to the camera become real lights, all of them keep their flame and glow.
//   add({type:'fire'|'diya'|'point'|'spot'|'slag', pos, color, intensity, radius, flicker, shadow, chapter, ...}) -> handle
//       pos [x,y,z]|Vector3|Object3D (followed)   color [r,g,b]|hex|{kelvin}   intensity candela (irradiance at 1 m, same units as the sun)   radius metres   flicker 0..1   size flame height in metres
//       flame, glow false to leave out that sprite   dir [x,y,z] or target [x,y,z], angle, penumbra (spot)   on=true, fade seconds for the first lighting   priority
//       shadow:true  spot: casts the one hero shadow. fire: two thirds of its light come from a shadowed spot that faces the camera's subject, the rest stays a plain point
//     handle: set({...}), light(seconds), douse(seconds), remove(), on, k (current brightness 0..1), pos, hide (true: behind walls from here, no light and no flame)
//   list     every handle     real   the THREE lights in use     clusters: far diyas are summed in 9 m cells, so a wall of lamps still lights the water below it
//   glow     {data: Float32Array(n*8), n}  x y z radius r g b flicker, rebuilt each frame for the visible ones (volumetrics and fx may read it)
import * as THREE from 'three';
import { kelvin } from '../render/env.js';

const TYPES = {
  fire: { color: kelvin(1950), intensity: 34, radius: 26, flicker: 1, size: 1.5, glow: 1, flame: true, source: 0.28, lift: 0.75 },
  diya: { color: kelvin(1900), intensity: 1.15, radius: 7.5, flicker: 0.45, size: 0.075, glow: 0.5, flame: true, source: 0.03, lift: 0.045 },
  point: { color: [1, 1, 1], intensity: 8, radius: 14, flicker: 0, size: 0, glow: 0, flame: false, source: 0.08, lift: 0 },
  spot: { color: [1, 1, 1], intensity: 60, radius: 30, flicker: 0, size: 0, glow: 0, flame: false, source: 0.08, lift: 0 },
  slag: { color: [1.0, 0.24, 0.05], intensity: 26, radius: 18, flicker: 0.35, size: 0, glow: 0.8, flame: false, source: 0.7, lift: 0.3 },
};
const POOL = 14, SPOTS = 2, CURVE = 2048, RATE = 30, CELL = 9, MAXG = 1400, NEAR = 11, FAR = 15;
const _v = new THREE.Vector3(), _d = new THREE.Vector3(), _c = new THREE.Color(), _q = new THREE.Vector4();
const col = (c) => (c == null ? null : c.kelvin ? kelvin(c.kelvin) : c.isColor ? [c.r, c.g, c.b] : Array.isArray(c) ? c.slice() : (_c.set(c), [_c.r, _c.g, _c.b]));

/** Brightness of a flame over 68 seconds at 30 Hz: breathing, turbulence with a -5/3 spectrum, and now and then a gutter that drops fast and climbs back slowly. Loops. Mean 1. */
function fireCurve(seed) {
  let s = seed >>> 0; const R = () => ((s = Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x297a2d39 | 0), ((s ^ (s >>> 12)) >>> 0) / 4294967296), o = new Float32Array(CURVE);
  for (let p = 8, a = 1; p <= 1024; p *= 2, a *= 0.56) { const v = Float32Array.from({ length: p }, () => R() * 2 - 1); for (let i = 0; i < CURVE; i++) { const u = i / CURVE * p, k = u | 0, f = u - k, w = f * f * (3 - 2 * f); o[i] += a * (v[k] * (1 - w) + v[(k + 1) % p] * w); } }
  let m = 0, q = 0; for (const v of o) { m += v; q += v * v; } m /= CURVE; const sd = Math.sqrt(q / CURVE - m * m) || 1; for (let i = 0; i < CURVE; i++) o[i] = Math.exp(0.27 * (o[i] - m) / sd);
  for (let n = 0; n < 11; n++) { const at = (R() * CURVE) | 0, d = 0.25 + R() * 0.45, L = 10 + R() * 22; for (let i = 0; i < L * 2.5; i++) { const t = i / L, e = t < 0.12 ? t / 0.12 : Math.exp(-(t - 0.12) * 2.6); o[(at + i) % CURVE] *= 1 - d * e; } }
  m = 0; for (const v of o) m += v; m /= CURVE; for (let i = 0; i < CURVE; i++) o[i] /= m; return o;
}
const CURVES = [fireCurve(11), fireCurve(47), fireCurve(1008)];
const flick = (L, t, rate = 1) => { const u = (t * RATE * rate + L.phase) % CURVE, i = u | 0, f = u - i, c = L.curve; return c[i] * (1 - f) + c[(i + 1) % CURVE] * f; };

const len = (x, y, z) => Math.sqrt(x * x + y * y + z * z); // Math.hypot boxes each of its arguments: with a hundred lamps, fifty kilobytes a frame
export default class Lights {
  constructor(G) {
    this.G = G; this.list = []; this.group = new THREE.Group(); this.group.name = 'lights'; this.serial = 0; this.cells = new Map(); this.cand = []; this.stats = { logical: 0, real: 0, glows: 0 }; this.hidden = new Set();
    this.real = Array.from({ length: POOL }, () => { const l = new THREE.PointLight(0xffffff, 0, 10, 2); l.userData.slot = null; l.userData.k = 0; l.visible = false; this.group.add(l); return l; });
    this.spots = Array.from({ length: SPOTS }, () => { const l = new THREE.SpotLight(0xffffff, 0, 30, 0.8, 0.5, 2); l.userData.slot = null; l.userData.k = 0; l.visible = false; this.group.add(l, l.target); return l; }); this.glow = { data: new Float32Array(MAXG * 8), n: 0 }; this._sprites();
  }
  add(o) {
    const T = TYPES[o.type] || TYPES.point, n = ++this.serial, L = { id: n, type: o.type || 'point', chapter: o.chapter, obj: o.pos?.isObject3D ? o.pos : null, pos: new THREE.Vector3(), color: col(o.color) || T.color, intensity: o.intensity ?? T.intensity, radius: o.radius ?? T.radius, flicker: o.flicker === true ? 1 : o.flicker === false ? 0 : o.flicker ?? T.flicker, size: o.size ?? T.size, flame: o.flame ?? T.flame, glow: o.glow === false ? 0 : o.glow === true ? T.glow || 1 : o.glow ?? T.glow,
      source: o.source ?? T.source, lift: o.lift ?? T.lift, shadow: !!o.shadow, priority: o.priority || 1, dir: null, angle: o.angle ?? 0.6, penumbra: o.penumbra ?? 0.5, on: o.on !== false, k: o.on === false || o.fade ? 0 : 1, rate: o.fade ? 1 / o.fade : 1e3, phase: (n * 733.7) % CURVE, curve: CURVES[n % 3], f: 1, real: 0, cell: null, removed: false,
      set: (p) => { if (p.pos) L.place(p.pos); if (p.color) L.color = col(p.color); for (const k of ['intensity', 'radius', 'flicker', 'size', 'glow', 'flame', 'shadow', 'priority', 'angle', 'penumbra']) if (p[k] !== undefined) L[k] = p[k]; if (p.dir || p.target) L.aim(p); return L; },
      place: (p) => { if (p.isObject3D) { L.obj = p; return; } L.obj = null; p.isVector3 ? L.pos.copy(p) : L.pos.set(p[0] ?? p.x, p[1] ?? p.y, p[2] ?? p.z); this._cell(L); }, aim: (p) => { const d = p.dir || [p.target[0] - L.pos.x, p.target[1] - L.pos.y, p.target[2] - L.pos.z]; L.dir = new THREE.Vector3(d[0] ?? d.x, d[1] ?? d.y, d[2] ?? d.z).normalize(); },
      light: (s = 0.6) => { L.on = true; L.rate = 1 / Math.max(1e-3, s); return L; }, douse: (s = 0.3) => { L.on = false; L.rate = 1 / Math.max(1e-3, s); return L; }, remove: () => { if (L.removed) return; L.removed = true; this._uncell(L); const i = this.list.indexOf(L); if (i >= 0) { this.list[i] = this.list[this.list.length - 1]; this.list.pop(); } } };
    if (L.obj) L.pos.setFromMatrixPosition(L.obj.matrixWorld); else L.place(o.pos || [0, 0, 0]); if (o.dir || o.target) L.aim(o); else if (L.type === 'spot') L.dir = new THREE.Vector3(0, -1, 0); this.list.push(L); return L;
  }
  // small lamps that never move are summed per cell for the far view
  _cell(L) { this._uncell(L); if (L.type !== 'diya' || L.obj) return; const k = `${Math.floor(L.pos.x / CELL)},${Math.floor(L.pos.y / 5)},${Math.floor(L.pos.z / CELL)}`; let c = this.cells.get(k); if (!c) this.cells.set(k, (c = { m: [], pos: new THREE.Vector3(), I: 0, color: [1, .5, .2], radius: 14, cluster: true, chapter: L.chapter, priority: 1, source: 1.2, real: 0, f: 1 })); c.m.push(L); L.cell = c; }
  _uncell(L) { const c = L.cell; if (!c) return; c.m.splice(c.m.indexOf(L), 1); L.cell = null; }
  dropChapter(ch) { for (const L of this.list.filter((l) => l.chapter === ch)) L.remove(); }
  setChapterVisible(ch, on) { on ? this.hidden.delete(ch) : this.hidden.add(ch); }

  update(dt) {
    const G = this.G, t = G.time.t, cam = G.camera, me = cam.matrixWorld.elements, cx = me[12], cy = me[13], cz = me[14], fx = -me[8], fy = -me[9], fz = -me[10], C = this.cand; C.length = 0; const lx = cx + fx * 6, ly = cy + fy * 6, lz = cz + fz * 6;
    for (const c of this.cells.values()) { c.I = 0; c.w = 0; c.pos.set(0, 0, 0); }
    for (const L of this.list) {
      if (L.obj) L.pos.setFromMatrixPosition(L.obj.matrixWorld); const to = L.on ? 1 : 0; if (L.k !== to) { const s = L.rate * dt; L.k = to > L.k ? Math.min(1, L.k + s) : Math.max(0, L.k - s); } L.f = L.flicker > 0 ? 1 + (flick(L, t, L.type === 'slag' ? 0.25 : 1) - 1) * L.flicker : 1; L.score = 0; L.want = false; /* who is skipped below must let go of its slot */ if (L.k <= 0 || L.hide || this.hidden.has(L.chapter)) continue;
      const p = L.pos, d = len(p.x - cx, p.y - cy, p.z - cz), c = L.cell; let near = 1; if (c) { near = 1 - Math.min(1, Math.max(0, (d - NEAR) / (FAR - NEAR))); const far = (1 - near) * L.intensity * L.k; if (far > 0) { c.I += far; c.pos.x += p.x * far; c.pos.y += p.y * far; c.pos.z += p.z * far; c.color = L.color; } }
      L.near = near; if (near <= 0 || L.intensity <= 0) continue; const q = Math.max(0, len(p.x - lx, p.y - ly, p.z - lz) - L.radius * 0.3); if (d > L.radius + 70) continue; L.score = L.intensity * L.k * near * L.priority / (3 + q * q); if (L.real) L.score *= 1.25; C.push(L);
    }
    for (const c of this.cells.values()) { c.score = 0; c.want = false; if (c.I <= 0 || c.chapter === this.lone) continue; /* lone: a chapter whose far lamps each light their own wall (chapters/ch2/lamplight.js); a sum hanging in the air between them would shine through it */ c.pos.multiplyScalar(1 / c.I); const q = Math.max(0, len(c.pos.x - lx, c.pos.y - ly, c.pos.z - lz) - 5), d = len(c.pos.x - cx, c.pos.y - cy, c.pos.z - cz); if (d > 90) continue; c.score = c.I / (3 + q * q) * (c.real ? 1.25 : 1); C.push(c); }
    C.sort((a, b) => b.score - a.score); const n = Math.min(POOL, (G.render?.q?.points ?? 12) + 1); this._assign(this.real, C, n, dt, false); this._assign(this.spots, C, SPOTS, dt, true); this._glows(cx, cy, cz, fx, fy, fz); this.stats.logical = this.list.length;
  }
  /** Give the n best candidates a real light. A light that lost its place fades out before the slot is handed on. */
  _assign(slots, C, n, dt, spot) {
    let want = 0; for (const c of C) { const is = spot ? c.type === 'spot' || (c.type === 'fire' && c.shadow) : c.type !== 'spot'; c.want = is && want < n && c.score > 1e-4 ? (want++, true) : false; }
    for (const l of slots) { const s = l.userData.slot; if (s && (!s.want || s.removed)) { l.userData.k -= dt / 0.18; if (l.userData.k <= 0 || s.removed) { s[spot ? 'realS' : 'real'] = 0; l.userData.slot = null; l.visible = false; l.intensity = 0; } } }
    for (const c of C) { if (!c.want || c[spot ? 'realS' : 'real']) continue; const l = slots.find((q) => !q.userData.slot); if (!l) break; l.userData.slot = c; l.userData.k = this._cold ? 0 : 1; c[spot ? 'realS' : 'real'] = 1; } if (spot) this._cold = true;
    let used = 0; for (const l of slots) { const s = l.userData.slot; if (!s) continue; used++; if (s.want) l.userData.k = Math.min(1, l.userData.k + dt / 0.25); const k = l.userData.k, c = s.color, hero = s.type === 'fire' && s.shadow; l.visible = true; l.color.setRGB(c[0], c[1], c[2]); l.position.copy(s.pos); if (!s.cluster) { l.position.y += s.lift; if (s.flicker > 0 && s.size) { const j = s.size * 0.10 * s.flicker, t = this.G.time.t; l.position.x += (flick(s, t + 13, 0.7) - 1) * j; l.position.y += (s.f - 1) * j * 2; l.position.z += (flick(s, t + 29, 0.7) - 1) * j; } }
      l.distance = s.radius; l.userData.sourceRadius = s.source; l.userData.priority = s.priority; l.intensity = (s.cluster ? s.I : s.intensity * s.k * s.near * s.f) * k * (hero ? (spot ? 0.72 : 0.32) : 1);
      if (spot) { if (hero) { this.G.camera.getWorldDirection(_v).multiplyScalar(5).add(this.G.camera.position); const P = this.G.player?.pos; if (P) _v.set(P.x, P.y + 1, P.z); _d.subVectors(_v, l.position); _d.y = Math.min(_d.y, -0.1) - 0.3; _d.normalize(); s.hd ||= _d.clone(); s.hd.lerp(_d, 1 - Math.exp(-dt * 1.5)).normalize(); l.angle = 1.25; l.penumbra = 0.55; l.target.position.copy(l.position).add(s.hd); } else { l.angle = s.angle; l.penumbra = s.penumbra; l.target.position.copy(l.position).add(s.dir); } l.castShadow = !!s.shadow; l.target.updateMatrixWorld(); } l.updateMatrixWorld(); }
    this.stats[spot ? 'spots' : 'real'] = used;
  }

  // ---- flames and halos: one instanced quad mesh on the transparent layer ----------------------------------------------------------------------------------
  _sprites() {
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); this.a0 = new THREE.InstancedBufferAttribute(new Float32Array(MAXG * 4), 4); this.a1 = new THREE.InstancedBufferAttribute(new Float32Array(MAXG * 4), 4); this.a2 = new THREE.InstancedBufferAttribute(new Float32Array(MAXG * 2), 2);
    for (const [n, a] of [['aPos', this.a0], ['aCol', this.a1], ['aMisc', this.a2]]) { a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(n, a); } g.instanceCount = 0;
    const m = new THREE.ShaderMaterial({ name: 'lamp-flames', transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendEquation: THREE.AddEquation, uniforms: { uT: { value: 0 }, uWind: { value: new THREE.Vector2() } },
      vertexShader: /* glsl */`attribute vec4 aPos, aCol; attribute vec2 aMisc; varying vec2 vQ; varying vec4 vC; varying vec3 vM; uniform vec2 uWind;
void main() { vQ = position.xy; vC = aCol; vM = vec3(aMisc, aPos.w); vec3 r = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]), u = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]), c = aPos.xyz, toCam = normalize(cameraPosition - c);
  if (aMisc.x > 0.5) { r = normalize(vec3(r.x, 0.0, r.z)); u = normalize(mix(vec3(0.0, 1.0, 0.0), u, 0.25)); vec3 p = c + r * position.x * aPos.w * 0.62 + u * (position.y + 0.72) * aPos.w; gl_Position = projectionMatrix * viewMatrix * vec4(p + toCam * aPos.w * 0.3, 1.0); }
  else { vec3 p = c + (r * position.x + u * position.y) * aPos.w; gl_Position = projectionMatrix * viewMatrix * vec4(p + toCam * min(aPos.w * 0.5, 0.5), 1.0); } }`,
      fragmentShader: /* glsl */`varying vec2 vQ; varying vec4 vC; varying vec3 vM; uniform float uT;
float h1(float n) { return fract(sin(n) * 43758.5453); } float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); float n = i.x + i.y * 57.0; return mix(mix(h1(n), h1(n + 1.0), f.x), mix(h1(n + 57.0), h1(n + 58.0), f.x), f.y); }
void main() {
  if (vM.x > 0.5) { // teardrop flame: blue root, white-gold heart, thin orange skin; tip wanders and tears with size
    float y = vQ.y * 0.5 + 0.5, big = smoothstep(0.15, 0.9, vM.z), s = vM.y * 91.0, t = uT * mix(2.2, 3.4, big); float sway = (vn(vec2(s, t)) - 0.5) * y * y * mix(0.30, 0.85, big), tear = (vn(vec2(vQ.x * 3.0 + s, y * 4.0 - t * 2.2)) - 0.5) * big * smoothstep(0.15, 0.7, y);
    float x = (vQ.x - sway) + tear * 0.6, w = 0.40 * pow(max(y, 0.0) + 0.02, 0.42) * pow(max(1.0 - y, 0.0), 0.72) * 1.7; float d = abs(x) / max(w, 1e-3), body = smoothstep(1.0, 0.30, d) * smoothstep(0.0, 0.06, y); body *= mix(1.0, 0.55 + 0.9 * vn(vec2(vQ.x * 5.0 + s, y * 5.0 - t * 2.6)), big);
    float core = smoothstep(0.75, 0.0, d) * smoothstep(0.02, 0.22, y) * smoothstep(0.95, 0.35, y); vec3 c = vC.rgb * body * 0.8 + vec3(1.0, 0.72, 0.36) * core * 1.5 + vec3(0.10, 0.22, 0.75) * smoothstep(0.16, 0.0, y) * body * 0.5; gl_FragColor = vec4(c * vC.a, 0.0); if (maxC(c) < 0.002) discard; }
  else { float r2 = dot(vQ, vQ); if (r2 >= 1.0) discard; float k = 1.0 - r2; gl_FragColor = vec4(vC.rgb * vC.a * (k * k * k * 0.10 / (r2 * 14.0 + 0.10) + pow(k, 4.0) * 0.06), 0.0); }
}`.replace('void main() {', 'float maxC(vec3 c) { return max(c.r, max(c.g, c.b)); }\nvoid main() {') });
    const mesh = (this.mesh = new THREE.Mesh(g, m)); mesh.name = 'lamp-flames'; mesh.frustumCulled = false; mesh.layers.set(1); mesh.renderOrder = 40; mesh.raycast = () => {}; mesh.matrixAutoUpdate = false; this.group.add(mesh);
  }
  _glows(cx, cy, cz, fx, fy, fz) { // no arrays made in here: it runs for every lamp, every frame
    const put = (A, i, a, b, c, d) => { A[i] = a; A[i + 1] = b; A[i + 2] = c; A[i + 3] = d; }, P = this.a0.array, K = this.a1.array, M = this.a2.array, D = this.glow.data; let n = 0, q = 0; const fog = Math.min(1, (this.G.render?.env?.state?.fogDensity ?? .004) * 90);
    for (const L of this.list) {
      if (L.k <= 0 || L.hide || this.hidden.has(L.chapter) || n >= MAXG - 1) continue; const p = L.pos, x = p.x - cx, y = p.y - cy, z = p.z - cz, d = Math.sqrt(x * x + y * y + z * z); if (d > 260 || x * fx + y * fy + z * fz < -L.radius) continue; const c = L.color, b = L.k * (0.35 + 0.65 * L.f);
      if (L.flame && L.size > 0 && d < 900 * L.size + 30) { const h = L.size * (0.72 + 0.28 * L.f) * Math.sqrt(L.k) * Math.max(1, d / (L.size * 750)); const far = Math.max(1, d / (L.size * 750)) ** 1.5, tongues = L.size > 0.35 && d < 90 ? 5 : 1; // a fire is several tongues, a lamp is one
        for (let i = 0; i < tongues && n < MAXG - 2; i++) { const a = i * 2.4 + L.phase, w = i ? L.size * 0.17 : 0, hh = i ? h * (0.45 + 0.4 * (((i * 37) % 10) / 10)) : h; put(P, n * 4, p.x + Math.cos(a) * w, p.y, p.z + Math.sin(a) * w, hh); put(K, n * 4, c[0], c[1], c[2], b * (L.type === 'diya' ? 16 : 12) / far); M[n * 2] = 1; M[n * 2 + 1] = ((L.phase + i * 31) % 97) / 97; n++; } }
      if (L.glow > 0) { const r = L.type === 'diya' ? 0.42 : Math.max(1.2, L.size * 2.6, L.source * 5), e = L.glow * b * Math.sqrt(L.intensity) * (0.35 + 0.65 * fog) * 0.42; put(P, n * 4, p.x, p.y + L.lift, p.z, r); put(K, n * 4, c[0], c[1], c[2], e); M[n * 2] = 0; n++; D[q * 8] = p.x; D[q * 8 + 1] = p.y + L.lift; D[q * 8 + 2] = p.z; D[q * 8 + 3] = L.radius; const I = L.intensity * L.k * L.f; D[q * 8 + 4] = c[0] * I; D[q * 8 + 5] = c[1] * I; D[q * 8 + 6] = c[2] * I; D[q * 8 + 7] = L.f; q++; }
    }
    this.glow.n = q; this.stats.glows = n; const g = this.mesh.geometry; g.instanceCount = n; this.mesh.visible = n > 0; for (const a of [this.a0, this.a1, this.a2]) { a.clearUpdateRanges(); a.addUpdateRange(0, n * a.itemSize); a.needsUpdate = true; } this.mesh.material.uniforms.uT.value = this.G.time.t % 600;
  }
  debugState() { return { ...this.stats, clusters: this.cells.size }; }
}
