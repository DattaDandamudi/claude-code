// Physically based character materials: decides from the material or mesh name what a surface is and gives it the matching G.mat.patch mode, then lets the world mark her:
// dust from ground and air, water from rain and pools, sweat with exertion.
//   const m = new CharacterMaterials(G, root, {skin?, hair?, ...overrides of patch options})     m.update(dt, {surface, speed, exertion, inWater})     m.soil(k) dust burst (rolls, landings)   m.soak(k)   m.dust m.wet 0..1
import * as THREE from 'three';
const RULES = [
  [/eye|cornea|sclera|iris/i, 'eye', { wet: 0, snow: 0, dust: 0, specular: 1.1, instanceVar: 0, macro: 0, detail: 0 }],
  [/teeth|tooth|tongue|gum|mouth/i, 'mouth', { wet: 0, snow: 0, dust: 0, specular: 1.2, instanceVar: 0, macro: 0, detail: 0 }],
  [/lash|brow/i, 'hair', { wet: 0.4, snow: 0, dust: 0.1, macro: 0, detail: 0, instanceVar: 0 }],
  [/hair|braid|plait/i, 'hair', { surface: 'cloth', sheen: [0.10, 0.072, 0.05], sheenRoughness: 0.34, translucency: [0.5, 0.22, 0.1], translucencyAmount: 0.12, wet: 1.1, snow: 0.3, dust: 0.35, specular: 1.35, macro: 0, detail: 0, instanceVar: 0 }],
  [/skin|face|body|head|hand|foot|feet|arm(?!l)|leg/i, 'skin', { surface: 'skin', scatter: [1, 0.36, 0.2], scatterAmount: 0.85, wet: 1, dust: 0.55, snow: 0, detail: 0.18, detailScale: 26, specular: 0.85, instanceVar: 0 }],
  [/scarf|uttariya|silk/i, 'cloth', { surface: 'cloth', sheen: [0.10, 0.11, 0.16], sheenRoughness: 0.42, translucency: [0.75, 0.8, 1], translucencyAmount: 0.34, wet: 1, dust: 0.6, snow: 0.4, detail: 0.25, detailScale: 30, instanceVar: 0 }],
  [/cloth|cotton|antariya|skirt|dhoti|sash|wrap|fabric|choli|linen|weave/i, 'cloth', { surface: 'cloth', sheen: [0.11, 0.075, 0.04], sheenRoughness: 0.5, translucency: [1, 0.75, 0.45], translucencyAmount: 0.2, wet: 1, dust: 0.75, snow: 0.4, detail: 0.3, detailScale: 24, instanceVar: 0 }],
  [/leather|strap|kavacha|belt|cuirass|bracer|vambrace|rope|cord|bead|rudraksha/i, 'leather', { wet: 1, dust: 0.7, snow: 0.3, specular: 1, macro: 0.12, detail: 0.3, detailScale: 14, instanceVar: 0, porosity: 0.7 }],
  [/bronze|brass|gold|copper|metal|iron|anklet|armlet|jewel|bell|buckle|stud/i, 'metal', { wet: 1, dust: 0.45, snow: 0.2, macro: 0.1, detail: 0.15, detailScale: 10, instanceVar: 0, porosity: 0 }],
];
const DEFAULT = ['cloth', { wet: 1, dust: 0.6, snow: 0.3, instanceVar: 0 }], DUSTY = { dust: 1, mud: 0.5, sand: 1, ash: 1, gravel: 0.6, grass: 0.35, dirt: 1, stone: 0.18, rock: 0.25 };
export default class CharacterMaterials {
  constructor(G, root, over = {}) {
    this.G = G; this.list = []; this.dust = 0.12; this.wet = 0; this.sweat = 0; this.t = 0; const seen = new Set();
    root.traverse((o) => { if (!o.isMesh) return; o.castShadow = o.receiveShadow = true; for (const m of [].concat(o.material)) { if (!m || seen.has(m) || !m.isMeshStandardMaterial) continue; seen.add(m); const r = RULES.find(([q]) => q.test(m.name)) || RULES.find(([q]) => q.test(o.name)); const kind = r ? r[1] : DEFAULT[0], opts = { ...(r ? r[2] : DEFAULT[1]), ...(over[kind] || {}) }; if (kind === 'eye') { m.roughness = Math.min(m.roughness, 0.12); } if (/lash|brow/i.test(m.name) && m.map && !m.alphaTest) m.alphaTest = 0.35;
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
