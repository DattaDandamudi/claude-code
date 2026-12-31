export default class Events {
  constructor() { this.map = new Map(); this.any = new Set(); }
  on(type, fn) { if (type === '*') { this.any.add(fn); return () => this.any.delete(fn); } let s = this.map.get(type); if (!s) this.map.set(type, s = new Set()); s.add(fn); return () => s.delete(fn); }
  once(type, fn) { const off = this.on(type, (p) => { off(); fn(p); }); return off; }
  emit(type, payload = {}) {
    const run = (fn, ...a) => { try { fn(...a); } catch (e) { console.error(`[event ${type}]`, e); } };
    const s = this.map.get(type); if (s) for (const fn of [...s]) run(fn, payload);
    for (const fn of this.any) run(fn, type, payload);
  }
}
