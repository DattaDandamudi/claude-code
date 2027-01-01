// node verify.mjs file.glb ...   Contract check on the shipped file: node names, LOD triangle counts, sizes, attributes, stray transforms.
import fs from 'node:fs';
for (const f of process.argv.slice(2)) {
  const b = fs.readFileSync(f), j = JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString());
  console.log(`\n== ${f}  ${(b.length / 1e6).toFixed(2)} MB  ext ${j.extensionsUsed || '-'}  images ${(j.images || []).map((i) => i.mimeType + ':' + (j.bufferViews[i.bufferView]?.byteLength / 1024 | 0) + 'k').join(' ')}`);
  console.log('materials', j.materials.map((m) => m.name + (m.alphaMode ? ':' + m.alphaMode : '') + (m.doubleSided ? ':2s' : '')).join(' '));
  const info = (n) => { if (n.mesh === undefined) return null; let t = 0, v = 0, lo = [9e9, 9e9, 9e9], hi = [-9e9, -9e9, -9e9]; const at = new Set(); const pr = j.meshes[n.mesh].primitives; for (const p of pr) { t += j.accessors[p.indices].count / 3; const a = j.accessors[p.attributes.POSITION]; v += a.count; for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], a.min[k]); hi[k] = Math.max(hi[k], a.max[k]); } Object.keys(p.attributes).forEach((x) => at.add(x)); } return { t, v, lo, hi, prims: pr.length, at: [...at].join(',') }; };
  let tot = 0;
  const walk = (i, d) => {
    const n = j.nodes[i], q = info(n), T = (n.matrix || n.scale) ? ' XFORM!' : n.translation && /_LOD|_COL/.test(n.name || '') ? ' MOVED!' : '';
    if (q) { tot += q.t; const kid = n.name || '(unnamed)'; if (/_LOD0|_COL/.test(kid) || !n.name) console.log(' '.repeat(d * 2) + `${kid}${T}  tris ${q.t} verts ${q.v} prims ${q.prims} size ${q.hi.map((h, k) => (h - q.lo[k]).toFixed(2)).join('x')} min ${q.lo.map((x) => x.toFixed(2))} ${q.at}`); else console.log(' '.repeat(d * 2) + `${kid}${T}  tris ${q.t}`); }
    else console.log(' '.repeat(d * 2) + n.name + (n.children ? '' : ' @' + (n.translation || [0, 0, 0]).map((x) => +x.toFixed(2)))+T);
    (n.children || []).forEach((c) => walk(c, d + 1));
  };
  j.scenes[0].nodes.forEach((n) => walk(n, 0)); console.log('total tris', tot);
}
