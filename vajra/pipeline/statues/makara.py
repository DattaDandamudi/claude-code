"""makara_head: the river-beast as a spout or stair guardian, 1.6 x 1.4 x 2 m. Snout curls up like a trunk, jaws open over a water channel; the back is cut flat for a wall."""
from beast import *


def sculpt(h=.01):
    v = Vol((-.80, 0, -1.0), (.80, 1.42, 1.02), h); m = lambda s, *P: np.array([[s * a, b, c] for a, b, c in P], float); T = np.linspace
    # masses
    v.ell((0, .72, -.40), (.47, .42, .50), .06); v.stroke([(0, .68, -1.0), (0, .70, -.5)], (.44, .46), (.44, .42), (0, 1, 0), k=.10)
    up = spline([(0, .80, -.30, .40), (0, .84, .05, .335), (0, .86, .34, .265), (0, .92, .60, .205), (0, 1.05, .79, .165), (0, 1.21, .80, .130), (0, 1.285, .67, .100), (0, 1.22, .56, .078), (0, 1.135, .60, .060)], 60); v.stroke(up[:, :3], up[:, 3] * np.interp(T(0, 1, len(up)), [0, .45, 1], [1.05, 1.12, 1]), up[:, 3] * .88, (0, 1, .0), k=.06)
    lo = spline([(0, .36, -.50, .36), (0, .27, -.10, .30), (0, .215, .25, .24), (0, .235, .52, .175), (0, .32, .70, .115), (0, .42, .735, .06)], 40); v.stroke(lo[:, :3], lo[:, 3], lo[:, 3] * np.interp(T(0, 1, len(lo)), [0, .4, 1], [.62, .52, .75]), (0, 1, 0), k=.05); v.ell((0, .30, -.45), (.40, .26, .40), .10)
    for s in (1, -1): v.ell((s * .30, .62, -.22), (.20, .24, .26), .10); v.ell((s * .24, .92, .02), (.20, .15, .26), .08)
    v.blur(.012)
    v.ell((0, .53, .25), (.235, .155, .62), .05, op=CUT); v.stroke(spline([(0, .52, .9), (0, .47, .3), (0, .50, -.2), (0, .56, -.55)], 20), (.17, .21, .19, .13), (.10, .12, .12, .10), (0, 1, 0), k=.05, op=CUT)
    # lips, gums, teeth
    for s in (1, -1):
        ul = v.cling(spline(m(s, (.325, .60, -.20), (.315, .65, .05), (.27, .68, .28), (.225, .74, .50), (.16, .83, .66)), 40), 5); v.stroke(ul, .034, .038, k=.014); ll = v.cling(spline(m(s, (.33, .47, -.20), (.295, .385, .05), (.245, .34, .28), (.185, .36, .50), (.09, .44, .68)), 40), 5); v.stroke(ll, .032, .034, k=.014)
        for P, d, n0 in ((ul, -1, 10), (ll, 1, 9)):
            Q = resample(P * [.80, 1, 1] + [0, d * .020, 0], .078)[1:]
            for i, q in enumerate(Q): L = .085 if i % 1 == 0 else .06; v.stroke([q + (0, -d * .02, 0), q + (0, d * L * .6, .004), q + (0, d * L, .010)], (.032, .029, .012), (.030, .026, .010), k=.004)
        v.stroke(spline(m(s, (.235, .34, .36), (.265, .47, .40), (.30, .60, .38), (.335, .70, .32)), 16), T(.052, .009, 17), k=.010)                               # tusk out of the lower jaw
        v.stroke(spline(m(s, (.215, .75, .46), (.225, .64, .50), (.215, .53, .54)), 12), T(.045, .008, 13), k=.008)
        # nostril with a rolled rim on the snout
        c = v.cling(m(s, (.10, 1.15, .93)))[0]; n = v.normal(c, 5)[0]; snail(v, c, .062, n, (0, 1, 0), flip=s, h=.5, turns=1.3)
        # eye
        e = v.cling(m(s, (.355, .955, .03)))[0]; n = unit([s * .86, .28, .42]); F_ = frame(n); v.ell(e, (.150, .125, .09), .03, op=CUT, R=F_); v.ell(e - n * .012, (.106, .100, .104), .003, R=F_); a = T(0, 2 * pi, 40)
        for rr, w in ((.122, .019), (.158, .014)): v.stroke(e + (np.cos(a) * rr * 1.10)[:, None] * F_[:, 0] + (np.sin(a) * rr * .92)[:, None] * F_[:, 1] + n * .012, w, w * 1.1, n, k=.007)
        P = e + n * .088 + (np.cos(a) * .042)[:, None] * F_[:, 0] + (np.sin(a) * .042)[:, None] * F_[:, 1]; v.stroke(P, .006, k=.004, op=CUT); v.ell(e + n * .10, (.016, .016, .022), .004, op=CUT)
        # flame brow
        lock(v, spline(m(s, (.20, 1.02, .30), (.30, 1.12, .14), (.37, 1.17, -.04), (.42, 1.16, -.22)), 24), .062, .052, (s * .5, .6, .2), k=.012, curl=.075 * s)
        for i, (y, z) in enumerate(((1.09, .20), (1.15, .07), (1.185, -.06))): b = m(s, (.28 + .04 * i, y, z))[0]; lock(v, spline([b, b + (s * .02, .08, -.03), b + (s * .04, .13, -.10), b + (s * .03, .16, -.19)], 14), .036, .032, (s * .5, .5, .4), k=.008, strands=2)
        # leaf ear and curling horn
        E = m(s, (.46, .93, -.30))[0]; q = spline([E, E + (s * .10, .10, -.10), E + (s * .13, .17, -.24), E + (s * .09, .19, -.36)], 16); v.stroke(q, np.interp(T(0, 1, 17), [0, .4, 1], [.075, .115, .012]), .036, (s * .8, .35, .45), k=.02); v.stroke(q[2:-3] + np.array([s * .8, .35, .45]) * .030, np.interp(T(0, 1, 12), [0, .4, 1], [.040, .066, .010]), .022, (s * .8, .35, .45), k=.012, op=CUT)
        hr = spline(m(s, (.18, 1.10, -.22), (.23, 1.25, -.36), (.30, 1.33, -.56), (.36, 1.29, -.72), (.36, 1.18, -.74), (.33, 1.15, -.64)), 40); v.stroke(hr, T(.068, .018, len(hr)), k=.02, nb=17, ba=.14)
        # cheek whorl, then tiers of foliage flowing back to the wall
        c = v.cling(m(s, (.50, .60, -.16)))[0]; n = v.normal(c, 6)[0]; snail(v, c, .115, n, (0, 0, 1), flip=-s, h=.42, turns=1.9, k=.010)
        for y0, z0, y1, z1, w, cu in ((.90, -.44, 1.12, -.86, .080, .080), (.78, -.40, .93, -.90, .085, .080), (.64, -.36, .72, -.92, .085, .085), (.50, -.36, .50, -.90, .085, .085), (.36, -.32, .28, -.86, .080, .080), (.24, -.24, .12, -.72, .070, .070)):
            P = spline(m(s, (.44, y0, z0), (.49, y0 * .55 + y1 * .45 + .035, z0 * .6 + z1 * .4), (.49, y1, z1 + .14), (.47, y1 + .02, z1 + .05)), 24); Q = v.cling(P); N_ = v.normal(Q, 6); lock(v, Q + N_ * .012, w, .055, N_, k=.012, curl=-cu * s, taper=(.4, .95, 1.05, .75))
            P2 = v.cling(P + (0, -.062, -.06)); N2 = v.normal(P2, 6); lock(v, P2 + N2 * .004, w * .55, .034, N2, k=.010, strands=2, taper=(.4, 1, .8, .1))
        # beard scrolls
        for z, r in ((.42, .055), (.27, .062), (.11, .068), (-.05, .070)): c = v.cling(m(s, (.13 + (.42 - z) * .22, .10, z)))[0]; n = v.normal(c, 5)[0]; snail(v, c, r, n, (0, 1, 0), flip=s, h=.5)
    # folds across the curling snout, pearl fillet down the bridge
    S = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(up[:, :3], axis=0), axis=1))])
    for q in np.arange(.80, S[-1] - .07, .058):
        c = np.array([np.interp(q, S, up[:, a]) for a in range(4)]); t = unit(np.array([np.interp(q + .01, S, up[:, a]) - c[a] for a in range(3)])); f = -unit(np.cross([1., 0, 0], t)); r = c[3]; a = np.radians(T(-100, 100, 23)); d = .0095 * np.cos(np.radians(T(-80, 80, 23))) ** .6; v.stroke(c[:3] + (np.sin(a) * r * 1.08)[:, None] * np.array([1., 0, 0]) - (np.cos(a) * r * .9)[:, None] * f, d, d, k=.014, op=CUT)
    p = v.cling(spline([(0, 1.22, -.36), (0, 1.18, -.10), (0, 1.13, .16), (0, 1.09, .40)], 30), 10); v.drape(p, (.075, .06, .035), .016, .006, sq=.3)
    for s in (1, -1): beads(v, p + np.interp(T(0, 1, len(p)), [0, .5, 1], [.066, .052, .027])[:, None] * np.array([s, 0, 0]), .0125)
    for z in (-.20, -.02, .15): q = v.cling([(0, 1.3, z)], 12)[0]; rosette(v, q, v.normal(q, 5)[0], .042 - .02 * max(0, z))
    # tongue lies in the channel
    v.stroke(spline([(0, .40, -.30), (0, .365, .15), (0, .35, .48), (0, .40, .66)], 20), (.12, .12, .10, .03), .030, (0, 1, 0), k=.02); v.stroke([(0, .40, -.1), (0, .39, .2), (0, .378, .5)], .012, k=.015, op=CUT)
    # collar into the wall, and a footing
    v.field(lambda X, Y, Z: np.maximum(np.hypot(X / .60, (Y - .68) / .66) * .63 - .63, np.abs(Z + .945) - .055), (-.8, 0, -1.02), (.8, 1.42, -.86), .015); a = T(0, 2 * pi, 60, endpoint=False); v.balls(np.stack([np.sin(a) * .565, .68 + np.cos(a) * .62, 0 * a - .885], 1), .0265, .003)
    v.box((0, .035, -.30), (.42, .035, .70), rd=.012, k=.03)
    v.D = np.maximum(v.D, (-v.ax(1) + .0)[None, :, None].astype(F)); return v


def finish(v): v.weather(.0016, 11, 5, 17, chip=.010, chipf=2.8, chipt=.31); return v


if __name__ == '__main__': import run; run.main(sculpt, finish, ((0, 5), (40, 12), (90, 5)))
