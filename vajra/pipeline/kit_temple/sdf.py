"""Small SDF sculpting bench for the carved beasts: smooth-blended primitives on a grid, marching cubes, quadric decimation, normals from the field."""
import numpy as np, os, hashlib, inspect
from math import pi, sin, cos
from skimage.measure import marching_cubes
from scipy.ndimage import map_coordinates
import fast_simplification
import tk

class Clay:
    def __init__(s, lo, hi, h, sym=True):
        s.lo = np.array(lo, float); s.h = h; s.n = np.ceil((np.array(hi) - lo) / h).astype(int) + 1; s.D = np.full(s.n, 9., np.float32); s.sym = sym; s.ax = [s.lo[k] + np.arange(s.n[k]) * h for k in range(3)]
    def _sub(s, lo, hi, pad):
        i0 = np.maximum(0, np.floor((np.array(lo) - pad - s.lo) / s.h).astype(int)); i1 = np.minimum(s.n, np.ceil((np.array(hi) + pad - s.lo) / s.h).astype(int) + 1); sl = tuple(slice(a, max(a, b)) for a, b in zip(i0, i1)); g = np.meshgrid(*[s.ax[k][sl[k]] for k in range(3)], indexing='ij'); return sl, np.stack(g, -1).astype(np.float32)
    def _put(s, fn, lo, hi, k, op, mirror):
        lo, hi = np.minimum(lo, hi), np.maximum(lo, hi)
        for m in ((1, -1) if (s.sym if mirror is None else mirror) else (1,)):
            l, h = (lo, hi) if m == 1 else (np.array([-hi[0], lo[1], lo[2]]), np.array([-lo[0], hi[1], hi[2]])); sl, P = s._sub(l, h, k + 3 * s.h)
            if 0 in P.shape: continue
            if m == -1: P = P * np.array([-1, 1, 1], np.float32)
            d = fn(P); D = s.D[sl]
            if op == '+': q = np.clip(.5 + .5 * (D - d) / max(k, 1e-6), 0, 1); s.D[sl] = D * (1 - q) + d * q - k * q * (1 - q)
            elif op == '-': q = np.clip(.5 - .5 * (D + d) / max(k, 1e-6), 0, 1); s.D[sl] = D * (1 - q) - d * q + k * q * (1 - q)
            else: s.D[sl] = D + d
        return s
    def ell(s, c, r, k=.05, op='+', rot=None, mirror=None):
        """Ellipsoid; rot = 3x3 applied to local axes."""
        c, r = np.array(c, np.float32), np.array(np.broadcast_to(r, 3), np.float32); A = None if rot is None else np.asarray(rot, np.float32)
        def f(P): q = P - c; q = q if A is None else q @ A; a = np.sqrt(((q / r) ** 2).sum(-1)); b = np.sqrt(((q / r ** 2) ** 2).sum(-1)); return a * (a - 1) / np.maximum(b, 1e-6)
        m = float(r.max()) if rot is not None else r; return s._put(f, c - m, c + m, k, op, mirror)
    def cap(s, a, b, ra, rb=None, k=.05, op='+', mirror=None):
        """Tapered capsule."""
        a, b = np.array(a, np.float32), np.array(b, np.float32); rb = ra if rb is None else rb; ab = b - a; L2 = float(ab @ ab) + 1e-12
        def f(P): q = P - a; t = np.clip((q @ ab) / L2, 0, 1); return np.linalg.norm(q - t[..., None] * ab, axis=-1) - (ra + (rb - ra) * t)
        m = max(ra, rb); return s._put(f, np.minimum(a, b) - m, np.maximum(a, b) + m, k, op, mirror)
    def tube(s, P, r, k=.02, op='+', mirror=None, joint=.0):
        P = np.asarray(P, float); r = np.broadcast_to(np.asarray(r, float), (len(P),))
        a, b = P[:-1], P[1:]; ab = b - a; L2 = (ab ** 2).sum(1) + 1e-12
        def f(X):
            out = np.full(X.shape[:-1], 9., np.float32)
            for i in range(len(a)): q = X - a[i].astype(np.float32); t = np.clip((q @ ab[i].astype(np.float32)) / L2[i], 0, 1); out = np.minimum(out, np.linalg.norm(q - t[..., None] * ab[i].astype(np.float32), axis=-1) - (r[i] + (r[i + 1] - r[i]) * t))
            return out
        m = float(r.max()); return s._put(f, P.min(0) - m, P.max(0) + m, k, op, mirror)
    def box(s, c, hs, rad=.02, k=.02, op='+', rot=None, mirror=None):
        c, hs = np.array(c, np.float32), np.array(hs, np.float32) - rad; A = None if rot is None else np.asarray(rot, np.float32)
        def f(P): q = P - c; q = np.abs(q if A is None else q @ A) - hs; return np.linalg.norm(np.maximum(q, 0), axis=-1) + np.minimum(q.max(-1), 0) - rad
        m = np.linalg.norm(hs + rad) if rot is not None else hs + rad; return s._put(f, c - m, c + m, k, op, mirror)
    def curl(s, c, r, n, u, turns=1.4, thick=.32, k=.01, mirror=None, lift=.0, flip=1):
        """Snail curl of radius r centred on c in the plane spanned by u and n x u."""
        n, u = tk.unit(n), np.array(u, float); u = tk.unit(u - n * (u @ n)); v = np.cross(n, u) * flip; t = np.linspace(0, 1, 16); a = t * turns * 2 * pi; rr = r * (1 - .82 * t); P = np.array(c) + (np.cos(a) * rr)[:, None] * u + (np.sin(a) * rr)[:, None] * v + (t * r * .35 + lift)[:, None] * n
        return s.tube(P, r * thick * (1 - .35 * t), k, mirror=mirror)
    def beads(s, P, r, k=.004, mirror=None):
        for p in P: s.ell(p, r, k, mirror=mirror)
        return s
    def field(s, fn, lo, hi): return s._put(fn, np.array(lo, float), np.array(hi, float), 0, '*', False)
    def mesh(s, target, mat, uvoff=(0, 0), agg=6):
        st = (1, 2, 4)[tk.Q.lod]; h = s.h * st; D = s.D[::st, ::st, ::st]; D = np.pad(D - (0, .15, .30)[tk.Q.lod] * h, 1, constant_values=1.); v, f, _, _ = marching_cubes(D, 0.); f = f[:, ::-1] if _inward(v, f) else f; v, f = fast_simplification.simplify(v.astype(np.float32), f.astype(np.int32), target_count=min(target, len(f)), agg=agg + 2 * tk.Q.lod); G = np.stack([map_coordinates(g, v.T, order=1) for g in np.gradient(D)], 1); n = G / np.maximum(1e-9, np.linalg.norm(G, axis=1, keepdims=True)); X = s.lo + (v - 1) * h
        ln = np.linalg.norm(np.cross(X[f[:, 1]] - X[f[:, 0]], X[f[:, 2]] - X[f[:, 0]]), axis=1); f = f[ln > 1e-9]; fn = np.cross(X[f[:, 1]] - X[f[:, 0]], X[f[:, 2]] - X[f[:, 0]]); fn /= np.linalg.norm(fn, axis=1, keepdims=True); N = n[f]; bad = (N * fn[:, None]).sum(2) < .25; N = np.where(bad[..., None], fn[:, None], N)
        return tk.Geo().add(X, f, tk.boxuv(X, f, uvoff), mat, -1., 70., N=N)
def _inward(v, f): a, b, c = v[f[:, 0]], v[f[:, 1]], v[f[:, 2]]; return (np.cross(a, b) * c).sum() < 0

CACHE = os.environ.get('KIT_CACHE', os.path.join(os.path.dirname(os.path.abspath(__file__)), '.cache'))
def sculpt(fn, target, mat, *a, **k):
    """fn(*a) -> Clay, cached on disk by its source; returns the decimated Geo."""
    os.makedirs(CACHE, exist_ok=True); key = hashlib.md5((inspect.getsource(fn) + inspect.getsource(Clay) + repr(a)).encode()).hexdigest()[:12]; p = f'{CACHE}/{fn.__name__}_{key}.npz'
    if os.path.exists(p): z = np.load(p); c = Clay.__new__(Clay); c.D, c.lo, c.h = z['D'], z['lo'], float(z['h'])
    else: c = fn(*a); np.savez(p, D=c.D, lo=c.lo, h=c.h)
    return c.mesh(target, mat, **k)
