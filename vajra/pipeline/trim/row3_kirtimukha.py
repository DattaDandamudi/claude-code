"""Row 3: kirtimukha, the face of glory. Five masks, pearl and flower swags pouring from the open mouths. 400 x 50 cm."""
from carve import *
from flora import *
P_ = 80.

def mirror(pt):
    """Copy the right half onto the left about x = 0 (patch must be symmetric in x)."""
    h = pt.w // 2; pt.H[:, :h] = np.maximum(pt.H[:, :h], pt.H[:, ::-1][:, :h]) if False else pt.H[:, ::-1][:, :h]; return pt
def mask(v):
    q = np.random.default_rng(60 + v).uniform(-1, 1, 12); pt = Patch(-40, 0, 40, 50); pt.H[:] = -1e6
    # mane: two ranks of flame curls fanning from ear to crown, all rolling outward
    mn = Patch(-40, 0, 40, 50)
    for rank, (r0, n, L_, w, z) in enumerate([(13.0, 9, 9.6, 1.9, .6), (11.4, 8, 7.2, 1.7, 2.0)]):
        for i in range(n):
            a = np.radians(-24 + (112 if rank == 0 else 104) * (i + .5 * rank) / (n - 1)); x, y = r0 * 1.10 * np.cos(a), 27.0 + r0 * 1.0 * np.sin(a)
            if y > 45: continue
            lobe(mn, x, y, np.degrees(a) + 18, L_ * (1 - .12 * (i % 2)), w, z, z + 1.7, -88 - 10 * q[i % 12] if i < n - 1 else -50, 4)
    mn.H = np.maximum(mn.H, mn.H[:, ::-1]); pt.add(mn.H)
    f = Sdf(); f.mirror_x = 0; f.group(3.2)
    f.ell((0, 28.5, .2), (13.2, 12.6, 5.0), name='face').ell((8.0, 21.8, 2.4), (5.6, 5.0, 3.7), name='cheek').ell((0, 21.6, 3.2), (7.0, 4.0, 3.6), name='muzzle').ell((6.4, 34.4, 3.4), (7.2, 3.0, 3.6), rz=27, name='brow')
    f.group(1.3, 1.6); f.stroke([(0, 33.0, 4.2), (0, 29.5, 5.6), (0, 25.6, 6.6), (0, 23.8, 6.8)], [1.5, 1.7, 2.6, 2.8], name='nose').ell((3.4, 24.0, 5.9), (2.6, 1.9, 2.2), rz=28, name='nose')
    f.group(.5, .5, True); f.ell((2.9, 22.9, 8.2), (1.25, .75, 1.7), rz=30)                           # nostrils
    f.group(.4, .9, True); f.ell((6.6, 29.2, 6.9), (3.7, 3.0, 2.6), rz=10)                           # sockets
    f.group(.4, .15); f.ell((6.6, 29.2, 4.0), (3.1, 2.75, 3.2), name='eye')
    f.group(.35, .35); f.stroke([(2.9, 27.6, 6.0), (4.0, 29.4, 6.9), (6.6, 31.3, 7.1), (9.8, 31.3, 6.0), (11.6, 29.2, 4.9)], [.5, .9, 1.05, .85, .4], name='lid').stroke([(3.1, 28.2, 5.7), (4.8, 26.8, 6.4), (7.4, 26.5, 6.3), (10.2, 27.6, 5.3)], [.45, .6, .6, .4], name='lid').stroke([(3.6, 26.8, 5.9), (5.4, 25.4, 6.3), (8.4, 25.2, 5.9), (11.0, 26.8, 4.6)], [.3, .5, .5, .3], name='lid')
    # wide upper lip whose corners roll up into spirals; no lower jaw
    lipc = [(0, 18.5, 6.7), (3.2, 19.3, 6.5), (6.6, 19.5, 5.9), (9.6, 18.0, 5.3), (12.0, 15.2, 4.8), (14.6, 13.6, 4.5), (17.4, 14.6, 4.2), (18.2, 17.4, 4.0), (16.2, 18.9, 4.0), (14.8, 17.6, 4.2), (15.8, 16.6, 4.4)]
    f.group(.7, .8); f.stroke(lipc, [1.2, 1.2, 1.2, 1.25, 1.25, 1.15, 1.0, .85, .7, .6, .7], n=64, name='lip')
    f.group(.5, .5); f.stroke([(1.2, 20.6, 7.2), (4.4, 21.6, 7.1), (8.0, 21.4, 6.4), (11.0, 19.0, 5.6), (13.4, 17.0, 4.9)], [.4, .75, .8, .65, .2], name='mous').stroke([(4.6, 24.6, 6.4), (7.0, 24.9, 6.2), (10.4, 23.2, 5.7), (12.8, 20.0, 5.0)], [.3, .7, .75, .2], name='mous')
    li = spline(np.array(lipc)[:, :2], 200)
    for i in range(5): xt = .92 + 1.62 * i; f.group(.10, .1); f.box((xt, li[np.argmin(np.abs(li[:120, 0] - xt)), 1] - 1.95, 5.2 - .3 * i), (.72, 1.25, .8), .42, name='tooth')
    f.group(.3, .3); f.stroke([(9.4, 17.6, 4.9), (9.9, 14.2, 5.6), (11.0, 11.0, 5.6), (13.2, 8.6, 5.0)], [1.35, 1.15, .8, .12], name='fang')
    # horns
    f.group(.3, .9); hp = [(5.0, 37.6, 4.2), (7.2, 41.6, 4.8), (11.6, 44.8, 4.9), (16.4, 45.2, 4.6), (19.0, 42.4, 4.4), (17.4, 40.2, 4.4), (15.8, 41.4, 4.4)]; f.stroke(hp, [2.1, 1.85, 1.5, 1.2, .9, .65, .5], n=60, name='horn')
    hs = spline(hp, 100)
    for k in range(6, 74, 7): f.stroke([hs[k], hs[k + 1]], np.interp(k, [0, 25, 45, 65, 80], [2.35, 2.1, 1.75, 1.4, 1.1]), n=2, name='hring')
    # ears
    f.group(.8, .8); f.ell((15.2, 31.6, 2.6), (3.6, 1.9, 1.3), rz=38, name='ear')
    pt.sdf(f, .5)
    pt.engrave([(13.0, 29.8), (15.2, 31.8), (17.6, 34.2)], .8, .7)
    # snout wrinkles, cheek grooves, eye detail
    for k in range(4): y = 31.6 - k * 1.55; w = 1.5 + .35 * k; pt.engrave([(-w - 1, y - 1.0), (-w * .4, y + .1), (0, y + .3), (w * .4, y + .1), (w + 1, y - 1.0)], .34, .42)
    pt.engrave([(0, 32.8), (0, 36)], .3, .3)
    for s in (1, -1): pt.engrave([(s * 12.4, 27.0), (s * 14.0, 24.4), (s * 12.9, 21.6), (s * 10.9, 22.6), (s * 11.7, 24.2)], .34, .42)
    for s in (1, -1):
        c = (s * 6.3, 29.0); pt.tube([(c[0] + 1.55 * np.cos(a), c[1] + 1.55 * np.sin(a)) for a in np.linspace(0, 2 * np.pi, 40)], .16, .1, spline_=False); pt.balls([c], .62, sub=True, lift=.55); pt.balls([(c[0] - .4, c[1] + .45)], .22, z=[pt.z([(c[0] + 1.0, c[1])])[0] - .1])
        # flame brows with combed hair
        ribbon(pt, [(s * 1.5, 30.2), (s * 3.6, 32.6), (s * 7.6, 34.9), (s * 12.0, 35.4), (s * 15.6, 37.4), (s * 16.2, 40.2), (s * 14.4, 40.6)], [.7, 1.45, 1.7, 1.4, 1.0, .7, .4], [7.4, 7.2, 6.8, 5.2, 4.4, 4.2, 4.2], ridges=4, dome=.75, depth=.3)
        for i in range(5): x, y = spline([(3.4, 33.6), (7.4, 36.0), (11.4, 36.6)], 5)[i]; lobe(pt, s * x, y - .3, 90 - s * (4 + 8 * i), 3.4 - .1 * i, .62, 5.4 - .3 * i, 5.9 - .3 * i, -s * 70, 2)
        for i in range(3): pt.balls([(s * (4.0 + 1.7 * i), 21.9 - .25 * i - .4 * (i == 1))], .2, sub=True, lift=.4)      # whisker pits
        # beard lobes below the cheek
        for i, (x, y, a) in enumerate([(12.6, 21.0, -40), (13.4, 24.0, -20), (13.0, 27.0, -4)]): lobe(pt, s * x, y, a if s > 0 else 180 - a, 9.4 - .5 * i, 1.6, 1.2, 2.8, s * 80, 4)
    # crown: jewel in a beaded drop, flame finial
    d = np.linspace(0, 2 * np.pi, 60); dx, dy = 2.6 * np.sin(d) * np.sin(d / 2) ** .7 * 1.15, 40.0 - 3.2 * np.cos(d); g = Sdf(); g.group(.3); g.ell((0, 39.6, 4.4), (3.1, 4.4, 1.6)).ell((0, 45.0, 3.2), (1.6, 3.4, 1.3)); pt.sdf(g, .4)
    pt.beads(np.stack([2.5 * np.cos(d), 39.4 + 3.5 * np.sin(d)], 1), .38, 1.08, .3); j = Sdf(); j.group(.1); j.ell((0, 39.2, 5.7), (1.25, 1.9, 1.0)); pt.sdf(j)
    for s in (1, -1): lobe(pt, s * .8, 43.0, 90 - s * 34, 4.6, .9, 4.0, 4.6, -s * 70, 3)
    ribbon(pt, [(0, 42.4), (0, 45), (0, 48.6)], [1.0, 1.5, .1], [4.4, 4.6, 4.2], ridges=2, dome=.7)
    pt.beads([(-11.6, 35.6 + 1.6), (-6, 38.4), (-3, 37.4)], .001) if False else None
    return pt
def pearls(pt, a, b, sag, r, z0, z1, gap=1.03, hang=None):
    t = np.linspace(0, 1, 80); x = a[0] + (b[0] - a[0]) * t; y = a[1] + (b[1] - a[1]) * t - sag * (1 - (2 * t - 1) ** 2); d = np.r_[0, np.cumsum(np.hypot(np.diff(x), np.diff(y)))]; n = int(d[-1] / (2 * r * gap)); u = (np.arange(n) + .5) / n * d[-1]; X_, Y_ = np.interp(u, d, x), np.interp(u, d, y); pt.balls(np.stack([X_, Y_], 1), r, z=z1 + (z0 - z1) * (2 * u / d[-1] - 1) ** 2); return np.stack([X_, Y_], 1)
def tassel(pt, x, y, s, z):
    pt.balls([(x, y)], .8 * s, z=[z]); pt.balls([(x, y - 1.1 * s)], .55 * s, z=[z]); g = Sdf(); g.group(.2); g.stroke([(x, y - 1.6 * s, z), (x, y - 3.0 * s, z + .1), (x, y - 6.2 * s, z)], [.55 * s, 1.0 * s, 1.3 * s]); q = pt.like(); q.sdf(g)
    for k in range(-3, 4): q.engrave([(x + k * .16 * s, y - 2.2 * s), (x + k * .30 * s, y - 4.4 * s), (x + k * .40 * s, y - 7.6 * s)], .17 * s, .24 * s, ends=False)
    q.tube([(x - .8 * s, y - 2.5 * s), (x, y - 2.7 * s), (x + .8 * s, y - 2.5 * s)], .24 * s, .3); pt.add(q.H)
def swag(v):
    """From mouth centre at x=0 to the next at x=80."""
    pt = Patch(-6, 0, 86, 50)
    # flowers bound into a thick garland, pearls above and below it
    pearls(pt, (4.0, 15.6), (76.0, 15.6), -1.5 * 0 + 4.6, .62, 4.2, 1.6); pearls(pt, (6.2, 15.4), (73.8, 15.4), 1.2, .55, 3.6, 1.4) if False else None
    t = np.linspace(0, 1, 200); x = 3.4 + 73.2 * t; y = 15.4 - 9.0 * (1 - (2 * t - 1) ** 2); z = 1.2 + 2.6 * (2 * t - 1) ** 2
    g = Sdf(); g.group(.2); g.stroke(np.stack([x, y, z], 1)[::4], np.interp(np.linspace(0, 1, 50), [0, .5, 1], [1.15, 1.95, 1.15]), n=50); q = pt.like(); q.sdf(g); D, S, T = q.dist(np.stack([x, y], 1), 3); Lt = S.max(); r = np.interp(S / Lt, [0, .5, 1], [1.25, 2.1, 1.25])
    pt.add(q.H); P = spline(np.stack([x, y], 1), 400); N = frame(P); d = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]
    for j in range(int(d[-1] / 1.9)):   # marigolds, three across, staggered
        k = np.searchsorted(d, (j + .5) * 1.9); k = min(k, 399); R = np.interp(k / 399, [0, .5, 1], [1.25, 2.1, 1.25]); zc = np.interp(k / 399, [0, .5, 1], [3.8, 1.2, 3.8])
        for o in ((-.95, 0, .95) if j % 2 else (-.5, .5)):
            c = P[k] + N[k] * o * R * .9; zz = zc + R * np.sqrt(1 - min(.95, abs(o) * .9) ** 2) * 1.0; s_ = .62 + .28 * R / 2.1
            pt.balls([(c[0] + s_ * .78 * np.cos(a), c[1] + s_ * .78 * np.sin(a)) for a in np.arange(7) * 2 * np.pi / 7 + j], s_ * .5, z=[zz] * 7, squash=.7); pt.balls([c], s_ * .42, z=[zz + .25])
    pearls(pt, (2.6, 14.8), (77.4, 14.8), 13.0 - 1.6, .5, 3.6, 1.2)
    # knot, bell and ribbons at the lowest point
    from row1_elephants import bell
    pt.balls([(40, 7.0)], 2.2, z=[2.4], squash=.8); [pt.balls([(40 + 1.9 * np.cos(a), 7.0 + 1.9 * np.sin(a))], .5, z=[3.0]) for a in np.arange(12) * np.pi / 6]
    # hanging motif above: blossom on a chain with leaves to either side
    blossom(pt, 40, 34.0, 7.2, 1.0, 8, 2, rise=1.1, rot=22.5 * (v % 2)); pearls(pt, (40, 48.4), (40.001, 41.6), 0, .55, 1.4, 1.4); pearls(pt, (40, 26.6), (40.001, 19.4), 0, .5, 1.4, 1.4); bell(pt, 40, 17.0, 2.5, z=1.0)
    for s in (1, -1):
        leaf(pt, [(40 + s * 6.4, 34.6), (40 + s * 10.5, 36.0), (40 + s * 14.2, 39.6), (40 + s * 13.0, 44.4)], 5.6, .7, 1.2, 5); lobe(pt, 40 + s * 5.6, 38.8, 90 - s * 26, 8.2, 1.3, .9, 1.8, -s * 80, 3); lobe(pt, 40 + s * 4.6, 30.6, -90 + s * 40, 8.6, 1.4, .9, 1.7, s * 90, 3); lobe(pt, 40 + s * 2.6, 28.6, -90 + s * 14, 7.0, 1.2, .7, 1.4, s * 60, 3)
    return pt
def pour(pt):
    """Strands and foliage falling straight from the mouth, over the lip shadow."""
    for i in range(-3, 4):
        x0 = i * 1.5; L_ = 9.6 - abs(i) * 1.7; pearls(pt, (x0, 15.6), (x0 * 1.35, 15.4 - L_), 0, .56, 5.0, 3.4, 1.0)
        if abs(i) in (1, 3): pt.balls([(x0 * 1.35, 15.4 - L_ - .9)], .85, z=[3.2])
    tassel(pt, 0, 5.4, .62, 3.6); return pt
def build(ppc=10.24):
    H = np.zeros((int(50 * ppc), int(400 * ppc)), F)
    for i in range(5): blit(H, swag(i), P_ * i + 40)
    for i in range(5): m = mask(i); pour(m); blit(H, m, P_ * i + 40)
    return H
