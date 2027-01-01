// One boot, several looks at both bosses in the real renderer.   node pipeline/bosses/ingame.mjs outdir [q=medium] [size=720x900] [chapter=3] [who=yantra,shushna]
import fs from 'node:fs'; import path from 'node:path'; import { open } from '../../tools/browser.mjs';
const [dir, ...a] = process.argv.slice(2), K = Object.fromEntries(a.map((x) => x.split('='))), [w, h] = (K.size || '720x900').split('x').map(Number), who = (K.who || 'yantra,shushna').split(','); fs.mkdirSync(dir, { recursive: true });
const { page, logs, close } = await open(`?harness=1&q=${K.q || 'medium'}&chapter=${K.chapter || 3}`, { width: w, height: h, timeout: 1500000 });
try {
  await page.evaluate(() => window.__H.ready);
  const shot = async (name, cam, n = 4) => { await page.evaluate((c) => window.__H.setCam(...c), cam); for (let i = 0; i < n; i++) await page.evaluate(() => window.__H.render(1)); const b = await page.evaluate(() => { window.__H.render(1); return document.getElementById('view').toDataURL('image/png').split(',')[1]; }); fs.writeFileSync(path.join(dir, name + '.png'), Buffer.from(b, 'base64')); console.log('saved', name); };
  const at = [0, 12, -316]; if (who.includes('yantra')) {
    console.log(await page.evaluate(async () => { const G = __G; const b = (window.__y = await G.boss.prepare('yantra', {})); b.awakeTo = 1; b.awake = 1; b.heat = 45; b.gem[1] = 1; __H.step(30); const t = []; b.model.traverse((o) => { if (o.isMesh) t.push(`${o.name}:${o.material.name}:${(o.geometry.index.count / 3) | 0}:${o.scale.x}`); }); return `placeholder ${!!b.placeholder} y ${b.pos.y} ` + t.join(' '); }));
    const y = await page.evaluate(() => __y.pos.toArray()); await shot('yantra_full', [y[0] + 3.5, y[1] + 2.2, y[2] + 10.5, y[0], y[1] + 2.6, y[2], 38], 6); await shot('yantra_bust', [y[0] + 1.2, y[1] + 3.9, y[2] + 3.6, y[0] - .1, y[1] + 4.0, y[2], 38]); await page.evaluate(() => { __y.coreTo = 1; __y.coreO = 1; __y.heat = 90; __H.step(20); }); await shot('yantra_open', [y[0] - 1.6, y[1] + 3.3, y[2] + 4.2, y[0], y[1] + 3.3, y[2], 40]);
  }
  if (who.includes('shushna')) {
    console.log(await page.evaluate(async () => { const G = __G; G.boss.clear(); const b = (window.__s = await G.boss.prepare('shushna', { pos: [0, 12, -316], yaw: 0 })); b.heat = .5; b.heatTo = .5; __H.step(90); const t = []; b.model.traverse((o) => { if (o.isMesh) t.push(`${o.name}:${o.material.name}:${(o.geometry.index.count / 3) | 0}:${o.scale.x}`); }); return `placeholder ${!!b.placeholder} at ${b.pos.toArray()} cloak ${!!b.cloak} ` + t.join(' '); }));
    const y = await page.evaluate(() => __s.pos.toArray()); await shot('shushna_full', [y[0] + 2.6, y[1] + 1.6, y[2] + 7.2, y[0], y[1] + 1.9, y[2], 38], 6); await shot('shushna_bust', [y[0] + .9, y[1] + 2.5, y[2] + 3.0, y[0], y[1] + 2.5, y[2], 40]); await shot('shushna_back', [y[0] - 3.2, y[1] + 2.0, y[2] - 6.2, y[0], y[1] + 1.8, y[2], 38]); await page.evaluate(() => { __s.ribsTo = 1; __s.ribs = 1; __s.heat = 1; __s.heatTo = 1; __H.step(10); }); await shot('shushna_open', [y[0] - .8, y[1] + 2.2, y[2] + 3.6, y[0], y[1] + 2.2, y[2], 40]);
  }
  const e = await page.evaluate(() => window.__H.errors); console.log('errors', e.filter((x) => !/^import /.test(x)).slice(0, 6).join('\n').slice(0, 2000));
} catch (e) { console.log('FAILED', e.message); }
console.log([...new Set(logs)].filter((l) => !/404|failed to import|no file yet|ReadPixels|Failed to load/.test(l)).slice(0, 12).join('\n').slice(0, 2500)); await close(); process.exit(0);
