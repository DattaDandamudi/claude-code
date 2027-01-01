"""npz cache -> kit_temple.glb. Writes a plain GLB (named nodes, empties, COLOR_0, UV with glTF's v down) and compresses it with gltfpack."""
import sys, os, json, struct, subprocess; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np, registry
from build import OUT
ROOT = os.path.abspath(os.path.dirname(os.path.abspath(__file__)) + '/../..')
PBR = {'M_ghee_oil': ((.62, .36, .05, 1), 0., .08, None), 'M_soot_wick': ((.045, .035, .03, 1), 0., .95, None), 'M_slag_molten': ((.10, .05, .03, 1), 0., .7, (1., .26, .03))}
try: LIB = json.load(open(ROOT + '/assets/textures/materials.json'))['materials']
except OSError: LIB = {}
def write(names, path):
    J = dict(asset=dict(version='2.0', generator='vajra kit_temple'), scene=0, scenes=[dict(name='kit_temple', nodes=[])], nodes=[], meshes=[], materials=[], accessors=[], bufferViews=[], buffers=[]); B = bytearray(); mats = {}
    def acc(a, typ, target, norm=False):
        ct = {'float32': 5126, 'uint8': 5121, 'uint32': 5125, 'uint16': 5123}[a.dtype.name]
        while len(B) % 4: B.append(0)
        raw = a.tobytes(); J['bufferViews'].append(dict(buffer=0, byteOffset=len(B), byteLength=len(raw), target=target)); B.extend(raw); d = dict(bufferView=len(J['bufferViews']) - 1, componentType=ct, count=len(a) if typ != 'SCALAR' else a.size, type=typ)
        if norm: d['normalized'] = True
        if typ == 'VEC3' and ct == 5126 and target == 34962: d['min'], d['max'] = a.min(0).tolist(), a.max(0).tolist()
        J['accessors'].append(d); return len(J['accessors']) - 1
    def mat(n):
        if n not in mats:
            if n in PBR: c, me, ro, em = PBR[n]
            else: q = LIB.get(n[2:], {}).get('avg', dict(col=[.4, .35, .3], rough=.8, metal=0.)); c, me, ro, em = (*q['col'], 1), q['metal'], q['rough'], None
            d = dict(name=n, pbrMetallicRoughness=dict(baseColorFactor=[float(x) for x in c], metallicFactor=float(me), roughnessFactor=float(ro)))
            if em: d['emissiveFactor'] = list(em); d['extensions'] = {'KHR_materials_emissive_strength': dict(emissiveStrength=6.0)}; J['extensionsUsed'] = ['KHR_materials_emissive_strength']
            mats[n] = len(J['materials']); J['materials'].append(d)
        return mats[n]
    def node(**k): J['nodes'].append(k); return len(J['nodes']) - 1
    st = {}
    for n in names:
        D = np.load(f'{OUT}/{n}.npz'); kids = []; st[n] = []
        for l in (0, 1, 2):
            pr = []; T = 0
            for i, m in enumerate(D[f'L{l}_m']):
                a = {k: D[f'L{l}_{i}_{k}'] for k in ('pos', 'nrm', 'uv', 'col', 'idx')}; T += len(a['idx']); uv = a['uv'].astype(np.float32).copy(); uv[:, 1] = 1 - uv[:, 1]; uv -= np.floor(uv.mean(0)) if not str(m).startswith('M_trim') else np.array([np.floor(uv[:, 0].mean()), 0]) # keep numbers small, whole tiles only
                N = a['nrm']; N = N / np.maximum(1e-9, np.linalg.norm(N, axis=1, keepdims=True))
                pr.append(dict(attributes=dict(POSITION=acc(a['pos'].astype(np.float32), 'VEC3', 34962), NORMAL=acc(N.astype(np.float32), 'VEC3', 34962), TEXCOORD_0=acc(uv.astype(np.float32), 'VEC2', 34962), COLOR_0=acc(np.round(np.clip(a['col'], 0, 1) * 255).astype(np.uint8), 'VEC4', 34962, True)), indices=acc(a['idx'].astype(np.uint32).ravel(), 'SCALAR', 34963), material=mat(str(m)), mode=4))
            J['meshes'].append(dict(name=f'{n}_LOD{l}', primitives=pr)); kids.append(node(name=f'{n}_LOD{l}', mesh=len(J['meshes']) - 1)); st[n].append(T)
        c = D['C_pos'], D['C_idx']; J['meshes'].append(dict(name=f'{n}_COL', primitives=[dict(attributes=dict(POSITION=acc(c[0], 'VEC3', 34962)), indices=acc(c[1].ravel(), 'SCALAR', 34963), material=mat('collider'), mode=4)])); kids.append(node(name=f'{n}_COL', mesh=len(J['meshes']) - 1)); st[n].append(len(c[1]))
        for k, p in json.loads(str(D['E'])).items(): kids.append(node(name=f'{n}.{k}', translation=[float(x) for x in p]))
        J['scenes'][0]['nodes'].append(node(name=n, children=kids))
    while len(B) % 4: B.append(0)
    J['buffers'] = [dict(byteLength=len(B))]; js = json.dumps(J, separators=(',', ':')).encode(); js += b' ' * (-len(js) % 4)
    open(path, 'wb').write(struct.pack('<III', 0x46546C67, 2, 28 + len(js) + len(B)) + struct.pack('<II', len(js), 0x4E4F534A) + js + struct.pack('<II', len(B), 0x004E4942) + bytes(B)); return st
if __name__ == '__main__':
    out = sys.argv[1] if len(sys.argv) > 1 else ROOT + '/assets/models/kit_temple.glb'; names = [n for n in registry.ORDER if os.path.exists(f'{OUT}/{n}.npz')]; miss = [n for n in registry.ORDER if n not in names]; raw = OUT + '/kit_temple_raw.glb'; st = write(names, raw)
    if miss: print('MISSING', miss)
    print(f'raw {os.path.getsize(raw) / 1e6:.1f} MB', {k: sum(v[i] for v in st.values()) for i, k in enumerate(('LOD0', 'LOD1', 'LOD2', 'COL'))}); json.dump(st, open(OUT + '/stats.json', 'w'))
    tmp = out + '.tmp.glb'; subprocess.run(['npx', '--no-install', 'gltfpack', '-i', raw, '-o', tmp, '-cc', '-kn', '-km', '-ke', '-kv', '-vtf', '-vp', '14', '-vpf', '-vn', '8', '-vt', '13', '-vc', '8'], check=True, cwd=ROOT); os.replace(tmp, out); print(f'{out} {os.path.getsize(out) / 1e6:.2f} MB')
