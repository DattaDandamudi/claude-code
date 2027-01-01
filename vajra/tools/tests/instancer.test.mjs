// Draw lists of the kits, without a browser.   node --test tools/tests/instancer.test.mjs
import test from 'node:test'; import assert from 'node:assert/strict'; import * as THREE from 'three';
const { default: Instancer, injectFade } = await import('../../src/world/instancer.js');

/** One chapter of `n` boxes in two materials and three sizes, standing on a field in front of the camera. Stand-ins: no files are read. */
async function field({ n = 60, runs = false } = {}) {
  const camera = new THREE.PerspectiveCamera(50, 16 / 9, 0.1, 2000), G = { time: { frame: 1 }, camera, render: { runs, res: { y: 720 } }, realDt: 1 / 60, assets: { has: () => true, model: async () => ({ placeholder: true }) }, settings: { get: () => 1 } }, K = new Instancer(G, { building: 1 });
  K._fallbackLoad = async () => null; for (let i = 0; i < n; i++) K.place(`kit_temple/${['wall_3', 'bell_small', 'plinth_3'][i % 3]}`, { pos: [(i % 10) * 5 - 22 + 310, 40, -(i / 10 | 0) * 9 - 420], chapter: 1 }); const C = await K.commit(1);
  camera.position.set(310.37, 43.1, -391.7); camera.updateMatrixWorld(true); return { G, K, C, camera };
}
const sun = (x) => { const c = new THREE.OrthographicCamera(-x, x, x, -x, 0, 400); c.position.set(300, 160, -380); c.lookAt(310, 40, -440); c.updateMatrixWorld(true); return c; };
/** As the renderer does it: every batch asks for its list before it is drawn. */
const draw = (K, C, cams) => { let builds = 0; const B = K._build; K._build = function (...a) { builds++; return B.apply(this, a); }; for (const c of cams) for (const b of C.batches) b.onBeforeRender(null, null, c); delete K._build; return builds; };

test('one list a frame for each camera, however many batches ask', async () => {
  const { G, K, C, camera } = await field(), cams = [sun(20), sun(60), camera]; assert.ok(C.batches.length > 1);
  for (let f = 0; f < 5; f++) { G.time.frame++; camera.position.x += 0.013; camera.updateMatrixWorld(true); camera.projectionMatrix.elements[8] = 0.0004 * f; /* the temporal filter's jitter */ assert.equal(draw(K, C, cams), cams.length); assert.equal(K.stats.views, cams.length); }
  assert.ok(C.batches.some((b) => b._multiDrawCount > 0), 'and something is drawn');
});
test('a change of level blends over about 0.28 s, in the same state for every batch', async () => {
  const { G, K, C, camera } = await field({ n: 3 }); C.lods.fill(2); for (let i = 0; i < C.n; i++) { C.sw[i * 8] = 1; C.sw[i * 8 + 1] = 50; } for (let f = 0; f < 3; f++) { G.time.frame++; draw(K, C, [camera]); }
  const before = C.lod[0]; K.lodBias = before ? 1e3 : 1e-6; let n = 0; for (let f = 0; f < 40; f++) { G.time.frame++; draw(K, C, [camera]); if (C.fade[0] < 1) n++; } assert.notEqual(C.lod[0], before); assert.ok(n >= 14 && n <= 18, `${n} frames`);
});
test('without multi-draw the list holds the same draws, equal ranges side by side', async () => {
  const a = await field(), b = await field({ runs: true }), list = (v, n) => Array.from({ length: n }, (_, i) => `${v.starts[i]}/${v.counts[i]}/${v.ids[i]}`); for (const q of [a, b]) { q.G.time.frame++; draw(q.K, q.C, [q.camera]); }
  a.C.batches.forEach((x, i) => { const y = b.C.batches[i], n = x._multiDrawCount, X = x.views[0], Y = y.views[0]; assert.equal(y._multiDrawCount, n); assert.deepEqual(list(Y, n).sort(), list(X, n).sort()); const kinds = new Set(Array.from(Y.starts.subarray(0, n))).size; let runs = n ? 1 : 0; for (let k = 1; k < n; k++) if (Y.starts[k] !== Y.starts[k - 1]) runs++; assert.equal(runs, kinds); });
});
test('the fade is compiled in once, and reads the frame out of the same word', () => {
  const sh = { vertexShader: '#include <batching_pars_vertex>\nvoid main() {}', fragmentShader: 'void main() {}' }; injectFade(sh); const v = sh.vertexShader, f = sh.fragmentShader; injectFade(sh); assert.equal(sh.vertexShader, v); assert.equal(sh.fragmentShader, f); assert.match(f, /discard/); assert.match(v, /kitWord\(\) >> 20u/);
});
test('what was let go after a chapter was built can be had again, for the path tracer', async () => {
  const { K, C } = await field({ n: 3 }); for (const h of C.list) for (const l of h.piece.lods) for (const q of l.parts) { if (!q.made) assert.equal(q.baked, null, 'not kept twice'); const b = K.source(q, h.piece); assert.ok(b && b.n > 0 && b.idx.length > 0 && b.pos.length === b.n * 3); }
});
test('ray tracing stand-ins are made when somebody traces, and only once', async () => {
  const { G, K, C } = await field({ n: 3 }); assert.ok(C.rt?.children.length, 'quality not known: made at once'); G.render.q = { rt: 0 };
  K.place('kit_temple/wall_3', { pos: [0, 0, 0], chapter: 2 }); const D = await K.commit(2); assert.ok(!D.rt, 'off: none'); K.proxies(); const r = D.rt; assert.ok(r.children.length); K.proxies(); assert.equal(D.rt, r);
});
test('the low preset goes without the finest level, and gets it back when the quality is raised', async () => {
  const { G, K, C, camera } = await field({ n: 6 }), p = C.list[0].piece; // give one piece a fine and a coarse level of its own
  const fine = new THREE.Mesh(new THREE.SphereGeometry(1, 40, 30), p.lods[0].parts[0].material), mid = new THREE.Mesh(new THREE.SphereGeometry(1, 30, 20), fine.material), tris = (m) => m.geometry.index.count / 3; for (const m of [fine, mid]) m.updateMatrixWorld(true); p.lods = [fine, mid].map((mesh, level) => ({ parts: [{ mesh, material: fine.material }], tris: tris(mesh), level }));
  const size = (X) => X.batches.reduce((s, b) => s + b.geometry.attributes.position.count, 0); G.render.q = { rt: 0, lodBias: 0.55 }; C.unseen = true; K.refit(); assert.equal(K.chapters.get(1), C, 'not while a chapter is being built'); K.world.building = null; K.refit(); const low = K.chapters.get(1); assert.notEqual(low, C); assert.equal(low.unseen, true); low.unseen = false; assert.equal(low.first[0], 1); G.time.frame++; draw(K, low, [camera]); assert.ok(low.lod[0] === 1 || low.lod[0] === 255); K.refit(); assert.equal(K.chapters.get(1), low, 'once');
  for (const q of p.lods[0].parts) assert.ok(!q.baked, 'and no copy of it is kept'); G.render.q = { rt: 0, lodBias: 1 }; K.refit(); const high = K.chapters.get(1); assert.equal(high.first[0], 0); assert.equal(size(high) - size(low), fine.geometry.attributes.position.count); assert.equal(high.n, C.n); assert.equal(C.group.parent, null);
});
