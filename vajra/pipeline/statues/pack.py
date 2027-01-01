"""Baked sheets and meshes -> assets/models/kit_statues.glb.   python pack.py [q_colour q_normal q_orm] [out.glb]
Nodes <piece> / <piece>_LOD0..2, <piece>_COL, empties <piece>.fx.NN / .socket.NN. KTX2 (ETC1S) images inside, geometry compressed by gltfpack."""
import sys, os, json, struct, subprocess
import numpy as np
from make import P, OUT, TMP
ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '../..')); KTX = '/opt/tools/ktx/bin/ktx'
EMPTY = {'rishi_seated_embers': {'fx.00': (0, .62, .10), 'fx.01': (0, 1.24, -.04)}, 'lotus_pedestal': {'socket.00': (0, .80, 0)}, 'makara_head': {'fx.00': (0, .42, .62)}, 'tvashtr_face': {'fx.00': (-1.57, 6.67, 1.15), 'fx.01': (-1.50, 3.87, 1.05), 'fx.02': (.76, 7.94, .95), 'fx.03': (2.99, 4.92, .05), 'lamp.00': (-1.5, 5.6, 2.7)}, 'elephant_guard': {'lamp.00': (0, .27, 1.38)}, 'dvarapala_relief': {'lamp.00': (.72, .16, .34)}}


def ktx(png, out, kind, q, size):
    from PIL import Image
    src = png
    if size: src = out + '.png'; Image.MAX_IMAGE_PIXELS = None; im = Image.open(png); im.resize((size, size), Image.BOX).save(src, compress_level=1)
    f = ['--format', 'R8G8B8_SRGB', '--assign-tf', 'srgb', '--assign-primaries', 'bt709'] if kind == 'col' else ['--format', 'R8G8B8_UNORM', '--assign-tf', 'linear', '--assign-primaries', 'none'] + (['--normalize'] if kind == 'nrm' else [])
    r = subprocess.run([KTX, 'create', '--generate-mipmap', '--threads', '3', *f, '--encode', 'basis-lz', '--clevel', '2', '--qlevel', str(q), src, out], env={**os.environ, 'LD_LIBRARY_PATH': '/opt/tools/ktx/lib'}, capture_output=True, text=True); assert r.returncode == 0, r.stderr; print(os.path.basename(out), round(os.path.getsize(out) / 1e6, 2), 'MB', flush=True)


def molten(out, w=1024, h=64):
    """Emissive strip for the cracks: a white-orange thread of melt at v = .5, red at the walls, dark floes of crust drifting along u (tiles in u)."""
    from PIL import Image
    rng = np.random.default_rng(7); u, v = np.meshgrid(np.arange(w) / w, (np.arange(h) + .5) / h); n = sum(a * np.cos(2 * np.pi * (k * u + rng.uniform()) + rng.uniform(1, 4) * np.sin(2 * np.pi * (v * rng.uniform(.5, 1.6) + rng.integers(1, 4) * u))) for k, a in ((3, .5), (7, .6), (13, .6), (24, .5), (41, .35)))
    y = np.abs(v - .5) * 2 + .10 * n; core = np.clip(1 - y, 0, 1); crust = np.clip((np.abs(n - .35) - .16) / .30, .10, 1); t = np.clip(core ** .8 * 1.25, 0, 1) * (.22 + .78 * crust); c = np.stack([t ** .55, .62 * t ** 1.7, .22 * t ** 3.6], -1) * np.clip(t * 6, 0, 1)[..., None]
    Image.fromarray((np.clip(c, 0, 1) ** (1 / 2.2) * 255).astype(np.uint8)).save(out)


def slag(ex, lod):
    """Ribbons lying deep in the cracks of tvashtr_face. u runs along the crack, one unit per 4 m; v across it."""
    Ps, Ns, Us, Is, k = [], [], [], [], 0
    for c in sorted({f[:-2] for f in ex.files if f.startswith('x_')}, key=lambda s: int(s[2:])):
        q, w, n = (ex[f'{c}_{j}'].astype(np.float64) for j in range(3)); st = (1, 2, 5)[lod]; i = np.unique(np.r_[np.arange(0, len(q), st), len(q) - 1]); s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(q, axis=0), axis=1))][i]; q, w, n = q[i], w[i], n[i]; t = np.gradient(q, axis=0); b = np.cross(n, t); b /= np.linalg.norm(b, axis=1, keepdims=True); m = np.cross(t, b); m /= np.linalg.norm(m, axis=1, keepdims=True); m *= np.sign((m * n).sum(1, keepdims=True)); c_ = q - n * w[:, None] * .95; taper = np.minimum(1, np.r_[s[:-1] * 0 + 1, .3])[:, None]
        for j, a in enumerate((-1, 0, 1)): Ps.append(c_ + b * (w[:, None] * .74 * a) * taper - m * w[:, None] * (.35 if a else .15)); Ns.append(m + b * .5 * a); Us.append(np.stack([s / 4, np.full(len(s), a * .5 + .5)], 1))
        L = len(q); g = np.arange(L - 1)
        for j in (0, 1): a, d = k + j * L + g, k + (j + 1) * L + g; Is += [np.stack([a, a + 1, d], 1), np.stack([d, a + 1, d + 1], 1)]
        k += 3 * L
    V, N, I = np.concatenate(Ps), np.concatenate(Ns), np.concatenate(Is); N /= np.linalg.norm(N, axis=1, keepdims=True); f = np.cross(V[I[:, 1]] - V[I[:, 0]], V[I[:, 2]] - V[I[:, 0]]); I = np.where(((f * N[I[:, 0]]).sum(1) < 0)[:, None], I[:, ::-1], I); return V.astype(np.float32), N.astype(np.float32), np.concatenate(Us).astype(np.float32), I.astype(np.uint32)


class Glb:
    def __init__(s): s.b = bytearray(); s.j = dict(asset=dict(version='2.0', generator='vajra pipeline/statues'), scene=0, scenes=[dict(nodes=[])], nodes=[], meshes=[], materials=[], accessors=[], bufferViews=[], images=[], textures=[], samplers=[dict(magFilter=9729, minFilter=9987, wrapS=10497, wrapT=10497)], extensionsUsed=['KHR_texture_basisu', 'KHR_materials_emissive_strength'], extensionsRequired=['KHR_texture_basisu'])
    def view(s, data, target=None):
        while len(s.b) % 4: s.b.append(0)
        v = dict(buffer=0, byteOffset=len(s.b), byteLength=len(data)); s.b += data; s.j['bufferViews'].append({**v, **({'target': target} if target else {})}); return len(s.j['bufferViews']) - 1
    def acc(s, A, kind):
        ty = {1: 'SCALAR', 2: 'VEC2', 3: 'VEC3', 4: 'VEC4'}[1 if A.ndim == 1 else A.shape[1]]; ct = {np.dtype('float32'): 5126, np.dtype('uint32'): 5125, np.dtype('uint16'): 5123, np.dtype('uint8'): 5121}[A.dtype]; a = dict(bufferView=s.view(A.tobytes(), 34963 if kind == 'i' else 34962), componentType=ct, count=len(A), type=ty)
        if kind == 'p': a |= dict(min=A.min(0).tolist(), max=A.max(0).tolist())
        if A.dtype == np.uint8: a['normalized'] = True
        s.j['accessors'].append(a); return len(s.j['accessors']) - 1
    def prim(s, V, N, UV, I, mat, C=None):
        u, inv = np.unique(I, return_inverse=True); at = dict(POSITION=s.acc(V[u], 'p'));
        if N is not None: at |= dict(NORMAL=s.acc(N[u], 'n'), TEXCOORD_0=s.acc(UV[u], 't'))
        if C is not None: at['COLOR_0'] = s.acc(C[u], 'c')
        p = dict(attributes=at, indices=s.acc(inv.reshape(-1).astype(np.uint32), 'i'))
        if mat is not None: p['material'] = mat
        return p
    def node(s, **k): s.j['nodes'].append(k); return len(s.j['nodes']) - 1
    def mesh(s, name, prims): s.j['meshes'].append(dict(name=name, primitives=prims)); return len(s.j['meshes']) - 1
    def image(s, path, name): s.j['images'].append(dict(mimeType='image/ktx2', bufferView=s.view(open(path, 'rb').read()), name=name)); s.j['textures'].append(dict(sampler=0, name=name, extensions=dict(KHR_texture_basisu=dict(source=len(s.j['images']) - 1)))); return len(s.j['textures']) - 1
    def save(s, p):
        while len(s.b) % 4: s.b.append(0)
        s.j['buffers'] = [dict(byteLength=len(s.b))]; j = json.dumps({k: v for k, v in s.j.items() if v != []}, separators=(',', ':')).encode(); j += b' ' * (-len(j) % 4); open(p, 'wb').write(struct.pack('<III', 0x46546C67, 2, 28 + len(j) + len(s.b)) + struct.pack('<II', len(j), 0x4E4F534A) + j + struct.pack('<II', len(s.b), 0x004E4942) + bytes(s.b))


def build(out, tex):
    g = Glb(); rep = []
    def vj(**o): return dict(patched=True, vj=o)                                                  # options for render/materials/patch.js: 'patched' stops the loader from patching with defaults, the pipeline and the instancer then patch with vj
    def std(name, s, **k): return dict(name=name, pbrMetallicRoughness=dict(baseColorTexture=dict(index=tex[s][0]), metallicRoughnessTexture=dict(index=tex[s][2]), metallicFactor=1, roughnessFactor=1), normalTexture=dict(index=tex[s][1]), occlusionTexture=dict(index=tex[s][2]), **k)
    if isinstance(tex, dict) and tex: tex = {s: [g.image(p, f'statues_{s}_{k}') for k, p in zip(('col', 'nrm', 'orm'), v)] for s, v in tex.items()}; b_ = 'b' if 'b' in tex else 'a'; g.j['materials'] = [std('statues_a', 'a', extras=vj(detail=.30, detailScale=36, macro=.15)), std('statues_b', b_, extras=vj(detail=.30, detailScale=36, macro=.15)), std('statues_ash', b_, extras=vj(detail=.14, detailScale=40, macro=0, dust=.3, snow=.5))]
    molten(f'{OUT}/slag.png'); ktx(f'{OUT}/slag.png', f'{OUT}/slag.ktx2', 'col', 160, 0); hot = g.image(f'{OUT}/slag.ktx2', 'statues_slag_emissive')
    g.j['materials'].append(dict(name='slag', pbrMetallicRoughness=dict(baseColorFactor=[.03, .012, .006, 1], metallicFactor=0, roughnessFactor=.7), emissiveFactor=[1, 1, 1], emissiveTexture=dict(index=hot), extensions=dict(KHR_materials_emissive_strength=dict(emissiveStrength=8)), doubleSided=True, extras=vj(detail=0, macro=0, dust=0, snow=0, wet=0)))
    for n, (mod, h, tr, sh, den, back, tone) in P.items():
        if not os.path.exists(f'{OUT}/{n}.uv.npz'): print('missing', n); continue
        z = np.load(f'{OUT}/{n}.uv.npz'); V, N, UV = z['V'], z['N'], z['UV']; kids = []; C = None; mat = {'a': 0, 'b': 1}[sh]
        if tone == 'ash': b = np.load(f'{OUT}/{n}.vc.npz')['burn']; C = np.full((len(V), 4), 255, np.uint8); C[:, 1:3] = 0; C[:, 3] = np.round(b * 255); mat = 2
        row = [n]
        for l in range(3):
            I = z['F'] if l == 0 else np.fromfile(f'{OUT}/{n}.l{l}.bin', np.uint32).reshape(-1, 3); pr = [g.prim(V, N, UV, I, mat, C)]; row.append(len(I))
            if tone == 'rock': sv = slag(np.load(f'{OUT}/{n}.npz'), l); pr.append(g.prim(*sv, 3)); row[-1] += len(sv[3])
            kids.append(g.node(name=f'{n}_LOD{l}', mesh=g.mesh(f'{n}_LOD{l}', pr)))
        m = np.load(f'{OUT}/{n}.col.npz'); Vc = m['V'].copy(); Vc = np.clip(Vc, V.min(0), V.max(0)); kids.append(g.node(name=f'{n}_COL', mesh=g.mesh(f'{n}_COL', [g.prim(Vc, None, None, m['F'], None)]))); row.append(len(m['F']))
        kids += [g.node(name=f'{n}.{k}', translation=[float(x) for x in t]) for k, t in EMPTY.get(n, {}).items()]; g.j['scenes'][0]['nodes'].append(g.node(name=n, children=kids)); print(*row, (V.max(0) - V.min(0)).round(3), V.min(0).round(3))
    raw = f'{TMP}/kit_raw.glb'; g.save(raw); tmp = f'{TMP}/kit_tmp.glb'
    r = subprocess.run(['npx', '--no-install', 'gltfpack', '-i', raw, '-o', tmp, '-cc', '-kn', '-km', '-ke', '-kv', '-vtf', '-vt', '14', '-vp', '14', '-vpf', '-vn', '8', '-vc', '8'], cwd=f'{TMP}/node', capture_output=True, text=True); print(r.stdout[-400:], r.stderr[-800:]); os.replace(tmp, out); print(out, round(os.path.getsize(out) / 1e6, 2), 'MB')


if __name__ == '__main__':
    a = sys.argv[1:]; q = [int(x) for x in a[:3]] if len(a) >= 3 else [110, 150, 90]; out = a[3] if len(a) > 3 else f'{ROOT}/assets/models/kit_statues.glb'; tex = {}
    for s in 'ab':
        if not os.path.exists(f'{OUT}/sheet_{s}_col.png'): continue
        tex[s] = []
        for k, qq, sz in (('col', q[0], 0), ('nrm', q[1], 0), ('orm', q[2], 2048)):
            p = f'{OUT}/sheet_{s}_{k}'; o = f'{p}_{qq}.ktx2'
            if not os.path.exists(o) or os.path.getmtime(o) < os.path.getmtime(p + '.png'): ktx(p + '.png', o, k, qq, sz)
            tex[s].append(o)
    build(out, tex)
