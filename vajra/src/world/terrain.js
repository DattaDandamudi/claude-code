// The land. G.world.terrain
//   heightAt(x,z)                 metres; exactly the mesh the GPU draws near the player. In the stepwell opening: the terrace the kit builds there (use holeAt to tell).
//   normalAt(x,z,out?)  surfaceAt(x,z) -> 'dust'|'mud'|'gravel'|'rock'|'grass'|'snow'   holeAt(x,z)   slopeAt(x,z)
//   mask(x,z) -> {flow,deposit,cavity,river,sky,wear}   erosion masks, 0..1      raycast(origin, dir, max) -> distance|-1
//   river, tributary              polylines [x, bed y, z, half width], upstream to downstream (assets/textures/terrain_meta.json)
//   regrow(k)                     0 drought .. 1 green (called through G.world.regrow)
//   sun.glsl / sun.uniforms       mountain shadows from a horizon sweep, kilometres long: terrainSun(worldPos) -> 0..1. Any shader may include it.
//
// Data: terrain_core.bin (1281x1537 at 1 m, 16 bit, natural ground plus erosion masks) and terrain_far.bin (1025x1025 at 8 m). The walkable ground is not in the files:
// layout.corridor() is laid over the natural height at load, on a 0.5 m grid round the route, so the land always agrees with the layout.
// Drawing: CDLOD. One 32x32 patch, instanced over a quadtree, heights fetched in the vertex shader, vertices morphing between levels. Beyond the core an adaptive RTIN mesh.
import * as THREE from 'three';
import { corridor, ZONES, PATHS, PEAKS } from './layout.js';
import { frustumPlanes, ALBEDO } from './instancer.js';

export const LAYERS = ['cracked_mud', 'dust_ground', 'river_pebbles', 'rock_scree', 'gneiss_cliff', 'dry_grass_ground', 'moss_ground', 'snow'];
const TILE = [3.2, 3.0, 2.4, 3.6, 7.0, 2.6, 2.2, 5.0]; // metres per repeat, close up
const BAND = { x0: -128, z0: -640, w: 513, h: 1537, cell: 0.5 }, N = 32, LEVELS = 5, MAXN = 512, VIEWS = 8;
const B = ZONES.baori, clamp = (v, a, b) => (v < a ? a : v > b ? b : v), ss = (a, b, v) => { v = clamp((v - a) / (b - a), 0, 1); return v * v * (3 - 2 * v); };
const _m = new THREE.Matrix4(), _c = {};

export async function decodeGrid(buf) {
  const dv = new DataView(buf), n = dv.getUint32(0, true), head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n)));
  const raw = new Uint8Array(await new Response(new Blob([new Uint8Array(buf, 4 + n)]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
  const { w, h, lo, step } = head, S = w * h, H = new Float32Array(S), q = new Int32Array(w * 2); let a = 0, b = w; // two rolling rows of integers
  for (let z = 0, i = 0; z < h; z++) {
    for (let x = 0; x < w; x++, i++) { const v = raw[i] | (raw[S + i] << 8), r = v & 1 ? -((v + 1) >> 1) : v >> 1; const p = z ? (x ? q[a + x - 1] + q[b + x] - q[b + x - 1] : q[b]) : x ? q[a + x - 1] : 0; const t = (p + r) & 65535; q[a + x] = t; H[i] = lo + t * step; }
    const t = a; a = b; b = t;
  }
  const masks = {}; head.masks.forEach((name, k) => { const o = new Uint8Array(S), m = 255 / ((1 << head.bits[k]) - 1); let p = (2 + k) * S; for (let z = 0, i = 0; z < h; z++) for (let x = 0, v = 0; x < w; x++, i++, p++) { v = (v + raw[p]) & 255; o[i] = v * m; } masks[name] = o; });
  return { ...head, H, masks };
}
/** Same split as the mesh: quads cut along (0,0)-(1,1). */
function gridHeight(g, x, z) {
  const u = clamp((x - g.x0) / g.cell, 0, g.w - 1.001), v = clamp((z - g.z0) / g.cell, 0, g.h - 1.001), i = u | 0, j = v | 0, fx = u - i, fz = v - j, k = j * g.w + i, H = g.H, a = H[k], d = H[k + g.w + 1];
  if (fx >= fz) { const b = H[k + 1]; return a + fx * (b - a) + fz * (d - b); } const c = H[k + g.w]; return a + fz * (c - a) + fx * (d - c);
}
const inBand = (x, z) => x >= BAND.x0 && x <= -BAND.x0 && z >= BAND.z0 && z <= BAND.z0 + (BAND.h - 1) * BAND.cell;
/** Detail multiplier: the horns keep small triangles at any distance, their outline is the landmark of the whole game. */
const boost = (x, z) => 1 + 2.6 * Math.exp(-((x - 5) * (x - 5) + (z + 715) * (z + 715)) / 52000);

export default class Terrain {
  constructor(G) {
    this.G = G; this.group = new THREE.Group(); this.group.name = 'terrain'; this.ready = false; this.uRegrow = { value: 0 }; this.river = []; this.tributary = []; this.stats = { nodes: 0, tris: 0, farTris: 0 }; this.base = 52; this._views = []; this._frame = -1; this._nv = 0; this._eye = new THREE.Vector3();
    this._sunDir = new THREE.Vector3(0, -9, 0); this._ms = {};
  }

  // ---- loading -----------------------------------------------------------------------------------------------------------------------------------------
  async load() {
    const t0 = performance.now(), get = async (n) => { const k = n.replace('.bin', ''), b = k !== n && this.G.assets?.has?.(k) ? await this.G.assets.binary(k) : null; if (b) return new Response(b); const r = await fetch(`assets/textures/${n}`); if (!r.ok) throw new Error(`${n}: HTTP ${r.status}`); return r; };
    const [cb, fb, meta] = await Promise.all([get('terrain_core.bin').then((r) => r.arrayBuffer()), get('terrain_far.bin').then((r) => r.arrayBuffer()), get('terrain_meta.json').then((r) => r.json()).catch(() => ({}))]);
    this.core = await decodeGrid(cb); this.far = await decodeGrid(fb); this.river = meta.river || []; this.tributary = meta.tributary || []; const t1 = performance.now();
    this._band(); const t2 = performance.now(); this._pyramid(); this._textures(); this._ms = { decode: t1 - t0, band: t2 - t1, maps: performance.now() - t2 }; this.ready = true;
  }
  /** 0.5 m grid round the route: Catmull-Rom of the natural ground, then the designed corridor on top. */
  _band() {
    const C = this.core, b = (this.band = { ...BAND, H: new Float32Array(BAND.w * BAND.h) }), H = C.H, W = C.w, ox = BAND.x0 - C.x0, oz = BAND.z0 - C.z0, D = b.H, w = b.w, h = b.h, cr = (p, q, r, s) => (-p + 9 * q + 9 * r - s) * 0.0625;
    for (let z = 0; z < h; z += 2) for (let x = 0; x < w; x++) { const k = (oz + (z >> 1)) * W + ox + (x >> 1); D[z * w + x] = x & 1 ? cr(H[k - 1], H[k], H[k + 1], H[k + 2]) : H[k]; }
    for (let z = 1; z < h; z += 2) { const z0 = z < 3 ? z - 1 : z - 3, z3 = z > h - 4 ? z + 1 : z + 3; for (let x = 0; x < w; x++) D[z * w + x] = cr(D[z0 * w + x], D[(z - 1) * w + x], D[(z + 1) * w + x], D[z3 * w + x]); }
    const R = 8; for (let bz = 0; bz < h; bz += R) for (let bx = 0; bx < w; bx += R) { // corridor.dist is 1-Lipschitz, so whole blocks can be skipped
      const cx = BAND.x0 + (bx + R / 2) * .5, cz = BAND.z0 + (bz + R / 2) * .5; if (corridor(cx, cz, _c).dist > 16 + R * .36) continue;
      for (let z = bz; z < Math.min(h, bz + R); z++) for (let x = bx; x < Math.min(w, bx + R); x++) { corridor(BAND.x0 + x * .5, BAND.z0 + z * .5, _c); if (_c.w > 0) { const i = z * w + x; D[i] += (_c.y - D[i]) * _c.w; if (!(x & 1) && !(z & 1)) H[(oz + (z >> 1)) * W + ox + (x >> 1)] = D[i]; } } }
    // The layout picks the nearest path segment, so on the inside of a bend its height jumps by up to a metre. Ease those creases out: relax only the nodes close to a jump.
    const mask = new Uint8Array(w * h), hot = []; for (let z = 1; z < h - 1; z++) for (let x = 1; x < w - 1; x++) { const i = z * w + x; if (Math.abs(D[i] - D[i + 1]) < .3 && Math.abs(D[i] - D[i + w]) < .3) continue; if (corridor(BAND.x0 + x * .5, BAND.z0 + z * .5, _c).dist < .5 && !_c.hole) hot.push(i); }
    for (const i of hot) for (let q = -5; q <= 5; q++) for (let p = -5; p <= 5; p++) if (p * p + q * q < 27) mask[i + q * w + p] = 1; const soft = []; for (let i = w; i < mask.length - w; i++) if (mask[i]) soft.push(i); const tmp = new Float32Array(soft.length);
    for (let n = 0; n < 40; n++) { for (let k = 0; k < soft.length; k++) { const i = soft[k]; tmp[k] = (D[i - 1] + D[i + 1] + D[i - w] + D[i + w]) * .125 + D[i] * .5; } for (let k = 0; k < soft.length; k++) D[soft[k]] = tmp[k]; }
    for (const i of soft) { const x = i % w, z = (i / w) | 0; if (!(x & 1) && !(z & 1)) H[(oz + (z >> 1)) * W + ox + (x >> 1)] = D[i]; } this.eased = soft.length;
    // the 1 m grid just outside the band never meets the corridor (it ends 60 m from the route), so both grids agree on shared nodes
  }
  _pyramid() { // min and max height per quadtree node
    const C = this.core; this.lv = []; for (let l = 0; l < LEVELS; l++) { const s = 16 << l, nx = 1280 / s, nz = 1536 / s, mm = new Float32Array(nx * nz * 2); this.lv.push({ s, nx, nz, mm }); if (l === 0) { for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { let a = 1e9, b = -1e9; for (let z = j * 16; z <= j * 16 + 16; z++) for (let x = i * 16, k = z * C.w + x; x <= i * 16 + 16; x++, k++) { const v = C.H[k]; if (v < a) a = v; if (v > b) b = v; } mm[(j * nx + i) * 2] = a - .3; mm[(j * nx + i) * 2 + 1] = b + .3; } }
      else { const p = this.lv[l - 1]; for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { let a = 1e9, b = -1e9; for (let q = 0; q < 4; q++) { const k = ((j * 2 + (q >> 1)) * p.nx + i * 2 + (q & 1)) * 2; a = Math.min(a, p.mm[k]); b = Math.max(b, p.mm[k + 1]); } mm[(j * nx + i) * 2] = a; mm[(j * nx + i) * 2 + 1] = b; } } }
  }
  _textures() {
    const C = this.core, F = this.far, r32 = (a, w, h) => { const t = new THREE.DataTexture(a, w, h, THREE.RedFormat, THREE.FloatType); t.needsUpdate = true; return t; };
    const map = (a, w, h, aniso = 4) => { const t = new THREE.DataTexture(a, w, h, THREE.RGBAFormat, THREE.UnsignedByteType); t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = aniso; t.needsUpdate = true; return t; };
    const normals = (g, out, scale = 1) => { const { H, w, h, cell } = g, k = .5 / cell * scale; for (let z = 0, i = 0; z < h; z++) { const zu = z ? w : 0, zd = z < h - 1 ? w : 0; for (let x = 0; x < w; x++, i++) { const gx = (H[x < w - 1 ? i + 1 : i] - H[x ? i - 1 : i]) * k, gz = (H[i + zd] - H[i - zu]) * k, l = 127 / Math.sqrt(1 + gx * gx + gz * gz); out[i * 4] = 128.5 - gx * l; out[i * 4 + 1] = 128.5 - gz * l; } } };
    const nm = new Uint8Array(C.w * C.h * 4), mk = new Uint8Array(C.w * C.h * 4), M = C.masks, wear = this._wear(); normals(C, nm);
    for (let i = 0, k = 0; i < C.w * C.h; i++, k += 4) { nm[k + 2] = M.sky[i]; nm[k + 3] = wear[i]; mk[k] = M.flow[i]; mk[k + 1] = M.deposit[i]; mk[k + 2] = M.cavity[i]; mk[k + 3] = M.river[i]; } this.wear = wear;
    const fn = new Uint8Array(F.w * F.h * 4); normals(F, fn); for (let z = 0, i = 0; z < F.h; z++) for (let x = 0; x < F.w; x++, i++) { const a = F.H, e = 3, x0 = Math.max(0, x - e), x1 = Math.min(F.w - 1, x + e), z0 = Math.max(0, z - e), z1 = Math.min(F.h - 1, z + e), c = (a[z * F.w + x0] + a[z * F.w + x1] + a[z0 * F.w + x] + a[z1 * F.w + x]) * .25 - a[i]; fn[i * 4 + 2] = clamp(128 + c * 5, 0, 255); fn[i * 4 + 3] = clamp(255 - Math.max(0, c) * 7, 90, 255); }
    this.tex = { core: r32(C.H, C.w, C.h), band: r32(this.band.H, this.band.w, this.band.h), normal: map(nm, C.w, C.h, 8), mask: map(mk, C.w, C.h, 4), farNormal: map(fn, F.w, F.h, 8) };
    // horizon sweeps: 4 m over the core, 16 m over everything
    this.hz = { c: { w: 321, h: 385, cell: 4, x0: -640, z0: -1280, src: C, st: 4 }, f: { w: 513, h: 513, cell: 16, x0: -4096, z0: -4608, src: F, st: 2 } };
    for (const g of [this.hz.c, this.hz.f]) { g.S = new Float32Array(g.w * g.h).fill(-1e4); g.H = new Float32Array(g.w * g.h); for (let z = 0, i = 0; z < g.h; z++) for (let x = 0; x < g.w; x++, i++) g.H[i] = g.src.H[z * g.st * g.src.w + x * g.st]; g.tex = r32(g.S, g.w, g.h); }
    this.sun = { uniforms: { tHzC: { value: this.hz.c.tex }, tHzF: { value: this.hz.f.tex } }, glsl: SUN_GLSL };
  }
  /** Foot wear along the paths and pads, 0..255. */
  _wear() {
    const C = this.core, o = new Uint8Array(C.w * C.h), n = (x, z) => Math.sin(x * .9 + Math.sin(z * .7) * 1.3) * Math.sin(z * .8 + Math.sin(x * .6) * 1.7), put = (x, z, v) => { const i = (z - C.z0) * C.w + (x - C.x0); if (v * 255 > o[i]) o[i] = v * 255; };
    for (const k in PATHS) { const P = PATHS[k]; for (let s = 0; s < P.length - 1; s++) { const a = P[s], b = P[s + 1], dx = b[0] - a[0], dz = b[2] - a[2], L = dx * dx + dz * dz, m = 9; for (let z = Math.floor(Math.min(a[2], b[2]) - m); z <= Math.max(a[2], b[2]) + m; z++) for (let x = Math.floor(Math.min(a[0], b[0]) - m); x <= Math.max(a[0], b[0]) + m; x++) { const t = clamp(((x - a[0]) * dx + (z - a[2]) * dz) / L, 0, 1), wob = 1.3 * Math.sin((a[2] + dz * t) * .11) + .8 * Math.sin((a[2] + dz * t) * .29 + 2), d = Math.abs(Math.hypot(x - a[0] - dx * t, z - a[2] - dz * t) * Math.sign((x - a[0]) * dz - (z - a[2]) * dx || 1) - wob) + n(x, z) * .7; put(x, z, 1 - ss(1.1, 4.6, d)); } } }
    for (let z = -385; z <= -266; z++) for (let x = -39; x <= 39; x++) if (corridor(x, z, _c).dist < -1 && Math.abs(x) < 37) put(x, z, 1); for (let z = -219; z <= -151; z++) for (let x = -34; x <= 34; x++) put(x, z, .9); // paved: temple platform and the stepwell's rim
    const pad = (cx, cz, r, k) => { for (let z = Math.floor(cz - r - 6); z <= cz + r + 6; z++) for (let x = Math.floor(cx - r - 6); x <= cx + r + 6; x++) put(x, z, k * (1 - ss(r * .45, r * 1.25, Math.hypot(x - cx, z - cz) + n(x * .4, z * .4) * 3.5 + n(x * .11 + 3, z * .13) * r * .3))); }; pad(0, 0, 25, .85); pad(0, -560, 36, .5); for (let i = -36; i <= 36; i += 6) { pad(i, -149, 8, .8); pad(i, -221, 8, .8); } return o;
  }

  // ---- queries ------------------------------------------------------------------------------------------------------------------------------------------
  holeAt(x, z) { return x > B.x - B.half && x < B.x + B.half && z > B.z - B.half && z < B.z + B.half; }
  heightAt(x, z) {
    if (!this.ready) return corridor(x, z, _c).w > 0 ? _c.y : 0;
    if (this.holeAt(x, z)) { const d = Math.max(Math.abs(x - B.x), Math.abs(z - B.z)); return -Math.min(B.depth, B.tierDrop * Math.max(1, Math.ceil((B.half - d) / B.tierInset))); }
    if (inBand(x, z)) return gridHeight(this.band, x, z);
    return x > -640 && x < 640 && z > -1280 && z < 256 ? gridHeight(this.core, x, z) : gridHeight(this.far, x, z);
  }
  normalAt(x, z, out = new THREE.Vector3()) { const e = .4, g = inBand(x, z) ? this.band : x > -639 && x < 639 && z > -1279 && z < 255 ? this.core : this.far; if (!this.ready) return out.set(0, 1, 0); const k = 1 / (2 * e); return out.set(-(gridHeight(g, x + e, z) - gridHeight(g, x - e, z)) * k, 1, -(gridHeight(g, x, z + e) - gridHeight(g, x, z - e)) * k).normalize(); }
  slopeAt(x, z) { const e = .8; return Math.hypot(this._h(x + e, z) - this._h(x - e, z), this._h(x, z + e) - this._h(x, z - e)) / (2 * e); }
  _h(x, z) { return inBand(x, z) ? gridHeight(this.band, x, z) : gridHeight(x > -640 && x < 640 && z > -1280 && z < 256 ? this.core : this.far, x, z); }
  mask(x, z, out = {}) { const C = this.core, i = clamp(Math.round(x - C.x0), 0, C.w - 1) + clamp(Math.round(z - C.z0), 0, C.h - 1) * C.w, M = C.masks; out.flow = M.flow[i] / 255; out.deposit = M.deposit[i] / 255; out.cavity = M.cavity[i] / 255; out.river = M.river[i] / 255; out.sky = M.sky[i] / 255; out.wear = this.wear[i] / 255; return out; }
  surfaceAt(x, z) {
    if (!this.ready) return 'dust'; if (this.holeAt(x, z)) return 'stone'; const m = this.mask(x, z, (this._mk ||= {})), s = this.slopeAt(x, z), y = this._h(x, z); if (s > .85) return 'rock'; if (y > 185 && s < .7) return 'snow';
    if (m.river > .5) return this.uRegrow.value > .5 ? 'mud' : m.cavity > .52 ? 'mud' : 'gravel'; if (s > .5 || y > 70) return 'gravel'; if (m.wear > .5) return 'dust'; if (this.uRegrow.value < .4 && Math.hypot(x, z + 560) < 70) return 'gravel'; return this.uRegrow.value > .4 || m.flow * .5 + m.deposit * .15 > .3 ? 'grass' : 'dust';
  }
  raycast(o, d, max = 1000) { let t = 0, pt = 0; while (t < max) { const x = o.x + d.x * t, z = o.z + d.z * t, y = o.y + d.y * t, h = this.heightAt(x, z); if (y < h) { let a = pt, b = t; for (let i = 0; i < 18; i++) { const m = (a + b) / 2; if (o.y + d.y * m < this.heightAt(o.x + d.x * m, o.z + d.z * m)) b = m; else a = m; } return b; } pt = t; t += Math.max(.12, (y - h) * .4); } return -1; }
  regrow(k) { this.uRegrow.value = clamp(k, 0, 1); }

  // ---- building the meshes -------------------------------------------------------------------------------------------------------------------------------
  build() {
    if (!this.ready) return; const G = this.G; this.layers = placeholderLayers(); const t = this.tex;
    this.nodes = new Float32Array(MAXN * VIEWS * 4); this.tNodes = new THREE.DataTexture(this.nodes, MAXN, VIEWS, THREE.RGBAFormat, THREE.FloatType); this.tNodes.needsUpdate = true;
    this.u = { tHc: { value: t.core }, tHb: { value: t.band }, tNodes: { value: this.tNodes }, uRow: { value: 0 }, uLodEye: { value: new THREE.Vector4(0, 0, 0, this.base) }, tTN: { value: t.normal }, tTM: { value: t.mask }, tLC: { value: this.layers.col }, tLN: { value: this.layers.nrm }, tLA: { value: this.layers.arm }, uTile: { value: TILE.map((v) => 1 / v) }, uRegrow: this.uRegrow, uRiver: { value: new THREE.Vector4(0, 0, 0, 0) }, ...this.sun.uniforms };
    const g = new THREE.InstancedBufferGeometry(), pos = new Float32Array((N + 1) * (N + 1) * 3), idx = []; for (let z = 0, i = 0; z <= N; z++) for (let x = 0; x <= N; x++) { pos[i++] = x; pos[i++] = 0; pos[i++] = z; }
    for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) { const a = z * (N + 1) + x, c = a + N + 1; idx.push(a, c, c + 1, a, c + 1, a + 1); }
    for (let z = 0; z < N; z += 2) for (let x = 0; x < N; x += 2) { const a = z * (N + 1) + x, c = a + 2 * (N + 1); idx.push(a, c, c + 2, a, c + 2, a + 2); } // every other point, for the wide shadow maps: a quarter of the triangles where a texel is wider than what is lost
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(pos.length).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3)); g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array((N + 1) * (N + 1) * 2), 2)); g.setIndex(idx); g.setDrawRange(0, N * N * 6); g.instanceCount = 0; g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), Infinity);
    const mesh = (this.mesh = new THREE.Mesh(g, this._material(false))); mesh.name = 'terrain-core'; mesh.frustumCulled = false; mesh.matrixAutoUpdate = false; mesh.receiveShadow = true; mesh.castShadow = true; mesh.customDepthMaterial = this._depth(); mesh.raycast = () => {};
    mesh.onBeforeRender = (r, s, cam) => this._bind(cam); mesh.onBeforeShadow = (r, o, c, sc) => this._bind(sc, sc.right > 40); this.group.add(mesh);
    const F = this._rtin(), mat = this._material(true), at = F.attributes, all = F.index.array, P = at.position.array, bins = Array.from({ length: 36 }, () => []); // cut into 36 blocks that share one vertex buffer, so most of it is culled
    for (let i = 0; i < all.length; i += 3) { const x = (P[all[i] * 3] + P[all[i + 1] * 3] + P[all[i + 2] * 3]) / 3, z = (P[all[i] * 3 + 2] + P[all[i + 1] * 3 + 2] + P[all[i + 2] * 3 + 2]) / 3; bins[clamp(((z - this.far.z0) / 8192 * 6) | 0, 0, 5) * 6 + clamp(((x - this.far.x0) / 8192 * 6) | 0, 0, 5)].push(all[i], all[i + 1], all[i + 2]); }
    this.farMesh = new THREE.Group(); this.farMesh.name = 'terrain-far'; const box = new THREE.Box3(), v = new THREE.Vector3(); for (const b of bins) { if (!b.length) continue; const q = new THREE.BufferGeometry(); for (const k in at) q.setAttribute(k, at[k]); q.setIndex(new THREE.BufferAttribute(new Uint32Array(b), 1)); box.makeEmpty(); for (const i of b) box.expandByPoint(v.fromArray(P, i * 3)); q.boundingBox = box.clone(); q.boundingSphere = box.getBoundingSphere(new THREE.Sphere()); const m = new THREE.Mesh(q, mat); m.name = 'terrain-far'; m.matrixAutoUpdate = false; m.castShadow = m.receiveShadow = false; m.raycast = () => {}; this.farMesh.add(m); }
    this.group.add(this.farMesh); this.stats.farTris = all.length / 3; this._rt();
  }
  _bind(cam, coarse = false) { const k = this.viewFor(cam), v = this._views[k]; if (coarse) this.mesh.geometry.setDrawRange(N * N * 6, N * N * 1.5); else this.mesh.geometry.setDrawRange(0, N * N * 6); this.u.uRow.value = k; this.mesh.geometry.instanceCount = v.n; this.mesh.material.uniformsNeedUpdate = true; if (this.mesh.customDepthMaterial) this.mesh.customDepthMaterial.uniformsNeedUpdate = true; }
  viewFor(cam) {
    const G = this.G, f = G.time.frame; if (f !== this._frame) { this._frame = f; this._nv = 0; const e = G.camera.matrixWorld.elements; this._eye.set(e[12], e[13], e[14]); const q = +(G.settings?.get?.('graphics.drawDistance') ?? 1) || 1; this.u.uLodEye.value.set(e[12], e[13], e[14], this.base * (.55 + .45 * q)); }
    _m.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); const e = _m.elements; for (let k = 0; k < this._nv; k++) { const a = this._views[k].m; let ok = true; for (let i = 0; i < 16; i++) if (Math.abs(a[i] - e[i]) > 1e-7) { ok = false; break; } if (ok) return k; }
    const k = Math.min(this._nv, VIEWS - 1); this._nv = k + 1; const v = (this._views[k] ||= { m: new Float64Array(16), p: new Float32Array(24), n: 0 }); v.m.set(e); frustumPlanes(e, v.p, cam.isOrthographicCamera); v.n = 0; for (let j = 0; j < 6; j++) for (let i = 0; i < 5; i++) this._select(LEVELS - 1, i, j, v, k * MAXN * 4); this.tNodes.needsUpdate = true; if (cam === G.camera) { this.stats.nodes = v.n; this.stats.tris = v.n * N * N * 2; } return k;
  }
  _select(l, i, j, v, o) {
    const L = this.lv[l], s = L.s, x = -640 + i * s, z = -1280 + j * s, q = (j * L.nx + i) * 2, y0 = L.mm[q], y1 = L.mm[q + 1], p = v.p; // positive-vertex test
    for (let k = 0; k < 24; k += 4) if (p[k] * (p[k] > 0 ? x + s : x) + p[k + 1] * (p[k + 1] > 0 ? y1 : y0) + p[k + 2] * (p[k + 2] > 0 ? z + s : z) + p[k + 3] < 0) return;
    const e = this._eye, dx = Math.max(x - e.x, 0, e.x - x - s), dy = Math.max(y0 - e.y, 0, e.y - y1), dz = Math.max(z - e.z, 0, e.z - z - s), b = boost(clamp(5, x, x + s), clamp(-715, z, z + s)), d = Math.sqrt(dx * dx + dy * dy + dz * dz) / b, R = this.u.uLodEye.value.w * (1 << (l - 1));
    if (l > 0 && d < R && (l > 1 || inBand(x + .1, z + .1) && inBand(x + s - .1, z + s - .1))) { for (let k = 0; k < 4; k++) this._select(l - 1, i * 2 + (k & 1), j * 2 + (k >> 1), v, o); return; }
    if (v.n >= MAXN) return; const a = o + v.n++ * 4; this.nodes[a] = x; this.nodes[a + 1] = z; this.nodes[a + 2] = s / N; this.nodes[a + 3] = l;
  }

  /** Right-triangulated irregular network over the far map (the Evans/Townsend scheme as in Mapbox's Martini, ISC). Error allowed grows with distance; the core is cut out. */
  _rtin() {
    const F = this.far, S = F.w, T = S - 1, H = F.H, E = new Float32Array(S * S), small = T * T, total = small * 2 - 2, last = total - small, cell = F.cell, rx0 = (-640 - F.x0) / cell, rx1 = (640 - F.x0) / cell, rz0 = (-1280 - F.z0) / cell, rz1 = (256 - F.z0) / cell, q = 1.5 / (+(this.G.settings?.get?.('graphics.drawDistance') ?? 1) || 1);
    const allow = (x, z) => { const X = F.x0 + x * cell, Z = F.z0 + z * cell; return Math.max(1.4, Math.hypot(X, Z - clamp(Z, -620, 60)) * .0021 * q); };
    for (let i = total - 1; i >= 0; i--) {
      let id = i + 2, ax = 0, ay = 0, bx = 0, by = 0, cx = 0, cy = 0; if (id & 1) bx = by = cx = T; else ax = ay = cy = T;
      while ((id >>= 1) > 1) { const mx = (ax + bx) >> 1, my = (ay + by) >> 1; if (id & 1) { bx = ax; by = ay; ax = cx; ay = cy; } else { ax = bx; ay = by; bx = cx; by = cy; } cx = mx; cy = my; }
      const mx = (ax + bx) >> 1, my = (ay + by) >> 1, k = my * S + mx, edge = ((mx === rx0 || mx === rx1) && my >= rz0 && my <= rz1) || ((my === rz0 || my === rz1) && mx >= rx0 && mx <= rx1), inside = mx > rx0 && mx < rx1 && my > rz0 && my < rz1;
      const e = edge ? 1e9 : inside ? 0 : Math.abs((H[ay * S + ax] + H[by * S + bx]) / 2 - H[k]) / allow(mx, my); if (e > E[k]) E[k] = e;
      if (i < last) { const l = ((ay + cy) >> 1) * S + ((ax + cx) >> 1), r = ((by + cy) >> 1) * S + ((bx + cx) >> 1); if (E[l] > E[k]) E[k] = E[l]; if (E[r] > E[k]) E[k] = E[r]; }
    }
    const ids = new Int32Array(S * S).fill(-1), pos = [], idx = [], vert = (x, y) => { const k = y * S + x; if (ids[k] < 0) { ids[k] = pos.length / 3; pos.push(F.x0 + x * cell, H[k], F.z0 + y * cell); } return ids[k]; };
    const go = (ax, ay, bx, by, cx, cy) => { const mx = (ax + bx) >> 1, my = (ay + by) >> 1; if (Math.abs(ax - cx) + Math.abs(ay - cy) > 1 && E[my * S + mx] > 1) { go(cx, cy, ax, ay, mx, my); go(bx, by, cx, cy, mx, my); } else { const gx = (ax + bx + cx) / 3, gy = (ay + by + cy) / 3; if (gx > rx0 && gx < rx1 && gy > rz0 && gy < rz1) return; const a = vert(ax, ay), b = vert(bx, by), c = vert(cx, cy); if ((bx - ax) * (cy - ay) - (by - ay) * (cx - ax) > 0) idx.push(a, c, b); else idx.push(a, b, c); } };
    go(0, 0, T, T, T, 0); go(T, T, 0, 0, 0, T); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(new THREE.BufferAttribute(new Uint32Array(idx), 1)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(pos.length).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3)); g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(pos.length / 3 * 2), 2)); g.computeBoundingSphere(); return g;
  }
  /** Coarse ground for the ray tracer, on no layer so nothing else sees it. */
  _rt() {
    const s = 6, x0 = -150, z0 = -780, nx = 51, nz = 151, pos = new Float32Array(nx * nz * 3), idx = []; for (let j = 0, k = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const x = x0 + i * s, z = z0 + j * s; pos[k++] = x; pos[k++] = this._h(x, z) - .05; pos[k++] = z; }
    for (let j = 0; j < nz - 1; j++) for (let i = 0; i < nx - 1; i++) { const cx = x0 + (i + .5) * s, cz = z0 + (j + .5) * s; if (Math.max(Math.abs(cx - B.x), Math.abs(cz - B.z)) < B.half + s * .4) continue; const a = j * nx + i, c = a + nx; idx.push(a, c, c + 1, a, c + 1, a + 1); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); const m = (this.rtMesh = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: new THREE.Color(...ALBEDO.dust_ground) }))); m.name = 'rt:terrain'; m.layers.disableAll(); m.userData.rt = true; m.userData.rtColor = new THREE.Color(.38, .29, .19); m.userData.rtRough = .95; m.matrixAutoUpdate = false; this.group.add(m);
  }

  // ---- materials ------------------------------------------------------------------------------------------------------------------------------------------
  _material(far) {
    const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 0 }); m.name = far ? 'terrain_far' : 'terrain'; const u = far ? { ...this.u, tTN: { value: this.tex.farNormal } } : this.u; const G = this.G;
    let patched = false; try { G.mat?.patch?.(m, { macro: .22, macroScale: .021, detail: 0, puddles: far ? 0 : .42, porosity: .9, dust: 0, snow: far ? 0 : 1, instanceVar: 0 }); patched = !!m.__vj; } catch (e) { console.warn('[terrain] patch failed', e); }
    const prev = m.onBeforeCompile, key = m.customProgramCacheKey?.bind(m); m.onBeforeCompile = (sh, r) => { prev?.call(m, sh, r); Object.assign(sh.uniforms, u); (patched ? injectPatched : injectPlain)(sh, far); }; m.customProgramCacheKey = () => (patched ? key() : 'plain') + (far ? '|terrain-far' : '|terrain'); m.userData.terrain = true; m.shadowSide = THREE.DoubleSide; return m;
  }
  _depth() {
    const u = this.u; return new THREE.ShaderMaterial({ name: 'terrain-depth', colorWrite: false, uniforms: { tHc: u.tHc, tHb: u.tHb, tNodes: u.tNodes, uRow: u.uRow, uLodEye: u.uLodEye }, polygonOffset: true, polygonOffsetFactor: 1.5, polygonOffsetUnits: 3, side: THREE.DoubleSide,
      vertexShader: `precision highp float; precision highp int;\n${VERT_LIB}\nvarying vec2 vWp;\nvoid main() { vec3 w = terrainVertex(position.xz); vWp = w.xz; gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0); if (isOrthographic) gl_Position.z = max(gl_Position.z, -gl_Position.w); }`,
      fragmentShader: `precision highp float; varying vec2 vWp;\nvoid main() { ${HOLE('vWp')} gl_FragColor = vec4(1.0); }` });
  }
  /** Swap the stand-in layers for the real texture sets once they exist. */
  async loadLayers(texture, info) { try { const L = await assembleLayers(texture); if (L) { LAYERS.forEach((n, i) => { const t = info?.(n)?.tile; if (t) this.u.uTile.value[i] = 1 / t; }); for (const k of ['col', 'nrm', 'arm']) { const old = this.layers[k]; this.layers[k] = L[k]; this.u[{ col: 'tLC', nrm: 'tLN', arm: 'tLA' }[k]].value = L[k]; old.dispose(); } this.layerInfo = L.info; } return !!L; } catch (e) { console.warn('[terrain] layer textures:', e.message); return false; } }

  // ---- sun horizon -------------------------------------------------------------------------------------------------------------------------------------------
  /** Height below which a point is in the mountains' shadow, swept along the light. About 4 ms for both maps; only when the light has moved. */
  updateSun(dir) {
    if (!this.ready || !this.hz || this._sunDir.distanceToSquared(dir) < 8e-6) return; this._sunDir.copy(dir); const h = Math.hypot(dir.x, dir.z); if (h < 1e-4) { for (const g of [this.hz.f, this.hz.c]) { g.S.fill(-1e4); g.tex.needsUpdate = true; } return; }
    const dx = dir.x / h, dz = dir.z / h, tan = dir.y / h; for (const g of [this.hz.f, this.hz.c]) this._sweep(g, dx, dz, tan, g === this.hz.c ? this.hz.f : null);
  }
  _sweep(g, dx, dz, tan, outer) {
    const { w, h, S, H, cell } = g, xm = Math.abs(dx) >= Math.abs(dz), step = cell / (xm ? Math.abs(dx) : Math.abs(dz)), drop = step * tan, k = xm ? dz / Math.abs(dx) : dx / Math.abs(dz), A = xm ? w : h, Bn = xm ? h : w, up = (xm ? dx : dz) > 0 ? 1 : -1; // walk away from the light, one line at a time
    const at = (a, b) => (xm ? b * w + a : a * w + b), edge = (a, b) => { if (!outer) return -1e4; const X = g.x0 + (xm ? a : b) * cell, Z = g.z0 + (xm ? b : a) * cell, i = Math.round((X - outer.x0) / outer.cell), j = Math.round((Z - outer.z0) / outer.cell); return outer.S[clamp(j, 0, outer.h - 1) * outer.w + clamp(i, 0, outer.w - 1)]; };
    for (let n = 0; n < A; n++) { const a = up > 0 ? A - 1 - n : n, pa = a + up; for (let b = 0; b < Bn; b++) { const i = at(a, b), pb = b + k; if (pa < 0 || pa >= A || pb < 0 || pb > Bn - 1) { S[i] = edge(a, b); continue; } const b0 = pb | 0, f = pb - b0, b1 = b0 < Bn - 1 ? b0 + 1 : b0, i0 = at(pa, b0), i1 = at(pa, b1), s0 = Math.max(S[i0], H[i0]), s1 = Math.max(S[i1], H[i1]); S[i] = s0 + (s1 - s0) * f - drop; } } g.tex.needsUpdate = true;
  }
  dispose() { for (const k in this.tex) this.tex[k].dispose(); this.mesh?.geometry.dispose(); this.farMesh?.children.forEach((m) => m.geometry.dispose()); }
}

// ================================================================================================ layers
const srgb = (v) => Math.round(255 * Math.pow(clamp(v, 0, 1), 1 / 2.2));
/** 256 px tiling stand-ins with the right colour, bump and roughness for each layer. */
function placeholderLayers() {
  const S = 256, n = LAYERS.length, col = new Uint8Array(S * S * 4 * n), nrm = new Uint8Array(S * S * 4 * n), arm = new Uint8Array(S * S * 4 * n), h = new Float32Array(S * S), hash = (x, y, s) => { let v = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s, 1274126177); v = Math.imul(v ^ (v >>> 13), 1274126177); return ((v ^ (v >>> 16)) >>> 0) / 4294967296; };
  const vn = (x, y, p, s) => { const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g), H = (a, b) => hash(((a % p) + p) % p, ((b % p) + p) % p, s); return (H(i, j) * (1 - u) + H(i + 1, j) * u) * (1 - v) + (H(i, j + 1) * (1 - u) + H(i + 1, j + 1) * u) * v; };
  const cell = (x, y, p, s) => { const i = Math.floor(x), j = Math.floor(y); let a = 9, b = 9; for (let q = -1; q < 2; q++) for (let r = -1; r < 2; r++) { const cx = (((i + r) % p) + p) % p, cy = (((j + q) % p) + p) % p, d = Math.hypot(i + r + hash(cx, cy, s) - x, j + q + hash(cx, cy, s + 7) - y); if (d < a) { b = a; a = d; } else if (d < b) b = d; } return [a, b - a]; };
  for (let l = 0; l < n; l++) { const c = ALBEDO[LAYERS[l]], amp = [1.4, .5, 2.4, 2.6, 3, 1.2, 1.2, .5][l];
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const u = x / S, v = y / S; let f = 0, a = .5; for (let o = 0; o < 5; o++) { const p = (l === 0 || l === 4 ? 6 : 14) << o; f += a * vn(u * p, v * p, p, l * 9 + o); a *= .5; } if (l === 0) { const k = cell(u * 7 + f * .3, v * 7, 7, 3)[1]; f = f * .25 + .75 * Math.min(1, k * 7); } else if (l === 2 || l === 3) { const k = cell(u * 15, v * 15, 15, 5 + l); f = f * .3 + .9 * Math.sqrt(Math.max(0, 1 - k[0] * k[0] * 1.5)) * Math.min(1, k[1] * 5); } h[y * S + x] = f; }
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const i = y * S + x, k = (l * S * S + i) * 4, f = h[i], gx = (h[y * S + ((x + 1) & 255)] - h[y * S + ((x + 255) & 255)]) * amp * 3, gy = (h[((y + 1) & 255) * S + x] - h[((y + 255) & 255) * S + x]) * amp * 3, q = 127 / Math.hypot(gx, gy, 1), t = .55 + .9 * f; col[k] = srgb(c[0] * t); col[k + 1] = srgb(c[1] * t); col[k + 2] = srgb(c[2] * t); col[k + 3] = 255; nrm[k] = 128 - gx * q; nrm[k + 1] = 128 - gy * q; nrm[k + 2] = 128 + q; nrm[k + 3] = 255; arm[k] = 255 * clamp(.45 + f * .8, 0, 1); arm[k + 1] = 255 * (l === 7 ? .6 : .92 - f * .1); arm[k + 3] = 255; } }
  const T = (d, cs) => { const t = new THREE.DataArrayTexture(d, S, S, n); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; if (cs) t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; return t; }; return { col: T(col, true), nrm: T(nrm), arm: T(arm), placeholder: true };
}
/** Eight separate KTX2 textures -> one compressed array per map. `texture(id)` resolves to a CompressedTexture that still has its mip data. */
async function assembleLayers(texture) {
  const out = { info: {} };
  for (const map of ['col', 'nrm', 'arm']) {
    const pick = await Promise.all(LAYERS.map((n) => texture(`${n}_${map}`).catch(() => null))), missing = LAYERS.filter((_, i) => !pick[i]?.mipmaps?.[0]?.data?.length); if (missing.length) { console.info(`[terrain] stand-in ground: no ${missing.join(', ')} (${map})`); return null; }
    const fmt = pick[0].format, size = Math.min(...pick.map((t) => t.mipmaps[0].width)), first = pick.map((t) => t.mipmaps.findIndex((m) => m.width === size)); if (pick.some((t, i) => t.format !== fmt || first[i] < 0)) { console.warn(`[terrain] ${map} layers differ in format or shape`); return null; }
    const levels = Math.min(...pick.map((t, i) => t.mipmaps.length - first[i])), mips = []; for (let l = 0; l < levels; l++) { const src = pick.map((t, i) => t.mipmaps[first[i] + l]), one = src[0].data.byteLength, d = new Uint8Array(one * LAYERS.length); src.forEach((m, i) => d.set(new Uint8Array(m.data.buffer, m.data.byteOffset, m.data.byteLength), i * one)); mips.push({ data: d, width: src[0].width, height: src[0].height }); }
    const t = new THREE.CompressedArrayTexture(mips, size, size, LAYERS.length, fmt, pick[0].type); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = levels > 1 ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter; t.anisotropy = pick[0].anisotropy || 4; t.colorSpace = map === 'col' ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.needsUpdate = true; out[map] = t; out.info[map] = { size, levels, format: fmt, mb: +(mips.reduce((s, m) => s + m.data.byteLength, 0) / 1e6).toFixed(1) }; for (const q of pick) q.dispose();
  } return out;
}

// ================================================================================================ shaders
const f = (v) => v.toFixed(4), HOLE = (p) => `if (max(abs(${p}.x - ${f(B.x)}), abs(${p}.y - ${f(B.z)})) < ${f(B.half)}) discard;`;
const VERT_LIB = /* glsl */`
uniform highp sampler2D tHc, tHb, tNodes; uniform int uRow; uniform vec4 uLodEye;
float hC(ivec2 p) { return texelFetch(tHc, clamp(p, ivec2(0), ivec2(1280, 1536)), 0).r; }
float hB(ivec2 p) { return texelFetch(tHb, clamp(p, ivec2(0), ivec2(${BAND.w - 1}, ${BAND.h - 1})), 0).r; }
float terrainHeight(vec2 w) {
  bool band = w.x >= ${f(BAND.x0)} && w.x <= ${f(-BAND.x0)} && w.y >= ${f(BAND.z0)} && w.y <= ${f(BAND.z0 + (BAND.h - 1) * BAND.cell)};
  vec2 g = band ? (w - vec2(${f(BAND.x0)}, ${f(BAND.z0)})) * 2.0 : w - vec2(-640.0, -1280.0); ivec2 i = ivec2(floor(g + 1e-3)); vec2 q = max(g - vec2(i), 0.0);
  float a = band ? hB(i) : hC(i); if (q.x + q.y < 2e-3) return a;
  float d = band ? hB(i + ivec2(1, 1)) : hC(i + ivec2(1, 1)); if (q.x >= q.y) { float b = band ? hB(i + ivec2(1, 0)) : hC(i + ivec2(1, 0)); return a + q.x * (b - a) + q.y * (d - b); }
  float c = band ? hB(i + ivec2(0, 1)) : hC(i + ivec2(0, 1)); return a + q.y * (c - a) + q.x * (d - c);
}
vec3 terrainVertex(vec2 g) {
  vec4 n = texelFetch(tNodes, ivec2(gl_InstanceID, uRow), 0); vec2 w = n.xy + g * n.z; float h = terrainHeight(w); vec2 b = w - vec2(5.0, -715.0);
  float d = distance(vec3(w.x, h, w.y), uLodEye.xyz) / (1.0 + 2.6 * exp(-dot(b, b) / 52000.0)), r = uLodEye.w * exp2(n.w), m = clamp((d / r - 0.68) / 0.27, 0.0, 1.0);
  vec2 odd = g - 2.0 * floor(g * 0.5); if (m > 0.0 && odd.x + odd.y > 0.5) { w -= odd * n.z * m; h = terrainHeight(w); } return vec3(w.x, h, w.y);
}`;
export const SUN_GLSL = /* glsl */`
uniform highp sampler2D tHzC, tHzF;
float hzTap(highp sampler2D s, vec2 g, ivec2 lim) { ivec2 i = ivec2(floor(g)); vec2 q = g - vec2(i); i = clamp(i, ivec2(0), lim - 2); return mix(mix(texelFetch(s, i, 0).r, texelFetch(s, i + ivec2(1, 0), 0).r, q.x), mix(texelFetch(s, i + ivec2(0, 1), 0).r, texelFetch(s, i + ivec2(1, 1), 0).r, q.x), q.y); }
/** Light left after the mountains, 0..1. */
float terrainSun(vec3 p) {
  vec2 c = (p.xz - vec2(-640.0, -1280.0)) * 0.25; if (c.x > 1.0 && c.y > 1.0 && c.x < 319.0 && c.y < 383.0) return smoothstep(-0.2, 2.6, p.y - hzTap(tHzC, c, ivec2(321, 385)) + 0.9);
  c = clamp((p.xz - vec2(-4096.0, -4608.0)) / 16.0, vec2(0.0), vec2(511.99)); return smoothstep(-6.0, 9.0, p.y - hzTap(tHzF, c, ivec2(513)) + 3.0);
}`;
/** Everything the ground is made of. Fills tAlb, tNrm, tNg, tRgh, tAO, tCav, tHgt. */
const FRAG_LIB = (far) => /* glsl */`
#ifndef VJ_LOD
#define VJ_LOD 1.0 // the renderer's own: mips chosen for the output size, temporal AA gathers what the smaller frame skips
#endif
precision highp sampler2DArray;
uniform sampler2D tTN; uniform sampler2D tTM; uniform sampler2DArray tLC, tLN, tLA; uniform float uTile[8]; uniform float uRegrow;
${SUN_GLSL}
vec3 tAlb, tNrm, tNg; float tLive = 0.0; float tRgh, tAO, tCav, tHgt; vec3 tDx, tDy;
vec3 tN8(vec4 q) { vec2 a = (q.xy * 255.0 - 128.0) / 127.0; return vec3(a.x, sqrt(max(1.0 - dot(a, a), 0.02)), a.y); }
float tIgn(float k) { return fract(52.9829189 * fract(dot(gl_FragCoord.xy + k * 23.7${''} + VJT_FRAME, vec2(0.06711056, 0.00583715)))); }
/** One layer. Repeats are hidden three ways: a coarser copy takes over with distance, tiles are shifted by a noise index, and both choices are dithered so each map costs one fetch. */
void tLayer(int l, vec3 P, vec3 G, float dist, float idx, out vec3 c, out vec3 nt, out vec4 a) {
  float s = uTile[l], k = clamp(log2(max(dist, 1.0) / 24.0) * 0.62, 0.0, 3.4), kf = floor(k), kr = k - kf; if (tIgn(1.0) < smoothstep(0.25, 0.75, kr)) kf += 1.0; s *= pow(0.29, kf);
  float i = floor(idx); if (tIgn(2.0) < smoothstep(0.3, 0.7, idx - i)) i += 1.0; vec2 o = vec2(sin(i * 3.7 + kf), sin(i * 7.1 + kf * 2.0)) * 0.5;
  vec3 w = abs(G); bool side = l == 4 || (l == 3 && w.y < 0.8); vec2 uv, dx, dy; vec3 T, Bt;
  if (side && w.y < 0.82) { bool xa = w.x * w.x > (w.x * w.x + w.z * w.z) * tIgn(3.0); uv = xa ? P.zy : P.xy; dx = xa ? tDx.zy : tDx.xy; dy = xa ? tDy.zy : tDy.xy; T = xa ? vec3(0.0, 0.0, 1.0) : vec3(1.0, 0.0, 0.0); Bt = vec3(0.0, 1.0, 0.0); }
  else { uv = P.xz; dx = tDx.xz; dy = tDy.xz; T = vec3(1.0, 0.0, 0.0); Bt = vec3(0.0, 0.0, 1.0); }
  vec3 q = vec3(uv * s + o, float(l)); dx *= s; dy *= s; c = textureGrad(tLC, q, dx, dy).rgb; vec2 n = textureGrad(tLN, q, dx, dy).xy * 2.0 - 1.0; a = textureGrad(tLA, q, dx, dy); float bump = l == 4 ? (kf < 0.5 ? 1.0 : 1.2) : kf < 0.5 ? 1.0 : kf < 1.5 ? 0.85 : 0.7; nt = (T * n.x + Bt * n.y) * bump;
}
void terrainSurface(vec3 P, vec3 rel, float dist) {
  tDx = dFdx(rel) * VJ_LOD; tDy = dFdy(rel) * VJ_LOD; vec2 m = ${far ? '(P.xz - vec2(-4096.0, -4608.0)) / 8192.0 * (1024.0 / 1025.0) + 0.5 / 1025.0' : '(P.xz - vec2(-640.0, -1280.0) + 0.5) / vec2(1281.0, 1537.0)'};
  vec4 Q = texture2D(tTN, m); ${far ? 'vec4 M = vec4(0.25, 0.55, Q.b, 0.0); float sky = Q.a, wear = 0.0;' : 'vec4 M = texture2D(tTM, m); float sky = Q.b, wear = Q.a;'} vec3 G = normalize(tN8(Q)); tNg = G;
  vec4 n0 = texture2D(tNoise, P.xz * 0.0031), n1 = texture2D(tNoise, P.xz * 0.019 + n0.rg * 0.07), n2 = texture2D(tNoise, P.xz * 0.11); float nA = n1.r, nB = n2.r, mix3 = n0.r * 0.45 + nA * 0.35 + nB * 0.2;
  float flow = M.r, dep = M.g, cav = M.b, riv = M.a, ny = G.y + (nB - 0.5) * 0.13 + (cav - 0.5) * 0.10, y = P.y;
  wear = saturate(wear + (nB - 0.5 + (nA - 0.5) * 0.7) * 3.2 * wear * (1.0 - wear)); float w[8]; for (int i = 0; i < 8; i++) w[i] = 0.0;
  float cliff = smoothstep(0.80, 0.68, ny), slope = smoothstep(0.945, 0.83, ny) * (1.0 - cliff), high = smoothstep(46.0, 105.0, y + (nA - 0.5) * 40.0);
  float bed = smoothstep(0.25, 0.75, riv + (nB - 0.5) * 0.5) * (1.0 - cliff), mud = bed * smoothstep(0.50, 0.58, cav * 0.75 + nA * 0.26 + (1.0 - G.y) * -1.5), gully = smoothstep(0.50, 0.68, flow + (nB - 0.5) * 0.2) * (1.0 - bed) * (1.0 - high * 0.6);
  float open = (1.0 - bed) * (1.0 - cliff) * (1.0 - slope * 0.85), grassy = open * smoothstep(0.38, 0.52, mix3 * 0.72 + flow * 0.30 + dep * 0.14 + (cav - 0.5) * 0.3) * smoothstep(95.0, 50.0, y) * (1.0 - smoothstep(0.35, 0.8, wear));
  float white = smoothstep(${far ? '330.0, 470.0' : '165.0, 262.0'}, y + (nA - 0.5) * 150.0 + (cav - 0.5) * 190.0 - (1.0 - G.y) * 90.0) * smoothstep(0.50, 0.74, G.y + (nB - 0.5) * 0.25);
  w[4] = cliff; w[3] = max(slope * (0.55 + 0.45 * dep), high * (1.0 - cliff) * 0.85) ; w[0] = mud; w[2] = max(bed - mud, gully * 0.8) * (1.0 - 0.42 * wear * wear); w[5] = grassy * (1.0 - gully); w[7] = white * 2.0; w[1] = max(0.06, (1.0 - cliff) * (1.0 - bed) - max(w[3], max(w[5], w[2])) * 0.92) + wear * 0.62 * (1.0 - cliff);
  ${far ? '' : 'float sm = smoothstep(105.0, 48.0, distance(P.xz, vec2(0.0, -560.0))) * (1.0 - cliff); w[3] = max(w[3], sm * (0.55 + 0.75 * nB)); w[1] *= 1.0 - 0.8 * sm; w[5] *= 1.0 - 0.6 * sm; // the wind has left nothing on the summit but broken stone'}
  float gr = uRegrow * (1.0 - cliff) * smoothstep(210.0, 90.0, y) * smoothstep(-0.05, 0.45, uRegrow * 1.6 - 0.75 + mix3 + flow * 0.5 - wear * 0.35); w[6] = gr * 1.5 * (1.0 - mud * 0.8); w[5] *= 1.0 - gr * 0.7; w[1] *= 1.0 - gr * 0.55;
  ivec3 L = ivec3(0); vec3 W = vec3(0.0); for (int i = 0; i < 8; i++) { float v = w[i]; if (v > W.x) { W.yz = W.xy; L.yz = L.xy; W.x = v; L.x = i; } else if (v > W.y) { W.z = W.y; L.z = L.y; W.y = v; L.y = i; } else if (v > W.z) { W.z = v; L.z = i; } }
  float idx = texture2D(tNoise, P.xz * 0.0137 + 0.31).r * 9.0; vec3 c0, c1 = vec3(0.0), c2 = vec3(0.0), t0, t1 = vec3(0.0), t2 = vec3(0.0); vec4 a0, a1 = vec4(0.0), a2 = vec4(0.0);
  tLayer(L.x, P, G, dist, idx, c0, t0, a0); W /= W.x + W.y + W.z; if (W.y > 0.05) tLayer(L.y, P, G, dist, idx, c1, t1, a1); else W.y = 0.0; if (W.z > 0.08) tLayer(L.z, P, G, dist, idx, c2, t2, a2); else W.z = 0.0;
  vec3 hb = W + 0.42 * vec3(a0.r + dot(c0, vec3(0.3)), a1.r + dot(c1, vec3(0.3)), a2.r + dot(c2, vec3(0.3))) * step(1e-4, W); float top = max(hb.x, max(hb.y, hb.z)) - 0.16; hb = max(hb - top, 0.0) * step(1e-4, W); hb /= hb.x + hb.y + hb.z;
  vec3 c = c0 * hb.x + c1 * hb.y + c2 * hb.z, t = t0 * hb.x + t1 * hb.y + t2 * hb.z; vec4 a = a0 * hb.x + a1 * hb.y + a2 * hb.z;
  // rock takes the banding the erosion was cut with; ground drifts between ochre and pale silt; channels hold darker fines
  float rk = 0.0, st = 0.0; if (L.x == 4 || L.x == 3) rk += hb.x; if (L.y == 4 || L.y == 3) rk += hb.y; if (L.z == 4 || L.z == 3) rk += hb.z;
  float band = y + 0.16 * P.x - 0.10 * P.z + (n0.g - 0.5) * 34.0; vec4 sb = texture2D(tNoise, vec2(band * 0.017, n0.b * 0.25)); vec3 rt = mix(vec3(0.70, 0.62, 0.57), vec3(1.22, 1.02, 0.86), smoothstep(0.3, 0.7, sb.r)); rt = mix(rt, vec3(0.62, 0.60, 0.62), smoothstep(0.62, 0.78, texture2D(tNoise, vec2(band * 0.055, n1.b * 0.2)).g) * 0.7);
  c *= mix(vec3(1.0), rt, rk * ${far ? '0.85' : '0.75'}); c *= mix(mix(vec3(0.84, 0.80, 0.76), vec3(1.16, 1.10, 1.02), smoothstep(0.25, 0.75, n0.r * 0.55 + nA * 0.45)), vec3(1.0), rk); c *= mix(1.0, 0.80, smoothstep(0.5, 0.95, flow) * (1.0 - bed)) * mix(1.12, 0.80, smoothstep(0.30, 0.72, cav)); { float dk = 0.0; if (L.x == 1) dk += hb.x; if (L.y == 1) dk += hb.y; if (L.z == 1) dk += hb.z; float l = dot(c, vec3(0.2126, 0.7152, 0.0722)); c = mix(c, l * mix(vec3(1.10, 0.99, 0.80), vec3(1.05, 1.0, 0.91), smoothstep(0.35, 0.7, nA)), dk * 0.45); } c = mix(c, c * vec3(1.06, 1.03, 0.98) + 0.012, wear * 0.55 * (1.0 - gr)); // dust bleaches: ochre to pale silt
  ${far ? '' : 'c = mix(c, dot(c, vec3(0.2126, 0.7152, 0.0722)) * vec3(0.94, 0.95, 1.0), sm * 0.72);'}
  tLive = saturate(gr) * (1.0 - bed); { float l = dot(c, vec3(0.2126, 0.7152, 0.0722)); c = mix(c, (l * 0.75 + 0.045) * mix(vec3(0.66, 1.22, 0.30), vec3(1.02, 1.24, 0.42), smoothstep(0.35, 0.7, nA)), tLive * 0.78); } // young growth between the tufts
  float fadeN = mix(1.0, 0.75, smoothstep(60.0, 500.0, dist)); t -= G * dot(t, G); tNrm = normalize(G + t * fadeN); tAlb = c; tRgh = clamp(mix(a.g, max(a.g, 0.88), tLive), 0.05, 1.0); tAO = a.r * mix(0.35, 1.0, smoothstep(0.15, 0.95, sky)) * mix(1.0, 0.72, smoothstep(0.55, 0.85, cav)); tCav = saturate(cav * 2.0 - 1.0); tHgt = a.r;
}`;
const swap = (s, a, b, what) => { if (!s.includes(a)) { console.warn(`[terrain] shader anchor missing: ${what}`); return s; } return s.replace(a, () => b); };
/** Into the renderer's G-buffer material: replace where position, normal and albedo come from, keep its lighting, weather and outputs. */
function injectPatched(sh, far) {
  if (!far) { sh.vertexShader = sh.vertexShader.replace(/void main\(\) \{/, () => `${VERT_LIB}\nvoid main() {`); sh.vertexShader = swap(sh.vertexShader, '#include <begin_vertex>', 'vec3 transformed = terrainVertex(position.xz);', 'begin_vertex'); }
  let s = sh.fragmentShader; s = s.replace(/void main\(\) \{/, () => `#define VJT_FRAME (5.588238 * mod(uFrame, 64.0))\n${FRAG_LIB(far)}\nvoid main() {`);
  s = swap(s, 'vec3 V = -vRel / dist;', `vec3 V = -vRel / dist; ${far ? '' : HOLE('P.xz')} terrainSurface(P, vRel, dist);`, 'position'); s = swap(s, 'vec3 Ng = normalize(vNw);', 'vec3 Ng = tNg;', 'normal'); s = swap(s, 'vec4 diffuseColor = vec4(diffuse, opacity);', 'vec4 diffuseColor = vec4(tAlb * diffuse, opacity);', 'albedo');
  s = swap(s, 'float rough = roughness, metal = metalness, ao = 1.0;', 'float rough = tRgh, metal = 0.0, ao = tAO;', 'roughness'); s = swap(s, 'vec4 nLo = texture2D(tNoise, nq * uMT.y)', 'N = tNrm; cavity = tCav; height = tHgt; vec4 nLo = texture2D(tNoise, nq * uMT.y)', 'shading normal');
  s = swap(s, 'float wet = uWetness * uMW.x * open;', 'float wet = uWetness * uMW.x * open * (1.0 - 0.72 * tLive);', 'wetness'); // turf drinks the rain, bare ground holds puddles
  s = swap(s, 'sunShadow(P, sn, dither)', far ? 'terrainSun(P)' : 'min(sunShadow(P, sn, dither), terrainSun(P))', 'sun shadow'); sh.fragmentShader = s;
}
/** Without the renderer: three's own standard shader, enough to look at the shape. */
function injectPlain(sh, far) {
  sh.uniforms.tNoise = { value: plainNoise() }; if (!far) { sh.vertexShader = sh.vertexShader.replace(/void main\(\) \{/, () => `${VERT_LIB}\nvarying vec3 vWp;\nvoid main() {`).replace('#include <begin_vertex>', 'vec3 transformed = terrainVertex(position.xz); vWp = transformed;'); } else sh.vertexShader = sh.vertexShader.replace(/void main\(\) \{/, () => 'varying vec3 vWp;\nvoid main() {').replace('#include <begin_vertex>', 'vec3 transformed = position; vWp = transformed;');
  sh.fragmentShader = sh.fragmentShader.replace(/void main\(\) \{/, () => `uniform sampler2D tNoise; varying vec3 vWp;\n#define VJT_FRAME 0.0\n${FRAG_LIB(far)}\nvoid main() { ${far ? '' : HOLE('vWp.xz')} terrainSurface(vWp, vWp - cameraPosition, distance(vWp, cameraPosition));`).replace('#include <map_fragment>', 'diffuseColor.rgb = tAlb;').replace('#include <roughnessmap_fragment>', 'float roughnessFactor = tRgh;').replace('#include <normal_fragment_maps>', 'normal = normalize(mat3(viewMatrix) * tNrm);');
}
let _noise; function plainNoise() { if (_noise) return _noise; const S = 256, d = new Uint8Array(S * S * 4), R = (x, y, s) => { const v = Math.sin(x * 127.1 + y * 311.7 + s * 74.7) * 43758.5453; return v - Math.floor(v); }; for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) for (let c = 0; c < 4; c++) { let f = 0, a = .5; for (let o = 0; o < 5; o++) { const p = 8 << o, u = x / S * p, v = y / S * p, i = u | 0, j = v | 0, s = u - i, t = v - j, q = s * s * (3 - 2 * s), r = t * t * (3 - 2 * t), H = (m, n) => R(m % p, n % p, c * 13 + o); f += a * ((H(i, j) * (1 - q) + H(i + 1, j) * q) * (1 - r) + (H(i, j + 1) * (1 - q) + H(i + 1, j + 1) * q) * r); a *= .5; } d[(y * S + x) * 4 + c] = clamp(((f - .48) * 1.7 + .5) * 255, 0, 255); } _noise = new THREE.DataTexture(d, S, S); _noise.wrapS = _noise.wrapT = THREE.RepeatWrapping; _noise.magFilter = THREE.LinearFilter; _noise.minFilter = THREE.LinearMipmapLinearFilter; _noise.generateMipmaps = true; _noise.needsUpdate = true; return _noise; }
export { VERT_LIB, HOLE as holeGLSL, placeholderLayers };
