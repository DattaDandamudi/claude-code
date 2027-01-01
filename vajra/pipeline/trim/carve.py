"""Python face of carve.c: a small relief-sculpting toolkit. Units are centimetres, x right, y up, z out of the wall. 10.24 px per cm."""
import ctypes as C, os, subprocess, hashlib, numpy as np
HERE = os.path.dirname(os.path.abspath(__file__))
SCRATCH = os.environ.get('TRIM_SCRATCH', '/tmp/claude-0/s/735038816255/scratchpad/trimsheet')
os.makedirs(SCRATCH, exist_ok=True)
os.environ.setdefault('OMP_NUM_THREADS', '3')
def _build():
    src = open(HERE + '/carve.c', 'rb').read(); so = f'{SCRATCH}/carve_{hashlib.md5(src).hexdigest()[:10]}.so'
    if not os.path.exists(so): subprocess.check_call(['gcc', '-O3', '-march=native', '-ffast-math', '-fopenmp', '-shared', '-fPIC', HERE + '/carve.c', '-o', so, '-lm'])
    return C.CDLL(so)
L = _build(); F = np.float32
def _p(a): return None if a is None else a.ctypes.data_as(C.c_void_p)
f_ = C.c_float

def spline(pts, n=48, closed=False):
    """Centripetal Catmull-Rom through pts (any dimension), resampled to n points evenly by arc length."""
    P = np.asarray(pts, float)
    if P.ndim == 1: P = P[:, None]
    if len(P) == 2: return P[0] + (P[1] - P[0]) * np.linspace(0, 1, n)[:, None]
    if closed: P = np.vstack([P[-1], P, P[0], P[1]])
    else: P = np.vstack([2 * P[0] - P[1], P, 2 * P[-1] - P[-2]])
    out = []; m = 24
    for i in range(1, len(P) - 2):
        p0, p1, p2, p3 = P[i - 1:i + 3]; t1 = max(np.linalg.norm(p1 - p0), 1e-6) ** .5; t2 = t1 + max(np.linalg.norm(p2 - p1), 1e-6) ** .5; t3 = t2 + max(np.linalg.norm(p3 - p2), 1e-6) ** .5
        t = np.linspace(t1, t2, m, endpoint=False)[:, None]
        a1 = (t1 - t) / t1 * p0 + t / t1 * p1; a2 = (t2 - t) / (t2 - t1) * p1 + (t - t1) / (t2 - t1) * p2; a3 = (t3 - t) / (t3 - t2) * p2 + (t - t2) / (t3 - t2) * p3
        b1 = (t2 - t) / t2 * a1 + t / t2 * a2; b2 = (t3 - t) / (t3 - t1) * a2 + (t - t1) / (t3 - t1) * a3
        out.append((t2 - t) / (t2 - t1) * b1 + (t - t1) / (t2 - t1) * b2)
    out = np.vstack(out + ([] if closed else [P[-2][None]])); Q = np.vstack([out, out[:1]]) if closed else out
    s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(Q, axis=0), axis=1))]; u = np.linspace(0, s[-1], n, endpoint=not closed)
    return np.stack([np.interp(u, s, Q[:, k]) for k in range(Q.shape[1])], 1)
def lerp_r(r, n):
    r = np.atleast_1d(np.asarray(r, float)); return np.interp(np.linspace(0, 1, n), np.linspace(0, 1, len(r)), r) if len(r) > 1 else np.full(n, r[0])
def rotm(rz=0, ry=0, rx=0):
    a, b, c = np.radians([rz, ry, rx]); Rz = np.array([[np.cos(a), -np.sin(a), 0], [np.sin(a), np.cos(a), 0], [0, 0, 1]]); Ry = np.array([[np.cos(b), 0, np.sin(b)], [0, 1, 0], [-np.sin(b), 0, np.cos(b)]]); Rx = np.array([[1, 0, 0], [0, np.cos(c), -np.sin(c)], [0, np.sin(c), np.cos(c)]])
    return (Rz @ Ry @ Rx).T
def smooth(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)

class Sdf:
    """CSG of smooth-blended primitives. group(k) starts a blend group; strokes inside it melt together with radius k; groups join with k2."""
    def __init__(s): s.P = []; s.G = []; s.sid = 0; s.names = {}; s.M = None; s.mirror_x = None
    def group(s, k=1., k2=0., sub=False): s.G.append([k, 1. if sub else 0., k2, 0]); return s
    def _new(s, name): s.sid += 1; s.names.setdefault(name, []).append(s.sid); return s.sid
    def _add(s, q):
        s.P.append(q)
    def stroke(s, pts, r, n=None, zs=1., name=None):
        P = np.asarray(pts, float); L_ = np.linalg.norm(np.diff(P, axis=0), axis=1).sum(); n = n or int(np.clip(L_ / 1.0, 6, 60)); Q = spline(P, n) if len(P) > 1 else np.vstack([P, P]); n = len(Q); R = lerp_r(r, n); i_ = s._new(name)
        if len(np.atleast_1d(r)) == len(P) and len(P) > 2:  # radii belong to control points
            d = [np.argmin(np.linalg.norm(Q - p, axis=1)) for p in P]; d = np.maximum.accumulate(d) + np.arange(len(d)) * 1e-4; R = np.interp(np.arange(n), d, np.asarray(r, float)); k = np.ones(5) / 5; R = np.convolve(np.pad(R, 2, 'edge'), k, 'valid')
        for m in ([0, 1] if s.mirror_x is not None else [0]):
            if m: i_ = s._new(name)
            for a, b, ra, rb in zip(Q[:-1], Q[1:], R[:-1], R[1:]):
                a = a.copy(); b = b.copy()
                if m: a[0] = 2 * s.mirror_x - a[0]; b[0] = 2 * s.mirror_x - b[0]
                s._add([0, i_, len(s.G) - 1, *a, *b, ra, rb, 0, 0, 0, 0, 0, 0, 0, 0, zs])
        return s
    def ell(s, c, r, rz=0, ry=0, rx=0, name=None):
        for m in ([0, 1] if s.mirror_x is not None else [0]):
            c_ = (2 * s.mirror_x - c[0], c[1], c[2]) if m else c; M = rotm(-rz, -ry, rx) if m else rotm(rz, ry, rx); r_ = np.atleast_1d(r) * np.ones(3)
            s._add([1, s._new(name), len(s.G) - 1, *c_, *r_, 0, *M.ravel(), 1])
        return s
    def box(s, c, hs, rnd=.1, rz=0, ry=0, rx=0, name=None):
        for m in ([0, 1] if s.mirror_x is not None else [0]):
            c_ = (2 * s.mirror_x - c[0], c[1], c[2]) if m else c; M = rotm(-rz, -ry, rx) if m else rotm(rz, ry, rx)
            s._add([2, s._new(name), len(s.G) - 1, *c_, *hs, min(rnd, min(hs) * .999), *M.ravel(), 1])
        return s
    def trace(s, pat, zfloor=-3.):
        P = np.array(s.P, F); G = np.array(s.G, F); n = len(P)
        o = np.lexsort((P[:, 1], P[:, 2])); P = P[o]; bb = np.zeros((n, 5), F); pad = (G[:, 0].max() + G[:, 2].max()) * .5
        for i, q in enumerate(P):
            if q[0] == 0: r = max(q[9], q[10]); bb[i] = [min(q[3], q[6]) - r, max(q[3], q[6]) + r, min(q[4], q[7]) - r, max(q[4], q[7]) + r, max(q[5], q[8]) + r * q[19]]
            else: r = np.abs(q[10:19].reshape(3, 3).T) @ q[6:9]; bb[i] = [q[3] - r[0], q[3] + r[0], q[4] - r[1], q[4] + r[1], q[5] + r[2]]
        bb += np.array([-pad, pad, -pad, pad, pad], F)
        H = np.empty((pat.h, pat.w), F); I = np.empty((pat.h, pat.w), np.int32)
        L.sdf_trace(_p(P), _p(bb), n, _p(G), f_(pat.x0), f_(pat.y1), f_(pat.ppc), pat.w, pat.h, f_(zfloor), _p(H), _p(I)); s.ID = I
        return H
    def mask(s, name): return np.isin(s.ID, s.names.get(name, []))

class Patch:
    """A height canvas covering [x0,x1]x[y0,y1] cm. H holds cm of height, -1e6 where nothing is."""
    def __init__(s, x0, y0, x1, y1, ppc=10.24, fill=-1e6):
        s.ppc = ppc; s.x0, s.y0, s.y1 = x0, y0, y1; s.w = int(round((x1 - x0) * ppc)); s.h = int(round((y1 - y0) * ppc)); s.x1 = x1; s.H = np.full((s.h, s.w), fill, F)
        s.X = (x0 + (np.arange(s.w) + .5) / ppc).astype(F)[None, :]; s.Y = (y1 - (np.arange(s.h) + .5) / ppc).astype(F)[:, None]
    def like(s): return Patch(s.x0, s.y0, s.x1, s.y1, s.ppc)
    def add(s, H, k=0., where=None):
        """Union with another height field; k > 0 fillets the join."""
        if where is not None: H = np.where(where, H, -1e6).astype(F)
        if k > 0: h = np.clip(k - np.abs(s.H - H), 0, None); s.H = (np.maximum(s.H, H) + h * h * .25 / k * ((s.H > -1e5) & (H > -1e5))).astype(F)
        else: s.H = np.maximum(s.H, H)
        return s
    def sdf(s, sd, k=0., zfloor=-3.): H = sd.trace(s, zfloor); s.add(H, k); return H
    def grid(s, V, attr=None, M=None):
        V = np.ascontiguousarray(V, F); s.H = np.ascontiguousarray(s.H, F); A = None if attr is None else np.ascontiguousarray(attr, F)
        L.raster_grid(_p(V), V.shape[1], V.shape[0], f_(s.x0), f_(s.y1), f_(s.ppc), s.w, s.h, _p(s.H), _p(M), _p(A)); return s
    def z(s, pts):
        """Surface height under 2D points."""
        p = np.atleast_2d(pts); x = np.clip(((p[:, 0] - s.x0) * s.ppc).astype(int), 0, s.w - 1); y = np.clip(((s.y1 - p[:, 1]) * s.ppc).astype(int), 0, s.h - 1); return s.H[y, x]
    def dist(s, path, maxd=3.):
        p = np.ascontiguousarray(np.asarray(path)[:, :2], F); D, S, T = (np.zeros((s.h, s.w), F) for _ in range(3)); L.poly_dist(_p(p), len(p), f_(s.x0), f_(s.y1), f_(s.ppc), s.w, s.h, f_(maxd), _p(D), _p(S), _p(T)); return D, S, T
    def poly(s, path): p = np.ascontiguousarray(np.asarray(path)[:, :2], F); D = np.zeros((s.h, s.w), F); L.poly_sdf(_p(p), len(p), f_(s.x0), f_(s.y1), f_(s.ppc), s.w, s.h, _p(D)); return D
    def balls(s, pts, r, lift=None, squash=1., z=None, sub=False):
        """Domes sitting on the surface at pts. lift: centre height above the surface, in radii."""
        p = np.atleast_2d(np.asarray(pts, float)); r = np.broadcast_to(np.atleast_1d(r), len(p)); z0 = s.z(p) if z is None else np.broadcast_to(np.atleast_1d(z), len(p)); z0 = _calm(z0) if z is None and len(p) > 4 else z0
        q = np.stack([p[:, 0], p[:, 1], z0 + r * (.15 if lift is None else lift), r, np.full(len(p), squash)], 1).astype(F); q = np.ascontiguousarray(q[z0 > -1e5]); s.H = np.ascontiguousarray(s.H, F)
        L.stamp(_p(q), len(q), f_(s.x0), f_(s.y1), f_(s.ppc), s.w, s.h, _p(s.H), 1 if sub else 0); return s
    def beads(s, path, r, gap=1.06, lift=None, squash=1., spline_=True):
        P = spline(path, 200) if spline_ and len(path) > 2 else np.asarray(path, float)
        d = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P[:, :2], axis=0), axis=1))]; n = max(2, int(d[-1] / (2 * r * gap))); u = (np.arange(n) + .5) / n * d[-1]
        return s.balls(np.stack([np.interp(u, d, P[:, 0]), np.interp(u, d, P[:, 1])], 1), r, lift, squash)
    def tube(s, path, r, lift=0., squash=1., taper=None, twist=0., spline_=True, k=0.):
        """A cord lying on the surface along a 2D path."""
        P = spline(path, max(24, int(np.linalg.norm(np.diff(np.asarray(path, float)[:, :2], axis=0), axis=1).sum() * 3))) if spline_ else np.asarray(path, float); D, S, T = s.dist(P, r * 1.1); z = _calm(s.z(P)); d = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P[:, :2], axis=0), axis=1))]
        R = np.full_like(D, r) if taper is None else (r * np.interp(S / d[-1], np.linspace(0, 1, len(taper)), taper)).astype(F); q = np.clip(1 - (D / np.maximum(R, 1e-3)) ** 2, 0, None); h = np.interp(S, d, z) + lift * r + np.sqrt(q) * R * squash
        if twist: h = h - r * .22 * np.abs(np.sin(np.pi * (S / (r * twist) + T / r * .8))) ** 3 * 0 - r * .28 * (1 - np.abs(np.sin(np.pi * (S / (r * twist) + T / r * .7)))) ** 2
        return s.add(np.where(q > 0, h, -1e6).astype(F), k)
    def engrave(s, path, width, depth, spline_=True, closed=False, v=False, ends=True):
        """Cut a groove following the surface."""
        P = np.asarray(path, float); P = spline(P, max(24, len(P) * 10), closed) if spline_ and len(P) > 2 else P
        if closed: P = np.vstack([P, P[:1]])
        D, S, _ = s.dist(P, width); L_ = np.linalg.norm(np.diff(P[:, :2], axis=0), axis=1).sum(); q = np.clip(1 - D / width, 0, 1); q = q if v else q * q * (3 - 2 * q)
        if ends and not closed: q = q * smooth(0, width * 2.5, S) * smooth(0, width * 2.5, L_ - S)
        s.H = (s.H - depth * q).astype(F); return s
    def sheet(s, poly, t, edge=.35, spline_=False, where=None, pattern=None):
        """Raise a cloth or plate of thickness t over the surface inside a closed polygon. Returns the signed distance."""
        D = s.poly(poly); m = smooth(0, edge, -D); m = m if where is None else m * where; s.H = (s.H + np.where(s.H > -1e5, (t + (0 if pattern is None else pattern)) * m, 0)).astype(F); return D
def _calm(z, n=9):
    z = np.asarray(z, float); g = z > -1e5
    if g.sum() < 3: return z
    z = np.interp(np.arange(len(z)), np.flatnonzero(g), z[g]); k = np.hanning(n + 2)[1:-1]; k /= k.sum(); return np.convolve(np.pad(z, n // 2, 'edge'), k, 'valid')
def blit(H, pat, x, y=0., k=0.):
    """Composite a patch into a row canvas (cm offsets), wrapping in x."""
    ppc = pat.ppc; X = (int(round((pat.x0 + x) * ppc)) + np.arange(pat.w)) % H.shape[1]; top = H.shape[0] - int(round((pat.y1 + y) * ppc)); a, b = max(0, top), min(H.shape[0], top + pat.h); S = pat.H[a - top:b - top]; D = H[a:b][:, X]
    if k > 0: h = np.clip(k - np.abs(D - S), 0, None); R = np.maximum(D, S) + h * h * .25 / k * ((D > -1e5) & (S > -1e5))
    else: R = np.maximum(D, S)
    T = H[a:b]; T[:, X] = R; return H
def draft(H, slope, wrap=True): H = np.ascontiguousarray(H, F); L.draft(_p(H), H.shape[1], H.shape[0], f_(slope), int(wrap)); return H
def horizon_ao(H, dirs=12, steps=20, maxr=90, band=None): A = np.empty_like(H, F); H = np.ascontiguousarray(H, F); b = None if band is None else np.ascontiguousarray(band, np.int32); L.horizon_ao(_p(H), H.shape[1], H.shape[0], dirs, steps, f_(maxr), _p(b), _p(A)); return A
def shadow(H, l, steps=140): S = np.empty_like(H, F); H = np.ascontiguousarray(H, F); L.hf_shadow(_p(H), H.shape[1], H.shape[0], f_(l[0]), f_(l[1]), f_(l[2]), steps, _p(S)); return S

def relight(H_cm, ppc, light=(-.75, -.55, .42), color=(.62, .5, .36), ao=True, path=None, scale=1., gamma=2.2):
    """Side-lit look at a height field: light direction in image space (x right, y down, z out)."""
    from PIL import Image
    H = (H_cm * ppc).astype(F); gx = (np.roll(H, -1, 1) - np.roll(H, 1, 1)) * .5; gy = np.zeros_like(H); gy[1:-1] = (H[2:] - H[:-2]) * .5; n = np.sqrt(gx * gx + gy * gy + 1); l = np.array(light, float); l /= np.linalg.norm(l)
    d = np.clip((-gx * l[0] - gy * l[1] + l[2]) / n, 0, None); sh = shadow(H, l); A = horizon_ao(H, 10, 14, 80) if ao else 1.
    hv = np.array([l[0], l[1], l[2] + 1]); hv /= np.linalg.norm(hv); sp = np.clip((-gx * hv[0] - gy * hv[1] + hv[2]) / n, 0, None) ** 30 * .12
    sky = .5 + .5 * (-(-gy) / n * -1) * -1  # up-facing sees more sky
    I = (d * sh)[..., None] * np.array([1.0, .9, .74]) * 2.1 + (A * (.45 + .3 * sky))[..., None] * np.array([.5, .6, .8]) * .8; c = I * np.array(color) + (sp * sh)[..., None]
    c = np.clip(c / (1 + c * .35), 0, 1) ** (1 / gamma); im = Image.fromarray((c * 255).astype(np.uint8))
    if scale != 1: im = im.resize((int(im.width * scale), int(im.height * scale)), Image.LANCZOS)
    if path: im.save(path)
    return im
