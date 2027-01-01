// What happens in chapter 1. Lines and goals are keys from docs/SCRIPT.md. Every beat sets state instead of switching it, so it can run again after a death and can be started cold.
// The cinematics belong to src/cinematics. Where one is missing the beat tells it in place, so the story is never silent.
import { PI, FIRE, PYRE, THROW, ARENA, GATE, START, REVEAL, NICHE, A1, A2, LAMPS, END, AIR, RIVER_AIR, ctx } from './plan.js';

const stage = () => ctx.stage, Y = (G, x, z) => G.world?.terrain?.heightAt?.(x, z) ?? 0, at = (G, x, z, up = 0) => [x, Y(G, x, z) + up, z], go = (p) => `go:${p.map((v) => (+v).toFixed(2))}`;
const dist = (G, x, z) => { const p = G.player?.pos; return p ? Math.hypot(p.x - x, p.z - z) : 0; };
const use = (G, id, on) => G.world?.triggers?.uses?.get(id)?.enable?.(on);
/** Play a sequence; if there is none of that name yet, tell it in place. */
async function cine(S, id, told) { const C = S.G.cine, has = C?.play && (C.has ? C.has(id) : C.sequences ? !!C.sequences[id] || !!C.sequences.get?.(id) : true), r = has ? await S.cine(id) : null; if (!has || r?.missing) await told?.(); return !!has && !r?.missing; }
/** The chapter's three lights: the clearing at dusk, the moment Agni answers (the sun already where the river will have it), the river. */
const mood = (S, name, sec, o) => S.G.world?.mood?.(name, S.fast ? 0 : sec, o), evening = (S) => mood(S, 'ch1_dusk', 0, AIR), ritual = (S, sec) => mood(S, 'ch1_ritual', sec, { sunDir: RIVER_AIR.sunDir }), dusk = (S, sec) => mood(S, 'ch1_dusk', sec, RIVER_AIR);
/** Turn her head (and, unhurried, the camera) to something worth seeing. */
const regard = (G, p, pitch = 0) => { const P = G.player?.pos; if (!P) return; const yaw = Math.atan2(p[0] - P.x, p[2] - P.z); G.player.lookAt?.(new G.THREE.Vector3(...p)); G.cam?.look?.(yaw, pitch, 1.6); };

export const beats = [
  // ------------------------------------------------------------------ the clearing: walk to him
  {
    id: 'ch1_wake', checkpoint: { id: 'ch1_start', pos: START.pos, yaw: START.yaw }, pos: START.pos, yaw: START.yaw, mood: 'ch1_dusk', gives: { form: 'asthi' },
    setup(S) { stage()?.set({}); S.G.vajra?.setForm?.('none'); },
    async run(S) {
      const G = S.G, st = stage(); st.road(0); evening(S); S.music('explore'); use(G, 'ch1.fire', false); use(G, 'ch1.pyre', false); use(G, 'ch1.diya', false); use(G, 'ch1.rest', false);
      if (S.resumed !== 'ch1_awake') { await cine(S, 'prologue'); G.cam?.look?.(PI + 0.055, 0.035); S.checkpoint('ch1_awake', { pos: START.pos, yaw: START.yaw }); } /* who leaves in the middle of it finds it again */ const from = G.player?.pos?.clone?.() || { x: 0, z: 34 }, walked = () => { const p = G.player?.pos; return !p || Math.hypot(p.x - from.x, p.z - from.z) > 4; };
      S.objective('obj.ch1.fire', { at: [FIRE.x, 1, FIRE.z] });
      S.spawnTask(async () => { await S.wait(1.2); await S.tutorial('tut.move', walked, { action: 'move', max: 14 }); });
      const talk = S.spawnTask(async () => { await S.wait(2); await S.say('ch1.dad.01'); await S.say('ch1.ara.01'); await S.say('ch1.dad.02'); await S.until(walked, { hint: 'move', max: 40 }); await S.wait(1.5); const y0 = G.cam?.yaw ?? 0, p0 = G.cam?.pitch ?? 0; if (p0 < 0.12) { await S.say('ch1.dad.03'); await S.tutorial('tut.look', () => Math.abs((G.cam?.yaw ?? 9) - y0) > 0.5 || (G.cam?.pitch ?? 9) > p0 + 0.12, { action: 'look', max: 10 }); } });
      await S.until(() => dist(G, FIRE.x, FIRE.z) < 9 || dist(G, PYRE.x, PYRE.z) < 5, { at: [FIRE.x, 0, FIRE.z], hint: go([0.3, 0, 5]) }); S.objective('obj.ch1.bone', { at: at(G, PYRE.x, PYRE.z, 0.9) }); use(G, 'ch1.pyre', true);
      await S.interact('ch1.pyre'); use(G, 'ch1.pyre', false); void talk; S.objective(null); S.music('silence');
      const told = await cine(S, 'bone_wakes', async () => {
        S.control(false); G.player?.faceTo?.(Math.atan2(PYRE.x - (G.player?.pos?.x ?? 0), PYRE.z - (G.player?.pos?.z ?? 1))); G.player?.action?.('Kneel_Take', {}); st.ash(1, 2); G.fx?.burst?.('ember_drift', { pos: st.boneAt });
        await S.say('ch1.dad.04'); if (st.bone) st.bone.visible = false; S.give('asthi'); S.sfx('vajra_ring', { pos: st.boneAt }); await S.say('ch1.ara.02'); await S.say('ch1.dad.05'); S.control(true);
      }); void told; if (st.bone) st.bone.visible = false; st.ash(0.3, 9); S.control(true); S.give('asthi'); S.music('explore');
    },
  },
  // ------------------------------------------------------------------ three bells in the tree: throw him, trust him
  {
    id: 'ch1_bells', checkpoint: { id: 'ch1_bone', pos: [PYRE.mark[0] + 0.3, 0, PYRE.mark[1] + 0.5], yaw: PI + PYRE.turn }, pos: [PYRE.mark[0] + 0.3, 0, PYRE.mark[1] + 0.5], yaw: PI + PYRE.turn, mood: 'ch1_dusk', gives: { form: 'asthi' },
    setup(S) { stage()?.set({ bone: true }); use(S.G, 'ch1.fire', false); },
    async run(S) {
      const G = S.G, st = stage(), stand = at(G, THROW.x, THROW.z); st.road(0); evening(S); S.music('explore'); G.enemies?.prepare?.({ husk: 4 }); S.objective('obj.ch1.bells', { at: stand });
      await S.until(() => dist(G, THROW.x - 1, THROW.z) < 6.5 || st.rung() > 0, { at: stand, hint: go(stand) }); let thrown = 0, caught = 0; S.on('vajra:throw', () => thrown++); S.on('vajra:catch', () => { if (thrown) caught++; });
      regard(G, [st.bells[0].pos.x, st.bells[0].pos.y, st.bells[0].pos.z], 0.14);
      S.spawnTask(async () => { await S.say('ch1.dad.06'); }); S.spawnTask(async () => { await S.wait(2.5); await S.tutorial('tut.aim', () => G.vajra?.state === 'aim' || thrown > 0, { action: 'aim', max: 12 }); await S.tutorial('tut.throw', () => thrown > 0, { action: 'throw', max: 20 }); });
      S.spawnTask(async () => { await S.until(() => thrown > 0); await S.wait(2); if (!caught) { await S.say('ch1.dad.07'); await S.tutorial('tut.recall', () => caught > 0, { action: 'recall', max: 20 }); } });
      const back = S.spawnTask(async () => { await S.until(() => caught > 0); await S.say('ch1.ara.03'); await S.say('ch1.dad.08'); });
      while (st.rung() < 3 && !S.done) {
        const n = st.rung(), B = st.bells.find((b) => !b.rung), c = [B.pos.x, B.pos.y + 0.45 * B.k, B.pos.z]; S.objective('obj.ch1.bells.n', { at: c, n, total: 3 }); if (S.fast) { st.ring(B.i); await S.wait(0.05); continue; }
        await S.until(() => st.rung() > n, { at: c, hint: dist(G, THROW.x, THROW.z) > 2.2 && G.vajra?.state === 'hand' ? go(stand) : `aim:${c.map((v) => v.toFixed(2))}`, max: 7 });
      }
      S.objective(null); await S.until(() => G.vajra?.state === 'hand', { hint: 'recall', max: 25 }); await S.first(back, S.wait(9));
    },
  },
  // ------------------------------------------------------------------ the field stands up
  {
    id: 'ch1_husks', checkpoint: { id: 'ch1_field', pos: [THROW.x, 0, THROW.z + 1], yaw: PI / 2 + 0.25 }, pos: [THROW.x, 0, THROW.z + 1], yaw: PI / 2 + 0.25, mood: 'ch1_dusk', gives: { form: 'asthi' },
    setup(S) { stage()?.set({ bone: true, bells: true }); use(S.G, 'ch1.fire', false); },
    async run(S) {
      const G = S.G, H = (x, z, yaw) => ({ type: 'husk', pos: at(G, x, z), yaw }); stage().road(0); evening(S); S.music('silence'); S.objective('obj.ch1.husks', { at: [ARENA.x + 4, 0.5, ARENA.z] });
      if (dist(G, ARENA.x, ARENA.z) > ARENA.r - 1.5) await S.until(() => dist(G, ARENA.x, ARENA.z) < ARENA.r - 1.5, { at: at(G, 3, -9), hint: go(at(G, 3, -9)) });
      let hurt = 0, parry = false, wave2 = false; S.on('player:hurt', () => hurt++); S.on('enemy:telegraph', (e) => { if (wave2 && !e.ranged) parry = true; });
      S.spawnTask(async () => { await S.say('ch1.dad.09'); await S.wait(1.5); await S.say('ch1.dad.10'); await S.tutorial('tut.light', () => (G.combat?.stats?.hits ?? 1) > 0, { action: 'light', max: 12 }); await S.tutorial('tut.lock', () => !!G.combat?.lockTarget, { action: 'lockOn', max: 8 }); });
      S.spawnTask(async () => { await S.until(() => parry); await S.say('ch1.dad.11'); await S.tutorial('tut.parry', () => (G.combat?.stats?.parries ?? 0) > 0, { action: 'guard', max: 14 }); });
      S.spawnTask(async () => { await S.until(() => hurt >= 2); await S.say('ch1.dad.12'); await S.tutorial('tut.dodge', () => G.player?.state === 'dodge', { action: 'dodge', max: 10 }); });
      await S.wait(0.8); S.spawnTask(async () => { await S.until(() => (G.enemies?.enc?.w ?? 0) > 1 || (G.enemies?.encounter && G.enemies.list?.filter?.((e) => e.alive).length > 3)); wave2 = true; });
      await S.encounter({ id: 'ch1.husks', arena: { ...ARENA }, seal: true, waves: [
        { at: 'start', spawns: [H(14.2, -9.4, -PI / 2), H(17.4, -15.2, -PI / 2), H(13.4, -19.6, -1.2)] },
        { at: 'cleared', spawns: [H(19.6, -11.2, -PI / 2), H(21, -17.4, -PI / 2), H(10.4, -22.4, -0.4), H(8.2, -3.2, -2.4)] },
      ] });
      S.music('explore');
    },
  },
  // ------------------------------------------------------------------ Agni answers
  {
    id: 'ch1_agni', checkpoint: { id: 'ch1_fire', pos: [5, 0, -6], yaw: -2.45 }, pos: [5, 0, -6], yaw: -2.45, mood: 'ch1_dusk', gives: { form: 'asthi', unlock: ['agni'] },
    setup(S) { stage()?.set({ bone: true, bells: true, fire: 0.35, gate: false }); use(S.G, 'ch1.fire', false); if (S.resumed === 'ch1_agneya') { stage()?.fire(0.8, 0); stage()?.road(1, true); S.unlock('agni'); } },
    async run(S) {
      const G = S.G, st = stage(), I = G.world?.triggers?.uses?.get('ch1.fire'); if (S.resumed !== 'ch1_agneya') {
        st.road(0); evening(S); S.objective('obj.ch1.agni', { at: [FIRE.x, 1, FIRE.z] }); if (I) I.key = 'act.fire'; use(G, 'ch1.fire', true); await S.interact('ch1.fire'); use(G, 'ch1.fire', false); ritual(S, 14); S.music('silence'); S.control(false);
        G.player?.faceTo?.(Math.atan2(FIRE.x - (G.player?.pos?.x ?? 0), FIRE.z - (G.player?.pos?.z ?? 1))); S.spawnTask(async () => { await S.wait(1.4); st.fire(1, 2.2); await S.wait(1.2); G.player?.action?.('Cast_Agni', {}); G.fx?.burst?.('mantra_agni', { pos: st.fireAt.clone().setY(1.6), scale: 1.2 }); S.sfx('astra_agni', { pos: st.fireAt }); G.events?.emit?.('shake', { amp: 0.14, freq: 11, dur: 0.8 }); });
        await S.say('ch1.dad.13'); S.control(true); S.unlock('agni'); st.road(1); G.player?.heal?.(999); G.player?.addTejas?.(100); S.music('explore'); S.checkpoint('ch1_agneya', { pos: [1.6, 0, -4], yaw: PI });
      } else { ritual(S, 0); st.road(1); }
      const lamp = [GATE.lamp[0], GATE.lamp[1], GATE.lamp[2]], stand = at(G, GATE.x + 0.9, GATE.z + 4.2), near = () => dist(G, lamp[0], lamp[2]) < 7; S.objective('obj.ch1.leave', { at: lamp });
      S.spawnTask(async () => { let cast = 0; S.on('astra:cast', () => cast++); await S.until(near); G.player?.addTejas?.(60); await S.tutorial('tut.agni', () => cast > 0 || st.lit.gate, { action: 'astra1', max: 25 }); });
      while (!st.lit.gate && !S.done) { if (S.fast) { st.lightGate(); break; } const through = () => (G.player?.pos?.z ?? 0) < GATE.z - 9; await S.until(() => st.lit.gate || through(), { at: lamp, hint: near() ? { act: 'astra', id: 'agni', pos: lamp } : go(stand), max: 5 }); if (through()) break; } // she may also walk on in the dark
      st.fire(0.55, 20); if (st.lit.gate) { st.play('bell_small', GATE.lamp, 0.4, 0.9); await S.wait(0.8); } await S.say('ch1.dad.14');
    },
  },
  // ------------------------------------------------------------------ the bed of the Sarasvati: forty metres of nothing, then the mountain
  {
    id: 'ch1_riverbed', checkpoint: { id: 'ch1_gate', pos: [0.4, 0, -36.2], yaw: PI }, pos: [0.4, 0, -36.2], yaw: PI, mood: 'ch1_dusk', gives: { form: 'asthi', unlock: ['agni'] },
    setup(S) { stage()?.set({ bone: true, bells: true, fire: 0.5, gate: true, coil: S.resumed === 'ch1_bend', road: 1 }); use(S.G, 'ch1.diya', false); use(S.G, 'ch1.rest', false); },
    async run(S) {
      const G = S.G, st = stage(), H = (type, x, z, yaw) => ({ type, pos: at(G, x, z), yaw }), R = REVEAL.pos; st.road(1); dusk(S, S.resumed ? 0 : 10); S.music('explore'); G.enemies?.prepare?.({ husk: 4, brute: 1 }); S.objective('obj.ch1.river', { at: at(G, R[0], R[2], 1) });
      if (S.resumed !== 'ch1_bend') {
        S.spawnTask(async () => { await S.until(() => (G.player?.pos?.z ?? 0) < -49); await S.say('ch1.ara.04'); await S.wait(1.8); await S.say('ch1.dad.15'); await S.say('ch1.ara.05'); });
        await S.until(() => dist(G, R[0], R[2]) < REVEAL.r || (G.player?.pos?.z ?? 0) < R[2] - 4, { at: at(G, R[0], R[2], 1), hint: go(at(G, R[0], R[2])) }); S.objective(null); S.music('silence'); const peak = [5, 150, -780];
        await cine(S, 'riverbed_reveal', async () => { regard(G, peak, 0.13); await S.wait(1.6); st.wakeCoil(1, 11); S.sfx('rock_fall', { gain: 0.5, rate: 0.55 }); G.events?.emit?.('shake', { amp: 0.1, freq: 7, dur: 3 }); await S.wait(1.4); await S.say('ch1.ara.06'); await S.say('ch1.dad.16'); await S.wait(0.8); await S.say('ch1.ara.07'); await S.say('ch1.dad.17'); G.player?.lookAt?.(null); }); st.wakeCoil(0.4, 5); S.checkpoint('ch1_bend', { pos: at(G, R[0] + 1, R[2] - 3), yaw: PI - 0.3 });
      }
      S.objective('obj.ch1.river', { at: at(G, A1.x, A1.z, 1) }); await S.until(() => dist(G, A1.x, A1.z) < A1.r - 2.5, { at: at(G, A1.x, A1.z), hint: go(at(G, A1.x - 3, A1.z + 7.5)) });
      await S.encounter({ id: 'ch1.boat', arena: { ...A1, y: Y(G, A1.x, A1.z) }, seal: true, waves: [
        { at: 'start', spawns: [H('husk', -9.4, -106.4, 0.5), H('husk', 1.4, -108.2, -0.3), H('husk', 5.2, -100.4, -1.2)] },
        { at: 'cleared', spawns: [H('brute', -2.4, -109.4, 0), H('husk', -12.2, -101.6, 1.3)] },
      ] });
      S.music('explore'); const p = at(G, NICHE.x, NICHE.z, 0.9); S.objective('obj.ch1.diya', { at: p }); use(G, 'ch1.diya', true); await S.until(() => dist(G, NICHE.x, NICHE.z) < 7, { at: p, hint: go(at(G, NICHE.x + 1.5, NICHE.z + 1.6)) }); S.spawnTask(async () => { await S.say('ch1.dad.18'); }); S.spawnTask(() => S.tutorial('tut.diya', () => st.lit.niche, { action: 'interact', max: 30 }));
      await S.interact('ch1.diya'); use(G, 'ch1.diya', false); st.lightNiche(); G.fx?.burst?.('diya_lit', { pos: st.nicheAt }); st.play('bell_small', st.nicheAt, 0.6); G.player?.heal?.(999); // the next beat starts here with its own checkpoint: nothing may come between the lamp and it, or she would have the boat to fight again
    },
  },
  // ------------------------------------------------------------------ up the far bank, towards somebody else's lamps
  {
    id: 'ch1_lamps', checkpoint: { id: 'ch1_diya', pos: [NICHE.x + 2.1, -3, NICHE.z + 1.4], yaw: PI - 0.9 }, pos: [NICHE.x + 2.1, -3, NICHE.z + 1.4], yaw: PI - 0.9, mood: 'ch1_dusk', gives: { form: 'asthi', unlock: ['agni'] },
    setup(S) { stage()?.set({ bone: true, bells: true, fire: 0.5, gate: true, niche: true, coil: true, road: S.resumed === 'ch1_bank' ? 2 : 1 }); use(S.G, 'ch1.diya', false); use(S.G, 'ch1.rest', true); },
    async run(S) {
      const G = S.G, H = (type, x, z, yaw) => ({ type, pos: at(G, x, z), yaw }); stage().road(S.resumed === 'ch1_bank' ? 2 : 1); use(G, 'ch1.rest', true); dusk(S, 2); if (!S.resumed) { S.objective(null); await S.wait(1.5); } G.enemies?.prepare?.({ husk: 4, brute: 1 }); S.objective('obj.ch1.lamps', { at: at(G, LAMPS.pos[0], LAMPS.pos[2], 1) });
      if (S.resumed !== 'ch1_bank') {
        await S.until(() => dist(G, A2.x, A2.z) < A2.r - 2.2, { at: at(G, A2.x, A2.z), hint: go(at(G, A2.x - 3, A2.z + 3)) });
        await S.encounter({ id: 'ch1.bank', arena: { ...A2, y: Y(G, A2.x, A2.z) }, seal: true, waves: [
          { at: 'start', spawns: [H('brute', 11.4, -128.2, 0.1), H('husk', 4.6, -128.6, 0.6)] },
          { at: 'cleared', spawns: [H('husk', 15.6, -117.6, -1.9), H('husk', 16.6, -125.4, -1.2), H('husk', 4.4, -115.6, 2.2)] },
        ] });
        S.music('explore'); stage().road(2); S.checkpoint('ch1_bank', { pos: at(G, 6.5, -130), yaw: PI });
      }
      S.objective('obj.ch1.lamps', { at: at(G, 1, -146, 1) }); S.spawnTask(async () => { await S.until(() => dist(G, LAMPS.pos[0], LAMPS.pos[2]) < LAMPS.r || (G.player?.pos?.z ?? 0) < LAMPS.pos[2] - 3); regard(G, [0, 3, -170], 0.02); await S.say('ch1.ara.08'); }); await S.until(() => (G.player?.pos?.z ?? 0) < END.z + 1, { at: at(G, 0, END.z, 1), hint: go(at(G, 1, END.z - 1)) }); await S.wait(0.4);
    },
  },
];
