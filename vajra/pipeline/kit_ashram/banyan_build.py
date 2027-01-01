"""Build banyan.glb: banyan, banyan_leaves_lush, banyan_root_a, banyan_root_b.   bl.sh banyan_build.py -- workdir out_raw.glb [fast]"""
import sys, os, time, json
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from geo import *
import bl, sdf
from kitout import Kit, Piece
from banyan_grow import grow, dirv, wander, crown_R
argv = sys.argv[sys.argv.index('--') + 1:]
WORK, OUT = argv[0], argv[1]
FAST = 'fast' in argv
t0 = time.time()


def log(*a):
    print(f'[{time.time() - t0:6.1f}s]', *a, flush=True)


bl.reset()
G = grow()
g = rng(77)
BARK = 'M_bark_banyan'
# ---------------------------------------------------------------- the fused wood
ch = []
for i, (P, r) in enumerate(G['limbs']):
    thick = r.max() > 0.4
    ch.append(sdf.Chain(P, r, k=0.22 if thick else 0.14, flute=0.21 if thick else 0.15, nf=9 if thick else 6, seed=i, group=1, fine=0.042 if thick else 0.022))
core = sdf.Chain([[0, -0.5, -0.3], [0, 1.5, -0.3], [0, 3.2, -0.25], [0, 4.6, -0.15], [0, 5.3, 0]], [1.55, 1.42, 1.28, 1.0, 0.6], k=0.16, flute=0.11, nf=13, seed=900, fine=0.05)
ch.append(core)
for i, (P, r) in enumerate(G['stems']):
    ch.append(sdf.Chain(P, np.interp(np.linspace(0, 1, len(P)), np.linspace(0, 1, len(r)), r), k=0.085, flute=0.14, nf=5, seed=100 + i, group=1))
for i, q in enumerate(G['pillars']):
    for j, (P, r) in enumerate(q['strands']):
        ch.append(sdf.Chain(P, r, k=0.1 if q['R'] > 0.2 else 0.07, flute=0.16, nf=6, seed=200 + i * 9 + j, group=2, fine=0.024))
for i, (P, r, f) in enumerate(G['roots']):
    ch.append(sdf.Chain(P, r, k=0.13, flute=0.16, nf=5, seed=600 + i, fin=f if f.max() > 0.1 else None, group=3, fine=0.02))
# collars: the first stretch of each stout twig is fused into its limb
for i, t in enumerate(G['twigs']):
    if t['root'] and t['r'][1:4].max() > 0.036:
        n = min(4, len(t['P']))
        ch.append(sdf.Chain(resample(t['P'][:n], step=0.2), np.interp(np.linspace(0, 1, len(resample(t['P'][:n], step=0.2))), np.linspace(0, 1, 3), [t['r'][1] * 1.7, t['r'][1] * 1.15, t['r'][1] * 0.95]), k=0.12, seed=i, group=1))
F = sdf.Field(ch)
log('chains', len(ch), 'segments', len(F.A))
VOX = 0.055 if FAST else 0.038
import hashlib
KEY = hashlib.md5(b''.join(np.round(c.p, 4).tobytes() + np.round(c.r, 4).tobytes() + repr((c.k, c.flute, c.nf, c.seed, c.fine, VOX)).encode() for c in ch) + open(sdf.__file__, 'rb').read()).hexdigest()[:10]
CF = f'{WORK}/dense_{KEY}.npz'
if os.path.exists(CF):
    z = np.load(CF); Pd, Td = z['P'], z['T']
else:
    Pd, Td = F.mesh(VOX); np.savez(CF, P=Pd, T=Td)
Nd = bl.vnormals(Pd, Td)
log('dense', len(Td), KEY)


def wood(target, smooth=0):
    cf = f'{WORK}/wood_{KEY}_{target}.npz'
    if os.path.exists(cf):
        z = np.load(cf); return Part(z['P'], z['U'], z['T'], BARK, 0, z['N'])
    P, T = bl.decimate(Pd, Td, target, smooth)
    p, vi = F.uv(P, T, BARK)
    # detail normals from the dense surface
    nn = bl.nearest(Pd, P)
    N = bl.vnormals(P, T)
    K = norm(N * 0.45 + Nd[nn] * 0.55) if target > 30000 else norm(N * 0.75 + Nd[nn] * 0.25)
    p.N = K[vi]
    np.savez(cf, P=p.P, U=p.U, T=p.T, N=p.N)
    return p


kid = {0: 80000, 1: 20000, 2: 5000}
wind_y = lambda P: smoothstep(6, 17, np.hypot(np.hypot(P[:, 0], P[:, 2]), np.maximum(P[:, 1] - 5, 0))) * 0.10


def twig_tubes(lod):
    out = []
    for t in G['twigs']:
        P, r = t['P'], t['r']
        m = r[1:].max()
        if (lod == 1 and m < 0.0185) or (lod == 2 and (m < 0.036 or len(P) < 5)):
            continue
        st = [1, 2, 3][lod]
        ix = np.unique(np.r_[np.arange(0, len(P), st), len(P) - 1])
        sides = [6 if m > 0.05 else 5 if m > 0.028 else 4 if m > 0.016 else 3, 4 if m > 0.04 else 3, 3][lod]
        rr = r[ix].copy(); rr[0] = max(rr[0], rr[1]) * 1.25
        rr[-1] *= 0.6
        w = wind_y(P[ix]) + 0.45 * np.linspace(0, 1, len(ix)) * np.clip(0.02 / np.maximum(rr, 0.008), 0, 1)
        p = tube(P[ix], rr, sides, BARK, cap=(False, False), W=np.clip(w, 0, 0.6), circ=max(0.25, round(TAU * rr.mean() * 4) / 4))
        p.crease = 180
        out.append(p)
    return out


def hang(lod):
    out = []
    for i, (b, L, r, sd) in enumerate(G['hang']):
        if i % 5 == 4 or (lod == 1 and (i % 2 or r < 0.009)) or (lod == 2):
            continue
        gg = rng(sd)
        n = max(3, int(L / (0.6 if lod == 0 else 1.1)) + 2)
        y = np.linspace(0, -L, n); u = np.linspace(0, 1, n)
        P = b + np.stack([wander(n, 0.055, 3, gg) * u + gg.normal(0, 0.1) * u * L * 0.35, y, wander(n, 0.055, 3, gg) * u + gg.normal(0, 0.1) * u * L * 0.35], 1)
        rr = r * (1 - 0.55 * u) * (1 + 0.25 * wander(n, 1, 1.2, gg)); rr = np.maximum(rr, 0.0035)
        if lod:
            rr *= 1.5
        w = wind_y(b[None])[0] + u ** 1.3 * min(0.7, L * 0.22)
        p = tube(P, rr, 3 if r < 0.019 or lod else 4, BARK, cap=(False, False), W=w, circ=0.25); p.crease = 180
        out.append(p)
        if lod == 0 and L > 1.4 and r > 0.012:        # frayed ends
            for k in range(int(gg.integers(1, 4))):
                q = P[-1] + np.array([0, 0.12, 0]); d = np.array([gg.normal(0, 0.09), -gg.uniform(0.25, 0.7), gg.normal(0, 0.09)])
                p = tube(np.array([q, q + d * 0.5 + gg.normal(0, 0.02, 3), q + d]), [0.004, 0.003, 0.002], 3, BARK, cap=(False, False), W=[w[-1], w[-1] + 0.05, w[-1] + 0.1], circ=0.25); p.crease = 180
                out.append(p)
    return out


# ---------------------------------------------------------------- leaves
def uvtile(t):
    x, y = t % 4, t // 4
    e = 0.004
    return x / 4 + e, 1 - (y + 1) / 4 + e, 0.25 - 2 * e


def cards(items, rows=2, cross=False):
    """items: (base, dir, size, tile, roll, wind, shade). Bent quads, normals blown outward from the crown."""
    n = len(items)
    B = np.array([i[0] for i in items]); D = norm(np.array([i[1] for i in items])); S = np.array([i[2] for i in items]); tl = np.array([i[3] for i in items])
    ro = np.array([i[4] for i in items]); W = np.array([i[5] for i in items]); A = np.array([i[6] for i in items]); bd = np.array([i[7] for i in items])
    up = np.array([0, 1.0, 0])
    side = np.cross(D, up); side = norm(np.where(np.linalg.norm(side, axis=1, keepdims=True) < 0.15, np.array([[1.0, 0, 0]]), side))
    nr = np.cross(side, D)
    c, s = np.cos(ro)[:, None], np.sin(ro)[:, None]
    side, nr = side * c + nr * s, nr * c - side * s
    x0, y0, w = np.array([uvtile(t) for t in tl]).T
    P, U, Wd, N, AO = [], [], [], [], []
    O = norm(B * np.array([1, 0, 1]) + np.array([0, 1, 0]) * np.maximum(B[:, 1:2] - 6.0, 0.6) * 1.1)
    for k in range(rows + 1):
        v = k / rows
        ctr = B + D * (S * v)[:, None] + nr * (bd * S * v * v)[:, None] - up * (0.10 * S * v * v)[:, None]
        for sg in (-0.5, 0.5):
            edge = nr * (-abs(sg) * S * 0.16)[:, None]
            P.append(ctr + side * (sg * S)[:, None] + edge)
            U.append(np.stack([x0 + w * (sg + 0.5), y0 + w * v], 1))
            Wd.append(np.clip(W + 0.45 * v + 0.1, 0, 1)); AO.append(A)
            N.append(norm(O * 1.0 + norm(nr * np.sign((nr * O).sum(1, keepdims=True) + 1e-6)) * 0.55 + side * sg * 0.5))
    m = 2 * (rows + 1)
    P = np.stack(P, 1).reshape(-1, 3); U = np.stack(U, 1).reshape(-1, 2); N = np.stack(N, 1).reshape(-1, 3); Wd = np.stack(Wd, 1).ravel(); AO = np.stack(AO, 1).ravel()
    t = []
    for k in range(rows):
        a = 2 * k; t += [[a, a + 1, a + 3], [a, a + 3, a + 2]]
    T = ((np.arange(n) * m)[:, None, None] + np.array(t)[None]).reshape(-1, 3)
    return Part(P, U, T, 'leaf_banyan', Wd, N, ao=AO)


def crown_ao(p):
    rho = np.hypot(p[0], p[2]); k = np.sqrt((rho / 15.7) ** 2 + (max(p[1] - 7.2, 0) / 14.0) ** 2)
    return float(np.clip(0.38 + 0.62 * smoothstep(0.45, 1.0, k), 0, 1))


anch = []                                             # (pos, dir, tipness)
for t in G['twigs']:
    P, r = t['P'], t['r']
    n = len(P)
    for j in range(max(1, n - 7), n):
        if r[j] > 0.03:
            continue
        d = norm(P[j] - P[j - 1])
        anch.append((P[j], d, (j - (n - 8)) / 7, j == n - 1))
log('anchors', len(anch))


def alive(p):
    """Drought: whole boughs have died back; others still hold."""
    return vnoise(np.array(p) * 0.21 + 3.3) + 0.35 * vnoise(np.array(p) * 0.6)


def leafset(lush, target, size, spray=False, seed=1, rows=2):
    gg = rng(seed)
    W, I = [], []
    for i, (p, d, tip, end) in enumerate(anch):
        a = alive(p)
        w = (0.4 + tip) * (1.6 if end else 1.0)
        w *= 1.0 if lush else float(smoothstep(-0.18, 0.30, a)) + 0.02
        W.append(w)
    W = np.array(W); W /= W.sum()
    pick = gg.choice(len(anch), target, p=W, replace=True)
    for i in pick:
        p, d, tip, end = anch[i]
        o = norm(np.array([p[0], max(p[1] - 7, 0) * 0.8 + 1.5, p[2]]))
        dd = norm(d * 0.75 + o * 0.45 + gg.normal(0, 0.5, 3) + np.array([0, -0.12 if lush else -0.42, 0]))
        s = size * gg.uniform(0.75, 1.25)
        a = alive(p)
        if spray:
            tl = int(gg.choice([14, 15] if lush else [6, 7]))
        elif lush:
            tl = int(gg.integers(8, 14))
        else:
            tl = int(gg.choice([0, 1, 2, 3])) if a > -0.1 else int(gg.choice([3, 4, 5]))
        q = p - dd * s * 0.06 + gg.normal(0, 0.04, 3)
        I.append((q, dd, s, tl, gg.uniform(-0.75, 0.75) + (np.pi / 2 if gg.random() < 0.3 else 0), wind_y(p[None])[0] + 0.25, crown_ao(p + dd * s * 0.5), gg.uniform(-0.28, 0.12)))
    return cards(I, rows)


# ---------------------------------------------------------------- stones
rocks = {0: [], 1: [], 2: []}
for q in G['rocks']:
    for l in (0, 1, 2):
        b = blob(q['c'], q['s'], 'M_sandstone_buff', sub=[3, 2, 1][l], amp=0.22, freq=1.1, seed=q['seed'], squash=q['sq'], flat=0.28)
        rocks[l].append(b)

# ---------------------------------------------------------------- pieces
K = Kit(WORK)
B = Piece('banyan')
for l in (0, 1, 2):
    w = wood(kid[l]); w.W = np.clip(wind_y(w.P) * smoothstep(5, 9, w.P[:, 1]), 0, 1)
    parts = [w] + twig_tubes(l) + hang(l) + rocks[l]
    if l == 0:
        lf = leafset(False, 5200, 1.12, seed=1, rows=2)
    elif l == 1:
        lf = leafset(False, 3000, 1.55, seed=1, rows=1)
    else:
        lf = leafset(False, 1000, 3.0, spray=True, seed=1, rows=1)
    log('lod', l, 'wood', len(w.T), 'twig', tris(twig_tubes(l)), 'hang', tris(hang(l)), 'rocks', tris(rocks[l]), 'leaf', len(lf.T))
    B.lod[l] = parts + [lf]
# collider: trunk drum, pillars, buttress ramps, limbs as fat prisms
col = []
prof = [(3.35, -0.3), (2.9, 0.15), (2.55, 0.9), (2.3, 2.2), (2.2, 3.6), (2.0, 5.0)]
col.append(lathe(prof, 14, 'COL'))
for q in G['pillars']:
    H = q['p'][1]; r = q['R'] * (1.25 if q['R'] > 0.3 else 1.1)
    a = q['p'].copy(); b = np.array([a[0] + q['lean'][0], -0.3, a[2] + q['lean'][1]])
    col.append(tube(np.array([b, b + (a - b) * 0.12, a]), [r * 1.35, max(r, 0.1), max(r, 0.09)], 6, 'COL', cap=(False, False)))
for P, r in G['limbs']:
    if r.max() > 0.3 and len(P) > 14:
        i = np.unique(np.r_[np.arange(8, len(P), 5), len(P) - 1]); col.append(tube(P[i], np.maximum(r[i], 0.12), 5, 'COL', cap=(True, True)))
    elif r.max() > 0.12:
        i = np.unique(np.r_[0, len(P) // 2, len(P) - 1]); col.append(tube(P[i], np.maximum(r[i], 0.08), 4, 'COL', cap=(False, False)))
for P, r, f in G['roots']:
    if r.max() < 0.12:
        continue
    k = P[:, 1] + r > 0.12
    if k.sum() < 4:
        continue
    i = np.unique(np.r_[np.arange(0, k.nonzero()[0].max(), 5), k.nonzero()[0].max()])
    T = norm(np.gradient(P, axis=0)); S = norm(np.cross(T, [0, 1, 0]))
    p = P[i]; s = S[i]; top = p[:, 1] + r[i] * 0.9; w = r[i][:, None]
    g3 = np.stack([p * [1, 0, 1] - s * w * 2.4 + [0, -0.1, 0], p * [1, 0, 1] - s * w * 0.6 + np.stack([top * 0, top, top * 0], 1), p * [1, 0, 1] + s * w * 0.6 + np.stack([top * 0, top, top * 0], 1), p * [1, 0, 1] + s * w * 2.4 + [0, -0.1, 0]], 1)
    col.append(sheet(g3, mat='COL', flip=False))
for q in G['rocks']:
    col.append(blob(q['c'], q['s'], 'COL', sub=1, amp=0.1, freq=1.1, seed=q['seed'], squash=q['sq']))
B.col = col
# mounts: hanging bells / cloth on sturdy low limbs, a hollow in the south cleft
mounts = []
for P, r in G['limbs']:
    for p, rr in zip(P, r):
        rho = np.hypot(p[0], p[2])
        if 0.09 < rr < 0.32 and 4.2 < p[1] < 7.5 and 4 < rho < 12.5 and all(np.linalg.norm(p - m) > 2.6 for m in mounts):
            mounts.append(p - np.array([0, rr * 1.02, 0]))
mounts.sort(key=lambda p: -p[2])
for i, p in enumerate(mounts[:12]):
    B.empty(f'socket.{i + 1:02d}', p)
B.empty('fx.01', [0, 1.2, 2.6]); B.empty('fx.02', [0, 9, 0])
B.ao = dict(dist=2.2, samples=64, ao_occ=True)
K.add(B)
L = Piece('banyan_leaves_lush')
L.lod[0] = [leafset(True, 7500, 1.25, seed=9, rows=2)]
L.lod[1] = [leafset(True, 4200, 1.75, seed=9, rows=1)]
L.lod[2] = [leafset(True, 900, 3.4, spray=True, seed=9, rows=1)]
L.col = [boxz((0.1, 0.1, 0.1), mat='COL', bev=0.001)]; L.col[0].P = L.col[0].P + np.array([0, 2.5, 0])      # a token inside the trunk, or the loader makes up a box round the crown
K.add(L)
log('mounts', len(mounts))

# ---------------------------------------------------------------- loose root pieces for dressing
def small(name, chains, vox, tg, extra=(), colp=(), empt=()):
    f = sdf.Field(chains)
    P, T = f.mesh(vox)
    p = Piece(name)
    for l in (0, 1, 2):
        a, b = bl.decimate(P, T, tg[l])
        q, vi = f.uv(a, b, BARK)
        p.lod[l] = [q] + [e for e in (extra(l) if callable(extra) else [])]
    p.col = list(colp)
    p.ao = dict(dist=1.0, samples=64)
    K.add(p)


gg = rng(31)
cs = []
for k in range(7):
    m = 22; y = np.linspace(7.2, -0.35, m); u = 1 - np.clip(y / 7.2, 0, 1); a = k * TAU / 7 + 1.7 * u + wander(m, 0.3, 4, gg)
    off = 0.17 + 0.05 * np.cos(6 * u + k) + 0.55 * smoothstep(0.84, 1, u) ** 1.4 * gg.uniform(0.4, 1.2) + 0.12 * smoothstep(0.1, 0, u)
    P = np.stack([np.cos(a) * off + wander(m, 0.03, 6, gg), y, np.sin(a) * off + wander(m, 0.03, 6, gg)], 1)
    cs.append(sdf.Chain(resample(P, step=0.25), gg.uniform(0.09, 0.17), k=0.09, flute=0.13, nf=6, seed=k))


def wisps(n, h0, h1, rad, seed):
    def f(l):
        if l == 2:
            return []
        r = rng(seed); o = []
        for i in range(n if l == 0 else n // 3):
            a = r.uniform(0, TAU); y = r.uniform(h0, h1); Ln = r.uniform(0.6, 2.6)
            m = 6 if l == 0 else 4; u = np.linspace(0, 1, m)
            b = np.array([np.cos(a) * rad, y, np.sin(a) * rad])
            P = b + np.stack([np.cos(a) * 0.12 * u ** 0.5 + wander(m, 0.04, 3, r) * u, -Ln * u, np.sin(a) * 0.12 * u ** 0.5 + wander(m, 0.04, 3, r) * u], 1)
            t = tube(P, r.uniform(0.006, 0.014) * (1 - 0.6 * u), 4 if l == 0 else 3, BARK, cap=(False, False), W=0.5 * u, circ=0.25); t.crease = 180; o.append(t)
        return o
    return f


small('banyan_pillar', cs, 0.022, (9000, 2200, 500), wisps(26, 3.2, 6.8, 0.24, 5), [tube(np.array([[0, -0.2, 0], [0, 0.7, 0], [0, 7.2, 0]]), [0.62, 0.34, 0.3], 7, 'COL', cap=(False, True))])
# a knot of surface roots that has swallowed a boulder
cs = []
for k in range(11):
    m = 22; u = np.linspace(0, 1, m); R = gg.uniform(1.25, 1.62) if k < 8 else gg.uniform(0.7, 1.0); a = k * TAU / 8 + gg.normal(0, 0.16) + gg.choice([-1, 1]) * gg.uniform(0.3, 0.9) * u ** 1.3 + wander(m, 0.10, 4, gg)
    rho = 0.10 + (R - 0.10) * u ** 0.85; dome = 0.78 * np.sqrt(np.clip(1 - (rho / 0.98) ** 2, 0, 1)); y = np.maximum(dome, 0.10 * np.sin(u * 9 + k) * (1 - u) + 0.05) + 0.05 - 0.30 * smoothstep(0.50, 1.02, u)
    q = resample(np.stack([np.cos(a) * rho, y, np.sin(a) * rho], 1), step=0.12)
    cs.append(sdf.Chain(q, np.interp(np.linspace(0, 1, len(q)), [0, 0.25, 0.5, 0.75, 1], [1.0, 0.9, 0.74, 0.50, 0.22]) * gg.uniform(0.11, 0.18), k=0.075, flute=0.15, nf=6, seed=20 + k, fine=0.016))
gripped = lambda l: [blob((0.03, 0.30, 0.02), 0.86, 'M_sandstone_buff', sub=[4, 3, 1][l], amp=0.16, freq=1.3, seed=3, squash=(1.0, 0.56, 0.95))]
hump = lathe([(1.45, -0.15), (1.15, 0.22), (0.8, 0.62), (0.38, 0.92), (0.01, 0.98)], 10, 'COL')
small('banyan_root_a', cs, 0.017, (9000, 2200, 440), gripped, [hump])
# an arched root one can duck behind
cs = []
for k in range(4):
    m = 24; x = np.linspace(-1.62, 1.62, m); u = (x + 1.62) / 3.24
    y = 0.80 * np.sin(np.pi * np.clip(u * 1.02, 0, 1)) ** 1.15 * (1 - 0.12 * k) + 0.06 * np.sin(u * 9 + k) - 0.20 * (np.abs(x) > 1.42)
    z = 0.22 * np.sin(u * 5 + k * 1.3) + (k - 1.5) * 0.15 * (0.6 + np.abs(u - 0.5) * 2.8)
    cs.append(sdf.Chain(resample(np.stack([x, y, z], 1), step=0.12), (0.145, 0.17, 0.11, 0.09)[k], k=0.075, flute=0.14, nf=6, seed=40 + k, fine=0.016))
for k in range(9):
    j = gg.integers(0, 4); q = cs[j].p[gg.integers(3, len(cs[j].p) - 3)]; s = gg.choice([-1, 1]); m = 8; u = np.linspace(0, 1, m)
    P = q + np.stack([gg.normal(0, 0.4) * u, -(q[1] + 0.2) * u ** 0.8, s * (0.25 + 0.75 * u) * u * gg.uniform(0.7, 1.35)], 1)
    cs.append(sdf.Chain(resample(P, step=0.10), gg.uniform(0.03, 0.065), k=0.06, flute=0.1, nf=5, seed=60 + k))
def threads(l):
    r = rng(6); o = []
    for i in range([16, 6, 0][l]):
        x = r.uniform(-1.15, 1.15); y = 0.80 * np.sin(np.pi * (x + 1.62) / 3.24) ** 1.15 - 0.03; m = 6 if l == 0 else 4; u = np.linspace(0, 1, m); Ln = y * r.uniform(0.35, 1.15)
        P = np.stack([x + wander(m, 0.03, 3, r) * u, y - Ln * u, r.normal(0, 0.12) + wander(m, 0.03, 3, r) * u], 1); t = tube(P, r.uniform(0.005, 0.011) * (1 - 0.6 * u), 4 if l == 0 else 3, BARK, cap=(False, False), W=0.5 * u, circ=0.25); t.crease = 180; o.append(t)
    return o


arch = np.array([[-1.62, 0, 0], [-0.9, 0.56, 0.05], [0, 0.82, 0], [0.9, 0.56, 0.05], [1.62, 0, 0]])
small('banyan_root_b', cs, 0.016, (9000, 2200, 500), threads, [tube(arch, [0.30, 0.29, 0.28, 0.29, 0.30], 6, 'COL')])
log('pieces ready')

leafdir = WORK + '/leaf'
K.image('leaf_col', leafdir + '/leaf_col.webp', 'image/webp'); K.image('leaf_nrm', leafdir + '/leaf_nrm.webp', 'image/webp')
K.matdef('leaf_banyan', dict(pbrMetallicRoughness=dict(baseColorFactor=[1, 1, 1, 1], metallicFactor=0, roughnessFactor=0.62, baseColorTexture='leaf_col'), normalTexture='leaf_nrm', alphaMode='MASK', alphaCutoff=0.42, doubleSided=True, extras=dict(vj=dict(kit=True, foliage=True, translucency=[0.75, 0.95, 0.30], translucencyAmount=0.65, dust=0.5, sway=dict(amp=0.05, freq=1.1, flutter=0.03, stiff=1.0, height=18)))))
K.matdef(BARK, dict(pbrMetallicRoughness=dict(baseColorFactor=[0.30, 0.25, 0.2, 1], metallicFactor=0, roughnessFactor=0.92)))
K.matdef('M_sandstone_buff', dict(pbrMetallicRoughness=dict(baseColorFactor=[0.36, 0.32, 0.27, 1], metallicFactor=0, roughnessFactor=0.9)))
ONLY = os.environ.get('ONLY')
if ONLY:
    K.pieces = [q for q in K.pieces if q.name in ONLY.split(',')]
K.write(OUT, log)
log('done')
