// What hangs in the air, what burns, what can be heard standing still; the sky over each part; and the volumes the story listens to.
import { AV, COURT, HALL, MANDAPA, FORGE, REAR, bayZ } from './plan.js';
import { MOODS } from '../../moods.js';

/** Where the moon stands and how wet the stone is, per part of the chapter. The moods themselves are world/moods.js; only these keys differ. The moon is moved while she is under a roof. */
const SKY = {
  avenue: ['ch3_night', { moonDir: { azimuth: 13.5, elevation: 35.5 }, moonIntensity: 0.36, wetness: 0.45, ambientIntensity: 0.85, fogDensity: 0.0058, fogBase: 3, fogHeight: 18 }, { lamp: 0.1, incense: 0.4, shaft: 12 }],
  court: ['ch3_night', { moonDir: { azimuth: 108, elevation: 37 }, moonIntensity: 0.5, wetness: 0.5, ambientIntensity: 1.1, fogDensity: 0.003 }, { shaft: 5, dust: 0.0016, mist: 0.005, sky: 0.7 }],
  hearth: ['ch3_forge', { moonDir: { azimuth: 108, elevation: 37 }, moonIntensity: 0.3, wetness: 0.12, fogDensity: 0.002, haze: 0.12, ambientIntensity: 1.3, ambientTint: [0.56, 0.95, 1.4], fogColor: [0.74, 0.76, 0.8] }, { dust: 0.0005, indoor: 2, haze: 0.2, incense: 0.2, lamp: 0.3 }],
  rear: ['ch3_night', { moonDir: { azimuth: 213, elevation: 37 }, moonIntensity: 0.42, wetness: 0.5, ambientIntensity: 0.78, wind: [2.6, 0, 1.2], gust: 0.5 }, { shaft: 7, dust: 0.0022 }],
};
export class Sky {
  constructor(G, ctx) { this.G = G; this.ctx = ctx; this.zone = null; this.mine = false; this.t = 0; }
  enter() { this.off = [this.G.events.on('mood:change', (e) => { if (!this.mine && !this.G.cine?.playing && this.G.chapter === 3 && MOODS[e.name] && /^ch3_/.test(e.name)) this.go(this.zone || this.where(), e.seconds || 0); }), this.G.events.on('cine:end', () => { if (this.zone) this.go(this.where(), 3); })]; this.zone = null; this.t = 0; }
  leave() { for (const f of this.off || []) f?.(); this.off = null; this.G.render?.fog?.set?.(null, 2); }
  where() {
    const p = this.G.player?.pos || this.G.camera?.position; if (!p) return 'avenue'; const z = p.z, x = p.x; if (z > (this.zone === 'avenue' || !this.zone ? -265.5 : -263.5)) return 'avenue'; const inside = z < MANDAPA.z0 + 0.4 && Math.abs(x) < 15 && z > FORGE.z - 9;
    if (inside) return this.ctx.stage?.forged ? 'rear' : 'hearth'; return z < MANDAPA.z0 - 1.5 ? 'rear' : 'court';
  }
  go(zone, sec) { const s = SKY[zone]; if (!s) return; this.zone = zone; this.mine = true; try { this.G.world?.mood?.(s[0], sec, s[1]); } finally { this.mine = false; } const f = this.G.render?.fog; f?.set?.(null, sec); if (s[2]) f?.set?.(s[2], zone === 'hearth' ? Math.min(sec, 1.5) : sec); /* the air of the court must not hang about under the roof */ } // the third entry bends the dust in the air: thin at the hearth, or the father in the rock is lost in it (indoor multiplies it under a roof; lamp is the small flames only, the fires light whatever smoke there is)
  /** The bowls on the roof throw no shadow: with her (or the camera) under that roof they would light the smoke inside. */
  _roof() { const p = this.G.camera?.position; if (!p) return; const inn = Math.abs(p.x) < 15 && p.z < MANDAPA.z0 + 0.4 && p.z > FORGE.z - 9 && p.y < 20.5; for (const h of this.ctx.roof || []) if (h.on === inn) inn ? h.douse(0.8) : h.light(1.5); }
  update(dt) { if ((this.t -= dt) > 0) return; this.t = 0.2; this._roof(); if (this.G.cine?.playing) return; const w = this.where(); if (w !== this.zone) this.go(w, this.zone ? (w === 'avenue' || this.zone === 'avenue' ? 3 : 5) : 0); }
}

export function air(G, ctx) {
  const F = G.render?.fog, y = HALL.y; if (!F?.addBox) return;
  F.addBox({ pos: [0, 3.4, -229], size: [46, 4, 24], density: 0.005, color: [0.8, 0.92, 1], falloff: 0.7, noise: 1.6, scale: 7 }); F.addBox({ pos: [0, 11.6, -248], size: [60, 7, 30], density: 0.006, color: [0.8, 0.92, 1], falloff: 0.8, noise: 1.8, scale: 9 });
  F.addBox({ pos: [0, 12.6, -311], size: [44, 1.4, 56], density: 0.004, color: [0.85, 0.94, 1], falloff: 0.6, noise: 2, scale: 6 });
  for (const s of [-1, 1]) { F.addBox({ pos: [s * 29, y + 2.6, -311], size: [14, 5.6, 56], density: 0.006, color: [0.95, 0.96, 1], falloff: 0.25, noise: 1.3, scale: 3.5, rise: 0.06 }); F.addHeat?.({ pos: [s * 33.35, y + 0.7, -310], size: [0.9, 1.0, 42], strength: 0.7 }); F.addHeat?.({ pos: [s * 33, y + 1.3, -336.4], size: [1.8, 1.8, 1.8], strength: 1 });
    for (const k of [2, 5, 7]) F.addPlume?.({ pos: [s * (k === 5 ? 24.6 : 29.9), y + 0.12, bayZ(k) + (k === 5 ? -1.7 : 1)], height: 3.2, radius: 0.12, density: 1.1, color: [0.95, 0.93, 0.9], rise: 0.4 }); }
  F.addBox({ pos: [0, MANDAPA.y + 2.6, -348.5], size: [30, 5.4, 18], density: 0.0016, color: [1, 0.94, 0.88], falloff: 0.25, noise: 1.3, scale: 3.5, rise: 0.05 }); F.addBox({ pos: [0, FORGE.y + 6, FORGE.z + 0.4], size: [13, 11.5, 13], density: 0.003, color: [1, 0.9, 0.8], falloff: 0.3, noise: 1.5, scale: 3, rise: 0.35 }); F.addHeat?.({ pos: [0.8, FORGE.y + 1.4, -369.5], size: [8.6, 2.4, 1.6], strength: 1 });
  for (const [x, z] of [[-2.15, -350.6], [2.15, -344.8]]) F.addPlume?.({ pos: [x, MANDAPA.y + 0.1, z], height: 3, radius: 0.1, density: 1, color: [0.95, 0.9, 0.85], rise: 0.35 });
  F.addBox({ pos: [-25, 13.0, -361], size: [24, 1.8, 40], density: 0.004, color: [0.85, 0.93, 1], falloff: 0.6, noise: 1.9, scale: 6 });
}

/** Embers and drips: started on entering, stopped on leaving. */
export function embers(G, ctx) {
  const fx = G.fx, out = []; if (!fx?.attach) return out; const V = (x, y, z) => new G.THREE.Vector3(x, y, z), at = (id, x, y, z, o) => { try { const h = fx.attach(id, V(x, y, z), o); if (h) out.push(h); } catch (e) { console.warn('[ch3] fx', id, e.message); } };
  for (const s of [-1, 1]) { at('ember_drift', s * 33, HALL.y + 0.8, -336.2, { scale: 0.8 }); at('ember_drift', s * 33.3, HALL.y + 0.5, -306, { scale: 1.1 }); at('incense', s * 29.9, HALL.y + 0.1, bayZ(2) + 1.1, {}); }
  at('ember_drift', 0.5, FORGE.y + 0.9, -369.4, { scale: 1.6 }); at('ember_drift', -2.8, FORGE.y + 1.2, -366.3, { scale: 1 }); return out;
}
export const sounds = (G) => { const A = G.audio, out = []; if (!A?.loop) return out; const V = (...p) => new G.THREE.Vector3(...p), L = (id, p, gain) => { try { const h = A.loop(id, { pos: V(...p), gain }); if (h) out.push(h); } catch { /* not in the bank */ } };
  L('slag_loop', [-33, HALL.y, -316], 0.5); L('slag_loop', [33, HALL.y, -316], 0.5); L('slag_loop', [1, FORGE.y, -369], 0.8); L('fire_loop', [-3, FORGE.y + 1, -366], 0.9); L('fire_loop', [0, AV.top.y + 2, -261.3], 0.45); L('fire_loop', [0, COURT.y + 2, -335.6], 0.4); return out; };

export function places(G, ctx) {
  const W = G.world, T = (id, pos, size, o = {}) => W.trigger({ id: 'ch3.' + id, shape: { type: 'box', pos, size, ...(o.rotY ? { rotY: o.rotY } : {}) }, ...o }), y = HALL.y;
  T('start', [0, 0.5, -224.6], [18, 6, 2.6]); T('pair3', [0, 5, -237.4], [20, 7, 3.6]); T('terrace', [0, 7.4, -243.2], [27, 6, 4.6]); T('gate', [0, 12, -262.8], [28, 6, 4]); T('passage', [0, 12, -274.6], [4.4, 6, 3]);
  T('court', [0, 12, -280.4], [30, 6, 3]); T('court.mid', [0, 12, -297], [42, 6, 4], { once: true }); T('court.cross', [0, 12, -309], [17, 6, 46], { once: false });
  for (const [w, s] of [[0, -1], [1, 1]]) { T('hall.' + w, [s * 29, y - 0.1, -311], [14.4, 5, 54], { once: false }); T('third.' + w, [s * 28.1, y - 0.1, bayZ(4) + 2.4], [14.8, 5, 2.4]); /* the edge outside the columns too: people walk there */ T('bell.' + w, [s * 31.4, y - 0.1, -328.4], [6.6, 5, 6.2]); }
  T('mandapa', [0, 13.4, -344], [28, 6, 4]); T('forge', [0, 13.4, -360.6], [7, 7, 3]); T('porch', [-15.6, 12.5, -350.4], [3.2, 5, 2.6]); T('rear', [-22.5, 12, -352.5], [9, 6, 9]); T('gatecourt', [-8.5, 12, -378.4], [11, 6, 5]); T('north', [0, 12, -384.2], [9, 8, 3]);
  // lamps to rest at: one before the gate, one at the head of the court, one inside the forge door
  ctx.rest = []; for (const [i, x, yy, z] of [[0, 7.9, 12.05, -264.3], [1, 6.2, 12.05, -280.0], [2, -5.2, 13.5, -341.3]]) {
    const at = [x, yy + 0.98, z]; W.place('kit_temple/beam_3', { pos: [x, yy, z], scale: [0.2, 1.9, 0.9], tint: [0.62, 0.6, 0.58] }); W.place('kit_temple/diya', { pos: at, scale: 3.4, rotY: i * 2, collide: false }); const L = W.light({ type: 'diya', pos: [x, yy + 1.1, z], intensity: 2.6, radius: 9, size: 0.14, priority: 1.1 });
    W.interact({ id: 'ch3.rest.' + i, pos: [x, yy + 0.9, z], radius: 1.9, key: 'act.rest', once: false, facing: false, onUse: () => { const P = G.player; P?.heal?.(999); L.set?.({ intensity: 6 }); ctx.stage?.after?.(1.6, () => L.set?.({ intensity: 2.6 })); G.audio?.play?.('bell_small', { pos: new G.THREE.Vector3(...at), gain: 0.5 }); } }); ctx.rest.push(L); }
  W.interact({ id: 'ch3.ask', pos: [FORGE.stand[0], FORGE.y + 1, FORGE.anvil[1] + 0.2], radius: 2.6, key: 'act.ask', enabled: false, facing: false }); W.interact({ id: 'ch3.take', pos: [FORGE.anvil[0], FORGE.y + 1.1, FORGE.anvil[1]], radius: 2.4, key: 'act.takevajra', enabled: false, facing: false });
}
