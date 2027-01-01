"""tvashtr_face: the old craftsman of the gods, half emerged from living rock, eyes shut, forge light in the cracks. 14 x 10 x 5 m.
EXTRA['cracks'] keeps (points, half width, normal) of every crack; pack.py builds the M_slag ribbons from them."""
from dress import *
S = 33.; CY, CZ = 5.95, .30                         # life size -> metres, height of the eyes, depth of the eye plane


def head(h):
    """Life-size head with every wrinkle, h in life-size metres."""
    z = np.load(f'{run.TMP}/body/tvashtr.npz'); e = (z['J_eye.L'][0] + z['J_eye.R'][0]) / 2; y0 = z['V'][:, 1].min(); e = e - [0, y0, 0]; T = np.linspace
    f = Figure('tvashtr', h, lo=e - [.125, .175, .16], hi=e + [.125, .145, .085], full=.0005); v = f.v; f.face_closed(); hp = f.hp
    def sn(P): return f.keep(v.snap(np.array([hp(*p) for p in P]) + f.fwd * .05, -f.fwd, .12), .004)
    def groove(P, w, d, k=.006): q = sn(spline(np.array(P, float), 20)); v.stroke(q, np.interp(T(0, 1, len(q)), [0, .4, 1], [w * .4, w, w * .3]), d, v.normal(q, 3), k=k, op=CUT)
    def fold(P, w, d, k=.008): q = sn(spline(np.array(P, float), 20)); v.stroke(q, np.interp(T(0, 1, len(q)), [0, .5, 1], [w * .4, w, w * .3]), d, v.normal(q, 3), k=k)
    for y, a in ((.040, 1), (.050, .95), (.060, .8), (.070, .6)): groove([(x, y + .004 * math.cos(x * 70) - 1.4 * x * x + .0006 * math.sin(x * 400), .03) for x in T(-.046 * a, .046 * a, 12)], .0026, .0040, .008)
    for s in (1, -1):
        groove([(s * .006, .018, .03), (s * .0055, .027, .03), (s * .008, .036, .03)], .0018, .0028)
        groove([(s * .018, -.036, .03), (s * .030, -.046, .03), (s * .037, -.062, .03), (s * .040, -.078, .03)], .0026, .0036, .010); fold([(s * .024, -.034, .03), (s * .036, -.044, .03), (s * .044, -.060, .03)], .005, .003, .012)
        for i in range(4): groove([(s * .051, -.004 + .004 * i, .01), (s * .060, -.008 + .008 * i, .0), (s * .068, -.014 + .012 * i, -.01)], .0011, .0018)
        for i in range(3): groove([(s * .014, -.0125 - .004 * i, .03), (s * .028, -.0185 - .0052 * i, .03), (s * .043, -.0130 - .0055 * i, .02)], .0013, .0020)
        fold([(s * .016, -.0155, .03), (s * .030, -.022, .03), (s * .044, -.0165, .02)], .0035, .0024, .006)
        fold([(s * .036, -.030, .02), (s * .050, -.024, .01), (s * .062, -.014, 0)], .007, .004, .015)
    groove([(-.003, .026, .03), (0, .012, .03), (.003, .004, .03)], .0012, .0018); return f


def beardworld(v, E, h):
    """Beard and hair as rivers of carved stone: long locks that run out into the strata."""
    T = np.linspace; rng = np.random.default_rng(12); g = lambda x, y, z: np.array([x * S, CY + y * S, CZ + z * S]); sg3 = lambda s, *P: np.array([g(s * x, y, z) for x, y, z in P])
    def wave(Q, a, f, ph): Q = spline(Q, 34); t = T(0, 1, len(Q)); Q[:, 0] += a * np.sin(t * f + ph) * t; Q[:, 2] += a * .5 * np.cos(t * f * 1.3 + ph) * t; return Q
    for row in range(4):                                                                          # beard: back row first, each lock a strand of the river
        n = 21 - 4 * row
        for i in range(n):
            a = (i / (n - 1) - .5) * 2; b = abs(a); o = v.snap([g(a * (.068 - .014 * row), -.097 + .0042 * row + .040 * b ** 2.4, .085)], (0, 0, -1), 6)[0] - (0, 0, .05); L = (3.4 - 1.0 * b - .55 * row) * rng.uniform(.88, 1.1); q = np.array([o + np.array([a * .95 * t ** 1.5 * (1 - .35 * row), -L * t, .42 * math.sin(t * 2.4) * (1 - .4 * b) - 1.1 * t * t * (.5 + .5 * b)]) for t in T(0, 1, 7)]); lock(v, wave(q, .17, 8, rng.uniform(0, 6)), .255 * rng.uniform(.85, 1.15), .20, (a * .5, .1, 1), k=.045, strands=4, taper=(.5, 1, 1, .8, .5, .10))
    for s in (1, -1):
        for i in range(6): q = sg3(s, (.002 + .002 * i, -.0560 - .0022 * i, .026 - .001 * i), (.016, -.0615 - .0030 * i, .022), (.032, -.0740 - .0042 * i, .012), (.0445, -.0930 - .0055 * i, .002), (.050 + .0012 * i, -.1170 - .006 * i, -.004), (.047 + .004 * i, -.1420 - .006 * i, -.008)); lock(v, wave(q, .07, 7, i), .135, .125, (s * .2, .2, 1), k=.025, strands=3, taper=(.4, 1, 1, .9, .6, .08))
        for i in range(13):                                                                       # brows that overhang like eaves
            t = i / 12; b = g(s * (.009 + .048 * t), .0160 + .012 * math.sin(t * pi * .72), .031 - .030 * t ** 2); d = np.array([s * (.40 + .65 * t), .48 - .95 * t, .35]); lock(v, spline([b, b + d * .34, b + d * .64 - (0, .20, .03)], 10), .125, .11, (0, .3, 1), k=.03, strands=3, taper=(.8, 1, .7, .1))
        for row in range(2):                                                                      # hair parted over the brow, falling past the temples into the rock
            for i in range(9):
                t = (i + .5 * row) / 8.5; a = math.radians(4 + 62 * t); p = np.array([math.sin(a) * (.060 + .004 * row), .010 + .078 * math.cos(a) + .006 * row, .016 - .034 * t - .012 * row]); out = .092 + .016 * (1 - t) + .012 * row; q = sg3(s, p, (p[0] * .6 + out * .46, p[1] + .006 - .014 * t, p[2] - .006), (out, p[1] - .030 - .030 * t, p[2] - .012), (out + .010 + .010 * (1 - t), p[1] - .078 - .034 * t, p[2] - .016), (out + .030 + .022 * (1 - t), p[1] - .128 - .035 * t, p[2] - .034)); lock(v, wave(q, .13, 8, rng.uniform(0, 6)), .30 * rng.uniform(.9, 1.15), .23, unit(np.array([s * .45, .30, .9])), k=.05, strands=5, taper=(.35, 1, 1, .9, .6, .10))


EXTRA = {}


def net():
    """Crack network in the front view, metres: (points, half width at the start, half width at the end)."""
    g = lambda *P: np.array([[x * S, CY + y * S] for x, y in P]); rng = np.random.default_rng(5); out = []
    def jag(P, w0, w1, amp=.13):
        w0 *= 1.5; w1 *= 1.3
        Q = resample(np.column_stack([g(*P), np.zeros(len(P))]), .30)[:, :2]; n = len(Q); t = np.gradient(Q, axis=0); t /= np.linalg.norm(t, axis=1, keepdims=True); o = rng.normal(0, amp, n); o[[0, -1]] = 0; Q = Q + np.stack([-t[:, 1], t[:, 0]], 1) * o[:, None]; out.append((resample(np.column_stack([Q, np.zeros(n)]), .09)[:, :2], w0, w1)); return Q
    a = jag([(-.135, .125), (-.098, .100), (-.062, .078), (-.045, .052), (-.041, .030), (-.048, .004), (-.052, -.020), (-.040, -.046), (-.046, -.075), (-.062, -.110), (-.088, -.140)], .10, .05)
    b = jag([(-.045, .052), (-.018, .060), (.006, .049), (.022, .064), (.050, .074), (.085, .070), (.130, .088)], .075, .03)
    jag([(-.052, -.020), (-.078, -.012), (-.110, -.026), (-.160, -.018)], .07, .035); jag([(.022, .064), (.018, .084), (.030, .108), (.026, .124)], .05, .015)
    c = jag([(.170, -.060), (.120, -.040), (.086, -.034), (.062, -.030), (.047, -.040), (.038, -.034)], .09, .012); jag([(.086, -.034), (.088, -.064), (.104, -.092), (.098, -.128)], .06, .02)
    jag([(-.041, .030), (-.060, .036), (-.084, .030)], .035, .01); jag([(-.040, -.046), (-.026, -.050), (-.018, -.046)], .03, .008, .06); jag([(-.098, .100), (-.120, .080), (-.160, .070)], .05, .02); jag([(.120, -.040), (.140, -.010), (.172, .010)], .045, .015); return out


def sculpt(h=.05):
    v = Vol((-7.05, -.02, -2.55), (7.05, 10.05, 2.60), h); E = None
    # ---- the living rock: leaning strata and joints
    def saw(u, e): u = u % 1; return np.where(u < 1 - e, (u / (1 - e)) ** .7, 1 - ss(1 - e, 1, u))
    def rock(X, Y, Z):
        X, Y, Z = np.broadcast_arrays(X, Y, Z); P = np.stack([X, Y, Z], -1).astype(np.float32); w = fbm_arr(P.reshape(-1, 3), .30, 4, 11).reshape(X.shape); u = Y * .97 + X * .20 + w * 1.25; s1 = u / .92; s2 = u / .33 + .3; st = .26 * (np.abs((s1 % 1) - .5) * 2) ** 1.6 * 0 + .22 * saw(s1, .11) + .07 * saw(s2, .22); r2 = (X / 6.95) ** 4 + ((Y - 4.6) / 5.6) ** 4
        front = .55 - 1.9 * (r2 ** .6) + 1.25 * w - st + .20 * np.sin(np.floor(s1) * 2.3 + 1) - 1.15 * np.exp(-((X + .15) / 2.3) ** 4 - ((Y - 5.3) / 3.4) ** 4); rim = np.maximum(np.abs(X) / 6.98, 1 - (9.98 - Y) * .34); t = np.maximum(ss(.70, .99, rim + .10 * w), ss(.90, .995, rim)); front = front * (1 - t) - 2.9 * t      # the slab thins out to a ragged edge all round, to be buried in a cliff
        d = Z - front; return np.maximum(np.maximum(d * .72, np.abs(X) - 6.98), np.maximum(Y - 9.98, -Z - 2.5))
    v.field(rock, k=.001)
    f = head(h / S * 1.0); H = f.v
    M = f.H.T; c = np.array([0, CY, CZ]); v.put(H, np.column_stack([M, c - M @ f.ec * S]), S, k=.38); beardworld(v, E, h)
    # the face is rock too: fine joints run through it, a little of the left temple has fallen away
    def joint(X, Y, Z): u = Y * .97 + X * .20 + .6 * np.sin(X * .5 + Z); a = np.abs((u / 1.55) % 1 - .5); return -.030 * ss(.022, .0, a) * (.4 + .6 * (np.sin(X * 1.3 + Y) > -.2))
    v.push(joint)
    EXTRA['cracks'] = []; from scipy.ndimage import uniform_filter1d as uf
    for p, w0, w1 in net():                                                                  # only the run that lies on the rock face
        q = v.snap(np.column_stack([p, np.full(len(p), 2.55)]), (0, 0, -1), 5.0); ok = (q[:, 2] > -1.7) & (q[:, 1] < 9.75) & (np.abs(q[:, 0]) < 6.7); e = np.flatnonzero(np.diff(np.r_[0, ok, 0])); a = (e[1::2] - e[::2]).argmax(); q = q[e[2 * a]:e[2 * a + 1]]; q[:, 2] = uf(q[:, 2], 5, mode='nearest'); t = np.linspace(0, 1, len(q)); w = np.interp(t, [0, 1], [w0, w1]) * (1 + .22 * np.sin(np.arange(len(q)) * .45)); n = uf(v.normal(q, 6), 15, axis=0, mode='nearest') + [0, 0, .5]; n /= np.linalg.norm(n, axis=1, keepdims=True); EXTRA['cracks'].append((q, w, n))
    for q, w, n in EXTRA['cracks']: v.stroke(q + n * .05, w * 1.9, w * .8, n, k=.06, op=CUT); v.stroke(q, w * 1.05, w * 3.2, n, k=.03, op=CUT)
    v.D = np.maximum(v.D, -v.ax(1)[None, :, None].astype(F)); return v


def finish(v): v.weather(.014, 1.5, 6, 41, chip=.07, chipf=.40, chipt=.30); return v


if __name__ == '__main__': run.main(sculpt, finish, ((0, 0), (40, 8)))
