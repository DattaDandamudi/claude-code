// node lods.mjs <base> ratio [ratio ..] : LOD index lists over the same vertices, from <base>.{v,n,t,i}.bin
import fs from 'node:fs'; import path from 'node:path'; import { createRequire } from 'node:module'; import { pathToFileURL } from 'node:url';
const req = createRequire(path.join(process.env.BOSS_NODE, 'x.js')); const { MeshoptSimplifier: S } = await import(pathToFileURL(req.resolve('meshoptimizer')).href); await S.ready;
const [, , b, ...rs] = process.argv, f = (k) => { const q = fs.readFileSync(`${b}.${k}.bin`); return q.buffer.slice(q.byteOffset, q.byteOffset + q.byteLength); }; const v = new Float32Array(f('v')), n = new Float32Array(f('n')), t = new Float32Array(f('t')), i = new Uint32Array(f('i')), m = v.length / 3, a = new Float32Array(m * 5);
for (let k = 0; k < m; k++) { a[k * 5] = n[k * 3]; a[k * 5 + 1] = n[k * 3 + 1]; a[k * 5 + 2] = n[k * 3 + 2]; a[k * 5 + 3] = t[k * 2]; a[k * 5 + 4] = t[k * 2 + 1]; }
const out = [path.basename(b), i.length / 3];
rs.forEach((r, k) => { const c = Math.floor(i.length / 3 * Number(r)); let [q, e] = S.simplifyWithAttributes(i, v, 3, a, 5, [.08, .08, .08, .6, .6], null, c * 3, .06, []); if (q.length / 3 > c * 1.25) { const [w, e2] = S.simplifySloppy ? S.simplifySloppy(q, v, 3, null, c * 3, .05) : [q, e]; if (w.length > c * 1.5 && e2 < .03) { q = w; e = e2; } } fs.writeFileSync(`${b}.l${k}.bin`, Buffer.from(q.buffer, q.byteOffset, q.byteLength)); out.push(q.length / 3, e.toFixed(4)); });
console.log(out.join(' '));
