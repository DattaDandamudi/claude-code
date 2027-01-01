// Out of a hole. Between two stones, behind a wall, in any place nobody thought of: whoever pushes in every direction, jumps, and still does not get away from the spot is set back to where she last walked freely.
// A moment of dark, no lost health, no word about it. If that was not far enough, the next time goes further back. Runs with the quest (quest.js); emits player:pocket {from, to}.
const REACH = 1.7, LONG = 6.5, SLOW = 1.2, GAP = 2.5, FREE = new Set(['locomotion', 'sprint', 'jump', 'fall', 'land']);
const far = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
export class Pocket {
  constructor(G) { this.G = G; this.trail = []; this.busy = false; this.rest = 0; this.back = 2; this.sect = new Float32Array(8); this._begin(null); G.events.on('player:jump', () => { this.hops++; }); G.events.on('player:teleport', () => { if (!this.busy) this.trail.length = 0; this._begin(null); }); }
  _begin(p) { this.at = p ? { x: p.x, y: p.y, z: p.z } : null; this.t = this.way = this.hops = 0; this.sect.fill(0); this.last = this.at; }
  update(dt) {
    const G = this.G, P = G.player, p = P?.pos; if (!p || this.busy || dt <= 0) return; if (this.rest > 0 && (this.rest -= dt) <= 0) this.back = 2; if (P.alive === false || !P.control || G.cine?.active || G.state?.current !== 'playing') { this._begin(null); return; } if (!FREE.has(P.state) || !(P.wishLen > 0.4)) { if (this.at && far(this.at, p) > REACH) this._begin(null); return; }
    const L = this.trail, l = L[L.length - 1]; if (P.onGround && (!l || far(l, p) > GAP)) { L.push({ x: p.x, y: p.y, z: p.z }); if (L.length > 10) L.shift(); }
    if (!this.at || far(this.at, p) > REACH) { this._begin(p); return; } this.t += dt; this.way += far(this.last, p); this.last = { x: p.x, z: p.z }; this.sect[Math.floor((Math.atan2(P.wish.x, P.wish.z) / 6.2832 + 1) * 8) % 8] += dt;
    if (this.t < LONG || this.way / this.t > SLOW || (this.hops < 1 && this.t < 2 * LONG)) return; let n = 0; for (const s of this.sect) if (s > 0.2) n++; if (n < 6) return; for (let i = L.length - 1; i >= 0; i--) if (far(L[i], this.at) > this.back) { this._out(L[i], i); return; }
    const c = G.quest?.cp?.pos; if (c && Math.hypot(c[0] - p.x, c[2] - p.z) > 2) this._out({ x: c[0], y: c[1], z: c[2] }, -1); else this._begin(p);
  }
  async _out(to, i) { const G = this.G, P = G.player, st = G.state, from = P.pos.clone(), v = P.pos.clone().set(to.x, to.y + 0.05, to.z); this.busy = true; this.back = Math.min(12, this.back * 2); this.rest = 40; await st.veil?.set(1, 0.3); const now = st.current; if ((now === 'playing' || now === 'paused' || now === 'photo') && P.alive !== false && !st.entering) { this.trail.length = i + 1; P.teleport(v, P.yaw); G.events.emit('player:pocket', { from, to: v }); } /* whoever paused in that moment still gets the light back; a death or the way to the title has a veil of its own */ if (now !== 'dead' && now !== 'menu' && !st.entering) st.veil?.set(0, 0.5); this.busy = false; this._begin(null); }
}
