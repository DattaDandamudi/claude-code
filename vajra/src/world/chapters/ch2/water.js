// The last pool under the open sky. Black and low until she gives her word; then it climbs after her, lifts the lamps off the ledges one row at a time, and stops a hand below the terrace.
// Under the surface lies a plate the player stands on up to the waist: she can be carried, never drowned. It waits for her while she is under a roof.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { POOL, FLOOR, CZ, wallD } from './plan.js';

const WADE = 0.98, NEAR = 48, // dishes drawn whole at once
  PI2 = Math.PI * 2, clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export class Pool {
  constructor(G, ctx) {
    this.G = G; this.ctx = ctx; this.body = G.world.water({ kind: 'pool', rect: [-27.4, -212.8, 27.4, -157.6], level: POOL.level, depth: POOL.depth, look: 'black', wet: 0.55 }); this.rising = false; this.up = 0; this.floaters = []; this.t = 0; this.drop = 0; this._m = new THREE.Matrix4(); this.wade = false;
    const g = new THREE.BoxGeometry(56, 0.5, 56); g.translate(0, -0.25, 0); this.plate = G.physics?.addMoving?.(g, { surface: 'water', id: 'ch2.float', matrix: this._m.makeTranslation(0, -400, CZ) }) || null; this._down = true;
  }
  get level() { return this.body.level; }
  /** 'low' | 'high' | 'rising' at once, for restarts. */
  set(s) { this.rising = s === 'rising'; this.body.setLevel(s === 'high' ? POOL.top : s === 'rising' ? Math.max(this.level, FLOOR + 0.1) : POOL.level); if (s !== 'rising') this.gush = false; if (s === 'low') this._drop(); this._plate(); for (let i = 0; i < 2; i++) this._lift(this.level, true); this._drown(true); }
  start() { this.rising = true; this.body.agitate = 0.6; }
  get done() { return this.level >= POOL.top - 0.02; }
  _plate() { const on = this.level > FLOOR + 0.15; if (!this.plate || (!on && this._down)) return; this._down = !on; this._m.makeTranslation(0, on ? this.level - WADE : -400, CZ); this.plate.set(this._m); }
  _roof(p) { const P = this.G.physics; if (!P?.raycast) return false; const h = P.raycast({ x: p.x, y: p.y + 1.1, z: p.z }, { x: 0, y: 1, z: 0 }, 3.6, (this._h ||= { point: new THREE.Vector3(), normal: new THREE.Vector3() })); return !!h; }
  /** Before the player moves. */
  fixed(h) {
    if (this.rising && !this.done) {
      const p = this.G.player?.pos, cine = !!this.G.cine?.playing; let v = 0.34; if (p) { const gap = p.y - 0.75 - this.level; v += clamp(gap * 0.16, 0, 1.15); if (gap < 1 && (this._rt = (this._rt || 0) - h) <= 0) { this._rt = 0.25; this._ro = this._roof(p); } if (!cine && gap < 0.2 && this._ro) v = 0; } if (cine) v = 0.4; if (this.level < FLOOR + 0.9) v = Math.min(v, 0.24); // the floor fills first, under the running mouths
      this.v = (this.v || 0) + (v - (this.v || 0)) * Math.min(1, h * 1.5);
      const y = Math.min(POOL.top, this.level + this.v * h); this.body.level = this.body.prevLevel = y; this.body.setLevel(y); this.body.agitate = Math.max(this.body.agitate || 0, 0.25 + 0.3 * this.v);
    }
    this._plate(); if (this.level < FLOOR - 0.3) this._quench();
    // the dry pool is a hole she cannot climb out of: its lip turns her back, and if something threw her in it gives her back
    const P = this.G.player, p = P?.pos; if (!p || this.level > FLOOR - 0.3 || this.G.cine?.playing || this.G.boss?.fighting) return; const H = POOL.half + 0.42, x = p.x, z = p.z - CZ; if (Math.abs(x) > H || Math.abs(z) > H || p.y > FLOOR + 2.2) { this.in = 0; return; }
    if (p.y > FLOOR - 0.4) { const ax = H - Math.abs(x), az = H - Math.abs(z), v = P.vel; if (Math.min(ax, az) > 1.5) return; if (ax < az) { p.x = Math.sign(x) * H; if (v && v.x * Math.sign(x) < 0) v.x = 0; } else { p.z = CZ + Math.sign(z) * H; if (v && v.z * Math.sign(z) < 0) v.z = 0; } } else if ((this.in = (this.in || 0) + h) > 0.8) { this.in = 0; const k = (H + 0.5) / Math.max(Math.abs(x), Math.abs(z), 0.01); this.G.fx?.burst?.('wet_splash', { pos: p.clone(), scale: 1.4 }); P.teleport?.(new THREE.Vector3(x * k, FLOOR + 0.05, CZ + z * k), P.yaw); }
  }
  /** What is made of drought does not swim: a husk thrown or lured over the lip is gone in a breath of steam. */
  _quench() {
    for (const e of this.G.enemies?.list || []) { if (!e.alive || e.under || e.state === 'rise' || e.state === 'reform' || e.pos.y > FLOOR - 0.5 || Math.abs(e.pos.x) > POOL.half + 0.2 || Math.abs(e.pos.z - CZ) > POOL.half + 0.2) continue; const at = new THREE.Vector3(e.pos.x, this.level, e.pos.z); this.G.fx?.burst?.('wet_splash', { pos: at, scale: 1.6 }); this.G.fx?.burst?.('steam', { pos: at, scale: 1.6 }); this.G.water?.disturb?.(at, 0.5, 1); e.takeHit?.({ dmg: e.hp + 1, type: 'water', kind: 'drown', poise: 0, dir: new THREE.Vector3(0, -1, 0), point: at }); }
  }
  /** The four stone mouths of the floor run until the water has closed them; lotus opens on what is left when it stands still. */
  _mouths() {
    const W = this.G.world, y = this.level; if (!this.falls) { this.falls = []; const v = new THREE.Vector3(); for (const h of this.ctx.spouts || []) { v.set(0, 0.98, 0.56).applyMatrix4(h.matrix); const e = h.matrix.elements; try { const w = W.water({ kind: 'fall', pos: [v.x, v.y, v.z], dir: [e[8], e[10]], width: 0.42, height: v.y - FLOOR, speed: 1.5, foam: 0.5 }); w.hidden = true; w.visible = false; this.falls.push({ w, v: v.clone(), on: false, snd: null }); } catch (x) { console.warn('[ch2] fall', x.message); } } }
    for (const f of this.falls) { const on = (this.rising || this.gush) && y < f.v.y - 0.08; if (on === f.on) continue; f.on = on; f.w.hidden = !on; if (on) { f.w.front = 0; f.w.fill?.(1, 0.9); f.snd = this.G.audio?.loop?.('water_loop', { pos: f.v, gain: 0.5 }) || null; f.fx = this.G.fx?.attach?.('waterfall_mist', new THREE.Vector3(f.v.x, FLOOR + 0.2, f.v.z), { scale: 0.35 }) || null; } else { f.snd?.stop?.(1.5); f.fx?.stop?.(0.5); } }
    const bloom = y > POOL.top - 1.2; if (bloom && !this.lotus) { this.lotus = []; for (const r of [[-11, -199.6, 11, -193.5], [-25, -208, -14.5, -196], [14.5, -208, 25, -196]]) { const l = this.G.water?.lotus?.({ body: this.body, n: 7, pads: 8, seed: 21 + this.lotus.length, rect: r, chapter: 2 }); if (!l) continue; this.lotus.push(l); for (const m of l.meshes || l.g?.meshes || []) { m.castShadow = false; m.boundingSphere = new THREE.Sphere(new THREE.Vector3((r[0] + r[2]) / 2, y, (r[1] + r[3]) / 2), Math.hypot(r[2] - r[0], r[3] - r[1]) / 2 + 2.5); m.frustumCulled = true; } } // leaves that lie on black water throw no shadow anyone could see
    } else if (!bloom && this.lotus) { for (const l of this.lotus) l.remove?.(); this.lotus = null; }
  }
  // ---- lamps that the water takes
  async build() {
    // two sizes of the same dish: near ones whole, the rest as coarse as the kit has them (hundreds float at once)
    const P = await this.G.world.kits._piece('kit_temple/diya'), N = this.ctx.lamps.count().n, one = (q) => { const g = q.mesh.geometry.index ? q.mesh.geometry.toNonIndexed() : q.mesh.geometry.clone(), o = new THREE.BufferGeometry(); for (const k of ['position', 'normal', 'uv']) { const a = g.attributes[k]; if (!a) continue; const n = a.itemSize, f = new Float32Array(a.count * n); for (let i = 0; i < a.count; i++) for (let j = 0; j < n; j++) f[i * n + j] = a.getComponent(i, j); o.setAttribute(k, new THREE.BufferAttribute(f, n)); } return o.applyMatrix4(new THREE.Matrix4().multiplyMatrices(P.inv, q.mesh.matrixWorld)); };
    this._all = new THREE.Sphere(new THREE.Vector3(0, FLOOR, CZ), 43);
    this.meshes = [0, Math.min(2, P.lods.length - 1)].map((l, far) => { const by = new Map(); for (const q of P.lods[l].parts) { const nm = (q.material.userData?.name || q.material.name || '').replace(/^M_/, '').replace(/#.*/, ''); (by.get(nm) || by.set(nm, []).get(nm)).push(one(q)); } return [...by].map(([nm, L]) => { const m = new THREE.InstancedMesh(mergeGeometries(L), this.G.mat?.get?.(nm, { use: 'instanced' }) || new THREE.MeshStandardMaterial({ color: 0x9a5a3a }), far ? N : NEAR); m.name = 'ch2-floating-' + nm + (far ? '-far' : ''); m.count = 0; m.boundingSphere = this._all; m.castShadow = false; m.receiveShadow = true; m.visible = false; m.userData.rt = false; this.G.world.add(m); return m; }); });
  }
  /** Everything between the last level and this one lets go of the stone. */
  _lift(y, now = false) {
    const L = this.ctx.lamps, R = L.r; if (y < FLOOR + 0.05) return; for (const g of L.groups.values()) for (const i of g.items) { if (i.float || i.y + 0.05 > y) continue;
      const inside = Math.abs(i.x) < 12.3 && i.z < -200.9; i.float = true; if (inside || !i.dish) { if (i.h.on) { i.h.douse(0.25); if (!now && R.chance(0.3)) this.G.fx?.burst?.('steam', { pos: new THREE.Vector3(i.x, y, i.z), scale: 0.35 }); } i.sunk = true; continue; }
      i.dish.setVisible(false); if (!i.h.on) { i.sunk = true; continue; } const dx = i.x, dz = i.z - CZ, m = Math.max(Math.abs(dx), Math.abs(dz)) || 1, go = 1.2 + R() * R() * 9, k = Math.max(0, 1 - go / m); // away from its wall, a little or a lot
      const f = { i, x: i.x, z: i.z, tx: dx * k + (R() - 0.5) * 2.2, tz: CZ + dz * k + (R() - 0.5) * 2.2, a: R() * PI2, s: Math.min(2, i.k * 1.05), t0: now ? -99 : this.t, ph: R() * PI2, r0: i.h.pos.y - i.y }; if (f.tz < -200 && Math.abs(f.tx) < 13) f.tz = -199.4 + R(); i.fl = f; this.floaters.push(f); }
  }
  /** No fire burns under water: pillars, bowls, the glow of the gallery. What the chapter lights again on a restart is lit by Stage.set; the bowls one kneels at come back with the dry floor. */
  _drown(now = false) { const y = this.level, S = this.ctx.stage; if (!S || y < FLOOR + 0.1) return; for (const h of [...S.pillars.map((p) => p.fire), ...S.floor.map((f) => f.handle), ...(this.ctx.rests || []), this.ctx.galleryGlow]) { if (!h?.on || h.pos.y > y + 0.04) continue; h.douse(0.25); if (!now && h !== this.ctx.galleryGlow) this.G.fx?.burst?.('steam', { pos: new THREE.Vector3(h.pos.x, y, h.pos.z), scale: 0.9 }); } }
  _drop() { for (const h of this.ctx.rests || []) h.light(0.01); for (const g of this.ctx.lamps.groups.values()) for (const i of g.items) if (i.float) { i.float = i.sunk = false; i.fl = null; i.dish?.setVisible(true); i.h.set({ pos: [i.x, i.y + 0.08, i.z] }); } this.floaters.length = 0; for (const m of (this.meshes || []).flat()) { m.count = 0; m.visible = false; } }
  update(dt) {
    this.t += dt; const y = this.level; this._mouths(); if (this.rising || y > FLOOR) { this._lift(y); this._drown(); } const F = this.floaters, n = F.length; if (!n) return; const m = this._m, q = (this._q ||= new THREE.Quaternion()), v = (this._v ||= new THREE.Vector3()), s = (this._s ||= new THREE.Vector3()), e = (this._e ||= new THREE.Euler()), t = this.t, [A, B] = this.meshes || [[], []], c = this.G.camera.position; let na = 0, nb = 0;
    for (let k = 0; k < n; k++) { const f = F[k], u = t - f.t0, ease = 1 - Math.exp(-u * 0.09), lim = wallD(Math.min(5, Math.max(0, Math.ceil(-y / 4 - 0.02)))) - 0.35; let x = f.x + (f.tx - f.x) * ease + 0.22 * Math.sin(t * 0.13 + f.ph), z = f.z + (f.tz - f.z) * ease + 0.22 * Math.cos(t * 0.11 + f.ph * 2); if (y < FLOOR + 4) { x = clamp(x, -lim, lim); z = clamp(z, CZ - lim, CZ + lim); }
      const b = y + 0.006 * Math.sin(t * 1.3 + f.ph) + 0.004 * Math.sin(t * 2.1 + x * 2); v.set(x, b - 0.012 * f.s, z); q.setFromEuler(e.set(0.05 * Math.sin(t * 1.1 + f.ph), f.a + t * 0.03 * (f.ph > 3 ? 1 : -1), 0.05 * Math.cos(t * 0.9 + f.ph))); s.setScalar(f.s); m.compose(v, q, s); const d2 = v.distanceToSquared(c); f.near = d2 < (f.near ? 64 : 49) && na < NEAR; if (f.near) { for (const M of A) M.setMatrixAt(na, m); na++; } else { for (const M of B) M.setMatrixAt(nb, m); nb++; }
      const h = f.i.h; if ((k + this.G.time.frame) % 45 === 0) h.set({ pos: [x, b + 0.035 * f.s, z] }); else h.pos.set(x, b + 0.035 * f.s, z); }
    this._all.center.y = y; for (const [L, k] of [[A, na], [B, nb]]) for (const M of L) { M.count = k; M.visible = k > 0; M.instanceMatrix.needsUpdate = k > 0; }
  }
  dispose() { this.plate?.remove?.(); for (const l of this.lotus || []) l.remove?.(); for (const f of this.falls || []) f.snd?.stop?.(0.2); }
}
