// G.ui: everything drawn over the film. Ink on a palm leaf: DOM and SVG in #ui, no canvas, no images except the fonts.
//
//   t(key, vars) hasKey(key)            words, through src/ui/i18n; a missing key shows a tidy version of itself and is listed in debugState().missing
//   rich(key, vars) -> span             the same with real button glyphs inside ({recall} becomes the key, pad button or touch sign in use, and follows the device)
//   glyph(action) -> span               one button
//   toast(key, {vars, icon, dur})       small notice, top right         subtitle({speaker, key, text, dur})    caption({key, text, pos, dur})
//   prompt({key, action, hold}|null)    what Arani can do here          objective(key, {vars, at})             tutorial(key, {action}) tutorialDone(key)
//   bossBar({id, name, hp, maxHp}|null) chapterCard(n, {wait})          say(text, loud)  the live region for screen readers
//   screen(id, args) -> bool            open one over what is there: title difficulty chapters pause settings codex journal credits confirm assist touch fail     back()  close(all)
//   confirm(textKey, {yes, no, vars}) -> Promise<bool>
//   photoShell({tabs:[{id, label}], title, onExit, onTab, onHide}) -> {el, body(id), show(id), bar, foot, hide(on), close()}      the frame for photo.js, already on the page. Put controls in body(id). Arrows, Enter, Tab and Esc (d-pad, A, B, LB/RB) work it; every other key goes to the camera. It closes itself when the state leaves 'photo'; without G.photo an empty one is shown
//   controls {slider, toggle, select, button, row, section}     the same hand-drawn controls the settings use: control({label, help, value, min, max, step, format, onInput, options}) -> element with .set(v)
//   h(tag, props, ...children)          element helper
//   root  form 'wide'|'short'|'tall'  unit (px of one design unit: the design is 1280 x 720)  blocked (a screen has the keys)  top (id of the screen on top)  booted
// EMITS ui:sound {id}   ui:screen {id, open}   ui:gesture   credits:end   ui:start {difficulty, slot} (only when there is no G.state to ask)
// HEARS the events of ARCHITECTURE.md; anything may be missing, the UI runs alone with ?systems=settings,save,input,ui.
// URL: ?boot=1 shows the loading screen and "press any key" in the harness   ?nohud=1
// Keys are taken before the game sees them while a screen is open. Gamepad and scripted input arrive as the ui_* actions of G.input.
import { h, put, svg, glyphSvg, inkLine, Motif } from './icons.js';
import Hud from './hud.js';
import Touch from './touch.js';
import { SCREENS, photoShell } from './menu.js';
import { controls } from './settings-screen.js';
import { eyes } from './eyes.js';

let W = null; try { W = await import('./i18n/index.js'); } catch (e) { console.warn('[ui] words are missing:', e.message); }

/** Words of our own that the dictionaries may not have. */
const OWN = {
  en: { 'diff.katha.deva': 'कथा', 'diff.kshatriya.deva': 'क्षत्रिय', 'diff.tapas.deva': 'तपस्', 'boot.bytes': '{a} of {b} MB', 'action.ui_ok': 'Select', 'action.ui_back': 'Back', 'action.ui_prev': 'Previous', 'action.ui_next': 'Next', 'settings.section.general.saves': 'Journeys', 'settings.save.import.hint': 'Paste the text here', 'fail.codex': 'Read the Codex', 'settings.sample.subtitle': 'You are sitting very far from the fire.' },
  hi: { 'diff.katha.deva': 'katha', 'diff.kshatriya.deva': 'kṣatriya', 'diff.tapas.deva': 'tapas', 'boot.bytes': '{b} में से {a} MB', 'action.ui_ok': 'चुनें', 'action.ui_back': 'वापस', 'action.ui_prev': 'पिछला', 'action.ui_next': 'अगला', 'settings.section.general.saves': 'यात्राएँ', 'settings.save.import.hint': 'यहाँ चिपकाएँ', 'fail.codex': 'कोश पढ़ें', 'settings.sample.subtitle': 'तुम आग से बहुत दूर बैठी हो।' },
};
const tidy = (k) => { const p = String(k).split('.'), s = /^(title|sub|desc|help|name|\d+|n)$/.test(p[p.length - 1]) && p.length > 1 ? p[p.length - 2] : p[p.length - 1]; const w = s.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[_-]+/g, ' ').trim().toLowerCase(); return w.charAt(0).toUpperCase() + w.slice(1); };
const GAME = { move: ['moveF', 'moveL', 'moveB', 'moveR'] }, clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const DIRS = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', KeyW: 'up', KeyS: 'down', KeyA: 'left', KeyD: 'right' };
const TOUCH_ICON = { light: 'strike', heavy: 'heavy', dodge: 'dodge', roll: 'dodge', guard: 'guard', aim: 'aim', recall: 'recall', astra: 'agni', astra1: 'agni', astra2: 'varuna', astra3: 'vayu', rudra: 'rudra', lockOn: 'lotus', interact: 'hand', jump: 'jump', throw: 'strike', pause: 'pause', photo: 'pause', journal: 'pause' }; // the last two are in the pause menu: there is no button for them on the glass

export default class UI {
  static id = 'ui';
  constructor(G) {
    this.G = G; this.h = h; this.svg = svg; this.controls = controls; this.stack = []; this.missing = new Set(); this.booted = false; this.boot = null; this.state = 'boot'; this.unit = 1; this.form = 'wide'; this.rep = { dir: null, t: 0 }; this.timers = []; this.offs = []; this.padWas = false;
    const root = (this.root = G.uiRoot || document.getElementById('ui') || document.body.appendChild(document.createElement('div'))); root.classList.add('vajra'); for (let i = 1; i <= 3; i++) root.style.setProperty('--ink' + i, inkLine(i * 7)); root.style.setProperty('--inkg', inkLine(4, '#d8a748'));
    this.live = h('div', { class: 'sr', 'aria-live': 'polite' }); this.alarm = h('div', { class: 'sr', 'aria-live': 'assertive', role: 'alert' }); this.layer = h('div', { class: 'screens' });
    this.hud = new Hud(this); this.touch = new Touch(this); this.waitEl = h('div', { class: 'wait', 'aria-hidden': 'true' }); root.append(this.hud.el, this.touch.el, this.hud.over, this.waitEl, this.layer, this.live, this.alarm);
    root.classList.toggle('hand', G.input?.device === 'touch'); this._look(); this._size(); this._listen();
    const bootWanted = !G.harness || G.params?.get?.('boot') === '1'; if (bootWanted) this._bootScreen();
  }
  async init() {
    try { await W?.attach?.(this.G); } catch (e) { console.warn('[ui]', e); } W?.onLang?.(() => this._language()); this._language();
    try { const C = await import('./i18n/codex.js'); this.codex = C; const S = this.G.save, known = S?.read?.().codex || []; this.codexNew = new Set(); C.watchCodex?.(this.G, (id) => { this.codexNew.add(id); const d = S?.read?.(); if (d && !d.codex?.includes(id)) { const codex = [...(d.codex || []), id]; if (d.started) S.write?.({ codex }, 'codex'); else d.codex = codex; } /* the title's own scenery must not make a save: 'Continue' would appear before the first journey */ if (this.state === 'playing') { (this._cx ||= []).push(id); if (this._cx.length === 1) this.later(6, () => { const ids = this._cx.splice(0); if (this.hud.still) return; /* the last walk is for the rain */ this.toast('toast.codex', { vars: { name: ids.slice(0, 3).map((x) => this.t(`codex.${x}.title`)).join(', ') + (ids.length > 3 ? ` +${ids.length - 3}` : '') }, icon: 'diya', quiet: true }); }); } }, known); } catch (e) { console.warn('[ui] codex', e.message); }
    try { await Promise.race([document.fonts?.ready, new Promise((r) => setTimeout(r, 1500))]); } catch { /* system fonts then */ }
  }
  start() {
    import('./i18n/cues.js').then((m) => m.wireCues?.(this.G)).catch(() => {});
    const G = this.G, gpu = G.settings?.gpu, noState = !G.state; this.started = true;
    if (gpu && (gpu.webgl2 === false || gpu.floatTargets === false)) { // without 32-bit float targets every pass fails: say so instead of a black picture
      this._endBoot(true); this.dead = true; this.fail('err.webgl'); return; }
    if (noState) { if (!this.boot) { if (this.state === 'boot') this._state('playing', 'boot'); } else this.wantTitle = true; } else if (this.state === 'boot' && G.state.current && G.state.current !== 'boot') this._state(G.state.current, 'boot');
    if (gpu?.software && !G.harness) this.later(4, () => this.toast('err.software', { dur: 9 }));
  }

  // ---------------------------------------------------------------------------------------------- words
  get lang() { return W?.lang || 'en'; }
  hasKey(k) { return !!W?.has?.(k) || k in (OWN[this.lang] || {}) || k in OWN.en; }
  _own(k, vars) { const s = OWN[this.lang]?.[k] ?? OWN.en[k]; return typeof s === 'string' ? s.replace(/\{(\w+)\}/g, (_, n) => vars?.[n] ?? `{${n}}`) : undefined; }
  t(k, vars) { if (!k) return ''; if (W?.has?.(k)) return W.t(k, vars); const o = this._own(k, vars); if (o !== undefined) return o; if (!this.missing.has(k)) { this.missing.add(k); console.debug(`[ui] no text for "${k}"`); } return vars?.name && /\.name$/.test(k) ? String(vars.name) : tidy(k); }
  rich(k, vars, cls = '') { const el = h('span', { class: 'rich ' + cls }); el._rich = { k, vars }; this._fill(el); return el; }
  _fill(el) {
    const { k, vars } = el._rich, p = W?.has?.(k) ? W.parts(k, vars) : [this.t(k, vars)]; el.replaceChildren(...p.map((x) => (typeof x === 'string' ? x : this.glyph(x.action))));
  }
  /** A text with buttons in it, for the ear: 'Hold {aim} to take aim' -> 'Hold Right mouse button to take aim'. */
  words(k, vars) { return (W?.has?.(k) ? W.parts(k, vars) : [this.t(k, vars)]).map((x) => (typeof x === 'string' ? x : this.spoken(x.action))).join('').trim(); }
  /** What a screen reader calls a key or a pad button. */
  keyName(code) {
    const I = this.G.input, g = (k) => this.t('glyph.' + k); if (code === undefined || code === null) return this.t('bind.none');
    if (typeof code === 'number') { if (code >= 12 && code < 16) return g('dpad.' + ['up', 'down', 'left', 'right'][code - 12]); if (code === 10 || code === 11) return g(code === 10 ? 'press.left' : 'press.right'); if (code < 4 && I?.padType === 'ps') return g('shape.' + ['cross', 'circle', 'square', 'triangle'][code]); return I?.label?.(code) ?? String(code); }
    const m = /^Mouse([012])$/.exec(code), a = /^Arrow(\w+)$/.exec(code); return m ? g('mouse.' + ['left', 'middle', 'right'][m[1]]) : a ? g('key.' + a[1].toLowerCase()) : I?.label?.(code) ?? code;
  }
  /** The button of an action on the device in hand, in words. Empty where the text says it all (a finger on the glass). */
  spoken(a) {
    const I = this.G.input, dev = I?.device || 'kbm'; if (dev === 'touch') return a === 'look' || a === 'sprint' ? '' : a === 'move' ? this.t('glyph.stick.touch') : this.t('glyph.touch', { name: this.t('action.' + a) });
    if (dev === 'pad') { if (a === 'move' || a === 'look') return this.t(a === 'move' ? 'glyph.stick.left' : 'glyph.stick.right'); return this.keyName(I.bindings?.(a === 'throw' ? 'light' : a)?.pad?.[0]); }
    if (a === 'look') return this.t('glyph.mouse'); if (GAME[a]) return GAME[a].map((k) => this.keyName(I?.bindings?.(k)?.keys?.[0])).join(' '); return this.keyName(I?.bindings?.(a === 'throw' ? 'light' : a)?.keys?.[0]);
  }
  /** One button as it looks on the device in the player's hands. */
  glyph(a) {
    const I = this.G.input, dev = I?.device || 'kbm', el = h('span', { class: 'gl', 'data-a': a }), name = this.spoken(a) || this.t('action.' + a), add = (x, c) => { el.append(x); if (c) el.classList.add(c); return el; }; el.setAttribute('role', 'img'); el.setAttribute('aria-label', name);
    const draw = (kind, which, c) => { const s = h('span', { class: 'gd ' + (c || '') }); s.innerHTML = glyphSvg(kind, which); return s; }, cap = (s, c = '') => h('span', { class: 'cap ' + (String(s).length > 1 ? 'wide ' : '') + c }, s);
    if (dev === 'touch') { if (a === 'move' || a === 'look' || a === 'sprint') return add(draw(a === 'move' ? 'stick' : a === 'look' ? 'drag' : 'run'), ''); const s = h('span', { class: 'cap tch' }); s.innerHTML = svg(a === 'astra' ? this.hud.sel || 'agni' : TOUCH_ICON[a] || 'hand'); return add(s); }
    if (dev === 'pad') {
      if (a === 'move' || a === 'look') { add(draw('stick')); el.append(h('i', {}, a === 'move' ? 'L' : 'R')); return el; } const b = a === 'throw' ? I.bindings('light')?.pad?.[0] : I.bindings?.(a)?.pad?.[0]; if (b === undefined) return add(cap('–')); const l = I.label(b);
      if (b >= 12) return add(draw('dpad', b)); if (b === 10 || b === 11) { add(draw('stick', 'press')); el.append(h('i', {}, b === 10 ? 'L' : 'R')); return el; } if (b < 4 && I.padType === 'ps') return add(draw('shape', l)); return add(cap(l, b < 4 ? 'rnd' : ''));
    }
    if (a === 'look') return add(draw('mouse', 'move')); if (GAME[a]) { for (const k of GAME[a]) el.append(cap(I?.bindings ? I.label(I.bindings(k)?.keys?.[0]) : 'WASD'[GAME[a].indexOf(k)])); return el; }
    const c = a === 'throw' ? I?.bindings?.('light')?.keys?.[0] || 'Mouse0' : I?.bindings?.(a)?.keys?.[0]; if (/^Mouse/.test(c || '')) return add(draw('mouse', +c.slice(5))); return add(cap(I?.label ? I.label(c) : a));
  }
  _reglyph() { for (const el of this.root.querySelectorAll('.rich')) if (el._rich) this._fill(el); for (const el of this.root.querySelectorAll('.gl')) if (!el.closest('.rich')) el.replaceWith(this.glyph(el.dataset.a)); }
  _language() {
    const l = this.lang; this.root.lang = l; this.root.dataset.lang = l; document.title = l === 'hi' ? 'वज्र: सप्तसिन्धु का गीत' : 'Vajra: Song of the Seven Rivers'; if (this.boot) this._bootWords(); this.hud.words(); this.touch.words();
    const open = this.stack.splice(0); for (const s of open) { const y = s.el.querySelector('.scroll')?.scrollTop, f = s.el.contains(document.activeElement) ? document.activeElement.dataset.id : null; s.el.remove(); this.screen(s.id, s.args, { instant: true, at: f, y }); }
  }
  time(sec) { return W?.time ? W.time(sec) : `${Math.round(sec / 60)} min`; }
  say(text, loud) { const r = loud ? this.alarm : this.live; if (!text) return; r.textContent = ''; setTimeout(() => { r.textContent = text; }, 30); }
  sound(id) { this.G.events.emit('ui:sound', { id }); }
  /** Runs after sec seconds of real time (not setTimeout: it waits while the tab is hidden and steps with the harness). */
  later(sec, fn) { const T = { t: sec, fn }; this.timers.push(T); return () => { T.fn = null; }; }

  // ---------------------------------------------------------------------------------------------- size and looks
  _size() {
    const w = innerWidth || 1280, hh = innerHeight || 720, form = w / hh < 0.86 ? 'tall' : hh < 500 ? 'short' : 'wide', s = form === 'tall' ? clamp(w / 430, 0.84, 1.55) : form === 'short' ? clamp(hh / 470, 0.72, 1) : clamp(Math.pow(Math.min(w / 1280, hh / 720), 0.95), 0.86, 3.4);
    this.unit = s; this.form = form; this.vw = w; this.vh = hh; const r = this.root; r.dataset.form = form; document.documentElement.style.fontSize = (s * 10).toFixed(2) + 'px'; r.style.setProperty('--u', s.toFixed(3) + 'px'); r.classList.toggle('bighud', (this._s('accessibility.hudScale', 1) || 1) > 1.3); r.style.setProperty('--h', (s * (this._s('accessibility.hudScale', 1) || 1)).toFixed(3) + 'px'); this.hud?.size?.(); this.touch?.size?.(); this._phone = Math.min(w, hh) < 520;
  }
  _s(k, d) { const v = this.G.settings?.get?.(k); return v === undefined ? d : v; }
  _look() {
    const r = this.root, s = (k, d) => this._s('accessibility.' + k, d); r.dataset.contrast = s('highContrast', false) ? '1' : '0'; r.dataset.still = s('reducedMotion', false) ? '1' : '0'; r.style.setProperty('--sub', s('subtitleSize', 1)); r.style.setProperty('--subbg', s('subtitleBackground', 0.45)); r.style.setProperty('--h', (this.unit * s('hudScale', 1)).toFixed(3) + 'px'); eyes(r, s('colorVision', 'none'), s('colorVisionStrength', 1), !!s('highContrast', false)); this.hud?.look?.();
  }

  // ---------------------------------------------------------------------------------------------- events
  _listen() {
    const on = (n, f) => this.offs.push(this.G.events.on(n, f)), win = (t, n, f, o) => { t.addEventListener(n, f, o); this.offs.push(() => t.removeEventListener(n, f, o)); };
    win(window, 'resize', () => this._size()); win(window, 'vajra:boot', (e) => this._bootStep(e.detail)); win(window, 'keydown', (e) => this._key(e), { capture: true }); win(window, 'mousedown', (e) => { if (this.cur && !e.target.closest?.('.f, button, input, textarea')) e.preventDefault(); }, { capture: true }); /* a click on nothing keeps the place */ win(window, 'pointerdown', (e) => { if (!this._gesture('pointer') && e.pointerType === 'touch') this.hud._finger(true); }, { capture: true }); win(window, 'pointerup', () => this.hud._finger(false), { capture: true }); win(window, 'pointercancel', () => this.hud._finger(false), { capture: true }); win(document, 'fullscreenchange', () => this.G.events.emit('ui:fullscreen', { on: !!document.fullscreenElement }));
    on('assets:progress', (p) => { this.bytes = p; this._bootDraw(); }); on('game:state', ({ state, prev }) => this._state(state, prev)); on('game:loading', (e) => this._loading(e)); on('settings:changed', ({ key }) => { if (key.startsWith('accessibility.')) this._look(); });
    on('input:device', (e) => { this.root.classList.toggle('hand', e.device === 'touch'); this._reglyph(); }); on('input:bindings', () => this._reglyph()); on('input:pad', (e) => { if (this.booted) this.toast(e.connected ? 'toast.pad.on' : 'toast.pad.off', { quiet: true }); });
    on('save:loaded', () => this.stack.find((s) => s.id === 'title')?.refresh?.()); on('gl:lost', () => this._lost(true)); on('gl:restored', () => this._lost(false)); on('assist:offer', (e) => { this.offer = e; }); on('save:recovered', () => this.toast('toast.save.recovered', { dur: 7 })); on('save:written', (e) => { if (e.persistent === false && !this.noSave && (!this.G.harness || this.G.params?.get('persist') === '1')) { this.noSave = true; this.toast('err.storage', { dur: 9 }); } });
  }
  _state(state, prev) {
    const was = this.state; this.state = state; this.root.dataset.state = state; const G = this.G; if (this.dead) return; /* the game goes on to its menu underneath: the message stays */ if (state !== 'paused') this.modalPause = null; if (state !== 'photo') this.shell?.close();
    if (this.boot && state !== 'menu' && state !== 'boot' && !this.bootHold) this._endBoot(true);
    if (state === 'menu') { if (this.boot) this.wantTitle = true; else { this.close(true); this.screen('title'); } }
    else if (state === 'paused') { if (this._gone) this.say(this.t('a11y.paused')); else if (!this.modalPause) { this.sound('pause'); this.close(true); this.screen('pause', { why: G.state?.pausedBy }); this.say(this.t('a11y.paused')); } }
    else if (state === 'photo') { this.close(true); this.say(this.t('a11y.photo')); this.later(0.05, () => { if (this.state === 'photo' && !this.shell && !G.photo) this.photoShell(); }); }
    else if (state === 'credits') { this.close(true); this.screen('credits', { end: true }); }
    else { if (was === 'paused') this.sound('resume'); this.close(true); }
    if (state === 'dead') this.say(this.t('a11y.died'), true); this.hud.state(state, prev); this.touch.state(state);
    if (state === 'playing' && prev === 'dead' && this.offer) { const o = this.offer; this.offer = null; if (o.deaths % 3 === 0) this.later(0.9, () => { if (this.state === 'playing') { this.modalPause = 'assist'; const ok = G.state?.pause?.('assist'); this.screen('assist', { deaths: o.deaths, paused: !!ok }); } }); }
  }
  _loading({ on, chapter, why }) {
    clearTimeout(this._waitT); const el = this.waitEl; if (!on) { el.classList.remove('on'); Promise.resolve().then(() => { if (this.state === 'menu' && !this.boot && !this.stack.length && !this.G.state?.entering) this.screen('title'); }); return; } /* not while a game is being entered: the title would come back over its first scene */ if (why === 'new' || why === 'continue' || why === 'chapter') this.close(true); if (this.boot || why === 'title') return;
    this._waitT = setTimeout(() => { const ch = chapter || this.G.chapter || 1, key = why === 'checkpoint' ? 'load.restart' : why === 'stream' ? 'load.stream' : `load.ch${ch}`, tips = ['recall', 'perfect', 'parry', 'wet', 'tejas', 'diya', 'behind', 'skip', 'codex']; this.tip = ((this.tip ?? Math.floor(Math.random() * tips.length)) + 1) % tips.length; put(el, h('div', { class: 'wait-l', html: svg('diya') }), h('div', {}, h('p', { class: 'wait-k' }, this.t(key)), why === 'stream' || why === 'checkpoint' ? null : this.rich('tip.' + tips[this.tip], null, 'wait-t'))); el.classList.add('on'); }, why === 'checkpoint' ? 2200 : 650);
  }
  _lost(on) {
    if (on) { this._gone = true; this.screen('lost'); this.say(this.t('err.lost'), true); clearTimeout(this._lostT); this._lostT = setTimeout(() => { if (this._gone) { this.close(true); this.fail('err.lost.failed'); } }, 12000); } else { this._gone = false; clearTimeout(this._lostT); this.close(true); if (this.state !== 'paused') this.toast('err.lost.restored'); else this.say(this.t('err.lost.restored')); if (this.state === 'paused') this.screen('pause', { why: 'gl' }); else if (this.state === 'menu') this.screen('title'); }
  }
  /** The graphics cannot start, or are gone for good. */
  fail(key, detail) { this.close(true); this.screen('fail', { key, detail }); this.say(this.t(key), true); }

  // ---------------------------------------------------------------------------------------------- loading screen
  _bootScreen() {
    this.motif = new Motif(); this.bootK = 0; this.boot = h('section', { class: 'boot', 'aria-busy': 'true', 'data-ui': '' }, h('div', { class: 'boot-in' }, this.motif.el, (this.bootText = h('div', { class: 'boot-t' })))); this.root.append(this.boot); this._bootWords();
    const t0 = performance.now(); let shown = 0; const loop = (now) => { if (!this.boot) return; shown += (this.bootK - shown) * 0.09; if (this.bootK - shown < 0.002) shown = this.bootK; this.motif.set(shown); this.boot.classList.toggle('seen', now - t0 > 60); this._bootReady(shown); if (this.booting !== 'done') requestAnimationFrame(loop); }; requestAnimationFrame(loop);
  }
  _bootWords() {
    const t = (k, v) => this.t(k, v), hi = this.lang === 'hi'; put(this.bootText, h('p', { class: 'verse', lang: 'sa' }, t('verse.release')), hi ? null : h('p', { class: 'verse-tr' }, t('verse.release.tr')), h('p', { class: 'verse-src' }, t('verse.release.src')), (this.bootLine = h('div', { class: 'boot-line', role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-label': t('boot.loading') }, h('span', { class: 'bl-w' }), h('span', { class: 'bl-n' }))), (this.bootKey = h('p', { class: 'boot-key' }))); this._bootDraw(); if (this.booting === 'key') this._askKey();
  }
  _bootStep(d) { if (!d) return; this.bootSys = d.k ?? 0; this.bootMsg = d.msg; if (d.msg === 'ready') this.bootDone = true; this._bootDraw(); }
  _bootDraw() {
    if (!this.boot) return; const b = this.bytes, has = b && b.total > 0, kb = has ? b.loaded / b.total : this.bootDone ? 1 : 0, k = this.bootDone && (!has || b.done) ? 1 : has ? 0.04 + 0.86 * kb + 0.08 * (this.bootSys || 0) : 0.9 * (this.bootSys || 0); this.bootK = Math.max(this.bootK, Math.min(k, this.bootDone ? 1 : 0.985));
    const mb = (v) => (v / 1048576).toFixed(v > 1e7 ? 0 : 1), n = Math.round(this.bootK * 100), w = this.bootLine?.querySelector('.bl-w'); if (!w) return; w.textContent = n >= 100 || (has && b.done) ? this.t('boot.shaders') : has && this.bootK > 0.9 ? this.t('boot.almost') : this.t('boot.loading'); this.bootLine.querySelector('.bl-n').textContent = has && !b.done ? this.t('boot.bytes', { a: mb(b.loaded), b: mb(b.total) }) : this.t('boot.percent', { n }); this.bootLine.setAttribute('aria-valuenow', n);
  }
  _bootReady(shown) { if (this.booting || !this.started || !this.bootDone || shown < 0.999) return; if (this.G.state?.loading) return; this.booting = 'key'; this._askKey(); }
  _askKey() { const d = this.G.input?.device, touch = d === 'touch' || (matchMedia?.('(pointer: coarse)').matches && d !== 'pad'); this.boot.classList.add('ready'); this.boot.setAttribute('aria-busy', 'false'); this.bootKey.textContent = this.t(d === 'pad' ? 'boot.start.pad' : touch ? 'boot.start.touch' : 'boot.start'); this.say(this.bootKey.textContent); }
  _gesture() { if (this.booting === 'key') { this._endBoot(); return true; } return false; }
  _endBoot(quiet) {
    if (!this.boot || this.booting === 'done') return; this.booting = 'done'; this.booted = true; const b = this.boot; this.boot = null; b.classList.add('gone'); setTimeout(() => b.remove(), 1400); if (quiet) return; this.G.events.emit('ui:gesture', {}); try { this.G.audio?.unlock?.(); } catch { /* sound comes later */ } this.sound('start');
    let seen = true; try { seen = !!localStorage.getItem('vajra.ui.flash'); } catch { seen = this._s('accessibility.flashLimit', false); } const go = () => { if (this.wantTitle || this.state === 'menu') { this.wantTitle = false; this.screen('title'); } }; if (!seen) this.screen('flash', { then: go }); else go();
    const p = this._phone; if (p && this.form === 'tall') this.later(1.2, () => this.toast('touch.rotate', { icon: 'phone', dur: 6, quiet: true }));
  }

  // ---------------------------------------------------------------------------------------------- screens
  /** The page that has the keys: the one on top, or the photo frame. */
  get cur() { return this.stack[this.stack.length - 1] || (this.shell && !this.shell.hidden ? this.shell : null); }
  get top() { return this.stack[this.stack.length - 1]?.id || null; } get blocked() { return this.stack.length > 0 || !!this.boot; }
  screen(id, args = {}, o = {}) {
    const make = SCREENS[id]; if (!make) { console.warn(`[ui] no screen "${id}"`); return false; } let s; try { s = make(this, args) || {}; } catch (e) { console.error(`[ui] screen ${id}`, e); return false; }
    const el = s.el; s.id = id; s.args = args; el.classList.add('scr', 'scr-' + id); el.dataset.ui = ''; if (!el.hasAttribute('role')) { el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); } if (!el.hasAttribute('aria-label') && !el.hasAttribute('aria-labelledby')) { const hd = el.querySelector('h1,h2'); if (hd) el.setAttribute('aria-label', hd.textContent); }
    const under = this.stack[this.stack.length - 1]; if (under) { under.focus = document.activeElement?.dataset?.id; under.el.classList.add('under'); under.el.inert = true; } this.stack.push(s); this.layer.append(el); this.root.dataset.top = id; if (o.instant) el.classList.add('on', 'now'); else requestAnimationFrame(() => el.classList.add('on')); s.show?.(); if (o.y) { const q = el.querySelector('.scroll'); if (q) q.scrollTop = o.y; }
    this._focusIn(s, o.at); this.G.events.emit('ui:screen', { id, open: true }); if (!o.instant && !['title', 'pause', 'credits'].includes(id)) this.sound('open'); return true;
  }
  _focusIn(s, at) { const q = (at && s.el.querySelector(`[data-id="${CSS.escape(at)}"]`)) || s.el.querySelector('[data-first]') || s.el.querySelector('.f:not([disabled])'); if (q) { q.focus({ preventScroll: !at }); } else { s.el.tabIndex = -1; s.el.focus({ preventScroll: true }); } }
  _drop(s) { s.hide?.(); s.el.classList.remove('on'); s.el.classList.add('off'); s.el.inert = true; setTimeout(() => s.el.remove(), 420); this.G.events.emit('ui:screen', { id: s.id, open: false }); }
  /** One step back. A screen may say no by returning false from back(). */
  back() { const s = this.stack[this.stack.length - 1]; if (!s) return false; if (s.back) { const r = s.back(); if (r !== undefined) { if (r === false) return false; if (r === true) return true; } } if (s.root) return false; this.sound('back'); this.close(); return true; }
  close(all) {
    if (!this.stack.length) return; if (all) { for (const s of this.stack.splice(0)) this._drop(s); } else this._drop(this.stack.pop()); const s = this.stack[this.stack.length - 1]; this.root.dataset.top = s?.id || '';
    if (s) { s.el.classList.remove('under'); s.el.inert = false; s.resume?.(); this._focusIn(s, s.focus); } else document.activeElement?.blur?.();
  }
  confirm(key, { yes = 'common.yes', no = 'common.no', vars } = {}) { return new Promise((ok) => this.screen('confirm', { key, yes, no, vars, ok })); }
  photoShell(o) { this.shell?.close(); this.shell = photoShell(this, o); return this.shell; }

  // ---------------------------------------------------------------------------------------------- moving through them
  _key(e) {
    const I = this.G.input; if (I?._cap) return; if (this.booting === 'key') { if (/^(Shift|Control|Alt|Meta)/.test(e.key) || e.key === 'F5' || e.key === 'F12') return; I?._device?.('kbm'); this._gesture(); e.stopImmediatePropagation(); e.preventDefault(); return; }
    if (e.ctrlKey || e.metaKey || e.altKey) return; if (!this.stack.length) { this._shellKey(e); return; } const T = e.target, typing = /^(INPUT|TEXTAREA)$/.test(T?.tagName || ''), s = this.stack[this.stack.length - 1], take = () => { e.preventDefault(); e.stopImmediatePropagation(); I?._device?.('kbm'); };
    if (typing && e.code !== 'Escape' && e.code !== 'Tab') { e.stopImmediatePropagation(); return; } if (/^F\d+$/.test(e.key)) return;
    if (s.key?.(e)) { take(); return; }
    if (e.code === 'Tab') { e.stopImmediatePropagation(); I?._device?.('kbm'); this._tab(e, s); return; }
    if (e.code === 'Escape' || e.code === 'Backspace') { take(); if (!e.repeat) this.back(); return; }
    const d = DIRS[e.code]; if (d) { take(); this.nav(d); return; }
    if (e.code === 'KeyQ' || e.code === 'PageUp') { take(); this.page(-1, e.code); return; } if (e.code === 'KeyE' || e.code === 'PageDown') { take(); this.page(1, e.code); return; }
    if (e.code === 'Enter' || e.code === 'NumpadEnter' || e.code === 'Space') { take(); if (!e.repeat) this.ok(); return; }
    e.stopImmediatePropagation();
  }
  /** Photo mode: the camera keeps its keys, the frame takes the arrows, Enter, Tab and Esc. */
  _shellKey(e) { const P = this.shell; if (!P || e.target?.tagName === 'INPUT') return; const go = (f) => { e.preventDefault(); e.stopImmediatePropagation(); this.G.input?._device?.('kbm'); f(); }; if (e.code === 'Escape') go(() => { if (!e.repeat) { if (P.hidden) P.hide(false); else P.exit(); } }); else if (!P.hidden && e.code.startsWith('Arrow')) go(() => this.nav(DIRS[e.code])); else if (!P.hidden && e.code === 'Enter') go(() => this.ok()); else if (!P.hidden && e.code === 'Tab') go(() => P.page(e.shiftKey ? -1 : 1)); }
  _tab(e, s) { const all = this._items(s); if (!all.length) return; e.preventDefault(); const i = all.indexOf(document.activeElement), n = all[(i + (e.shiftKey ? -1 : 1) + all.length) % all.length]; this.focus(n); }
  _items(s = this.cur) { return s ? [...s.el.querySelectorAll('.f')].filter((x) => !x.disabled && x.getAttribute('aria-disabled') !== 'skip' && x.offsetParent !== null) : []; }
  ok() { const a = document.activeElement, s = this.cur; if (s?.ok?.(a)) return; if (a && a !== document.body && s?.el.contains(a) && a.classList.contains('f')) { if (a._ok) a._ok(); else a.click(); } else if (s) this._focusIn(s); }
  page(d, code) { const s = this.cur; if (s?.page) { s.page(d, code); return true; } return false; }
  focus(el, quiet) { if (!el) return; if (el === document.activeElement) return; el.focus({ preventScroll: true }); this._reveal(el); if (!quiet) this.sound('hover'); }
  _reveal(el) { const q = el.closest('.scroll'); if (!q) return; const a = el.getBoundingClientRect(), b = q.getBoundingClientRect(), m = 64 * this.unit, still = this.root.dataset.still === '1'; if (q.scrollWidth > q.clientWidth + 4 && (a.left < b.left + 8 || a.right > b.right - 8)) q.scrollBy({ left: a.left < b.left + 8 ? a.left - b.left - 30 : a.right - b.right + 30, behavior: 'auto' }); if (a.top < b.top + m) q.scrollBy({ top: a.top - b.top - m, behavior: still ? 'auto' : 'smooth' }); else if (a.bottom > b.bottom - m) q.scrollBy({ top: a.bottom - b.bottom + m, behavior: still ? 'auto' : 'smooth' }); }
  /** Move the focus to whatever lies in that direction. Controls may use left and right themselves. */
  nav(dir) {
    const s = this.cur; if (!s) return; if (s.nav?.(dir)) return; const a = document.activeElement, all = this._items(s); if (!all.length) return; if (!all.includes(a)) { this.focus(all[0]); return; } if (a._nav?.(dir)) return;
    const r = a.getBoundingClientRect(), cx = (r.left + r.right) / 2, cy = (r.top + r.bottom) / 2, hz = dir === 'left' || dir === 'right', sg = dir === 'right' || dir === 'down' ? 1 : -1; let best = null, bs = 1e9;
    for (const x of all) { if (x === a) continue; const q = x.getBoundingClientRect(), qx = (q.left + q.right) / 2, qy = (q.top + q.bottom) / 2, along = (hz ? (sg > 0 ? q.left - r.right : r.left - q.right) : sg > 0 ? q.top - r.bottom : r.top - q.bottom), c = hz ? qx - cx : qy - cy; if (along < -Math.min(hz ? r.width : r.height, hz ? q.width : q.height) * 0.5 || c * sg <= 2) continue; const off = hz ? Math.max(0, Math.max(q.top - r.bottom, r.top - q.bottom)) + Math.abs(qy - cy) * 0.1 : Math.max(0, Math.max(q.left - r.right, r.left - q.right)) + Math.abs(q.left - r.left) * 0.12; const sc = Math.max(0, along) + off * (hz ? 4 : 2.2); if (sc < bs) { bs = sc; best = x; } }
    if (!best && !hz && !s.el.querySelector('.scroll')?.contains(a)) { const col = all.filter((x) => { const q = x.getBoundingClientRect(); return q.right > r.left && q.left < r.right; }); best = sg > 0 ? col[0] : col[col.length - 1]; if (best === a) best = null; }
    if (best) this.focus(best); else if (!hz) { const q = a.closest('.scroll'); q?.scrollBy({ top: sg * 90 * this.unit, behavior: 'smooth' }); }
  }
  /** Gamepad and scripted input. */
  _pad(real) {
    const I = this.G.input; if (!I?.pressed) return;
    if (this.booting === 'key') { let any = false; try { for (const p of navigator.getGamepads?.() || []) if (p?.buttons.some((b) => b.pressed)) any = true; } catch { /* not allowed */ } if (any || (I.scripting && (I.pressed('ui_ok') || I.pressed('skip')))) { this.padWas = true; this._gesture(); } return; }
    if (!this.stack.length) { const P = this.shell; if (!P || I.device !== 'pad') return; if (P.hidden) { if (I.pressed('ui_ok') || I.pressed('ui_back')) P.hide(false); return; } if (I.pressed('ui_back')) { P.exit(); return; } } if (I.pressed('pause') && this.state === 'paused' && this.stack[0]?.id === 'pause') { this.G.state?.resume?.(); return; }
    if (I.pressed('ui_back') && this.stack.length) this.back(); else if (I.pressed('ui_ok')) this.ok(); if (I.pressed('ui_prev')) this.page(-1); if (I.pressed('ui_next')) this.page(1);
    let d = null; for (const x of ['up', 'down', 'left', 'right']) { if (I.pressed('ui_' + x)) { this.nav(x); this.rep.dir = x; this.rep.t = 0.38; } if (I.down('ui_' + x)) d = x; } if (!d || d !== this.rep.dir) { if (!d) this.rep.dir = null; } else if ((this.rep.t -= real) <= 0) { this.rep.t = 0.085; this.nav(d); }
  }

  // ---------------------------------------------------------------------------------------------- every frame
  update() {
    const real = Math.min(0.1, this.G.realDt ?? 1 / 60); for (let i = this.timers.length - 1; i >= 0; i--) { const T = this.timers[i]; if (!T) continue; T.t -= real; if (T.t <= 0) { this.timers.splice(i, 1); try { T.fn?.(); } catch (e) { console.error('[ui]', e); } } }
    this._pad(real); this.stack[this.stack.length - 1]?.update?.(real); this.hud.update(real); this.touch.update(real);
    if (this.state === 'playing' && this.G.input?.pressed?.('journal') && !this.stack.length) { this.modalPause = 'codex'; if (this.G.state?.pause?.('codex') || !this.G.state) this.screen('codex', { alone: true }); }
    if (!this.G.state && this.state === 'playing' && !this.stack.length && this.G.input?.pressed?.('pause')) this._state('paused', 'playing');
    if (this.state === 'playing' && this.G.input?.pressed?.('hud')) { const on = !this._s('accessibility.hudHide', false); this.G.settings?.set?.('accessibility.hudHide', on); if (on) this.toast('toast.hud.off', { rich: true, force: true }); }
  }

  // ---------------------------------------------------------------------------------------------- what other systems may call
  toast(key, o) { return this.hud.toast(key, o); } subtitle(o) { return o ? this.hud.subtitle(o) : this.hud.subtitleEnd(); } caption(o) { return this.hud.caption(o); } prompt(o) { return this.hud.prompt(o); } objective(key, o) { return this.hud.objective(key, o); }
  tutorial(key, o) { return this.hud.tutorial(key, o); } tutorialDone(key) { return this.hud.tutorialDone(key); } bossBar(o) { return this.hud.bossBar(o); } chapterCard(n, o) { return this.hud.chapterCard(n, o); }
  onChapter(id, prev) { this.hud.chapterIs?.(id, prev); }
  debugState() { return { state: this.state, top: this.top, stack: this.stack.map((s) => s.id), focus: document.activeElement?.dataset?.id || null, form: this.form, unit: +this.unit.toFixed(2), lang: this.lang, missing: [...this.missing].slice(0, 30), hud: this.hud.debugState() }; }
  dispose() { for (const f of this.offs) f?.(); this.root.replaceChildren(); }
}
