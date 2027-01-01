// Out of a hole: who struggles on the spot is set back to where she last walked freely, and nobody else is.   node --test tools/tests/pocket.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { Pocket } from '../../src/game/story/pocket.js';

class V { constructor(x = 0, y = 0, z = 0) { this.set(x, y, z); } set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; } clone() { return new V(this.x, this.y, this.z); } }
function world() {
  const on = {}, events = { on: (k, f) => { (on[k] ||= []).push(f); }, emit: (k, e) => { for (const f of on[k] || []) f(e); } }, out = []; events.on('player:pocket', (e) => out.push(e));
  const P = { pos: new V(), wish: new V(), wishLen: 0, alive: true, control: true, onGround: true, state: 'locomotion', yaw: 0, teleport(p) { this.pos.set(p.x, p.y, p.z); events.emit('player:teleport', {}); } }, G = { events, player: P, state: { current: 'playing', veil: { set: () => Promise.resolve() } }, cine: {}, quest: { cp: { pos: [0, 0, 0] } } }, K = new Pocket(G), h = 1 / 60;
  const walk = async (sec, f) => { for (let i = 0; i < sec * 60; i++) { f(i * h, i); K.update(h); if (i % 20 === 0) await null; } await new Promise((r) => setImmediate(r)); };
  const push = (a) => { P.wish.set(Math.sin(a), 0, Math.cos(a)); P.wishLen = 1; }; return { G, P, K, out, walk, push, events };
}
const road = (w) => w.walk(4, (t) => { w.push(Math.PI / 2); w.P.pos.x += 4 / 60; });
const struggle = (w, sec = 9) => w.walk(sec, (t, i) => { w.push(Math.floor(t / 0.6) * 0.9); if (i % 50 === 10) w.events.emit('player:jump', {}); });

test('pushing everywhere and jumping in a hole brings her back to the road', async () => { const w = world(); await road(w); w.P.pos.y = -1.3; await struggle(w); assert.equal(w.out.length, 1); const { from, to } = w.out[0]; assert.ok(Math.hypot(from.x - to.x, from.z - to.z) > 2); assert.ok(to.y > -0.1, 'up on the road again'); });
test('nobody is moved for standing still, for leaning on one wall, for running in circles, or in a scene', async () => {
  let w = world(); await road(w); await w.walk(30, () => { w.P.wishLen = 0; }); assert.equal(w.out.length, 0, 'still');
  w = world(); await road(w); await w.walk(30, (t, i) => { w.push(1); if (i % 50 === 10) w.events.emit('player:jump', {}); }); assert.equal(w.out.length, 0, 'one wall');
  w = world(); await road(w); await w.walk(30, (t, i) => { const a = t * 4; w.push(a); w.P.pos.x += Math.sin(a) * 4 / 60; w.P.pos.z += Math.cos(a) * 4 / 60; if (i % 50 === 10) w.events.emit('player:jump', {}); }); assert.equal(w.out.length, 0, 'circles');
  w = world(); await road(w); w.G.cine.active = true; await struggle(w); assert.equal(w.out.length, 0, 'scene'); w.G.cine.active = false; w.G.state.current = 'paused'; await struggle(w); assert.equal(w.out.length, 0, 'pause');
});
test('if the first step back was not far enough, the next goes further', async () => { const w = world(); await road(w); await struggle(w, 8); await struggle(w, 8); assert.equal(w.out.length, 2); const far = (e) => Math.hypot(e.from.x - e.to.x, e.from.z - e.to.z); assert.ok(far(w.out[1]) > 3.5, `${far(w.out[0])} then ${far(w.out[1])}`); });
test('paused behind the closed veil, the light still comes back; on the way to the title it is left to the title', async () => {
  for (const [st, open] of [['paused', true], ['photo', true], ['dead', false], ['menu', false]]) { const w = world(), seen = []; await road(w); let hold; w.G.state.veil.set = (k) => { seen.push(k); if (k === 1) { w.G.state.current = st; return new Promise((r) => { hold = r; }); } return Promise.resolve(); }; await struggle(w); assert.deepEqual(seen, [1], st); hold(); await new Promise((r) => setImmediate(r)); assert.deepEqual(seen, open ? [1, 0] : [1], st); assert.equal(w.out.length, open ? 1 : 0, st); }
});
