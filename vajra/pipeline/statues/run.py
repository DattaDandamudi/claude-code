"""python <piece>.py out.png h [key=value ...]   keys: views=az:el,az:el  size=WxH  zoom  center=x,y,z  save=path.npz  load=path.npz  finish=1"""
import sys, time, os
from clay import *


def main(sculpt, finish, views):
    t = time.time(); out, h = sys.argv[1], float(sys.argv[2]); a = dict(x.split('=', 1) for x in sys.argv[3:])
    if 'load' in a: v = Vol.load(a['load'])
    else:
        v = sculpt(h); print(v.n, 'sculpt', round(time.time() - t, 1), flush=True)
        if a.get('finish', '0') == '1': v = finish(v)
        if 'save' in a: v.save(a['save'])
    if 'views' in a: views = [tuple(float(x) for x in w.split(':')) for w in a['views'].split(',')]
    kw = dict(size=tuple(int(x) for x in a.get('size', '560x640').split('x')), zoom=float(a.get('zoom', 1)))
    if 'center' in a: kw['center'] = [float(x) for x in a['center'].split(',')]
    if 'light' in a: kw['light'] = [float(x) for x in a['light'].split(',')]
    sheet(v, out, views, **kw); print('done', round(time.time() - t, 1))


TMP = os.environ.get('STATUES_TMP') or os.path.join(__import__('tempfile').gettempdir(), 'vajra_statues')


def cached(name, h, fn=None, *deps):
    """The sculpt of a module (or one part of it, fn) at voxel size h, kept on disk while that part's source and the modules in deps do not change."""
    import importlib, inspect, hashlib; m = importlib.import_module(name); f = fn or m.sculpt; key = hashlib.md5((inspect.getsource(f) + ''.join(open(importlib.import_module(d).__file__).read() for d in deps)).encode()).hexdigest()[:8]; p = f'{TMP}/vol/{name}_{f.__name__}_{h:.5f}_{key}.npz'
    if os.path.exists(p): return Vol.load(p)
    v = f(h); os.makedirs(f'{TMP}/vol', exist_ok=True); v.save(p); return v
