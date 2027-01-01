// Sound banks: one MP3 holds many takes; assets/audio/manifest.json holds the cue points.
// Decoders disagree about encoder delay, so every bank begins with a marker click; where it lands after decoding shifts all cue points of that bank.
const Off = () => window.OfflineAudioContext || window.webkitOfflineAudioContext;
export class Banks {
  constructor(base = 'assets/audio/') { this.base = base; this.man = null; this.b = {}; this.bytes = 0; this.failed = {}; }
  async open() { const r = await fetch(this.base + 'manifest.json'); if (!r.ok) throw new Error('audio manifest ' + r.status); this.man = await r.json(); for (const k in this.man.sounds) this.man.sounds[k].id = k; return this; }
  def(id) { return this.man?.sounds[id]; }
  ready(name) { return this.b[name]?.buf; }
  /** Fetch and decode (no gesture needed: decoding uses an offline context). */
  load(name) {
    const e = this.b[name]; if (e) { e.used = performance.now(); return e.p; } const B = this.man?.banks[name]; if (!B) return Promise.resolve(null); const n = this.b[name] = { buf: null, off: 0, used: performance.now() };
    n.p = (async () => { try {
      const r = await fetch(this.base + B.f); if (!r.ok) throw new Error(`${B.f} ${r.status}`); const raw = await r.arrayBuffer(), C = Off(), sr = B.lazy || B.on ? 32000 : 44100, buf = await new Promise((ok, no) => { const p = new C(1, 1, sr).decodeAudioData(raw, ok, no); p?.then?.(ok, no); });
      if (this.b[name] !== n) return null; n.off = this._mark(buf) - this.man.mark; n.buf = buf; this.bytes += buf.length * buf.numberOfChannels * 4; return n;
    } catch (e_) { this.failed[name] = String(e_.message || e_); delete this.b[name]; console.warn('[audio] bank', name, e_.message || e_); return null; } })(); return n.p;
  }
  drop(name) { const e = this.b[name]; if (e?.buf) this.bytes -= e.buf.length * e.buf.numberOfChannels * 4; delete this.b[name]; }
  _mark(buf) { const d = buf.getChannelData(0), n = Math.min(d.length, Math.floor(buf.sampleRate * (this.man.mark * 2 + 0.03))); let m = 0, at = 0; for (let i = 0; i < n; i++) { const a = Math.abs(d[i]); if (a > m) { m = a; at = i; } } if (m < 0.2) { console.warn('[audio] bank marker not found'); return this.man.mark; } return at / buf.sampleRate; }
}
