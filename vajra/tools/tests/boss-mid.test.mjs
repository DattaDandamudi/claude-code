// The two mid bosses, played by bots against the real combat rules. See boss-mid-sim.mjs for the model and for running single fights by hand.
import test from 'node:test'; import assert from 'node:assert/strict'; import * as THREE from 'three';
import { run } from './boss-mid-sim.mjs';
import { Script, Selector, Arena, Rig, pose, makeSkeleton, segNear } from '../../src/game/boss/common.js';

const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length, PHASES = { shushna: [1, 2], yantra: [1, 2, 3] };

test('script: waits are exact, nested generators, switch from inside, finally runs', () => {
  const S = new Script(), log = []; let t = 0, done = 0; function* inner() { yield 0.1; log.push(['in', t]); } S.run((function* () { try { yield 0.25; log.push(['a', t]); yield* inner(); yield inner(); yield () => t > 1; log.push(['u', t]); S.run((function* () { log.push(['b', t]); })(), 'b'); yield 5; log.push(['never', t]); } finally { done++; } })(), 'a');
  for (let i = 0; i < 120; i++) { t += 1 / 60; S.tick(1 / 60); } assert.deepEqual(log.map((l) => l[0]), ['a', 'in', 'in', 'u', 'b']); assert.ok(Math.abs(log[0][1] - 0.25) < 0.02); assert.equal(done, 1); assert.equal(S.running, false);
});
test('selector: respects range, cooldown and phase, and does not repeat itself', () => {
  let s = 1; const rng = () => (s = (s * 16807) % 2147483647) / 2147483647, S = new Selector([{ id: 'a', max: 4 }, { id: 'b', max: 4, cd: 5 }, { id: 'c', min: 6 }, { id: 'd', phase: [2], max: 9 }], rng); const n = {}; let row = 0, worst = 0, last = null; for (let i = 0; i < 400; i++) { const m = S.pick({ dist: 3, phase: 1 }, i); assert.ok('ab'.includes(m.id)); n[m.id] = (n[m.id] || 0) + 1; S.used(m.id, i); row = m.id === last ? row + 1 : 1; last = m.id; worst = Math.max(worst, row); } assert.ok(n.b > 40 && n.b <= 80); assert.equal(S.pick({ dist: 9, phase: 1 }, 999).id, 'c');
});
test('arena: clamps, keeps out of the pool, and finds a way round it', () => {
  const A = new Arena({ shape: 'square', half: 15, hole: 8, pillars: [[10.4, 10.4, 0.6]] }), p = { x: 30, y: 0, z: 2 }, o = {}; assert.ok(A.clamp(p, 1) > 0); assert.equal(p.x, 14); const q = { x: 0, y: 0, z: -11 }; const h = 1 / 60; for (let i = 0; i < 60 * 14; i++) { A.steer(q, { x: 0, z: 11 }, 1, o); if (o.dist < 0.5) break; q.x += o.x * 4 * h; q.z += o.z * 4 * h; A.solid(q, 1); } assert.ok(Math.hypot(q.x, q.z - 11) < 0.7, `got stuck at ${q.x.toFixed(1)}, ${q.z.toFixed(1)}`);
});
test('rig: bones land where the solver says, feet on the floor, no NaN in any pose', () => {
  const sk = makeSkeleton(), R = new Rig(sk.root), v = new THREE.Vector3(), w = new THREE.Vector3(); assert.ok(R.ok); let s = 5; const r = () => ((s = (s * 16807) % 2147483647) / 2147483647) * 2 - 1; const P = new THREE.Vector3(); for (let n = 0; n < 60; n++) { R.to(pose({ hip: [r() * 0.1, r() * 0.3 - 0.2, r() * 0.2], sp: [r() * 60, r() * 50, r() * 10], R: [r(), r(), r()], L: [r(), r(), r()], sR: 1 + Math.abs(r()) }), 0.1); for (let i = 0; i < 12; i++) { P.x += r() * 0.05; P.z += 0.03; R.step(1 / 60, P, n * 0.1); } R.solve(1); sk.root.updateMatrixWorld(true); for (const k of ['haR', 'haL', 'ftR', 'ftL', 'hd']) { v.setFromMatrixPosition(R.b[k].bone.matrixWorld); R.joint(k, w); assert.ok(v.distanceTo(w) < 2e-3, `${k} off by ${v.distanceTo(w)}`); } assert.ok(R.b.ftR.p.y > 0.05 && R.b.ftR.p.y < 0.5); }
});
test('segNear agrees with brute force', () => { let s = 9; const r = () => ((s = (s * 16807) % 2147483647) / 2147483647) * 4 - 2; const V = () => new THREE.Vector3(r(), r(), r()); for (let n = 0; n < 200; n++) { const a = V(), b = V(), p = V(); let m = 1e9; for (let i = 0; i <= 60; i++) for (let j = 0; j <= 60; j++) { const x = a.x + (b.x - a.x) * i / 60, y = a.y + (b.y - a.y) * i / 60, z = a.z + (b.z - a.z) * i / 60; m = Math.min(m, Math.hypot(x - p.x, y - (p.y + 0.3 + 1.1 * j / 60), z - p.z)); } assert.ok(Math.abs(segNear(a, b, 0.2, p, 0.3, 1.7) + 0.5 - m) < 0.05); } });

for (const boss of ['shushna', 'yantra']) {
  test(`${boss}: a player who does nothing loses`, async () => { const r = await run({ boss, bot: 'passive', max: 180 }); assert.ok(r.died && !r.won, r.state); assert.equal(r.reason, 'player'); assert.equal(r.nan, 0); });
  test(`${boss}: a competent player wins, every phase is played, never 3 s without a threat (length is judged in boss-mid-real.test.mjs)`, async () => {
    const R = []; for (let s = 1; s <= 12; s++) R.push(await run({ boss, seed: s, max: 560 })); const won = R.filter((r) => r.won), T = won.map((r) => r.time); for (const r of R) { assert.equal(r.nan, 0); assert.ok(r.stats.maxIdle <= 3, `idle ${r.stats.maxIdle}`); } assert.ok(won.length >= 8, `won ${won.length} of 12`); for (const r of won) assert.deepEqual(r.phases, PHASES[boss]); assert.ok(mean(T) > 100 && mean(T) < 330, `mean ${mean(T).toFixed(0)} s of ${T.map((t) => t.toFixed(0))}`);
    const acts = new Set(R.flatMap((r) => Object.keys(r.stats.attacks))); for (const k of boss === 'shushna' ? ['sweep', 'slam', 'breath', 'clods', 'pounce', 'whirl', 'spikes'] : ['chop', 'sweep', 'stomp', 'ring', 'bash', 'charge', 'spin', 'chakra', 'steam']) assert.ok(acts.has(k), `never saw ${k}`);
  });
  test(`${boss}: every blow is announced, and a player who answers everything in time is not hit by anything unavoidable`, async () => {
    const tells = {}; const r = await run({ boss, seed: 21, skill: 1, sigma: 0, max: 560, onStep(G) { const A = G.boss.active?.atk; if (A && !A.seen_) { A.seen_ = 1; (tells[A.name] ||= []).push(A.tell); } } }); for (const k in tells) if (k !== 'ring' && k !== 'chakra_back' && k !== 'hot_ground') assert.ok(Math.min(...tells[k]) >= 0.45, `${k} gives ${Math.min(...tells[k])} s`); assert.ok(r.won, `a perfect bot lost after ${r.time} s: ${JSON.stringify(r.hurts.slice(-5))}`);
  });
  test(`${boss}: nothing is unavoidable: who only watches and steps aside is almost never struck, by any attack, in any phase`, async () => {
    const at = {}, by = {}; for (const phase of PHASES[boss]) for (let s = 1; s <= 3; s++) { const r = await run({ boss, bot: 'evade', phase, seed: 60 + s, skill: 1, sigma: 0, parry: 0, god: true, max: 110, onStep(G) { for (const e of G.enemies.list) if (e.alive) { e.alive = false; G.combat.unregister(e); } } }); for (const h of r.hurts) by[h.kind] = (by[h.kind] || 0) + 1; for (const k in r.stats.attacks) at[k] = (at[k] || 0) + r.stats.attacks[k]; }
    for (const k in at) assert.ok((by[k] || 0) <= Math.max(1, at[k] * (k === 'breath' ? 0.4 : 0.15)), `${k}: ${by[k]} hits from ${at[k]}`); // breath is counted in ticks, several to a cast
  });
  test(`${boss}: running away or sitting in the pool gets nobody stuck`, async () => { for (const bot of ['flee', 'pool']) { const r = await run({ boss, bot, max: 90, god: true }); assert.equal(r.nan, 0); assert.ok(r.stats.maxIdle < 3.6, `${bot} idle ${r.stats.maxIdle}`); assert.ok(r.out < 24, `left the arena: ${r.out}`); assert.ok(Object.values(r.stats.attacks).reduce((a, b) => a + b, 0) > 15); if (bot === 'pool' && boss === 'shushna') assert.ok((r.events['arena:rescue'] || 0) >= 1, 'never helped out of the pool'); } });
  test(`${boss}: after a death the fight resumes at the phase already reached, on story and hard too`, async () => { const r = await run({ boss, phase: 2, max: 2 }); assert.deepEqual(r.phases, [2]); assert.ok(r.hp < 0.8); const B = r.G.boss; assert.equal(B.reached[boss], 2); B.abort('test'); assert.equal(B.active, null); assert.equal(r.G.combat.list.filter((d) => d.team === 'asura' && !d._c.gone && d.id.startsWith(boss)).length, 0); for (const diff of ['katha', 'tapas']) { const q = await run({ boss, diff, max: 40, god: true }); assert.equal(q.nan, 0); } });
}

for (const [boss, n] of [['shushna', 1], ['yantra', 2]]) {
  test(`${boss}: the blow that opens the next phase cannot be lost to a stagger or a parry in the same instant`, async () => {
    for (const how of ['stagger', 'parry']) { let hit = 0, seen = 0; await run({ boss, phase: n === 1 ? undefined : n, seed: 3, max: 30, god: true, bot: 'passive', onStep(G) { const b = G.boss.active; if (!b || seen) return; if (b.phase > n) { seen = 1; return; } if (b.state !== 'fight' || b.immune || b.superArmour || b.stats.time < 2 || hit) return; if (!(b.gate > 0)) return; hit = 1; b.damage(b.hp - b.gate + 50, { kind: 'test' }); if (how === 'stagger') b.stagger('poise'); else b.onParried({ reaction: 'parried' }); } }); assert.ok(hit, 'the test never struck'); assert.ok(seen, `phase ${n + 1} never came after a ${how}`); }
  });
  test(`${boss}: a player who is suddenly far away does not turn the fight into NaN, and is brought back to this arena`, async () => {
    let t = 0, back = false; const r = await run({ boss, seed: 2, max: 25, god: true, bot: 'passive', onStep(G) { const b = G.boss.active, P = G.player; if (!b || b.state !== 'fight') return; t++; if (t === 60) P.pos.set(b.arena.x + 300, b.arena.y, b.arena.z); if (t === 90) back = b.arena.inside(P.pos.x, P.pos.z, 0); } }); assert.equal(r.nan, 0); assert.ok(back);
  });
}

test('no boss method hides a framework method of another kind (a generator called close once kept a weak point open for good)', async () => {
  const C = await import('../../src/game/boss/common.js'); let seen = 0;
  for (const f of ['shushna', 'yantra']) for (const K of Object.values(await import(`../../src/game/boss/${f}.js`))) if (typeof K === 'function' && K.prototype instanceof C.BossActor) { seen++; for (const k of Object.getOwnPropertyNames(K.prototype)) { const own = Object.getOwnPropertyDescriptor(K.prototype, k).value, base = Object.getOwnPropertyDescriptor(C.BossActor.prototype, k)?.value; if (k !== 'constructor' && typeof base === 'function') assert.equal(own?.constructor.name, base.constructor.name, `${f}.${k}`); } }
  assert.equal(seen, 2);
});
for (const boss of ['shushna', 'yantra']) test(`${boss}: a weak point closes again when its time is up`, async () => {
  let openFor = 0, worst = 0, opened = 0, free = 0; await run({ boss, phase: boss === 'yantra' ? 2 : 1, seed: 5, max: 90, god: true, bot: 'competent', onStep(G) { const b = G.boss.active; if (!b) return; const o = [...b.parts.values()].some((d) => d.alive); if (o) { if (!openFor) opened++; openFor += 1 / 60; worst = Math.max(worst, openFor); if (b.state === 'fight' && boss === 'yantra') free++; } else openFor = 0; } });
  assert.ok(opened >= 1, 'never opened'); assert.ok(worst < 8, `open for ${worst.toFixed(1)} s`); assert.equal(free, 0, 'core open while he is back in the fight');
});
