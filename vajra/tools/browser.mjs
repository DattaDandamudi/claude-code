// Shared headless browser with a machine-wide lock: at most two render at once (software GPU).
import fs from 'node:fs'; import path from 'node:path'; import { createRequire } from 'node:module'; import { execSync } from 'node:child_process'; import { serve } from './serve.mjs';
const LOCK = '/tmp/vajra-render-locks', MAX = +(process.env.VAJRA_BROWSERS || 2);
function pw() { try { return createRequire(import.meta.url)('playwright'); } catch { return createRequire(path.join(execSync('npm root -g').toString().trim(), 'x.js'))('playwright'); } }
async function acquire() {
  if (process.env.VAJRA_HELD) return () => {}; // the caller holds a place already and runs its sessions in it one after the other
  fs.mkdirSync(LOCK, { recursive: true });
  for (;;) {
    for (let i = 0; i < MAX; i++) {
      const f = path.join(LOCK, 'slot' + i);
      try { fs.writeFileSync(f, String(process.pid), { flag: 'wx' }); const free = () => { try { if (fs.readFileSync(f, 'utf8') === String(process.pid)) fs.unlinkSync(f); } catch {} }; process.on('exit', free); return free; } catch {}
      try { const pid = +fs.readFileSync(f, 'utf8'); try { process.kill(pid, 0); } catch (e) { if (e.code === 'ESRCH') fs.unlinkSync(f); } } catch {}
    }
    await new Promise((r) => setTimeout(r, 400 + Math.random() * 400));
  }
}
/** open('?harness=1&...',{width,height,scale,verbose, gesture}) -> {page, logs, close()}      gesture: no sound before the first key or click, as a player's browser has it */
export async function open(query, { width = 960, height = 540, scale = 1, timeout = 180000, file = 'index.html', gesture = false } = {}) {
  const free = await acquire(); const { srv, url } = await serve(0);
  const browser = await pw().chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', ...(gesture ? ['--autoplay-policy=document-user-activation-required'] : ['--autoplay-policy=no-user-gesture-required']), '--disable-gpu-watchdog'] });
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: scale }); page.setDefaultTimeout(timeout);
  const logs = []; page.on('console', (m) => { const t = m.type(); if (t !== 'debug') logs.push(`${t}: ${m.text().slice(0, 1500)}`); }); page.on('pageerror', (e) => logs.push('pageerror: ' + (e.stack || e.message).slice(0, 1500)));
  page.on('response', (r) => { if (r.status() >= 400) logs.push(`http ${r.status()}: ${r.url().replace(url, '')}`); });
  await page.goto(url + file + query, { waitUntil: 'load' });
  return { page, logs, url, async close() { await browser.close().catch(() => {}); srv.close(); srv.closeAllConnections?.(); free(); } };
}
