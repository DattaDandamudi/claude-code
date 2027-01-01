// The black between scenes: one element under the UI's own screens, driven by the event 'fade' {k, sec}. It runs on real time, so it also closes while the game is frozen or paused.
export class Veil {
  constructor(G) {
    this.G = G; this.k = 0; this.from = 0; this.to = 0; this.t = 1; this.d = 0; this.el = null; this.waiters = [];
    G.events.on('fade', ({ k = 1, sec = 0.5 }) => this.set(k, sec));
  }
  _make() { if (this.el || typeof document === 'undefined') return; const e = (this.el = document.createElement('div')); e.className = 'vj-veil'; e.setAttribute('aria-hidden', 'true'); e.style.cssText = 'position:fixed;inset:0;background:#05060a;opacity:0;pointer-events:none;z-index:1;display:none'; const root = this.G.uiRoot || document.body; root.insertBefore?.(e, root.firstChild) ?? root.appendChild(e); }
  /** -> Promise, resolved when it got there (or something newer replaced it) */
  set(k, sec = 0.5) { this._make(); this.from = this.k; this.to = k; this.t = 0; this.d = Math.max(0, sec); for (const f of this.waiters.splice(0)) f(); if (!this.d) this._put(k); return new Promise((ok) => { if (!this.d) ok(); else this.waiters.push(ok); }); }
  _put(k) { this.k = k; if (this.el) { this.el.style.display = k > 0.002 ? 'block' : 'none'; this.el.style.opacity = k.toFixed(3); } }
  update(real) { if (this.k === this.to && !this.waiters.length) return; this.t += real; const u = this.d ? Math.min(1, this.t / this.d) : 1, e = u * u * (3 - 2 * u); this._put(u >= 1 ? this.to : this.from + (this.to - this.from) * e); if (u >= 1) for (const f of this.waiters.splice(0)) f(); }
}
