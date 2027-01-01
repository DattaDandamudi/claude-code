// What happens in chapter 4. Lines and goals are keys from docs/SCRIPT.md. Every beat sets state instead of switching it, so it can run again after a death and can be started cold.
// The fight on the summit is game/boss/vritra.js, which also tells its own scenes up to the release; the scenes themselves are in src/cinematics.
import { TERRACE, LEDGE, ARENA, CP, LEG, at, ctx } from './plan.js';

const PI = Math.PI, T = TERRACE;
/** Play a sequence; if there is none of that name, tell it in place. */
async function cine(S, id, told) { const C = S.G.cine, has = C?.play && (C.has ? C.has(id) : true), r = has ? await S.cine(id) : null; if (!has || r?.missing) await told?.(); return !!has && !r?.missing; }
const sp = (type, s, u, turn = 0) => { const [x, z] = at(T, s, u); return { type, pos: [x, T.y + 0.02, z], yaw: T.face + PI + turn }; };
const climb = (on) => { ctx.released = false; ctx.dawn?.dry?.(); ctx.gusts?.on(on !== false); ctx.horns?.show(true); ctx.dawn?.grow?.(0); };

export const beats = [
  // ------------------------------------------------------------------ the stair of wind
  {
    id: 'ch4_stair', checkpoint: { id: 'ch4_start', ...CP.start }, pos: CP.start.pos, yaw: CP.start.yaw, gives: {},
    setup(S) { climb(); ctx.coil?.reset(!(S.resumed === 'ch4_held' || S.resumed === 'ch4_ledge')); },
    async run(S) {
      const G = S.G, R = S.resumed, past = (...ids) => ids.includes(R); G.enemies?.prepare?.({ husk: 4, brute: 1, spitter: 1 }); S.music('explore'); climb();
      if (!past('ch4_terrace', 'ch4_held', 'ch4_ledge')) {
        S.G.cam?.look?.(PI, 0.1); S.objective('obj.ch4.stair', { at: [at(1, 30)[0], 27.1, at(1, 30)[1]] }); S.spawnTask(async () => { await S.reach('ch4.slope'); ctx.horns?.strike(1.2); });
        await S.reach('ch4.first'); S.checkpoint('ch4_terrace', CP.terrace);
      }
      if (!past('ch4_held', 'ch4_ledge')) {
        // he goes by, close enough to touch; then what he has left lying about stands up
        ctx.coil?.reset(true); S.objective('obj.ch4.stair', { at: [T.o[0], T.y, T.o[1]] }); await S.reach('ch4.terrace'); S.music('silence'); ctx.coil?.slide(2.7, 1.5); await S.wait(2.2); await S.say('ch4.ara.01'); await S.wait(0.8);
        S.objective('obj.ch4.terrace', { at: [T.arena.x, T.y, T.arena.z] });
        await S.encounter({ id: 'ch4_terrace', arena: T.arena, seal: true, waves: [
          { at: 'start', spawns: [sp('husk', 2.6, -4.6, 0.3), sp('husk', 3.0, 3.6, -0.3), sp('husk', -0.5, -6.3, 1.2)] },
          { at: 'cleared', spawns: [sp('brute', 2.4, 0.2), sp('husk', -3.5, -5.8, 1.6), sp('husk', -4.2, 5.2, -1.6)] },
        ] });
        ctx.coil?.leave(); S.music('explore'); S.checkpoint('ch4_held', CP.held);
      } else ctx.coil?.reset(false);
      if (!past('ch4_ledge')) { S.objective('obj.ch4.ledge', { at: [LEDGE.stand[0], LEDGE.y, LEDGE.stand[1]] }); await S.reach('ch4.ledge'); S.checkpoint('ch4_ledge', CP.ledge); }
      // everything she has walked through, in one look. The goal is already the next one: nobody is made to stay
      const a = at(5, 21); S.objective('obj.ch4.summit', { at: [a[0], 60, a[1]] }); S.spawnTask(async () => {
        if (S.flag('ch4.view')) return; S.flag('ch4.view', true); S.music('silence'); G.cam?.frame?.({ id: 'ch4.view', subject: new G.THREE.Vector3(0, 6, -60), distance: 4.3, height: 1.75, side: 0.8, fov: 46, weight: 0.6, ttl: 7 }); await S.wait(1.2); await S.say('ch4.ara.02'); const here = () => { const p = G.player?.pos; return !!p && Math.hypot(p.x - LEDGE.stand[0], p.z - LEDGE.stand[1]) < 7; }; if (here()) { await S.wait(5); if (here()) { await S.say('ch4.ara.03'); await S.wait(3); } } S.music('explore');
      });
      S.spawnTask(async () => { await S.reach('ch4.crest.mid'); ctx.horns?.strike(1.6); G.coil?.stir?.(1, 7); });
      await S.reach('ch4.summit');
    },
  },
  // ------------------------------------------------------------------ Vritra
  {
    id: 'ch4_vritra', checkpoint: { id: 'summit', ...CP.summit }, pos: CP.summit.pos, yaw: CP.summit.yaw, mood: 'ch4_climb', gives: {},
    setup() { climb(false); ctx.coil?.reset(false); },
    async run(S) {
      const G = S.G; climb(false); ctx.coil?.reset(false); ctx.hush?.(); S.objective(null); S.music('silence');
      let n = 0, need = 5, phase = (S.resumed && G.settings?.get?.('gameplay.difficulty') !== 'tapas' && G.boss?.reached?.vritra) || 1; /* back after a fall: he goes on where he was, and so does the goal */ const goal = () => { if (phase === 1) S.objective(n ? 'obj.ch4.rivers.n' : 'obj.ch4.rivers', { at: [ARENA.x, ARENA.y, ARENA.z], n: Math.min(n, need), total: need }); else if (phase === 2) S.objective('obj.ch4.yawn', { at: [ARENA.x, ARENA.y, ARENA.z] }); };
      S.on('vritra:wound', (e) => { n = e?.opened ?? n + 1; need = e?.need || need; goal(); }); // a blow too many while he is already rearing back counts for nothing
      const hush = (max = 9) => S.until(() => !G.dialogue?.speaking, { max, hint: 'wait' }); // she answers him: she lets him finish first
      S.on('boss:phase', (e) => { if (e?.id && e.id !== 'vritra') return; phase = e?.phase ?? e?.n ?? phase; if (phase === 2) S.spawnTask(async () => { await S.wait(1); await hush(); await S.say('ch4.ara.04'); }); if (phase >= 3) S.objective(null); else goal(); });
      S.on('vritra:sandhya', (e) => { if (e?.stage === 'ready') S.objective('obj.ch4.throw'); else if (e?.stage === 'struck') S.objective(null); });
      S.on('vritra:thunder', (e) => { if (e?.n === 2) S.spawnTask(async () => { await S.wait(1.6); await S.say('indra.kind'); }); }); // he answers from inside
      let told = false; S.on('vritra:hold', (e) => { if (!told && (e?.k ?? 0) > 0.45) { told = true; S.spawnTask(async () => { await hush(); await S.say('ch4.ara.05'); }); } });
      if (!S.resumed) await cine(S, 'summit_reveal', async () => { S.control(false); await S.wait(0.6); await S.say('ch4.dad.01'); S.control(true); }); goal();
      await S.boss('vritra', { arena: ARENA }); S.objective(null);
    },
  },
  // ------------------------------------------------------------------ rain
  {
    id: 'ch4_release', checkpoint: { id: 'ch4_after', ...CP.after }, pos: CP.after.pos, yaw: CP.after.yaw, mood: 'ch4_release', regrow: 1, gives: {},
    async setup() { ctx.dawn?.instant(); await ctx.dawn?.settled?.(); },
    async run(S) {
      const G = S.G, L = [LEDGE.stand[0], LEDGE.y, LEDGE.stand[1]]; if (S.resumed) ctx.dawn?.instant(); else ctx.dawn?.begin(); S.music('release');
      S.objective('obj.ch4.rain', { at: L }); await S.reach({ pos: L, r: 3.4 });
      // the whole way she came, green. Nobody says anything
      ctx.dawn?.morning(14); S.objective(null); const p0 = G.player?.pos?.clone?.(); await S.wait(7); await S.until(() => { const p = G.player?.pos; return !p || !p0 || Math.hypot(p.x - L[0], p.z - L[2]) > 8; }, { max: 6, hint: 'wait' });
      const d = at(3, 20.5); S.objective('obj.ch4.home', { at: [d[0], 42.3, d[1]] }); await S.reach({ pos: [d[0], 42.3, d[1]], r: 4 });
      S.objective(null); S.control(false); await S.fade(1, 2.2); S.music('silence'); await cine(S, 'epilogue', async () => { for (const [k, w] of [['ep.ara.01', 1.6], ['ep.ara.02', 1.6], ['ep.ara.03', 1], ['ep.ara.04', 3.4]]) { await S.say(k); await S.wait(w); } });
    },
  },
];
void LEG;
