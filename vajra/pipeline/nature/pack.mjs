// pieces -> GLB: KTX2 textures, meshopt, node and material extras.
import { core, ext, fn, mo } from './deps.mjs'; import { ktx2, meanLinear } from './tex.mjs'; import fs from 'node:fs';
const { Document, NodeIO } = core;
/** pieces: [{name, lods:[[{mesh,mat}]], col?, extras}]   mats: {id:{col:{im,q,ref}, nrm:{im,q}, arm:{im,q}, rough, scale, side2, mask, extras}} */
export async function pack(pieces, mats, out) {
  const doc = new Document(), buf = doc.createBuffer(), scene = doc.createScene('nature'), basis = doc.createExtension(ext.KHRTextureBasisu).setRequired(true); void basis; const TM = {}, sum = { tex: 0, texBy: {} };
  for (const id in mats) { const m = mats[id], al = m.col?.im.n === 4 ? Uint8Array.from({ length: m.col.im.w * m.col.im.h }, (_, i) => (m.col.im.d[i * 4 + 3] > 127 ? 1 : 0)) : null; m.extras = { ...m.extras, patch: m.extras.vj, rtColor: meanLinear(m.col.im, al).map((x) => +x.toFixed(3)) }; const M = doc.createMaterial(id).setRoughnessFactor(m.rough ?? 1).setMetallicFactor(m.arm ? 1 : 0).setDoubleSided(!!m.side2).setExtras(m.extras || {}); if (m.mask) M.setAlphaMode('MASK').setAlphaCutoff(m.mask); if (m.tint) M.setBaseColorFactor([...m.tint, 1]);
    const T = async (k, kind) => { if (!m[k]) return null; const d = await ktx2(m[k].im, kind, m[k].q, m.mask || 0.5); sum.tex += d.length; sum.texBy[id + '.' + k] = `${m[k].im.w}x${m[k].im.h} ${(d.length / 1024) | 0}K`; return doc.createTexture(`${id}_${k}`).setMimeType('image/ktx2').setImage(new Uint8Array(d)).setURI(`${id}_${k}.ktx2`); };
    const c = await T('col', 'col'), n = await T('nrm', 'nrm'), a = await T('arm', 'arm'); if (c) M.setBaseColorTexture(c); if (n) M.setNormalTexture(n).setNormalScale(m.scale ?? 1); if (a) { M.setMetallicRoughnessTexture(a).setOcclusionTexture(a); } TM[id] = M; }
  const A = (arr, type, norm) => doc.createAccessor().setBuffer(buf).setType(type).setArray(arr).setNormalized(!!norm); const stat = [];
  for (const p of pieces) {
    const root = doc.createNode(p.name); scene.addChild(root); const L = [];
    p.lods.forEach((parts, i) => { const node = doc.createNode(`${p.name}_LOD${i}`), M = doc.createMesh(`${p.name}_LOD${i}`); let n = 0;
      for (const { mesh: m, mat } of parts) { if (!m.idx.length) continue; const nv = m.pos.length / 3, col = new Uint8Array(nv * 4); for (let k = 0; k < nv * 4; k++) col[k] = Math.round(Math.max(0, Math.min(1, m.col ? m.col[k] : k % 4 === 0 ? 1 : 0)) * 255);
        const pr = doc.createPrimitive().setIndices(A(nv > 65535 ? m.idx : Uint16Array.from(m.idx), 'SCALAR')).setAttribute('POSITION', A(m.pos, 'VEC3')).setAttribute('NORMAL', A(m.nrm, 'VEC3')).setAttribute('TEXCOORD_0', A(m.uv, 'VEC2')).setAttribute('COLOR_0', A(col, 'VEC4', true)).setMaterial(TM[mat]); M.addPrimitive(pr); n += m.idx.length / 3; }
      node.setMesh(M); root.addChild(node); L.push(n); });
    if (p.col) { const M = doc.createMesh(p.name + '_COL').addPrimitive(doc.createPrimitive().setIndices(A(Uint16Array.from(p.col.idx), 'SCALAR')).setAttribute('POSITION', A(p.col.pos, 'VEC3'))); root.addChild(doc.createNode(p.name + '_COL').setMesh(M)); }
    const b = [[1e9, 1e9, 1e9], [-1e9, -1e9, -1e9]]; for (const { mesh: m } of p.lods[0]) for (let i = 0; i < m.pos.length; i++) { b[0][i % 3] = Math.min(b[0][i % 3], m.pos[i]); b[1][i % 3] = Math.max(b[1][i % 3], m.pos[i]); } const r = (x) => +x.toFixed(2);
    const ex = { size: [r(b[1][0] - b[0][0]), r(b[1][1]), r(b[1][2] - b[0][2])], sink: r(Math.max(0, -b[0][1])), min: b[0].map(r), max: b[1].map(r), tris: L, colTris: p.col ? p.col.idx.length / 3 : 0, ...p.extras }; root.setExtras(ex); stat.push([p.name, ex.size.join('x'), 'sink ' + ex.sink, L.join('/'), 'col ' + ex.colTris]);
  }
  await doc.transform(fn.weld(), fn.reorder({ encoder: mo.MeshoptEncoder, target: 'size' }), fn.quantize({ quantizePosition: 14, quantizeNormal: 10, quantizeTexcoord: 13, quantizeColor: 8, quantizationVolume: 'mesh' }));
  doc.createExtension(ext.EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: ext.EXTMeshoptCompression.EncoderMethod.FILTER });
  const io = new NodeIO().registerExtensions(ext.ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': mo.MeshoptEncoder, 'meshopt.decoder': mo.MeshoptDecoder }); const bin = await io.writeBinary(doc); fs.writeFileSync(out, bin);
  for (const s of stat) console.log(s.map((x, i) => String(x).padEnd([17, 18, 11, 20, 8][i])).join(' ')); console.log(Object.entries(sum.texBy).map((x) => x.join(' ')).join('\n')); console.log(`${out}: ${(bin.length / 1e6).toFixed(2)} MB, textures ${(sum.tex / 1e6).toFixed(2)} MB, geometry ${((bin.length - sum.tex) / 1e6).toFixed(2)} MB`);
}
