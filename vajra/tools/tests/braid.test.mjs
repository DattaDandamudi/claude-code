// Arani's braid hangs still from the first frame after every cut (teleport, respawn, chapter start, cutscene mark), on the skeleton that ships and through the real player code.
import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import zlib from 'node:zlib'; import * as THREE from 'three'; globalThis.self ??= globalThis;
import { Animator } from '../../src/game/anim.js'; import Springs from '../../src/game/character/springs.js'; import { sim, library } from './player-sim.mjs';
const FILE = new URL('../../assets/models/hero_arani.glb', import.meta.url).pathname, lib = await library(), skip = !fs.existsSync(FILE) || !lib ? 'needs the hero model and the animation library' : false, DEG = 180 / Math.PI;
/** Her bones without her meshes. */
function bones() { let b = fs.readFileSync(FILE); if (b[0] === 0x1f) b = zlib.gunzipSync(b); const j = JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString()), N = j.nodes.map((n) => { const o = n.mesh !== undefined ? new THREE.Object3D() : new THREE.Bone(); o.name = n.name || ''; if (n.rotation) o.quaternion.fromArray(n.rotation); if (n.translation) o.position.fromArray(n.translation); if (n.scale) o.scale.fromArray(n.scale); return o; }); j.nodes.forEach((n, i) => (n.children || []).forEach((c) => N[i].add(N[c]))); const g = new THREE.Group(); for (const i of j.scenes[j.scene || 0].nodes) g.add(N[i]); g.updateMatrixWorld(true); return g; }
const braid = (s) => s.chains.find((c) => /braid/.test(c.bones[0].name));
/** The links of the chain as unit vectors, seen from the body. */
const links = (c, root) => { const inv = root.getWorldQuaternion(new THREE.Quaternion()).invert(); return Array.from({ length: c.n }, (_, i) => new THREE.Vector3(c.p[i * 3 + 3] - c.p[i * 3], c.p[i * 3 + 4] - c.p[i * 3 + 1], c.p[i * 3 + 5] - c.p[i * 3 + 2]).normalize().applyQuaternion(inv)); };
const apart = (a, b) => Math.max(...a.map((v, i) => v.angleTo(b[i]) * DEG));
function stand(wind = [0, 0, 0]) { const g = bones(), top = new THREE.Group(); top.add(g); top.updateMatrixWorld(true); const an = new Animator({}, g, { clips: lib, events: {} }), s = new Springs({ render: { env: { state: { wind, gust: 0 } } } }, top, an); an.locomotion({ idle: 'Idle_Loop' }, 0); an.update(1 / 60); top.updateMatrixWorld(true); const run = (n, each) => { for (let i = 0; i < n; i++) { s.update(1 / 60); each?.(i); } }; return { top, s, c: braid(s), run }; }

test('the braid is at rest on the first frame after a teleport of 50 m, and stays there', { skip }, () => {
  const { top, s, c, run } = stand(); run(900); const rest = links(c, top); assert.ok(rest[c.n - 1].y < -0.85 && rest[3].y < -0.85, 'at rest it hangs down');
  for (const [x, yaw, told] of [[50, 0, true], [100, 1.2, true], [150, -2.5, false]]) { top.position.set(x, 3, -x); top.rotation.y = yaw; top.updateMatrixWorld(true); if (told) s.reset(); run(1); const first = apart(links(c, top), rest); assert.ok(first < 4, `first frame ${first.toFixed(1)} degrees from rest`); let worst = 0; run(120, () => { worst = Math.max(worst, apart(links(c, top), rest)); }); assert.ok(worst < 6, `then up to ${worst.toFixed(1)} degrees`); }
});
test('turned about or posed anew between two frames, it does not whip', { skip }, () => {
  const { top, s, c, run } = stand(); run(900); const rest = links(c, top); top.rotation.y = Math.PI; top.updateMatrixWorld(true); let worst = 0; run(60, () => { worst = Math.max(worst, apart(links(c, top), rest)); }); assert.ok(worst < 6, `${worst.toFixed(1)} degrees`); assert.ok(s.debugState().joints >= 8);
});
test('wind and player code: after player.teleport and after a revive no part of the braid rises to the crown', { skip }, async () => {
  const S = await sim({ library: lib }), B = S.P.bodyView, c = braid(B.springs), head = B.animator.bone('DEF-head'); S.G.render = { ...(S.G.render || {}), env: { state: { wind: [5, 0, -3], gust: 0.5 } } }; S.put(0, 0, 30); S.run(60);
  const top = (n) => { let m = -9; S.run(n, () => { const y = head.matrixWorld.elements[13]; for (let i = 1; i <= c.n; i++) m = Math.max(m, c.p[i * 3 + 1] - y); }); return m; }; S.P.teleport(new THREE.Vector3(-6.5, 0, -2), 0.4); const a = top(90); assert.ok(a < 0.05, `rose ${a.toFixed(2)} m above the head joint`); S.P.revive?.(new THREE.Vector3(0, 0, 30), Math.PI); const b = top(90); assert.ok(b < 0.12, `rose ${b.toFixed(2)} m after a revive`);
});
test('a jump and a hard landing do not stand it on end', { skip }, () => {
  const { top, c, run } = stand(); run(300); let vy = 5, y = 0, m = -9; const a = new THREE.Vector3(); run(90, () => { vy -= 20 / 60; y = Math.max(0, y + vy / 60); top.position.y = y; top.updateMatrixWorld(true); }); for (let i = 0; i < 4; i++) { top.position.y -= 0.12; top.updateMatrixWorld(true); run(1, () => { a.set(c.p[0], c.p[1], c.p[2]); for (let k = 2; k <= c.n; k++) m = Math.max(m, c.p[k * 3 + 1] - a.y); }); } assert.ok(m < 0.08, `${m.toFixed(2)} m above where it starts`);
});
