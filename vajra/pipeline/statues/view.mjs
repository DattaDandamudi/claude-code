// node pipeline/statues/view.mjs w h "query" out.png ["query" out.png ...] : pictures of the packed GLB, several per browser (see view.html for the keys)
import { open } from '../../tools/browser.mjs'; import fs from 'node:fs';
const [, , w, h, ...a] = process.argv, b = await open('?' + a[0], { file: 'pipeline/statues/view.html', width: +w, height: +h });
try { for (let i = 0; i < a.length; i += 2) { if (i) await b.page.goto(`${b.url}pipeline/statues/view.html?${a[i]}`); await b.page.waitForFunction('window.done===true', null, { timeout: 170000 }); console.log(JSON.stringify(await b.page.evaluate('window.info'))); const d = await b.page.evaluate("document.querySelector('canvas').toDataURL('image/png').split(',')[1]"); fs.writeFileSync(a[i + 1], Buffer.from(d, 'base64')); } } catch (e) { console.log('FAILED', e.message, b.logs.join('\n')); }
await b.close();
