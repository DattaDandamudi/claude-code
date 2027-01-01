"""Row 2: lata, a creeper rolling through eight coils, each holding something else: lotus, parrots, leaves, buds. 400 x 50 cm."""
from carve import *
from flora import *

def parrot(pt, x, y, s, f=1, ang=20, z=1.6, look=1, eat=False):
    """Parakeet in profile; f=1 faces +X, ang tips the body up, look=-1 turns the head back."""
    a = np.radians(ang); R = lambda u, v: (x + f * (u * np.cos(a) - v * np.sin(a)) * s, y + (u * np.sin(a) + v * np.cos(a)) * s); D = lambda d: d + ang if f > 0 else 180 - d - ang
    t = pt.like()
    for i in range(5): feather(t, *R(-3.4, .5 - .45 * i), D(182 + 5 * i), (10.5 - 1.5 * i) * s, .95 * s, z + .5 + .22 * i, z - .3 + .22 * i, f * (6 - 2 * i), barbs=.8)
    pt.add(t.H); g = Sdf(); g.group(1.4 * s); g.ell((*R(0, 0), z), (4.6 * s, 3.1 * s, 2.7 * s), rz=f * ang).ell((*R(2.2, .9), z + .2 * s), (3.1 * s, 2.9 * s, 2.6 * s))
    hx, hy = (5.4, 4.3) if look > 0 else (3.2, 5.0); g.group(1.0 * s, 1.5 * s); g.ell((*R(hx, hy), z + .9 * s), (2.35 * s, 2.15 * s, 2.0 * s)); L_ = f * look
    hp = R(hx, hy); B = lambda u, v: (hp[0] + L_ * u * s, hp[1] + v * s); g.group(.2 * s, .3 * s); g.stroke([(*B(1.5, .5), z + 1.0 * s), (*B(2.9, .3), z + 1.2 * s), (*B(3.6, -.8), z + 1.2 * s), (*B(3.2, -1.9), z + 1.1 * s)], [1.15 * s, .95 * s, .6 * s, .12 * s]).group(.2 * s, .1).stroke([(*B(1.4, -1.0), z + 1.0 * s), (*B(2.5, -1.35), z + 1.0 * s)], [.7 * s, .35 * s])
    for k in (.2, 1.5): g.group(.3 * s, .5 * s); q = R(.6 + k, -2.6); g.stroke([(*q, z), (q[0] + .1, q[1] - 1.7 * s, z + .3)], [.75 * s, .45 * s]); [g.stroke([(q[0] + .1, q[1] - 1.7 * s, z + .3), (q[0] + d * .8 * s, q[1] - 2.3 * s, z + .5)], [.38 * s, .28 * s], n=3) for d in (-1, .2, 1.2)]
    b = pt.like(); b.sdf(g); b.balls([B(.55, .5)], .42 * s, .2); b.tube([(B(.55, .5)[0] + .72 * s * np.cos(q), B(.55, .5)[1] + .72 * s * np.sin(q)) for q in np.linspace(0, 6.283, 24)], .15 * s, .25, spline_=False); b.engrave([B(1.3, .9), B(1.6, -.4), B(1.2, -1.6)], .18 * s, .25 * s)
    nk = [R(hx - 2.2, hy - 1.0), R(hx - .4, hy - 2.4), R(hx + 1.7, hy - 2.1)]; [b.tube([(p[0], p[1] - o * s) for p in nk], .24 * s, .3) for o in (0, .7)]
    w = b.like(); sx, sy = R(2.7, 1.6)
    for i in range(6): u = i / 5; q = R(1.4 - .5 * u, 1.7 - 3.1 * u); feather(w, *q, D(178 + 6 * u), (8.4 - 3.4 * u) * s, .85 * s, z + 2.9 * s + .08 * i, z + 1.6 * s, f * -8, barbs=.8)
    for i in range(5): u = i / 4; q = R(2.7 - .4 * u, 1.8 - 3.0 * u); feather(w, *q, D(182 + 8 * u), 3.7 * s, .8 * s, z + 3.2 * s + .08 * i, z + 2.8 * s, f * -8, barbs=.8)
    b.add(w.H); pt.add(b.H)
    if eat: q = B(3.3, -2.8); pt.balls([q], 1.35 * s, z=[z + 1.0]); pt.balls([(q[0] + .75 * s * np.cos(a_), q[1] + .75 * s * np.sin(a_)) for a_ in np.arange(6) * 1.047], .38 * s, .4)

def coil(i):
    up = 1 if i % 2 == 0 else -1; q = np.random.default_rng(20 + i).uniform(-1, 1, 10); pt = Patch(-32, 0, 32, 50); Y = lambda y: 25 + up * (y - 25); fy = lambda P: np.stack([np.asarray(P)[:, 0], Y(np.asarray(P)[:, 1])], 1); A = lambda a: up * a
    c = (0, 21.0); n = 60; u = np.linspace(0, 1, n); a = np.radians(38 - 372 * u); r = 18.4 - 8.6 * u ** .9; B = fy(np.stack([c[0] + r * np.cos(a) * 1.05, c[1] + r * np.sin(a) * (1 - .06 * u)], 1))
    L_ = pt.like(); N = frame(B); T = np.degrees(np.arctan2(*np.gradient(B, axis=0).T[::-1]))
    # foliage breaking outward from the coil, hooked along its travel, and small curls inward
    acanthus(L_, B[3:52], 6.6, .5, 1.0, 9, sides=(up,), sweep=.9, env=[(0, .55), (.12, .9), (.4, 1.0), (.75, .72), (1, .45)], rib=False)
    acanthus(L_, B[10:57], 4.6, .7, 1.2, 8, sides=(-up,), sweep=.9, env=[(0, .4), (.2, .9), (.5, 1.0), (.85, .7), (1, .4)], rib=False, drill=False, tip=False)
    pt.add(L_.H); ribbon(pt, B, [1.45, 1.5, 1.35, 1.15, .95, .8], [1.0, 1.7, 2.0, 2.2, 2.3, 2.4], ridges=3, dome=.85, depth=.26)
    m = i % 8; cx, cy = c[0], Y(c[1]); G = lambda *q: [B[-6], B[-1]] + [(cx + a_, cy + up * b_) for a_, b_ in q]; stem = lambda q, w1=.8, z1=2.4: ribbon(pt, q, [.8, .8, w1], [2.4, 2.3, z1], ridges=3, dome=.85, depth=.26)
    if m == 0: stem(G((7.0, -4.6), (0, -4.0)), .7, 1.4); blossom(pt, cx, cy, 9.4, 1.6, 10, 2, rise=1.15)
    elif m in (1, 5, 7):
        acanthus(pt, G((8.0, -1.8), (4.4, -5.4), (.4, -5.8))[1:], 3.6, 1.2, 2.0, 4)
        if m == 1: parrot(pt, cx - 2.6, cy - 4.0, 1.34, 1, 30, 1.6, eat=True)
        elif m == 5: parrot(pt, cx + .8, cy - 4.2, 1.34, -1, 34, 1.6, look=-1)
        else: parrot(pt, cx - 4.8, cy - 5.6, .94, 1, 40, 1.4); parrot(pt, cx + 4.6, cy - 5.8, .94, -1, 40, 2.0)
    elif m == 2: acanthus(pt, G((7.4, -5.4), (1.0, -7.8), (-5.2, -3.6), (-4.6, 2.8), (1.0, 3.6), (2.6, .2))[1:], 8.0, .9, 2.2, 8)
    elif m == 6: acanthus(pt, G((6.6, -5.0), (.4, -6.2), (-5.6, -1.0), (-4.0, 5.2), (2.2, 5.6), (3.0, 1.0))[1:], 7.6, .9, 2.2, 7); blossom(pt, cx - .6, cy + .4, 3.6, 2.4, 6, 1, rise=.8)
    elif m == 3:
        stem([(cx + 9, cy + 6), (cx + 7.6, cy - 4), (cx + 3, cy - 7.4), (cx, cy - 7)], .9, 2.0) if False else stem(G((6.0, -7.0), (0, -7.4 if up > 0 else 7.0)), .9, 1.6)
        for a_, l_ in ((52, 9.6), (128, 9.6), (90, 12.4)): bud(pt, cx + np.cos(np.radians(a_)) * 1.0, cy - 6.4 + np.sin(np.radians(a_)) * 1.0, a_, l_, 1.5 + .6 * (a_ == 90))
        lobe(pt, cx, cy - 6.4, 196, 8.0, 1.6, 1.6, 2.6, -80, 3); lobe(pt, cx, cy - 6.4, -16, 8.0, 1.6, 1.6, 2.6, 80, 3); pt.balls([(cx, cy - 6.6)], 1.6, z=[2.6])
    else: stem(G((7.0, -4.6), (0, -4.0)), .7, 1.4); blossom(pt, cx, cy, 9.6, 1.4, 7, 1, rise=1.0, rot=90); blossom(pt, cx, cy, 6.0, 2.0, 7, 2, rise=.8, rot=90 + 180 / 7)
    return pt
def build(ppc=10.24):
    W = Patch(0, 0, 400, 50, ppc, 0.); H = W.H; S = Patch(-60, 0, 460, 50, ppc); x = np.linspace(-60, 460, 521); y = 25 + 19.2 * np.sin(np.pi * x / 50); main = np.stack([x, y], 1)
    # leaves filling the triangles the vine leaves against the frame
    for i in range(-1, 10):
        up = 1 if i % 2 == 0 else -1; Y = lambda v: 25 + up * (v - 25); x0 = 50 * i; q = np.random.default_rng(70 + i % 8).uniform(-1, 1, 4)
        leaf(S, [(x0 + 3.6, Y(33.4)), (x0 + 1.0, Y(38.0)), (x0 - 3.2, Y(42.6)), (x0 - 10.6, Y(44.6))], 8.6, .4, 1.3, 6); lobe(S, x0 + 6.4, Y(38.0), up * 118, 8.6, 1.6, 1.0, 2.0, up * 62, 3)
        lobe(S, x0 + 2.0, Y(30.0), up * 150, 6.8, 1.35, 1.0, 2.0, up * -70, 3); acanthus(S, [(x0 + 12, Y(37.0)), (x0 + 13.6, Y(41.6)), (x0 + 9.6, Y(46.0)), (x0 + 3.4, Y(46.4))], 4.2, .4, 1.0, 5)
    for i in range(8): blit(H, coil(i), 50 * i + 25)
    P = ribbon(S, main, 1.95, 2.5, ridges=3, dome=.9, depth=.34, n=3000)
    # sheaths where each branch leaves the vine, and ring nodes between
    N = frame(P); D_ = np.degrees(np.arctan2(*np.gradient(P, axis=0).T[::-1]))
    for i in range(-1, 10):
        up = 1 if i % 2 == 0 else -1; k = np.argmin(np.abs(P[:, 0] - (50 * i + 39.5))); p = P[k]; th = D_[k]
        for o, w in ((-.9, .42), (0, .55), (.9, .42)): c = P[min(len(P) - 1, k + int(o * 6))]; nn = N[k]; S.tube([c + nn * 2.2, c, c - nn * 2.2], w, .35, spline_=False)
        lobe(S, *(p - up * N[k] * .8), th - up * 16, 7.4, 1.6, 3.2, 3.9, up * -50, 3); acanthus(S, [(x0_ := 50 * i + 41.0, 25 + up * 6.6), (x0_ + 5.4, 25 + up * 9.4), (x0_ + 9.4, 25 + up * 14.4), (x0_ + 6.6, 25 + up * 20.4)], 6.6, .6, 1.4, 5)
        k2 = np.argmin(np.abs(P[:, 0] - (50 * i + 12))); [S.tube([P[min(k2 + o, 2999)] + N[k2] * 2.1, P[min(k2 + o, 2999)], P[min(k2 + o, 2999)] - N[k2] * 2.1], .36, .35, spline_=False) for o in (-4, 4)]
    a, b = int(round(60 * ppc)), int(round(460 * ppc)); H = np.maximum(H, S.H[:, a:b]); return H.astype(F)
