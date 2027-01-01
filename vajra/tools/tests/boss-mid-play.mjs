// The whole game in the browser, played by the same button-pressing bot as boss-mid-real.mjs, with pictures. Not part of `npm test`: it takes minutes and a browser slot.
//   node tools/tests/boss-mid-play.mjs shushna,yantra [max=420] [phase=1] [seed=1] [skill=0.9] [chapter=0] [shots=dir] [every=20] [god=0]
import fs from 'node:fs'; import path from 'node:path'; import { open } from '../browser.mjs';
const [list = 'shushna,yantra', ...kv] = process.argv.slice(2), o = Object.fromEntries(kv.map((s) => s.split('='))), chapter = +(o.chapter || 0);
const { page, logs, close } = await open('?' + new URLSearchParams({ harness: '1', q: 'low', ...(chapter ? { chapter } : { arena: '1' }) }), { width: 640, height: 360, timeout: 1500000 }); let bad = 0;
async function begin(c) { // runs in the page
  const G = window.__G, H = window.__H, V3 = G.THREE.Vector3, P = G.player, y = G.combat.arena?.origin?.y ?? 0 /* the test arena floats above the world */, { pilot } = await import('/tools/tests/boss-mid-pilot.mjs'), fight = {};
  if (!c.chapter) { if (G.combat.arena) G.combat.arena.dummies.length = 0; /* the striker among them swings at her */ for (const d of [...G.combat.list]) if (d !== G.combat.self && d.team !== 'player') { G.combat.unregister(d); if (d.root) d.root.visible = false; } Object.assign(fight, { arena: { x: 0, y, z: 0, r: 15, half: 15, hole: 0, pillars: [] }, pos: [0, y, -4] }); }
  P.revive?.(c.chapter ? null : new V3(0, y + 0.02, 5), Math.PI); P.hp = P.maxHp; if (!c.chapter) P.teleport(new V3(0, y + 0.02, 5), Math.PI); G.vajra.reset?.();
  window.__fight = await pilot(G, (h) => H.step(1, h), { ...c, fight });
}
try {
  await page.evaluate(() => window.__H.ready);
  for (const boss of list.split(',')) {
    await page.evaluate(begin, { boss, chapter, phase: o.phase ? +o.phase : undefined, seed: +(o.seed || 1), skill: +(o.skill || 0.9), god: o.god === '1' }); const every = +(o.every || 20), max = +(o.max || 420); let over = false;
    for (let t = 0, i = 0; t < max && !over; t += every, i++) { over = await page.evaluate((s) => window.__fight.advance(s), every); const s = await page.evaluate(() => { const R = window.__fight.R, B = window.__G.boss.active; return { t: +R.seconds.toFixed(0), hp: +window.__G.player.hp.toFixed(0), boss: +(R.bossHp ?? 1).toFixed(2), phase: B?.phase, act: B?.brain?.name, atk: B?.atk?.name, me: window.__G.player.state }; }); console.log(boss, i, JSON.stringify(s)); if (o.shots) { const b = await page.evaluate(() => { window.__H.render(2); return document.getElementById('view').toDataURL('image/png').split(',')[1]; }); fs.mkdirSync(o.shots, { recursive: true }); fs.writeFileSync(path.join(o.shots, `${boss}_${String(i).padStart(2, '0')}.png`), Buffer.from(b, 'base64')); } }
    const r = await page.evaluate(() => { const r = window.__fight.done(); delete r.G; return r; }); if (r.nan) bad = 1; console.log('RESULT', JSON.stringify(r)); await page.evaluate(() => window.__H.step(30));
  }
  const e = await page.evaluate(() => window.__H.errors); if (e.length) { bad = 1; console.log('ERRORS', [...new Set(e)].slice(0, 8).join('\n').slice(0, 4000)); }
} catch (e) { bad = 1; console.log('FAILED', e.message.slice(0, 2500)); }
console.log([...new Set(logs)].filter((l) => !/404|GPU stall|KHR_par|does not exist|failed to import/.test(l)).slice(0, 16).join('\n').slice(0, 3500)); await close(); process.exit(bad);
