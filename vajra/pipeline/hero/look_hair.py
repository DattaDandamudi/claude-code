import sys; from look import *
B = Body(); D = B.d; P = [dict(v=B.v, f=B.T, n=B.n, mat=dict(base=(.24, .115, .062), rough=.5, sss=.6))]; parts, bones = pickle.load(open(S + '/hair.pkl', 'rb')); col, nrm, orm = (png(f'{S}/tex/hair_{k}.png') for k in ('col', 'nrm', 'orm'))
d = np.load(S + '/drape.npz')
if 'nocos' not in sys.argv:
    for p in pickle.load(open(S + '/costume.pkl', 'rb')): met = p.paint.startswith('bronze') or p.paint in ('boss', 'petal', 'vambrace', 'armlet', 'rope'); P.append(dict(v=p.V, f=tris(p.F)[0], mat=dict(base=(.6, .38, .16) if met else PC.get(p.paint, COL[p.mat]), rough=.35 if met else .7, metal=1. if met else 0., two=1)))
    for k in ('cowl', 'tail_a', 'tail_b', 'back', 'front', 'side_L', 'side_R', 'leg_L', 'leg_R'): G = d[k]; G = np.concatenate([G, G[:, :1]], 1) if k == 'cowl' else G; P.append(dict(v=G.reshape(-1, 3), f=tris(gridF(*G.shape[:2]))[0], mat=dict(base=(.03, .04, .11) if 'cowl' in k or 'tail' in k else (.42, .17, .025), rough=.8, two=1)))
for p in parts:
    if p.mat in ('hair', 'braid'): P.append(dict(v=p.V, f=tris(p.F)[0], n=p.meta.get('n'), uv=p.UV, mat=dict(base=(1, 1, 1), col=col, nrm=nrm, orm=orm, cut=.4 if p.mat == 'hair' and p.name != 'hair_cap' else 0, two=1, rough=1.)))
    else: P.append(dict(v=p.V, f=tris(p.F)[0], mat=dict(base=(.3, .04, .03), two=1)))
eo = 0
for i, (v, n) in enumerate(((D['p_eyes_v'], 0),)): P.append(dict(v=v, f=tris(D['p_eyes_f'])[0], mat=dict(base=(.25, .2, .18), rough=.1)))
cams = []
for k in sys.argv[2].split(','): x, y, z, dist, fov = VIEWS[k]; n = np.hypot(x, y); dz = .55 if k == 'ht' else .08; cams.append([x / n * dist * 1.6, y / n * dist * 1.6 - .03, z + dz * dist, 0, -.03, z, fov])
preview(P, cams, f'{S}/r/{sys.argv[1]}.png', size=(620, 640), spp=6, nao=5, grid=min(3, len(cams)))
