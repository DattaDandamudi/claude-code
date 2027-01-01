// node lods.mjs <base> tris:err [tris:err ..] : index lists over the same vertices, from <base>.{v,n,t,i}.bin (each from the one before)
import fs from 'node:fs'; import path from 'node:path'; import { createRequire } from 'node:module'; import { pathToFileURL } from 'node:url';
const req = createRequire(path.join(process.env.ENEMY_NODE, 'x.js')); const { MeshoptSimplifier: S } = await import(pathToFileURL(req.resolve('meshoptimizer')).href); await S.ready;
const [, , b, ...rs] = process.argv, f = (k) => { const q = fs.readFileSync(`${b}.${k}.bin`); return q.buffer.slice(q.byteOffset, q.byteOffset + q.byteLength); }; const v = new Float32Array(f('v')), n = new Float32Array(f('n')), t = new Float32Array(f('t')), i = new Uint32Array(f('i')), m = v.length / 3, a = new Float32Array(m * 5);
for (let k = 0; k < m; k++) { a[k * 5] = n[k * 3]; a[k * 5 + 1] = n[k * 3 + 1]; a[k * 5 + 2] = n[k * 3 + 2]; a[k * 5 + 3] = t[k * 2]; a[k * 5 + 4] = t[k * 2 + 1]; }
const out = [path.basename(b), i.length / 3]; let src = i;
rs.forEach((r, k) => { const [c, err, uv] = r.split(':').map(Number); let q = src, e = 0; if (src.length / 3 > c) [q, e] = S.simplifyWithAttributes(src, v, 3, a, 5, [.12, .12, .12, uv ?? 1, uv ?? 1], null, c * 3, err, k ? ['Prune'] : []); fs.writeFileSync(`${b}.l${k}.bin`, Buffer.from(q.buffer, q.byteOffset, q.byteLength)); out.push(q.length / 3, e.toFixed(4)); src = q; });
console.log(out.join(' '));
