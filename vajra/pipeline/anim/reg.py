"""Registry: every clip is a function returning an Act (or a dict with channels); proof() builds, checks and draws it."""
from keys import *
CLIPS = {}
def clip(f): CLIPS[f.__name__] = f; return f
def finish(name):
    WARN.clear(); a = CLIPS[name](); c = a.build()
    if a.loop and getattr(a, 'ev', {}).get('gait'): # toes uncurl over a few frames after they leave the ground
        for k in ('ftL', 'ftR'):
            v = c[k][:-1, 0].copy(); [v.__setitem__(i % len(v), max(v[i % len(v)], v[(i - 1) % len(v)] * .6)) for i in range(2 * len(v))]; v = gaussian_filter1d(v, .6, mode='wrap'); c[k] = np.append(v, v[0])[:, None]
    c = c if np.ptp(a.tr[:, 1]) > .01 else grounded(c, a.loop); 
    if name == 'GetUp': k = take(finish('Knockdown')[1], slice(-1, None)); c = mix({q: np.repeat(k[q], len(c['hip']), 0) for q in c}, c, ease(np.arange(len(c['hip'])) / FPS, -.02, .16)) # leaves exactly from where she lies
    D, P, info = solve(c); return a, c, D, P, info, list(WARN)
# the library's own standing pose: every action leaves from it and comes home to it
FEET = dict(L=(.18, .275, -6), R=(-.265, -.16, -44))
IDLE = dict(hip=(0, -.04, -.036), hr=(-13, -3, 0), ch=(-13, 9, 0), hd=(-2, 6, 1), R=('c', .13, -.48, .1), L=('c', .15, -.49, .13), Re=(.17, -.18, -.97), Le=(.14, -.21, -.97), Rw=(2, -6, -6), Lw=(6, 6, -4), Rf='grip', Lf='relax', Rc=(0, 0), Lc=(0, 0))
if __name__ == '__main__':
    import sys, argparse, importlib, view; from check import report
    for m in ('clips_hero', 'clips_move', 'clips_foes'):
        try: importlib.import_module(m)
        except ModuleNotFoundError as e: 
            if e.name != m: raise
    a = argparse.ArgumentParser(); a.add_argument('clips', nargs='+'); a.add_argument('--n', type=int, default=9); a.add_argument('--t'); a.add_argument('--views', default='front,side'); a.add_argument('--w'); a.add_argument('--a'); a.add_argument('--b'); a.add_argument('--world', action='store_true'); a.add_argument('--size', default='185x235'); a.add_argument('--scale', type=float); a = a.parse_args(); import fnmatch, reg
    for p in a.clips:
        for n in [c for c in reg.CLIPS if fnmatch.fnmatch(c, p)]:
            act, c, D, P, info, warn = reg.finish(n); w = a.w or getattr(act, 'wpn', 'vajra'); report(n, D, P, act.tr, info, act.loop, w != 'none'); print('   mesh low', ' '.join(f'{100 * view.skin(D[i], P[i])[0][:, 1].min():.0f}' for i in range(0, len(P), 3))); [print('   !', x) for x in warn]; PP = P + act.tr[:, None] if a.world else P
            t = [float(x) for x in a.t.split(',')] if a.t else np.linspace(float(a.a or 0), float(a.b or act.dur), a.n); print(view.sheet(n, D, PP, times=t, views=a.views.split(','), wpn=None if w == 'none' else w, size=tuple(int(x) for x in a.size.split('x')), scale=a.scale))
