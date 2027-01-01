// VAJRA, chapter 4: Trikakud. The stair of wind and the ring of seven mouths live in ./ch4/*.js, what happens lives in ./ch4/beats.js; the fight on the ring is game/boss/vritra.js.
import { LEG, TOP, WALK, ctx } from './ch4/plan.js';
import { makeRng } from '../../core/rng.js';
import { Kit, STONE, shades } from './ch4/kit.js';
import { stair } from './ch4/stair.js';
import { summit } from './ch4/summit.js';
import { CloseCoil } from './ch4/coil.js';
import { Gusts } from './ch4/gusts.js';
import { Rails } from './ch4/rails.js';
import { After } from './ch4/after.js';
import { Snow } from './ch4/snow.js';
import { Far } from './ch4/far.js';
import { Horns, Sky, air, fires, keepers, places, rests, sounds } from './ch4/air.js';

const drop = (a, x) => { const i = a ? a.indexOf(x) : -1; if (i >= 0) a.splice(i, 1); };
export default {
  id: 4,
  async build(G) {
    dispose(); for (const k of Object.keys(ctx)) delete ctx[k]; Object.assign(ctx, { G, live: [], timers: [], released: false }); G.ch4 = ctx; ctx.later = (t, fn) => ctx.timers.push({ t, fn }); ctx.hush = () => { ctx.coil?.hush?.(); };
    ctx.far = new Far(G); sweep(G); stair(new Kit(G, 4403)); summit(new Kit(G, 4421)); const K = new Kit(G, 4431); fires(G, K); rests(G, K); ctx.gusts = new Gusts(G); ctx.gusts.build(new Kit(G, 4441)); ctx.snow = new Snow(new Kit(G, 4481)); ctx.dawn = new After(G); ctx.dawn.plant(new Kit(G, 4457));
    ctx.far.build(new Kit(G, 4463)); ctx.far.fires(); air(G); places(G); ctx.rails = new Rails(G); ctx.horns = new Horns(G); ctx.sky = new Sky(G); ctx.coil = new CloseCoil(G); await ctx.coil.load(); await dressed(G);
    ctx.clock = { id: 'ch4', fixedUpdate: (h) => { ctx.gusts?.fixed(h); ctx.rails?.fixed(h); } };
  },
  enter(G) { ctx.far?.show(true); ctx.horns?.enter(); ctx.dawn?.enter(); ctx.coil?.reset(!ctx.released); ctx.live = sounds(G); if (ctx.clock && !G.systems.includes(ctx.clock)) G.systems.push(ctx.clock); },
  leave(G) { ctx.far?.show(false); drop(G.systems, ctx.clock); ctx.horns?.leave(); ctx.sky?.leave(); ctx.dawn?.leave(); ctx.coil?.hush?.(); for (const h of ctx.live || []) { try { h.stop?.(0.8); } catch { /* already gone */ } } ctx.live = []; },
  update(G, dt) { if (dt > 0) for (let i = ctx.timers.length - 1; i >= 0; i--) if ((ctx.timers[i].t -= dt) <= 0) ctx.timers.splice(i, 1)[0].fn(); ctx.horns?.update(dt); ctx.sky?.update(dt); keepers(G); shades(G.camera); ctx.far?.update(); ctx.gusts?.update(dt); ctx.coil?.update(dt); ctx.dawn?.update(dt); },
  dispose(G) { dispose(); if (G?.ch4 === ctx) G.ch4 = null; for (const k of Object.keys(ctx)) delete ctx[k]; },
};
/** The mountain's own loose stones and grass keep off what was built: no boulder under a landing, nothing growing on the floor of the ring. */
function sweep(G) {
  const W = G.world, V = W.vegetation, { ring: [cx, cz] } = WALK, built = (x, z) => { if (Math.hypot(x - cx, z - cz) < 33.4) return true; for (const [i, s0, s1] of WALK.legs) { const F = LEG[i], dx = x - F.o[0], dz = z - F.o[1], s = dx * F.d[0] + dz * F.d[1], u = Math.abs(dx * F.r[0] + dz * F.r[1]); if (s > s0 + (i ? 0 : 9) && s < s1 && u < 4.4) return true; } return WALK.boxes.some(([F, s0, s1, w]) => { const dx = x - F.o[0], dz = z - F.o[1], s = dx * F.d[0] + dz * F.d[1], u = Math.abs(dx * F.r[0] + dz * F.r[1]); return s > s0 - 0.6 && s < s1 + 0.6 && u < w + 1; }); };
  for (const h of [...(W.kits?.pending || [])]) if (h.chapter === 4 && /^nature\//.test(h.id)) { const e = h.matrix.elements; if (built(e[12], e[14])) h.remove(); } const L = V?.greens?.get?.(4); if (L) for (let i = L.length - 1; i >= 0; i--) if (L[i].h.removed) L.splice(i, 1);
  if (L) spring(G, L);
  if (V) { const M = (V._em ||= new Map()); for (let j = -76; j < -64; j++) for (let i = -6; i < 6; i++) { const x = Math.max(i * 8, Math.min(0, i * 8 + 8)), z = Math.max(j * 8, Math.min(cz, j * 8 + 8)); if (Math.hypot(x - cx, z - cz) < 32.2) M.set((i + 128) * 1024 + j + 256, true); } } // tiles of 8 m that reach into the ring
}
/** Steps and floor are cut from the mountain, not made of it: the cliff's nine metres of bedding drawn across a tread look like marble pulled sideways. They get the masons' stone of the landings. Wind keeps the floor of the ring bare (the banks lie where it drops them), and what the storm leaves on it stands in its hollows. */
async function dressed(G) {
  const I = G.world.kits; for (const id of ['stair_wind_5', 'ring_segment', 'ring_center']) { let p = null; try { p = await I._piece('kit_baori/' + id); } catch { /* the stand-in has its own */ } const ring = id !== 'stair_wind_5', made = new Map();
    for (const l of p?.lods || []) for (const q of l.parts) { const src = q.material, n = src?.name?.replace(/^M_/, ''); if (!src || src.userData?.dress || (!ring && n !== 'gneiss_cliff')) continue; let m = made.get(src); if (!m) { m = src.clone(); m.userData = { ...src.userData, dress: n === 'gneiss_cliff' ? { as: 'granite_dark', opts: { ...STONE, snow: ring ? 0 : 1, puddles: ring ? 1 : 0.5 } } : { opts: { snow: 0, puddles: 1, dust: 0.3, dirtColor: [0.40, 0.42, 0.46] } } }; made.set(src, m); } q.material = m; } }
}
/** What the rain brings up where the ground is too trodden for the meadow: the belt between the ring and the grass, and the seams beside the stair. Registered with the vegetation, so it grows with regrow(k). */
function spring(G, L) {
  const W = G.world, T = W.terrain, R = makeRng(4711), put = (id, x, z, s, at) => { const h = W.place('nature/' + id, { pos: [x, T.heightAt(x, z) - 0.02, z], rotY: R() * 6.283, scale: s, collide: false, rt: false, castShadow: false, chapter: 4 }); if (!h?.matrix) return; h.setVisible(false); L.push({ h, m: h.matrix.clone(), at, k: 0 }); };
  const kind = () => { const q = R(); return q < 0.74 ? ['grass_green_a', 1.1 + R() * 1.1] : q < 0.9 ? ['flower_a', 0.9 + R() * 0.5] : ['fern_a', 0.9 + R() * 0.7]; }, [cx, cz] = WALK.ring;
  for (let i = 0; i < 860; i++) { const a = R() * 6.283, r = 32.6 + 5.0 * R() ** 1.25, x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r; if (TOP.mouths.some((m) => Math.hypot(Math.cos(a - m) * r - TOP.mouthR, Math.sin(a - m) * r) < 3.6)) continue; if (Math.abs(x) < 6 && z > cz + 30) continue; const [id, s] = kind(); put(id, x, z, s, 0.1 + 0.6 * R()); }
  for (let i = 0; i < 240; i++) { const l = (R() * 6) | 0, F = LEG[l], s = R() * F.L, u = (R() < 0.5 ? -1 : 1) * (3.5 + 2.4 * R()), x = F.o[0] + F.d[0] * s + F.r[0] * u, z = F.o[1] + F.d[1] * s + F.r[1] * u, g = G.physics?.ground?.(x, z, T.heightAt(x, z) + 1.5); if (g && g.y - T.heightAt(x, z) > 0.15) continue; const [id, k] = kind(); put(id, x, z, k * 0.9, 0.1 + 0.6 * R()); }
}
function dispose() { if (ctx.G) drop(ctx.G.systems, ctx.clock); ctx.coil?.dispose?.(); ctx.horns?.leave?.(); ctx.dawn?.hill?.dispose(); ctx.coil = ctx.horns = null; }
export { beats } from './ch4/beats.js';
