// ?testscene=1: something to render before the world exists. Dusk plaza: columns, material spheres (roughness x metalness), an instanced field, a skinned moving figure,
// kit-style vertex data, cut-out foliage in the wind, skin/cloth/foliage swatches, a wet floor half, emissive lamps, point lights and a hero spot.
// Moods for quick checks: ?mood=dusk|noon|blue|night|storm
import * as THREE from 'three';
import { patch } from '../materials/patch.js';
import { dirFrom, kelvin } from '../env.js';

export const MOODS = {
  dusk: { sunDir: dirFrom(262, 9), sunColor: kelvin(3300), sunIntensity: 7, moonIntensity: 0, starIntensity: 0, haze: 0.5, fogDensity: 0.004, fogColor: [0.95, 0.72, 0.5], wetness: 0, rainRipple: 0, dust: 0.25 },
  noon: { sunDir: dirFrom(200, 62), sunColor: [1, 0.95, 0.87], sunIntensity: 14, moonIntensity: 0, starIntensity: 0, haze: 0.2, fogDensity: 0.0015, wetness: 0 },
  blue: { sunDir: dirFrom(270, -5), sunColor: [1, 0.5, 0.25], sunIntensity: 0, moonDir: dirFrom(140, 25), moonColor: [0.62, 0.76, 1], moonIntensity: 0.12, starIntensity: 0.02, haze: 0.4, fogDensity: 0.006 },
  night: { sunDir: dirFrom(270, -25), sunIntensity: 0, moonDir: dirFrom(150, 48), moonColor: [0.62, 0.78, 1], moonIntensity: 0.25, starIntensity: 0.03, haze: 0.3, fogDensity: 0.003 },
  storm: { sunDir: dirFrom(90, 4), sunColor: [1, 0.55, 0.4], sunIntensity: 1.5, haze: 0.8, fogDensity: 0.012, wetness: 1, rainRipple: 0.9, wind: [6, 0, -2], gust: 1, dust: 0 },
};
const canvasTex = (w, h, draw, srgb = true) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; };

/** Slab pattern as colour, normal and ARM textures from one height function. */
function slabTextures(rng, N = 512) {
  const H = new Float32Array(N * N), tone = new Float32Array(N * N), R = 4, C = 3; const cell = (i, j) => { const s = Math.sin(((i % C + C) % C) * 127.1 + ((j % R + R) % R) * 311.7) * 43758.5453; return s - Math.floor(s); };
  const g = new Float32Array(65 * 65); for (let i = 0; i < g.length; i++) g[i] = rng(); const vn = (x, y, p) => { const xi = Math.floor(x), yi = Math.floor(y), a = x - xi, b = y - yi, k = (u, v) => g[((v % p + p) % p) * 65 + ((u % p + p) % p)], sx = a * a * (3 - 2 * a), sy = b * b * (3 - 2 * b); return (k(xi, yi) * (1 - sx) + k(xi + 1, yi) * sx) * (1 - sy) + (k(xi, yi + 1) * (1 - sx) + k(xi + 1, yi + 1) * sx) * sy; };
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const v = y / N * R, j = Math.floor(v), u = x / N * C + (j & 1) * 0.5, i = Math.floor(u), fu = u - i, fv = v - j, w = (vn(x / 16, y / 16, 32) - 0.5) * 0.03, e = Math.min((Math.min(fu, 1 - fu) + w) * N / C, (Math.min(fv, 1 - fv) + w) * N / R);
    const f = vn(x / 8, y / 8, 64) * 0.5 + vn(x / 32, y / 32, 16) * 0.5, k = Math.min(1, Math.max(0, (e - 1) / 5)); H[y * N + x] = k * (0.85 + 0.15 * cell(i, j)) + (f - 0.5) * 0.18 * k; tone[y * N + x] = (0.8 + 0.25 * cell(i + 5, j + 9)) * (0.86 + 0.28 * f) * (0.45 + 0.55 * k);
  }
  const put = (fn, srgb) => canvasTex(N, N, (c) => { const d = c.createImageData(N, N); for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const o = (y * N + x) * 4; fn(d.data, o, x, y); d.data[o + 3] = 255; } c.putImageData(d, 0, 0); }, srgb), h = (x, y) => H[((y + N) % N) * N + ((x + N) % N)];
  return { col: put((d, o, x, y) => { const t = tone[y * N + x]; d[o] = 196 * t; d[o + 1] = 160 * t; d[o + 2] = 122 * t; }, true),
    nrm: put((d, o, x, y) => { let nx = (h(x - 1, y) - h(x + 1, y)) * 2.2, ny = (h(x, y + 1) - h(x, y - 1)) * 2.2; const l = Math.hypot(nx, ny, 1); d[o] = (nx / l * 0.5 + 0.5) * 255; d[o + 1] = (ny / l * 0.5 + 0.5) * 255; d[o + 2] = (1 / l * 0.5 + 0.5) * 255; }, false),
    arm: put((d, o, x, y) => { const k = h(x, y); d[o] = 110 + 145 * Math.min(1, Math.max(0, k)); d[o + 1] = 215 - 60 * k; d[o + 2] = 0; }, false) };
}
/** Fluted column with kit data: r AO, g edge, b cavity. */
function columnGeometry() {
  const rad = 48, rings = 40, H = 4.5, pos = [], uv = [], col = [], idx = [];
  const prof = (t) => { const y = t * H; if (y < 0.55) return y < 0.35 ? 0.52 : 0.52 - (y - 0.35) * 0.5; if (y > 3.95) return 0.40 + Math.min(1, (y - 3.95) / 0.3) * 0.17; return 0.40 - 0.02 * Math.sin((y - 0.55) / 3.4 * Math.PI); };
  for (let j = 0; j <= rings; j++) for (let i = 0; i <= rad; i++) { const t = j / rings, a = i / rad * Math.PI * 2, y = t * H, shaft = y > 0.6 && y < 3.9, fl = shaft ? 0.5 + 0.5 * Math.cos(a * 12) : 1, r = prof(t) - (shaft ? (1 - fl) * 0.035 : 0);
    pos.push(Math.cos(a) * r, y, Math.sin(a) * r); uv.push(i / rad * 2.6, y); col.push(Math.min(1, 0.45 + 0.55 * fl) * Math.min(1, 0.4 + y * 1.6), shaft ? Math.pow(fl, 3) * 0.8 : (Math.abs(y - 0.35) < 0.07 || Math.abs(y - 4.25) < 0.1 ? 1 : 0.15), shaft ? (1 - fl) : Math.max(0, 0.6 - y)); }
  for (let j = 0; j < rings; j++) for (let i = 0; i < rad; i++) { const a = j * (rad + 1) + i, b = a + rad + 1; idx.push(a, b, a + 1, b, b + 1, a + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
function skinnedFigure() {
  const g = new THREE.CapsuleGeometry(0.28, 1.5, 10, 28, 24); g.translate(0, 1.05, 0); const P = g.attributes.position, si = [], sw = [], nB = 6, step = 0.38;
  for (let i = 0; i < P.count; i++) { const y = P.getY(i), b = Math.min(nB - 1.001, Math.max(0, y / step)), k = Math.floor(b), f = b - k; si.push(k, Math.min(nB - 1, k + 1), 0, 0); sw.push(1 - f, f, 0, 0); }
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4)); g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4)); const bones = []; for (let i = 0; i < nB; i++) { const b = new THREE.Bone(); b.position.y = i ? step : 0; if (i) bones[i - 1].add(b); bones.push(b); }
  const m = new THREE.SkinnedMesh(g, patch(new THREE.MeshStandardMaterial({ color: 0x8a5230, roughness: 0.42 }), { skin: true })); m.add(bones[0]); m.bind(new THREE.Skeleton(bones)); m.castShadow = true; m.frustumCulled = false; m.name = 'skinned'; return { m, bones };
}
export default function testscene(G) {
  const S = new THREE.Group(); S.name = 'testscene'; G.scene.add(S); const rng = G.rng.fork(7), T = slabTextures(rng), add = (geo, mat, x, y, z, o = {}) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; m.userData.rt = true; Object.assign(m, o); S.add(m); return m; };
  const std = (p, o) => patch(new THREE.MeshStandardMaterial(p), o), stone = (c = 0xffffff, o = {}) => std({ color: c, map: T.col, normalMap: T.nrm, roughnessMap: T.arm, metalnessMap: T.arm, aoMap: T.arm, roughness: 1, metalness: 1 }, o);
  const ground = new THREE.PlaneGeometry(90, 90, 1, 1); ground.rotateX(-Math.PI / 2); { const u = ground.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, u.getX(i) * 30, u.getY(i) * 30); }
  add(ground, stone(0xffffff, { puddles: 1, antiTile: false }), 0, 0, -10, { castShadow: false, name: 'ground' }).userData.rtColor = [0.4, 0.32, 0.24];
  const hills = new THREE.PlaneGeometry(1400, 1400, 90, 90); hills.rotateX(-Math.PI / 2); { const p = hills.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), d = Math.max(0, Math.hypot(x, z) - 70); p.setY(i, d < 1 ? -0.4 : (Math.sin(x * 0.017) * Math.cos(z * 0.021) + 1.1) * Math.min(d * 0.12, 26) + Math.sin(x * 0.061 + z * 0.043) * Math.min(d * 0.02, 3)); } hills.computeVertexNormals(); }
  add(hills, stone(0xd8c2a8, { triplanar: 0.12, macro: 0.6 }), 0, 0, 0, { castShadow: true, name: 'hills' });
  // columns, instanced, kit data
  const cg = columnGeometry(), cm = stone(0xffffff, { kit: true }), cols = new THREE.InstancedMesh(cg, cm, 12), M = new THREE.Matrix4(); for (let i = 0; i < 12; i++) { M.makeRotationY(rng() * 6).setPosition((i % 2 ? 1 : -1) * 4.4, 0, 3 - Math.floor(i / 2) * 4.2); cols.setMatrixAt(i, M); } cols.castShadow = cols.receiveShadow = true; cols.name = 'columns'; cols.userData.rt = true; S.add(cols);
  const beam = new THREE.BoxGeometry(1.1, 0.7, 26); { const u = beam.attributes.uv, p = beam.attributes.position, n = beam.attributes.normal; for (let i = 0; i < u.count; i++) u.setXY(i, (Math.abs(n.getX(i)) > 0.5 ? p.getZ(i) : p.getX(i)) * 0.7, (Math.abs(n.getY(i)) > 0.5 ? p.getZ(i) : p.getY(i)) * 0.7); } add(beam, stone(0xffffff), -4.4, 4.85, -8); add(beam, stone(0xffffff), 4.4, 4.85, -8);
  // roughness x metalness
  const sg = new THREE.SphereGeometry(0.34, 48, 32); for (let m = 0; m < 2; m++) for (let r = 0; r < 6; r++) add(sg, std({ color: m ? 0xffc673 : 0xb5522f, roughness: 0.04 + r * 0.18, metalness: m }, { macro: 0, detail: 0 }), -2.1 + r * 0.84, 0.36 + m * 0.78, -2.2, { name: `ball_${m}_${r}` });
  add(sg, std({ color: 0x9fd8c8, roughness: 0.06, transparent: true, opacity: 0.35 }, { macro: 0, detail: 0 }), 2.9, 1.5, 0.2, { castShadow: false, name: 'glass' });
  // swatches: skin, cloth, wet stone, emissive
  add(sg, std({ color: 0x7d4a2b, roughness: 0.42 }, { skin: true }), -2.9, 1.5, 0.2); add(sg, std({ color: 0xc46a12, roughness: 0.85 }, { cloth: true, sheen: [0.55, 0.28, 0.08], translucencyAmount: 0.25 }), -2.9, 0.45, 0.2); add(sg, stone(0xffffff, { porosity: 1 }), 2.9, 0.45, 0.2);
  const lamp = std({ color: 0x201008, emissive: 0xff7a22, emissiveIntensity: 9, roughness: 0.6 }); for (const [x, z] of [[-4.4, -1.2], [4.4, -5.4], [-4.4, -9.6], [4.4, -13.8]]) { add(new THREE.SphereGeometry(0.09, 16, 12), lamp, x * 0.86, 1.35, z, { castShadow: false }); const l = new THREE.PointLight(new THREE.Color(...kelvin(1900)), 7, 9, 2); l.position.set(x * 0.8, 1.42, z); S.add(l); }
  const spot = new THREE.SpotLight(new THREE.Color(0.55, 0.75, 1), 120, 22, 0.5, 0.5, 2); spot.position.set(3, 7, -13); spot.target.position.set(0, 0.6, -10); spot.castShadow = true; S.add(spot, spot.target);
  // cut-out foliage in the wind
  const leaf = canvasTex(128, 256, (c, w, h) => { c.clearRect(0, 0, w, h); for (let i = 0; i < 9; i++) { const x = w * (0.18 + 0.64 * ((i * 0.37) % 1)), b = (i - 4) * 9; c.strokeStyle = `hsl(${46 + i * 5},${30 + i * 2}%,${20 + i * 3}%)`; c.lineWidth = 9; c.beginPath(); c.moveTo(w / 2 + b * 0.35, h); c.quadraticCurveTo(x, h * 0.5, x + b, 8 + i * 9); c.stroke(); } });
  const fg = new THREE.PlaneGeometry(0.5, 0.9, 1, 4); fg.translate(0, 0.45, 0); const fm = std({ map: leaf, alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.7 }, { foliage: true, sway: { amp: 0.16, height: 0.9, flutter: 0.015 } }), NF = 1400, field = new THREE.InstancedMesh(fg, fm, NF), Q = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0), V = new THREE.Vector3(), K = new THREE.Vector3();
  for (let i = 0; i < NF; i++) { const a = rng() * 6.283, r = 7.2 + Math.sqrt(rng()) * 13; V.set(Math.cos(a) * r, 0, -8 + Math.sin(a) * r); Q.setFromAxisAngle(UP, rng() * 6.283); K.setScalar(0.6 + rng() * 0.7); M.compose(V, Q, K); field.setMatrixAt(i, M); } field.castShadow = true; field.name = 'field'; S.add(field);
  // rubble: BatchedMesh, three rock shapes
  { const rocks = [0, 1, 2].map((k) => { const g = new THREE.IcosahedronGeometry(0.16, 3), p = g.attributes.position; for (let i = 0; i < p.count; i++) { V.fromBufferAttribute(p, i); const n = 1 + 0.22 * Math.sin(V.x * 19 + k * 2) * Math.cos(V.z * 23 + k) + 0.14 * Math.sin(V.y * 31 + V.x * 17); p.setXYZ(i, V.x * n * 1.2, V.y * n * 0.75, V.z * n); } g.computeVertexNormals(); return g; });
    const B = new THREE.BatchedMesh(60, rocks.reduce((a, g) => a + g.attributes.position.count, 0), 0, stone(0xe0d0c0, { triplanar: 1.6 })), ids = rocks.map((g) => B.addGeometry(g)); for (let i = 0; i < 60; i++) { const id = B.addInstance(ids[i % 3]), side = i % 2 ? 1 : -1; V.set(side * (3.3 + rng() * 2.4), 0.05, 4 - rng() * 22); Q.setFromAxisAngle(UP, rng() * 6.283); K.setScalar(0.4 + rng() * 1.3); B.setMatrixAt(id, M.compose(V, Q, K)); } B.castShadow = B.receiveShadow = true; B.name = 'rubble'; S.add(B); }
  { const n = 60, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) { a[i * 3] = (rng() - 0.5) * 7; a[i * 3 + 1] = rng() * 3; a[i * 3 + 2] = 3 - rng() * 12; } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(a, 3)); S.add(new THREE.Points(g, new THREE.PointsMaterial({ color: new THREE.Color(3, 1.4, 0.4), size: 0.03, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }))); }
  // movers
  const fig = skinnedFigure(); fig.m.position.set(0, 0, -5); S.add(fig.m); const box = add(new THREE.BoxGeometry(0.6, 0.6, 0.6), stone(0xffffff), 1.8, 1.6, -4.4, { name: 'mover' });
  // something transparent on layer 0, which the pipeline must move to layer 1
  const glow = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 1.2), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 0.5, 0.12), transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false })); glow.position.set(-1.6, 1.5, -6.5); S.add(glow);
  G.render.env.set(MOODS[G.params.get('mood')] || MOODS.dusk, 0); if (!G.camOverride) { G.camera.position.set(1.4, 1.75, 5.6); G.camera.lookAt(-0.2, 1.35, -4); }
  let t = 0; const tick = (h) => { t += h; fig.bones.forEach((b, i) => { b.rotation.z = Math.sin(t * 2.4 + i * 0.7) * 0.16; b.rotation.x = Math.cos(t * 1.9 + i * 0.5) * 0.08; }); fig.m.position.x = Math.sin(t * 0.9) * 1.6; box.rotation.set(t * 1.1, t * 0.8, 0); box.position.y = 1.6 + Math.sin(t * 2) * 0.4; glow.rotation.z = t; }; tick(0);
  return { tick, group: S, fig, box, ready: Promise.resolve() };
}
