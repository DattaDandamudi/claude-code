// Screenshot and probe tool. See docs/ARCHITECTURE.md, "Harness and tools".
import fs from 'node:fs'; import path from 'node:path'; import { open } from './browser.mjs';
const a = {}; for (let i = 2; i < process.argv.length; i++) { const k = process.argv[i].replace(/^--/, ''); a[k] = process.argv[i + 1] === undefined || process.argv[i + 1].startsWith('--') ? true : process.argv[++i]; }
const [w, h] = (a.size || '640x360').split('x').map(Number), q = new URLSearchParams({ harness: '1', q: a.q || 'medium' });
if (a.chapter) q.set('chapter', a.chapter); if (a.off) q.set('off', a.off); if (a['only-systems']) q.set('systems', a['only-systems']); if (a.nosys) q.set('nosys', a.nosys);
for (const kv of (a.params || '').split('&').filter(Boolean)) q.set(...kv.split('='));
const t0 = Date.now(), { page, logs, close } = await open('?' + q, { width: w, height: h, scale: +(a.scale || 1), file: a.file || 'index.html' });
let code = 0;
try {
  await page.evaluate(() => window.__H.ready); const tBoot = Date.now() - t0;
  if (a.t) await page.evaluate((s) => window.__H.step(Math.round(s * 60)), +a.t);
  if (a.play) await page.evaluate((s) => window.__H.play(s), +a.play);
  if (a.eval) { const r = await page.evaluate(`(async()=>{const G=__G,H=__H;${/\breturn\b/.test(a.eval) ? a.eval : 'return ' + a.eval}})()`); if (r !== undefined && r !== null) console.log('eval:', typeof r === 'string' ? r : JSON.stringify(r)); }
  if (a.cam) await page.evaluate((c) => window.__H.setCam(...c), a.cam.split(',').map(Number));
  if (a.out || a.cam) {
    const n = +(a.accum || 4), t1 = Date.now(); for (let i = 0; i < n; i++) await page.evaluate(() => window.__H.render(1));
    const out = path.resolve(a.out || 'shots/shot.png'); fs.mkdirSync(path.dirname(out), { recursive: true });
    if (a.ui) await page.screenshot({ path: out }); else { const b64 = await page.evaluate(() => { window.__H.render(1); return document.getElementById('view').toDataURL('image/png').split(',')[1]; }); fs.writeFileSync(out, Buffer.from(b64, 'base64')); }
    console.log(`saved ${out}  boot ${tBoot} ms, ${((Date.now() - t1) / (n + 1)).toFixed(0)} ms/frame (software GPU)`);
  }
  if (!a.quiet) console.log('state:', JSON.stringify(await page.evaluate(() => window.__H.state())).slice(0, 3000));
  const errs = await page.evaluate(() => window.__H.errors); if (errs.length) { console.log('ERRORS:\n' + errs.slice(0, 12).join('\n').slice(0, 5000)); code = 1; }
} catch (e) { console.log('FAILED', e.message); code = 1; }
const uniq = [...new Set(logs)].filter((l) => !/^http 404: favicon|GPU stall due to ReadPixels/.test(l)); if (uniq.length) console.log('console:\n' + uniq.slice(0, a.verbose ? 200 : 25).join('\n').slice(0, a.verbose ? 40000 : 6000));
await close(); process.exit(code);
