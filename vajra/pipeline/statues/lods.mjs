// node lods.mjs <base> ratio1 ratio2 : LOD1 and LOD2 as index lists over the LOD0 vertices (charts and normals kept), from <base>.{v,n,t,i}.bin
import fs from 'node:fs'; import path from 'node:path'; import { createRequire } from 'node:module'; import { pathToFileURL } from 'node:url';
const req = createRequire(path.join(process.env.STATUES_TMP, 'node/')); const { MeshoptSimplifier: S } = await import(pathToFileURL(req.resolve('meshoptimizer')).href); await S.ready;
const [, , b, ...rs] = process.argv, f = (k) => { const q = fs.readFileSync(`${b}.${k}.bin`); return q.buffer.slice(q.byteOffset, q.byteOffset + q.byteLength); }; const v = new Float32Array(f('v')), n = new Float32Array(f('n')), t = new Float32Array(f('t')), i = new Uint32Array(f('i')), m = v.length / 3, a = new Float32Array(m * 5);
for (let k = 0; k < m; k++) { a[k * 5] = n[k * 3]; a[k * 5 + 1] = n[k * 3 + 1]; a[k * 5 + 2] = n[k * 3 + 2]; a[k * 5 + 3] = t[k * 2]; a[k * 5 + 4] = t[k * 2 + 1]; }
const out = [path.basename(b), i.length / 3]; let src = i;
rs.forEach((r, k) => { const [q, e] = S.simplifyWithAttributes(src, v, 3, a, 5, [.25, .25, .25, 1.5, 1.5], null, Math.floor(i.length / 3 * r) * 3, k ? .06 : .02, ['Prune']); fs.writeFileSync(`${b}.l${k + 1}.bin`, Buffer.from(q.buffer, q.byteOffset, q.byteLength)); out.push(q.length / 3, e.toFixed(4)); src = q; });
console.log(out.join(' '));
