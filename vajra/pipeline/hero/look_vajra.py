import sys, pickle; from geo import *; a, v, gl = pickle.load(open(S + '/vajra.pkl', 'rb')); R = []
for ps, nm, dx in ((a, 'asthi', -.10), (v, 'vajra', .10), (gl, 'glow', .10)):
    t = {k: png(f'{S}/tex/w_{nm}_{k}.png', 'RGB') for k in ('col', 'nrm', 'orm')}
    if nm == 'glow': t['col'] = np.clip(png(f'{S}/tex/w_emi_col.png', 'RGB').astype(int) * 1.3 + 30, 0, 255).astype('u1')
    for p in ps: R.append(dict(v=p.V + [dx, 0, 0], f=tris(p.F)[0], n=p.meta['n'], uv=p.atlas, mat=dict(base=(1, 1, 1) if nm != 'glow' else (3, 3, 3), rough=1., metal=1. if nm != 'glow' else 0., **t)))
cams = {'all': [[0, -2.2, .25, 0, 0, 0, 27]], 'close': [[-.10, -.62, .22, -.10, 0, .17, 30], [.10, -.62, .22, .10, 0, .17, 30], [.10, -.5, .5, .10, 0, .30, 36], [-.1, -.5, .5, -.10, 0, .36, 30]]}[sys.argv[1]]
preview(R, cams, f'{S}/r/v_{sys.argv[1]}.png', size=(640, 1000) if sys.argv[1] == 'all' else (560, 640), spp=8, nao=8, grid=2 if sys.argv[1] == 'close' else 1)
