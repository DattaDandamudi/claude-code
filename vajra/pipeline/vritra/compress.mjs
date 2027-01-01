// raw.glb -> meshopt-compressed glb. Writes EXT_meshopt_compression by hand so node order, names, extras, orphan LOD nodes, skins and morph targets come out exactly as they went in.
// Positions and morph deltas stay float (they carry a 15-bit exponent filter), UVs stay float, normals are 10-bit octahedral-free snorm.
import fs from 'node:fs'; import path from 'node:path'; import { createRequire } from 'node:module'; import { pathToFileURL } from 'node:url';
const req = createRequire(path.join(process.env.VRITRA_NODE, 'x.js')), mo = await import(pathToFileURL(req.resolve('meshoptimizer')).href); await mo.MeshoptEncoder.ready;
const [, , src, out] = process.argv, f = fs.readFileSync(src), jl = f.readUInt32LE(12), g = JSON.parse(f.subarray(20, 20 + jl)), bin = f.subarray(28 + jl), E = mo.MeshoptEncoder;
const SZ = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 }, N = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 }, views = [], chunks = []; let off = 0, raw = 0;
const put = (b) => { const p = -off & 7; if (p) { chunks.push(Buffer.alloc(p)); off += p; } const o = off; chunks.push(b); off += b.length; return o; };
const read = (i) => { const a = g.accessors[i], v = g.bufferViews[a.bufferView], n = N[a.type], T = { 5121: Uint8Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array }[a.componentType], o = (v.byteOffset || 0) + (a.byteOffset || 0), c = Buffer.from(bin.subarray(o, o + a.count * n * SZ[a.componentType])); return new T(c.buffer, c.byteOffset, a.count * n); };
const done = new Map(), acc = []; // rewritten accessors
const emit = (o, data, stride, count, mode, filter, target) => { const u8 = new Uint8Array(data.buffer, data.byteOffset, data.byteLength), c = mode === 'ATTRIBUTES' ? E.encodeGltfBuffer(u8, count, stride, mode) : E.encodeGltfBuffer(u8, count, stride, mode), v = { buffer: 1, byteOffset: raw, byteLength: count * stride, ...(target ? { target } : {}), ...(mode === 'ATTRIBUTES' ? { byteStride: stride } : {}), extensions: { EXT_meshopt_compression: { buffer: 0, byteOffset: put(Buffer.from(c)), byteLength: c.length, byteStride: stride, count, mode, ...(filter ? { filter } : {}) } } }; raw += (count * stride + 7) & ~7; views.push(v); acc.push({ ...o, bufferView: views.length - 1 }); return acc.length - 1; };
const expo = (a, n, bits) => E.encodeFilterExp(a, a.length / n, n * 4, bits, 'SharedVector');
let tv = 0;
for (const m of g.meshes) for (const p of m.primitives) {
  let ix = Uint32Array.from(read(p.indices)); const nv = g.accessors[p.attributes.POSITION].count, [remap, uniq] = E.reorderMesh(ix, true, true); tv += uniq; // reorders ix in place
  const re = (a, n) => { const o = new a.constructor(uniq * n); for (let i = 0; i < nv; i++) { const r = remap[i]; if (r !== 0xffffffff) for (let k = 0; k < n; k++) o[r * n + k] = a[i * n + k]; } return o; };
  const small = uniq < 65536, I = small ? Uint16Array.from(ix) : ix; p.indices = emit({ componentType: small ? 5123 : 5125, count: I.length, type: 'SCALAR' }, I, small ? 2 : 4, I.length, 'TRIANGLES', null, 34963); const at = {};
  for (const [k, i] of Object.entries(p.attributes)) {
    const a = g.accessors[i], n = N[a.type], d = re(read(i), n);
    if (k === 'NORMAL') { const v4 = new Float32Array(uniq * 4); for (let j = 0; j < uniq; j++) { v4[j * 4] = d[j * 3]; v4[j * 4 + 1] = d[j * 3 + 1]; v4[j * 4 + 2] = d[j * 3 + 2]; } const q = E.encodeFilterOct(v4, uniq, 8, 12); at[k] = emit({ componentType: 5122, normalized: true, count: uniq, type: 'VEC3' }, q, 8, uniq, 'ATTRIBUTES', 'OCTAHEDRAL', 34962); }
    else if (a.componentType === 5126) at[k] = emit({ componentType: 5126, count: uniq, type: a.type, ...(a.min ? { min: a.min, max: a.max } : {}) }, expo(d, n, k === 'POSITION' ? 16 : 15), n * 4, uniq, 'ATTRIBUTES', 'EXPONENTIAL', 34962);
    else at[k] = emit({ componentType: a.componentType, ...(a.normalized ? { normalized: true } : {}), count: uniq, type: a.type }, d, n * SZ[a.componentType], uniq, 'ATTRIBUTES', null, 34962);
  }
  p.attributes = at; if (p.targets) p.targets = p.targets.map((t) => { const a = g.accessors[t.POSITION], d = re(read(t.POSITION), 3); for (let i = 0; i < d.length; i++) if (Math.abs(d[i]) < 2e-5) d[i] = 0; return { POSITION: emit({ componentType: 5126, count: uniq, type: 'VEC3', min: a.min, max: a.max }, expo(d, 3, 10), 12, uniq, 'ATTRIBUTES', 'EXPONENTIAL', 34962) }; });
}
const plain = (i) => { const d = read(i), a = g.accessors[i]; views.push({ buffer: 0, byteOffset: put(Buffer.from(d.buffer, d.byteOffset, d.byteLength)), byteLength: d.byteLength }); const { bufferView, byteOffset, ...o } = a; acc.push({ ...o, bufferView: views.length - 1 }); return acc.length - 1; };
for (const s of g.skins || []) s.inverseBindMatrices = plain(s.inverseBindMatrices);
for (const im of g.images || []) { const v = g.bufferViews[im.bufferView]; views.push({ buffer: 0, byteOffset: put(Buffer.from(bin.subarray(v.byteOffset, v.byteOffset + v.byteLength))), byteLength: v.byteLength }); im.bufferView = views.length - 1; }
g.accessors = acc; g.bufferViews = views; const pad = -off & 3; if (pad) { chunks.push(Buffer.alloc(pad)); off += pad; }
g.buffers = [{ byteLength: off }, { byteLength: raw, extensions: { EXT_meshopt_compression: { fallback: true } } }]; for (const k of ['extensionsUsed', 'extensionsRequired']) g[k] = [...new Set([...(g[k] || []), 'EXT_meshopt_compression'])];
let js = Buffer.from(JSON.stringify(g)); js = Buffer.concat([js, Buffer.alloc(-js.length & 3, 32)]); const h = Buffer.alloc(20), h2 = Buffer.alloc(8); h.write('glTF', 0); h.writeUInt32LE(2, 4); h.writeUInt32LE(28 + js.length + off, 8); h.writeUInt32LE(js.length, 12); h.write('JSON', 16); h2.writeUInt32LE(off, 0); h2.write('BIN\0', 4);
fs.writeFileSync(out + '.tmp', Buffer.concat([h, js, h2, ...chunks])); fs.renameSync(out + '.tmp', out); console.log('vertices', tv, 'geometry KB', Math.round((off - (g.images || []).reduce((a, i) => a + views[i.bufferView].byteLength, 0)) / 1024));
