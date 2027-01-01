// Download the CC0 Poly Haven scans this kit is built from into $NATURE_SCRATCH/src/<asset>/ (about 500 MB). Files already there are kept.
import fs from 'node:fs'; import path from 'node:path'; import { execFileSync } from 'node:child_process';
const S = process.env.NATURE_SCRATCH || '/tmp/claude-0/s/735038816255/scratchpad/nature', get = (u, o) => { fs.mkdirSync(path.dirname(o), { recursive: true }); execFileSync('curl', ['-sfL', '--retry', '3', u, '-o', o], { stdio: 'inherit' }); };
const SCANS = { // asset: [geometry and texture resolution, extra 2K maps the glTF does not carry]
  namaqualand_boulder_04: ['2k'], boulder_01: ['2k'], namaqualand_boulder_03: ['2k'], namaqualand_boulder_06: ['2k'], namaqualand_rocks_01: ['2k'], namaqualand_boulders_01: ['2k'], namaqualand_stones_01: ['2k'],
  namaqualand_cliff_01: ['4k'], namaqualand_cliff_02: ['4k'], mountainside: ['4k'], tree_stump_01: ['2k'], root_cluster_01: ['2k'], dead_tree_trunk_02: ['2k'], dry_branches_medium_01: ['2k'],
  island_tree_01: ['2k', 'leaves_alpha'], island_tree_02: ['2k'], grass_medium_01: ['2k', 'Alpha', 'dry_diff'], wild_rooibos_bush: ['2k', 'Alpha'], shrub_02: ['2k', 'Alpha'], fern_02: ['2k', 'Alpha'], flower_gazania: ['2k', 'Alpha'], pachira_aquatica_01: ['2k', 'leaves_alpha'],
};
for (const [id, [res, ...maps]] of Object.entries(SCANS)) {
  const api = path.join(S, 'ph', id + '.json'), dir = path.join(S, 'src', id); if (!fs.existsSync(api)) get('https://api.polyhaven.com/files/' + id, api); const d = JSON.parse(fs.readFileSync(api, 'utf8')), g = d.gltf[res].gltf, L = [[g.url, path.join(dir, id + '.gltf'), g.size], ...Object.entries(g.include).map(([k, x]) => [x.url, path.join(dir, k), x.size])];
  for (const k of maps) { const v = d[k]['2k'], x = /lpha/.test(k) && v.png ? v.png : v.jpg; L.push([x.url, path.join(dir, 'textures', x.url.split('/').pop()), x.size]); }
  let n = 0; for (const [u, o, size] of L) { if (fs.existsSync(o) && fs.statSync(o).size === size) continue; if (!path.resolve(o).startsWith(dir + path.sep)) throw new Error('path outside the asset folder: ' + o); get(u, o); n++; } console.log(id, n ? `${n} files` : 'ok');
}
