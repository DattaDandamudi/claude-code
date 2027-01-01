"""North pavilion (24 x 24 x 7): a plinth arcade, four pillared storeys with jharokhas, a terrace with chhatris; and pavilion_back, the galleries that tie it into the tiers.
Local frame shared by both pieces: origin on the pool floor (world 0,-24,-203.5), +z to the pool. Floors at y = 0 4 8 12 16 20."""
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from parts import *
from tiers import gridm, dirt_fn, niche, coping, ledge_top
from well import finish, box_col
CX = [-11.6, -8.4, -5.2, -2., 2., 5.2, 8.4, 11.6]; ZF, ZM, ZB = 2.2, -.55, -3.3; FACE = 2.55
BAL = {4: [(-6.8, 2.7, 1), (6.8, 2.7, 1)], 8: [(0, 3.5, 3)], 12: [(-6.8, 2.7, 1), (6.8, 2.7, 1)], 16: [(0, 3.5, 3), (-10., 2.5, 1), (10., 2.5, 1)]}  # y: (x, width, bays)

def floor_plate(g, y, lod, x0=-12, x1=12, z0=-3.5, z1=FACE):
    n = 12 if lod == 0 else 1; X = np.linspace(x0, x1, n + 1); Z = np.linspace(z0, z1, 4 if lod == 0 else 2); XX, ZZ = np.meshgrid(X, Z, indexing='ij'); gridm(g, np.stack([XX, XX * 0 + y, ZZ], -1), RED, (0, 1, 0), None, None, np.full_like(XX, .3))
    poly(g, [(x0, y - .34, z0), (x1, y - .34, z0), (x1, y - .34, z1), (x0, y - .34, z1)], RED, (0, -1, 0), cav=.6)
    # moulded slab edge on three sides
    pr = [(0, y - .34), (.02, y - .33), (.05, y - .20), (.05, y - .17), (.09, y - .155), (.10, y - .06), (.085, y - .005), (.0, y)] if lod == 0 else [(0, y - .34), (.05, y - .18), (.1, y - .15), (.08, y), (0, y)] if lod == 1 else [(.05, y - .34), (.05, y)]
    mt = [RED, TRIM, RED, RED, RED, RED, RED] if lod == 0 else [TRIM, RED, RED, RED] if lod == 1 else [RED]; rw = [None, (tband(3, 1), tband(3, 0))] + [None] * 5 if lod == 0 else [(tband(3, 1), tband(3, 0)), None, None, None] if lod == 1 else None; wr = [.2, 0, .5, .2, .8, 1, .5] if lod == 0 else [0, .3, .8, .4] if lod == 1 else [.3]
    q = Geo(); sweep(q, pr, x0, x1, 8 if lod == 0 else 1, mt, rw, wr); g.merge(q, (0, 0, z1))
    for s in (-1, 1): q = Geo(); L = (z1 - z0) / 2; sweep(q, pr, -L, L, 3 if lod == 0 else 1, mt, rw, wr); g.merge(q, (s * 12, 0, (z0 + z1) / 2), s * math.pi / 2)

def bay_arch(g, xa, xb, z, y, lod, dep=.36, top=3.66, trim=True, half=.24):
    """cusped arch panel between two pillars, springs from the capitals"""
    c = (xa + xb) / 2; w = xb - xa; y0 = y + 2.05
    if lod == 2: cbox(g, (c, y + 3.2, z), (w, .92, dep), 0, RED, 'zZy'); return
    arch_wall(g, xa, xb, y0, y + top, z + dep / 2, z - dep / 2, cusp_arch(w - 2 * half, 1.28, .30, (7 if w > 3.4 else 5) if lod == 0 else 1, .10 if lod == 0 else 0, 4 if lod == 0 else 6), c, y0, RED, wear_edge=lod == 0)
    if trim and lod == 0:
        sweep(g, [(z + dep / 2, y + 3.46), (z + dep / 2 + .025, y + 3.47), (z + dep / 2 + .025, y + 3.60), (z + dep / 2, y + 3.61)], xa, xb, 1, [RED, TRIM, RED], [None, (tband(1, 1), tband(1, 0)), None], [.4, 0, .4])
        for s in (-1, 1): lathe(g, [(.0, .03), (.09, .025), (.12, .0)], 10, RED, wear=.5) if 0 else poly(g, [(c + s * (w / 2 - .42) + a * .17, y + 3.16 + b * .17, z + dep / 2 + .006) for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))], TRIM, (0, 0, 1), TILE(0, .02))

def storey(g, y, lod, wall_back):
    top = 3.66
    for r, z in enumerate((ZF, ZM, ZB)):
        if r == 2 and wall_back: continue
        for i, x in enumerate(CX):
            l = lod if r == 0 else max(lod, 1) if lod else (0 if r == 1 else 1); a = ('xX' if 0 < i < 7 else 'X' if i == 0 else 'x') + 'zZ'[: 2]
            pillar(g, x, z, y, 3.40 if r == 0 else 3.66, .60 if r == 0 else .52, l, True, a if r else a.replace('Z', ''))
    for i in range(7):
        xa, xb = CX[i], CX[i + 1]; bay_arch(g, xa, xb, ZF, y, lod); 
        if lod < 2 or i % 2 == 0: bay_arch(g, xa, xb, ZM, y, max(lod, 1), .26, trim=False)
        if not wall_back and lod < 2: bay_arch(g, xa, xb, ZB, y, max(lod, 1), .26, trim=False)
    for s in (-1, 1):  # side arches
        for za, zb in ((ZF, ZM), (ZM, ZB)):
            q = Geo(); bay_arch(q, -(za - zb) / 2, (za - zb) / 2, 0, 0, lod, .32, trim=lod == 0); g.merge(q, (s * 11.66, y, (za + zb) / 2), s * math.pi / 2)
    # rails between the front pillars unless a balcony opens there
    bal = BAL.get(y, []); skip = {min(range(7), key=lambda i: abs((CX[i] + CX[i + 1]) / 2 - b[0])) for b in bal}
    for i in range(7):
        if i not in skip: rail_panel(g, CX[i] + .27, CX[i + 1] - .27, ZF + .05, y, .92, lod, .11)
    for s in (-1, 1):  # side rails wherever the tier walkway does not arrive
        for (za, zb), door in (((ZF, ZM), y == 4), ((ZM, ZB), y == 8)):
            if door: continue
            q = Geo(); L = za - zb - .54; rail_panel(q, -L / 2, L / 2, 0, 0, .92, lod, .11); g.merge(q, (s * 11.66, y, (za + zb) / 2), s * math.pi / 2)
    if wall_back:
        Z = -3.42; X = np.linspace(-12, 12, 8 if lod == 0 else 2); gridm(g, np.array([[(x, yy, Z) for yy in (y, y + .6, y + 2.2, y + 3.7)] for x in X]), BLOCKS, (0, 0, 1), None, None, None)
        for i in range(7):
            c = (CX[i] + CX[i + 1]) / 2; q = Geo(); niche(q, 0, .9, .95, 1.55, 0, .02, max(lod, 1), frame=.1, lamp=i % 2 == 0, back=TRIM); g.merge(q, (c, y, Z + .02))
        for x in CX: cbox(g, (x, y + 1.85, Z + .08), (.42, 3.7, .2), 0, RED, 'xXZ')
    # long chhajja over the front, broken by the balconies' own roofs only in shadow; returns at the sides
    q = Geo(); eave_run(q, -12, 12, lod, .72, .24, .07, cap=True); g.merge(q, (0, y + 3.44, FACE))
    if lod < 2:
        for i, x in enumerate(CX): corbel(g, x, FACE - .06, y + 3.46, .60, .50, .16, lod)
    if lod < 2: sweep(g, [(FACE - .05, y + 3.42), (FACE, y + 3.44), (FACE, y + 3.66)], -12, 12, 1, RED, None, [.3, .1])
    for s in (-1, 1): cbox(g, (s * 11.95, y + 3.56, FACE - .07), (.22, .40, .24), .015 if lod == 0 else 0, RED, 'xXyYzZ')   # corner block where the front and side bands meet
    for x, w, b in bal: jharokha(g, x, FACE - .02, y, w, .72, lod, b)
    for i in (1, 3, 5): g.empty('lamp', ((CX[i] + CX[i + 1]) / 2, y + .02, .9))

def ground(g, lod):
    """plinth arcade: heavy square piers, deep pointed arches, water-dark"""
    A = cusp_arch(2.2, 2.75, 1.7, 5 if lod == 0 else 1, .07 if lod == 0 else 0, 5 if lod == 0 else 6, .10); AC = cusp_arch(2.9, 2.95, 1.7, 7 if lod == 0 else 1, .07 if lod == 0 else 0, 4 if lod == 0 else 6, .10); Z1 = FACE + .05
    for i in range(7):
        xa, xb = CX[i], CX[i + 1]; c = (xa + xb) / 2
        if lod < 2: arch_wall(g, -12 if i == 0 else xa, 12 if i == 6 else xb, 0, 3.66, Z1, Z1 - .75, AC if i == 3 else A, c, 0, BLOCKS, RED, wear_edge=lod == 0)
        else: poly(g, [(xa - (.4 if i == 0 else 0), 0, Z1), (xb + (.4 if i == 6 else 0), 0, Z1), (xb + (.4 if i == 6 else 0), 3.66, Z1), (xa - (.4 if i == 0 else 0), 3.66, Z1)], BLOCKS, (0, 0, 1), cav=.3); poly(g, [(c - 1.05, 0, Z1 + .01), (c + 1.05, 0, Z1 + .01), (c + 1.05, 2.3, Z1 + .01), (c, 2.8, Z1 + .01), (c - 1.05, 2.3, Z1 + .01)], RED, (0, 0, 1), cav=1., wear=-1.)
        if lod < 2:
            Z = -1.4; q = Geo(); niche(q, 0, .7, 1.1, 1.8, 0, .25, 1, frame=.12, back=TRIM); g.merge(q, (c, 0, Z + .01))
    if lod < 2:
        gridm(g, np.array([[(x, yy, -1.4) for yy in (0, .5, 1.6, 3.7)] for x in np.linspace(-12, 12, 8 if lod == 0 else 2)]), BLOCKS, (0, 0, 1), None, None, None); poly(g, [(-12, .005, -1.4), (12, .005, -1.4), (12, .005, 3.2), (-12, .005, 3.2)], RED, (0, 1, 0), cav=.6)
        for i, x in enumerate(CX):  # pilasters with moulded feet
            cbox(g, (x, .16, Z1 + .06), (.86, .32, .16), .02 if lod == 0 else 0, RED, 'xXYZ'); cbox(g, (x, .40, Z1 + .04), (.74, .16, .11), .02 if lod == 0 else 0, RED, 'xXYZ'); cbox(g, (x, 1.95, Z1 + .02), (.60, 2.96, .08), .015 if lod == 0 else 0, RED, 'xXZ')
            poly(g, [(x - .22, .55, Z1 + .066), (x + .22, .55, Z1 + .066), (x + .22, 1.45, Z1 + .066), (x - .22, 1.45, Z1 + .066)], TRIM, (0, 0, 1), TILE(3, .14), cav=.2); poly(g, [(x - .22, 1.7, Z1 + .066), (x + .22, 1.7, Z1 + .066), (x + .22, 2.14, Z1 + .066), (x - .22, 2.14, Z1 + .066)], TRIM, (0, 0, 1), TILE(2, .02), cav=.2)
            corbel(g, x, Z1 + .04, 3.62, .34, .5, .5, lod)
        sweep(g, [(Z1, 3.0), (Z1 + .04, 3.02), (Z1 + .04, 3.40), (Z1, 3.42)], -12, 12, 6 if lod == 0 else 1, [RED, TRIM, RED], [None, (trow(1, .98), trow(1, .02)), None], [.6, 0, .6], [.3, .2, .1], scale=.76)
    za = 3.15 if lod < 2 else 2.5; poly(g, [(-12, .0, za), (12, .0, za), (12, .0, 3.52), (-12, .0, 3.52)], RED, (0, 1, 0), cav=.4)
    for s in (-1, 1): gridm(g, np.array([[(s * 12, yy, z) for yy in (0, .5, 1.6, 3.7)] for z in np.linspace(-3.5, Z1, 5 if lod == 0 else 2)]), BLOCKS, (s, 0, 0), None, None, None)
    for x in (-10, -6.8, 0, 6.8, 10): g.empty('lamp', (x, .02, .6))

def terrace(g, lod):
    Y = 20.
    for a, b in ((-12, -9.7), (-7.1, -2.3), (2.3, 7.1), (9.7, 12)) if 0 else ((-12, 12),):
        n = 8; 
        for i in range(n): xa, xb = a + (b - a) * i / n, a + (b - a) * (i + 1) / n; rail_panel(g, xa + .11, xb - .11, FACE - .12, Y, .95, lod, .12); 
        for i in range(n + 1): x = min(max(a + (b - a) * i / n, a + .13), b - .13); cbox(g, (x, Y + .54, FACE - .12), (.24, 1.08, .26), .02 if lod == 0 else 0, RED, 'xXYzZ'); lod == 0 and lathe(g, [(.10, 1.08), (.13, 1.12), (.14, 1.18), (.09, 1.25), (.0, 1.30)], 8, RED, (x, Y, FACE - .12), wear=.4)
    for s in (-1, 1): q = Geo(); rail_panel(q, -2.8, 2.8, 0, 0, .95, lod, .12); g.merge(q, (s * 11.87, Y, -.5), s * math.pi / 2)
    kiosk(g, 0, .45, 3.7, 4.95, lod, .55, True); [kiosk(g, s * 8.4, .85, 2.75, 4.1, lod, .45, False) for s in (-1, 1)]

def kiosk(g, x, z, half2, H, lod, k, big):
    """terrace chhatri with a base of half2*2 wide and total height H"""
    q = Geo(); W = half2 / 2 * .86; hp = H * .40; ch = .015 if lod == 0 else 0; o = k; cbox(q, (0, .08, 0), (half2 * 1.08, .16, half2 * 1.08), ch, RED, 'xXYzZ'); cbox(q, (0, .16 + (o - .16) / 2, 0), (half2 * 1.0, o - .16, half2 * 1.0), ch, RED, 'xXYzZ')
    for i in range(4 if lod < 2 else 0): r = Geo(); sweep(r, [(half2 * .5, .22), (half2 * .5 + .02, .23), (half2 * .5 + .02, o - .06), (half2 * .5, o - .05)], -half2 * .48, half2 * .48, 1, [RED, TRIM, RED], [None, (trow(0, .95), trow(0, .1)), None], [.4, 0, .4], None, scale=.5); q.merge(r, ry=i * math.pi / 2)
    H = H - o + .16; hp = H * .44; Q0 = q; q = Geo(); pts = [(-W, -W), (W, -W), (W, W), (-W, W)] + ([(0, W), (0, -W), (W, 0), (-W, 0)] if big else [])
    for a, b in pts: pillar(q, a, b, .16, hp, .27, lod if lod else 0, True, 'xXzZ' if lod < 2 else '')
    yb = .16 + hp * .72; yt = .16 + hp + .10
    for i in range(4):
        r = Geo()
        for a, b in (((-W, 0), (0, W)) if big else ((-W, W),)):
            if lod < 2: arch_wall(r, a, b, yb, yt, .08, -.08, cusp_arch(b - a - .18, (yt - yb) * .80, (yt - yb) * .2, 5 if lod == 0 else 1, .11 if lod == 0 else 0, 3 if lod == 0 else 5), (a + b) / 2, yb, RED, wear_edge=lod == 0)
            else: cbox(r, ((a + b) / 2, yt - .15, 0), (b - a, .3, .16), 0, RED, 'zZy')
        q.merge(r, tuple(np.array([math.sin(i * math.pi / 2), 0, math.cos(i * math.pi / 2)]) * W), i * math.pi / 2)
    cbox(q, (0, yt + .05, 0), (2 * W + .3, .10, 2 * W + .3), ch, RED, 'xXYyzZ'); eave_box(q, W + .14, W + .14, lod, .36, .15, .04, yt + .09); cbox(q, (0, yt + .16, 0), (2 * W + .26, .12, 2 * W + .26), ch, RED, 'xXYzZ'); hd = H - (yt + .22); fin = hd * .30
    dome(q, 0, yt + .22, 0, W * .98, hd - fin, lod, 16 if big else 12, fin, .14); q.empty('lamp', (0, .18, 0)); Q0.merge(q, (0, o - .16, 0)); g.merge(Q0, (x, 20, z))

def pavilion(g, lod):
    ground(g, lod)
    for y in (4, 8, 12, 16, 20): floor_plate(g, y, lod)
    for y in (4, 8, 12, 16): storey(g, y, lod, y <= 8)
    terrace(g, lod)
    for s in (-1, 1):  # solid side walls at the lowest pillared storeys' back corner are supplied by pavilion_back
        pass

def zwall(i): return -10.25 + 2.5 * i   # plane of tier i's wall in the pavilion frame
def back(g, lod):
    """galleries and terrace behind the pavilion, and the 0.5 m stepped flanks that close it against the tiers"""
    X = 12.5; nx = 10 if lod == 0 else 1
    def plate(y, z0, z1, under=True): 
        P = np.array([[(x, y, z) for z in np.linspace(z0, z1, 4 if lod == 0 else 2)] for x in np.linspace(-X, X, nx + 1)]); gridm(g, P, RED, (0, 1, 0), None, None, np.full(P.shape[:2], .3))
        if under: poly(g, [(-X, y - .34, z0), (X, y - .34, z0), (X, y - .34, z1), (-X, y - .34, z1)], RED, (0, -1, 0), cav=.7)
    plate(20, -9.0, -3.5); plate(16, -7.75, -3.5); plate(12, -5.25, -3.5, False)
    def gallery(y, z):
        gridm(g, np.array([[(x, yy, z) for yy in (y, y + .6, y + 2.2, y + 3.67)] for x in np.linspace(-X, X, nx + 1)]), BLOCKS, (0, 0, 1), None, None, None)
        for i in range(5):
            x = -10 + 5 * i; q = Geo(); niche(q, 0, .75, 1.5, 1.9, 0, .5 if 0 else .02, max(lod, 1), frame=.14, back=TRIM); g.merge(q, (x, y, z + .01))
        for i in range(6): cbox(g, (-12.25 + 4.9 * i, y + 1.83, z + .1), (.5, 3.66, .24), .02 if lod == 0 else 0, RED, 'xXZ')
    gallery(16, zwall(1)); gallery(12, zwall(2))
    if lod < 2:
        for x in CX[1:-1:2]: pillar(g, x, -5.6, 16, 3.66, .52, max(1, lod), True)
    for i, y in ((3, 8), (4, 4), (5, 0)):  # stepped flanks
        z1 = zwall(i)
        for s in (-1, 1):
            a, b = sorted((s * 12., s * 12.5)); q = Geo(); poly(q, [(a, y, z1), (b, y, z1), (b, y + 3.46, z1), (a, y + 3.46, z1)], BLOCKS, (0, 0, 1), cav=.3); r = Geo(); coping(r, a, b, lod, 1); q.merge(r, (0, y, z1)); poly(q, [(a, y + 4, z1 - 3.0 if 0 else -3.5), (b, y + 4, -3.5), (b, y + 4, z1 + .1), (a, y + 4, z1 + .1)], RED, (0, 1, 0), cav=.3); poly(q, [(s * 12, y, -3.5), (s * 12, y, z1), (s * 12, y + 4, z1), (s * 12, y + 4, -3.5)], BLOCKS, (-s, 0, 0), cav=.4); g.merge(q)
            poly(g, [(a, y + 0, z1), (b, y + 0, z1), (b, y + 0, z1 + 2.5), (a, y + 0, z1 + 2.5)], RED, (0, 1, 0), cav=.5) if y == 0 else None
    for s in (-1, 1):  # jambs of the two galleries and the terrace kerb
        for y, z in ((16, zwall(1)), (12, zwall(2))):
            a, b = sorted((s * 12., s * 12.5)); cbox(g, ((a + b) / 2, y + 3.75, (z - 3.5) / 2), (.5, .5, abs(z + 3.5)), 0, RED, 'xXyzZ')
        a, b = sorted((s * 12., s * 12.5)); poly(g, [(a, 16, -3.5), (b, 16, -3.5), (b, 16, -2.75 - 2.5), (a, 16, -5.25)], RED, (0, 1, 0)); poly(g, [(a, 12, -3.5), (b, 12, -3.5), (b, 12, -2.75), (a, 12, -2.75)], RED, (0, 1, 0))
    for s in (-1, 1): q = Geo(); rail_panel(q, -.95, .95, 0, 0, .95, lod, .12); g.merge(q, (s * 12.25, 20, -4.45), s * math.pi / 2); q = Geo(); rail_panel(q, -.82, .82, 0, 0, .95, lod, .12); 
    for x in (-7.5, 0, 7.5): g.empty('lamp', (x, 16.02, -6.9)); g.empty('lamp', (x, 12.02, -4.5))

def pav_col():
    B = []
    for y in (4, 8, 12, 16, 20): B.append(((0, y - .17, -.475), (24.1, .34, 6.05)))
    for x in CX:
        for y in (4, 8, 12, 16):
            B += [((x, y + 1.83, ZF), (.6, 3.66, .6)), ((x, y + 1.83, ZM), (.5, 3.66, .5))]
            if y > 8: B.append(((x, y + 1.83, ZB), (.5, 3.66, .5)))
        B.append(((x, 1.83, 2.3), (.9, 3.66, .8)))
    for y in (4, 8): B.append(((0, y + 1.83, -3.45), (24, 3.66, .1)))
    B += [((0, 1.83, -1.9), (24, 3.66, 1.))] + [((s * 11.95, 1.83, .5), (.1, 3.66, 4.)) for s in (-1, 1)]
    for y in (4, 8, 12, 16):
        bal = BAL[y]; skip = {min(range(7), key=lambda i: abs((CX[i] + CX[i + 1]) / 2 - b[0])) for b in bal}
        B += [(((CX[i] + CX[i + 1]) / 2, y + .46, ZF + .05), (CX[i + 1] - CX[i], .92, .14)) for i in range(7) if i not in skip]
        for x, w, b in bal: B += [((x, y - .1, FACE + .36), (w, .2, .8)), ((x, y + .43, FACE + .65), (w, .86, .1))] + [((x + s * (w / 2 - .07), y + .43, FACE + .33), (.1, .86, .7)) for s in (-1, 1)]
        for s in (-1, 1):
            for (za, zb), door in (((ZF, ZM), y == 4), ((ZM, ZB), y == 8)):
                if not door: B.append(((s * 11.66, y + .46, (za + zb) / 2), (.14, .92, za - zb)))
    B.append(((0, 20.5, FACE - .12), (24, 1., .2))); B += [((s * 11.87, 20.48, -.5), (.16, .95, 5.6)) for s in (-1, 1)]
    for x, z, h2, H, big in ((0, .45, 3.7, 4.95, 1), (-8.4, .85, 2.75, 4.1, 0), (8.4, .85, 2.75, 4.1, 0)):
        W = h2 / 2 * .86; B += [((x + a * W, 21.2, z + b * W), (.28, 2.3, .28)) for a in (-1, 1) for b in (-1, 1)] + [((x, 20.25, z), (h2, .5, h2)), ((x, 20 + H * .62, z), (h2 * 1.05, H * .2, h2 * 1.05)), ((x, 20 + H * .78, z), (h2 * .8, H * .18, h2 * .8))]
    return box_col(B)
def back_col():
    B = [((0, 19.83, -6.25), (25, .34, 5.5)), ((0, 15.83, -5.625), (25, .34, 4.25)), ((0, 11.83, -4.375), (25, .34, 1.75)), ((0, 17.85, -7.85), (25, 3.7, .2)), ((0, 13.85, -5.35), (25, 3.7, .2))] + [((s * 12.25, 20.48, -4.45), (.16, .95, 1.9)) for s in (-1, 1)] + [((x, 17.83, -5.6), (.5, 3.66, .5)) for x in CX[1:-1:2]]
    for i, y in ((3, 8), (4, 4), (5, 0)): z1 = zwall(i); B += [((s * 12.25, y + 2, (z1 - 3.5) / 2), (.5, 4, z1 + 3.5)) for s in (-1, 1)]
    return box_col(B)

def pav_dirt(P, N, ao):
    y = P[:, 1]; wall = np.abs(N[:, 1]) < .6; n = fbm(P * np.array([.8, .4, .8]), 51, 3); s = fbm(P * np.array([4., .16, 4.]), 53, 3); f = y % 4.
    r = .06 + .2 * np.clip(n, 0, 1) + wall * np.clip(s, 0, 1) * .5 * sstep(1.2, 3.4, f) + .22 * sstep(.5, 0, f)
    for l, k in ((.42, .3), (1.28, .28), (2.6, .22), (5.1, .15)): r = r + wall * (k * np.exp(-((y + .06 * n - l) / .09) ** 2) + .10 * (y + .06 * n < l))
    return r + .16 * (y < 8) + .30 * (N[:, 1] > .3) * (y > 21) * np.clip(.35 + n, 0, 1)

if __name__ == '__main__':
    reset(); finish('pavilion', pavilion, pav_col(), 2.2, pav_dirt, -.002, lambda l: [], 40, None, 32); finish('pavilion_back', back, back_col(), 2.2, pav_dirt, None, lambda l: [(bpy.data.meshes['pavilion_LOD2'], bmat())], 40, None, 32); save(SCRATCH + '/part_pavilion.blend')
