"""Atlas, maps, skeleton -> assets/models/boss_<name>.glb.    python pack.py <boss> [qcol qnrm qorm] [orm=2048]
Nodes: boss_<name> > root (UAL skeleton, plus the extra bones) + <name>_LOD0, <name>_LOD1 (skinned, one primitive per material); rigid groups (weapon, shield) hold their own _LOD0/_LOD1 meshes, authored round the origin.
The LOD1 nodes ship with scale 0: code that knows nothing of levels then draws the body once, not twice. To switch: lod1.scale.setScalar(1) once, then toggle .visible."""
import json, struct
from game import *
from PIL import Image
import rig as _rig
KTX = '/opt/tools/ktx/bin/ktx'
def ktx(png, out, kind, q, size=None):
    src = png
    if size: src = out + '.png'; Image.open(png).resize((size, size), Image.BOX).save(src, compress_level=1)
    a = Image.open(src).mode == 'RGBA'; f = ['--format', 'R8G8B8A8_SRGB' if a else 'R8G8B8_SRGB', '--assign-tf', 'srgb', '--assign-primaries', 'bt709'] if kind in ('col', 'emi') else ['--format', 'R8G8B8_UNORM', '--assign-tf', 'linear', '--assign-primaries', 'none'] + (['--normalize'] if kind == 'nrm' else [])
    r = subprocess.run([KTX, 'create', '--generate-mipmap', '--threads', '3', *f, '--encode', 'basis-lz', '--clevel', '2', '--qlevel', str(q), src, out], env={**os.environ, 'LD_LIBRARY_PATH': '/opt/tools/ktx/lib'}, capture_output=True, text=True); assert r.returncode == 0, r.stderr; log(os.path.basename(out), round(os.path.getsize(out) / 1e6, 2), 'MB')
def tex(b, name, kind, q, size=None):
    p = f'{OUT}/{b}_{name}.png'; o = f'{OUT}/{b}_{name}_{q}_{size or 0}.ktx2'
    if stale(o, p): ktx(p, o, kind, q, size)
    return o
class Glb:
    def __init__(s): s.b = bytearray(); s.j = dict(asset=dict(version='2.0', generator='vajra pipeline/bosses'), scene=0, scenes=[dict(nodes=[])], nodes=[], meshes=[], skins=[], materials=[], accessors=[], bufferViews=[], images=[], textures=[], samplers=[dict(magFilter=9729, minFilter=9987, wrapS=10497, wrapT=10497)], extensionsUsed=['KHR_texture_basisu', 'KHR_materials_emissive_strength', 'KHR_mesh_quantization'], extensionsRequired=['KHR_texture_basisu', 'KHR_mesh_quantization']); s.mats = {}
    def view(s, data, **k):
        while len(s.b) % 4: s.b.append(0)
        s.j['bufferViews'].append(dict(buffer=0, byteOffset=len(s.b), byteLength=len(data), **k)); s.b += data; return len(s.j['bufferViews']) - 1
    def acc(s, A, norm=False, mm=False, vertex=True):
        ty = {1: 'SCALAR', 2: 'VEC2', 3: 'VEC3', 4: 'VEC4', 16: 'MAT4'}[1 if A.ndim == 1 else A.shape[1]]; ct = {'float32': 5126, 'uint32': 5125, 'uint16': 5123, 'int16': 5122, 'uint8': 5121, 'int8': 5120}[A.dtype.name]; a = dict(componentType=ct, count=len(A), type=ty); B = A
        if vertex and A.ndim == 2 and A.shape[1] * A.itemsize % 4: B = np.zeros((len(A), -(-A.shape[1] * A.itemsize // 4) * 4 // A.itemsize), A.dtype); B[:, :A.shape[1]] = A
        a['bufferView'] = s.view(B.tobytes(), **(dict(byteStride=B.shape[1] * B.itemsize, target=34962) if vertex and A.ndim == 2 else dict(target=34963) if vertex else {}))
        if mm: a |= dict(min=np.atleast_1d(A.min(0)).tolist(), max=np.atleast_1d(A.max(0)).tolist())
        if norm: a['normalized'] = True
        s.j['accessors'].append(a); return len(s.j['accessors']) - 1
    def prim(s, V, N, UV, I, mat, W=None, col=None, uvf=False):
        u, inv = np.unique(I, return_inverse=True); at = dict(POSITION=s.acc(V[u].astype(np.float32), mm=True), NORMAL=s.acc(np.round(np.clip(N[u], -1, 1) * 127).astype(np.int8), True), TEXCOORD_0=s.acc(UV[u].astype(np.float32)) if uvf else s.acc(np.round(np.clip(UV[u], 0, 1) * 65535).astype(np.uint16), True))
        if col is not None: at['COLOR_0'] = s.acc(np.round(np.clip(col[u], 0, 1) * 255).astype(np.uint8), True)
        if W is not None: w = W[u]; j = np.argsort(-w, 1)[:, :4]; w = np.take_along_axis(w, j, 1); w = w / w.sum(1, keepdims=True); w8 = np.round(w * 255).astype(int); w8[:, 0] += 255 - w8.sum(1); at |= dict(JOINTS_0=s.acc(np.where(w8 > 0, j, 0).astype(np.uint8)), WEIGHTS_0=s.acc(w8.astype(np.uint8), True))
        return dict(attributes=at, indices=s.acc(inv.reshape(-1).astype(np.uint32)), material=mat)
    def node(s, **k): s.j['nodes'].append(k); return len(s.j['nodes']) - 1
    def mesh(s, name, prims): s.j['meshes'].append(dict(name=name, primitives=prims)); return len(s.j['meshes']) - 1
    def image(s, path, name): s.j['images'].append(dict(mimeType='image/ktx2', bufferView=s.view(open(path, 'rb').read()), name=name)); s.j['textures'].append(dict(sampler=0, name=name, extensions=dict(KHR_texture_basisu=dict(source=len(s.j['images']) - 1)))); return len(s.j['textures']) - 1
    def mat(s, name, **k):
        if name not in s.mats: s.j['materials'].append(dict(name=name, **k)); s.mats[name] = len(s.j['materials']) - 1
        return s.mats[name]
    def save(s, p):
        while len(s.b) % 4: s.b.append(0)
        s.j['buffers'] = [dict(byteLength=len(s.b))]; j = json.dumps({k: v for k, v in s.j.items() if v != []}, separators=(',', ':')).encode(); j += b' ' * (-len(j) % 4); open(p, 'wb').write(struct.pack('<III', 0x46546C67, 2, 28 + len(j) + len(s.b)) + struct.pack('<II', len(j), 0x4E4F534A) + j + struct.pack('<II', len(s.b), 0x004E4942) + bytes(s.b))
def pbr(g, b, name, q, orm=2048, **k):
    """a textured material: 'body' is the atlas, 'body1' the far one, anything else <boss>_<name>_{col,nrm,orm}.png"""
    f = (lambda n: n + name[4:]) if name.startswith('body') else (lambda n: f'{name}_{n}'); i = [g.image(tex(b, f(n), kd, qq, sz), f'{b}_{f(n)}') for n, kd, qq, sz in (('col', 'col', q[0], None), ('nrm', 'nrm', q[1], None), ('orm', 'orm', q[2], orm if name == 'body' else None))]; return dict(pbrMetallicRoughness=dict(baseColorTexture=dict(index=i[0]), metallicRoughnessTexture=dict(index=i[2]), metallicFactor=1., roughnessFactor=1.), normalTexture=dict(index=i[1]), occlusionTexture=dict(index=i[2]), **k)
LV = (dict(extras=dict(rtPriority=3)), dict(scale=[0., 0., 0.]))
def build(b, q=(128, 150, 96), orm=2048):
    m = src(b); R, p0 = assemble(b); _, p1 = assemble(b, lod=1); P = (p0, p1); g = Glb(); nb = len(R.names); glow = {}; ids = []
    for i, nm in enumerate(R.names): t, r = R.local(i); ids.append(g.node(name=nm, translation=[round(float(x), 7) for x in t], rotation=[round(float(x), 7) for x in r]))
    for i, p in enumerate(R.par):
        if p >= 0: g.j['nodes'][ids[p]].setdefault('children', []).append(ids[i])
    ibm = np.array([np.linalg.inv(x).T.reshape(-1) for x in R.bind()], np.float32); g.j['skins'].append(dict(joints=ids, skeleton=ids[0], inverseBindMatrices=g.acc(ibm, vertex=False)))
    def material(k):
        if k in g.mats: return g.mats[k]
        if k in ('body', 'body1'):
            x = {}
            if hasattr(m, 'EMIT'): x = dict(emissiveFactor=list(m.EMIT[0]), emissiveTexture=dict(index=g.image(tex(b, 'emi' + k[4:], 'emi', 150, 2048 if k == 'body' else None), f'{b}_emi{k[4:]}')), extensions=dict(KHR_materials_emissive_strength=dict(emissiveStrength=m.EMIT[1])))
            i = g.mat(getattr(m, 'MATERIAL', f'{b}_body') + ('_far' if k == 'body1' else ''), **pbr(g, b, k, q, orm), **x); g.mats[k] = i; return i
        if k.startswith('M_'): return g.mat(k, pbrMetallicRoughness=dict(baseColorFactor=[.25, .16, .08, 1], metallicFactor=1., roughnessFactor=.45))
        if k in m.GLOW:
            c, e, bc = m.GLOW[k]; d = dict(pbrMetallicRoughness=dict(baseColorFactor=[*bc, 1], metallicFactor=0., roughnessFactor=.6), emissiveFactor=list(c), extensions=dict(KHR_materials_emissive_strength=dict(emissiveStrength=e))); p = m.GLOWTEX.get(k)
            if p: glow.setdefault(p, None); glow[p] = g.image(tex(b, p, 'emi', 190), f'{b}_{p}') if glow[p] is None else glow[p]; d['emissiveTexture'] = dict(index=glow[p])
            return g.mat(k, **d)
        return g.mat(k, **pbr(g, b, k, q), **m.MATX.get(k, {}))
    def group(sel, skin):
        by = {}; pr = []; n = 0
        for x in sel: by.setdefault(x.get('mat', 'body'), []).append(x)
        for k in sorted(by, key=lambda k: (not k.startswith('body'), k)):
            L = by[k]; c = np.cumsum([0] + [len(x['V']) for x in L]); I = np.concatenate([x['I'] + o for x, o in zip(L, c)]); W = None; n += len(I)
            if skin:
                W = np.zeros((c[-1], nb), np.float32)
                for x, o in zip(L, c):
                    if x.get('W') is not None: W[o:o + len(x['V'])] = x['W']
                    else: W[o:o + len(x['V']), R.ix[x['bone']]] = 1
            f = k.startswith('M_') or k in getattr(m, 'TILED', ()); col = None
            if k.startswith('M_'): col = np.tile([1., .25, 0, 1], (c[-1], 1))
            pr.append(g.prim(np.concatenate([x['V'] for x in L]), np.concatenate([x['N'] for x in L]), np.concatenate([x['UV'] for x in L]), I, material(k), W, col, f))
        return pr, n
    rigid = getattr(m, 'RIGID', {}); top = [ids[0]]; rep = []
    for l in (0, 1): pr, n = group([x for x in P[l] if x.get('bone') not in rigid], True); nm = f'{b}_LOD{l}'; top.append(g.node(name=nm, mesh=g.mesh(nm, pr), skin=0, **LV[l])); rep.append([nm, n])
    for k, (bone, M) in rigid.items():
        kids = []
        for l in (0, 1): pr, n = group([x for x in P[l] if x.get('bone') == k], False); nm = f'{"halberd" if k == "weapon" else k}_LOD{l}'; kids.append(g.node(name=nm, mesh=g.mesh(nm, pr), **LV[l])); rep.append([nm, n])
        L = np.linalg.inv(R.bind()[R.ix[bone]]) @ M(R); g.j['nodes'][ids[R.ix[bone]]].setdefault('children', []).append(g.node(name=k, children=kids, translation=[float(v) for v in L[:3, 3]], rotation=[float(v) for v in _rig.mq(L[:3, :3])]))
    g.j['scenes'][0]['nodes'] = [g.node(name=f'boss_{b}', children=top, extras=dict(hipScale=round(R.hipScale, 5), height=m.HEIGHT))]; raw, out = f'{OUT}/{b}.raw.glb', f'{ROOT}/assets/models/boss_{b}.glb'; g.save(raw); r = subprocess.run(['node', f'{HERE}/meshopt.mjs', raw, f'{OUT}/{b}.glb'], capture_output=True, text=True, env={**os.environ, 'BOSS_NODE': NODE}); assert r.returncode == 0, r.stderr[-900:]; import shutil; shutil.copyfile(f'{OUT}/{b}.glb', out); log(rep, 'materials', [x['name'] for x in g.j['materials']], r.stdout.strip(), 'images', round(sum(g.j['bufferViews'][i['bufferView']]['byteLength'] for i in g.j['images']) / 1e6, 2), round(os.path.getsize(out) / 1e6, 2), 'MB')
if __name__ == '__main__': b, *a = sys.argv[1:]; kw = dict(x.split('=') for x in a if '=' in x); a = [int(x) for x in a if '=' not in x]; build(b, tuple(a) if len(a) == 3 else (128, 150, 96), int(kw.get('orm', 2048)))
