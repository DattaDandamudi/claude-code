"""The Shushka brute: a river bank that stood up. Bull shoulders under boulders, river stones caught in the clay, arms too long, the head sunk forward; a rent down the chest with the last fire in it.
Sculpted at the height of a man and scaled by SIZE when packed, so 1 unit here is 1.62 m in the game."""
from clay import *
from numba import njit, prange
from cfg import *
import mud, rig
from scipy.ndimage import gaussian_filter
from husk import cells, mir, empty, box_vol
NAME = 'brute'; SIZE = 1.62; CALM = (.0072, .0030); HEIGHT = 2.6; LO, HI = np.array([-1.26, -.02, -.34]), np.array([1.26, 1.64, .42]); CLAY, ROPE, BRONZE, CLOTH, IRON, LEATHER, STONE, WOOD = range(8); EMIT = 4; MACE = 20; THREAD = .0048
def bend(P):
    """A man's proportions -> his: wide, short in the leg, long in the arm, head low and forward."""
    P = np.atleast_2d(np.asarray(P, float)); x, y, z = P.T; s = np.sign(x); a = np.abs(x); leg = ss(.97, .82, y); arm = ss(.20, .34, a) * (y > 1.15); tx = np.interp(a, [0, .22, .47, .76, 1.0], [0, .262, .545, .905, 1.225]); lx = .117 * 1.24 + (a - .117) * 1.30; X = tx * (1 - leg) + np.maximum(lx, a * .6) * leg
    th = np.interp(a, [.2, .30, .47, .62, .72, .80, 1.], [1, 1.12, 1.18, 1.52, 1.30, 1.34, 1.30]); y = np.where(arm > 0, 1.41 + (y - 1.41) * (1 + (th - 1) * arm), y); z = np.where(arm > 0, .012 + (z - .012) * (1 + (th - 1) * arm), z); Y = np.where(y < .93, y * .84, .7812 + (y - .93)); z = z * (1 + .12 * (1 - arm) * (1 - leg)) + 0; z = np.where(leg > 0, z * (1 + .22 * leg), z); H = ss(1.475, 1.60, P[:, 1]) * (a < .2); Y = Y + H * (-.105 + (P[:, 1] - 1.62) * -.06); z = z + H * .115; return np.stack([s * X, Y, z], 1)
RIG, BV, BF, BW, _ = rig.load(NAME); BV = bend(BV); RIG.restP = [bend(p)[0] if n != 'root' else p for n, p in zip(RIG.names, RIG.restP)]; RIG.hipScale = float(RIG.restP[RIG.ix['DEF-hips']][1] / RIG.u.P[RIG.ix['DEF-hips']][1])
J = lambda n: np.asarray(RIG.restP[RIG.ix['DEF-' + n]])
def smooth_body():
    import trimesh; p = f'{S}/{NAME}.smooth.npz'; tr = np.concatenate([BF[:, [0, 1, 2]], BF[:, [0, 2, 3]]]); V, Fq = trimesh.remesh.subdivide_loop(BV, tr, 1); np.savez(p, V=V, F=Fq)
def base(h, lo, hi):
    p = f'{S}/{NAME}.base25.npz'
    if not os.path.exists(p): smooth_body(); b = np.load(f'{S}/{NAME}.smooth.npz'); v = Vol.from_mesh(b['V'], b['F'], .0035, lo=LO - .01, hi=HI + .01, band=.05); np.savez(p, D=v.D.astype(np.float16), lo=v.lo, h=v.h)
    z = np.load(p); v = Vol.__new__(Vol); v.D, v.lo, v.h = z['D'].astype(F), z['lo'], float(z['h']); v.n = v.D.shape; return v.sub(h, lo, hi).blur(max(.0042, h * .6))
def masses(v):
    st = v.stroke
    for s in (1, -1):
        m = lambda P: mir(P, s)
        v.ell(m([.150, 1.335, -.085]), [.135, .125, .105], k=.07); v.ell(m([.275, 1.285, .005]), [.105, .100, .105], k=.05); st(m([[.055, 1.39, .02], [.15, 1.385, -.01], [.26, 1.345, .0]]), [.075, .085, .080], k=.05)
        st(m([[.30, 1.265, .01], [.42, 1.262, .012], [.54, 1.262, .008]]), [.082, .078, .070], k=.04); v.ell(m([.43, 1.305, .01]), [.095, .050, .055], k=.04); v.ell(m([.685, 1.275, .004]), [.150, .082, .086], k=.05); st(m([[.545, 1.262, -.03], [.56, 1.262, -.075]]), [.050, .030], k=.03); v.ell(m([.965, 1.266, .020]), [.075, .040, .070], k=.03)
        v.ell(m([.105, 1.225, .125]), [.115, .085, .065], k=.05); v.ell(m([.155, 1.09, -.03]), [.075, .15, .10], k=.06); st(m([[.150, .74, .02], [.150, .55, .03], [.147, .44, .02]]), [.108, .096, .078], k=.05); v.ell(m([.147, .425, .050]), [.060, .062, .045], k=.03); st(m([[.147, .36, -.035], [.147, .24, -.04], [.147, .09, -.03]]), [.072, .070, .052], k=.04); v.ell(m([.150, .035, .05]), [.075, .050, .125], k=.03)
        for f, r in (('f_index', .0180), ('f_middle', .0185), ('f_ring', .0178), ('f_pinky', .0160), ('thumb', .0195)):
            p = [J(f'{f}.0{i}.L') for i in (1, 2, 3)]; d = unit(p[2] - p[1]); tip = p[2] + d * .038 + [0, -.004, 0]; st(m([p[0] - d * .03, p[0], p[1], p[2], tip]), [r, r * 1.05, r * .95, r * .86, r * .62], k=.010); [v.ell(m(q), r * 1.16, k=.008) for q in p]
    v.ell([0, 1.36, -.115], [.16, .125, .115], k=.07); v.ell([0, .93, .070], [.150, .120, .105], k=.07); v.ell([0, 1.17, .115], [.10, .05, .05], k=.05); return v
def face(v):
    """Origin between the eyes of the low, thrust-out head. A face the river has worn down: brows drawn up, mouth fallen open. One socket holds a stone."""
    o = bend([[0, 1.645, .150]])[0]; st = v.stroke; q = lambda P, s=1: mir(np.asarray(P, float), s) + o; v.ell(q([0, .065, -.075]), [.080, .070, .095], k=.03); v.ell(q([0, -.085, -.055]), [.066, .058, .080], k=.03)
    for s in (1, -1):
        st(q([[.006, .030, .010], [.030, .027, .012], [.054, .010, .000], [.074, -.012, -.030]], s), [.0105, .0115, .0105, .009], k=.014); st(q([[.026, -.050, .006], [.050, -.046, -.004], [.070, -.032, -.038]], s), [.0110, .0125, .0110], k=.014); v.ell(q([.0345, -.010, .004], s), [.0235, .0200, .034], k=.008, op=CUT, R=rot((0, 0, 1), -16 * s)); st(q([[.070, -.05, -.072], [.060, -.108, -.045], [.036, -.140, -.012], [.0, -.148, .000]], s), [.011, .0125, .0120, .0115], k=.022); v.ell(q([.056, -.080, -.018], s), [.022, .032, .034], k=.022, op=CUT); st(q([[.018, -.055, .016], [.032, -.085, .006], [.030, -.118, -.004]], s), [.0055, .0055, .005], k=.010)
    v.ell(q([.002, -.097, .008]), [.0270, .0280, .050], k=.008, op=CUT); v.ell(q([0, -.038, .032]), [.011, .014, .018], k=.005, op=CUT); [v.ell(q([x, -.0745 - .044 * up, .000 - 6. * x * x]), [.0052, .0075, .0060], k=.002) for x, up in ((-.016, 0), (-.005, 0), (.017, 0), (-.012, 1), (.010, 1))]; return v
def stones():
    """Boulders and river stones: centre, size, turn, seed. The same list everywhere."""
    p = f'{S}/{NAME}.stones.npz'
    if os.path.exists(p): return dict(np.load(p))
    rng = np.random.default_rng(21); G = guide(); C, R_, T, K = [], [], [], []
    big = []
    def put(c, r, kind, sink=.45, flat=.8, n=None):
        if n is None: big.append((c, r, kind, sink, flat)); return
        M = frame(unit(n + rng.normal(size=3) * .25), rng.normal(size=3)); r = np.array([r * rng.uniform(.95, 1.15), r * rng.uniform(.82, 1.0), r * flat * rng.uniform(.85, 1.1)]); C.append(c + n * r[2] * (1 - 2 * sink)); R_.append(r); T.append(M); K.append(kind)
    for q, r in (((.300, 1.40, .000), .118), ((.205, 1.44, -.090), .100), ((.390, 1.36, -.045), .078), ((.365, 1.36, .075), .074), ((.240, 1.41, .085), .070), ((.305, 1.36, -.120), .072), ((.120, 1.47, -.040), .066)): put(q, r, 0)
    for q, r in (((-.285, 1.41, .010), .126), ((-.190, 1.44, -.105), .092), ((-.400, 1.35, .010), .086), ((-.330, 1.35, -.105), .080), ((-.300, 1.37, .100), .066), ((-.125, 1.46, -.020), .060), ((-.455, 1.335, -.04), .054)): put(q, r, 0)
    for q, r in (((.015, 1.49, -.150), .098), ((.105, 1.42, -.200), .070), ((-.100, 1.41, -.210), .078), ((.0, 1.33, -.240), .066), ((-.075, 1.26, -.20), .048), ((.090, 1.27, -.20), .050), ((.66, 1.37, .02), .060), ((.755, 1.35, -.02), .050), ((.70, 1.33, .09), .042), ((-.70, 1.36, .03), .066), ((-.80, 1.34, .00), .046), ((-.62, 1.34, -.06), .044), ((.552, 1.27, -.10), .038), ((-.552, 1.27, -.10), .040), ((.150, .43, .11), .050), ((-.150, .43, .11), .046), ((.235, .60, .02), .046), ((-.240, .66, .03), .052), ((.205, .28, .0), .034), ((-.20, .25, .02), .036)): put(q, r, 0, .5, .7)
    c_ = G.cling(np.array([b[0] for b in big], float), 8); n_ = G.normal(c_, 4); q_ = list(big); [put(a, *b[1:], n=n) for a, b, n in zip(c_, q_, n_)]
    C.append(bend([[0, 1.645, .150]])[0] + [.0345, -.012, -.010]); R_.append(np.array([.0215, .0185, .0170])); T.append(frame((.25, .1, 1))); K.append(1)                  # his left eye
    z = np.load(f'{S}/{NAME}.pick.npz'); P, PN = z['P'], z['PN']; w = (fbm_arr(P.astype(F), 3.4, 3, 9) > .05) & (P[:, 1] < 1.5) & ~((P[:, 2] > .16) & (P[:, 1] > 1.28)) & (np.abs(P[:, 0]) < .88); P, PN = P[w], PN[w]; done = np.array(C); dr = np.array([r.max() for r in R_])
    for j in rng.permutation(len(P))[:5000]:
        q = P[j]
        r = .0095 + .024 * rng.random() ** 2.2
        if (np.linalg.norm(done - q, axis=1) < dr * .96 + r * .95).any() or len(C) > 330: continue
        put(q.astype(float), r, 1, .58, .72, n=PN[j].astype(float)); done = np.array(C); dr = np.array([x.max() for x in R_])
    d = dict(C=np.array(C), R=np.array(R_), T=np.array(T), K=np.array(K)); np.savez(p, **d); print('stones', len(C), 'boulders', int((np.array(K) == 0).sum())); return d
@njit(parallel=True, fastmath=True, cache=True)
def _stones(D, lo, h, C, R, T, K, N, O):
    nx, ny, nz_ = D.shape
    for i in prange(nx):
        x = lo[0] + i * h
        for s in range(len(C)):
            rm = max(R[s, 0], R[s, 1], R[s, 2]) * 1.25; X = x - C[s, 0]
            if abs(X) > rm: continue
            sc = (R[s, 0] + R[s, 1] + R[s, 2]) / 3 * .9 if K[s] == 0 else min(R[s, 0], R[s, 1], R[s, 2]) * .95
            j0 = max(0, int(np.ceil((C[s, 1] - rm - lo[1]) / h))); j1 = min(ny, int((C[s, 1] + rm - lo[1]) / h) + 1); k0 = max(0, int(np.ceil((C[s, 2] - rm - lo[2]) / h))); k1 = min(nz_, int((C[s, 2] + rm - lo[2]) / h) + 1)
            for j in range(j0, j1):
                Y = lo[1] + j * h - C[s, 1]
                for k in range(k0, k1):
                    Z = lo[2] + k * h - C[s, 2]; u = (X * T[s, 0, 0] + Y * T[s, 0, 1] + Z * T[s, 0, 2]) / R[s, 0]; w = (X * T[s, 1, 0] + Y * T[s, 1, 1] + Z * T[s, 1, 2]) / R[s, 1]; n = (X * T[s, 2, 0] + Y * T[s, 2, 1] + Z * T[s, 2, 2]) / R[s, 2]; e = np.sqrt(u * u + w * w + n * n) - 1
                    if K[s] == 1 or e > .30 or e < -.75: d = e * sc
                    else:
                        m = e
                        for q in range(15): f = u * N[s, q, 0] + w * N[s, q, 1] + n * N[s, q, 2] - O[s, q]; m = max(m, f)
                        a = np.exp((e - m) * 16)
                        for q in range(15):
                            f = u * N[s, q, 0] + w * N[s, q, 1] + n * N[s, q, 2] - O[s, q] - m
                            if f > -.35: a += np.exp(f * 16)
                        d = (m + np.log(a) / 16) * sc
                    if d < D[i, j, k]: D[i, j, k] = d
def _facets(n):
    N, O = np.zeros((n, 15, 3)), np.zeros((n, 15))
    for i in range(n): rng = np.random.default_rng(100 + i); q = rng.normal(size=(15, 3)); N[i] = q / np.linalg.norm(q, axis=1, keepdims=True); O[i] = rng.uniform(.66, .93, 15)
    return N, O
def set_stones(v, low=False):
    o = empty(v); Q = stones(); N, O = _facets(len(Q['C'])); rm = Q['R'].max(1); ok = ((Q['C'] + 1.3 * rm[:, None] > v.lo) & (Q['C'] - 1.3 * rm[:, None] < v.hi)).all(1) & ~((rm < .017) & low); _stones(o.D, np.asarray(o.lo, float), float(o.h), *(np.ascontiguousarray(Q[k][ok]) for k in 'CRTK'), N[ok], O[ok])
    b = np.abs(o.D) < .03; w = nz(o, 16, 61, .06) * .0040 + nz(o, 48, 62, .05) * .0016 + nz(o, 140, 63, .03) * .0005; o.D += w * b; return o
def stone_id(P):
    from scipy.spatial import cKDTree; Q = stones(); d, i = cKDTree(Q['C']).query(P, k=12); return np.take_along_axis(i, np.argmin(d / Q['R'].mean(1)[i], 1)[:, None], 1)[:, 0]
def guide():
    p = f'{S}/{NAME}.guide.npz'
    if not os.path.exists(p) or 'bent' not in np.load(p).files: v = base(.005, LO, HI); masses(v); face(v); np.savez(p, D=v.D, lo=v.lo, h=v.h, bent=1)
    b = np.load(p); G = Vol.__new__(Vol); G.D, G.lo, G.h = b['D'], b['lo'], float(b['h']); G.n = G.D.shape; return G
body_guide = guide
def prep():
    G = guide(); hc = bend([[0, 1.62, .05]])[0]
    def size(P): x, y, z = np.abs(P[:, 0]), P[:, 1], P[:, 2]; q = np.full(len(P), .072); q = np.where((x > .30) & (y > 1.1), .058, q); q = np.where(y < .74, .062, q); hd = ss(.17, .12, np.linalg.norm(P - hc, axis=1)) * (z > .02); q += (.036 - q) * hd; q += (.030 - q) * ss(.86, .93, x); q += (.036 - q) * ss(.12, .06, y); return q
    def lost(P): x, y = np.abs(P[:, 0]), P[:, 1]; return np.where((y > .15) & (x < .88), .075, 0) * (np.linalg.norm(P - hc, axis=1) > .14)
    mud.sites(f'{S}/{NAME}.sites.npz', G, size, lost, lost, seed=9, ratio=.44, ref=.060); z = np.load(f'{S}/{NAME}.sites.npz'); np.savez(f'{S}/{NAME}.pick.npz', P=z['P'], PN=z['PN']); p = f'{S}/{NAME}.stones.npz'; os.path.exists(p) and os.remove(p); stones()
def sculpt(h, lo=LO, hi=HI, low=False):
    lo, hi = np.maximum(lo, LO), np.minimum(hi, HI); v = base(h, lo, hi); masses(v); face(v); Z_ = dict(np.load(f'{S}/{NAME}.sites.npz')); Sm = v.D.copy(); CIJ = mud.plates(v, Z_['A'], Z_['B'], Z_['par'], warp=.0090, wf=17, seed=12, inner=.045, outer=.016); hc = bend([[0, 1.62, .05]])[0]
    X, Y, Z = np.ix_(v.ax(0), v.ax(1), v.ax(2)); X, Y, Z = X.astype(F), Y.astype(F), Z.astype(F); hd = ss(.17, .12, np.sqrt((X - hc[0]) ** 2 + (Y - hc[1]) ** 2 + (Z - hc[2]) ** 2)); hn = ss(.88, .95, np.abs(X)); mask = (1 - .50 * np.maximum(hd, hn)).astype(F)
    mud.mud(v, Sm, CIJ, Z_, lift=.0042, tilt=.075, curl=.0036, clen=.014, w=(.0018, .0052), pwide=.22, wide=.011, depth=.0130, core=.0150, seed=13, low=low, mask=mask, rough=.0022); rent(v, Sm, X, Y, Z); v.S = Sm; v.CIJ = CIJ; v.mask = mask; return v
def rent(v, Sm, X, Y, Z):
    """The split down his chest, where the bank gave way; sockets and throat opened."""
    D = v.D; o = bend([[0, 1.645, .150]])[0]
    v.ell(np.array([-.0345, -.010, -.022]) + o, [.0165, .0135, .036], k=.004, op=CUT); v.ell(np.array([.002, -.097, -.020]) + o, [.019, .019, .050], k=.005, op=CUT)
    if v.hi[2] > .05 and v.lo[1] < 1.3 and v.hi[1] > .85 and v.lo[0] < .2 and v.hi[0] > -.2:
        n1, n2 = nz(v, 15, 71, .2), nz(v, 50, 72, .2)
        for P, W, dp in (([[.045, 1.265], [.020, 1.20], [.052, 1.13], [.010, 1.06], [.035, .98], [.010, .92]], [.004, .016, .030, .034, .022, .003], .085), ([[.046, 1.135], [.10, 1.165], [.145, 1.15], [.19, 1.175]], [.020, .014, .010, .002], .055), ([[.016, 1.065], [-.045, 1.05], [-.085, 1.075], [-.14, 1.06]], [.022, .013, .010, .002], .055), ([[.036, .985], [.085, .965], [.12, .975]], [.014, .009, .001], .045)):
            P, W = np.array(P), np.array(W); best = np.full(np.broadcast_shapes(X.shape, Y.shape), .2, F); ww = np.zeros_like(best)
            for a, b, wa, wb in zip(P[:-1], P[1:], W[:-1], W[1:]): d = b - a; t = np.clip(((X - a[0]) * d[0] + (Y - a[1]) * d[1]) / (d @ d), 0, 1); q = np.sqrt((X - a[0] - t * d[0]) ** 2 + (Y - a[1] - t * d[1]) ** 2); w = wa + (wb - wa) * t; m = q - w < best - ww; best = np.where(m, q, best); ww = np.where(m, w, ww)
            r = best + .010 * n1 + .0035 * n2; open_ = r - ww * np.clip(1 + Sm / dp, 0, 1) ** .7 * 1.15; D[:] = np.where(Z > .02, np.maximum(D, -np.maximum(open_, -(Sm + dp))), D)
def dress(v, low=False):
    from gear import rope, ring, knot; out = []; Q = set_stones(v, low); v.D = np.maximum(v.D, -(Q.D - .0010)).astype(F); out.append((STONE, Q)); G = guide(); has = lambda lo, hi: (v.lo < hi).all() and (v.hi > lo).all(); cl = lambda P, o: (lambda q: q + G.normal(q, 3) * o)(G.cling(np.asarray(P, float), 12)); R = None; k = 1.15 if low else 1
    if has((-.3, .74, -.2), (.3, .98, .3)):
        R = empty(v); a = np.linspace(0, 2 * np.pi, 120); d = np.stack([np.sin(a), 0 * a, np.cos(a)], 1)
        for y0, t, o in ((.872, .012, .012), (.850, -.010, .013), (.861, .004, .026)): P = d * [.215, 0, .145]; P[:, 1] = y0 + t * np.sin(a + 1) + .004 * np.sin(3 * a); P[:, 2] += .03; rope(R, cl(P, o), .0125 * k, pitch=.055)
        K = cl([[-.060, .862, .18]], .024)[0]; knot(R, K, .0120 * k, .026, N=(-.2, 0, 1)); [rope(R, spline([K, K + [.01 * q, -.07, .012], K + [.030 * q, -.16 - .03 * q, .010]], 30), .0110 * k, pitch=.05) for q in (-1, 1)]
    if has((.60, 1.1, -.15), (.90, 1.45, .17)): R = R or empty(v); rope(R, ring([.845, 1.262, .016], (1, .03, .02), .062, .064, 50, turns=4.3, lift=.022, wob=.003, seed=4), .0100 * k, pitch=.045)
    if R is not None: out.append((ROPE, R))
    return out
def waist(y, a): d = np.stack([.215 * np.sin(a), 0 * a + y, .03 + .145 * np.cos(a)], 1); return guide().cling(d, 14)
def loin(res=.0115):
    """A hide of old sacking under the ropes."""
    import cloth; per = 1.16; W = per * 1.25; H = .50; nx, ny = int(W / res) + 1, int(H / res) + 1; s, t = np.meshgrid(np.linspace(0, W, nx), np.linspace(0, H, ny)); st = np.stack([s, t], 2); th = s[0] / W * 372 - 96; long_ = lambda x: .300 + .100 * np.sin(x / W * 6.28 + .9) + .045 * np.sin(x / W * 6.28 * 3 + .4); hem = lambda x, y: np.maximum.reduce([y - long_(x), .008 - x, x - W + .008]); keep = cells(st, hem, 53, [(.52, .20, .030), (1.0, .16, .024), (1.28, .22, .030)], [(.36, .12, .50), (.62, .18, .50), (.80, .08, .50), (1.10, .14, .50), (1.34, .10, .50)], res)
    G = Vol.load_like(guide()); a = np.radians(th); T0 = waist(.876 + .010 * np.sin(a + 1), a); N0 = G.normal(T0, 4); wp = np.interp(th, [-96, -90, 264, 276], [.5, 0, 0, 1]); base_ = T0 + N0 * (.008 + .006 * (1 + np.sin(s[0] * 150 + 2 * np.sin(s[0] * 17))) + .005 * wp)[:, None]; o = np.stack([np.sin(a), 0 * a, np.cos(a)], 1); k = t[..., None]; P = base_[None] + o[None] * (k * .14 + .045 * ss(0, .06, k)) + np.array([0, -1., 0]) * k * .98 + o[None] * np.minimum(k * 3, 1) * (.014 * np.sin(s * 68 + 1.5 * np.sin(s * 12)))[..., None]
    pin = np.zeros((ny, nx)); pin[:2] = 1; P = cloth.drape(P, st, keep, G, pin, steps=260, its=16, thick=.008, fric=.25, wind=(.3, 0, -.5)); return dict(P=cloth.smooth(P, keep, 2), st=st, keep=keep)
def part_spires(h, lo=None, hi=None, low=False):
    """var_a: termites have been building on his back."""
    v = box_vol(h, (-.20, 1.30, -.40), (.22, 1.86, .06)); rng = np.random.default_rng(5); n1, n2, n3 = (nz(v, f, sd, .3) for f, sd in ((15, 81), (42, 82), (120, 83)))
    for x, z, H, r, lx, lz in ((.015, -.155, .330, .052, .02, -.10), (.075, -.185, .235, .044, .05, -.10), (-.062, -.175, .265, .046, -.05, -.07), (-.110, -.215, .165, .038, -.05, -.07), (.120, -.140, .150, .036, .05, -.03), (.030, -.235, .190, .040, .0, -.11), (-.020, -.085, .140, .034, -.02, .0), (-.130, -.130, .100, .030, -.04, .0), (.085, -.250, .110, .032, .02, -.08)):
        y0 = 1.43 - 1.2 * max(0, -z - .18); t = np.linspace(0, 1, 16); P = np.stack([x + lx * t ** 1.4 + .008 * np.sin(t * 9 + x * 60), y0 + H * t, z + lz * t ** 1.5 + .006 * np.sin(t * 7 + z * 50)], 1); v.stroke(P, r * (1 - t) ** .62 + .0035, k=.018)
    Sm = v.D.copy(); v.D += n1 * .0075 + n2 * .0032 + n3 * .0010; Y = v.ax(1)[None, :, None].astype(F); lay = np.abs(np.mod(Y * 38 + 1.2 * n1 + .3 * n2, 1.) - .5); v.D += (ss(.2, 0, lay) * .0022).astype(F)
    for q in rng.uniform([-.13, 1.46, -.30], [.13, 1.70, -.06], (60, 3)): 
        if abs(v.at(q)[0]) < .012: v.ell(q, rng.uniform(.0035, .0075), k=.002, op=CUT)
    return v, [(CLAY, None)], Sm
def part_plate(h, lo=None, hi=None, low=False):
    """var_b: half a bronze cauldron, hammered flat against the left shoulder and roped there."""
    from gear import rope, ring
    c = np.array([.345, 1.395, .020]); n = unit([.62, .74, .20]); R = frame(n, (0, 0, 1)); v = box_vol(h, (.12, 1.10, -.24), (.60, 1.62, .28)); X, Y, Z = (q.astype(F) for q in np.ix_(v.ax(0) - c[0], v.ax(1) - c[1], v.ax(2) - c[2])); u, w, q = (X * R[0, i] + Y * R[1, i] + Z * R[2, i] for i in range(3)); rr = np.sqrt(u * u + w * w); n1, n2, n3 = (nz(v, f, sd, .3) for f, sd in ((11, 91), (34, 92), (100, 93))); surf = (q - .095 + rr ** 2 / .46 + .008 * n1) * .85; e = rr - .172 + .020 * n1 + .008 * n2; bite = .060 - np.sqrt((u - .13) ** 2 + (w + .11) ** 2) + .012 * n2; e = np.maximum(e, bite); e = np.maximum(e, .012 - np.sqrt((u + .09) ** 2 + (w - .05) ** 2) + .005 * n2); t = lambda o, a: np.abs(surf - o) - a
    v.D = np.minimum(np.maximum(t(0, .0030), e), np.minimum(np.maximum(t(.0035, .0036), np.abs(rr - .158 + .018 * n1) - .0075), np.maximum(t(.0045, .0046), np.minimum(np.abs(rr - .060) - .0045, np.minimum(np.abs(rr - .104) - .0035, rr - .022))))).astype(F); v.D = np.minimum(v.D, np.sqrt((rr - .131 + .010 * n1) ** 2 + (surf - .002) ** 2 + ((np.mod(np.arctan2(w, u) * 26 / 2 / np.pi, 1) - .5) * .0317) ** 2) - .0072).astype(F); Sm = v.D.copy(); v.D += n3 * .0007
    P = empty(v); k = 1.15 if low else 1; rope(P, ring((.395, 1.265, .010), (1, -.10, 0), .104, .100, 60, turns=2.2, lift=.026, wob=.004, seed=3), .0105 * k, pitch=.046)
    for a0, a1, b0, b1 in ((-.165, .165, .03, .05), (-.15, .15, -.07, -.05)): s_ = np.linspace(0, 1, 24); uu, ww = a0 + (a1 - a0) * s_, b0 + (b1 - b0) * s_; rope(P, c + np.outer(uu, R[:, 0]) + np.outer(ww, R[:, 1]) + np.outer(.108 - (uu ** 2 + ww ** 2) / .46, R[:, 2]), .0100 * k, pitch=.046)
    return v, [(BRONZE, None), (ROPE, P)], Sm
def part_wood(h, lo=None, hi=None, low=False):
    """var_c: a drowned tree the last flood left in him."""
    v = box_vol(h, (-.62, 1.02, -.52), (.30, 1.84, .10)); n1, n2, n3 = (nz(v, f, sd, .3) for f, sd in ((9, 95), (30, 96), (95, 97)))
    def br(P, r0, r1, sd=0): P = spline(np.array(P, float), 40); q = np.linspace(0, 1, len(P)); P = P + np.stack([np.sin(q * 11 + sd), np.cos(q * 9 + sd * 2), np.sin(q * 13 + sd * 3)], 1) * .009 * q[:, None]; v.stroke(P, r0 + (r1 - r0) * q ** .8, k=.010)
    br([[.14, 1.16, -.20], [.02, 1.32, -.24], [-.14, 1.47, -.235], [-.30, 1.60, -.25], [-.42, 1.74, -.30]], .034, .007, 1); br([[-.14, 1.47, -.235], [-.20, 1.58, -.33], [-.19, 1.70, -.41]], .020, .0035, 2); br([[-.27, 1.58, -.25], [-.40, 1.60, -.20], [-.52, 1.68, -.20]], .016, .0035, 3); br([[-.36, 1.67, -.27], [-.34, 1.76, -.24], [-.37, 1.82, -.19]], .011, .003, 4); br([[.02, 1.32, -.24], [.10, 1.43, -.33], [.13, 1.56, -.38]], .018, .0035, 5); br([[.14, 1.16, -.20], [.19, 1.09, -.22], [.24, 1.06, -.19]], .030, .006, 6); br([[.13, 1.17, -.20], [.16, 1.08, -.25], [.13, 1.04, -.28]], .022, .004, 7); br([[-.45, 1.635, -.20], [-.50, 1.60, -.15], [-.56, 1.61, -.11]], .008, .0025, 8); br([[.115, 1.49, -.355], [.18, 1.55, -.34], [.22, 1.63, -.33]], .009, .0025, 9)
    Sm = v.D.copy(); v.D += n1 * .0045 + n2 * .0018 + n3 * .0006; return v, [(WOOD, None)], Sm
def gada(h, lo=None, hi=None, low=False):
    """weapon: a broken temple mace nobody remembers; its shaft is a stripped trunk now. Grip at the origin, head along +Z."""
    from gear import rope
    v = box_vol(h, (-.185, -.185, -.30), (.185, .185, .90)); X, Y, Z = (q.astype(F) for q in np.ix_(v.ax(0), v.ax(1), v.ax(2))); n1, n2, n3 = (nz(v, f, sd, .4) for f, sd in ((8, 61), (26, 62), (85, 63))); r = np.sqrt(X * X + Y * Y); a = np.arctan2(Y, X); lob = np.abs(np.mod(a * 10 / 2 / np.pi, 1) - .5) * 2; z = Z - .645; prof = .148 * np.sqrt(np.clip(1 - (z / .165) ** 2, 0, 1)) + .0; fl = .020 * (1 - lob) ** 1.5 * ss(.165, .09, np.abs(z)); hd = (np.sqrt((r / .148) ** 2 + (z / .165) ** 2) - 1) * .140 + fl
    lath = lambda zz, rr, hz_, rd=.006: np.sqrt(np.maximum(r - rr + rd, 0) ** 2 + np.maximum(np.abs(Z - zz) - hz_ + rd, 0) ** 2) - rd
    D = np.minimum(hd, lath(.500, .082, .020)); D = np.minimum(D, lath(.470, .062, .016)); D = np.minimum(D, lath(.806, .066, .014)); D = np.minimum(D, np.sqrt((r / .040) ** 2 + ((Z - .842) / .036) ** 2) * .037 - .037); bite = .105 - np.sqrt((X - .155) ** 2 + (Y - .060) ** 2 + (Z - .745) ** 2) + .022 * n1 + .009 * n2; D = np.maximum(D, bite * .9); bite = .050 - np.sqrt((X + .10) ** 2 + (Y + .125) ** 2 + (Z - .600) ** 2) + .014 * n2; D = np.maximum(D, bite * .9); cr = np.abs(X * .8 + Y * .5 + .035 * n1 + .010 * n2 + .02) - .0022; D = np.maximum(D, -np.maximum(cr, -(hd + .016))); D = D + n1 * .0025 + n2 * .0024 + n3 * .0009; v.D = D.astype(F); Sm = np.maximum(hd, -.2).astype(F)
    W = empty(v); t = np.linspace(0, 1, 30); W.stroke(np.stack([.008 * np.sin(t * 7), .007 * np.sin(t * 5 + 1), -.255 + .73 * t], 1), .0265 + .006 * np.sin(t * 9) + .006 * t, k=.003); [W.ell((.027 * math.cos(q), .027 * math.sin(q), zz), .0125, k=.010) for q, zz in ((1, .17), (3.5, .30), (5, -.18), (2.3, .40))]; W.D += n2 * .0022 + n3 * .0006 + (np.sin(a * 9 + 4 * n1) * .0012).astype(F)
    P = empty(v); tt = np.linspace(0, 1, 900); ang = tt * 2 * np.pi * 9; zz = .385 + .062 * tt; rope(P, np.stack([.0425 * np.cos(ang), .0425 * np.sin(ang), zz], 1), .0062 * (1.2 if low else 1), pitch=.03); ang = tt * 2 * np.pi * 11; zz = -.085 + .150 * tt; P.stroke(np.stack([.0300 * np.cos(ang), .0300 * np.sin(ang), zz], 1), .0078, .0042, N=np.stack([np.cos(ang), np.sin(ang), 0 * ang], 1), k=.001)
    B = empty(v); B.D = np.minimum(lath(.452, .049, .0060, .002), lath(-.245, .038, .0150, .004)).astype(F); return v, [(STONE, None), (WOOD, W), (LEATHER, P), (BRONZE, B)], Sm
PARTS = {'body': dict(tris=(27000, 6400, 1500), hlow=.0038, tile=.27, cloth=[loin], ctris=[(2000, 560, 160)], cden=1.25), 'var_a': dict(fn=part_spires, calm=.0028, hlow=.0034, h=.0021, tris=(2400, 640, 160), den=.72, bone='DEF-spine.003'), 'var_b': dict(fn=part_plate, hlow=.0030, h=.0019, tris=(3000, 800, 190), den=.72, bone=None),
         'var_c': dict(fn=part_wood, least=40, stout=.0085, calm=.0018, hlow=.0032, h=.0022, tris=(2600, 700, 180), den=.66, bone='DEF-spine.003'), 'weapon': dict(fn=gada, calm=.0022, hlow=.0030, h=.0018, tris=(3400, 900, 220), den=1.0, bone='DEF-hand.R', space='own')}
HC = bend([[0, 1.62, .05]])[0]; EYE = bend([[0, 1.645, .150]])[0]; GRIP = (np.array([[0., 1, 0], [-1, 0, 0], [0, 0, 1]]), J('hand.R') + [-.105, -.030, .022]); _T = {}
def occupied(lo, hi): return ((BV > lo - .09) & (BV < hi + .09)).all(1).any()
def fine(c): return .00125 if np.linalg.norm(c - HC) < .17 else .0015 if abs(c[0]) > .85 else .0019
def density(p, C, depth):
    if p != 'body': return np.ones(len(C))
    hd = np.linalg.norm(C - HC, axis=1); d = np.ones(len(C)); d = np.where(hd < .17, 1.25, d); d = np.where((hd < .17) & (C[:, 2] > EYE[2] - .07), 1.8, d); d = np.where(np.abs(C[:, 0]) > .88, 1.15, d); d = np.where(C[:, 1] < .10, .85, d); return np.where(depth > .030, d * .6, d)
def soft(X, Y, Z): return (1 - .55 * ss(.19, .14, np.sqrt((X - HC[0]) ** 2 + (Y - HC[1]) ** 2 + (Z - HC[2]) ** 2))) * (1 - .8 * ss(.86, .92, np.abs(X)))
warp = None
def nz_(P, f, s): return .5 + .75 * fbm_arr(P.astype(F), f, 3, s).astype(F)
def heat(P, dp, d):
    """The last fire, down the rent; one eye; the throat. Between the boulders only a memory of it."""
    x, y, z = P.T; body = d['own'] == 0; g = lambda c, r: np.exp(-((P - np.array(c, F)) ** 2).sum(1) / (r * r)); chest = np.maximum(g((.03, 1.10, .15), .20), g((.03, .98, .14), .12)) * (z > .02); rent_ = ss(.016, .050, dp) * chest * 1.0; crack = ss(.0060, .0125, dp) * np.clip(chest * .70 + .42 * ss(.74, .86, nz_(P, 2.4, 77)) * (.25 + .75 * ss(.6, 1.1, y)), 0, 1) * .72; eye = g(EYE + [-.0345, -.010, -.022], .030) * ss(.006, .014, dp) * 1.25; thr = g(EYE + [0, -.097, -.030], .034) * ss(.008, .018, dp) * .95; return np.maximum.reduce([rent_, crack, eye, thr]) * body
def border(s, t, own, st): return (np.abs(t - .26) < .016).astype(F) * .6
def hem_dirt(P, own): return (ss(.80, .50, P[:, 1]) * .9).astype(F)
def stain(P, N, c, d): w = ss(.40, .05, P[:, 1] + .10 * (nz_(P, 6, 78) - .5)) * (d['own'] == 0); return c + (c * np.array([.70, .58, .46], F) - c) * (w * .6)[:, None]
def wood(m, d):
    import paint as pt; P, N, up, ao, cav, cu = pt.base(d); g = pt.nz(P, 26, 4, 2, (1, .25, 1)); f = pt.nz(P, 150, 3, 3, (1, .2, 1)); c = pt.mix(pt.A(.150, .108, .075), pt.A(.345, .305, .250), ss(.30, .72, g)) * (.72 + .55 * f)[:, None]; c = pt.mix(c, c * pt.A(.35, .29, .24), ss(.25, .8, cav)); c = pt.mix(c, pt.A(.37, .315, .235), ss(.4, .95, up) * ss(.35, .7, pt.nz(P, 9, 3, 5)) * .6); return dict(color=np.clip(c, .012, .7), normal=pt.bump(P, N, lambda a: pt.nz(a, 120, 3, 24, (1, .18, 1)) * .0011, .0011, 1.), ao=ao, rough=np.full(len(P), .90, F))
PAINTERS = {WOOD: wood}
def nearest(V, k=6):
    from scipy.spatial import cKDTree; d, i = _T.setdefault('b', cKDTree(BV)).query(V, k=k); w = 1 / (d + 2e-3) ** 2; w /= w.sum(1, keepdims=True); return (BW[i] * w[..., None]).sum(1)
def only(V, **w): W = np.zeros((len(V), len(RIG.names))); [W.__setitem__((slice(None), RIG.ix['DEF-' + k.replace('_L', '.L').replace('_R', '.R').replace('spine003', 'spine.003')]), v) for k, v in w.items()]; return W / W.sum(1, keepdims=True)
def plate_of(V):
    from scipy.spatial import cKDTree; A = _T.setdefault('A', np.load(f'{S}/{NAME}.sites.npz')['A']); return _T.setdefault('p', cKDTree(A)).query(V)[1]
def in_stone(V): Q = stones(); i = stone_id(V); u = np.einsum('vab,va->vb', Q['T'][i], V - Q['C'][i]) / Q['R'][i]; return i, np.linalg.norm(u, axis=1)
def shoulder(V): x, y = np.abs(V[:, 0]), V[:, 1]; return (ss(.10, .20, x) * ss(.60, .50, x) * ss(1.08, 1.20, y))[:, None]
def unhead(V, W):
    """The head is sunk between the shoulders; it must not drag them when it turns."""
    h, k, c = RIG.ix['DEF-head'], RIG.ix['DEF-neck'], RIG.ix['DEF-spine.003']; d = np.linalg.norm((V - HC - [0, .0, .01]) * [1.15, 1, .95], axis=1); f = ss(.175, .125, d); W = W.copy(); a = W[:, h] * (1 - f); W[:, h] -= a; b_ = W[:, k] * (1 - ss(.23, .15, d)) ; W[:, k] -= b_; W[:, c] += a + b_; return W
def ease(V, r=.055):
    """The arm's turn handed on from stone to stone: weights spread wide over the boulders of the shoulder."""
    from scipy.spatial import cKDTree
    W = nearest(V)
    if 'e' not in _T: k = np.unique(np.round(BV / .016).astype(int), axis=0, return_index=True)[1]; k = k[(np.abs(BV[k, 0]) < .8) & (BV[k, 1] > .95)]; _T['e'] = (k, cKDTree(BV[k]))
    k, t = _T['e']; j = np.where(shoulder(V)[:, 0] > 0)[0]
    if not len(j): return W
    X = V[j] * 1.; X[:, 0] -= np.sign(X[:, 0]) * .055; d, i = t.query(X, k=260); w = np.exp(-.5 * (d / (r * 1.5)) ** 2) + 1e-12; w /= w.sum(1, keepdims=True); E = np.einsum('ij,ijk->ik', w, BW[k][i]); a = shoulder(V)[j]; W[j] = W[j] * (1 - a) + E * a; return W
SOFT = {}
def soft(V, W, r=.03, it=8):
    """The shoulder's weights run into one another over the skin between two boulders, so nothing tears or flaps when the arms hang. A coarser copy of the body reads them off the fine one."""
    from scipy.spatial import cKDTree
    if len(V) < 6000 and SOFT: d, j = SOFT['T'].query(V, k=4); w = 1 / (d + 1e-4) ** 2; return (SOFT['W'][j] * (w / w.sum(1, keepdims=True))[..., None]).sum(1)
    z = ss(.10, .16, np.abs(V[:, 0])) * ss(.62, .55, np.abs(V[:, 0])) * ss(1.12, 1.2, V[:, 1]) * (np.linalg.norm(V - HC, axis=1) > .16); _, f, u = np.unique(np.round(V / 2e-5).astype(np.int64), axis=0, return_index=True, return_inverse=True); u = u.reshape(-1); T = cKDTree(V[f]); d, j = T.query(V[f], k=32, distance_upper_bound=r * 2); w = np.where(np.isfinite(d), np.exp(-(np.where(np.isfinite(d), d, 1.) / r) ** 2), 0); w /= w.sum(1, keepdims=True); j = np.where(np.isfinite(d), j, 0); S, z = W[f], z[f][:, None]
    for _ in range(it): S = S + ((S[j] * w[..., None]).sum(1) - S) * z
    SOFT.update(T=T, W=S); return S[u]
def weights(p, kind, V, st):
    x, y, z = V.T
    if kind >= 0: k = ss(.86, .55, y) * .80; l = ss(-.09, .09, x); return only(V, hips=1 - k, thigh_L=k * l, thigh_R=k * (1 - l))
    if p == 'var_b': return unhead(V, ease(V, .065))
    W = ease(V); i = plate_of(V); n = i.max() + 1; c = np.bincount(i, minlength=n); M = np.stack([np.bincount(i, W[:, j], minlength=n) for j in range(W.shape[1])], 1) / np.maximum(c, 1)[:, None]; hd = np.linalg.norm(V - HC, axis=1) < .15; r = .70 * (1 - .6 * hd) * (1 - ss(.86, .92, np.abs(x)) * .7); W = W + (M[i] - W) * r[:, None]; Q = stones(); S_ = ease(Q['C']); far_ = ~shoulder(Q['C'])[:, 0].astype(bool); S_[far_] = S_[far_] ** 2.5; S_ /= S_.sum(1, keepdims=True); S_ = unhead(Q['C'], S_); [S_.__setitem__(j, only(np.zeros((1, 3)), **{'upper_arm_' + k: q, 'shoulder_' + k: .62 * (1 - q), 'spine003': .38 * (1 - q)})[0]) for j, k, q in ((0, 'L', .44), (7, 'R', .32), (4, 'L', .16), (5, 'L', .58), (10, 'R', .48), (11, 'R', .46), (2, 'L', .70), (3, 'L', .70), (9, 'R', .50), (13, 'R', .80))]; i, e = in_stone(V); a = ss(1.55, 1.18, e)[:, None]; W = unhead(V, W); return soft(V, W + (S_[i] - W) * a)                                                    # a stone never bends
def crumble(p, kind, V, st):
    """0 falls first. The boulders drop late, each as one."""
    x, y, z = V.T
    if p == 'weapon': return ss(.90, -.25, z) * .6
    f = lambda V: 1 - np.sqrt((V[:, 0] * .92) ** 2 + ((V[:, 1] - 1.12) * np.where(V[:, 1] > 1.12, 1.3, .86)) ** 2 + (V[:, 2] * .5) ** 2) / 1.12
    c = f(V); h = lambda i, s: (np.sin(i * 12.9898 + s) * 43758.5453) % 1
    if kind >= 0: return np.clip(np.minimum(c, .40 - st[:, 1] * .9), 0, 1)
    if p == 'body': c = c + (h(plate_of(V), 0.) - .5) * .18; i, e = in_stone(V); Q = stones(); c = np.where(e < 1.12, f(Q['C'])[i] + (h(i, 3.) - .3) * .25, c)
    if p == 'var_a': c = .62 - (y - 1.4) * 1.2
    if p == 'var_c': c = .55 - np.linalg.norm(V - [0, 1.3, -.24], axis=1) * .7
    return np.clip(c, 0, 1)
if __name__ == '__main__':
    import time; t = time.time(); a = sys.argv[1]
    if a == 'prep': prep()
    print(a, round(time.time() - t, 1), 's')
