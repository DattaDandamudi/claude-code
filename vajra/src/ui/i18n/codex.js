// The order, shelf and moment of every Codex entry. Texts are in codex.en.js / codex.hi.js under codex.<id>.<field>:
//   title   deva (Devanagari)   iast   say (how to pronounce it)   texts (what the old texts say)   where (which texts)   ours (what this game invented)   verse* (only some)
// `on` is what opens it: 'chN' when the chapter is entered, or an event the game already emits (see `opens`). Nothing is ever locked for a player who has finished the game.
export const CODEX = [
  { id: 'dadhichi', cat: 'beings', on: 'ch1' }, { id: 'arani', cat: 'beings', on: 'ch1' }, { id: 'naimisha', cat: 'places', on: 'ch1' }, { id: 'drought', cat: 'ideas', on: 'ch1' },
  { id: 'vajra', cat: 'weapons', on: 'form:asthi' }, { id: 'husk', cat: 'beings', on: 'enemy:husk' }, { id: 'agni', cat: 'gods', on: 'astra:agni' }, { id: 'astra', cat: 'weapons', on: 'astra:agni' }, { id: 'prana', cat: 'ideas', on: 'astra:agni' },
  { id: 'sarasvati', cat: 'places', on: 'beat:ch1_riverbed' }, { id: 'saptasindhu', cat: 'places', on: 'ch2' }, { id: 'baori', cat: 'stone', on: 'ch2' }, { id: 'shushna', cat: 'beings', on: 'boss:shushna' }, { id: 'varuna', cat: 'gods', on: 'astra:varuna' },
  { id: 'temple', cat: 'stone', on: 'ch3' }, { id: 'guardians', cat: 'stone', on: 'ch3' }, { id: 'yantra', cat: 'beings', on: 'boss:yantra' }, { id: 'tvashtr', cat: 'gods', on: 'cine:tvashtr_confession' }, { id: 'vishvarupa', cat: 'beings', on: 'cine:tvashtr_confession' }, { id: 'soma', cat: 'ideas', on: 'cine:tvashtr_confession' }, { id: 'boon', cat: 'ideas', on: 'form:vajra' }, { id: 'vayu', cat: 'gods', on: 'astra:vayu' }, { id: 'rudra', cat: 'gods', on: 'astra:rudra' },
  { id: 'trikakud', cat: 'places', on: 'ch4' }, { id: 'vritra', cat: 'beings', on: 'boss:vritra' }, { id: 'jrimbhika', cat: 'ideas', on: 'phase:vritra:2' }, { id: 'indra', cat: 'gods', on: 'phase:vritra:2' }, { id: 'sandhya', cat: 'ideas', on: 'phase:vritra:3' },
];
export const CODEX_CATS = ['gods', 'beings', 'places', 'weapons', 'ideas', 'stone'];
export const CODEX_FIELDS = ['title', 'deva', 'iast', 'say', 'texts', 'where', 'ours'];

/** Calls open(id) when the game reaches an entry. Entries already in `known` are not repeated. Returns off(). */
export function watchCodex(G, open, known = []) {
  const seen = new Set(known), fire = (on) => { for (const e of CODEX) if (e.on === on && !seen.has(e.id)) { seen.add(e.id); open(e.id, e); } };
  // the list is in story order: whoever reaches chapter N has met everything above N's first entry, even if a scene was skipped
  const upTo = (ch) => { ch = +ch || 0; if (!ch) return; const k = CODEX.findIndex((e) => e.on === 'ch' + ch); for (const e of CODEX.slice(0, k < 0 ? CODEX.length : k)) if (!seen.has(e.id)) { seen.add(e.id); open(e.id, e); } fire('ch' + ch); };
  const ev = G.events, offs = [
    ev.on('chapter:enter', (p) => upTo(p?.id || 0)), ev.on('quest:beat', (p) => { if (p?.chapter) upTo(p.chapter); if (p?.id) fire('beat:' + p.id); }), ev.on('astra:unlock', (p) => fire('astra:' + p?.id)),
    ev.on('enemy:spawn', (p) => fire('enemy:' + (p?.e?.type || p?.type))), ev.on('boss:start', (p) => fire('boss:' + p?.id)), ev.on('boss:phase', (p) => { for (let i = 1; i <= (p?.phase || 0); i++) fire(`phase:${p.id}:${i}`); }),
    ev.on('cine:start', (p) => fire('cine:' + p?.id)), ev.on('vajra:reforged', () => fire('form:vajra')), ev.on('vajra:form', (p) => fire('form:' + (p?.form || p))), ev.on('vajra:catch', () => fire('form:asthi')),
  ];
  return () => offs.forEach((f) => f?.());
}
