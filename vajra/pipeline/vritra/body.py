"""The body: rings that follow one another in any order, the wounded rings, the neck that meets the head's cut edge and the tail.    python body.py      -> body.npz
Everything shares the sheet of hide.py: u round from the spine (0) to the belly (HALF), v along him toward the head. Vertex normals are those of the plain tube, so the normal map carries all relief while the displaced mesh gives outline and shadow."""
import os, sys, math, numpy as np
from clay import ss, unit, rot, fbm_arr
import form as fm, hide as hd
from mo import simplify
from scipy.ndimage import gaussian_filter
OUT = fm.OUT; R0 = 3.2; HALF, WU, WV = hd.HALF, hd.WU, hd.WV; F4 = np.float32; TAIL = 24.
_H = None
def relief(u, v, sig=.035):
    """Height of the hide in metres, softened to what a mesh can carry."""
    global _H
    if _H is None: h = np.asarray(hd.load(keys=('H',))['H'], F4); k = h.shape[0] // 1024; h = h[:, :].reshape(1024, k, 1024, k).mean((1, 3)); m = int(HALF / WU * 1024); h[:, m:] = h[:, m - 1:m]; _H = gaussian_filter(h, (sig / (WV / 1024), sig / (WU / 1024)), mode=('wrap', 'nearest'))
    x = np.clip(u / WU * 1024 - .5, 0, 1022.99); y = (v / WV * 1024 - .5) % 1024; p = x.astype(int); q = y.astype(int) % 1024; f = x - p; g = y - np.floor(y); q1 = (q + 1) % 1024; return (_H[q, p] * (1 - f) + _H[q, p + 1] * f) * (1 - g) + (_H[q1, p] * (1 - f) + _H[q1, p + 1] * f) * g


class Shape:
    """A piece of tube: pos(u, z) on the smooth skin of the +X side, out(u, z) its normal, k(z) the scale of the hide there, v(z) the sheet coordinate."""
class Ring(Shape):
    z0, z1 = 0., 4.
    def pos(s, u, z): a = u / R0; return np.stack([np.sin(a) * R0, np.cos(a) * R0, z], -1)
    def k(s, z): return np.ones_like(z)
    def v(s, z): return z
class Neck(Shape):
    z0, z1 = -8., 0.
    def __init__(s): import skin; s.sk = skin; s.P, s.L = skin.arc(0., 721); s.a = np.linspace(0, 1, 721); f = s.L / s.L[-1]; s.px = np.interp(s.a, f, s.P[:, 0]); s.py = np.interp(s.a, f, s.P[:, 1])
    def pos(s, u, z): f = u / HALF; t = ss(-8., .0, z); a = f * math.pi; return np.stack([np.sin(a) * R0 * (1 - t) + np.interp(f, s.a, s.px) * t, np.cos(a) * R0 * (1 - t) + np.interp(f, s.a, s.py) * t, z], -1)
    def k(s, z): return s.sk.girth(z)
    def v(s, z): return s.sk.V_of_z(z)
class Tail(Shape):
    z0, z1 = -TAIL, 0.
    def __init__(s): s.z = np.linspace(-TAIL, 0, 2001); t = -s.z / TAIL; t = (np.sqrt(t * t + .0036) - .06) / (math.sqrt(1.0036) - .06); s.r = R0 * (.035 + .965 * np.clip(1 - t, 0, 1) ** .92 * (1 - .18 * ss(0, .6, t) * (1 - t))); s.r[t == 0] = R0; kk = np.maximum(s.r, .42) / R0; s.kk = kk; V = np.concatenate([[0], np.cumsum(np.diff(s.z) / (.5 * (kk[1:] + kk[:-1])))]); s.V = V - V[-1]
    def pos(s, u, z): a = u / R0; r = np.interp(z, s.z, s.r); return np.stack([np.sin(a) * r, np.cos(a) * r, z], -1)
    def k(s, z): return np.interp(z, s.z, s.kk)
    def v(s, z): return np.interp(z, s.z, s.V)


def shell(S, off, nz, loops, rows=None, edit=None, nu=100, rim=None):
    """Dense skin with coarse end loops. off: (sheet offset of the +X side, of the -X side); loops: vertices of half a loop at z0 and z1; rim: instead of the z1 loop, the head's own border."""
    V, N, UV, F, B = [], [], [], [], []; n0 = 0
    for side in (1, -1):
        rowsz = np.linspace(S.z0, S.z1, nz + 1) if rows is None else rows; idx = []; du = 1e-3
        for j, z in enumerate(rowsz):
            end = 0 if j == 0 else 1 if j == len(rowsz) - 1 else -1
            if end == 1 and rim is not None: P, u = rim[side]; zz = np.zeros(len(u)); base = S.pos(u, zz); X = P
            else: u = np.linspace(0, HALF, (loops[end] if end >= 0 else nu) + 1); zz = np.full(len(u), z); base = S.pos(u, zz) * (1, 1, 1); X = None
            e = 1e-2; tu = S.pos(np.minimum(u + e, HALF), zz) - S.pos(np.maximum(u - e, 0), zz); tz = S.pos(u, np.minimum(zz + e, S.z1)) - S.pos(u, np.maximum(zz - e, S.z0)); n = np.cross(tu, tz); n *= np.sign((n * (base * (1, 1, 0) + 1e-9)).sum(1, keepdims=True)); n /= np.linalg.norm(n, axis=1, keepdims=True) + 1e-12; n[0, 0] = 0; n[-1, 0] = 0; vv = S.v(zz) + off[0 if side > 0 else 1]; n = n if end < 0 else n * (1, 1, 0) / np.linalg.norm(n * (1, 1, 0), axis=1, keepdims=True); h = relief(u, vv if end < 0 else vv * 0) * S.k(zz)
            if edit: h = h + edit(u, zz, side)
            X = base + n * h[:, None] * (1, 1, 0 if end >= 0 else 1) if X is None else X; m = np.array((side, 1, 1)); V.append(X * (m if not (end == 1 and rim is not None) else 1)); N.append(n * m); UV.append(np.stack([u / WU, vv / WV], 1)); idx.append(np.arange(n0, n0 + len(u))); n0 += len(u)
        for a, b in zip(idx[:-1], idx[1:]): # merge two rows of different length by their share of the way round
            i = j = 0; ua = np.linspace(0, 1, len(a)) if len(a) != len(b) or True else None; pa = np.concatenate(UV)[a, 0]; pb = np.concatenate(UV)[b, 0]
            while i < len(a) - 1 or j < len(b) - 1:
                if j == len(b) - 1 or (i < len(a) - 1 and pa[i + 1] <= pb[j + 1]): t = (a[i], a[i + 1], b[j]); i += 1
                else: t = (a[i], b[j + 1], b[j]); j += 1
                F.append(t if side > 0 else (t[0], t[2], t[1]))
        B.append((idx[0], idx[-1]))
    V, N, UV, F = np.concatenate(V), np.concatenate(N), np.concatenate(UV), np.array(F, np.int64); f = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]])
    if (f * N[F[:, 0]]).sum() < 0: F = F[:, ::-1]
    return dict(V=V, N=N, UV=UV, F=F, loops=B)


def skirt(M, S, ends=(0, 1), d=.16, z=.12):
    """A flap tucked under the neighbour, so that two levels of detail never show a gap."""
    V, N, UV, F = [M['V']], [M['N']], [M['UV']], [M['F']]; n = len(M['V'])
    for side, lp in zip((1, -1), M['loops']):
        for e in ends:
            i = lp[e]; zz = S.z0 if e == 0 else S.z1; k = float(S.k(np.array([zz]))[0]); sg = -1 if e == 0 else 1; X = M['V'][i] - M['N'][i] * d * k + np.array((0, 0, sg * z * k)); V.append(X); N.append(M['N'][i]); UV.append(M['UV'][i] + (0, sg * z / WV)); j = np.arange(len(i) - 1); a = np.stack([i[j], i[j + 1], n + j], 1); b = np.stack([i[j + 1], n + j + 1, n + j], 1); f = np.concatenate([a, b]); flip = (side > 0) == (e == 0); F.append(f if flip else f[:, ::-1]); n += len(i)
    return dict(V=np.concatenate(V), N=np.concatenate(N), UV=np.concatenate(UV), F=np.concatenate(F))


# ---------------------------------------------------------------------------------------------------- loose stone: crest plates, boulders, shards
def ico(n):
    t = (1 + 5 ** .5) / 2; V = np.array([(-1, t, 0), (1, t, 0), (-1, -t, 0), (1, -t, 0), (0, -1, t), (0, 1, t), (0, -1, -t), (0, 1, -t), (t, 0, -1), (t, 0, 1), (-t, 0, -1), (-t, 0, 1)], float); F = np.array([(0, 11, 5), (0, 5, 1), (0, 1, 7), (0, 7, 10), (0, 10, 11), (1, 5, 9), (5, 11, 4), (11, 10, 2), (10, 7, 6), (7, 1, 8), (3, 9, 4), (3, 4, 2), (3, 2, 6), (3, 6, 8), (3, 8, 9), (4, 9, 5), (2, 4, 11), (6, 2, 10), (8, 6, 7), (9, 8, 1)]); V /= np.linalg.norm(V, axis=1, keepdims=True)
    from skin import split
    for _ in range(n): V, F = split(V, F); V /= np.linalg.norm(V, axis=1, keepdims=True)
    return V, F
ICO = None
def stone(kind, size, seed):
    """Local frame: y out of the hide, z along him. size: (thickness, height, length)."""
    global ICO
    if ICO is None: ICO = ico(4)
    from skin import normals
    D, F = ICO; g = np.random.default_rng(seed); X = D * 1.
    for _ in range(9 if kind != 'boulder' else 6): n = g.normal(size=3) * ((1.6, .7, 1.) if kind != 'boulder' else 1); n = unit(n); c = g.uniform(.58, .86); d = X @ n; X = X - np.outer(np.maximum(d - c, 0), n)                                            # split faces
    X = X * np.array(size) * (.5, 1., .5); x, y, z = X.T
    if kind == 'plate': u = np.clip(y / size[1], 0, 1); x = x * (1 - .62 * u ** 1.3); pk = .16 * np.sin(z / size[2] * 7 + seed) + .10 * np.sin(z / size[2] * 17 + seed * 2); y = y * (1 + pk * ss(.2, .9, u)); z = z * (1 - .30 * u) - y * .52; x = x + .10 * size[1] * math.sin(seed * 1.7) * u * u
    if kind == 'shard': u = np.clip(y / size[1], 0, 1); x = x * (1 - .5 * u); z = z * (1 - .55 * u)
    X = np.stack([x, y, z], 1).astype(F4); N = normals(X.astype(float), F).astype(F4); s = {'boulder': .5, 'ledge': .9}.get(kind, 1.); bp = X[:, 1] * 3.2 + X[:, 0] * 1.1 + .25 * fbm_arr(X, 1.3, 3, seed); bp = bp * .55 + .30 * np.sin(bp * 2.3 + seed) + .55 * fbm_arr(X, .9, 4, seed + 5) if kind == 'ledge' else bp; bed = bp % 1; h = fbm_arr(X + seed, 2.2, 4, seed) * .055 + (ss(0, .15, bed) * (1 - bed) - .4) * .050 * s + fbm_arr(X + seed, 7., 3, seed + 1) * .012; X = X + N * (h * min(1., size[1]))[:, None]; N = normals(X.astype(float), F)
    if kind != 'plate': ph = np.abs(np.arctan2(X[:, 0] * size[2] / size[0], X[:, 2])); uv = np.stack([HALF + .07 + np.clip(X[:, 1] - X[:, 1].min() * .25, 0, 9), ph / math.pi * (size[0] + size[2]) * .8 + g.uniform(0, 8)], 1)
    else: uv = np.stack([HALF + .07 + np.clip(X[:, 1] - X[:, 1].min() * .25, 0, 1e9) % 1e9, X[:, 2] + .55 * X[:, 0] + g.uniform(0, 8)], 1)
    uv[:, 0] = HALF + .07 + (uv[:, 0] - HALF - .07) * min(1., 1.08 / max(1e-3, (uv[:, 0] - HALF - .07).max())); u = np.clip(X[:, 1] / max(size[1], .01), 0, 1); c = .46 + .54 * ss(.05, .55, u) + .10 * ss(.7, 1, u); return dict(V=X.astype(float), N=N, UV=uv / (WU, WV), F=F, C=np.stack([c, c * 1.0, c * (.98 - .03 * u)], 1))
def set_on(M, S, u, z, side, turn=0., lean=0., sink=.1, scale=1.):
    """Stand a stone on the hide."""
    zz = np.array([z]); uu = np.array([u]); e = 1e-2; p = S.pos(uu, zz)[0]; tu = S.pos(uu + e, zz)[0] - S.pos(uu - e if u > e else uu, zz)[0]; n = unit(np.cross(tu, np.array((0, 0, 1.)))); n = n if n @ (p * (1, 1, 0)) > 0 else -n
    if u < 1e-6: n = np.array((0, 1., 0))
    m = np.array((side, 1, 1)); p, n = p * m, n * m; f = np.array((0, 0, 1.)); r = np.cross(n, f); R = np.stack([r, n, f], 1) @ rot((0, 1, 0), turn) @ rot((0, 0, 1), lean); k = float(S.k(zz)[0]) * scale; X = (M['V'] * k) @ R.T + p - n * sink * k; return {**M, 'V': X, 'N': M['N'] @ R.T}
def thin(M, n0, n1, n2):
    A = np.concatenate([M['N'], M['UV'] * 3], 1); return simplify(M['V'], M['F'], [f'{n}:.5:pc' for n in (n0, n1, n2)], A, [.12, .12, .12, .1, .1])
def merge(L):
    o = 0; R = {k: [] for k in ('V', 'N', 'UV', 'C', 'F')}
    for M in L:
        for k in ('V', 'N', 'UV'): R[k].append(M[k])
        R['C'].append(M.get('C', np.ones((len(M['V']), 3)))); R['F'].append(M['F'] + o); o += len(M['V'])
    return {k: np.concatenate(v) for k, v in R.items()}


def crest(S, zs, seed, grow_=None, flank=True):
    """Plates along the spine with smaller ones leaning beside them, and stones the rivers left. -> [(stone, (tris, tris, tris))]"""
    g = np.random.default_rng(seed); out = []
    for i, z in enumerate(zs):
        b = 1. if grow_ is None else grow_(z); big = (1.15, .80, 1.)[i % 3] * b * g.uniform(.92, 1.1); tall = (1.45, .85, 1.2, 1.62, 1.0)[(i * 2 + seed) % 5]; M = stone('plate', (.50 * big, 1.02 * big * tall, 1.62 * big), seed * 17 + i); s = 1 if i % 2 else -1; out.append((set_on(M, S, g.uniform(.05, .22), z, s, turn=g.normal(0, 7), lean=s * g.uniform(-9, 3), sink=.16), (170, 48, 14)))
        if flank:
            for s in (1, -1):
                q = g.uniform(.38, .62) * b; M = stone('plate', (.86 * q, .95 * q, 1.35 * q), seed * 31 + i * 2 + (s > 0)); out.append((set_on(M, S, g.uniform(.58, .86), z + g.uniform(.25, .55) * float(S.k(np.array([z]))[0]), s, turn=s * g.uniform(-4, 16), lean=-s * g.uniform(0, 8), sink=.20), (96, 26, 8)))
    return out
def ledges(S, n, seed, z0, z1, avoid=None):
    """Shelves of country rock that he has carried since he lay under the mountain."""
    g = np.random.default_rng(seed + 90); out = []
    while len(out) < n:
        u = g.uniform(1.5, 4.9); z = g.uniform(z0, z1); s = 1 if g.random() > .5 else -1; r = g.uniform(.62, 1.05)
        if avoid and s == avoid[2] and math.hypot(u - avoid[0], z - avoid[1]) < 2.0: u = g.uniform(4.6, 5.4); s = -s
        M = stone('ledge', (1.55 * r, .62 * r, 2.5 * r), seed * 41 + len(out)); out.append((set_on(M, S, u, z, s, turn=g.normal(0, 22), lean=s * g.uniform(-10, 4), sink=.26 * r), (150, 44, 12)))
    return out
def boulders(S, n, seed, z0, z1):
    g = np.random.default_rng(seed); out = []
    for i in range(n): r = .16 + .34 * g.random() ** 2.2; u = (1.5 + 3.6 * g.random() ** 1.4); M = stone('boulder', (r * 2, r * 1.05, r * 2.3), seed * 7 + i); out.append((set_on(M, S, u, g.uniform(z0, z1), 1 if g.random() > .5 else -1, turn=g.uniform(0, 360), sink=.30 * r), (64, 20, 0)))
    return out


def piece(S, off, nz, tris, loops, stones, rows=None, edit=None, rim=None, ends=(0, 1), nu=100, extra=None):
    """Three levels of detail of one piece."""
    out = []; simp = [thin(M, *t) for M, t in stones]
    for l in range(3):
        M = shell(S, off, nz, loops[l], rows, edit, nu, rim if l == 0 else None); A = np.concatenate([M['N'] * 1., M['UV']], 1); f, = simplify(M['V'], M['F'], [f'{tris[l]}:.5:lp'], A, [.02, .02, .02, .05, .05]); K = skirt({**M, 'F': f}, S, ends if not (l == 0 and rim is not None) else ends); C = np.ones((len(K['V']), 3))
        for (Q, t), fs in zip(stones, simp): # the hide is dark and damp where a stone stands on it
            if t[l]: c = Q['V'][np.argsort(Q['V'] @ unit(Q['V'].mean(0) * (1, 1, 0)))[:400]]; lo, hi = c.min(0) - .1, c.max(0) + .1; d = np.linalg.norm(np.maximum(np.maximum(lo - K['V'], K['V'] - hi), 0), axis=1); C *= (1 - .45 * ss(.32, .0, d))[:, None]
        L = [{**K, 'C': C}] + [{**Q, 'F': fs[l]} for (Q, t), fs in zip(stones, simp) if t[l] and len(fs[l])]; R = merge(L); out.append(R); print('  LOD', l, 'shell', len(f), 'all', len(R['F']), flush=True)
    return out


# ---------------------------------------------------------------------------------------------------- the wound
WR, WC = 1.30, (3.2 * math.radians(64), 2.0)                                       # half width of its sheet, centre (u, z)
def crater(x, y):
    """Edge of the break in every direction, with long cracks running out of it."""
    a = np.arctan2(y, x); g = np.random.default_rng(5); r = .74 + .10 * np.sin(3 * a + 1) + .07 * np.sin(5 * a + 2.2)
    for c, w, l in zip((.35, 1.5, 2.35, 3.55, 4.4, 5.55), (.11, .08, .12, .09, .10, .08), (.50, .36, .44, .52, .34, .46)): d = (a - c + math.pi) % (2 * math.pi) - math.pi; r = r + l * np.exp(-np.abs(d) / w)
    return np.minimum(r, 1.24)
def pit(x, y): r = np.hypot(x, y); q = r / crater(x, y); return -(.46 * ss(1., .52, q) + .10 * ss(1.06, .92, q)) * ss(0, .9, crater(x, y) - .25 + (r < .7))
def wound_maps(n=1024):
    from skin import crack3; import eyes
    y, x = np.mgrid[0:n, 0:n]; x = ((x + .5) / n * 2 - 1) * WR; y = ((y + .5) / n * 2 - 1) * WR; X = x.ravel().astype(F4); Y = y.ravel().astype(F4); P = np.stack([X, Y, X * 0 + .3], 1); r = np.hypot(X, Y); q = r / crater(X, Y); c1 = crack3(P, .34, .35, 3); c2 = crack3(P, .13, .3, 4); n1 = fbm_arr(P, 3., 4, 5); hot = ss(1., .30, q); op = .006 + .060 * hot ** 1.6 * (.55 + .6 * n1.clip(-.5, 1)); gap = ss(op, op * .45, c1); gap2 = ss(.5, 1., hot) * ss(.010, .003, c2); pool = ss(.34, .10, q + .12 * n1); w = np.clip(np.maximum(np.maximum(gap, gap2 * .8), pool), 0, 1); ray = ss(.045, .0, np.abs(q - .0) * 0 + (1 - q).clip(0, 1) * 0 + .045) ; edge = ss(1.10, .98, q)
    sl = np.minimum(c1, .08) / .08; h = pit(X, Y) * 0 + sl ** .6 * .060 * (1 - pool) + fbm_arr(P, 8., 4, 6) * .012 - w * .05 + pool * .010 * fbm_arr(P, 9., 2, 7); cl = np.asarray(hd.scan('marble_cliff_05', 'col'), F4); k = cl.shape[0]; S = cl[((Y / 2.6 + .3) % 1 * k).astype(int) % k, ((X / 2.6 + .6) % 1 * k).astype(int) % k]; C = S * np.array((.50, .56, .56)) * (.45 + .65 * sl)[:, None]; C = C * (1 - .8 * w)[:, None] + np.array((.02, .07, .07)) * w[:, None]
    f = fbm_arr(P * (1, 1, 1), 5., 4, 8); I = w * (.55 + .9 * ss(-.1, .7, f) + 1.4 * pool * ss(0, .6, f)) * ss(1.04, .55, q) + .10 * ss(.05, .0, c1 - op) * hot; E = np.stack([I ** 2.2 * .30, I * .78, I * .70], 1) * edge[:, None]; rg = np.clip(.55 - .38 * w - .12 * hot, .1, 1); H = h.reshape(n, n); d = 2 * WR / n; gx = np.gradient(H, d, axis=1); gy = np.gradient(H, d, axis=0); N = np.stack([-gx, -gy, np.ones_like(H)], -1); N /= np.linalg.norm(N, axis=-1, keepdims=True); ao = np.clip(1 - 6 * (gaussian_filter(H, 10) - H).clip(0, .1), .25, 1).ravel() * (1 - .45 * ss(.5, .95, q) * ss(1.1, .95, q)); from PIL import Image
    sv = lambda a, nm: Image.fromarray(a.reshape(n, n, 3)).save(f'{OUT}/wound_{nm}.png'); sv(eyes.enc(np.clip(C, .004, .8)), 'col'); sv(((N * .5 + .5) * 255 + .5).astype(np.uint8), 'nrm'); sv((np.clip(np.stack([ao, rg, np.clip((h + .15) * 2, 0, 1)], 1), 0, 1) * 255 + .5).astype(np.uint8), 'arm'); sv(eyes.enc(E * .7), 'emi'); return H
def wound_core(S, side, H, lod):
    na, nr = ((110, 13), (60, 6), (30, 3))[lod]; a = np.arange(na + 1) / na * 2 * math.pi; q = np.linspace(0, 1, nr + 1) ** .85 * 1.02; A, Q = np.meshgrid(a, q); A, Q = A.ravel(), Q.ravel(); R = np.minimum(crater(np.cos(A), np.sin(A)) * Q, 1.27); x, y = np.cos(A) * R, np.sin(A) * R; u, z = WC[0] + x, WC[1] + y; n = H.shape[0]; hh = H[np.clip(((y / WR + 1) / 2 * n).astype(int), 0, n - 1), np.clip(((x / WR + 1) / 2 * n).astype(int), 0, n - 1)]; off = relief(u, z + (0 if side > 0 else 4.)); rim = ss(.72, 1.0, Q); h = pit(x, y) + .035 + off * rim * .6 + hh * (1 - rim); b = S.pos(u, z); no = b * (1, 1, 0) / R0; V = b + no * h[:, None]; m = np.array((side, 1, 1)); k = (np.arange(nr)[:, None] * (na + 1) + np.arange(na)[None]).ravel(); F = np.concatenate([np.stack([k, k + 1, k + na + 1], 1), np.stack([k + 1, k + na + 2, k + na + 1], 1)]); V, no = V * m, no * m; f = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]]); F = F[:, ::-1] if (f * no[F[:, 0]]).sum() < 0 else F; f = np.linalg.norm(np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]]), axis=1); return dict(V=V, N=no, UV=np.stack([(x / WR + 1) / 2, (y / WR + 1) / 2], 1), F=F[f > 1e-7])
def shards(S, side, seed):
    g = np.random.default_rng(seed); out = []
    for i in range(13): a = i / 13 * 2 * math.pi + g.normal(0, .16); r = (.74 + .10 * math.sin(3 * a + 1) + .07 * math.sin(5 * a + 2.2)) * g.uniform(1.0, 1.16); q = g.uniform(.26, .50); M = stone('shard', (q * 1.3, q * .85, q * 1.15), seed * 13 + i); T = set_on(M, S, WC[0] + math.cos(a) * r, WC[1] + math.sin(a) * r, side, turn=0, sink=.10); n = unit(T['V'].mean(0) * (1, 1, 0)); c = S.pos(np.array([WC[0] + math.cos(a) * r]), np.array([WC[1] + math.sin(a) * r]))[0] * (side, 1, 1); t = S.pos(np.array([WC[0]]), np.array([WC[1]]))[0] * (side, 1, 1); d = c - t; d -= n * (d @ n); ax = unit(np.cross(n, d)); K = rot(ax, 26 + g.normal(0, 9)); T['V'] = (T['V'] - c) @ K.T + c; T['N'] = T['N'] @ K.T; out.append((T, (84, 24, 8)))
    return out


def main():
    R = Ring(); P = {}; lp = ((36, 36), (18, 18), (9, 9)); sv = {}
    def keep(n, L):
        for l, M in enumerate(L):
            for k, v in M.items(): sv[f'{n}.{l}.{k}'] = v
    zs = (.62, 1.98, 3.30)
    for n, off, sd in (('ring_a', (0., 4.), 3), ('ring_b', (4., 0.), 8)): print(n); keep(n, piece(R, off, 84, (5000, 1300, 240), lp, crest(R, zs, sd) + ledges(R, 2 + (n == 'ring_b'), sd, 1.1, 2.9) + boulders(R, 7, sd, .5, 3.5)))
    H = wound_maps()
    for n, side, sd in (('ring_wound_l', 1, 5), ('ring_wound_r', -1, 6)):
        print(n); ed = lambda u, z, s: pit(u - WC[0], z - WC[1]) * (s == side) * (np.hypot(u - WC[0], z - WC[1]) < 1.9) * 1.06; keep(n, piece(R, (0., 4.), 84, (5600, 1400, 300), lp, crest(R, zs, sd) + ledges(R, 1, sd, 1.1, 2.9, (*WC, side)) + boulders(R, 4, sd, .5, 3.5) + shards(R, side, sd), edit=ed))
        for l in range(3): M = wound_core(R, side, H, l); [sv.__setitem__(f'{n}_core.{l}.{k}', v) for k, v in M.items()]
    # the neck, stitched to the head's own border vertices
    Nk = Neck(); z = np.load(f'{OUT}/low.npz'); rim = {}; rv = loop(z); import skin
    for s in (1, -1): u, _ = skin.hide_uv(rv); m = rv[:, 0] * s >= -1e-9; o = np.argsort(u[m]); p, q = rv[m][o], u[m][o]; top, bot = rv[np.argmax(rv[:, 1])] * 1., rv[np.argmin(rv[:, 1])] * 1.; rim[s] = (np.concatenate([[top], p, [bot]]), np.concatenate([[0], np.clip(q, 1e-4, HALF - 1e-4), [HALF]]))
    print('neck'); zn = np.concatenate([np.linspace(-8, -.35, 92), [0.]]); keep('neck', piece(Nk, (0., 4.), 0, (9000, 2400, 520), lp, crest(Nk, (-7.3, -6.0, -4.75, -3.6, -2.55), 12, grow_=lambda z: .86) + ledges(Nk, 3, 12, -6.6, -2.6) + boulders(Nk, 8, 12, -7.3, -1.5), rows=zn, rim=rim))
    T = Tail(); print('tail'); t = np.linspace(0, 1, 240); zt = -TAIL + TAIL * t; cz = []; c = -.7
    while c > -TAIL + 1.3: cz.append(c); c -= 1.5 * max(.20, float(T.k(np.array([c]))[0]))
    keep('tail', piece(T, (0., 4.), 0, (11500, 3200, 700), lp, crest(T, cz, 21, grow_=lambda z: 1. + .25 * ss(-14, -22, z)) + ledges(T, 5, 21, -12, -1.5) + boulders(T, 12, 21, -13, -.8), rows=zt, ends=(1,))); np.savez(f'{OUT}/body.npz', **sv); print({k: len(v) for k, v in sv.items() if k.endswith('.F')})
def loop(z):
    """The head's outer border as an ordered set (the gullet's hole left out)."""
    V, F = z['V'], z['F']; k = z['K'] == 0; F = F[k[F[:, 0]]]; on = np.abs(V[:, 2]) < 1e-6; key = np.round(V, 5); u, inv = np.unique(key, axis=0, return_inverse=True); inv = inv.ravel(); G = inv[F]; E = np.sort(np.concatenate([G[:, [0, 1]], G[:, [1, 2]], G[:, [2, 0]]]), 1); e, c = np.unique(E, axis=0, return_counts=True); e = e[c == 1]; e = e[(np.abs(u[e[:, 0], 2]) < 1e-4) & (np.abs(u[e[:, 1], 2]) < 1e-4)]; from scipy.sparse import coo_matrix; from scipy.sparse.csgraph import connected_components; n, lab = connected_components(coo_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), shape=(len(u),) * 2), False); ids = np.unique(e); best = max(set(lab[ids]), key=lambda l: np.ptp(u[ids[lab[ids] == l], 0])); r = u[ids[lab[ids] == best]]; print('rim loop', len(r), 'of', len(ids), 'x', r[:, 0].min(), r[:, 0].max(), 'y', r[:, 1].min(), r[:, 1].max()); return r
if __name__ == '__main__': main()
