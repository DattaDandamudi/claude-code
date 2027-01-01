"""Rows 6-7: four 1 m panels. Lotus medallion, deep jali, blossom diaper (tiles both ways), pilaster niche with a vase of plenty."""
from carve import *
from flora import *
from row0_lotus import petal

def up(pt, Z, where): pt.H = np.where(where, np.maximum(pt.H, Z), pt.H).astype(F)
def rim(pt, w, z, bev=.5, x0=0, x1=100, y0=0, y1=100):
    d = np.minimum(np.minimum(pt.X - x0, x1 - pt.X), np.minimum(pt.Y - y0, y1 - pt.Y)); up(pt, z - bev * (1 - smooth(0, bev, w - d)) , (d < w) & (d >= 0)); return d
def ring(pt, x, y, r, w, z, k=1.):
    D = np.abs(np.hypot(pt.X - x, pt.Y - y) - r); up(pt, z + k * np.sqrt(np.clip(w * w - D * D, 0, None)), D < w)
def course(pt, cx, hw, prof, k=.75, zref=0., rnd=True):
    """Horizontal moulding with returned ends: the plan widens with the projection."""
    p = np.array(prof, float); Z = np.interp(pt.Y[:, 0], p[:, 0], p[:, 1], left=-1e6, right=-1e6)[:, None]; ax = np.abs(pt.X - cx); e = hw + k * (Z - zref) - ax; up(pt, np.minimum(Z, zref + (Z - zref) * smooth(-.0, .35, e)), (e > 0) & (Z > -1e5)); return pt
def lathe(pt, cx, prof, z0, sq=.8, flutes=0, fd=.25, n=300):
    P = spline(prof, n) if len(prof) > 2 else np.array(prof, float); o = np.argsort(P[:, 0]); r = np.interp(pt.Y[:, 0], P[o, 0], P[o, 1], left=0, right=0)[:, None]; dx = pt.X - cx; q = np.clip(r * r - dx * dx, 0, None); a = np.arcsin(np.clip(dx / np.maximum(r, 1e-3), -1, 1)); Z = z0 + np.sqrt(q) * sq - (fd * (1 - np.abs(np.sin(a * flutes))) ** 2 if flutes else 0); up(pt, Z, q > 0); return pt

def medallion(ppc):
    pt = Patch(0, 0, 100, 100, ppc, 0.); c = (50, 50); R = np.hypot(pt.X - 50, pt.Y - 50)
    rim(pt, 2.6, 6.0); rim(pt, 4.2, 4.4, .4); up(pt, 1.0 + 0 * R, R < 46.5); d = np.linspace(0, 1, 401)
    for i in range(4):
        q = [(7.2 + 3.42 * k, 6.0) for k in range(26)]; P = np.array(q); P = P if i == 0 else np.stack([[P[:, 0], 100 - P[:, 1]], [P[:, 1], P[:, 0]], [100 - P[:, 1], P[:, 0]]][i - 1], 1); P = P[np.hypot(P[:, 0] - 50, P[:, 1] - 50) > 47.4]; pt.balls(P, 1.15, z=np.full(len(P), 1.8))
    ring(pt, *c, 43.0, 1.3, 2.4); ring(pt, *c, 40.4, .55, 2.0); a = np.arange(72) * 2 * np.pi / 72; pt.balls(np.stack([50 + 45.4 * np.cos(a), 50 + 45.4 * np.sin(a)], 1), .8, z=np.full(72, 1.8))
    for i in range(16): petal(pt, 50 + 22 * np.cos((i + .5) * np.pi / 8), 50 + 22 * np.sin((i + .5) * np.pi / 8), 13.4, 17.6, 1.2, .7, 1, 1.0, bulge=.9, seed=20 + i, vein=.1, ang=(i + .5) * 22.5)
    for i in range(16): petal(pt, 50 + 17 * np.cos(i * np.pi / 8), 50 + 17 * np.sin(i * np.pi / 8), 12.6, 21.4, 1.8, 1.8, 1, 2.0, bulge=1.5, seed=i, vein=.12, ang=i * 22.5)
    for i in range(12): petal(pt, 50 + 10 * np.cos((i + .5) * np.pi / 6), 50 + 10 * np.sin((i + .5) * np.pi / 6), 10.8, 16.4, 3.4, 1.0, 1, 1.4, bulge=1.1, seed=50 + i, vein=.1, ang=(i + .5) * 30)
    for i in range(12): petal(pt, 50 + 7 * np.cos(i * np.pi / 6), 50 + 7 * np.sin(i * np.pi / 6), 8.4, 14.2, 4.3, 1.6, 1, 1.7, bulge=1.2, seed=80 + i, vein=.09, ang=i * 30)
    a = np.arange(90) * 2 * np.pi / 90  # stamens, then the seed pod
    for k in range(48): t = k * np.pi / 24; pt.tube([(50 + r * np.cos(t), 50 + r * np.sin(t)) for r in (8.6, 11.2)], .26, .3, spline_=False); pt.balls([(50 + 11.5 * np.cos(t), 50 + 11.5 * np.sin(t))], .42, .3)
    up(pt, 5.6 + 2.2 * np.sqrt(np.clip(1 - (R / 9.2) ** 2, 0, 1)) ** .7, R < 9.1); ring(pt, *c, 8.8, .7, 6.0)
    for n, r, s in ((1, 0, 1.25), (6, 3.2, 1.1), (12, 6.2, 1.05)):
        for k in range(n): t = k * 2 * np.pi / n + .26 * (n == 12); p = (50 + r * np.cos(t), 50 + r * np.sin(t)); pt.balls([p], s * 1.28, lift=.30, sub=True); pt.balls([p], s, lift=.12)
    for sx in (0, 1):
        for sy in (0, 1):
            m = lambda x, y: (100 - x if sx else x, 100 - y if sy else y); s = 1 if sx == sy else -1; blossom(pt, *m(12.6, 12.6), 5.4, 1.0, 8, 2, rise=.8)
            for f in (0, 1): g = (lambda x, y: m(y, x)) if f else m; acanthus(pt, [g(15.5, 9.4), g(21, 9.0), g(26.5, 10.0), g(31.5, 8.8)], 4.6, .6, 1.4, 5)
    return pt.H
def jali(ppc):
    pt = Patch(0, 0, 100, 100, ppc, 0.); m = 3.5; n = 6; p = (100 - 2 * m) / n; x = (pt.X - m) / p; y = (pt.Y - m) / p; inside = (x > -.01) & (x < n + .01) & (y > -.01) & (y < n + .01); fx = np.abs(x - np.round(x)) * p; fy = np.abs(y - np.round(y)) * p
    def bar(D, hw, z, g=.34): return np.where(D < hw, z - 1.1 * smooth(hw - 1.0, hw, D) - g * np.exp(-(D / .28) ** 2) - .22 * np.exp(-((D - hw * .62) / .16) ** 2), -9)
    s2 = np.sqrt(.5); u, v = (x + y), (x - y); du = np.abs(u - 2 * np.round(u / 2)) * p * s2; dv = np.abs(v - 2 * np.round(v / 2)) * p * s2; k = (np.floor(x) + np.floor(y)) % 2   # diagonals through alternate nodes: diamonds within squares
    over = np.where(((np.round(u / 2) + np.round(v / 2)) % 2) == 0, .55, -.55); bump = np.exp(-(np.maximum(du, dv) / 2.2) ** 2)
    H = np.maximum(np.maximum(bar(fx, 1.55, 6.6), bar(fy, 1.55, 6.6)), np.maximum(bar(du, 1.35, 6.4 ) + over * bump, bar(dv, 1.35, 6.4) - over * bump)); up(pt, H, inside)
    for i in range(n + 1):
        for j in range(n + 1):
            cx, cy = m + i * p, m + j * p
            if 0 < i < n and 0 < j < n: 
                if (i + j) % 2 == 0: up(pt, 6.7 + 0 * pt.X, np.hypot(pt.X - cx, pt.Y - cy) < 3.7); ring(pt, cx, cy, 3.5, .42, 6.6); blossom(pt, cx, cy, 3.5, 6.6, 8, 1, rise=.55)
                else: d = np.maximum(np.abs(pt.X - cx), np.abs(pt.Y - cy)); up(pt, 6.5 + 1.0 * np.clip((2.4 - d) / 1.7, 0, 1), d < 2.4); pt.balls([(cx, cy)], .75, .25)
    rim(pt, m, 7.6, .5); D = np.minimum(np.minimum(pt.X, 100 - pt.X), np.minimum(pt.Y, 100 - pt.Y)); pt.H -= (.3 * np.exp(-((D - 1.75) / .2) ** 2)).astype(F); pt.H = np.maximum(pt.H, .0).astype(F); return pt.H
def diaper(ppc):
    pt = Patch(-14, -14, 114, 114, ppc, 0.); p = 12.5; s2 = np.sqrt(.5); a = (pt.X + pt.Y) / 25; b = (pt.X - pt.Y) / 25 ; da = np.abs(a - .5 - np.round(a - .5)) * 25 * s2; db = np.abs(b - .5 - np.round(b - .5)) * 25 * s2; pt.H[:] = .5
    sw = np.where((np.round(a - .5) + np.round(b - .5)) % 2 == 0, .35, -.35) * np.exp(-(np.maximum(da, db) / 1.5) ** 2)
    rb = lambda D: np.where(D < 1.05, 2.5 - .7 * smooth(.6, 1.05, D) - .45 * np.exp(-(D / .22) ** 2), -9)
    pt.H = np.maximum(pt.H, np.maximum(rb(da) + sw, rb(db) - sw)).astype(F)
    for i in range(-1, 6):
        for j in range(-1, 6):
            for o in (0, 1):
                cx, cy = 25 * i + 12.5 * o, 25 * j + 12.5 * o; k = (i % 4) * 7 + (j % 4) * 3 + o; q = np.random.default_rng(400 + k).uniform(-1, 1, 4)
                if not (-9 < cx < 109 and -9 < cy < 109): continue
                if o == 0:
                    for t in range(4): petal(pt, cx, cy, 7.0, 9.8, .9, 1.0, 1, 1.0, bulge=1.1, seed=k * 9 + t, vein=.08, ang=90 * t + 1.2 * q[0])
                    for t in range(4): petal(pt, cx + 1.4 * np.cos((t + .5) * np.pi / 2), cy + 1.4 * np.sin((t + .5) * np.pi / 2), 4.0, 5.2, 1.6, .7, 1, .8, bulge=.7, seed=k * 9 + t + 5, vein=.05, ang=90 * t + 45 + 1.2 * q[1])
                    pt.balls([(cx, cy)], 1.7, z=[2.3]); pt.balls([(cx + .95 * np.cos(t), cy + .95 * np.sin(t)) for t in np.arange(6) * 1.047], .34, .4); pt.balls([(cx, cy)], .4, .4)
                else: blossom(pt, cx, cy, 7.4 + .15 * q[2], 1.1, 8, 2, rise=.95, rot=22.5)
    for i in range(-1, 9):
        for j in range(-1, 9):
            if (i + j) % 2: c = (12.5 * i, 12.5 * j); pt.balls([c], 1.75, z=[1.9], squash=.9); pt.balls([(c[0] + 1.0 * np.cos(t), c[1] + 1.0 * np.sin(t)) for t in np.arange(5) * 1.2566 + .3], .42, .35)
    e = int(round(14 * ppc)); n = int(round(100 * ppc)); return pt.H[e:e + n, e:e + n]
def niche(ppc):
    pt = Patch(-50, 0, 50, 100, ppc, 0.); X_, Y_ = pt.X, pt.Y; ax = np.abs(X_)
    # wall plane, stepped back round the niche
    up(pt, 2.2 + 0 * X_, (ax > 21.5) | (Y_ > 63)); up(pt, 1.4 - .0 * X_, (ax > 20.0) & (Y_ < 64))
    course(pt, 0, 45.4, [(0, 4.4), (4.2, 4.4), (4.4, 3.8), (5.2, 3.8), (5.6, 3.2), (6.4, 4.0), (7.6, 4.5), (8.8, 4.2), (9.6, 3.2), (9.8, 2.8), (12.6, 2.8), (12.8, 4.0), (14.6, 4.0), (14.9, 3.4), (15.2, 2.4)])
    x = np.arange(-24, 25) * 1.95; pt.balls(np.stack([x, np.full(49, 11.2)], 1), .78, z=np.full(49, 2.8))
    for i in range(-11, 12): petal(pt, i * 4.1, 3.7, 3.7, 3.3, 4.2, .1, -1, .3, bulge=.45, seed=i + 40, vein=.0)
    for cx in (-31.5, 31.5):
        course(pt, cx, 4.6, [(15, 5.0), (19.0, 5.0), (19.3, 4.6), (20.0, 5.4), (20.9, 5.4), (21.2, 4.4)], .5, 2.2)
        d = np.abs(X_ - cx); up(pt, 4.6 - .5 * smooth(3.0, 3.5, d) - .5 * np.exp(-((d - 2.2) / .2) ** 2), (d < 3.5) & (Y_ > 21) & (Y_ < 34)); blossom(pt, cx, 27.5, 2.6, 4.2, 8, 1, rise=.5); pt.balls([(cx, 23.4), (cx, 31.6)], .7, z=[4.4, 4.4])
        lathe(pt, cx, [(33.6, 3.5), (34.6, 3.7), (35.4, 3.1), (36.6, 3.0), (44, 2.9), (45, 3.3), (45.8, 3.3), (46.2, 2.8), (48.6, 2.9), (51.2, 4.5), (53.4, 4.5), (55, 3.0), (55.6, 2.7), (56.2, 3.0), (57.2, 4.7), (58.6, 5.4), (59.8, 5.0), (60.4, 3.4)], 2.0, .85, 6, .22)
        for yy in (35.0, 45.4, 52.3): t = np.linspace(-1, 1, 13) * .92; r = 3.6 if yy < 50 else 4.6; pt.balls(np.stack([cx + r * np.sin(t * 1.5), np.full(13, yy)], 1), .36, z=2.0 + .85 * r * np.cos(t * 1.5))
        for s in (-1, 0, 1): t = np.linspace(-1, 1, 30); P = np.stack([cx + s * 1.9 + t * .95, 43.6 - 3.4 * (1 - t * t)], 1); pt.beads(P, .26, 1.05, .4)
        course(pt, cx, 4.2, [(60.2, 4.4), (60.8, 5.4), (62.8, 5.6), (63.0, 5.0)], .7, 2.2); b = Sdf(); b.group(.5); b.box((cx, 64.6, 3.4), (8.0, 1.5, 2.4), .6).ell((cx - 7.4, 63.8, 3.4), (1.7, 1.7, 2.3)).ell((cx + 7.4, 63.8, 3.4), (1.7, 1.7, 2.3)); pt.sdf(b); [ring(pt, cx + s * 7.4, 63.8, 1.05, .22, 5.3) for s in (-1, 1)]
    # cusped arch on makara-less springers, over the recess
    th = np.linspace(0, np.pi, 240); ro = 19.4; cus = lambda r: np.stack([r * np.cos(th), 46.5 + r * .82 * np.sin(th)], 1); A = pt.poly(np.vstack([cus(15.6 + 2.9 * np.abs(np.sin(th * 3.5)) ** .6), [(-15.6, 46.4), (-17.6, 45.4), (-17.6, 16), (17.6, 16), (17.6, 45.4), (15.6, 46.4)]])); O = pt.poly(np.vstack([cus(21.4), [(-21.4, 16), (21.4, 16)]])); up(pt, 3.6 - .5 * (1 - smooth(0, .5, A)) - .4 * np.exp(-((A - 1.3) / .22) ** 2), (A > 0) & (O < 0) & (Y_ > 15)); pt.beads(cus(20.4), .5, 1.05, .15, spline_=False)
    for k in range(9): t = np.pi * (k + .5) / 9; lobe(pt, 21.4 * np.cos(t), 46.5 + 17.6 * np.sin(t), np.degrees(t) - (22 if t < 1.5 else -22) * (k != 4), 4.6, .95, 2.3, 3.4, (55 if t < np.pi / 2 else -55) * (k != 4), 3)
    # eave: a double-curved kapota with three blind horseshoe windows
    course(pt, 0, 40.0, [(66.0, 4.4), (66.6, 7.0), (67.4, 7.2), (69.0, 6.6), (71.0, 5.4), (72.8, 3.8), (73.4, 3.2), (73.6, 4.0), (74.8, 4.0), (75.0, 2.4)], .62, 2.2); pt.balls(np.stack([np.arange(-20, 21) * 2.08, np.full(41, 66.0)], 1), .62, z=np.full(41, 6.3))
    def kudu(x, y, s, z):
        ring(pt, x, y, 2.6 * s, .75 * s, z); up(pt, z - .5 + 0 * X_, np.hypot(X_ - x, Y_ - y) < 2.3 * s); pt.balls([(x, y)], 1.2 * s, z=[z - .2]); lobe(pt, x, y + 2.7 * s, 90, 2.8 * s, .8 * s, z + .2, z + .4, 0, 2, False)
        for q in (-1, 1): lobe(pt, x + q * 2.2 * s, y - 1.6 * s, 90 - q * 70, 2.6 * s, .6 * s, z, z + .3, q * 80, 2)
    for x in (-26, 0, 26): kudu(x, 69.8, 1.0, 6.0)
    # little tower: three receding storeys, ribbed dome, kalasha
    for hw, y, z in ((26, 75, 4.6), (18.5, 80.6, 4.4), (11.5, 86.0, 4.2)):
        course(pt, 0, hw - 3.0, [(y, 3.2), (y + 2.6, 3.2), (y + 2.7, 2.4)], .5, 2.2); xs = np.arange(-hw + 5, hw - 4, 3.3); xs -= xs.mean()
        for q in xs: up(pt, 4.3 + 0 * X_, (np.abs(X_ - q) < .5) & (Y_ > y) & (Y_ < y + 2.6))
        course(pt, 0, hw - 3.0, [(y + 2.5, 3.6), (y + 3.0, z + 1.0), (y + 3.8, z + .8), (y + 5.2, z - .7), (y + 5.6, 3.0), (y + 5.9, 2.4)], .8, 2.2); [kudu(q, y + 4.1, .52, z + .5) for q in ((-hw * .62, 0, hw * .62) if hw > 12 else (0,))]
    lathe(pt, 0, [(90.4, 5.0), (90.9, 6.0), (91.8, 5.9), (92.8, 4.6), (93.4, 2.4), (93.8, 1.3)], 2.0, .75, 9, .3); lathe(pt, 0, [(93.6, 1.0), (94.4, 1.9), (95.2, 1.3), (95.8, .6), (97.2, .2)], 2.4, .8)
    for s in (-1, 1): acanthus(pt, [(s * 41.5, 76), (s * 38, 82), (s * 31, 86.5), (s * 27, 92.5), (s * 31.5, 96)], 8.0, 2.2, 3.0, 7); acanthus(pt, [(s * 25, 86.6), (s * 21, 90), (s * 15, 92.8), (s * 13.4, 96.6)], 5.4, 2.3, 2.8, 5)
    # purna-ghata: the vase of plenty, lotuses rising, foliage pouring over the shoulder
    v = pt.like(); lathe(v, 0, [(15.0, 6.6), (16.2, 7.0), (17.0, 4.6), (17.8, 4.0), (19.4, 6.4), (22.6, 10.0), (26.0, 11.2), (29.4, 9.8), (31.4, 6.4), (32.2, 5.4), (34.0, 5.6), (35.0, 7.4), (35.8, 7.2)], .8, .62); t = np.linspace(-1, 1, 23)
    v.balls(np.stack([11.2 * np.sin(t * 1.45), np.full(23, 25.9)], 1), .62, z=.8 + .62 * 11.2 * np.cos(t * 1.45)); [v.tube([(-10.6, 25.9 + o), (0, 25.9 + o - .25), (10.6, 25.9 + o)], .3, .2) for o in (1.3, -1.3)]
    for i in range(-3, 4): petal(v, i * 2.75 * (1 - .05 * abs(i)), 23.8, 3.2, 5.4, 6.4 - .42 * i * i, -.7, -1, .5, bulge=.6, seed=i + 90, vein=.05)
    for s in (-1, 1): P = np.stack([s * np.linspace(1.4, 8.2, 24), 30.6 - 3.0 * np.sin(np.linspace(0, np.pi, 24))], 1); v.beads(P, .36, 1.05, .35)
    pt.add(v.H); st = pt.like()
    for q, l_, z, a_ in ((-9.8, 47.6, 2.4, 112), (9.8, 47.6, 2.4, 68), (0, 51.6, 2.8, 90), (-4.8, 43.2, 3.4, 104), (4.8, 43.2, 3.4, 76)): ribbon(st, [(q * .25, 35.4), (q * .7, 39), (q, l_ - 3)], [.6, .55, .5], [2.6, 2.6, z], ridges=2, dome=.9, depth=.12); (blossom(st, q, l_, 5.2, z - .4, 9, 2, rise=.9) if abs(q) < 1 else bud(st, q, l_ - 3.2, a_, 6.4 if abs(q) > 6 else 5.2, z - .8))
    for s in (-1, 1): acanthus(st, [(s * 3, 35.6), (s * 8.6, 38.0), (s * 13.6, 35.6), (s * 15.0, 30.0), (s * 13.4, 25.6)], 5.4, 2.6, 3.2, 6); acanthus(st, [(s * 11.0, 17.0), (s * 14.4, 18.4), (s * 15.6, 22.0)], 3.4, .8, 1.4, 4)
    pt.add(st.H); rim(pt, 2.4, 5.6, .5, -50, 50, 0, 100); return pt.H
def build(ppc=10.24):
    n = int(round(100 * ppc)); H = np.zeros((n, 4 * n), F)
    for i, f in enumerate((medallion, jali, diaper, niche)): H[:, i * n:(i + 1) * n] = f(ppc)
    return np.maximum(H, 0)
