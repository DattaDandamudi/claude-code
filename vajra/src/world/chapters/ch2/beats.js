// What happens in chapter 2. Lines and goals are keys from docs/SCRIPT.md. Every beat sets state instead of switching it, so it can run again after a death and can be started cold.
// The cinematics belong to src/cinematics. Where one is missing the beat says its lines itself, so the story is never silent.
import { PILLARS, FLOOR, CZ, START, ctx } from './plan.js';
import { GAL } from './pavilion.js';

const PI = Math.PI, stage = () => ctx.stage, pool = () => ctx.pool, near = (G, p, r, dy = 3) => { const q = G.player?.pos; return !!q && Math.hypot(q.x - p[0], q.z - p[2]) < r && Math.abs(q.y - p[1]) < dy; };
async function cine(S, id, told) { const C = S.G.cine, has = C?.play && (C.has ? C.has(id) : C.sequences ? !!C.sequences[id] || !!C.sequences.get?.(id) : true), r = has ? await S.cine(id) : null; if (!has || r?.missing) await told?.(); return !!has && !r?.missing; }
/** The plain camera move of a scene whose cinematic does not exist yet: keys [[pos, target, fov], ...] over sec seconds, eased. */
async function glide(S, keys, sec, blend = 1.2) {
  const G = S.G; if (S.fast || !keys.length) return; const o = { pos: keys[0][0].slice(), target: keys[0][1].slice(), fov: keys[0][2] || 45, blend }, n = keys.length - 1, off = () => { if (G.camOverride === o) { G.camOverride = null; G.cam?.release?.(1.2); } S.control(true); }; S.cleanup(off); S.control(false); G.camOverride = o; const t0 = G.time.t;
  while (n) { const t = Math.min(1, (G.time.t - t0) / sec), e = t * t * (3 - 2 * t) * n, i = Math.min(n - 1, Math.floor(e)), u = e - i, a = keys[i], b = keys[i + 1]; for (let k = 0; k < 3; k++) { o.pos[k] = a[0][k] + (b[0][k] - a[0][k]) * u; o.target[k] = a[1][k] + (b[1][k] - a[1][k]) * u; } o.fov = (a[2] || 45) + ((b[2] || 45) - (a[2] || 45)) * u; if (t >= 1) break; await S.wait(1 / 60); } off();
}
/** Waiting in the background, without asking anything of the player. */
const lurk = async (S, fn) => { while (!fn()) await S.wait(0.3); };
/** Where they come out of the stone: hands for the ledges, throats for the far side of the corner, one mountain where the floor is wide enough. */
const PLACES = {
  sw: { stand: [-24.9, -4, -157.5], near: [[-27.3, -4, -167.5], [-17.6, -4, -157.7], [-27.3, -4, -171], [-14.2, -4, -157.8]], far: [[-27.4, -4, -175], [-10.5, -4, -157.6]], big: [-27.0, -4, -169], back: [-24.2, -4, -157.5, -PI / 2] },
  nw: { stand: [-22.5, -12, -204.6], near: [[-22.3, -12, -196.8], [-14.6, -12, -207.5], [-22.3, -12, -193.4], [-11, -12, -206]], far: [[-22.4, -12, -190.4], [-9.6, -12, -203]], big: [-10.4, -12, -205], back: [-22.5, -12, -203.8, PI] },
  se: { stand: [19.9, -16, -167.8], near: [[19.9, -16, -175.6], [10.4, -16, -165.1], [19.9, -16, -179], [7.2, -16, -165]], far: [[20, -16, -182.4], [5, -16, -165]], big: [19.9, -16, -177], back: [19.9, -16, -168.6, PI] },
  ne: { stand: [10.4, FLOOR, -192.6], near: [[4.6, FLOOR, -196.6], [13.4, FLOOR, -189.4], [-5.5, FLOOR, -196.8], [13.4, FLOOR, -182]], far: [[-11.5, FLOOR, -186], [0, FLOOR, -174.2]], big: [0, FLOOR, -197], back: [10.6, FLOOR, -192.4, PI] },
};
const MID = { nw: [[-24.9, -8, -183]], se: [[0, -12, -203.4], [22.3, -12, -205.4], [19.9, -16, -201]] }; // on the way there, in case the way is long
const AREA = { sw: { x: -25.2, z: -157.5, y: -4, r: 18.5 }, nw: { x: -22.5, z: -204.9, y: -12, r: 18.5 }, se: { x: 19.9, z: -168, y: -16, r: 18 }, ne: { x: 0, z: CZ, y: FLOOR, r: 14.6 } };
function waves(id, n, G) {
  const P = PLACES[id], yawTo = (p) => { const q = PILLARS.find((k) => k.id === id).pos; return Math.atan2(q[0] - p[0], q[2] - p[2]); }, e = (type, p) => ({ type, pos: p, yaw: yawTo(p) }), h = (...i) => i.map((k) => e('husk', P.near[k])), f = (...i) => i.map((k) => e('spitter', P.far[k])); void G;
  if (n <= 1) return [{ at: 'start', spawns: h(0, 1) }, { at: 'cleared', spawns: h(0, 1, 2) }];
  if (n === 2) return [{ at: 'start', spawns: [...h(0, 1), ...f(0)] }, { at: 'cleared', spawns: [...h(1, 2), ...f(1)] }];
  if (n === 3) return [{ at: 'start', spawns: [...h(0, 1, 2), ...f(1)] }, { at: 'cleared', spawns: [e('brute', P.big), ...h(1), ...f(0)] }];
  return [{ at: 'start', spawns: [...h(0, 1, 2), ...f(0)] }, { at: 'cleared', spawns: [e('brute', P.big), ...h(1, 3), ...f(1)] }, { at: 'cleared', spawns: [...h(0, 1, 2, 3), ...f(0)] }];
}
const litIds = () => stage().pillars.filter((p) => p.lit).map((p) => p.id);

export const beats = [
  // ------------------------------------------------------------------ the rim: all these steps
  {
    id: 'ch2_rim', checkpoint: { id: 'ch2_rim', pos: START, yaw: PI }, pos: START, yaw: PI, gives: {},
    setup() { stage()?.set({}); },
    async run(S) {
      const G = S.G; G.enemies?.prepare?.({ husk: 5, spitter: 2, brute: 1 }); S.music('explore');
      if (S.resumed !== 'ch2_look') { // until she has stood at the edge, the look over it is still to come
        S.objective('obj.ch2.look', { at: [0, 0, -152] }); await S.reach('ch2.gate');
        await cine(S, 'baori_reveal', async () => { S.objective(null); const g = glide(S, [[[0, 1.5, -149.5], [0, 1.2, -170], 42], [[0, 2.6, -156.2], [0, -9, -196], 50], [[-3.5, 1.2, -159.5], [2, -13, -194], 56]], 12); g.catch(() => {}); await S.wait(4.5); await S.say('ch2.ara.01'); await S.wait(0.8); await S.say('ch2.dad.01'); await g; });
        S.checkpoint('ch2_look', { pos: [0, 0.05, -154.4], yaw: PI });
      }
      S.objective('obj.ch2.descend', { at: [0, -4, -158] }); stage()?.road(false); S.spawnTask(async () => { await S.wait(2); await S.tutorial('tut.photo', () => G.state?.photoOn || G.photo?.on, { hint: 'wait', max: 7 }); });
      await S.until(() => (G.player?.pos?.y ?? -9) < -2.8, { at: [0, -4, -158], hint: 'go:0,-4,-158' }); /* down any of the four walls */ S.spawnTask(() => S.say('ch2.dad.02')); await S.wait(1.5);
    },
  },
  // ------------------------------------------------------------------ four fires, in any order; each asks for more than the last
  {
    id: 'ch2_lamps', checkpoint: { id: 'ch2_lamps', pos: [-6.5, -4, -157.6], yaw: -PI / 2 }, pos: [-6.5, -4, -157.6], yaw: -PI / 2, gives: {},
    setup(S) { const on = S.resumed && /^ch2_fire/.test(S.resumed) ? S.flag('ch2.lit') || [] : []; stage()?.set({ lit: on, gallery: !!(on.length && S.flag('ch2.mural')) }); },
    async run(S) {
      const G = S.G, st = stage(), total = PILLARS.length; G.enemies?.prepare?.({ husk: 5, spitter: 2, brute: 1 }); S.music('explore'); S.unlock('agni'); if (!S.resumed) { S.flag('ch2.lit', litIds()); }
      const goal = () => { const n = st.lit, p = st.pillars.find((q) => !q.lit); if (!p) return S.objective(null); S.objective(n ? 'obj.ch2.pillars.n' : 'obj.ch2.pillars', { at: p.pos, n, total }); return p; };
      // near the first of them he says what they are for; afterwards the card says how
      S.spawnTask(async () => { if (st.lit || S.flag('ch2.plan')) return; const by = (r) => st.lit || st.pillars.some((p) => near(G, p.pos, r)); await lurk(S, () => by(13)); S.flag('ch2.plan', true); S.spawnTask(() => S.say('ch2.dad.03')); await lurk(S, () => by(5)); await S.tutorial('tut.pillar', () => st.lit > 0, { action: 'astra:agni', max: 30 }); });
      // the gallery: dark, until somebody brings fire. She reads the wall, he looks away
      S.spawnTask(async () => {
        if (S.flag('ch2.mural')) return; await lurk(S, () => st.gallery || near(G, [0, GAL.y, -205], 10.5, 2.5)); if (!st.gallery) S.spawnTask(async () => { await S.wait(1.5); if (!st.gallery) await S.tutorial('tut.agni', () => st.gallery, { action: 'astra:agni', max: 14 }); });
        await lurk(S, () => st.gallery); await lurk(S, () => !G.enemies?.fighting && near(G, [0, GAL.y, -205], 11, 2.5)); S.flag('ch2.mural', true); S.control?.(true); await S.wait(1.6); await S.say('ch2.ara.02'); await S.wait(1); await S.say('ch2.dad.04'); await S.say('ch2.ara.03'); await S.wait(1.5); await S.say('ch2.dad.05');
      });
      // never without breath for the fire: standing at a cold pillar fills it
      S.spawnTask(async () => { for (;;) { await S.wait(0.5); if (st.pillars.some((p) => !p.lit && near(G, p.pos, 7)) && (G.player?.tejas ?? 100) < 30) G.player?.addTejas?.(6); } });
      const woken = async (id, n) => {
        const back = PLACES[id].back, A = AREA[id], by = (k) => { const q = G.player?.pos; return !q || (Math.hypot(q.x - A.x, q.z - A.z) < A.r + k && Math.abs(q.y - A.y) < 7); }, here = () => S.objective('obj.ch1.husks', { at: back.slice(0, 3) }); S.flag('ch2.lit', litIds()); await S.wait(1.3);
        if (!by(-0.6)) { here(); await S.until(() => by(-0.6), { at: back.slice(0, 3), hint: `go:${back.slice(0, 3)}` }); } // lit from afar, with a burning bone: they wait for her there
        let on = true; S.spawnTask(async () => { while (on) { await lurk(S, () => !on || !by(1)); if (on) here(); await lurk(S, () => !on || by(1)); } });
        await S.encounter({ id: 'ch2_fire_' + n, arena: A, seal: true, waves: waves(id, n, G) }); on = false; S.music('explore'); G.player?.addTejas?.(30); S.flag('ch2.lit', litIds()); S.checkpoint('ch2_fire_' + n, { pos: back.slice(0, 3), yaw: back[3] });
      };
      while (st.lit < total) {
        const was = new Set(litIds()), p = goal(), stand = PLACES[p.id].stand, got = () => st.pillars.find((q) => q.lit && !was.has(q.id));
        if (p.id === 'se' && !S.fast && G.player?.pos?.y > -14 && !S.flag('ch2.mural')) S.objective('obj.ch2.gallery', { at: [9, GAL.y, -207.4] });
        for (const m of MID[p.id] || []) await S.until(() => got() || near(G, m, 5) || near(G, stand, Math.hypot(m[0] - stand[0], m[2] - stand[2])), { at: stand, hint: `go:${m}` });
        const any = () => st.pillars.find((q) => !q.lit && near(G, q.pos, 4.2)); await S.until(() => got() || any(), { at: stand, hint: `go:${stand.map((v) => v.toFixed(1))}` }); goal();
        while (!got() && !S.fast) { const q = any(); if (q) await S.until(got, { at: q.pos, max: 3, hint: `astra:${q.pos}` }); else await S.until(() => got() || any(), { at: stand, hint: `go:${stand.map((v) => v.toFixed(1))}` }); }
        if (!got()) st.light(p.id); const hit = got(); await woken(hit.id, st.lit);
      }
      S.objective('obj.ch2.pool', { at: [0, FLOOR, -174] }); await S.until(() => { const q = G.player?.pos; return !q || q.y < FLOOR + 1.5; }, { at: [0, FLOOR, -174], hint: 'go:0,-24,-174' });
    },
  },
  // ------------------------------------------------------------------ he has come for the fire
  {
    id: 'ch2_shushna', checkpoint: { id: 'ch2_shushna', pos: [0, FLOOR, -174], yaw: PI }, pos: [0, FLOOR, -174], yaw: PI, gives: { unlock: ['agni'] },
    setup() { stage()?.set({ lit: 4, gallery: true }); },
    async run(S) {
      const G = S.G, st = stage(); if (!(G.player?.pos?.y < FLOOR + 3)) S.teleport([0, FLOOR, -174], PI); S.objective('obj.ch2.shushna', { at: [0, FLOOR, -194] }); const arena = { x: 0, y: FLOOR, z: CZ }; G.boss?.prepare?.('shushna', { arena, pos: [0, FLOOR, -196.1], yaw: 0 })?.catch?.((e) => { if (e?.name !== 'Abort') console.warn('[ch2] shushna', e.message); }); for (const r of [0, 2]) G.world.triggers?.uses?.get('ch2.rest.' + r)?.enable(false); S.cleanup(() => { for (const r of [0, 2]) G.world.triggers?.uses?.get('ch2.rest.' + r)?.enable(true); });
      if (S.resumed !== 'ch2_kindled') { await cine(S, 'shushna_intro', async () => { const g = glide(S, [[[-7.5, -21.6, -176], [0, -22.4, -196], 42], [[-3.5, -22.9, -181.5], [0, -21.6, -196.5], 36], [[4.5, -22.6, -186], [0, -21.2, -196.5], 40]], 11); g.catch(() => {}); await S.wait(0.8); await S.say('shushna.kindling'); await S.wait(0.5); await S.say('shushna.stayed'); await S.wait(0.4); await S.say('ch2.ara.04'); await g; }); S.checkpoint('ch2_kindled', { pos: [0, FLOOR, -174], yaw: PI }); }
      let told = false; const rule = () => { if (told) return; told = true; S.spawnTask(() => S.say('ch2.dad.06')); }; S.on('boss:open', (e) => { if (e?.part === 'ribs') rule(); }); S.spawnTask(async () => { await S.wait(25); rule(); });
      await S.boss('shushna', { arena: { ...arena, lamps: undefined }, lamps: st.floor.map((f) => ({ pos: f.pos, handle: f.handle })), intro: false }); told = true; for (const f of st.floor) f.handle.light(0.6);
    },
  },
  // ------------------------------------------------------------------ one drip. Then a promise, and the water keeps hers
  {
    id: 'ch2_pool', checkpoint: { id: 'ch2_pool', pos: [0, FLOOR, -174.4], yaw: PI }, pos: [0, FLOOR, -174.4], yaw: PI, gives: { unlock: ['agni', 'varuna'] },
    setup() { ctx.G.boss?.clear?.(); stage()?.set({ lit: 4, gallery: true }); },
    async run(S) {
      const G = S.G, P = pool(), use = G.world.triggers?.uses?.get('ch2.water'); S.music('silence'); S.objective(null);
      if (S.resumed !== 'ch2_rising') {
        await S.wait(3); await S.say('ch2.ara.05'); await S.wait(1.2); await S.say('ch2.dad.07'); await S.wait(0.8); S.objective('obj.ch2.promise', { at: 'ch2.water' }); use?.enable(true); S.spawnTask(() => S.say('ch2.dad.08')); await S.interact('ch2.water'); use?.enable(false); S.objective(null);
        G.water?.ripple?.({ x: 0, z: CZ + 6.7 }, 0.08, 0.3); await S.wait(0.6); P.gush = true; await S.say('ch2.ara.06'); await S.wait(1); S.unlock('varuna'); G.player?.heal?.(999); S.sfx('astra_varuna', { pos: new G.THREE.Vector3(0, FLOOR, CZ) }); P.start(); await cine(S, 'pool_rises', async () => { await glide(S, [[[3.2, -22.7, -175.6], [-1, -24.6, -184], 46], [[8.5, -20.5, -173.5], [-3, -23.5, -190], 50], [[16, -15, -168], [-4, -20, -194], 52]], 8); }); S.checkpoint('ch2_rising', { pos: [0, FLOOR, -173.4], yaw: PI });
      }
      // she climbs, it follows; where she waits, it carries her
      P.set('rising'); P.start(); stage()?.road(true); S.music('explore'); S.cleanup(() => { if (!S.fast) P.rising = true; }); S.spawnTask(async () => { await lurk(S, () => P.level > FLOOR + 0.35); await S.say('ch2.ara.07'); await S.say('ch2.dad.09'); await S.wait(6); await S.tutorial('tut.varuna', () => false, { action: 'astra:varuna', max: 8 }); });
      const up = [[-12.2, -23.8, -188], [-17.4, -20, -188], [-20, -16, -183], [-22.5, -12, -190], [-25, -8, -195], [-27.4, -4, -200], [-6, -4, -209]]; void up;
      S.objective('obj.ch2.climb', { at: [0, -4, -207.5] }); await S.until(() => { const q = G.player?.pos; return !q || q.y > -4.6; }, { at: [0, -4, -207.5], hint: 'go:0,-4,-207.5' });
      S.objective('obj.ch2.leave', { at: [0, 0.3, -221] }); await S.until(() => { const q = G.player?.pos; return !q || (q.z < -218.8 && q.y > -2.4); }, { at: [0, 0.3, -221], hint: 'go:0,0.3,-221' }); S.objective(null); if (S.fast) P.set('high');
    },
  },
];
