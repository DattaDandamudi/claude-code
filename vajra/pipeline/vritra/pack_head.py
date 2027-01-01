"""low.npz + maps -> assets/models/vritra_head.glb.    python pack_head.py [qcol qnrm qarm qemi]
Bones rest with the mouth shut, the lids heavy and the fangs folded; the mesh is bound in the pose it was sculpted in (jaw 34 degrees open, fangs out)."""
import sys, math, numpy as np
from glb import *
from clay import ss, rot, unit
import form as fm, parts as pt
from form import HINGE, OPEN, EYE, ER, FANG, ry
from mo import simplify
from low import BONES
X = (1, 0, 0); M4 = lambda R, t: np.block([[np.asarray(R, float), np.reshape(np.asarray(t, float), (3, 1))], [np.zeros((1, 3)), np.ones((1, 1))]]); I3 = np.eye(3)
def rx(d): c, s = math.cos(math.radians(d)), math.sin(math.radians(d)); return np.array([[1, 0, 0], [0, c, -s], [0, s, c]])
ERECT = -78.; PIVOT = np.array((0, .1, .7))
def skeleton():
    """bone -> parent, rest matrix in head space with everything shut, bind matrix in the sculpted pose."""
    H = np.asarray(HINGE, float); Jb = M4(rx(OPEN), H) @ M4(I3, -H); B = {'root': (None, M4(I3, (0, 0, 0)), M4(I3, (0, 0, 0))), 'head': ('root', M4(I3, PIVOT), M4(I3, PIVOT)), 'jaw': ('head', M4(I3, H), M4(rx(OPEN), H))}
    for s, k in ((1, 'l'), (-1, 'r')):
        h = M4(I3, ry((1.80, .25, 1.35), s)); B['hood_' + k] = ('head', h, h); g = pt.GAZE(s); a = unit(np.cross((0, 1, 0), g)); R = np.stack([a, np.cross(g, a), g], 1); e = M4(R, ry(EYE, s)); B['lid_' + k] = ('head', e @ M4(rx(pt.LID['heavy']), np.zeros(3)), e); p = ry(FANG[0], s) + np.array((0, .10, 0)); B['fang_' + k] = ('head', M4(I3, p), M4(rx(ERECT), p))
    for i, p in enumerate(pt.TONGUE[:4]): t = M4(I3, p); B[f'tongue_{i + 1:02d}'] = ('jaw' if i == 0 else f'tongue_{i:02d}', t, Jb @ t)
    return B
def water(V, N, F, W, K):
    """Water over the ribs of his gullet: the sculpted wall itself from the back of the mouth to the nape, lifted 2 cm, fading in through COLOR_0 alpha.
    Behind it the plain tube of parts.throat() goes on into the neck. -> film(V, N, UV, F, W, colour), tube(V, UV, F); U round, V inward, 3.5 m a repeat"""
    tv, tf, st = pt.throat(); tv = np.asarray(tv, float).copy(); L = np.unique(np.round(st[:, 0], 5)); ring = [np.where(np.round(st[:, 0], 5) == l)[0] for l in L]; c = np.array([tv[k].mean(0) for k in ring]); arc = np.r_[0, np.cumsum(np.linalg.norm(np.diff(c, axis=0), axis=1))]; z = c[::-1, 2]
    def polar(P): cy = np.interp(P[:, 2], z, c[::-1, 1]); dy = P[:, 1] - cy; r = np.hypot(P[:, 0], dy); return r, np.arctan2(P[:, 0], dy) / (2 * np.pi) + .5, np.interp(P[:, 2], z, arc[::-1]), dy
    r, u, a, dy = polar(V); nr = (N[:, 0] * V[:, 0] + N[:, 1] * dy) / np.maximum(r, 1e-6); al = ss(3.0, 2.1, V[:, 2] + .10 * np.sin(u * 2 * np.pi * 5 + 1) + .07 * np.sin(u * 2 * np.pi * 11)) * ss(2.05, 1.75, r)
    f = F[(K[F] == 0).all(1)]; f = f[((nr[f].mean(1) < .35) | (r[f].max(1) < 1.22)) & (r[f].max(1) < 2.05) & (V[f][..., 2].min(1) > -1e-3) & (al[f].max(1) > 0)]
    # only what the gullet itself can see, and what is joined to that: crack walls of the hide outside have the same normals
    from look import Scene
    from scipy.sparse import coo_matrix
    from scipy.sparse.csgraph import connected_components
    g = np.random.default_rng(5); k = g.integers(0, len(c) * 40, 60000) / 40.; o = np.stack([np.interp(k, np.arange(len(c)), c[:, i]) for i in range(3)], 1); o = o[(o[:, 2] > .05) & (o[:, 2] < 2.6)]; d = g.normal(size=o.shape) * (1, 1, .5); d /= np.linalg.norm(d, axis=1, keepdims=True); all_ = F[(K[F] == 0).all(1)]; hit = np.unique(np.maximum(Scene(V.astype(np.float32), all_.astype(np.int32)).hit(o, d)[0], 0)); key = lambda q: (q.astype(np.int64) * (len(V) ** np.arange(3))).sum(1) % (2 ** 62); seen = np.isin(key(f), key(all_[hit])); _, pos = np.unique(np.round(V, 5), axis=0, return_inverse=True); pos = pos.reshape(-1)[f]; e = np.arange(len(f)); lab = connected_components(coo_matrix((np.ones(3 * len(f)), (np.repeat(e, 3), pos.ravel())), shape=(len(f), pos.max() + 1)) @ coo_matrix((np.ones(3 * len(f)), (pos.ravel(), np.repeat(e, 3))), shape=(pos.max() + 1, len(f))), directed=False)[1]; n_ = np.bincount(lab); s_ = np.bincount(lab, seen.astype(float)); good = s_ > np.maximum(2, .25 * n_); print('gullet pieces', [(int(n_[i]), int(s_[i])) for i in np.argsort(-n_)[:8]]); f = f[good[lab]]
    uu = u[f]; wrap = uu.max(1) - uu.min(1) > .5; ids, inv = np.unique(f, return_inverse=True); inv = inv.reshape(-1, 3); uv = np.stack([u, (a - .8 * (r - 1.05)) / 3.5], 1)[ids]; src = ids
    lo = wrap[:, None] & (uu < .5); q = np.unique(inv[lo]); new = np.full(len(ids), -1); new[q] = np.arange(len(q)) + len(ids); inv[lo] = new[inv[lo]]; src = np.r_[ids, ids[q]]; uv = np.concatenate([uv, uv[q] + (1, 0)]); col = np.ones((len(src), 4)); col[:, 3] = al[src]; film = (V[src] + N[src] * .018, N[src], uv, inv, W[src], col)
    i0 = int(np.searchsorted(-c[:, 2], -.45)); k = ring[i0]; d = tv[k] - c[i0]; tv[k] = c[i0] + d * 1.18; keep = np.zeros(len(tv), bool); keep[np.concatenate(ring[i0:])] = True; t = tf[keep[tf].all(1)]; return film, (tv, np.stack([st[:, 1], arc[np.searchsorted(L, np.round(st[:, 0], 5))] / 3.5], 1), t)
def main(q=(150, 190, 120, 110), sizes=(4096, 4096, 4096, 2048)):
    z = np.load(f'{OUT}/low.npz'); V, N, U, F, W, K = [z[k] for k in ('V', 'N', 'UV', 'F', 'W', 'K')]; V = V.copy(); N = N.copy(); bad = np.linalg.norm(N, axis=1) < .5; N[bad] = (0, 1, 0); mn = ['lid_close', 'brow_sad', 'nostril_flare']; Mo = [z['m_' + k] for k in mn]
    jw = W[:, 2]; r = ss(1.5, .05, V[:, 2]) * (K == 0) * (1 - jw); W = W.copy(); W[:, 0] = W[:, 1] * r; W[:, 1] *= 1 - r
    A = np.concatenate([N, U * 9, W[:, 2:3] * 2, (K[:, None] > 0) * 1.], 1); L1, L2 = simplify(V, F, ['30000:.05:pc', '8000:.3:pc'], A, [.35, .35, .35, .5, .5, .3, .3]); Fs = [F, L1, L2]
    if len(L2) > 9500: # the seams of the atlas hold it back: let it weld across them
        keep = np.isin(K, (0, 1)) | ((K == 2) & (np.arange(len(K)) % 1 == 0)); L2, = simplify(V, L1, ['8000:.2:s']); Fs[2] = L2
    print('LODs', [len(f) for f in Fs]); g = Glb(); O = lambda n: f'{OUT}/{n}.png'; T = {k: g.tex(ktx(O('head_' + k), k, qq, sz), 'vritra_head_' + k) for k, qq, sz in zip(('col', 'nrm', 'arm', 'emi'), q, sizes)}; t = lambda i, **k: dict(index=i, **k)
    skin = g.mat('vritra_head', pbrMetallicRoughness=dict(baseColorTexture=t(T['col']), metallicRoughnessTexture=t(T['arm']), metallicFactor=0., roughnessFactor=1.), normalTexture=t(T['nrm']), occlusionTexture=t(T['arm']), emissiveTexture=t(T['emi']), emissiveFactor=[1, 1, 1], extensions=dict(KHR_materials_emissive_strength=dict(emissiveStrength=1.6)))
    e = [g.tex(ktx(O('eye_' + k), k, qq), 'vritra_eye_' + k) for k, qq in (('col', 230), ('nrm', 200), ('emi', 160))]; eye = g.mat('vritra_eye', pbrMetallicRoughness=dict(baseColorTexture=t(e[0]), metallicFactor=0., roughnessFactor=.34), normalTexture=t(e[1], scale=.8), emissiveTexture=t(e[2]), emissiveFactor=[.22, .20, .16], extensions=dict(KHR_materials_clearcoat=dict(clearcoatFactor=1., clearcoatRoughnessFactor=.03)))
    cor = g.mat('vritra_cornea', alphaMode='BLEND', pbrMetallicRoughness=dict(baseColorFactor=[.02, .016, .012, .16], metallicFactor=0., roughnessFactor=.035)); th = g.mat('vritra_throat', pbrMetallicRoughness=dict(baseColorFactor=[.030, .060, .062, 1], metallicFactor=0., roughnessFactor=.16), emissiveTexture=t(g.tex(ktx(O('throat_emi'), 'emi', 200), 'vritra_throat_emi')), emissiveFactor=[1, 1, 1], extensions=dict(KHR_materials_emissive_strength=dict(emissiveStrength=1.5)))
    B = skeleton(); id_ = {}
    for n in BONES: p, r0, _ = B[n]; L = np.linalg.inv(B[p][1]) @ r0 if p else r0; id_[n] = g.node(name=n, translation=[round(float(x), 6) for x in L[:3, 3]], rotation=quat(L[:3, :3]))
    kids = {n: [id_[c] for c in BONES if B[c][0] == n] for n in BONES}
    (ev, ef, eu), (cv, cf, cu) = pt.eye_mesh(); from skin import normals as raw
    def normals(X, f):    # one normal where vertices coincide (the poles of the eye, the seams of the tubes)
        X = np.asarray(X, float); n = raw(X, f); _, k = np.unique(np.round(X, 6), axis=0, return_inverse=True); k = k.reshape(-1); m = np.stack([np.bincount(k, n[:, i]) for i in range(3)], 1)[k]; return m / np.maximum(1e-12, np.linalg.norm(m, axis=1, keepdims=True))
    em = g.mesh('vritra_eye', [g.prim(ev, normals(ev, ef), eu, ef, eye)]); cm = g.mesh('vritra_cornea', [g.prim(cv, normals(cv, cf), cu, cf, cor)])
    for s in 'lr': L = np.linalg.inv(B['head'][1]) @ B['lid_' + s][2]; c = g.node(name='cornea_' + s, mesh=cm); kids['head'].append(g.node(name='eye_' + s, mesh=em, translation=[round(float(x), 6) for x in L[:3, 3]], rotation=quat(L[:3, :3]), children=[c]))
    for n, k in kids.items():
        if k: g.j['nodes'][id_[n]]['children'] = k
    sk = g.skin('vritra_head', [id_[n] for n in BONES], [np.linalg.inv(B[n][2]) for n in BONES], id_['root']); top = [id_['root']]
    for i, f in enumerate(Fs): top.append(g.node(name=f'head_LOD{i}', mesh=g.mesh(f'vritra_head_LOD{i}', [g.prim(V, N, U, f, skin, W, Mo)], mn), skin=sk))
    fl, (tv, tuv, tf) = water(V, N, F, W, K); tw = np.zeros((len(tv), len(BONES))); rr = ss(.9, -.6, tv[:, 2]); tw[:, BONES.index('head')] = 1 - rr; tw[:, BONES.index('root')] = rr; wf = g.mat('vritra_throat_film', alphaMode='BLEND', pbrMetallicRoughness=dict(baseColorFactor=[.030, .060, .062, 1], metallicFactor=0., roughnessFactor=.16), emissiveTexture=g.j['materials'][th]['emissiveTexture'], emissiveFactor=[1, 1, 1], extensions=dict(KHR_materials_emissive_strength=dict(emissiveStrength=1.5))); print('water film', len(fl[3]), 'tube', len(tf)); top.append(g.node(name='M_throat', mesh=g.mesh('vritra_throat', [g.prim(tv, normals(tv, tf), tuv, tf, th, tw), g.prim(fl[0], fl[1], fl[2], fl[3], wf, fl[4], colour=fl[5])]), skin=sk))
    hz = np.load(f'{OUT}/form.npz'); R3 = lambda p: [round(float(x), 3) for x in p]
    ex = dict(space='metres, +Z forward, +Y up, origin on the spine line at the nape; the neck piece of vritra_body.glb meets the cut at z = 0', hinge=R3(HINGE), eye=R3(EYE), eyeRadius=ER, jaw=dict(axis='rotation.x', open=1, shutDeg=0, wideDeg=75, boundDeg=OPEN), lid=dict(axis='rotation.x', wideDeg=-(pt.LID['open'] - pt.LID['margin'] + pt.LID['heavy']), shutDeg=pt.LID['margin'] - pt.LID['shut'] - pt.LID['heavy'], note='lid_close, the morph, is a straight line: for blinks; turn the bones to close them slowly'), fang=dict(axis='rotation.x', foldedDeg=0, erectDeg=ERECT, note='swing out between 9 and 30 degrees of jaw'), hood=dict(axis='rotation.y', flareDeg=dict(l=-22, r=22)), eyes=dict(pitch='rotation.x', yaw='rotation.y', limitDeg=22), throat=dict(node='M_throat', uv='v runs inward', scroll='emissiveMap.offset.y'), horns=[R3(h[-1, :3]) for h in hz['horns'][:3]], mouth=[0, -.55, 6.2], snout=[0, .2, 9.28], arm='r occlusion, g roughness, b height: metres = b * .5 - .15', lod=dict(nodes='head_LOD0..2', tris=[len(f) for f in Fs]))
    g.j['scenes'][0]['nodes'] = [g.node(name='vritra_head', children=top, extras=ex)]; g.save(f'{ROOT}/assets/models/vritra_head.glb')
if __name__ == '__main__': a = [int(x) for x in sys.argv[1:5]]; main(tuple(a) if len(a) == 4 else (150, 190, 120, 110))
