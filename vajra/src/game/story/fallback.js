// Stand-in beats, used for a chapter whose file has none yet (or does not load). Plain: where to go, what she receives, the boss of the place. They only use layout.js, so the game can always be walked from the
// ashram to the credits. The real story is in src/world/chapters/chN.js.
import { pathPoint, SPAWNS, SUMMIT, ZONES, TEMPLE } from '../../world/layout.js';

const on = (path, u) => { const p = pathPoint(path, u); return { pos: [p.x, p.y, p.z], r: 6, h: 9 }; };
const along = async (S, path, us = [0.25, 0.5, 0.75, 1]) => { for (const u of us) { const p = on(path, u); S.objective(`obj.${S.beat.id}`, { at: p.pos }); await S.reach(p); } };
const B = ZONES.baori, rim = B.half + 4;

const LISTS = {
  1: () => [
    { id: 'ch1_wake', checkpoint: 'ch1_start', pos: SPAWNS[1].pos, yaw: SPAWNS[1].yaw, async run(S) { await S.cine('prologue'); S.objective('obj.ch1_wake', { at: [0, 0, 0] }); await S.reach({ pos: [0, 0, 4], r: 6 }); S.give('asthi'); S.unlock('agni'); } },
    { id: 'ch1_riverbed', async run(S) { S.objective('obj.ch1_riverbed'); await along(S, 'riverbed'); } },
  ],
  2: () => [
    { id: 'ch2_rim', checkpoint: 'ch2_start', pos: SPAWNS[2].pos, yaw: SPAWNS[2].yaw, async run(S) { for (const pos of [[rim * 0.7, 0, B.z + rim], [rim, 0, B.z + rim * 0.6], [rim, 0, B.z - rim * 0.6], [rim * 0.5, 0, B.z - rim]]) { S.objective('obj.ch2_rim', { at: pos }); await S.reach({ pos, r: 5, h: 9 }); } S.unlock('varuna'); } },
    { id: 'ch2_avenue', async run(S) { await along(S, 'avenue', [0.1, 0.4]); } },
  ],
  3: () => [
    { id: 'ch3_gate', checkpoint: 'ch3_start', pos: SPAWNS[3].pos, yaw: SPAWNS[3].yaw, async run(S) { await along(S, 'avenue', [1]); S.objective('obj.ch3_gate', { at: SPAWNS.templeCourt.pos }); await S.reach({ pos: SPAWNS.templeCourt.pos, r: 6, h: 9 }); } },
    { id: 'ch3_guardian', checkpoint: 'templeCourt', async run(S) { const A = TEMPLE.guardianArena; S.objective('obj.ch3_guardian'); await S.boss('yantra', { arena: { shape: 'circle', x: A.x, y: 12, z: A.z, r: A.r } }); } },
    { id: 'ch3_forge', checkpoint: 'ch3_forge_door', pos: [0, 12, -330], yaw: Math.PI, async run(S) { S.give('vajra'); S.unlock('vayu'); S.unlock('rudra'); S.objective('obj.ch3_forge', { at: TEMPLE.northGate }); await S.reach({ pos: TEMPLE.northGate, r: 9, h: 9 }); } },
  ],
  4: () => [
    { id: 'ch4_stair', checkpoint: 'ch4_start', pos: SPAWNS[4].pos, yaw: SPAWNS[4].yaw, async run(S) { await along(S, 'windstair', [0.17, 0.34, 0.5, 0.67, 0.84, 1]); } },
    { id: 'ch4_vritra', checkpoint: 'summit', pos: SPAWNS.summit.pos, yaw: SPAWNS.summit.yaw, mood: 'ch4_storm', async run(S) { S.objective('obj.ch4_vritra'); await S.boss('vritra', { arena: { shape: 'circle', x: ZONES.summit.x, y: ZONES.summit.y, z: ZONES.summit.z, r: SUMMIT.ringOuter } }); } },
    { id: 'ch4_release', async run(S) { S.objective(null); S.mood('ch4_release', 4); S.G.world?.regrow?.(1, 6); await S.wait(6); } },
  ],
};
export const fallback = (ch) => (LISTS[ch] ? LISTS[ch]() : []);
