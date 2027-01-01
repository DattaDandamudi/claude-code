// The print each mood is struck on. moods.js owns exposure, contrast, saturation and the lift/gamma/gain wheels; this adds what a film stock adds. Chosen by the 'mood:change' event, tweened with it.
//   shadow, high   split-toning hues (brightness is normalised away)   split  how much of them
//   density        dye density 0..1: strong colours get deeper, neighbours separate        silver  bleach bypass 0..1
//   sat            multiplies the mood's saturation
//   black          paper black, display-linear: the darkest the print can be               grain   0..1.5, the slower the light the coarser the stock
// Hues come from the place itself (violet skylight against amber at dusk, indigo against lamp flame in the well, silver in the temple), not from a complementary-colour recipe.
import { even } from './film.js';
const L = (o) => { const r = { shadow: [1, 1, 1], high: [1, 1, 1], split: 0.3, density: 0.6, sat: 1, silver: 0, black: 0.0020, grain: 0.7, ...o }; r.shadow = even(r.shadow); r.high = even(r.high); return r; };
export const LOOKS = {
  neutral: L({ split: 0, density: 0.5 }),
  ch1_dusk: L({ shadow: [0.90, 0.98, 1.28], high: [1.05, 1.0, 0.90], split: 0.50, sat: 0.97, density: 0.90, grain: 0.7 }),
  ch1_ritual: L({ shadow: [0.90, 0.96, 1.30], high: [1.07, 0.99, 0.87], split: 0.48, density: 0.9, grain: 0.85 }),
  ch2_bluehour: L({ shadow: [0.92, 0.98, 1.20], high: [1.03, 1.0, 0.95], split: 0.28, density: 0.6, black: 0.0024, grain: 1.0 }),
  ch2_depths: L({ shadow: [0.94, 0.98, 1.16], high: [1.06, 1.0, 0.90], split: 0.30, density: 0.8, black: 0.0024, grain: 1.05 }),
  ch3_night: L({ shadow: [0.90, 1.0, 1.14], high: [0.99, 1.0, 1.02], split: 0.28, density: 0.55, silver: 0.10, black: 0.0024, grain: 1.1 }),
  ch3_forge: L({ shadow: [1.06, 0.94, 1.02], high: [1.06, 1.0, 0.88], split: 0.30, sat: 0.94, density: 0.9, black: 0.0024, grain: 1.0 }),
  ch4_climb: L({ shadow: [1.0, 0.95, 1.14], high: [0.99, 1.0, 1.03], split: 0.28, density: 0.5, silver: 0.18, black: 0.0026, grain: 1.1 }),
  ch4_storm: L({ shadow: [1.0, 0.98, 1.20], high: [1.0, 1.03, 0.95], split: 0.30, density: 0.45, silver: 0.28, black: 0.0028, grain: 1.2 }),
  ch4_yawn: L({ shadow: [1.14, 0.90, 1.04], high: [1.05, 0.99, 0.94], split: 0.34, density: 0.5, silver: 0.25, black: 0.0030, grain: 1.25 }),
  ch4_sandhya: L({ shadow: [0.94, 0.96, 1.34], high: [1.03, 1.01, 0.90], split: 0.50, sat: 0.78, density: 0.75, grain: 0.75 }),
  ch4_release: L({ shadow: [0.97, 1.0, 1.05], high: [1.03, 1.01, 0.94], split: 0.22, density: 0.8, grain: 0.55 }),
  credits: L({ shadow: [0.98, 1.0, 1.04], high: [1.02, 1.0, 0.96], split: 0.18, density: 0.7, grain: 0.5 }),
};
const NUM = ['split', 'density', 'sat', 'silver', 'black', 'grain'], copy = (a) => ({ ...a, shadow: a.shadow.slice(), high: a.high.slice() });
export class Look {
  constructor() { this.now = copy(LOOKS.neutral); this.a = null; this.b = null; this.t = 0; this.d = 0; this.name = 'neutral'; }
  go(name, sec) { const b = LOOKS[name] || LOOKS.neutral; this.name = name; if (!(sec > 0)) { this.now = copy(b); this.b = null; return; } this.a = copy(this.now); this.b = b; this.t = 0; this.d = sec; }
  update(dt) { if (!this.b) return this.now; this.t = Math.min(1, this.t + dt / this.d); const k = this.t * this.t * (3 - 2 * this.t), o = this.now, a = this.a, b = this.b; for (const n of NUM) o[n] = a[n] + (b[n] - a[n]) * k; for (let i = 0; i < 3; i++) { o.shadow[i] = a.shadow[i] + (b.shadow[i] - a.shadow[i]) * k; o.high[i] = a.high[i] + (b.high[i] - a.high[i]) * k; } if (this.t >= 1) this.b = null; return o; }
}
