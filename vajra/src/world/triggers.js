// Volumes the player walks into, and things the player can use.
//   trigger({id, shape:{type:'sphere'|'box'|'cylinder', pos:[x,y,z], r, h, size:[w,h,d], rotY}, once=true, chapter, onEnter(G), onExit(G), enabled=true}) -> handle {id, inside, fired, enable(b), reset(), remove()}
//       shape shorthand: {pos, r} is a sphere, {pos, size} a box. y of a box or cylinder is its floor.
//   interact({id, pos:[x,y,z]|Object3D|()=>Vector3, radius=2.2, key='ui.interact', action='interact', hold=0, facing=true, priority=0, once=false, enabled, onUse(G)}) -> handle {enable(b), remove()}
//   wait(id) -> Promise     resolves when that trigger fires or that interactable is used (at once if a `once` trigger already has)
// Emits: trigger:enter {id}  trigger:exit {id}  interact:prompt {key, action, id, hold, k}|null  interact:use {id}
import * as THREE from 'three';
const _p = new THREE.Vector3(), _f = new THREE.Vector3();
const arr = (p) => (p?.isVector3 ? [p.x, p.y, p.z] : Array.isArray(p) ? p.slice() : [p?.x || 0, p?.y || 0, p?.z || 0]);

export default class Triggers {
  constructor(G) { this.G = G; this.list = new Map(); this.uses = new Map(); this.prompt = null; this.waiting = new Map(); this.holdT = 0; this.locked = false; }
  trigger(o) {
    const s = o.shape || o, type = s.type || (typeof s === 'string' ? s : s.size ? 'box' : s.h ? 'cylinder' : 'sphere'), T = { id: o.id, type, pos: arr(s.pos || o.pos), r: s.r ?? s.radius ?? o.radius ?? 3, h: s.h ?? o.h ?? 6, size: s.size || o.size || [4, 6, 4], cos: Math.cos(s.rotY || 0), sin: Math.sin(s.rotY || 0), once: o.once !== false, on: o.enabled !== false, inside: false, fired: false, chapter: o.chapter, onEnter: o.onEnter, onExit: o.onExit,
      enable: (b = true) => { T.on = b; if (!b) T.inside = false; }, reset: () => { T.fired = T.inside = false; }, remove: () => { if (this.list.get(T.id) === T) this.list.delete(T.id); } };
    this.list.set(T.id, T); return T;
  }
  interact(o) {
    const I = { radius: 2.2, key: 'ui.interact', action: 'interact', hold: 0, facing: true, priority: 0, once: false, ...o, on: o.enabled !== false, used: 0, enable: (b = true) => { I.on = b; if (!b && this.prompt === I) this._show(null); }, remove: () => { I.enable(false); if (this.uses.get(I.id) === I) this.uses.delete(I.id); } };
    I.at = typeof o.pos === 'function' ? o.pos : o.pos?.isObject3D ? () => _p.setFromMatrixPosition(o.pos.matrixWorld) : ((v) => () => v)(new THREE.Vector3(...arr(o.pos))); this.uses.set(I.id, I); return I;
  }
  wait(id) { const t = this.list.get(id); if (t?.fired && t.once) return Promise.resolve(id); return new Promise((ok) => { let w = this.waiting.get(id); if (!w) this.waiting.set(id, (w = [])); w.push(ok); }); }
  _done(id) { const w = this.waiting.get(id); if (w) { this.waiting.delete(id); for (const f of w) f(id); } }
  inside(T, p) {
    const x = p.x - T.pos[0], y = p.y - T.pos[1], z = p.z - T.pos[2]; if (T.type === 'sphere') return x * x + y * y + z * z < T.r * T.r; if (T.type === 'cylinder') return x * x + z * z < T.r * T.r && y > -.6 && y < T.h;
    const u = x * T.cos - z * T.sin, v = x * T.sin + z * T.cos; return Math.abs(u) < T.size[0] / 2 && Math.abs(v) < T.size[2] / 2 && y > -.6 && y < T.size[1];
  }
  playerPos(out) { const P = this.G.player, v = P?.pos || P?.position || P?.object?.position; return v ? out.set(v.x ?? v[0], v.y ?? v[1], v.z ?? v[2]) : null; }
  /** Fire a trigger or use an interactable from code (tests, cutscenes that carry the player). */
  fire(id) { const T = this.list.get(id); if (T) { T.fired = true; this.G.events?.emit('trigger:enter', { id }); T.onEnter?.(this.G); this._done(id); return true; } const I = this.uses.get(id); if (I) { this._use(I); return true; } return false; }
  _use(I) { I.used++; if (I.once) I.enable(false); this._show(null); this.G.events?.emit('interact:use', { id: I.id }); try { I.onUse?.(this.G); } catch (e) { console.error(`[interact] ${I.id}`, e); } this._done(I.id); }
  _show(I) { if (this.prompt === I) return; this.prompt = I; this.holdT = 0; this.G.events?.emit('interact:prompt', I ? { key: I.key, action: I.action, id: I.id, hold: I.hold, k: 0 } : null); }
  update(dt) {
    const p = this.playerPos(_pp); if (!p) { if (this.prompt) this._show(null); return; } const ev = this.G.events;
    for (const T of this.list.values()) {
      if (!T.on || (T.once && T.fired)) continue; const k = this.inside(T, p); if (k === T.inside) continue; T.inside = k;
      if (k) { T.fired = true; ev?.emit('trigger:enter', { id: T.id }); try { T.onEnter?.(this.G); } catch (e) { console.error(`[trigger] ${T.id}`, e); } this._done(T.id); } else { ev?.emit('trigger:exit', { id: T.id }); try { T.onExit?.(this.G); } catch (e) { console.error(`[trigger] ${T.id}`, e); } }
    }
    let best = null, score = 1e9; if (!this.locked && !this.G.cine?.playing && !this.G.paused && this.G.player?.control !== false) { const yaw = this.G.player?.yaw; for (const I of this.uses.values()) { if (!I.on) continue; const q = I.at(); if (!q) continue; const dx = q.x - p.x, dz = q.z - p.z, dy = q.y - p.y, d = Math.hypot(dx, dz); if (d > I.radius || Math.abs(dy) > 2.6) continue; let s = d - I.priority * 10; if (I.facing && d > .6) { if (yaw !== undefined) _f.set(Math.sin(yaw), 0, Math.cos(yaw)); else this.G.camera.getWorldDirection(_f); const c = (dx * _f.x + dz * _f.z) / d; if (c < -.35) continue; s += (1 - c) * .8; } if (I === this.prompt) s -= .3; if (s < score) { score = s; best = I; } } }
    this._show(best); if (!best) return; const In = this.G.input; if (!In) return;
    if (!best.hold) { if (In.pressed?.('interact')) this._use(best); return; }
    if (In.down?.('interact') || In.held?.('interact')) { this.holdT += dt; ev?.emit('interact:hold', { id: best.id, k: Math.min(1, this.holdT / best.hold) }); if (this.holdT >= best.hold) this._use(best); } else if (this.holdT) { this.holdT = 0; ev?.emit('interact:hold', { id: best.id, k: 0 }); }
  }
  dropChapter(ch) { for (const [id, T] of this.list) if (T.chapter === ch) this.list.delete(id); for (const [id, I] of this.uses) if (I.chapter === ch) { I.enable(false); this.uses.delete(id); } }
  debugState() { return { triggers: this.list.size, interactables: this.uses.size, prompt: this.prompt?.id || null }; }
}
const _pp = new THREE.Vector3();
