// Physically based character materials: decides from the material or mesh name what a surface is and gives it the matching G.mat.patch mode, then lets the world mark her:
// dust from ground and air, water from rain and pools, sweat with exertion.
//   const m = new CharacterMaterials(G, root, {skin?, hair?, ...overrides of patch options})     m.update(dt, {surface, speed, exertion, inWater})     m.soil(k) dust burst (rolls, landings)   m.soak(k)   m.dust m.wet 0..1
import * as THREE from 'three';
const RULES = [
  [/eye|cornea|sclera|iris/i, 'eye', { wet: 0, snow: 0, dust: 0, specular: 1.1, instanceVar: 0, macro: 0, detail: 0 }],
  [/teeth|tooth|tongue|gum|mouth/i, 'mouth', { wet: 0, snow: 0, dust: 0, ao: 0.3, specular: 1.2, instanceVar: 0, macro: 0, detail: 0 }],
  [/lash|brow/i, 'hair', { surface: 'hair', scatter: [0.08, 0.065, 0.055], translucencyAmount: 0.15, wet: 0.4, snow: 0, dust: 0, macro: 0, detail: 0, instanceVar: 0 }],
  [/hair|braid|plait/i, 'hair', { surface: 'hair', scatter: [0.088, 0.073, 0.064], translucencyAmount: 0.5, wet: 1.1, snow: 0.06, dust: 0.006, macro: 0, detail: 0, instanceVar: 0 }],
  [/skin|face|body|head|hand|foot|feet|arm(?!l)|leg/i, 'skin', { surface: 'skin', scatter: [1, 0.45, 0.3], scatterAmount: 0.62, wet: 1, dust: 0.5, snow: 0, detail: 0.55, detailScale: 15, specular: 0.72, instanceVar: 0 }],
  [/scarf|uttariya|silk/i, 'cloth', { surface: 'cloth', sheen: [0.10, 0.11, 0.16], sheenRoughness: 0.42, translucency: [0.75, 0.8, 1], translucencyAmount: 0.34, wet: 1, dust: 0.6, snow: 0.4, detail: 0.25, detailScale: 30, instanceVar: 0 }],
  [/cloth|cotton|antariya|skirt|dhoti|sash|wrap|fabric|choli|linen|weave/i, 'cloth', { surface: 'cloth', sheen: [0.11, 0.075, 0.04], sheenRoughness: 0.5, translucency: [1, 0.75, 0.45], translucencyAmount: 0.2, wet: 1, dust: 0.75, snow: 0.4, detail: 0.3, detailScale: 24, instanceVar: 0 }],
  [/leather|strap|kavacha|belt|cuirass|bracer|vambrace|rope|cord|bead|rudraksha/i, 'leather', { wet: 1, dust: 0.7, snow: 0.3, specular: 1, macro: 0.12, detail: 0.3, detailScale: 14, instanceVar: 0, porosity: 0.7 }],
  [/bronze|brass|gold|copper|metal|iron|anklet|armlet|jewel|bell|buckle|stud/i, 'metal', { wet: 1, dust: 0.45, snow: 0.2, macro: 0.1, detail: 0.15, detailScale: 10, instanceVar: 0, porosity: 0 }],
];
const DEFAULT = ['cloth', { wet: 1, dust: 0.6, snow: 0.3, instanceVar: 0 }], DUSTY = { dust: 1, mud: 0.5, sand: 1, ash: 1, gravel: 0.6, grass: 0.35, dirt: 1, stone: 0.18, rock: 0.25 };
/** Fine relief of skin, made once: pores, the net of creases between them, soft unevenness. 4 cm of face across. rg normal, b gloss left (1 open skin, less in pores), a roughness as patch.js reads it. */
let _pores = null;
export function pores() {
  if (_pores) return _pores; const n = 512, C = 52, h = new Float32Array(n * n), g = new Float32Array(n * n), px = new Float32Array(C * C * 3); let s = 7; const r = () => (s = (s * 16807) % 2147483647) / 2147483647; for (let i = 0; i < px.length; i++) px[i] = r();
  const wave = [[1, 2], [2, -1], [3, 1], [-2, 3], [4, 3], [5, -2], [3, -5], [6, 1]].map(([a, b]) => [a, b, r() * 6.283, 1 / Math.hypot(a, b)]);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const u = (x / n) * C, v = (y / n) * C, iu = u | 0, iv = v | 0; let f1 = 9, f2 = 9, id = 0; for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) { const k = (((iv + j + C) % C) * C + ((iu + i + C) % C)) * 3, dx = iu + i + 0.15 + px[k] * 0.7 - u, dy = iv + j + 0.15 + px[k + 1] * 0.7 - v, d = dx * dx + dy * dy; if (d < f1) { f2 = f1; f1 = d; id = k; } else if (d < f2) f2 = d; }
    f1 = Math.sqrt(f1); f2 = Math.sqrt(f2); const deep = 0.35 + 0.65 * px[id + 2], pore = Math.exp(-((f1 / 0.2) ** 2)) * deep, crease = Math.exp(-(((f2 - f1) / 0.13) ** 2)); let w = 0; for (const q of wave) w += Math.sin((q[0] * x + q[1] * y) / n * 6.2832 + q[2]) * q[3]; h[y * n + x] = -pore * 1.1 - crease * 0.42 + w * 0.3; g[y * n + x] = pore * 0.62 + crease * 0.3 - w * 0.06; }
  const d = new Uint8Array(n * n * 4), at = (x, y) => h[((y + n) % n) * n + ((x + n) % n)], b8 = (x) => Math.max(0, Math.min(255, Math.round(x * 255))); for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const o = (y * n + x) * 4, k = 0.85; d[o] = b8(0.5 - (at(x + 1, y) - at(x - 1, y)) * k); d[o + 1] = b8(0.5 - (at(x, y + 1) - at(x, y - 1)) * k); d[o + 2] = b8(1 - g[o / 4]); d[o + 3] = b8(0.12 + g[o / 4] * 0.5); }
  const t = (_pores = new THREE.DataTexture(d, n, n, THREE.RGBAFormat)); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.name = 'skin_pores'; t.needsUpdate = true; return t;
}

/** The mouth carries shade baked with the lips shut, far too dark for the teeth once she speaks. Lifted once per geometry, most on the front teeth, so that the throat stays deep. */
function parted(g) { const c = g.attributes.color, p = g.attributes.position; if (!c || g.userData.parted) return; g.userData.parted = true; let z1 = -1; for (let i = 0; i < p.count; i++) z1 = Math.max(z1, p.getZ(i)); for (let i = 0; i < c.count; i++) { const k = Math.min(1, Math.max(0, (p.getZ(i) - z1 + 0.042) / 0.03)), e = 0.6 - 0.4 * k, t = g.attributes.uv?.getX(i) > 0.5 ? 0.4 : 1; /* the tongue has the right half of the map and is not enamel */ c.setXYZ(i, t * c.getX(i) ** e, t * c.getY(i) ** (e + 0.03), t * c.getZ(i) ** (e + 0.05)); } c.needsUpdate = true; }

export default class CharacterMaterials {
  constructor(G, root, over = {}) {
    this.G = G; this.list = []; this.dust = 0.12; this.wet = 0; this.sweat = 0; this.t = 0; const seen = new Set();
    root.traverse((o) => { if (!o.isMesh) return; o.castShadow = o.receiveShadow = true; for (const m of [].concat(o.material)) { if (!m || seen.has(m) || !m.isMeshStandardMaterial) continue; seen.add(m); const r = RULES.find(([q]) => q.test(m.name)) || RULES.find(([q]) => q.test(o.name)); const kind = r ? r[1] : DEFAULT[0], opts = { ...(r ? r[2] : DEFAULT[1]), ...(over[kind] || {}) }; if (kind === 'skin') opts.detailMap ||= pores(); if (kind === 'mouth') { parted(o.geometry); m.color.setRGB(3, 2.45, 1.75); } if (kind === 'eye') { m.roughness = Math.min(m.roughness, 0.12); if (m.name === 'arani_eye') { opts.surface = 'eye'; opts.specular = 0.7; } } /* the lens shader needs her polar eye map */ if (/lash|brow/i.test(m.name) && m.map && !m.alphaTest) m.alphaTest = 0.35;
      if (m.transparent && m.map && kind !== 'eye' && !/cornea|glass/i.test(m.name)) { m.transparent = false; m.alphaTest = Math.max(m.alphaTest, 0.4); m.depthWrite = true; } // cut-outs belong in the G-buffer, TAA smooths the edge
      try { G.mat?.patch?.(m, { ...(m.userData.vj || {}), ...opts }); } catch (e) { console.warn('[character] material', m.name, e.message); } this.list.push({ m, kind, dust: opts.dust ?? 0.3, wet: opts.wet ?? 1, rough: m.roughness }); } });
  }
  soil(k) { this.dust = Math.min(1, this.dust + k * (1 - this.wet)); } soak(k) { this.wet = Math.max(this.wet, Math.min(1, k)); this.dust *= 1 - 0.7 * k; }
  update(dt, { surface = 'stone', speed = 0, exertion = 0, inWater = false } = {}) {
    const E = this.G.render?.env?.state, air = E?.dust || 0, rain = Math.max(E?.rainRipple || 0, 0), w = E?.wetness || 0; if (inWater) this.wet = Math.min(1, this.wet + dt * 1.5); else if (rain > 0.05) this.wet = Math.min(1, this.wet + dt * 0.12 * rain * 4); else this.wet = Math.max(0, this.wet - dt * 0.02); if (rain > 0.05 || inWater) this.dust = Math.max(0, this.dust - dt * 0.09); else this.dust = Math.min(0.85, this.dust + dt * 0.0016 * (DUSTY[surface] ?? 0.25) * (0.3 + speed * 0.3) * (0.3 + air));
    this.sweat += ((exertion > 0.4 ? (exertion - 0.4) * 1.2 : 0) - this.sweat) * dt * 0.08; if ((this.t -= dt) > 0) return; this.t = 0.1; // the shader multiplies by the world's own values, so these are relative to them
    for (const e of this.list) { const u = e.m.__vj?.uniforms; if (!u) continue; u.uMW.value.x = w > 0.02 ? Math.min(2.5, (e.wet * this.wet) / w) : e.wet; u.uMW.value.z = air > 0.02 ? Math.min(2.5, (e.dust * (0.25 + this.dust * 1.6)) / Math.max(0.2, air)) * Math.min(1, air * 3) : e.dust; if (e.kind === 'skin') e.m.roughness = e.rough * (1 - 0.28 * this.sweat); }
  }
}
