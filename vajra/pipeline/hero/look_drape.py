import sys; from look import *
d = np.load(S + '/drape.npz'); B = Body(); P = [dict(v=B.v, f=B.T, n=B.n, mat=dict(base=(.30, .16, .09), rough=.5, sss=.8))]
if 'cos' in sys.argv:
    for p in pickle.load(open(S + '/costume.pkl', 'rb')): met = p.paint.startswith('bronze') or p.paint == 'boss'; P.append(dict(v=p.V, f=tris(p.F)[0], mat=dict(base=PC.get(p.paint, COL[p.mat]), rough=.35 if met else .7, metal=1. if met else 0., two=1)))
for k in d.files:
    if d[k].ndim == 3 and k not in sys.argv:
        G = d[k]; G = np.concatenate([G, G[:, :1]], 1) if k == 'cowl' else G; P.append(dict(v=G.reshape(-1, 3), f=tris(gridF(*G.shape[:2]))[0], mat=dict(base=(.06, .08, .22) if 'cowl' in k or 'tail' in k else (.42, .17, .025), rough=.8, two=1)))
cams = []
for k in sys.argv[2].split(','): x, y, z, dist, fov = VIEWS[k]; n = np.hypot(x, y); cams.append([x / n * dist * 1.6, y / n * dist * 1.6 - .03, z + .08 * dist, 0, -.03, z, fov])
preview(P, cams, f'{S}/r/{sys.argv[1]}.png', size=(520, 640), spp=4, nao=5, grid=min(3, len(cams)))
