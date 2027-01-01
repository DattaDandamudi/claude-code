// G.world: the land and everything standing on it.
//   terrain                       heightAt normalAt surfaceAt holeAt mask raycast river (see terrain.js)
//   place(id, opts) spawn(id, opts) piece(id) commit(chapter) collectStatic(center, radius)      kits, see instancer.js
//   light(opts) -> handle         see lights.js            lights.glow: flame list for volumetrics
//   trigger(opts) interact(opts) wait(id) fire(id)         see triggers.js
//   water(opts) -> handle         kept in `waters`, handed to G.water / the renderer's water pass when there is one, and announced as world:water {opts}
//   add(object3D, chapter?) -> object      loose objects that live and die with a chapter    chapterGroup(ch) -> Group
//   spawnPoint(id) -> {pos:Vector3, yaw}   mood(name, seconds)   regrow(k 0..1, seconds=0)   rain comes through weather
//   ready(ch?) -> Promise         that chapter (default: current) is built, its kits baked and its colliders in the physics world
//   autoChapter                   true: walking over a chapter border calls G.setChapter. Off while a cutscene plays.
// A chapter file (chapters/chN.js: {id, build(G), enter(G), leave(G)}) calls these from build(); `chapter` defaults to the one being built. build may be async.
// The current chapter and both neighbours stay resident; others are dropped and rebuilt when you come back. Emits world:built {chapter}, world:regrow {k}.
import * as THREE from 'three';
import * as L from './layout.js';
import Terrain from './terrain.js';
import Instancer from './instancer.js';
import Lights from './lights.js';
import Triggers from './triggers.js';
import Vegetation from './vegetation.js';
import { Moods, MOODS, CHAPTER_MOOD } from './moods.js';

export default class World {
  static id = 'world';
  constructor(G) {
    this.G = G; this.root = new THREE.Group(); this.root.name = 'world'; this.root.matrixAutoUpdate = false; this.terrain = new Terrain(G); this.kits = new Instancer(G, this); this.lights = new Lights(G); this.triggers = new Triggers(G); this.moods = new Moods(G); this.vegetation = new Vegetation(G, this);
    this.root.add(this.terrain.group, this.kits.group, this.kits.rtGroup, this.lights.group, this.vegetation.group); this.chapters = new Map(); this.waters = []; this.building = null; this.autoChapter = true; this.moodOnEnter = true; this._k = 0; this._rg = null; this._chain = Promise.resolve(); this._edge = 0; this._stale = new Set(); this.errors = [];
  }
  /** Runs as the renderer starts a frame, when the camera is final: the renderer refreshes scene matrices first, and that call comes through here. */
  _preRender() { const f = this.G.time.frame; if (f === this._pf || !this.inited) return; this._pf = f; const dt = this._dt; this._dt = 0; this.G.camera.updateMatrixWorld(); this.lights.update(dt); this.vegetation.update(); const s = this.G.render?.env?.sun; if (s) this.terrain.updateSun(s.dir); }
  async init() {
    this._dt = 0; const base = THREE.Object3D.prototype.updateMatrixWorld; this.root.updateMatrixWorld = (force) => { try { this._preRender(); } catch (e) { if (!this._pfail) { this._pfail = true; console.error('[world] frame', e); this.errors.push('frame: ' + e.message); } } base.call(this.root, force); };
    this.G.scene.add(this.root); const T = this.terrain; try { await T.load(); T.build(); } catch (e) { console.error('[world] terrain', e); this.errors.push('terrain: ' + e.message); }
    if (this.G.params.get('ground') !== 'plain') this._layers(); try { await this.vegetation.init(); } catch (e) { console.error('[world] vegetation', e); this.errors.push('vegetation: ' + e.message); }
    this.mood(CHAPTER_MOOD[1], 0); this.inited = true;
  }
  /** The eight ground sets as one texture array per map. Fetched apart from the library because it lets go of the pixels once they are on the GPU. */
  _layers(alias = null) {
    const M = this.G.mat, A = this.G.assets; if (!M?.has?.('dust_ground')) return; const base = new URL('../../assets/textures/', import.meta.url).href, cap = Math.min(this.G.render?.q?.textureSize || 2048, M.maxSize || 4096, +this.G.params.get('ground') || 4096);
    const get = async (f) => { const n = f.slice(0, -4), id = (alias?.[n] || n) + f.slice(-4), l = A?.ktx2?.loadAsync ? A.ktx2 : await (typeof M.loader === 'function' ? M.loader() : M.loader), t = await l.loadAsync(base + id + '.ktx2'); while (t.mipmaps.length > 3 && t.mipmaps[0].width > cap) t.mipmaps.shift(); t.anisotropy = M.anisotropy || 8; return t; };
    const all = () => this.terrain.loadLayers(get, (n) => M.info(alias?.[n] || n));
    return (this.layersReady = all().then(async (ok) => { // a set that is not there borrows its nearest relative; only if that fails too does the generated ground stay
      if (ok || alias) return ok; const near = { cracked_mud: 'dust_ground', dust_ground: 'rock_scree', river_pebbles: 'rock_scree', rock_scree: 'river_pebbles', gneiss_cliff: 'schist_carved', dry_grass_ground: 'dust_ground', moss_ground: 'dust_ground', snow: 'plaster_lime' }, miss = {};
      await Promise.all(Object.keys(near).map(async (n) => { const h = await Promise.all(['col', 'nrm', 'arm'].map((k) => fetch(`${base}${n}_${k}.ktx2`, { method: 'HEAD' }).then((r) => r.ok, () => false))); if (h.includes(false)) miss[n] = near[n]; }));
      if (!Object.keys(miss).length) return all(); alias = miss; // everything is there after all: a hiccup, ask once more
      console.info('[world] ground sets borrowed: ' + Object.entries(miss).map((e) => e.join(' <- ')).join(', ')); return all();
    }));
  }

  // ---- building ------------------------------------------------------------------------------------------------------------------------------------------
  place(id, o) { return this.kits.place(id, o); }
  spawn(id, o) { return this.kits.spawn(id, o); }
  piece(id) { return this.kits.piece(id); }
  commit(ch = this.building ?? this.G.chapter) { return this.kits.commit(ch); }
  collectStatic(c, r) { return this.kits.collectStatic(c, r); }
  light(o) { return this.lights.add({ ...o, chapter: o.chapter ?? this.building ?? undefined }); }
  trigger(o) { return this.triggers.trigger({ ...o, chapter: o.chapter ?? this.building ?? undefined }); }
  interact(o) { return this.triggers.interact({ ...o, chapter: o.chapter ?? this.building ?? undefined }); }
  wait(id) { return this.triggers.wait(id); }
  fire(id) { return this.triggers.fire(id); }
  water(o) { const w = { ...o, chapter: o.chapter ?? this.building ?? undefined, handle: null, remove: () => { const i = this.waters.indexOf(w); if (i >= 0) this.waters.splice(i, 1); w.handle?.remove?.(); } }; this.waters.push(w); const sys = this.G.water || this.G.render?.get?.('water'); try { w.handle = (sys?.add || sys?.addSurface)?.call(sys, w) || null; } catch (e) { console.error('[world] water', e); } this.G.events.emit('world:water', w); return w; }
  chapterGroup(ch = this.building ?? this.G.chapter) { let c = this.chapters.get(ch); if (!c) c = this._slot(ch); return c.group; }
  /** Something that arrives after its chapter was left behind (a model that loaded slowly) is not put up. */
  add(o, ch) { const n = ch ?? this.building ?? this.G.chapter; if (!this.chapters.has(n) && this.G.chapter && Math.abs(n - this.G.chapter) > 1) return o; this.chapterGroup(n).add(o); return o; }
  spawnPoint(id) { const s = L.SPAWNS[id ?? this.G.chapter]; if (!s) return null; return { pos: new THREE.Vector3(s.pos[0], this.terrain.holeAt(s.pos[0], s.pos[2]) || L.chapterAt(s.pos[2]) === 3 ? s.pos[1] : this.terrain.heightAt(s.pos[0], s.pos[2]), s.pos[2]), yaw: s.yaw }; }
  mood(name, seconds = 0, extra) { return this.moods.apply(name, seconds, extra); }
  static MOODS = MOODS;
  /** 0 drought, 1 the world after the waters are freed. With seconds it grows there by itself. */
  regrow(k, seconds = 0) { k = Math.min(1, Math.max(0, k)); if (seconds > 0) { this._rg = { from: this._k, to: k, t: 0, d: seconds }; return; } this._rg = null; this._setRegrow(k); }
  _setRegrow(k) { this._k = k; this.terrain.regrow(k); this.vegetation.regrow(k); this.G.events.emit('world:regrow', { k }); }
  get regrown() { return this._k; }

  // ---- streaming ------------------------------------------------------------------------------------------------------------------------------------------
  _slot(ch) { const group = new THREE.Group(); group.name = `chapter-${ch}`; this.root.add(group); const c = { id: ch, group, mod: null, promise: null, state: 'empty', entered: false, ms: 0 }; this.chapters.set(ch, c); return c; }
  load(ch) {
    if (ch < 1 || ch > 4) return Promise.resolve(null); const c = this.chapters.get(ch) || this._slot(ch); if (c.promise) return c.promise; c.state = 'loading';
    return (c.promise = this._chain = this._chain.then(async () => { // one at a time, so `building` is unambiguous
      if (c.dead) return c; if (this._stale.delete(ch)) this._purge(ch); const t0 = performance.now(); try { c.mod = (await import(`./chapters/ch${ch}.js`)).default; } catch (e) { if (!/Failed to fetch|Cannot find|404|error loading/i.test(e.message)) { console.error(`[world] ch${ch}`, e); this.errors.push(`ch${ch}: ${e.message}`); } else console.info(`[world] chapter ${ch} has no file yet`); }
      this.building = ch; try { await this.vegetation.scatter(ch); } catch (e) { console.error('[world] scatter', e); this.errors.push('scatter: ' + e.message); } try { await c.mod?.build?.(this.G); } catch (e) { console.error(`[world] ch${ch} build`, e); this.errors.push(`ch${ch} build: ${e.message}`); }
      try { await this.kits.commit(ch); } catch (e) { console.error(`[world] ch${ch} commit`, e); this.errors.push(`ch${ch} commit: ${e.message}`); } this.building = null; try { await this.G.physics?.build?.(); } catch (e) { console.error('[world] physics', e); }
      c.ms = performance.now() - t0; c.state = 'ready'; if (this.G.chapter === ch) this._enter(c); this._visible(); this.G.events.emit('world:built', { chapter: ch }); return c;
    }));
  }
  ready(ch = this.G.chapter || 1) { return this.load(ch); }
  _enter(c) { if (c.entered || c.state !== 'ready') return; c.entered = true; try { c.mod?.enter?.(this.G); } catch (e) { console.error(`[world] ch${c.id} enter`, e); this.errors.push(`enter ch${c.id}: ${e.message}`); } }
  _purge(ch) { this.kits.dropChapter(ch); this.lights.dropChapter(ch); this.triggers.dropChapter(ch); this.vegetation.dropChapter(ch); for (const w of this.waters.filter((q) => q.chapter === ch)) w.remove(); }
  drop(ch) {
    const c = this.chapters.get(ch); if (!c) return; if (c.entered) { try { c.mod?.leave?.(this.G); } catch (e) { console.error(e); } } c.dead = true; this.chapters.delete(ch); if (c.state === 'ready') { try { c.mod?.dispose?.(this.G); } catch (e) { console.error(e); } } else if (c.promise) { this._stale.add(ch); c.promise.then(() => { if (this._stale.has(ch) && !this.chapters.has(ch)) { this._stale.delete(ch); this._purge(ch); } }); } this._purge(ch);
    c.group.traverse((o) => { if (o.isMesh && o.geometry && !o.userData.shared) o.geometry.dispose(); }); c.group.removeFromParent();
  }
  onChapter(id, prev) {
    const p = this.chapters.get(prev); if (p?.entered) { p.entered = false; try { p.mod?.leave?.(this.G); } catch (e) { console.error(e); } }
    if (this.moodOnEnter && CHAPTER_MOOD[id]) this.mood(CHAPTER_MOOD[id], prev && Math.abs(prev - id) === 1 && this.G.time.t > 1 ? 14 : 0);
    for (const ch of [...this.chapters.keys()]) if (Math.abs(ch - id) > 1) this.drop(ch); this.load(id).then((c) => { if (c && this.G.chapter === id) this._enter(c); }); const c = this.chapters.get(id); if (c?.state === 'ready') this._enter(c); if (!this.G.params.has('solo')) { this.load(id + 1); this.load(id - 1); } this._visible();
  }
  _visible() { for (const c of this.chapters.values()) c.group.visible = true; }

  // ---- frame ------------------------------------------------------------------------------------------------------------------------------------------------
  update(dt) {
    const G = this.G; if (this._rg) { const r = this._rg; r.t += dt; const u = Math.min(1, r.t / r.d); this._setRegrow(r.from + (r.to - r.from) * u); if (u >= 1) this._rg = null; }
    this.kits.refit(); this.moods.update(dt); this.triggers.update(dt); const c = this.chapters.get(G.chapter); if (c?.entered) c.mod?.update?.(G, dt);
    if (this.autoChapter && !G.harness && G.chapter && G.player?.pos && !G.cine?.playing) { const z = G.player.pos.z, ch = L.chapterAt(z); if (ch !== G.chapter && Math.abs(ch - G.chapter) === 1) { const b = L.CHAPTER_BOUNDS[ch], d = Math.min(Math.abs(z - b.z0), Math.abs(z - b.z1)); this._edge = d > 3 ? this._edge + dt : 0; if (this._edge > 0.4) { this._edge = 0; G.setChapter(ch); } } else this._edge = 0; }
  }
  lateUpdate(dt) { this._dt += dt; }
  debugState() { const t = this.terrain, k = this.kits.stats; return { terrain: { nodes: t.stats.nodes, tris: t.stats.tris, farTris: t.stats.farTris, ms: Object.fromEntries(Object.entries(t._ms).map(([a, b]) => [a, Math.round(b)])), layers: t.layerInfo ? 'ktx2' : 'stand-in' }, kits: { ...k, standIns: this.kits.placeholders.size }, chapters: Object.fromEntries([...this.chapters].map(([i, c]) => [i, `${c.state} ${Math.round(c.ms)}ms`])), lights: this.lights.debugState(), veg: this.vegetation.debugState(), ...this.triggers.debugState(), mood: this.moods.current, regrow: this._k, waters: this.waters.length, errors: this.errors }; }
}
