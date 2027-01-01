"""look_final.py out views [Clip@t] [k=part,part] -- textured preview of S/final.pkl, in the modelled pose or any library pose"""
import sys, pickle; from look import VIEWS; from geo import *
from PIL import Image; RES = int(os.environ.get('RES', '2048'))
def load(): D = pickle.load(open(S + '/final.pkl', 'rb')); return D['parts'], D['rig']
def tex(mats, half=True):
    o = {}
    for m in mats:
        f = 'hair' if m == 'braid' else m; o[m] = {}
        for k in ('col', 'nrm', 'orm'):
            q = f'{S}/tex/{f}_{k}.png'
            if os.path.exists(q): im = Image.open(q); im = im.resize((im.width * RES // 4096, im.height * RES // 4096), Image.BOX) if im.width > RES and m != 'hair' else im; o[m][k] = np.array(im.convert('RGBA' if m in ('hair', 'lash') and k == 'col' else 'RGB'))
    return o
M0 = dict(skin=dict(sss=.8), hair=dict(cut=.4, two=1), lash=dict(cut=.35, two=1, rough=.6), braid=dict(two=1), cloth=dict(two=1), scarf=dict(two=1), mouth=dict(rough=.35), eye={}, leather=dict(metal=1.))
def scene(parts, rig, clip=None, t=0, only=None):
    T = tex({p.mat for p in parts}); out = []; M = None
    if clip: A = rig.poseM(); M = rig.clipM(clip, t)
    for p in parts:
        if only and p.name not in only: continue
        n = p.meta.get('n'); f = tris(p.F)[0]; n = vnormals(p.V, f) if n is None else n; v = p.V
        if clip: v, n = unskin(v, p.W, A, n); v, n = skin(v, p.W, M, n)
        m = dict(base=(1, 1, 1), rough=1.); m.update(M0[p.mat]); m.update(T[p.mat])
        if p.name == 'hair_cap': m['cut'] = 0
        if p.col.min() < .995: q = p.col.mean(); # vertex tint is averaged here, the game uses it per vertex
        else: q = 1
        m['base'] = (q, q, q); out.append(dict(v=v, f=f, n=n, uv=p.atlas, mat=m))
    return out
if __name__ == '__main__':
    parts, rig = load(); clip = None; t = 0; only = None; sz = (620, 760)
    for a in sys.argv[3:]:
        if '@' in a: clip, t = a.split('@'); t = float(t)
        if a.startswith('k='): only = a[2:].split(',')
        if a.startswith('s='): sz = tuple(int(x) for x in a[2:].split('x'))
    V2 = dict(VIEWS); V2.update({'F': (.18, -1, 1.565, .34, 30), 'Fq': (.8, -.7, 1.565, .34, 30), 'Fs': (1, -.1, 1.565, .36, 30), 'E': (.12, -1, 1.572, .15, 26), 'hand': (-.9, -.5, .97, .45, 24), 'feet': (.6, -.8, .12, .7, 30), 'torso': (.35, -1, 1.18, .62, 30), 'belt': (.45, -1, .95, .42, 30), 'B2': (-.3, 1, 1.2, .9, 30)}); cams = []
    for k in sys.argv[2].split(','): x, y, z, d, fov = V2[k]; n = np.hypot(x, y); d *= 1.6; tx = -.43 if k == 'hand' else 0; ty = -.24 if k == 'hand' else -.05; cams.append([tx + x / n * d, ty + y / n * d, z + .05 * d, tx, ty, z, fov])
    preview(scene(parts, rig, clip, t, only), cams, f'{S}/r/{sys.argv[1]}.png', size=sz, spp=6, nao=8, grid=min(3, len(cams)))
