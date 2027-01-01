// Screen treatments: what the fight does to the picture. They bend the grade and the edge of the frame for a moment; nothing is ever painted over the middle, and nothing pulses faster than a breath.
//   hurt       the side the blow came from darkens to old blood for a third of a second, lens bruised with it (player:hurt {dmg, hp, dir})
//   low prana  below a third of her life the world dries out: colour leaves from the edge inwards, like the land she walks through. A slow breath, 0.7 Hz; still when reducedMotion is on
//   slow time  parry, wheel, perfect moments: edges fall back, a little more contrast, longer shutter (motionblur reads .shutter)
//   astra      the element tints the frame edge as it leaves the hand: ember, deep water, pale dust (astra:cast {id})
//   rudra      storm form: silver print, bruise-violet blacks, only lightning and gold keep their colour (rudra:start, rudra:end)
//   death      colour and light drain over two seconds (player:die .. player:spawn)
//   flash      the 'flash' event {color, intensity 0..1, dur}: a lift of the whole exposure with a trace of the colour, not a white card. With accessibility.flashLimit: a fifth of it, and eased in
// Read by grade.js; all numbers 0..1. Runs on real time so hit-stop does not freeze it.
import * as THREE from 'three';
import { ease, clamp, smooth, setting } from './util.js';
const ELEMENT = { agni: { tint: [1.0, 0.50, 0.20], warm: 0.35, sat: 1.06, t: 0.9 }, varuna: { tint: [0.34, 0.62, 0.86], warm: -0.40, sat: 0.96, t: 1.1 }, vayu: { tint: [0.80, 0.86, 0.84], warm: -0.08, sat: 0.72, t: 1.0 } };
const NICK = { agneya: 'agni', varunastra: 'varuna', vayavya: 'vayu' }, _v = new THREE.Vector3();
export class Treat {
  constructor(G) {
    this.G = G; this.hurt = 0; this.hurtTo = 0; this.hx = 0; this.hy = 1; this.low = 0; this.slow = 0; this.el = ELEMENT.agni; this.elT = 9; this.rudra = 0; this.rudraOn = false; this.death = 0; this.dead = false; this.flash = [0, 0, 0, 0]; this.fT = 0; this.fD = 1; this.fI = 0; this.fC = [1, 1, 1]; this.hp = 1; this.time = 0; this.shutter = 1;
    /** result: edge tint rgb + amount, edge desaturation, aberration, and changes to the grade */
    this.out = { tint: [1, 1, 1], edge: 0, dry: 0, ca: 0, contrast: 1, saturation: 1, silver: 0, warm: 0, ev: 0, violet: 0, vignette: 0, active: false };
    const on = (t, f) => G.events.on(t, f);
    on('player:hurt', (e) => this.hit(e || {})); on('stats', (s) => { if (s?.maxHp) { this.hp = s.hp / s.maxHp; } }); on('player:die', () => { this.dead = true; }); on('player:spawn', () => { this.dead = false; this.hp = 1; this.death = Math.min(this.death, 0.6); });
    on('astra:cast', (e) => { const k = e?.id, el = ELEMENT[NICK[k] || k]; if (el) { this.el = el; this.elT = 0; } }); on('rudra:start', () => { this.rudraOn = true; }); on('rudra:end', () => { this.rudraOn = false; });
    on('flash', (e) => this.doFlash(e || {})); on('game:state', (e) => { if (e?.state === 'menu') this.reset(); });
  }
  reset() { this.hurt = this.hurtTo = this.low = this.slow = this.rudra = this.death = this.fT = 0; this.elT = 9; this.rudraOn = this.dead = false; this.hp = 1; }
  hit(e) {
    const P = this.G.player, max = P?.maxHp || 100, a = clamp(0.35 + (e.dmg || 10) / max * 2.2, 0.35, 1); this.hurtTo = Math.max(this.hurtTo, a); const d = e.dir, c = this.G.camera.matrixWorld.elements;
    if (d && (d.x !== undefined || d.length)) { const x = d.x ?? d[0], z = d.z ?? d[2]; let sx = -(x * c[0] + z * c[2]), sy = x * c[8] + z * c[10]; const l = Math.hypot(sx, sy); if (l > 1e-3) { this.hx = sx / l; this.hy = sy / l; } } // from the front: top of the frame; from behind: bottom
  }
  doFlash(e) { const k = clamp(e.intensity ?? 0.2, 0, 1); if (k < this.fI * (this.fT / this.fD)) return; const c = e.color; if (c) { this.fC = c.isColor ? [c.r, c.g, c.b] : Array.isArray(c) ? c : this.fC; } this.fI = k; this.fD = Math.max(0.04, e.dur ?? 0.12); this.fT = this.fD; }
  update(dt) {
    const G = this.G, o = this.out, T = G.time, calm = setting(G, 'accessibility.reducedMotion', 0), limit = setting(G, 'accessibility.flashLimit', 0); this.time += dt;
    this.hurt += (this.hurtTo - this.hurt) * ease(this.hurtTo > this.hurt ? 45 : 5.5, dt); this.hurtTo *= Math.exp(-dt / 0.10); if (this.hurtTo < 0.01) this.hurtTo = 0;
    const P = G.player; if (P?.maxHp && P.hp !== undefined) this.hp = P.hp / P.maxHp; if (this.dead && P && P.hp > 0 && P.state !== 'dead') this.dead = false;
    this.low += ((this.dead ? 0 : smooth(0.36, 0.08, this.hp)) - this.low) * ease(1.6, dt); const slowing = T._slow > 0 && T._slowScale < 0.95 ? 1 - T._slowScale : 0; this.slow += (slowing - this.slow) * ease(slowing > this.slow ? 14 : 4, dt);
    this.elT += dt; const E = this.el, a = this.elT < E.t ? Math.min(1, this.elT / 0.07) * (1 - smooth(0.15, 1, this.elT / E.t)) : 0; const ru = G.astra?.rudra !== undefined ? !!G.astra.rudra || this.rudraOn : this.rudraOn; this.rudra += ((ru ? 1 : 0) - this.rudra) * ease(ru ? 6 : 1.8, dt); this.death += ((this.dead ? 1 : 0) - this.death) * ease(this.dead ? 1.1 : 2.5, dt);
    const breath = calm ? 0 : 0.5 - 0.5 * Math.cos(this.time * 4.4), low = this.low * (0.86 + 0.14 * breath), h = this.hurt, r = this.rudra, s = this.slow, d = this.death;
    // edge: products of multiplicative tints, so they stack without washing out
    const mix = (c, k) => { for (let i = 0; i < 3; i++) o.tint[i] *= 1 + (c[i] - 1) * k; }; o.tint[0] = o.tint[1] = o.tint[2] = 1; mix([0.78, 0.66, 0.52], low * 0.8); mix(E.tint, a * 0.75); mix([0.66, 0.62, 0.86], r * 0.8); mix([0.55, 0.58, 0.66], s * 0.55); mix([0.5, 0.48, 0.46], d * 0.9); // these are hues and densities of the rim
    o.edge = clamp(low + a + r + s + d, 0, 1); o.dry = clamp(low * 0.95 + r * 0.35 + d * 0.8 + (E.sat < 0.9 ? a * 0.4 : 0), 0, 1); o.ca = calm ? 0 : h * 2.2 + s * 0.8 + r * 0.5; o.vignette = s * 0.25 + d * 0.35 + r * 0.1;
    o.contrast = 1 + 0.05 * low + 0.07 * s + 0.08 * r; o.saturation = (1 - 0.22 * low) * (1 + (E.sat - 1) * a) * (1 - 0.18 * r) * (1 - 0.72 * d) * (1 - 0.08 * s); o.silver = 0.42 * r + 0.1 * s; o.warm = E.warm * a * 0.6 + low * 0.16; o.ev = -0.9 * d - 0.12 * s; o.violet = r;
    this.shutter = 1 + 0.6 * s; let f = 0; if (this.fT > 0) { const u = 1 - this.fT / this.fD; this.fT = Math.max(0, this.fT - dt); f = this.fI * (1 - u) * (1 - u); } if (limit) f = Math.min(0.06, f * 0.2); const F = this.flash; F[0] = this.fC[0]; F[1] = this.fC[1]; F[2] = this.fC[2]; F[3] = f;
    o.active = o.edge > 0.003 || h > 0.003; return o;
  }
  /** Force values, for the photo mode, trailers and tests: G.render.get('grade').treat.pose({low:.8}) ; fields hurt low slow rudra death element(k seconds) */
  pose(p) { for (const k of ['hurt', 'low', 'slow', 'rudra', 'death']) if (p[k] !== undefined) this[k] = p[k]; if (p.hurt) this.hurtTo = p.hurt; if (p.low !== undefined) { this.hp = p.low > 0 ? 0.05 : 1; } if (p.rudra) this.rudraOn = true; if (p.death) this.dead = true; if (p.element) { this.el = ELEMENT[p.element]; this.elT = p.at ?? 0.08; } }
}
