"""Atlas + maps + skeleton -> assets/models/enemy_<name>.glb.    python pack.py <husk|brute|spitter> [qcol qnrm qarm]
Nodes: enemy_<name> > root (skeleton, UAL names) + <name>_LOD0..2 (skinned), var_a|b|c and weapon (groups of _LOD meshes, on their bone or skinned).
Attributes: POSITION NORMAL TEXCOORD_0 JOINTS_0 WEIGHTS_0, COLOR_0 white, COLOR_1.r = crumble order (0 falls first, 1 last)."""
import sys, os, json, struct, subprocess, importlib
from make import *
KTX = '/opt/tools/ktx/bin/ktx'
def ktx(png, out, kind, q, size=None):
    from PIL import Image
    src = png
    if size: src = out + '.png'; Image.open(png).resize((size, size), Image.BOX).save(src, compress_level=1)
    f = ['--format', 'R8G8B8_SRGB', '--assign-tf', 'srgb', '--assign-primaries', 'bt709'] if kind in ('col', 'emi') else ['--format', 'R8G8B8_UNORM', '--assign-tf', 'linear', '--assign-primaries', 'none'] + (['--normalize'] if kind == 'nrm' else [])
    e = ['--encode', 'uastc', '--uastc-quality', '1', '--uastc-rdo', '--uastc-rdo-l', str(-q), '--zstd', '18'] if q < 0 else ['--encode', 'basis-lz', '--clevel', '2', '--qlevel', str(q)]
    r = subprocess.run([KTX, 'create', '--generate-mipmap', '--threads', '3', *f, *e, src, out], env={**os.environ, 'LD_LIBRARY_PATH': '/opt/tools/ktx/lib'}, capture_output=True, text=True); assert r.returncode == 0, r.stderr; log(os.path.basename(out), round(os.path.getsize(out) / 1e6, 2), 'MB')
class Glb:
    def __init__(s): s.b = bytearray(); s.j = dict(asset=dict(version='2.0', generator='vajra pipeline/enemies'), scene=0, scenes=[dict(nodes=[])], nodes=[], meshes=[], skins=[], animations=[], materials=[], accessors=[], bufferViews=[], images=[], textures=[], samplers=[dict(magFilter=9729, minFilter=9987, wrapS=10497, wrapT=10497)], extensionsUsed=['KHR_texture_basisu', 'KHR_materials_emissive_strength', 'KHR_mesh_quantization'], extensionsRequired=['KHR_texture_basisu', 'KHR_mesh_quantization'])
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
    def prim(s, q, mat):
        u, inv = np.unique(q['I'], return_inverse=True); c = np.zeros((len(u), 4), np.uint8); c[:, 0] = np.round(q['crumble'][u] * 255); c[:, 3] = 255; at = dict(POSITION=s.acc(q['V'][u].astype(np.float32), mm=True), NORMAL=s.acc(np.round(q['N'][u] * 127).astype(np.int8), True), TEXCOORD_0=s.acc(np.round(np.clip(q['UV'][u], 0, 1) * 65535).astype(np.uint16), True), COLOR_0=s.acc(np.full((len(u), 4), 255, np.uint8), True), COLOR_1=s.acc(c, True))
        if q.get('W') is not None:
            W = q['W'][u]; j = np.argsort(-W, 1)[:, :4]; w = np.take_along_axis(W, j, 1); w /= w.sum(1, keepdims=True); w8 = np.round(w * 255).astype(int); w8[:, 0] += 255 - w8.sum(1); at |= dict(JOINTS_0=s.acc(np.where(w8 > 0, j, 0).astype(np.uint8)), WEIGHTS_0=s.acc(w8.astype(np.uint8), True))
        return dict(attributes=at, indices=s.acc(inv.reshape(-1).astype(np.uint32)), material=mat)
    def node(s, **k): s.j['nodes'].append(k); return len(s.j['nodes']) - 1
    def mesh(s, name, prims): s.j['meshes'].append(dict(name=name, primitives=prims)); return len(s.j['meshes']) - 1
    def image(s, path, name): s.j['images'].append(dict(mimeType='image/ktx2', bufferView=s.view(open(path, 'rb').read()), name=name)); s.j['textures'].append(dict(sampler=0, name=name, extensions=dict(KHR_texture_basisu=dict(source=len(s.j['images']) - 1)))); return len(s.j['textures']) - 1
    def save(s, p):
        while len(s.b) % 4: s.b.append(0)
        s.j['buffers'] = [dict(byteLength=len(s.b))]; j = json.dumps({k: v for k, v in s.j.items() if v != []}, separators=(',', ':')).encode(); j += b' ' * (-len(j) % 4); open(p, 'wb').write(struct.pack('<III', 0x46546C67, 2, 28 + len(j) + len(s.b)) + struct.pack('<II', len(j), 0x4E4F534A) + j + struct.pack('<II', len(s.b), 0x004E4942) + bytes(s.b))
def two_sided(q, t):
    """Give a cloth its underside: the same charts, seen from behind."""
    k = len(q['V']); N = q['N']; return {**q, 'V': np.concatenate([q['V'] + N * t / 2, q['V'] - N * t / 2]), 'N': np.concatenate([N, -N]), 'UV': np.concatenate([q['UV']] * 2), 'W': None if q['W'] is None else np.concatenate([q['W']] * 2), 'crumble': np.concatenate([q['crumble']] * 2), 'I': [np.concatenate([i, i[:, ::-1] + k]) for i in q['I']]}
def stout(V, N, t):
    """No twig thinner than t: where the far side is closer than that, both sides step back."""
    from scipy.spatial import cKDTree
    d, j = cKDTree(V).query(V, k=48); d = np.where((N[j] * N[:, None]).sum(2) < -.4, d, t).min(1); d = np.minimum(d, t); d = (d[j[:, :8]]).mean(1); return V + N * ((t - d) * .5)[:, None]
def game(n):
    """Every part with weights, crumble order and LOD index lists -> dict part -> merged arrays."""
    m = importlib.import_module(n); A = np.load(f'{OUT}/{n}.atlas.npz'); P = {}
    for i in range(int(A['n'])):
        p, kind = str(A[f'part{i}']), int(A[f'kind{i}']); c = m.PARTS[p]; V = A[f'V{i}'].astype(float); W = None if c.get('bone') else m.weights(p, kind, V, A[f'st{i}']); q = dict(V=V, N=A[f'N{i}'].astype(float), UV=A[f'UV{i}'], W=W, crumble=np.clip(m.crumble(p, kind, V, A[f'st{i}']), 0, 1), I=[A[f'I{i}_{l}'].astype(np.int64) for l in range(3)])
        if kind < 0: q['I'] = [x[solid(V, x, c.get('least', 16 if l == 0 else 4))] for l, x in enumerate(q['I'])]
        if c.get('stout'): q['V'] = stout(V, q['N'], c['stout'])
        P.setdefault(p, []).append(two_sided(q, c.get('thick', .0016)) if (0 <= kind < 100 or c.get('two')) else q)
    out = {}
    for p, L in P.items(): k = np.cumsum([0] + [len(q['V']) for q in L]); out[p] = dict(**{x: np.concatenate([q[x] for q in L]) for x in ('V', 'N', 'UV', 'crumble')}, W=None if L[0]['W'] is None else np.concatenate([q['W'] for q in L]), I=[np.concatenate([q['I'][l] + o for q, o in zip(L, k)]) for l in range(3)])
    fp = f'{OUT}/{n}.far.npz'
    if os.path.exists(fp) and os.path.getmtime(fp) > os.path.getmtime(f'{OUT}/{n}.atlas.npz'):
        A = np.load(fp); P = {}
        for i in range(int(A['n'])):
            p, kind = str(A[f'part{i}']), int(A[f'kind{i}']); c = m.PARTS[p]; V = A[f'V{i}'].astype(float); x = A[f'st{i}']; q = dict(V=V, N=A[f'N{i}'].astype(float), UV=A[f'UV{i}'], W=None if c.get('bone') else m.weights(p, kind, V, x), crumble=np.clip(m.crumble(p, kind, V, x), 0, 1), I=[A[f'I{i}'].astype(np.int64)]); P.setdefault(p, []).append(two_sided(q, c.get('thick', .0016)) if (0 <= kind < 100 or c.get('two')) else q)
        for p, L in P.items(): k = np.cumsum([0] + [len(q['V']) for q in L]); out[p]['far'] = dict(**{x: np.concatenate([q[x] for q in L]) for x in ('V', 'N', 'UV', 'crumble')}, W=None if L[0]['W'] is None else np.concatenate([q['W'] for q in L]), I=np.concatenate([q['I'][0] + o for q, o in zip(L, k)]))
    return m, out
def skeleton(g, names, par, local, **root):
    ids = {}; kids = {i: [] for i in range(len(names))}; [kids[p].append(i) for i, p in enumerate(par) if p >= 0]
    for i, nm in enumerate(names): t, q = local(i); ids[i] = g.node(name=nm, translation=[round(float(x), 7) for x in t], rotation=[round(float(x), 7) for x in q])
    for i, k in kids.items():
        if k: g.j['nodes'][ids[i]]['children'] = [ids[x] for x in k]
    return ids
def material(g, n, tex, strength, tag=''): s = [g.image(tex[k], f'{n}{tag}_{k}') for k in ('col', 'nrm', 'arm', 'emi')]; g.j['materials'].append(dict(name=f'enemy_{n}{tag}', pbrMetallicRoughness=dict(baseColorTexture=dict(index=s[0]), metallicRoughnessTexture=dict(index=s[2]), metallicFactor=1, roughnessFactor=1), normalTexture=dict(index=s[1]), occlusionTexture=dict(index=s[2]), emissiveTexture=dict(index=s[3]), emissiveFactor=[1, 1, 1], extensions=dict(KHR_materials_emissive_strength=dict(emissiveStrength=strength)))); return len(g.j['materials']) - 1
def textures(n, q, tag=''):
    tex = {}
    for k, qq in zip(('col', 'nrm', 'arm', 'emi'), q):
        p = f'{OUT}/{n}{tag}_{k}'; o = f'{p}_{qq}.ktx2'
        if not os.path.exists(o) or os.path.getmtime(o) < os.path.getmtime(p + '.png'): ktx(p + '.png', o, k, qq)
        tex[k] = o
    return tex
def finish(g, n, out=None):
    raw, tmp, out = f'{OUT}/{n}.raw.glb', f'{OUT}/{n}.glb', out or f'{ROOT}/assets/models/enemy_{n}.glb'; g.save(raw); r = subprocess.run(['node', f'{HERE}/meshopt.mjs', raw, tmp], capture_output=True, text=True, env={**os.environ, 'ENEMY_NODE': NODE}); log(r.stdout.strip(), r.stderr[-800:]); assert r.returncode == 0; import shutil; shutil.copy(tmp, out); log(out, round(os.path.getsize(out) / 1e6, 2), 'MB')
def build(n, q=(190, 230, 140, 130)):
    m, P = game(n); r = m.RIG; SZ = getattr(m, 'SIZE', 1.); g = Glb(); tex = textures(n, q); mat = material(g, n, tex, getattr(m, 'EMIT', 6)); mat2 = material(g, n, textures(n, (170, 190, 130, 150), '_far'), getattr(m, 'EMIT', 6), '_far') if 'far' in P['body'] else mat; ids = skeleton(g, r.names, r.par, lambda i: (r.local(i)[0] * SZ, r.local(i)[1])); bind = [rig_M4(r, i, SZ) for i in range(len(r.names))]; ibm = np.array([np.linalg.inv(b).T.reshape(-1) for b in bind], np.float32); g.j['skins'].append(dict(name=f'{n}_skin', joints=[ids[i] for i in range(len(ids))], skeleton=ids[0], inverseBindMatrices=g.acc(ibm, vertex=False))); top = [ids[0]]; rep = []
    for p, x in P.items():
        bone = m.PARTS[p].get('bone'); kids = []; M = None; row = [p]
        if bone:
            b = bind[r.ix[bone]]
            if p == 'weapon': R, t = m.GRIP; L = np.linalg.inv(b) @ np.block([[R, np.reshape(t, (3, 1)) * SZ], [np.zeros((1, 3)), np.ones((1, 1))]])
            else: L = np.linalg.inv(b)
            from rig import mq; M = dict(translation=[float(v) for v in L[:3, 3]], rotation=[float(v) for v in mq(L[:3, :3])])
        for l in range(3): y = x['far'] if l == 2 and 'far' in x else {**x, 'I': x['I'][l]}; x['I'][l] = y['I']; pr = g.prim({**y, 'V': y['V'] * SZ}, mat2 if y is x.get('far') else mat); nm = f'{n if p == "body" else p}_LOD{l}'; kids.append(g.node(name=nm, mesh=g.mesh(nm, [pr]), **({} if bone else {'skin': 0}))); row.append(len(x['I'][l]))
        rep.append(row)
        if p == 'body': top += kids
        else:
            k = g.node(name=p, children=kids, **(M or {})); top.append(k) if not bone else g.j['nodes'][ids[r.ix[bone]]].setdefault('children', []).append(k)
    g.j['scenes'][0]['nodes'] = [g.node(name=f'enemy_{n}', children=top, extras=dict(hipScale=round(r.hipScale * SZ, 5), height=float(m.HEIGHT)))]; log(rep, 'sum', [sum(x[k] for x in rep) for k in (1, 2, 3)]); finish(g, n); np.savez(f'{OUT}/{n}.game.npz', parts=np.array(list(P)), **{f'{p}_{k}': v for p, x in P.items() for k, v in x.items() if k not in ('I', 'far') and v is not None}, **{f'{p}_I{l}': x['I'][l] for p, x in P.items() for l in range(3)}, **{f'{p}_far_{k}': v for p, x in P.items() if 'far' in x for k, v in x['far'].items() if v is not None})
def rig_M4(r, i, k=1.): from rig import M4; return M4(r.restR[i], np.asarray(r.restP[i]) * k)
if __name__ == '__main__': a = sys.argv[1:]; n = a[0]; (importlib.import_module(n).pack if n == 'spitter' else build)(*([] if n == 'spitter' else [n]), *([tuple(int(x) for x in a[1:5])] if len(a) > 4 else []))
