// The mid bosses against the real player.js, input, physics, camera, vajra, combat and enemies. The bot only presses buttons (boss-mid-pilot.mjs). Slower than boss-mid.test.mjs, and the one to believe for length and difficulty.
import test from 'node:test'; import assert from 'node:assert/strict'; import { real } from './boss-mid-real.mjs'; import { sim, library } from './player-sim.mjs'; import { TUNE as YANTRA } from '../../src/game/boss/yantra.js';
const PHASES = { shushna: [1, 2], yantra: [1, 2, 3] }, median = (a) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)];
test('a tapped jump, not only a held one, clears the stomp ring', async () => {
  const S = await sim({ combat: 'all', library: await library() }), P = S.P; S.put(0, 0.02, 20); const y = P.pos.y; let up = 0; for (let i = 0; i < 60; i++) { if (i === 0) S.G.input.press('jump'); if (i === 1) S.G.input.release('jump'); S.run(1); if (P.pos.y - y > YANTRA.stomp.h) up++; } assert.ok(up / 60 >= 0.2, `only ${(up / 60).toFixed(2)} s above the ring`);
});
for (const boss of ['shushna', 'yantra']) {
  test(`${boss}: a competent player wins in three to five minutes with the real controls`, async () => {
    const R = []; for (let s = 31; s <= 35; s++) { const r = await real({ boss, seed: s, max: 460 }); delete r.G; R.push(r); } const won = R.filter((r) => r.end?.won), T = won.map((r) => r.end.time ?? r.seconds);
    for (const r of R) { assert.equal(r.nan, 0); assert.ok(r.idle <= 3, `idle ${r.idle}`); assert.ok(r.throws > 0, 'never threw'); assert.deepEqual(r.warns, []); assert.ok(r.far < 24, `got ${r.far.toFixed(0)} m out of the arena`); } for (const r of won) assert.deepEqual(r.phases, PHASES[boss]);
    assert.ok(won.length >= 3, `won ${won.length} of 5`); assert.ok(median(T) > 170 && median(T) < 310, `median ${median(T).toFixed(0)} s of ${T.map((t) => t.toFixed(0))}`);
  });
  test(`${boss}: a player who does nothing loses, and the fight lets go cleanly`, async () => { const r = await real({ boss, seed: 3, bot: 'passive', max: 120 }); assert.equal(r.nan, 0); assert.equal(r.end?.won, false); assert.ok(r.seconds < 60); });
  test(`${boss}: who only steps aside, with the real dodge and a tapped jump, is almost never struck by him`, async () => {
    for (const phase of PHASES[boss]) { let struck = 0, blows = 0; const H = {}; for (const s of [51, 52]) { const r = await real({ boss, phase, seed: s, bot: 'evade', skill: 1, sigma: 0.02, max: 60, onStep(G) { if (G.player.hp < 60) G.player.heal(40); } }); for (const k in r.hurts) if (!/^husk|hot_ground/.test(k)) { struck += r.hurts[k][0]; H[k] = (H[k] || 0) + r.hurts[k][0]; } for (const k in r.attacks) blows += r.attacks[k]; } assert.ok(blows > 25, `only ${blows} blows`); assert.ok(struck <= blows * 0.08, `phase ${phase}: ${struck} of ${blows} ${JSON.stringify(H)}`); }
  });
}
test('shushna: when the fight is lost his husks go too, and the next try begins without them', async () => {
  let most = 0, left = -1; const r = await real({ boss: 'shushna', phase: 2, seed: 7, bot: 'evade', skill: 1, sigma: 0.02, max: 40, onStep(G) { const n = G.enemies.list.filter((e) => e.alive).length; most = Math.max(most, n); if (G.player.hp < 60) G.player.heal(40); } });
  const G = r.G; assert.ok(most >= 2, 'he never summoned'); G.boss.clear(); for (let i = 0; i < 30; i++) G.enemies.fixedUpdate?.(1 / 60); left = G.enemies.list.filter((e) => e.alive).length; assert.equal(left, 0);
});
