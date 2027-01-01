// The pool of real lights, without a browser.   node --test tools/tests/lights.test.mjs
import test from 'node:test'; import assert from 'node:assert/strict'; import * as THREE from 'three';
const { default: Lights } = await import('../../src/world/lights.js');

const scene = () => { const G = { time: { t: 0 }, camera: new THREE.PerspectiveCamera(), render: { q: { points: 12 } }, player: null, world: {} }, L = new Lights(G), step = (n = 30) => { for (let i = 0; i < n; i++) { G.time.t += 1 / 60; G.camera.updateMatrixWorld(true); L.update(1 / 60); } }; return { G, L, step }; };
const held = (L, set) => L.real.filter((l) => set.includes(l.userData.slot)).length;

test('a light that is hidden, out, or far away gives its place to those one stands beside', () => {
  const { G, L, step } = scene(), row = (z, n = 16) => Array.from({ length: n }, (_, i) => L.add({ type: 'lamp', pos: [(i % 4) * 2 - 3, 1, z - (i >> 2)], intensity: 10, radius: 9 })), court = row(-4), nave = row(-204);
  step(); const full = held(L, court); assert.ok(full >= 12, `the court has ${full}`); assert.equal(held(L, nave), 0);
  for (const h of court) h.hide = true; G.camera.position.z = -200; step(); assert.equal(held(L, court), 0, 'hidden ones hold on to their places'); assert.ok(held(L, nave) >= 12, `the nave has only ${held(L, nave)}`);
  for (const h of court) h.hide = false; G.camera.position.z = 0; step(); assert.ok(held(L, court) >= 12, 'and back'); assert.equal(held(L, nave), 0, 'far ones hold on to their places');
  for (const h of court) h.douse(0.01); step(); assert.equal(held(L, court), 0, 'doused ones hold on to their places');
});
test('a great fire that casts shadows lets go of both its lights when it is hidden', () => {
  const { G, L, step } = scene(), fires = [-2, 2].map((x) => L.add({ type: 'fire', pos: [x, 1, -5], intensity: 24, radius: 14, shadow: true })), inside = [-2, 2].map((x) => L.add({ type: 'spot', pos: [x, 3, -6], dir: [0, -1, 0], intensity: 9, radius: 14, shadow: true }));
  const spots = (set) => L.spots.filter((l) => set.includes(l.userData.slot) && l.visible).length; step(); assert.equal(spots(fires), L.spots.length, 'two fires, both spots');
  for (const h of fires) h.hide = true; step(); assert.equal(spots(fires) + held(L, fires), 0, 'they still burn behind the wall'); assert.equal(spots(inside), L.spots.length, 'and the room gets the spots');
});
