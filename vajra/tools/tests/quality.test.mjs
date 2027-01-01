// The dynamic resolution controller, without a browser.   node --test tools/tests/quality.test.mjs
import test from 'node:test'; import assert from 'node:assert/strict';
const { DynamicRes, resolveQuality, PRESETS } = await import('../../src/render/quality.js');
const fake = { getContext: () => ({ getExtension: () => null }) }, cfgOf = (q) => resolveQuality({ settings: { get: (k) => (k === 'quality' ? q : undefined) }, params: new URLSearchParams() });
/** Seconds of play on a display of `hz`; cost(scale) is what the GPU needs for a frame, extra(t) a hitch in ms. Without a timer the page only sees how many refreshes each frame took. */
function play(d, cfg, { sec, hz = 60, cost = () => 5, extra = () => 0, noise = 0 }) { const f = 1000 / hz, log = []; let t = 0, debt = 0, r = 1; const rnd = () => ((r = (r * 16807) % 2147483647) / 2147483647 - 0.5) * 2; while (t < sec * 1000) { const c = cost(d.scale); debt += Math.max(c, f); let k = Math.max(1, Math.floor(debt / f + 1e-6)); debt -= k * f; const ms = Math.max(k * f, extra(t) || 0) + rnd() * noise; t += ms; if (d.tick(ms, cfg)) log.push([Math.round(t / 1000), +d.scale.toFixed(3)]); } return log; }
const every = (gap, ms) => { let next = gap; return (t) => (t > next ? ((next += gap), ms) : 0); };

test('a single hitch does not cost resolution', () => {
  for (const q of ['medium', 'high']) for (const h of [60, 99, 120, 150, 199, 400]) { const d = new DynamicRes(fake); play(d, cfgOf(q), { sec: 120, extra: every(20000, h) }); assert.equal(d.scale, 1, `${q}, a hitch of ${h} ms every 20 s`); }
});
test('after a slow stretch the picture comes back, on any display', () => {
  for (const hz of [60, 75, 120, 144]) for (const noise of [0, 1.5]) { const d = new DynamicRes(fake), cfg = cfgOf('high'); let n = 0; play(d, cfg, { sec: 20, hz, noise }); play(d, cfg, { sec: 3, hz, extra: () => (n++ < 25 ? 120 : 0) }); assert.ok(d.scale < 1, 'a second and a half of 120 ms frames is a slow machine'); play(d, cfg, { sec: 75, hz, noise }); assert.equal(d.scale, 1, `${hz} Hz, noise ${noise}: still ${d.scale.toFixed(3)}`); }
});
test('a machine that cannot hold full size settles, and tries again only now and then', () => {
  for (const need of [20, 26, 34]) { const d = new DynamicRes(fake), cfg = cfgOf('high'), cost = (s) => need * s * s; play(d, cfg, { sec: 60, cost }); const log = play(d, cfg, { sec: 600, cost }), worst = Math.max(...log.map((l) => l[1]), d.scale); assert.ok(need * d.scale ** 2 < 19.5, `needs ${need} ms at full size, ended at ${d.scale.toFixed(3)}`); assert.ok(log.length <= 24, `${need} ms: ${log.length} changes in ten minutes`); assert.ok(d.scale > Math.sqrt(16.6 / need) * 0.78, `${need} ms: ${d.scale.toFixed(3)} is far lower than it has to be`); assert.ok(worst <= 1); }
});
test('with a GPU timer the time itself decides', () => {
  const d = new DynamicRes(fake); d.gpu = true; d.ms = 30; const feed = (ms, n) => { for (let i = 0; i < n; i++) { d.ms = ms; d.tick(16.7, cfgOf('high')); } }; feed(30, 400); const low = d.scale; assert.ok(low < 1); feed(14, 2000); assert.equal(d.scale, low, 'no headroom, no step'); feed(6, 3000); assert.equal(d.scale, 1);
});
test('presets exist and low asks for thirty', () => { for (const k of ['low', 'medium', 'high', 'ultra', 'cinematic']) assert.ok(PRESETS[k].renderScale > 0); assert.ok(PRESETS.low.targetMs > 30); });
