"""look_pose.py out Clip@t ... : flat-colour skinning check of S/asm.pkl from two sides"""
import sys, pickle; from look import *; D = pickle.load(open(S + '/asm.pkl', 'rb')); parts, rig = D['parts'], D['rig']; A = rig.poseM(); ims = []; from PIL import Image
for a in sys.argv[2:]:
    c, t = a.split('@'); M = rig.clipM(c, float(t)); P = []; bad = 0
    for p in parts:
        n = p.meta.get('n'); f = tris(p.F)[0]; n = vnormals(p.V, f) if n is None else n; v, n = unskin(p.V, p.W, A, n); v, n = skin(v, p.W, M, n); met = p.paint in ('bronze_plain', 'bronze', 'boss', 'petal', 'vambrace', 'armlet', 'rope'); col = (.6, .38, .16) if met else {'skin': (.24, .12, .065), 'eye': (.3, .25, .2), 'lash': (.02, .02, .02), 'mouth': (.3, .2, .2), 'scarf': (.02, .03, .08)}.get(p.mat, PC.get(p.paint, (.42, .17, .03) if p.mat == 'cloth' else COL.get(p.mat, (.1, .06, .04)))); P.append(dict(v=v, f=f, n=n, mat=dict(base=col, rough=.35 if met else .7, metal=1. if met else 0., two=1 if p.mat in ('scarf', 'cloth', 'hair', 'lash') else 0)))
    h = np.concatenate([q['v'] for q in P]); m = (h.min(0) + h.max(0)) / 2; d = max(1.5, np.ptp(h, axis=0).max()) * 2.1; f = S + '/r/_p.png'; preview(P, [[m[0] + d * .55, m[1] - d * .8, m[2] + .25 * d, *m, 30], [m[0] - d * .5, m[1] + d * .85, m[2] + .2 * d, *m, 30]], f, size=(460, 520), spp=3, nao=4, grid=2); ims.append(np.array(Image.open(f)))
k = 2; rows = [np.concatenate(ims[i:i + k] + [np.zeros_like(ims[0])] * (k - len(ims[i:i + k])), 1) for i in range(0, len(ims), k)]; Image.fromarray(np.concatenate(rows)).save(f'{S}/r/{sys.argv[1]}.png')
