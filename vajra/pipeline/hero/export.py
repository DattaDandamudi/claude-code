"""Step 8. S/final.pkl + S/tex -> assets/models/hero_arani.glb.   python3 export.py [fast]   fast = low effort texture encoding for a quick look in the engine
glTF space: Y up, she faces +Z. Rest rotations are the animation library's own; only joint positions differ. LOD1 meshes are nodes outside the scene (loaders ignore them until asked)."""
import sys, pickle, json, struct, subprocess, hashlib; from geo import *; from PIL import Image; from scipy.ndimage import gaussian_filter
OUT = os.path.join(ROOT, 'assets/models/hero_arani.glb'); KT = dict(os.environ, LD_LIBRARY_PATH='/opt/tools/ktx/lib'); MORPHS = ['blink', 'brow_down', 'jaw_open', 'mouth_smile', 'mouth_frown']
#            size   mode     q     (per atlas and map)
ENC = {'skin_col': (4096, 'e', 190), 'skin_nrm': (4096, 'u', 1), 'skin_orm': (2048, 'e', 150), 'cloth_col': (4096, 'e', 140), 'cloth_nrm': (2048, 'u', 1), 'cloth_orm': (2048, 'e', 110), 'leather_col': (4096, 'e', 150), 'leather_nrm': (2048, 'u', 1), 'leather_orm': (4096, 'e', 130), 'scarf_col': (2048, 'e', 150), 'scarf_nrm': (2048, 'u', 1.5), 'scarf_orm': (1024, 'e', 110), 'eye_col': (1024, 'e', 220), 'eye_orm': (512, 'e', 180), 'lash_col': (2048, 'e', 200), 'mouth_col': (1024, 'e', 140), 'hair_col': (2048, 'e', 190), 'hair_nrm': (2048, 'e', 130), 'hair_orm': (1024, 'e', 110)}
def coverage_mips(a, cut): # keep the share of texels above the cut-off the same in every level, or hair thins out with distance
    im = a.astype('f4') / 255; want = (im[..., 3] > cut).mean(); out = [a]; h, w = a.shape[:2]
    while h > 1 or w > 1:
        h, w = max(1, h // 2), max(1, w // 2); y, x = im.shape[0] // h, im.shape[1] // w; b = im.reshape(h, y, w, x, 4); al = b[..., 3:]; c = (b[..., :3] * (al + .02)).sum((1, 3)) / (al + .02).sum((1, 3)); im = np.concatenate([c, al.mean((1, 3))], -1); A = im[..., 3]; lo, hi = .3, 6.
        for _ in range(18):
            m = (lo + hi) / 2
            if (np.minimum(1, A * m) > cut).mean() < want: lo = m
            else: hi = m
        o = im.copy(); o[..., 3] = np.minimum(1, A * (lo if min(h, w) >= 8 else 1)); out.append((np.clip(o, 0, 1) * 255 + .5).astype('u1'))
    return out
def ktx(name, fast): # 'u' = UASTC: normal maps that hold folds or pores. ETC1S ('e') turns smooth slopes into stairs in the smaller mips
    size, mode, q = ENC[name]; src = f'{S}/tex/{name}.png'; key = hashlib.md5(open(src, 'rb').read() + json.dumps([size, mode, q, fast]).encode()).hexdigest()[:12]; out = f'{S}/ktx/{name}_{key}.ktx2'; os.makedirs(S + '/ktx', exist_ok=True)
    if os.path.exists(out): return open(out, 'rb').read()
    im = Image.open(src); W, H = im.size
    if max(W, H) > size: k = size / max(W, H); im = im.resize((int(W * k), int(H * k)), Image.BOX if max(W, H) / size in (2, 4) else Image.LANCZOS)
    lin_ = not name.endswith('_col'); cmd = ['/opt/tools/ktx/bin/toktx', '--t2', *(['--encode', 'uastc', '--uastc_quality', '1', '--uastc_rdo_l', str(q), '--zcmp', '18'] if mode == 'u' else ['--encode', 'etc1s', '--clevel', '1' if fast else '2', '--qlevel', str(q)]), '--threads', '3', '--assign_oetf', 'linear' if lin_ else 'srgb', '--assign_primaries', 'none' if lin_ else 'bt709']
    if im.mode == 'RGBA':
        cut = .4 if name == 'hair_col' else .35; fs = []
        for i, a in enumerate(coverage_mips(np.array(im), cut)): f = f'{S}/ktx/_m{i}.png'; Image.fromarray(a).save(f); fs.append(f)
        r = subprocess.run(cmd + ['--mipmap', '--levels', str(len(fs)), out] + fs, env=KT, capture_output=True, text=True)
    else: f = f'{S}/ktx/_{name}.png'; im.convert('RGB').save(f, compress_level=1); r = subprocess.run(cmd + ['--genmipmap', out, f], env=KT, capture_output=True, text=True); os.remove(f)
    assert r.returncode == 0, r.stderr; print('  ktx', name, im.size, os.path.getsize(out) // 1024, 'KB', flush=True); return open(out, 'rb').read()
class Glb:
    def __init__(s): s.b = bytearray(); s.g = dict(asset=dict(version='2.0', generator='VAJRA pipeline/hero', copyright='CC0 base mesh: MakeHuman. CC0 skeleton: Quaternius UAL. Costume, hair and textures: VAJRA'), scene=0, scenes=[], nodes=[], meshes=[], accessors=[], bufferViews=[], materials=[], textures=[], images=[], samplers=[dict(magFilter=9729, minFilter=9987, wrapS=10497, wrapT=10497)], skins=[])
    def view(s, d, t=None): s.b += b'\0' * (-len(s.b) % 8); v = dict(buffer=0, byteOffset=len(s.b), byteLength=len(d)); t and v.update(target=t); s.b += d; s.g['bufferViews'].append(v); return len(s.g['bufferViews']) - 1
    def acc(s, a, ty, ct, t=None, mm=False, norm=False): a = np.ascontiguousarray(a); d = dict(bufferView=s.view(a.tobytes(), t), componentType=ct, count=len(a), type=ty); mm and d.update(min=a.reshape(len(a), -1).min(0).tolist(), max=a.reshape(len(a), -1).max(0).tolist()); norm and d.update(normalized=True); s.g['accessors'].append(d); return len(s.g['accessors']) - 1
    def save(s, f): s.b += b'\0' * (-len(s.b) % 4); s.g['buffers'] = [dict(byteLength=len(s.b))]; s.g = {k: v for k, v in s.g.items() if v != []}; j = json.dumps(s.g, separators=(',', ':')).encode(); j += b' ' * (-len(j) % 4); open(f, 'wb').write(struct.pack('<4sII', b'glTF', 2, 28 + len(j) + len(s.b)) + struct.pack('<I4s', len(j), b'JSON') + j + struct.pack('<I4s', len(s.b), b'BIN\0') + bytes(s.b))
    def tex(s, data, name): s.g['images'].append(dict(bufferView=s.view(data), mimeType='image/ktx2', name=name)); s.g['textures'].append(dict(sampler=0, name=name, extensions=dict(KHR_texture_basisu=dict(source=len(s.g['images']) - 1)))); s.g['extensionsUsed'] = s.g['extensionsRequired'] = ['KHR_texture_basisu']; return dict(index=len(s.g['textures']) - 1)
ROT = Y2Z.T; to = lambda v: v @ ROT.T
def merge_mat(parts, rig, mat): # everything of one material, back in the rest pose
    M = rig.poseM(); V, N, U, W, C, Fc, Tg, Mo, o = [], [], [], [], [], [], [], {m: [] for m in MORPHS}, 0; ps = [p for p in parts if p.mat == mat]; anym = any('morph' in p.meta for p in ps)
    for p in ps:
        t = tris(p.F)[0]; n = p.meta.get('n'); n = vnormals(p.V, t) if n is None else n; w = p.W / p.W.sum(1)[:, None]; tg = tangents(p.V, n, p.atlas, t); v, n = unskin(p.V, w, M, n); I = np.linalg.inv(blend(M, w)[:, :, :3]); tv = np.einsum('vab,vb->va', I, tg[:, :3]); tv = nz(tv - n * (tv * n).sum(1)[:, None]); Tg.append(np.c_[tv, tg[:, 3]]); V.append(v); N.append(n); U.append(p.atlas); W.append(w); C.append(p.col); Fc.append(t + o); o += len(v)
        if anym:
            for m in MORPHS: d = p.meta.get('morph', {}).get(m); Mo[m].append(np.zeros_like(v) if d is None else np.einsum('vab,vb->va', I, d))
    return [np.concatenate(x) for x in (V, N, U, W, C, Fc)] + [{m: np.concatenate(x) for m, x in Mo.items()} if anym else None, np.concatenate(Tg)]
def skeleton(g, rig): # one glTF node per joint; returns skin index
    base = len(g.g['nodes'])
    for i, nm in enumerate(rig.names):
        p = rig.par[i]; R = (rig.restR[p].T @ rig.restR[i]) if p >= 0 else ROT @ rig.restR[i]; t = rig.restR[p].T @ (rig.restP[i] - rig.restP[p]) if p >= 0 else ROT @ rig.restP[i]; q = mq(R); d = dict(name=nm, rotation=[float(x) for x in q], translation=[float(x) for x in t]); g.g['nodes'].append(d)
        if p >= 0: g.g['nodes'][base + p].setdefault('children', []).append(base + i)
    ibm = np.array([np.linalg.inv(M4(ROT @ R, ROT @ P)).T for R, P in zip(rig.restR, rig.restP)], 'f4'); g.g['skins'].append(dict(name='Arani', joints=list(range(base, base + len(rig.names))), skeleton=base, inverseBindMatrices=g.acc(ibm.reshape(-1, 16), 'MAT4', 5126))); return base, len(g.g['skins']) - 1
def prim(g, mat_i, d, lod=0):
    V, N, U, W, C, F, Mo, Tg = d; j = np.argsort(-W, 1)[:, :4]; w = np.take_along_axis(W, j, 1); w = w / w.sum(1)[:, None]; wq = np.round(w * 255).astype('i4'); wq[:, 0] += 255 - wq.sum(1); j = np.where(wq > 0, j, 0); at = dict(POSITION=g.acc(to(V).astype('f4'), 'VEC3', 5126, 34962, True), NORMAL=g.acc(nz(to(N)).astype('f4'), 'VEC3', 5126, 34962), TEXCOORD_0=g.acc(U.astype('f4'), 'VEC2', 5126, 34962), JOINTS_0=g.acc(j.astype('u1'), 'VEC4', 5121, 34962), WEIGHTS_0=g.acc(wq.astype('u1'), 'VEC4', 5121, 34962, norm=True))
    if 'normalTexture' in g.g['materials'][mat_i]: at['TANGENT'] = g.acc(np.c_[to(Tg[:, :3]), Tg[:, 3]].astype('f4'), 'VEC4', 5126, 34962) # the very frame the maps were baked in
    if C.min() < .999 or C.max() > 1.001: at['COLOR_0'] = g.acc((np.clip(np.c_[C / max(1, C.max()), np.ones(len(C))], 0, 1) * 255 + .5).astype('u1'), 'VEC4', 5121, 34962, norm=True)
    u = np.arange(len(V)); ic = g.acc(F.reshape(-1).astype('u4'), 'SCALAR', 5125, 34963); p = dict(attributes=at, indices=ic, material=mat_i)
    if Mo: p['targets'] = [dict(POSITION=g.acc(to(Mo[m]).astype('f4'), 'VEC3', 5126, 34962, True)) for m in MORPHS]
    return p
MESH = {'skin': 'Arani_Body', 'eye': 'Arani_Eyes', 'lash': 'Arani_Lashes', 'mouth': 'Arani_Mouth', 'hair': 'Arani_Hair', 'braid': 'Arani_Braid', 'cloth': 'Arani_Cloth', 'scarf': 'Arani_Scarf', 'leather': 'Arani_Gear'}
LOD1 = {'skin': .22, 'eye': .18, 'lash': .5, 'mouth': .0, 'hair': 1, 'braid': 1, 'cloth': .21, 'scarf': .28, 'leather': .17}
def lod1(d, k, mat): # fewer triangles over the same vertices
    V, N, U, W, C, F, Mo, Tg = d; n = len(V); job = [dict(name=mat + '_LOD1', nv=n, ni=int(F.size), target=int(F.size * k), err=.25, lock=False, w=[.25, .25, .25, .25, .25, 0], flags=['Prune'])]; json.dump(job, open(S + '/l1.json', 'w')); open(S + '/l1.bin', 'wb').write(V.astype('f4').tobytes() + np.c_[N, U, U[:, :1] * 0].astype('f4').tobytes() + b'\0' * (n + (-n % 4)) + F.astype('u4').tobytes()); subprocess.run(['node', HERE + '/simp.mjs', S + '/l1.json', S + '/l1.bin', S + '/l1.out'], check=True); f = np.fromfile(S + '/l1.out', 'u4').reshape(-1, 3).astype('i8'); u, inv = np.unique(f, return_inverse=True); return [V[u], N[u], U[u], W[u], C[u], inv.reshape(f.shape), {m: x[u] for m, x in Mo.items()} if Mo else None, Tg[u]]
if __name__ == '__main__':
    fast = 'fast' in sys.argv; D = pickle.load(open(S + '/final.pkl', 'rb')); parts, rig, far = D['parts'], D['rig'], D['far']; g = Glb(); G = g.g; X = lambda n: g.tex(ktx(n, fast), n); mats = {}
    def material(name, atlas, cut=None, two=False, metal=1., rough=1., nrm=True, orm=True, share=None, **k):
        m = dict(name='arani_' + name, pbrMetallicRoughness=dict(baseColorTexture=share and share['col'] or X(atlas + '_col'), metallicFactor=metal, roughnessFactor=rough), **k); n = share and share.get('nrm') or (X(atlas + '_nrm') if nrm else None); o = share and share.get('orm') or (X(atlas + '_orm') if orm else None)
        if n: m['normalTexture'] = n
        if o: m['pbrMetallicRoughness']['metallicRoughnessTexture'] = o; m['occlusionTexture'] = dict(o, strength=1.)
        if cut: m.update(alphaMode='MASK', alphaCutoff=cut)
        if two: m['doubleSided'] = True
        G['materials'].append(m); mats[name] = len(G['materials']) - 1; return dict(col=m['pbrMetallicRoughness']['baseColorTexture'], nrm=n, orm=o)
    material('skin', 'skin', metal=0.); material('eye', 'eye', metal=0., nrm=False); material('lash', 'lash', cut=.35, two=True, metal=0., rough=.62, nrm=False, orm=False); material('mouth', 'mouth', metal=0., rough=.35, nrm=False, orm=False); h = material('hair', 'hair', cut=.4, two=True, metal=0.); material('braid', 'hair', two=True, metal=0., share=h); material('cloth', 'cloth', two=True, metal=0.); material('scarf', 'scarf', two=True, metal=0.); material('leather', 'leather')
    base, sk = skeleton(g, rig); ch = [base]; tot = [0, 0]; L1 = []
    for m, nm in MESH.items():
        d = merge_mat(parts, rig, m)
        for lod in (0, 1):
            if lod and LOD1[m] == 0: continue
            e = d if not lod else merge_mat(far + [p for p in parts if p.name == 'tuft'], rig, m) if m in ('hair', 'braid') else lod1(d, LOD1[m], m); me = dict(name=nm + ('_LOD1' if lod else ''), primitives=[prim(g, mats[m], e)])
            if e[6]: me.update(weights=[0.] * len(MORPHS), extras=dict(targetNames=MORPHS))
            G['meshes'].append(me); G['nodes'].append(dict(name=me['name'], mesh=len(G['meshes']) - 1, skin=sk)); tot[lod] += len(e[5]); (L1 if lod else ch).append(len(G['nodes']) - 1)
    ex = dict(hipScale=round(float(rig.hipScale), 6), height=1.68, lod1=[G['nodes'][i]['name'] for i in L1]); G['nodes'].append(dict(name='Arani', children=ch, extras=ex)); root = len(G['nodes']) - 1; G['extras'] = dict(hipScale=ex['hipScale'], lod1Nodes=L1); G['scenes'] = [dict(name='hero_arani', nodes=[root], extras=dict(G['extras']))]; G['nodes'][root]['extras']['lod1Nodes'] = L1
    raw = S + '/hero_raw.glb'; g.save(raw); print('tris', tot, 'raw MB', os.path.getsize(raw) / 1e6, 'joints', len(rig.names)); subprocess.run(['node', HERE + '/compress.mjs', raw, OUT], check=True); print(OUT, round(os.path.getsize(OUT) / 1e6, 2), 'MB')
