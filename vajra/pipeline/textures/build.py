"""Build material maps as PNG into $VAJRA_TEX_CACHE/out.   python3 pipeline/textures/build.py [name ...]    (then encode.py)"""
import sys, time, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from recipes import *
OUT = os.path.join(CACHE, 'out')
if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    for name in sys.argv[1:] or list(R):
        f, n, tile = R[name]; t = time.time(); o = f(n, tile)
        save(f'{OUT}/{name}_col.png', o['col']); save(f'{OUT}/{name}_nrm.png', enc(o['nrm']))
        # ARM ships at half resolution. Roughness absorbs the normal variance it cannot show (Toksvig / LEAN), so speculars do not sparkle.
        m = n // 2; q = o['nrm'].reshape(m, 2, m, 2, 3).mean((1, 3)); a = o['arm'].reshape(m, 2, m, 2, 3).mean((1, 3)); l2 = np.clip((q * q).sum(-1), .3, 1)
        a[..., 1] = np.clip(a[..., 1] ** 4 + np.minimum((1 - l2) * .5, .12), 0, 1) ** .25; save(f'{OUT}/{name}_arm.png', a)
        L = s2l(o['col']).mean((0, 1)); print(f"{name:18s} {n} {time.time()-t:5.1f}s  linear {L.round(3)}  rough {a[...,1].mean():.2f} ({np.percentile(a[...,1],5):.2f}-{np.percentile(a[...,1],95):.2f})  ao {a[...,0].mean():.2f}  metal {a[...,2].mean():.2f}  tilt {np.degrees(np.arccos(np.clip(o['nrm'][...,2],-1,1))).mean():.1f}", flush=True)
