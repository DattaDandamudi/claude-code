"""Quick look: python pv.py piece[,piece] [lod] [cam=x,y,z tgt=x,y,z fov=] -> scratch PNG. Prints triangle counts and bounds."""
import sys, time, importlib; sys.path.insert(0, __file__.rsplit('/', 1)[0])
import tk, bake, registry, numpy as np
a = [x for x in sys.argv[1:] if '=' not in x]; o = dict(x.split('=', 1) for x in sys.argv[1:] if '=' in x); out = o.get('out', 'pv.png'); lods = [int(q) for q in (a[1] if len(a) > 1 else '0').split(',')]
g = tk.Geo(); x = 0; first = None
for name in a[0].split(','):
    for l in lods:
        t = time.time(); q = registry.gen(name, l); lo, hi = q.bounds(); w = hi[0] - lo[0]; off = 0 if first is None else x + w / 2 + float(o.get('gap', .5)); g.put(q, tk.T(off, 0, 0)); x = off + w / 2; first = 1; print(f'{name} L{l} tris {q.tris} size {np.round(hi - lo, 3)} min {np.round(lo, 3)} max {np.round(hi, 3)} {time.time() - t:.2f}s')
pr = bake.finish(g, k=int(o.get('k', 24)), ground=True, verbose=True, R=float(o.get('R', 2.5))); print('verts', sum(len(q['pos']) for q in pr), 'tris', sum(len(q['idx']) for q in pr)); P = np.concatenate([q['pos'] for q in pr]); lo, hi = P.min(0), P.max(0); c = (lo + hi) / 2; r = np.linalg.norm(hi - lo) / 2
f = lambda s: [float(v) for v in s.split(',')]; tgt = f(o['tgt']) if 'tgt' in o else c; fov = float(o.get('fov', 32)); az, el = f(o.get('dir', '28,14')); d = r / np.sin(np.radians(fov / 2)) * float(o.get('zoom', .82)); cam = f(o['cam']) if 'cam' in o else tgt + d * np.array([np.sin(np.radians(az)) * np.cos(np.radians(el)), np.sin(np.radians(el)), np.cos(np.radians(az)) * np.cos(np.radians(el))])
sz = tuple(int(v) for v in o.get('size', '900x900').split('x')); bake.preview(pr, out, cam, tgt, sz, fov, show=o.get('show'), ground=o.get('ground', '1') == '1', sun=f(o.get('sun', '.55,.62,.56')), exposure=float(o.get('exp', 1)))
