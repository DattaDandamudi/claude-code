// What a cutscene puts on the glass: the two bars, the black, drawn stills, and the verse. One layer under the subtitles and menus of the UI, above the picture. Times are set by the caller, so all of it stops with the game.
//   bars(on)   black(k)   still(draw | null, k)  draw(ctx, w, h) on a canvas the size of the picture        verse({deva, iast, tr, src} | null)   verseK(k)
// The bars are 9 % of the height each: with the UI's subtitles standing on their edge the words lie on the picture's darkest part and never on a face.
const BAR = 9;
export class Screen {
  constructor(G) { this.G = G; this.el = null; this.k = { black: -1, still: -1, verse: -1 }; }
  _make() {
    if (this.el || typeof document === 'undefined') return !!this.el; const d = (css, p) => { const e = document.createElement('div'); e.style.cssText = css; p?.appendChild(e); return e; }, root = this.G.uiRoot || document.body;
    const e = (this.el = d('position:fixed;inset:0;pointer-events:none;z-index:1;overflow:hidden;display:none')); e.className = 'vj-cine'; e.setAttribute('aria-hidden', 'true'); const veil = root.querySelector?.(':scope > .vj-veil'); if (veil) veil.after(e); else root.insertBefore?.(e, root.firstChild);
    this.cv = document.createElement('canvas'); this.cv.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;opacity:0;display:none'; e.appendChild(this.cv);
    this.blk = d('position:absolute;inset:0;background:#05060a;opacity:0', e);
    this.v = d('position:absolute;left:8%;right:8%;top:50%;transform:translateY(-50%);text-align:center;opacity:0;color:#f3e7cc;text-shadow:0 0 .35em rgba(10,8,4,.75),0 0 1.4em rgba(10,8,4,.7)', e);
    const bar = (s) => d(`position:absolute;left:0;right:0;${s}:-1px;height:calc(${BAR}vh + 1px);background:#05060a;transform:translateY(${s === 'top' ? -101 : 101}%);transition:transform .8s cubic-bezier(.3,0,.2,1)`, e); this.b = [bar('top'), bar('bottom')]; return true;
  }
  bars(on, still) {
    if (!this._make()) return; clearTimeout(this._off); if (on) this.el.style.display = 'block'; else this._off = setTimeout(() => { if (!this.on && !this.linger) this.el.style.display = 'none'; }, 1000); const was = this.on; this.on = on; if (on && !was) void this.el.offsetWidth; // start from outside
    for (const [i, b] of this.b.entries()) { b.style.transition = still ? 'none' : ''; if (!still) b.style.transition = 'transform .8s cubic-bezier(.3,0,.2,1)'; b.style.transform = on ? 'none' : `translateY(${i ? 101 : -101}%)`; }
  }
  _op(name, el, k) { k = k < 0.002 ? 0 : k > 0.998 ? 1 : k; if (this.k[name] === k) return; this.k[name] = k; el.style.opacity = k.toFixed(3); }
  black(k) { if (!this._make()) return; if (k > 0) this.el.style.display = 'block'; this.linger = k > 0; this._op('black', this.blk, k); if (!k && !this.on) this.el.style.display = 'none'; }
  still(draw, k = 1) {
    if (!this._make()) return; if (!draw) { this._op('still', this.cv, 0); this.cv.style.display = 'none'; return; } const q = Math.min(1, 1600 / innerWidth) * Math.min(1.5, devicePixelRatio || 1), w = Math.max(320, Math.round(innerWidth * q)), h = Math.max(180, Math.round(innerHeight * q)); if (this.cv.width !== w || this.cv.height !== h) { this.cv.width = w; this.cv.height = h; }
    this.cv.style.display = 'block'; this._op('still', this.cv, k); this.g ||= this.cv.getContext('2d'); draw(this.g, w, h);
  }
  /** Four lines, read and not spoken: the hymn in its own script first. */
  verse(o) {
    if (!this._make()) return; this.v.replaceChildren(); if (!o) { this._op('verse', this.v, 0); return; } this.el.setAttribute('aria-hidden', 'false'); const p = (t, css, lang) => { if (!t) return; for (const [i, s] of String(t).split('\n').entries()) { const e = document.createElement('p'); e.textContent = s; if (lang) e.lang = lang; e.style.cssText = `margin:0${i ? '' : ';margin-top:.55em'};${css}`; this.v.appendChild(e); } };
    p(o.deva, 'font-family:var(--verse,serif);font-size:clamp(22px,4.9vh,64px);line-height:1.55;letter-spacing:0', 'sa'); p(o.iast, 'font:italic 400 clamp(13px,2.35vh,30px)/1.6 var(--verse,serif);opacity:.86', 'sa-Latn'); p(o.tr, 'font-family:var(--verse,serif);font-size:clamp(15px,2.9vh,38px);line-height:1.5;margin-top:.9em;text-wrap:balance'); p(o.src, 'font-family:var(--verse,serif);font-size:clamp(12px,1.9vh,24px);letter-spacing:.12em;opacity:.7;margin-top:1.1em');
  }
  verseK(k) { if (this.v) { this._op('verse', this.v, k); if (!k) this.el.setAttribute('aria-hidden', 'true'); } }
  clear(keepBlack) { if (!this.el) return; this.still(null); this.verse(null); if (!keepBlack) this.black(0); }
}
