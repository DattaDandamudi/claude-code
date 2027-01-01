// The colours of the page for eyes that mix them up: gold and red say 'this blow can be turned' and 'this one cannot', so they get the same correction as the picture (render/post/cvd.js).
//   eyes(root, kind, strength, contrast)   sets the colour words of styles.css and the brush strokes on the root; kind 'none' takes them off again
//   shift(hex, kind, strength) -> hex      pair(kind, strength) -> two sample colours for the settings page
import { daltonise } from '../render/post/cvd.js';
import { inkLine } from './icons.js';

const BASE = { '--gold': '#d8a748', '--goldl': '#f0cd83', '--red': '#c8371f', '--redl': '#e8644a', '--hp': '#d33f24', '--thr': '#ef4a2c', '--wound': '#b3200f' };
const STRONG = { ...BASE, '--gold': '#ffcf6b', '--goldl': '#ffe0a0', '--red': '#ff5a3c', '--redl': '#ff8a70', '--hp': '#ff5a3c' }; // as in styles.css, [data-contrast='1']
const lin = (v) => (v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)), enc = (v) => (v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055), two = (v) => Math.round(Math.min(1, Math.max(0, v)) * 255).toString(16).padStart(2, '0');

export function shift(hex, kind, strength = 1) {
  const c = [1, 3, 5].map((i) => lin(parseInt(hex.slice(i, i + 2), 16) / 255)), M = daltonise(kind, strength); return '#' + [0, 3, 6].map((r) => two(enc(Math.max(0, M[r] * c[0] + M[r + 1] * c[1] + M[r + 2] * c[2])))).join('');
}
/** Two colours of this world that such an eye takes for one until they are moved apart: the samples in the settings. */
const PAIR = { none: ['#c8371f', '#4f5a22'], protan: ['#c8371f', '#4f5a22'], deutan: ['#d08a86', '#4fa37c'], tritan: ['#6a8fb0', '#4fa37c'] };
export const pair = (kind, strength = 1) => (PAIR[kind] || PAIR.none).map((c) => shift(c, kind, strength));

let last = '';
export function eyes(root, kind, strength, contrast) {
  const on = !!kind && kind !== 'none' && strength > 0, key = `${on ? kind + strength : ''}|${contrast}`; if (key === last) return; last = key; const P = contrast ? STRONG : BASE, css = root.style;
  for (const k in P) if (on) css.setProperty(k, shift(P[k], kind, strength)); else css.removeProperty(k);
  for (let i = 1; i <= 3; i++) css.setProperty('--ink' + i, inkLine(i * 7, on ? shift('#c8371f', kind, strength) : undefined)); css.setProperty('--inkg', inkLine(4, on ? shift('#d8a748', kind, strength) : '#d8a748'));
}
