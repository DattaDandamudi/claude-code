// What is inside each GLB, in bytes: images (size, codec, which material slot uses them) and geometry per piece and LOD.
//   node pipeline/size/inspect.mjs assets/models/kit_temple.glb [...] [--geo] [--json]
import fs from 'node:fs'; import zlib from 'node:zlib'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
export function readGlb(f) { const r = fs.readFileSync(f), b = r[0] === 0x1f && r[1] === 0x8b ? zlib.gunzipSync(r) : r, jl = b.readUInt32LE(12); return { j: JSON.parse(b.subarray(20, 20 + jl).toString('utf8')), bin: b.subarray(20 + jl + 8, 20 + jl + 8 + b.readUInt32LE(20 + jl)), bytes: b.length }; }
export function ktxInfo(b) { return b.length > 80 && b.readUInt32LE(0) === 0x58544bab ? { w: b.readUInt32LE(20), h: b.readUInt32LE(24), levels: b.readUInt32LE(40), codec: b.readUInt32LE(44) === 1 ? 'etc1s' : b.readUInt32LE(12) === 0 ? 'uastc' : 'raw' + b.readUInt32LE(12) } : { w: 0, h: 0, levels: 0, codec: b.subarray(0, 4).toString('latin1') }; }
export function imageBytes({ j, bin }, i) { const v = j.bufferViews[j.images[i].bufferView]; return bin.subarray(v.byteOffset || 0, (v.byteOffset || 0) + v.byteLength); }
export function slots(j) { // image index -> ["material.slot"]
  const out = {}; const src = (t) => { const d = j.textures[t], x = d.extensions || {}; return x.KHR_texture_basisu?.source ?? x.EXT_texture_webp?.source ?? d.source; };
  const walk = (m, o, k) => { if (!o || typeof o !== 'object') return; if (Number.isInteger(o.index) && /Texture$/.test(k)) (out[src(o.index)] ||= []).push((m.name || '?') + '.' + k.replace(/Texture$/, '')); for (const q in o) walk(m, o[q], q); };
  for (const m of j.materials || []) { walk(m, m, ''); } return out;
}
const comp = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 }, num = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
export function geometry({ j }) { // bytes per accessor as a share of its (compressed) view
  const A = j.accessors || [], V = j.bufferViews || []; const len = V.map((v) => v.extensions?.EXT_meshopt_compression?.byteLength ?? v.byteLength), use = V.map(() => 0), raw = A.map((a) => a.count * num[a.type] * comp[a.componentType]);
  A.forEach((a, i) => { if (a.bufferView !== undefined) use[a.bufferView] += raw[i]; }); const acc = A.map((a, i) => (a.bufferView === undefined ? 0 : (len[a.bufferView] * raw[i]) / (use[a.bufferView] || 1)));
  const seen = new Set(), rows = []; (j.meshes || []).forEach((m, mi) => { const r = { mesh: m.name || '#' + mi, nodes: (j.nodes || []).filter((n) => n.mesh === mi).map((n) => n.name), tris: 0, verts: 0, bytes: 0, by: {} }; for (const p of m.primitives) { const c = A[p.indices ?? p.attributes.POSITION].count / 3; r.tris += c; r.verts += A[p.attributes.POSITION].count; const add = (k, i) => { if (i === undefined || seen.has(i)) return; seen.add(i); r.bytes += acc[i]; r.by[k] = (r.by[k] || 0) + acc[i]; }; add('index', p.indices); for (const k in p.attributes) add(k, p.attributes[k]); for (const t of p.targets || []) for (const k in t) add('morph', t[k]); } rows.push(r); });
  let anim = 0; for (const a of j.animations || []) for (const s of a.samplers) for (const i of [s.input, s.output]) if (!seen.has(i)) { seen.add(i); anim += acc[i]; } return { rows, anim };
}
if (process.argv[1] === fileURLToPath(import.meta.url)) for (const f of process.argv.slice(2).filter((x) => !x.startsWith('--'))) {
  const g = readGlb(f), s = slots(g.j), kb = (n) => (n / 1024).toFixed(0).padStart(7); let img = 0; console.log(`\n== ${path.basename(f)} ${(g.bytes / 1e6).toFixed(2)} MB  ext ${(g.j.extensionsUsed || []).join(',')}`);
  const list = (g.j.images || []).map((im, i) => { const b = imageBytes(g, i); img += b.length; return [b.length, i, im.name || '', ktxInfo(b)]; }); list.sort((a, b) => b[0] - a[0]); for (const [n, i, name, k] of list) console.log(`${kb(n)} KB  img${i} ${k.w}x${k.h} ${k.codec} L${k.levels}  ${name}  <- ${[...new Set(s[i] || ['UNUSED'])].join(' ')}`);
  const { rows, anim } = geometry(g), tot = rows.reduce((a, r) => a + r.bytes, 0); console.log(`   images ${(img / 1e6).toFixed(2)} MB, geometry ${(tot / 1e6).toFixed(2)} MB, animation ${(anim / 1e6).toFixed(2)} MB, json ${(JSON.stringify(g.j).length / 1e6).toFixed(2)} MB`);
  if (process.argv.includes('--geo')) { rows.sort((a, b) => b.bytes - a.bytes); for (const r of rows.slice(0, 60)) console.log(`${kb(r.bytes)} KB ${Math.round(r.tris).toString().padStart(7)} tris ${String(r.verts).padStart(7)} v  ${r.nodes.slice(0, 2).join(',') || r.mesh}  ${Object.entries(r.by).map(([k, v]) => k + ':' + (v / 1024).toFixed(0)).join(' ')}`); }
}
