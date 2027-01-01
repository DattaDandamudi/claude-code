"""look_morph.py : the five face shapes side by side, from S/final.pkl -> S/r/morph.png"""
import sys; import look_final as LF; from geo import *; from PIL import Image
parts, rig = LF.load(); ims = []
for k in ([], [('blink', 1)], [('brow_down', 1)], [('jaw_open', 1)], [('mouth_smile', 1)], [('mouth_frown', 1)]):
    ps = [p for p in parts if p.V[:, 2].max() > 1.40 and p.mat != 'cloth']; keep = []
    for p in ps:
        keep.append(p.V)
        for n, w in k:
            if 'morph' in p.meta and n in p.meta['morph']: p.V = p.V + w * p.meta['morph'][n]
    nn = [(p, p.meta.get('n')) for p in ps]
    for p, n in nn:
        if k and 'morph' in p.meta and p.mat == 'skin': p.meta.pop('n', None)
    f = S + '/r/_m.png'; preview(LF.scene(ps, rig), [[.16, -.58, 1.58, 0, -.06, 1.555, 26]], f, size=(420, 480), spp=4, nao=6, grid=1); ims.append(np.array(Image.open(f)))
    for p, v in zip(ps, keep): p.V = v
    for p, n in nn:
        if n is not None: p.meta['n'] = n
Image.fromarray(np.concatenate([np.concatenate(ims[:3], 1), np.concatenate(ims[3:], 1)])).save(S + '/r/morph.png')
