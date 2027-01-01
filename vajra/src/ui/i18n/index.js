// Words. Every string the player can read or hear comes through here.
//
//   t(key, vars) -> string        'Ring the bells: {n} of {total}'. {action names} become the glyph of the device in hand. A missing key falls back to English, then to the key itself.
//   parts(key, vars) -> [string | {action, label}]     the same, cut at the button names, so the UI can draw real key caps between the words
//   has(key)   setLang('en'|'hi') -> Promise   lang   onLang(fn) -> off     keys(prefix) -> [key]    num(n) pct(0..1) time(sec)   small formatters
//   attach(G)  once, by the UI: follows settings 'general.language', takes glyphs from G.input, sets <html lang>. Safe to call before or after init.
// Variants: 'key.touch' stands in for 'key' while the glass is the device in hand, 'key.tap' while 'tap instead of hold' is on. A language that lacks the variant keeps its own plain words.
//   setGlyph(fn)   fn(action) -> label | null     option(def, value)   the label of an enum option of settings.js
// Aliases: 'set.graphics.bloom', 'set.bloom' and 'settings.graphics.bloom' are one string. 'bloom' alone is not a key.
// English is in the bundle from the start; Hindi is loaded when asked for.
import en from './en.js';

const DICT = { en }, ACTIONS = new Set(['move', 'look', 'moveF', 'moveB', 'moveL', 'moveR', 'light', 'heavy', 'aim', 'throw', 'recall', 'guard', 'dodge', 'roll', 'jump', 'sprint', 'interact', 'astra', 'astra1', 'astra2', 'astra3', 'lockOn', 'rudra', 'pause', 'photo', 'journal', 'hud', 'skip', 'ui_ok', 'ui_back']);
const TOKEN = /\{(\w+)\}/g, listeners = new Set(), missing = new Set(), short = new Map();
for (const k of Object.keys(en)) { const m = /^settings\.(?:general|graphics|audio|controls|gameplay|accessibility)\.(\w+(?:\.help)?)$/.exec(k); if (m && !short.has(m[1])) short.set(m[1], k); }

export let lang = 'en';
let glyph = null, asked = 'en', device = () => '', tap = () => false;

function canon(key) { if (!key.startsWith('set.')) return key; const r = key.slice(4); return short.get(r) || 'settings.' + r; }
function raw(key) { const k = canon(String(key)), d = DICT[lang]; return (tap() ? d?.[k + '.tap'] : undefined) ?? (device() === 'touch' ? d?.[k + '.touch'] : undefined) ?? d?.[k] ?? en[k]; }

export const has = (key) => raw(key) !== undefined;
export const keys = (prefix = '') => Object.keys(en).filter((k) => k.startsWith(prefix));
const label = (a) => { let s = null; try { s = glyph?.(a); } catch { /* not ready */ } return s || raw('action.' + a) || a; };
/** {action} -> the button of vars.action; {light} -> a button; {n} -> vars.n. Unknown names stay visible, so a mistake is seen and not hidden. */
function fill(name, vars) { if (vars && vars[name] !== undefined) return name === 'action' && ACTIONS.has(vars.action) ? label(vars.action) : String(vars[name]); return ACTIONS.has(name) ? label(name) : `{${name}}`; }

export function t(key, vars) {
  const s = raw(key); if (s === undefined) { if (!missing.has(key)) { missing.add(key); console.warn(`[i18n] no text for "${key}"`); } return String(key); }
  return s.includes('{') ? s.replace(TOKEN, (_, n) => fill(n, vars)) : s;
}
export function parts(key, vars) {
  const s = raw(key); if (s === undefined) return [t(key)]; const out = []; let i = 0; const push = (x) => { if (!x) return; if (typeof x === 'string' && typeof out[out.length - 1] === 'string') out[out.length - 1] += x; else out.push(x); };
  for (const m of s.matchAll(TOKEN)) { push(s.slice(i, m.index)); i = m.index + m[0].length; const n = m[1], a = n === 'action' ? vars?.action : n; if (ACTIONS.has(a) && (n === 'action' || vars?.[n] === undefined)) out.push({ action: a, label: label(a) }); else push(fill(n, vars)); }
  push(s.slice(i)); return out;
}

export async function setLang(l) {
  l = l === 'hi' ? 'hi' : 'en'; asked = l; if (!DICT[l]) { try { DICT[l] = (await import(`./${l}.js`)).default; } catch (e) { console.warn('[i18n] could not load', l, e); return lang; } if (asked !== l) return lang; }
  if (lang === l) return l; lang = l; missing.clear(); if (typeof document !== 'undefined') document.documentElement.lang = l; for (const f of [...listeners]) try { f(l); } catch (e) { console.warn('[i18n]', e); } return l;
}
export const onLang = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
export const setGlyph = (fn) => { glyph = fn; };

const nf = (o) => new Intl.NumberFormat(lang === 'hi' ? 'hi-IN-u-nu-latn' : 'en-IN', o);
export const num = (n, digits = 0) => nf({ maximumFractionDigits: digits }).format(n);
export const pct = (k) => t('unit.percent', { n: num(k * 100) });
export const time = (sec) => { const m = Math.floor(sec / 60); return m >= 60 ? t('unit.hour', { h: Math.floor(m / 60), m: m % 60 }) : m ? t('unit.min', { n: m }) : t('unit.sec', { n: Math.round(sec) }); };
export const option = (def, v) => { const k = `settings.opt.${def?.name}.${v}`; return has(k) ? t(k) : String(v) + (def?.unit || ''); };

/** Once. Returns the promise of the first language change, so a splash screen may wait for it. */
export function attach(G) {
  const S = G.settings, I = G.input; if (I?.glyph) setGlyph((a) => I.glyph(a)?.label); if (I) device = () => I.device; if (S?.get) tap = () => !!S.get('accessibility.holdToTap');
  G.events?.on?.('settings:changed', (e) => { if (e.key === 'general.language') setLang(e.value); });
  return setLang(S?.get?.('general.language') || 'en');
}
export default { t, parts, has, keys, setLang, onLang, setGlyph, attach, num, pct, time, option, get lang() { return lang; } };
