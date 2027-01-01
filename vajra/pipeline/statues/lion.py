"""lion_yali: a rearing guardian simha with a mane of snail curls, 1.4 x 2.6 x 2 m, facing +Z, on a lotus plinth; a scrolling stem carries the chest."""
from beast import *
import run


def sculpt(h=.012):
    v = Vol((-.70, 0, -1.0), (.70, 2.62, 1.0), h); X = lambda s, *P: np.array([[s * p[0], p[1], p[2]] for p in P], float); T = np.linspace; y0 = .26
    # body: heavy chest, wasp waist
    v.stroke(spline([(0, .98, -.52), (0, 1.15, -.36), (0, 1.36, -.14), (0, 1.60, .08), (0, 1.80, .22)], 24), np.interp(T(0, 1, 25), [0, .25, .5, .8, 1], [.27, .235, .27, .335, .28]), np.interp(T(0, 1, 25), [0, .25, .5, .8, 1], [.27, .24, .29, .35, .30]), k=.05); v.ell((0, 1.50, .20), (.27, .33, .22), .10)
    feet = []
    for s in (1, -1):
        v.stroke(spline(X(s, (.20, 1.02, -.50), (.31, .86, -.30), (.345, .75, -.12)), 16), T(.255, .150, 17), k=.09); v.ell((s * .25, .93, -.42), (.215, .27, .27), .08)
        v.stroke(spline(X(s, (.345, .76, -.13), (.345, .62, -.30), (.335, .50, -.44)), 14), T(.145, .088, 15), k=.05); v.stroke(spline(X(s, (.335, .51, -.45), (.34, .40, -.41), (.345, .31, -.34)), 12), T(.088, .100, 13), k=.04)
        v.ell((s * .35, y0 + .07, -.22), (.135, .085, .19), .05); v.stroke(X(s, (.335, .53, -.47), (.33, .60, -.54), (.33, .64, -.60)), (.07, .05, .015), k=.04)
        for i, x in enumerate((-.090, -.032, .030, .088)):
            z = -.02 - .035 * abs(i - 1.5); v.ell((s * (.35 + x), y0 + .058, z - .015), (.037, .056, .085), .010); v.stroke(X(s, (.35 + x, y0 + .070, z + .055), (.35 + x, y0 + .055, z + .09), (.35 + x, y0 + .012, z + .105)), (.020, .016, .006), k=.004)
        # forelegs: one paw pins the elephant's brow, the other is drawn back to strike
        v.ell((s * .27, 1.62, .10), (.18, .25, .22), .08); g = s < 0
        A = X(s, (.29, 1.62, .14), (.40, 1.47, .27), (.42, 1.36, .42)) if g else X(s, (.29, 1.62, .14), (.43, 1.50, .30), (.475, 1.43, .48)); v.stroke(spline(A, 16), T(.155, .102, 17), k=.07)
        B = X(s, (.42, 1.36, .42), (.33, 1.27, .56), (.165, 1.165, .640)) if g else X(s, (.475, 1.43, .48), (.47, 1.57, .60), (.445, 1.75, .665)); v.stroke(spline(B, 14), T(.106, .080, 15), k=.04)
        e = unit(A[-1] - B[1]); v.stroke([A[-1], A[-1] + e * .10 + (0, -.03, 0), A[-1] + e * .19 + (0, -.03, 0)], (.065, .045, .012), k=.03)
        w = B[-1]; fw = unit(B[-1] - B[-2]); pd = unit([0, -.50, .90]) if g else unit([0, .80, .60]); nx = np.array([1., 0, 0]); up = unit(np.cross(pd, nx)) * (1 if np.cross(pd, nx)[1 if g else 2] * (1 if g else -1) > 0 else -1); v.ell(w + pd * .045, (.128, .092, .118), .035, R=frame(pd, up))
        for i, x in enumerate((-.096, -.033, .033, .096)):
            b = w + nx * x + pd * (.105 - .014 * abs(i - 1.5)) + up * .012; v.stroke([b, b + pd * .050 + up * .014, b + pd * .088 - up * .022], (.043, .046, .036), k=.008); q = b + pd * .098 - up * .010; v.stroke([q, q + pd * .040 - up * .012, q + pd * .058 - up * .058], (.022, .018, .005), k=.004)
        FA = (w, unit(B[-1] - B[-2])); feet.append(FA)
    v.blur(.013)
    for s in (1, -1):                                                                              # whorls on shoulder and haunch, rib and leg folds, anklets
        for c, r in (((s * .43, 1.62, .12), .085), ((s * .47, .93, -.40), .10)):
            p = v.cling([c])[0]; n = v.normal(p, 6)[0]; snail(v, p, r, n, (0, 1, 0), turns=1.8, k=.012, flip=s, h=.22)
            v.stroke(v.cling(p + r * 1.28 * (np.sin(T(-.5, 3.4, 20))[:, None] * frame(n)[:, 0] * -s + np.cos(T(-.5, 3.4, 20))[:, None] * frame(n)[:, 1])), np.interp(T(0, 1, 20), [0, .3, .7, 1], [.004, .018, .018, .004]), .012, n, k=.012)
        for i in range(5): t = i / 4; q = v.cling(spline([(s * .10, 1.18 + .085 * i, .05 + .055 * i), (s * .24, 1.20 + .085 * i, -.06 + .05 * i), (s * .30, 1.27 + .085 * i, -.20 + .05 * i)], 14)); v.stroke(q, .010, k=.022, op=CUT)
        for c, r, yy in (((s * .34, .40, -.41), .093, 0), ): q = v.cling(ring(c, r), 8); v.drape(q, .017, .011, .004, sq=.35); beads(v, q + (0, .026, 0), .0085); beads(v, q - (0, .026, 0), .0085)
        w, fw = feet[0 if s > 0 else 1]; q = v.cling(ring(w - fw * .075, .088, tilt=frame(np.cross(fw, [1, 0, .01]), fw)), 8); v.drape(q, .015, .010, .004, sq=.35); beads(v, q + fw * .023, .0078); beads(v, q - fw * .023, .0078)
    # spine ridge and tail
    tl = spline([(0, .98, -.76, .062), (0, .90, -.88, .055), (.03, .72, -.92, .048), (.10, .74, -.84, .045), (.12, 1.00, -.80, .043), (.05, 1.28, -.74, .042), (-.04, 1.52, -.55, .042), (-.03, 1.70, -.47, .046)], 60); v.stroke(tl[:, :3], tl[:, 3], k=.018)
    for a, l in ((-38, .20), (-12, .25), (14, .25), (40, .20)): a = math.radians(a); b = tl[-1, :3]; d = np.array([math.sin(a), math.cos(a), -.05]); lock(v, spline([b - (0, .04, 0), b + d * l * .55 + (0, 0, -.03), b + d * l], 10), .050, .040, (0, 0, -1), k=.008, strands=2)
    # head
    H = np.array([0, 2.045, .34]); R = rot((1, 0, 0), 6); L = Loc(v, H, R, .315); v.stroke([(0, 1.70, .10), (0, 1.92, .20)], (.30, .30), k=.08); face(L)
    v.ell(H + (0, .02, -.12), (.33, .37, .26), .05)
    mane(L, [(1.02, .30, .150, .55), (1.24, .02, .165, .95), (1.36, -.30, .175, 1.25)], -152, 152, 1.02)
    for i, (r, z, c) in enumerate(((1.30, -.62, .175), (1.13, -.88, .165), (.86, -1.06, .16), (.52, -1.16, .15), (.18, -1.2, .14))):
        n = max(3, int(2 * pi * r / (c * 1.95))); tb = 1.45 + .35 * i
        for j in range(n):
            a = 2 * pi * (j + .5 * (i % 2)) / n; d = np.array([math.sin(a), math.cos(a), 0]); 
            if d[1] < -.55: continue
            L.snail(d * r + np.array([0, .06, z]), c, unit(d * math.sin(min(tb, pi)) + np.array([0, 0, math.cos(min(tb, pi))])), -d if r > .3 else (0, 1, 0), flip=1 if a < pi else -1, h=.55)
    # mane running on down the spine, necklace of bells
    sp = v.cling(resample([(0, 1.84, -.10), (0, 1.60, -.24), (0, 1.36, -.45), (0, 1.14, -.72)], .105), 10); sn = v.normal(sp, 6)
    for p, n in zip(sp, sn): 
        for s in (1, -1): snail(v, p + (s * .050, 0, 0), .058, n + (s * .25, 0, 0), (0, 1, 0), flip=s, h=.45)
    # bib of curls down the chest, collar with bells
    for i, (y, z, n) in enumerate(((1.735, .55, 5), (1.665, .56, 4), (1.595, .55, 3), (1.53, .53, 2), (1.47, .50, 1))):
        for j in range(n): x = (j - (n - 1) / 2) * .098; p = v.cling([(x, y, z - abs(x) * .35)], 10)[0]; nn = v.normal(p, 5)[0]; snail(v, p, .053, nn, (0, -1, 0), flip=1 if x > 0 else -1, h=.5)
    # gaja-simha: the lion stands over a kneeling-high elephant, as at Konark
    E = run.cached('elephant', .007 if h < .009 else .012); E.D = np.maximum(E.D, (.275 - E.ax(1))[None, :, None].astype(F)); v.put(E, np.column_stack([np.eye(3), [0, y0 - .275 * .44 - .006, .285]]), .44, k=.012)
    moulding(v, (0, 0, 0), .60, .90, [(.055, .045, 'flat'), (.045, .010, 'torus'), (.110, .0, 'lotus'), (.05, .04, 'flat')], k=.006)
    return v


def finish(v): v.weather(.0014, 11, 5, 5, chip=.010, chipf=2.8, chipt=.31); return v


if __name__ == '__main__': run.main(sculpt, finish, ((0, 5), (35, 10), (90, 5), (160, 15)))
