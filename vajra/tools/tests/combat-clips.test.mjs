// The moves with the animation library and timings that ship (assets/models/anim_humanoid.glb, anim_events.json). Skipped while they are not there.
import test from 'node:test'; import assert from 'node:assert/strict'; import { sim, V } from './combat-sim.mjs';
const have = !!(await sim({ real: true })), opt = { skip: !have }, mk = (o) => sim({ form: 'vajra', real: true, ...o });
const tap = (S, b, n, dt) => { S.press(b); S.run(1, null, dt); S.release(); S.sec(n, null, dt); };
test('shipped clips: L1 L2 L3 each land once, near and far, to either side, at 60 and 20 frames', opt, async () => {
  for (const dt of [1 / 60, 1 / 20]) for (const r of [1.2, 2.1]) for (const side of [-30, 0, 30]) { const S = await mk(), a = Math.PI + side * Math.PI / 180, L = []; S.put(0, 0); const d = S.dummy(Math.sin(a) * r, Math.cos(a) * r, { hp: 1e4, poise: 1e4, weight: 5, superArmour: true }); S.G.events.on('combat:hit', (h) => { if (h.target === d) L.push(h.kind); }); tap(S, 'light', 0.45, dt); tap(S, 'light', 0.45, dt); tap(S, 'light', 1.5, dt); assert.deepEqual(L, ['L1', 'L2', 'L3'], `r ${r} side ${side} dt ${dt}`); }
});
test('shipped clips: heavy, finisher, throw, tear, catch and the three invocations all reach', opt, async () => {
  let S = await mk(), d; const fresh = async (z, o) => { S = await mk(); for (const id of ['agni', 'varuna', 'vayu']) S.A.unlock(id); S.put(0, 0); d = S.dummy(0, z, { hp: 1e4, poise: 1e4, ...o }); };
  await fresh(-1.7); tap(S, 'heavy', 1.6); assert.ok(d.hp < 1e4, 'heavy');
  await fresh(-1.6, { hp: 60, poise: 20 }); S.C.hit(d, { team: 'player', dmg: 1, poise: 80, source: S.P }); S.run(4); S.press('heavy'); S.run(1); S.release(); S.run(3); assert.equal(S.C.debugState().exec, true, 'a staggered husk is finished, not charged at'); S.sec(1.6); assert.equal(d.alive, false);
  await fresh(-9); S.hold('aim'); for (let i = 0; i < 4; i++) { S.sec(0.2); const c = S.G.camera.position, x = d.pos.x - c.x, y = d.pos.y + 1.1 - c.y, z = d.pos.z - c.z; S.G.cam.look(Math.atan2(x, z), Math.atan2(y, Math.hypot(x, z))); } S.sec(0.1); assert.equal(S.V.aim.target, d, 'the reticle is on him'); S.press('light'); S.run(1); S.hold('aim'); assert.ok(S.until(() => S.V.state === 'flight', 1.5) >= 0, 'released'); S.until(() => S.V.state !== 'flight', 2); assert.equal(S.V.state, 'stuck'); assert.equal(S.V.host, d); const hp = d.hp; S.release(); S.sec(0.3); tap(S, 'recall', 0.01); S.until(() => S.V.state === 'hand', 2); assert.equal(S.V.state, 'hand'); assert.ok(d.hp < hp);
  for (const id of ['agni', 'varuna', 'vayu']) { await fresh(-4); S.P.tejas = 100; assert.equal(S.A.cast(id, { dir: V(0, 0, -1) }), true); S.sec(2); assert.ok(d.hp < 1e4, id); }
});
