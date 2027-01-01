"""Vritra's head: the large forms, as a signed distance volume.     python form.py <voxel size> [preview.png] [views]
Head space: metres, +Z forward, +Y up, origin at the nape. The head is cut by the plane z = 0, where the neck piece begins.
Sculpted with the jaw hanging open by OPEN degrees, so that the inside of the mouth is real surface and both the shut and the gaping pose are only half a swing away.
Writes $VRITRA_OUT/form.npz: D (skin), and the coarse fields used later to tell one part from another."""
import os, sys, math, numpy as np
from clay import *
from scipy.interpolate import PchipInterpolator as Pch
OUT = os.environ.get('VRITRA_OUT', '/tmp/vritra'); os.makedirs(OUT, exist_ok=True)
OPEN = 34.; HINGE = np.array([0, -.45, 1.75]); EYE = np.array([1.55, 1.06, 4.02]); ER = .50
LO, HI = np.array([-3.3, -5.7, -.62]), np.array([3.3, 6.3, 9.72])
T = np.linspace
RJ = rot((1, 0, 0), OPEN)                                            # shut -> sculpted pose, for the lower jaw


def jaw_pose(P): return (np.asarray(P, float) - HINGE) @ RJ.T + HINGE
def jaw_shut(P): return (np.asarray(P, float) - HINGE) @ RJ + HINGE
def ry(P, s): P = np.array(P, float); P[..., 0] *= s; return P
def sym(f):
    for s in (1, -1): f(s)


def like(v): w = Vol.__new__(Vol); w.lo = v.lo.copy(); w.h = v.h; w.n = v.n; w.D = np.full(v.n, 60 * v.h, F); return w
def curve(*kv): k = np.array(kv, float); return Pch(k[:, 0], k[:, 1], extrapolate=True)


# ---- plan and profile of the skull: z -> half width, top, widest level, lip line
SW = curve((-1, 1.98), (0, 2.02), (.8, 2.18), (1.7, 2.46), (2.5, 2.42), (3.3, 2.16), (4.1, 1.88), (5.0, 1.66), (6.0, 1.47), (7.0, 1.34), (7.9, 1.24), (8.6, 1.08), (9.0, .84), (9.28, .40))
ST = curve((-1, 1.92), (0, 1.97), (1, 2.10), (2, 2.16), (3, 2.06), (4, 1.88), (4.8, 1.60), (5.6, 1.34), (6.5, 1.13), (7.5, .99), (8.2, .97), (8.8, .76), (9.12, .36), (9.28, .05))
SC = curve((-1, 0), (0, .0), (1.5, .05), (3, .10), (4.5, .08), (6, .0), (7.5, -.04), (9.28, -.05))
SB = curve((-1, -2.0), (0, -2.02), (1, -1.5), (1.75, -.80), (2.6, -.66), (3.5, -.50), (4.5, -.40), (5.5, -.40), (6.4, -.52), (7.0, -.56), (7.6, -.40), (8.3, -.28), (9.0, -.20), (9.28, -.12))
JW = curve((0, 1.9), (.8, 2.08), (1.7, 2.26), (2.5, 2.24), (3.3, 2.02), (4.1, 1.76), (5.0, 1.54), (6.0, 1.34), (7.0, 1.18), (7.8, 1.05), (8.35, .86), (8.75, .50), (8.9, .2))
JB = curve((0, -2.04), (.9, -2.28), (1.75, -2.46), (2.6, -2.46), (3.5, -2.30), (4.6, -2.02), (5.6, -1.78), (6.8, -1.52), (7.8, -1.26), (8.4, -1.02), (8.9, -.74))
JT = curve((0, -.9), (1.75, -.90), (2.6, -.74), (3.5, -.58), (4.5, -.48), (5.5, -.48), (6.4, -.60), (7.0, -.64), (7.6, -.48), (8.3, -.36), (8.9, -.30))


def loft(v, w, top, cen, bot, z0, z1, nt, nb, k, op=ADD, flat=0.):
    """A body whose sections are superellipses, upper and lower halves apart. nt, nb: (exponent at z0, at z1). Distances are made even by dividing by the gradient."""
    def fn(X, Y, Z):
        z = np.clip(Z, z0, z1); W = w(z).astype(F); tp = top(z).astype(F); c = cen(z).astype(F); b = bot(z).astype(F); u = ((z - z0) / (z1 - z0)).astype(F)
        y = Y - c; H = np.where(y > 0, tp - c, c - b).astype(F); n = np.where(y > 0, nt[0] + (nt[1] - nt[0]) * u, nb[0] + (nb[1] - nb[0]) * u).astype(F)
        a = np.abs(X) / np.maximum(W, .05); q = np.maximum(a ** n + (np.abs(y) / np.maximum(np.abs(H), .05)) ** n, 1e-6) ** (1 / n); t = ss(-.45, .45, y); d = (q - 1) * (np.minimum(W, np.abs(tp - c)) * t + np.minimum(W, np.abs(c - b)) * (1 - t))
        over = np.maximum(np.maximum(z0 - Z, Z - z1), 0); d = np.where(over > 0, np.sqrt(np.maximum(d, 0) ** 2 + over ** 2) + np.minimum(np.maximum(d, over), 0), d).astype(F); g = np.zeros(np.broadcast_shapes(d.shape), F)
        for ax in range(3): e = np.gradient(d, v.h, axis=ax); g += (e * e).astype(F)
        return d / np.clip(np.sqrt(g), .55, 4)
    v.field(fn, (-3, -3.2, z0 - .5), (3, 3.2, z1 + .4), k=k, op=op)


def slab(v, P, w, t, N, k=.05, edge=.35, **kw):
    """A plate of rock following a path: flat, with a small rounding at the edges."""
    return v.stroke(P, w, t, N, k=k, sq=edge, **kw)


def skull(v):
    loft(v, SW, ST, SC, SB, -1., 9.28, (2.15, 2.5), (2.2, 2.9), 0)
    v.ell((0, 1.0, 1.9), (1.95, 1.25, 1.7), k=.35)
    P = spline([(0, 1.52, 4.7), (0, 1.16, 5.8), (0, .92, 7.0), (0, .84, 8.0)], 24); v.stroke(P, [.40, .30, .24, .30], [.24, .18, .15, .16], (0, 1, 0), k=.30)                                   # ridge of the nose
    def half(s):
        v.ell(ry((1.70, -.18, 1.55), s), (.88, 1.12, 1.55), k=.35, R=rot((0, 1, 0), 9 * s))                                                                                                     # jaw muscle
        v.ell(ry((1.30, 1.32, 1.5), s), (.92, .82, 1.5), k=.30)                                                                                                                                 # temple
        # canthus: the sharp line from brow to nostril that makes a viper look like a viper
        P = v.cling(spline(ry([(1.42, 1.56, 4.72), (1.34, 1.24, 5.5), (1.20, 1.02, 6.5), (1.06, .88, 7.5), (.86, .84, 8.2)], s), 40)); v.stroke(P, [.30, .26, .22, .18, .18], [.13, .11, .09, .08, .08], unit((s * .7, 1, 0)), k=.20)
        v.stroke(v.cling(spline(ry([(1.70, .62, 5.0), (1.55, .42, 5.9), (1.42, .34, 6.9)], s), 24)), [.34, .36, .22], [.34, .36, .22], None, k=1., op=EMB, amt=-.16)                                   # hollow of the cheek between eye and nose
        v.stroke(v.cling(spline(ry([(.86, 1.5, 5.0), (.66, 1.3, 5.9), (.50, 1.1, 7.0)], s), 24)), [.30, .30, .20], None, k=1., op=EMB, amt=-.10)                                                            # and the one along the top
        P = v.cling(spline(ry([(1.60, .30, 5.0), (1.96, .12, 4.1), (2.24, .10, 3.2), (2.40, .05, 2.2)], s), 30)); from scipy.ndimage import gaussian_filter1d; P = gaussian_filter1d(P, 5, 0, mode='nearest') - (s * .05, 0, 0); v.stroke(P, [.20, .26, .30, .24], [.13, .16, .18, .14], unit((s, .25, 0)), k=.34)                       # cheekbone
        # upper lip, long and turned down at the corner. The bulge over the fang breaks its line
        z = T(9.20, 2.15, 60); P = np.stack([s * (SW(z) - .13), SB(z) + .13, z], 1); v.stroke(P, [.13, .17, .17, .18, .19, .20, .20, .16], [.16, .20, .21, .22, .24, .24, .24, .18], unit((s, .1, 0)), k=.10)
        v.ell(ry((1.14, -.22, 6.85), s), (.32, .46, .66), k=.28)
        v.ell(ry((.62, .56, 8.58), s), (.44, .38, .48), k=.24)                                                                                                                                  # nostril pad
    sym(half)


def orbit(v):
    """Sockets, lower lids, the folds of an old face. The upper lids are separate shells (rig.py) that roll out from under the brow."""
    def f(s):
        c = ry(EYE, s); v.ell(c + ry((.16, .04, .05), s), (.58, .60, .74), k=.12, op=CUT); v.ell(c - ry((.42, 0, 0), s), (.62, .66, .78), k=.10)
        v.ell(c, ER + .035, k=.02, op=CUT)
        arc = lambda a0, a1, rx, r_y, rz, n=24, dy=0., dx=.0: np.array([c + ry((dx + rx * (1 - .9 * (math.cos(a) ** 2)), dy + r_y * math.sin(a), rz * math.cos(a)), s) for a in T(a0, a1, n)])
        v.stroke(arc(math.pi * .98, math.pi * 2.02, .22, .56, .74, dx=.16), [.04, .09, .12, .11, .04], [.05, .09, .11, .10, .04], unit((s, .2, 0)), k=.07)                                       # lower lid
        v.stroke(v.cling(arc(math.pi * 1.06, math.pi * 1.94, .30, .80, .94, dx=.15), 12), [.03, .09, .13, .10, .03], None, k=.10)                                                                              # the bag under it
        v.stroke(v.cling(arc(math.pi * 1.12, math.pi * 1.90, .30, 1.0, 1.12, dx=.18), 12), [.02, .09, .12, .09, .02], None, k=.09)
        v.ell(c + ry((-.16, .0, .80), s), (.26, .40, .20), k=.14); v.ell(c + ry((.10, -.14, .74), s), (.09, .08, .14), k=.08)                                                          # the inner corner, where he weeps
        # nostril: a comma, with a raised wing
        P = spline(ry([(.40, .58, 9.02), (.62, .66, 8.78), (.78, .58, 8.48), (.84, .42, 8.28)], s), 20); v.stroke(v.cling(P), [.07, .20, .19, .05], [.06, .15, .14, .05], (0, 1, 0), k=.05, op=CUT)
        P = spline(ry([(.34, .76, 8.94), (.60, .88, 8.70), (.84, .78, 8.36), (.94, .56, 8.10)], s), 20); v.stroke(v.cling(P), [.05, .10, .10, .04], None, k=.09)
        for a, b, w in (((2.20, .55, 2.9), (2.26, -.62, 2.35), .07), ((2.28, .40, 2.25), (2.40, -.72, 1.72), .08), ((2.24, .62, 1.5), (2.36, -.62, 1.05), .07)):                               # skin folding where the jaw swings
            v.stroke(v.cling(spline(ry([a, np.add(a, b) / 2 + (.10, 0, .18), b], s), 24)), [.05, w * 2, .05], None, k=1., op=EMB, amt=-.07)
    sym(f)


def brow(v):
    """Shelves of rock over the eyes, laid down one after another like river stone: high between the eyes and falling outwards. That slope is grief."""
    def f(s):
        path = [(.42, 2.00, 5.10), (.98, 2.16, 4.86), (1.62, 2.02, 4.34), (2.10, 1.66, 3.60), (2.34, 1.22, 2.80), (2.38, .86, 2.10)]
        for i, (off, out, w, t, a, b) in enumerate(((-.24, .02, .46, .13, 0, .96), (-.05, .14, .52, .12, .06, .90), (.13, .05, .50, .12, 0, .80), (.30, -.10, .42, .12, .12, .68), (.45, -.24, .32, .11, .22, .56))):
            P = spline(ry(np.array(path) + (out, off, out * .6), s), 60); n = len(P); P = P[int(n * a):max(6, int(n * b))]; r = np.random.default_rng(20 + i); q = T(0, 1, len(P)); wob = np.interp(q, T(0, 1, 9), r.normal(0, 1, 9))
            slab(v, P + np.outer(wob * .035, (s, .4, 0)), w * (1 - .75 * q ** 3) * (1 - .65 * (1 - q) ** 5) * (1 + .07 * wob), t * (1 - .35 * q), unit((s * .34, 1, .20)), k=.018, edge=.30)
        v.stroke(spline(ry([(.30, 1.66, 5.02), (.62, 1.86, 4.84), (.86, 1.98, 4.62)], s), 12), [.16, .22, .18], None, k=.10)                                                                      # knot of the frown
        v.stroke(spline(ry([(.60, 1.62, 4.95), (1.20, 1.72, 4.55), (1.72, 1.52, 3.75), (2.02, 1.12, 2.9), (2.1, .8, 2.2)], s), 30), [.30, .42, .46, .42, .3], [.26, .30, .32, .30, .2], unit((s * .4, 1, .1)), k=.25)      # the bone that carries them
    sym(f); v.stroke(spline([(0, 1.50, 5.0), (0, 1.84, 4.4), (0, 2.06, 3.6)], 14), [.05, .10, .05], None, k=.12, op=CUT)


def peak(v, P, r, seed, sides=5, flute=.24, cut=None, k=.08):
    """One horn: a mountain. Section is an uneven polygon that turns slowly, ribbed by buttresses, stepped by strata."""
    P = spline(P, 120); n = len(P); t = T(0, 1, n); tg = np.gradient(P, axis=0); tg /= np.linalg.norm(tg, axis=1, keepdims=True); a = np.cross(tg, (0, 0, 1.)); a /= np.linalg.norm(a, axis=1, keepdims=True); b = np.cross(tg, a); R = np.interp(t, *r)
    rng = np.random.default_rng(seed); ph = np.sort(rng.random(sides) * .6 + np.arange(sides)) / sides * 2 * math.pi; ht = .80 + .26 * rng.random(sides); from scipy.spatial import cKDTree; tr = cKDTree(P); lo, hi = P.min(0) - R.max() - .25, P.max(0) + R.max() + .25; L = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))])
    def fn(X, Y, Z):
        sh = np.broadcast_shapes(X.shape, Y.shape, Z.shape); Q = np.stack([np.broadcast_to(c, sh).ravel() for c in (X, Y, Z)], 1); d, i = tr.query(Q, distance_upper_bound=R.max() * 1.7 + .2, workers=3); ok = np.isfinite(d); out = np.full(len(Q), 1., F); i = i[ok]; q = Q[ok] - P[i]; u = (q * a[i]).sum(1); w = (q * b[i]).sum(1); h = (q * tg[i]).sum(1); s = L[i]
        jit = fbm_arr(Q[ok], 1.1, 3, seed); th = np.arctan2(w, u) + .35 * t[i] * 2 + jit * .5; m = np.full(len(u), 1e9)
        for j in range(sides): m = np.minimum(m, ht[j] / np.maximum(.25, np.cos((th - ph[j] + math.pi) % (2 * math.pi) - math.pi)))                                                            # facets
        st = (s * 1.9 + jit * 2.2 + .5 * np.cos(th)) % 1; ledge = ss(0, .22, st) * (1 - st) * .12; fl = flute * np.abs(np.sin(th * 2.5 + jit * 2.4 + seed)) ** 3
        rr = R[i] * (np.minimum(m, 1.25) * (1 - fl) * (.92 + ledge)) + .012; rad = np.sqrt(u * u + w * w); e = (rad - rr) * .72; e = np.where(i >= n - 1, np.maximum(e, h), e); out[ok] = e; return out.reshape(sh)
    v.field(fn, lo, hi, k=k)
    if cut is not None:
        for c, rr in cut: v.ell(c, rr, k=.03, op=CUT, R=rot((.3, .5, .8), 31))
    return P, R


def crown(v):
    """Three horns, after Trikakud, the three-horned mountain he was wound around. His left one broke in the first war."""
    H = []
    H.append(peak(v, [(0, 1.70, 2.55), (.02, 2.75, 2.25), (.06, 3.85, 1.50), (.04, 4.85, .45), (-.06, 5.45, -.45)], ([0, .25, .6, .85, 1], [1.02, .80, .47, .20, .03]), 11, 6))
    H.append(peak(v, [(-1.10, 1.40, 2.45), (-1.66, 2.35, 2.10), (-2.16, 3.20, 1.25), (-2.45, 3.92, .20), (-2.50, 4.40, -.60)], ([0, .25, .6, .85, 1], [.84, .64, .37, .16, .03]), 23, 5))
    H.append(peak(v, [(1.10, 1.40, 2.45), (1.66, 2.30, 2.10), (2.14, 3.02, 1.35), (2.36, 3.42, .78)], ([0, .3, .75, 1], [.84, .63, .47, .36]), 37, 5, cut=(((2.62, 3.60, .78), (.46, .34, .60)), ((2.12, 3.72, .60), (.30, .40, .5)))))
    for p, r, sd in (((.62, 1.95, 1.7), .34, 1), ((-.66, 1.98, 1.75), .38, 2), ((-.34, 2.10, 3.10), .30, 3), ((.42, 2.08, 3.0), .26, 4), ((1.05, 2.0, 3.25), .22, 5), ((-1.12, 1.96, 3.3), .25, 6), ((0, 2.05, .75), .40, 7), ((.95, 1.80, .9), .30, 8), ((-.98, 1.82, .85), .33, 9)):
        g = np.random.default_rng(sd); q = np.array(p); d = unit((q[0] * .5 + g.normal(0, .15), 1, -.75)); l = r * (1.9 + g.random()); peak(v, [q - d * r * .7, q + d * l * .4, q + d * l * .8 + (0, 0, -.06), q + d * l + (0, 0, -.14)], ([0, .5, 1], [r, r * .62, .03]), 50 + sd, 4, k=.06)     # foothills
    return H


def hoods(v):
    """What is left of a cobra's hood: a stiff fin on each side, ribbed, its edge chipped. Hung on hood_l and hood_r."""
    def f(s):
        root0, root1 = np.array([2.14, 1.10, 2.05]), np.array([1.98, -.95, .55]); g = np.random.default_rng(7 if s > 0 else 8); tips = []
        for i, u in enumerate(T(0, 1, 6)):
            a = root0 * (1 - u) + root1 * u; L = 1.30 * (math.sin(math.pi * (.20 + .62 * u)) ** .7) * (1 + .08 * g.normal()); d = unit((.82, .34 - .62 * u, -.74 - .10 * u)); m = a + d * L * .55 + (.05, .03, 0); b = a + d * L + (.0, .02, -.16); P = spline(ry([a - d * .35, a, m, b], s), 24); tips.append((a, m, b)); v.stroke(P, [.20, .17, .10, .035], [.15, .12, .07, .025], unit((s * .74, .1, .82)), k=.07)
        Q = []                                                                                                                                                                                   # the web between the ribs, as crossing straps
        for w, t0, t1 in ((0., .15, .15), (.16, .13, .12), (.32, .11, .10), (.48, .10, .085), (.64, .085, .07), (.78, .07, .055), (.89, .055, .04)):
            C = np.array([(1 - w) ** 2 * a + 2 * w * (1 - w) * (2 * m - a * .5 - b * .5) + w * w * b for a, m, b in tips]); C[1:-1:1] += 0; v.stroke(ry(spline(C - (0, 0, .0), 40), s), .15, t0 * .62, unit((s * .74, .1, .82)), k=.045)
        return tips
    return f(1), f(-1)


def jaw(v):
    """Lower jaw, in the shut pose."""
    loft(v, JW, JT, curve((0, -1.0), (9, -.62)), JB, 0., 8.9, (3.2, 3.0), (2.3, 2.3), 0)
    def half(s):
        z = T(8.72, 2.3, 50); P = np.stack([s * (JW(z) - .11), JT(z) - .12, z], 1); v.stroke(P, [.11, .15, .16, .17, .18, .18, .16], [.13, .18, .20, .21, .22, .22, .18], unit((s, .1, 0)), k=.10)
        v.ell(ry((1.58, -1.05, 1.9), s), (.72, .80, 1.35), k=.3)
        v.stroke(spline(ry([(.22, -1.10, 8.1), (.50, -1.36, 6.6), (.84, -1.60, 4.8), (1.14, -1.84, 3.0), (1.3, -1.9, 1.4)], s), 34), [.10, .16, .20, .22, .14], None, k=.22)                     # keels
        v.ell(ry((.40, -.56, 8.36), s), (.30, .22, .34), k=.16)
    sym(half); v.stroke(spline([(0, -1.05, 8.3), (0, -1.36, 6.6), (0, -1.60, 4.6), (0, -1.8, 2.6)], 24), [.04, .08, .11, .06], None, k=.16, op=CUT)
    g = np.random.default_rng(5)
    for i in range(15):                                                                                                                                                                          # stone that has dripped from his chin for an age
        t = g.random() ** 1.2; z = 8.0 - 4.4 * t; x = (.08 + .62 * t) * g.uniform(-1, 1) if i > 2 else (-.16, .12, .0)[i]; l = (.30 + .55 * g.random()) * (1.5 if i < 3 else 1) * (1 - .35 * t); y = float(JB(z)) + .12 + .10 * abs(x); r = .085 + .07 * g.random(); v.stroke(spline([(x, y + .16, z), (x * 1.02, y - l * .5, z - .07 * l), (x, y - l, z - .12 * l)], 12), [r * 1.5, r * .8, .018], None, k=.11)


# ---- what the ages have left on him
TREE = np.array([.86, 2.30, 3.02])
def boulder(v, c, r, g, sink=.35, k=.035):
    """River stone or broken block: an ellipsoid with a few flats struck off."""
    c = v.cling(np.array([c]), 10)[0]; n = v.normal(c[None], 3)[0]; c = c + n * r * (1 - 2 * sink); R = rot(g.normal(size=3), g.uniform(0, 180)); ax = r * np.array([1.25, 1.0, .78]) * g.uniform(.85, 1.15, 3); m = ax.max() * 1.2; cuts = [(unit(g.normal(size=3)), g.uniform(.58, .92) * r) for _ in range(g.integers(3, 8))]; sd = int(g.integers(1000))
    def fn(X, Y, Z):
        x, y, z = X - c[0], Y - c[1], Z - c[2]; u = [(x * R[0, i] + y * R[1, i] + z * R[2, i]) / ax[i] for i in range(3)]; d = (np.sqrt(u[0] ** 2 + u[1] ** 2 + u[2] ** 2) - 1) * ax.min()
        for w, q in cuts: d = np.maximum(d, x * w[0] + y * w[1] + z * w[2] - q)
        return d
    v.field(fn, c - m, c + m, k=k); return c, r
def crawl(v, p, d, L, r0, seed, step=.07, wander=.5, fork=.0, down=0.):
    """A root: it feels its way over the surface, sinking in and coming up again."""
    g = np.random.default_rng(seed); p = v.cling(np.array([p], float), 8)[0]; d = unit(d); P = [p]; t = 0
    while t < L:
        n = v.normal(p[None], 2)[0]; d = d + g.normal(0, wander * .4, 3) + np.array([0, -down * .15, 0]); d = unit(d - n * (d @ n)); q = v.cling((p + d * step)[None], 4)[0]; d = unit(.6 * d + .4 * unit(q - p + 1e-9)); p = q; P.append(p); t += step
        if fork and g.random() < fork and t < L * .7: FORKS.append((p.copy(), d + g.normal(0, .8, 3), (L - t) * .7, r0 * (1 - t / L) * .7, int(g.integers(1e6))))
    P = np.array(P); N = v.normal(P, 2); q = T(0, 1, len(P)); w = np.interp(q, T(0, 1, 8), g.uniform(-.3, .9, 8)); ROOTS.append((P + N * (w * r0 * .5)[:, None], r0 * (1 - q) ** .8 + .012))
ROOTS, FORKS = [], []
def ages(v):
    g = np.random.default_rng(12); B = []
    for c, r in (((-1.35, 2.0, 2.95), .26), ((-.30, 2.3, 3.30), .22), ((.12, 2.2, 3.62), .15), ((1.60, 1.9, 2.5), .30), ((1.95, 1.5, 1.75), .24), ((-1.75, 1.7, 1.75), .34), ((-2.05, 1.2, 1.3), .22), ((-.45, 2.1, .95), .34), ((.55, 2.1, .70), .28), ((1.3, 1.8, .75), .22), ((-1.5, 1.5, .55), .26),
        ((2.3, .75, 2.45), .17), ((-2.35, .55, 2.75), .20), ((-2.45, .1, 2.2), .14), ((2.35, -.3, 1.3), .25), ((-2.2, -.9, 1.0), .22), ((1.05, 1.75, 4.95), .11), ((-.90, 1.72, 5.05), .13), ((-.72, 1.5, 5.4), .08), ((-2.0, .75, 3.0), .10), ((.3, 1.4, 5.6), .07), ((1.4, .9, 5.4), .07), ((-1.3, 1.0, 5.9), .09)): B.append(boulder(v, c, r, g))
    FORKS.append((TREE, (.2, -.1, 1), 1.5, .085, 1)); FORKS.append((TREE, (1, -.6, .2), 2.6, .10, 2)); FORKS.append((TREE, (-1, .1, .3), 1.9, .08, 3)); FORKS.append((TREE, (.5, -.3, -1), 1.6, .08, 4)); FORKS.append((TREE, (.8, -.6, .9), 2.8, .09, 5)); FORKS.append(((-1.9, 1.5, .9), (-.3, -1, .6), 2.6, .07, 6)); FORKS.append(((-1.6, 1.7, .7), (-.3, -1, .1), 2.4, .06, 7)); FORKS.append(((1.9, .9, .5), (.2, -1, .2), 2.2, .07, 8))
    i = 0
    while i < len(FORKS) and i < 40: p, d, L, r, sd = FORKS[i]; crawl(v, p, d, L, r, sd, wander=.34, fork=.045, down=.5); i += 1
    for P, r in ROOTS: v.stroke(P, r, None, k=.02)
    return B


# ---- mouth
MW = curve((-1, 1.05), (1, 1.20), (2.6, 1.80), (3.5, 1.70), (4.5, 1.46), (5.5, 1.24), (6.5, 1.06), (7.5, .92), (8.3, .76), (8.8, .46))
MH = curve((-1, .55), (1, .72), (2.6, .80), (4, .66), (5.5, .58), (7, .48), (8.3, .34), (8.8, .2))
JMW = curve((-1, 1.0), (1, 1.18), (2.6, 1.66), (3.5, 1.58), (4.5, 1.34), (5.5, 1.14), (6.5, .96), (7.5, .78), (8.2, .56), (8.55, .28))
JMH = curve((-1, .55), (1, .66), (2.6, .70), (4, .62), (5.5, .50), (7, .38), (8.2, .26), (8.55, .14))
def vault(X, Y, Z, w, yl, h, z0, z1, up):
    z = np.clip(Z, z0, z1); W = w(z).astype(F); H = h(z).astype(F); y = (Y - yl(z).astype(F)) * up; y = np.where(y < 0, y * .25, y); q = ((np.abs(X) / W) ** 2.5 + (np.abs(y) / H) ** 2.5) ** .4; d = (q - 1) * np.minimum(W, H); o = np.maximum(np.maximum(z0 - Z, Z - z1), 0); return np.where(o > 0, np.sqrt(np.maximum(d, 0) ** 2 + o * o), d).astype(F)
def palate(v):
    """A cave roof: long vault, rugae like flowstone curtains, a median seam, folds where the fangs lie."""
    c = like(v); c.field(lambda X, Y, Z: vault(X, Y, Z, MW, lambda z: SB(np.maximum(z, 1.9)) + .02, MH, 1.2, 8.8, 1), (-2.2, -3, 0), (2.2, 1.2, 9.3), k=0); v.merge(c, k=.06, op=CUT)
    for i in range(22):
        z = 8.1 - i * .27; w = float(MW(z)); h = float(MH(z)); y0 = float(SB(z)) + .02; a = T(-1.32, 1.32, 36); g = .5 + .5 * math.sin(i * 2.4); P = np.stack([np.sign(np.sin(a)) * np.abs(np.sin(a)) ** .8 * w * 1.0, y0 + np.abs(np.cos(a)) ** .8 * h * 1.0, z + .30 * np.abs(a) ** 1.3 * (1 if z > 4 else .7)], 1); v.stroke(P, [.02, .05 + .015 * g, .06 + .02 * g, .05, .02, .05, .06 + .02 * g, .05 + .015 * g, .02], None, k=.05)
    v.stroke(spline([(0, .02, 8.2), (0, float(SB(6)) + .56, 6), (0, float(SB(4)) + .68, 4), (0, float(SB(2.6)) + .82, 2.6)], 30), [.03, .06, .08, .06], None, k=.05)
    def f(s): v.stroke(spline(ry([(.78, -.26, 7.0), (.80, -.06, 6.2), (.88, .02, 5.3), (1.0, .0, 4.6)], s), 24), [.20, .21, .17, .08], [.16, .20, .16, .08], (0, 1, 0), k=.10, op=CUT)                  # the groove a fang folds into
    sym(f); return c
def floor(v):
    c = like(v); c.field(lambda X, Y, Z: vault(X, Y, Z, JMW, lambda z: JT(np.maximum(z, 1.9)) + .02, JMH, 1.0, 8.55, -1), (-2, -2, 0), (2, 1.2, 9), k=0); v.merge(c, k=.06, op=CUT)
    v.stroke(spline([(0, -1.34, 1.4), (0, -1.16, 3.0), (0, -1.05, 4.6), (0, -.92, 5.8)], 24), [.52, .50, .40, .18], [.20, .20, .15, .08], (0, 1, 0), k=.14)                                            # sheath of the tongue
    v.stroke(spline([(0, -.98, 2.9), (0, -.93, 4.2), (0, -.86, 5.95)], 14), [.05, .13, .15], [.04, .10, .10], (0, 1, 0), k=.05, op=CUT)
    v.ell((0, -1.0, 2.75), (.30, .17, .42), k=.10); v.ell((0, -.92, 2.92), (.11, .16, .30), k=.05, op=CUT)                                                                                         # windpipe
    def f(s):
        for i in range(9): z = 7.6 - i * .46; x = float(JMW(z)); v.stroke(spline(ry([(x * .94, float(JT(z)) - .10, z + .05), (x * .66, float(JT(z)) - float(JMH(z)) * .86, z - .05), (x * .32, float(JT(z)) - float(JMH(z)) * .96, z - .22)], s), 12), [.02, .05, .02], None, k=.07)
    sym(f); return c


def joint(v):
    """Cheek skin between the jaws, slack folds that open into a sheet when he gapes; and the throat behind it all."""
    def f(s):
        up = lambda u: np.array([s * (float(SW(2.55 - u * 1.2)) - .30), float(SB(2.55)) + .05, 2.72 - u * 1.25]); lo = lambda u: jaw_pose((s * (float(JW(2.55 - u * 1.2)) - .22), float(JT(2.55)) + .02, 2.62 - u * 1.2))
        for u in T(0, 1, 7):
            a, b = up(u), lo(u); bow = -.42 * (1 - u) * (1 if u < .99 else 0); P = np.array([a * (1 - t) + b * t + (0, 0, bow * math.sin(math.pi * t)) for t in T(0, 1, 16)]); P[:, 0] += s * .10 * np.sin(T(0, 1, 16) * math.pi) * u; v.stroke(P, .20 + .15 * u, .085 + .17 * u, (s, 0, 0), k=.14)
        for i, u in enumerate(T(.08, .62, 4)): a, b = up(u), lo(u); P = np.array([a * (1 - t) + b * t + (s * .10, 0, -.42 * (1 - u) * math.sin(math.pi * t)) for t in T(.08, .92, 12)]); v.stroke(P, [.02, .05, .02], None, k=.06)
    sym(f)
    c = like(v); P = spline([(0, -1.42, 3.5), (0, -1.10, 2.3), (0, -.70, 1.1), (0, -.35, -.2), (0, -.30, -1.)], 30); c.stroke(P, [1.05, 1.16, 1.10, 1.04, 1.0], [.74, 1.02, 1.06, 1.02, 1.0], (0, 1, 0), k=0); v.merge(c, k=.16, op=CUT)
    for i in range(7): z = 2.6 - i * .42; y = float(np.interp(z, [-.2, 1.1, 2.3, 3.5], [-.35, -.70, -1.10, -1.42])); a = T(0, 2 * math.pi, 40); v.stroke(np.stack([np.cos(a) * 1.10, y + np.sin(a) * 1.02, z + .22 * np.sin(a)], 1), .07, None, k=.10)
    return c


# ---- teeth, separate: they keep their own clean mesh and are bound to jaw, head or fang
def upper_teeth():
    Tn = []
    g = np.random.default_rng(3); z = 8.78
    for i, l in enumerate((.30, .40, .50, .56, .40, .0, .0, .34, .46, .52, .42, .50, .40, .44, .34, .36, .28, .24, .20)):
        if l > 0: Tn.append((np.array([float(SW(z)) - .20 - .02 * (i > 2), float(SB(z)) + .06, z]), unit((.20, -1, .06 + .10 * (z > 8))), l * (1 + .10 * g.normal()), .105 + .05 * (l > .44)))
        z -= (.30 if i < 4 else .34) + .03 * g.random()
    return Tn
def lower_teeth():
    Tn = []; g = np.random.default_rng(4); z = 8.52
    for i, l in enumerate((.34, .48, .56, .36, .44, .30, .40, .46, .38, .44, .34, .40, .30, .32, .24, .22, .18)):
        Tn.append((np.array([float(JW(z)) - .20, float(JT(z)) - .07, z]), unit((.16, 1, .04 + .08 * (z > 8))), l * (1 + .10 * g.normal()), .10 + .045 * (l > .42))); z -= (.30 if i < 4 else .35) + .03 * g.random()
    return Tn
FANG = (np.array([.86, -.30, 6.92]), unit((.06, -1, .16)), 1.75, .235)


def main(h, png=None, views=None, parts='all'):
    q = max(1, int(round(.075 / h))); sl = (slice(None, None, q),) * 3; v = Vol(LO, HI, h); skull(v); orbit(v); b0 = v.D[sl].copy(); brow(v); b1 = v.D[sl].copy(); H = crown(v); b2 = v.D[sl].copy(); tips = hoods(v); b3 = v.D[sl].copy(); B = ages(v)
    up = palate(v); jlo, jhi = np.array([-2.7, -3.3, -.6]), np.array([2.7, 1.2, 9.3]); j = Vol(jlo, jhi, h); jaw(j); jc = j.D[sl].copy(); dn = floor(j); M = np.column_stack([RJ, HINGE - RJ @ HINGE]); sk = v.D.copy(); jw = like(v); jw.put(j, M, 1., 0.); v.merge(jw, k=.10)
    th = joint(v); cav = like(v); cav.D = np.minimum(up.D, th.D); dv = like(v); dv.put(dn, M, 1., 0.); cav.D = np.minimum(cav.D, dv.D)
    np.savez(f'{OUT}/form.npz', D=v.D, lo=v.lo, h=v.h, q=h * q, skull=sk[sl], jaw=jw.D[sl], cav=cav.D[sl], bare=b0, browed=b1, horned=b2, hooded=b3, jawshut=jc, jlo=jlo,  horns=np.array([np.column_stack([p[:120], r[:120]]) for p, r in H]), hoodL=np.array(tips[0]), hoodR=np.array(tips[1]), boulders=np.array([[*c, r] for c, r in B]), roots=np.concatenate([np.column_stack([P, r]) for P, r in ROOTS]))
    if png:
        w = Vol.__new__(Vol); w.D = v.D.copy(); w.lo = v.lo; w.h = v.h; w.n = v.n
        for s in (1, -1):
            w.ell(ry(EYE, s), ER, k=0); tooth = lambda p, d, l, r, pose: w.stroke(spline([pose(p - d * .1), pose(p + d * l * .5 + (0, 0, -.03 * l)), pose(p + d * l * .8 + (0, 0, -.10 * l)), pose(p + d * l + (0, 0, -.2 * l))], 16), [r, r * .85, r * .5, .02], None, k=0)
            for p, d, l, r in upper_teeth() + [FANG]: tooth(ry(p, s), ry(d, s), l, r, lambda q: q)
            for p, d, l, r in lower_teeth(): tooth(ry(p, s), ry(d, s), l, r, jaw_pose)
        V = [tuple(float(x) for x in a.split(':')) for a in views.split(',')] if views else [(0, 6), (40, 10), (90, 4)]; sheet(w, png, V, (620, 720), zoom=1.3, center=(0, .1, 4.3), light=(-.45, .72, .5))


if __name__ == '__main__': a = sys.argv; main(float(a[1]), *a[2:4])
