"""The Shushka husk: someone the drought emptied. A starved body as a dry clay vessel: plates of river mud over a hollow, the crown broken open like a pot, the belly gone so that you see the spine and a last heat.
sculpt(h, lo, hi, low) evaluates the same figure coarse as a whole (low: only what the game mesh keeps) or fine in a box for baking."""
from clay import *
from cfg import *
import mud, rig
from scipy.ndimage import gaussian_filter
NAME = 'husk'; THREAD = .0033; LO, HI = np.array([-.97, -.02, -.20]), np.array([.97, 1.80, .24])
mir = lambda P, s: np.asarray(P, float) * np.array([s, 1, 1])
# torso outline read off the base body: height, half width, back z, front z
TOR = np.array([[1.46, .11, -.030, .066], [1.44, .125, -.037, .070], [1.40, .145, -.053, .083], [1.36, .152, -.065, .099], [1.32, .153, -.069, .111], [1.28, .147, -.065, .119], [1.24, .135, -.057, .123], [1.20, .127, -.049, .115], [1.16, .111, -.037, .099], [1.12, .099, -.025, .087], [1.08, .099, -.025, .087], [1.04, .123, -.033, .095], [1.0, .139, -.049, .099], [.96, .143, -.049, .103]])[::-1]
def tor(y, th):
    """Point on the torso at height y, angle th in degrees: 0 front, 90 its left side, 180 back."""
    y = np.atleast_1d(np.asarray(y, float)); th = np.radians(np.broadcast_to(np.asarray(th, float), y.shape)); a, b, f = (np.interp(y, TOR[:, 0], TOR[:, i]) for i in (1, 2, 3)); c = (b + f) / 2; r = (f - b) / 2; sx, sz = np.sin(th), np.cos(th); e = .88; return np.stack([a * np.sign(sx) * np.abs(sx) ** e, y, c + r * np.sign(sz) * np.abs(sz) ** e], 1)
def base(h, lo, hi):
    """The smooth body, kept at 2.5 mm and resampled to any box."""
    p = f'{S}/{NAME}.base25.npz'
    if not os.path.exists(p): b = np.load(f'{S}/{NAME}.smooth.npz'); v = Vol.from_mesh(b['V'], b['F'], .0025, lo=LO - .01, hi=HI + .01, band=.045); np.savez(p, D=v.D.astype(np.float16), lo=v.lo, h=v.h)
    z = np.load(p); v = Vol.__new__(Vol); v.D, v.lo, v.h = z['D'].astype(F), z['lo'], float(z['h']); v.n = v.D.shape; return v.sub(h, lo, hi).blur(max(.0028, h * .6))
def ribs():
    """Curves of the ribs, from the spine round to the breastbone, +x side."""
    R = []
    for i in range(9):
        yb = 1.438 - i * .0285; ys = yb - .040 - i * .0045; e = [10, 10, 10, 11, 13, 20, 30, 42, 58][i]; yf = [1.418, 1.392, 1.362, 1.330, 1.298, 1.262, 1.232, 1.205, 1.176][i]; t = spline([[168, yb], [135, yb - .014 - i * .002], [95, ys], [60, ys - .010], [(60 + e) / 2 + 2, (ys + yf) / 2 - .008], [e, yf]], 40); R.append(tor(t[:, 1], t[:, 0]))
    return R
def anatomy(v, G):
    """Bones pushing through. G: coarse smooth body that control points cling to."""
    st, cl = v.stroke, lambda P, out=0.: (lambda Q: Q + G.normal(Q, 2) * out)(G.cling(np.asarray(P, float)))
    for s in (1, -1):
        m = lambda P: mir(P, s)
        # the limbs first: bone and cord instead of muscle
        v.ell(m([.180, 1.400, .012]), .031, k=.022); st(m([[.18, 1.40, .012], [.27, 1.398, .010], [.40, 1.396, .008], [.437, 1.396, .006]]), [.021, .0155, .0165, .021], k=.018); st(m([[.43, 1.394, -.010], [.56, 1.398, -.004], [.675, 1.404, .0]]), [.0125, .0095, .0085], k=.010); st(m([[.44, 1.396, .018], [.52, 1.394, .024], [.60, 1.394, .020], [.69, 1.392, .022]]), [.015, .0145, .0105, .0085], k=.012)
        v.ell(m([.434, 1.395, -.016]), [.017, .014, .013], k=.008); v.ell(m([.436, 1.378, .006]), .011, k=.010); v.ell(m([.436, 1.414, .006]), .010, k=.010); v.ell(m([.682, 1.408, -.008]), .0085, k=.008); v.ell(m([.60, 1.397, .008]), [.06, .006, .004], k=.010, op=CUT); v.ell(m([.31, 1.397, .030]), [.07, .012, .010], k=.02, op=CUT)
        for f, r in (('f_index', .0088), ('f_middle', .009), ('f_ring', .0086), ('f_pinky', .0076), ('thumb', .0095)):
            P = [RIG.restP[RIG.ix[f'DEF-{f}.0{i}.L']] for i in (1, 2, 3)]; d = unit(P[2] - P[1]); tip = P[2] + d * .030 + [0, -.004, 0]; P = [np.asarray(p) for p in P]
            for i, p in enumerate(P): v.ell(m(p), r * (1.06, .92, .80)[i], k=.006)
            st(m([P[0], P[1], P[2], tip, tip + d * .012 + [0, -.006, 0]]), [r * .80, r * .72, r * .62, r * .45, .0012], k=.005)
            if f != 'thumb': st(m([[.705, 1.404, .012 + (P[0][2] - .012) * .4], P[0] * [1, 1, 1] + [-.03, .010, 0], P[0] + [0, .006, 0]]), [.0035, .0035, .004], k=.005)
        # legs
        st(m([[.096, .90, .012], [.100, .74, .020], [.104, .60, .014], [.104, .52, .016]]), [.032, .0235, .021, .026], k=.028); v.ell(m(cl([[.106, .512, .060]])[0] - m([0, 0, .006]) * [s, 1, 1]), [.021, .024, .015], k=.010); v.ell(m([.128, .505, .004]), [.012, .020, .018], k=.014); v.ell(m([.080, .505, .004]), [.012, .020, .018], k=.014)
        st(m(cl(np.array([[.104, .470, .05], [.102, .40, .04], [.101, .30, .03], [.101, .20, .02], [.102, .115, .01]]), -.0025)), [.010, .0085, .0075, .007, .006], k=.010); st(m([[.104, .48, -.020], [.108, .36, -.036], [.106, .22, -.040], [.104, .09, -.060]]), [.014, .018, .010, .007], k=.016); v.ell(m([.130, .33, -.014]), [.012, .10, .012], k=.02, op=CUT); v.ell(m([.080, .33, -.010]), [.010, .10, .012], k=.02, op=CUT)
        v.ell(m([.130, .076, -.036]), .0115, k=.009); v.ell(m([.079, .084, -.030]), .0115, k=.009); v.ell(m([.104, .030, -.085]), [.022, .024, .020], k=.012); [st(m(cl(np.array([[.104 + x * .25, .075, .0], [.104 + x * .6, .050, .045], [.104 + x, .030, .085]]), -.001)), [.0035, .004, .0045], k=.005) for x in (-.026, -.010, .005, .020)]
        # pelvis: crest and spine of the hip, hollow under it
        st(m(tor([1.030, 1.062, 1.066, 1.045, 1.008], [158, 125, 92, 62, 44])), [.010, .012, .012, .011, .013], k=.014); v.ell(m([.095, .955, -.078]), [.045, .055, .030], k=.03, op=CUT)
        # ribs and the valleys between them
        R = ribs(); [st(m(((a + b) / 2)[5:-3]), np.interp(np.linspace(0, 1, 32), [0, .15, .8, 1], [.002, .0062, .0052, .001]), np.full(32, .0062), k=.008, op=CUT) for a, b in zip(R[:-1], R[1:])]; [st(m(r[1:]), np.interp(np.linspace(0, 1, len(r) - 1), [0, .3, 1], [.0085, .0085, .0068]), np.full(len(r) - 1, .0062), k=.0065) for r in R]
        # shoulder blade, collar bone, the pit behind it, cords of the neck
        st(m([[.050, 1.405, -.058], [.058, 1.345, -.074], [.078, 1.275, -.070]]), [.010, .0095, .011], k=.014); st(m([[.052, 1.398, -.062], [.105, 1.420, -.052], [.150, 1.428, -.026], [.178, 1.424, .006]]), [.008, .0085, .0085, .011], k=.012); st(m([[.078, 1.275, -.070], [.120, 1.34, -.055], [.160, 1.385, -.030]]), [.009, .007, .008], k=.016); v.ell(m([.090, 1.372, -.085]), [.030, .026, .018], k=.02, op=CUT)
        st(m([[.014, 1.452, .068], [.055, 1.460, .068], [.100, 1.452, .050], [.150, 1.436, .026], [.176, 1.424, .016]]), [.010, .0075, .0078, .0085, .010], k=.008); v.ell(m([.075, 1.480, .030]), [.040, .020, .022], k=.018, op=CUT); v.ell(m([.085, 1.425, .085]), [.045, .018, .020], k=.02, op=CUT)
        st(m(cl([[.058, 1.580, .012], [.042, 1.545, .026], [.026, 1.500, .048], [.012, 1.456, .066]])), [.007, .0078, .0072, .0050], k=.010); st(m(cl([[.024, 1.60, -.030], [.032, 1.53, -.010], [.075, 1.462, -.018]])), [.009, .0085, .009], k=.016)
    st(tor([1.435, 1.39, 1.34, 1.29, 1.255], [0] * 5) - [0, 0, .004], [.014, .012, .011, .012, .008], [.006] * 5, k=.010); v.ell([0, 1.035, .118], [.085, .060, .036], k=.03, op=CUT); v.ell([0, 1.475, .080], [.014, .016, .014], k=.012, op=CUT); st([[0, 1.535, .060], [0, 1.50, .064], [0, 1.47, .062]], [.009, .0105, .009], k=.009); v.ell([0, 1.512, .068], [.008, .010, .008], k=.006)
    for y in np.arange(1.50, .985, -.0268): v.ell(tor([y], [180])[0] + [0, 0, .003 if y < 1.46 else .016], [.0085, .0095, .0100], k=.009)
    return face(v, G)
def face(v, G):
    st, cl = v.stroke, lambda P, out=0.: (lambda Q: Q + G.normal(Q, 2) * out)(G.cling(np.asarray(P, float)))
    for s in (1, -1):
        m = lambda P: mir(P, s)
        v.ell(m([.082, 1.662, .060]), [.014, .040, .040], k=.022, op=CUT); v.ell(m([.064, 1.558, .088]), [.014, .026, .030], k=.022, op=CUT)                                   # temples, cheeks
        st(m([[.010, 1.652, .139], [.026, 1.655, .138], [.044, 1.648, .128], [.060, 1.630, .108], [.066, 1.612, .094]]), [.0065, .0072, .0075, .0065, .006], k=.010)            # brow drawn up in the middle: grief, not rage
        st(m([[.026, 1.596, .134], [.044, 1.594, .124], [.062, 1.600, .100], [.076, 1.608, .064], [.080, 1.612, .040]]), [.0075, .0090, .0082, .0060, .006], k=.010); v.ell(m([.034, 1.6235, .136]), [.0205, .0165, .026], k=.007, op=CUT, R=rot((0, 0, 1), -10 * s))
        st(m(cl([[.066, 1.580, .030], [.060, 1.550, .046], [.044, 1.526, .088], [.018, 1.510, .116]], -.0015)), [.0060, .0068, .0062, .0055], k=.012); st(m([[.020, 1.586, .142], [.030, 1.560, .134], [.029, 1.532, .122]]), [.0038, .0036, .0036], k=.008); v.ell(m([.0875, 1.598, .018]), [.012, .024, .016], k=.010, op=CUT)
    v.ell([.002, 1.543, .138], [.0205, .0265, .040], k=.006, op=CUT); v.ell([.0025, 1.5835, .155], [.0085, .0130, .016], k=.004, op=CUT); v.ell([.001, 1.569, .170], [.016, .010, .012], k=.006, op=CUT)                                                                                             # mouth, and a nose worn back to the bone
    for row, y0, n, sg in ((0, 1.5625, 8, -1), (1, 1.5215, 8, 1)):
        for i in range(n):
            if (row, i) in ((0, 2), (1, 5), (1, 0)): continue
            a = (i - (n - 1) / 2) / (n / 2); x = .0185 * np.sin(a * 1.35) + .001; z = (.131 if row == 0 else .124) - .017 * (1 - np.cos(a * 1.35)); L = .0060 * (1 + .35 * np.sin(i * 7.3 + row)); v.ell([x, y0 + sg * (L * .7), z], [.00245, L, .0026], k=.0012)
    return v
def prep():
    """Plate centres, and which plates are lost."""
    G = guide(); v = anatomy(Vol.load_like(G), G)
    def size(P):
        x, y, z = np.abs(P[:, 0]), P[:, 1], P[:, 2]; q = np.full(len(P), .050); q = np.where((x > .19) & (y > 1.3), .040, q); q = np.where(y < .88, .046, q); head = ss(1.50, 1.56, y) * (x < .12); q += (.0255 - q) * head; q += (.018 - q) * ss(.66, .72, x); q += (.024 - q) * ss(.13, .07, y); return q + (.040 - q) * ss(1.655, 1.70, y) * (x < .12)
    def lost(P, k=1.):
        x, y, z = np.abs(P[:, 0]), P[:, 1], P[:, 2]; p = np.where((y > 1.02) & (y < 1.45) & (x < .17), .05, .0) + np.where((x > .2) & (x < .66) & (y > 1.3), .07, 0) + np.where((y > .14) & (y < .86), .07, 0); return p * k
    mud.sites(f'{S}/{NAME}.sites.npz', v, size, lost, lambda P: np.where(np.linalg.norm(P - [-.052, 1.578, .10], axis=1) < .018, 1., lost(P, .9)))
def guide(): b = np.load(f'{S}/{NAME}.guide.npz'); G = Vol.__new__(Vol); G.D, G.lo, G.h = b['D'], b['lo'], float(b['h']); G.n = G.D.shape; return G
def sculpt(h, lo=LO, hi=HI, low=False):
    lo, hi = np.maximum(lo, LO), np.minimum(hi, HI); v = anatomy(base(h, lo, hi), guide()); Z_ = dict(np.load(f'{S}/{NAME}.sites.npz')); Sm = v.D.copy(); CIJ = mud.plates(v, Z_['A'], Z_['B'], Z_['par'], warp=.0060, seed=2, inner=.032, outer=.012)
    X, Y, Z = np.ix_(v.ax(0), v.ax(1), v.ax(2)); X, Y, Z = X.astype(F), Y.astype(F), Z.astype(F); hd = ss(1.49, 1.55, Y) * (np.abs(X) < .13); hn = ss(.66, .74, np.abs(X)); face_ = hd * ss(.04, .08, Z) * ss(1.69, 1.65, Y); mask = (1 - .60 * np.maximum(face_, hn) - .25 * hd * (1 - face_)).astype(F)
    mud.mud(v, Sm, CIJ, Z_, lift=.0020, tilt=.055, curl=.0026, clen=.011, w=(.0012, .0034), pwide=.17, wide=.0075, depth=.0085, core=.0100, seed=3, low=low, mask=mask)
    hollow(v, Sm, X, Y, Z); v.S = Sm; v.CIJ = CIJ; v.mask = mask; return v
def hollow(v, Sm, X, Y, Z):
    """The vessel is empty: skull and belly."""
    D, h = v.D, v.h; n3 = lambda f, s, a: nz(v, f, s) * a
    el = lambda c, r: (np.sqrt(((X - c[0]) / r[0]) ** 2 + ((Y - c[1]) / r[1]) ** 2 + ((Z - c[2]) / r[2]) ** 2) - 1) * min(r)
    smax = lambda a, b, k: np.maximum(a, b) + np.maximum(k - np.abs(a - b), 0) ** 2 / (4 * k)
    def cut(R, lo, hi): i0, i1 = v._box(np.array(lo), np.array(hi), 0); sl = tuple(slice(a, b) for a, b in zip(i0, i1)); D[sl] = np.maximum(D[sl], -np.broadcast_to(R, D.shape)[sl]) if (i1 > i0).all() else D[sl]
    if v.lo[1] < 1.80 and v.hi[1] > 1.5:
        W = n3(34, 41, .010) + n3(95, 43, .004); inner = np.maximum(Sm + .0085, el((0, 1.664, .046), (.062, .066, .078))); cut(inner, (-.09, 1.58, -.06), (.09, 1.80, .15)); cut(np.maximum(el((-.030, 1.732, .010), (.044, .046, .052)) + W, -Sm - .03), (-.10, 1.66, -.07), (.05, 1.80, .10))
        for s in (1, -1): v.ell([.033 * s, 1.624, .105], [.0115, .0095, .034], k=.004, op=CUT)
        v.ell([.002, 1.545, .105], [.0135, .0155, .030], k=.005, op=CUT)
    if v.lo[1] < 1.30 and v.hi[1] > 1.0 and v.lo[0] < .2 and v.hi[0] > -.2:
        W = n3(26, 51, .016) + n3(80, 53, .006); inner = np.maximum(Sm + .0115, el((0, 1.150, .030), (.125, .128, .080))); cut(inner, (-.14, 1.0, -.07), (.14, 1.30, .13)); cut(np.maximum(el((.030, 1.118, .105), (.062, .058, .060)) + W, -Sm - .05), (-.08, 1.02, .02), (.14, 1.22, .19)); cut(np.maximum(el((-.092, 1.112, .010), (.034, .034, .045)) + W, -Sm - .05), (-.17, 1.04, -.06), (-.03, 1.19, .09))
        y = np.linspace(1.00, 1.285, 40); v.stroke(np.stack([0 * y + .002, y, np.interp(y, [1.0, 1.1, 1.2, 1.29], [-.016, -.006, -.020, -.036])], 1), .0115, k=.006); [v.ell([.002, q, np.interp(q, [1.0, 1.1, 1.2, 1.29], [-.016, -.006, -.020, -.036]) + .004], [.019, .0085, .012], k=.004) for q in np.arange(1.03, 1.28, .027)]
        for a in range(5): t = np.linspace(0, 1, 14); q = [.35, 1.3, 2.4, -.8, -1.9][a]; v.stroke(np.stack([.045 * np.sin(q) * (1 - .45 * np.sin(t * 3.1)) + .006 * np.sin(t * 9 + a), 1.262 - t * (.235 + .02 * a), .020 + .034 * np.cos(q) * (1 - .5 * np.sin(t * 3.1)) + .005 * np.cos(t * 11 + a)], 1), np.interp(t, [0, .5, 1], [.0062, .0026, .0045]), k=.004)   # roots that came up looking for water
# ------------------------------------------------------------------------------------------------ what he still carries
CLAY, ROPE, BRONZE, CLOTH, IRON, LEATHER = range(6)
def empty(v): o = Vol.load_like(v); o.D[:] = .05; return o
def dress(v, low=False):
    """-> [(material, Vol)] on the grid of v"""
    from gear import rope, ring, knot, lota
    h, Sm = v.h, v.S; out = []; G = body_guide(); cl = lambda P, o: (lambda Q: Q + G.normal(Q, 3) * o)(G.cling(np.asarray(P, float), 10)); has = lambda lo, hi: (v.lo < hi).all() and (v.hi > lo).all()
    R = None
    if has((-.2, .74, -.14), (.2, 1.12, .16)):                                                              # a rope for a belt, wound twice, its ends hanging; the empty pot tied to it
        R = empty(v); rr = 1.25 if low else 1.; th = np.linspace(0, 360, 90)
        for y0, a, o in ((1.050, .010, .0085), (1.037, -.008, .0090)): rope(R, cl(tor(y0 + a * np.sin(np.radians(th + 40)), th), o), .0062 * rr)
        K = cl([[.050, 1.040, .11]], .014)[0]; knot(R, K, .0058 * rr, .013, N=(.3, 0, 1)); [rope(R, spline([K, K + [.006 * a, -.045, .010], K + [.020 * a, -.12, .012 - .004 * a], K + [.016 * a, -.12 - q, .008 - .01 * a]], 40), .0054 * rr) for a, q in ((-1, .050), (1.3, .088))]
        A = cl([[-.128, 1.043, .035]], .012)[0]; self_ = POT; rope(R, spline([A, A + [-.012, -.02, .004], self_ + [0, .034, .006]], 16), .0042 * rr, pitch=.022); rope(R, ring(self_ + [0, .0325, 0], (0, 1, .05), .0225, .0225, 30), .0038 * rr, pitch=.02)
    if has((-.68, 1.3, -.08), (-.46, 1.5, .10)):                                                            # rope round the forearm of the sword hand
        R = R or empty(v); rope(R, ring([-.575, 1.397, .008], (1, .02, .02), .0235, .0215, 40, turns=6.2, lift=.0118, wob=.0012, seed=4), .0050 * (1.2 if low else 1), pitch=.024)
    if R is not None: out.append((ROPE, R))
    B = None; X, Y, Z = (q.astype(F) for q in np.ix_(v.ax(0), v.ax(1), v.ax(2)))
    def shell(B, R_, o, t, lo, hi): i0, i1 = v._box(np.array(lo), np.array(hi), 0); sl = tuple(slice(a, b) for a, b in zip(i0, i1)); q = np.maximum(np.abs(Sm[sl] - o) - t, np.broadcast_to(R_, v.n)[sl]) if (i1 > i0).all() else None; B.D[sl] = np.minimum(B.D[sl], q) if q is not None else B.D[sl]
    if has((.24, 1.3, -.08), (.38, 1.5, .1)):                                                               # an armlet that outlasted the arm
        B = empty(v); w = np.abs(X - .310) - .019; shell(B, w, .0070, .0022, (.27, 1.3, -.1), (.35, 1.5, .12)); [shell(B, np.abs(X - q) - .0028, .0092, .0022, (.27, 1.3, -.1), (.35, 1.5, .12)) for q in (.2935, .3265)]
        a = np.arctan2(Z - .012, Y - 1.397); bead = np.sqrt((X - .310) ** 2 + ((np.mod(a * 7 / np.pi + .5, 1) - .5) * .0125) ** 2) - .0052; shell(B, bead, .0098, .0022, (.27, 1.3, -.1), (.35, 1.5, .12))
    if has((-.2, .1, -.1), (-.04, .5, .1)):                                                                 # one greave, half eaten
        B = B or empty(v); W = nz(v, 30, 61, .1) * .012 + nz(v, 85, 62, .1) * .004; x = X + .104; side = np.abs(x) - .048 - .010 * np.sin((Y - .2) * 9); R_ = np.maximum(np.maximum(.180 - Y + W, Y - .452 - .020 * np.cos(x * 60)), np.maximum(side + W * .5, .002 - (Z + .018) - .9 * (.40 - Y) * 0)); hole = .016 - np.sqrt((x - .022) ** 2 + (Y - .285) ** 2 * .5) + W * .8; R_ = np.maximum(R_, hole); box = ((-.19, .15, -.06), (-.03, .50, .13))
        shell(B, R_, .0085, .0020, *box); shell(B, np.maximum(R_, np.minimum(np.abs(R_ + .0055) - .0026, np.abs(x + .002) - .0032)), .0108, .0020, *box)
    if has((-.21, .88, -.03), (-.10, 1.02, .09)): B = B or empty(v); lota(B, POT, .037, rot((1, 0, .4), 9))
    if B is not None: out.append((BRONZE, B))
    return out
POT = np.array([-.172, .962, .040])
def body_guide():
    p = f'{S}/{NAME}.bguide.npz'
    if not os.path.exists(p): G = guide(); v = anatomy(Vol.load_like(G), G); np.savez(p, D=v.D, lo=v.lo, h=v.h)
    b = np.load(p); G = Vol.__new__(Vol); G.D, G.lo, G.h = b['D'], b['lo'], float(b['h']); G.n = G.D.shape; return G
# ------------------------------------------------------------------------------------------------ parts that differ between them, and the blade
def box_vol(h, lo, hi): return Vol(np.array(lo), np.array(hi), h, far=.05)
def part_ridges(h, lo=None, hi=None, low=False):
    """var_a: the clay of his skull grew on after death, in layers, the way a termite mound climbs. One side stands up like a horn; its twin has snapped off."""
    v = box_vol(h, (-.165, 1.60, -.175), (.165, 1.955, .175)); X, Y, Z = (q.astype(F) for q in np.ix_(v.ax(0), v.ax(1), v.ax(2))); best = np.full(v.n, .05, F); n1, n2, n3 = (nz(v, f, sd, .2) for f, sd in ((28, 71), (75, 72), (190, 73)))
    for i, (a0, w0, yb, H, lean, sw, th, brk) in enumerate(((104, 23, 1.672, .235, .50, -.62, .0092, 9), (-100, 22, 1.676, .215, .30, .28, .0088, .030), (134, 20, 1.665, .115, .34, -.35, .0068, 9), (-136, 19, 1.655, .095, .36, .25, .0068, 9), (62, 13, 1.700, .070, .22, -.1, .0060, 9), (-62, 15, 1.694, .060, .20, .1, .0060, 9), (168, 17, 1.64, .060, .34, 0, .0062, 9), (-166, 15, 1.630, .050, .34, .1, .0060, 9), (112, 15, 1.632, .060, .24, 0, .0058, 9), (-112, 14, 1.628, .055, .26, 0, .0058, 9))):
        t = Y - yb; tp = np.maximum(t, 0); cz = .040 - .50 * tp ** 2 / .245; a = np.degrees(np.arctan2(X, Z - cz)); r = np.sqrt((X / .0785) ** 2 + ((Z - cz) / .0955) ** 2); R = .985 + (lean * tp * (1 - .62 * tp / .245) + .0022 * n1 + .010 * ss(-.04, .01, t) - .010) / .086; d = np.abs(r - R) * .083 - (th * (1 - .55 * np.clip(t / H, 0, 1)) + .0012 * n2)
        wl = w0 * (1 - .30 * np.clip(t / .05, 0, 1)); q = np.abs(np.mod(a - a0 - sw * tp * 180 + 180, 360) - 180) / wl; e = np.maximum((t - H * (1 - np.clip(q, 0, 1.2) ** 1.25) - .010 * n1 - .003 * n2) * .55, (q - 1) * wl * .00145); e = np.maximum(e, (-t - .034 * (1 - np.clip(q, 0, 1) ** 1.6) + .006 * n2) * .8)
        if brk < 1: e = np.maximum(e, (t - brk - .014 * n1 - .30 * (X + .09) - .006 * n2) * .9)
        best = np.minimum(best, np.maximum(d, e))
    v.D = best.astype(F); lay = np.abs(np.mod(Y * 46 + 1.3 * n1 + .35 * n2, 1.) - .5); Sm = v.D.copy(); v.D += (ss(.17, .0, lay) * .0016 + n2 * .0011 + n3 * .0005).astype(F); return v, [(CLAY, None)], Sm
def part_shoulder(h, lo=None, hi=None, low=False):
    """var_b: river mud that baked on to the right shoulder in slabs, and a bronze plate roped over them."""
    from gear import rope, ring
    v = box_vol(h, (-.325, 1.315, -.125), (-.055, 1.57, .150)); g = body_guide().on(v); g.blur(.008); X, Y, Z = (q.astype(F) for q in np.ix_(v.ax(0), v.ax(1), v.ax(2))); n1, n2 = nz(v, 24, 81, .2), nz(v, 70, 82, .2)
    el = lambda c, r: (np.sqrt(((X - c[0]) / r[0]) ** 2 + ((Y - c[1]) / r[1]) ** 2 + ((Z - c[2]) / r[2]) ** 2) - 1) * min(r); reg = np.minimum(el((-.170, 1.455, .012), (.088, .075, .082)), el((-.215, 1.425, .010), (.050, .070, .075))) + .010 * n1 + .003 * n2; thick = .018 + .012 * ss(.055, .0, np.sqrt((X + .185) ** 2 + (Z - .01) ** 2)) + .004 * n1
    v.D = np.maximum(np.maximum(g.D - thick, -(g.D - .001)), reg).astype(F); Sm = v.D.copy(); o = Vol.load_like(v); pth = f'{S}/{NAME}.sh.npz'; (os.path.exists(pth) and h < .003) or mud.sites(pth, v, lambda P: np.full(len(P), .040), lambda P: 0 * P[:, 0], lambda P: 0 * P[:, 0], 9, ratio=.5, ref=.036); Q = dict(np.load(pth)); mud.mud(v, Sm, mud.plates(v, Q['A'], Q['B'], Q['par'], warp=.006, seed=8, inner=.03, outer=.012), Q, lift=.0055, tilt=.17, curl=.0030, clen=.012, w=(.0016, .0045), pwide=.35, wide=.010, depth=.013, core=.01, seed=6, low=low, rough=.0018)
    B = empty(v); n = unit([-.46, .88, .06]); c = np.array([-.198, 1.448, .010]) + n * .030; R = frame(n, (1, 0, 0)); x, y, z = X - c[0], Y - c[1], Z - c[2]; u, w, q = (x * R[0, i] + y * R[1, i] + z * R[2, i] for i in range(3)); rr = np.sqrt(u * u + w * w); surf = q + rr ** 2 / .125; e = (np.sqrt((u / .060) ** 2 + (w / .052) ** 2) - 1) * .05 + .011 * n1 + .0035 * n2; t = lambda o, a: np.abs(surf - o) - a
    B.D = np.minimum(np.maximum(t(0, .0018), e), np.minimum(np.maximum(t(.0020, .0020), np.abs(e + .0065) - .0026), np.maximum(t(.0030, .0032), np.minimum(np.abs(rr - .017) - .0022, rr - .0065)))); B.D = np.minimum(B.D, np.sqrt((rr - .034) ** 2 + (surf - .001) ** 2 + ((np.mod(np.arctan2(w, u) * 18 / 2 / np.pi, 1) - .5) * .0119) ** 2) - .0031).astype(F)
    P = empty(v); k = 1.2 if low else 1; rope(P, ring((-.243, 1.392, .008), (1, .30, .05), .044, .042, 50, turns=2.1, lift=.012, wob=.002, seed=3), .0050 * k)
    for zz, q0 in ((.050, 0), (-.034, 1)): rope(P, spline([[-.236, 1.440, zz * .8], [-.200, 1.478, zz * .75], [-.145, 1.502, zz * .6], [-.100, 1.500, zz * .5 + .006], [-.072, 1.492, zz * .3 + .01]], 30), .0048 * k)
    return v, [(CLAY, None), (BRONZE, B), (ROPE, P)], Sm
def cells(st, hem, seed, holes, rips, res):
    """What sun and thorns left of a cloth. hem(s, t) > 0 is gone."""
    c = (st[:-1, :-1] + st[1:, 1:]) / 2; p = np.concatenate([c, np.full(c.shape[:2] + (1,), seed * 1.7)], 2).reshape(-1, 3).astype(F); n1, n2 = fbm_arr(p, 14, 3, seed).reshape(c.shape[:2]), fbm_arr(p, 60, 2, seed + 1).reshape(c.shape[:2]); keep = hem(c[..., 0], c[..., 1]) + .030 * n1 + .012 * n2 < 0
    for x, y, r in holes: keep &= np.sqrt((c[..., 0] - x) ** 2 + ((c[..., 1] - y) * .7) ** 2) + .012 * n1 + .010 * n2 > r
    for x, y0, y1 in rips: u = (c[..., 1] - y0) / (y1 - y0); keep &= (np.abs(c[..., 0] - x - .010 * np.sin(c[..., 1] * 40 + x * 90)) > res * .35 + .008 * np.clip(u, 0, 1)) | (u < 0) | (u > 1.2)
    from scipy.ndimage import label; L, k = label(keep); q = np.bincount(L.ravel()); q[0] = 0; return L == q.argmax()
def binding(a):
    """Where the rope of the dead runs: over the crown, before the ears, under the jaw. a = 0 at the crown, positive to his left."""
    a = np.asarray(a, float); G = body_guide(); P = np.stack([.105 * np.sin(a), 1.640 + .140 * np.cos(a), .050 - .042 * np.cos(a) + .006 * np.sin(2 * a)], 1); P = G.cling(P, 14); return P, G.normal(P, 4)
def part_band(h, lo=None, hi=None, low=False):
    """The cord that closed his jaw when they laid him out. It did not hold."""
    from gear import rope, knot
    v = box_vol(h, (-.125, 1.47, -.10), (.125, 1.80, .19)); a = np.linspace(-.9, 2 * np.pi * 2 - .9, 120); k = 1.25 if low else 1; P, N = binding(a + .05 * np.sin(a * .5)); P[:, 2] += .0052 * np.sin(a * .5 + .6); on = ss(-.55, .2, np.cos(a)); rope(v, P + N * (.0055 + .0075 * on)[:, None], .0050 * k); K, n = binding([-.95]); K = K[0] + n[0] * .016; knot(v, K, .0050 * k, .011, N=tuple(n[0])); [rope(v, spline([K, K + [-.008, -.020, .008 * q], K + [-.008, -.05 - .015 * q, .010 * q + .004]], 20), .0044 * k) for q in (-1, 1)]; return v, [(ROPE, None)], v.D.copy()
def shawl(res=.0085):
    """var_c: what is left of the sheet he was wrapped in, still caught under the cord."""
    import cloth; W, H = .56, .70; nx, ny = int(W / res) + 1, int(H / res) + 1; s, t = np.meshgrid(np.linspace(-W / 2, W / 2, nx), np.linspace(0, H, ny)); st = np.stack([s, t], 2); hem = lambda x, y: np.maximum.reduce([y - (.455 + .085 * np.sin(x * 11 + 1.2) + .05 * np.sin(x * 27)), x - .130 - .13 * ss(.19, .32, y), -x - .215, .085 - .055 * ss(.02, -.16, x) + .018 * np.sin(x * 46) - y]); keep = cells(st, hem, 31, [(-.13, .30, .022), (.10, .40, .026), (-.05, .245, .013)], [(.045, .27, .52), (-.165, .22, .48), (-.105, .30, .52), (-.03, .33, .52), (.095, .25, .48), (.135, .22, .45), (-.20, .10, .30), (-.075, .20, .50), (.010, .26, .50)], res)
    G = Vol.load_like(body_guide()); a = np.linspace(-np.pi * .98, np.pi * .98, 400); B, N = binding(a); B = B + N * .0065; L = np.r_[0, np.cumsum(np.linalg.norm(np.diff(B, axis=0), axis=1))]; L -= np.interp(0, a, L); line = np.stack([np.interp(s[0], L, B[:, i]) for i in range(3)], 1); ox = np.stack([np.interp(s[0], L, N[:, i]) for i in range(3)], 1); t0 = .165; u = (t - t0)[..., None]; P = line[None] + np.array([0, 0, -1.]) * u * .97 + ox[None] * np.minimum(np.abs(u) * .8, .035) + np.array([0, .001, 0]) * np.sin(s * 60 + t * 31)[..., None]
    pin = np.zeros((ny, nx)); j = np.argmin(np.abs(t[:, 0] - t0)); pin[j - 1:j + 1, np.abs(s[0]) < .185] = 1; P = cloth.drape(P, st, keep, G, pin, steps=300, its=16, thick=.0062, fric=.8, wind=(.2, 0, -.3)); return dict(P=cloth.smooth(P, keep, 2), st=st, keep=keep, up=1)
def loin(res=.0085):
    """What is left of his dhoti, under the rope."""
    import cloth; per = .86; full = 1.34; W = per * full; H = .40; nx, ny = int(W / res) + 1, int(H / res) + 1; s, t = np.meshgrid(np.linspace(0, W, nx), np.linspace(0, H, ny)); st = np.stack([s, t], 2); th = s[0] / W * 372 - 96                                       # starts and ends on his right hip
    long_ = lambda x: .255 + .085 * np.sin(x / W * 6.28 * 1 + .6) + .035 * np.sin(x / W * 6.28 * 3 + 1.1); hem = lambda x, y: np.maximum.reduce([y - long_(x), .006 - x, x - W + .006, -1 + 0 * y]); keep = cells(st, hem, 47, [(.34, .17, .018), (.72, .13, .014), (.95, .19, .022)], [(.27, .10, .40), (.46, .15, .40), (.60, .07, .40), (.84, .12, .40), (1.02, .09, .40)], res)
    G = Vol.load_like(body_guide()); y0 = 1.050 + .010 * np.sin(np.radians(th + 40)); wp = np.interp(th, [-96, -90, 264, 276], [.5, 0, 0, 1]); T0 = tor(y0, th); N0 = G.normal(T0, 4); base_ = T0 + N0 * (.0055 + .0045 * (1 + np.sin(s[0] * 210 + 2 * np.sin(s[0] * 23))) + .004 * wp)[:, None]; out = np.stack([np.sin(np.radians(th)), 0 * th, np.cos(np.radians(th))], 1); k = t[..., None]; P = base_[None] + out[None] * (k * .10 + .030 * ss(0, .05, k)) + np.array([0, -1., 0]) * k * .98 + out[None] * np.minimum(k * 3, 1) * (.010 * np.sin(s * 95 + 1.5 * np.sin(s * 17)))[..., None]
    pin = np.zeros((ny, nx)); pin[:2] = 1; P = cloth.drape(P, st, keep, G, pin, steps=260, its=16, thick=.0055, fric=.25, wind=(.3, 0, -.6)); return dict(P=cloth.smooth(P, keep, 2), st=st, keep=keep, up=1)
def blade(h, lo=None, hi=None, low=False):
    """weapon: a harvest sickle beaten straight enough to kill. Grip at the origin, blade along +Z, edge towards -Y; later turned into the hand."""
    from gear import rope
    v = box_vol(h, (-.030, -.135, -.16), (.030, .135, .74)); z = np.linspace(.085, .70, 40); q = (z - .085) / .615; sp = .018 - .085 * np.sin(q * 2.15 + .05) * q ** .8 + .12 * q ** 3.0; wd = (.026 + .020 * np.sin(np.clip(q * 1.25, 0, 1) * 3.14) ** 1.2 + .010 * q) * np.where(q > .80, np.sqrt(np.clip((1 - q) / .20, 0, 1)), 1) + .0006
    X, Y, Z = (a.astype(F) for a in np.ix_(v.ax(0), v.ax(1), v.ax(2))); zc = v.ax(2); c = np.interp(zc, z, sp).astype(F)[None, None, :]; w = np.interp(zc, z, wd, left=.012, right=.0).astype(F)[None, None, :]; u = (Y - c) / np.maximum(w, 1e-4); th = (.0042 * (1 - .45 * np.clip((Z - .08) / .62, 0, 1))) * np.where(u > -.25, 1 - .25 * np.abs(u), np.clip((u + 1) / .75, 0, 1) * .94 + .06); rng = np.random.default_rng(8); notch = np.zeros(v.n[2], F)
    for zz, dd, ww in zip(rng.uniform(.16, .66, 11), rng.uniform(.002, .008, 11), rng.uniform(.004, .011, 11)): notch = np.maximum(notch, dd * np.clip(1 - np.abs(zc - zz) / ww, 0, 1))
    wv = nz(v, 55, 11, .1) * .0012; lowe = (c - w) - Y + notch[None, None, :] + wv; B = np.maximum(np.maximum(np.abs(X) - th + nz(v, 90, 12, .1) * .0005, np.maximum(lowe, Y - c - w + wv)), np.maximum(.075 - Z, Z - .70)); ful = np.maximum(np.abs(u - .35) * w - .0035, np.maximum(.12 - Z, Z - .50)); B = B + .0011 * ss(.0015, -.0015, ful) * (np.abs(X) > .0008); v.D = (B * .8).astype(F)
    L = empty(v); P = empty(v); z2 = np.linspace(-.115, .070, 20); yy = .020 * np.sin((z2 + .115) * 9) - .002; L.stroke(np.stack([0 * z2, yy * .55, z2], 1), .0150, .0125, N=(1, 0, 0), k=.002); t = np.linspace(0, 1, 420); zz = -.100 + .155 * t; P0 = np.stack([.0155 * np.cos(t * 2 * np.pi * 12), .0178 * np.sin(t * 2 * np.pi * 12) + np.interp(zz, z2, yy * .55), zz], 1); P.stroke(P0, .0040, .0026, N=np.stack([np.cos(t * 2 * np.pi * 12), np.sin(t * 2 * np.pi * 12), 0 * t], 1), k=.0008)
    Bz = empty(v); Bz.ell((0, -.004, -.124), (.0185, .0205, .0150), k=.002); Bz.stroke([[0, -.036, .074], [0, -.012, .080], [0, .020, .080], [0, .046, .070]], [.0062, .0095, .0095, .0055], [.0075, .0110, .0110, .0060], N=(1, 0, 0), k=.003); rope(P, spline([[.004, -.012, -.132], [.010, -.045, -.140], [.006, -.082, -.146], [-.004, -.118, -.140]], 30), .0036, pitch=.018)
    return v, [(IRON, None), (LEATHER, L), (ROPE, P), (BRONZE, Bz)], v.D.copy()
RIG, BV, BF, BW, _ = rig.load(NAME)
# ------------------------------------------------------------------------------------------------ what make.py needs to know
PARTS = {'body': dict(tris=(25000, 5400, 1450), hlow=.0030, tile=.24, cloth=[loin], ctris=[(2300, 620, 170)], cden=1.1),
         'var_a': dict(fn=part_ridges, calm=.0015, hlow=.0024, h=.0013, tris=(1900, 520, 150), den=.85, bone='DEF-head'),
         'var_b': dict(fn=part_shoulder, calm=.0022, hlow=.0022, h=.0012, tris=(2600, 700, 190), den=.85, bone=None),
         'var_c': dict(fn=part_band, hlow=.0019, h=.0011, tris=(900, 260, 70), den=.8, bone=None, cloth=[shawl], ctris=[(1700, 480, 130)], cden=1.1),
         'weapon': dict(fn=blade, hlow=.0018, h=.0011, tris=(2000, 560, 150), den=1.15, bone='DEF-hand.R', space='own')}
def heat(P, dp, d):
    """Where he still burns: behind the eyes, in the throat, round the heart, in the bowl of the belly."""
    x, y, z = P[:, 0], P[:, 1], P[:, 2]; g = lambda c, r: np.exp(-((P - np.array(c, F)) ** 2).sum(1) / (r * r)); crack = ss(.0042, .0105, dp); inn = ss(.016, .026, dp); body = d['own'] == 0
    eye = np.maximum(g((.033, 1.624, .060), .040), g((-.033, 1.624, .060), .040)) * ss(.007, .016, dp); skl = g((0, 1.645, .010), .070) * inn * .8; thr = g((.002, 1.540, .085), .036) * ss(.008, .018, dp) * .9; heart = g((.030, 1.290, .075), .115) * crack * .95; bel = ss(1.135, 1.025, y) * inn * (np.abs(x) < .15) * (y > .99) * .95 + g((0, 1.17, .02), .10) * inn * .30; stray = crack * ss(.66, .80, nz_(P, 3.3, 77)) * .55 * (y > .3)
    return np.maximum.reduce([eye * 1.15, skl, thr, heart, bel, stray]) * body
def nz_(P, f, s): return .5 + .75 * fbm_arr(P.astype(F), f, 3, s).astype(F)
def hem_dirt(P, own): return np.where(own == 1, ss(.95, .72, P[:, 1]) * .8, .15).astype(F)
def border(s, t, own, st): a = np.abs(t - .030 - .002 * np.sin(s * 40)) < .010; b = np.abs(t - .050) < .0022; return ((a | b) * (own != 1)).astype(F) + (own == 1) * (((np.abs(t - .19) < .011) | (np.abs(t - .213) < .0025)) * .8).astype(F)
def keen(P): return ss(-.030, -.055, P[:, 1] + .0) * (P[:, 2] > .09) * .8
def stain(P, N, c, d): w = ss(.42, .05, P[:, 1] + .10 * (nz_(P, 7, 78) - .5)) * (d['own'] == 0); return c + (c * np.array([.72, .60, .47], F) - c) * (w * .55)[:, None]
HEIGHT = 1.74; GRIP = (np.array([[0., 1, 0], [-1, 0, 0], [0, 0, 1]]), np.array([-.781, 1.364, .030])); _T = {}
def nearest(V, k=6, pw=2.):
    from scipy.spatial import cKDTree; d, i = _T.setdefault('b', cKDTree(BV)).query(V, k=k); w = 1 / (d + 1e-3) ** pw; w /= w.sum(1, keepdims=True); return (BW[i] * w[..., None]).sum(1)
def only(V, **w): W = np.zeros((len(V), len(RIG.names))); [W.__setitem__((slice(None), RIG.ix['DEF-' + k.replace('_L', '.L').replace('_R', '.R').replace('spine003', 'spine.003')]), v) for k, v in w.items()]; return W / W.sum(1, keepdims=True)
def plate_of(V):
    from scipy.spatial import cKDTree; A = _T.setdefault('A', np.load(f'{S}/{NAME}.sites.npz')['A']); return _T.setdefault('p', cKDTree(A)).query(V)[1]
def weights(p, kind, V, st):
    x, y, z = V.T
    if p == 'body' and kind < 0:
        W = nearest(V); i = plate_of(V); n = i.max() + 1; c = np.bincount(i, minlength=n); M = np.stack([np.bincount(i, W[:, j], minlength=n) for j in range(W.shape[1])], 1) / np.maximum(c, 1)[:, None]; r = .62 * (1 - ss(1.49, 1.55, y) * (np.abs(x) < .13) * .6) * (1 - ss(.66, .71, np.abs(x)) * .7); W = W + (M[i] - W) * r[:, None]                                       # plates move as plates; the cracks between them take the bend
        pot = np.linalg.norm(V - POT, axis=1) < .062; pot &= (x < -.137) | (np.linalg.norm(V - POT, axis=1) < .040); W[pot] = only(V[pot], hips=1); return W
    if p == 'body': k = ss(1.02, .76, y) * .82; l = ss(-.075, .075, x); return only(V, hips=1 - k, thigh_L=k * l, thigh_R=k * (1 - l))
    if p == 'var_b': return mud.even(V, nearest(V, 24, 1.), .026)
    if kind < 0: return only(V, head=np.ones(len(V)))
    k = ss(1.43, 1.58, y); return only(V, head=k, neck=(1 - k) * .3, spine003=(1 - k) * .7)
def crumble(p, kind, V, st):
    """0 falls first: fingertips, toes, hems, horn tips. 1 last: the breast."""
    x, y, z = V.T
    if p == 'weapon': return ss(.72, -.12, z) * .5
    d = np.sqrt((x * 1.0) ** 2 + ((y - 1.25) * np.where(y > 1.25, 1.35, .74)) ** 2 + (z * .6) ** 2) / .92; c = 1 - d
    if kind >= 0: c = np.minimum(c, .12 + (.30 if p == 'body' else .45) - st[:, 1] * 1.1)
    elif p == 'body': h = np.sin(plate_of(V) * 12.9898) * 43758.5453; c = c + ((h - np.floor(h)) - .5) * .16
    elif p == 'var_a': c = .42 - (y - 1.63) * 1.2
    return np.clip(c, 0, 1)
def occupied(lo, hi): return ((BV > lo - .05) & (BV < hi + .05)).all(1).any()
def fine(c): return .00095 if c[1] > 1.47 and abs(c[0]) < .15 else .0011 if abs(c[0]) > .62 else .00135
def density(p, C, depth):
    if p != 'body': return np.ones(len(C))
    x, y, z = np.abs(C[:, 0]), C[:, 1], C[:, 2]; d = np.ones(len(C)); d = np.where((y > 1.47) & (x < .13), 1.35, d); d = np.where((y > 1.49) & (x < .10) & (z > .035) & (y < 1.70), 1.9, d); d = np.where(x > .68, 1.25, d); d = np.where((y < .12), .85, d); d = np.where(depth > .020, d * .55, d); return d
def soft(X, Y, Z): return (1 - ss(1.50, 1.56, Y) * (np.abs(X) < .14)) * (1 - ss(.64, .70, np.abs(X))) * (1 - .6 * ss(.14, .08, Y))
def warp(V, back):
    """Give the head and the hands more room, so decimation spends triangles there."""
    V = V.copy(); y = np.linspace(1.40, 1.82, 400); s = 1 + .75 * ss(1.47, 1.55, y); Y = 1.40 + np.concatenate([[0], np.cumsum((s[1:] + s[:-1]) / 2 * np.diff(y))]); x = np.linspace(.60, 1.0, 400); q = 1 + .5 * ss(.64, .71, x); X = .60 + np.concatenate([[0], np.cumsum((q[1:] + q[:-1]) / 2 * np.diff(x))]); hd = V[:, 1] > 1.40; ax = np.abs(V[:, 0]); hn = (ax > .60) & ~(hd & (ax < .3))
    if not back: k = np.interp(V[hd & ~hn, 1], y, s); a = hd & ~hn & (ax < .3); k = np.interp(V[a, 1], y, s); V[a, 0] *= k; V[a, 2] = .04 + (V[a, 2] - .04) * k; V[a, 1] = np.interp(V[a, 1], y, Y); k = np.interp(ax[hn], x, q); V[hn, 1] = 1.396 + (V[hn, 1] - 1.396) * k; V[hn, 2] *= k; V[hn, 0] = np.sign(V[hn, 0]) * np.interp(ax[hn], x, X)
    else: a = hd & ~hn & (ax < .6); yo = np.interp(V[a, 1], Y, y); k = np.interp(yo, y, s); V[a, 0] /= k; V[a, 2] = .04 + (V[a, 2] - .04) / k; V[a, 1] = yo; xo = np.interp(ax[hn], X, x); k = np.interp(xo, x, q); V[hn, 1] = 1.396 + (V[hn, 1] - 1.396) / k; V[hn, 2] /= k; V[hn, 0] = np.sign(V[hn, 0]) * xo
    return V
if __name__ == '__main__':
    import time; t = time.time(); a = sys.argv[1]
    if a == 'prep': prep()
    print(a, round(time.time() - t, 1), 's')
