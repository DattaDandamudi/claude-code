// What hangs in the well, what drips in it, the light over the rim and the light in the depths, and the volumes the story listens to.
import { FLOOR, CZ } from './plan.js';
import { GAL } from './pavilion.js';
import { MOODS } from '../../moods.js';

/** Per depth: the mood of world/moods.js, the keys that differ, and how the air is bent. Mist lies at the foot of the walls, thin over the water, or there is no mirror. */
const SKY = {
  rim: ['ch2_bluehour', { fogDensity: 0.0031, ambientIntensity: 0.95 }, { mist: 0.006, lamp: 0.5 }],
  well: ['ch2_depths', { fogDensity: 0.0032, ambientIntensity: 1.45, ambientTint: [0.80, 0.98, 1.26], wetness: 0.18, moonIntensity: 0.34 }, { mist: 0.003, lamp: 0.33, dust: 0.0006 }],
  high: ['ch2_bluehour', { fogDensity: 0.0031, wetness: 0.3, moonIntensity: 0.3 }, { mist: 0.005, lamp: 0.5 }],
};
export class Sky {
  constructor(G, ctx) { this.G = G; this.ctx = ctx; this.zone = null; this.mine = false; this.t = 0; }
  enter() { const G = this.G; this.leave(); this.off = [G.events.on('mood:change', (e) => { if (!this.mine && !G.cine?.playing && G.chapter === 2 && MOODS[e.name] && /^ch2_/.test(e.name)) this.go(this.where(), e.seconds || 0); }), G.events.on('cine:end', () => { if (this.zone) this.go(this.where(), 3); })]; this.zone = null; this.t = 0; }
  leave() { for (const f of this.off || []) f?.(); this.off = null; this.G.render?.fog?.set?.(null, 2); this.others(true); this._deep(false); }
  where() { if (this.hold) return this.hold; const p = this.G.player?.pos || this.G.camera?.position; if (!p) return 'rim'; if ((this.ctx.pool?.level ?? -30) > -14) return 'high'; const y = this.zone === 'well' ? -4.6 : -6.4; return p.y < y && Math.abs(p.x) < 30 && Math.abs(p.z - CZ) < 30 ? 'well' : 'rim'; }
  go(zone, sec) { const s = SKY[zone]; if (!s) return; this.zone = zone; this.mine = true; try { this.G.world?.mood?.(s[0], sec, s[1]); } finally { this.mine = false; } const f = this.G.render?.fog; f?.set?.(null, sec); f?.set?.(s[2], sec); this.others(zone !== 'well', zone === 'high'); }
  /** The neighbours' lamps are behind a hill from down here, and the list of flames has an end. */
  others(on, north = false) { const L = this.G.world?.lights; for (const c of [1, 3, 4]) L?.setChapterVisible?.(c, on && !(north && c === 1)); }
  /** The ashram cannot be seen from the bottom, so it is not drawn there. The temple stays: from the corners its tower stands over the rim. (Both compared picture by picture.) */
  _deep(off) { const c = this.G.camera?.position, I = this.G.world?.kits; if (!c || !I?.setChapterVisible) return; const on = off !== false && Math.abs(c.x) < 20 && Math.abs(c.z - CZ) < 20 && c.y < (this.deep ? -18.5 : -19.5); if (on === !!this.deep) return; this.deep = on; for (const k of [1, 4]) I.setChapterVisible(k, !on); }
  /** Every fire that burns takes a quarter of the mist; after the fourth the water lies open. */
  _mist() { const n = this.ctx.stage?.lit ?? 0, k = Math.max(this.ctx.pool?.level > FLOOR ? 0 : 0.06, 1 - n / 4); if (k === this.mk) return; this.mk = k; for (const [h, d] of this.ctx.mist || []) h.set?.({ density: d * k }); }
  update(dt) { if ((this.t -= dt) > 0) return; this.t = 0.25; this._mist(); this._deep(); if (this.G.cine?.playing) return; const w = this.where(); if (w !== this.zone) this.go(w, this.zone ? 4 : 0); }
}
export function air(G, ctx) {
  const F = G.render?.fog; if (!F?.addBox) return; const c = [0.78, 0.9, 1.0];
  ctx.mist = []; // mist along the feet of the walls, a skin over the water, a cold breath out of the arcade
  for (const [x, z, w, d] of [[-14.2, CZ, 5, 30], [14.2, CZ, 5, 30], [0, CZ + 14.2, 30, 5], [0, -200.4, 30, 5]]) ctx.mist.push([F.addBox({ pos: [x, FLOOR + 0.55, z], size: [w, 1.6, d], density: 0.035, color: c, falloff: 0.9, noise: 2.0, scale: 2.6 }), 0.035]);
  ctx.mist.push([F.addBox({ pos: [0, FLOOR - 0.25, CZ], size: [14.4, 0.8, 14.4], density: 0.05, color: c, falloff: 0.8, noise: 2.3, scale: 2.4 }), 0.05]);
  F.addBox({ pos: [0, GAL.y + 1.8, -205], size: [23, 3.5, 7], density: 0.0045, color: [1, 0.93, 0.84], falloff: 0.3, noise: 1.4, scale: 3, rise: 0.04 });
  for (const [x, y, z] of [[GAL.rest[0] + 0.25, GAL.rest[1] + 0.15, GAL.rest[2]], [-6.7, 0.8, -153.2]]) F.addPlume?.({ pos: [x, y, z], height: 2.6, radius: 0.09, density: 1, color: [0.9, 0.93, 1], rise: 0.35 }); void ctx;
}
export function live(G, ctx) {
  const out = [], A = G.audio, V = (x, y, z) => new G.THREE.Vector3(x, y, z), L = (id, p, gain) => { try { const h = A?.loop?.(id, { pos: V(...p), gain }); if (h) out.push(h); } catch { /* not in the bank */ } }, fx = (id, p, o) => { try { const h = G.fx?.attach?.(id, V(...p), o || {}); if (h) out.push(h); } catch { /* no fx */ } };
  for (const s of [-1, 1]) L('fire_loop', [s * 8.1, 3.4, CZ + 32.8], 0.35); L('diya_loop', [0, -12, -206], 0.3);
  for (const p of [[-3.2, -181.5], [4.4, -187.2], [1.1, -190.4]]) { try { const d = G.water?.drip?.({ pos: p, rate: 0.35, strength: 0.03 }); if (d) out.push({ stop: () => d.remove?.() }); } catch { /* no water */ } }
  fx('incense', [GAL.rest[0] + 0.25, GAL.rest[1] + 0.1, GAL.rest[2]]); void ctx; return out;
}
export function places(G) {
  const W = G.world, T = (id, pos, size, o = {}) => W.trigger({ id: 'ch2.' + id, shape: { type: 'box', pos, size }, ...o });
  T('gate', [0, -0.2, -151.4], [9, 4, 2.6]); T('down', [0, -4.3, -160], [60, 3.4, 9]); T('gallery', [0, -12.3, -205], [22.4, 3.6, 8]); T('floor', [0, FLOOR - 0.3, CZ], [31, 3.5, 31], { once: false }); T('terrace', [0, -4.4, -207], [60, 4.6, 15], { once: false }); T('exit', [0, -0.4, -220.4], [15, 5, 3.4]);
  W.interact({ id: 'ch2.water', pos: [0, FLOOR + 0.3, CZ + 7.9], radius: 2.1, key: 'act.water', enabled: false, facing: false });
}
