"""Architectural vocabulary shared by the pavilion, the chhatri and the smaller stepwell pieces."""
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lib import *
TILE = lambda k, a=.008, b=.008, h=1.: [((k + a) / 4, 1 - (8 - .06) / 8 + 0 * b), ((k + 1 - a) / 4, 1 - (8 - .06) / 8), ((k + 1 - a) / 4, 1 - (8 - .06) / 8 + (.25 - .015) * h), ((k + a) / 4, 1 - (8 - .06) / 8 + (.25 - .015) * h)]  # k: 0 medallion 1 jali 2 blossom 3 pilaster niche

def at(g, fn, pos=(0, 0, 0), ry=0., scale=1.):
    k = Geo(); fn(k); g.merge(k, pos, ry, scale); return g

def pillar(g, x, z, y0, h, w=.6, lod=0, bracket=True, arms='xXzZ', capital=True):
    """square base and lower shaft with niche panels, octagon, sixteen-side band, vase capital, bracket arms. h includes the bracket."""
    k = Geo(); c = w / 2
    if lod == 2:
        cbox(k, (0, .15, 0), (w * 1.2, .3, w * 1.2), 0, RED, 'xXzZY'); cbox(k, (0, h / 2, 0), (w * .72, h, w * .72), 0, RED, 'xXzZ'); cbox(k, (0, h - .14, 0), (w * 1.5, .28, w * 1.5), 0, RED, 'xXzZy'); g.merge(k, (x, y0, z)); return g
    ch = .018 if lod == 0 else 0; n8 = 8; n16 = 16 if lod == 0 else 8
    cbox(k, (0, .09, 0), (w * 1.28, .18, w * 1.28), ch, RED, 'xXYzZ'); cbox(k, (0, .235, 0), (w * 1.12, .11, w * 1.12), ch, RED, 'xXYzZ')
    y1 = .29; y2 = h * .40; s = w * .44; cc = .035 if lod == 0 else 0
    for i in range(4):
        q = Geo(); poly(q, [(-s + cc, y1, s), (s - cc, y1, s), (s - cc, y2, s), (-s + cc, y2, s)], TRIM, (0, 0, 1), TILE(3, .14)); 
        if cc: poly(q, [(s - cc, y1, s), (s, y1, s - cc), (s, y2, s - cc), (s - cc, y2, s)], RED, (1, 0, 1), wear=.8)
        k.merge(q, ry=i * math.pi / 2)
    cbox(k, (0, y2 + .035, 0), (w * 1.0, .07, w * 1.0), ch, RED, 'xXyYzZ')
    y3 = y2 + .07; ro = w * .47; pr = [(ro, y3), (ro, y3 + .04), (ro * .93, y3 + .07), (ro * .93, h * .60)]
    lathe(k, pr, n8, RED, phase=math.pi / 8, wear=.15); y4 = h * .60
    lathe(k, [(ro * .93, y4), (ro * 1.06, y4 + .02), (ro * 1.06, y4 + .13), (ro * .9, y4 + .15)], n16, [RED, TRIM, RED], uv=([tband(0, 1.1), tband(0, 1), tband(0, 0), tband(0, -.1)], 1), wear=.3)
    y5 = y4 + .15; y6 = h * .74; lathe(k, [(ro * .84, y5), (ro * .82, y6)], n16, RED); y7 = h - .30 - (.10 if bracket else 0)
    if lod == 0: lathe(k, [(ro * .82, y6), (ro * .95, y6 + .02), (ro * .95, y6 + .05), (ro * .78, y6 + .07), (ro * .82, y6 + .10), (ro * 1.12, y6 + (y7 - y6) * .55), (ro * 1.16, y6 + (y7 - y6) * .72), (ro * .98, y7 - .04), (ro * .86, y7 - .02), (ro * .9, y7)], n16, RED, wear=[.6, .8, .2, .1, .1, .25, .3, .2, .1])
    else: lathe(k, [(ro * .82, y6), (ro * 1.12, y7 - .08), (ro * .9, y7)], n16, RED)
    cbox(k, (0, y7 + .05, 0), (w * 1.22, .10, w * 1.22), ch, RED, 'xXyYzZ')
    if bracket:
        for i, a in enumerate('ZXzx'):
            if a not in arms: continue
            q = Geo(); d = w * .85; ys = [y7 + .10, h - .01]; W = w * .36
            P = [(0, ys[0]), (d * .35, ys[0] + .02), (d * .62, ys[0] + .09), (d * .95, ys[0] + .16), (d, h - .06), (d, h)] if lod == 0 else [(0, ys[0]), (d * .6, ys[0] + .07), (d, h - .08), (d, h)]
            sweep(q, P, -W / 2, W / 2, 1, RED, None, [0, .3, .6, .9, .8] if lod == 0 else [0, .4, .6]); 
            for sx in (-1, 1): poly(q, [(sx * W / 2, h, 0)] + [(sx * W / 2, yy, zz) for zz, yy in P], RED, (sx, 0, 0), cav=.15)
            k.merge(q, ry=i * math.pi / 2)
        cbox(k, (0, h - .15, 0), (w * .8, .3, w * .8), 0, RED, 'xXzZ')
    g.merge(k, (x, y0, z)); return g

def eave_run(g, x0, x1, lod, proj=.7, rise=.28, th=.05, mitre0=0., mitre1=0., cap=True, ribs=True):
    """chhajja facing +z from z=0 at y=0 down and out"""
    nx = max(1, int(abs(x1 - x0) / 1.2)) if lod == 0 else 1
    pr = [(-.02, th), (proj * .45, th - rise * .36), (proj * .97, -rise + th * .95), (proj, -rise + th * .5), (proj * .97, -rise - .004), (proj * .45, -rise * .36 - .01), (-.02, -.01)] if lod < 2 else [(-.02, th), (proj, -rise + th), (proj, -rise), (-.02, -.01)]
    sweep(g, pr[::-1], x0, x1, nx, RED, None, [0, 0, 1, 1, .15, .05] if lod < 2 else [0, .5, .1], [.6, .4, .1, 0, .2, .45] if lod < 2 else [.5, .1, .3], mitre0=mitre0, mitre1=mitre1, cap0=cap and not mitre0, cap1=cap and not mitre1)
    if lod == 0 and ribs:  # raised roll joints on the upper face
        n = max(1, round((x1 - x0) / .62))
        for i in range(n + (0 if mitre0 else 1)):
            x = x0 + (x1 - x0) * (i + (.5 if mitre0 else 0)) / n
            if not mitre0: x = min(max(x, x0 + .03), x1 - .03)
            P = np.array([[(x - .03, th - .01, .0), (x, th + .02, .0), (x + .03, th - .01, .0)], [(x - .028, th - rise * .36 - .01, proj * .45), (x, th - rise * .36 + .02, proj * .45), (x + .028, th - rise * .36 - .01, proj * .45)], [(x - .024, -rise + th * .9, proj * .98), (x, -rise + th + .014, proj * .985), (x + .024, -rise + th * .9, proj * .98)]]); grid(g, P, RED, (0, 1, .3), wear=.5)

def eave_box(g, hx, hz, lod, proj, rise, th=.05, y=0.):
    """mitred chhajja on four sides of a 2hx by 2hz block"""
    k = Geo()
    for i, (a, b) in enumerate(((hx, hz), (hz, hx), (hx, hz), (hz, hx))): q = Geo(); eave_run(q, -a, a, lod, proj, rise, th, mitre0=-1., mitre1=1., cap=False); k.merge(q, tuple(np.array([math.sin(i * math.pi / 2), 0, math.cos(i * math.pi / 2)]) * b), i * math.pi / 2)
    g.merge(k, (0, y, 0)); return g

def rlathe(g, prof, n, mat, mod, center=(0, 0, 0), phase=0., wear=0., cav=0.):
    """lathe whose radius is modulated: mod(theta (n+1,1), j (1,m)) -> multiplier"""
    prof = np.asarray(prof, float); m = len(prof); th = np.linspace(0, 2 * math.pi, n + 1)[:, None]; R = prof[None, :, 0] * mod(th, np.arange(m)[None]); t = th + phase
    P = np.stack([np.sin(t) * R + center[0], np.broadcast_to(prof[:, 1] + center[1], R.shape), np.cos(t) * R + center[2]], -1); s = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(prof, axis=0).T))]); k = max(1, round(2 * math.pi * prof[:, 0].max()))
    U = np.stack([np.broadcast_to(th / (2 * math.pi) * k, R.shape), np.broadcast_to(s, R.shape)], -1); q = Geo(); grid(q, P, mat, None, U, wear, cav); v, f, uv, mm, w, c = q.arrays(); fn = face_normals(v, f); mid = v[f].mean(1) - np.array([center[0], 0, center[2]]); j = np.arange(len(f)) % (m - 1); dr, dy = np.diff(prof[:, 0])[j], np.diff(prof[:, 1])[j]
    a = np.arctan2(mid[:, 0], mid[:, 2]); want = np.stack([np.sin(a) * dy, -dr, np.cos(a) * dy], 1)
    if (fn * want).sum() < 0: f, uv, w, c = f[:, ::-1], uv[:, ::-1], w[:, ::-1], c[:, ::-1]
    keep = np.linalg.norm(fn, axis=1) > 1e-10; g.add(v, f[keep], mm[keep], uv[keep], w[keep], c[keep]); return g

def finial(g, x, y, z, h, lod, mat=BRONZE):
    """kalasha: vase, discs and bud"""
    p = [(.0, 0), (.20, 0), (.22, .03), (.10, .08), (.09, .12), (.24, .20), (.27, .30), (.22, .40), (.09, .46), (.13, .49), (.07, .53), (.10, .60), (.09, .68), (.03, .76), (.05, .80), (.015, .88), (0, 1)] if lod == 0 else [(.21, 0), (.09, .1), (.27, .3), (.08, .47), (.1, .62), (0, 1)] if lod == 1 else [(.2, 0), (.2, .4), (0, 1)]
    lathe(g, [(r * h, t * h) for r, t in p], (12, 7, 4)[lod], mat, (x, y, z), wear=.4, cav=.1)

def dome(g, x, y, z, r, h, lod, ribs=16, fin=.5, drum=.18, sx=1., sz=1.):
    """ribbed bulbous dome on a lotus drum, inverted lotus cap and finial. total height h + fin."""
    k = Geo(); n = (64 if ribs == 16 else ribs * 4, 24, 10)[lod]; hd = h - drum
    if lod == 0: lathe(k, [(r * 1.10, 0), (r * 1.10, drum * .35), (r * 1.02, drum * .45), (r * 1.02, drum)], 32, [RED, RED, TRIM], uv=([tband(3, 1.2), tband(3, 1.1), tband(3, 1.), tband(3, 0.)], round(2 * math.pi * r / 4 * 2)), wear=[.5, .5, 0])
    else: lathe(k, [(r * 1.08, 0), (r * 1.02, drum)], (32, 16, 10)[lod], RED)
    t = np.linspace(0, 1, (11, 7, 4)[lod]); R = r * (1.0 + .06 * np.sin(np.pi * np.clip(t * 2.4, 0, 1))) * np.sqrt(np.clip(1 - (t * .985) ** 2.3, 0, 1)); Y = drum + hd * (.0 + .94 * t); prof = list(zip(R, Y))
    if lod < 2: rlathe(k, prof, n, RED, lambda th, j: 1 - (.075 if lod == 0 else .05) * (1 - np.abs(np.sin(th * ribs / 2)) ** .6) * (j < len(prof) - 1), wear=.12)
    else: lathe(k, prof, n, RED)
    top = drum + hd * .80; rt = r * .62
    if lod == 0:  # drooping petals of the lotus cap
        rlathe(k, [(r * .585, drum + hd * .785), (r * .60, drum + hd * .80), (r * .52, drum + hd * .86), (r * .30, h * .985), (r * .10, h + .02)], 48, RED, lambda th, j: 1 + np.array([.13, .13, .06, .02, 0])[j] * (np.abs(np.cos(th * 6)) ** .7 * 2 - 1), wear=[1., .7, .2, .1])
    elif lod == 1: lathe(k, [(r * .6, drum + hd * .79), (r * .5, drum + hd * .87), (r * .10, h + .02)], 12, RED)
    if fin: finial(k, 0, h - .02, 0, fin, lod)
    v = [a * np.array([sx, 1, sz]) for a in k.v]; k.v = v; g.merge(k, (x, y, z)); return g

def rail_panel(g, x0, x1, z, y0, h, lod, th=.10, both=True, posts=True):
    """parapet of carved lattice between two posts, front +z"""
    L = x1 - x0; n = max(1, round(L / (h * .95))); c = (x0 + x1) / 2; ch = .012 if lod == 0 else 0
    cbox(g, (c, y0 + h - .06, z), (L, .12, th * 1.7), ch * 1.4, RED, 'yYzZ'); cbox(g, (c, y0 + .05, z), (L, .10, th * 1.5), ch, RED, 'YzZ')
    for s in ((1, -1) if both else (1,)):
        for i in range(n):
            a, b = x0 + L * i / n, x0 + L * (i + 1) / n; q = [(a, y0 + .1, z + s * th / 2), (b, y0 + .1, z + s * th / 2), (b, y0 + h - .12, z + s * th / 2), (a, y0 + h - .12, z + s * th / 2)]; poly(g, q, TRIM, (0, 0, s), TILE(1 if i % 2 == 0 else 2, .03), cav=.15)
            if lod == 0 and s > 0 and i > 0: cbox(g, (a, y0 + h / 2 - .01, z), (.07, h - .22, th * 1.35), .012, RED, 'xXzZ')

def corbel(g, x, z, y1, d, h, w, lod):
    """stepped scroll bracket under a balcony: top at y1, projects d in +z"""
    P = [(0, y1 - h), (d * .18, y1 - h + .04), (d * .30, y1 - h * .66), (d * .26, y1 - h * .60), (d * .55, y1 - h * .50), (d * .64, y1 - h * .30), (d * .60, y1 - h * .25), (d * .90, y1 - h * .20), (d * .98, y1 - h * .06), (d, y1)] if lod == 0 else [(0, y1 - h), (d * .3, y1 - h * .62), (d * .62, y1 - h * .32), (d, y1 - .02), (d, y1)] if lod == 1 else [(0, y1 - h), (d, y1 - .05), (d, y1)]
    k = Geo(); sweep(k, P, -w / 2, w / 2, 1, RED, None, [.6] * (len(P) - 1))
    for s in (-1, 1): 
        for a, b in zip(P[:-1], P[1:]): poly(k, [(s * w / 2, a[1], 0), (s * w / 2, a[1], a[0]), (s * w / 2, b[1], b[0]), (s * w / 2, b[1], 0)], RED, (s, 0, 0), cav=.15)
    g.merge(k, (x, 0, z))

def jharokha(g, x, z, y0, w, d, lod, bays=1, h=3.3):
    """projecting balcony: corbels, floor, lattice rail, colonnettes, cusped arches, chhajja and a small ribbed roof. z = face of the building"""
    k = Geo(); hw = w / 2; r = .075; ye = 2.42
    for i in range(bays + 1 if bays > 1 else 2): xx = -hw + .22 + (w - .44) * i / (bays if bays > 1 else 1); corbel(k, xx, -.02, -.16, d * .98, .95, .22, lod)
    cbox(k, (0, -.08, d / 2), (w + .06, .16, d + .06), .02 if lod == 0 else 0, RED, 'xXyYZ')
    if lod < 2: sweep(k, [(d + .031, -.145), (d + .035, -.14), (d + .035, -.02), (d + .031, -.015)], -hw, hw, 1, [RED, TRIM, RED], [None, (tband(3, 1), tband(3, 0)), None], [.3, 0, .3])
    rail_panel(k, -hw + .06, hw - .06, d - .07, 0, .86, lod, .09)
    for s in (-1, 1): q = Geo(); rail_panel(q, 0, d - .1, 0, 0, .86, lod, .09); k.merge(q, (s * (hw - .07), 0, d - .1 if s > 0 else 0), s * math.pi / 2)
    cols = [(-hw + .08 + (w - .16) * i / bays, d - .08) for i in range(bays + 1)] + [(-hw + .08, .08), (hw - .08, .08)]
    for cx, cz in cols:
        if lod == 2: cbox(k, (cx, ye / 2, cz), (.12, ye, .12), 0, RED, 'xXzZ'); continue
        pr = [(r * 1.7, 0), (r * 1.7, .84), (r * 1.7, .9), (r * 1.1, .96), (r * 1.0, 1.5), (r * 1.35, 1.52), (r * 1.35, 1.58), (r * .95, 1.6), (r * .9, 1.82), (r * 1.6, 1.92), (r * 1.9, 1.98), (r * 1.9, 2.02)] if lod == 0 else [(r * 1.6, 0), (r * 1.6, .9), (r, .97), (r * .95, 1.8), (r * 1.8, 2.0)]
        lathe(k, pr, 8 if lod == 0 else 5, RED, (cx, 0, cz), math.pi / 8, wear=.35)
    bw = (w - .16) / bays
    for i in range(bays):
        cx = -hw + .08 + bw * (i + .5)
        if lod < 2: arch_wall(k, cx - bw / 2, cx + bw / 2, 1.5, ye, d - .02, d - .14, cusp_arch(bw - .16, .78, .3, 5 if lod == 0 else 1, .12 if lod == 0 else 0, 3 if lod == 0 else 5), cx, 1.5, RED, wear_edge=lod == 0)
        else: cbox(k, (cx, 2.25, d - .08), (bw, .34, .12), 0, RED, 'zZy')
    for s in (-1, 1):
        q = Geo()
        if lod < 2: arch_wall(q, -d / 2, d / 2, 1.5, ye, .06, -.06, cusp_arch(d - .2, .78, .35, 3 if lod == 0 else 1, .12 if lod == 0 else 0, 3 if lod == 0 else 5), 0, 1.5, RED, wear_edge=lod == 0)
        else: cbox(q, (0, 2.25, 0), (d, .34, .12), 0, RED, 'zZy')
        k.merge(q, (s * (hw - .08), 0, d / 2), s * math.pi / 2)
    q = Geo(); pj = .25; eave_run(q, -hw, hw, lod, pj, .14, .04, mitre0=-1, mitre1=1, cap=False); k.merge(q, (0, ye + .05, d))
    for s in (-1, 1): q = Geo(); eave_run(q, -d / 2 - .02, d / 2, lod, pj, .14, .04, mitre0=0 if s > 0 else -1, mitre1=1 if s > 0 else 0, cap=False); \
        k.merge(q, (s * hw, ye + .05, d / 2), s * math.pi / 2)
    cbox(k, (0, ye + .06, d / 2), (w, .12, d), 0, RED, 'xXYZy')
    # curved bangla roof: a half barrel with ribs, ridge finials
    n = (14, 8, 4)[lod]; m = (8, 5, 3)[lod]; ts = np.linspace(-1, 1, n + 1); a = np.linspace(0, math.pi * .5, m)
    P = np.array([[(t * hw * .97 * (1 - .10 * math.sin(b)), ye + .1 + (.62 * (1 - .32 * abs(t) ** 2.4)) * math.sin(b), d * .96 * math.cos(b) * (1 + (.02 if lod == 0 and i % 2 else 0))) for b in a] for i, t in enumerate(ts)]); grid(k, P, RED, (0, 1, 1), wear=.12, cav=.1)
    for s in (0, -1): e = P[s]; poly(k, np.concatenate([e, [[e[0][0], e[0][1], 0]]]), RED, (1 if s else -1, 0, 0))
    for t in ((-.62, 0, .62) if w > 2 else (0,)): finial(k, t * hw, ye + .68 - (.06 if t else 0), .12, .34, lod)
    if lod < 2: g.empty('lamp', (x, y0 + .02, z + d * .5))
    g.merge(k, (x, y0, z)); return g
