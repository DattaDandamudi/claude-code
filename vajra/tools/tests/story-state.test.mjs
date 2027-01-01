import test from 'node:test'; import assert from 'node:assert/strict'; import { sim } from './story-sim.mjs';
const ch = { 1: { beats: [{ id: 's1', checkpoint: 's', pos: [0, 0, 20], async run(S) { await S.wait(99); } }] }, 2: { beats: [{ id: 's2', checkpoint: 's2', pos: [0, 0, -150], async run(S) { await S.wait(99); } }] } };
const quiet = () => { const i = console.info; console.info = () => {}; return () => { console.info = i; }; };
test('the title comes up over the live world, a new game starts from it, and it can be left again', async () => {
  const A = await sim({ harness: false, params: '', chapters: ch }), { G } = A, S = G.state; await A.run(0.3); assert.equal(S.current, 'menu'); assert.equal(G.chapter, 1); assert.ok(S.vista.playing); assert.ok(G.camOverride?.vista); assert.equal(G.player.control, false); await A.run(3); assert.equal(S.veil.k, 0); const c = [...G.camOverride.pos]; await A.run(2); assert.notDeepEqual(c, [...G.camOverride.pos]);
  await A.run(60); assert.ok(S.vista.playing); assert.equal(S.pause(), false); const p = S.newGame(); await A.run(2.5); assert.equal(await p, true); assert.equal(S.current, 'playing'); assert.equal(G.camOverride, null); assert.equal(G.player.control, true); assert.equal(G.quest.cur.beat.id, 's1'); assert.ok(G.locks >= 1); await A.run(1); assert.equal(S.veil.k, 0);
  G.events.emit('input:blur', {}); assert.equal(S.current, 'paused'); assert.equal(G.paused, true); const t = G.time.t; await A.run(0.5); assert.equal(G.time.t, t); S.resume(); assert.equal(S.current, 'playing'); const q = S.toMenu(); await A.run(1.5); await q; assert.equal(S.current, 'menu'); assert.equal(G.quest.active, false); assert.equal(S.canContinue, true);
  const r = S.continue(); await A.run(2.5); assert.equal(await r, true); assert.equal(G.quest.cur.beat.id, 's1'); const u = S.startChapter(2); await A.run(2.5); await u; assert.equal(G.quest.cur.beat.id, 's2'); assert.equal(G.chapter, 2); assert.deepEqual([...G.astra.unlocked], ['agni']);
});
test('cutscenes, pausing inside them, and the last click wins', async () => {
  const A = await sim({ chapters: ch }), { G } = A, S = G.state; await G.quest.begin(1); G.cine = { playing: true }; G.events.emit('cine:start', { id: 'x' }); assert.equal(S.current, 'cinematic'); S.pause(); assert.equal(S.current, 'paused'); S.resume(); assert.equal(S.current, 'cinematic'); S.pause(); G.cine.playing = false; G.events.emit('cine:end', { id: 'x' }); S.resume(); assert.equal(S.current, 'playing');
  const a = S.startChapter(1), b = S.startChapter(2); assert.equal(await a, false); await A.run(0.3); assert.equal(await b, true); assert.equal(G.quest.cur.beat.id, 's2'); S.photo(true); assert.equal(S.current, 'photo'); assert.equal(G.paused, true); S.photo(false); assert.equal(S.current, 'playing'); assert.equal(G.paused, false);
  A.press('pause'); await A.run(0.05); assert.equal(S.current, 'paused');
});
test('a death with no story running still gets up, a second one on the way down is ignored', async () => {
  const A = await sim(), { G, P } = A; G.chapter = 1; P.die(); P.die(); const t = await A.until(() => G.state.current === 'playing', 4); assert.ok(t > 1 && t < 2, String(t)); assert.equal(P.alive, true); assert.equal(G.time._slow <= 0, true); P.die(); assert.equal(G.state.current, 'dead');
});
test('after the end: credits roll over the river, then a green title', async () => {
  const un = quiet(), A = await sim({ chapters: { ...ch, 4: { beats: [{ id: 'z', checkpoint: 'z', pos: [0, 60, -530], async run(S) { await S.wait(0.2); } }] } } }), { G } = A; await G.quest.begin(4); await A.run(0.6); assert.equal(G.state.current, 'credits'); assert.equal(G.save.read().completed, true); await A.run(40); assert.equal(G.chapter, 1); assert.ok(G.camOverride); assert.equal(G.world.regrown, 1);
  G.events.emit('credits:end', {}); await A.run(0.5); un(); assert.equal(G.state.current, 'menu'); assert.equal(G.world.regrown, 1); assert.ok(A.W.calls.some((c) => c[1] === 'credits'));
});
test('how hard it is belongs to the journey, not to whatever was played last', async () => {
  const A = await sim({ chapters: ch }), { G } = A, S = G.state, D = () => G.settings.get('gameplay.difficulty'); await S.newGame({ difficulty: 'tapas', slot: 1 }); await A.run(0.2); assert.equal(D(), 'tapas'); await S.newGame({ difficulty: 'katha', slot: 2 }); await A.run(0.2); assert.equal(D(), 'katha');
  await S.continue({ slot: 1 }); await A.run(0.2); assert.equal(D(), 'tapas'); G.settings.set('gameplay.difficulty', 'kshatriya'); assert.equal(G.save.read().difficulty, 'kshatriya', 'a change goes into the slot'); await S.continue({ slot: 2 }); assert.equal(D(), 'katha'); await S.continue({ slot: 1 }); assert.equal(D(), 'kshatriya');
});
test('a save read in while playing takes over: the journey under way does not write itself over it', async () => {
  const B = await sim({ chapters: ch }); await B.G.state.startChapter(2); await B.run(0.3); const code = B.G.save.exportCode(), A = await sim({ chapters: ch }), { G } = A; await G.state.newGame(); await A.run(0.5); assert.equal(G.quest.cur.beat.id, 's1'); assert.equal(await G.state.continue({ code }), true); await A.run(0.5); assert.deepEqual([G.quest.cur.beat.id, G.chapter, G.save.read().chapter, G.save.read().quest.cp.beat, G.state.current], ['s2', 2, 2, 's2', 'playing']);
  const e = console.error; console.error = () => {}; await G.state.continue({ code: 'rubbish' }); console.error = e; await A.run(0.5); assert.equal(G.quest.cur.beat.id, 's2', 'nonsense changes nothing');
});
test('back to the last lamp out of the pause: the world stands still until the veil is shut', async () => {
  const A = await sim({ harness: false, params: '', chapters: ch }), { G } = A, S = G.state; await A.run(0.5); const n = S.newGame(); await A.run(2.5); await n; await A.run(1); S.pause(); const t = G.time.t, p = S.restart(); let open = 0; await A.run(2.5, () => { if (S.veil.k < 1 && G.time.t === t) open++; else if (S.veil.k < 1 && open && !G.paused && S.entering) assert.fail(`the world moves behind a veil at ${S.veil.k}`); });
  assert.equal(await p, true); assert.ok(open > 5, 'it closes over a still world'); assert.equal(S.current, 'playing'); assert.equal(G.paused, false); await A.run(1); assert.equal(S.veil.k, 0);
});
