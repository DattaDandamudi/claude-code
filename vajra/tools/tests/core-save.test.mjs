import test from 'node:test'; import assert from 'node:assert/strict';
import Events from '../../src/core/events.js'; import Save, { blank, migrate, checksum, SAVE_VERSION } from '../../src/core/save.js';
import Settings, { SCHEMA, coerce, guessTier, resolveKey, PRESETS, PRESET_NAMES } from '../../src/core/settings.js';

class Store { constructor() { this.m = new Map(); this.fail = false; this.tear = false; } getItem(k) { return this.m.get(k) ?? null; } setItem(k, v) { if (this.fail) throw new Error('QuotaExceeded'); this.m.set(k, this.tear ? String(v).slice(0, 40) : String(v)); } removeItem(k) { this.m.delete(k); } }
const world = () => ({ events: new Events(), chapter: 2, params: new URLSearchParams(), harness: false });

test('save: write, reload, alternate records', () => {
  const st = new Store(), G = world(); let s = new Save(G, st); assert.equal(s.has, false);
  assert.equal(s.write({ chapter: 2, stats: { deaths: 3 }, flags: { a: 1 } }), true); s.write({ flags: { b: 2 } });
  assert.ok(st.m.has('vajra.save.1.a') && st.m.has('vajra.save.1.b'));
  s = new Save(G, st); assert.deepEqual([s.read().chapter, s.read().stats.deaths, s.read().flags], [2, 3, { a: 1, b: 2 }]); assert.equal(s.read().stats.kills, 0); assert.equal(s.has, true);
});
test('save: a torn write falls back to the previous record', () => {
  const st = new Store(), G = world(); let rec = 0; G.events.on('save:recovered', () => rec++);
  const s = new Save(G, st); s.write({ chapter: 2 }); s.write({ chapter: 3 }); st.tear = true; assert.equal(s.write({ chapter: 4 }), false); st.tear = false;
  const t = new Save(G, st); assert.equal(t.read().chapter, 3); assert.equal(rec, 1);
});
test('save: never throws when storage does', () => {
  const st = new Store(), G = world(), s = new Save(G, st); st.fail = true; assert.equal(s.write({ chapter: 3 }), false); assert.equal(s.read().chapter, 3); assert.equal(s.persistent, false); assert.equal(s.write({ chapter: 4 }), false); assert.equal(s.read().chapter, 4);
  const none = new Save({ ...world() }); none.write({ chapter: 2 }); assert.equal(none.read().chapter, 2);
});
test('save: migrates version 1 and survives nonsense', () => {
  const d = migrate({ version: 1, chapter: 3, checkpoint: [1, 2, 3], stats: 'broken', astras: null, extra: { kept: true } });
  assert.equal(d.version, SAVE_VERSION); assert.deepEqual(d.checkpoint, { id: 'legacy', pos: [1, 2, 3], chapter: 3 }); assert.equal(d.chapterMax, 3); assert.equal(d.stats.deaths, 0); assert.deepEqual(d.astras, []); assert.equal(d.extra.kept, true);
  assert.equal(migrate({ chapter: 99, checkpoint: { pos: ['x'] } }).chapter, 4); assert.equal(migrate({ checkpoint: { pos: ['x', 1, 2] } }).checkpoint, null);
  const st = new Store(); st.m.set('vajra.save.1.a', '{"seq":1,"sum":"no","body":"{}"}'); st.m.set('vajra.save.1.b', 'garbage'); assert.equal(new Save(world(), st).has, false);
});
test('save: autosaves from events, not from the menu', async () => {
  const st = new Store(), G = world(), s = new Save(G, st); s.init();
  G.events.emit('game:state', { state: 'menu' }); G.events.emit('checkpoint', { id: 'backdrop', pos: [0, 0, 0] }); await new Promise((r) => setTimeout(r, 200)); assert.equal(s.has, false);
  G.events.emit('game:state', { state: 'playing' }); G.events.emit('checkpoint', { id: 'baoriFloor', pos: { x: 0, y: -24, z: -174 } }); G.events.emit('astra:unlock', { id: 'varuna' }); G.events.emit('quest:update', { id: 'lamps', step: 2 });
  await new Promise((r) => setTimeout(r, 200)); const t = new Save(world(), st); assert.deepEqual(t.read().checkpoint, { id: 'baoriFloor', pos: [0, -24, -174], chapter: 2 }); assert.deepEqual(t.read().astras, ['varuna']); assert.equal(t.read().quest.step, 2); assert.equal(s.seq, 1);
});
test('save: slots, new game, codes', () => {
  const G = world(), s = new Save(G, new Store()); s.write({ chapter: 2, completions: 1 }); s.select(2); assert.equal(s.has, false); s.write({ chapter: 4 }); assert.deepEqual(s.slots.map((x) => x.empty), [false, false, true]);
  const code = s.exportCode(), o = new Save(world(), new Store()); assert.equal(o.importCode(code), true); assert.equal(o.read().chapter, 4); assert.equal(o.importCode('VAJRA1.' + btoa('{"seq":1}')), false); assert.equal(o.importCode(code.slice(0, 60)), false); assert.equal(o.read().chapter, 4);
  s.select(1); s.newGame(); assert.equal(s.has, false); assert.equal(s.read().completions, 1); assert.notEqual(checksum('a'), checksum('b')); assert.equal(blank().chapter, 1);
});

test('save: a refused write is held and the disk is tried again with the next one; the old record is never shown as the newest', () => {
  const st = new Store(), G = world(), s = new Save(G, st), un = [console.warn, console.info]; console.warn = console.info = () => {}; s.write({ chapter: 2 }); st.fail = true; s.write({ chapter: 3 }); assert.equal(s.persistent, false); assert.equal(s.slots[0].chapter, 3, 'the title shows what she has played'); s.select(2); s.select(1); assert.equal(s.read().chapter, 3); st.fail = false; assert.equal(s.write({ flags: { a: 1 } }), true); assert.equal(s.persistent, true); [console.warn, console.info] = un;
  const t = new Save(world(), st); assert.deepEqual([t.read().chapter, t.read().flags], [3, { a: 1 }]);
});
test('save: a code can be looked at before anything is replaced', () => {
  const G = world(), s = new Save(G, new Store()); s.write({ chapter: 4 }); const code = s.exportCode(); s.write({ chapter: 2 }); assert.equal(s.readCode(`  ${code.slice(0, 30)}\n${code.slice(30)} `).chapter, 4); assert.equal(s.read().chapter, 2); assert.equal(s.readCode('rubbish'), null); assert.equal(s.readCode(null), null);
});

test('settings: schema is coherent', () => {
  const seen = new Set();
  for (const s of SCHEMA) { assert.ok(!seen.has(s.key), s.key); seen.add(s.key); assert.deepEqual(coerce(s, s.default), s.default, s.key); assert.match(s.apply, /^(live|reload)$/); }
  for (const n in PRESETS) { const d = SCHEMA.find((s) => s.key === 'graphics.' + n); assert.ok(d, n); assert.equal(PRESETS[n].length, PRESET_NAMES.length); for (const v of PRESETS[n]) assert.deepEqual(coerce(d, v), v, `${n}=${v}`); }
});
test('settings: loose keys, clamping, presets, custom, events', () => {
  const G = { events: new Events(), harness: true, params: new URLSearchParams('q=medium') }, s = new Settings(G), log = []; G.events.on('settings:changed', (e) => log.push(e.key));
  assert.equal(resolveKey('volume.music'), 'audio.music'); assert.equal(s.get('graphics.cameraShake'), 1); assert.equal(s.get('graphics.rt'), 0); assert.equal(s.set('hudScale', 50), 1.75); assert.equal(s.set('graphics.renderScale', 'x'), 0.67); assert.equal(s.get('quality'), 'medium');
  s.set('graphics.preset', 'cinematic'); assert.equal(s.get('rt'), 3); assert.equal(s.needsReload, true); assert.ok(log.includes('graphics.rt') && log.at(-1) === 'graphics.preset');
  s.set('graphics.rt', 1); assert.equal(s.get('graphics.preset'), 'custom'); assert.equal(s.basePreset, 'cinematic'); s.set('bloom', 0); assert.equal(s.quality().bloom, 0);
  let got; const off = s.on('audio.master', (v) => { got = v; }); assert.equal(got, 0.9); s.set('master', 0.5); assert.equal(got, 0.5); off(); s.set('master', 0.1); assert.equal(got, 0.5);
  s.reset(); assert.equal(s.get('graphics.preset'), 'auto'); assert.equal(s.get('master'), 0.9);
});
test('settings: tier guesses', () => {
  const t = (renderer, x) => guessTier({ renderer, webgl2: true, maxTexture: 16384, ...x });
  assert.deepEqual(['NVIDIA GeForce RTX 3060', 'NVIDIA GeForce RTX 4080', 'NVIDIA GeForce GTX 1050', 'AMD Radeon RX 7900 XTX', 'Intel(R) UHD Graphics 620', 'ANGLE (Apple, ANGLE Metal Renderer: Apple M1, Unspecified Version)', 'Apple M3 Max', 'SwiftShader'].map((r) => t(r)), [2, 3, 1, 3, 0, 1, 3, 0]);
  assert.equal(t('Adreno (TM) 740', { mobile: true }), 1); assert.equal(t('NVIDIA GeForce RTX 4080', { memory: 4 }), 2);
});
test('settings: quality names the preset both ways', () => { const S = new Settings({ params: new URLSearchParams(), harness: true }); S.set('quality', 'high'); assert.equal(S.get('graphics.preset'), 'high'); assert.equal(S.get('quality'), 'high'); S.set('graphics.bloom', 0.4); assert.equal(S.get('graphics.preset'), 'high'); S.set('graphics.shadows', 1); assert.equal(S.get('graphics.preset'), 'custom'); assert.equal(S.get('quality'), 'high'); });
