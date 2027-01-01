// The living title screen and the pictures behind the credits: slow camera moves over the real world. Coordinates come from layout.js and are lifted clear of the ground that is really there.
//   new Vista(G)   play(list | 'title' | 'credits', {loop, onEnd})   stop(blendSeconds)   update(realDt)   .playing   .shot (index)
// A shot: {ch, pos:[a, b], look:[a, b], fov:[a, b], sec, mood, hero:{pos, yaw}, above (metres over the ground), follow:'path'...}   positions are eased from a to b, drift adds a breath of movement.
import { pathPoint } from '../../world/layout.js';
const lerp = (a, b, u) => a + (b - a) * u, ease = (u) => u * u * (3 - 2 * u), mix = (A, B, u, out) => { for (let i = 0; i < 3; i++) out[i] = lerp(A[i], B[i], u); return out; };

/** One list per chapter reached, so the title looks at the place where the player left off. */
export const TITLE = {
  1: [
    { sec: 26, pos: [[-3.2, 1.25, 32.4], [-1.5, 1.6, 30.3]], look: [[-4.5, 4.2, -40], [-4, 2.4, -60]], fov: [40, 38], hero: { pos: [0.35, 0, 23.4], yaw: Math.PI * 1.02 } },
    { sec: 20, pos: [[-15, 1.1, 17], [-9, 1.5, 12]], look: [[6, 3.2, -14], [4, 4, -18]], fov: [44, 40], hero: { pos: [1.5, 0, -2], yaw: Math.PI * 0.8 } },
    { sec: 20, pos: [[-21, 5, -66], [-15, 3.6, -84]], look: [[0, 10, -170], [4, 26, -260]], fov: [46, 40] },
  ],
  2: [
    { sec: 26, pos: [[-7, 1.9, -143.5], [-4, 2.5, -147]], look: [[-6, -7, -196], [-5, -9, -200]], fov: [50, 46], hero: { pos: [1.6, 0, -152.2], yaw: Math.PI * 0.96 } },
    { sec: 22, pos: [[-25, -3, -166], [-20, -7, -170]], look: [[8, -18, -196], [10, -16, -200]], fov: [48, 44] },
  ],
  3: [
    { sec: 26, pos: [[-1.7, 8.8, -240.5], [-1.1, 9.4, -244]], look: [[-3, 17, -300], [-2, 19, -330]], fov: [48, 44], hero: { pos: [1.9, 7.5, -255.4], yaw: Math.PI } },
    { sec: 22, pos: [[-12, 14, -288], [-7, 15, -296]], look: [[6, 19, -336], [3, 22, -340]], fov: [48, 44] },
  ],
  4: [
    { sec: 26, pos: [[16, 27, -424], [18, 29, -430]], look: [[0, 66, -520], [0, 74, -545]], fov: [48, 42] },
    { sec: 24, pos: [[-5.5, 61.6, -522], [-3.2, 62, -525]], look: [[-5, 63.5, -575], [-4, 64, -600]], fov: [52, 48], hero: { pos: [1.4, 60, -533], yaw: Math.PI } },
  ],
};
const river = (u0, u1, h, sec, fov = [44, 40]) => { const a = pathPoint('riverbed', u0), b = pathPoint('riverbed', u1), c = pathPoint('riverbed', Math.max(0, u1 - 0.22)); return { sec, along: [u0, u1], h, pos: [[a.x, a.y + h[0], a.z], [b.x, b.y + h[1], b.z]], look: [[b.x, b.y + 1.5, b.z], [c.x, c.y + 1.2, c.z]], fov }; };
export const CREDITS = [ // the river finds the ashram
  { ch: 4, sec: 20, pos: [[11, 71, -513], [17, 83, -500]], look: [[-6, 62, -562], [-7, 62, -566]], fov: [50, 44] },
  { ch: 4, sec: 16, pos: [[20, 34, -432], [13, 28, -415]], look: [[-20, 16, -330], [-26, 10, -290]], fov: [52, 48] },
  { ch: 1, sec: 22, ...river(0.98, 0.62, [2.2, 2.8], 22) }, { ch: 1, ...river(0.6, 0.2, [3.4, 2.6], 24) },
  { ch: 1, sec: 30, pos: [[8, 2.2, -38], [4.5, 1.7, -24]], look: [[-2, 1.4, 4], [-1, 1.6, 10]], fov: [42, 36] },
  { ch: 1, sec: 40, pos: [[3.4, 1.5, 30], [2, 3, 36]], look: [[-1, 7, -60], [0, 14, -120]], fov: [38, 44] },
];

export class Vista {
  constructor(G) { this.G = G; this.list = null; this.i = 0; this.t = 0; this.time = 0; this.p = [0, 0, 0]; this.l = [0, 0, 0]; this.off = [0, 0, 0]; this.ov = { pos: [0, 0, 0], target: [0, 0, 0], fov: 45, vista: true }; this.cutting = false; }
  get playing() { return !!this.list; }
  get shot() { return this.i; }
  play(list, { loop = true, onEnd = null, fade = true, mood = null } = {}) { this.run = (this.run || 0) + 1; this.cutting = this._out = false; this.list = list; this.loop = loop; this.onEnd = onEnd; this.fade = fade; this.mood = mood; this.i = -1; this.still = !!this.G.settings?.get?.('accessibility.reducedMotion'); this._go(0); }
  stop(blend = 0) { if (!this.list) return; this.run++; this.cutting = this._out = false; this.list = null; if (this.G.camOverride === this.ov) { this.G.camOverride = null; this.G.cam?.release?.(blend); if (!blend) this.G.cam?.cut?.(); } }
  /** The ground that is really there, never through a floor or a roof edge. */
  _clear(p, gap = 0.9) { const T = this.G.world?.terrain; if (!T?.heightAt || T.holeAt?.(p[0], p[2])) return p; const y = T.heightAt(p[0], p[2]); if (Number.isFinite(y) && p[1] < y + gap) p[1] = y + gap; return p; }
  /** Chapters grow: when a hut or a tree has come to stand in the shot, step aside or up until the lens is free and she can be seen. Measured once per shot, at both ends. */
  _fit(s) {
    const X = this.G.physics, V = this.G.THREE?.Vector3, o = this.off; o[0] = o[1] = o[2] = 0; if (!X?.overlapCapsule || !X.blocked || !V || s.along) return 0; const a = new V(), b = new V(), h = s.hero && this.G.player?.pos, c = [0, 0, 0];
    const bad = (x, y) => { let n = 0; for (const p of s.pos) { c[0] = p[0] + x; c[1] = p[1] + y; c[2] = p[2]; this._clear(c, s.above ?? 0.9); a.set(c[0], c[1] - 0.35, c[2]); if (X.overlapCapsule(a, 0.35, 0.7)) n += 2; if (h) for (const k of [0.5, 1.5]) { b.set(h.x, h.y + k, h.z); a.set(c[0], c[1], c[2]); if (X.blocked(a, b)) n++; } } return n; };
    let best = bad(0, 0); if (!best) return 0; for (const [x, y] of [[0, 0.5], [0.8, 0], [-0.8, 0], [0, 1.2], [1.6, 0.3], [-1.6, 0.3], [2.6, 0.5], [-2.6, 0.5], [0, 2.2]]) { const n = bad(x, y); if (n < best) { best = n; o[0] = x; o[1] = y; if (!n) break; } } return best;
  }
  async _go(i) {
    const s = this.list[i], G = this.G, run = this.run; this.i = i; this.t = 0; if (s.ch && G.chapter !== s.ch && G.setChapter) { this.cutting = true; G.setChapter(s.ch); try { await Promise.race([G.world?.ready?.(s.ch), new Promise((r) => setTimeout(r, 12000))]); } catch { /* show what there is */ } if (run !== this.run) return; /* stopped, or another list began, while the place was loading: this shot is nobody's any more */ this.cutting = false; if (this.mood) G.world?.mood?.(this.mood, 0); }
    const P = G.player; if (P?.root) { P.root.visible = !!s.hero; if (s.hero) { const q = [...s.hero.pos], T = G.world?.terrain; if (T?.heightAt && !T.holeAt?.(q[0], q[2])) q[1] = T.heightAt(q[0], q[2]); const g = G.physics?.ground?.(q[0], q[2], q[1] + 3.5); if (g && g.y > q[1] - 0.5) q[1] = g.y; /* on the steps, not under them */ P.teleport?.(new G.THREE.Vector3(...q), s.hero.yaw); } } if (s.mood) G.world?.mood?.(s.mood, 0); this._fit(s); G.render?.requestCut?.(); G.cam?.cut?.(); this._place(0); if (this.fade) G.events.emit('fade', { k: 0, sec: 1.4 });
  }
  _place(u) {
    const s = this.list[this.i], e = this.still ? 0.5 : ease(u) * 0.7 + u * 0.3, t = this.time, w = this.still ? 0 : 1; if (s.along) { const q = pathPoint('riverbed', lerp(s.along[0], s.along[1], e)), f = pathPoint('riverbed', Math.max(0, lerp(s.along[0], s.along[1], e) - 0.14)); this.p[0] = q.x; this.p[1] = q.y + lerp(s.h[0], s.h[1], e); this.p[2] = q.z; this.l[0] = f.x; this.l[1] = f.y + 1.4; this.l[2] = f.z; } else { mix(s.pos[0], s.pos[1], e, this.p); mix(s.look[0], s.look[1], e, this.l); }
    this.p[0] += this.off[0]; this.p[1] += this.off[1]; this._clear(this.p, s.above ?? 0.9); const o = this.ov; o.pos[0] = this.p[0] + Math.sin(t * 0.31) * 0.035 * w; o.pos[1] = this.p[1] + Math.sin(t * 0.43 + 1) * 0.025 * w; o.pos[2] = this.p[2]; o.target[0] = this.l[0]; o.target[1] = this.l[1]; o.target[2] = this.l[2]; o.fov = lerp(s.fov[0], s.fov[1], e); this.G.camOverride = o;
  }
  update(dt) {
    if (!this.list || this.cutting) return; this.time += dt; this.t += dt; const s = this.list[this.i], left = s.sec - this.t, next = this.i + 1; this._place(Math.min(1, this.t / s.sec));
    if (left < 1 && !this._out && (this.loop || next < this.list.length) && this.list.length > 1) { this._out = true; if (this.fade) this.G.events.emit('fade', { k: 1, sec: 0.9 }); }
    if (left <= 0) { this._out = false; if (next < this.list.length) this._go(next); else if (this.loop) { if (this.list.length > 1) this._go(0); else this.t = 0; } else { const f = this.onEnd; this.onEnd = null; f?.(); this.t = s.sec; } }
  }
}
