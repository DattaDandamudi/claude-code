"""The simha / kirtimukha face: bulging eyes, flame brows, flared nostrils, fangs, curled moustache and mane. Built in a local frame so lion, panel and makara share it."""
from orn import *


class Loc:
    """Draw in a local frame: origin c, rotation R (columns), uniform scale s."""
    def __init__(L, v, c, R=None, s=1.): L.v, L.c, L.R, L.s = v, np.asarray(c, float), np.eye(3) if R is None else np.asarray(R, float), float(s)
    def p(L, q): return np.asarray(q, float) @ L.R.T * L.s + L.c
    def d(L, q): return np.asarray(q, float) @ L.R.T
    def ell(L, c, r, k=.03, R=None, **kw): L.v.ell(L.p(c), np.broadcast_to(np.asarray(r, float), (3,)) * L.s, k * L.s, R=L.R if R is None else L.R @ R, **kw)
    def stroke(L, P, w, t=None, N=(0, 0, 1), k=.02, **kw):
        for x in ('amt',): kw[x] = kw[x] * L.s if x in kw else 0.
        L.v.stroke(L.p(P), np.asarray(w, float) * L.s, None if t is None else np.asarray(t, float) * L.s, L.d(N), k * L.s, **kw)
    def balls(L, C, r, k=.01, **kw): L.v.balls(L.p(C), np.asarray(r, float) * L.s, k * L.s, **kw)
    def lock(L, P, w, t=None, N=(0, 0, 1), k=.015, curl=0., **kw): lock(L.v, L.p(P), w * L.s, None if t is None else t * L.s, L.d(N), k * L.s, curl=curl * L.s, **kw)
    def snail(L, c, r, n, u, k=.012, **kw): snail(L.v, L.p(c), r * L.s, L.d(n), L.d(u), k=k * L.s, **kw)


def face(L, jaw=True, horns=False, gape=.0):
    """Front half of the head. Unit is half the face width; z is out of the face."""
    m = lambda s, *P: np.array([[s * a, b, c] for a, b, c in P], float); T = np.linspace
    L.ell((0, .22, -.05), (.90, .84, .76), .05); L.ell((0, .02, .34), (.62, .50, .48), .14)
    for s in (1, -1): L.ell((s * .58, -.12, .36), (.30, .30, .30), .10); L.ell((s * .25, -.14, .62), (.32, .22, .34), .08)
    L.ell((0, .24, .60), (.24, .34, .30), .10)                                                    # bridge
    # mouth cavity and lips
    L.ell((0, -.50, .58), (.60, .22, .62), .06, op=CUT)
    lip = spline([(-.78, -.40, .28), (-.62, -.33, .60), (-.34, -.31, .86), (0, -.24, .98), (.34, -.31, .86), (.62, -.33, .60), (.78, -.40, .28)], 42); L.stroke(lip, .058, .07, k=.03)
    gum = spline([(-.60, -.40, .42), (-.44, -.385, .68), (-.22, -.37, .84), (0, -.35, .89), (.22, -.37, .84), (.44, -.385, .68), (.60, -.40, .42)], 60); L.stroke(gum, .07, .06, k=.02); G = resample(gum, .118)
    for i, g in enumerate(G):
        if abs(abs(g[0]) - .41) < .07: continue
        L.stroke([g + (0, .0, 0), g + (0, -.10, .012)], (.054, .046), (.045, .036), k=.004)
    for s in (1, -1):                                                                              # fangs, long and curved outward
        L.stroke(spline(m(s, (.41, -.36, .74), (.435, -.52, .80), (.47, -.64, .80), (.53, -.73, .76)), 14), T(.078, .012, 15), T(.074, .012, 15), k=.01)
        # nostrils
        L.ell((s * .165, .055, .90), (.150, .115, .135), .04); L.ell((s * .175, .025, 1.0), (.062, .048, .09), .02, op=CUT); L.stroke(spline(m(s, (.05, .10, 1.01), (.17, .15, 1.0), (.29, .07, .92), (.27, -.05, .92)), 14), .030, k=.02)
        # eye: a full sphere with double lids and a drilled pupil
        e = np.array([s * .385, .40, .60]); n = unit([s * .30, .03, 1.]); L.ell(e - n * .02, (.27, .23, .16), .05, op=CUT); L.ell(e, (.205, .195, .20), .006); F_ = frame(n); 
        for rr, w in ((.232, .036), (.300, .026)):
            a = T(0, 2 * pi, 40); P = e + n * .02 + (np.cos(a) * rr * 1.06)[:, None] * F_[:, 0] + (np.sin(a) * rr * .96)[:, None] * F_[:, 1] - (np.cos(a) ** 2 * rr * .10)[:, None] * n; L.stroke(P, w, w * 1.1, n, k=.012)
        a = T(0, 2 * pi, 28); P = e + n * .180 + (np.cos(a) * .085)[:, None] * F_[:, 0] + (np.sin(a) * .085)[:, None] * F_[:, 1]; L.stroke(P, .011, k=.006, op=CUT); L.ell(e + n * .20, (.032, .032, .04), .008, op=CUT)
        # flame brows
        L.lock(spline(m(s, (.07, .52, .86), (.26, .70, .80), (.52, .76, .70), (.80, .70, .50), (.98, .80, .32)), 26), .105, .085, (0, .35, 1), curl=-.12 * s, strands=3)
        for a0, L0, x0 in ((62, .30, .20), (48, .33, .38), (34, .32, .57)):
            a = math.radians(a0); b = np.array([s * x0, .74 - .02 * x0, .80 - .42 * x0 ** 1.5]); d = np.array([s * math.cos(a), math.sin(a), -.35]); q = np.array([s * math.cos(a - .8), math.sin(a - .8), -.2]); L.lock(spline([b, b + d * L0 * .55, b + d * L0 * .95 + q * L0 * .15, b + d * L0 * 1.15 + q * L0 * .55], 14), .062, .055, (0, .3, 1), strands=2, taper=(.7, 1, .75, .08))
        # moustache scrolls and cheek whorls
        L.lock(spline(m(s, (.20, -.10, .94), (.40, -.16, .90), (.60, -.14, .74), (.76, -.02, .54)), 20), .070, .065, (s * .4, 0, 1), curl=.135 * s, strands=2)
        L.lock(spline(m(s, (.30, -.215, .92), (.52, -.27, .78), (.74, -.27, .54), (.90, -.14, .30)), 20), .052, .05, (s * .5, 0, 1), curl=.10 * s, strands=2)
        for i, (x, y, z) in enumerate(((.13, -.16, .97), (.21, -.20, .955), (.10, -.215, .975))): L.ell((s * x, y, z), .017, .004, op=CUT)
        # ear
        E = np.array([s * .84, .60, .06]); q = spline([E, E + (s * .16, .16, .0), E + (s * .20, .34, -.05)], 14); L.stroke(q, T(.17, .03, 15), T(.075, .03, 15), (s * .35, -.1, 1), k=.04); L.stroke(q[1:-3] + np.array([0, 0, .065]), T(.095, .03, 11), .05, (s * .35, -.1, 1), k=.02, op=CUT)
        if horns: h = spline([(s * .30, .92, .30), (s * .48, 1.20, .30), (s * .80, 1.36, .28), (s * 1.10, 1.26, .26), (s * 1.16, 1.02, .28), (s * .98, .92, .32)], 36); L.stroke(h, T(.125, .03, len(h)), T(.115, .03, len(h)), k=.04, nb=9, ba=.10)
    for i, y in enumerate((.26, .35, .44)):                                                         # snarl folds on the bridge
        L.stroke(spline([(-.21 + .02 * i, y - .05, .83 - .035 * i), (0, y + .02, .955 - .05 * i), (.21 - .02 * i, y - .05, .83 - .035 * i)], 12), .026, .030, k=.02)
    L.ell((0, .66, .80), (.085, .115, .07), .02); L.balls([(0, .66, .87)], .035)                      # crest jewel
    if jaw:
        L.ell((0, -.86, .30), (.50, .17, .48), .08); L.ell((0, -.84, .60), (.30, .14, .26), .08); low = spline([(-.70, -.56, .28), (-.54, -.66, .56), (-.28, -.70, .80), (0, -.70, .87), (.28, -.70, .80), (.54, -.66, .56), (.70, -.56, .28)], 42); L.stroke(low, .052, .058, k=.03)
        G = resample(low * [.88, 1, .93] + [0, .035, 0], .118); G = G[np.abs(G[:, 0]) < .56]
        for g in G:
            if abs(abs(g[0]) - .33) < .06: continue
            L.stroke([g, g + (0, .10, 0)], (.050, .042), (.044, .034), k=.004)
        for s in (1, -1): L.stroke(spline(m(s, (.33, -.64, .72), (.34, -.50, .77), (.35, -.40, .77)), 10), T(.066, .014, 11), k=.008)
        L.stroke(spline([(0, -.62, .10), (0, -.56, .45), (0, -.555, .74), (0, -.66, .95), (0, -.80, .985)], 20), np.interp(T(0, 1, 21), [0, .5, .85, 1], [.24, .22, .17, .07]), .050, (0, 1, .35), k=.02); L.stroke(spline([(0, -.50, .45), (0, -.50, .72), (0, -.60, .95)], 10), .014, k=.02, op=CUT)


def mane(L, rows, a0=-150, a1=150, squash=1.0):
    """Rows of snail curls round the face. rows: (radius, z, curl radius, tilt back)."""
    for i, (r, z, c, tb) in enumerate(rows):
        n = int(round(math.radians(a1 - a0) * r / (c * 1.86))); 
        for j in range(n):
            a = math.radians(a0 + (a1 - a0) * (j + .5 * (1 + 0 * (i % 2))) / n + (0 if i % 2 else 0)); d = np.array([math.sin(a), math.cos(a) * squash, 0]); s = 1 if a > 0 else -1; nrm = unit(d * math.sin(tb) + np.array([0, 0, math.cos(tb)])); L.snail(d * r + np.array([0, .08, z]), c, nrm, -d, flip=s, h=.55)
