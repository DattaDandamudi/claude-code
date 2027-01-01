// node pipeline/kit_temple/view.mjs "piece=pillar_turned,plinth_3&cam=x,y,z&tgt=x,y,z&lod=0" out.png [w h] : the shipped GLB with the shipped textures in the headless browser.
import { open } from '../../tools/browser.mjs'; import fs from 'node:fs';
const [, , q, out, w = 960, h = 600] = process.argv, b = await open('?' + q, { file: 'pipeline/kit_temple/view.html', width: +w, height: +h });
try { await b.page.waitForFunction('window.done===true', null, { timeout: 150000 }); const info = await b.page.evaluate('window.info'); if (typeof info === 'string') throw new Error(info); console.log(JSON.stringify(info)); const d = await b.page.evaluate("document.querySelector('canvas').toDataURL('image/png').split(',')[1]"); fs.writeFileSync(out, Buffer.from(d, 'base64')); } catch (e) { console.log('FAILED', e.message, b.logs.join('\n').slice(0, 2000)); process.exitCode = 1; }
await b.close();
