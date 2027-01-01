"""Plain GLB writer, KTX2 encoder and the meshopt pass."""
import os, json, struct, subprocess, numpy as np
from PIL import Image
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(os.path.dirname(HERE)); OUT = os.environ.get('VRITRA_OUT', '/tmp/vritra'); NODE = os.environ.get('VRITRA_NODE') or os.path.join(os.environ.get('S', '/tmp/vritra'), 'node'); KTX = os.environ.get('KTX_HOME', '/opt/tools/ktx')
PNG = {}
def ktx(png, kind, q, size=None):
    """q > 0: basis-lz quality; q < 0: UASTC with that rate-distortion lambda."""
    out = f'{png[:-4]}_{size or "full"}_{q}.ktx2'; PNG[out] = png
    if os.path.exists(out) and os.path.getmtime(out) > os.path.getmtime(png): return out
    src = png
    if size and Image.open(png).width != size: src = out + '.png'; Image.open(png).resize((size, size), Image.BOX).save(src, compress_level=1)
    f = ['--format', 'R8G8B8_SRGB', '--assign-tf', 'srgb', '--assign-primaries', 'bt709'] if kind in ('col', 'emi') else ['--format', 'R8G8B8_UNORM', '--assign-tf', 'linear', '--assign-primaries', 'none'] + (['--normalize'] if kind == 'nrm' else [])
    e = ['--encode', 'uastc', '--uastc-quality', '1', '--uastc-rdo', '--uastc-rdo-l', str(-q), '--zstd', '18'] if q < 0 else ['--encode', 'basis-lz', '--clevel', '2', '--qlevel', str(q)]
    r = subprocess.run(['nice', KTX + '/bin/ktx', 'create', '--generate-mipmap', '--threads', '3', *f, *e, src, out], env={**os.environ, 'LD_LIBRARY_PATH': KTX + '/lib'}, capture_output=True, text=True); assert r.returncode == 0, r.stderr
    if src != png: os.remove(src)
    print('ktx', os.path.basename(out), os.path.getsize(out) // 1024, 'KB', flush=True); return out
class Glb:
    def __init__(s): s.b = bytearray(); s.j = dict(asset=dict(version='2.0', generator='vajra pipeline/vritra'), scene=0, scenes=[dict(nodes=[])], nodes=[], meshes=[], skins=[], materials=[], accessors=[], bufferViews=[], images=[], textures=[], samplers=[dict(magFilter=9729, minFilter=9987, wrapS=10497, wrapT=10497), dict(magFilter=9729, minFilter=9987, wrapS=33071, wrapT=10497)], extensionsUsed=['KHR_texture_basisu'], extensionsRequired=['KHR_texture_basisu'])
    def view(s, d, **k):
        while len(s.b) % 4: s.b.append(0)
        s.j['bufferViews'].append(dict(buffer=0, byteOffset=len(s.b), byteLength=len(d), **k)); s.b += d; return len(s.j['bufferViews']) - 1
    def acc(s, A, mm=False, norm=False, target=34962):
        A = np.ascontiguousarray(A); ty = {1: 'SCALAR', 2: 'VEC2', 3: 'VEC3', 4: 'VEC4', 16: 'MAT4'}[1 if A.ndim == 1 else A.shape[1]]; ct = {'float32': 5126, 'uint32': 5125, 'uint16': 5123, 'uint8': 5121}[A.dtype.name]; a = dict(componentType=ct, count=len(A), type=ty, bufferView=s.view(A.tobytes(), **(dict(target=target) if target else {})))
        if mm: a |= dict(min=A.min(0).tolist(), max=A.max(0).tolist())
        if norm: a['normalized'] = True
        s.j['accessors'].append(a); return len(s.j['accessors']) - 1
    def prim(s, V, N, UV, F, mat, W=None, morphs=None, colour=None):
        u, inv = np.unique(F, return_inverse=True); at = dict(POSITION=s.acc(V[u].astype(np.float32), mm=True), NORMAL=s.acc(N[u].astype(np.float32)), TEXCOORD_0=s.acc(UV[u].astype(np.float32)))
        if W is not None: w = W[u]; j = np.argsort(-w, 1, kind='stable')[:, :4]; w = np.take_along_axis(w, j, 1); w = w / w.sum(1, keepdims=True); w8 = np.round(w * 255).astype(int); w8[:, 0] += 255 - w8.sum(1); at |= dict(JOINTS_0=s.acc(np.where(w8 > 0, j, 0).astype(np.uint8)), WEIGHTS_0=s.acc(w8.astype(np.uint8), norm=True))
        if colour is not None: at['COLOR_0'] = s.acc(np.round(np.clip(colour[u], 0, 1) * 255).astype(np.uint8), norm=True)
        p = dict(attributes=at, indices=s.acc(inv.reshape(-1).astype(np.uint32), target=34963), material=mat)
        if morphs: p['targets'] = [dict(POSITION=s.acc(d[u].astype(np.float32), mm=True)) for d in morphs]
        return p
    def node(s, **k): s.j['nodes'].append(k); return len(s.j['nodes']) - 1
    def mesh(s, name, prims, names=None): m = dict(name=name, primitives=prims); m |= dict(weights=[0.] * len(names), extras=dict(targetNames=list(names))) if names else {}; s.j['meshes'].append(m); return len(s.j['meshes']) - 1
    def tex(s, path, name, sampler=0): s.pngs = getattr(s, 'pngs', []) + [PNG.get(path)]; s.j['images'].append(dict(mimeType='image/ktx2', bufferView=s.view(open(path, 'rb').read()), name=name)); s.j['textures'].append(dict(sampler=sampler, name=name, extensions=dict(KHR_texture_basisu=dict(source=len(s.j['images']) - 1)))); return len(s.j['textures']) - 1
    def mat(s, name, **k): s.j['materials'].append(dict(name=name, **k)); ex = [*k.get('extensions', {})]; s.j['extensionsUsed'] = sorted({*s.j['extensionsUsed'], *ex}); return len(s.j['materials']) - 1
    def skin(s, name, joints, ibm, root): s.j['skins'].append(dict(name=name, joints=joints, skeleton=root, inverseBindMatrices=s.acc(np.asarray(ibm, np.float32).transpose(0, 2, 1).reshape(-1, 16), target=None))); return len(s.j['skins']) - 1
    def plain(s, out):
        """The same scene with PNG textures and no compression, for Blender."""
        import copy; j = copy.deepcopy({k: v for k, v in s.j.items() if v != []}); b = bytearray(s.b); [j.pop(k, None) for k in ('extensionsRequired',)]; j['extensionsUsed'] = [e for e in j['extensionsUsed'] if e != 'KHR_texture_basisu']
        for i, (im, p) in enumerate(zip(j['images'], s.pngs)): d = open(p, 'rb').read(); b += bytes(-len(b) % 4); j['bufferViews'].append(dict(buffer=0, byteOffset=len(b), byteLength=len(d))); b += d; im['mimeType'] = 'image/png'; im['bufferView'] = len(j['bufferViews']) - 1; j['textures'][i].pop('extensions'); j['textures'][i]['source'] = i
        b += bytes(-len(b) % 4); j['buffers'] = [dict(byteLength=len(b))]; h = json.dumps(j, separators=(',', ':')).encode(); h += b' ' * (-len(h) % 4); os.makedirs(os.path.dirname(out), exist_ok=True); open(out, 'wb').write(struct.pack('<III', 0x46546C67, 2, 28 + len(h) + len(b)) + struct.pack('<II', len(h), 0x4E4F534A) + h + struct.pack('<II', len(b), 0x004E4942) + bytes(b))
    def save(s, out):
        s.plain(f'{OUT}/plain/{os.path.basename(out)}')
        while len(s.b) % 4: s.b.append(0)
        s.j['buffers'] = [dict(byteLength=len(s.b))]; j = json.dumps({k: v for k, v in s.j.items() if v != []}, separators=(',', ':')).encode(); j += b' ' * (-len(j) % 4); raw = f'{OUT}/{os.path.basename(out)}.raw'; open(raw, 'wb').write(struct.pack('<III', 0x46546C67, 2, 28 + len(j) + len(s.b)) + struct.pack('<II', len(j), 0x4E4F534A) + j + struct.pack('<II', len(s.b), 0x004E4942) + bytes(s.b)); r = subprocess.run(['node', f'{HERE}/compress.mjs', raw, out], capture_output=True, text=True, env={**os.environ, 'VRITRA_NODE': NODE}); assert r.returncode == 0, r.stderr; print(r.stdout.strip(), '->', out, round(os.path.getsize(out) / 2 ** 20, 2), 'MB', flush=True)
def quat(R):
    R = np.asarray(R, float); w = np.sqrt(max(0, 1 + R[0, 0] + R[1, 1] + R[2, 2])) / 2
    if w > 1e-4: q = np.array([(R[2, 1] - R[1, 2]) / (4 * w), (R[0, 2] - R[2, 0]) / (4 * w), (R[1, 0] - R[0, 1]) / (4 * w), w])
    else: i = int(np.argmax(np.diag(R))); j, k = (i + 1) % 3, (i + 2) % 3; q = np.zeros(4); t = np.sqrt(max(0, 1 + R[i, i] - R[j, j] - R[k, k])) / 2; q[i] = t; q[j] = (R[j, i] + R[i, j]) / (4 * t); q[k] = (R[k, i] + R[i, k]) / (4 * t); q[3] = (R[k, j] - R[j, k]) / (4 * t)
    return [round(float(x), 7) for x in q / np.linalg.norm(q)]
