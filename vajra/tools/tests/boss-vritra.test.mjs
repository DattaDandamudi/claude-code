// The last boss, played to the end by bots against the real combat, player and vajra code. See boss-vritra-sim.mjs for the model and for running single fights by hand.
import test from 'node:test'; import assert from 'node:assert/strict'; import * as THREE from 'three';
import { run } from './boss-vritra-sim.mjs';
import Spine, { LEN, RING, girth } from '../../src/game/boss/vritra/spine.js';
import { coilPath, createDistantCoil } from '../../src/game/boss/vritra/distant.js';

const clean = (r) => { assert.equal(r.nan, 0, 'NaN in the simulation'); assert.ok(r.out < 33, 'player left the ring: ' + r.out); assert.ok(r.low > 59, 'player fell through: ' + r.low); };

test('spine: the body keeps its length, follows the head without corners and never goes through the floor of the ring', () => {
  const S = new Spine({ floorAt: () => RING.y }); S.reset(); const H = new THREE.Vector3(), D = new THREE.Vector3(0, 0, -1); let worst = 0;
  for (let i = 0; i < 900; i++) { const a = -2 + i * 0.002; H.set(RING.x + Math.cos(a + 0.6) * 27, RING.y + 12 + 6 * Math.sin(i * 0.02), RING.z + Math.sin(a + 0.6) * 27); S.theta = a; S.step(1 / 60, H, D); for (let k = 3; k < S.p.length; k += 3) { const l = Math.hypot(S.p[k] - S.p[k - 3], S.p[k + 1] - S.p[k - 2], S.p[k + 2] - S.p[k - 1]); assert.ok(Number.isFinite(l)); if (i > 60) worst = Math.max(worst, Math.abs(l - 2)); } }
  assert.ok(worst < 0.5, 'a segment stretched by ' + worst.toFixed(2)); assert.ok(girth(LEN) < 0.7 && girth(60) > 2.8);
});
test('normal: most runs of a competent player are decided by him, and a won fight goes all the way through the release', async () => {
  let won = 0; for (const seed of [1, 4, 5, 6]) { const r = await run({ seed, max: 480 }); clean(r); assert.ok(r.won || r.died, `seed ${seed}: neither won nor died, stuck in ${r.state} phase ${r.phases}`); if (r.won) { won++; assert.deepEqual(r.phases, [1, 2, 3]); for (const e of ['vritra:sandhya', 'vritra:release', 'world:rain', 'boss:end', 'checkpoint']) assert.ok(r.ev[e], 'missing event ' + e); assert.equal(r.regrown, 1); assert.ok(r.moods.includes('ch4_sandhya') && r.moods.includes('ch4_release')); assert.ok(r.time > 90 && r.time < 480); } } assert.ok(won >= 2, `won ${won} of 4`);
});
test('story difficulty is there to be finished', async () => { for (const seed of [2, 6]) { const r = await run({ seed, diff: 'katha', max: 480 }); clean(r); assert.ok(r.won, `seed ${seed} ${r.state} phase ${r.phases} me ${r.me}`); } });
test('every blow is announced, and lands when it says it will', async () => {
  const told = new Map(); let n = 0, worst = 0, wired = false; const r = await run({ bot: 'idle', seed: 9, max: 75, god: true, onStep(S, B) { if (wired) return; wired = true; S.G.events.on('enemy:telegraph', (e) => { if (e.boss) told.set(e.kind, B.time + e.time); }); const h = B.hit; B.hit = function (A, d) { const q = h.call(this, A, d); if (['lunge', 'horn', 'slam', 'coil'].includes(A.name) && q && !q.ignored && !A._seen) { A._seen = 1; n++; assert.ok(told.has(A.name), A.name + ' came without a warning'); worst = Math.max(worst, told.get(A.name) - this.time); } return q; }; } }); clean(r); assert.ok(n > 1, 'nothing touched a standing player in 75 s'); assert.ok(worst < 0.16, `struck ${worst.toFixed(2)} s before the announced moment`);
});
test('nobody is ever stuck: a player who does nothing still sees him act', async () => { for (const phase of [1, 2]) { const r = await run({ bot: 'idle', phase, seed: 3, max: 70, god: true }); clean(r); assert.ok(r.stats.maxIdle < 7, `phase ${phase}: ${r.stats.maxIdle.toFixed(1)} s without doing anything`); } });
test('the climb: once in the fight, up his neck while the fangs hold; it opens a wound and always puts her back on the ring', async () => {
  let rides = 0; for (const seed of [2, 3]) { let on = null, before = 0, high = 0; const r = await run({ seed, max: 110, god: true, onStep(S, B) { const P = S.P; if (B.ride && !on) { on = 1; before = B.opened; rides++; assert.ok(B.lodged); } if (B.ride) high = Math.max(high, P.pos.y - RING.y); if (on === 1 && !B.ride) { on = 2; assert.ok(B.opened > before || B.phase > 1, 'the climb opened nothing'); assert.ok(high > 5, 'never got up there'); assert.ok(Math.hypot(P.pos.x - RING.x, P.pos.z - RING.z) < 31 && Math.abs(P.pos.y - RING.y) < 0.5, 'left at ' + P.pos.toArray()); assert.equal(P.control, true); } } }); clean(r); assert.notEqual(on, 1, 'still up there'); } assert.ok(rides >= 1, 'nobody climbed');
});
test('the last throw can be missed and tried again', async () => { const r = await run({ phase: 3, seed: 2, max: 260, short: 2, god: true }); clean(r); assert.ok(r.won, `stuck in ${r.state}`); assert.ok(r.ev['boss:end'] === 1); });
test('the last phase has no way to lose: an idle player just stands there in the light', async () => { const r = await run({ bot: 'idle', phase: 3, seed: 2, max: 90 }); clean(r); assert.ok(!r.died && r.me === 100, 'hurt in the last phase'); assert.equal(r.state, 'fight'); });
test('frame cost: at most 6 body draws and 350k triangles, and he takes everything with him when he goes', async () => {
  let most = 0, draws = 0, B0 = null, S0 = null; const r = await run({ seed: 4, max: 60, god: true, onStep(S, B, i) { S0 = S; B0 = B; if (i % 20) return; B.update(1 / 60); most = Math.max(most, B.body.stats.triangles); draws = B.body.meshes.filter((m) => m.geometry.instanceCount > 0).length + 1; } }); clean(r); assert.ok(most > 20000 && most < 350000, 'triangles ' + most); assert.ok(draws <= 6);
  const names = () => { const o = []; S0.G.scene?.traverse?.((q) => { if (/^vritra/.test(q.name)) o.push(q.name); }); return o; }; B0.dispose(); assert.deepEqual(names(), [], 'left in the scene');
});
test('distant coil: lies on the three horns, moves, and is one draw', () => {
  const H = (x, z) => 40 + [[-150, -690, 235, 190], [5, -780, 300, 230], [165, -700, 220, 185]].reduce((m, [a, b, h, r]) => Math.max(m, h * Math.exp(-3.2 * Math.hypot(x - a, z - b) / r)), 0), P = coilPath(H); assert.ok(P.length > 120 && P.length < 420, 'rings ' + P.length); for (const q of P) assert.ok(q.p.every(Number.isFinite));
  const on = {}, scene = new THREE.Scene(), c = createDistantCoil({ scene, events: { on: (k, f) => { on[k] = f; return () => delete on[k]; } } }, { heightAt: H }); assert.equal(scene.children.length, 1); assert.ok(c.object.geometry.index.count / 3 < 14000); const u = () => c.object.material.userData; void u; for (let i = 0; i < 60; i++) c.update(1 / 60); on['boss:start']({ id: 'shushna' }); assert.equal(c.visible, true); on['boss:start']({ id: 'vritra' }); assert.equal(c.visible, false); c.dispose(); assert.equal(scene.children.length, 0); assert.equal(Object.keys(on).length, 0);
});

test('the camera never stands inside him, also when a coil comes down on it', { timeout: 120000 }, async () => {
  const N = {}; let n = 0, worst = 9; const r = await run({ seed: 2, skill: 0.7, sigma: 0.09, parry: 0.15, max: 45, god: true, onStep: (S, B) => { if (B.ride || S.G.camOverride) return; const p = S.G.camera.position; B.spine.nearest(p.x, p.y, p.z, 0, LEN, N); worst = Math.min(worst, N.d - B.spine.girth(N.s)); n++; } }); clean(r); assert.ok(n > 2000, 'frames ' + n); assert.ok(r.stats.attacks.coil > 0, 'a coil came down'); assert.ok(worst > 0.2, `${worst.toFixed(2)} m from his skin`);
});
