// What hangs in the air, mood by mood. The mood's own fogDensity / fogHeight / fogBase (world/moods.js) is the distant haze and stays theirs;
// this table adds what is only there near the camera and what the haze cannot say: dust in the light, mist lying in hollows, how torn it all is, how it scatters.
// Follows the event mood:change {name, seconds}. Chapters and cutscenes may bend it: G.render.fog.set({ mist: 0.1 }, 4)   G.render.fog.set(null, 4) returns to the mood.
//   dust      extinction 1/m of suspended dust at the ground, dustH its scale height in metres. Gone beyond the volume, so landmarks stay clear
//   mist      extinction 1/m of cold mist lying in the river bed, hollows and the stepwell, mistH its depth above the lowest ground there
//   haze, dustTorn, mistTorn   how patchy each layer is: 0 even, 1 billows, 2+ torn rags
//   fwd, back, mix     dual-lobe Henyey-Greenstein: forward g, backward g, share of the forward lobe
//   sun, sky, lamp     light gains, 1 = physical
//   indoor    dust multiplier where the sky is hidden (halls, under the banyan): still air keeps its dust        shaft  key-light gain in the same places. The one lie told here: a moonbeam
//             through a window is far too weak to film, and brightening all moonlight would fog the open night
//   warm      how much of the mood's fogColor tints the dust (mist stays white)
//   incense   0..1, smoke standing over the fires and lamp clusters nearest to the camera
const A = { dust: 0.004, dustH: 6, mist: 0, mistH: 1.5, haze: 0.35, dustTorn: 0.8, mistTorn: 1.5, fwd: 0.74, back: -0.18, mix: 0.62, sun: 1, sky: 1, lamp: 1, indoor: 2, shaft: 1.3, warm: 0.6, incense: 0 };
const a = (o) => ({ ...A, ...o });
export const AIR = {
  ch1_dusk: a({ dust: 0.0035, dustH: 5.5, indoor: 4.4, shaft: 1.5, mist: 0.004, warm: 0.7 }),
  ch1_ritual: a({ dust: 0.006, dustH: 5, dustTorn: 1.1, indoor: 2, shaft: 1.5, mist: 0.012, mistH: 1.0, warm: 0.7, incense: 0.5 }),
  ch2_bluehour: a({ dust: 0.001, mist: 0.060, mistH: 2.4, mistTorn: 1.6, haze: 0.5, fwd: 0.66, indoor: 6, shaft: 3, warm: 0.2, incense: 0.35 }),
  ch2_depths: a({ dust: 0.001, mist: 0.055, mistH: 1.5, mistTorn: 1.7, haze: 0.7, fwd: 0.62, indoor: 6, shaft: 3, warm: 0.2, incense: 0.5 }),
  ch3_night: a({ dust: 0.0045, dustH: 8, dustTorn: 0.6, mist: 0.010, mistH: 1.2, haze: 0.5, fwd: 0.6, mix: 0.5, indoor: 7, shaft: 10, warm: 0.15, incense: 0.9 }),
  ch3_forge: a({ dust: 0.0045, dustH: 11, dustTorn: 0.7, haze: 0.6, fwd: 0.6, mix: 0.5, indoor: 7, shaft: 10, warm: 0.3, incense: 0.6 }),
  ch4_climb: a({ dust: 0.002, dustH: 14, dustTorn: 2.2, mist: 0.012, mistH: 5, mistTorn: 2.4, haze: 0.75, fwd: 0.7, warm: 0.2 }),
  ch4_storm: a({ dust: 0.003, dustH: 16, dustTorn: 2.4, mist: 0.010, mistH: 3, mistTorn: 2.4, haze: 1.1, fwd: 0.66, warm: 0.2 }),
  ch4_yawn: a({ dust: 0.004, dustH: 16, dustTorn: 2.4, haze: 1.3, fwd: 0.66, warm: 0.4 }),
  ch4_sandhya: a({ dust: 0.0018, dustH: 12, mist: 0.022, mistH: 2.5, mistTorn: 2, haze: 0.7, fwd: 0.76, warm: 0.5 }),
  ch4_release: a({ dust: 0.0, mist: 0.018, mistH: 3.5, mistTorn: 1.8, haze: 0.5, fwd: 0.78, warm: 0.2 }),
  credits: a({ dust: 0.001, mist: 0.010, mistH: 1.6, haze: 0.25, warm: 0.3 }),
};
const smooth = (t) => t * t * (3 - 2 * t);
export class Air {
  constructor(G) {
    this.G = G; this.now = { ...A }; this.from = { ...A }; this.base = null; this.over = null; this.t = 1; this.d = 1; this.first = true;
    G.events.on('mood:change', (e) => { this.base = AIR[e.name] || null; this.go(e.seconds); });
  }
  /** Unknown lighting state (test scene, debug): read the air from the env keys. */
  derive() { const s = this.G.render?.env?.state; if (!s) return A; const d = this._d ||= { ...A }, m = this.G.render.env.sun.isMoon; d.dust = Math.min(0.02, 0.001 + s.fogDensity * 0.5 + (s.dust || 0) * 0.014); d.haze = 0.35 + Math.min(1, s.gust || 0); d.mist = s.mist || 0; d.shaft = m ? 10 : 1.3; d.indoor = m ? 7 : 2.2; d.fwd = m ? 0.6 : A.fwd; d.mix = m ? 0.5 : A.mix; return d; }
  set(o, sec = 0) { this.over = o ? { ...(this.over || {}), ...o } : null; this.go(sec); }
  go(sec) { Object.assign(this.from, this.now); this.t = sec > 0 ? 0 : 1; this.d = Math.max(sec, 1e-3); }
  update(dt) {
    if (this.t < 1) this.t = Math.min(1, this.t + dt / this.d); const e = smooth(this.t), b = this.base || this.derive(), o = this.over, n = this.now;
    for (const k in A) { const to = o && o[k] !== undefined ? o[k] : b[k]; n[k] = e >= 1 ? to : this.from[k] + (to - this.from[k]) * e; }
    return n;
  }
}
