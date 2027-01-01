"""Stepwell tier modules: tier_flight, tier_plain, tier_plain_half, tier_corner (+ _wet variants for the two lowest tiers)."""
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lib import *

N, RISE, XL, XF = 20, .2, .6, 4.78; TREAD = (XF - XL) / (N - 1); ZW = 1.25; ZS = 1.185  # ZS: plane of the triangular front wall, slabs overhang it
def half_at(y): return XF - (y - RISE) / RISE * TREAD  # half width of the pyramid of steps at height y (line through nosings)

def flight(g, side, lod, rng):
    """one flight descending toward side*x"""
    nz = (7, 2, 1)[lod]
    for k in range(1, N + 1):
        xo = XF - (k - 1) * TREAD if k < N else XL; y1 = k * RISE; y0 = y1 - RISE; last = k == N; back = xo - TREAD - .03 if not last else 0.
        jx = rng.normal(0, .006) if lod == 0 and not last else 0; jy = rng.normal(0, .004) if lod == 0 and not last else 0; xo += jx; y1 += jy
        zs = np.linspace(0, ZW - (.016 if lod == 0 else 0), nz + 1)
        if lod == 0: zs[1:-1] += rng.uniform(-.05, .05, nz - 1)
        carved = lod < 2 and k in (4, 9, 14, 19)
        if lod == 0:
            c = rng.uniform(.45, .8); wd = rng.uniform(.26, .4); dep = rng.uniform(.012, .026) * (0 if last else 1); dish = dep * np.exp(-((zs - c) / wd) ** 2)
            chip = np.where(rng.random(nz + 1) < .12, rng.uniform(.02, .045, nz + 1), 0) * (0 if carved else 1); chip[0] = 0
            if rng.random() < .22: chip[-1] = rng.uniform(.03, .06)
            pr = [(xo - .03, y0 - .035, 0, 0, 0), (xo - .024, y1 - .05, 0, 0, 0), (xo, y1 - .028, 1, .3, .6), (xo - .02, y1, .7, 1, .9), (back, y1 + .004, 0, .35, 0)]
            P = np.zeros((nz + 1, 5, 3)); W = np.zeros((nz + 1, 5)); C = np.zeros((nz + 1, 5))
            for j, (x, y, cx, cy, w) in enumerate(pr):
                P[:, j, 0] = x - chip * cx; P[:, j, 1] = y - dish * (1 if j >= 3 else .4 if j == 2 else 0) * (1.25 if j == 3 else 1) * (0 if j == 4 and last else 1) - chip * .55 * cy * (j >= 2); P[:, j, 2] = zs; W[:, j] = np.clip(w + (chip > 0) * (.5 if j >= 2 else 0), 0, 1)
                C[:, j] = (.75, .25, 0, 0, .55)[j] * (1 if j < 4 else (1.1 - .8 * np.exp(-((zs - c) / wd) ** 2)))
            mats = [TRIM if carved else RED, RED, RED, RED]; U = None
            if carved:
                b = (1, 3, 0, 1)[(k // 5) % 4]; uz = zs / 4 + .13 * k; U = np.full((nz + 1, 5, 2), np.nan); U[:, 0] = np.stack([uz, np.full(nz + 1, tband(b, 1.12))], 1); U[:, 1] = np.stack([uz, np.full(nz + 1, tband(b, .02))], 1)
                gridm(g, P[:, :2], TRIM, (1, 0, 0), U[:, :2], W[:, :2], C[:, :2]); gridm(g, P[:, 1:], RED, (1, .6, 0), None, W[:, 1:], C[:, 1:])
            else: gridm(g, P, RED, (1, .6, 0), None, W, C)
            # front end: small chamfer then the end face of the slab
            e = P[-1].copy(); f = e.copy(); f[:, 2] = ZW; f[1:, 0] -= np.array([.004, .014, .012, 0]); f[1:, 1] -= np.array([0, 0, .014, .014]); f[0, 1] = y0 + .012; e2 = e.copy(); e2[0, 1] = y0 + .012
            gridm(g, np.stack([e2, f]), RED, (0, .3, 1), None, np.array([[0, .4, 1, 1, .7]] * 2), None)
            bx = back + .0 if not last else 0.; low = np.array([bx, y0 + .012, ZW]); poly(g, [low, f[0], f[1], f[2], f[3], f[4]], RED, (0, 0, 1), cav=np.zeros((4, 4)) + .1)
            poly(g, [(f[0][0], y0 + .012, ZW), (back, y0 + .012, ZW), (back, y0 + .012, ZS - .02), (f[0][0], y0 + .012, ZS - .02)], RED, (0, -1, 0), cav=.8)
        else:
            m = TRIM if carved and lod == 1 else RED
            if lod == 1:
                P = np.array([[(xo - .025, y0 - .01, z), (xo - .012, y1 - .03, z), (xo - .012 if 0 else xo - .02, y1, z), (back, y1, z)] for z in zs]); W = [0., .9, .15]; C = [.35, 0, .2]
                uv = None
                if carved: b = (1, 3, 0, 1)[(k // 5) % 4]; uz = zs / 4 + .13 * k; uv = np.stack([np.stack([uz, np.full(len(zs), tband(b, 1.12))], 1), np.stack([uz, np.full(len(zs), tband(b, .02))], 1)], 1)
                grid(g, P[:, :2], m, (1, 0, 0), uv, cav=.35); grid(g, P[:, 1:], RED, (1, .6, 0), wear=W[1:], cav=C[1:])
                poly(g, [(back, y0, ZW), (xo - .025, y0, ZW), (xo - .012, y1 - .03, ZW), (xo - .02, y1, ZW), (back, y1, ZW)], RED, (0, 0, 1), cav=.1, wear=.15)
            else:
                P = np.array([[(xo - .02, y0, z), (xo - .02, y1, z), (back, y1, z)] for z in zs]); grid(g, P, RED, (1, .6, 0), cav=[.35, .2], wear=[.1, .3]); poly(g, [(xo - .02, y0, ZW), (xo - .02, y1, ZW), (back, y1, ZW)], RED, (0, 0, 1), cav=.1, wear=.15)
    if side < 0: pass

def gridm(g, P, mat, hint, uv, wear, cav):
    a = Geo(); n = P.shape; grid(a, P, mat, hint, uv, 0., 0.); v, f, u, m, w, c = a.arrays()
    W = np.zeros(n[:2]) if wear is None else np.asarray(wear, float); C = np.zeros(n[:2]) if cav is None else np.asarray(cav, float); W, C = W.reshape(-1), C.reshape(-1)
    g.add(v, f, mat, u if uv is not None else None, W[f], C[f])

def coping(g, x0, x1, lod, nx, mitre0=0., mitre1=0., deep=True, rng=None):
    """lotus band, nosing and 1.25 m ledge at the top of a wall standing at z=0, facing +z"""
    if lod == 0:
        pr = [(.0, 3.44), (.03, 3.47), (.03, 3.50), (.035, 3.58), (.075, 3.70), (.082, 3.79), (.125, 3.81), (.138, 3.86), (.134, 3.95), (.10, 4.)]
        rows = [None, None, (trow(0, 1), trow(0, .72)), (trow(0, .72), trow(0, .25)), (trow(0, .25), trow(0, .0)), None, None, None, None]; mats = [RED, RED, TRIM, TRIM, TRIM, RED, RED, RED, RED]; wear = [.4, .1, 0, 0, 0, .1, .6, .9, .95]; cav = [.3, .6, .25, .1, .35, .5, 0, 0, 0]
    elif lod == 1:
        pr = [(.0, 3.46), (.03, 3.50), (.08, 3.79), (.13, 3.82), (.13, 3.96), (.10, 4.)]; rows = [None, (trow(0, 1), trow(0, 0)), None, None, None]; mats = [RED, TRIM, RED, RED, RED]; wear = [0, 0, 0, .3, .9]; cav = [.3, .2, .4, 0, 0]
    else: pr = [(.0, 3.5), (.1, 3.79), (.1, 4.)]; rows = [(trow(0, 1), trow(0, 0)), None]; mats = [TRIM, RED]; wear = [0, .4]; cav = [.25, 0]
    sweep(g, pr, x0, x1, nx if lod < 2 else 1, mats, rows, wear, cav, scale=.6, mitre0=mitre0, mitre1=mitre1)

def ledge_top(g, x0, x1, z0, z1, lod, nx, nz, seed=3):
    """walkable top, very slightly uneven, exact on its border"""
    xs, zs = np.linspace(x0, x1, nx + 1), np.linspace(z0, z1, nz + 1); X, Z = np.meshgrid(xs, zs, indexing='ij'); m = np.ones_like(X)
    m[0], m[-1], m[:, 0] = 0, 0, 0; Y = 4 + m * (.012 * fbm(np.stack([X * 1.3, X * 0, Z * 1.7], -1), seed, 2) - .006) if lod == 0 else X * 0 + 4.
    C = .15 + .5 * (1 - sstep(z0, z0 + .4, Z)) if lod < 2 else X * 0 + .2; gridm(g, np.stack([X, Y, Z], -1), RED, (0, 1, 0), None, np.where(Z > z1 - .01, .7, .05), C)

WET = dict(lines=(.42, 1.28, 2.6, 3.3))
def dirt_fn(wet, seed=0, below=True):
    def f(P, N, ao):
        y = P[:, 1]; wall = np.abs(N[:, 1]) < .6; n = fbm(P * np.array([1.1, .35, 1.1]) + seed, 11, 3); s = fbm(P * np.array([4.5, .18, 4.5]), 23, 3); r = .10 + .22 * np.clip(n, 0, 1)
        r = r + wall * sstep(.9, 0, y) * .4 + wall * np.clip(s, 0, 1) * sstep(1.5, 3.5, y) * .55       # splash zone at the foot and run-off streaks below the ledge
        if wet:
            r = r + .28 + .22 * sstep(3.4, .2, y)
            for i, l in enumerate((.42, 1.28, 2.6)): d = y + .05 * n - l; r = r + wall * (.30 * np.exp(-(d / .07) ** 2) + .16 * (d < 0))
        return r
    return f

def wall_grid(g, xs_fn, ys, z, mat, wear=0., nx=2, uvx=None):
    P = np.array([[(x, y, z) for x in np.linspace(*xs_fn(y), nx + 1)] for y in ys]); gridm(g, P.transpose(1, 0, 2), mat, (0, 0, 1), None, None, None)

def niche(g, cx, cy, w, h, z, depth, lod, frame=.12, n=5, mat=RED, trim=True, lamp=True, back=TRIM, spring=.62):
    """cusped shrine niche: frame sits on plane z, recess goes back by depth"""
    hw = w / 2
    if lod == 2:
        poly(g, [(cx - hw, cy, z + .004), (cx + hw, cy, z + .004), (cx + hw, cy + h, z + .004), (cx - hw, cy + h, z + .004)], mat, (0, 0, 1), cav=1., wear=-1.); return
    A = cusp_arch(w, h, h * spring, n if lod == 0 else 1, .11 if lod == 0 else 0, 3 if lod == 0 else 6, .06); F = Geo(); x0, x1, y1 = cx - hw - frame, cx + hw + frame, cy + h + frame; zf = z + .055
    arch_wall(F, x0, x1, cy, y1, zf, z - depth, A, cx, cy, mat, back=False, wear_edge=lod == 0); g.merge(F)
    U = [(cx * 0 + a, b) for a, b in ((.02, 1 - 7.9 / 8), (.23, 1 - 7.9 / 8), (.23, 1 - 6.15 / 8), (.02, 1 - 6.15 / 8))]
    poly(g, [(cx - hw, cy, z - depth), (cx + hw, cy, z - depth), (cx + hw, cy + h, z - depth), (cx - hw, cy + h, z - depth)], TRIM if back == TRIM else back, (0, 0, 1), U if back == TRIM else None, cav=.5, wear=-1. if lod and depth < .1 else 0.)
    poly(g, [(cx - hw, cy, zf), (cx + hw, cy, zf), (cx + hw, cy, z - depth), (cx - hw, cy, z - depth)], mat, (0, 1, 0), cav=.4)
    # returns of the frame and sill
    for x, s in ((x0, -1), (x1, 1)): poly(g, [(x, cy, zf), (x, y1, zf), (x, y1, z - .02), (x, cy, z - .02)], mat, (s, 0, 0))
    if lod == 0:
        cbox(g, (cx, cy - .05, z + .05), (w + 2 * frame + .1, .10, .19), .018, mat, 'xXyYZ'); cbox(g, (cx, y1 + .035, z + .06), (w + 2 * frame + .12, .07, .2), .016, mat, 'xXyYZ')
    else: cbox(g, (cx, cy - .05, z + .05), (w + 2 * frame + .1, .10, .19), 0, mat, 'xXyYZ'); cbox(g, (cx, y1 + .035, z + .06), (w + 2 * frame + .12, .07, .2), 0, mat, 'xXyYZ')
    if lamp: g.empty('lamp', (cx, cy + .01, z - depth * .45))

def flight_module(lod):
    g = Geo(); rng = np.random.default_rng(7); f = Geo(); flight(f, 1, lod, rng); f2 = Geo(); flight(f2, 1, lod, np.random.default_rng(21) if lod == 0 else rng); g.merge(f); g.merge(f2, mirror=True)
    # landing
    if lod == 0:
        xs, zs = np.linspace(-XL + .02, XL - .02, 4), np.linspace(0, ZW - .016, 4)
        gridm(g, np.array([[(x, 4 - .012 * math.exp(-((z - .6) / .4) ** 2) * (1 if 0 < i < 3 else 0), z) for z in zs] for i, x in enumerate(xs)]), RED, (0, 1, 0), None, None, np.full((4, 4), .12))
    # triangular front wall, open where the shrine niche sits
    ny0, ny1, nw = .55, 2.33, .62 + .12
    def seg(ys, a, b, nx=1): wall_grid(g, lambda y: (a(y), b(y)), ys, ZS, BLOCKS, nx=nx)
    hw = lambda y: max(half_at(y) + .0, XL - .02)
    if lod == 0:
        for s in (-1, 1):
            for ys, a in (([0, .4, ny0 - .1], lambda y: 0.), ([ny0 - .1, 1.05, 1.7, ny1 + .02], lambda y: nw), ([ny1 + .02, 2.75], lambda y: 0.), ([2.75, 3.3, 3.97], lambda y: 0.)):
                wall_grid(g, (lambda y: (a(y), hw(y))) if s > 0 else (lambda y: (-hw(y), -a(y))), ys, ZS, BLOCKS, nx=2 if ys[0] < 2 else 1)
        niche(g, 0, ny0, 1.24, 1.66, ZS, .55, 0)
        for s in (-1, 1):  # carved panels beside the shrine and a few proud blocks
            cx = s * 1.52; poly(g, [(cx + a * .42, 1.16 + b * .42, ZS + .032) for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))], TRIM, (0, 0, 1), [(.004 + (.996 / 4 - .004) * (a > 0), 1 - 7.98 / 8 + .245 * (b > 0)) for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))], cav=.12)
            for a, b, w, h in ((0, .455, .98, .07), (0, -.455, .98, .07), (.455, 0, .07, .84), (-.455, 0, .07, .84)): cbox(g, (cx + a, 1.16 + b, ZS + .03), (w, h, .07), .014, RED, 'xXyYZ')
            for x, y, w, h in ((2.9, .2, .8, .4), (2.1, 1.8, .4, .4), (3.7, .2, .8, .4), (1.2, 2.2, .8, .4), (1.0, 3.0, .4, .4)): cbox(g, (s * x + (.13 if s < 0 else 0), y, ZS), (w - .02, h - .02, rng.uniform(.02, .05)), .010, BLOCKS, 'xXyYZ', wear=.8)
        sweep(g, [(ZS + .055, 0), (ZS + .05, .24), (ZS + .02, .29), (ZS, .30)], -hw(.3) + .12, hw(.3) - .12, 6, RED, None, [.15, .8, .3], [.6, .2, .1], cap0=RED, cap1=RED)
        for i, (yb, row) in enumerate(((2.62, 1), )):  # a carved band crosses the pyramid
            h2 = hw(yb + .14) - .05; sweep(g, [(ZS, yb - .015), (ZS + .03, yb), (ZS + .03, yb + .14), (ZS, yb + .155)], -h2, h2, 2, [RED, TRIM, RED], [None, (tband(row, 1), tband(row, 0)), None], [.8, 0, .8], [.2, .1, .1], scale=1.12, cap0=RED, cap1=RED)
    elif lod == 1:  # same opening, so the shrine stays a dark hole at a distance
        for s in (-1, 1):
            for ys, a in (([0, ny0], lambda y: 0.), ([ny0, ny1], lambda y: nw), ([ny1, 3.97], lambda y: 0.)): wall_grid(g, (lambda y: (a(y), hw(y))) if s > 0 else (lambda y: (-hw(y), -a(y))), ys, ZS, BLOCKS, nx=1)
        niche(g, 0, ny0, 1.24, 1.66, ZS, .5, 1)
    else:
        P = np.array([[(-hw(y), y, ZS + .05), (hw(y), y, ZS + .05)] for y in (0, 1., 2.4, 3.97)]); gridm(g, P, BLOCKS, (0, 0, 1), None, None, None); niche(g, 0, ny0, 1.24, 1.66, ZS + .054, 0., 2)
    # dark plate inside the stair body: whatever slips between a tread and the sloping wall ends on stone, never on sky
    for ya, yb in zip([0., 1., 2., 3.], [1., 2., 3., 3.97]):
        ha, hb = (max(half_at(y + .2) - .12, XL) + .12 for y in (ya, yb)); poly(g, [(-ha, ya, -.02), (ha, ya, -.02), (hb, yb, -.02), (-hb, yb, -.02)], BLOCKS, (0, 0, 1), cav=1., wear=-1.)
    # recessed wall either side, only where it can be seen
    for s in (-1, 1):
        ys = ([0, .35, 1.2, 2.0, 2.75, 3.45], [0, 1.2, 3.47], [0, 3.5])[lod]
        inner = lambda y: max(half_at(y + .2) - .12, XL)
        if lod < 2:  # little lamp hole in the recess
            hx, hy, hs, hh = 3.72, 2.12, .19, .5
            wall_grid(g, (lambda y: (inner(y), 5.)) if s > 0 else (lambda y: (-5., -inner(y))), [y for y in ys if y <= 2.0] , 0, BLOCKS, nx=2 if lod == 0 else 1)
            yy = [2.0, 2.75, 3.45] if lod == 0 else [1.2, 3.47]
            if lod == 0:
                for (a, b, q0, q1) in ((None, hx - hs, 2.0, 2.75), (hx + hs, 5., 2.0, 2.75)):
                    f_ = (lambda y: (inner(y) if a is None else a, b)); wall_grid(g, f_ if s > 0 else (lambda y: tuple(-v for v in f_(y)[::-1])), [q0, q1], 0, BLOCKS, nx=1)
                for q0, q1 in ((2.0, hy), (hy + hh, 2.75)): wall_grid(g, lambda y: ((hx - hs) * s, (hx + hs) * s) if s > 0 else (-(hx + hs), -(hx - hs)), [q0, q1], 0, BLOCKS, nx=1)
                x0, x1 = sorted((s * (hx - hs), s * (hx + hs))); d = -.3
                poly(g, [(x0, hy, d), (x1, hy, d), (x1, hy + hh, d), (x0, hy + hh, d)], RED, (0, 0, 1), cav=.7); poly(g, [(x0, hy, d), (x1, hy, d), (x1, hy, 0), (x0, hy, 0)], RED, (0, 1, 0), cav=.3); poly(g, [(x0, hy + hh, d), (x1, hy + hh, d), (x1, hy + hh, 0), (x0, hy + hh, 0)], RED, (0, -1, 0), cav=.9)
                poly(g, [(x0, hy, d), (x0, hy, 0), (x0, hy + hh, 0), (x0, hy + hh, d)], RED, (1, 0, 0), cav=.4); poly(g, [(x1, hy, d), (x1, hy, 0), (x1, hy + hh, 0), (x1, hy + hh, d)], RED, (-1, 0, 0), cav=.4); cbox(g, (s * hx, hy - .03, .03), (.52, .06, .1), .012, RED, 'xXyYZ'); g.empty('lamp', (s * hx, hy + .01, -.12))
                wall_grid(g, (lambda y: (inner(y), 5.)) if s > 0 else (lambda y: (-5., -inner(y))), [2.75, 3.45], 0, BLOCKS, nx=2)
            else: wall_grid(g, (lambda y: (inner(y), 5.)) if s > 0 else (lambda y: (-5., -inner(y))), yy, 0, BLOCKS, nx=1); poly(g, [(s * hx - hs, hy, .004), (s * hx + hs, hy, .004), (s * hx + hs, hy + hh, .004), (s * hx - hs, hy + hh, .004)], RED, (0, 0, 1), cav=.95)
        else: wall_grid(g, (lambda y: (inner(y), 5.)) if s > 0 else (lambda y: (-5., -inner(y))), ys, 0, BLOCKS, nx=1)
        a, b = sorted((s * 5., s * (XL - .05))); coping(g, a, b, lod, 4)
        a, b = sorted((s * 5., s * (XF - .06))); poly(g, [(a, 0, 0), (b, 0, 0), (b, 0, ZW), (a, 0, ZW)], RED, (0, 1, 0), cav=.55)
    poly(g, [(-5, 0, 1.13), (5, 0, 1.13), (5, 0, ZW), (-5, 0, ZW)], RED, (0, 1, 0), cav=.6)
    ledge_top(g, -5, 5, -1.25, .10 if lod < 2 else .1, lod, 8 if lod == 0 else 2 if lod == 1 else 1, 2 if lod == 0 else 1)
    return g

def plain_module(lod, W=5.):
    g = Geo(); hw = W / 2; big = W > 4; nw, nh, ny = (2.3, 2.35, .55) if big else (1.0, 1.7, .75); fr = .16 if big else .12; o = nw / 2 + fr
    ys = ([0, .35, ny - .1], [ny - .1, 1.2, 2.0, ny + nh + fr + .07], [ny + nh + fr + .07, 3.46]) if lod == 0 else ([0, ny - .1], [ny - .1, ny + nh + fr + .07], [ny + nh + fr + .07, 3.47])
    if lod < 2:
        wall_grid(g, lambda y: (-hw, hw), ys[0], 0, BLOCKS, nx=4 if lod == 0 else 1); wall_grid(g, lambda y: (-hw, hw), ys[2], 0, BLOCKS, nx=4 if lod == 0 else 1)
        for s in (-1, 1): a, b = sorted((s * o, s * hw)); wall_grid(g, lambda y: (a, b), ys[1], 0, BLOCKS, nx=1)
        niche(g, 0, ny, nw, nh, 0, .75 if big else .5, lod, frame=fr, n=7 if big else 5, back=BLOCKS if big else TRIM)
        if big:  # kneeling shelf and carved medallion on the back wall, trim tile 0 of row 6-7
            z = -.75 + .03; poly(g, [(-.62, ny + .5, z), (.62, ny + .5, z), (.62, ny + 1.74, z), (-.62, ny + 1.74, z)], TRIM, (0, 0, 1), [(.002, 1 - 7.98 / 8), (.248, 1 - 7.98 / 8), (.248, 1 - 6.02 / 8), (.002, 1 - 6.02 / 8)], cav=.25)
            cbox(g, (0, ny + .1, -.53), (nw - .1, .2, .44), .02 if lod == 0 else 0, RED, 'YZ'); g.empties = [('lamp', (0, ny + .21, -.5)), ('lamp', (-.78, ny + .21, -.42)), ('lamp', (.78, ny + .21, -.42))]
            if lod == 0:  # elephants walk under the sill
                sweep(g, [(0, .02), (.05, .03), (.05, .07), (.03, .08), (.03, .44), (.05, .45), (.05, .47), (0, .48)], -hw, hw, 4, [RED, RED, RED, TRIM, RED, RED, RED], [None, None, None, (trow(1, .98), trow(1, .02)), None, None, None], [.2, .8, .4, 0, .4, .8, .4], [.5, .3, .5, .15, .3, .1, .1], scale=.74)
            else: poly(g, [(-hw, .08, .03), (hw, .08, .03), (hw, .44, .03), (-hw, .44, .03)], TRIM, (0, 0, 1), [(-hw / 2.96, trow(1, .98)), (hw / 2.96, trow(1, .98)), (hw / 2.96, trow(1, .02)), (-hw / 2.96, trow(1, .02))], cav=.2)
        # engaged pilasters either side
        for s in ((-1, 1) if big else ()):
            x = s * (o + .36); cbox(g, (x, .16, .07), (.46, .32, .16), .02 if lod == 0 else 0, RED, 'xXYZ'); cbox(g, (x, 3.2, .07), (.46, .26, .17), .02 if lod == 0 else 0, RED, 'xXyYZ')
            U = lambda a, b, c, d: [(a, c), (b, c), (b, d), (a, d)]; x0, x1 = x - .16, x + .16; zf = .10
            for k in range(3): y0, y1 = .32 + k * .92, .32 + (k + 1) * .92; poly(g, [(x0, y0, zf), (x1, y0, zf), (x1, y1, zf), (x0, y1, zf)], TRIM, (0, 0, 1), U(.79, .96, 1 - 7.97 / 8, 1 - 6.03 / 8), cav=.1)
            for x_, sg in ((x0, -1), (x1, 1)): poly(g, [(x_, .32, 0), (x_, .32, zf), (x_, 3.08, zf), (x_, 3.08, 0)], RED, (sg, 0, 0), wear=.2)
    else: wall_grid(g, lambda y: (-hw, hw), [0, 3.5], 0, BLOCKS, nx=1); niche(g, 0, ny, nw, nh, 0, 0, 2)
    coping(g, -hw, hw, lod, 3 if big else 2); ledge_top(g, -hw, hw, -1.25, .10, lod, 4 if big else 2, 2) if lod == 0 else ledge_top(g, -hw, hw, -1.25, .10, lod, 1, 1)
    P = np.array([[(x, 0, z) for z in np.linspace(0, ZW, 2)] for x in np.linspace(-hw, hw, 3 if lod == 0 else 2)]); gridm(g, P, RED, (0, 1, 0), None, None, np.array([[.8, .25]] * len(P)))
    return g

def corner_module(lod):
    """L ledge along the back (-z) and left (-x); opens toward +x +z"""
    g = Geo(); h = Geo(); ys = ([0, .35, 1.2, 2.0, 2.75, 3.46], [0, 1.2, 3.47], [0, 3.5])[lod]
    wall_grid(h, lambda y: (0, 1.25), ys, 0, BLOCKS, nx=2 if lod == 0 else 1); coping(h, 0, 1.25, lod, 2, mitre0=1.)
    g.merge(h); m = Geo(); m.merge(h, mirror=True); g.merge(m, ry=math.pi / 2)   # mirrored about x then turned: wall facing +x at x=0
    ledge_top(g, -1.25, 1.25, -1.25, .10, lod, 3 if lod == 0 else 1, 2 if lod == 0 else 1); xs = np.linspace(-1.25, .10, 3 if lod == 0 else 2); zs = np.linspace(.10, 1.25, 3 if lod == 0 else 2)
    gridm(g, np.array([[(x, 4., z) for z in zs] for x in xs]), RED, (0, 1, 0), None, None, np.full((len(xs), len(zs)), .3)); poly(g, [(0, 0, 0), (1.25, 0, 0), (1.25, 0, 1.25), (0, 0, 1.25)], RED, (0, 1, 0), cav=[[.95, .5, .2, .5]])
    if lod < 2:  # engaged colonnette in the angle
        n = 8 if lod == 0 else 6; c = (.10, 0, .10)
        lathe(g, [(.24, 0), (.24, .22), (.17, .30), (.17, .36)] if lod == 0 else [(.24, 0), (.24, .24), (.15, .34)], n, RED, c, math.pi / 8, wear=.3, cav=.2)
        lathe(g, [(.145, .34), (.14, 1.6), (.165, 1.64), (.165, 1.76), (.14, 1.8), (.135, 3.0)] if lod == 0 else [(.145, .34), (.135, 3.0)], n, RED, c, math.pi / 8, cav=.05)
        lathe(g, [(.135, 3.0), (.2, 3.08), (.2, 3.14), (.15, 3.2), (.28, 3.46)] if lod == 0 else [(.135, 3.0), (.26, 3.46)], n, RED, c, math.pi / 8, wear=.4)
    return g

# ---------- colliders ----------
def wedge(g, side, y0=.0, drop=.05):
    """smooth ramp over a flight"""
    a = [(side * (5.0 - .055), 0, 0), (side * XL, 4 - drop, 0), (side * XL, 4 - drop, ZW), (side * (5.0 - .055), 0, ZW)]; poly(g, a, RED, (side, 1, 0))
def col_top(g, x0, x1, z0=-1.25, z1=.12): cbox(g, ((x0 + x1) / 2, 2, (z0 + z1) / 2), (x1 - x0, 4, z1 - z0), 0, RED, 'xXYZ')
def flight_col():
    g = Geo(); [wedge(g, s) for s in (-1, 1)]; col_top(g, -5, 5, -1.25, 0); poly(g, [(-XL, 4, 0), (XL, 4, 0), (XL, 4, ZW), (-XL, 4, ZW)], RED, (0, 1, 0)); x = 5 - .055
    poly(g, [(-x, 0, ZW), (x, 0, ZW), (XL, 3.95, ZW), (XL, 4, ZW), (-XL, 4, ZW), (-XL, 3.95, ZW)], RED, (0, 0, 1)); [poly(g, [(s * XL, 3.95, 0), (s * XL, 4, 0), (s * XL, 4, ZW), (s * XL, 3.95, ZW)], RED, (s, 0, 0)) for s in (-1, 1)]
    poly(g, [(-5, 0, 0), (5, 0, 0), (5, 0, ZW), (-5, 0, ZW)], RED, (0, 1, 0)); return g
def plain_col(W):
    g = Geo(); h = W / 2; col_top(g, -h, h, -1.25, 0); poly(g, [(-h, 0, 0), (h, 0, 0), (h, 0, ZW), (-h, 0, ZW)], RED, (0, 1, 0))
    if W > 4:
        for s in (-1, 1): cbox(g, (s * 1.67, 1.75, .08), (.34, 3.4, .16), 0, RED, 'xXYZ')
    return g
def corner_col():
    g = Geo(); cbox(g, (0, 2, -.625), (2.5, 4, 1.25), 0, RED, 'YZ'); cbox(g, (-.625, 2, .625), (1.25, 4, 1.25), 0, RED, 'XY'); poly(g, [(0, 0, 0), (1.25, 0, 0), (1.25, 0, 1.25), (0, 0, 1.25)], RED, (0, 1, 0)); return g

def flange(g, hw, ends=(-1, 1)):
    """hidden lips behind every joint, so that neighbours with different edge vertices never show a pin-hole of sky"""
    e = .05
    for s in ends:
        a, b = sorted((s * (hw - .01), s * (hw + e))); poly(g, [(a, -.02, -.02), (b, -.02, -.02), (b, 3.97, -.02), (a, 3.97, -.02)], BLOCKS, (0, 0, 1), cav=1.); poly(g, [(a, 3.97, -1.25), (b, 3.97, -1.25), (b, 3.97, .08), (a, 3.97, .08)], RED, (0, 1, 0), cav=1.); poly(g, [(a, -.03, 0), (b, -.03, 0), (b, -.03, ZW), (a, -.03, ZW)], RED, (0, 1, 0), cav=1.)
    poly(g, [(-hw, -.03, ZW - .02), (hw, -.03, ZW - .02), (hw, -.03, ZW + e), (-hw, -.03, ZW + e)], RED, (0, 1, 0), cav=1.); poly(g, [(-hw, 3.97, -1.25 - e), (hw, 3.97, -1.25 - e), (hw, 3.97, -1.2), (-hw, 3.97, -1.2)], RED, (0, 1, 0), cav=1.)

def build():
    sp = dict(tier_flight=(flight_module, flight_col, 5.), tier_plain=(plain_module, lambda: plain_col(5), 2.5), tier_plain_half=(lambda l: plain_module(l, 2.5), lambda: plain_col(2.5), 1.25), tier_corner=(corner_module, corner_col, 1.25))
    for name, (fn, cf, hw) in sp.items():
        base = []
        for l in range(3):
            g = fn(l)
            if name != 'tier_corner': flange(g, hw)
            else:
                poly(g, [(-.02, -.03, -.02), (1.3, -.03, -.02), (1.3, -.03, 1.3), (-.02, -.03, 1.3)], RED, (0, 1, 0), cav=1.); poly(g, [(-1.3, 3.97, -1.3), (1.3, 3.97, -1.3), (1.3, 3.97, .05), (-1.3, 3.97, .05)], RED, (0, 1, 0), cav=1.); poly(g, [(-1.3, 3.97, 0), (.05, 3.97, 0), (.05, 3.97, 1.3), (-1.3, 3.97, 1.3)], RED, (0, 1, 0), cav=1.)
            me = make_mesh(name, g, sharp=40); base.append((me, g))
        # occlusion context: neighbours left and right and a floor strip in front
        for wet in (0, 1):
            lods = []
            for l, (me, g) in enumerate(base):
                m = me.copy(); ctx = [(base[1][0], bmat((s * 2 * hw, 0, 0))) for s in (-1, 1)] if name != 'tier_corner' else []
                ao = bake_ao(m, 2.2, 64 if l == 0 else 32, ctx, ground=-.002 if name != 'tier_corner' else -.002); write_colour(m, ao, dirt_fn(wet)); lods.append(m)
            piece(name + ('_wet' if wet else ''), lods, cf(), base[0][1].empties)

if __name__ == '__main__':
    reset(); build(); save(SCRATCH + '/part_tiers.blend')
