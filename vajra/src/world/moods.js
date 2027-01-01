// Lighting states for the whole game. One place, so the arc reads as one evening and one night:
//   dusk 7 deg -> the pyre -> blue hour -> the well by lamplight -> moonlit temple -> the forge -> storm climb -> the serpent swallows the sky -> first light -> morning after rain.
//   G.world.mood(name, seconds)   MOODS[name]   G.world.moods.current
// Everything goes through G.render.env.set, grade included (tweened here because it is an object). Emits mood:change {name, seconds, rain, storm}.
// Conventions: directions as {azimuth from north clockwise, elevation}; intensities are irradiance at normal incidence, same units as sky radiance; exposure adapts by itself,
// so exposureBias is taste, not correction. wind is m/s in world x, y, z.
// rain and storm are wishes for the weather system (0..1); it may take them from the event.
const g = (o) => ({ exposure: 1, contrast: 1, saturation: 1, vignette: 0.3, tint: [1, 1, 1], lift: [0, 0, 0], gamma: [1, 1, 1], gain: [1, 1, 1], ...o });

export const MOODS = {
  // Naimisha forest, end of a day in a year without rain. Amber raking light, blue shadow, and air clear enough for both to keep their colour.
  ch1_dusk: { sunDir: { azimuth: 262, elevation: 7 }, sunColor: { kelvin: 3400 }, sunIntensity: 8.5, sunSoftness: 0.012, moonDir: { azimuth: 96, elevation: 3 }, moonColor: [0.70, 0.80, 1.0], moonIntensity: 0,
    skyIntensity: 1.0, starIntensity: 0, nightGlow: [0.0012, 0.0017, 0.0032], ambientTint: [0.82, 0.94, 1.20], ambientIntensity: 1.0, fogDensity: 0.0024, fogColor: [0.92, 0.83, 0.77], fogHeight: 42, fogBase: -3, haze: 0.32, cloudCover: 0.34,
    exposureBias: -0.10, wetness: 0, rainRipple: 0, snow: 0, dust: 0.35, wind: [1.7, 0, -0.7], gust: 0.35, rain: 0, storm: 0, grade: g({ contrast: 1.17, saturation: 1.06, vignette: 0.36, lift: [0.000, 0.000, 0.005], gain: [1.03, 1.0, 0.97] }) },
  // Dadhichi gives up his body: the sun touches the hills, the fire takes over as key.
  ch1_ritual: { sunDir: { azimuth: 266, elevation: 2.2 }, sunColor: { kelvin: 2300 }, sunIntensity: 3.0, sunSoftness: 0.016, moonDir: { azimuth: 98, elevation: 7 }, moonColor: [0.70, 0.80, 1.0], moonIntensity: 0,
    skyIntensity: 0.95, starIntensity: 0.05, nightGlow: [0.0014, 0.0018, 0.0036], ambientTint: [0.74, 0.88, 1.24], ambientIntensity: 0.82, fogDensity: 0.0021, fogColor: [0.82, 0.68, 0.64], fogHeight: 30, fogBase: -3, haze: 0.28, cloudCover: 0.38,
    exposureBias: -0.38, wetness: 0, rainRipple: 0, snow: 0, dust: 0.2, wind: [0.6, 0, -0.3], gust: 0.1, rain: 0, storm: 0, grade: g({ contrast: 1.18, saturation: 1.05, vignette: 0.44, lift: [0.000, 0.000, 0.006], gain: [1.04, 0.99, 0.95] }) },
  // The rim of the stepwell. Sun gone five degrees, a gibbous moon over the plain.
  ch2_bluehour: { sunDir: { azimuth: 270, elevation: -4.6 }, sunColor: { kelvin: 2200 }, sunIntensity: 2.0, sunSoftness: 0.012, moonDir: { azimuth: 128, elevation: 27 }, moonColor: [0.46, 0.66, 1.0], moonIntensity: 0.26,
    skyIntensity: 1.0, starIntensity: 0.45, nightGlow: [0.0040, 0.0060, 0.0125], ambientTint: [0.90, 0.98, 1.16], ambientIntensity: 1.0, fogDensity: 0.0040, fogColor: [0.55, 0.68, 1.0], fogHeight: 16, fogBase: -6, haze: 0.35, cloudCover: 0.22,
    exposureBias: -1.15, wetness: 0, rainRipple: 0, snow: 0, dust: 0.05, wind: [0.7, 0, -0.4], gust: 0.1, rain: 0, storm: 0, grade: g({ contrast: 1.08, saturation: 0.92, vignette: 0.36, tint: [0.86, 0.95, 1.16], lift: [0.0, 0.002, 0.012], gain: [1.03, 1.0, 0.98] }) },
  // Down among the lamps: moonlight only on the upper tiers, mist on the water, 1900 K everywhere else.
  ch2_depths: { sunDir: { azimuth: 273, elevation: -7.5 }, sunColor: { kelvin: 2200 }, sunIntensity: 2.0, sunSoftness: 0.012, moonDir: { azimuth: 132, elevation: 31 }, moonColor: [0.44, 0.64, 1.0], moonIntensity: 0.20,
    skyIntensity: 1.0, starIntensity: 0.7, nightGlow: [0.0030, 0.0046, 0.0100], ambientTint: [0.88, 0.98, 1.18], ambientIntensity: 0.9, fogDensity: 0.018, fogColor: [0.50, 0.66, 1.0], fogHeight: 6.5, fogBase: -24, haze: 0.30, cloudCover: 0.18,
    exposureBias: -1.2, wetness: 0.12, rainRipple: 0, snow: 0, dust: 0, wind: [0.25, 0, -0.1], gust: 0, rain: 0, storm: 0, grade: g({ contrast: 1.08, saturation: 1.02, vignette: 0.42, tint: [0.92, 0.97, 1.1], lift: [0.0, 0.003, 0.012], gain: [1.05, 1.0, 0.95] }) },
  // Tvashtr's temple. Deep night, the moon high enough to reach the courtyard floor and rake through the halls.
  ch3_night: { sunDir: { azimuth: 320, elevation: -28 }, sunColor: { kelvin: 2200 }, sunIntensity: 0, sunSoftness: 0.012, moonDir: { azimuth: 146, elevation: 48 }, moonColor: [0.48, 0.74, 1.0], moonIntensity: 0.32,
    skyIntensity: 1.0, starIntensity: 1.0, nightGlow: [0.0022, 0.0036, 0.0066], ambientTint: [0.86, 1.0, 1.12], ambientIntensity: 1.0, fogDensity: 0.0052, fogColor: [0.55, 0.78, 1.0], fogHeight: 26, fogBase: 6, haze: 0.28, cloudCover: 0.20,
    exposureBias: -1.35, wetness: 0, rainRipple: 0, snow: 0, dust: 0, wind: [0.9, 0, 0.5], gust: 0.15, rain: 0, storm: 0, grade: g({ contrast: 1.12, saturation: 0.86, vignette: 0.38, tint: [0.84, 0.97, 1.14], lift: [0.0, 0.003, 0.009], gain: [1.03, 1.0, 0.97] }) },
  // Inside, at the hearth: slag and molten gold do the work, the moon is a rumour in the clerestory.
  ch3_forge: { sunDir: { azimuth: 330, elevation: -30 }, sunColor: { kelvin: 2200 }, sunIntensity: 0, sunSoftness: 0.012, moonDir: { azimuth: 168, elevation: 54 }, moonColor: [0.46, 0.72, 1.0], moonIntensity: 0.26,
    skyIntensity: 1.0, starIntensity: 0.9, nightGlow: [0.0022, 0.0032, 0.0056], ambientTint: [1.0, 0.94, 0.98], ambientIntensity: 0.85, fogDensity: 0.0085, fogColor: [1.0, 0.66, 0.44], fogHeight: 14, fogBase: 12, haze: 0.30, cloudCover: 0.35,
    exposureBias: -1.15, wetness: 0, rainRipple: 0, snow: 0, dust: 0, wind: [0.4, 0, -0.2], gust: 0, rain: 0, storm: 0, grade: g({ contrast: 1.10, saturation: 1.07, vignette: 0.45, lift: [0.004, 0.002, 0.008], gain: [1.07, 0.99, 0.92] }) },
  // The wind stair. Cloud tearing over the ridge, the moon going down red-violet behind it.
  ch4_climb: { sunDir: { azimuth: 82, elevation: -9 }, sunColor: { kelvin: 2600 }, sunIntensity: 0, sunSoftness: 0.012, moonDir: { azimuth: 328, elevation: 35 }, moonColor: [0.62, 0.74, 1.0], moonIntensity: 1.25,
    skyIntensity: 1.0, starIntensity: 0.30, nightGlow: [0.0054, 0.0060, 0.0104], ambientTint: [0.96, 0.97, 1.10], ambientIntensity: 1.05, fogDensity: 0.0012, fogColor: [0.62, 0.68, 1.0], fogHeight: 60, fogBase: 8, haze: 0.16, cloudCover: 0.78,
    exposureBias: -1.05, wetness: 0.52, rainRipple: 0, snow: 0.06, dust: 0.1, wind: [6.5, 0, 2.8], gust: 0.85, rain: 0, storm: 0.55, grade: g({ contrast: 1.24, saturation: 0.88, vignette: 0.36, tint: [0.9, 0.96, 1.10], lift: [0.002, 0.002, 0.013], gain: [1.0, 1.0, 1.02] }) },
  // The summit ring. Lightning is the key light; between strikes only bruise violet.
  ch4_storm: { sunDir: { azimuth: 84, elevation: -7 }, sunColor: { kelvin: 2600 }, sunIntensity: 0, sunSoftness: 0.012, moonDir: { azimuth: 329, elevation: 26 }, moonColor: [0.66, 0.78, 1.0], moonIntensity: 1.6,
    skyIntensity: 1.0, starIntensity: 0, nightGlow: [0.0068, 0.0069, 0.0112], ambientTint: [0.96, 0.96, 1.08], ambientIntensity: 0.62, fogDensity: 0.0019, fogColor: [0.64, 0.66, 1.0], fogHeight: 60, fogBase: 40, haze: 0.34, cloudCover: 0.97,
    exposureBias: -1.10, wetness: 0.72, rainRipple: 0, snow: 0.06, dust: 0.05, wind: [9.0, 0, -4.0], gust: 1.0, rain: 0, storm: 1, grade: g({ contrast: 1.32, saturation: 0.66, vignette: 0.46, tint: [0.93, 0.97, 1.08], lift: [0.0, 0.0, 0.01], gain: [0.99, 1.0, 1.03] }) },
  // Vritra opens his mouth and swallows Indra: the light goes with him. A strip of dead dawn on the horizon and nothing else.
  ch4_yawn: { sunDir: { azimuth: 88, elevation: -4.8 }, sunColor: { kelvin: 2300 }, sunIntensity: 0, sunSoftness: 0.012, moonDir: { azimuth: 325, elevation: 24 }, moonColor: [1.0, 0.44, 0.40], moonIntensity: 0.16,
    skyIntensity: 0.55, starIntensity: 0, nightGlow: [0.0050, 0.0038, 0.0070], ambientTint: [1.04, 0.88, 1.06], ambientIntensity: 0.9, fogDensity: 0.0036, fogColor: [0.74, 0.46, 0.60], fogHeight: 60, fogBase: 40, haze: 0.36, cloudCover: 1.0,
    exposureBias: -1.85, wetness: 0.45, rainRipple: 0, snow: 0, dust: 0.1, wind: [-3.0, 0, 5.0], gust: 0.6, rain: 0, storm: 0.8, grade: g({ contrast: 1.28, saturation: 0.82, vignette: 0.55, lift: [0.003, 0.000, 0.004], gain: [1.02, 0.97, 0.98] }) },
  // Sandhya, neither day nor night: the only moment he can die. Rose-gold sun one degree over the sea-flat plain.
  ch4_sandhya: { sunDir: { azimuth: 90, elevation: 1.3 }, sunColor: [1.0, 0.58, 0.34], sunIntensity: 5.2, sunSoftness: 0.016, moonDir: { azimuth: 250, elevation: 4 }, moonColor: [0.8, 0.8, 1.0], moonIntensity: 0,
    skyIntensity: 1.05, starIntensity: 0.03, nightGlow: [0.0030, 0.0028, 0.0050], ambientTint: [0.58, 0.88, 1.52], ambientIntensity: 1.2, fogDensity: 0.0018, fogColor: [0.60, 0.66, 1.04], fogHeight: 55, fogBase: 20, haze: 0.28, cloudCover: 0.62,
    exposureBias: -0.28, wetness: 0.62, rainRipple: 0, snow: 0, dust: 0, wind: [2.0, 0, -1.0], gust: 0.3, rain: 0, storm: 0.15, grade: g({ contrast: 1.24, saturation: 1.04, vignette: 0.32, lift: [0.000, 0.002, 0.012], gain: [1.03, 0.99, 0.99] }) },
  // The waters are let go. Rain through sunlight, then the plain turning green.
  ch4_release: { sunDir: { azimuth: 100, elevation: 15 }, sunColor: { kelvin: 3900 }, sunIntensity: 10.5, sunSoftness: 0.012, moonDir: { azimuth: 255, elevation: -4 }, moonColor: [0.8, 0.8, 1.0], moonIntensity: 0,
    skyIntensity: 1.1, starIntensity: 0, nightGlow: [0.0012, 0.0017, 0.0032], ambientTint: [0.98, 1.0, 1.04], ambientIntensity: 1.25, fogDensity: 0.0015, fogColor: [0.98, 0.93, 0.86], fogHeight: 45, fogBase: 0, haze: 0.20, cloudCover: 0.52,
    exposureBias: 0.0, wetness: 0.92, rainRipple: 0.75, snow: 0, dust: 0, wind: [1.6, 0, -0.8], gust: 0.2, rain: 0.5, storm: 0, grade: g({ contrast: 1.13, saturation: 1.20, vignette: 0.26, lift: [0.000, 0.003, 0.006], gain: [1.03, 1.01, 0.97] }) },
  credits: { sunDir: { azimuth: 104, elevation: 19 }, sunColor: { kelvin: 4300 }, sunIntensity: 13.5, sunSoftness: 0.010, moonDir: { azimuth: 260, elevation: -10 }, moonColor: [0.8, 0.8, 1.0], moonIntensity: 0,
    skyIntensity: 1.1, starIntensity: 0, nightGlow: [0.0012, 0.0017, 0.0032], ambientTint: [1, 1, 1], ambientIntensity: 1.0, fogDensity: 0.0012, fogColor: [0.92, 0.94, 1.0], fogHeight: 50, fogBase: 0, haze: 0.13, cloudCover: 0.40,
    exposureBias: 0.26, wetness: 0.35, rainRipple: 0, snow: 0, dust: 0, wind: [2.2, 0, -1.0], gust: 0.25, rain: 0, storm: 0, grade: g({ contrast: 1.14, saturation: 1.16, vignette: 0.22 }) },
};
export const CHAPTER_MOOD = { 1: 'ch1_dusk', 2: 'ch2_bluehour', 3: 'ch3_night', 4: 'ch4_climb' };
const NOT_ENV = new Set(['grade', 'rain', 'storm']), smooth = (t) => t * t * (3 - 2 * t);

export class Moods {
  constructor(G) { this.G = G; this.current = null; this.grade = null; this._from = null; this._to = null; this._t = 1; this._d = 1; }
  /** Go to a mood over `seconds`. extra overrides single keys. */
  apply(name, seconds = 0, extra = null) {
    const m = MOODS[name]; if (!m) { console.warn(`[moods] unknown mood "${name}"`); return false; } const src = extra ? { ...m, ...extra } : m, env = this.G.render?.env, s = {}; for (const k in src) if (!NOT_ENV.has(k)) s[k] = src[k]; this.current = name;
    if (env) {
      if (seconds > 0) this._arc(s, env.state); env.set(s, seconds); const to = src.grade || g({});
      if (!this.grade || seconds <= 0) { this.grade = clone(to); env.set({ grade: this.grade }, 0); this._t = 1; } else { this._from = clone(this.grade); this._to = to; this._t = 0; this._d = seconds; }
    }
    this.G.events?.emit('mood:change', { name, seconds, rain: src.rain || 0, storm: src.storm || 0 }); return true;
  }
  /** Sun and moon tween as straight lines through the sky dome: when the two ends are far apart, put the body under the horizon first so it never streaks across the view. */
  _arc(s, now) { for (const k of ['sunDir', 'moonDir']) { const v = s[k], a = now?.[k]; if (!v || !a || v.azimuth === undefined) continue; const A = v.azimuth * Math.PI / 180, x = Math.sin(A), z = -Math.cos(A), l = Math.hypot(a[0], a[2]) || 1; if ((x * a[0] + z * a[2]) / l < 0.2 && a[1] < 0.02) { const e = Math.min(-0.02, a[1]); a[0] = x * Math.sqrt(1 - e * e); a[1] = e; a[2] = z * Math.sqrt(1 - e * e); } } }
  update(dt) { if (this._t >= 1 || !this._to) return; this._t = Math.min(1, this._t + dt / this._d); const e = smooth(this._t), a = this._from, b = this._to, o = this.grade; for (const k in b) { const v = b[k]; if (typeof v === 'number') o[k] = (a[k] ?? v) + (v - (a[k] ?? v)) * e; else if (Array.isArray(v)) for (let i = 0; i < v.length; i++) o[k][i] = a[k][i] + (v[i] - a[k][i]) * e; else o[k] = v; } }
}
const clone = (o) => { const r = {}; for (const k in o) r[k] = Array.isArray(o[k]) ? o[k].slice() : o[k]; return r; };
