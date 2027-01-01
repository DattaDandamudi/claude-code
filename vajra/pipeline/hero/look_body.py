import sys; from hn import *; d = np.load(S + '/body.npz'); import json; G = json.load(open(S + '/groups.json'))
v = d['v']; body = np.zeros(len(v), bool); body[G['body']] = 1; f = d['f']; k = body[f].all(1); V, F, U, src = unweld(v, f[k], d['uv'][k]); T, _ = tris(F); Nw = vnormals(v, tris(f[k])[0])[src]; U = U * [1, -1] + [0, 1]
sk = png(MH + '/skins/young_caucasian_female/young_lightskinned_female_diffuse.png'); parts = [dict(v=V, f=T, n=Nw, uv=U, mat=dict(col=sk, base=(.36, .235, .165), rough=.5, sss=1))]
tx = {'eyes': ('eyes/materials/brown_eye.png', 0, .15), 'lashes': ('eyelashes/eyelashes02/eyelashes02.png', .3, .6), 'brows': ('eyebrows/eyebrow001/eyebrow001.png', .35, .6), 'teeth': ('teeth/teeth_base/teeth.png', 0, .3)}
for n, (t, cut, r) in tx.items(): a, b, c, _ = unweld(d[f'p_{n}_v'], d[f'p_{n}_f'], d[f'p_{n}_uv']); parts.append(dict(v=a, f=tris(b)[0], uv=c * [1, -1] + [0, 1], mat=dict(col=png(f'{MH}/{t}'), cut=cut or .5, rough=r, two=1, base=(1, 1, 1) if n != 'brows' else (.3, .25, .2))))
hz = v[G['body']][:, 2].max(); print('height', hz)
e = d['p_eyes_v'].mean(0); fz = e[2] - .03
if 'face' in sys.argv: preview(parts, [[0, -1.0, fz, 0, 0, fz, 17], [.55, -.85, fz, 0, 0, fz, 17], [1, -.02, fz, 0, -.02, fz, 17]], S + '/r/face.png', size=(520, 640), spp=4, nao=5)
if 'body' in sys.argv: preview(parts, [[0, -4, .95, 0, 0, .87, 26], [3, -2.7, .95, 0, 0, .87, 26], [0, 4, .95, 0, 0, .87, 26]], S + '/r/body.png', size=(460, 860), spp=4, nao=4)
