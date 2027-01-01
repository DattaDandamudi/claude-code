import sys; from hn import *; from rig import *; import json
d = np.load(S + '/body.npz'); G = json.load(open(S + '/groups.json')); r = Rig(d); W = top4(body_weights(d, r)); v = d['v']; f = d['f']; b = np.zeros(len(v), bool); b[G['body']] = 1; T = tris(f[b[f].all(1)])[0]
rest = unskin(v, W, r.poseM()); poses = [(None, 0)] + [(c, float(t)) for c, t in (a.split('@') for a in sys.argv[2:])]
ims = []; from PIL import Image
for c, t in poses:
    p = rest if c is None else skin(rest, W, r.clipM(c, t)); z = (p[G['body']].min(0) + p[G['body']].max(0)) / 2; cams = [[z[0] + x, z[1] + y, 1.1, z[0], z[1], .85, 28] for x, y in ((-1.6, -3.4), (3.4, 1.6))]
    preview([dict(v=p, f=T, mat=dict(base=(.42, .28, .2), rough=.55, sss=.6, two=1))], cams, S + '/r/_t.png', size=(330, 420), spp=2, nao=3); ims.append(np.array(Image.open(S + '/r/_t.png')))
k = 3; ims += [np.zeros_like(ims[0])] * (-len(ims) % k); Image.fromarray(np.concatenate([np.concatenate(ims[i:i + k], 1) for i in range(0, len(ims), k)])).save(S + '/r/' + sys.argv[1] + '.png')
