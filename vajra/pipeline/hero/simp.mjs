// node simp.mjs job.json job.bin out.bin   each item: {nv, ni, target, err, lock}   bin: pos f32x3, attr f32x6 (normal, uv*k, spare), lock u8 padded, idx u32
import fs from 'node:fs'; import { mo } from './deps.mjs';
const [, , j, b, o] = process.argv, job = JSON.parse(fs.readFileSync(j)), buf = fs.readFileSync(b), ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength); let p = 0; const out = [], n = [];
for (const q of job) {
  const pos = new Float32Array(ab, p, q.nv * 3); p += q.nv * 12; const at = new Float32Array(ab, p, q.nv * 6); p += q.nv * 24; const lk = new Uint8Array(ab, p, q.nv); p += (q.nv + 3) & ~3; const ix = new Uint32Array(ab, p, q.ni); p += q.ni * 4;
  const [r, e] = mo.MeshoptSimplifier.simplifyWithAttributes(ix, pos, 3, at, 6, q.w || [.5, .5, .5, 1, 1, 0], q.lock ? lk : null, Math.floor(q.target / 3) * 3, q.err, q.flags || []); out.push(Buffer.from(r.buffer, r.byteOffset, r.byteLength)); n.push(r.length); if (job.length < 80) console.log(q.name, q.ni / 3, '->', r.length / 3, 'err', e.toFixed(4));
}
fs.writeFileSync(o, Buffer.concat(out)); fs.writeFileSync(o + '.json', JSON.stringify(n));
