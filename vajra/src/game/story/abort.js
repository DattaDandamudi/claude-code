// The one way a story stops early: death, quitting, loading, skipping. Every pending await of a beat rejects with this, the beat's run() unwinds, and the engine takes over.
export class Abort extends Error {
  constructor(why = 'abort') { super(`story stopped: ${why}`); this.name = 'Abort'; this.why = why; this.abort = true; }
}
export const isAbort = (e) => !!e && (e.abort === true || e.name === 'Abort');

/** An aborted promise nobody waits for any more is normal here, not an error. Registered in the capture phase so it is heard before main.js writes the error log. */
export function quietAborts(target = globalThis) {
  if (!target.addEventListener || target.__vajraQuiet) return; target.__vajraQuiet = true;
  target.addEventListener('unhandledrejection', (e) => { if (isAbort(e.reason)) { e.preventDefault(); e.stopImmediatePropagation(); } }, true);
}
