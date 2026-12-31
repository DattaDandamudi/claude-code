import test from 'node:test'; import assert from 'node:assert/strict';
import * as THREE from 'three'; import { MeshBVH } from 'three-mesh-bvh';
import Physics from '../../src/core/physics.js'; import { buildBVH } from '../../src/core/workers/bvh.js'; import * as layout from '../../src/world/layout.js';
const H = 1 / 60, G9 = -24, V = (x, y, z) => new THREE.Vector3(x, y, z);
const world = (terrain) => { const G = { harness: true, layout, world: terrain ? { terrain } : undefined }; return new Physics(G); };
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d).translate(0, h / 2, 0), at = (x, y, z, ry = 0, rx = 0, rz = 0) => new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')).setPosition(x, y, z);
const body = (x, y, z, o = {}) => ({ pos: V(x, y, z), vel: V(0, 0, 0), radius: 0.32, height: 1.68, onGround: false, ...o });
/** Run n steps. drive(b,i) sets horizontal velocity; gravity is added here, as a game would. */
const run = (P, b, n, drive, each) => { for (let i = 0; i < n; i++) { drive?.(b, i); b.vel.y += G9 * H; P.moveCapsule(b, H); each?.(b, i); } return b; };
const go = (x, z) => (b) => { b.vel.x = x; b.vel.z = z; };
const near = (a, b, e, m) => assert.ok(Math.abs(a - b) <= e, `${m || ''} expected ${b} got ${a}`);
const floor = (P, s = 60) => P.addStatic(box(s, 1, s), at(0, -1, 0), { surface: 'sandstone', id: 'floor' });

test('lands, rests without drift, reports surface', () => {
  const P = world(); floor(P); P.build(); const b = run(P, body(0, 3, 0), 90); assert.equal(b.onGround, true); near(b.pos.y, 0, 1e-6); assert.equal(b.surface, 'sandstone'); assert.equal(b.groundId, 'floor');
  let landed = 0; const c = body(0, 3, 0); run(P, c, 90, null, (k) => { if (k.justLanded) { landed++; assert.ok(c.landSpeed > 8); } }); assert.equal(landed, 1); const p = b.pos.clone(); run(P, b, 600); assert.ok(p.distanceTo(b.pos) < 1e-9);
});
test('no tunnelling: 30 m/s and 120 m/s at thin walls and floors, any angle', () => {
  const P = world(); floor(P); P.addStatic(new THREE.PlaneGeometry(400, 6), at(0, 3, -10), { id: 'thin' }); P.build();
  for (const sp of [30, 60, 120]) for (const a of [0, 0.5, 1.1, 1.4]) { const b = run(P, body(-3, 0, 0, { onGround: true }), 80, go(Math.sin(a) * sp * 0.2, -Math.cos(a) * sp)); assert.ok(b.pos.z > -10 + 0.31, `speed ${sp} angle ${a} z ${b.pos.z}`); }
  for (const sp of [30, 100, 300]) { const b = body(0, 40, 0); b.vel.y = -sp; run(P, b, 200); near(b.pos.y, 0, 1e-5, `fall ${sp}`); }
  const c = body(0, 0, -8, { fly: true }); c.vel.set(0, 0, -100); P.moveCapsule(c, H); assert.ok(c.pos.z > -10);
});
test('slopes: 45 degrees is walkable at constant speed and exact height, 55 is not', () => {
  const ramp = (deg) => { const P = world(); floor(P); const L = 12, t = (deg * Math.PI) / 180, g = new THREE.BufferGeometry(), y = L * Math.tan(t); g.setAttribute('position', new THREE.Float32BufferAttribute([-3, 0, 0, 3, 0, 0, 3, y, -L, -3, 0, 0, 3, y, -L, -3, y, -L], 3)); P.addStatic(g, at(0, 0, -4), { id: 'ramp' }); P.build(); return P; };
  for (const deg of [15, 30, 45, 49]) { const P = ramp(deg), b = body(0, 0, 0, { onGround: true }); let worst = 0; run(P, b, 100, go(0, -6), (k) => { if (k.pos.z < -4.4) worst = Math.max(worst, Math.abs(k.pos.y - (-4 - k.pos.z) * Math.tan((deg * Math.PI) / 180))); assert.equal(k.onGround, true, `${deg} deg grounded`); }); near(b.pos.z, -10, 0.02, `${deg} deg distance`); assert.ok(worst < 1e-3, `${deg} deg height error ${worst}`);
    let air = 0; run(P, b, 90, go(0, 6), (k) => { if (!k.onGround) air++; }); assert.equal(air, 0, `${deg} deg down stays on the ground`); near(b.pos.y, 0, 1e-3); }
  const P = ramp(55), b = run(P, body(0, 0, 0, { onGround: true }), 200, go(0, -6)); assert.ok(b.pos.y < 0.4 && b.pos.z > -4.6, `climbed to ${b.pos.y}`);
  const s = run(P, body(0, 9, -9), 200); near(s.pos.y, 0, 0.02, 'slides off the steep face');
});
test('steps: 0.2 m stairs and a 0.34 m curb are climbed, 0.4 m is not', () => {
  const P = world(); floor(P); for (let i = 0; i < 10; i++) P.addStatic(box(4, 0.2 * (i + 1), 0.3), at(0, 0, -3 - i * 0.3)); P.addStatic(box(4, 2, 4), at(0, 0, -7.85)); P.build();
  const b = body(0, 0, 0, { onGround: true }); let air = 0, back = 0, last = 0, jerk = 0, vy = 0, pv = 0; run(P, b, 100, go(0, -4.5), (k) => { if (!k.onGround) air++; if (k.pos.y < last - 0.12) back++; last = k.pos.y; const v = k.pos.y - k.stepOffset; vy = v - pv; pv = v; jerk = Math.max(jerk, Math.abs(vy)); });
  near(b.pos.y, 2, 1e-3); assert.equal(air, 0); assert.equal(back, 0); near(b.pos.z, -7.5, 0.05); assert.ok(jerk < 0.09, `smoothed step ${jerk}`);
  air = 0; run(P, b, 100, go(0, 4.5), (k) => { if (!k.onGround) air++; }); near(b.pos.y, 0, 1e-3); assert.equal(air, 0, 'no hops going down');
  for (const [h, ok] of [[0.2, true], [0.34, true], [0.4, false], [0.6, false]]) { const Q = world(); floor(Q); Q.addStatic(box(4, h, 4), at(0, 0, -4)); Q.build(); const c = run(Q, body(0, 0, 0, { onGround: true }), 60, go(0, -4)); near(c.pos.y, ok ? h : 0, 1e-3, `curb ${h}`); if (!ok) near(c.pos.z, -2 + 0.32, 1e-3); }
});
test('ledges: stands with half a foot over the edge, then falls and does not hang', () => {
  const P = world(); floor(P); P.addStatic(box(4, 4, 4), at(0, 0, 0)); P.build();
  const b = run(P, body(2.1, 4, 0, { onGround: true }), 60); assert.equal(b.onGround, true); near(b.pos.y, 4, 1e-3);
  const c = run(P, body(1, 4, 0, { onGround: true }), 90, (k) => { if (k.pos.y > 3.9) k.vel.x = 3; }); near(c.pos.y, 0, 1e-3); assert.ok(c.pos.x > 2.3); assert.equal(c.onGround, true);
});
test('wall slide keeps tangential speed and ignores seams between instances', () => {
  const P = world(); for (let i = -8; i < 8; i++) for (let j = -3; j < 3; j++) P.addStatic(box(3, 0.3, 3), at(i * 3 + 1.5, -0.3, j * 3 + 1.5)); for (let i = -8; i < 8; i++) P.addStatic(box(3, 4.5, 0.8), at(i * 3 + 1.5, 0, -4)); P.build();
  const b = body(-10, 0, -2, { onGround: true }); run(P, b, 60, go(3, -5)); const x0 = b.pos.x; let zmin = 9, zmax = -9, slow = 9, ymax = 0; run(P, b, 240, go(3, -5), (k) => { zmin = Math.min(zmin, k.pos.z); zmax = Math.max(zmax, k.pos.z); slow = Math.min(slow, k.vel.x); ymax = Math.max(ymax, Math.abs(k.pos.y)); });
  near(b.pos.x - x0, 12, 0.02, 'slide distance'); assert.ok(zmax - zmin < 1e-3, `z wobble ${zmax - zmin}`); assert.ok(slow > 2.99); assert.ok(ymax < 1e-4, `bumps ${ymax}`); assert.equal(b.hitWall, true); near(b.wallNormal.z, 1, 1e-6); near(b.pos.z, -4 + 0.4 + 0.32, 1e-3);
});
test('gaps up to 8 cm between floor pieces are not felt', () => {
  const P = world(); for (let i = 0; i < 12; i++) P.addStatic(box(4, 0.3, 2.92), at(0, -0.3, -i * 3)); P.build(); const b = body(0, 0, 0, { onGround: true }); let lo = 0, air = 0; run(P, b, 240, go(0, -7), (k) => { lo = Math.min(lo, k.pos.y); if (!k.onGround) air++; }); assert.equal(air, 0); assert.ok(lo > -1e-6, `dip ${lo}`); near(b.pos.z, -28, 0.01);
});
test('corners: pushing into 90, 60 and 30 degree corners is still', () => {
  for (const deg of [90, 60, 30]) { const P = world(); floor(P); const a = (deg * Math.PI) / 360; for (const s of [-1, 1]) { const g = new THREE.BoxGeometry(0.4, 4, 12).translate(s * 0.2, 2, 6); P.addStatic(g, at(0, 0, -5, s * a)); } P.build(); // wedge opening towards +Z
    const b = body(0.05, 0, 0, { onGround: true }); run(P, b, 200, go(0.4, -6)); const p = b.pos.clone(); let d = 0; run(P, b, 300, go(0.4, -6), (k) => { d = Math.max(d, k.pos.distanceTo(p)); }); assert.ok(d < 2e-3, `${deg} deg jitter ${d}`); near(b.pos.z, -5 + 0.32 / Math.sin(a), 0.1, `${deg} deg depth`); assert.equal(b.onGround, true); const o = P.overlapCapsule(b.pos.clone().setY(0.02), 0.31, 1.6); assert.equal(o, null); }
});
test('low ceilings stop, jumping bumps the head', () => {
  const P = world(); floor(P); P.addStatic(new THREE.BoxGeometry(6, 0.5, 6), at(0, 1.4 + 0.25, -5)); P.addStatic(new THREE.BoxGeometry(6, 0.5, 6), at(10, 2.2 + 0.25, 0)); P.build();
  const b = run(P, body(0, 0, 0, { onGround: true }), 120, go(0, -5)); assert.ok(b.pos.z > -2 + 0.2, `under the beam at ${b.pos.z}`); near(b.pos.y, 0, 1e-3);
  const c = body(10, 0, 0, { onGround: true }); run(P, c, 5); c.vel.y = 9; let top = 0, bump = false; run(P, c, 60, null, (k) => { top = Math.max(top, k.pos.y); bump ||= k.hitCeiling; }); near(top, 2.2 - 1.68, 0.03); assert.equal(bump, true); near(c.pos.y, 0, 1e-4);
});
test('terrain: follows a heightfield, ignores the stepwell hole, blocks on cliffs', () => {
  const T = { heightAt: (x, z) => Math.sin(x * 0.2) * 2 + Math.cos(z * 0.15) + (x > 40 ? (x - 40) * 3 : 0), surfaceAt: () => 'dust' }, P = world(T); const b = body(0, 5, 0); run(P, b, 60); assert.equal(b.onGround, true); let e = 0, air = 0; run(P, b, 300, go(6, 2), (k) => { e = Math.max(e, Math.abs(k.pos.y - T.heightAt(k.pos.x, k.pos.z))); if (!k.onGround) air++; }); assert.ok(e < 1e-6); assert.equal(air, 0); assert.equal(b.surface, 'dust');
  run(P, b, 200, go(6, 0)); assert.ok(b.pos.x < 41, `climbed the cliff to ${b.pos.x}`);
  const c = body(0, 1, -185); run(P, c, 60); assert.ok(c.pos.y < -5, 'falls into the well'); const h = P.raycast(V(0, 30, 10), V(0.3, -1, 0.1), 200); near(h.point.y, T.heightAt(h.point.x, h.point.z), 1e-3); assert.equal(h.id, 'terrain'); assert.equal(P.raycast(V(0, 30, -185), V(0, -1, 0), 100), null);
  const g = P.ground(12, 3); near(g.y, T.heightAt(12, 3), 1e-9); assert.equal(P.ground(0, -185), null);
});
test('moving platforms carry, doors open, chapters unload', () => {
  const P = world(); floor(P); P.addStatic(box(4, 3, 0.4), at(0, 0, -4), { id: 'door' }); const lift = P.addMoving(box(3, 0.4, 3), { id: 'lift', matrix: at(10, 0, 0) }); P.build();
  const b = body(10, 0.4, 0); run(P, b, 10); let y = 0; run(P, b, 120, (k) => { k.vel.x = k.vel.z = 0; y += 2 * H; lift.set(at(10 + y * 0.5, y, 0)); }); near(b.pos.y, 4.4, 0.02); near(b.pos.x, 12, 0.02); assert.equal(b.groundId, 'lift'); assert.equal(P.raycast(V(12, 10, 0), V(0, -1, 0)).id, 'lift');
  const c = run(P, body(0, 0, 0, { onGround: true }), 90, go(0, -5)); assert.ok(c.pos.z > -4); assert.equal(P.setEnabled('door', false), 1); run(P, c, 90, go(0, -5)); assert.ok(c.pos.z < -6);
  P.removeChapter(1); assert.equal(P.raycast(V(0, 5, 0), V(0, -1, 0)), null);
});
test('rough ground: 20 s of random running never sinks, sticks or gives NaN', () => {
  let s = 7; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647, P = world(); floor(P, 80);
  for (let i = 0; i < 260; i++) P.addStatic(i % 3 ? box(0.4 + rnd() * 3, 0.1 + rnd() * 1.6, 0.4 + rnd() * 3) : new THREE.IcosahedronGeometry(0.4 + rnd() * 1.5, 1), at((rnd() - 0.5) * 50, (rnd() - 0.4) * 0.3, (rnd() - 0.5) * 50, rnd() * 6, (rnd() - 0.5) * 0.5, (rnd() - 0.5) * 0.5));
  for (let i = 0; i < 4; i++) P.addStatic(box(52, 8, 1), at(i < 2 ? 0 : (i - 2.5) * 52, 0, i < 2 ? (i - 0.5) * 52 : 0, i < 2 ? 0 : Math.PI / 2)); P.build();
  for (let k = 0; k < 6; k++) { const b = body((rnd() - 0.5) * 40, 6, (rnd() - 0.5) * 40); let a = rnd() * 6, moved = 0; const p = b.pos.clone(); run(P, b, 1200, (q, i) => { if (i % 40 === 0) a = rnd() * 6.283; q.vel.x = Math.cos(a) * 7; q.vel.z = Math.sin(a) * 7; if (q.onGround && rnd() < 0.02) q.vel.y = 8; }, (q) => { assert.ok(Number.isFinite(q.pos.x + q.pos.y + q.pos.z)); assert.ok(q.pos.y > -0.05 && q.pos.y < 9, `y ${q.pos.y}`); assert.ok(Math.abs(q.pos.x) < 26 && Math.abs(q.pos.z) < 26, 'inside the walls'); moved += q.pos.distanceTo(p); p.copy(q.pos); const o = P.overlapCapsule(V(q.pos.x, q.pos.y + 0.36, q.pos.z), 0.3, 1.3); assert.ok(!o || o.depth < 0.06, `overlap ${o?.depth}`); }); assert.ok(moved > 45, `run ${k} moved only ${moved}`); }
});

test('streaming: a body waits for its floor instead of falling through it', async () => {
  const P = world(); P.G.events = { emit() {} }; for (let i = 0; i < 900; i++) P.addStatic(box(2, 0.5, 2), at((i % 30) * 2 - 30, -0.5, Math.floor(i / 30) * 2 - 30)); const done = P.build({ sync: false }); const b = body(0, 0.1, 0); run(P, b, 60); assert.equal(b.waiting, true); near(b.pos.y, 0.1, 1e-9); await done; run(P, b, 60); assert.equal(b.waiting, false); near(b.pos.y, 0, 1e-6); assert.equal(b.onGround, true);
  for (let k = 0; k < 9; k++) { P.addStatic(box(1, 1, 1), at(k * 2, 0, 5), { id: 'c' + k }); P.build(); } assert.ok(P.islands.length <= 6, 'small additions are merged'); assert.equal(P.raycast(V(16, 3, 5), V(0, -1, 0)).id, 'c8'); assert.equal(P.raycast(V(0, 3, 5), V(0, -1, 0)).id, 'c0');
  const n = body(NaN, 0, 0); n.vel.x = NaN; P.moveCapsule(n, H); P.moveCapsule(b, H); b.pos.x = NaN; P.moveCapsule(b, H); assert.ok(Number.isFinite(b.pos.x));
});

const soup = (n, seed = 3) => { let s = seed; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647, t = new Float32Array(n * 9); for (let i = 0; i < n; i++) { const x = (rnd() - 0.5) * 60, y = (rnd() - 0.5) * 20, z = (rnd() - 0.5) * 60; for (let c = 0; c < 9; c++) t[i * 9 + c] = [x, y, z][c % 3] + (rnd() - 0.5) * 2; } return [t, rnd]; };
test('rays and sweeps agree with three-mesh-bvh on 10,000 random triangles', () => {
  const [t, rnd] = soup(10000), g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(t.slice(), 3)); const P = world(); P.addStatic(g, null, { chapter: 1 }); P.build(); const ref = new MeshBVH(g.clone()), ray = new THREE.Ray(), adopted = P.toMeshBVH(MeshBVH, 1); let hits = 0;
  for (let i = 0; i < 1500; i++) { const o = V((rnd() - 0.5) * 80, (rnd() - 0.5) * 30, (rnd() - 0.5) * 80), d = V(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).normalize(); ray.set(o, d); const a = P.raycast(o, d, 200), b = ref.raycastFirst(ray, THREE.DoubleSide, 0, 200), c = adopted.raycastFirst(ray, THREE.DoubleSide, 0, 200); assert.equal(!!a, !!b, `ray ${i}`); if (a) { hits++; near(a.distance, b.distance, 2e-3); near(c.distance, b.distance, 2e-3); assert.ok(a.normal.dot(d) <= 1e-6); } assert.equal(P.blocked(o, o.clone().addScaledVector(d, 200)), !!b && b.distance < 199.98); }
  assert.ok(hits > 300, `only ${hits} hits`); const tgt = {}; for (let i = 0; i < 400; i++) { const o = V((rnd() - 0.5) * 60, 14 + rnd() * 4, (rnd() - 0.5) * 60), d = V((rnd() - 0.5) * 0.6, -1, (rnd() - 0.5) * 0.6).normalize(), r = 0.1 + rnd() * 0.6, h = P.sphereCast(o, r, d, 60); if (!h) continue; ref.closestPointToPoint(h.center, tgt); if (h.distance > 0) near(tgt.distance, r, 5e-3, `sweep ${i}`); for (let k = 0.05; k < 0.96; k += 0.1) { ref.closestPointToPoint(o.clone().addScaledVector(d, h.distance * k), tgt); assert.ok(tgt.distance > r - 5e-3, `sweep ${i} passed through something at ${k}`); } }
});
test('timing and memory', () => {
  const g = new THREE.PlaneGeometry(60, 60, 71, 71).rotateX(-Math.PI / 2), p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, Math.sin(p.getX(i) * 0.7) * 0.5 + Math.cos(p.getZ(i) * 0.9) * 0.4); const P = world(); P.addStatic(g, null, { id: 'g' }); const t0 = performance.now(); P.build(); const tb = performance.now() - t0; assert.ok(P.triangles >= 10000);
  const b = body(0, 3, 0); run(P, b, 60); const drive = (k, i) => { k.vel.x = Math.cos(i * 0.01) * 7; k.vel.z = Math.sin(i * 0.013) * 7; if (Math.abs(k.pos.x) > 25) k.pos.x *= 0.9; if (Math.abs(k.pos.z) > 25) k.pos.z *= 0.9; }; run(P, b, 3000, drive); const N = 20000, t1 = performance.now(); run(P, b, N, drive); const us = ((performance.now() - t1) / N) * 1000; const o = V(0, 1.6, 0), d = V(1, -0.02, 0.3).normalize(), out = {}; P.raycast(o, d, 100, out); const t2 = performance.now(); for (let i = 0; i < 50000; i++) { d.x = Math.cos(i); d.z = Math.sin(i); P.raycast(o, d, 100, out); } const ur = ((performance.now() - t2) / 50000) * 1000;
  let heap = NaN; if (globalThis.gc) { gc(); const m = process.memoryUsage().heapUsed; run(P, b, 20000, drive); for (let i = 0; i < 20000; i++) P.raycast(o, d, 100, out); heap = (process.memoryUsage().heapUsed - m) / 40000; }
  console.log(`  ${P.triangles} triangles: build ${tb.toFixed(1)} ms, moveCapsule ${us.toFixed(1)} us, raycast ${ur.toFixed(2)} us, ${(P.bytes / P.triangles).toFixed(0)} B/triangle, most candidates ${P.stats.maxCandidates}, garbage ${heap.toFixed(1)} B/call`);
  assert.ok(us < 150, `moveCapsule ${us} us`); assert.ok(ur < 30); if (globalThis.gc) assert.ok(heap < 400, `allocates ${heap} B per call`);
  const [big] = soup(200000), t3 = performance.now(), r = buildBVH(big, new Uint32Array(200000)); console.log(`  200,000 triangles: build ${(performance.now() - t3).toFixed(0)} ms, ${((r.nodes.byteLength + r.tris.byteLength + r.tag.byteLength) / 1048576).toFixed(1)} MB`);
});
