"""Ornament carved onto clay volumes: bead strands, bells, lotus rosettes, petal rows, scrolls, locks of hair, tassels, mouldings."""
import numpy as np, math
from clay import *
pi = math.pi


def arc(c, r, a0, a1, u=(1, 0, 0), v=(0, 1, 0), n=48, ry=None):
    a = np.radians(np.linspace(a0, a1, n)); return np.asarray(c, float) + (np.cos(a) * r)[:, None] * np.asarray(u, float) + (np.sin(a) * (r if ry is None else ry))[:, None] * np.asarray(v, float)


def ring(c, rx, rz=None, y=0, n=96, tilt=None):
    a = np.linspace(0, 2 * pi, n + 1); P = np.stack([np.sin(a) * rx, 0 * a, np.cos(a) * (rx if rz is None else rz)], 1); return (P if tilt is None else P @ np.asarray(tilt).T) + np.asarray(c, float) + [0, y, 0]


def beads(v, P, r, gap=2.05, k=.002, out=.45, cling=True, N=None, r1=None):
    """A string of round beads lying on the surface."""
    P = resample(P, r * gap); 
    if cling: P = v.cling(P); N = v.normal(P, 3)
    elif N is None: N = 0 * P
    v.balls(P + N * r * out, np.linspace(r, r if r1 is None else r1, len(P)), k); return P, N


def pearl_band(v, P, w, r, t=None, k=.004, **kw):
    """Flat fillet with a row of pearls down the middle."""
    v.drape(P, w, t or r * .8, k, sq=.35, **kw); beads(v, P, r)


def pendants(v, P, step, L, w, k=.004, t=None, down=(0, -1, 0), jitter=0, tip=True):
    """Leaf or drop pendants hanging from a line on the surface."""
    P = v.cling(resample(P, step)); t = t or w * .45
    for i, p in enumerate(P):
        n = v.normal(p, 3)[0]; d = np.asarray(down, float); d = unit(d - n * (d @ n)); q = np.stack([p + d * L * a for a in (0, .25, .55, .8, 1.)]); q = v.cling(q); m = v.normal(q, 3); v.stroke(q + m * t * .25, np.array([.45, .8, 1, .75, .15]) * w, np.array([.7, 1, 1, .8, .3]) * t, m, k)
        if tip: v.balls(q[-1:] + m[-1:] * t * .3 + d * w * .2, w * .28, .002)


def bell(v, p, r, axis=(0, 1, 0), k=.004):
    """Small temple bell, mouth down; p is the crown."""
    pr = np.array([(.0, 0), (.32, -.05), (.5, -.25), (.62, -.7), (.78, -1.15), (1.02, -1.42), (1.02, -1.55), (.8, -1.56), (.5, -1.3), (0, -1.2)]) * r; v.lathe(p, pr, axis, k, rd=.0); y = unit(axis); v.balls(np.asarray(p) - y * r * 1.5, r * .3, .002); v.stroke(ring(p - y * r * .8, r * .66, tilt=frame(np.cross(y, [.3, .1, 1]), y)), r * .07, k=.002)


def rosette(v, p, n, r, petals=8, h=None, k=.003, layers=2, up=(0, 1, 0)):
    """Open lotus lying on a surface with normal n."""
    R = frame(n, up); h = h or r * .35; p = np.asarray(p, float)
    for L in range(layers):
        q = r * (1 - .36 * L); 
        for i in range(petals):
            a = (i + .5 * L) * 2 * pi / petals; d = R[:, 0] * math.sin(a) + R[:, 1] * math.cos(a); c = p + d * q * .60 + R[:, 2] * (h * .32 * (1 + L)); B = np.stack([np.cross(d, R[:, 2]), d, R[:, 2]], 1)
            v.ell(c, (q * math.sin(pi / petals) * .66, q * .42, h * .55), k, R=B)
    v.ell(p + R[:, 2] * h * .5, (r * .27, r * .27, h * .75), k, R=R); m = 7; a = np.arange(m) * 2 * pi / m; v.balls(p + R[:, 2] * h * 1.12 + (np.sin(a) * r * .15)[:, None] * R[:, 0] + (np.cos(a) * r * .15)[:, None] * R[:, 1], r * .045, .001)


def petal_row(v, C, D, U, w, L, t, k=.004, rib=True, bow=.35):
    """One moulding of lotus petals. C foot points, D petal direction, U outward normal (arrays)."""
    for c, d, u in zip(np.atleast_2d(C), np.atleast_2d(D), np.atleast_2d(U)):
        s = np.linspace(0, 1, 9); q = c + d * (s * L)[:, None] + u * (np.sin(s * pi * .9) * bow * t * 2.2 + s ** 3 * bow * t * 1.6)[:, None]; W = w * np.clip(np.sin(pi * (.16 + .80 * s ** .9)) ** .62, .05, 1); v.stroke(q, W, t * (1 - .45 * s), u, k)
        if rib: v.stroke(q[1:-1] + u * t * .72, w * .10, t * .42, u, k * .6); v.stroke(q[:-1] + u * t * .5, W[:-1] * .62, t * .62, u, k * .8)


def lock(v, P, w, t=None, N=(0, 0, 1), k=.006, strands=3, curl=0., taper=(.55, 1, .9, .12), **kw):
    """A lock of hair: ribbon with combed strands, optionally ending in a snail curl of radius curl."""
    P = np.asarray(P, float); m = len(P); W = np.interp(np.linspace(0, 1, m), np.linspace(0, 1, len(taper)), taper) * w; t = w * .6 if t is None else t; v.stroke(P, W, np.maximum(.35 * t, t * W / w), N, k, ng=strands, ga=.42, **kw)
    if curl:
        T = unit(P[-1] - P[-3]); n = unit(N if np.ndim(N) == 1 else N[-1]); sgn = 1 if curl > 0 else -1; r = abs(curl); side = np.cross(n, T) * sgn; snail(v, P[-1] + side * r * .95, r, n, -side, k=k * .6, flip=sgn)


def snail(v, c, r, n, u, turns=1.6, k=.004, flip=1, h=.45, button=True):
    """Tight curl (the little spirals of a carved mane) on a surface with normal n, opening at direction u."""
    n = unit(n); u = np.asarray(u, float); u = unit(u - n * (u @ n)); w = np.cross(n, u) * flip; t = np.linspace(0, 1, 26); a = t * turns * 2 * pi; q = r * (1 - .74 * t); P = np.asarray(c, float) + (np.cos(a) * q)[:, None] * u + (np.sin(a) * q)[:, None] * w + (t * r * h)[:, None] * n
    v.ell(np.asarray(c, float), (r * .98, r * .98, r * .34), k, R=frame(n, u)); v.stroke(P, r * .27 * (1 - .30 * t), r * .30 * (1 - .15 * t), n, k)
    if button: v.balls(np.asarray(c, float) + n * r * (h + .02), r * .2, k * .5)


def tassel(v, p, L, r, k=.004, d=(0, -1, 0)):
    d = unit(d); v.balls(p, r * .75, k); q = np.asarray(p, float) + d * np.linspace(.15, 1, 6)[:, None] * L; v.stroke(q, np.array([.55, .8, .95, 1.05, 1.1, .9]) * r, None, frame(d)[:, 0], k, ng=5, ga=.3)


def moulding(v, c, hx, hz, bands, k=.004, corner=.03):
    """Stacked rectangular plinth mouldings, bottom up: (height, projection, kind) with kind flat|torus|cove|lotus|beads."""
    y = c[1]; H = sum(b[0] for b in bands); P = [(0, 0)]
    for h, p, kd in bands:
        yc = y + h / 2
        if kd == 'torus': v.field(lambda X, Y, Z, yc=yc, h=h, p=p: _torusbox(X - c[0], Y - yc, Z - c[2], hx + p - h / 2, hz + p - h / 2, h / 2), [c[0] - hx - p - .05, y - .02, c[2] - hz - p - .05], [c[0] + hx + p + .05, y + h + .02, c[2] + hz + p + .05], k)
        elif kd == 'cove': v.field(lambda X, Y, Z, yc=yc, h=h, p=p: _covebox(X - c[0], Y - yc, Z - c[2], hx + p, hz + p, h / 2), [c[0] - hx - p - .05, y - .02, c[2] - hz - p - .05], [c[0] + hx + p + .05, y + h + .02, c[2] + hz + p + .05], k)
        else: v.box((c[0], yc, c[2]), (hx + p, h / 2 + .002, hz + p), rd=min(.012, h * .2), k=k)
        if kd == 'lotus': v.push(lambda X, Y, Z, y=y, h=h, p=p: petal_box(X - c[0], (Y - y) / h, Z - c[2], hx + p, hz + p, h), [c[0] - hx - p - .06, y, c[2] - hz - p - .06], [c[0] + hx + p + .06, y + h, c[2] + hz + p + .06])
        if kd == 'beads':
            r = h * .36
            for s in (1, -1):
                x = np.arange(-(hx + p) + r, hx + p, r * 2.1); v.balls(np.stack([c[0] + x, 0 * x + yc, 0 * x + c[2] + s * (hz + p)], 1), r, .002); z = np.arange(-(hz + p) + r, hz + p, r * 2.1); v.balls(np.stack([0 * z + c[0] + s * (hx + p), 0 * z + yc, c[2] + z], 1), r, .002)
        y += h
    return y


def petal_h(a, b):
    """Height 0..1 of one carved lotus petal. a -1..1 across, b 0..1 foot to tip."""
    W = np.where(b < .42, .86 + .12 * np.sin(b / .42 * pi / 2), .98 * np.clip(1 - np.clip((b - .42) / .56, 0, 1) ** 2.4, 0, 1) ** .62 + 1e-4); q = np.abs(a) / W; m = ss(1.0, .93, q) * ss(.0, .05, W - np.abs(a)) * (b < .985)
    return m * (.34 + .30 * np.sqrt(np.clip(1 - q * q, 0, 1)) + .26 * ss(.70, .80, q) * ss(.99, .90, q) + .22 * np.exp(-(a / .07) ** 2) * ss(.95, .7, b)) * (.62 + .55 * b * b)


def petals(u, b, per):
    """Two overlapping rows: full petals in front, the tips of the row behind between them."""
    a = ((u / per) % 1) * 2 - 1; c = ((u / per + .5) % 1) * 2 - 1; return np.maximum(petal_h(a, b), .55 * petal_h(c * 1.25, np.clip(b * .97, 0, 1)))


def petal_box(x, b, z, hx, hz, h):
    dx, dz = np.abs(x) - hx, np.abs(z) - hz; f = dz > dx; n = max(3, round(2 * hx / (h * .85))); m = max(3, round(2 * hz / (h * .85))); return .20 * h * np.where(f, petals(x + hx, b, 2 * hx / n), petals(z + hz, b, 2 * hz / m))


def petal_bowl(v, c, prof, n, amp, tip=None):
    """Carve two overlapping rows of petals into a revolved surface. prof: (r, y) from the petals' feet to their tips."""
    Q = spline([(a, b, 0) for a, b in prof], 48)[:, :2]; S = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(Q, axis=0), axis=1))]); S /= S[-1]; r1 = Q[:, 0].max() + .12; lo = [c[0] - r1, c[1] + Q[:, 1].min() - .01, c[2] - r1]; hi = [c[0] + r1, c[1] + Q[:, 1].max() + .01, c[2] + r1]
    from scipy.spatial import cKDTree
    i0, i1 = v._box(np.array(lo), np.array(hi), 0); ry = v.ax(1)[i0[1]:i1[1]] - c[1]; rr = np.arange(0, r1, v.h * .5); g = np.stack(np.meshgrid(rr, ry, indexing='ij'), -1); d, k = cKDTree(Q).query(g.reshape(-1, 2)); B = S[k].reshape(len(rr), len(ry)); D = d.reshape(B.shape)
    def f(X, Y, Z):
        R = np.hypot(X - c[0], Z - c[2]); a = np.arctan2(X - c[0], Z - c[2]) / (2 * pi) * n; i = np.minimum((R / (v.h * .5)).astype(int), len(rr) - 1); j = np.broadcast_to(np.arange(len(ry))[None, :, None], (1, len(ry), 1)); i, j = np.broadcast_arrays(i, j); b = B[i, j]; return amp * petals(a, b, 1.) * ss(.11, .07, D[i, j]) * np.clip(R / max(a_ for a_, _ in prof), .6, 1)
    v.push(f, lo, hi)


def _torusbox(x, y, z, hx, hz, r):
    a, b = np.abs(x) - hx, np.abs(z) - hz; d = np.sqrt(np.maximum(a, 0) ** 2 + np.maximum(b, 0) ** 2) + np.minimum(np.maximum(a, b), 0); return np.sqrt(np.maximum(d, 0) ** 2 + y * y) - r + np.minimum(d, 0) * 0


def _covebox(x, y, z, hx, hz, h):
    a, b = np.abs(x) - hx, np.abs(z) - hz; d = np.sqrt(np.maximum(a, 0) ** 2 + np.maximum(b, 0) ** 2) + np.minimum(np.maximum(a, b), 0); return np.maximum(d + h * .7 * np.sqrt(np.clip(1 - (y / h) ** 2, 0, 1)), np.abs(y) - h)


def scroll(v, P, r, k=.004, leaves=True, N=(0, 0, 1), side=1, every=None, curl=None):
    """Vine: a rounded stem with leaf curls peeling off alternately."""
    P = resample(P, r * 2); v.stroke(P, r, r * .8, N, k); every = every or int(7); curl = curl or r * 3.2
    if leaves:
        for i in range(every // 2, len(P) - 2, every):
            T = unit(P[i + 1] - P[i - 1]); n = unit(N); side = -side; w = np.cross(n, T) * side; c = P[i] + w * (curl * 1.05) + T * curl * .4; snail(v, c, curl * .8, n, -w - T * .2, turns=1.25, k=k * .6, flip=-side, button=False)
            for a in (.35, .95, 1.5): d = T * math.cos(a) + w * math.sin(a); q = c + d * curl * np.linspace(.6, 1.35, 5)[:, None]; v.stroke(q, r * np.array([.8, 1.2, 1.1, .7, .1]), r * .6, N, k * .6)
