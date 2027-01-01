// Blinks, expression and speech on the morph targets blink, brow_down, jaw_open, mouth_smile, mouth_frown. Works silently on models without them.
//   face.set('calm'|'smile'|'frown'|'effort'|'pain'|'dead', k=1, seconds=0)   seconds>0 returns to calm by itself     face.talk(level 0..1)     face.update(dt, exertion)
const POSES = { calm: {}, smile: { mouth_smile: 0.7, brow_down: 0 }, frown: { mouth_frown: 0.55, brow_down: 0.6 }, effort: { brow_down: 0.85, mouth_frown: 0.25, jaw_open: 0.12 }, pain: { brow_down: 1, mouth_frown: 0.6, jaw_open: 0.32, blink: 0.75 }, dead: { blink: 1, jaw_open: 0.08 }, awe: { jaw_open: 0.12, brow_down: -0.15 } };
const KEYS = ['blink', 'brow_down', 'jaw_open', 'mouth_smile', 'mouth_frown'];
export default class Face {
  constructor(G, root) { this.G = G; this.slots = []; root.traverse((o) => { const d = o.morphTargetDictionary; if (!d) return; for (const k of KEYS) { const i = d[k] ?? d[Object.keys(d).find((n) => n.toLowerCase().endsWith(k))]; if (i !== undefined) this.slots.push({ m: o.morphTargetInfluences, i, k }); } }); this.v = Object.fromEntries(KEYS.map((k) => [k, 0])); this.pose = POSES.calm; this.name = 'calm'; this.k = 1; this.left = 0; this.next = 1.5; this.b = -1; this.level = 0; this.jaw = 0; this.base = 'calm'; }
  set(n, k = 1, sec = 0) { if (!POSES[n]) return; if (this.name === 'dead' && n !== 'calm') return; this.pose = POSES[n]; this.name = n; this.k = k; this.left = sec; }
  talk(k) { this.level = k; }
  update(dt, exertion = 0) {
    if (!this.slots.length) return; if (this.left > 0 && (this.left -= dt) <= 0) { this.pose = POSES.calm; this.name = 'calm'; this.k = 1; } const rate = 1 - Math.exp(-dt * (this.name === 'pain' ? 22 : 9)); this.jaw += (this.level - this.jaw) * (1 - Math.exp(-dt * 24));
    this.next -= dt; if (this.next <= 0 && this.name !== 'dead') { this.b = 0; this.next = this.G.rng ? this.G.rng.range(1.8, 5.5) : 3; if (this.G.rng?.chance(0.18)) this.next = 0.28; } let bl = 0; if (this.b >= 0) { this.b += dt / 0.17; bl = this.b < 0.35 ? this.b / 0.35 : Math.max(0, 1 - (this.b - 0.35) / 0.65); if (this.b >= 1) this.b = -1; }
    for (const k of KEYS) { let t = (this.pose[k] || 0) * this.k; if (k === 'jaw_open') t = Math.max(t, exertion > 0.55 ? (exertion - 0.55) * 0.35 : 0); this.v[k] += (t - this.v[k]) * rate; }
    // speech is not a hinge: lips spread and round between the openings, the brow works on the stressed ones
    const t = (this.t = (this.t || 0) + dt), sp = Math.min(1, this.jaw * 1.3), sh = Math.sin(t * 9.1) * 0.6 + Math.sin(t * 14.3 + 1) * 0.4, lip = { mouth_smile: sp * 0.34 * Math.max(0, sh), mouth_frown: sp * 0.3 * Math.max(0, -sh), brow_down: sp * 0.3 * Math.max(0, Math.sin(t * 1.9)) };
    const open = Math.min(0.52, this.v.jaw_open + this.jaw * 0.38); lip.mouth_frown -= this.v.mouth_frown * open * 1.1; // wider than this, and with the corners down, the chin folds
    for (const s of this.slots) s.m[s.i] = s.k === 'blink' ? Math.min(1, Math.max(this.v.blink, bl)) : s.k === 'jaw_open' ? open : Math.min(1, Math.max(0, Math.max(0, this.v[s.k]) + (lip[s.k] || 0)));
  }
}
