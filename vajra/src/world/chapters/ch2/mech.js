// The mechanics of the well: four fires, the thrown flame, the sleeping gallery, and where the player can go.
import * as THREE from 'three';
import { CZ, PILLARS, FLOOR, FLOOR_LAMPS } from './plan.js';
import { GAL } from './pavilion.js';
import { Bar } from '../bar.js';

const V = (p) => new THREE.Vector3(p[0], p[1], p[2]), WALL = { sw: ['diaW', 'rowsW'], nw: ['rowsN'], se: ['rowsE'], ne: ['diaS', 'pool'] };
export class Stage {
  constructor(G, ctx) {
    this.G = G; this.ctx = ctx; this.timers = []; this.t = 0; this.props = []; this.flame = 0; this.gallery = false; this.bars = { back: new Bar(G, { id: 'ch2-back', z: -141.6, y: -0.6, w: 34, side: -1, chapter: 2 }), north: new Bar(G, { id: 'ch2-north', z: CZ - 33.4, w: 18, chapter: 2 }) };
    const fire = (p, o = {}) => { const h = G.world.light({ type: 'fire', pos: p, color: [1, 0.46, 0.17], size: 0.85, intensity: 26, radius: 24, priority: 2, on: false, ...o }); return h; };
    this.floor = FLOOR_LAMPS.map(([x, z]) => ({ pos: [x, FLOOR + 3.36, z], handle: fire([x, FLOOR + 3.36, z], { intensity: 17, radius: 21 }) })); // a little less than the fires above, or the black water drowns in their light
    this.pillars = PILLARS.map((p, k) => { const own = p.level < 6 ? fire([p.pos[0], p.pos[1] + 3.38, p.pos[2]]) : this.floor[3].handle, twin = p.twin ? this.floor.find((f) => Math.hypot(f.pos[0] - p.twin[0], f.pos[2] - p.twin[1]) < 0.5) : null; own.lightable = true; return { ...p, k, fire: own, twin, lit: false, top: [p.pos[0], p.pos[1] + 3.3, p.pos[2]] }; });
  }
  get lit() { return this.pillars.filter((p) => p.lit).length; }
  /** The road north stands in dust until the water is on its way. The one behind her has closed for good. */
  road(open, now = false) { this.bars.back.set(true, true); this.bars.north.set(!open, now); }
  after(sec, fn) { this.timers.push({ at: this.t + sec, fn }); }
  /** State at once, for restarts. lit: how many of the pillars in order, or a list of ids. */
  set({ lit = 0, gallery = false, water = 'low' } = {}) {
    this.road(water !== 'low', true);
    const ids = Array.isArray(lit) ? lit : PILLARS.slice(0, lit).map((p) => p.id), L = this.ctx.lamps; this.timers.length = 0; this.flame = 0; this.ctx.pool?.set('low'); L.reset(); for (const p of this.pillars) { p.lit = ids.includes(p.id); p.lit ? p.fire.light(0.01) : p.fire.douse(0.01); if (p.twin) p.lit ? p.twin.handle.light(0.01) : p.twin.handle.douse(0.01); if (p.lit) this._answer(p, 0); }
    this.gallery = gallery; if (gallery) { L.kindle('mural', 0); this.ctx.galleryGlow.light(0.01); } else this.ctx.galleryGlow.douse(0.01); if (water !== 'low') this.ctx.pool?.set(water);
  }
  _answer(p, sec) { const L = this.ctx.lamps; for (const g of WALL[p.id]) L.kindle(g, sec, p.top); if (p.twin) L.kindle('run_' + p.id, sec, p.top); }
  /** A pillar catches. The fire runs down its corner to the twin on the floor, and a wall of lamps answers. */
  light(id) {
    const p = this.pillars.find((q) => q.id === id || q.k === id); if (!p || p.lit) return false; p.lit = true; p.fire.light(0.5); const at = V(p.top), G = this.G; G.fx?.burst?.('hit_fire', { pos: at, scale: 1.6 }); G.fx?.burst?.('diya_lit', { pos: at, scale: 2.5 }); G.audio?.play?.('astra_agni_hit', { pos: at, gain: 0.8 }); G.audio?.play?.('diya_light', { pos: at, gain: 1 }); this._answer(p, 4.2);
    if (p.twin) this.after(4.4, () => { p.twin.handle.light(0.6); G.fx?.burst?.('diya_lit', { pos: V(p.twin.pos), scale: 2.5 }); G.audio?.play?.('diya_light', { pos: V(p.twin.pos), gain: 1 }); }); G.events.emit('ch2:pillar', { id: p.id, n: this.lit, pos: p.top }); return true;
  }
  wake() { if (this.gallery) return; this.gallery = true; this.ctx.lamps.kindle('mural', 1.6, this.G.player?.pos ? [this.G.player.pos.x, GAL.y, this.G.player.pos.z] : [0, GAL.y, -205]); this.ctx.galleryGlow.light(2.5); this.G.events.emit('ch2:mural', {}); }
  enter() {
    const G = this.G, E = G.events; this.leave(); for (const k in this.bars) this.bars[k].enter(); this.off = [E.on('diya:lit', (e) => { const p = this.pillars.find((q) => q.fire === e?.handle); if (p) this.light(p.id); else if (e?.handle && this.ctx.lamps.groups.get('mural').items.some((i) => i.h === e.handle)) this.wake(); }), E.on('astra:cast', (e) => this._cast(e)), E.on('vajra:throw', () => { this.flame = 0; })];
    for (const p of this.pillars) { const d = { id: 'ch2.pillar.' + p.id, team: 'prop', pos: V(p.pos), radius: 0.55, height: 3.7, noTarget: true, hp: 1, maxHp: 1, alive: true, surface: 'stone', vajra: 'bounce', takeHit: (hit) => { if (hit.type === 'fire' || (this.flame > 0 && /throw|recall/.test(hit.kind || ''))) this.light(p.id); return { killed: false, blocked: false }; } }; G.combat?.register?.(d); this.props.push(d); }
  }
  leave() { for (const k in this.bars) this.bars[k].leave(); for (const f of this.off || []) f?.(); this.off = null; for (const d of this.props) this.G.combat?.unregister?.(d); this.props.length = 0; this.trail?.stop?.(0.2); this.trail = null; }
  /** Agneya from the foot of a pillar reaches its bowl, whatever the height says. */
  _cast(e) { if (!/agni|agneya/i.test(e?.id || '')) return; const o = e.pos || this.G.player?.pos, d = e.dir; if (!o) return; const l = d ? Math.hypot(d.x, d.z) || 1 : 1; for (const p of this.pillars) { const x = p.pos[0] - o.x, z = p.pos[2] - o.z, r = Math.hypot(x, z); if (p.lit || r > 8.5 || Math.abs(p.pos[1] - o.y) > 2.5 || (d && r > 1.2 && (x * d.x + z * d.z) / (r * l) < (r < 3.4 ? 0.25 : 0.72))) continue; this.after(0.12 + r * 0.06, () => this.light(p.id)); }
    if (!this.gallery && Math.abs(o.x) < 11.8 && Math.abs(o.y - GAL.y) < 2.5 && o.z < -201.2 && o.z > -209.5) this.after(0.3, () => this.wake()); }
  /** The bone takes fire from any flame it flies through, and carries it for a second and a half. */
  _carry(dt) {
    const J = this.G.vajra, flying = J?.state === 'flight' || J?.state === 'recall'; if (!flying) { this.flame = 0; this.trail?.stop?.(0.3); this.trail = null; this.last = null; return; } const p = J.pos, a = (this.last ||= p.clone()); if (this.flame > 0) this.flame -= dt;
    const dx = p.x - a.x, dy = p.y - a.y, dz = p.z - a.z, l2 = dx * dx + dy * dy + dz * dz || 1e-6; for (const h of this.G.world.lights.list) { if (!h.on || !h.flame || h.k < 0.3) continue; const r = h.type === 'fire' ? 0.9 : 0.55, q = h.pos; if (Math.abs(q.x - p.x) > 3 || Math.abs(q.z - p.z) > 3 || Math.abs(q.y - p.y) > 3) continue; const u = Math.min(1, Math.max(0, ((q.x - a.x) * dx + (q.y - a.y) * dy + (q.z - a.z) * dz) / l2)), ex = a.x + dx * u - q.x, ey = a.y + dy * u - q.y - 0.1, ez = a.z + dz * u - q.z; if (ex * ex + ey * ey + ez * ez < r * r) { if (this.flame <= 0) { this.G.audio?.play?.('diya_light', { pos: p, gain: 0.8 }); this.trail ||= this.G.fx?.attach?.('burn_loop', () => J.pos, { scale: 0.5 }) || null; } this.flame = 1.5; break; } }
    if (this.flame > 0) for (const k of this.pillars) if (!k.lit) { const t = k.top; if (Math.hypot(p.x - t[0], p.z - t[2]) < 1.1 && p.y > t[1] - 3.5 && p.y < t[1] + 1.4) this.light(k.id); } a.copy(p);
  }
  update(dt) { this.t += dt; for (let i = this.timers.length - 1; i >= 0; i--) if (this.timers[i].at <= this.t) { const [q] = this.timers.splice(i, 1); try { q.fn(); } catch (e) { console.error('[ch2]', e); } } this._carry(dt); }
  debugState() { return { lit: this.pillars.map((p) => (p.lit ? 1 : 0)).join(''), gallery: this.gallery, water: +(this.ctx.pool?.level ?? 0).toFixed(2), lamps: this.ctx.lamps.count() }; }
}
// Where she can go: walls and parapets say it to the eye, this keeps her from hopping over one and being lost on the plain. Only the player is held; a thrown bone flies on.
const R = [[-10.5, 13, -140, -145.6], [-9.2, 9.2, -145, -153], [-32.5, 32.5, -152.4, -217.6], [-7.7, 7.7, -217, -224], [-400, 400, -223.2, -900]];
export class Rails {
  constructor(G) { this.G = G; this.inside = false; }
  fixed() {
    const P = this.G.player, p = P?.pos; if (!p || P.alive === false || this.G.cine?.playing) return; let bx = 0, bz = 0, bd = 1e9; for (const [x0, x1, z0, z1] of R) { const x = p.x < x0 ? x0 : p.x > x1 ? x1 : p.x, z = p.z > z0 ? z0 : p.z < z1 ? z1 : p.z, d = (x - p.x) ** 2 + (z - p.z) ** 2; if (d === 0) { this.inside = true; return; } if (d < bd) { bd = d; bx = x; bz = z; } }
    if (!this.inside || bd > 9) { this.inside = false; return; } const l = Math.sqrt(bd), nx = (p.x - bx) / l, nz = (p.z - bz) / l, v = P.vel; p.x = bx; p.z = bz; if (v) { const o = v.x * nx + v.z * nz; if (o > 0) { v.x -= nx * o; v.z -= nz * o; } }
  }
}
