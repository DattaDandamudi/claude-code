// node build.mjs <nature|nature_cliffs|test> [set ...]
import { S } from './deps.mjs'; import { pack } from './pack.mjs'; import path from 'node:path'; import fs from 'node:fs';
const [what, ...sets] = process.argv.slice(2); const mods = { rocks: () => import('./rocks.mjs').then((m) => m.boulders()) };
for (const [k, f, n] of [['stones', './rocks.mjs', 'stones'], ['cliffs', './rocks.mjs', 'cliffs'], ['wood', './wood.mjs', 'wood'], ['trees', './wood.mjs', 'trees'], ['foliage', './foliage.mjs', 'foliage']]) mods[k] = () => import(f).then((m) => m[n]());
const use = sets.length ? sets : what === 'nature' ? ['rocks', 'stones', 'wood', 'trees', 'foliage'] : ['cliffs'];
const P = [], MT = {}; for (const s of use) { const t = Date.now(); for (const r of await mods[s]()) { if (r.piece) P.push(r.piece); if (r.pieces) P.push(...r.pieces); Object.assign(MT, r.mats || {}); } console.log(s, ((Date.now() - t) / 1000).toFixed(1) + ' s'); }
fs.mkdirSync(path.join(S, 'www/glb'), { recursive: true }); await pack(P, MT, path.join(S, 'www/glb', (sets.length ? sets.join('_') : what) + '.glb'));
