// What happens in chapter 3. Lines and goals are keys from docs/SCRIPT.md. Every beat sets state instead of switching it, so it can run again after a death and can be started cold.
// The cinematics belong to src/cinematics. Where one is missing the beat says its lines itself, so the story is never silent.
import { AV, COURT, HALL, MANDAPA, FORGE, REAR, ctx, bayZ } from './plan.js';

const PI = Math.PI, stage = () => ctx.stage;
const V = (G, p) => new G.THREE.Vector3(...p);
/** Play a sequence; if there is none of that name yet, tell it in place. */
async function cine(S, id, told) { const C = S.G.cine, has = C?.play && (C.has ? C.has(id) : C.sequences ? !!C.sequences[id] || !!C.sequences.get?.(id) : true); const r = has ? await S.cine(id) : null; if (!has || r?.missing) await told?.(); return !!has && !r?.missing; }
const stroke = (S) => { const n = stage().strokes; return S.until(() => stage().strokes > n || !stage().hammerOn, { max: 5, hint: 'wait' }); };
const arenaCourt = { x: 0, y: COURT.y, z: -307, r: 14 };

export const beats = [
  // ------------------------------------------------------------------ the avenue: somebody is hammering
  {
    id: 'ch3_gate', checkpoint: { id: 'ch3_start', pos: AV.start, yaw: PI }, pos: AV.start, yaw: PI, gives: {},
    setup(S) { stage()?.set({}); },
    async run(S) {
      const G = S.G, t = AV.terrace, [, ty] = [0, t.y]; G.enemies?.prepare?.({ husk: 4, brute: 1, spitter: 2 }); S.music('explore');
      if (S.resumed !== 'ch3_terrace') {
        if (S.resumed !== 'ch3_stair') {
        S.G.cam?.look?.(PI, 0.17); // the chapter opens on the tower and the moon, not on the stairs
        S.objective('obj.ch3.avenue', { at: [0, ty, -240] }); if (!S.resumed || S.fresh) await cine(S, 'gopuram_reveal'); S.objective('obj.ch3.avenue', { at: [0, ty, -240] });
        const talk = S.spawnTask(async () => { await S.reach('ch3.pair3'); await stroke(S); await S.say('ch3.dad.01'); await S.say('ch3.ara.01'); await stroke(S); await S.say('ch3.dad.02'); });
        await S.reach('ch3.terrace'); await S.first(talk, S.wait(9)); S.checkpoint('ch3_stair', { pos: [0, ty, -241.5], yaw: PI }); // the joke lands before the first husk stands up
        }
        await S.encounter({ id: 'ch3_terrace', arena: AV.arena, seal: true, waves: [
          { at: 'start', spawns: [{ type: 'husk', pos: [-4.2, ty, -248.6], yaw: 0 }, { type: 'husk', pos: [3.6, ty, -247.2], yaw: 0 }, { type: 'spitter', pos: [0.5, ty, -251.3], yaw: 0 }] },
          { at: 'cleared', spawns: [{ type: 'brute', pos: [0, ty, -250.4], yaw: 0 }, { type: 'spitter', pos: [-7.6, ty, -246.6], yaw: 1.2 }, { type: 'husk', pos: [6.8, ty, -246.4], yaw: -1 }] },
        ] });
        S.checkpoint('ch3_terrace', { pos: [0, ty, -245.5], yaw: PI });
      }
      S.music('explore'); S.objective('obj.ch3_gate', { at: [0, AV.top.y, -268] }); await S.reach('ch3.court');
    },
  },
  // ------------------------------------------------------------------ the half-made halls: throw past it, call it home through it
  {
    id: 'ch3_bells', checkpoint: { id: 'ch3_court', pos: [0, COURT.y, -280.5], yaw: PI }, pos: [0, COURT.y, -280.5], yaw: PI, gives: {},
    setup(S) { const one = S.resumed === 'ch3_bell' || S.resumed === 'ch3_rung' ? S.flag('ch3.bell') : null; stage()?.set({ bells: one === 0 ? [true, false] : one === 1 ? [false, true] : false }); dormant(S); },
    async run(S) {
      const G = S.G, st = stage(); G.enemies?.prepare?.({ husk: 4, spitter: 1 }); S.music('explore'); dormant(S);
      if (!S.resumed) { S.objective('obj.ch3.court', { at: [0, COURT.y, -299] }); await S.reach('ch3.court.mid'); S.flag('ch3.bell', null); }
      // what the two of them say about the bronzes, in whichever hall she walks first
      S.spawnTask(async () => { if (S.flag('ch3.faces')) return; await S.first(S.reach('ch3.third.0'), S.reach('ch3.third.1')); if (S.fast) return; S.flag('ch3.faces', true); await S.say('ch3.ara.02'); await S.say('ch3.dad.03'); });
      const teach = S.spawnTask(async () => { if (S.flag('ch3.through')) return; await S.first(S.reach('ch3.bell.0'), S.reach('ch3.bell.1')); S.flag('ch3.through', true); S.spawnTask(() => S.say('ch3.dad.04')); await S.tutorial('tut.through', () => st.rungCount() > 0, {}); });
      const woken = async () => { // the sound wakes what is lying in the court
        const y = COURT.y; S.objective('obj.ch3.bells.n', { at: [0, y, -309], n: 1, total: 2 }); await S.until(() => { const p = G.player?.pos; return !p || (Math.abs(p.x) < 16.5 && p.z < -290 && p.z > -330); }, { at: [0, y, -309], hint: 'go:0,12,-309' });
        await S.encounter({ id: 'ch3_court', arena: arenaCourt, seal: true, waves: [{ at: 'start', spawns: [{ type: 'husk', pos: [-5, y, -300.5], yaw: PI }, { type: 'husk', pos: [5.5, y, -301], yaw: PI }, { type: 'husk', pos: [0, y, -314.5], yaw: 0 }] }, { at: 'cleared', spawns: [{ type: 'husk', pos: [-7, y, -312], yaw: 0.6 }, { type: 'husk', pos: [7, y, -312], yaw: -0.6 }, { type: 'spitter', pos: [0, y, -298], yaw: PI }] }] });
        S.music('explore'); S.checkpoint('ch3_bell', { pos: [0, y, -309], yaw: S.flag('ch3.bell') ? PI / 2 * -1 : PI / 2 });
      };
      if (S.resumed === 'ch3_rung') await woken();
      while (st.rungCount() < 2) {
        const n = st.rungCount(), P = G.player?.pos, left = st.bells.filter((b) => !b.rung).sort((a, b) => Math.abs(a.x - (P?.x ?? 0)) - Math.abs(b.x - (P?.x ?? 0))), B = left[0], door = [B.s * HALL.stand[0], HALL.y, HALL.stand[1]], way = [B.s * 24, HALL.y, bayZ(HALL.stairs[0])], within = () => { const p = G.player?.pos; return !p || (Math.abs(p.x) > 21.4 && p.y > HALL.y - 0.3); }, key = n ? 'obj.ch3.bells.n' : 'obj.ch3.bells';
        if (!within()) { S.objective(key, { at: way, n, total: 2 }); await S.until(within, { at: way, hint: `go:${way.map((v) => v.toFixed(1))}` }); } S.objective(key, { at: door, n, total: 2 }); // first the steps, then the length of the hall
        const near = () => st.rungCount() > n || left.some((b) => { const p = G.player?.pos; return p && Math.hypot(p.x - b.s * HALL.stand[0], p.z - HALL.stand[1]) < 1.3; });
        await S.until(near, { at: door, hint: `go:${door.map((v) => v.toFixed(1))}` }); const C = left.find((b) => { const p = G.player?.pos; return p && Math.abs(p.x - b.x) < 9; }) || B;
        const past = (c) => { const p = G.player?.pos || { x: c.x, z: HALL.stand[1] }, k = (p.z + 338) / Math.max(1, p.z - c.pos.z); return `aim:${(p.x + (c.x - c.s * 1.4 - p.x) * k).toFixed(2)},${(c.pos.y + 1).toFixed(2)},-338`; }; // a clear hand's breadth beside the bronze, from wherever she stands
        // the way a hand (or the bot) does it: stand in front, throw past the lip, call it home
        for (let i = 0; i < 40 && st.rungCount() === n && !S.fast; i++) { if (await S.until(() => st.rungCount() > n || G.vajra?.state === 'stuck', { max: 12, at: [C.x, C.pos.y + 1, C.z], hint: past(C) })) { if (st.rungCount() === n) await S.until(() => st.rungCount() > n || G.vajra?.state !== 'stuck', { max: 8, at: [C.x, C.pos.y + 1, C.z], hint: 'recall' }); } }
        if (st.rungCount() === n) st.ring(C.w); S.flag('ch3.bell', C.w);
        if (n === 0) { S.checkpoint('ch3_rung', { pos: [C.s * 26.6, HALL.y, -324], yaw: C.w ? -PI / 2 : PI / 2 }); await woken(); }
      }
      S.objective('obj.ch3.guardian', { at: [0, COURT.y, -322] }); void teach;
      await S.until(() => { const p = G.player?.pos; return !p || (Math.abs(p.x) < 15 && p.z < -290 && p.z > -327); }, { at: [0, COURT.y, -309], hint: 'go:0,12,-309' });
    },
  },
  // ------------------------------------------------------------------ the doorkeeper: it is not hostile, it has a job
  {
    id: 'ch3_guardian', checkpoint: { id: 'ch3_guardian', pos: [0, COURT.y, -298], yaw: PI }, pos: [0, COURT.y, -298], yaw: PI, gives: {},
    setup(S) { stage()?.set({ bells: true }); dormant(S); },
    async run(S) {
      const G = S.G, A = COURT.arena; S.objective('obj.ch3.guardian', { at: [0, COURT.y, -320] }); dormant(S);
      if (!S.resumed) await cine(S, 'yantra_intro', async () => { await S.say('yantra.halt'); await S.say('ch3.ara.03'); await S.say('yantra.weigh'); });
      let hit = false; S.on('boss:outro', (e) => { if (e?.stage === 'bow') hit = true; }); const bow = S.spawnTask(async () => { await S.until(() => hit, { hint: 'wait' }); await S.say('yantra.true'); });
      await S.boss('yantra', { arena: A, gate: [0, MANDAPA.z0], intro: false }); hit = true; S.music('explore'); await S.first(bow, S.wait(7)); stage().setGate('mandapa', true, S.fast ? 0 : 4);
      S.objective('obj.ch3.forge', { at: [0, MANDAPA.y, -343] }); await S.reach('ch3.mandapa');
    },
  },
  // ------------------------------------------------------------------ the forge, where the sanctum should be
  {
    id: 'ch3_tvashtr', checkpoint: { id: 'ch3_forge', pos: [0, MANDAPA.y, -343.5], yaw: PI }, pos: [0, MANDAPA.y, -343.5], yaw: PI, gives: { form: 'vajra', unlock: ['vayu'] },
    setup(S) { S.G.boss?.clear?.(); stage()?.set({ bells: true, gate: true }); },
    async run(S) {
      const G = S.G, st = stage(), an = [FORGE.anvil[0], FORGE.y + 1, FORGE.anvil[1]]; S.music('explore'); S.objective('obj.ch3.forge', { at: [0, FORGE.y, -360] }); await S.reach('ch3.forge');
      S.objective('obj.ch3.ask', { at: 'ch3.ask' }); await S.interact('ch3.ask'); S.objective(null); S.music('silence');
      await cine(S, 'tvashtr_confession', async () => {
        const say = async (k, gap = 0.4) => { await S.say(k); await S.wait(gap); }; G.render?.cam?.look?.([0, FORGE.y + 6, FORGE.face], 3);
        await say('ch3.tva.01', 1.5); await say('ch3.tva.02', 1.8); await say('ch3.tva.03', 1.4); await say('ch3.tva.04', 2); await say('ch3.ara.04', 0.8); st.hammer(false); await say('ch3.tva.05', 1.2); await say('ch3.tva.06', 2); await say('ch3.ara.05', 0.6); await say('ch3.dad.05', 2); await say('ch3.dad.06', 1);
      });
      st.hammer(false);
      const lay = () => { if (!S.fast && G.vajra?.form !== 'none' && G.vajra?.state !== 'stuck') G.vajra?.drop?.(V(G, [an[0], FORGE.y + 0.97, an[2]]), V(G, [0, 1, 0])); }; lay(); // the bone lies on the anvil
      const played = await cine(S, 'reforge', async () => { // three blows; his terms between them
        for (let i = 1; i <= 3; i++) { await S.wait(i === 1 ? 1.5 : 2.2); lay(); st.blow(i); if (i === 1) { await S.wait(1.2); await S.say('ch3.tva.07'); } if (i === 3) { S.give('vajra'); await S.wait(2.4); await S.say('ch3.tva.08'); } }
      });
      if (played) st.blown(); S.give('vajra'); lay(); st.forged = true; S.music('forge', { fade: 3 });
      S.objective('obj.ch3.take', { at: 'ch3.take' }); await S.first(S.interact('ch3.take'), S.until(() => G.vajra?.state === 'hand' && !S.fast, { hint: 'use:ch3.take' })); if (G.vajra?.state === 'stuck') G.vajra.recall?.(); G.world.triggers?.uses?.get('ch3.take')?.enable?.(false); S.objective(null); S.sfx('vajra_reforged', { pos: V(G, an) }); S.unlock('vayu'); G.player?.heal?.(999); S.spawnTask(() => S.say('ch3.tva.09')); st.hammer(true);
    },
  },
  // ------------------------------------------------------------------ what it does now, and then the quiet
  {
    id: 'ch3_forge', checkpoint: { id: 'ch3_reforged', pos: [-9.5, MANDAPA.y, -350.4], yaw: -PI / 2 }, pos: [-9.5, MANDAPA.y, -350.4], yaw: -PI / 2, gives: { form: 'vajra', unlock: ['vayu', 'rudra'] },
    setup(S) { const st = stage(); st?.set({ bells: true, gate: true, porch: true }); if (st) st.forged = true; },
    async run(S) {
      const G = S.G, st = stage(), A = REAR.arena, y = A.y; st.forged = true; G.enemies?.prepare?.({ husk: 8, brute: 1, spitter: 2 }); st.setGate('porch', true, S.fast || S.resumed ? 0 : 3);
      if (S.resumed !== 'ch3_quiet') { S.music('forge', { fade: 3 }); // his hammers go with her to the porch; the fight takes over there
        S.objective('obj.ch3.leave', { at: [-15.6, MANDAPA.y, -350.4] }); await S.first(S.reach('ch3.porch'), S.reach('ch3.rear')); S.objective('obj.ch3.leave', { at: [A.x, y, -356] }); await S.reach('ch3.rear'); S.unlock('rudra'); G.player?.addTejas?.(100); let wind = false, storm = false, over = false; S.on('astra:cast', (e) => { if (e?.id === 'vayu') wind = true; }); S.on('rudra:start', () => { storm = true; });
        S.spawnTask(async () => { await S.wait(2.5); await S.tutorial('tut.vayu', () => wind || over, { action: 'astra:vayu', max: 25 });
          // the wind first, it is the new thing in her hand; then the storm, when it is full
          await S.until(() => over || (G.player?.ojas ?? 0) >= (G.player?.maxOjas ?? 100) - 0.5, { max: 180, hint: 'wait' }); if (!over) await S.tutorial('tut.rudra', () => storm || over, { action: 'rudra', max: 20 }); });
        const ring = (n, r, a0, type = 'husk') => Array.from({ length: n }, (_, i) => { const a = a0 + i / n * PI * 2; return { type, pos: [A.x + Math.sin(a) * r, y, A.z + Math.cos(a) * r], yaw: a + PI }; });
        // this one is the reward, not the exam: every wave she clears gives back breath and fire, and the storm is hers by the second
        S.on('encounter:wave', (e) => { if (e?.id !== 'ch3_rear' || !e.wave) return; const P = G.player; P?.heal?.(45); P?.addTejas?.(100); P?.addOjas?.(e.wave === 1 ? 60 : 200); });
        S.objective(null); /* the gate is shut until they lie still: nothing on the screen sends her there */ await S.encounter({ id: 'ch3_rear', arena: A, seal: true, waves: [{ at: 'start', spawns: ring(4, 7, 0.3) }, { at: 'cleared', spawns: [...ring(5, 7.5, 1.1), { type: 'spitter', pos: [A.x - 7.5, y, A.z - 5], yaw: 1 }] }, { at: 'cleared', spawns: [{ type: 'brute', pos: [A.x, y, A.z - 7.5], yaw: 0 }, ...ring(3, 7.5, 0.8)] }] });
        over = true; S.checkpoint('ch3_quiet', { pos: [-22, y, -370], yaw: PI });
      }
      S.music('explore'); S.objective('obj.ch3_forge', { at: [-6, y, -379] }); await S.reach('ch3.gatecourt'); await stroke(S); st.hammer(false); // one last blow, and then nothing
      S.objective('obj.ch3_forge', { at: [0, 12, -384] }); S.spawnTask(async () => { await S.wait(4); await S.say('ch3.ara.06'); }); await S.all(S.reach('ch3.north'), S.wait(6.8));
    },
  },
];
/** The doorkeeper as a statue before the door, until both rivers of slag have reached his feet. */
function dormant(S) { const G = S.G; if (!G.boss?.prepare || G.boss.fighting || S.fast) return; G.boss.prepare('yantra', { arena: COURT.arena, pos: [0, COURT.y, -327.5], yaw: 0 }).catch((e) => { if (e?.name !== 'Abort') console.warn('[ch3] yantra', e.message); }); }
