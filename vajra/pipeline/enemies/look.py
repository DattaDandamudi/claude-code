"""look.py <husk|brute|spitter> <out name> h [region=x0,y0,z0,x1,y1,z1] [views=az:el,..] [size=WxH] [zoom=] [center=x,y,z] [low=1]   clay preview of a sculpt"""
import sys, importlib, time; from clay import *; from cfg import S
n, out, h = sys.argv[1], sys.argv[2], float(sys.argv[3]); a = dict(x.split('=', 1) for x in sys.argv[4:]); m = importlib.import_module(n); t = time.time(); kw = {}
if 'region' in a: q = [float(x) for x in a['region'].split(',')]; kw = dict(lo=np.array(q[:3]), hi=np.array(q[3:]))
if 'part' in a:
    v, mats, _ = getattr(m, a['part'])(h, low=a.get('low') == '1')
else:
    v = m.sculpt(h, low=a.get('low') == '1', **kw); mats = m.dress(v, a.get('low') == '1')
for i, o in mats:
    if o is not None: v.D = np.minimum(v.D, o.D)
print(v.n, 'sculpt', round(time.time() - t, 1), 's', flush=True); views = [tuple(float(x) for x in w.split(':')) for w in a.get('views', '20:5,200:5').split(',')]; rk = dict(size=tuple(int(x) for x in a.get('size', '700x760').split('x')), zoom=float(a.get('zoom', 1)))
if 'center' in a: rk['center'] = [float(x) for x in a['center'].split(',')]
if 'light' in a: rk['light'] = [float(x) for x in a['light'].split(',')]
sheet(v, f'{S}/r/{out}.png', views, **rk); print('done', round(time.time() - t, 1), 's')
