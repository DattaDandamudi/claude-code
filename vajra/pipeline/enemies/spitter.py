"""The sand viper: three metres of dried riverbed that learned to crawl. The body is a swept tube carrying real snake scales (imbricate, keeled, each with its own curl, some shed); head and lower jaw are
sculpted volumes; loose scales stand off the back as small shells. Chain s_00 (tail) .. s_15 (skull), jaw, hood_l, hood_r. Seven clips of its own, keyed in world space and turned into bone turns."""
from clay import *
from cfg import *
from scipy.ndimage import gaussian_filter
from husk import mir, empty, box_vol
NAME = 'spitter'; HEIGHT = 1.45; CLAY, ROPE, BRONZE, CLOTH, IRON, LEATHER, SCALE_, TOOTH, GUM = range(9); EMIT = 5; Z0, DZ, Y0 = -1.5, .1855, .088
ZB = Z0 + DZ * np.arange(16); ZH = float(ZB[15])
# ------------------------------------------------------------------------------------------------ the tube: half width, height above and below the axis, along z
K = np.array([[-1.53, .002, .002, .002], [-1.50, .007, .007, .006], [-1.35, .018, .018, .014], [-1.10, .034, .034, .026], [-.80, .054, .053, .040], [-.45, .072, .070, .052], [-.10, .080, .078, .058], [.25, .076, .074, .056], [.55, .062, .062, .050], [.78, .056, .054, .050], [.90, .080, .046, .050], [1.00, .128, .040, .052], [1.08, .150, .038, .055], [1.16, .132, .040, .056], [1.24, .086, .044, .045], [1.275, .064, .045, .037], [1.300, .050, .036, .026], [1.314, .030, .022, .016], [1.320, .002, .002, .002]])
from scipy.interpolate import PchipInterpolator
PROF = PchipInterpolator(K[:, 0], K[:, 1:]); S0, S1 = float(K[0, 0]), float(K[-1, 0])
def flare(z): return ss(.80, 1.0, z) * ss(1.30, 1.16, z)
def skin(z, a):
    """Smooth tube. a: angle from the spine, positive to its left (+x), pi under the belly."""
    z = np.asarray(z, float); a = np.asarray(a, float); w, up, dn = np.moveaxis(PROF(z), -1, 0); s, c = np.sin(a), np.cos(a); f = flare(z); sh = np.sign(s) * np.abs(s) ** (1 - .12 * f); th = np.where(c > 0, up, dn); ck = np.sign(c) * np.abs(c) ** np.where(c > 0, 1 + .9 * f, .78 + .5 * f)                                           # the hood thins to its rim; the belly is flat
    return np.stack([w * sh, Y0 + th * ck + .010 * f * np.abs(s) ** 3 - .004 * (1 - f) * ss(.0, -1, c) * 0, z], -1)
def frame_at(z, a, e=2e-3): dz = (skin(np.minimum(z + e, S1), a) - skin(np.maximum(z - e, S0), a)); da = skin(z, a + e) - skin(z, a - e); lz, la = np.linalg.norm(dz, axis=-1, keepdims=True), np.linalg.norm(da, axis=-1, keepdims=True); N = np.cross(da, dz); N /= np.maximum(1e-12, np.linalg.norm(N, axis=-1, keepdims=True)); N = np.where((N * np.stack([np.sin(a), np.cos(a), 0 * a], -1)).sum(-1, keepdims=True) < 0, -N, N); return dz / np.maximum(lz, 1e-12), da / np.maximum(la, 1e-12), N, (lz / (2 * e))[..., 0], (la / (2 * e))[..., 0]
# ------------------------------------------------------------------------------------------------ scales
ROWS = 25; BELLY = 2.10                                                                          # scale rows over the back, angle where the belly plates begin
_g = np.linspace(S0, S1, 3000); _girth = PROF(_g)[:, 0] + PROF(_g)[:, 1]; _len = np.clip(.0052 + .165 * _girth * (1 - .30 * flare(_g)), .0045, .0235); _zeta = np.concatenate([[0], np.cumsum((1 / _len[1:] + 1 / _len[:-1]) / 2 * np.diff(_g))])
zeta = lambda z: np.interp(z, _g, _zeta); unzeta = lambda q: np.interp(q, _zeta, _g); slen = lambda z: np.interp(z, _g, _len)
@njit(fastmath=True, inline='always')
def hs(a, b, s): n = (a * 374761393 + b * 668265263 + s * 1274126177) & 0xffffffff; n = ((n ^ (n >> 13)) * 1274126177) & 0xffffffff; n = ((n ^ (n >> 15)) * 2246822519) & 0xffffffff; return ((n ^ (n >> 16)) & 0xffff) / 65535.0
@njit(parallel=True, fastmath=True, cache=True)
def _scales(u, w, L, bare, H, E, I, T):
    """u: along (scale lengths, rising to the head), w: across (rows). Height in scale lengths, distance to the scale's own rim, its number, how near its free tip. Tips point to the tail and lie over the next scale back."""
    for q in prange(len(u)):
        best = -9.; be = 0.; bi = 0; bt = 0.; i0 = int(math.floor(u[q])); j0 = int(math.floor(w[q]))
        for i in range(i0 - 1, i0 + 3):
            for j in range(j0 - 1, j0 + 3):
                cu = i + .5 * (j & 1); du = u[q] - cu + (hs(i, j, 5) - .5) * .10; dw = (w[q] - j + (hs(i, j, 6) - .5) * .08)
                t = -du + .35                                                                    # 0 at the root, 1.45 at the tip
                if t < 0 or t > 1.45: continue
                hw = .80 * min(1., (t + .25) * 1.6) * (1 - max(0., (t - .55) / .90) ** 2.1); e = hw - abs(dw)
                if e <= 0: continue
                gone = hs(i, j, 7) < bare[q]; r1, r2, r3 = hs(i, j, 1), hs(i, j, 2), hs(i, j, 3); lift = .16 + .10 * r1 + (.55 * (r2 - .80) / .20 if r2 > .80 else 0.); rim = min(e / .16, 1.); tip = min((1.45 - t) / .18, 1.); x = dw / .8
                h = t * lift + .10 * (1 - x * x) + .075 * max(0., 1 - abs(x) / .16) * (t > .15) * min(1., (t - .15) * 4) * (1 - .6 * max(0., t - 1.1)) - .07 * (1 - rim) ** 2 - .05 * (1 - tip) ** 2 + .035 * (r3 - .5)
                if gone: h = -.28 + .02 * (1 - x * x)
                if h > best: best = h; be = min(e, (1.45 - t) * .8); bi = ((i * 73 + j * 1009 + (20000 if gone else 0)) % 32000) if not gone else -2; bt = t
        H[q] = best if best > -5 else -.25; E[q] = be * L[q]; I[q] = bi; T[q] = bt
@njit(parallel=True, fastmath=True, cache=True)
def _belly(u, x, L, H, E, I):
    """Broad plates across the belly, free edges to the tail. x: -1..1 across."""
    for q in prange(len(u)):
        f = u[q] * .62 + .10 * x[q] * x[q]; i = int(math.floor(f)); t = 1 - (f - i); r = hs(i, 3, 11); chip = .05 * (vn(u[q] * 1.3, x[q] * 9., 1.5, 4)); H[q] = t * (.20 + .12 * r) - .10 * max(0., (t - .90 - chip) / .10) ** 2 + .02 * (r - .5) - .08; E[q] = min(1 - t, t) * L[q] * 1.6; I[q] = (i * 31 + 7) % 32000
def bareness(P):
    """Where the scales have come away."""
    n = fbm_arr(P.astype(F), 2.3, 3, 15); m = fbm_arr(P.astype(F), 9., 2, 16); return np.clip(ss(.20, .42, n + .25 * m) * 1.05 + .035, 0, 1).astype(F) * (1 - .8 * ss(1.1, 1.25, P[:, 2])).astype(F)
def relief(z, a, full=False):
    """Height over the smooth tube in metres, and what lies there."""
    z = np.asarray(z, float).ravel(); a = np.asarray(a, float).ravel(); L = slen(z).astype(F); P = skin(z, a); b = bareness(P); u = zeta(z); A_ = np.abs(a); w = a / BELLY * (ROWS / 2); H, E, T = (np.zeros(len(z), F) for _ in range(3)); I = np.zeros(len(z), np.int32); _scales(u, w, L, b, H, E, I, T); Hb, Eb = np.zeros(len(z), F), np.zeros(len(z), F); Ib = np.zeros(len(z), np.int32); _belly(u, (np.pi - A_) / (np.pi - BELLY) * np.sign(a), L, Hb, Eb, Ib)
    k = ss(BELLY - .05, BELLY + .07, A_ + .05 * np.sin(u * np.pi)); isb = k > .5; h = np.where(isb, Hb * .9 + .05, H) * L; rib = np.sin(z * 2 * np.pi / .038 - A_ * .9) * .5 + .5; low = (I == -2) & ~isb; h = h + np.where(low, (rib ** 1.5) * .0034 - .0012, 0); h = h * ss(S0, S0 + .06, z) + fbm_arr(P.astype(F), 26, 3, 17) * .0022 + .004 * ss(.5, -.2, fbm_arr(P.astype(F), 5, 2, 18)) * 0
    return (h.astype(F), np.where(isb, Eb, E), np.where(isb, Ib + 1, I), np.where(isb, 0, T), isb, low, L) if full else h.astype(F)
def tube():
    """Low tube with its flat chart (metres): two halves, cut along the spine's flank line and the belly."""
    nz_ = 250; q = np.linspace(0, 1, 4000); zz = S0 + (S1 - S0) * q; dens = 1 + 1.5 * flare(zz) + .8 * ss(-1.2, -1.5, zz); c = np.cumsum(dens); z = np.interp(np.linspace(c[0], c[-1], nz_), c, zz); na = 44; out = [], [], [], [], []; k = 0
    z_all, SEG = z, np.round(np.linspace(0, nz_ - 1, 5)).astype(int); SEG[1:-1] = [int(np.argmin(np.abs(z_all - q))) for q in S0 + (S1 - S0) * np.array([.25, .5, .75])]
    for side, g0, g1 in [(s_, SEG[i], SEG[i + 1]) for i in range(4) for s_ in (1, -1)]:
        z = z_all[g0:g1 + 1]; nz_ = len(z); a = side * np.linspace(0, np.pi, na // 2 + 1); Z, A_ = np.meshgrid(z, a, indexing='ij'); _, _, N, _, _ = frame_at(Z, A_); P = skin(Z, A_); r = gaussian_h(Z, A_); P = P + N * r[..., None]; s = np.linalg.norm(np.diff(skin(Z, A_), axis=1), axis=2); s = np.concatenate([np.zeros((nz_, 1)), np.cumsum(s, 1)], 1); mid = s[:, -1:] / 2; U = np.stack([Z - z[0], (s - mid) * side + .40 * (len(out[0]) + .5)], 2); ix = np.arange(nz_ * len(a)).reshape(nz_, len(a)) + k; a0, b0, c0, d0 = ix[:-1, :-1].ravel(), ix[:-1, 1:].ravel(), ix[1:, :-1].ravel(), ix[1:, 1:].ravel(); Fa = np.concatenate([np.stack([a0, b0, c0], 1), np.stack([b0, d0, c0], 1)]); V = P.reshape(-1, 3); Nn = N.reshape(-1, 3)
        out[0].append(V); out[1].append(Nn); out[2].append(U.reshape(-1, 2)); out[3].append(np.stack([Z, A_], 2).reshape(-1, 2)); out[4].append(Fa); k += len(V)
    V, N, U, st, Fa = (np.concatenate(x) for x in out); fn = np.cross(V[Fa[:, 1]] - V[Fa[:, 0]], V[Fa[:, 2]] - V[Fa[:, 0]]); bad = (fn * N[Fa[:, 0]]).sum(1) < 0; Fa[bad] = Fa[bad][:, ::-1]; return dict(V=V, N=N, U=U.astype(F), F=Fa, st=st)
def gaussian_h(Z, A_): return np.full(Z.shape, .0016) + fbm_arr(skin(Z, A_).reshape(-1, 3).astype(F), 26, 3, 17).reshape(Z.shape) * .0022
def tube_bake(st, Pt, Nm):
    z, a = st[:, 0].astype(float), st[:, 1].astype(float); h, e, i, t, isb, low, L = relief(z, a, True); Tz, Ta, N, lz, la = frame_at(z, a); d = .00045; hz = (relief(z + d, a) - relief(z - d, a)) / (2 * d) / np.maximum(lz, 1e-6); w = d / np.maximum(la, .003); ha = (relief(z, a + w) - relief(z, a - w)) / (2 * w) / np.maximum(la, .003); G = N - Tz * hz[:, None] - Ta * ha[:, None]; G /= np.linalg.norm(G, axis=1, keepdims=True); P = skin(z, a) + N * h[:, None]; crev = np.clip(e / (.16 * L), 0, 1); f = flare(z); un = ss(2.2, 2.8, np.abs(a))
    return dict(P=P.astype(F), G=G.astype(F), c1=e.astype(F), plate=i.astype(np.int16), curv=(ss(.8, 1.3, t) * .5 * ~isb + .25 * (1 - crev) * (t > 1.0)).astype(F), o1=np.clip(.45 + .55 * crev - .30 * low, .1, 1).astype(F), o2=np.clip(.80 + .20 * crev - .35 * low, .1, 1).astype(F), o3=(1 - .45 * un).astype(F), depth=np.where(low, .010, 0).astype(F), mat=np.full(len(z), SCALE_, np.uint8), c2=t.astype(F), shard=(isb * 1).astype(np.int16))
# ------------------------------------------------------------------------------------------------ head
def hz(P, s=1): return mir(np.asarray(P, float), s) + np.array([0, Y0 + .012, ZH])
def skull_form(v, grow=0.):
    """Broad arrow of a viper's head: z 0 at the joint, snout at .27."""
    st = v.stroke; st(hz([[0, .020, -.02], [0, .030, .07], [0, .026, .16], [0, .014, .245]]), np.array([.046, .060, .046, .026]) + grow, np.array([.036, .036, .028, .018]) + grow, N=(0, 1, 0), k=.02)
    for s in (1, -1): v.ell(hz([.043, .008, .105], s), [.024 + grow, .020 + grow, .066 + grow], k=.014); v.ell(hz([.052, .004, .040], s), [.036 + grow, .030 + grow, .056 + grow], k=.022, R=rot((0, 1, 0), 14 * s)); st(hz([[.046, .044, .070], [.046, .046, .120], [.030, .034, .180], [.016, .024, .235]], s), [.012, .0125, .009, .007], k=.010)
    return v
def head_vol(h, lo=None, hi=None, low=False):
    v = box_vol(h, (-.125, .015, ZH - .075), (.125, .270, ZH + .300)); skull_form(v); st = v.stroke; X, Y, Z = (q.astype(F) for q in np.ix_(v.ax(0), v.ax(1) - Y0 - .012, v.ax(2) - ZH)); v.D = np.maximum(v.D, (-.008 - .05 * np.clip(Z, 0, .3) * 0 + .010 * np.sin(np.clip((Z - .02) / .22, 0, 1) * 3.14) - Y) * 1.).astype(F)                                     # cut along the lip line
    for s in (1, -1):
        v.ell(hz([.050, .026, .125], s), [.0200, .0150, .0200], k=.005, op=CUT); v.ell(hz([.0440, .0270, .1260], s), [.0170, .0145, .0165], k=.0015); st(hz([[.030, .046, .098], [.046, .0475, .122], [.060, .044, .140]], s), [.0100, .0115, .0070], [.006, .0065, .004], N=(0, 1, .2), k=.005); P = hz([[.052, .046, .118], [.066, .074, .112], [.074, .106, .094], [.076, .132, .070]], s); st(P, [.0120, .0095, .0058, .0010], k=.005)                                       # brow plate and the horn over each eye
        st(hz([[.070, .052, .060], [.088, .068, .030], [.098, .078, -.002]], s), [.0085, .0060, .0008], k=.005); st(hz([[.078, .020, .035], [.101, .024, .002], [.112, .024, -.032]], s), [.0095, .0065, .0008], k=.006); v.ell(hz([.0150, .020, .252], s), [.0060, .0050, .0090], k=.003, op=CUT); v.ell(hz([.034, .012, .190], s), [.0100, .0070, .0110], k=.004, op=CUT)                          # cheek thorns, nostril, heat pit
        st(hz([[.072, -.002, .062], [.060, -.001, .130], [.040, .001, .195], [.018, .003, .245]], s), [.0055, .0060, .0055, .0050], k=.006)
    st(hz([[0, .060, .02], [0, .062, .09], [0, .050, .15]]), [.006, .0065, .003], k=.012); cut = np.maximum((np.sqrt((X / (.050 - .13 * np.clip(Z - .05, 0, .25))) ** 2 + ((Y + .010) / .0155) ** 2) - 1) * .015, np.maximum(-.01 - Z, Z - .222)); v.D = np.maximum(v.D, -cut).astype(F); Sm = v.D.copy(); scutes(v, Sm, X, Y, Z, ss(-.010, .004, Y))
    T = empty(v)
    for s in (1, -1):
        T.stroke(hz([[.024, .006, .200], [.025, -.012, .207], [.024, -.028, .201], [.023, -.041, .188]], s), [.0066, .0054, .0034, .0005], k=.001); T.stroke(hz([[.036, .002, .180], [.037, -.014, .182], [.036, -.027, .174]], s), [.0042, .0030, .0005], k=.001)
        for zz, x in ((.155, .043), (.135, .047), (.115, .051), (.095, .054)): T.stroke(hz([[x, .000, zz], [x - .001, -.010, zz - .003], [x - .003, -.0165, zz - .008]], s), [.0030, .0021, .0004], k=.001)
    C = empty(v); [C.ell(hz([.026, .002, .199], s), [.0125, .0115, .0140], k=.003) for s in (1, -1)]; return v, [(CLAY, None), (TOOTH, T), (GUM, C)], Sm
def jaw_vol(h, lo=None, hi=None, low=False):
    v = box_vol(h, (-.105, .000, ZH - .035), (.105, .150, ZH + .280)); st = v.stroke
    for s in (1, -1): st(hz([[.070, -.012, .018], [.069, -.019, .075], [.052, -.020, .145], [.030, -.018, .205], [.0, -.016, .240]], s), [.0135, .0125, .0110, .0105, .0110], [.0115, .0105, .0095, .0085, .0080], k=.007)
    st(hz([[0, -.030, .00], [0, -.033, .08], [0, -.029, .16], [0, -.023, .222]]), [.062, .060, .044, .022], [.0085, .0085, .0075, .0065], N=(0, 1, 0), k=.010); X, Y, Z = (q.astype(F) for q in np.ix_(v.ax(0), v.ax(1) - Y0 - .012, v.ax(2) - ZH)); v.D = np.maximum(v.D, Y - (-.010 + .010 * np.sin(np.clip((Z - .02) / .22, 0, 1) * 3.14))).astype(F); Sm = v.D.copy(); scutes(v, Sm, X, Y, Z, ss(-.014, -.022, Y)); C = empty(v); C.stroke(hz([[0, -.026, .03], [0, -.022, .11], [0, -.014, .158], [0, -.009, .176]]), [.016, .0145, .0115, .0105], k=.004); C.ell(hz([0, -.008, .182]), [.0062, .0062, .020], k=.002, op=CUT); [C.stroke(hz([[.026 * s, -.024, .05], [.022 * s, -.021, .12], [.010 * s, -.019, .17]]), [.0055, .0050, .003], k=.005) for s in (1, -1)]
    T = empty(v); [T.stroke(hz([[x, -.014, zz], [x - .001, -.004, zz - .002], [x - .003, .0035, zz - .007]], s), [.0028, .0019, .0004], k=.001) for s in (1, -1) for zz, x in ((.205, .024), (.185, .032), (.160, .040), (.135, .047), (.110, .053))]; return v, [(CLAY, None), (GUM, C), (TOOTH, T)], Sm
def scutes(v, Sm, X, Y, Z, where):
    """Small cracked head scales: cells on the skin, larger on the crown, and the bark of old mud over them."""
    import mud; p = f'{S}/{NAME}.scutes.npz'
    if not os.path.exists(p):
        from skimage.measure import marching_cubes; w = box_vol(.003, (-.135, -.005, ZH - .09), (.135, .280, ZH + .31)); skull_form(w, .004); Vv, _, _, _ = marching_cubes(w.D, 0, spacing=(w.h,) * 3); P = Vv + w.lo; rng = np.random.default_rng(3); P = P[rng.permutation(len(P))[:50000]]; q = P - hz([[0, 0, 0]]); sz = .0115 + .0075 * ss(.02, .05, q[:, 1]) * ss(.19, .10, q[:, 2]) - .0025 * ss(.18, .24, q[:, 2]); i = mud.spread(P, sz, 4); A_ = P[i]; N = w.normal(A_, 3); np.savez(p, A=A_, N=N)
    d = np.load(p); A_ = d['A']; n = len(A_); rng = np.random.default_rng(8); Q = dict(A=A_, N=d['N'], size=np.full(n, .30), gone=rng.random(n) < .05, B=A_, N2=d['N'], par=np.arange(n), gone2=np.zeros(n, bool)); D0 = v.D.copy(); CIJ = mud.plates(v, Q['A'], Q['B'], Q['par'], warp=.0012, wf=60, seed=3, inner=.012, outer=.005); mud.mud(v, Sm, CIJ, Q, lift=.0042, tilt=.10, curl=.0045, clen=.012, w=(.0007, .0016), pwide=.10, wide=.0024, depth=.0032, core=.010, seed=5, rough=.0006); v.D = (D0 + (v.D - D0) * np.broadcast_to(where, v.D.shape)).astype(F); v.CIJ = CIJ
def flakes():
    """Loose scales standing off the back: thin two-faced shells."""
    rng = np.random.default_rng(6); V, N, U, Fa, st, k = [], [], [], [], [], 0; n = 0
    while n < 250:
        z = rng.uniform(-1.30, 1.27); a = rng.normal() * .62 if rng.random() < .75 else rng.uniform(-1.9, 1.9); 
        if abs(a) > 1.95: continue
        crest = np.exp(-(a / .25) ** 2) * ss(.4, 1.0, z); L = float(slen(z)) * rng.uniform(1.1, 1.9) * (1 + .9 * crest); W = L * rng.uniform(.34, .46); Tz, Ta, Nn, _, _ = (np.asarray(x) for x in frame_at(np.array(z), np.array(a))); P = skin(z, a) + Nn * .0015; t = -Tz * math.cos(q := rng.uniform(.35, .95) + .35 * crest) + Nn * math.sin(q); yaw = rng.normal() * .35; t = t * math.cos(yaw) + Ta * math.sin(yaw); b = np.cross(t, Nn); b /= np.linalg.norm(b); m = np.cross(b, t); m = m if m @ Nn > 0 else -m; cu = rng.uniform(.10, .30)
        prof = [(0, .55), (.35, 1.), (.70, .78), (1.0, .0)]; pts = []; nr = []; uv = []
        for (u, w) in prof:
            for x in ((-1, 0, 1) if w > 0 else (0,)): pts.append(P + t * L * u + m * L * (cu * u * u + .10 * (1 - abs(x)) * (w > 0)) + b * W * w * x); nr.append(m - t * cu * 1.2 * u + b * x * .35); uv.append((u * L, W * w * x))
        pts, nr, uv = np.array(pts), np.array(nr), np.array(uv); nr /= np.linalg.norm(nr, axis=1, keepdims=True); f = np.array([[0, 1, 3], [1, 4, 3], [1, 2, 4], [2, 5, 4], [3, 4, 6], [4, 7, 6], [4, 5, 7], [5, 8, 7], [6, 7, 9], [7, 8, 9]]); fn = np.cross(pts[f[:, 1]] - pts[f[:, 0]], pts[f[:, 2]] - pts[f[:, 0]]); f = np.where(((fn * nr[f[:, 0]]).sum(1) < 0)[:, None], f[:, ::-1], f); c = n % 10; r = n // 10; V.append(pts); N.append(nr); U.append(uv * .55 + [r * .032, c * .022]); st.append(np.column_stack([np.full(len(pts), z), np.full(len(pts), float(n))])); Fa.append(f + k); k += len(pts); n += 1
    return dict(V=np.concatenate(V), N=np.concatenate(N), U=np.concatenate(U).astype(F), F=np.concatenate(Fa), st=np.concatenate(st))
def flake_bake(st, Pt, Nm): n = len(st); i = np.round(st[:, 1]).astype(int); return dict(mat=np.full(n, SCALE_, np.uint8), plate=(i * 37 + 5).astype(np.int16), c1=np.full(n, .004, F), c2=np.full(n, .8, F), curv=np.full(n, .25, F), o1=np.ones(n, F), o2=np.ones(n, F), o3=np.ones(n, F), shard=np.zeros(n, np.int16), depth=np.zeros(n, F))
PARTS = {'body': dict(sheet=tube, sbake=tube_bake, tris=(21000, 4400, 1100), space='own', den=1.), 'flakes': dict(sheet=flakes, sbake=flake_bake, two=True, thick=.0011, tris=(2500, 600, 250), space='own'),
         'head': dict(fn=head_vol, calm=.0024, hlow=.0019, h=.0009, tris=(9000, 1850, 480), den=1.5, space='own'), 'jaw': dict(fn=jaw_vol, calm=.0020, hlow=.0017, h=.0009, tris=(3800, 800, 240), den=1.35, space='own')}
def density(p, C, depth): return np.ones(len(C))
EYE = [hz([.0440, .0270, .1260], q) for q in (1, -1)]
def heat(P, dp, d):
    """Two slit eyes, and a furnace at the back of the throat."""
    o = np.zeros(len(P), F); hd = d['own'] >= 2
    for e in EYE: q = P - e; r = np.sqrt((q ** 2).sum(1)); slit = ss(.0014, .0034, np.abs(q[:, 2] - .12 * q[:, 1]) + .18 * np.maximum(np.abs(q[:, 1]) - .007, 0)); o = np.maximum(o, ss(.0188, .0168, r) * ss(.0125, .0145, r) * slit * (.46 + .46 * ss(.0095, .0025, np.abs(q[:, 2]))))
    q = P - hz([0, -.008, .020]); return np.maximum(o * hd, np.exp(-(q ** 2).sum(1) / .045 ** 2) * (np.abs(P[:, 1] - Y0) < .03) * hd * .8)
def inside(P, d):
    """The dry flesh within the mouth."""
    q = P - hz([0, 0, 0]); x, y, z = np.abs(q[:, 0]), q[:, 1], q[:, 2]; w = np.interp(z, [-.04, .018, .075, .145, .205, .24], [.060, .068, .067, .050, .028, .0]); up = (d['own'] == 2) & (y > -.012) & (y < .010); dn = (d['own'] == 3) & (d['G'][:, 1] > .15); return (ss(w - .004, w - .010, x) * (up * ss(.2, -.2, d['G'][:, 1]) + dn)).astype(F)
def stain(P, N, c, d):
    import paint as pt; k = inside(P, d); n = pt.nz(P, 60, 4, 91); fl = pt.mix(pt.A(.060, .026, .020), pt.A(.165, .078, .056), n) * (.75 + .5 * pt.nz(P, 240, 2, 92))[:, None]; return pt.mix(c, fl, k * .92)
def weights(p, kind, V, st):
    W = np.zeros((len(V), 19)); z = V[:, 2] if p == 'body' else st[:, 0]
    if p in ('head', 'jaw'): W[:, 15 if p == 'head' else 16] = 1; return W
    q = np.clip((z - Z0) / DZ - .5, 0, 15); i = np.minimum(np.floor(q).astype(int), 14); t = ss(0, 1, q - i); r = np.arange(len(V)); W[r, i] = 1 - t; W[r, i + 1] += t; h = np.clip((np.abs(V[:, 0]) - .040) / .075, 0, 1) * flare(z) * .9; W *= (1 - h)[:, None]; W[r, np.where(V[:, 0] > 0, 17, 18)] += h; return W
def crumble(p, kind, V, st):
    """The tail goes first and the throat last; loose scales before the skin under them."""
    z = V[:, 2] if p in ('body', 'head', 'jaw') else st[:, 0]; c = np.interp(z, [-1.53, .55, .95, 1.30, 1.57], [0, .88, 1., .62, .30]); c -= .35 * np.clip((np.abs(V[:, 0]) - .06) / .09, 0, 1) * flare(z); c -= .55 * np.clip((V[:, 1] - .155) / .08, 0, 1) * (p == 'head'); return np.clip(c - (.22 if p == 'flakes' else 0), 0, 1)
# ------------------------------------------------------------------------------------------------ paint
def paint_scale(m, d):
    import paint as pt; P, N, up, ao, cav, cu = pt.base(d); nz_, mix, A = pt.nz, pt.mix, pt.A; z, g = P[:, 2], np.arctan2(P[:, 0], P[:, 1] - Y0); bel = d['shard'] == 1; low = d['depth'] > .005; i = d['plate']; r1, r2, r3 = pt.hsh(i, 1), pt.hsh(i, 2), pt.hsh(i, 3); mid, fine, spk, big = nz_(P, 16, 4, 2), nz_(P, 90, 3, 3), nz_(P, 340, 2, 4), nz_(P, 3, 4, 1); t = d['c2']
    u = z / .118 + .10 * (big - .5); f = np.abs(u - np.floor(u) - .5); ds = np.sqrt((f * 1.25) ** 2 + (g / 1.30) ** 2) + .10 * (r1 - .5) + .05 * (mid - .5); sad = ss(.47, .40, ds); rim = ss(.60, .54, ds) * (1 - sad); side = ss(.20, .14, np.sqrt((np.abs(u + .5 - np.floor(u + .5) - .5)) ** 2 + ((np.abs(g) - 1.55) / 1.6) ** 2) + .05 * (r2 - .5))
    c = mix(A(.350, .275, .185), A(.425, .375, .295), ss(.3, .7, .6 * big + .4 * r2)); c = mix(c, A(.130, .088, .058), sad * .78); c = mix(c, A(.520, .465, .375), rim * .70); c = mix(c, A(.165, .112, .075), side * .60); c = mix(c, A(.455, .415, .345), bel * .75); c *= (.80 + .36 * r3 + .30 * (fine - .5) + .25 * (spk - .5))[:, None]
    c = mix(c, c * A(.55, .48, .40), ss(.45, .0, t) * ~bel * .55); tip = ss(.95, 1.40, t) * ~bel * ~low; c = mix(c, A(.52, .47, .385), tip * (.35 + .4 * (r1 > .6)) * ss(.25, .6, fine)); E, _ = pt.craze(P, 210, 4); cr = ss(.09, .02, E) * ss(.45, .68, nz_(P, 9, 3, 12)); c *= (1 - .45 * cr)[:, None]                      # dead skin lifting pale at the tips
    c = mix(c, A(.395, .335, .255), ss(.45, .95, up) * ss(.38, .70, mid) * .55); hide = mix(A(.085, .058, .042), A(.165, .115, .082), ss(.3, .7, mid)); c = mix(c, hide, low * .88); c = mix(c, c * A(.40, .32, .26), ss(.3, .85, cav) * .6); em = np.zeros((len(P), 3), F); k = low * ss(.62, .80, nz_(P, 30, 3, 61)) * ss(.5, .7, nz_(P, 4, 2, 62)) * ss(-.9, -.2, z); em = A(1, .155, .018) * (k[:, None] ** 1.5) * .55
    cap = ss(1.283, 1.300, z); c = mix(c, A(.075, .030, .022) * (.7 + .6 * fine)[:, None], cap); em = em + A(1, .155, .018) * (cap * (.20 + .9 * ss(.35, .7, nz_(P, 46, 3, 63))) * .36)[:, None]; G = pt.bump(P, N, lambda a: nz_(a, 230, 3, 21) * .00022, .0007, 1.); return dict(color=np.clip(c, .012, .75), normal=G, ao=ao, rough=np.clip(.70 + .22 * ss(.3, .8, mid) - .12 * (sad * ~low) + .1 * (fine - .5), .45, 1).astype(F), emissive=em)
def paint_tooth(m, d): import paint as pt; P, N, up, ao, cav, cu = pt.base(d); t = ss(Y0 + .016, Y0 - .012, P[:, 1]); c = pt.mix(pt.A(.24, .16, .085), pt.A(.60, .53, .40), t * .9) * (.8 + .4 * pt.nz(P, 160, 3, 3, (1, .2, 1)))[:, None]; return dict(color=np.clip(c, .012, .8), ao=ao, rough=np.full(len(P), .42, F))
def paint_gum(m, d): import paint as pt; P, N, up, ao, cav, cu = pt.base(d); n = pt.nz(P, 70, 4, 3); c = pt.mix(pt.A(.085, .040, .030), pt.A(.200, .105, .075), n); em, h = pt.embers(m, d); return dict(color=c, normal=pt.bump(P, N, lambda a: pt.nz(a, 140, 3, 5) * .0006, .0008, 1.), ao=ao, rough=(.55 + .3 * n).astype(F), emissive=em)
PAINTERS = {SCALE_: paint_scale, TOOTH: paint_tooth, GUM: paint_gum}
# ------------------------------------------------------------------------------------------------ bones and motion
NAMES = [f's_{i:02d}' for i in range(16)] + ['jaw', 'hood_l', 'hood_r']; PAR = [-1] + list(range(15)) + [15, 14, 14]; REST = np.array([[0, Y0, z] for z in ZB] + [[0, Y0 + .004, ZH + .012], [.040, Y0 + .012, 1.085], [-.040, Y0 + .012, 1.085]])
def local(i): return REST[i] - (REST[PAR[i]] if PAR[i] >= 0 else 0), np.array([0, 0, 0, 1.])
FR = 30
# raised front in the plane it faces: control points a, b and the head h as forward, up (metres); head pitch (down +), hood, jaw, side curves, sideways lean of the head, roll
def k_(a, b, h, pitch=0., hood=.3, jaw=0., coil=1., lean=0., roll=0.): return [*a, *b, *h, pitch, hood, jaw, coil, lean, roll]
idle = k_((.42, 0), (-.12, .60), (.36, .88), .12, .35); rear = k_((.50, 0), (-.50, .95), (-.02, 1.36), .34, 1., .10, 1.2); flat = k_((.30, .0), (.45, .10), (.82, .17), .05, .1, 0, 1.15)
CLIPS = {
    'Idle': (3.4, True, [(0, idle), (.9, k_((.42, 0), (-.10, .62), (.39, .90), .08, .42, .02, 1, .05)), (1.7, k_((.42, 0), (-.06, .64), (.42, .87), .15, .30, .05, 1, .0)), (2.6, k_((.42, 0), (-.10, .61), (.38, .86), .14, .33, .0, 1, -.05)), (3.4, idle)]),
    'Slither': (1.2, True, [(0, flat), (.6, k_((.30, .0), (.45, .12), (.83, .20), .02, .1, 0, 1.15)), (1.2, flat)]),
    'Rear': (1.7, False, [(0, idle), (.22, k_((.40, 0), (.05, .42), (.46, .66), .25, .2, 0, 1.1)), (.62, k_((.50, 0), (-.55, .97), (-.08, 1.42), .20, 1.1, .35, 1.25)), (.85, k_((.50, 0), (-.48, .95), (.0, 1.34), .38, .95, .15, 1.2)), (1.25, k_((.50, 0), (-.50, .95), (-.02, 1.37), .32, 1., .10, 1.2, .04)), (1.7, rear)]),
    'Spit': (1.6, False, [(0, idle), (.34, k_((.50, 0), (-.55, .95), (-.06, 1.34), .30, 1.1, .05, 1.25)), (.62, k_((.52, 0), (-.68, .96), (-.20, 1.33), .05, 1.25, .15, 1.3)), (.70, k_((.52, 0), (-.68, .96), (-.21, 1.33), .05, 1.25, .25, 1.3)), (.80, k_((.35, 0), (.15, .78), (.92, 1.00), -.16, .95, 1.1, 1)), (1.08, k_((.36, 0), (.14, .74), (.88, .96), -.10, .85, 1.0, 1)), (1.25, k_((.40, 0), (.08, .64), (.72, .84), .05, .55, .4, 1)), (1.6, idle)]),
    'Bite': (1.25, False, [(0, idle), (.30, k_((.50, 0), (-.55, .78), (-.16, 1.02), .10, .95, .45, 1.4)), (.44, k_((.50, 0), (-.60, .78), (-.20, 1.02), .05, .95, .95, 1.45)), (.54, k_((.45, .02), (.75, .55), (1.58, .62), .0, .45, 1.15, .6)), (.60, k_((.45, .02), (.80, .50), (1.64, .58), .22, .4, .0, .5)), (.74, k_((.42, 0), (.66, .40), (1.34, .44), .36, .3, .05, .7)), (.98, k_((.42, 0), (.15, .50), (.62, .66), .2, .3, .1, 1)), (1.25, idle)]),
    'Hurt': (.62, False, [(0, idle), (.09, k_((.40, 0), (-.45, .55), (-.28, .74), -.60, .7, .85, 1.1, .20, .35)), (.20, k_((.40, 0), (-.38, .52), (-.16, .70), -.30, .6, .6, 1.2, .26, .25)), (.38, k_((.42, 0), (-.20, .58), (.18, .82), .25, .4, .2, 1.05, -.05, -.08)), (.62, idle)]),
    'Death': (2.3, False, [(0, idle), (.12, k_((.40, 0), (-.45, .55), (-.28, .76), -.6, .8, .9, 1.1, .15, .3)), (.55, k_((.45, 0), (-.25, .95), (.08, 1.40), -1.05, 1.15, 1.1, 1.3, -.06, -.1)), (.80, k_((.45, 0), (-.20, .95), (.14, 1.38), -.95, 1.1, 1.0, 1.25, .08, .1)), (1.12, k_((.45, .1), (.30, .75), (.72, .85), .1, .5, .7, 1.1, .20, .5)), (1.34, k_((.40, .0), (.62, .04), (.96, .040), .15, .15, .55, 1.1, .30, 1.25)), (1.46, k_((.38, .0), (.62, .09), (.95, .085), .05, .15, .35, 1.1, .31, 1.2)), (1.62, k_((.38, .0), (.62, .03), (.96, .036), .12, .05, .42, 1.12, .32, 1.35)), (2.3, k_((.38, .0), (.62, .03), (.96, .036), .12, .0, .38, 1.12, .32, 1.38))])}
def curve(name, t):
    """Joint positions head to tail, and where each bone points."""
    from scipy.interpolate import CubicSpline, PchipInterpolator as Pc; dur, loop, keys = CLIPS[name]; T = np.array([k for k, _ in keys]); X = np.array([v for _, v in keys]); f = CubicSpline(T, X, bc_type='periodic') if loop and len(T) > 3 else Pc(T, X); p = f(t); n = 60; low = lambda z: PROF(np.asarray(z, float))[:, 2] + .003; R = float(low([.45])[0]); u = np.linspace(1, 0, n + 1); w = lambda q: f(np.clip(t - q * .045, 0, dur) if not loop else np.mod(t - q * .05, dur)); pts = []; travel = 2 * np.pi * (t / dur) if name == 'Slither' else .0; am = .175 * p[9]; lam = .62
    still = .06 * np.sin(2 * np.pi * t / dur) if name == 'Idle' else 0; wob = {'Death': 1.1 * ss(.2, .5, t) * ss(1.9, 1.0, t), 'Hurt': .35 * ss(0, .1, t) * ss(.62, .25, t)}.get(name, 0.)
    for q in u: P = w(1 - q) if not loop else p; a, b, c = 3 * q * (1 - q) ** 2, 3 * q * q * (1 - q), q ** 3; fw = a * P[0] + b * P[2] + c * P[4]; hh = a * P[1] + b * P[3] + c * P[5]; pts.append([P[10] * q * q + (.030 * np.sin(travel + q * 2.6) * (1 - q * .5) if name == 'Slither' else .012 * np.sin(2 * np.pi * t / dur + q * 2) if loop else 0) * q, hh + R, fw])
    s = np.arange(1, 140) * .025; g = np.minimum(1, s / .35) * am; ph = s / lam * 2 * np.pi * .5 * 1.0; x = g * np.sin(ph * 2 * .62 + .4 + still - travel * -1 * -1 + wob * np.sin(t * 17 - s * 3.2)); pts += [[a, c, -b] for a, b, c in zip(x, s * .93, low(.45 - s * 1.0))]; pts = np.array(pts); J = [pts[0]]; i = 0
    while len(J) < 16:                                                                           # march down the line at the chain's own spacing
        c = J[-1]; 
        while np.linalg.norm(pts[i + 1] - c) < DZ: i += 1
        a, b = pts[i], pts[i + 1]; d = b - a; m = a - c; A_, B_, C_ = d @ d, 2 * m @ d, m @ m - DZ * DZ; q = (-B_ + np.sqrt(max(0, B_ * B_ - 4 * A_ * C_))) / (2 * A_); J.append(a + d * q)
    return np.array(J[::-1]), p
def solve(name, t):
    """-> root position, local quaternions of all 19 joints"""
    from rig import mq; J, p = curve(name, t); D = np.array([unit(J[i + 1] - J[i]) for i in range(15)] + [[0, 0, 1.]]); hp = p[6]; fw = np.array([np.sin(p[10] * .5), 0, np.cos(p[10] * .5)]); D[15] = fw * np.cos(hp) + np.array([0, -np.sin(hp), 0]); up = np.array([0, 1., 0]); Ws = []
    for i in range(16):
        d = D[i]
        if i: v = D[i - 1] + d; prev = D[i - 1]; ax = np.cross(prev, d); sn = np.linalg.norm(ax); up = rot(ax / sn, np.degrees(np.arctan2(sn, prev @ d))) @ up if sn > 1e-7 else up
        if i < 9: up = up * .5 + np.array([0, .5, 0])
        up = unit(up - d * (up @ d)); r = p[11] * ss(6, 15, i) * 57.3; U = rot(d, -r) @ up if abs(r) > 1e-6 else up; side = np.cross(U, d); Ws.append(np.stack([side, U, d], 1))
    Q = [Ws[0]] + [Ws[i - 1].T @ Ws[i] for i in range(1, 16)]; h = (1 - np.clip(p[7], 0, 1.25)) * 62; Q += [rot((1, 0, 0), np.degrees(np.clip(p[8], 0, 1.3) * .80)), rot((0, 0, 1), -h), rot((0, 0, 1), h)]; return J[0], np.array([mq(q) for q in Q])
def world(root, Q):
    """-> skin matrices of a solved pose"""
    from rig import qm, M4; G = []
    for i in range(19): t, _ = local(i); m = M4(qm(Q[i]), root if i == 0 else t); G.append(m if PAR[i] < 0 else G[PAR[i]] @ m)
    return np.array([g @ M4(np.eye(3), -REST[i]) for i, g in enumerate(G)])
def pack(q=(190, 230, 140, 130)):
    from pack import Glb, game, textures, material, skeleton, finish, log, OUT; m, P = game(NAME); g = Glb(); mat = material(g, NAME, textures(NAME, q), EMIT); fr = all('far' in x for x in P.values()); mat2 = material(g, NAME, textures(NAME, (170, 190, 130, 150), '_far'), EMIT, '_far') if fr else mat; ids = skeleton(g, NAMES, PAR, local); ibm = np.array([np.block([[np.eye(3), np.zeros((3, 1))], [-REST[i][None], np.ones((1, 1))]]).reshape(-1) for i in range(19)], np.float32); g.j['skins'].append(dict(name='spitter_skin', joints=[ids[i] for i in range(19)], skeleton=ids[0], inverseBindMatrices=g.acc(ibm, vertex=False))); top = [ids[0]]; L = list(P.values()); k = np.cumsum([0] + [len(x['V']) for x in L]); X = {a: np.concatenate([x[a] for x in L]) for a in ('V', 'N', 'UV', 'W', 'crumble')}; row = []
    Z = [x['far'] for x in L] if fr else L; kz = np.cumsum([0] + [len(x['V']) for x in Z]); XZ = {a: np.concatenate([x[a] for x in Z]) for a in ('V', 'N', 'UV', 'W', 'crumble')}
    for l in range(3): f_ = fr and l == 2; I = np.concatenate([(x['I'] if f_ else x['I'][l]) + o for x, o in zip(Z if f_ else L, kz if f_ else k)]); top.append(g.node(name=f'{NAME}_LOD{l}', mesh=g.mesh(f'{NAME}_LOD{l}', [g.prim({**(XZ if f_ else X), 'I': I}, mat2 if f_ else mat)]), skin=0)); row.append(len(I)); X[f'I{l}'] = I
    if fr: X |= {f'far_{a}': v for a, v in XZ.items()}
    for name, (dur, loop, _) in CLIPS.items():
        n = int(round(dur * FR)) + 1; T = np.linspace(0, dur, n).astype(np.float32); R = [solve(name, float(t)) for t in T]; ro = np.array([r for r, _ in R], np.float32); Q = np.array([x for _, x in R]); 
        for f in range(1, n): s = np.sign((Q[f] * Q[f - 1]).sum(1)); s[s == 0] = 1; Q[f] *= s[:, None]
        ti = g.acc(T, mm=True, vertex=False); sam, ch = [dict(input=ti, output=g.acc(ro, vertex=False), interpolation='LINEAR')], [dict(sampler=0, target=dict(node=ids[0], path='translation'))]
        for i in range(19): sam.append(dict(input=ti, output=g.acc(Q[:, i].astype(np.float32), vertex=False), interpolation='LINEAR')); ch.append(dict(sampler=i + 1, target=dict(node=ids[i], path='rotation')))
        g.j['animations'].append(dict(name=name, samplers=sam, channels=ch))
    g.j['scenes'][0]['nodes'] = [g.node(name='enemy_spitter', children=top, extras=dict(length=3.07, height=HEIGHT))]; log('triangles', row); np.savez(f'{OUT}/{NAME}.game.npz', **X); finish(g, NAME)
