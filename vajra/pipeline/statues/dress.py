"""Dress a MakeHuman body (bodies.py) in carved jewellery, crown and cloth after the Hoysala and Chola canon. Works at life size; callers scale the result."""
from orn import *
import run


class Figure:
    def __init__(s, name, h, pad=(.25, .55, .15), lo=None, hi=None, full=.005, hs=1.):
        z = np.load(f'{run.TMP}/body/{name}.npz'); V = z['V'].astype(float); y0 = V[:, 1].min(); V[:, 1] -= y0; s.J = {k[2:]: z[k] - [0, y0, 0] for k in z.files if k.startswith('J_')}; s.hs = hs; n0 = s.J['neck02'][0]; grow = lambda P: n0 + (P - n0) * (1 + (hs - 1) * ss(n0[1] - .03, n0[1] + .06, P[..., 1:2]) * (np.linalg.norm(P - s.J['head'][0], axis=-1, keepdims=True) < .24)); V = grow(V); s.J = {k: grow(p) if k.startswith(('head', 'jaw', 'eye')) else p for k, p in s.J.items()}
        p = np.array(pad); s.v = Vol.from_mesh(V, z['F'], h, lo=V.min(0) - [p[0], .02, p[2]] if lo is None else lo, hi=V.max(0) + p if hi is None else hi); s._fuller(full); s.h = h; s.V = V
        hd = s.J['head']; s.up = unit(hd[1] - hd[0]); s.eye = {k: s.J[f'eye.{k}'] for k in 'LR'}; f = unit(s.eye['L'][1] - s.eye['L'][0] + s.eye['R'][1] - s.eye['R'][0]); s.fwd = unit(f - s.up * (f @ s.up)); s.side = np.cross(s.up, s.fwd)                # +side = the figure's left
        s.H = np.stack([s.side, s.up, s.fwd], 1); s.ec = (s.eye['L'][0] + s.eye['R'][0]) / 2; s.v.ell(s.hp(0, -.052, -.030), np.array([.026, .040, .036]) * hs, .004, R=s.H); s.v.ell(s.hp(0, -.036, .012), np.array([.010, .008, .012]) * hs, .004, R=s.H)      # seal the mouth and nostrils

    def _fuller(s, full):
        """Canon bodies are filled with breath: swell the limbs and trunk, leave head, hands and feet."""
        v = s.v; X = v.ax(0)[:, None, None].astype(F); Y = v.ax(1)[None, :, None].astype(F); Z = v.ax(2)[None, None, :].astype(F); m = None
        for q, a, b in ((s.J['head'].mean(0), .11, .20), (s.J['wrist.L'][1], .04, .14), (s.J['wrist.R'][1], .04, .14), (s.J['foot.L'][0], .08, .16), (s.J['foot.R'][0], .08, .16)): e = ss(a, b, np.sqrt((X - F(q[0])) ** 2 + (Y - F(q[1])) ** 2 + (Z - F(q[2])) ** 2)); m = e if m is None else np.minimum(m, e)
        v.D -= (full * m).astype(F)

    def hp(s, x, y, z): return s.ec + s.H @ np.array([x, y, z], float) * s.hs                              # head space: origin between the eyes, metres

    def face(s, lid=.55, k=1.35, lw=1., lk=1.):
        """Temple canon: long lotus-petal eyes under bow-shaped brows, full lips with the beginning of a smile. k scales the carving for small or worn figures."""
        v = s.v; g = s.hs; nn = lambda q: v.normal(q, 3); T = np.linspace
        for K, sg in (('L', 1), ('R', -1)):
            e = s.eye[K][0]; v.ell(e + s.fwd * .0022 * g + s.side * sg * .002, np.array([.0200, .0150, .0158]) * g, .003, R=s.H); c = e + s.fwd * .012 * g + s.side * sg * .003; P = lambda x, y: np.array([c + s.side * sg * a * g + s.up * b * g + s.fwd * (.02 - abs(a) * .30) for a, b in zip(x, y)])
            q = v.cling(spline(P((-.0285, -.018, .002, .020, .036), (.0150, .0270, .0330, .0290, .0170)), 24), 8); v.stroke(q, np.interp(T(0, 1, 25), [0, .45, 1], [.0030, .0038, .0012]) * k, .0032 * k, nn(q), k=.004)
            u = T(-1, 1, 21); x = u * .0262 + .0012; up_ = .0112 * (1 - np.abs(u) ** 2.0) ** .9; dn = -.0078 * (1 - np.abs(u) ** 2.4); tilt = .0022 * u
            q = v.cling(P(x, up_ + tilt), 8); v.stroke(q, np.interp(u, [-1, 0, 1], [.0014, .0026, .0018]) * k, .0034 * k, nn(q), k=.0016); v.stroke(q + s.up * .0046 * g, .0013 * k, .0018, nn(q), k=.002, op=CUT)
            q = v.cling(P(x, dn + tilt), 8); v.stroke(q, np.interp(u, [-1, 0, 1], [.0012, .0020, .0016]) * k, .0026 * k, nn(q), k=.0016)
            for a, op, w in ((.0066, CUT, .0011), ):
                q = v.cling(P([0], [.0012]))[0]; v.stroke(np.array([q + s.side * a * g * math.sin(t) + s.up * a * g * math.cos(t) for t in T(0, 2 * pi, 22)]), w * k, k=.001, op=op)
        lk = k * lk; x = T(-1, 1, 21); a_ = x; lip = lambda y, d=0: v.snap([s.hp(a * .0250 * lw, y(a), .085) for a in x], -s.fwd, .2) - s.fwd * (.0012 + .0022 * a_[:, None] ** 4) * lk
        up = lip(lambda a: -.0725 + .0016 * math.cos(a * pi * 2.0) * (abs(a) < .55) - .0012 + .0030 * a * a); lo = lip(lambda a: -.0865 + .0078 * a * a); mid = lip(lambda a: -.0790 - .0010 * math.cos(a * pi * 1.6) + .0050 * abs(a) ** 3)
        v.stroke(up, .0042 * lk * np.sqrt(np.clip(1.01 - x * x, .02, 1)), .0036 * lk * np.sqrt(np.clip(1.02 - x * x, .05, 1)), nn(up), k=.004); v.stroke(lo, .0056 * lk * np.sqrt(np.clip(1.01 - (x * 1.06) ** 2, .02, 1)), .0048 * lk * np.sqrt(np.clip(1.02 - (x * 1.06) ** 2, .05, 1)), nn(lo), k=.004); mid = lip(lambda a: -.0790 - .0010 * math.cos(a * pi * 1.6) + .0050 * abs(a) ** 3); v.stroke(mid, np.interp(np.abs(x), [0, .8, 1], [.0011, .0013, .0020]) * lk, .0040, nn(mid), k=.002, op=CUT)

    def face_closed(s):
        """Closed lids, heavy brows: sleep, prayer or grief."""
        v = s.v
        for K, sg in (('L', 1), ('R', -1)):
            e = s.eye[K][0]; v.ell(e - s.fwd * .0006, .0152, .003); u = np.linspace(-1, 1, 15); c = e + s.fwd * .012; q = v.cling(c + np.outer(u * .0175 * sg, s.side) + np.outer(-.0052 * (1 - u * u) - .0030, s.up) + s.fwd * .008, 8); v.stroke(q, np.interp(u, [-1, 0, 1], [.0009, .0019, .0011]), .0022, v.normal(q, 3), k=.0016); v.stroke(q - s.up * .0024, .0011, .0016, k=.0015, op=CUT); q = v.cling(c + np.outer(u * .0185 * sg, s.side) + np.outer(.0085 * (1 - u * u) + .0015, s.up) + s.fwd * .008, 8); v.stroke(q, .0011, .0014, k=.002, op=CUT)
            for i in range(8): t = i / 8; b = c + s.side * sg * (-.021 + .047 * t) + s.up * (.0175 + .008 * math.sin(t * pi * .8)) + s.fwd * .016; b = v.cling([b], 8)[0]; d = s.side * sg * (.55 + .2 * t) + s.up * (.75 - 1.15 * t) + s.fwd * (.30 - .62 * t); bq = v.cling([b + d * .009, b + d * .017 - s.up * .003], 8); bq = bq + v.normal(bq, 3) * .0012; lock(v, spline([b, bq[0], bq[1]], 6), .0042, .0036, s.fwd, k=.0015, strands=2, taper=(.8, 1, .15))

    def beard(s, L=.28, n=15, w=.0115):
        """Full beard and moustache in long wavy locks that lie on the chest."""
        v = s.v; rng = np.random.default_rng(3); T = np.linspace; chin = s.hp(0, -.108, -.012)
        v.ell(chin + s.up * .004, (.040, .034, .030), .014, R=s.H)
        for row in range(3):
            for i in range(n - row * 2):
                a = (i / (n - 1 - row * 2) - .5) * 2; x = a * (.066 - .014 * row); o = s.hp(x, -.075 - .032 * (1 - a * a) - .010 * row + .030 * abs(a) ** 3, -.045 + .050 * (1 - abs(a) ** 2.2)); o = v.cling([o], 5)[0]; ln = L * (1 - .55 * abs(a) ** 1.6) * (1 - .22 * row) * rng.uniform(.9, 1.08); q = [o]; p = o.copy(); ph = rng.uniform(0, 6)
                for t in T(0, 1, 9)[1:]: p = p + np.array([-x * .30 / 8 + .005 * math.cos(t * 9 + ph), -ln / 8, .004 * (1 - t) - .003]); d = v.at([p])[0]; p = p + v.normal([p])[0] * np.clip(.004 + .003 * row - d, 0, .03); q.append(p.copy())
                v.stroke(spline(np.array(q), 20), np.interp(T(0, 1, 21), [0, .25, .8, 1], [.7, 1, .8, .12]) * w, np.interp(T(0, 1, 21), [0, .25, .8, 1], [.6, .8, .6, .12]) * w, (0, .1, 1), k=.0035, ng=3, ga=.45)
        for sg in (1, -1):
            for i in range(3): q = [s.hp(sg * (.004 + .003 * i), -.056 - .004 * i, .024 - .001 * i), s.hp(sg * .022, -.064 - .005 * i, .018), s.hp(sg * .038, -.084 - .008 * i, .006), s.hp(sg * (.044 + .004 * i), -.125 - .012 * i, -.004)]; lock(v, spline(q, 16), .0072, .0066, s.fwd, k=.002, strands=3, taper=(.5, 1, .9, .15))

    def along(s, bone, t):
        """Point and axis on a bone (or a list of bones taken end to end)."""
        P = np.vstack([s.J[b] for b in ([bone] if isinstance(bone, str) else bone)]); L = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]); q = np.array([np.interp(t * L[-1], L, P[:, a]) for a in range(3)]); q2 = np.array([np.interp(min(1, t + .05) * L[-1], L, P[:, a]) for a in range(3)]); q1 = np.array([np.interp(max(0, t - .05) * L[-1], L, P[:, a]) for a in range(3)]); return q, unit(q2 - q1)

    def loop(s, c, ax, r=.25, n=72, R=None):
        """Trace the body's cross-section: shoot inwards from a circle."""
        F_ = frame(np.cross(ax, [0.31, .17, .93]), ax) if R is None else R; a = np.linspace(0, 2 * pi, n + 1); d = np.outer(np.sin(a), F_[:, 0]) + np.outer(np.cos(a), F_[:, 2]); q = c + 0 * d; t = np.zeros(len(a)); go = np.ones(len(a), bool)                   # walk outwards from the axis to the skin
        for _ in range(int(r / (.5 * s.h))): val = s.v.at(q + d * t[:, None]); go &= val < 0; t = np.where(go, t + np.clip(-val * .8, .3 * s.h, 4 * s.h), t)
        t[-1] = t[0]; from scipy.ndimage import gaussian_filter1d; t[:-1] = gaussian_filter1d(t[:-1], 1.2, mode='wrap'); t[-1] = t[0]; return c + d * t[:, None], d

    def band(s, bone, t, w=.012, th=.005, bead=.0042, kind='band', tilt=None):
        """Bracelet, armlet or anklet."""
        c, ax = s.along(bone, t); P, d = s.loop(c, ax if tilt is None else tilt); N = d; v = s.v
        v.stroke(P + N * th * .3, w, th, N, k=.002, sq=.35)
        for g in (-1, 1): beads(v, P + ax * g * (w + bead * .6) + N * th * .2, bead, cling=False, N=N[:1] * 0 + N[0] * 0)
        if kind == 'armlet':
            i = int(np.argmax(N @ np.array([0, .0, 1.]) + N @ np.array([np.sign(c[0]) * .6, 0, 0]))); rosette(v, P[i] + N[i] * th, N[i], .024, petals=8, up=ax); u = -ax if ax[1] < 0 else ax; lf = P[i] + N[i] * th * .9; lock(v, spline([lf + u * .018, lf + u * .045, lf + u * .075], 8), .014, .008, N[i], k=.002, strands=2, taper=(1, .8, .1))
        return P, N

    def keep(s, q, tol=.012):
        """Longest run of points that really lie on the skin without a jump."""
        ok = (np.abs(s.v.at(q)) < tol); ok[1:] &= np.linalg.norm(np.diff(q, axis=0), axis=1) < .05; best = (0, 0); i = 0
        while i < len(q):
            if not ok[i]: i += 1; continue
            j = i
            while j < len(q) and ok[j]: j += 1
            if j - i > best[1] - best[0]: best = (i, j)
            i = j
        return q[best[0]:best[1]] if best[1] - best[0] > 3 else q[:4]

    def necklace(s, drop, r=.0055, w=None, n=60, pend=None, back=.02):
        """Strand round the neck falling `drop` below its root on the chest."""
        v = s.v; nk = s.along(['neck01', 'neck02'], .15)[0]; a = np.linspace(-1, 1, n); th = a * pi * .92; rx = .078 + drop * .28; P = np.stack([np.sin(th) * rx, -np.cos(th) * drop + (1 - np.cos(th)) * .012 + .012, np.cos(th) * .11 + .02], 1); P = nk + P; q = P.copy()
        q[:, 2] += .12 * (np.cos(th) > 0) ; m = np.cos(th) > -.12; q = s.keep(v.snap(P[m] + np.array([0, 0, .22]), (0, 0, -1), .5))
        if w: v.drape(q, w, r, .002, sq=.35)
        B, N = beads(v, q + (0, (w or 0) + 0, 0), r)
        if w: beads(v, q - (0, w, 0), r * .8)
        if pend: pendants(v, q[6:-6] - (0, (w or 0) + r, 0), pend * 1.15, pend * 1.5, pend * .42, k=.002)
        return q

    def thread(s, hip=-1):
        """The sacred thread, left shoulder to right hip."""
        v = s.v; a = s.along('clavicle.L', .55)[0]; b = s.along(['spine05', 'spine04'], .2)[0]; c = s.along('spine03', .5)[0]; P = spline([a + (0, .06, .0), a + (-.02, .0, .12), c + (.03, .03, .2), b + (-.085, .05, .2), b + (-.15, -.02, .10)], 50); q = v.snap(P + (0, 0, .15), (0, 0, -1), .5); q = s.keep(q); v.drape(q, .0052, .0045, .002, ng=2, ga=.4)

    def crown(s, H=.30, r0=.090, tiers=4):
        """Kirita-mukuta: fillet, stepped tiers with little shrine-arches, lotus and finial."""
        v = s.v; c = s.hp(0, .052, -.082); R = s.H; L = lambda p, **k: v.lathe(c, p, R=R, **k); y = 0; v.ell(c + R[:, 1] * .01, (r0 * .98, .07, r0 * 1.16), .01, R=R)
        a = np.linspace(0, 2 * pi, 73); el = lambda r, y: c + np.outer(np.sin(a) * r, R[:, 0]) + np.outer(np.cos(a) * r * 1.16, R[:, 2]) + R[:, 1] * y; N = np.outer(np.sin(a), R[:, 0]) + np.outer(np.cos(a), R[:, 2]); P = el(r0 * 1.03, -.008); v.stroke(P, .0165, .007, N, k=.003, sq=.35); beads(v, P + R[:, 1] * .019 + N * .004, .0052, cling=False); beads(v, P - R[:, 1] * .018 + N * .004, .0045, cling=False)
        pr = []; r = r0 * 1.0; yy = .015; th = (H - .05) / (tiers + .6); tt = []
        for i in range(tiers):
            g = 1 - .07 * i - .035 * i * i * .5; h_ = th * g * 1.06; rr = r0 * (1 - .17 * i - .012 * i * i); pr += [(rr * 1.0, yy), (rr * 1.04, yy + h_ * .12), (rr * .96, yy + h_ * .22), (rr * .90, yy + h_ * .60), (rr * .97, yy + h_ * .74), (rr * .99, yy + h_ * .84), (rr * .84, yy + h_ * .99)]; tt.append((yy, h_, rr)); yy += h_
        rr = tt[-1][2]; pr += [(rr * .62, yy), (rr * .78, yy + .010), (rr * .70, yy + .022), (rr * .34, yy + .030), (rr * .42, yy + .042), (rr * .20, yy + .056), (0, yy + .072)]; L(pr, k=.004)
        for i, (y0, h_, rr) in enumerate(tt):
            n = 12 - i; b = np.arange(0, 2 * pi, .0092 / rr * .98); v.balls(c + np.outer(np.sin(b) * rr * 1.03, R[:, 0]) + np.outer(np.cos(b) * rr * 1.03, R[:, 2]) + R[:, 1] * (y0 + h_ * .13), .0040, .001)
            for j in range(n):
                t = 2 * pi * (j + .5 * (i % 2)) / n; d = R[:, 0] * math.sin(t) + R[:, 2] * math.cos(t); p = c + d * rr * .915 + R[:, 1] * (y0 + h_ * .44); F_ = np.stack([np.cross(R[:, 1], d), R[:, 1], d], 1); wd = rr * math.sin(pi / n) * .82; v.ell(p, (wd, h_ * .26, .0065), .002, R=F_); v.ell(p + d * .005, (wd * .55, h_ * .16, .0055), .001, R=F_); v.balls([p + d * .0085], .0026, .001)
        f = s.hp(0, .060, .02); q = v.snap([f + s.fwd * .08], -s.fwd, .2)[0]; rosette(v, q + R[:, 1] * .030, s.fwd, .026, petals=8, up=s.up); lock(v, spline([q + R[:, 1] * .05, q + R[:, 1] * .078 + s.fwd * .004, q + R[:, 1] * .108 - s.fwd * .010], 8), .020, .009, s.fwd, k=.002, strands=2, taper=(1, .9, .08))
        for sg in (1, -1): p = s.hp(sg * .086, .055, -.065); rosette(v, p, s.side * sg * .75 + s.fwd * .65, .022, petals=8, up=s.up); lock(v, spline([p + s.up * .015, p + s.up * .045 + s.side * sg * .012, p + s.up * .078 + s.side * sg * .004], 8), .016, .009, s.side * sg * .6 + s.fwd * .8, k=.002, strands=2, taper=(1, .9, .08))
        return yy

    def earrings(s, r=.021):
        v = s.v
        for sg, K in ((1, 'L'), (-1, 'R')):
            p = s.hp(sg * .079, -.052, -.082); v.stroke(ring(p, r, tilt=frame(s.up, s.fwd * .8 + s.side * sg * .6)), .0062, k=.003); rosette(v, p + (s.fwd * .8 + s.side * sg * .6) * .002, s.fwd * .8 + s.side * sg * .6, r * .78, petals=8, up=s.up); v.stroke([p + s.up * r, p + s.up * (r + .018)], .005, k=.003); st = spline([p + s.up * r * .6 + s.side * sg * .012, p - s.up * .05 + s.side * sg * .026 + s.fwd * .01, p - s.up * .085 + s.side * sg * .020 + s.fwd * .03], 14); beads(v, st, .0036, cling=False)

    def hair(s, side=1):
        """Heavy locks gathered behind the ears, resting on the shoulders in a row of curls."""
        v = s.v
        for sg in (1, -1):
            sh = s.along(f'clavicle.{"L" if sg > 0 else "R"}', .42)[0]; sh = v.cling([sh + (0, .04, .012)], 12)[0]
            for i in range(4): p = s.hp(sg * (.064 + .007 * i), -.050 - .004 * i, -.094 + .006 * i); q = v.cling([sh + np.array([sg * (.019 * i - .018), .012, .006 * i])], 8)[0]; q = q + v.normal(q, 3)[0] * .006; m = (p + q) / 2 + np.array([-sg * .004, -.006, -.004]); lock(v, spline([p, m, q], 16), .0155, .0125, (sg * .35, .15, 1), k=.006, curl=.0145 * sg, strands=3, taper=(.9, 1.05, 1, .8))

    def belt(s, y=None, w=.016, tassels=True):
        v = s.v; c = s.along('spine05', .10)[0]; ax = s.along(['spine05', 'spine04'], .3)[1]; c = c - ax * .01 if y is None else c + ax * y; P, N = s.loop(c, ax, .35, 110, frame(np.cross([1., 0, 0], ax), ax)); P = P - np.outer(np.clip(N[:, 2], 0, 1) ** 2 * .018, ax); v.stroke(P + N * .003, w, .008, N, k=.003, sq=.35); beads(v, P + N * .009, .0065, cling=False)
        for g in (1, -1): beads(v, P + ax * g * (w + .002) + N * .004, .0042, cling=False)
        i = int(np.argmax(N[:, 2])); rosette(v, P[i] + N[i] * .010, N[i], .034, petals=10, up=ax); return P, N, ax, c, i

    def skirt(s, bt, hem=.62, amp=.006, seed=0):
        """Short antariya: cloth skin with carved pleats from the belt to a hem line above the knee, as fraction of the thigh."""
        v = s.v; J = s.J; P, N, ax, c, i = bt; hips = {k: (J[f'upperleg01.{k}'][0], J[f'lowerleg01.{k}'][0]) for k in 'LR'}
        def f(X, Y, Z):
            X, Y, Z = np.broadcast_arrays(X, Y, Z); G = np.stack([X, Y, Z], -1); best = None
            for k, (a, b) in hips.items():
                d = b - a; L = np.linalg.norm(d); d = d / L; r = G - a; t = (r @ d) / L; q = r - (t * L)[..., None] * d; z_ = frame(np.cross(d, [1., 0, 0]) * -1, -d); ang = np.arctan2(q @ z_[:, 0], q @ z_[:, 2]); dist = np.linalg.norm(q, axis=-1)
                if best is None: best = [dist, t, ang]
                else: m = dist < best[0]; best = [np.where(m, n_, o_) for n_, o_ in zip((dist, t, ang), best)]
            dist, t, ang = best; w = ((G - c) @ ax); m = ss(hem, hem - .012, t) * ss(.004, -.004, w); ph = t * 26 + .55 * np.cos(ang * 1.0) * 2.2; fold = np.abs(np.sin(ph * pi / 2)) ** .55
            return m * (.0055 + amp * fold * .55 + .0045 * ss(hem - .05, hem - .035, t) + .0035 * ss(.0, 1, np.sin((t - hem) * 210)) * ss(hem - .05, hem - .035, t))
        lo = np.min([b for a, b in hips.values()] + [a for a, b in hips.values()], 0) - .28; hi = np.max([a for a, b in hips.values()] + [b for a, b in hips.values()], 0) + .28; hi[1] = c[1] + .12; v.push(f, lo, hi)

    def sash(s, bt, L=.42):
        """Front fall of pleated cloth and pearl swags on the thighs, loose ends at the hips."""
        v = s.v; P, N, ax, c, i = bt; p = P[i] - ax * .02 + N[i] * .006; ks = [s.J['lowerleg01.L'][0], s.J['lowerleg01.R'][0]]; mid = (ks[0] + ks[1]) / 2; tip = np.array([mid[0] * .8 + p[0] * .2, p[1] - L, p[2] + .01]); Q = spline([p, p * .6 + tip * .4 + (0, 0, .012), tip], 18); v.stroke(Q, np.interp(np.linspace(0, 1, 19), [0, .15, .8, 1], [.016, .030, .046, .050]), np.interp(np.linspace(0, 1, 19), [0, 1], [.012, .010]), (0, 0, 1), k=.006, ng=5, ga=.55); w = tip + np.outer(np.linspace(-.046, .046, 7), [1., 0, 0]); [tassel(v, q, .026, .0055, k=.002) for q in w]
        for sg in (1, -1):
            j = [int(round(i + sg * x)) % (len(P) - 1) for x in (3, 9, 15, 21)]
            for a_, b_, dp in ((0, 2, .085), (1, 3, .075), (0, 1, .05)): A, B = P[j[a_]], P[j[b_]]; t = np.linspace(0, 1, 24)[:, None]; C = A * (1 - t) + B * t - ax * dp * np.sin(t * pi) - ax * .016; C = s.keep(v.cling(C + N[j[a_]] * .01, 10), .006); beads(v, C, .0052)
            A = P[j[2]] + N[j[2]] * .012; E = spline([A, A + (sg * .05, -.09, .015), A + (sg * .060, -.22, .01), A + (sg * .085, -.34, .0)], 20); v.stroke(E, np.interp(np.linspace(0, 1, 21), [0, .2, .9, 1], [.012, .024, .034, .030]), .008, (sg * .35, 0, 1), k=.004, ng=4, ga=.55); v.stroke(ring(A, .020, tilt=frame((1, 0, 0), (sg * .4, 0, 1))), .008, k=.004)
