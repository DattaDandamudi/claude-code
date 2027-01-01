"""Modelling helpers for the costume: measured body surfaces, slabs, straps, lathes, clipping. All in the modelled pose, metres, Z up, facing -Y. UVs are metres, u right, v down, per chart."""
import json, numpy as np
from hn import *; from rig import *
nz = lambda a: a / (np.linalg.norm(a, axis=-1, keepdims=True) + 1e-12)
def sstep(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
class Body:
    def __init__(s):
        d = s.d = dict(np.load(S + '/body.npz')); s.G = json.load(open(S + '/groups.json')); s.rig = Rig(d); s.v = d['v']; s.f = d['f']; s.uv = d['uv']; s.W = body_weights(d, s.rig); b = np.zeros(len(s.v), bool); b[s.G['body']] = 1; s.isb = b; s.qb = b[s.f].all(1); nm = s.rig.names
        s.arm = s.W[:, [i for i, n in enumerate(nm) if any(k in n for k in ('upper_arm', 'forearm', 'hand', 'f_', 'thumb'))]].sum(1); s.headw = s.W[:, s.rig.ix['DEF-head']]; s.T = tris(s.f[s.qb])[0]; s.n = vnormals(s.v, s.T); s.sc = Scene(s.v, s.T)
        k = s.qb & (s.arm[s.f].max(1) < .5) & (s.headw[s.f].max(1) < .5); s.torso = Scene(s.v, tris(s.f[k])[0]); s.J = {n: p for n, p in zip(nm, s.rig.poseP)}
    def weights(s, P, smooth_over=None): # body weights at the nearest skin point
        Q, k, uv, _ = s.sc.near(P); return s.sc.bary(k, uv, s.W)
def convex(R, D): # radii over angle -> radii of the convex outline
    from scipy.spatial import ConvexHull
    P = D * R[:, None]; h = ConvexHull(P); eq = h.equations; d = D @ eq[:, :2].T; return np.min(np.where(d > 1e-9, -eq[:, 2] / np.maximum(d, 1e-9), 1e9), 1)
class Hull:
    """Smooth convex envelope of a limb or the torso around an axis. th 0 = front (-Y), pi/2 = her left (+X)."""
    def __init__(s, sc, A, B, t0, t1, nt=64, na=128, front=(0, -1, 0), rmax=.45, cvx=True, sm=(1.2, 1.5)):
        from scipy.ndimage import gaussian_filter
        A, B = np.asarray(A, 'f8'), np.asarray(B, 'f8'); s.A = A; ax = s.ax = nz(B - A); s.len = np.linalg.norm(B - A); f = np.asarray(front, 'f8'); f = s.fr = nz(f - ax * (f @ ax)); s.sd = np.cross(-ax, f); # rows of every grid run along +axis, columns along +th: outward winding
        s.t = np.linspace(t0, t1, nt); s.na = na; th = np.arange(na) * 2 * np.pi / na; s.D = np.cos(th)[:, None] * f + np.sin(th)[:, None] * s.sd
        O = A + s.t[:, None, None] * ax * s.len + s.D[None] * rmax; t, k, _ = sc.ray(O.reshape(-1, 3), np.broadcast_to(-s.D[None], O.shape).reshape(-1, 3), 0, rmax * 1.0); R = np.where(k >= 0, rmax - t, np.nan).reshape(nt, na)
        for i in range(nt):
            b = np.isnan(R[i]) | (R[i] < .004)
            if b.any() and not b.all(): x = np.arange(na); g = ~b; R[i] = np.interp(x, np.r_[x[g] - na, x[g], x[g] + na], np.tile(R[i][g], 3))
        for i in range(nt):
            if np.isnan(R[i]).any(): R[i] = R[i - 1] if i else R[i + 1]
        s.raw = R.copy()
        if cvx: c2 = np.stack([np.cos(th), np.sin(th)], 1); R = np.array([convex(r, c2) for r in R])
        R = gaussian_filter(R, sm, mode=('nearest', 'wrap')); R = np.maximum(R, s.raw) if cvx else R; s.R = gaussian_filter(R, (.8, 1), mode=('nearest', 'wrap'))
    def r(s, th, t): # bilinear
        x = (th / (2 * np.pi) % 1) * s.na; y = np.clip((t - s.t[0]) / (s.t[1] - s.t[0]), 0, len(s.t) - 1.001); i = x.astype(int) % s.na; j = y.astype(int); a = x - np.floor(x); b = y - j; k = (i + 1) % s.na; R = s.R; return (R[j, i] * (1 - a) + R[j, k] * a) * (1 - b) + (R[j + 1, i] * (1 - a) + R[j + 1, k] * a) * b
    def p(s, th, t, off=0.):
        th, t = np.broadcast_arrays(np.asarray(th, 'f8'), np.asarray(t, 'f8')); q = lambda a, b: s.A + b[..., None] * s.ax * s.len + s.r(a, b)[..., None] * (np.cos(a)[..., None] * s.fr + np.sin(a)[..., None] * s.sd); P = q(th, t); e = .03; n = np.cross(q(th + e, t) - q(th - e, t), q(th, t + .004 / s.len) - q(th, t - .004 / s.len)); n = nz(n); n *= np.sign((n * (np.cos(th)[..., None] * s.fr + np.sin(th)[..., None] * s.sd)).sum(-1, keepdims=True)); return P + n * np.asarray(off)[..., None] if np.ndim(off) else P + n * off, n
def gridF(m, n, closed=False):
    i, j = np.meshgrid(np.arange(m - 1), np.arange(n if closed else n - 1), indexing='ij'); k = (j + 1) % n; return np.stack([i * n + j, (i + 1) * n + j, (i + 1) * n + k, i * n + k], -1).reshape(-1, 4)
def arcs(P): # metric uv of a grid: u from mean row length, v from mean column length
    du = np.linalg.norm(np.diff(P, axis=1), axis=2); dv = np.linalg.norm(np.diff(P, axis=0), axis=2); m, n = P.shape[:2]; u = np.concatenate([np.zeros((m, 1)), np.cumsum(du, 1)], 1); v = np.concatenate([np.zeros((1, n)), np.cumsum(dv, 0)], 0); u = np.broadcast_to(u.mean(0), (m, n)) * .7 + (u - u.mean(1, keepdims=True) + u.mean()) * .3; return np.stack([u - u.min(), v - v.min()], -1)
class Part:
    def __init__(s, name, mat, V, F, UV, paint, W=None, col=None, chart=None, dens=1., two=False, meta=None): s.name, s.mat, s.V, s.F, s.UV, s.paint, s.W, s.dens, s.two = name, mat, np.asarray(V, 'f8'), np.asarray(F, 'i8'), np.asarray(UV, 'f8'), paint, W, dens, two; n = len(s.V); s.col = np.ones((n, 3)) if col is None else col; s.chart = np.zeros(n, int) if chart is None else chart; s.meta = meta or {}
def from_grid(name, mat, P, paint, closed=False, uv=None, **k): # closed grids duplicate the seam column for uv
    m, n = P.shape[:2]
    if closed: P = np.concatenate([P, P[:, :1]], 1); n += 1
    u = arcs(P) if uv is None else uv; return Part(name, mat, P.reshape(-1, 3), gridF(m, n), u.reshape(-1, 2), paint, **k)
def slab_grid(P, N, th, closed=False, edge=1., bottom=True): # raise a grid by th and roll its free edges down to the base surface
    O = P + N * np.asarray(th)[..., None] if np.ndim(th) else P + N * th; t = np.asarray(th)[..., None] * np.ones(P.shape[:2] + (1,)) if np.ndim(th) else np.full(P.shape[:2] + (1,), float(th))
    def cap(O, P, N, t, ax):
        O, P, N, t = (np.moveaxis(a, ax, 0) for a in (O, P, N, t)); a = nz(P[0] - P[1]); b = nz(P[-1] - P[-2]); e = edge
        o = [P[:1] + a[None] * t[:1] * .35 * e - N[:1] * .0012, P[:1] + N[:1] * t[:1] * .62 + a[None] * t[:1] * .42 * e, O, P[-1:] + N[-1:] * t[-1:] * .62 + b[None] * t[-1:] * .42 * e, P[-1:] + b[None] * t[-1:] * .35 * e - N[-1:] * .0012]; g = lambda A: np.concatenate([A[:1], A[:1], A, A[-1:], A[-1:]]); return tuple(np.moveaxis(x, 0, ax) for x in (np.concatenate(o), g(P), g(N), g(t)))
    O, P, N, t = cap(O, P, N, t, 0)
    if not closed: O, P, N, t = cap(O, P, N, t, 1)
    return O
def spline(C, n, closed=False): # Catmull-Rom resampled evenly
    C = np.asarray(C, 'f8'); k = len(C); q = np.concatenate([C[-1:], C, C[:2]]) if closed else np.concatenate([2 * C[:1] - C[1:2], C, 2 * C[-1:] - C[-2:-1]]); seg = k if closed else k - 1; u = np.linspace(0, seg, seg * 24 + 1)[: seg * 24 + 1]; i = np.minimum(u.astype(int), seg - 1); t = (u - i)[:, None]; a, b, c, d = q[i], q[i + 1], q[i + 2], q[(i + 3)]; X = .5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t ** 2 + (3 * b - a - 3 * c + d) * t ** 3); return resample(X, n, closed)
def resample(X, n, closed=False): l = np.r_[0, np.cumsum(np.linalg.norm(np.diff(X, axis=0), axis=1))]; s = np.linspace(0, l[-1], n + 1)[:-1] if closed else np.linspace(0, l[-1], n); return np.stack([np.interp(s, l, X[:, k]) for k in range(X.shape[1])], 1)
def drape(C, sc, N, off, n, closed=False, it=60, pull=.5, hold=None): # a band pulled taut over a surface
    X = spline(C, n, closed); X0 = X.copy()
    for k in range(it):
        L_ = (np.roll(X, 1, 0) + np.roll(X, -1, 0)) / 2
        if not closed: L_[0], L_[-1] = X[0], X[-1]
        Y = X + (L_ - X) * pull
        if hold is not None: Y += (X0 - Y) * hold
        sd, Q, nn, _, _ = sc.signed(Y, N); X = np.where((sd < off)[:, None], Y + nn * (off - sd)[:, None], Y); 
        if k % 10 == 9 and hold is None: X = resample(np.r_[X, X[:1]], n, True) if closed else resample(X, n)
    sd, Q, nn, _, _ = sc.signed(X, N); return X, nn
def band(X, Nn, w, th, k=5, closed=False, sc=None, N=None, off=None): # ribbon of width w along X
    T = nz(np.roll(X, -1, 0) - np.roll(X, 1, 0)) if closed else nz(np.gradient(X, axis=0)); Nn = nz(Nn - T * (Nn * T).sum(1)[:, None]); B = np.cross(T, Nn); s = np.linspace(-.5, .5, k); w = np.broadcast_to(w, len(X)); P = X[:, None] + B[:, None] * (s[None, :, None] * w[:, None, None])
    if sc is not None: sh = P.shape; Q = P.reshape(-1, 3); sd, _, nn, _, _ = sc.signed(Q, N); Q = Q + nn * np.maximum(0, (off or 0) - sd)[:, None]; P = Q.reshape(sh)
    G = np.broadcast_to(Nn[:, None], P.shape); return P, G
def lathe(prof, n, petals=0, amp=0., ph=0.): # profile (r, z) bottom to top, around +Z
    prof = np.asarray(prof, 'f8'); th = np.arange(n) * 2 * np.pi / n; r = prof[:, :1] * (1 + amp * np.cos(petals * (th + ph))[None] * (prof[:, :1] > 1e-6)); return np.stack([r * np.sin(th), -r * np.cos(th), np.broadcast_to(prof[:, 1:], r.shape)], -1)[::-1]
def frame(n, up=(0, 0, 1)): n = nz(np.asarray(n, 'f8')); u = np.asarray(up, 'f8'); u = nz(u - n * (u @ n)); return np.stack([np.cross(u, n), u, n], 1) # columns: right, up, out
def clip(V, F3, attrs, f): # cut a triangle mesh at f=0, keep f>0
    A = [V] + attrs; n = len(V); new = {}; X = [[] for _ in A]; out = []
    def cut(i, j):
        k = (min(i, j), max(i, j))
        if k not in new:
            a, b = k; t = f[a] / (f[a] - f[b]); new[k] = n + len(new)
            for x, y in zip(X, A): x.append(y[a] * (1 - t) + y[b] * t)
        return new[k]
    pos = f > 0; c = pos[F3].sum(1); out += F3[c == 3].tolist()
    for t in F3[(c == 1) | (c == 2)]:
        p = pos[t]; i = [j for j in range(3) if p[j] != (p.sum() == 2)][0]; a, b, d = t[i], t[(i + 1) % 3], t[(i + 2) % 3]
        if p.sum() == 1: out.append([a, cut(a, b), cut(a, d)])
        else: e, g = cut(a, b), cut(a, d); out += [[b, d, g], [b, g, e]]
    A = [np.concatenate([x, np.array(y).reshape((-1,) + x.shape[1:])]) if len(y) else x for x, y in zip(A, X)]; out = np.array(out); u, inv = np.unique(out, return_inverse=True); return [a[u] for a in A], inv.reshape(out.shape), np.r_[np.zeros(n, bool), np.ones(len(new), bool)][u]
def subdiv(F, attrs): # one Catmull-Clark-ish split: linear on attributes, smoothed positions for attrs[0]
    E = {}; n = len(attrs[0]); ed = np.sort(np.stack([F, np.roll(F, -1, 1)], -1).reshape(-1, 2), 1); u, inv = np.unique(ed, axis=0, return_inverse=True); e = n + inv.reshape(-1, 4); c = n + len(u) + np.arange(len(F)); out = []
    for k, a in enumerate(attrs):
        fc = a[F].mean(1); em = a[u].mean(1)
        if k == 0: # Catmull-Clark positions, boundary kept as curves
            cnt = np.bincount(inv.ravel(), minlength=len(u)); s = np.zeros_like(em); np.add.at(s, inv.ravel(), np.repeat(fc, 4, 0)); bd = cnt == 1; ep = np.where(bd[:, None], em, (em * 2 + s) / 4); val = np.bincount(F.ravel(), minlength=n); q = np.zeros_like(a); np.add.at(q, F.ravel(), np.repeat(fc, 4, 0)); r = np.zeros_like(a); ne = np.zeros(n); np.add.at(r, u[:, 0], em); np.add.at(r, u[:, 1], em); np.add.at(ne, u.ravel(), 1); val_ = np.maximum(val, 1)[:, None]; v = (q / val_ + 2 * r / np.maximum(ne, 1)[:, None] + (val_ - 3) * a) / val_; on = np.zeros(n, bool); on[u[bd].ravel()] = 1; bs = np.zeros_like(a); np.add.at(bs, u[bd][:, 0], em[bd]); np.add.at(bs, u[bd][:, 1], em[bd]); v = np.where(on[:, None], a * .5 + bs * .25, v); v = np.where((val == 0)[:, None], a, v); out.append(np.concatenate([v, ep, fc]))
        else: out.append(np.concatenate([a, em, fc]))
    i = np.arange(4); return np.stack([F, e, np.repeat(c[:, None], 4, 1), np.roll(e, 1, 1)], -1).reshape(-1, 4), out
