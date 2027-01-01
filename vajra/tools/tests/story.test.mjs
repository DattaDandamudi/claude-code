import test from 'node:test'; import assert from 'node:assert/strict'; import { sim, tick, THREE } from './story-sim.mjs'; import { grants, loadoutAt } from '../../src/game/quest.js'; import { parseHint } from '../../src/game/story/scope.js';
const mute = (fn) => async (...a) => { const e = console.error, w = console.warn; console.error = console.warn = () => {}; try { return await fn(...a); } finally { console.error = e; console.warn = w; } };
/** a small chapter 1 and 2 that note what happens */
function two(notes, extra = {}) {
  const c1 = { beats: [
    { id: 'a1', checkpoint: 'cpA', pos: [0, 0, 30], yaw: 1, async run(S) { notes.push('a1'); S.objective('obj.a'); await S.reach('fire'); await S.say('ch1.dad.01'); await S.interact('stand'); S.give('asthi'); } },
    { id: 'a2', async run(S) { notes.push('a2'); S.unlock('agni'); await S.encounter({ id: 'e1', arena: { x: 0, z: 0, r: 10 }, waves: [] }); } },
    { id: 'a3', checkpoint: 'cpB', setup(S) { notes.push('setup a3'); }, async run(S) { notes.push('a3' + (S.resumed ? ' resumed ' + S.resumed : '')); S.cleanup((w) => notes.push('clean ' + w)); S.on('ping', () => notes.push('ping')); await S.boss('shushna', { k: 1 }); await S.wait(0.5); } }, ...(extra[1] || [])] };
  const c2 = { default: { id: 2, beats: [{ id: 'b1', checkpoint: 'c2', async run(S) { notes.push('b1'); await S.until(() => extra.go); } }] } };
  return { 1: c1, 2: c2 };
}
const place = { 1: (G) => { G.world.trigger({ id: 'fire', pos: [0, 0, 10], r: 3 }); G.world.trigger({ id: 'cpB', pos: [5, 0, -5], r: 2 }); G.world.interact({ id: 'stand', pos: [0, 0, 5], enabled: false, once: true }); } };

test('beats run in order, chapters hand over, what she gets is read from the text', async () => {
  const notes = [], extra = {}, A = await sim({ chapters: two(notes, extra), build: place }), { G } = A; assert.equal(G.state.current, 'playing'); assert.equal(await G.quest.begin(1), true); assert.equal(G.chapter, 1); assert.deepEqual(A.P.pos.toArray(), [0, 0, 30]); assert.equal(G.world.autoChapter, false);
  await A.run(0.3); let d = G.quest.debugState(); assert.equal(d.beat, 'a1'); assert.deepEqual(d.target.pos, [0, 0, 10]); assert.equal(G.world.triggers.uses.get('stand').on, false); A.go(0, 0, 10); await A.run(0.1); assert.equal(G.dialogue.current, 'ch1.dad.01'); await A.until(() => G.world.triggers.uses.get('stand').on, 6); await A.run(0.3);
  assert.deepEqual(G.quest.target?.kind, 'interact'); assert.equal(G.world.fire('stand'), true); await A.run(0.1); assert.equal(G.vajra.form, 'asthi'); assert.ok(G.astra.unlocked.has('agni')); assert.equal(G.world.triggers.uses.get('stand').on, false); G.enemies.win(); await A.run(0.1);
  assert.equal(G.boss.job.id, 'shushna'); assert.equal(G.boss.job.o.k, 1); G.events.emit('ping'); G.boss.win(); await A.run(0.8); G.events.emit('ping'); assert.equal(G.chapter, 2); assert.equal(G.quest.cur.beat.id, 'b1'); assert.deepEqual(notes, ['a1', 'a2', 'a3', 'ping', 'clean done', 'b1']);
  assert.deepEqual(grants(two([])[1].beats[0]), { form: 'asthi', astras: [] }); assert.deepEqual(loadoutAt(two([])[1].beats, 2, 1), { form: 'asthi', astras: ['agni'] }); assert.equal(G.quest.errors.length, 0);
});

test('death: the run stops with Abort, and she stands at the checkpoint with free hands within two seconds', async () => {
  const notes = [], A = await sim({ chapters: two(notes), build: place }), { G, P } = A; await G.quest.goto('a3'); assert.deepEqual(notes, ['setup a3', 'a3 resumed cpB']); assert.equal(G.vajra.form, 'asthi'); assert.deepEqual([...G.astra.unlocked], ['agni']); assert.deepEqual(P.pos.toArray(), [5, 0, -5]);
  await A.run(0.5); P.pos.set(50, 0, 0); G.quest.setFlag('x', 1); P.die(); assert.equal(G.state.current, 'dead'); assert.equal(G.quest.scope, null); const t = await A.until(() => G.state.current === 'playing', 4); assert.ok(t > 1 && t < 1.7, `hands free after ${t}`); await A.run(0.5); assert.equal(G.state.veil.k, 0);
  assert.equal(P.alive, true); assert.deepEqual(P.pos.toArray(), [5, 0, -5]); assert.deepEqual(notes, ['setup a3', 'a3 resumed cpB', 'clean death', 'setup a3', 'a3 resumed cpB']); assert.equal(G.boss.n, 2); assert.equal(G.quest.deaths, 1); assert.equal(G.quest.flags().x, undefined); G.boss.win(); await A.run(1); assert.equal(G.quest.cur.beat.id, 'b1'); assert.equal(G.quest.deaths, 0);
});

test('triggers and uses after the checkpoint are forgotten on a restart, early ones count', async () => {
  const notes = [], ch = { 1: { beats: [{ id: 'k1', checkpoint: 'k', pos: [0, 0, 40], async run(S) { await S.say('x.1'); await S.reach('fire'); notes.push('reached'); await S.interact('stand'); notes.push('used'); await S.wait(99); } }] } }, A = await sim({ chapters: ch, build: { 1: (G) => { G.world.trigger({ id: 'fire', pos: [0, 0, 10], r: 3, onEnter: () => notes.push('enter') }); G.world.interact({ id: 'stand', pos: [0, 0, 5], once: true }); } } }), { G, P } = A;
  await G.quest.begin(1); await A.run(0.1); A.go(0, 0, 10); await A.run(0.1); A.go(0, 0, -20); G.world.fire('stand'); await A.run(4); assert.deepEqual(notes, ['enter', 'reached', 'used']); // she ran ahead while he was still talking
  P.die(); await A.run(2); assert.equal(G.quest.cur.beat.id, 'k1'); await A.run(4); assert.deepEqual(notes, ['enter', 'reached', 'used']); assert.equal(G.world.triggers.uses.get('stand').on, true); A.go(0, 0, 10); await A.run(0.2); assert.deepEqual(notes.slice(3), ['enter', 'reached']);
});

test('a broken beat, a broken fight and a missing trigger do not stop the story', mute(async () => {
  const notes = [], ch = { 1: { beats: [{ id: 'x1', checkpoint: 'x', pos: [0, 0, 1], async run() { await tick(); throw new Error('typo'); } }, { id: 'x2', async run(S) { S.G.boss.fight = () => Promise.reject(new Error('no model')); await S.boss('shushna'); notes.push('after boss'); await S.cine('nope'); await S.encounter({ id: 'e' }); notes.push('after fight'); await S.reach('nowhere'); } }] } }, A = await sim({ chapters: ch }), { G } = A; G.enemies.encounter = () => { throw new Error('bad spec'); };
  await G.quest.begin(1); await A.run(3); assert.deepEqual(notes, ['after boss', 'after fight']); const e = G.quest.errors.join('|'); assert.match(e, /typo/); assert.match(e, /no model/); assert.match(e, /bad spec/); assert.match(e, /nowhere/); assert.equal(G.quest.debugState().waiting[0].id, 'nowhere');
}));

test('someone else clearing a fight sends her back to the checkpoint instead of leaving the story hanging', async () => {
  const notes = [], A = await sim({ chapters: two(notes), build: place }), { G } = A; await G.quest.goto('a3'); await A.run(0.2); G.boss.abort('other'); await A.run(0.5); assert.deepEqual(notes.slice(-2), ['setup a3', 'a3 resumed cpB']); assert.ok(G.boss.job);
});

test('checkpoints inside a beat, and the save brings everything back in a fresh game', async () => {
  const beats = () => [{ id: 'm1', checkpoint: 'm', pos: [0, 0, 9], async run(S) { if (S.resumed !== 'half') { S.give('asthi'); S.flag('lamp', 2); S.mood('ch2_depths'); S.objective('obj.m'); S.checkpoint('half', { pos: [3, 0, 3], yaw: 2 }); } S.G.notes.push(S.resumed); await S.wait(99); } }], A = await sim({ chapters: { 2: { beats: beats() } } }), { G, P } = A; G.notes = [];
  await G.quest.begin(2); await A.run(0.2); P.die(); await A.run(2); assert.deepEqual(G.notes, ['m', 'half']); assert.deepEqual(P.pos.toArray(), [3, 0, 3]); const data = JSON.parse(JSON.stringify(G.save.read())); assert.equal(data.checkpoint.id, 'half'); assert.equal(data.quest.id, 'm1');
  const B = await sim({ chapters: { 2: { beats: beats() } }, save: data }); B.G.notes = []; assert.equal(await B.G.state.continue(), true); await B.run(0.2); assert.equal(B.G.chapter, 2); assert.deepEqual(B.G.notes, ['half']); assert.equal(B.G.vajra.form, 'asthi'); assert.equal(B.G.quest.flags().lamp, 2); assert.equal(B.G.quest.objective.key, 'obj.m'); assert.ok(B.W.calls.some((c) => c[1] === 'ch2_depths')); assert.deepEqual(B.P.pos.toArray(), [3, 0, 3]);
});

test('goto reaches a beat without checkpoint by fast-forwarding, skip ends the current one', async () => {
  const notes = [], ch = two(notes, { 1: [{ id: 'a4', async run(S) { notes.push('a4'); await S.say('long.1'); await S.cine('pool'); await S.wait(50); await S.until(() => false); await S.reach('fire'); await S.interact('stand'); notes.push('a4 end'); } }] }), A = await sim({ chapters: ch, build: place }), { G } = A; G.cine = { playing: false, play() { G.cine.playing = true; return new Promise((r) => { G.cine.end = r; }); }, skip() { G.cine.playing = false; notes.push('cine skip'); G.cine.end?.(); } };
  let t = 0; const p = G.quest.goto('a2').then(() => { t = 1; }); await A.run(0.6); await p; assert.ok(t); assert.equal(G.quest.cur.beat.id, 'a2'); assert.equal(G.quest.scope.fast, false); assert.deepEqual(notes, ['a1', 'a2']); assert.equal(G.vajra.form, 'asthi'); assert.ok(G.enemies.enc);
  G.quest.skip(); await A.run(0.2); assert.equal(G.enemies.enc, null); assert.equal(G.quest.cur.beat.id, 'a3'); assert.equal(G.quest.scope.fast, false); G.quest.skip(); await A.run(0.2); assert.equal(G.quest.cur.beat.id, 'a4'); await A.run(0.5); assert.equal(G.dialogue.current, 'long.1'); G.quest.skip(); await A.run(0.5); assert.equal(G.quest.cur.beat.id, 'b1'); assert.ok(notes.includes('a4 end') && notes.includes('cine skip')); assert.equal(G.world.triggers.list.get('fire').fired, true);
});

test('S.next, skipFight, tutorials, tasks and the hand hints', async () => {
  const notes = [], ch = { 1: { beats: [{ id: 'n1', checkpoint: 'n', pos: [0, 0, 1], async run(S) { S.spawnTask(async () => { await S.wait(1); notes.push('never'); }); await S.tutorial('tut.move', () => S.G.moved, { action: 'move' }); notes.push('learnt'); await S.encounter({ id: 'q', arena: { x: 1, z: 2, r: 9 } }); notes.push('won'); S.next('n3'); await S.wait(1); notes.push('never'); } }, { id: 'n2', async run() { notes.push('n2'); } }, { id: 'n3', async run(S) { notes.push('n3'); await S.walk([1, 0, 1]); await S.first(S.wait(0.2), S.until(() => false)); notes.push('end'); await S.wait(99); } }] } }, A = await sim({ chapters: ch }), { G } = A;
  await G.quest.begin(1); await A.run(0.2); assert.deepEqual(G.quest.debugState().waiting.find((w) => w.kind === 'tutorial').hint, { act: 'move' }); assert.equal(A.ev('tutorial:show').length, 1); G.moved = true; await A.run(0.1); assert.deepEqual(notes, ['learnt']); assert.ok(G.save.read().tutorials.includes('tut.move'));
  assert.equal(G.quest.canSkipFight, false); G.settings.set('gameplay.difficulty', 'katha'); assert.equal(G.quest.canSkipFight, true); assert.equal(G.quest.skipFight(), true); await A.run(1.5); assert.deepEqual(notes, ['learnt', 'won', 'n3', 'end']); assert.equal(G.quest.errors.length, 0);
  assert.deepEqual(parseHint('go:1,2,-3.5'), { act: 'go', pos: [1, 2, -3.5] }); assert.deepEqual(parseHint('use:bell.1'), { act: 'use', id: 'bell.1' }); assert.deepEqual(parseHint('astra:agni'), { act: 'astra', id: 'agni' });
});

test('a slow next chapter is announced and waited for; new games start from a clean world', async () => {
  const notes = [], extra = {}, A = await sim({ chapters: two(notes, extra), build: place }), { G } = A; await G.quest.goto('a3'); A.W.delay = 40; G.boss.win(); await A.until(() => G.chapter === 2, 3); assert.equal(G.quest.debugState().loading, 2); assert.equal(G.state.loading?.chapter, 2); await A.until(() => notes.includes('b1'), 3); assert.equal(G.state.loading, null);
  A.W.delay = 0; assert.equal(await G.state.newGame({ difficulty: 'tapas' }), true); assert.ok(A.W.calls.some((c) => c[0] === 'drop' && c[1] === 1)); assert.equal(G.chapter, 1); assert.equal(G.vajra.form, 'none'); assert.equal(G.settings.get('gameplay.difficulty'), 'tapas'); assert.equal(G.quest.cur.beat.id, 'a1'); assert.equal(G.save.read().quest.cp.beat, 'a1');
});

test('the stand-in story walks from the ashram to the credits', async () => {
  const A = await sim(), { G, P } = A, seen = []; G.events.on('quest:beat', (e) => seen.push(e.id)); const info = console.info; console.info = () => {}; await G.quest.begin(1);
  const done = await A.until(() => { const t = G.quest.target; if (G.boss.job) G.boss.win(); else if (G.enemies.enc) G.enemies.win(); else if (t) P.pos.set(...t.pos); return G.quest.finished; }, 90); console.info = info; assert.ok(done > 0, JSON.stringify(G.quest.debugState())); assert.equal(G.state.current, 'credits'); assert.equal(G.save.read().completed, true); assert.deepEqual(seen.map((s) => s.slice(0, 3)).filter((s, i, a) => a.indexOf(s) === i), ['ch1', 'ch2', 'ch3', 'ch4']); assert.equal(G.vajra.form, 'vajra'); assert.equal(G.world.regrown, 1);
});

test('asked to pass over the fight she fell in, it is passed over once and only that one', async () => {
  const notes = [], ch = { 1: { beats: [{ id: 'f1', checkpoint: 'f', pos: [0, 0, 1], async run(S) { await S.wait(0.3); await S.encounter({ id: 'one', arena: { x: 0, z: 0, r: 5 } }); notes.push('one'); await S.encounter({ id: 'two', arena: { x: 0, z: 0, r: 5 } }); notes.push('two'); await S.boss('shushna'); notes.push('boss'); await S.wait(99); } }] } }, A = await sim({ chapters: ch }), { G, P } = A, Q = G.quest;
  await Q.begin(1); await A.run(0.6); assert.equal(G.enemies.enc.s.id, 'one'); P.die(); await A.until(() => G.state.current === 'playing', 4); assert.equal(Q._fight(), null, 'she stands before it'); assert.equal(Q.passFight(), true); await A.run(1.5); assert.deepEqual(notes, ['one']); assert.equal(G.enemies.enc.s.id, 'two', 'the next one is fought');
  P.die(); await A.until(() => G.state.current === 'playing', 4); Q.passFight(); await A.run(0.5); assert.equal(G.enemies.enc.s.id, 'one', 'it was the second she asked for'); G.enemies.win(); await A.run(1); assert.deepEqual(notes, ['one', 'one', 'two']); assert.equal(G.boss.job.id, 'shushna'); assert.equal(Q.passFight(), true, 'in the middle of one: that one, now'); await A.run(0.3); assert.equal(notes.at(-1), 'boss'); assert.equal(Q.pass, null);
});

test('a demon who is still being loaded when he is skipped does not walk into the next scene', async () => {
  const notes = [], ch = { 1: { beats: [{ id: 'g1', checkpoint: 'g', pos: [0, 0, 1], async run(S) { await S.boss('shushna'); notes.push('over'); await S.wait(99); } }] } }, A = await sim({ chapters: ch }), { G } = A, B = G.boss; let why = null; B.fight = (id) => { B.active = null; return new Promise((res, rej) => { B.job = { id, res, rej }; }); }; B.abort = (w) => { why = w; B.job?.rej(Object.assign(new Error(w), { name: 'Abort' })); B.job = null; }; B.finish = () => assert.fail('nobody is there to finish');
  await G.quest.begin(1); await A.run(0.2); assert.equal(G.quest.skipFight(), true); await A.run(0.3); assert.deepEqual(notes, ['over']); assert.equal(why, 'skip'); assert.equal(G.quest.cur.beat.id, 'g1'); assert.deepEqual(notes, ['over']); assert.equal(G.quest.errors.length, 0);
});

test('a chapter begun again has nothing of itself behind it, and everything before it', async () => {
  const beat = (id, at) => ({ id, checkpoint: id, pos: [0, 0, 1], async run(S) { await S.wait(99); } }), A = await sim({ chapters: { 1: { beats: [beat('h1')] }, 2: { beats: [beat('h2')] }, 3: { beats: [beat('h3')] } } }), { G } = A, Q = G.quest; await Q.begin(1); for (const k of ['ch1.bells', 'ch2.lamps', 'ch3.gate']) Q.setFlag(k, 1); G.boss.reached = { shushna: 2 };
  await Q.begin(2); assert.deepEqual([Q.flags()['ch1.bells'], Q.flags()['ch2.lamps'], Q.flags()['ch3.gate']], [1, undefined, undefined]); assert.deepEqual(G.boss.reached, {});
});
