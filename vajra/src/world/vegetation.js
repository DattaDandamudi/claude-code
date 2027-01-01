// Grass, shrubs, dead wood and loose rock.
//   Grass      tufts of modelled blades, grown entirely in the vertex shader from the terrain's own height and mask textures. The CPU only lists the 8 m tiles in view.
//              Tufts sit on an R2 sequence, so drawing the first n of a tile is always an even spread: density falls with distance without popping.
//              push(i, pos, radius) bends it out of the way (0 is the player, set automatically; 1..3 are free for enemies or the boss)
//   Scatter    scatter(ch) hands jittered blue-noise placements of the `nature` kit to the instancer: rocks by river, slope and gully masks, shrubs in clumps, dead trees with elbow room.
//              Nothing solid stands on walkable ground.
//   regrow(k)  0 drought .. 1 after the rain: tufts turn green, thicken and rise; hidden green plants grow out of the ground in a random order.
import * as THREE from 'three';
import { corridor, ZONES, CHAPTER_BOUNDS } from './layout.js';
import { frustumPlanes } from './instancer.js';
import { VERT_LIB } from './terrain.js';

const TILE = 8, ROWS = 4, MAXT = 512, FRACT = [1, 0.5, 0.25, 0.11], clamp = (v, a, b) => (v < a ? a : v > b ? b : v), _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _n = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
const hash = (x, y, s) => { let v = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s, 1274126177); v = Math.imul(v ^ (v >>> 13), 1274126177); return ((v ^ (v >>> 16)) >>> 0) / 4294967296; };
const vnoise = (x, y, s) => { const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g); return (hash(i, j, s) * (1 - u) + hash(i + 1, j, s) * u) * (1 - v) + (hash(i, j + 1, s) * (1 - u) + hash(i + 1, j + 1, s) * u) * v; };

export default class Vegetation {
  constructor(G, world) {
    this.G = G; this.world = world; this.group = new THREE.Group(); this.group.name = 'vegetation'; this.rows = []; this.stats = { tufts: 0, tiles: 0, blades: 0, tris: 0 }; this.pushers = Array.from({ length: 4 }, () => new THREE.Vector4(0, -1e4, 0, 1)); this.greens = new Map(); this.k = 0; this.placed = {}; this.planes = new Float32Array(24); this._auto = true;
  }
  async init() {
    const T = this.world.terrain; if (!T.ready) return; const G = this.G, q = G.render?.q || {}; this.tiles = new Float32Array(MAXT * ROWS * 4); this.tTiles = new THREE.DataTexture(this.tiles, MAXT, ROWS, THREE.RGBAFormat, THREE.FloatType); this.tTiles.needsUpdate = true;
    this.u = { tHc: T.u.tHc, tHb: T.u.tHb, tNodes: T.u.tNodes, uRow: T.u.uRow, uLodEye: T.u.uLodEye, tGn: T.u.tTN, tGm: T.u.tTM, tTiles: { value: this.tTiles }, uPush: { value: this.pushers }, uGrass: { value: new THREE.Vector4(50, 320, 0.0012, 0) }, uRegrow: T.uRegrow };
    // blades per tuft, bends per blade
    const shape = [[8, 3], [6, 2], [5, 1], [4, 1]]; for (let r = 0; r < ROWS; r++) this.rows.push(this._row(r, ...shape[r])); G.events?.on?.('render:quality', () => { this._cfg = null; });
  }
  _row(r, blades, seg) {
    const pos = [], idx = []; for (let b = 0; b < blades; b++) { const o = pos.length / 3; for (let i = 0; i < seg; i++) { pos.push(-1, i / seg, b, 1, i / seg, b); } pos.push(0, 1, b); for (let i = 0; i < seg - 1; i++) { const a = o + i * 2; idx.push(a, a + 1, a + 3, a, a + 3, a + 2); } const a = o + (seg - 1) * 2; idx.push(a, a + 1, a + 2); }
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(pos.length), 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(pos.length / 3 * 2), 2)); g.setIndex(idx); g.instanceCount = 0; g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), Infinity);
    const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.72, metalness: 0, side: THREE.DoubleSide }); mat.name = `grass${r}`; const G = this.G, cfg = { value: new THREE.Vector4(r, 1, FRACT[r], blades) }; let ok = false;
    try { G.mat?.patch?.(mat, { surface: 'foliage', translucency: [1.0, 0.95, 0.45], translucencyAmount: 0.75, macro: 0, detail: 0, wet: 0.5, snow: 1, dust: 0, instanceVar: 0.10, sway: { amp: 0.11, freq: 1.7, flutter: 0.010, stiff: 1.6, height: 1 } }); ok = !!mat.__vj; } catch (e) { console.warn('[vegetation] patch', e); }
    if (!ok) return null; const prev = mat.onBeforeCompile, key = mat.customProgramCacheKey.bind(mat), u = { ...this.u, uCfg: cfg }; mat.onBeforeCompile = (sh, ren) => { prev.call(mat, sh, ren); Object.assign(sh.uniforms, u); inject(sh); }; mat.customProgramCacheKey = () => key() + '|grass';
    const m = new THREE.Mesh(g, mat); m.name = `grass${r}`; m.frustumCulled = false; m.castShadow = false; m.receiveShadow = true; m.matrixAutoUpdate = false; m.raycast = () => {}; m.visible = false; this.group.add(m); return { mesh: m, cfg, blades, seg };
  }
  push(i, pos, radius = 0.6) { const v = this.pushers[i & 3]; if (!pos) v.set(0, -1e4, 0, 1); else v.set(pos.x ?? pos[0], pos.y ?? pos[1], pos.z ?? pos[2], radius); }

  /** List the tiles in view, nearest first by density class. */
  update() {
    if (!this.rows.length || !this.rows[0]) return; const G = this.G, T = this.world.terrain, c = G.camera, S = (k, d) => { const v = +G.settings?.get?.(k); return Number.isFinite(v) ? v : d; };
    if (!this._cfg) { const q = G.render?.q || {}; this._cfg = { R: q.grassDistance ?? 60, D: clamp(q.grassDensity ?? .7, 0, 1.5) }; } const { R, D } = this._cfg; for (const r of this.rows) r.mesh.visible = false; if (D <= 0) return; const P = G.player?.pos; if (P) this.push(0, P, 0.75);
    if (this._auto) { c.updateMatrixWorld(); _m.multiplyMatrices(c.projectionMatrix, _m.copy(c.matrixWorld).invert()); } frustumPlanes(_m.elements, this.planes, false); const me = c.matrixWorld.elements, ex = me[12], ey = me[13], ez = me[14], N = [0, 0, 0, 0], full = Math.round(clamp(1000 * D * (1 - 0.5 * clamp((ey - 11) / 4, 0, 1)) + 660 * this.k * Math.min(1, D * 2.2) * (1 - 0.6 * clamp((ey - 12) / 20, 0, 1)) /* thinner turf up on the mountain */, 40, 3000)), i0 = Math.floor((ex - R) / TILE), i1 = Math.floor((ex + R) / TILE), j0 = Math.floor((ez - R) / TILE), j1 = Math.floor((ez + R) / TILE), pl = this.planes, dens = T.lv?.[0];
    if (dens) for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const x = i * TILE, z = j * TILE, dx = Math.max(x - ex, 0, ex - x - TILE), dz = Math.max(z - ez, 0, ez - z - TILE), d2 = dx * dx + dz * dz; if (d2 > R * R || x < -632 || x > 620 || z < -1270 || z > 240) continue; if (this._empty(i, j)) continue; const u = Math.floor((x + 640) / 16), v = Math.floor((z + 1280) / 16), y0 = dens.mm[(v * dens.nx + u) * 2], y1 = dens.mm[(v * dens.nx + u) * 2 + 1] + 1; let out = false; for (let k = 0; k < 20 && !out; k += 4) out = pl[k] * (pl[k] > 0 ? x + TILE : x) + pl[k + 1] * (pl[k + 1] > 0 ? y1 : y0) + pl[k + 2] * (pl[k + 2] > 0 ? z + TILE : z) + pl[k + 3] < 0; if (out) continue;
      const dy = Math.max(y0 - ey, 0, ey - y1), d = Math.sqrt(d2 + dy * dy), f = d < 12 ? 1 : Math.pow(12 / d, 1.15); let r = 0; while (r < ROWS - 1 && f <= FRACT[r + 1]) r++; if (N[r] >= MAXT) continue; const o = (r * MAXT + N[r]++) * 4; this.tiles[o] = x; this.tiles[o + 1] = z; this.tiles[o + 2] = hash(i, j, 5); this.tiles[o + 3] = 0;
    }
    this.u.uGrass.value.set(R, full, 2 / ((G.render?.res?.y || G.canvas?.height || 1080) * Math.abs(c.projectionMatrix.elements[5])), 0); let tufts = 0, tris = 0, blades = 0, tiles = 0;
    for (let r = 0; r < ROWS; r++) { const w = this.rows[r], per = Math.max(1, Math.ceil(full * FRACT[r])); w.cfg.value.y = per; w.mesh.geometry.instanceCount = N[r] * per; w.mesh.visible = N[r] > 0; tufts += N[r] * per; blades += N[r] * per * w.blades; tris += N[r] * per * w.blades * (w.seg * 2 - 1); tiles += N[r]; } this.tTiles.needsUpdate = true; Object.assign(this.stats, { tufts, blades, tris, tiles });
  }
  /** A floor somebody built over the ground: nothing is drawn under it. Whole tiles only, metres. */
  cover(x0, z0, x1, z1) { this._em ||= new Map(); for (let j = Math.ceil(z0 / TILE); (j + 1) * TILE <= z1; j++) for (let i = Math.ceil(x0 / TILE); (i + 1) * TILE <= x1; i++) this._em.set((i + 128) * 1024 + j + 256, true); }
  /** Tiles that can never grow anything (riverbed, paving, rock faces), worked out once per tile. */
  _empty(i, j) {
    const key = (i + 128) * 1024 + j + 256; let e = (this._em ||= new Map()).get(key); if (e !== undefined) return e; const T = this.world.terrain, m = {}; e = true; for (let b = 0; b < 4 && e; b++) for (let a = 0; a < 4; a++) { const x = (i + (a + .5) / 4) * TILE, z = (j + (b + .5) / 4) * TILE; T.mask(x, z, m); if (m.wear < .75 && T.slopeAt(x, z) < 1.1 && T._h(x, z) < 215 && !T.holeAt(x, z)) { e = false; break; } } this._em.set(key, e); return e;
  }

  // ---- kit pieces -----------------------------------------------------------------------------------------------------------------------------------------
  async scatter(ch) {
    const W = this.world, T = W.terrain; if (!T.ready) return; const kit = await W.kits.kit('nature'); if (kit.missing && !this.G.params.has('standins')) return; const has = (n) => kit.missing || kit.pieces.has(n), B = CHAPTER_BOUNDS[ch], z1 = ch === 1 ? 190 : B.z0, z0 = ch === 4 ? -800 : B.z1, m = {}, c = {}, trees = []; let n = 0; const greens = []; this.greens.set(ch, greens);
    const put = (name, x, z, size, sink, tilt, yaw, o = {}) => { if (!has(name)) return null; T.normalAt(x, z, _n); _q.setFromUnitVectors(UP, _n.lerp(UP, 1 - tilt).normalize()); _q.multiply(_q2.setFromAxisAngle(UP, yaw)); _p.set(x, T._h(x, z) - sink * size, z); _s.set(size, size * (o.sy || 1), size); n++; return W.place('nature/' + name, { matrix: _m.compose(_p, _q, _s), chapter: ch, tint: o.tint, collide: o.collide ?? true, rt: o.rt, castShadow: o.castShadow }); };
    // one candidate per 5 m cell
    const C = 5; for (let j = Math.floor(z0 / C); j < z1 / C; j++) for (let i = -48; i < 48; i++) {
      const r = (s) => hash(i, j, s), x = (i + .1 + .8 * r(1)) * C, z = (j + .1 + .8 * r(2)) * C; if (z >= z1 || z < z0 || T.holeAt(x, z)) continue; corridor(x, z, c); T.mask(x, z, m); const s = T.slopeAt(x, z), y = T._h(x, z), off = c.dist, yaw = r(3) * 6.283, p = r(4), open = off > 1.2, cl = vnoise(x * .045, z * .045, 3), far = Math.abs(x) > 150 ? .45 : 1, warm = .9 + r(9) * .2, high = ch === 4 && y > 40, tint = high ? [warm * .62, warm * (.62 + r(10) * .03), warm * (.64 + r(11) * .06)] : [warm, warm * (.97 + r(10) * .05), warm * (.92 + r(11) * .1)]; if (off < 0 && m.wear > .18) continue; // high: the summit's stones are the grey of its cliffs
      if (m.river > .45) { if (p < .16 * far) put(r(5) < .5 ? 'rocks_small_a' : 'rocks_small_b', x, z, .7 + r(6) * .9, .08, .8, yaw, { tint, collide: false }); else if (open && p < .24 * far) put('boulder_b', x, z, .35 + r(6) ** 2 * 1.1, .3, .5, yaw, { tint }); else if (open && p < .265 * far) put('boulder_a', x, z, .5 + r(6) * .8, .3, .4, yaw, { tint }); else if (open && p < .28) put('dead_branch_a', x, z, .8 + r(6) * .7, .02, .9, yaw, { collide: false }); continue; }
      if (s > 1.25 || !open && off > -1) continue;
      if (s > .42 || y > 75) { if (p < .13 * far && s < (high ? .52 : .78)) put(['boulder_a', 'boulder_b', 'boulder_c'][(r(5) * 3) | 0], x, z, (.4 + r(6) ** 2 * 1.5) * (y > 75 ? 1.2 : 1), .32, .45, yaw, { tint }); else if (p < .24 * far) put(r(5) < .5 ? 'rocks_small_a' : 'rocks_small_b', x, z, .9 + r(6) * 1.3, .08, .9, yaw, { tint, collide: false }); else if (p < .29 * far && s > .5 && s < 1) put('scree_a', x, z, .9 + r(6) * .9, .12, 1, yaw, { tint, collide: false }); else if (y < 90 && p < .29 + .08 * cl) put('shrub_dry_a', x, z, .6 + r(6) * .5, .03, .3, yaw, { collide: false }); continue; }
      if (!open) { if (p < .05) put('rocks_small_b', x, z, .4 + r(6) * .5, .08, .8, yaw, { tint, collide: false }); continue; }
      const tr = p < .016 + .02 * m.flow && y < 45 && off > 3 && !trees.some((t) => (t[0] - x) ** 2 + (t[1] - z) ** 2 < 260); if (tr) { trees.push([x, z]); put(r(5) < .55 ? 'dead_tree_a' : 'dead_tree_b', x, z, .75 + r(6) * .65, .06, .08, yaw); if (r(7) < .6) put('dead_branch_a', x + 2.2 * Math.cos(yaw), z + 2.2 * Math.sin(yaw), .8 + r(8) * .5, .02, .9, yaw * 2, { collide: false }); continue; }
      const sh = .10 + .42 * Math.max(0, cl - .42) * 2; if (p < sh * far) { const k = 1 + ((r(5) * 3) | 0); for (let q = 0; q < k; q++) { const a = yaw + q * 2.2, d = q * (.7 + r(20 + q)); put(r(30 + q) < .55 ? 'shrub_dry_a' : 'shrub_dry_b', x + Math.cos(a) * d, z + Math.sin(a) * d, .55 + r(40 + q) * .8, .03, .35, a, { collide: false }); } }
      else if (p < sh + .07 * far) put(r(5) < .5 ? 'rocks_small_a' : 'rocks_small_b', x, z, .6 + r(6) * .9, .08, .9, yaw, { tint, collide: false }); else if (p < sh + .09 * far) put('boulder_b', x, z, .3 + r(6) * .8, .3, .5, yaw, { tint }); else if (p < sh + .096) put('stump_a', x, z, .7 + r(6) * .6, .05, .3, yaw);
    }
    // what comes up after the rain: denser and close to the route, invisible until then
    const g = [['grass_green_a', .46, 1.1], ['fern_a', .20, .9], ['flower_a', .24, 1.0], ['sapling_a', .10, .8]], F = 3.2; for (let j = Math.floor(z0 / F); j < z1 / F; j++) for (let i = -30; i < 30; i++) {
      const r = (s) => hash(i + 911, j + 77, s), x = (i + r(1)) * F, z = (j + r(2)) * F; if (z >= z1 || z < z0 || T.holeAt(x, z)) continue; corridor(x, z, c); if (c.dist > 26 || r(3) > (c.dist < 0 ? .22 : .30)) continue; T.mask(x, z, m); if (m.wear > .45 || T.slopeAt(x, z) > .8 || m.river > .7) continue; let p = r(4), k = 0; while (k < 3 && p > g[k][1]) p -= g[k++][1]; if (g[k][0] === 'sapling_a' && c.dist < 1) k = 0;
      const size = g[k][2] * (.7 + r(5) * .7), h = put(g[k][0], x, z, size, .01, .3, r(6) * 6.283, { collide: false, rt: false, castShadow: k === 3 }); if (h) { h.setVisible(false); greens.push({ h, m: h.matrix.clone(), at: .15 + .6 * r(7), k: 0 }); }
    }
    this.placed[ch] = n; if (this.k > 0) this._grow(ch, greens);
  }
  regrow(k) { this.k = k; for (const [ch, list] of this.greens) this._grow(ch, list); }
  _grow(ch, list) {
    for (const g of list) { const k = clamp((this.k - g.at) / .25, 0, 1); if (Math.abs(k - g.k) < .004 && !(k === 1 && g.k < 1) && !(k === 0 && g.k > 0)) continue; g.k = k; g.h.setVisible(k > 0); const s = k * k * (3 - 2 * k) * (1 + .12 * Math.sin(k * Math.PI)), e = g.m.elements; _m.copy(g.m); for (let i = 0; i < 11; i++) if (i % 4 < 3) _m.elements[i] = e[i] * Math.max(.02, s); g.h.setMatrix(_m); }
  }
  dropChapter(ch) { this.greens.delete(ch); delete this.placed[ch]; }
  debugState() { return { ...this.stats, placed: this.placed }; }
}

/** Grass goes into the G-buffer foliage material: vertices are generated, everything after that (sway, light, velocity, weather) is the renderer's. */
function inject(sh) {
  const rep = (s, a, b, w) => { if (!s.includes(a)) { console.warn(`[vegetation] shader anchor missing: ${w}`); return s; } return s.replace(a, () => b); };
  let v = sh.vertexShader.replace(/void main\(\) \{/, () => /* glsl */`${VERT_LIB}
uniform sampler2D tGn, tGm, tNoise; uniform highp sampler2D tTiles; uniform vec4 uCfg, uGrass, uPush[4]; uniform float uRegrow; varying vec4 vGrass; varying vec3 vGrassG;
float gh(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
vec3 gPos, gRoot, gNor; float gRnd;
void grassVertex() {
  int per = int(uCfg.y), t = gl_InstanceID / per, j = gl_InstanceID - t * per; vec4 tile = texelFetch(tTiles, ivec2(t, int(uCfg.x)), 0); vec2 sq = fract(tile.z * vec2(1.0, 7.31) + 0.5 + float(j) * vec2(0.7548776662, 0.5698402910));
  vec2 p = tile.xy + sq * ${TILE.toFixed(1)}; { float js = ${TILE.toFixed(1)} / sqrt(float(j) + 9.0); p += (vec2(gh(p * 3.1 + 5.0), gh(p.yx * 4.7 + 9.0)) - 0.5) * js * 1.5; } float h1 = gh(p * 13.7), h2 = gh(p * 7.1 + 3.3); gRnd = h1; float y = terrainHeight(p); gRoot = vec3(p.x, y, p.y); float d = distance(gRoot, uCamPos);
  // the same rules that lay the grass texture on the ground, terrain.js
  vec2 m = (p - vec2(-640.0, -1280.0) + 0.5) / vec2(1281.0, 1537.0); vec4 Q = textureLod(tGn, m, 0.0), M = textureLod(tGm, m, 0.0); vec2 nn = (Q.xy * 255.0 - 128.0) / 127.0; float Gy = sqrt(max(1.0 - dot(nn, nn), 0.02)), wear = Q.a;
  vec4 n0 = textureLod(tNoise, p * 0.0031, 0.0), n1 = textureLod(tNoise, p * 0.019 + n0.rg * 0.07, 0.0), n2 = textureLod(tNoise, p * 0.11, 0.0); float mix3 = n0.r * 0.45 + n1.r * 0.35 + n2.r * 0.2, ny = Gy + (n2.r - 0.5) * 0.13 + (M.b - 0.5) * 0.10;
  float cliff = smoothstep(0.80, 0.68, ny), slope = smoothstep(0.945, 0.83, ny) * (1.0 - cliff), bed = smoothstep(0.25, 0.75, M.a + (n2.r - 0.5) * 0.5) * (1.0 - cliff);
  float dry = (1.0 - bed) * (1.0 - cliff) * (1.0 - slope * 0.85) * smoothstep(0.38, 0.55, mix3 * 0.72 + M.r * 0.30 + M.g * 0.14 + (M.b - 0.5) * 0.3) * smoothstep(95.0, 50.0, y) * (1.0 - smoothstep(0.30, 0.7, wear));
  float gr = uRegrow * (1.0 - cliff) * smoothstep(210.0, 90.0, y) * smoothstep(-0.05, 0.45, uRegrow * 1.6 - 0.75 + mix3 + M.r * 0.5 - wear * 0.35) * (1.0 - bed * 0.85) * (1.0 - smoothstep(0.6, 0.95, wear)); float grow = max(dry * 0.85, gr);
  if (max(abs(p.x - ${ZONES.baori.x.toFixed(1)}), abs(p.y - (${ZONES.baori.z.toFixed(1)}))) < ${(ZONES.baori.half + 1).toFixed(1)}) grow = 0.0;
  float u = (float(j) + 0.5) / uGrass.y, dens = min(1.0, pow(12.0 / max(d, 12.0), 1.15)) * smoothstep(uGrass.x, uGrass.x * 0.78, d), k = smoothstep(0.0, 0.16, (dens - u) / max(dens, 1e-3)) * smoothstep(0.0, 0.22, grow - h2 * 0.92);
  float b = position.z, s = position.y; gPos = gRoot; gNor = vec3(0.0, 1.0, 0.0); vGrass = vec4(s, 0.0, h1, 1.0); vGrassG = vec3(nn.x, Gy, nn.y); if (k <= 0.0) return;
  float g1 = gh(vec2(h1 * 91.0 + b * 3.17, h2 * 57.0 - b)), g2 = gh(vec2(h2 * 73.0 - b * 1.9, h1 * 31.0 + b * 5.0)), a = (b + g1 * 0.8) / uCfg.w * 6.2832 + h1 * 6.28, live = uRegrow > 0.0 ? smoothstep(0.0, 0.35, gr - dry * 0.25 * (1.0 - uRegrow)) : 0.0;
  float H = mix(mix(0.12, 0.44, g2 * g2) * mix(0.75, 1.25, n1.g), mix(0.24, 0.62, g2), live) * k, bend = mix(mix(0.35, 0.95, g1), mix(0.20, 0.60, g1), live); vec3 dir = vec3(cos(a), 0.0, sin(a)), sd = vec3(-dir.z, 0.0, dir.x);
  vec3 r = gRoot + dir * (0.008 + mix(0.075, 0.15, live) * g2 * g2) - vec3(0.0, 0.015, 0.0); float wd = mix(0.0016, 0.0028, g1) * mix(1.0, 1.75, live) / sqrt(max(dens, 0.05)); wd = max(wd, d * uGrass.z * 0.45) * (1.0 - s * s * 0.92) * smoothstep(0.0, 0.3, k);
  vec3 q = vec3(0.0, H * s * (1.0 - 0.32 * bend * s), 0.0) + dir * H * bend * s * s * 0.85, tan = normalize(vec3(0.0, 1.0 - 0.64 * bend * s, 0.0) + dir * 1.7 * bend * s);
  vec3 off = vec3(0.0); for (int i = 0; i < 4; i++) { vec3 e = r - uPush[i].xyz; float l = length(e.xz), w = smoothstep(uPush[i].w, uPush[i].w * 0.25, l) * step(abs(e.y), 1.5); off.xz += e.xz / max(l, 0.05) * w * H * 0.9 * s; off.y -= w * H * 0.65 * s; }
  gPos = r + q + off + sd * position.x * wd; gNor = normalize(cross(sd, tan) + sd * position.x * 0.45); float fa = smoothstep(8.0, 36.0, d); // far off a tuft is a pixel or two: single dark roots and blades turned from the light would be specks, so it takes the light of the ground it covers and the colour of its upper half
  gNor = normalize(mix(gNor, vec3(nn.x, Gy, nn.y), mix(0.35, 0.9, fa))); vGrass = vec4(mix(s, 0.55 + 0.25 * s, fa), live, g1, mix(mix(0.32, 1.0, smoothstep(0.0, 0.75, s)), 0.92, fa));
}
void main() { grassVertex();`);
  v = rep(v, '#include <beginnormal_vertex>', 'vec3 objectNormal = gNor;', 'normal'); v = rep(v, '#include <begin_vertex>', 'vec3 transformed = gPos;', 'position'); v = rep(v, 'vec4 root = vec4(0.0, 0.0, 0.0, 1.0);', 'vec4 root = vec4(gRoot, 1.0);', 'root'); v = rep(v, 'vData = vec4(1.0, 0.0, 0.0, 0.5);', 'vData = vec4(1.0, 0.0, 0.0, gRnd);', 'variation'); sh.vertexShader = v;
  let f = sh.fragmentShader.replace(/void main\(\) \{/, () => 'varying vec4 vGrass; varying vec3 vGrassG;\nvoid main() {');
  f = rep(f, 'vec4 diffuseColor = vec4(diffuse, opacity);', `vec3 gDry = mix(vec3(0.17, 0.12, 0.065), mix(vec3(0.44, 0.35, 0.20), vec3(0.56, 0.48, 0.32), vGrass.z), smoothstep(0.0, 0.7, vGrass.x)), gLive = mix(vec3(0.035, 0.060, 0.014), mix(vec3(0.085, 0.175, 0.030), vec3(0.17, 0.25, 0.055), vGrass.z), smoothstep(0.0, 0.8, vGrass.x)); vec4 diffuseColor = vec4(diffuse * mix(gDry, gLive, vGrass.y), 1.0);`, 'colour');
  f = rep(f, 'float rough = roughness, metal = metalness, ao = 1.0;', 'float rough = roughness, metal = 0.0, ao = vGrass.w;', 'ao'); sh.fragmentShader = f;
}
