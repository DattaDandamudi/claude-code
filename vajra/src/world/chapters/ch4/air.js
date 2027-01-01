// What hangs in the air on Trikakud, what burns against the wind, what can be heard standing still, the lightning that shows him lying round the horns, and the volumes the story listens to.
import { LEG, TERRACE, LEDGE, TOP, at, ctx } from './plan.js';
import { createDistantCoil } from '../../../game/boss/vritra/distant.js';

const V = (G, x, y, z) => new G.THREE.Vector3(x, y, z), CLOUD = [0.78, 0.80, 0.95], FLAME = [1, 0.48, 0.19];
export function air(G) {
  const F = G.render?.fog; if (!F?.addBox) return; const box = (f, s, u, y, size, o) => { const [x, z] = at(f, s, u); return F.addBox({ pos: [x, y, z], size, rotY: f.yaw, color: CLOUD, falloff: 0.6, noise: 1.7, scale: 8, ...o }); };
  box(LEG[0], 12, 0, 15.5, [26, 5, 30], { density: 0.005 }); box(LEG[1], 30, 0, 28.2, [26, 3.6, 16], { density: 0.007, scale: 5 }); box(LEG[3], 14, 0, 42.5, [20, 5, 26], { density: 0.007, scale: 5 });
  box(LEG[4], 13, 21, 41, [30, 10, 52], { density: 0.016, scale: 11, rise: 0.05 }); box(LEG[4], 12, -22, 40, [24, 8, 46], { density: 0.010, scale: 10 }); // cloud lies in the gullies on both sides of the crest, so that there is nothing down there
  // behind the gates, so that they stand dark against something the moon shines through, and the peaks stand behind that
  for (const [deg, r, w, d] of [[-76, 53, 40, 0.010], [-38, 54, 46, 0.013], [0, 53, 46, 0.014], [38, 54, 44, 0.011], [78, 52, 36, 0.008]]) { const a = deg * Math.PI / 180; F.addBox({ pos: [TOP.x + Math.sin(a) * r, 61.5, TOP.z - Math.cos(a) * r], size: [w, 9, 13], rotY: -a, density: d, color: CLOUD, falloff: 0.9, noise: 1.9, scale: 10, rise: 0.06 }); }
  F.addBox({ pos: [TOP.x, 60.9, TOP.z], size: [96, 3.0, 96], density: 0.0032, color: CLOUD, falloff: 0.7, noise: 1.8, scale: 9 }); { const [x, z] = ctx.shrine || at(1, 32, 7); F.addPlume?.({ pos: [x - 1.2, 27.5, z + 1.6], height: 2.2, radius: 0.08, density: 0.9, color: [0.95, 0.93, 0.9], rise: 0.35 }); }
}
/** Loops that run while she is here. */
export function sounds(G) {
  const A = G.audio, out = [], L = (id, p, gain) => { try { const h = A?.loop?.(id, { ...(p ? { pos: V(G, ...p) } : {}), gain }); if (h) out.push(h); } catch { /* not in the bank */ } }; const s = ctx.shrine || at(1, 32, 7), c = at(4, 13, 6);
  L('amb_height', null, 0.5); L('amb_coil', [TERRACE.o[0], TERRACE.y, TERRACE.o[1]], 0.5); L('amb_height', [c[0], 49, c[1]], 0.6); L('fire_loop', [s[0], 28, s[1]], 0.15); return out;
}
/** Everything that burns with a purpose: a light at each place the eye should go to next. */
export function fires(G, K) {
  const W = G.world, lamp = (x, y, z, o = {}) => W.light({ type: 'fire', pos: [x, y, z], color: FLAME, intensity: 10, size: 0.55, radius: 17, priority: 1, lift: 0.22, glow: 0.6, ...o }), bowl = (i, s, u, y, o = {}) => { const [x, z] = at(i, s, u); K.p('kit_baori/lamp_pillar', x, y, z, LEG[typeof i === 'number' ? i : 0].yaw + s, { scale: [0.62, 0.5, 0.62], tint: [0.34, 0.60, 0.98] }); return lamp(x, y + 1.72, z, o); };
  ctx.fires = [bowl(0, 20.4, -3.1, 17.7), bowl(1, 27.0, 4.3, 27.1), bowl(TERRACE, 6.2, 3.4, 36.8, { intensity: 15 }), bowl(TERRACE, TERRACE.v0 + 0.8, 4.9, 36.8), bowl(TERRACE, TERRACE.v0 + 0.8, -4.9, 36.8), bowl(TERRACE, 4.5, 7.5, 36.8, { intensity: 13 }), bowl(3, 26.2, 3.7, 45.05), bowl(4, 23.2, -3.2, 53.9), bowl(5, 21.6, 3.9, 60.03), bowl(5, 21.6, -3.9, 60.03)];
  // in the throat of every dry mouth somebody has kept a lamp, out of the wind: seven fires in a ring, and the night behind them
  ctx.mouths = TOP.mouths.map((a, i) => { const r = TOP.mouthR - 1.9, x = TOP.x + Math.cos(a) * r, z = TOP.z + Math.sin(a) * r, bowl = K.p('kit_baori/lamp_pillar', x, TOP.y + 0.78, z, a, { scale: [0.66, 0.5, 0.66], tint: [0.34, 0.60, 0.98], collide: false }); return Object.assign(W.light({ type: 'fire', pos: [x, TOP.y + 2.5, z], color: FLAME, intensity: 30 + 5 * (i % 3), size: 1.0, radius: 28, priority: 1.1, lift: 0.3, glow: 1.1 }), { bowl }); });
  { const [x, z] = ctx.shrine || at(1, 32, 7), [a, b] = at(1, 32.2, 5.4); void x; void z; ctx.shrineLight = W.light({ type: 'diya', pos: [a, 27.1 + 0.95, b], intensity: 4.5, radius: 9, size: 0.13, priority: 1.2 }); }
}
/** Water puts them out: one by one in the fight, where he is made to let it go, and for good when it comes back. */
export function keepers(G) { const M = ctx.mouths; if (!M) return; const B = G.boss?.active?.id === 'vritra' ? G.boss.active.mouths : null; for (let i = 0; i < M.length; i++) { const wet = ctx.released || (B ? B[i] >= 1 : false); if (M[i].wet !== wet) { M[i].wet = wet; M[i].bowl?.setVisible?.(!wet); if (wet) M[i].douse?.(0.7); else M[i].light?.(1.5); } } }
/** Somewhere to sit down: the ledge, and the shrine on the first terrace. */
export function rests(G, K) {
  const W = G.world; ctx.rest = []; const add = (i, x, y, z) => { K.p('kit_temple/diya', x, y, z, i * 2, { scale: 3.2, collide: false }); const l = W.light({ type: 'diya', pos: [x, y + 0.13, z], intensity: 2.8, radius: 9, size: 0.13, priority: 1.1 }), p = V(G, x, y, z);
    W.interact({ id: 'ch4.rest.' + i, pos: [x, y, z], radius: 2.0, key: 'act.rest', once: false, facing: false, onUse: () => { G.player?.heal?.(999); l.set?.({ intensity: 6.5 }); ctx.later?.(1.6, () => l.set?.({ intensity: 2.8 })); G.audio?.play?.('bell_small', { pos: p, gain: 0.5 }); } }); ctx.rest.push(l); };
  { const [x, z] = at(1, 30.6, 4.2); add(0, x, 27.13, z); } { const [x, z] = at(LEDGE, 8.9, -2.5); add(1, x, LEDGE.y + 0.42, z); } { const [x, z] = at(5, 22.4, 2.9); add(2, x, 60.05, z); }
}
export function places(G) {
  const W = G.world, B = (id, f, s, u, y, size, o = {}) => { const F = typeof f === 'number' ? LEG[f] : f, [x, z] = at(F, s, u); return W.trigger({ id: 'ch4.' + id, shape: { type: 'box', pos: [x, y - 0.6, z], size, rotY: F.yaw }, ...o }); };
  B('foot', 0, 3, 0, 12.3, [12, 6, 3]); B('slope', 1, 10, 0, 20.8, [10, 6, 3]); B('first', 1, 29, 0, 27.1, [11, 6, 4]); B('steep', 2, 10.2, 0, 30.3, [9, 6, 3]);
  B('terrace', TERRACE, -5.6, 0, 36.8, [17, 5, 2.6]); B('crack', 3, 12, 0, 39.5, [9, 6, 2.6]); B('corner', 3, 27, 0, 45, [10, 6, 4]); B('ledge', LEDGE, 8.6, 0, LEDGE.y, [8, 5, 5.4]); B('ledge.on', LEDGE, 7.5, 0, LEDGE.y, [8, 5, 9], { once: false });
  B('crest', 4, 4, 0, 45.5, [11, 6, 2.6]); B('crest.mid', 4, 13, 0, 49, [11, 6, 3]); B('last', 5, 10, 0, 56.9, [11, 6, 4]); B('summit', 5, 20.8, 0, 60, [12, 6, 3]); B('down', 3, 20.5, 0, 42.3, [9, 6, 3], { once: false });
}
/** One place has its own sky: on the ledge the wind has torn the cloud open and blown the valley clear. Everything else is the mood as it comes. */
export class Sky {
  constructor(G) { this.G = G; this.t = 0; this.here = false; this.k = 0; try { this.eye = G.world.light({ type: 'point', pos: [TOP.x - 62, TOP.y + 84, TOP.z - 104], color: [0.62, 0.74, 1], intensity: 0, radius: 340, priority: 5, glow: 0 }); } catch { this.eye = null; } }
  leave() { this.here = false; }
  /** The eye of the storm stands behind the horns and lights the ring from there: an edge on every stone, a path on the wet floor. In the fight he brings his own. */
  _eye(dt) { const G = this.G, p = G.player?.pos, want = !p || ctx.released || G.boss?.active || p.z > -500 ? 0 : 1; if (!this.eye || (want === this.k && !want)) return; this.k += Math.max(-dt, Math.min(dt, want - this.k)) * 0.7; if (!want && this.k < 0.004) this.k = 0; this.s = (this.s || 0) + dt; this.eye.set({ intensity: 6800 * this.k * (0.86 + 0.14 * Math.sin(this.s * 0.9) * Math.sin(this.s * 2.3)) }); }
  update(dt) {
    if (dt > 0) this._eye(dt); if ((this.t -= dt) > 0) return; this.t = 0.25; const G = this.G, p = G.player?.pos; if (!p || ctx.released || G.cine?.playing || G.boss?.active) return; const d = Math.hypot(p.x - LEDGE.stand[0], p.z - LEDGE.stand[1]), h = d < (this.here ? 13 : 9) && Math.abs(p.y - LEDGE.y) < 3; if (h === this.here) return; this.set(h, h ? 5 : 8);
  }
  set(h, sec) { this.here = h; const G = this.G; G.world?.mood?.('ch4_climb', sec, h ? { fogDensity: 0.0003, haze: 0.03, cloudCover: 0.6, starIntensity: 0.8, moonIntensity: 1.6, ambientIntensity: 1.25, storm: 0.2 } : undefined); G.render?.fog?.set?.(h ? { mist: 0, dust: 0, haze: 0.2 } : null, sec); }
}
/** The horns behind everything. He lies round them; most of the time one only believes it. Sheet lightning behind them says it out loud. */
export class Horns {
  constructor(G) { this.G = G; this.t = 7; this.on = false; }
  enter() { const G = this.G; this.on = true; if (!this.coil || this.coil.dead) { if (G.coil) { this.coil = G.coil; this.own = false; } else try { this.coil = createDistantCoil(G, { radius: 7.5, speed: 1.1 }); this.own = true; } catch (e) { console.warn('[ch4] horns', e.message); } } this.show(!this.hidden); if (this.coil) this.coil.speed = 1.3; }
  show(b) { this.hidden = !b; if (this.coil) this.coil.visible = b && this.on; }
  leave() { this.on = false; if (!this.coil) return; if (this.own) { this.coil.dispose(); this.coil = null; } else this.coil.visible = this.G.chapter <= 3; }
  strike(k = 1) { const x = (this.G.rng?.() ?? 0.5) * 260 - 130; try { this.G.weather?.strike?.(V(this.G, x, 250, -860), { intensity: 1.1 * k, far: true, sheet: true }); } catch { /* no weather */ } this.coil?.stir?.(0.5 * k, 5); }
  update(dt) { if (!this.on || this.hidden) return; this.coil?.update(dt); if (!(dt > 0) || this.G.cine?.playing || ctx.released) return; if ((this.t -= dt) < 0) { this.t = 9 + 9 * (this.G.rng?.() ?? 0.5); this.strike(0.9); } }
}
