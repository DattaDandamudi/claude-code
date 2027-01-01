// Arani's short remarks, and Shushna's taunts, tied to what really happens in a fight. One call: wireCues(G) -> off(). Nothing here changes the game: every line goes through G.dialogue.bark, which drops it
// when a story line is running or when it was said a short while ago. It is a module and not a system: whoever owns dialogue, ui or the chapters may switch it on (G.__cues guards against twice).
const SETS = {
  fight: ['bark.ara.fight.1', 'bark.ara.fight.2'], catch: ['bark.ara.catch.1'], parry: ['bark.ara.parry.1'], clear: ['bark.ara.clear.1', 'bark.ara.clear.2'], low: ['bark.ara.low.1', 'bark.ara.low.2'], wake: ['bark.ara.wake.1'], rudra: ['bark.ara.rudra.1'],
};
/** boss:cue / boss:phase -> line, each at most `max` times a fight */
const BOSS = { shushna: [{ cue: 'grasp', key: 'shushna.flame', max: 2 }, { phase: 2, key: 'shushna.thirst', max: 1 }, { cue: 'reach', key: 'shushna.mouthful', max: 1, stage: true }] };

export function wireCues(G) {
  if (G.__cues) return G.__cues; const ev = G.events, offs = [], now = () => G.time?.t ?? 0; let low = false, quietTill = 0, said = {}, died = false;
  const bark = (set, { gap = 14, cooldown = 45, chance = 1 } = {}) => { if (now() < quietTill || (G.rng?.() ?? Math.random()) > chance) return; if (G.dialogue?.bark?.(SETS[set], { cooldown })) quietTill = now() + gap; };
  const on = (n, f) => offs.push(ev.on(n, (p) => { try { f(p || {}); } catch (e) { console.debug('[cues]', e); } }));
  on('encounter:start', () => bark('fight', { chance: 0.6 }));
  on('encounter:end', (p) => { if (!p.aborted) bark('clear', { chance: 0.7, cooldown: 90 }); });
  on('vajra:catch', (p) => { if (p.perfect) bark('catch', { chance: 0.25, cooldown: 120 }); });
  on('player:parry', () => bark('parry', { chance: 0.2, cooldown: 120 }));
  on('stats', (s) => { const k = s.hp / (s.maxHp || 100); if (k > 0.45) low = false; else if (!low && k > 0 && k < 0.25) { low = true; bark('low', { gap: 8, cooldown: 60 }); } });
  on('player:die', () => { died = true; }); on('quest:beat', (p) => { if (died && p.resumed) { died = false; quietTill = 0; bark('wake', { chance: 0.6, cooldown: 120 }); } });
  on('rudra:start', () => bark('rudra', { gap: 10, cooldown: 60 }));
  on('boss:start', () => { said = {}; quietTill = now() + 6; });
  const boss = (id, hit) => { for (const r of BOSS[id] || []) if (hit(r) && (said[r.key] || 0) < r.max && G.dialogue?.bark?.(r.key, { cooldown: 12 })) said[r.key] = (said[r.key] || 0) + 1; };
  on('boss:cue', (p) => boss(p.id, (r) => r.cue && !r.stage && r.cue === (p.cue || p.name))); on('boss:phase', (p) => boss(p.id, (r) => r.phase === p.phase)); on('boss:outro', (p) => boss(p.id, (r) => r.stage && r.cue === p.stage));
  return (G.__cues = () => { offs.forEach((f) => f?.()); G.__cues = null; });
}
export default wireCues;
