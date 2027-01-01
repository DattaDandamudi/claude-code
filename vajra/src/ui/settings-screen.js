// Settings, built from G.settings.schema: pages, sections, sliders, switches, choices, button remapping with conflicts, live preview, reset, saves. Also exports `controls`, used by photo mode.
//   control({label, help, value, ..., onInput(v), id}) -> element with .set(v) .get()      slider {min, max, step, format}   toggle {}   select {options, names(v)}   button {text, onClick}
// A control is one focusable line: left and right change it, Enter toggles, steps or presses it, the pointer may drag it.
import { h, put, svg } from './icons.js';
import { item, hover, keysRow } from './menu.js';
import { pair } from './eyes.js';

let REMAP = []; try { REMAP = (await import('../core/input.js')).REMAPPABLE || []; } catch { /* no remapping then */ }
const GROUPS = ['general', 'graphics', 'audio', 'controls', 'gameplay', 'accessibility'], clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
let UI = null; const snd = (id) => UI?.sound(id);

function line(o, body, attrs) { const e = h('div', { class: 'rw f ' + (o.cls || ''), tabindex: 0, 'data-id': o.id, 'aria-label': o.label, ...attrs }, h('span', { class: 'rw-l' }, h('span', { class: 'hole' }), h('span', {}, o.label)), h('span', { class: 'rw-c' }, body)); e._help = o.help || ''; if (UI) hover(UI, e); return e; }
export const controls = {
  slider(o) {
    const { min = 0, max = 1, step = 0.01 } = o, fmt = o.format || ((v) => String(v)), fill = h('i', { class: 'sl-f' }), knob = h('i', { class: 'sl-k' }), tr = h('span', { class: 'sl' }, fill, knob), val = h('b', { class: 'val' }); let v = o.value ?? min; const e = line(o, [tr, val], { role: 'slider', 'aria-valuemin': min, 'aria-valuemax': max });
    const show = () => { const k = clamp((v - min) / (max - min || 1), 0, 1); e.style.setProperty('--k', k.toFixed(4)); val.textContent = fmt(v); e.setAttribute('aria-valuenow', v); e.setAttribute('aria-valuetext', val.textContent); }, put = (n, quiet) => { n = clamp(+(Math.round((n - min) / step) * step + min).toFixed(4), min, max); if (n === v) return; v = n; show(); if (!quiet) snd('tick'); o.onInput?.(v); };
    e.set = (n) => { v = n; show(); }; e.get = () => v; let run = 0, last = 0; e._nav = (d) => { if (d !== 'left' && d !== 'right') return false; const now = performance.now(); run = now - last < 160 ? run + 1 : 0; last = now; const big = Math.max(step, step * Math.round((max - min) / step / 40)); put(v + (d === 'right' ? 1 : -1) * (run > 12 ? big * 3 : big)); return true; }; e._ok = () => { if (o.def !== undefined) put(o.def); };
    const drag = (ev) => { const r = tr.getBoundingClientRect(); put(min + clamp((ev.clientX - r.left) / r.width, 0, 1) * (max - min), true); }; tr.addEventListener('pointerdown', (ev) => { ev.preventDefault(); e.focus({ preventScroll: true }); tr.setPointerCapture(ev.pointerId); drag(ev); tr.onpointermove = drag; }); const end = () => { if (tr.onpointermove) snd('tick'); tr.onpointermove = null; }; tr.addEventListener('pointerup', end); tr.addEventListener('pointercancel', end); tr.addEventListener('dblclick', () => e._ok()); show(); return e;
  },
  toggle(o) {
    let v = !!o.value; const on = o.on || UI?.t('common.on') || 'On', off = o.off || UI?.t('common.off') || 'Off', w = h('b', { class: 'val' }), e = line(o, [h('i', { class: 'tg' }), w], { role: 'switch' }), show = () => { e.classList.toggle('yes', v); w.textContent = v ? on : off; e.setAttribute('aria-checked', v); }, put = (n) => { if (n === v) return; v = n; show(); snd('toggle'); o.onInput?.(v); };
    e.set = (n) => { v = !!n; show(); }; e.get = () => v; e._nav = (d) => { if (d !== 'left' && d !== 'right') return false; put(d === 'right'); return true; }; e._ok = () => put(!v); e.addEventListener('click', e._ok); show(); return e;
  },
  select(o) {
    const list = o.options || []; let v = o.value; const nm = o.names || String, w = h('b', { class: 'val' }), dots = h('span', { class: 'dots' }, list.map(() => h('i'))), L = h('i', { class: 'ar l' }), R = h('i', { class: 'ar r' }), e = line(o, [L, h('span', { class: 'opt' }, w, list.length > 1 && list.length < 9 ? dots : null), R], { role: 'spinbutton' });
    const show = () => { const i = list.indexOf(v); w.textContent = nm(v); [...dots.children].forEach((d, k) => d.classList.toggle('on', k === i)); L.classList.toggle('end', i <= 0); R.classList.toggle('end', i >= list.length - 1); e.setAttribute('aria-valuetext', w.textContent); e.setAttribute('aria-valuenow', i); }, go = (k, wrap) => { let i = list.indexOf(v) + k; if (wrap) i = (i + list.length) % list.length; else if (i < 0 || i >= list.length) return; v = list[i]; show(); snd('tick'); o.onInput?.(v); };
    e.set = (n) => { v = n; show(); }; e.get = () => v; e._nav = (d) => { if (d !== 'left' && d !== 'right') return false; go(d === 'right' ? 1 : -1, o.wrap); return true; }; e._ok = () => go(1, true); L.addEventListener('click', (x) => { x.stopPropagation(); e.focus({ preventScroll: true }); go(-1, true); }); R.addEventListener('click', (x) => { x.stopPropagation(); e.focus({ preventScroll: true }); go(1, true); }); w.addEventListener('click', () => go(1, true)); show(); return e;
  },
  button(o) { const e = line(o, h('b', { class: 'val go' }, o.text || ''), { role: 'button' }); e._ok = () => { snd('confirm'); o.onClick?.(e); }; e.addEventListener('click', () => e._ok()); e.set = (s) => { e.querySelector('.val').textContent = s; }; return e; },
  section(label) { return h('h3', { class: 'sec' }, label); },
  row(o, ...kids) { return line(o, kids, { role: 'group' }); },
};

const PCT = new Set(['accessibility.subtitleBackground', 'graphics.renderScale']);
function format(ui, s) { return (v) => { if (s.unit === '°') return Math.round(v) + '°'; if (s.key === 'accessibility.parryWindow') return v.toFixed(1) + 'x'; if (s.key === 'controls.sensitivity' || /Sensitivity$/.test(s.key)) return v.toFixed(2); if (s.unit && s.unit !== '%') return v + ' ' + s.unit; if (PCT.has(s.key) || s.unit === '%' || s.max <= 2) return ui.t('unit.percent', { n: Math.round(v * 100) }); return String(+v.toFixed(2)); }; }

/** A small picture of what an option does, for those the world behind cannot show. */
function sample(ui, key, get) {
  if (/^accessibility\.(subtitle|speaker|captions)/.test(key)) return h('div', { class: 'sm-sub' }, h('div', { class: 'sub on' }, h('p', { class: 'sub-p' }, get('accessibility.speakerNames') ? h('b', {}, ui.t('speaker.dadhichi')) : null, h('span', {}, ui.hasKey('pro.dad.01') ? ui.t('pro.dad.01') : ui.t('settings.sample.subtitle')))), get('accessibility.captions') ? h('p', { class: 'cap-p on' }, ui.t('cap.bell')) : null);
  if (key === 'accessibility.hudScale' || key === 'accessibility.hudHide') { const v = ui.hud.vit.cloneNode(true); v.classList.add('on'); return h('div', { class: 'sm-hud' + (get('accessibility.hudHide') ? ' none' : '') }, v); }
  if (key === 'graphics.brightness' || key === 'graphics.contrast') return h('div', { class: 'sm-br', style: `filter:brightness(${get('graphics.brightness')}) contrast(${get('graphics.contrast')})` }, [5, 9, 14, 22, 34, 52, 78].map((l) => h('i', { style: `background:rgb(${l * 1.12 | 0},${l},${l * 0.84 | 0})` })));
  if (/^accessibility\.colorVision/.test(key)) return h('div', { class: 'sm-cv' }, pair(get('accessibility.colorVision'), get('accessibility.colorVisionStrength')).map((c) => h('i', { style: `background:${c}` })));
  return null;
}

// ------------------------------------------------------------------------------------------------ remapping
function bindings(ui, body) {
  const t = (k, v) => ui.t(k, v), I = ui.G.input; if (!I?.bindings || !REMAP.length) return; const rows = new Map(), wide = ui.form !== 'tall'; body.append(h('div', { class: 'bd-h' }, h('span', {}), h('span', {}, t('bind.primary')), h('span', {}, t('bind.secondary')), h('span', { class: 'bd-pad', html: svg('aim') }, '')));
  const pic = (el, code, a) => { put(el); if (code === undefined || code === null) { el.append(h('span', { class: 'no' }, t('bind.none'))); el.setAttribute('aria-label', `${t('action.' + a)}: ${t('bind.none')}`); return; } el.append(h('span', { class: 'cap' + (I.label(code).length > 1 ? ' wide' : '') }, I.label(code))); el.setAttribute('aria-label', `${t('action.' + a)}: ${ui.keyName(code)}`); };
  const draw = () => { for (const [a, R] of rows) { const b = I.bindings(a); pic(R[0], b.keys[0], a); pic(R[1], b.keys[1], a); pic(R[2], b.pad[0], a); } };
  const catchKey = async (a, slot, pad) => {
    const name = t('action.' + a), ask = t(pad ? 'bind.press.pad' : 'bind.press', { name }), el = h('div', { class: 'cf' }, h('div', { class: 'rule' }, h('i')), h('p', { class: 'cf-t' }, ask), h('p', { class: 'note' }, t('bind.cancel'))), wrap = h('div', { class: 'ask', role: 'dialog', 'aria-modal': 'true', 'aria-label': ask }, el); ui.root.append(wrap); ui.say(`${ask}. ${t('bind.cancel')}`, true); requestAnimationFrame(() => wrap.classList.add('on')); const from = document.activeElement; await new Promise((r) => setTimeout(r, 40)); const code = await I.capture(); wrap.remove(); from?.focus?.({ preventScroll: true });
    if (code === null || code === undefined || (pad && typeof code !== 'number') || (!pad && typeof code === 'number')) { snd('back'); ui.say(`${name}: ${ui.keyName((pad ? I.bindings(a).pad : I.bindings(a).keys)[slot])}`); return; } const b = I.bindings(a), old = (pad ? b.pad : b.keys)[slot]; if (old === code) return; const clash = I.conflicts(a, code); if (clash.length) { if (clash.includes('pause')) { ui.toast('bind.fixed'); snd('deny'); return; } const yes = await ui.confirm('bind.conflict', { yes: 'bind.swap', no: 'common.cancel', vars: { name: clash.map((x) => t('action.' + x)).join(', ') } }); if (!yes) return; }
    I.swap(a, code, slot); snd('confirm'); draw(); ui.say(`${name}: ${ui.keyName(code)}`);
  };
  for (const a of REMAP) { const btn = (slot, pad) => { const e = h('button', { class: 'bk f', type: 'button', 'data-id': `bind.${a}.${pad ? 'p' : slot}`, onclick: () => catchKey(a, slot, pad) }); e._help = t(pad ? 'settings.controls.padMap.help' : 'settings.controls.keyMap.help'); return hover(ui, e); }, R = [btn(0), btn(1), btn(0, true)]; rows.set(a, R); body.append(h('div', { class: 'bd' }, h('span', { class: 'bd-n' }, t('action.' + a)), R)); }
  draw(); ui.offs.push(ui.G.events.on('input:bindings', () => { if (rows.get(REMAP[0])[0].isConnected) draw(); })); void wide;
  body.append(controls.button({ id: 'bind.reset', label: t('bind.reset'), text: t('common.reset'), onClick: () => { I.resetBindings(); draw(); } }));
}

// ------------------------------------------------------------------------------------------------ saves
function saves(ui, body) {
  const t = (k, v) => ui.t(k, v), S = ui.G.save; if (!S?.exportCode) return; body.append(controls.section(t('settings.section.general.saves')));
  body.append(controls.button({ id: 'save.export', label: t('settings.save.export'), text: t('common.copy'), onClick: async (e) => { const code = S.exportCode(); let ok = false; try { await navigator.clipboard.writeText(code); ok = true; } catch { /* refused: show it */ } if (ok) { e.set(t('common.copied')); ui.toast('common.copied'); } else ui.screen('paste', { code }); } }), controls.button({ id: 'save.import', label: t('settings.save.import'), text: '', onClick: () => ui.screen('paste') }), controls.button({ id: 'save.clear', label: t('settings.save.clear'), text: '', onClick: async () => { if (await ui.confirm('settings.save.clear.confirm')) { for (const s of S.slots || [{ id: S.slot }]) S.clear(s.id); ui.sound('back'); } } }));
}

/** A save as text. With a code: to be copied by hand, where the browser forbids the clipboard. Without: to be pasted and read. */
export function paste(ui, { code } = {}) {
  const t = (k, v) => ui.t(k, v), G = ui.G, S = G.save, head = t(code ? 'settings.save.export' : 'settings.save.import'), box = h('textarea', { class: 'txt f', rows: 4, spellcheck: 'false', 'data-id': 'box', 'data-first': '', 'aria-label': code ? head : t('settings.save.import.hint'), placeholder: code ? '' : t('settings.save.import.hint') }); if (code) { box.value = code; box.readOnly = true; }
  const use = async () => {
    const text = box.value, d = S.readCode(text), here = S.read?.(), title = !G.state || G.state.current === 'menu'; if (!d) { ui.toast('settings.save.import.bad', { force: true }); ui.sound('deny'); box.focus(); return; }
    if ((!title || here?.started) && !(await ui.confirm('settings.save.import.confirm'))) return;
    if (title) { S.importCode(text); ui.close(); ui.toast('toast.saved'); } else G.state.continue({ code: text }); // in the middle of a journey the world has to go to the new place too
  };
  return { el: h('div', { 'aria-label': head }, h('div', { class: 'cf wide' }, h('div', { class: 'rule' }, h('i')), h('p', { class: 'cf-t' }, head), box, h('div', { class: 'cf-b' }, code ? null : item(ui, 'imp', t('common.ok'), use), item(ui, 'cls', t('common.close'), () => ui.close())))), show() { if (code) box.select(); } };
}

// ------------------------------------------------------------------------------------------------ the page
export default function settings(ui) {
  UI = ui; const t = (k, v) => ui.t(k, v), G = ui.G, S = G.settings, groups = GROUPS.filter((g) => S?.schema?.some((s) => s.group === g)), body = h('div', { class: 'scroll st-l', role: 'tabpanel' }), help = h('p', { class: 'st-h' }), prev = h('div', { class: 'st-p' }), side = h('aside', { class: 'st-a', 'aria-live': 'polite' }, prev, help), tabs = h('div', { class: 'tabs', role: 'tablist' }), map = new Map(); let cur = null, shown = null;
  const names = (s) => (v) => { const k = `settings.opt.${s.name}.${v}`; return ui.hasKey(k) ? t(k) : String(v) + (s.unit && typeof v === 'number' ? (s.unit === 'p' ? 'p' : ' ' + s.unit) : ''); };
  const make = (s) => { const base = { id: s.key, label: t(s.label), help: ui.hasKey(s.help) ? t(s.help) : '', value: S.get(s.key), def: s.default, onInput: (v) => { S.set(s.key, v); if (s.apply === 'reload') note(); look(s.key, true); } }; if (s.type === 'bool') return controls.toggle(base); if (s.type === 'enum') return controls.select({ ...base, options: s.options, names: names(s) }); if (s.type === 'range') return controls.slider({ ...base, min: s.min, max: s.max, step: s.step, format: format(ui, s) }); return null; };
  const note = () => { if (S.needsReload && !body.querySelector('[data-id="reload"]')) body.prepend(controls.button({ id: 'reload', label: t('settings.reload'), text: t('settings.reload.now'), onClick: () => { S.flush?.(); G.save?.flush?.(); location.reload(); } })); };
  const look = (key, force) => { if (key === shown && !force) return; shown = key; const x = key ? sample(ui, key, (k) => S.get(k)) : null; put(prev, x); };
  const fill = (g, at, stay) => {
    cur = g; ui._setTab = g; map.clear(); body.replaceChildren(); body.scrollTop = 0; for (const b of tabs.querySelectorAll('.tb')) { const on = b.dataset.g === g; b.classList.toggle('sel', on); b.classList.toggle('f', on); b.tabIndex = on ? 0 : -1; b.setAttribute('aria-selected', on); if (on && stay) b.focus({ preventScroll: true }); if (on && tabs.scrollWidth > tabs.clientWidth + 12) tabs.scrollLeft = b.offsetLeft - tabs.offsetLeft - tabs.clientWidth / 2 + b.offsetWidth / 2; } let sec = null;
    for (const s of S.schema.filter((q) => q.group === g)) {
      if (s.section !== sec) { sec = s.section; const k = `settings.section.${g}.${sec}`; if (sec !== 'language') body.append(controls.section(t(k))); if (g === 'graphics' && sec === 'display' && document.fullscreenEnabled) body.append(controls.toggle({ id: 'fullscreen', label: t('settings.fullscreen'), help: t('settings.fullscreen.help'), value: !!document.fullscreenElement, onInput: (v) => { const p = v ? document.documentElement.requestFullscreen?.({ navigationUI: 'hide' }) : document.exitFullscreen?.(); p?.catch?.(() => { ui.toast('toast.fullscreen.denied'); body.querySelector('[data-id="fullscreen"]')?.set(false); }); } })); }
      if (s.key === 'controls.keyMap') { bindings(ui, body); continue; } if (s.key === 'controls.padMap') continue; if (s.key === 'controls.touchLayout') { body.append(controls.button({ id: s.key, label: t(s.label), help: t(s.help), text: '', onClick: () => ui.screen('touch') })); continue; }
      const e = make(s); if (!e) continue; e.hidden = !S.visible(s); map.set(s.key, { e, s }); body.append(e);
    }
    if (g === 'general') saves(ui, body); if (g === 'graphics' && S.gpu?.renderer) body.append(h('p', { class: 'note' }, t('settings.gpu', { name: S.gpu.renderer.replace(/^ANGLE \((.*)\)$/, '$1').split(',').slice(0, 2).join(',').slice(0, 70) }))); body.append(controls.button({ id: 'reset', label: t('settings.reset.group'), text: t('common.reset'), onClick: async () => { if (await ui.confirm('settings.reset.confirm')) { S.reset(g); for (const { e, s } of map.values()) e.set(S.get(s.key)); ui.toast('common.reset', { quiet: true, dur: 1.2 }); } } })); note(); const f = (at && body.querySelector(`[data-id="${CSS.escape(at)}"]`)) || body.querySelector('.f:not([hidden])'); if (f) f.dataset.first = ''; if (stay) { body.setAttribute('aria-label', t('settings.group.' + g)); return; } f?.focus({ preventScroll: !at }); if (at && f) ui._reveal(f);
  };
  groups.forEach((g) => { const b = h('button', { class: 'tb', type: 'button', role: 'tab', 'data-g': g, 'data-id': 'tab.' + g, tabindex: -1, onclick: () => { ui.sound('tab'); fill(g); } }, t('settings.group.' + g)); b._nav = (d) => { if (d !== 'left' && d !== 'right') return false; page(d === 'right' ? 1 : -1, true); return true; }; tabs.append(b); }); body.addEventListener('focusin', (e) => { const f = e.target.closest('.f'); if (!f) return; help.textContent = f._help || ''; look(f.dataset.id); });
  const el = h('div', {}, h('div', { class: 'st' }, h('header', { class: 'hd' }, h('h2', {}, t('settings.title')), h('div', { class: 'tabs-w' }, h('button', { class: 'pgk', type: 'button', tabindex: -1, 'aria-hidden': 'true', onclick: () => page(-1) }, ui.glyph('ui_prev')), tabs, h('button', { class: 'pgk', type: 'button', tabindex: -1, 'aria-hidden': 'true', onclick: () => page(1) }, ui.glyph('ui_next')))), body), side, h('footer', {}, keysRow(ui, [['ui_ok', 'common.select', () => ui.ok()], ['ui_back', 'menu.back']]))), page = (d, stay) => { const i = groups.indexOf(cur); ui.sound('tab'); fill(groups[(i + d + groups.length) % groups.length], null, stay === true); };
  if (!S) { body.append(h('p', { class: 'note' }, '')); return { el }; } const offs = [G.events.on('settings:changed', ({ key, value }) => { const m = map.get(key); if (m && m.e.get() !== value) m.e.set(value); for (const { e, s } of map.values()) if (s.when) e.hidden = !S.visible(s); }), G.events.on('ui:fullscreen', (e) => body.querySelector('[data-id="fullscreen"]')?.set(e.on))];
  return { el, page, show() { fill(groups.includes(ui._setTab) ? ui._setTab : groups[0]); }, resume() { for (const { e, s } of map.values()) e.set(S.get(s.key)); }, hide() { offs.forEach((f) => f()); } };
}
