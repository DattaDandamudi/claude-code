// Spoken lines lie in a few banks per language (pipeline/size/voices.mjs): whole MP3 files one after another, cut out again by byte, so a line sounds exactly as it was rendered.
//   new VoBank().get(lang, key) -> Promise<ArrayBuffer>, throws when there is no recording      warm(lang, chapter)   fetch a chapter's bank ahead of time
// A bank that has not arrived yet is not waited for: the line alone is asked for by range. Without an index, or for a line that is not in it, the single file audio/vo/<lang>/<key>.mp3 is used.
const DIR = 'assets/audio/vo/';
export class VoBank {
  constructor(dir = DIR) { this.dir = dir; this.banks = new Map(); this.ix = null; this.stats = { bank: 0, range: 0, single: 0 }; }
  index() { return (this.ix ||= fetch(this.dir + 'banks.json').then((r) => (r.ok ? r.json() : {}), () => ({})).catch(() => ({}))); } // {en: {ch1: {bytes, lines: {key: [offset, length]}}}, hi}
  async _find(lang, key) { const L = (await this.index())[lang] || {}; for (const b in L) { const at = L[b].lines[key]; if (at) return { b, bytes: L[b].bytes, at }; } return null; }
  async load(lang, b) {
    const k = `${lang}_${b}`; if (this.banks.has(k)) return this.banks.get(k).p; const e = { buf: null, p: null }; this.banks.set(k, e);
    e.p = (async () => { const r = await fetch(`${this.dir}${k}.mp3`), want = (await this.index())[lang][b].bytes; if (!r.ok) throw new Error(`${k}.mp3: ${r.status}`); const a = await r.arrayBuffer(); if (a.byteLength !== want) throw new Error(`${k}.mp3: ${a.byteLength} bytes, the index says ${want}`); return (e.buf = a); })(); e.p.catch((x) => { console.warn('[audio]', x.message); this.banks.delete(k); }); return e.p;
  }
  async warm(lang, chapter) { const L = (await this.index())[lang]; if (!L) return; for (const k of [...this.banks.keys()]) if (!k.startsWith(lang + '_') || !L[k.slice(lang.length + 1)]?.on.includes(chapter)) this.banks.delete(k); for (const b in L) if (L[b].on.includes(chapter)) await this.load(lang, b).catch(() => {}); }
  async get(lang, key) {
    const f = await this._find(lang, key); if (f) {
      const have = this.banks.get(`${lang}_${f.b}`)?.buf, [o, n] = f.at; if (have) { this.stats.bank++; return have.slice(o, o + n); }
      const r = await fetch(`${this.dir}${lang}_${f.b}.mp3`, { headers: { Range: `bytes=${o}-${o + n - 1}` } }); if (r.ok) { const a = await r.arrayBuffer(); if (r.status === 206 && a.byteLength === n) { this.stats.range++; return a; } if (a.byteLength === f.bytes) { this.banks.set(`${lang}_${f.b}`, { buf: a, p: Promise.resolve(a) }); this.stats.bank++; return a.slice(o, o + n); } }
    }
    const r = await fetch(`${this.dir}${lang}/${key}.mp3`); if (!r.ok) throw new Error(`no ${lang} recording of ${key}`); this.stats.single++; return r.arrayBuffer();
  }
}
