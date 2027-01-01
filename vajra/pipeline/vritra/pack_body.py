"""body.npz + the 4K hide -> assets/models/vritra_body.glb.    python pack_body.py [qcol qnrm qarm]"""
import sys, numpy as np
from glb import *
from PIL import Image
import hide as hd, body as bd
def sheets():
    h = hd.load(); S = h['H'].shape[0]; F4 = np.float32; A = {k: np.empty((S, S, 3), np.uint8) for k in ('col', 'nrm', 'arm')}
    for a in range(0, S, 256):
        s = slice(a, a + 256); A['col'][s] = np.clip(np.asarray(h['col'][s], F4), 0, 1) ** (1 / 2.2) * 255 + .5; A['nrm'][s] = (np.asarray(h['nrm'][s], F4) * .5 + .5) * 255 + .5; A['arm'][s] = np.clip(np.stack([np.asarray(h['ao'][s], F4), np.asarray(h['rgh'][s], F4), (np.asarray(h['H'][s], F4) + .15) * 2], -1), 0, 1) * 255 + .5
    for k, v in A.items(): Image.fromarray(v).save(f'{OUT}/hide_{k}.png', compress_level=1)
def main(q=(140, 170, 100)):
    src = f'{OUT}/hide/H.npy'
    if not os.path.exists(f'{OUT}/hide_arm.png') or os.path.getmtime(f'{OUT}/hide_arm.png') < os.path.getmtime(src): sheets()
    b = np.load(f'{OUT}/body.npz'); g = Glb(); t = lambda i, **k: dict(index=i, **k); T = {k: g.tex(ktx(f'{OUT}/hide_{k}.png', k, qq), 'vritra_hide_' + k, 1) for k, qq in zip(('col', 'nrm', 'arm'), q)}; W = {k: g.tex(ktx(f'{OUT}/wound_{k}.png', k, qq), 'vritra_wound_' + k, 1) for k, qq in (('col', 150), ('nrm', 180), ('arm', 110), ('emi', 170))}
    hm = g.mat('vritra_hide', pbrMetallicRoughness=dict(baseColorTexture=t(T['col']), metallicRoughnessTexture=t(T['arm']), metallicFactor=0., roughnessFactor=1.), normalTexture=t(T['nrm']), occlusionTexture=t(T['arm'])); wm = g.mat('vritra_wound', pbrMetallicRoughness=dict(baseColorTexture=t(W['col']), metallicRoughnessTexture=t(W['arm']), metallicFactor=0., roughnessFactor=1.), normalTexture=t(W['nrm']), occlusionTexture=t(W['arm']), emissiveTexture=t(W['emi']), emissiveFactor=[1, 1, 1], extensions=dict(KHR_materials_emissive_strength=dict(emissiveStrength=5.)))
    top = []; names = ['ring_a', 'ring_b', 'ring_wound_l', 'ring_wound_r', 'neck', 'tail']; tris = {}
    for n in names:
        kids = []; tris[n] = []
        for l in range(3):
            M = {k: b[f'{n}.{l}.{k}'] for k in ('V', 'N', 'UV', 'F', 'C')}; P = [(M, hm)]
            if f'{n}_core.{l}.V' in b.files: P.append(({k: b[f'{n}_core.{l}.{k}'] for k in ('V', 'N', 'UV', 'F')}, wm))
            pr = []
            for X, m in P:
                p = g.prim(X['V'], X['N'], X['UV'], X['F'], m)
                if 'C' in X: u = np.unique(X['F']); c = np.ones((len(u), 4)); c[:, :3] = np.clip(X['C'][u], 0, 1); p['attributes']['COLOR_0'] = g.acc((c * 255 + .5).astype(np.uint8), norm=True)
                pr.append(p)
            kids.append(g.node(name=f'{n}_LOD{l}', mesh=g.mesh(f'vritra_{n}_{l}', pr))); tris[n].append(int(sum(len(X['F']) for X, _ in P)))
        top.append(g.node(name=n, children=kids))
    Nk, Tl = bd.Neck(), bd.Tail(); zn = np.linspace(-8, 0, 17); zt = np.linspace(-24, 0, 25); R = lambda a: [round(float(x), 4) for x in a]
    ex = dict(space='metres; +Z runs toward the head, +Y is the spine; bend z along the curve', ring=dict(length=4, radius=bd.R0, order='any of ring_a, ring_b, ring_wound_l, ring_wound_r may follow any other: their ends are the same'), neck=dict(z=[-8, 0], note='z = 0 is the cut edge of vritra_head.glb (same origin), z = -8 takes a ring end', at=R(zn), scale=R(Nk.k(zn))), tail=dict(z=[-24, 0], note='z = 0 takes a ring end', at=R(zt), scale=R(Tl.k(zt)), radius=R(np.interp(zt, Tl.z, Tl.r))), wound=dict(u=round(bd.WC[0], 3), angleDeg=64, z=bd.WC[1], radius=.9, l='+X side', r='-X side', material='vritra_wound'), hide=dict(u='0 spine .. %.4f belly, bare rock beyond' % (hd.HALF / hd.WU), v='8 m to one repeat; +X and -X sides read opposite halves', arm='r occlusion, g roughness, b height: metres = b * .5 - .15'), lod=dict(nodes='<piece>_LOD0..2', tris=tris), bodyLength=180)
    g.j['scenes'][0]['nodes'] = [g.node(name='vritra_body', children=top, extras=ex)]; print(tris); g.save(f'{ROOT}/assets/models/vritra_body.glb')
if __name__ == '__main__': a = [int(x) for x in sys.argv[1:4]]; main(tuple(a) if len(a) == 3 else (140, 170, 100))
