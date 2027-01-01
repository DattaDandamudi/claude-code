"""Moulding toolkit for the Vajra temple kit: pure numpy, no Blender needed.
Coordinates are glTF ones (metres, Y up, front +Z). Everything builds into a Geo: triangles with per-corner UV, material, edge-wear tag.
A Prof is a moulding profile in (o, y): walk it bottom to top with the outside on the right. Sweep it along a mitred path, or lathe it.
Generators read the global Q.lod (0,1,2) through sg()/fine(), so every LOD is modelled rather than decimated and keeps a clean silhouette."""
import math
import numpy as np
from math import pi, sin, cos, tan, hypot, atan2, sqrt

class Q: lod = 0
def sg(n, lo=3):  # segment count for the current LOD
    return max(lo, int(round(n * (1, .5, .28)[Q.lod])))
def fine(l=0): return Q.lod <= l
def lo(fn, d=1):
    """Build a small ornament d LODs coarser than its host."""
    l = Q.lod; Q.lod = min(2, l + d); g = fn(); Q.lod = l; return g

MATS = []
def mid(name):
    if name not in MATS: MATS.append(name)
    return MATS.index(name)
TRIM = {'M_granite_dark': 'M_trim_granite', 'M_schist_carved': 'M_trim_granite', 'M_sandstone_buff': 'M_trim_sandstone', 'M_sandstone_red': 'M_trim_red',
        'M_bronze_aged': 'M_trim_bronze', 'M_brass': 'M_trim_bronze', 'M_gold': 'M_trim_bronze', 'M_copper': 'M_trim_bronze', 'M_sandstone_blocks': 'M_trim_sandstone'}
GRAN, SCH, BUFF, RED, BRONZE, BRASS, GOLD, COPPER, IRON, WOOD, LEATHER, TERRA, CLOTH = ('M_granite_dark', 'M_schist_carved', 'M_sandstone_buff', 'M_sandstone_red', 'M_bronze_aged', 'M_brass',
    'M_gold', 'M_copper', 'M_iron', 'M_wood_old', 'M_leather', 'M_terracotta', 'M_cloth_cotton')
for _m in (GRAN, SCH, BUFF, RED, BRONZE, BRASS, GOLD, COPPER, IRON, WOOD, LEATHER, TERRA, CLOTH, 'M_trim_granite', 'M_trim_sandstone', 'M_trim_red', 'M_trim_bronze', 'M_ghee_oil', 'M_soot_wick'): mid(_m)

# ---- trim sheet rows: (v from top, v height, nominal metres). Row 4 splits into four bands; row 6 is the 1 m row of four tiles.
PETAL, ELEPH, CREEP, KIRTI, GEESE = 0, 1, 2, 3, 5
BEADS, DIAM, ROPE, SPETAL = (4, 0), (4, 1), (4, 2), (4, 3)
LOTUS, JALI, DIAPER, NICHE = ('t', 0), ('t', 1), ('t', 2), ('t', 3)
def trim_rect(t):
    if isinstance(t, tuple):
        if t[0] == 't': return 6 / 8, 2 / 8, 1.0
        return 4 / 8 + t[1] / 32, 1 / 32, .125
    return t / 8, 1 / 8, .5
def trim_u(length, h, t, uq=.25):
    """U span for `length` metres of a strip `h` metres tall: uniform scale, rounded to a multiple of uq so ends meet."""
    nom = trim_rect(t)[2]
    return max(uq, round(length * nom / h / 4 / uq) * uq)

# ---- linear algebra
def T(x=0, y=0, z=0): M = np.eye(4); M[:3, 3] = (x, y, z); return M
def S(x, y=None, z=None): y = x if y is None else y; z = x if z is None else z; return np.diag([x, y, z, 1.])
def R(axis, a):
    c, s = cos(a), sin(a); M = np.eye(4)
    if axis == 'x': M[1:3, 1:3] = [[c, -s], [s, c]]
    elif axis == 'y': M[0, 0], M[0, 2], M[2, 0], M[2, 2] = c, s, -s, c
    else: M[:2, :2] = [[c, -s], [s, c]]
    return M
def unit(v): v = np.asarray(v, float); return v / max(1e-12, np.linalg.norm(v))

class Geo:
    """Triangle soup with shared vertices inside parts. sm = smoothing angle in degrees per triangle; n = optional explicit corner normals (NaN = compute)."""
    F = ('v', 't', 'uv', 'm', 'w', 'p', 'sm', 'n')
    def __init__(s): s.c = []; s.nv = 0; s.np = 0
    def add(s, V, T_, UV, mat, wear=0., sm=48., part=None, N=None):
        V = np.asarray(V, float).reshape(-1, 3); T_ = np.asarray(T_, int).reshape(-1, 3); k = len(T_)
        if k == 0: return s
        UV = np.asarray(UV, float).reshape(k, 3, 2)
        m = np.broadcast_to(np.array(mid(mat) if isinstance(mat, str) else mat), (k,)).astype(int)
        w = np.asarray(wear, float); w = np.broadcast_to(w[:, None] if w.ndim == 1 else w, (k, 3)).copy()
        p = np.full(k, s.np) if part is None else np.asarray(part) + s.np
        s.c.append(dict(v=V, t=T_ + s.nv, uv=UV, m=m, w=w, p=p, sm=np.broadcast_to(np.asarray(sm, float), (k,)).copy(), n=np.full((k, 3, 3), np.nan) if N is None else np.asarray(N, float)))
        s.nv += len(V); s.np = int(p.max()) + 1
        return s
    def flat(s):
        if len(s.c) != 1:
            if not s.c: return dict(v=np.zeros((0, 3)), t=np.zeros((0, 3), int), uv=np.zeros((0, 3, 2)), m=np.zeros(0, int), w=np.zeros((0, 3)), p=np.zeros(0, int), sm=np.zeros(0), n=np.zeros((0, 3, 3)))
            s.c = [{k: np.concatenate([c[k] for c in s.c]) for k in s.F}]
        return s.c[0]
    @property
    def tris(s): return sum(len(c['t']) for c in s.c)
    def put(s, g, M=None, uvoff=None, mat=None):
        """Merge a transformed copy of another Geo. Tiling materials get uvoff added so repeats do not show; mat remaps {old: new}."""
        f = g.flat()
        if not len(f['t']): return s
        v, t, n, uv, w, m = f['v'], f['t'], f['n'], f['uv'], f['w'], f['m']
        if M is not None:
            A = M[:3, :3]; v = v @ A.T + M[:3, 3]; n = n @ np.linalg.inv(A); n = n / np.maximum(1e-9, np.linalg.norm(n, axis=2, keepdims=True))
            if np.linalg.det(A) < 0: t = t[:, ::-1]; n = n[:, ::-1]; uv = uv[:, ::-1]; w = w[:, ::-1]
        if mat:
            m = m.copy(); o = f['m']
            for a, b in mat.items(): m[o == mid(a)] = mid(b)
        if uvoff is not None:
            uv = uv.copy(); k = np.array(['trim' not in MATS[i] for i in range(len(MATS))])[m]; uv[k] += np.asarray(uvoff)
        s.c.append(dict(v=v, t=t + s.nv, uv=uv, m=m, w=w, p=f['p'] + s.np, sm=f['sm'], n=n)); s.nv += len(v); s.np += g.np
        return s
    def copy(s): g = Geo(); g.put(s); return g
    def bounds(s): v = s.flat()['v'][np.unique(s.flat()['t'])]; return v.min(0), v.max(0)
    def warp(s, fn): f = s.flat(); f['v'] = fn(f['v']); f['n'][:] = np.nan; return s

def boxuv(V, T_, off=(0, 0), k=1.):
    """Metric box projection by dominant face axis. V up is +Y on walls, -Z on floors."""
    P = V[T_]; n = np.cross(P[:, 1] - P[:, 0], P[:, 2] - P[:, 0]); a = np.abs(n).argmax(1); uv = np.empty((len(T_), 3, 2)); sgn = np.sign(n[np.arange(len(n)), a])[:, None]
    X, Y, Z = P[..., 0], P[..., 1], P[..., 2]
    uv[..., 0] = np.where(a[:, None] == 0, -Z * sgn, np.where(a[:, None] == 1, X, X * sgn)); uv[..., 1] = np.where(a[:, None] == 1, -Z * sgn, Y)
    return uv * k + np.asarray(off)

# ---- profiles
class Prof:
    def __init__(s, o, y, mat, tag=None): s.p = [(o, y)]; s.g = []; s.mat = mat; s.groups = []; s.cv = []; s.closed = False
    def _seg(s, pts, trim=None, mat=None, curve=False, wear=0., flip=False):
        a = [s.p[-1]] + list(pts); L = sum(hypot(b[0] - a_[0], b[1] - a_[1]) for a_, b in zip(a, a[1:]))
        s.groups.append(dict(trim=trim, mat=mat or s.mat, len=L, wear=wear, flip=flip)); acc = 0
        for i, q in enumerate(pts):
            l = hypot(q[0] - a[i][0], q[1] - a[i][1]); s.p.append(tuple(q)); s.g.append((len(s.groups) - 1, acc / max(L, 1e-9), (acc + l) / max(L, 1e-9))); s.cv.append(curve and 0 < i); acc += l
        return s
    def to(s, o, y, trim=None, **k): return s._seg([(o, y)], trim, **k)
    def by(s, do, dy, trim=None, **k): return s.to(s.p[-1][0] + do, s.p[-1][1] + dy, trim, **k)
    def arc(s, o, y, b=.5, n=6, trim=None, **k):
        """Arc to (o,y); b is the sagitta as a fraction of the half chord, positive bulges outward (right of travel); 1 is a half circle."""
        x0, y0 = s.p[-1]; dx, dy = o - x0, y - y0; c = hypot(dx, dy); h = b * c / 2; nx, ny = dy / c, -dx / c; m = sg(n, 2); P = []
        if abs(h) < 1e-6: return s.to(o, y, trim, **k)
        r = (c * c / 4 + h * h) / (2 * abs(h)); sg_ = 1 if h > 0 else -1; half = math.asin(min(1, c / 2 / r)); half = half if abs(h) <= c / 2 + 1e-9 else pi - half
        cx, cy = (x0 + o) / 2 + nx * (h - sg_ * r), (y0 + y) / 2 + ny * (h - sg_ * r)
        for i in range(1, m + 1):
            t = -half + 2 * half * i / m; q = r * cos(t); e = r * sin(t); P.append((cx + sg_ * nx * q + dx / c * e, cy + sg_ * ny * q + dy / c * e))
        P[-1] = (o, y); return s._seg(P, trim, curve=True, **k)
    def ogee(s, o, y, n=8, trim=None, k=1., inv=False, **kw):
        """Cyma: leaves and arrives vertically (inv: horizontally)."""
        x0, y0 = s.p[-1]; m = sg(n, 3); P = []
        for i in range(1, m + 1):
            t = i / m; e = t * t * (3 - 2 * t); e = t + (e - t) * k
            P.append((x0 + (o - x0) * (t if inv else e), y0 + (y - y0) * (e if inv else t)))
        return s._seg(P, trim, curve=True, **kw)
    def torus(s, y, bulge=None, n=8, trim=None, **k):
        """Half round standing on the current offset up to y."""
        o, y0 = s.p[-1]; h = (y - y0) / 2; b = (h if bulge is None else bulge); m = sg(n, 4); P = [(o + b * sin(pi * i / m), y0 + h - h * cos(pi * i / m)) for i in range(1, m + 1)]
        return s._seg(P, trim, curve=True, **k)
    def kumuda(s, y, d, trim=None):
        """Faceted (tripatta) kumuda: three flats."""
        o, y0 = s.p[-1]; h = y - y0; s.to(o + d, y0 + h * .3); s.to(o + d, y0 + h * .7, trim); return s.to(o, y)
    def fillet(s, d, h): return s.by(d, 0).by(0, h)
    def scale(s, k): s.p = [(a * k, b * k) for a, b in s.p]; [g.__setitem__('len', g['len'] * k) for g in s.groups]; return s
    def build(s, bev=.012, tol=None, lock=None):
        P = np.array(s.p, float); G = list(s.g); K = len(P); segs = []
        H = max(1e-6, np.ptp(P[:, 1]) + np.ptp(P[:, 0])); l = Q.lod
        if l: # RDP simplification with trim-group boundaries locked while the strip is big enough to read
            tol = (.012, .045)[l - 1] * min(1.6, H / 1.6) if tol is None else tol * (1, 3.5)[l - 1]; lock = (.09, .22)[l - 1] * min(1.6, H / 1.6) if lock is None else lock
            keep = {0, K - 1}
            for i, (gi, a, b) in enumerate(G):
                if s.groups[gi]['trim'] is not None and s.groups[gi]['len'] >= lock: (a == 0 and keep.add(i)); (b > .9999 and keep.add(i + 1))
            def rdp(i, j):
                if j <= i + 1: return
                a, b = P[i], P[j]; d = b - a; L = hypot(*d); q = P[i + 1:j]; e = np.abs((q[:, 0] - a[0]) * d[1] - (q[:, 1] - a[1]) * d[0]) / L if L > 1e-6 else np.hypot(*(q - a).T); m = int(e.argmax())
                if e[m] > tol: keep.add(i + 1 + m); rdp(i, i + 1 + m); rdp(i + 1 + m, j)
            ks = sorted(keep)
            for a, b in zip(ks, ks[1:]): rdp(a, b)
            ks = sorted(keep); out = [P[ks[0]]]; vl = 0
            for a, b in zip(ks, ks[1:]):
                gs = {G[i][0] for i in range(a, b)}; L = float(np.hypot(*(P[b] - P[a]))); g = s.groups[G[max(range(a, b), key=lambda i: np.hypot(*(P[i + 1] - P[i])))][0]]
                if len(gs) == 1 and g['len'] >= lock * .5: segs.append((g, G[a][1], G[b - 1][2], 0., vl, vl + L))
                else: segs.append((dict(trim=None, mat=g['mat'], len=L, flip=False), 0, 1, 0., vl, vl + L))
                out.append(P[b]); vl += L
            return np.array(out), segs
        out = [P[0]]; vl = 0; d = np.diff(P, axis=0); L = np.hypot(d[:, 0], d[:, 1]); cut0 = 0.; n = K - 1
        for i in range(n):
            g = s.groups[G[i][0]]; c1 = 0.
            if i + 1 < n and L[i] > 1e-6 and L[i + 1] > 1e-6 and not s.cv[i + 1]:
                a, b = d[i] / L[i], d[i + 1] / L[i + 1]; cr = a[0] * b[1] - a[1] * b[0]
                if (cr > .38 or (a @ b < -.2 and cr > 0)) and min(L[i], L[i + 1]) > 2.2 * bev: c1 = bev
            a0, a1 = G[i][1], G[i][2]; f0, f1 = (cut0 / L[i], 1 - c1 / L[i]) if L[i] > 1e-6 else (0, 1)
            segs.append((g, a0 + (a1 - a0) * f0, a0 + (a1 - a0) * f1, g.get('wear', 0), vl + L[i] * f0, vl + L[i] * f1)); out.append(P[i] + d[i] * f1)
            if c1:
                q = P[i + 1] + d[i + 1] / L[i + 1] * c1; segs.append((dict(trim=None, mat=s.mat, len=1, flip=False), 0, 1, 1., vl + L[i] * f1, vl + L[i] + c1)); out.append(q)
            cut0 = c1; vl += L[i]
        return np.array(out), segs

def _grid(geo, X, prof_pts, segs, sc, su, wearc, edge_uv, uspan, sm, flipface=False, ujit=None, closed_u=False):
    """X (C,K,3). Emits quads between columns c,c+1 and rows k,k+1 with tiling or trim UV."""
    C, K = X.shape[:2]; V = X.reshape(-1, 3); nq = C - 1; out_T, out_UV, out_M, out_W = [], [], [], []
    c = np.arange(nq)
    for k, (g, a, b, w, va, vb) in enumerate(segs):
        i00, i10, i01, i11 = c * K + k, (c + 1) * K + k, c * K + k + 1, (c + 1) * K + k + 1
        if closed_u: i10 = ((c + 1) % (C - 1)) * K + k; i11 = i10 + 1
        if g['trim'] is None: m = mid(g['mat']); u0a, u1a, u0b, u1b = edge_uv(k); v0, v1 = va, vb; u0a, u1a, u0b, u1b = [q + (0 if ujit is None else ujit) for q in (u0a, u1a, u0b, u1b)]
        else:
            m = mid(TRIM[g['mat']]); vt, vh, nom = trim_rect(g['trim']); U = uspan(k, g); u0a = u0b = su[:-1] * U; u1a = u1b = su[1:] * U; v0, v1 = (1 - vt - vh * (1 - q) for q in ((a, b) if not g.get('flip') else (1 - a, 1 - b)))
            if isinstance(g['trim'], tuple) and g['trim'][0] == 't': o = g['trim'][1] / 4; u0a = u0b = o + u0a % 1; u1a = u1b = u0a + (su[1:] - su[:-1]) * U
        t1 = np.stack([i00, i10, i11], 1); t2 = np.stack([i00, i11, i01], 1); z0, z1 = np.full(nq, v0), np.full(nq, v1)
        uv1 = np.stack([np.stack([u0a, z0], 1), np.stack([u1a, z0], 1), np.stack([u1b, z1], 1)], 1); uv2 = np.stack([np.stack([u0a, z0], 1), np.stack([u1b, z1], 1), np.stack([u0b, z1], 1)], 1)
        lev = prof_pts is not None and abs(prof_pts[k][1] - prof_pts[k + 1][1]) < 1e-6 and abs(prof_pts[k][0] - prof_pts[k + 1][0]) > .03; ww = np.maximum(w, np.where(wearc > .9, 0., wearc) if lev else wearc); out_T += [t1, t2]; out_UV += [uv1, uv2]; out_M += [np.full(2 * nq, m)]; out_W += [ww, ww]
    T_ = np.concatenate(out_T); UV = np.concatenate(out_UV); M = np.concatenate(out_M); W = np.concatenate(out_W)
    P = V[T_]; ar = np.linalg.norm(np.cross(P[:, 1] - P[:, 0], P[:, 2] - P[:, 0]), axis=1); k = ar > 1e-10
    geo.add(V, T_[k], UV[k], M[k], W[k], sm)

def sweep(prof, path, up=(0, 1, 0), closed=False, maxlen=1.2, cc=.012, joints=None, jg=.007, jd=.012, uq=.25, sm=48., caps=(False, False), bev=.012, u0=0., rng=None, tol=None, lock=None, seat=.003, ec=0., span=None):
    """Sweep a profile along a mitred polyline (3D points). Outside is direction x up. cc: chamfer on convex path corners. joints: stone joint positions in metres along the path.
    ec: chamfer on the open ends (a stone's arris). span=(s0, total): this stone is part of a run `total` long, so trim patterns run through."""
    geo = Geo(); up = unit(up); P = np.asarray(path, float); P = np.stack([P[:, 0], np.zeros(len(P)), P[:, 1]], 1) if P.shape[1] == 2 else P
    pts, segs = prof.build(bev, tol, lock); K = len(P); E = K if closed else K - 1; d = np.array([unit(P[(i + 1) % K] - P[i]) for i in range(E)]); L = np.array([np.linalg.norm(P[(i + 1) % K] - P[i]) for i in range(E)])
    n = np.cross(d, up); S0 = np.concatenate([[0], np.cumsum(L)]); tot = S0[-1]
    if closed and all(np.cross(d[i - 1], d[i]) @ up > -1e-6 for i in range(E)): c_ = P.mean(0); lim = min(float((P[i] - c_) @ n[i]) for i in range(E)); pts = pts.copy(); pts[:, 0] = np.maximum(pts[:, 0], -lim)  # a convex plan closes on its own ridge
    def mitre(i):
        if closed or 0 < i < K - 1:
            a, b = n[(i - 1) % E], n[i % E]; c = 1 + a @ b
            if c > .02: return (a + b) / c, float(np.cross(d[(i - 1) % E], d[i % E]) @ up)
            return a + d[(i - 1) % E], 1.
        return (n[0] if i == 0 else n[-1]), 0.
    lod0 = Q.lod == 0; J = sorted(joints) if joints is not None and lod0 else []; cols = []  # (base, offset vec, edge, s, dep, wear to the next column)
    ds = 0.; rng = rng or np.random.default_rng(7)
    for e in range(E):
        m0, c0 = mitre(e); m1, c1 = mitre((e + 1) % K if closed else e + 1); a, b = P[e], P[(e + 1) % K]; lean = lambda x: m0 + (m1 - m0) * (x / L[e]) # columns fan from mitre to mitre, so no offset ever folds a strip over
        h0 = cc if lod0 and c0 > .3 else 0.; h1 = cc if lod0 and c1 > .3 else 0.
        eb = ec if lod0 and ec and not closed else 0.; e0_, e1_ = eb if e == 0 else 0., eb if e == E - 1 else 0.
        if e0_: cols.append((a, m0, e, S0[e], ds + e0_, 1.))
        cols.append((a + d[e] * (h0 + e0_), m0, e, S0[e] + h0 + e0_, ds, 0.)); st = [(q - S0[e], 1) for q in J if S0[e] + .05 < q < S0[e + 1] - .05]
        cuts = [0.] + [q for q, _ in st] + [L[e]]; ml = maxlen * (1, 2, 4)[Q.lod]
        for i in range(len(cuts) - 1):
            x0, x1 = cuts[i], cuts[i + 1]; ns = max(1, int(math.ceil((x1 - x0) / ml - 1e-6)))
            for j in range(1, ns): x = x0 + (x1 - x0) * j / ns; f = x / L[e]; cols.append((a + d[e] * x, lean(x), e, S0[e] + x, ds, 0.))
            if i < len(cuts) - 2:
                cols.append((a + d[e] * (x1 - jg), lean(x1 - jg), e, S0[e] + x1 - jg, ds, .5)); cols.append((a + d[e] * x1, lean(x1), e, S0[e] + x1, ds + jd, .5)); ds = seat * rng.random(); cols.append((a + d[e] * (x1 + jg), lean(x1 + jg), e, S0[e] + x1 + jg, ds, 0.))
        cols.append((b - d[e] * (h1 + e1_), m1, e, S0[e + 1] - h1 - e1_, ds, 1. if h1 or e1_ else 0.))
        if e1_: cols.append((b, m1, e, S0[e + 1], ds + e1_, 0.))
    # merge coincident mitre columns: keep both so each edge has its own UV; the weld in finish() joins them
    if closed: cols.append((P[0] + d[0] * (cc if lod0 and mitre(0)[1] > .3 else 0), mitre(0)[0], 0, tot + (cc if lod0 and mitre(0)[1] > .3 else 0), cols[0][4], 0.))
    A = np.array([c[0] for c in cols]); MV = np.array([c[1] for c in cols]); ed = np.array([c[2] for c in cols]); s = np.array([c[3] for c in cols]); dep = np.array([c[4] for c in cols]); wc = np.array([c[5] for c in cols])
    X = A[:, None] + MV[:, None] * (pts[None, :, 0, None] - dep[:, None, None]) + up * pts[None, :, 1, None]
    e0 = ed[:-1]; org = P[e0]; sameuv = lambda c, k: np.einsum('ij,ij->i', X[c, k] - org, d[e0]) + S0[e0]
    C = len(cols); i = np.arange(C - 1); edge_uv = lambda k: (sameuv(i, k), sameuv(i + 1, k), sameuv(i, k + 1), sameuv(i + 1, k + 1))
    stone = np.zeros(C - 1); sid = np.concatenate([[0], np.cumsum(wc[:-1] == .5)])[:C - 1] // 2; jit = rng.random(int(sid.max()) + 2) * 3.7 if J else None
    keep = np.ones(C - 1, bool)
    s_0, full = span or (0., tot); uspan = lambda k, g: trim_u(full, g['len'], g['trim'], uq)
    _grid(geo, X, pts, segs, s, (s + s_0) / full + u0, np.repeat(wc[:-1, None], 3, 1), edge_uv, uspan, sm, ujit=None if jit is None else jit[sid])
    for end, on in enumerate(caps):
        if on and not closed:
            k = 0 if end == 0 else C - 1; poly = pts if not prof.closed else pts[:-1]; tr = earclip(poly); V = X[k][:len(poly)]; tr = tr if end == 0 else tr[:, ::-1]; geo.add(V, tr, poly[tr], prof.mat, 0., sm)
    return geo

def lathe(prof, segs=24, phase=0., inr=False, sm=40., uq=.25, bev=.006, mod=None, a0=0., a1=2 * pi, tol=None, lock=None, keepn=False, center=(0, 0, 0)):
    """Revolve a profile (o = radius) about Y. inr: polygon given by apothem. mod(theta, k, r)->r shapes lobes."""
    geo = Geo(); pts, sg_ = prof.build(bev, tol, lock); N = segs if keepn else sg(segs, 6); full = abs(a1 - a0 - 2 * pi) < 1e-6
    th = phase + a0 + (a1 - a0) * np.arange(N + 1) / N; r = pts[:, 0][None] / (cos(pi / N) if inr else 1) * np.ones((N + 1, 1))
    if mod is not None: r = mod(th[:, None], pts[None, :, 1], r)
    X = np.stack([r * np.sin(th)[:, None], np.repeat(pts[None, :, 1], N + 1, 0), r * np.cos(th)[:, None]], 2) + np.asarray(center); s = np.arange(N + 1) / N
    rr = max(.02, float(np.abs(pts[:, 0]).max())); Cu = max(.25, round((a1 - a0) * rr * 4) / 4) if full else (a1 - a0) * rr; i = np.arange(N); edge_uv = lambda k: (s[:-1] * Cu, s[1:] * Cu, s[:-1] * Cu, s[1:] * Cu)
    def uspan(k, g): rm = (abs(pts[k, 0]) + abs(pts[k + 1, 0])) / 2; return trim_u((a1 - a0) * max(rm, .01), g['len'], g['trim'], uq if full else .125)
    _grid(geo, X, pts, sg_, s, s, np.zeros((N, 3)), edge_uv, uspan, sm)
    return geo

def earclip(P):
    P = np.asarray(P, float); idx = list(range(len(P))); A = .5 * sum(P[i][0] * P[(i + 1) % len(P)][1] - P[(i + 1) % len(P)][0] * P[i][1] for i in range(len(P))); rev = A < 0
    if rev: idx.reverse()
    out = []; cr = lambda a, b, c: (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]); guard = 0
    while len(idx) > 3 and guard < 10000:
        guard += 1; done = False; best = None
        for k in range(len(idx)):
            i, j, l = idx[k - 1], idx[k], idx[(k + 1) % len(idx)]; a, b, c = P[i], P[j], P[l]; ar = cr(a, b, c)
            if ar <= 1e-12: continue
            if any(cr(a, b, P[q]) >= -1e-12 and cr(b, c, P[q]) >= -1e-12 and cr(c, a, P[q]) >= -1e-12 for q in idx if q not in (i, j, l) and not (np.allclose(P[q], a) or np.allclose(P[q], b) or np.allclose(P[q], c))): continue
            out.append((i, j, l)); idx.pop(k); done = True; break
        if not done:
            k = min(range(len(idx)), key=lambda k: abs(cr(P[idx[k - 1]], P[idx[k]], P[idx[(k + 1) % len(idx)]]))); idx.pop(k)
    if len(idx) == 3: out.append(tuple(idx))
    return np.array(out, int).reshape(-1, 3)  # always ccw

# ---- solids
def box(x0, x1, y0, y1, z0, z1, mat, c=.01, off=(0, 0), sm=48., chips=0, rng=None, chip=.05, trim=None, skip='', wear=1., sub=None):
    """Chamfered box (24 vertices) at LOD0, plain box below. trim={'+z':tile or row} maps a face to the trim sheet. chips cuts random corners."""
    g = Geo(); lo, hi = np.array([x0, y0, z0], float), np.array([x1, y1, z1], float); c = 0. if Q.lod else min(c, .3 * float((hi - lo).min())); V = []; idx = {}
    for ax in range(3):
        for s in range(8):
            b = [(s >> k) & 1 for k in range(3)]; p = [(hi[k] - c * (k != ax)) if b[k] else (lo[k] + c * (k != ax)) for k in range(3)]
            if c == 0 and ax: idx[ax, s] = idx[0, s]
            else: idx[ax, s] = len(V); V.append(p)
    V = np.array(V); tris, wr, fa = [], [], []
    def quad(a, b, c_, d, w, f): tris.extend([(a, b, c_), (a, c_, d)]); wr.extend([w, w]); fa.extend([f, f])
    names = 'xyz'
    for ax in range(3):
        u, v = (ax + 1) % 3, (ax + 2) % 3
        for sd in (0, 1):
            if ('+' if sd else '-') + names[ax] in skip.split(','): continue
            f = lambda bu, bv: idx[ax, (sd << ax) | (bu << u) | (bv << v)]; q = [f(0, 0), f(1, 0), f(1, 1), f(0, 1)]; quad(*(q if sd else q[::-1]), 0., ax * 2 + sd)
    if c > 0:
        for ax in range(3): # edges parallel to ax between faces u and v
            u, v = (ax + 1) % 3, (ax + 2) % 3
            for bu in (0, 1):
                for bv in (0, 1):
                    e = lambda A, ba: idx[A, (bu << u) | (bv << v) | (ba << ax)]; q = [e(u, 0), e(u, 1), e(v, 1), e(v, 0)]; quad(*(q[::-1] if bu == bv else q), wear, -1)
        for s in range(8):
            q = (idx[0, s], idx[1, s], idx[2, s]); par = bin(s).count('1') % 2; tris.append(q if par else q[::-1]); wr.append(wear); fa.append(-1)
    T_ = np.array(tris); uv = boxuv(V, T_, off); m = np.full(len(T_), mid(mat)); fa = np.array(fa)
    if trim:
        for f, t in trim.items():
            ax = 'xyz'.index(f[1]); k = fa == ax * 2 + (f[0] == '+'); vt, vh, nom = trim_rect(t); q = uv[k] - off; a, b = q.reshape(-1, 2).min(0), q.reshape(-1, 2).max(0); w = (q - a) / (b - a)
            if isinstance(t, tuple) and t[0] == 't': uv[k] = np.stack([(t[1] + .012 + .976 * w[..., 0]) / 4, 1 - vt - vh + vh * (.012 + .976 * w[..., 1])], -1)
            else: uv[k] = np.stack([w[..., 0] * trim_u(b[0] - a[0], b[1] - a[1], t, .125), 1 - vt - vh + vh * w[..., 1]], -1)
            m[k] = mid(TRIM.get(mat, mat))
    g.add(V, T_, uv, m, np.array(wr), sm)
    if chips and fine(0):
        rng = rng or np.random.default_rng(1)
        for _ in range(chips):
            s = rng.integers(2, size=3); p = np.where(s, hi, lo); nn = unit((s * 2 - 1) * (.35 + rng.random(3))); clip(g, nn, float(nn @ p) - chip * (.4 + .8 * rng.random()), mat)
    return g

CUT = .7123  # wear value that tags broken faces
def clip(g, n, d, mat, wear=.75, cap=True, at=None, rad=1e9, bump=.0, rng=None, uvk=1., hull=False):
    """Cut away everything with n.x > d and cap the wound. With at/rad the cut is dropped if it would reach beyond rad."""
    f = g.flat(); V = f['v']; n = unit(n); D = V @ n - d; used = np.unique(f['t']); o = used[D[used] > 1e-6]
    if len(o) == 0 or (at is not None and np.linalg.norm(V[o] - at, axis=1).max() > rad): return False
    s = D[f['t']] > 1e-6; k = s.sum(1); keep = k == 0; NV = [V]; nv = len(V); cache = {}; T2, U2, src, W2 = [], [], [], []; segs = []
    def cut(i, j):
        nonlocal nv
        q = (min(i, j), max(i, j))
        if q not in cache: t = D[i] / (D[i] - D[j]); NV.append((V[i] + (V[j] - V[i]) * t)[None]); cache[q] = nv; nv += 1
        return cache[q]
    for r in np.nonzero((k > 0) & (k < 3))[0]:
        t = f['t'][r]; uv = f['uv'][r]; w = f['w'][r]; poly, pu, pw = [], [], []; hit = []
        for a in range(3):
            b = (a + 1) % 3
            if not s[r, a]: poly.append(t[a]); pu.append(uv[a]); pw.append(w[a])
            if s[r, a] != s[r, b]: q = D[t[a]] / (D[t[a]] - D[t[b]]); poly.append(cut(t[a], t[b])); pu.append(uv[a] + (uv[b] - uv[a]) * q); pw.append(w[a] + (w[b] - w[a]) * q); hit.append((poly[-1], s[r, a]))
        if len(hit) == 2: a, b = hit; segs.append((a[0], b[0]) if b[1] else (b[0], a[0]))
        for a in range(1, len(poly) - 1): T2.append((poly[0], poly[a], poly[a + 1])); U2.append((pu[0], pu[a], pu[a + 1])); W2.append((pw[0], pw[a], pw[a + 1])); src.append(r)
    V2 = np.concatenate(NV); g.c = []; src = np.array(src, int); nx = {}
    c = {q: f[q][keep] for q in ('t', 'uv', 'm', 'w', 'p', 'sm', 'n')}
    if len(src): c = {q: np.concatenate([c[q], {'t': np.array(T2), 'uv': np.array(U2), 'w': np.array(W2)}.get(q, f[q][src])]) for q in c}
    c['v'] = V2; g.c = [c]; g.nv = len(V2)
    if hull and segs: # one convex face over the whole section: for solids assembled from open shells (a pier with applied relief)
        from scipy.spatial import ConvexHull
        P = V2[np.unique(np.array(segs).ravel())]; a = unit(np.cross(n, (0., 0., 1.) if abs(n[2]) < .9 else (1., 0., 0.))); b = np.cross(n, a); q = P[ConvexHull(np.c_[P @ a, P @ b]).vertices]; m = len(q); VV = np.concatenate([q, q.mean(0)[None]]); TT = np.array([(i, (i + 1) % m, m) for i in range(m)]); g.add(VV, TT, boxuv(VV, TT, (.31, .77), uvk), mat, wear, 40.)
    elif cap and segs: # fan every cut segment to the centre of its own loop: always watertight, no loop walking
        E = np.array(segs); key = np.unique(np.round(V2[E.ravel()] * 2e4).astype(np.int64), axis=0, return_inverse=True)[1].reshape(-1, 2); from scipy.sparse import coo_matrix; from scipy.sparse.csgraph import connected_components
        K_ = int(key.max()) + 1; lab = connected_components(coo_matrix((np.ones(len(key)), (key[:, 0], key[:, 1])), shape=(K_, K_)), directed=False)[1][key[:, 0]]
        for l in np.unique(lab):
            e = E[lab == l]
            if len(e) < 3: continue
            A, B = V2[e[:, 0]], V2[e[:, 1]]; ln = np.linalg.norm(B - A, axis=1); cen = ((A + B) / 2 * ln[:, None]).sum(0) / max(1e-12, ln.sum()) - n * bump * (.5 if rng is None else rng.random()); m = len(e); VV = np.concatenate([A, B, cen[None]]); TT = np.stack([np.arange(m) + m, np.arange(m), np.full(m, 2 * m)], 1)
            g.add(VV, TT, boxuv(VV, TT, (.31, .77), uvk), mat, wear, 40.)
    return True

def ashlar(x0, x1, y0, y1, zf, dep, mat, rng, ch=.42, bl=.85, c=.009, gap=.006, chips=.12, sub=None, off=0.):
    """A face of coursed dressed blocks in the XY plane facing +Z, front near z=zf, sides dep deep. LOD1+ gives a flat, sparsely tessellated panel."""
    g = Geo(); W, H = x1 - x0, y1 - y0
    if Q.lod:
        nx, ny = max(1, round(W / (1.0, 3.)[Q.lod - 1])), max(1, round(H / (1.0, 2.5)[Q.lod - 1])); xs, ys = np.linspace(x0, x1, nx + 1), np.linspace(y0, y1, ny + 1); V = np.array([(x, y, zf) for y in ys for x in xs]); t = []
        for j in range(ny):
            for i in range(nx): a = j * (nx + 1) + i; t += [(a, a + 1, a + nx + 2), (a, a + nx + 2, a + nx + 1)]
        t = np.array(t); return g.add(V, t, boxuv(V, t, (off, 0)), mat)
    n = max(1, round(H / ch)); hs = np.ones(n) + (rng.random(n) - .5) * .22; hs = np.cumsum(np.concatenate([[0], hs / hs.sum()])) * H + y0
    for j in range(n):
        k = max(1, round(W / bl)); ws = 1 + (rng.random(k) - .5) * .5
        if j % 2 and k > 1: ws[0] *= .55
        xs = x0 + np.concatenate([[0], np.cumsum(ws / ws.sum())]) * W
        for i in range(k):
            q = gap / 2; z = zf - rng.random() * .006
            b = box(xs[i] + (q if i else 0), xs[i + 1] - (q if i < k - 1 else 0), hs[j] + (q if j else 0), hs[j + 1] - (q if j < n - 1 else 0), zf - dep, z, mat, c, off=rng.random(2) * 5, skip='-z', chips=int(rng.random() < chips * 2) + int(rng.random() < chips), rng=rng, chip=.035)
            g.put(b)
    return g

KEEP = 12.345  # smoothing angle that marks faces the buried-triangle pass must not remove
def backing(x0, x1, y0, y1, z, mat):
    """Plane behind an ashlar face so open joints read as shadow, not as holes."""
    V = np.array([(x0, y0, z), (x1, y0, z), (x1, y1, z), (x0, y1, z)], float); t = np.array([(0, 1, 2), (0, 2, 3)]); return Geo().add(V, t, boxuv(V, t), mat, 0., KEEP) if Q.lod == 0 else Geo()

def tilepatch(x0, x1, y0, y1, z, mat, tile, inset=.012):
    """A flat quad in XY facing +Z that shows one 1 m trim tile (LOTUS, JALI, DIAPER, NICHE), or a strip row stretched over the width."""
    V = np.array([(x0, y0, z), (x1, y0, z), (x1, y1, z), (x0, y1, z)], float); vt, vh, nom = trim_rect(tile); t = np.array([(0, 1, 2), (0, 2, 3)])
    if isinstance(tile, tuple) and tile[0] == 't': u0, u1, v0, v1 = (tile[1] + inset) / 4, (tile[1] + 1 - inset) / 4, 1 - vt - vh * (1 - inset), 1 - vt - vh * inset
    else: u0, u1, v0, v1 = 0, trim_u(x1 - x0, y1 - y0, tile, .125), 1 - vt - vh, 1 - vt
    uv = np.array([(u0, v0), (u1, v0), (u1, v1), (u0, v1)]); return Geo().add(V, t, uv[t], TRIM[mat])

def vstrip(x0, x1, y0, y1, z, mat, row, uq=.125):
    """Trim row running up a pier: U along +Y, the row's height across X. Faces +Z."""
    vt, vh, nom = trim_rect(row); U = trim_u(y1 - y0, x1 - x0, row, uq); V = np.array([(x0, y0, z), (x1, y0, z), (x1, y1, z), (x0, y1, z)], float); t = np.array([(0, 1, 2), (0, 2, 3)]); uv = np.array([(0, 1 - vt), (0, 1 - vt - vh), (U, 1 - vt - vh), (U, 1 - vt)]); return Geo().add(V, t, uv[t], TRIM[mat])

def quadpatch(P, mat, off=(0, 0), nu=1, nv=1):
    """Bilinear patch from four corners (ccw)."""
    P = np.asarray(P, float); u, v = np.meshgrid(np.linspace(0, 1, nu + 1), np.linspace(0, 1, nv + 1)); u, v = u.ravel()[:, None], v.ravel()[:, None]; V = P[0] * (1 - u) * (1 - v) + P[1] * u * (1 - v) + P[2] * u * v + P[3] * (1 - u) * v; t = []
    for j in range(nv):
        for i in range(nu): a = j * (nu + 1) + i; t += [(a, a + 1, a + nu + 2), (a, a + nu + 2, a + nu + 1)]
    t = np.array(t); return Geo().add(V, t, boxuv(V, t, off), mat)

def rect(hx, hz, cx=0., cz=0.): return np.array([(cx - hx, cz + hz), (cx + hx, cz + hz), (cx + hx, cz - hz), (cx - hx, cz - hz)], float)
def rot4(g):
    out = Geo(); [out.put(g, R('y', k * pi / 2)) for k in range(4)]; return out
def u_path(x0, x1, zb, zf): return np.array([(x0, zb), (x0, zf), (x1, zf), (x1, zb)], float)
def absq(prof, h): p = prof; p.p = [(a - h, b) for a, b in p.p]; return p  # profile given in absolute half-width, path at half-width h
def square(prof, h=.3, **k): return sweep(absq(prof, h), rect(h, h), closed=True, **k)

# ---- ornaments
_pt = np.array([0, .2, .42, .66, .85, .95, 1.]); _pw = np.array([.72, .92, 1., .86, .55, .28, 0.])
def petals(curve, count, place, w, mat, bulge=.35, lip=.0, nu=4, nv=5, sm=60., rib=True, tipw=0.):
    """Carved petals riding on a profile curve [(o,y)...]. place(s, o, y) -> xyz with s in metres along the ring. w is the petal width."""
    g = Geo(); nu, nv = max(2, sg(nu, 2) // 2 * 2), sg(nv, 3); C = np.asarray(curve, float); L = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(C, axis=0).T))]); t = np.linspace(0, 1, nv + 1); o = np.interp(t, L / L[-1], C[:, 0]); y = np.interp(t, L / L[-1], C[:, 1])
    do, dy = np.gradient(o), np.gradient(y); q = np.hypot(do, dy); no, ny = dy / q, -do / q; hw = np.interp(t, _pt, np.maximum(_pw, tipw)) * w / 2; s = np.linspace(-1, 1, nu + 1); S_, T_ = np.meshgrid(s, np.arange(nv + 1)); S_, T_ = S_.ravel(), T_.ravel()
    b = bulge * w * (1 - np.abs(S_) ** 2.2) * (1 - .55 * t[T_] ** 3) + lip * t[T_] ** 3; b = np.where(np.abs(S_) > .99, -.02 * w, b)
    if rib and Q.lod == 0: b = b - .05 * w * (np.abs(S_) < .01)
    tr = []
    for j in range(nv):
        for i in range(nu): a = j * (nu + 1) + i; tr += [(a, a + 1, a + nu + 2), (a, a + nu + 2, a + nu + 1)]
    tr = np.array(tr); uv = np.stack([S_ * hw[T_], y[T_]], 1); wr = np.where(t[T_] > .82, .8, 0.) * 1.
    for c in count: g.add(place(c + S_ * hw[T_], o[T_] + no[T_] * b, y[T_] + ny[T_] * b), tr, uv[tr] + (c * 1.7, c * .31), mat, wr[tr], sm)
    return g
def ring_place(r): return lambda s, o, y: np.stack([o * np.sin(s / r), y, o * np.cos(s / r)], 1)
def line_place(z0=0., x0=0.): return lambda s, o, y: np.stack([x0 + s, y, z0 + o], 1)

def disc(r, y, mat, segs=24, down=False, r0=0.): # flat cap
    N = sg(segs, 6); th = np.arange(N) / N * 2 * pi; V = np.concatenate([np.stack([r * np.sin(th), 0 * th + y, r * np.cos(th)], 1), [[0, y, 0]]]); t = np.array([(i, (i + 1) % N, N) for i in range(N)]); t = t[:, ::-1] if down else t
    return Geo().add(V, t, V[t][:, :, [0, 2]], mat)

_KO = np.array([(.0, -.74), (.62, -.74), (1.3, -.78), (1.42, -.62), (1.22, -.5), (1.0, -.42), (.96, -.2), (1.0, .05), (.94, .36), (.78, .64), (.55, .86), (.30, 1.0), (.17, 1.10), (.22, 1.26), (.13, 1.42), (0., 1.62)])
def kudu(w, mat, d=None, segs=0, face=None, crest=True, boss=True):
    """Gavaksha (kudu): horseshoe arch with flame crest and flared feet in the XY plane, facing +Z, centred on the roundel; w is the ring width."""
    g = Geo(); R_ = w / 2; d = d or w * .16; sel = {0: range(16), 1: (0, 2, 3, 5, 7, 9, 11, 13, 15), 2: (0, 2, 5, 9, 15)}[Q.lod if segs != 1 else max(1, Q.lod)]; O = _KO[list(sel)].copy()
    if not crest: O[:, 1] = np.minimum(O[:, 1], 1.02)
    O = np.concatenate([O, (O * (-1, 1))[::-1][1:-1]]); N = len(O); a = np.arctan2(O[:, 1] + .02, O[:, 0]); a[0] = -pi / 2; ci, si = np.cos(a), np.sin(a); fl = np.maximum(si, -.74); big = np.hypot(*O.T) > 1.12; q = lambda k: (np.where(big, O[:, 0] * .92, ci * k), np.where(big, O[:, 1] * .95, np.maximum(si * k, -.70)))
    r = Q.lod if segs != 1 else max(1, Q.lod); rows = [(O[:, 0], O[:, 1], 0.), (O[:, 0], O[:, 1], .72), (*q(.95), 1.)]; circ = lambda k, z: (ci * k, np.maximum(si * k, -.68), z)
    rows += [circ(.80, 1.), circ(.75, .4), (.56 * ci, .56 * si, .4), (.53 * ci, .53 * si, .85), (.36 * ci, .36 * si, 1.2)] if r == 0 else [circ(.76, .95), circ(.55, .35)] if r == 1 else []
    if not boss and r < 2: rows = rows[:6] if r == 0 else rows
    V = np.concatenate([np.stack([x * R_, y * R_, np.full(N, z * d)], 1) for x, y, z in rows] + [[[0, 0, d * (.4 if not boss and r < 2 else 1.34 if r == 0 else .9 if r == 1 else 1.)]]]); t = []; wr = []
    for j in range(len(rows) - 1):
        for i in range(N): a_, b_ = j * N + i, j * N + (i + 1) % N; t += [(a_, b_, b_ + N), (a_, b_ + N, a_ + N)]; wr += [1. if j == 1 else 0.] * 2
    j = (len(rows) - 1) * N; t += [(j + i, j + (i + 1) % N, len(V) - 1) for i in range(N)]; wr += [0.] * N; t = np.array(t)
    g.add(V, t, V[t][:, :, :2] + (.13, .4), mat, np.array(wr), 44.)
    B = np.c_[O * R_, np.zeros(N)]; bt = earclip(O)[:, ::-1]; return g.add(B, bt, B[bt][:, :, :2], mat, 0., 44.)

def amalaka(r, h, mat, ribs=24, y=0., inner=.55, per=6):
    """Ribbed sun-fruit disc crowning a spire."""
    ribs = ribs if Q.lod == 0 else ribs if Q.lod == 1 else ribs; per = (per, 3, 0)[Q.lod]; p = Prof(r * inner, y, mat); p.arc(r * .985, y + h * .5, .62, 6); p.arc(r * inner, y + h, .62, 6)
    if per == 0: return lathe(p, 14, keepn=True, sm=50)
    def mod(th, yy, rr): k = 1 - abs((yy - y - h / 2) / (h / 2)) ** 3; a = np.abs(np.cos(th * ribs / 2)); return rr * (1 - .13 * k * (1 - a ** .55))
    return lathe(p, ribs * per, keepn=True, mod=mod, sm=42)

def kalasha(h, mat, y=0., segs=20):
    """Water-pot finial with leaf collar and pointed bud, h tall."""
    k = h; p = Prof(0, y, mat).to(.30 * k, y).to(.31 * k, y + .04 * k).to(.17 * k, y + .07 * k).to(.15 * k, y + .13 * k).to(.2 * k, y + .16 * k); p.arc(.13 * k, y + .50 * k, 1.05, 12).to(.12 * k, y + .55 * k).to(.23 * k, y + .59 * k).to(.23 * k, y + .62 * k).to(.12 * k, y + .645 * k); p.arc(.085 * k, y + .76 * k, .6, 5).to(.045 * k, y + .80 * k).arc(.0, y + 1. * k, .25, 5)
    return lathe(p, segs, sm=45)

def tube(P, r, mat, segs=8, closed=False, sm=60., caps=True, up0=None, uvk=1.):
    """Round tube along a 3D polyline; r scalar or per point."""
    P = np.asarray(P, float); K = len(P); r = np.broadcast_to(np.asarray(r, float), (K,)); d = np.gradient(P, axis=0) if not closed else (np.roll(P, -1, 0) - np.roll(P, 1, 0)); d /= np.maximum(1e-9, np.linalg.norm(d, axis=1, keepdims=True)); N = sg(segs, 3); up = unit(up0) if up0 is not None else (np.array([0, 1., 0]) if abs(d[0][1]) < .9 else np.array([1., 0, 0])); X = []
    for k in range(K): a = unit(np.cross(up, d[k])); up = np.cross(d[k], a); th = np.arange(N) / N * 2 * pi; X.append(P[k] + r[k] * (np.cos(th)[:, None] * a + np.sin(th)[:, None] * up))
    V = np.concatenate(X); t, uv = [], []; L = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]); L = np.append(L, L[-1] + .05); cr = 2 * pi * float(r.max())
    for k in range(K if closed else K - 1):
        for i in range(N):
            a, b, c, e = k * N + i, k * N + (i + 1) % N, ((k + 1) % K) * N + (i + 1) % N, ((k + 1) % K) * N + i; u0, u1 = i / N * cr, (i + 1) / N * cr; t += [(a, b, c), (a, c, e)]; uv += [[(u0, L[k]), (u1, L[k]), (u1, L[k + 1])], [(u0, L[k]), (u1, L[k + 1]), (u0, L[k + 1])]]
    g = Geo().add(V, np.array(t), np.array(uv) * uvk, mat, 0., sm)
    if caps and not closed:
        for k, rev in ((0, True), (K - 1, False)):
            VV = np.concatenate([X[k], P[k][None]]); tt = np.array([(i, (i + 1) % N, N) for i in range(N)]); tt = tt[:, ::-1] if rev else tt; g.add(VV, tt, boxuv(VV, tt), mat)
    return g

def extrude(poly, z0, z1, mat, c=.0, off=(0, 0), sm=40., back=True, wear=1.):
    """Extrude a ccw XY polygon from z0 to z1 with an optional front chamfer."""
    P = np.asarray(poly, float); n = len(P); g = Geo(); tr = earclip(P); c = 0 if Q.lod else c
    if c:
        d = np.roll(P, -1, 0) - P; d /= np.linalg.norm(d, axis=1, keepdims=True); nn = np.stack([d[:, 1], -d[:, 0]], 1); a, b = np.roll(nn, 1, 0), nn; m = (a + b) / np.maximum(.3, 1 + (a * b).sum(1))[:, None]; Pi = P - m * c
    else: Pi = P
    rows = [np.c_[P, np.full(n, z0)], np.c_[P, np.full(n, z1 - c)]] + ([np.c_[Pi, np.full(n, z1)]] if c else []); V = np.concatenate(rows); t, w = [], []
    for j in range(len(rows) - 1):
        for i in range(n): a, b = j * n + i, j * n + (i + 1) % n; t += [(a, b, b + n), (a, b + n, a + n)]; w += [wear if j else 0.] * 2
    f = (len(rows) - 1) * n; t += [(a + f, b + f, c_ + f) for a, b, c_ in tr]; w += [0.] * len(tr)
    if back: t += [(c_, b, a) for a, b, c_ in tr]; w += [0.] * len(tr)
    t = np.array(t); return g.add(V, t, boxuv(V, t, off), mat, np.array(w), sm)

# ---- colliders
def colbox(*b): x0, x1, y0, y1, z0, z1 = b; l = Q.lod; Q.lod = 2; g = box(x0, x1, y0, y1, z0, z1, GRAN, 0); Q.lod = l; return g
def colloft(sections, mat=GRAN, cap=True):
    """Stack of (y, polygon Nx2 in x,z ccw as rect()) joined into a closed hull."""
    V = np.concatenate([np.c_[p[:, 0], np.full(len(p), y), p[:, 1]] for y, p in sections]); n = len(sections[0][1]); t = []
    for j in range(len(sections) - 1):
        for i in range(n): a, b = j * n + i, j * n + (i + 1) % n; t += [(a, b, b + n), (a, b + n, a + n)]
    if cap: e = (len(sections) - 1) * n; t += [(e, e + i, e + i + 1) for i in range(1, n - 1)] + [(0, i + 1, i) for i in range(1, n - 1)]
    t = np.array(t); return Geo().add(V, t, boxuv(V, t), mat, 0., 20.)
def ngon(n, r, phase=0.): a = phase + np.arange(n) / n * 2 * pi; return np.stack([r * np.sin(a), r * np.cos(a)], 1)
def ramp(x0, x1, y0, y1, z0, z1, back=None): # climbs from (y0,z1) to (y1,z0), z1 is the front
    V = np.array([(x0, y0, z1), (x1, y0, z1), (x1, y1, z0), (x0, y1, z0), (x0, y0, z0), (x1, y0, z0)], float); t = np.array([(0, 1, 2), (0, 2, 3), (1, 5, 2), (0, 3, 4), (4, 3, 2), (4, 2, 5), (0, 4, 5), (0, 5, 1)]); return Geo().add(V, t, boxuv(V, t), GRAN, 0., 20.)
