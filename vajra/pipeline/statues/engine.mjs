// node pipeline/statues/engine.mjs w h "piece=tvashtr_face&cam=x,y,z,tx,ty,tz&time=16" out.png ... : the pieces inside the game's own renderer and material patch (reads the GLB on disk through a manifest built in memory)
import { open } from '../../tools/browser.mjs'; import { buildManifest } from '../../tools/manifest.mjs'; import fs from 'node:fs';
const [, , w, h, ...a] = process.argv, man = JSON.stringify(buildManifest()), b = await open('?list=1', { file: 'pipeline/statues/engine.html', width: +w, height: +h });
try {
  await b.page.route('**/assets/manifest.json*', (r) => r.fulfill({ contentType: 'application/json', body: man }));
  await b.page.goto(`${b.url}index.html?harness=1&q=${process.env.Q || 'medium'}&systems=settings,assets,mat,render,physics`); await b.page.evaluate(() => window.__H.ready);
  for (let i = 0; i < a.length; i += 2) {
    console.log(JSON.stringify(await b.page.evaluate(async (s) => {
      const q = new URLSearchParams(s), G = window.__G, H = window.__H, THREE = await import('three'); if (window.__S) G.scene.remove(window.__S); const S = (window.__S = new THREE.Group()), out = {}; let x = 0;
      const gm = G.mat.get('sandstone_buff'), g = new THREE.Mesh(new THREE.PlaneGeometry(80, 80, 1, 1).rotateX(-Math.PI / 2), gm); g.receiveShadow = true; S.add(g);
      for (const p of q.get('piece').split(',')) { const k = await G.assets.kit('kit_statues', p), L = k.lods[+(q.get('lod') || 0)]; const m = new THREE.Mesh(L.geometry, L.material); m.castShadow = m.receiveShadow = true; m.position.x = x; x += k.size.x + .6; S.add(m); out[p] = { tris: L.triangles, size: [k.size.x, k.size.y, k.size.z].map((v) => +v.toFixed(2)), mats: [].concat(L.material).map((m) => m.name), attrs: Object.keys(L.geometry.attributes), empties: k.empties.map((e) => e.name), col: !!k.collider }; }
      G.scene.add(S); H.setCam(...q.get('cam').split(',').map(Number)); H.step(2); H.render(+(q.get('accum') || 6)); return out;
    }, a[i])));
    const d = await b.page.evaluate(() => { window.__H.render(1); return document.getElementById('view').toDataURL('image/png').split(',')[1]; }); fs.writeFileSync(a[i + 1], Buffer.from(d, 'base64'));
  }
} catch (e) { console.log('FAILED', e.message); } console.log([...new Set(b.logs)].slice(0, 12).join('\n')); await b.close();
