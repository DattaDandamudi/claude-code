"""Step 3. Everything Arani wears except cloth that is simulated (cloth.py) and hair (hair.py). Writes S/costume.pkl: list of geo.Part."""
import sys, pickle; from geo import *
B = Body(); J = B.J; nJ = len(B.rig.names); IX = B.rig.ix; parts = []
def one(j): w = np.zeros(nJ); w[IX[j]] = 1; return w
def rigid(p, at=None): c = p.V.mean(0) if at is None else np.asarray(at); w = top4(B.weights(c[None]), 3)[0]; p.W = np.broadcast_to(w, (len(p.V), nJ)).copy(); return p
def skinned(p, sm=0): p.W = B.weights(p.V); return p
def put(p): parts.append(p); return p
rng = np.random.default_rng(7)
TORSO = Hull(B.torso, (0, -.045, 1.36), (0, -.035, .84), 0, 1, nt=72, na=144, sm=(1.6, 2.0)); tz = lambda z: (1.36 - z) / .52
def body_W(P): # torso weights measured through the convex envelope
    return B.weights(P)
# ================================================================ choli: fitted cotton, short sleeves
def choli():
    a = B.arm; f = B.f[B.qb]; uv = B.uv[B.qb]; z = B.v[:, 2]; keep = (B.headw[f].max(1) < .3) & (z[f].max(1) > 1.12) & (z[f].min(1) > .98)
    up = {s: (J[f'DEF-upper_arm.{s}'], J[f'DEF-forearm.{s}']) for s in 'LR'}; t = np.full(len(z), -1.)
    for s, sg in (('L', 1), ('R', -1)): A, E = up[s]; d = E - A; q = ((B.v - A) @ d) / (d @ d); t = np.where(B.v[:, 0] * sg > .10, np.maximum(t, q), t)
    keep &= t[f].min(1) < .62; f = f[keep]; u0 = uv[keep] * [1, -1] + [0, 1]; V, F, U, src = unweld(B.v, f, u0); A = [V, U, B.n[src], t[src][:, None]]
    # weld-aware smoothing: subdivide on welded topology for positions, unwelded for uv
    Vw, Fw = B.v, f; F2, (P2, N2, t2) = subdiv(Fw, [Vw, B.n, t[:, None]]); _, (Pu, U2) = subdiv(F, [V, U]); T2 = tris(F2)[0]; Fu, _ = subdiv(F, [V]); Tu = tris(Fu)[0]; n2 = vnormals(P2, T2); mp = np.zeros(len(Pu), int); mp[Tu.ravel()] = T2.ravel(); P = P2 + n2 * .0032; P = smooth(P, T2, 6, .5); sd, Q, nn, _, _ = B.sc.signed(P, B.n); P += nn * np.maximum(0, .0030 - sd)[:, None]; n2 = vnormals(P, T2)
    X = P[mp]; tt = t2[mp][:, 0]; c = np.array([0, -.012, 1.455]); neck = np.linalg.norm((X - c) * [1, 1, .9], axis=1) - .098
    g = np.minimum(np.minimum((.46 - tt) * .2, neck), (X[:, 2] - 1.13)); (Vc, Uc, Nc, tc), Fc, cutv = clip(X, Tu, [U2, n2[mp], tt[:, None]], g)
    T, k = Fc, None; e1 = Vc[T[:, 1]] - Vc[T[:, 0]]; e2 = Vc[T[:, 2]] - Vc[T[:, 0]]; u1 = Uc[T[:, 1]] - Uc[T[:, 0]]; u2 = Uc[T[:, 2]] - Uc[T[:, 0]]; sc_ = np.sqrt(np.linalg.norm(np.cross(e1, e2), axis=1).sum() / np.abs(u1[:, 0] * u2[:, 1] - u1[:, 1] * u2[:, 0]).sum()); import scipy.sparse as sp; from scipy.sparse.csgraph import connected_components; ncc, lab = connected_components(sp.coo_matrix((np.ones(len(T) * 2), (T[:, [0, 1]].ravel(), T[:, [1, 2]].ravel())), (len(Vc),) * 2))
    Q4 = np.concatenate([T, T[:, 2:]], 1); p = Part('choli', 'cloth', Vc, Q4, Uc * sc_, 'choli', chart=lab, meta={'hem': cutv, 't': tc[:, 0]}); skinned(p); put(p)
    # hems: a rolled cord along every cut edge
    ed = np.sort(np.stack([T, np.roll(T, -1, 1)], -1).reshape(-1, 2), 1); uq, cn = np.unique(ed, axis=0, return_counts=True); print('choli tris', len(T), 'charts', ncc, 'scale', sc_)
    sl = []
    for s in 'LR': A_, E = up[s]; H = Hull(B.sc, A_, E, .3, .7, nt=20, na=64, rmax=.12, sm=(1, 1.2)); th = np.linspace(0, 2 * np.pi, 41); t_ = np.linspace(.415, .47, 5); P, N = H.p(th[None, :], t_[:, None], .0042); q = from_grid('choli_hem' + s, 'cloth', slab_grid(P[:, :-1], N[:, :-1], .0016, closed=True), 'hem', closed=True); skinned(q); put(q)
# ================================================================ kavacha
def cuirass():
    n = 80; th = np.linspace(-np.pi, np.pi, n, endpoint=False); a = np.abs(th); front = sstep(1.25, .55, a); back = sstep(np.pi - 1.15, np.pi - .55, a)
    top = 1.232 + front * .080 + back * .085 - .012 * np.exp(-(a / .30) ** 2) * front; bot = np.full(n, 1.122); m = 8; s = np.linspace(0, 1, m)[:, None]; z = top * (1 - s) + bot * s; P, N = TORSO.p(th[None], tz(z), .0090); p = from_grid('cuirass', 'leather', slab_grid(P, N, .0035, closed=True), 'tooled', closed=True); p.W = body_W(p.V); put(p)
    # rolled bronze-bound rim along the top edge
    X = P[0] + N[0] * .0040; rope = tube(X, .0034, 6, closed=True); q = from_grid('cuirass_rim', 'leather', rope, 'bronze_plain', closed=True); q.W = body_W(q.V); put(q)
    # lamellae: five overlapping rows round the ribs and waist. Lower rows tuck under the upper ones like temple-relief lamellar
    V, F, U, C, W, K = [], [], [], [], [], []; o = 0; rows = [(1.146, .0135), (1.118, .0142), (1.090, .0138), (1.062, .0122)]; w, h = .0235, .041
    for ri, (zt, off) in enumerate(rows[::-1]):
        per = 2 * np.pi * TORSO.r(np.linspace(0, 2 * np.pi, 64), np.full(64, tz(zt - .02))).mean(); k = int(round(per / (w * .86)))
        for c in range(k):
            t0 = (c + .5 * (ri % 2)) * 2 * np.pi / k; cP, cN = TORSO.p(np.array([t0]), np.array([tz(zt - h * .5)]), off + .0012 * ((c % 2) - .5)); ct, _ = TORSO.p(np.array([t0]), np.array([tz(zt)]), off - .0035); cb, _ = TORSO.p(np.array([t0]), np.array([tz(zt - h)]), off + .0022); up = nz((ct - cb)[0]); nn = nz(cN[0] - up * (cN[0] @ up)); R = np.stack([np.cross(up, nn), up, nn], 1); tilt = rng.normal(0, .02); R = R @ np.array([[np.cos(tilt), -np.sin(tilt), 0], [np.sin(tilt), np.cos(tilt), 0], [0, 0, 1]])
            gx, gy, gz, uu, ff = LAM; X = np.stack([gx * w * .5, gy * h * .5, gz * .0030 - gx ** 2 * .0016], 1) @ R.T + (ct + cb)[0] / 2; V.append(X); F.append(ff + o); o += len(X); U.append(uu * [w, h]); C.append(np.full(len(X), rng.integers(0, 6))); W.append(np.repeat(top4(body_W(cP), 3), len(X), 0)); b = np.clip(rng.normal(1, .10), .72, 1.25); K.append(np.repeat([[b, b * rng.normal(1, .02), b * rng.normal(1, .03)]], len(X), 0))
    p = Part('lamellae', 'leather', np.concatenate(V), np.concatenate(F), np.concatenate(U), 'lamella', W=np.concatenate(W), col=np.concatenate(K), chart=np.concatenate(C)); put(p); print('lamellae', len(V), 'tris', len(tris(p.F)[0]))
def lam_shape(): # unit plate: rounded upper corners, bevelled, x right y up z out, in -1..1
    y = np.array([1, .93, .72, -.90, -1.]); wd = np.array([.55, .78, 1, 1, .90]); xs = np.array([-1, -.90, 0, .90, 1]); ht = np.array([0, .85, 1, .85, 0.]); hv = np.array([0, .85, 1, .9, 0]); gx = (xs[None] * wd[:, None]).ravel(); gy = np.repeat(y, len(xs)); g = (np.minimum(ht[None], hv[:, None])).ravel(); uv = np.stack([(gx + 1) / 2, (1 - gy) / 2], 1); return gx, gy, g, uv, gridF(len(y), len(xs))
LAM = lam_shape()
def tube(X, r, k, closed=False, tw=0.): # returns grid (k+1 rows?) as (len(X), k) -> rows along X
    X = np.asarray(X); T = nz(np.roll(X, -1, 0) - np.roll(X, 1, 0)) if closed else nz(np.gradient(X, axis=0)); ref = np.array([0, 0, 1.]) if abs(T[0][2]) < .9 else np.array([1., 0, 0]); N = []; n = nz(ref - T[0] * (ref @ T[0]))
    for t in T: n = nz(n - t * (n @ t)); N.append(n)
    N = np.array(N); b = np.cross(T, N); a = np.linspace(0, 2 * np.pi, k + 1)[None, :] + (np.arange(len(X)) * tw)[:, None]; r = np.broadcast_to(np.asarray(r, 'f8'), len(X))[:, None, None]; G = X[:, None] + r * (np.cos(a)[..., None] * N[:, None] + np.sin(a)[..., None] * b[:, None]); G = np.concatenate([G, G[:1]]) if closed else G; return np.swapaxes(G, 0, 1)[::1]
def from_tube(name, mat, X, r, k, paint, closed=False, flip=False, **kw): G = tube(X, r, k, closed); G = G[::-1] if flip else G; return from_grid(name, mat, G, paint, **kw)
def scene_of(ps, body=True):
    V, F, N, o = ([B.v], [B.T], [B.n], len(B.v)) if body else ([], [], [], 0)
    for p in ps: t = tris(p.F)[0]; V.append(p.V); F.append(t + o); N.append(p.meta.get('n', vnormals(p.V, t))); o += len(p.V)
    V = np.concatenate(V); return Scene(V, np.concatenate(F)), np.concatenate(N)
def P3(th, z, off=0.): return TORSO.p(np.array([np.radians(th)]), np.array([tz(z)]), off)[0][0]
def strap(name, C, sc, N, w, th, off, n=64, paint='strap', closed=False, hold=None, k=3, it=80, rig=None):
    X, nn = drape(C, sc, N, off, n, closed, it, hold=hold)
    for _ in range(3): nn = nz(nn + np.roll(nn, 1, 0) + np.roll(nn, -1, 0)) if closed else nz(nn + np.r_[nn[:1], nn[:-1]] + np.r_[nn[1:], nn[-1:]])
    P, G = band(X, nn, w, th, k, closed, sc, N, off * .6); p = from_grid(name, 'leather', slab_grid(P, G, th, closed=closed), paint, closed=closed); p.W = body_W(p.V); p.meta['X'] = X; p.meta['nn'] = nn; put(p); return p
def place(p, c, n, up=(0, 0, 1), s=1.): R = frame(n, up); p.V = p.V @ R.T * s + np.asarray(c); return p
def turned(name, prof, n, paint, mat='leather', petals=0, amp=0., ph=0., **k): return from_grid(name, mat, lathe(prof, n, petals, amp, ph), paint, closed=True, **k)
def merge(name, ps, paint=None, mat=None):
    V, F, U, W, C, K, o, co = [], [], [], [], [], [], 0, 0
    for p in ps: V.append(p.V); F.append(p.F + o); U.append(p.UV); W.append(p.W); C.append(p.chart + co); K.append(p.col); o += len(p.V); co += p.chart.max() + 1
    return Part(name, mat or ps[0].mat, np.concatenate(V), np.concatenate(F), np.concatenate(U), paint or ps[0].paint, W=None if W[0] is None else np.concatenate(W), col=np.concatenate(K), chart=np.concatenate(C))
def instances(name, unit, Ms, w=None, jitter=0.): # the same small piece many times, sharing one chart. Ms: (R 3x3, c)
    V, F, W, K = [], [], [], []; o = 0
    for R, c in Ms: V.append(unit.V @ np.asarray(R).T + c); F.append(unit.F + o); o += len(unit.V); W.append(np.repeat(top4(B.weights(np.asarray(c)[None]) if w is None else w[None], 3), len(unit.V), 0)); K.append(np.full((len(unit.V), 3), np.clip(rng.normal(1, jitter), .7, 1.2)))
    return Part(name, unit.mat, np.concatenate(V), np.concatenate(F), np.tile(unit.UV, (len(Ms), 1)), unit.paint, W=np.concatenate(W), col=np.concatenate(K), chart=np.tile(unit.chart, len(Ms)))
RIVET = lambda r=.0042: turned('rivet', [(r, -.001), (r, .0006), (r * .8, .0020), (0.0001, .0031)], 6, 'bronze_plain')
def lotus(r, tiers=2, n=8): # bronze lotus boss: two rings of raised petals round a domed heart, +Z out
    ps = [turned('disc', [(r * 1.00, -.002), (r * 1.03, .0008), (r * 1.0, .0026), (r * .955, .0030), (r * .93, .0020), (r * .30, .0024), (0.0001, .0024)], 40, 'bronze')]
    for t in range(tiers):
        r0, r1 = (r * .36, r * .93) if t == 0 else (r * .20, r * .62); u = np.linspace(0, 1, 6); v = np.linspace(-1, 1, 5); ww = np.sin(np.pi * np.clip(u * .86 + .10, 0, 1)) ** .75 * np.pi * (r0 + r1) / 2 / n * 1.06; ww[-1] *= .12
        for i in range(n):
            a = (i + .5 * t) * 2 * np.pi / n; X = np.stack([ww[:, None] * v[None], np.broadcast_to((r0 + (r1 - r0) * u)[:, None], (6, 5)), (.0026 + .0022 * t + (.0052 - .0006 * t) * np.sin(np.pi * u[:, None] ** .8) * (1 - v[None] ** 2 * .75) + .0022 * u[:, None] ** 3) * r / .036], -1)[::-1]; c, s_ = np.cos(a), np.sin(a); ps.append(from_grid('petal', 'leather', X @ np.array([[c, s_, 0], [-s_, c, 0], [0, 0, 1]]), 'petal'))
    ps.append(turned('heart', [(r * .30, .003), (r * .31, .0062), (r * .25, .0100), (r * .13, .0122), (.0001, .0128)], 20, 'bronze', petals=10, amp=.03)); p = merge('lotus', ps, 'petal'); return p
def straps():
    top = [p for p in parts if p.name in ('choli', 'cuirass', 'lamellae')]; sc, N = scene_of(top)
    # channavira: two crossed bands over chest and back with a lotus boss at each crossing, known from temple figures of warriors
    for sg, nm, o in ((1, 'L', .0025), (-1, 'R', .0055)):
        C = [P3(-sg * 80, 1.095, .006), P3(-sg * 42, 1.155, .012), P3(0, 1.222, .012), P3(sg * 27, 1.29, .012), np.array([sg * .088, -.045, 1.405]), np.array([sg * .088, .02, 1.40]), P3(180 - sg * 27, 1.315, .012), P3(180, 1.235, .012), P3(180 + sg * 42, 1.155, .012), P3(180 + sg * 80, 1.095, .006)]
        p = strap('cross_' + nm, C, sc, N, .034, .0036, .0015 + o, n=64); p.meta['side'] = sg
        X, nn = p.meta['X'], p.meta['nn']; T = nz(np.gradient(X, axis=0)); Rs = [(np.stack([np.cross(T[i], nn[i]), T[i], nn[i]], 1), X[i] + nn[i] * .0036) for i in (4, 7, 16, 19, 44, 47, 57, 60)]; put(instances('rivets_' + nm, RIVET(), Rs))
    for z, th, r in ((1.226, 0, .036), (1.238, 180, .033)):
        c, n = TORSO.p(np.array([np.radians(th)]), np.array([tz(z)]), 0); t, k, uv = sc.ray((c + n * .2), -n, 0, .5); c = c[0] + n[0] * (.2 - t[0] + (.0125 if th == 0 else .0095)); p = place(lotus(r), c, n[0]); put(rigid(p, c)); p.name = 'boss_f' if th == 0 else 'boss_b'
def waist():
    # sash: madder cotton wound three times, soft diagonal folds; belt over it
    from scipy.ndimage import gaussian_filter
    m, n = 24, 112; th = np.linspace(-np.pi, np.pi, n, endpoint=False); s = np.linspace(0, 1, m); z0, z1 = 1.040, .925; TH, S_ = np.meshgrid(th, s); z = z0 + (z1 - z0) * S_ + .006 * np.sin(TH + .6); f = 0
    for k, (am, fr, sl, ph) in enumerate(((.0042, 3.1, .16, .3), (.0030, 5.3, -.22, 1.9), (.0017, 9.2, .30, 4.0))): q = S_ * fr + sl * TH + ph + .35 * np.sin(TH * 2 + k); f = f + am * (1 - np.abs(((q % 1) * 2 - 1)) ** 1.5 * 1.4) * (.75 + .25 * np.sin(TH * (k + 2) + ph))
    bul = np.sin(np.pi * np.clip(S_, .02, .98)) ** .6 * (1 - .62 * np.exp(-((z - .972) / .021) ** 4)); P, N = TORSO.p(TH, tz(z), .0142 + .0078 * bul + f * bul); p = from_grid('sash', 'cloth', P, 'sash', closed=True); p.W = body_W(p.V); put(p); 
    a = np.linspace(0, 2 * np.pi, 128, endpoint=False); zz = lambda o: tz(.972 + o + .006 * np.sin(a + .6)); P, N = zip(*[TORSO.p(a, zz(o), .0195) for o in np.linspace(.020, -.020, 5)]); b = from_grid('belt', 'leather', slab_grid(np.array(P), np.array(N), .0042, closed=True), 'belt', closed=True); b.W = body_W(b.V); put(b); X, nn = P[2], N[2]; i0 = int(np.argmin(X[:, 1] + np.abs(X[:, 0]) * 3)); T = nz(np.roll(X, -1, 0) - np.roll(X, 1, 0)); st = []
    for i in range(0, 128, 4):
        j = (i0 + i) % 128
        if 8 <= i <= 120: st += [(np.stack([np.cross(T[j], nn[j]), T[j], nn[j]], 1), X[j] + nn[j] * .0042 + np.cross(T[j], nn[j]) * q) for q in (-.0135, .0135)]
    put(instances('belt_studs', RIVET(.0032), st)); c = X[i0] + nn[i0] * .0045
    # buckle: a square plaque with a lotus, and its frame
    u = np.linspace(-1, 1, 9); G = np.stack(np.meshgrid(u * .030, -u * .027), -1); H_ = .0035 + .0015 * (1 - np.maximum(np.abs(u)[None], np.abs(u)[:, None]) ** 6) - (G[..., 0] / .030) ** 2 * .005; g = from_grid('buckle', 'leather', slab_grid(np.concatenate([G, H_[..., None] - .003], -1), np.broadcast_to([0, 0, 1.], G.shape[:2] + (3,)), .0030), 'bronze'); put(rigid(place(g, c, nn[i0]), c)); g2 = lotus(.0205, 1, 8); put(rigid(place(g2, c + nn[i0] * .0032, nn[i0]), c)); g2.name = 'buckle_lotus'
    # pouches
    for th_, w, h, d, nm in ((112, .078, .088, .036, 'a'), (-118, .060, .074, .030, 'b')):
        a = np.linspace(0, 2 * np.pi, 25)[:-1]; t = np.array([0, .03, .12, .35, .65, .88, 1.0]); pr = np.array([.80, .90, .97, 1.0, 1.0, .93, .80]); sup = lambda a: np.sign(np.cos(a)) * np.abs(np.cos(a)) ** .55; cup = lambda a: np.sign(np.sin(a)) * np.abs(np.sin(a)) ** .55
        X_ = np.stack([pr[:, None] * w / 2 * cup(a)[None], np.broadcast_to((h / 2 - t * h)[:, None], (7, 24)), pr[:, None] * d / 2 * -sup(a)[None] * -1 * -1], -1); X_[..., 2] *= 1 + .12 * np.sin(np.pi * t)[:, None]; X_ = np.concatenate([X_, np.stack([np.zeros((1, 24)), np.full((1, 24), -h / 2 - .002), np.zeros((1, 24))], -1)]); X_ = X_ * [1, 1, 1]; 
        i = int(np.argmin(np.linalg.norm(X - P3(th_, .965, .03), axis=1))); n_ = nz(nn[i] * [1, 1, .15]); c = X[i] + n_ * (d / 2 + .003) - np.array([0, 0, h * .40]); pch = from_grid('pouch_' + nm, 'leather', X_, 'pouch', closed=True); put(rigid(place(pch, c, n_), X[i])); 
        q = np.linspace(-1, 1, 9); r_ = np.linspace(0, 1, 9); fl = np.stack([np.broadcast_to(w * .5 * 1.04 * q, (9, 9)) * (1 - .10 * (r_[:, None] ** 3)), h / 2 + .004 - np.broadcast_to((r_ * h * .62)[:, None], (9, 9)) * (1 - .18 * q[None] ** 2), d / 2 * (1.12 * np.sin(np.pi / 2 * np.clip(.12 + r_ * 2.4, 0, 1)))[:, None] * (1 - .30 * np.abs(q[None]) ** 4) + .002], -1); f_ = from_grid('flap_' + nm, 'leather', slab_grid(fl, np.broadcast_to([0, .15, .98], fl.shape), .0028), 'strap'); put(rigid(place(f_, c, n_), X[i])); R = frame(n_); put(instances('toggle_' + nm, turned('tg', [(.0055, -.002), (.0062, .002), (.0045, .0055), (.0001, .007)], 12, 'bronze_plain'), [(R, c + R @ np.array([0, h * (.5 - .50), d / 2 * 1.12 + .004]))], w=top4(B.weights(X[i][None]), 3)[0]))
def limb(A, E, t0, t1, rmax=.11, sc=None, cvx=True, sm=(1.5, 2), front=(0, -1, 0)): return Hull(sc or B.sc, J[A], J[E], t0, t1, nt=40, na=72, rmax=rmax, cvx=cvx, sm=sm, front=front)
def limbs():
    for s, sg in (('L', 1), ('R', -1)):
        th = np.linspace(0, 2 * np.pi, 33)[:-1]
        # vambrace: leather sleeve with a flared bronze cuff plate over it
        H = limb(f'DEF-forearm.{s}', f'DEF-hand.{s}', .30, .98, .09); t = np.array([.34, .36, .39, .43, .80, .85, .89, .93]); P, N = H.p(th[None], t[:, None], .0028); q = from_grid('bracer_' + s, 'leather', slab_grid(P, N, .0030, closed=True), 'strap', closed=True); q.W = B.weights(q.V); q.W = rigid_limb(q.W, f'DEF-forearm.{s}'); put(q)
        t = np.array([.405, .413, .425, .440, .46, .56, .68, .785, .806, .82, .832, .842]); e = np.array([.0075, .0105, .0112, .0088, .0076, .0079, .0078, .0078, .0098, .0116, .0108, .0078]); P, N = H.p(th[None], t[:, None], e[:, None]); q = from_grid('vambrace_' + s, 'leather', slab_grid(P, N, .0014, closed=True), 'vambrace', closed=True); q.W = rigid_limb(B.weights(q.V), f'DEF-forearm.{s}'); put(q)
        # keyura: armlet clamping the sleeve hem, leaf crest outward
        H = limb(f'DEF-upper_arm.{s}', f'DEF-forearm.{s}', .30, .75, .11); z = np.linspace(-1, 1, 9); t = .505 + z * .030; P, N = H.p(th[None], t[:, None], (.0045 + .0028 * np.abs(z) ** 4 + .0016 * np.exp(-(z / .25) ** 2))[:, None]); q = from_grid('armlet_' + s, 'leather', slab_grid(P, N, .0016, closed=True), 'armlet', closed=True); q.W = rigid_limb(B.weights(q.V), f'DEF-upper_arm.{s}'); put(q)
        d = nz(np.array([sg * .75, -.55, .1])); ax = H.ax; d = nz(d - ax * (d @ ax)); a = np.arctan2(d @ H.sd, d @ H.fr); c, n = H.p(np.array([a]), np.array([.500]), .0085); k = place(lotus(.0165, 1, 8), c[0], n[0], -ax); k.name = 'armlet_lotus_' + s; k.W = np.broadcast_to(one(f'DEF-upper_arm.{s}'), (len(k.V), nJ)).copy(); put(k)
        u = np.linspace(0, 1, 9); v = np.linspace(-1, 1, 7); ww = .0145 * (1 - u) ** .6 * (1 + .9 * u); cr = np.stack([ww[:, None] * v[None], np.broadcast_to((.012 + .030 * u)[:, None], (9, 7)), .0035 * (1 - v[None] ** 2) * (1 - u[:, None] * .6) + .0025 - .010 * (u[:, None] * .03 / .04) ** 2], -1)[::-1]; k = place(from_grid('crest_' + s, 'leather', slab_grid(cr, np.broadcast_to([0, 0, 1.], cr.shape), .0016), 'petal'), c[0] - n[0] * .004, n[0], -ax); k.W = np.broadcast_to(one(f'DEF-upper_arm.{s}'), (len(k.V), nJ)).copy(); put(k)
        # nupura: hollow rope anklet with a row of small bells
        H = limb(f'DEF-shin.{s}', f'DEF-foot.{s}', .70, 1.0, .09); a = np.linspace(0, 2 * np.pi, 41)[:-1]; tt = .875 + .016 * np.cos(a); X, N = H.p(a, tt, .0058); ps = [from_tube('anklet_' + s, 'leather', X, .0044 , 7, 'rope', closed=True)]
        X2, N2 = H.p(a, tt - .030, .0042); ps.append(from_tube('anklet2_' + s, 'leather', X2, .0021, 5, 'bronze_plain', closed=True))
        for q in ps: q.W = rigid_limb(B.weights(q.V), f'DEF-shin.{s}', .8); put(q)
        bell = turned('bell', [(.0012, .0026), (.0034, .0002), (.0047, -.0034), (.0034, -.0070), (.0001, -.0086)][::-1], 8, 'bronze_plain'); R = frame((0, 0, 1), (0, 1, 0)); Xb = [(frame((0, 0, 1), nz(N[i] * [1, 1, 0])), X[i] + N[i] * .0022 - np.array([0, 0, .0058])) for i in range(0, 40, 3)]; k = instances('bells_' + s, bell, Xb, w=one(f'DEF-shin.{s}'), jitter=.06); k.W = rigid_limb(B.weights(k.V), f'DEF-shin.{s}', .8); put(k)
def rigid_limb(W, j, k=.9): W = W * (1 - k); W[:, IX[j]] += k; return W / W.sum(1)[:, None]
def wrap(): # leather strips round her throwing hand, palm and wrist
    a = B.W[:, [i for i, n in enumerate(B.rig.names) if n in ('DEF-hand.R', 'DEF-forearm.R')]].sum(1); f = B.f[B.qb]; f = f[a[f].min(1) > .25]; u0 = B.uv[B.qb][a[B.f[B.qb]].min(1) > .25] * [1, -1] + [0, 1]; f = f; F2, (P2, N2) = subdiv(f, [B.v, B.n]); V, F, U, src = unweld(B.v, f, u0); Fu, (Pu, U2) = subdiv(F, [V, U]); T2 = tris(F2)[0]; Tu = tris(Fu)[0]; mp = np.zeros(len(Pu), int); mp[Tu.ravel()] = T2.ravel(); n2 = vnormals(P2, T2); P = smooth(P2 + n2 * .0022, T2, 3, .5); sd, Q, nn, _, _ = B.sc.signed(P, B.n); P += nn * np.maximum(0, .0016 - sd)[:, None]; X = P[mp]
    A, K = J['DEF-hand.R'], (J['DEF-f_middle.01.R'] + J['DEF-f_ring.01.R']) / 2; E = J['DEF-forearm.R']; d = K - A; L1 = np.linalg.norm(d); d = d / L1; t = (X - A) @ d / L1; dw = nz(A - E); tw = (X - A) @ dw; th1, th2 = J['DEF-thumb.01.R'], J['DEF-thumb.02.R']; td = nz(th2 - th1); q = (X - th1) @ td; rad = np.linalg.norm(X - th1 - q[:, None] * td, axis=1); g = np.minimum(np.minimum(.70 - t, (tw + .030) / L1), np.where(rad < .026, (.012 - q) / L1, 1)); (Vc, Uc), Fc, cv = clip(X, Tu, [U2], g)
    T = Fc; e1 = Vc[T[:, 1]] - Vc[T[:, 0]]; e2 = Vc[T[:, 2]] - Vc[T[:, 0]]; u1 = Uc[T[:, 1]] - Uc[T[:, 0]]; u2 = Uc[T[:, 2]] - Uc[T[:, 0]]; k = np.sqrt(np.linalg.norm(np.cross(e1, e2), axis=1).sum() / np.abs(u1[:, 0] * u2[:, 1] - u1[:, 1] * u2[:, 0]).sum()); import scipy.sparse as sp; from scipy.sparse.csgraph import connected_components; nc, lab = connected_components(sp.coo_matrix((np.ones(len(T) * 2), (T[:, [0, 1]].ravel(), T[:, [1, 2]].ravel())), (len(Vc),) * 2)); p = Part('wrist_wrap', 'leather', Vc, np.concatenate([T, T[:, 2:]], 1), Uc * k, 'wrap', chart=lab, meta={'t': (Vc - A) @ d}); skinned(p); put(p); print('wrap', len(T), nc)
if __name__ == '__main__':
    choli(); cuirass(); straps(); waist(); limbs(); wrap()
    pickle.dump(parts, open(S + '/costume.pkl', 'wb')); print('parts', len(parts), 'tris', sum(len(tris(p.F)[0]) for p in parts)); [print(p.name, len(tris(p.F)[0]), end='; ') for p in parts]
