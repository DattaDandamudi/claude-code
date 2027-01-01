"""Rim, pool, lamp pillar, chhatri and the pool floor of the stepwell."""
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from parts import *
from tiers import gridm, dirt_fn, niche

def finish(name, fn, col, dist=2., dirt=None, ground=-.002, ctx=lambda l: [], sharp=40, wear=None, samples=64):
    lods = []; em = []
    for l in range(3):
        g = Geo(); fn(g, l); em = em or g.empties; me = make_mesh(name, g, sharp=sharp); write_colour(me, bake_ao(me, dist, samples if l == 0 else 32, ctx(me), ground), dirt or dirt_fn(0), wear); lods.append(me)
    piece(name, lods, col, em); return lods

def rim_edge(g, lod, corner=False):
    """2.5 m paved kerb that hides the terrain cut: back at z=-1.25, inner nosing at z=+1.25, top at y=0.03"""
    rng = np.random.default_rng(5 + corner); h = 1.25; W = 2.5 if corner else 5.; x0 = -W / 2; n = 1 if corner else (6 if lod == 0 else 2 if lod == 1 else 1)
    # three courses of slabs with open joints, crown fades to grade at the back
    for (za, zb) in (((-1.25, -.55), (-.55, .2), (.2, 1.25)) if lod == 0 else ((-1.25, 1.25),)):
        k = n - (1 if za == -.55 and n > 2 else 0); xs = np.linspace(x0, -x0, k + 1); xs[1:-1] += rng.uniform(-.12, .12, k - 1) if lod == 0 and k > 1 else 0
        for i in range(k):
            a, b = xs[i], xs[i + 1]; dy = rng.uniform(.002, .014) if lod == 0 else 0; m = 3 if lod == 0 else 1; j = .008 if lod == 0 else 0; X = np.linspace(a + j, b - j, m + 1); Z = np.linspace(za + j, zb - (j if zb < 1 else .03), m + 1); XX, ZZ = np.meshgrid(X, Z, indexing='ij')
            Y = .03 + dy + (0.008 * fbm(np.stack([XX * 2, ZZ * 0, ZZ * 2], -1), 9, 2) if lod == 0 else 0) + XX * 0; W_ = np.zeros_like(XX); 
            if lod == 0: Y[0], Y[-1], Y[:, 0] = Y[0] - .012, Y[-1] - .012, Y[:, 0] - .012; W_[0], W_[-1], W_[:, 0], W_[:, -1] = .7, .7, .7, .7
            if za < -1.2: Y[:, 0] = -.06 if lod else -.03
            gridm(g, np.stack([XX, Y, ZZ], -1), RED, (0, 1, 0), None, W_, np.full_like(XX, .2))
    if lod == 0: poly(g, [(x0, -.04, -1.25), (-x0, -.04, -1.25), (-x0, .012, -1.05), (x0, .012, -1.05)], RED, (0, 1, 0), cav=1.); poly(g, [(x0, .012, -1.05), (-x0, .012, -1.05), (-x0, .012, 1.2), (x0, .012, 1.2)], RED, (0, 1, 0), cav=1.)   # joint bed above grade: the terrain runs under it at y = 0
    if not corner: sweep(g, [(1.12, -.6), (1.12, -.14), (1.25, -.12), (1.25, -.03), (1.245, .015), (1.22, .03)] if lod == 0 else [(1.25, -.6), (1.25, 0), (1.22, .03)], x0, -x0, 4 if lod == 0 else 1, RED, None, [0, .1, .6, 1, 1] if lod == 0 else [.2, 1])

def rim_wall(g, lod):
    """5 x 1.1 x 0.6 low parapet, coped, with a carved band and three lattice panels, front +z"""
    ch = .02 if lod == 0 else 0; cbox(g, (0, .09, 0), (5, .18, .6), ch, RED, 'xXYzZ'); cbox(g, (0, .56, 0), (5, .80, .34), 0, BLOCKS, 'xXzZ')
    for s in (1, -1):
        q = Geo(); sweep(q, [(.17, .18), (.215, .20), (.215, .32), (.17, .34)] if lod < 2 else [(.2, .18), (.2, .32)], -2.5, 2.5, 1, [RED, TRIM, RED] if lod < 2 else TRIM, [None, (tband(3, 1), tband(3, 0)), None] if lod < 2 else [(tband(3, 1), tband(3, 0))], [.6, 0, .6] if lod < 2 else None)
        for x in (-1.62, 0, 1.62):
            u0 = (x + 2.5) * .2; poly(q, [(x - .66, .40, .185), (x + .66, .40, .185), (x + .66, .84, .185), (x - .66, .84, .185)], TRIM, (0, 0, 1), [(u0, trow(2, .97)), (u0 + .33, trow(2, .97)), (u0 + .33, trow(2, .03)), (u0, trow(2, .03))], cav=.1)
        for x in (-2.38, -.81, .81, 2.38): cbox(q, (x, .61, .20), (.24, .56, .12), ch * .7, RED, 'xXZ')
        g.merge(q, ry=0 if s > 0 else math.pi)
    P = [(.24, .88), (.285, .90), (.29, .96), (.27, 1.02), (.17, 1.07), (0, 1.10), (-.17, 1.07), (-.27, 1.02), (-.29, .96), (-.285, .90), (-.24, .88)] if lod == 0 else [(.24, .88), (.29, .93), (.25, 1.04), (0, 1.1), (-.25, 1.04), (-.29, .93), (-.24, .88)] if lod == 1 else [(.27, .88), (.27, 1.02), (0, 1.1), (-.27, 1.02), (-.27, .88)]
    k = 5 if lod == 0 else 1; rng = np.random.default_rng(3)
    for i in range(k): a, b = -2.5 + 5 * i / k, -2.5 + 5 * (i + 1) / k; j = .006 if lod == 0 else 0; q = Geo(); sweep(q, P, a + j, b - j, 1 if lod else 2, RED, None, [.7] + [.45] * (len(P) - 3) + [.7], None, cap0=RED, cap1=RED); g.merge(q, (0, rng.uniform(-.006, .006) if lod == 0 else 0, rng.uniform(-.008, .008) if lod == 0 else 0))

def lamp_pillar(g, lod):
    """1 x 3.4 x 1 oil-lamp pillar: stepped base, niche-panelled square shaft, octagon, ribbed cushion and a wide stone bowl lined with bronze"""
    ch = .022 if lod == 0 else 0; n = (24, 12, 8)[lod]
    if lod == 2:
        cbox(g, (0, .2, 0), (.95, .4, .95), 0, RED, 'xXzZY'); cbox(g, (0, 1.5, 0), (.42, 2.3, .42), 0, RED, 'xXzZ'); lathe(g, [(.2, 2.6), (.34, 2.8), (.2, 2.95), (.5, 3.3), (.47, 3.4)], 8, RED); lathe(g, [(.44, 3.36), (.0, 3.22)], 8, BRONZE)
        return
    cbox(g, (0, .11, 0), (1., .22, 1.), ch, RED, 'xXYzZ'); cbox(g, (0, .29, 0), (.84, .14, .84), ch, RED, 'xXYzZ')
    for i in range(4):
        q = Geo(); sweep(q, [(.40, .36), (.40, .40), (.35, .54), (.31, .58)], -0., 0., 1, RED) if 0 else None
        a = Geo(); sweep(a, [(.385, .36), (.385, .375), (.33, .56), (.30, .58)], 0, 0, 1, [RED, TRIM, RED], [None, (trow(0, .9), trow(0, .1)), None], [.6, 0, .5], None, scale=.4, mitre0=-1, mitre1=1); g.merge(a, ry=i * math.pi / 2)
        s = .235; c = .03 if lod == 0 else 0; q = Geo(); poly(q, [(-s + c, .58, s), (s - c, .58, s), (s - c, 1.42, s), (-s + c, 1.42, s)], TRIM, (0, 0, 1), TILE(3, .16)); poly(q, [(s - c, .58, s), (s, .58, s - c), (s, 1.42, s - c), (s - c, 1.42, s)], RED, (1, 0, 1), wear=.9) if c else None; g.merge(q, ry=i * math.pi / 2)
    cbox(g, (0, 1.46, 0), (.56, .08, .56), ch * .8, RED, 'xXyYzZ')
    lathe(g, [(.27, 1.50), (.27, 1.55), (.235, 1.60), (.225, 2.02), (.25, 2.04), (.25, 2.165), (.22, 2.185)], 8, [RED, RED, RED, RED, TRIM, RED], phase=math.pi / 8, uv=([0, .1, .2, 1.2, tband(1, 1), tband(1, 0), tband(1, -.1)], 1), wear=[.5, .4, .1, .8, 0, .8])
    lathe(g, [(.205, 2.18), (.195, 2.50), (.235, 2.52), (.235, 2.58), (.19, 2.60)], 16 if lod == 0 else 8, RED, wear=[.05, .8, .8, .8])
    rlathe(g, [(.19, 2.60), (.30, 2.63), (.355, 2.70), (.355, 2.76), (.30, 2.83), (.19, 2.86)], 64 if lod == 0 else 16, RED, (lambda th, j: 1 - .10 * (1 - np.abs(np.sin(th * 8)) ** .55)) if lod == 0 else (lambda th, j: 1 + 0 * th), wear=.45)  # ribbed amalaka cushion
    rlathe(g, [(.17, 2.86), (.16, 2.92), (.22, 2.95), (.34, 3.04), (.445, 3.17), (.49, 3.30), (.50, 3.37), (.485, 3.40), (.455, 3.40), (.44, 3.37)], 48 if lod == 0 else 12, RED, (lambda th, j: 1 - np.array([0, 0, .02, .05, .045, .02, 0, 0, 0, 0])[j] * (1 - np.abs(np.sin(th * 6)) ** .6)) if lod == 0 else (lambda th, j: 1 + 0 * th), wear=[.1, .3, .1, .1, .2, .6, 1, .8, .5])
    lathe(g, [(.44, 3.37), (.42, 3.30), (.30, 3.21), (.0, 3.18)], n, BRONZE, cav=[.3, .6, .8]); lathe(g, [(.36, 3.262), (0, 3.262)], n, BRONZE, cav=1.)
    lathe(g, [(.0, 3.18), (.05, 3.24), (.035, 3.30), (.03, 3.33), (.0, 3.34)], 8, BRONZE) if lod == 0 else None
    g.empty('lamp', (0, 3.34, 0))

def pool_edge(g, lod):
    """5 x 0.5 x 0.8 kerb: lotus face toward the water (+z), rounded lip, step at the back"""
    P = [(.33, 0), (.33, .06), (.345, .10), (.40, .27), (.40, .33), (.385, .36), (.395, .40), (.39, .46), (.35, .50), (-.02, .50), (-.06, .485), (-.07, .30), (-.10, .285), (-.36, .28), (-.395, .26), (-.40, 0)] if lod == 0 else [(.34, 0), (.40, .30), (.40, .46), (.35, .5), (-.05, .5), (-.07, .28), (-.38, .28), (-.40, 0)] if lod == 1 else [(.4, 0), (.4, .5), (-.06, .5), (-.06, .28), (-.4, .28), (-.4, 0)]
    if lod == 0: mats = [RED] * 2 + [TRIM] + [RED] * 12; rows = [None] * 2 + [(trow(0, .95), trow(0, .1))] + [None] * 12; wear = [.1, .3, 0, .3, .5, .2, .7, 1, .35, 1, .2, .5, .35, 1, .2]; cav = [.7, .5, .3, .2, .3, .2, .1, 0, .1, 0, .4, .6, .3, 0, .4]
    elif lod == 1: mats = [TRIM] + [RED] * 6; rows = [(trow(0, .95), trow(0, .1))] + [None] * 6; wear = [0, .2, 1, .3, .6, .4, .2]; cav = [.3] * 7
    else: mats, rows, wear, cav = RED, None, [.2] * 5, [.3] * 5
    k = 4 if lod == 0 else 1; rng = np.random.default_rng(8); xs = np.linspace(-2.5, 2.5, k + 1); xs[1:-1] += rng.uniform(-.2, .2, k - 1) if k > 1 else 0
    for i in range(k): q = Geo(); j = .006 if lod == 0 else 0; sweep(q, P, xs[i] + (j if i else 0), xs[i + 1] - (j if i < k - 1 else 0), 2 if lod == 0 else 1, mats, rows, wear, cav, scale=.5, cap0=RED, cap1=RED); g.merge(q, (0, rng.uniform(-.008, .002) if lod == 0 and i else 0, 0))

def chhatri(g, lod, W=1.36, H=5.):
    """4 x 5 x 4 domed kiosk: plinth, four clustered pillars, cusped arches, chhajja on brackets, ribbed dome"""
    ch = .02 if lod == 0 else 0; cbox(g, (0, .10, 0), (3.5, .2, 3.5), ch, RED, 'xXYzZ')
    for i in range(4):
        a = Geo(); sweep(a, [(1.68, .20), (1.68, .22), (1.60, .39), (1.60, .42)] if lod < 2 else [(1.66, .2), (1.6, .42)], 0, 0, 1, [RED, TRIM, RED] if lod < 2 else RED, [None, (trow(0, .95), trow(0, .1)), None] if lod < 2 else None, [.8, 0, .9] if lod < 2 else None, None, scale=.5, mitre0=-1, mitre1=1); g.merge(a, ry=i * math.pi / 2)
    P = np.linspace(-1.6, 1.6, 5 if lod == 0 else 2); XX, ZZ = np.meshgrid(P, P, indexing='ij'); gridm(g, np.stack([XX, XX * 0 + .42 + (-.012 * np.exp(-(XX ** 2 + ZZ ** 2)) if lod == 0 else 0), ZZ], -1), RED, (0, 1, 0), None, None, np.full_like(XX, .15))
    for sx in (-1, 1):
        for sz in (-1, 1): pillar(g, sx * W, sz * W, .42, 2.12, .40, lod, True, ('X' if sx < 0 else 'x') + ('Z' if sz < 0 else 'z'))
    for i in range(4):
        q = Geo(); w = 2 * W - .30
        if lod < 2: arch_wall(q, -W, W, 1.62, 2.86, .13, -.13, cusp_arch(w, 1.02, .32, 7 if lod == 0 else 1, .09 if lod == 0 else 0, 4 if lod == 0 else 8), 0, 1.62, RED, wear_edge=lod == 0)
        else: cbox(q, (0, 2.6, 0), (2 * W, .5, .24), 0, RED, 'zZy')
        if lod == 0: sweep(q, [(.13, 2.68), (.15, 2.69), (.15, 2.80), (.13, 2.81)], -W, W, 1, [RED, TRIM, RED], [None, (tband(1, 1), tband(1, 0)), None], [.5, 0, .5]); [cbox(q, (s * 1.0, 2.42, .13), (.34, .34, .06), .02, RED, 'xXyY') or poly(q, [(s * 1. - .15, 2.27, .155), (s * 1. + .15, 2.27, .155), (s * 1. + .15, 2.57, .155), (s * 1. - .15, 2.57, .155)], TRIM, (0, 0, 1), TILE(0)) for s in (-1, 1)]
        g.merge(q, tuple(np.array([math.sin(i * math.pi / 2), 0, math.cos(i * math.pi / 2)]) * W), i * math.pi / 2)
        if lod < 2:
            for x in (-1.36, -.68, .0, .68, 1.36) if lod == 0 else (-1.36, 1.36): q = Geo(); corbel(q, x, W + .12, 3.0, .42, .34, .11, lod); g.merge(q, ry=i * math.pi / 2)
    cbox(g, (0, 2.94, 0), (3.06, .16, 3.06), ch, RED, 'xXYyzZ'); eave_box(g, 1.52, 1.52, lod, .48, .20, .05, 3.03); cbox(g, (0, 3.12, 0), (3.0, .16, 3.0), ch, RED, 'xXYzZ')
    dome(g, 0, 3.20, 0, 1.30, 1.22, lod, 16, .60, .20)
    for sx in (-1, 1):
        for sz in (-1, 1): dome(g, sx * 1.30, 3.20, sz * 1.30, .17, .24, max(lod, 1), 8, .16, .04)
    g.empty('lamp', (0, .44, 0))

def box_col(boxes):
    g = Geo(); [cbox(g, c, s, 0, RED, 'xXyYzZ') for c, s in boxes]; return g
def chhatri_col(): return box_col([((0, .21, 0), (3.4, .42, 3.4)), ((0, 2.98, 0), (3.5, .5, 3.5)), ((0, 3.7, 0), (2.2, 1., 2.2))] + [((sx * 1.36, 1.6, sz * 1.36), (.4, 2.4, .4)) for sx in (-1, 1) for sz in (-1, 1)])

# ---------- pool floor ----------
PIN, FL = 7.1, 15.
def floor(g, lod):
    """30 x 30 m of worn flagstones around the pool with an inlaid lotus border, drains, and the pool basin (3 m deep, two steps). Top at y=0."""
    rng = np.random.default_rng(12); hole = PIN + .45
    if lod == 0:
        R = [hole, 8.6, 9.5, 10.6, 11.7, 12.7, 13.8, FL + .02]   # concentric courses, pinwheel corners, broken joints
        for a, b in zip(R[:-1], R[1:]):
            for s in range(4):
                L0, L1 = -a, b; n = max(3, round((L1 - L0) / rng.uniform(1.0, 1.7))); xs = np.linspace(L0, L1, n + 1); xs[1:-1] += rng.uniform(-.22, .22, n - 1); k = Geo()
                for i in range(n): slab_(k, rng, xs[i], xs[i + 1], a, b)
                g.merge(k, ry=s * math.pi / 2)
        poly(g, [(-FL, -.045, -FL), (FL, -.045, -FL), (FL, -.045, -hole), (-FL, -.045, -hole)], RED, (0, 1, 0), cav=1.); poly(g, [(-FL, -.045, hole), (FL, -.045, hole), (FL, -.045, FL), (-FL, -.045, FL)], RED, (0, 1, 0), cav=1.)
        for s in (-1, 1): a, b = sorted((s * hole, s * FL)); poly(g, [(a, -.045, -hole), (b, -.045, -hole), (b, -.045, hole), (a, -.045, hole)], RED, (0, 1, 0), cav=1.)
    else:
        R = [hole, 9.5, 12, FL] if lod == 1 else [hole, FL]
        for a, b in zip(R[:-1], R[1:]):
            for s in range(4): k = Geo(); poly(k, [(-a, 0, a), (b, 0, a), (b, 0, b), (-a, 0, b)], RED, (0, 1, 0), cav=.25); g.merge(k, ry=s * math.pi / 2)
    for s in range(4): k = Geo(); poly(k, [(-hole - .03, -.02, PIN - .004), (hole + .03, -.02, PIN - .004), (hole + .03, -.02, hole + .03), (-hole - .03, -.02, hole + .03)], RED, (0, 1, 0), cav=1.); g.merge(k, ry=s * math.pi / 2)   # bed under the kerbs
    for s in range(4): k = Geo(); poly(k, [(-FL - .15, -.05, FL - .1), (FL + .15, -.05, FL - .1), (FL + .15, -.05, FL + .15), (-FL - .15, -.05, FL + .15)], RED, (0, 1, 0), cav=1.); poly(k, [(-FL - .1, -.06, FL + .1), (FL + .1, -.06, FL + .1), (FL + .1, -.004, FL + .1), (-FL - .1, -.004, FL + .1)], RED, (0, 0, -1), cav=1.); g.merge(k, ry=s * math.pi / 2)   # tucked under the lowest tier
    # basin: wall, bench, wall, bottom
    for s in range(4):
        k = Geo(); h = PIN + .1; prof = [(-h, .05), (-h, -.9), (-h + 1.1, -.9), (-h + 1.1, -1.8), (-h + 2.2, -1.8), (-h + 2.2, -3.)][::-1]; sweep(k, prof, 0, 0, 3 if lod == 0 else 1, [BLOCKS, RED, BLOCKS, RED, BLOCKS], None, None, [1., .9, .85, .8, .7], mitre0=1., mitre1=-1.); g.merge(k, ry=s * math.pi / 2)
    h = PIN - 2.0; poly(g, [(-h - .12, -3, -h - .12), (h + .12, -3, -h - .12), (h + .12, -3, h + .12), (-h - .12, -3, h + .12)], RED, (0, 1, 0), cav=1.)

def slab_(g, rng, x0, x1, z0, z1):
    dy = rng.uniform(-.016, .008); tilt = rng.normal(0, .0035, 2); j, e, n = .008, .022, 2
    X = np.concatenate([[x0 + j, x0 + j + e], np.linspace(x0 + j + e, x1 - j - e, n + 1)[1:-1], [x1 - j - e, x1 - j]]); Z = np.concatenate([[z0 + j, z0 + j + e], np.linspace(z0 + j + e, z1 - j - e, n + 1)[1:-1], [z1 - j - e, z1 - j]]); XX, ZZ = np.meshgrid(X, Z, indexing='ij'); XX = XX.copy()
    Y = dy + tilt[0] * (XX - X.mean()) + tilt[1] * (ZZ - Z.mean()) + .009 * fbm(np.stack([XX * 1.4, ZZ * 0, ZZ * 1.4], -1), 31, 2); W = np.zeros_like(XX)
    for A in (0, -1): Y[A] -= .016; Y[:, A] -= .016; W[A] = .9; W[:, A] = .9
    if rng.random() < .16: a, b = rng.choice([0, -1], 2); Y[a, b] -= .05; XX[a, b] += (.13 if a == 0 else -.13); W[a, b] = 1
    gridm(g, np.stack([XX, Y, ZZ], -1), RED, (0, 1, 0), None, W, np.full_like(XX, rng.uniform(.0, .3)))

def floor_col():
    g = Geo(); h = PIN + .1
    for s in range(4):
        k = Geo(); poly(k, [(-h, 0, h), (FL, 0, h), (FL, 0, FL), (-h, 0, FL)], RED, (0, 1, 0)); g.merge(k, ry=s * math.pi / 2)
        k = Geo(); sweep(k, [(-h, 0), (-h, -.9), (-h + 1.1, -.9), (-h + 1.1, -1.8), (-h + 2.2, -1.8), (-h + 2.2, -3.)][::-1], 0, 0, 1, RED, mitre0=1., mitre1=-1.); g.merge(k, ry=s * math.pi / 2)
    h = PIN - 2.1; poly(g, [(-h, -3, -h), (h, -3, -h), (h, -3, h), (-h, -3, h)], RED, (0, 1, 0)); return g

def floor_dirt(P, N, ao):
    n = fbm(P * .35, 41, 4); r = np.maximum(np.abs(P[:, 0]), np.abs(P[:, 2])); wet = sstep(3.2, 0, r - 7.5 + 1.6 * n); return .18 + .30 * wet + .28 * np.clip(n + .1, 0, 1) + .3 * sstep(13.4, 15, r) + (P[:, 1] < -.2) * .5

if __name__ == '__main__':
    reset(); d0 = dirt_fn(0, 3)
    ctx = lambda W: (lambda me: [(me, bmat((s * W, 0, 0))) for s in (-1, 1)])
    c = Geo(); poly(c, [(-2.5, 0, -1.25), (2.5, 0, -1.25), (2.5, 0, 1.25), (-2.5, 0, 1.25)], RED, (0, 1, 0)); finish('rim_edge_5', lambda g, l: rim_edge(g, l), c, 1., lambda P, N, a: .15 + .3 * np.clip(fbm(P * .7, 4, 3), 0, 1), None, ctx(5))
    c = Geo(); poly(c, [(-1.25, 0, -1.25), (1.25, 0, -1.25), (1.25, 0, 1.25), (-1.25, 0, 1.25)], RED, (0, 1, 0)); finish('rim_edge_corner', lambda g, l: rim_edge(g, l, True), c, 1., lambda P, N, a: .15 + .3 * np.clip(fbm(P * .7, 4, 3), 0, 1), None)
    finish('rim_wall_5', rim_wall, box_col([((0, .55, 0), (5, 1.1, .5))]), 1.2, d0, -.002, ctx(5))
    finish('lamp_pillar', lamp_pillar, box_col([((0, .18, 0), (.98, .36, .98)), ((0, 1.6, 0), (.54, 2.6, .54)), ((0, 3.15, 0), (.8, .5, .8))]), 1.2, lambda P, N, a: d0(P, N, a) * .7 + .55 * sstep(2.7, 3.4, P[:, 1]) * np.clip(.4 + fbm(P * 4, 2, 3), 0, 1))
    c = Geo(); sweep(c, [(.4, 0), (.4, .5), (-.06, .5), (-.06, .28), (-.4, .28), (-.4, 0)], -2.5, 2.5, 1, RED, cap0=RED, cap1=RED); finish('pool_edge_5', pool_edge, c, 1., lambda P, N, a: .3 + .45 * sstep(.35, .05, P[:, 1] + .08 * fbm(P * 3, 3, 2)) + .25 * np.clip(fbm(P * 1.7, 6, 3), 0, 1), -.002, ctx(5))
    finish('chhatri', chhatri, chhatri_col(), 2., lambda P, N, a: d0(P, N, a) * .5 + .35 * (N[:, 1] > .3) * (P[:, 1] > 2) * np.clip(.3 + fbm(P * 1.8, 8, 3), 0, 1))
    finish('baori_floor', floor, floor_col(), 1.5, floor_dirt, None)
    save(SCRATCH + '/part_well.blend')
