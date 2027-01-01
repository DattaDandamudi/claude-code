import * as THREE from 'three';
import Events from './core/events.js';
import { makeRng } from './core/rng.js';
import * as layout from './world/layout.js';
import { SYSTEMS } from './systems.js';

const params = new URLSearchParams(location.search);
const G = window.__G = {
  THREE, params, harness: params.get('harness') === '1', events: new Events(), rng: makeRng(1008), layout, chapter: 0,
  time: { t: 0, dt: 0, real: 0, frame: 0, scale: 1, pace: 1, fixed: 1 / 60, _hit: 0, _slow: 0, _slowScale: 1,
    hitstop(s) { this._hit = Math.max(this._hit, s); }, slow(k, s) { this._slowScale = k; this._slow = s; } },
  scene: new THREE.Scene(), camera: new THREE.PerspectiveCamera(50, 16 / 9, 0.08, 4000),
  canvas: document.getElementById('view'), uiRoot: document.getElementById('ui'), systems: [], paused: false,
};
const errors = [];
addEventListener('error', (e) => errors.push(String(e.message)));
addEventListener('unhandledrejection', (e) => errors.push('promise: ' + (e.reason?.stack || e.reason)));

const bootMsg = (msg, k) => dispatchEvent(new CustomEvent('vajra:boot', { detail: { msg, k } }));
const only = params.get('systems')?.split(','); const skip = params.get('nosys')?.split(',') || [];

async function boot() {
  const list = SYSTEMS.filter(([id]) => (!only || only.includes(id)) && !skip.includes(id));
  const mods = await Promise.all(list.map(async ([id, path]) => {
    try { return [id, (await import(path)).default]; } catch (e) { console.warn(`[boot] ${id} failed to import: ${e.message}`); errors.push(`import ${id}: ${e.message}`); return [id, null]; }
  }));
  for (const [id, C] of mods) if (C) try { G[id] = new C(G); G[id].__id = id; G.systems.push(G[id]); } catch (e) { console.error(`[boot] ${id} constructor`, e); errors.push(`ctor ${id}: ${e.stack}`); G[id] = undefined; }
  let i = 0;
  for (const s of G.systems) {
    bootMsg(s.__id, i++ / G.systems.length);
    try { await s.init?.(); } catch (e) { console.error(`[boot] ${s.__id} init`, e); errors.push(`init ${s.__id}: ${e.stack}`); }
  }
  for (const s of G.systems) safe(s, 'start');
  bootMsg('ready', 1);
}
const failed = new Map();
function safe(s, m, a) {
  if (!s[m]) return;
  try { s[m](a); } catch (e) {
    const k = s.__id + '.' + m, n = (failed.get(k) || 0) + 1; failed.set(k, n);
    if (n <= 3) { console.error(`[${k}]`, e); errors.push(`${k}: ${e.stack}`); }
  }
}
const CHAPTERS = [1, 2, 3, 4]; let tidyT = 0;
/** What lies two chapters away is not coming back soon: its files, models and textures go, once the new place stands and the doors have closed behind her. */
function tidy(id) {
  clearTimeout(tidyT); tidyT = setTimeout(async () => {
    try { await G.world?.ready?.(id); } catch { /* reported by the world */ } if (G.chapter !== id || !G.assets?.release) return; const near = (n) => Math.abs(n - id) < 2, ch = (n) => 'ch' + n;
    try { const files = G.assets.release(CHAPTERS.filter((n) => !near(n)).map(ch), CHAPTERS.filter(near).map(ch)), bytes = G.mat?.sweep?.(G.scene, files) || 0; if (bytes) console.info(`[main] chapter ${id}: ${(bytes / 1e6).toFixed(0)} MB of textures given back`); } catch (e) { console.error('[main] tidy', e); errors.push('tidy: ' + e.stack); }
  }, 4000);
}
/** The one place where the chapter changes. Emits chapter:leave {id, next, near}, then every onChapter(id, prev), then chapter:enter {id, prev}. */
export function setChapter(id) { if (id === G.chapter) return; const prev = G.chapter; if (prev) G.events.emit('chapter:leave', { id: prev, next: id, near: Math.abs(id - prev) === 1 }); G.chapter = id; for (const s of G.systems) if (s.onChapter) try { s.onChapter(id, prev); } catch (e) { console.error(e); errors.push(`onChapter ${s.__id}: ${e.stack}`); } G.events.emit('chapter:enter', { id, prev }); tidy(id); }
G.setChapter = setChapter;

let acc = 0;
/** Advance simulation by real seconds. */
function simulate(real) {
  const T = G.time; T.real += real;
  let k = 1;
  if (T._hit > 0) { if (!G.paused) T._hit -= real; k = 0.02; } else if (T._slow > 0) { if (!G.paused) T._slow -= real; k = T._slowScale; } // a pause does not eat the slow motion it was opened in
  k *= T.pace; T.scale = k; const dt = G.paused ? 0 : real * k; T.dt = dt; T.t += dt; acc += dt;
  let n = 0; while (acc >= T.fixed - 1e-9 && n++ < 6) { acc -= T.fixed; for (const s of G.systems) safe(s, 'fixedUpdate', T.fixed); }
  if (n >= 6) acc = 0;
  G.realDt = real;
  for (const s of G.systems) if (s !== G.render) safe(s, 'update', dt);
  for (const s of G.systems) if (s !== G.render) safe(s, 'lateUpdate', dt);
}
let last = 0, lost = false;
function frame(now) {
  requestAnimationFrame(frame);
  if (lost) return;
  const real = Math.min(0.1, Math.max(0, (now - last) / 1000)); last = now; G.time.frame++;
  if (G.input?.poll) safe(G.input, 'poll'); simulate(real); if (G.render?.render) safe(G.render, 'render', real);
}
G.canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); lost = true; G.events.emit('gl:lost'); });
G.canvas.addEventListener('webglcontextrestored', () => { lost = false; G.events.emit('gl:restored'); });

const ready = boot().then(() => {
  if (!G.harness) { last = performance.now(); requestAnimationFrame(frame); }
  else if (params.get('chapter') && !params.has('beat') && params.get('story') !== '1' && params.get('menu') !== '1') return stand(+params.get('chapter'));
});
/** ?harness=1&chapter=N: the chapter is there, and she stands in it, before anybody looks. */
async function stand(ch) {
  setChapter(ch); try { await G.world?.ready?.(ch); } catch (e) { console.error(e); } const s = G.world?.spawnPoint?.(ch), P = G.player; if (!s || !P?.teleport) return;
  const g = G.physics?.ground?.(s.pos.x, s.pos.z, s.pos.y + 1.5); if (g && Math.abs(g.y - s.pos.y) < 3) s.pos.y = g.y; P.teleport(s.pos, s.yaw); G.cam?.look?.(s.yaw, -0.13); G.cam?.cut?.();
}
window.__H = {
  G, ready, errors,
  step(n = 1, dt = 1 / 60) { for (let i = 0; i < n; i++) { G.time.frame++; if (G.input?.poll) safe(G.input, 'poll'); simulate(dt); } },
  async play(sec, dt = 1 / 60) { const ch = new MessageChannel(); const tick = () => new Promise((r) => { ch.port1.onmessage = r; ch.port2.postMessage(0); }); for (let i = 0, n = Math.round(sec / dt); i < n; i++) { this.step(1, dt); await tick(); } },
  render(accum = 1) { for (let i = 0; i < accum; i++) { G.time.frame++; safe(G.render, 'render', 1 / 60); } },
  setCam(x, y, z, tx, ty, tz, fov) { G.camOverride = { pos: [x, y, z], target: [tx, ty, tz], fov }; const c = G.camera; c.position.set(x, y, z); if (fov) { c.fov = fov; c.updateProjectionMatrix(); } c.lookAt(tx, ty, tz); c.updateMatrixWorld(true); },
  state() { const o = { chapter: G.chapter, t: +G.time.t.toFixed(2) }; for (const s of G.systems) if (s.debugState) try { o[s.__id] = s.debugState(); } catch (e) { o[s.__id] = 'ERR ' + e.message; } return o; },
};
