"""Mesh authoring in numpy. Y up, metres, front +Z, counter-clockwise faces. Everything in this kit is built from these parts.

A Part is one material's worth of triangles: P positions, U uv in metres, T triangles, W wind weight, plus optional N and AO.
Normals are area-weighted over welded positions with a crease limit, so small bevels shade like face-weighted normals."""
import numpy as np

TAU = np.pi * 2


class Part:
    __slots__ = ('P', 'U', 'T', 'W', 'N', 'mat', 'crease', 'ao', 'keepn')

    def __init__(s, P, U, T, mat, W=0.0, N=None, crease=50.0, ao=None):
        s.P = np.asarray(P, np.float64).reshape(-1, 3)
        s.U = np.asarray(U, np.float64).reshape(-1, 2)
        s.T = np.asarray(T, np.int64).reshape(-1, 3)
        s.W = np.broadcast_to(np.asarray(W, np.float64), (len(s.P),)).copy()
        s.N = None if N is None else np.asarray(N, np.float64).reshape(-1, 3)
        s.ao = None if ao is None else np.broadcast_to(np.asarray(ao, np.float64), (len(s.P),)).copy()
        s.mat = mat
        s.crease = crease

    def copy(s):
        return Part(s.P.copy(), s.U.copy(), s.T.copy(), s.mat, s.W.copy(), None if s.N is None else s.N.copy(), s.crease, None if s.ao is None else s.ao.copy())


# ---------------------------------------------------------------- maths
def rng(seed):
    return np.random.default_rng(int(seed) % 4294967296)


def norm(v, axis=-1):
    v = np.asarray(v, np.float64)
    return v / np.maximum(np.linalg.norm(v, axis=axis, keepdims=True), 1e-12)


def rotm(axis, a):
    x, y, z = norm(axis)
    c, s = np.cos(a), np.sin(a)
    C = 1 - c
    return np.array([[c + x * x * C, x * y * C - z * s, x * z * C + y * s], [y * x * C + z * s, c + y * y * C, y * z * C - x * s], [z * x * C - y * s, z * y * C + x * s, c + z * z * C]])


def euler(rx=0, ry=0, rz=0):
    return rotm([0, 1, 0], ry) @ rotm([1, 0, 0], rx) @ rotm([0, 0, 1], rz)


def basis(z, up=(0, 1, 0)):
    """Rotation whose local +Z is z."""
    z = norm(z)
    up = np.asarray(up, float)
    if abs(np.dot(z, norm(up))) > 0.98:
        up = np.array([1.0, 0, 0])
    x = norm(np.cross(up, z))
    return np.stack([x, np.cross(z, x), z], 1)


def xf(parts, R=None, t=(0, 0, 0), s=1.0):
    """Transformed copies of a part or a list of parts."""
    one = isinstance(parts, Part)
    out = []
    for p in ([parts] if one else parts):
        q = p.copy()
        S = np.broadcast_to(np.asarray(s, float), (3,))
        q.P = q.P * S
        if R is not None:
            q.P = q.P @ R.T
        q.P = q.P + np.asarray(t, float)
        if q.N is not None:
            n = q.N / S
            if R is not None:
                n = n @ R.T
            q.N = norm(n)
        if np.prod(S) < 0:
            q.T = q.T[:, ::-1]
        out.append(q)
    return out[0] if one else out


# value noise, smooth, tileable is not needed here
_perm = np.random.default_rng(7).permutation(512)
_perm = np.concatenate([_perm, _perm, _perm]).astype(np.int64)
_val = np.random.default_rng(11).uniform(-1, 1, 512)


def vnoise(p):
    p = np.asarray(p, np.float64)
    i = np.floor(p).astype(np.int64)
    f = p - i
    f = f * f * f * (f * (f * 6 - 15) + 10)
    i &= 511
    d = p.shape[-1]
    out = 0
    for c in range(1 << d):
        h = np.zeros(p.shape[:-1], np.int64)
        w = np.ones(p.shape[:-1])
        for k in range(d):
            b = (c >> k) & 1
            h = _perm[(h + ((i[..., k] + b) & 511))]
            w = w * (f[..., k] if b else 1 - f[..., k])
        out = out + w * _val[h]
    return out


def fbm(p, oct=4, gain=0.5, lac=2.03):
    p = np.asarray(p, np.float64)
    a, s, o = 1.0, 0.0, 0.0
    for k in range(oct):
        o = o + a * vnoise(p + k * 17.3)
        s += a
        a *= gain
        p = p * lac
    return o / s


def smoothstep(a, b, x):
    t = np.clip((np.asarray(x, float) - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def resample(path, n=None, step=None):
    """Catmull-Rom through the points, evenly spaced."""
    path = np.asarray(path, float)
    if len(path) < 3:
        q = path[0] + np.linspace(0, 1, 9)[:, None] * (path[-1] - path[0])
    else:
        a = np.vstack([2 * path[0] - path[1], path, 2 * path[-1] - path[-2]])
        t = np.linspace(0, 1, 9)[:-1][:, None]
        q = []
        for i in range(1, len(a) - 2):
            p0, p1, p2, p3 = a[i - 1:i + 3]
            q.append(0.5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (3 * p1 - p0 - 3 * p2 + p3) * t ** 3))
        q = np.vstack(q + [path[-1:]])
    d = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(q, axis=0), axis=1))])
    if n is None:
        n = max(2, int(round(d[-1] / step)) + 1)
    s = np.linspace(0, d[-1], n)
    return np.stack([np.interp(s, d, q[:, k]) for k in range(3)], 1)


def arclen(path):
    return np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(path, axis=0), axis=1))])


def frames(path, up=None):
    path = np.asarray(path, float)
    T = norm(np.gradient(path, axis=0))
    N = np.zeros_like(T)
    if up is None:
        up = np.array([0, 1.0, 0]) if abs(T[0][1]) < 0.9 else np.array([0, 0, 1.0])
    n = norm(up - T[0] * np.dot(up, T[0]))
    for i in range(len(T)):
        n = n - T[i] * np.dot(n, T[i])
        n = norm(n)
        N[i] = n
    return T, N, np.cross(T, N)


# ---------------------------------------------------------------- primitives
def gridtri(h, w, flip=False):
    i = np.arange((h - 1) * (w - 1))
    r, c = i // (w - 1), i % (w - 1)
    a = r * w + c
    b, d, e = a + 1, a + w, a + w + 1
    t = np.concatenate([np.stack([a, b, e], 1), np.stack([a, e, d], 1)])
    return t[:, ::-1] if flip else t


def sheet(P, U=None, mat='M', flip=False, W=0.0, crease=50, double=False):
    """A (h,w,3) grid of points. Default uv: metres along both directions."""
    P = np.asarray(P, float)
    h, w = P.shape[:2]
    if U is None:
        du = np.concatenate([np.zeros((h, 1)), np.cumsum(np.linalg.norm(np.diff(P, axis=1), axis=2), 1)], 1)
        dv = np.concatenate([np.zeros((1, w)), np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=2), 0)], 0)
        U = np.stack([du.mean(0)[None].repeat(h, 0), dv.mean(1)[:, None].repeat(w, 1)], -1)
    W = np.broadcast_to(W, (h, w)).reshape(-1)
    a = Part(P, U, gridtri(h, w, flip), mat, W, crease=crease)
    if not double:
        return a
    b = Part(P, U, gridtri(h, w, not flip), mat, W, crease=crease)
    return [a, b]


def fan(ring, mat, flip=False, U=None, centre=None, W=0.0, crease=50):
    ring = np.asarray(ring, float)
    n = len(ring)
    c = ring.mean(0) if centre is None else np.asarray(centre, float)
    P = np.vstack([ring, c])
    if U is None:
        nrm = np.zeros(3)
        for i in range(n):
            nrm += np.cross(ring[i] - c, ring[(i + 1) % n] - c)
        B = basis(nrm)
        U = (P - c) @ B[:, :2]
    i = np.arange(n)
    T = np.stack([np.full(n, n), i, (i + 1) % n], 1)
    return Part(P, U, T[:, ::-1] if flip else T, mat, W, crease=crease)


def tube(path, r, sides=8, mat='M', cap=(True, True), prof=None, W=0.0, uoff=0.0, voff=0.0, up=None, uscale=1.0, vscale=1.0, unorm=False, crease=60, circ=None, round_cap=0):
    """Sweep a circle (or prof[k, sides+1] radius multipliers) along a path. uv: u round the girth in metres, v along."""
    path = np.asarray(path, float)
    n = len(path)
    r = np.broadcast_to(np.asarray(r, float), (n,)).astype(float)
    W = np.broadcast_to(np.asarray(W, float), (n,))
    if round_cap:
        T, _, _ = frames(path, up)
        for end in (0, 1):
            if not cap[end]:
                continue
            a = np.linspace(0, np.pi / 2, round_cap + 1)[1:]
            R0, p0, d, w0 = (r[-1], path[-1], T[-1], W[-1]) if end else (r[0], path[0], -T[0], W[0])
            pp = p0 + d * (np.sin(a) * R0 * 0.8)[:, None]
            rr = np.maximum(np.cos(a) * R0, R0 * 0.08)
            if end:
                path, r, W = np.vstack([path, pp]), np.concatenate([r, rr]), np.concatenate([W, np.full(len(a), w0)])
            else:
                path, r, W = np.vstack([pp[::-1], path]), np.concatenate([rr[::-1], r]), np.concatenate([np.full(len(a), w0), W])
        if prof is not None and np.asarray(prof).ndim == 2 and len(prof) == n:
            k0 = round_cap if cap[0] else 0
            k1 = round_cap if cap[1] else 0
            prof = np.vstack([prof[:1].repeat(k0, 0), prof, prof[-1:].repeat(k1, 0)])
        n = len(path)
    T, N, B = frames(path, up)
    th = np.linspace(0, TAU, sides + 1)
    ring = np.cos(th)[None, :, None] * N[:, None] + np.sin(th)[None, :, None] * B[:, None]
    m = r[:, None]
    if prof is not None:
        prof = np.asarray(prof, float)
        m = m * (prof if prof.ndim == 2 else prof[None])
    P = path[:, None] + ring * m[..., None]
    c = circ if circ is not None else TAU * np.average(r)
    s = arclen(path)
    if unorm:
        c = 1.0
    U = np.stack(np.broadcast_arrays(th[None] / TAU * c * uscale + uoff, s[:, None] * vscale + voff), -1)
    out = [Part(P, U, gridtri(n, sides + 1), mat, np.repeat(W, sides + 1), crease=crease)]
    if not round_cap or True:
        if cap[0]:
            out.append(fan(P[0, :-1], mat, flip=True, W=W[0]))
        if cap[1]:
            out.append(fan(P[-1, :-1], mat, W=W[-1]))
    return merge_same(out)


def lathe(prof, segs=24, mat='M', wob=0.0, seed=0, a0=0.0, a1=TAU, crease=50, squash=1.0, vscale=1.0):
    """prof: (n,2) radius,height from bottom outside to top (and on inside if wanted). Faces outward for profiles drawn upwards."""
    prof = np.asarray(prof, float)
    th = np.linspace(a0, a1, segs + 1)
    r = prof[:, 0][:, None] * np.ones_like(th)[None]
    if wob:
        r = r * (1 + wob * vnoise(np.stack([np.cos(th)[None] * 1.3 + seed * 3.1 + np.zeros_like(r), np.sin(th)[None] * 1.3 + np.zeros_like(r), prof[:, 1][:, None] * 2 / max(prof[:, 1].max(), 0.1) + np.zeros_like(r)], -1)))
    P = np.stack([r * np.sin(th), prof[:, 1][:, None] + np.zeros_like(r), r * np.cos(th) * squash], -1)
    d = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(prof, axis=0), axis=1))])
    c = (a1 - a0) * max(prof[:, 0].max() * 0.8, 1e-3)
    U = np.stack(np.broadcast_arrays((th - a0)[None] / (a1 - a0) * c, d[:, None] * vscale), -1)
    return Part(P, U, gridtri(len(prof), segs + 1), mat, crease=crease)


def plank(L, w, h, mat='M_wood_old', bev=0.008, rings=2, noise=0.0, seed=0, bend=None, taper=(1, 1), twist=0.0, uv0=None, uscale=1.0, ends=True, fseg=1):
    """A worn board along +Z centred on the origin: chamfered section, wander, chewed ends. Grain runs along v."""
    g = rng(seed)
    b = min(bev, w * 0.3, h * 0.3)
    hw, hh = w / 2, h / 2
    sec = []
    def edge(p, q):
        for k in range(fseg):
            sec.append(np.array(p) + (np.array(q) - np.array(p)) * k / fseg)
        sec.append(np.array(q))
    edge((-hw + b, -hh), (hw - b, -hh)); edge((hw, -hh + b), (hw, hh - b)); edge((hw - b, hh), (-hw + b, hh)); edge((-hw, hh - b), (-hw, -hh + b))
    sec = np.array(sec)
    m = len(sec)
    z = np.linspace(-L / 2, L / 2, rings)
    if ends:
        z = np.concatenate([[-L / 2], [-L / 2 + b], z[1:-1], [L / 2 - b], [L / 2]])
    k = len(z)
    f = np.linspace(0, 1, k)
    S = np.repeat(sec[None], k, 0)
    if ends:
        ins = np.array([(hw - b) / hw, (hh - b) / hh])
        S[0] = S[0] * ins
        S[-1] = S[-1] * ins
    S = S * (taper[0] + (taper[1] - taper[0]) * ((z + L / 2) / L))[:, None, None]
    if twist:
        a = twist * z / L
        S = np.stack([S[..., 0] * np.cos(a)[:, None] - S[..., 1] * np.sin(a)[:, None], S[..., 0] * np.sin(a)[:, None] + S[..., 1] * np.cos(a)[:, None]], -1)
    P = np.concatenate([S, np.repeat(z[:, None, None], m, 1)], -1)
    if noise:
        o = g.uniform(0, 100, 3)
        P[..., 0] += noise * vnoise(np.stack([P[..., 0] * 3 + o[0], P[..., 1] * 3, P[..., 2] * 2.2 + o[1]], -1)) + noise * 1.5 * vnoise(np.stack([P[..., 2] * 0.7 + o[2], P[..., 2] * 0 + 3], -1))
        P[..., 1] += noise * vnoise(np.stack([P[..., 0] * 5 + o[1], P[..., 1] * 3, P[..., 2] * 2.2 + o[2]], -1)) + noise * 1.5 * vnoise(np.stack([P[..., 2] * 0.7 + o[0], P[..., 2] * 0 + 9], -1))
        e = noise * 2.0 * vnoise(np.stack([P[..., 0] * 30 + o[0], P[..., 1] * 30, np.sign(P[..., 2]) * 7], -1))
        P[..., 2] += e * (np.abs(P[..., 2]) > L / 2 - b * 1.5)
    if bend is not None:
        P = P + bend(P[..., 2] / L + 0.5)
    per = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(np.vstack([sec, sec[:1]]), axis=0), axis=1))])
    o = g.uniform(0, 8, 2) if uv0 is None else np.asarray(uv0, float)
    Pc = np.concatenate([P, P[:, :1]], 1)
    U = np.stack(np.broadcast_arrays(per[None] * uscale + o[0], (z + L / 2)[:, None] + o[1]), -1)
    out = [Part(Pc, U, gridtri(k, m + 1), mat, crease=70)]
    out.append(fan(P[0], mat, flip=True, U=np.vstack([sec, [[0, 0]]]) * 0.6 + o, crease=70))
    out.append(fan(P[-1], mat, U=np.vstack([sec, [[0, 0]]]) * 0.6 + o, crease=70))
    return merge_same(out)


def boxz(size, **kw):
    """Convenience: rounded box with W,H,D, grain along the longest axis, centred."""
    w, h, d = size
    a = int(np.argmax(size))
    if a == 2:
        return plank(d, w, h, **kw)
    if a == 0:
        return xf(plank(w, d, h, **kw), rotm([0, 1, 0], np.pi / 2))
    return xf(plank(h, w, d, **kw), rotm([1, 0, 0], -np.pi / 2))


def blades(B, D, L, wd, mat='M_thatch', curl=0.15, seg=2, wind=(0.0, 0.3), seed=0, uvs=(0.03, 1.0), side=None, gravity=0.0, taper=0.15, U0=None, face=None, double=False):
    """Tapered straw strips. B base points (n,3), D unit directions, L lengths, wd widths. Curled and sagging."""
    g = rng(seed)
    n = len(B)
    B, D = np.asarray(B, float), norm(D)
    L = np.broadcast_to(np.asarray(L, float), (n,))
    wd = np.broadcast_to(np.asarray(wd, float), (n,))
    if side is None:
        side = norm(np.cross(D, g.normal(size=(n, 3))))
    side = norm(side - D * (side * D).sum(1, keepdims=True))
    nr = np.cross(side, D)
    if face is not None:                       # wind every strip toward the given normal
        fl = np.sign((nr * face).sum(1, keepdims=True) + 1e-9); side = side * fl; nr = nr * fl
    c = g.normal(0, curl, n)
    c2 = g.normal(0, curl * 0.6, n)
    ks = np.linspace(0, 1, seg + 1)
    rows = []
    for k in ks:
        ctr = B + D * (L * k)[:, None] + nr * (c * L * k * k)[:, None] + side * (c2 * L * k * k)[:, None]
        ctr = ctr + np.array([0, -1.0, 0]) * (gravity * L * k * k)[:, None]
        hw = wd * 0.5 * (1 - (1 - taper) * k ** 1.5)
        rows.append(ctr - side * hw[:, None])
        rows.append(ctr + side * hw[:, None])
    P = np.stack(rows, 1).reshape(-1, 3)
    m = 2 * (seg + 1)
    base = (np.arange(n) * m)[:, None]
    tl = []
    for k in range(seg):
        a = 2 * k
        tl += [[a, a + 1, a + 3], [a, a + 3, a + 2]]
    T = (base[:, None] + np.array(tl)[None]).reshape(-1, 3)
    u0 = g.uniform(0, 4, n) if U0 is None else U0[:, 0]
    v0 = g.uniform(0, 4, n) if U0 is None else U0[:, 1]
    U = np.zeros((n, m, 2))
    for k in range(seg + 1):
        U[:, 2 * k, 0] = u0
        U[:, 2 * k + 1, 0] = u0 + np.maximum(wd * uvs[1], uvs[0] * 0.3)
        U[:, 2 * k:2 * k + 2, 1] = (v0 + L * ks[k])[:, None]
    Wd = np.tile(np.repeat(wind[0] + (wind[1] - wind[0]) * ks, 2), n)
    Nn = norm(np.repeat(nr, m, 0) * 0.55 + np.tile(np.stack([(np.arange(m) % 2 * 2 - 1.0)] * 3, 1), (n, 1)) * np.repeat(side, m, 0) * 0.35)
    if face is not None:
        Nn = norm(np.repeat(norm(face), m, 0) * 0.75 + Nn * 0.6)
    p = Part(P, U.reshape(-1, 2), T, mat, Wd, N=Nn)
    if double:
        q = p.copy(); q.T = q.T[:, ::-1]; q.N = -q.N; p = merge_same([p, q])
    return p


def blob(c, r, mat, sub=3, amp=0.15, freq=1.5, seed=0, squash=(1, 1, 1), oct=4, uv='box', flat=0.0):
    """A noise-warped sphere (stones, dung cakes, clods)."""
    V, F = ico(sub)
    s = np.asarray(squash, float)
    d = fbm(V * freq + seed * 5.7, oct)
    P = V * (1 + amp * d)[:, None]
    if flat:
        for i in range(7):
            nn = norm(rng(seed * 31 + i).normal(size=3))
            t = P @ nn
            lim = 1 - flat * rng(seed * 17 + i).uniform(0.4, 1)
            P -= np.where(t > lim, (t - lim) * 0.85, 0)[:, None] * nn
    P = P * r * s + np.asarray(c, float)
    p = Part(P, np.zeros((len(P), 2)), F, mat, crease=80)
    return boxuv(p)


_ico = {}


def ico(sub):
    if sub in _ico:
        return _ico[sub]
    t = (1 + 5 ** 0.5) / 2
    V = [(-1, t, 0), (1, t, 0), (-1, -t, 0), (1, -t, 0), (0, -1, t), (0, 1, t), (0, -1, -t), (0, 1, -t), (t, 0, -1), (t, 0, 1), (-t, 0, -1), (-t, 0, 1)]
    F = [(0, 11, 5), (0, 5, 1), (0, 1, 7), (0, 7, 10), (0, 10, 11), (1, 5, 9), (5, 11, 4), (11, 10, 2), (10, 7, 6), (7, 1, 8), (3, 9, 4), (3, 4, 2), (3, 2, 6), (3, 6, 8), (3, 8, 9), (4, 9, 5), (2, 4, 11), (6, 2, 10), (8, 6, 7), (9, 8, 1)]
    V = [np.array(v) / np.linalg.norm(v) for v in V]
    for _ in range(sub):
        mid, G = {}, []
        def m(a, b):
            k = (min(a, b), max(a, b))
            if k not in mid:
                v = V[a] + V[b]
                V.append(v / np.linalg.norm(v)); mid[k] = len(V) - 1
            return mid[k]
        for a, b, c in F:
            x, y, z = m(a, b), m(b, c), m(c, a)
            G += [(a, x, z), (b, y, x), (c, z, y), (x, y, z)]
        F = G
    _ico[sub] = (np.array(V), np.array(F))
    return _ico[sub]


def boxuv(p, off=(0, 0)):
    """Metres, projected on the dominant axis of each face; vertices split where the axis changes."""
    fn = np.cross(p.P[p.T[:, 1]] - p.P[p.T[:, 0]], p.P[p.T[:, 2]] - p.P[p.T[:, 0]])
    ax = np.argmax(np.abs(fn) * np.array([1.0, 1.15, 1.0]), 1)
    key = p.T.reshape(-1) * 3 + np.repeat(ax, 3)
    uq, inv = np.unique(key, return_inverse=True)
    vi, a = uq // 3, uq % 3
    q = p.P[vi]
    U = np.where((a == 0)[:, None], q[:, [2, 1]], np.where((a == 1)[:, None], q[:, [0, 2]], q[:, [0, 1]])) + np.asarray(off)
    return Part(q, U, inv.reshape(-1, 3), p.mat, p.W[vi], None if p.N is None else p.N[vi], p.crease)


def merge_same(parts):
    parts = [p for p in parts if len(p.T)]
    o, P, U, T, W, N = 0, [], [], [], [], []
    hasn = all(p.N is not None for p in parts)
    for p in parts:
        P.append(p.P); U.append(p.U); T.append(p.T + o); W.append(p.W)
        if hasn:
            N.append(p.N)
        o += len(p.P)
    return Part(np.vstack(P), np.vstack(U), np.vstack(T), parts[0].mat, np.concatenate(W), np.vstack(N) if hasn else None, parts[0].crease)


def tris(parts):
    return sum(len(p.T) for p in parts)


# ---------------------------------------------------------------- finishing
def weld(P, eps=1e-4):
    k = np.round(P / eps).astype(np.int64)
    _, inv = np.unique(k, axis=0, return_inverse=True)
    return inv.reshape(-1)


def finish(p):
    """Corner normals with crease limit -> indexed vertices (P,N,U,W,T,ao,src)."""
    T = p.T
    a, b, c = p.P[T[:, 0]], p.P[T[:, 1]], p.P[T[:, 2]]
    fn = np.cross(b - a, c - a)
    ar = np.linalg.norm(fn, axis=1)
    ok = ar > 1e-12
    if not ok.all():
        T, fn, ar = T[ok], fn[ok], ar[ok]
    if p.N is not None:
        return dict(P=p.P, N=p.N, U=p.U, W=p.W, T=T, ao=p.ao, mat=p.mat)
    w = weld(p.P)
    cv = w[T].reshape(-1)
    nf = len(T)
    fnu = fn / ar[:, None]
    cf = np.repeat(np.arange(nf), 3)
    # group corners by welded vertex, expand pairs
    order = np.argsort(cv, kind='stable')
    sv = cv[order]
    start = np.flatnonzero(np.r_[True, sv[1:] != sv[:-1]])
    cnt = np.diff(np.r_[start, len(sv)])
    lim = np.cos(np.radians(p.crease))
    cn = np.zeros((len(cv), 3))
    for val in np.unique(cnt):
        g = start[cnt == val]
        idx = order[g[:, None] + np.arange(val)]          # groups x val corners
        f = cf[idx]
        n1 = fnu[f]
        if val > 40:
            for i in range(len(idx)):
                d = n1[i] @ n1[i].T
                cn[idx[i]] = ((d > lim)[:, :, None] * fn[f[i]][None]).sum(1)
            continue
        d = np.einsum('gik,gjk->gij', n1, n1)
        cn[idx] = np.einsum('gij,gjk->gik', (d > lim).astype(float), fn[f])
    cn = norm(cn)
    vi = T.reshape(-1)
    key = np.concatenate([vi[:, None], np.round(cn * 200).astype(np.int64)], 1)
    _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True)
    src = vi[first]
    return dict(P=p.P[src], N=cn[first], U=p.U[src], W=p.W[src], T=inv.reshape(-1, 3), ao=None if p.ao is None else p.ao[src], mat=p.mat)


def curvature(P, N, T):
    """Signed: positive on convex edges, negative in creases. Angle-like, independent of scale."""
    w = weld(P)
    n = w.max() + 1
    e = np.concatenate([T[:, [0, 1]], T[:, [1, 2]], T[:, [2, 0]]])
    a, b = e[:, 0], e[:, 1]
    d = norm(P[b] - P[a])
    s = np.zeros(n); c = np.zeros(n)
    Nw = np.zeros((n, 3))
    for k in range(3):
        Nw[:, k] = np.bincount(w, N[:, k], n)
    Nw = norm(Nw)
    for i, j, sg in ((a, b, 1), (b, a, -1)):
        v = -(d * sg * Nw[w[i]]).sum(1)
        s += np.bincount(w[i], v, n); c += np.bincount(w[i], minlength=n)
    k = s / np.maximum(c, 1)
    # one smoothing step over the welded graph
    t = np.bincount(w[a], k[w[b]], n) + np.bincount(w[b], k[w[a]], n)
    k = 0.6 * k + 0.4 * t / np.maximum(c, 1)
    return k[w]
