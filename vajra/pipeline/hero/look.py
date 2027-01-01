"""Flat-colour check of the modelled pose: look.py out.png [views] [pkl...]"""
import sys, pickle; from geo import *
COL = {'cloth': (.55, .42, .28), 'leather': (.11, .055, .03), 'scarf': (.05, .07, .2), 'hair': (.02, .015, .013), 'braid': (.02, .015, .013)}; PC = {'bronze_plain': (.6, .38, .16), 'bronze': (.6, .38, .16), 'boss': (.6, .38, .16), 'antariya': (.62, .30, .06), 'hem': (.3, .05, .03), 'sash': (.28, .05, .035), 'lamella': (.16, .075, .04)}
VIEWS = {'f': (0, -1, 1.0, 1.9, 26), 'b': (0, 1, 1.0, 1.9, 26), 'q': (.75, -.66, 1.0, 1.9, 26), 'Q': (-.75, .66, 1.0, 1.9, 26), 's': (1, 0, 1, 1.9, 26), 'tf': (0, -1, 1.18, 1.3, 26), 'tq': (.75, -.66, 1.18, 1.3, 26), 'tb': (0, 1, 1.18, 1.3, 26), 'tQ': (-.7, .7, 1.18, 1.3, 26), 'lf': (0, -1, .5, 1.9, 30), 'lb': (0, 1, .5, 1.9, 30), 'lq': (.8, -.6, .5, 1.9, 30), 'hq': (.75, -.66, 1.56, .95, 18), 'hf': (0, -1, 1.56, .95, 18), 'hs': (1, 0, 1.56, .95, 18), 'hb': (0, 1, 1.56, .95, 18), 'ht': (.3, -.5, 1.62, .95, 18)}
if __name__ == '__main__':
    out, views, files = sys.argv[1], sys.argv[2].split(','), sys.argv[3:]; B = Body(); P = [dict(v=B.v, f=B.T, n=B.n, mat=dict(base=(.30, .16, .09), rough=.5, sss=.8))]
    for f in files:
        for p in pickle.load(open(f'{S}/{f}.pkl', 'rb')): met = p.paint.startswith('bronze') or p.paint == 'boss'; P.append(dict(v=p.V, f=tris(p.F)[0], mat=dict(base=PC.get(p.paint, COL[p.mat]), rough=.35 if met else .7, metal=1. if met else 0., two=1)))
    cams = []
    for k in views: x, y, z, dist, fov = VIEWS[k]; n = np.hypot(x, y); dz = .55 if k == 'ht' else .08; cams.append([x / n * dist * 1.6, y / n * dist * 1.6 - .03, z + dz * dist, 0, -.03, z, fov])
    preview(P, cams, f'{S}/r/{out}.png', size=(520, 640), spp=4, nao=5, grid=int(len(cams) if len(cams) < 4 else 3)); print(sum(len(p['f']) for p in P[1:]), 'tris')
