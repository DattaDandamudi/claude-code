"""serpent_relief: Vritra coiled round three-horned Trikakud with the seven rivers locked inside. 6 x 4 x 0.5 m."""
from beast import *


def sculpt(h=.016):
    v = Vol((-3.02, -.02, -.27), (3.02, 4.02, .33), h); T = np.linspace; zb = -.10
    v.box((0, 2, -.185), (3, 2, .065), rd=.02)
    def fr(d, w, z, t=.06, r=.015):
        for c, hs in (((0, 4 - d, z), (3 - d + w, w, t)), ((0, d, z), (3 - d + w, w, t)), ((3 - d, 2, z), (w, 2 - d + w, t)), ((-3 + d, 2, z), (w, 2 - d + w, t))): v.box(c, hs, rd=r, k=.004)
    fr(.07, .065, -.045); fr(.035, .03, .0); fr(.335, .028, -.075); W_ = 3 - .235; H_ = 2 - .235                                      # border with a creeper between two fillets
    def vine(P, N=(0, 0, 1)): scroll(v, P, .017, k=.005, every=7, curl=.055, side=1)
    xs = T(-2.76, 2.76, 150); ys = T(.32, 3.68, 90)
    for y in (.235 - .02, 4 - .235 + .02): vine(np.stack([xs, y + .030 * np.sin(xs * 2 * pi / .46), 0 * xs + zb + .005], 1))
    for x in (-3 + .215, 3 - .215): vine(np.stack([x + .030 * np.sin(ys * 2 * pi / .46), ys, 0 * ys + zb + .005], 1))
    for x in (-1, 1):
        for y in (-1, 1): p = (x * (3 - .215), 2 + y * (2 - .215), zb + .01); v.box((p[0], p[1], zb - .01), (.10, .10, .035), rd=.01, k=.004); rosette(v, (p[0], p[1], zb + .025), (0, 0, 1), .095, petals=8, h=.03)
    # ---- the mountain: three horns, faceted in the old rock-pattern of stacked lozenges
    M = Vol((-2.45, .30, -.30), (2.45, 3.70, .46), h)
    horns = [spline([(0, .55, -.02, 1.02), (0, 1.20, .0, .74), (.0, 1.80, .0, .47), (.02, 2.35, .0, .25), (.05, 2.86, -.02, .05)], 30)] + [spline([(s * .95, .50, -.03, .80), (s * 1.12, 1.10, -.02, .56), (s * 1.33, 1.70, -.03, .34), (s * 1.53, 2.14, -.05, .215), (s * 1.70, 2.52, -.06, .125), (s * (1.74 - .03 * s), 2.84 + .07 * s, -.06, .065), (s * (1.66 - .03 * s), 3.08 + .07 * s, -.06, .018)], 40) for s in (-1, 1)]
    for q in horns: M.stroke(q[:, :3], q[:, 3], np.minimum(q[:, 3] * .42, .185), k=.07)
    M.field(lambda X, Y, Z: np.maximum(np.abs(X) - 2.02 + .55 * np.clip(Y - .4, 0, 9), np.maximum(np.abs(Y - .55) - .27, np.abs(Z) - .15)), (-2.4, .3, -.3), (2.4, 1.2, .4), .10)
    def rock(X, Y, Z):
        o = 0; 
        for a, (f, g, amp) in enumerate(((2.9, .0, .060), (6.1, .37, .026))):
            u = X * f + g + .28 * np.sin(Y * 1.9 + a) + .25 * np.sin(X * 1.3); w = Y * f * .62 + g; row = np.floor(w); p = (u + .5 * (row % 2)) % 1 - .5; q = w - row; o = o + amp * (1 - np.abs(p) * 1.55) * (.35 + .65 * (1 - q)) - amp * .55 * ss(.07, .0, .5 - np.abs(p))
        return (o - .03) * ss(3.0, 2.3, Y)
    M.push(rock); M.blur(.007); v.add(M, k=.03)
    # ---- the hollow where the rivers wait: a cave mouth, seven streams falling into one still pool
    cave = spline([(-1.06, .86), (-1.04, 1.24), (-.90, 1.58), (-.52, 1.88), (0, 2.02), (.52, 1.88), (.90, 1.58), (1.04, 1.24), (1.06, .86)], 60)
    v.extrude((0, 0, .26), cave, .25, rd=.03, k=.04, op=CUT); rim = np.column_stack([cave, np.interp(np.abs(cave[:, 0]), [0, .5, 1.], [.165, .155, .135])]); v.stroke(rim, .050, .05, k=.03, nb=5.5, ba=.35)
    for i in range(7):
        x = (i - 3) * .272; y1 = 1.93 - .095 * abs(i - 3) ** 1.45; y = T(y1, 1.02, 50); P = np.stack([x * (1 + .05 * np.sin(y * 3)) + .030 * np.sin(y * 7.5 + i * .9), y, 0 * y + .045 + .012 * np.sin(y * 9 + i)], 1); v.stroke(P, np.interp(y, [1., y1], [.115, .070]), .055, (0, 0, 1), k=.008, ng=4, ga=.42)
        for sg in (1, -1): snail(v, P[-1] + (sg * .060, -.005, .050), .056, (0, .1, 1), (0, 1, 0), flip=sg, h=.35, k=.006, button=False)
    def pool(X, Y, Z): return .022 * (.5 + .5 * np.cos((Y - .9) * 2 * pi / .066 + 1.6 * np.sin(X * 9))) * ss(1.03, .96, np.abs(X)) * (Y < 1.0) * (Y > .80)
    v.box((0, .90, .0), (1.03, .10, .07), rd=.03, k=.02); v.push(pool, (-1.05, .80, .0), (1.05, 1.0, .16))
    # ---- Vritra: the body passes before the mountain five times and behind it four
    C = Vol((-2.66, .30, -.42), (2.66, 3.60, .32), h); F0, BK = .104, -.34                            # z of the axis in front and behind
    P = [(-2.40, 1.02, -.02, .018), (-2.52, .84, .0, .05), (-2.38, .63, .04, .085), (-2.02, .56, .09, .120), (-1.2, .575, F0, .150), (0, .575, F0 + .01, .165), (1.2, .68, F0, .172), (1.98, .83, .09, .175), (2.20, 1.00, -.06, .175), (1.6, 1.16, BK, .175), (-1.4, 1.20, BK, .175), (-1.92, 1.28, -.06, .172), (-1.70, 1.43, .09, .172), (-.9, 1.42, F0 + .02, .172), (0, 1.445, F0 + .03, .172), (.9, 1.56, F0 + .01, .170), (1.56, 1.74, .08, .166), (1.74, 1.92, -.06, .164), (1.3, 2.02, BK, .160), (-.3, 2.00, BK, .158), (-.60, 2.06, -.10, .156), (-.40, 2.17, .09, .154), (.0, 2.17, F0 + .01, .152), (.36, 2.36, .07, .152), (.50, 2.54, -.12, .152), (.34, 2.74, -.26, .15), (.05, 2.92, -.22, .15), (.0, 3.1, -.16, .14)]
    P = spline(np.array(P), len(P) * 9); S = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(P[:, :3], axis=0), axis=1))]); C.stroke(P[:, :3], P[:, 3], P[:, 3] * .84, (0, 0, 1), k=.004)
    # scales: nearest point on the axis gives (along, around); rows of overlapping shields with a broad belly plate
    from scipy.spatial import cKDTree
    X, Y, Z = np.meshgrid(*[C.ax(a) for a in range(3)], indexing='ij'); near = np.abs(C.D) < .05; G = np.stack([X[near], Y[near], Z[near]], 1).astype(np.float32); Q = resample(P, .010); SQ = np.arange(len(Q)) * .010; Tn = np.gradient(Q[:, :3], axis=0); Tn /= np.linalg.norm(Tn, axis=1, keepdims=True); tr = cKDTree(Q[:, :3] * [1, 1, 1]); d, k = tr.query(G, workers=2); rel = G - Q[k, :3]; B = np.cross(np.array([0, 0, 1.]), Tn); B /= np.maximum(1e-6, np.linalg.norm(B, axis=1, keepdims=True)); u = (rel * B[k]).sum(1); w = rel[:, 2]; al = SQ[k] + (rel * Tn[k]).sum(1); th = np.arctan2(u, w) / (pi / 2); R_ = Q[k, 3]
    nr = 7.; a, b = th * nr / 2, al / (R_.mean() * .46); row = np.floor(b); p = (a + .5 * (row % 2)) % 1 - .5; q = b - row; rad = np.hypot(p * 1.05, (q - .25) * .78); sc = (1 - ss(.30, .50, rad)) * (.35 + .65 * q) ; plate = (th < -.52); pb = (al / (R_.mean() * .42)) % 1; sc = np.where(plate, .9 * ss(.0, .18, pb) * (1.0 - .6 * pb), sc); taper = np.clip(R_ / .2, .2, 1); D = C.D.copy(); D[near] -= (.020 * sc * taper).astype(F); C.D = D; del X, Y, Z
    v.add(C, k=.022)
    # ---- the head: a spread hood seen from the front, horns laid back, jaws parted on the swallowed light
    H = Vol((-1.1, 2.3, -.35), (1.1, 3.72, .75), h); hc = np.array([0, 3.10, .05]); hood = [(0, .50), (.24, .49), (.47, .38), (.60, .15), (.57, -.12), (.40, -.34), (.18, -.48), (0, -.52)]; hood = np.array(hood + [(-x, y) for x, y in hood[-2:0:-1]]); hood = spline([(x, y, 0) for x, y in hood] + [(0, .50, 0)], 60)[:-1, :2]
    H.extrude(hc + (0, 0, -.05), hood, .075, rd=.05, k=.05)
    for s in (1, -1):
        for t in (.16, .32, .47): H.stroke(spline([hc + (s * .06, -.50, .05), hc + (s * t * .95, -.10, .05), hc + (s * t * .80, .22, .04), hc + (s * t * .5, .40, .03)], 20), (.014, .020, .020, .010), k=.02, op=CUT)
    L = Loc(H, hc + (0, .02, .17), rot((1, 0, 0), 14), .26); m = lambda s, *P: np.array([[s * a, b, c] for a, b, c in P], float)
    L.ell((0, .10, -.10), (.80, .66, .75), .10); L.ell((0, -.10, .45), (.56, .36, .55), .18); L.ell((0, -.42, .55), (.46, .22, .55), .06, op=CUT); L.ell((0, -.74, .25), (.42, .13, .50), .08); L.stroke(spline([(0, -.58, .2), (0, -.55, .6), (0, -.66, .95)], 10), .07, .03, (0, 1, 0), k=.02)
    for s in (1, -1):
        L.stroke(spline(m(s, (.0, -.25, 1.0), (.30, -.28, .84), (.52, -.34, .45), (.62, -.48, .05)), 20), .055, k=.04); L.stroke(spline(m(s, (.0, -.68, .76), (.26, -.66, .62), (.42, -.62, .30), (.58, -.52, .05)), 20), .05, k=.04); L.stroke(spline(m(s, (.26, -.30, .80), (.27, -.48, .84), (.26, -.62, .80)), 10), T(.055, .01, 11), k=.01); L.ell((s * .17, .02, .95), (.05, .04, .06), .02, op=CUT)
        e = np.array([s * .47, .12, .40]); n = unit([s * .6, .25, .8]); L.ell(e, (.16, .125, .14), .01); F_ = frame(n); a = T(0, 2 * pi, 30); L.stroke(e + (np.cos(a) * .19)[:, None] * F_[:, 0] + (np.sin(a) * .15)[:, None] * F_[:, 1], .035, k=.015); L.stroke(spline(m(s, (.18, .26, .80), (.42, .36, .58), (.72, .34, .22), (.88, .44, -.10)), 20), T(.085, .04, 21), k=.04)
        L.stroke(spline(m(s, (.46, .60, .10), (.66, .98, -.05), (1.00, 1.22, -.12), (1.34, 1.18, -.12)), 24), T(.15, .03, 25), k=.05, nb=9, ba=.14); L.stroke(spline(m(s, (.0, -.62, .95), (.05 , -.75, 1.05), (.14, -.90, 1.05)), 8), T(.028, .012, 9), k=.01)
        for j, (x, y) in enumerate(((.68, -.02), (.72, -.30), (.62, -.56))): b = np.array([s * x, y, -.02]); L.lock(spline([b, b + (s * .22, -.02, -.08), b + (s * .42, -.10 - .05 * j, -.14), b + (s * .55, -.26 - .05 * j, -.16)], 14), .085, .07, k=.03, strands=2, taper=(.7, 1, .7, .08))
    for i, y in enumerate((.34, .50, .64)): L.ell((0, y, .62 - .22 * i), (.10 - .018 * i, .085, .08), .03)
    for y in np.arange(-.46, -.16, .062): H.stroke([hc + (-.13 - .1 * (y + .46), y, .055), hc + (0, y - .018, .075), hc + (.13 + .1 * (y + .46), y, .055)], .020, .016, k=.01)
    v.add(H.squash(.62, -.10), k=.02)
    for t in np.radians(np.arange(-128, 129, 11.6)):                                               # the hood burns with what it has swallowed
        d = np.array([math.sin(t), math.cos(t), 0]); n = np.array([d[1], -d[0], 0]) * np.sign(t + 1e-6); p = hc * [1, 1, 0] + [0, .0, zb + .01] + d * (.545 + .05 * abs(math.sin(t))); e = .16 * (.7 + .3 * math.cos(t)); Q = spline([p, p + d * e * .5 - n * .014, p + d * e + n * .035], 10); Q[:, 1] = np.minimum(Q[:, 1], 3.66); lock(v, Q, .050, .034, k=.006, strands=2, taper=(.9, 1, .7, .08))
    # ---- sky: sun and crescent held off behind storm scrolls, flying rain-clouds empty of water
    for x, y in ((-2.14, 3.24), (2.14, 3.24)):
        v.lathe((x, y, zb - .02), [(.26, 0), (.26, .05), (.235, .065), (0, .065)], (0, 0, 1), k=.006)
        if x < 0: a = np.arange(20) * 2 * pi / 20; [v.stroke([(x + math.sin(t) * .235, y + math.cos(t) * .235, zb + .045), (x + math.sin(t) * .345, y + math.cos(t) * .345, zb + .02)], (.032, .004), (.03, .02), k=.005) for t in a]; rosette(v, (x, y, zb + .05), (0, 0, 1), .19, petals=12)
        else: v.lathe((x + .085, y + .065, zb + .14), [(.20, -.11), (.20, .1), (0, .1)], (0, 0, 1), k=.008, op=CUT)
    for cx, cy, sc, f in ((-1.42, 3.30, 1., 1), (1.42, 3.30, 1., -1)):
        for i, (dx, dy, r) in enumerate(((0, 0, .105), (-.17, -.03, .085), (.17, -.02, .09), (-.08, .09, .08), (.10, .09, .075))): snail(v, (cx + dx * sc * f, cy + dy * sc, zb + .005), r * sc, (0, 0, 1), (0, -1, 0), flip=f * (1 if dx < .05 else -1), h=.30, k=.008)
    # twelve years of drought: a dead tree on either hand
    rng = np.random.default_rng(4)
    def branch(p, a, L, r, d, x0):
        q = [p]; 
        for _ in range(4): a += rng.normal(0, .16); q.append(q[-1] + np.array([math.sin(a), math.cos(a), 0]) * L / 4); q[-1][0] = np.clip(q[-1][0], x0 - .36, x0 + .36)
        v.stroke(spline(np.array(q), 12), T(r, r * .62, 13), T(r, r * .62, 13) * .9, k=.012)
        if d:
            for s in (1, -1): branch(q[-1], a + s * rng.uniform(.35, .75), L * rng.uniform(.62, .80), r * .60, d - 1, x0)
            if d > 2: branch(q[2], a - rng.choice([-1, 1]) * .9, L * .6, r * .45, d - 2, x0)
    for x in (-2.28, 2.28): branch(np.array([x, 1.42 if x > 0 else 1.42, zb + .015]) - (0, .20, 0), .08 * -np.sign(x), .46, .052, 4, x)
    # cracked earth under the mountain
    v.box((0, .405, -.03), (2.60, .045, .085), rd=.03, k=.02)
    for i, x in enumerate(np.linspace(-2.45, 2.45, 22)): v.stroke([(x, .46, .08), (x + .05 * (-1) ** i, .41, .085), (x - .02, .37, .07)], .008, k=.008, op=CUT)
    return v


def finish(v): v.blur(.005); v.weather(.0030, 6, 5, 21, chip=.016, chipf=1.5, chipt=.28); return v


if __name__ == '__main__': import run; run.main(sculpt, finish, ((0, 0), (30, 10)))
